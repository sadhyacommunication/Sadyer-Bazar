/**
 * Client-side Image Security & Quality Prep (Gate 1A):
 *  1. Rejects non-image MIME types & oversized inputs immediately.
 *  2. Re-encodes onto HTML5 Canvas -> strips EXIF GPS/device metadata & neutralizes polyglots.
 *  3. Computes Laplacian variance sharpness score on a grayscale sample to warn users when
 *     an NID card photo looks blurry BEFORE upload.
 */

export interface PreparedImageResult {
  blob: Blob;
  contentType: "image/webp" | "image/jpeg";
  previewUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  sharpnessScore: number;
  isBlurryWarning: boolean;
}

const ALLOWED_INPUT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function toBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), mime, quality));
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image file. Please select a valid JPG, PNG, or WebP image."));
    };
    img.src = url;
  });
}

/**
 * Computes Laplacian variance on a downsampled grayscale image to detect out-of-focus / blurry NID photos.
 * Typical clear document photos score >= 80; severely blurry photos score < 45.
 */
function computeLaplacianVariance(ctx: CanvasRenderingContext2D, width: number, height: number): number {
  const sampleW = Math.min(width, 320);
  const sampleH = Math.max(1, Math.round((height / width) * sampleW));
  const tmp = document.createElement("canvas");
  tmp.width = sampleW;
  tmp.height = sampleH;
  const tctx = tmp.getContext("2d");
  if (!tctx) return 100;
  tctx.drawImage(ctx.canvas, 0, 0, sampleW, sampleH);
  const { data } = tctx.getImageData(0, 0, sampleW, sampleH);

  const gray = new Float32Array(sampleW * sampleH);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = y * sampleW + x;
      const lap =
        gray[idx - sampleW] +
        gray[idx + sampleW] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  if (count === 0) return 100;
  const mean = sum / count;
  return Math.max(0, sumSq / count - mean * mean);
}

export async function prepareSafeUploadImage(
  file: File,
  opts: {
    maxBytes: number;
    maxDimension: number;
    blurThreshold?: number;
  }
): Promise<PreparedImageResult> {
  if (!ALLOWED_INPUT_TYPES.has(file.type.toLowerCase())) {
    throw new Error("Only JPG, PNG, and WebP images are supported.");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Original image is too large (max 15 MB before compression).");
  }

  const img = await loadImage(file);
  const scale = Math.min(1, opts.maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
  const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Browser image processing is unavailable.");

  // Drawing onto canvas strips ALL EXIF metadata (GPS, phone serial, thumbnails)
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const sharpnessScore = Math.round(computeLaplacianVariance(ctx, targetW, targetH));
  const blurThreshold = opts.blurThreshold ?? 45;
  const isBlurryWarning = sharpnessScore < blurThreshold;

  let contentType: "image/webp" | "image/jpeg" = "image/webp";
  let blob = await toBlob(canvas, "image/webp", 0.86);
  if (!blob || blob.type !== "image/webp" || blob.size > opts.maxBytes) {
    blob = await toBlob(canvas, "image/jpeg", 0.84);
    contentType = "image/jpeg";
  }
  if (blob && blob.size > opts.maxBytes) {
    blob = await toBlob(canvas, "image/jpeg", 0.68);
    contentType = "image/jpeg";
  }
  if (!blob) throw new Error("Failed to encode image.");
  if (blob.size > opts.maxBytes) {
    throw new Error(
      `Compressed image is ${(blob.size / (1024 * 1024)).toFixed(1)} MB, exceeding the ${Math.round(opts.maxBytes / (1024 * 1024))} MB limit.`
    );
  }

  return {
    blob,
    contentType,
    previewUrl: URL.createObjectURL(blob),
    width: targetW,
    height: targetH,
    sizeBytes: blob.size,
    sharpnessScore,
    isBlurryWarning,
  };
}
