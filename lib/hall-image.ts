export async function compressCover(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 8 * 1024 * 1024
  )
    throw Error("请选择 8 MB 以内的 JPG、PNG 或 WebP");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("无法处理图片");
    for (const limit of [1400, 1000, 750, 500]) {
      const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/webp", 0.82);
      if (url.startsWith("data:image/webp;base64,") && url.length < 306600)
        return url.split(",")[1];
    }
    throw Error("无法压缩为 WebP，请更换图片或浏览器");
  } finally {
    bitmap.close();
  }
}
