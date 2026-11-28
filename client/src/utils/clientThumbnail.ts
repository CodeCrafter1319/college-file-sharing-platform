// Client-side thumbnail generator using Web Workers for Images and PDFs (0 server CPU load)

const TARGET_W = 320;
const TARGET_H = 220;
const WEBP_QUALITY = 0.82;
const GENERATION_TIMEOUT_MS = 3000;

let imageWorker: Worker | null = null;

function getImageWorker(): Worker | null {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") {
    return null;
  }
  if (!imageWorker) {
    imageWorker = new Worker(new URL("../workers/imageThumb.worker.ts", import.meta.url), {
      type: "module",
    });
  }
  return imageWorker;
}

async function generateImageThumbInBrowser(file: File): Promise<Blob | null> {
  const worker = getImageWorker();
  if (worker) {
    return new Promise((resolve) => {
      const id = `${Date.now()}-${Math.random()}`;
      const onMessage = (e: MessageEvent<{ id: string; blob: Blob | null }>) => {
        if (e.data.id === id) {
          worker.removeEventListener("message", onMessage);
          resolve(e.data.blob);
        }
      };
      worker.addEventListener("message", onMessage);
      worker.postMessage({ id, file });
    });
  }

  // Fallback for browsers without OffscreenCanvas in workers
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(TARGET_W / bitmap.width, TARGET_H / bitmap.height, 1);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((res) => canvas.toBlob(res, "image/webp", WEBP_QUALITY));
  } finally {
    bitmap.close();
  }
}

async function generatePdfThumbInBrowser(file: File): Promise<Blob | null> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;

  try {
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(TARGET_W / baseViewport.width, TARGET_H / baseViewport.height, 2);
    const viewport = page.getViewport({ scale: Math.max(scale, 0.4) });

    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    return await new Promise((res) => canvas.toBlob(res, "image/webp", WEBP_QUALITY));
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Generates a 320x220 WebP thumbnail for Images and PDFs in the browser.
 * Returns null gracefully on unsupported types, errors, or timeout (> 3s) so upload is never blocked.
 */
export async function generateClientThumbnail(file: File): Promise<Blob | null> {
  const mime = (file.type || "").toLowerCase();
  const ext = (file.name.split(".").pop() || "").toLowerCase();

  const isImage =
    (mime.startsWith("image/") && !mime.includes("svg")) ||
    ["jpg", "jpeg", "png", "webp", "gif", "bmp"].includes(ext);
  const isPdf = mime.includes("pdf") || ext === "pdf";

  if (!isImage && !isPdf) return null;

  const task = (async () => {
    try {
      if (isImage) return await generateImageThumbInBrowser(file);
      return await generatePdfThumbInBrowser(file);
    } catch {
      return null;
    }
  })();

  const timeout = new Promise<null>((resolve) =>
    setTimeout(() => resolve(null), GENERATION_TIMEOUT_MS)
  );

  return Promise.race([task, timeout]);
}
