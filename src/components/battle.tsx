"use client";
import { useState, useRef, useLayoutEffect, useSyncExternalStore } from "react";
import {
  ArrowRight,
  Check,
  Flame,
  RefreshCw,
  Share2,
  Swords,
  Trophy,
  X,
} from "lucide-react";
import { useApp, ClientError } from "./app-provider";
import { Portrait } from "./art";
import { Button } from "./ui/button";
import { chatAccount } from "@/lib/chat-selection";
import { personas, findPersona, type Roast } from "@/lib/personas";
import { shareImage } from "@/lib/native/platform";
import {
  hooks,
  judgeLine,
  missions,
  scoreTurn,
  type Turn,
  type Difficulty,
} from "@/lib/battle";
import { generateBattleCardCanvas } from "@/lib/battle-card";
import "./battle.css";

const topics = [
  "Screen time",
  "Dating apps",
  "Gym selfies",
  "Group chats",
  "Monday meetings",
  "Midnight snacks",
  "Phone battery",
  "Online shopping",
  "Bad haircuts",
  "Coffee addiction",
];
const levels = {
  Easy: { chaos: 25, level: "Light", style: "Give me a gentle jab." },
  Medium: {
    chaos: 62,
    level: "Savage",
    style: "Expose the flaw in my line and clap back sharper.",
  },
  Hard: {
    chaos: 96,
    level: "Nuclear",
    style: "Flip my own words into a ruthless knockout punchline that stings.",
  },
};
const taunts: Record<string, string> = {
  savage: "I’d give you a head start, but you’d spend it typing ‘lol’.",
  grandma: "I saved you a seat, dear. Right next to my other disappointments.",
  robot: "I ran your odds of winning. My calculator asked for a hug.",
  cat: "You have my attention until the next cardboard box.",
  ceo: "I’ve booked three rounds. Your performance review takes ten seconds.",
  drama: "I rehearsed my shocked face in case you say something funny.",
};

type Match = {
  id: string;
  topic: string;
  difficulty: Difficulty;
  rival: string;
  turns: Turn[];
  index: number;
  draft: string;
  requestId: string;
  busy?: boolean;
  error?: string;
};
type RecordBook = {
  wins: number;
  losses: number;
  draws: number;
  lastId?: string;
};
function readRecord(): RecordBook {
  const empty = { wins: 0, losses: 0, draws: 0 };
  try {
    return {
      ...empty,
      ...JSON.parse(localStorage.getItem("roastme_battle_stats") || "{}"),
    };
  } catch {
    return empty;
  }
}

