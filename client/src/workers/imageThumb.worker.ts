// Dedicated Web Worker for off-main-thread Image -> 320x220 WebP thumbnail generation

const TARGET_W = 320;
const TARGET_H = 220;
const QUALITY = 0.82;

self.onmessage = async (event: MessageEvent<{ id: string; file: File }>) => {
  const { id, file } = event.data;
  try {
    if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
      self.postMessage({ id, blob: null });
      return;
    }

    const bitmap = await createImageBitmap(file);
    const scale = Math.min(TARGET_W / bitmap.width, TARGET_H / bitmap.height, 1);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      self.postMessage({ id, blob: null });
      return;
    }

    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await canvas.convertToBlob({ type: "image/webp", quality: QUALITY });
    self.postMessage({ id, blob });
  } catch {
    self.postMessage({ id, blob: null });
  }
};
