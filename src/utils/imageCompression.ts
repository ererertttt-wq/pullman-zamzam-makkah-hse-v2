const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|heic|heif)$/i;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB raw mobile camera input ceiling

export const IMAGE_COMPRESSION_MAX_WIDTH = 1024;
export const IMAGE_COMPRESSION_JPEG_QUALITY = 0.65;
export const IMAGE_COMPRESSION_TARGET_MAX_BYTES = 200 * 1024; // 200 KB

export interface ImageCompressionOptions {
  maxWidth?: number;
  quality?: number;
  maxBytes?: number;
}

export function isValidUploadImageFile(file: File): boolean {
  if (!file || file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return false;
  }
  const type = (file.type || '').toLowerCase().trim();
  if (type === 'image/svg+xml') {
    return false;
  }
  if (type) {
    return ALLOWED_IMAGE_TYPES.has(type);
  }
  // Fallback when mobile OS camera pickers omit file.type
  return ALLOWED_IMAGE_EXT_RE.test(file.name || '');
}

/**
 * Computes exact decoded binary byte size of a base64 data URL.
 */
export function estimateDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!base64) return 0;
  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function drawResizedJpeg(
  img: HTMLImageElement,
  width: number,
  height: number,
  quality: number
): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Fill white backdrop so transparent PNGs never turn black when converted to JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL('image/jpeg', quality);
}

function compressLoadedImageElement(
  img: HTMLImageElement,
  options?: ImageCompressionOptions
): string | null {
  try {
    const maxWidth = options?.maxWidth ?? IMAGE_COMPRESSION_MAX_WIDTH;
    const initialQuality = options?.quality ?? IMAGE_COMPRESSION_JPEG_QUALITY;
    const maxBytes = options?.maxBytes ?? IMAGE_COMPRESSION_TARGET_MAX_BYTES;

    const naturalWidth = img.naturalWidth || img.width || maxWidth;
    const naturalHeight = img.naturalHeight || img.height || Math.round(maxWidth * 0.75);

    let width = naturalWidth;
    let height = naturalHeight;

    // Enforce max width (1024px) while preserving aspect ratio
    if (width > maxWidth) {
      height = Math.max(1, Math.round((height * maxWidth) / width));
      width = maxWidth;
    }
    // Guard extreme tall panoramas against mobile Canvas memory limits
    const maxHeightCap = maxWidth * 2;
    if (height > maxHeightCap) {
      width = Math.max(1, Math.round((width * maxHeightCap) / height));
      height = maxHeightCap;
    }

    // Pass 1: exact requested parameters (maxWidth 1024px, JPEG quality 0.65)
    let bestDataUrl = drawResizedJpeg(img, width, height, initialQuality);
    if (!bestDataUrl) return null;
    if (estimateDataUrlByteSize(bestDataUrl) < maxBytes) {
      return bestDataUrl;
    }

    // Pass 2: adaptively step down JPEG quality at target width until strictly < 200 KB
    const qualitySteps = [0.56, 0.48, 0.4, 0.34].filter((q) => q < initialQuality);
    for (const q of qualitySteps) {
      const candidate = drawResizedJpeg(img, width, height, q);
      if (!candidate) continue;
      bestDataUrl = candidate;
      if (estimateDataUrlByteSize(candidate) < maxBytes) {
        return candidate;
      }
    }

    // Pass 3: gently reduce dimensions if dense high-detail photo is still >= 200 KB
    const scaleSteps = [0.8, 0.64, 0.5];
    for (const scale of scaleSteps) {
      const scaledW = Math.max(320, Math.round(width * scale));
      const scaledH = Math.max(240, Math.round(height * scale));
      for (const q of [0.55, 0.45, 0.36]) {
        const candidate = drawResizedJpeg(img, scaledW, scaledH, q);
        if (!candidate) continue;
        bestDataUrl = candidate;
        if (estimateDataUrlByteSize(candidate) < maxBytes) {
          return candidate;
        }
      }
    }

    return bestDataUrl;
  } catch {
    return null;
  }
}

/**
 * Compresses an image data URL or object URL via HTML5 Canvas:
 * - Max width: 1024px (preserving aspect ratio)
 * - Format: JPEG, starting quality 0.65
 * - Target output size: strictly < 200 KB
 */
export async function compressImageDataUrl(
  srcUrl: string,
  options?: ImageCompressionOptions
): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return srcUrl;
  }
  if (!srcUrl || typeof srcUrl !== 'string') {
    return null;
  }

  return new Promise<string | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve(compressLoadedImageElement(img, options));
    };
    img.onerror = () => resolve(null);
    img.src = srcUrl;
  });
}

/**
 * Compresses a single browser File via HTML5 Canvas before upload/storage.
 * Uses URL.createObjectURL first to minimize mobile RAM pressure on high-res photos.
 */
export async function compressImageFile(
  file: File,
  options?: ImageCompressionOptions
): Promise<string | null> {
  if (!isValidUploadImageFile(file)) return null;

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(file);
    try {
      const compressed = await compressImageDataUrl(objectUrl, options);
      if (compressed) return compressed;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  // Fallback to FileReader if createObjectURL fails on a legacy WebView
  return new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const raw = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (!raw) {
        resolve(null);
        return;
      }
      resolve(await compressImageDataUrl(raw, options));
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export async function compressAttachedPhotos(
  fileList: FileList | File[] | null,
  maxCount = 2,
  options?: ImageCompressionOptions
): Promise<string[]> {
  const files = Array.from(fileList || [])
    .filter(isValidUploadImageFile)
    .slice(0, maxCount);
  if (files.length === 0) return [];

  const results = await Promise.all(
    files.map((file) => compressImageFile(file, options))
  );

  return results.filter((item): item is string => Boolean(item));
}