// Keep unfinished rounds across tab switches for this app session only.
let active: { account: string; match: Match } | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function Battle() {
  const { state } = useApp();
  const account = chatAccount(state);
  return <Arena key={account} account={account} />;
}
function Arena({ account }: { account: string }) {
  const { state, api, toast } = useApp();
  const match = useSyncExternalStore(
    subscribe,
    () => (active?.account === account ? active.match : undefined),
    () => undefined,
  );
  const busy = match?.busy;
  const error = match?.error;
  const [rival, setRival] = useState(match?.rival ?? "savage");
  const [topic, setTopic] = useState(match?.topic ?? topics[0]);
  const [difficulty, setDifficulty] = useState<Difficulty>(
    match?.difficulty ?? "Medium",
  );
  const [record, setRecord] = useState(readRecord);
  const [leaving, setLeaving] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const opponent = findPersona(rival);
  const turns = match?.turns ?? [];
  const index = match?.index ?? 0;
  const mission = missions[index];
  const current = turns[index];
  const ended = index === 3;
  const human = turns.reduce((sum, turn) => sum + turn.human.total, 0);
  const cpu = turns.reduce((sum, turn) => sum + turn.opponent.total, 0);
  const best = turns.slice().sort((a, b) => b.human.total - a.human.total)[0];
  const target = [
    topic,
    turns[0]?.opponentLine,
    turns[0]?.humanLine + " " + turns[0]?.opponentLine,
  ][index];
  const preview =
    match &&
    mission &&
    judgeLine(
      match.draft,
      target,
      turns.flatMap((turn) => [turn.humanLine, turn.opponentLine]),
    );
  useLayoutEffect(() => {
    container.current?.scrollTo(0, 0);
  }, [match?.id, index, current]);

  function update(next?: Match) {
    active = next ? { account, match: next } : undefined;
    listeners.forEach((listener) => listener());
    setLeaving(false);
  }
  function credits() {
    window.dispatchEvent(new CustomEvent("roast:open-credits"));
  }
  function start() {
    if (!state.premium && state.credits < 3) {
      credits();
      return;
    }
    const subject = topic.trim() || topics[0];
    setTopic(subject);
    update({
      id: crypto.randomUUID(),
      topic: subject,
      difficulty,
      rival,
      turns: [],
      index: 0,
      draft: "",
      requestId: crypto.randomUUID(),
    });
  }
  function next() {
    if (!match || !current || active?.match.index !== index) return;
    if (index === 2 && record.lastId !== match.id) {
      const key = human === cpu ? "draws" : human > cpu ? "wins" : "losses";
      const stats = { ...record, [key]: record[key] + 1, lastId: match.id };
      setRecord(stats);
      try {
        localStorage.setItem("roastme_battle_stats", JSON.stringify(stats));
      } catch {}
    }
    update({ ...match, index: index + 1, requestId: crypto.randomUUID() });
  }
  async function fire() {
    if (
      !match ||
      current ||
      busy ||
      active?.match.busy ||
      match.draft.trim().length < 2
    )
      return;
    if (!state.premium && !state.credits) return credits();
    update({ ...match, busy: true, error: undefined });
    const line = match.draft.trim();
    const level = levels[difficulty];
    const instruction = [
      "Include a word from the topic.",
      "Flip a word from my latest line back at me.",
      "Bring back a detail from round one for the knockout.",
    ][index];
    try {
      const result = await api("roast", {
        prompt: [
          `Roast battle ${index + 1}/3 about ${topic}. Counter me in character in one punchline under 20 words. ${level.style} ${instruction}`,
          ...turns.map(
            (t) =>
              `Round ${t.round}: Me: ${t.humanLine} / You: ${t.opponentLine.slice(0, 220)}`,
          ),
          `My latest line: ${line}`,
        ].join("\n"),
        type: "chat",
        persona: rival,
        replyLength: "short",
        level: level.level,
        chaos: level.chaos,
        requestId: match.requestId,
      });
      const roast = result.roast as Roast;
      if (!roast?.content)
        throw new Error("No reply yet. Try this line again.");
      if (active?.match.requestId !== match.requestId) return;
      const turn = scoreTurn(turns, topic, line, roast.content, roast.id);
      update({
        ...match,
        error: undefined,
        draft: "",
        turns: [...turns, turn],
      });
    } catch (e) {
      if (active?.match.requestId !== match.requestId) return;
      if (e instanceof ClientError && e.outOfCredits) credits();
      update({
        ...match,
        error:
          e instanceof Error
            ? e.message
            : "Couldn’t finish this round. Try again.",
      });
    }
  }

  async function share() {
    try {
      const png = generateBattleCardCanvas({
        playerWon: human > cpu,
        userTotal: human,
        opponentTotal: cpu,
        opponent,
        rounds: turns,
        difficulty,
        bestPunchline: best.humanLine,
      });
      const bytes = Uint8Array.from(atob(png.split(",")[1]), (c) =>
        c.charCodeAt(0),
      );
      const file = new File([bytes], "roast-battle.png", { type: "image/png" });
      if (await shareImage(file, true)) return;
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "My Roast Battle" });
      } else {
        const link = document.createElement("a");
        link.download = file.name;
        link.href = png;
        link.click();
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError" && !/cancel/i.test(String(e)))
        toast("Couldn’t share the scorecard. Try again.");
    }
  }
  const cost = state.premium ? "" : " · 3 credits";
  const rules = (
    <details className="arena-rules">
      <summary>How scoring works</summary>
      <p>
        Both sides earn 1 point per distinct word new to the match, up to 10.
        Timing earns 2 per distinct word, up to 10, with a point lost from the
        cap per word over 20. Hit the round’s target with at least 3 fresh words
        for 10 bonus points. Highest total after three rounds wins.
      </p>
      <p>
        Difficulty changes how hard your rival hits. Both sides use the same
        scoring rules.
      </p>
    </details>
  );
  return (
    <div
      ref={container}
      className="arena"
      style={{ "--rival": opponent.color } as React.CSSProperties}
    >
      {!match ? (
        <>
          <div className="arena-heading">
            <h1>
              Roast <em>Battle</em>
            </h1>
            <span>
              <Trophy size={16} /> {record.wins}W · {record.losses}L ·{" "}
              {record.draws}D
            </span>
          </div>
          <div className="challenger" key={rival}>
            <div>
              <small>YOUR RIVAL</small>
              <h2>{opponent.name}</h2>
              <p>“{taunts[rival]}”</p>
            </div>
            <Portrait id={rival} />
          </div>
          <div className="lineup" aria-label="Choose your rival">
            {personas.map((p) => (
              <button
                key={p.id}
                aria-label={p.name}
                aria-pressed={rival === p.id}
                onClick={() => setRival(p.id)}
              >
                <Portrait id={p.id} aria-hidden="true" />
                <span>{p.id === "cat" ? "Cat" : p.name.split(" ")[0]}</span>
              </button>
            ))}
          </div>
          <label htmlFor="topic">Battle topic</label>
          <div className="arena-topic">
            <input
              id="topic"
              maxLength={60}
              value={topic}
              placeholder="Name your topic"
              onChange={(e) => setTopic(e.target.value)}
            />
            <button
              aria-label="Shuffle topic"
              onClick={() =>
                setTopic(topics[(topics.indexOf(topic) + 1) % topics.length])
              }
            >
              <RefreshCw size={18} />
            </button>
          </div>
          <h3>Difficulty</h3>
          <div className="arena-levels">
            {(Object.keys(levels) as Difficulty[]).map((level, i) => (
              <button
                key={level}
                onClick={() => setDifficulty(level)}
                aria-pressed={difficulty === level}
              >
                <Flame size={16} fill={i === 0 ? "none" : "currentColor"} />
                {level}
              </button>
            ))}
          </div>
          <Button
            className="wide"
            disabled={!hooks(topic).length}
            onClick={start}
          >
            <Swords size={20} />
            Start roast battle{cost}
          </Button>
          <div className="arena-note">
            {!state.premium && state.credits < 3
              ? "You need 3 credits to start."
              : "Three rounds · Highest total wins"}
          </div>
          {rules}
        </>
      ) : (
        <>
          <div className="arena-heading">
            <span className="battle-round-pill">
              {ended ? "FINAL SCORE" : `ROUND ${index + 1} OF 3`}
            </span>
            <strong>{topic}</strong>
            {!ended && (
              <button
                disabled={busy}
                onClick={() => setLeaving(!leaving)}
                aria-label="Leave battle"
              >
                <X size={19} />
              </button>
            )}
          </div>
          {leaving && (
            <div className="arena-exit">
              Leave this match? Completed rounds still cost credits.
              <button onClick={() => setLeaving(false)}>Stay</button>
              <button onClick={() => update()}>Leave</button>
            </div>
          )}
          <div className="scoreboard" aria-live="polite">
            <div>
              You<b>{human}</b>
            </div>
            <i>VS</i>
            <div>
              {opponent.name}
              <b>{cpu}</b>
            </div>
            <Portrait id={rival} />
          </div>
          {ended ? (
            <div className="arena-verdict">
              <Trophy size={38} />
              <h1>
                {human === cpu
                  ? "It’s a draw!"
                  : human > cpu
                    ? "You won!"
                    : opponent.name + " wins!"}
              </h1>
              <p>
                Your best burn · Round {best.round} · {best.human.total}/30
              </p>
              <blockquote>“{best.humanLine}”</blockquote>
              <Button className="wide" onClick={share}>
                <Share2 size={18} />
                Share scorecard
              </Button>
              <Button className="wide" variant="outline" onClick={start}>
                <RefreshCw size={17} />
                Rematch{cost}
              </Button>
              <button onClick={() => update()}>Choose another rival</button>
            </div>
          ) : current ? (
            <div className="arena-verdict" key={index} role="status">
              <h2>
                {current.human.total === current.opponent.total
                  ? "Round tied"
                  : current.human.total > current.opponent.total
                    ? "You took the round!"
                    : opponent.name + " takes it"}
              </h2>
              <div className="arena-line">
                <b>
                  You <span>+{current.human.total}</span>
                </b>
                {current.humanLine}
              </div>
              <div className="arena-line">
                <b>
                  {opponent.name} <span>+{current.opponent.total}</span>
                </b>
                {current.opponentLine}
              </div>
              <p>
                Fresh words {current.human.variety} · Timing{" "}
                {current.human.timing} · Bonus {current.human.callback}
              </p>
              <Button className="wide" onClick={next}>
                {index === 2 ? "See results" : missions[index + 1].title}
                <ArrowRight size={18} />
              </Button>
            </div>
          ) : (
            <form
              key={index}
              onSubmit={(e) => {
                e.preventDefault();
                void fire();
              }}
            >
              <div className="arena-line">
                <b>{opponent.name}</b>
                {index ? turns[index - 1].opponentLine : taunts[rival]}
              </div>
              <h2>{mission.title}</h2>
              <p>{mission.goal}</p>
              <div className="arena-hooks">
                {hooks(target)
                  .slice(0, 4)
                  .map((word) => (
                    <span key={word}>{word}</span>
                  ))}
              </div>
              <textarea
                aria-label="Your comeback"
                rows={3}
                maxLength={180}
                disabled={busy}
                placeholder="Write your comeback…"
                value={match.draft}
                onChange={(e) =>
                  update({
                    ...match,
                    draft: e.target.value,
                    error: undefined,
                    requestId: error ? crypto.randomUUID() : match.requestId,
                  })
                }
              />
              {preview && (
                <div className="arena-meter">
                  <span>
                    {preview.callback ? (
                      <>
                        <Check size={14} /> Bonus +10
                      </>
                    ) : (
                      "Bonus 0/10"
                    )}
                  </span>
                  <b>{preview.total}/30 pts</b>
                  <span>{match.draft.length}/180</span>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
              <Button
                type="submit"
                className="wide"
                disabled={busy || match.draft.trim().length < 2}
              >
                <Flame size={18} />
                {busy
                  ? opponent.name + " is firing back…"
                  : state.premium
                    ? "Fire back"
                    : "Fire back · 1 credit"}
              </Button>
            </form>
          )}
          {turns.slice(0, index).map((t) => (
            <details key={t.round} className="arena-rules">
              <summary>
                Round {t.round} · {t.human.total} – {t.opponent.total}
              </summary>
              <p>You · {t.humanLine}</p>
              <p>
                {opponent.name} · {t.opponentLine}
              </p>
            </details>
          ))}
          {rules}
        </>
      )}
    </div>
  );
}
