import type { Difficulty, Turn } from "./battle";

export function generateBattleCardCanvas({
  playerWon,
  opponent,
  difficulty,
  rounds,
  bestPunchline,
  userTotal,
  opponentTotal,
}: {
  playerWon: boolean;
  opponent: { id: string; name: string };
  difficulty: Difficulty;
  rounds: Turn[];
  bestPunchline: string;
  userTotal: number;
  opponentTotal: number;
}): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  const wrapText = (
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
    maxLines = 3,
  ) => {
    const words = text.split(" ");
    let line = "";
    let linesDrawn = 0;
    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + " ";
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && n > 0) {
        ctx.fillText(line.trim(), x, y, maxWidth);
        line = words[n] + " ";
        y += lineHeight;
        linesDrawn++;
        if (linesDrawn >= maxLines - 1 && n < words.length - 1) {
          line = words.slice(n).join(" ") + "…";
          while (ctx.measureText(line).width > maxWidth && line.length > 3) {
            line = line.slice(0, -4) + "…";
          }
          ctx.fillText(line, x, y);
          return;
        }
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line.trim(), x, y, maxWidth);
  };

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1350);
  bgGrad.addColorStop(0, "#08060d");
  bgGrad.addColorStop(0.35, "#140b1b");
  bgGrad.addColorStop(0.75, "#1a0820");
  bgGrad.addColorStop(1, "#0a060f");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1080, 1350);

  // Neon Ambient Glows
  const glow1 = ctx.createRadialGradient(200, 150, 20, 200, 150, 450);
  glow1.addColorStop(
    0,
    playerWon ? "rgba(245, 158, 11, 0.32)" : "rgba(239, 68, 68, 0.25)",
  );
  glow1.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, 1080, 1350);

  const glow2 = ctx.createRadialGradient(880, 1150, 30, 880, 1150, 500);
  glow2.addColorStop(0, "rgba(168, 85, 247, 0.25)");
  glow2.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, 1080, 1350);

  // Frame Border
  const frameGrad = ctx.createLinearGradient(0, 0, 1080, 1350);
  frameGrad.addColorStop(0, playerWon ? "#f59e0b" : "#64748b");
  frameGrad.addColorStop(0.5, playerWon ? "#ef4444" : "#a855f7");
  frameGrad.addColorStop(1, playerWon ? "#ec4899" : "#3b82f6");
  ctx.strokeStyle = frameGrad;
  ctx.lineWidth = 6;
  roundRect(36, 36, 1008, 1278, 36);
  ctx.stroke();

  // Header Badge
  ctx.textAlign = "center";
  ctx.fillStyle = "#f97316";
  ctx.font = "bold 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("🔥 ROAST ME AI · OFFICIAL ARENA SCORECARD", 540, 105);

  // Result Title Banner
  ctx.fillStyle = playerWon ? "#fbbf24" : "#f1f5f9";
  ctx.font = "900 48px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    userTotal === opponentTotal
      ? "DRAW"
      : playerWon
        ? "🏆 VICTORY BY DECISION 👑"
        : "⚔️ BATTLE DECISION",
    540,
    168,
  );

  // Difficulty pill
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  roundRect(420, 195, 240, 38, 19);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
  ctx.lineWidth = 1;
  roundRect(420, 195, 240, 38, 19);
  ctx.stroke();
  ctx.fillStyle =
    difficulty === "Hard"
      ? "#f87171"
      : difficulty === "Medium"
        ? "#fbbf24"
        : "#4ade80";
  ctx.font = "bold 17px system-ui, -apple-system, sans-serif";
  ctx.fillText(`DIFFICULTY: ${difficulty.toUpperCase()}`, 540, 221);

  // Contenders Scorecard Box
  ctx.fillStyle = "rgba(30, 18, 42, 0.88)";
  roundRect(70, 260, 940, 200, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  roundRect(70, 260, 940, 200, 24);
  ctx.stroke();

  // Left: Player
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px system-ui, -apple-system, sans-serif";
  ctx.fillText("👑 YOU (PLAYER)", 270, 315);
  ctx.fillStyle = playerWon ? "#fbbf24" : "#e2e8f0";
  ctx.font = "900 68px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${userTotal}`, 270, 395);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("TOTAL PTS", 270, 428);

  // Center: VS
  ctx.fillStyle = "#f97316";
  ctx.font = "italic 900 38px system-ui, -apple-system, sans-serif";
  ctx.fillText("VS", 540, 375);

  // Right: Opponent
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${opponent.name.toUpperCase()} 🥊`, 810, 315);
  ctx.fillStyle = !playerWon ? "#fbbf24" : "#cbd5e1";
  ctx.font = "900 68px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${opponentTotal}`, 810, 395);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 16px system-ui, -apple-system, sans-serif";
  ctx.fillText("TOTAL PTS", 810, 428);

  // Round Breakdown Section
  ctx.fillStyle = "rgba(22, 14, 32, 0.88)";
  roundRect(70, 485, 940, 390, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  roundRect(70, 485, 940, 390, 24);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "bold 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("3-ROUND SCORECARD", 105, 528);

  rounds.forEach((r, idx) => {
    const rowY = 552 + idx * 102;
    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    roundRect(95, rowY, 890, 84, 16);
    ctx.fill();

    ctx.fillStyle = "#f97316";
    ctx.font = "bold 18px system-ui, -apple-system, sans-serif";
    ctx.fillText(`ROUND ${r.round}`, 120, rowY + 34);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "14px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `Fresh words ${r.human.variety} · Timing ${r.human.timing} · Callback ${r.human.callback}`,
      120,
      rowY + 62,
    );

    ctx.textAlign = "right";
    const userRoundScore = r.human.total;
    const oppRoundScore = r.opponent.total;
    const roundWon = userRoundScore >= oppRoundScore;

    ctx.fillStyle = roundWon ? "#4ade80" : "#f87171";
    ctx.font = "bold 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      userRoundScore === oppRoundScore
        ? "TIE"
        : roundWon
          ? "WINNER: YOU 👑"
          : `WINNER: ${opponent.name}`,
      960,
      rowY + 34,
    );

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 22px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `You: ${userRoundScore}  |  ${opponent.name}: ${oppRoundScore}`,
      960,
      rowY + 64,
    );
    ctx.textAlign = "left";
  });

  // Best Burn Highlight Box
  ctx.fillStyle = "rgba(35, 18, 45, 0.95)";
  roundRect(70, 900, 940, 275, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(245, 158, 11, 0.35)";
  roundRect(70, 900, 940, 275, 24);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#fbbf24";
  ctx.font = "bold 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("YOUR BEST BURN", 110, 945);

  ctx.fillStyle = "#ffffff";
  ctx.font = "italic bold 27px Georgia, serif";
  wrapText(`“${bestPunchline}”`, 110, 1005, 860, 38, 3);

  ctx.fillStyle = "#a855f7";
  ctx.font = "bold 16px system-ui, -apple-system, sans-serif";
  ctx.fillText(`— Landed by Player against ${opponent.name}`, 110, 1145);

  // Footer Watermark
  ctx.textAlign = "center";
  ctx.fillStyle = "#64748b";
  ctx.font = "bold 18px system-ui, -apple-system, sans-serif";
  ctx.fillText("RoastMe AI · Step into the arena", 540, 1240);

  return canvas.toDataURL("image/png");
}
