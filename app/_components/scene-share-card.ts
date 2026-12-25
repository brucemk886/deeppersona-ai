import type { PublicSceneReading } from "@/lib/scene-types";

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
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
}

export async function downloadSceneShareCard(reading: PublicSceneReading): Promise<"shared" | "downloaded"> {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  ctx.fillStyle = "#f2eae0";
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = "center";
  ctx.fillStyle = "#8f4736";
  ctx.font = "800 24px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("DEEPPERSONA AI  ·  6-SCENE ATTACHMENT CHECK", width / 2, 108);

  ctx.fillStyle = "#2b211b";
  ctx.font = "700 54px Georgia, Times New Roman, serif";
  ctx.fillText(reading.archetype.name, width / 2, 186);

  const heroX = 90;
  const heroY = 240;
  const heroW = 900;
  const heroH = 740;
  const heroImg = await loadImage(reading.archetype.heroImage);

  ctx.save();
  roundRectPath(ctx, heroX, heroY, heroW, heroH, 42);
  ctx.clip();
  if (heroImg) {
    const scale = Math.max(heroW / heroImg.width, heroH / heroImg.height);
    const dw = heroImg.width * scale;
    const dh = heroImg.height * scale;
    ctx.drawImage(heroImg, heroX + (heroW - dw) / 2, heroY + (heroH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = "#3a2b22";
    ctx.fillRect(heroX, heroY, heroW, heroH);
  }
  const scrim = ctx.createLinearGradient(0, heroY + 280, 0, heroY + heroH);
  scrim.addColorStop(0, "rgba(28,20,16,0)");
  scrim.addColorStop(1, "rgba(28,20,16,0.88)");
  ctx.fillStyle = scrim;
  ctx.fillRect(heroX, heroY, heroW, heroH);
  ctx.restore();

  roundRectPath(ctx, heroX + 40, heroY + 40, 410, 58, 29);
  ctx.fillStyle = "rgba(255,253,249,0.94)";
  ctx.fill();
  ctx.fillStyle = "#3a2b22";
  ctx.font = "800 23px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText(reading.archetype.badge, heroX + 245, heroY + 78);

  // Spectrum Bars
  ctx.textAlign = "left";
  ctx.fillStyle = "#8f4736";
  ctx.font = "800 24px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("MY 4-AXIS ATTACHMENT SPECTRUM", 96, 1068);

  let y = 1112;
  for (const row of reading.spectrum) {
    ctx.fillStyle = "#2b211b";
    ctx.font = "700 30px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(row.label, 96, y + 36);

    roundRectPath(ctx, 370, y + 14, 520, 26, 13);
    ctx.fillStyle = "rgba(84,62,46,0.14)";
    ctx.fill();

    roundRectPath(ctx, 370, y + 14, Math.max(26, (520 * row.pct) / 100), 26, 13);
    ctx.fillStyle = row.key === reading.primaryStyle ? "#a4513d" : "#6c5749";
    ctx.fill();

    ctx.textAlign = "right";
    ctx.fillStyle = "#2b211b";
    ctx.fillText(`${row.pct}%`, 984, y + 36);
    ctx.textAlign = "left";
    y += 88;
  }

  // Choice summary strip
  ctx.fillStyle = "#8f4736";
  ctx.font = "800 24px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("MY GUT REACTIONS", 96, 1528);

  const pills = reading.choices.slice(0, 4);
  pills.forEach((c, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = 90 + col * 462;
    const py = 1554 + row * 94;
    roundRectPath(ctx, px, py, 438, 76, 20);
    ctx.fillStyle = "#fffdf9";
    ctx.fill();
    ctx.fillStyle = "#3a2b22";
    ctx.font = "700 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(`${c.letter}. ${c.label}`, px + 24, py + 47);
  });

  ctx.textAlign = "center";
  ctx.fillStyle = "#776558";
  ctx.font = "700 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("deeppersonaai.com/quiz/avoidant-scenes", width / 2, 1848);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((out) => (out ? resolve(out) : reject(new Error("Export failed"))), "image/png");
  });

  const fileName = `${reading.quizId}-result.png`;
  const file = new File([blob], fileName, { type: "image/png" });
  if (typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: reading.quizTitle, text: reading.shareQuote });
      return "shared";
    } catch {
      /* Fall through to download */
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}
