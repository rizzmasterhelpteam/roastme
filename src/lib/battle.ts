export type Difficulty = "Easy" | "Medium" | "Hard";

export const missions = [
  {
    title: "The opener",
    goal: "Work a word from the topic into your punchline.",
  },
  {
    title: "The reversal",
    goal: "Flip a word from their last comeback against them.",
  },
  {
    title: "The knockout",
    goal: "Bring back a word from round one with a new twist.",
  },
];

const filler = new Set(
  "the and you your yours you're this that with have are just for but like from was were it's what than they their even".split(
    " ",
  ),
);
function words(line: string) {
  return (
    line
      .normalize("NFKC")
      .toLowerCase()
      .replaceAll("’", "'")
      .match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}']*/gu) || []
  );
}

export function hooks(line: string) {
  const tokens = [...new Set(words(line))];
  const meaningful = tokens.filter(
    (word) => !filler.has(word) && word.length > 2,
  );
  return meaningful.length ? meaningful : tokens;
}

export function judgeLine(line: string, target: string, earlier: string[]) {
  const tokens = words(line);
  const unique = new Set(tokens);
  const previous = new Set(earlier.flatMap(words));
  const fresh = [...unique].filter((word) => !previous.has(word)).length;
  const hook = hooks(target).find((word) => unique.has(word));
  const variety = Math.min(10, fresh);
  const timing = Math.max(0, Math.min(10, unique.size * 2, 30 - tokens.length));
  const callback = hook && fresh >= 3 ? 10 : 0;
  return {
    variety,
    timing,
    callback,
    hook,
    total: variety + timing + callback,
  };
}

export interface Turn {
  round: number;
  humanLine: string;
  opponentLine: string;
  roastId: string;
  human: ReturnType<typeof judgeLine>;
  opponent: ReturnType<typeof judgeLine>;
}

export function scoreTurn(
  rounds: Turn[],
  topic: string,
  humanLine: string,
  opponentLine: string,
  roastId: string,
): Turn {
  const first = rounds[0];
  const previous = rounds.flatMap((turn) => [
    turn.humanLine,
    turn.opponentLine,
  ]);
  const callback = first ? first.humanLine + " " + first.opponentLine : "";
  const humanTarget = [topic, first?.opponentLine, callback][rounds.length];
  const opponentTarget = [topic, humanLine, callback][rounds.length];
  return {
    round: rounds.length + 1,
    humanLine,
    opponentLine,
    roastId,
    human: judgeLine(humanLine, humanTarget, previous),
    opponent: judgeLine(opponentLine, opponentTarget, previous),
  };
}
