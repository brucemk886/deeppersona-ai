import type { PublicTradeoffReading } from "@/lib/tradeoff-types";

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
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

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function downloadTradeoffShareCard(reading: PublicTradeoffReading): Promise<"shared" | "downloaded"> {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");

  // Warm cream editorial canvas
  ctx.fillStyle = "#f7f3ec";
  ctx.fillRect(0, 0, width, height);

  // Header brand
  ctx.textAlign = "center";
  ctx.fillStyle = "#6d655e";
  ctx.font = "700 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("DEEPPERSONA AI  ·  ONE HAS TO GO", width / 2, 110);

  ctx.fillStyle = "#171412";
  ctx.font = "700 58px Georgia, Times New Roman, serif";
  ctx.fillText(reading.quizTitle, width / 2, 190);

  // Hero photo card with survivor image
  const heroX = 90;
  const heroY = 250;
  const heroW = 900;
  const heroH = 760;
  const survivorImg = await loadImage(reading.survivor.image);

  ctx.save();
  roundRectPath(ctx, heroX, heroY, heroW, heroH, 44);
  ctx.clip();
  if (survivorImg) {
    const scale = Math.max(heroW / survivorImg.width, heroH / survivorImg.height);
    const dw = survivorImg.width * scale;
    const dh = survivorImg.height * scale;
    ctx.drawImage(survivorImg, heroX + (heroW - dw) / 2, heroY + (heroH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = "#2b2521";
    ctx.fillRect(heroX, heroY, heroW, heroH);
  }
  const scrim = ctx.createLinearGradient(0, heroY + 240, 0, heroY + heroH);
  scrim.addColorStop(0, "rgba(18,15,13,0)");
  scrim.addColorStop(1, "rgba(18,15,13,0.88)");
  ctx.fillStyle = scrim;
  ctx.fillRect(heroX, heroY, heroW, heroH);
  ctx.restore();

  // Top cream pill inside hero
  roundRectPath(ctx, heroX + 42, heroY + 42, 390, 62, 31);
  ctx.fillStyle = "rgba(255,253,249,0.94)";
  ctx.fill();
  ctx.fillStyle = "#171412";
  ctx.font = "800 24px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("THE ONLY CARD I KEPT", heroX + 237, heroY + 82);

  // Hero bottom text
  ctx.textAlign = "left";
  ctx.fillStyle = "#fde6b8";
  ctx.font = "800 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText(reading.archetype.name.toUpperCase(), heroX + 48, heroY + heroH - 148);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 68px Georgia, Times New Roman, serif";
  ctx.fillText(reading.survivor.label, heroX + 48, heroY + heroH - 68);

  // Sacrifice order block
  const allDropped = reading.timeline.filter((item) => item.status === "dropped");
  const dropped = allDropped.length > 5 ? [allDropped[0], allDropped[1], ...allDropped.slice(-3)] : allDropped;
  ctx.fillStyle = "#6d655e";
  ctx.font = "800 24px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText(
    allDropped.length > 5 ? `5 BIGGEST CUTS OUT OF ${allDropped.length}` : "WHAT I CROSSED OUT TO KEEP IT",
    96,
    1084,
  );

  let y = 1114;
  for (const item of dropped) {
    roundRectPath(ctx, 90, y, 900, 92, 24);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "rgba(23,20,18,0.08)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#5c554f";
    ctx.font = "700 32px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(item.label, 128, y + 58);

    const w = Math.min(520, ctx.measureText(item.label).width);
    ctx.strokeStyle = "#dc2645";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(124, y + 48);
    ctx.lineTo(132 + w, y + 48);
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillStyle = "#8a8178";
    ctx.font = "700 23px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
    ctx.fillText(item.roundLabel.toUpperCase(), 952, y + 56);
    ctx.textAlign = "left";
    y += 106;
  }

  // Footer
  ctx.textAlign = "center";
  ctx.fillStyle = "#171412";
  ctx.font = "700 32px Georgia, Times New Roman, serif";
  const quoteLines = wrapText(ctx, `“${reading.shareQuote}”`, 860, 2);
  quoteLines.forEach((line, idx) => ctx.fillText(line, width / 2, 1710 + idx * 44));

  ctx.fillStyle = "#6d655e";
  ctx.font = "700 26px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  ctx.fillText("deeppersonaai.com", width / 2, 1848);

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
      // Fall through to file download.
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
