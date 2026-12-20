import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  compressImageDataUrl,
  estimateDataUrlByteSize,
  IMAGE_COMPRESSION_JPEG_QUALITY,
  IMAGE_COMPRESSION_MAX_WIDTH,
  IMAGE_COMPRESSION_TARGET_MAX_BYTES,
} from '../utils/imageCompression';
import { sanitizeImageDataUrl } from '../utils/security';
import { firebaseStorage } from './firebaseApp';

const STORAGE_UPLOAD_TIMEOUT_MS = 12_000;
const STORAGE_DELETE_TIMEOUT_MS = 8_000;

export function isStorageDownloadUrl(src: string): boolean {
  return /^https:\/\/(?:firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(
    src.trim()
  );
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; ext: string; mime: string } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) return null;

  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  return {
    blob: new Blob([bytes], { type: mime }),
    ext: extMap[mime] || 'jpg',
    mime,
  };
}

/**
 * Re-compresses an inline raster image via Canvas if Firebase Storage is unreachable,
 * ensuring the resulting data URL is ALWAYS a valid, uncorrupted image (never sliced).
 */
export async function recompressDataUrlSafely(
  dataUrl: string,
  maxDim = 560,
  quality = 0.52
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let width = img.width || maxDim;
        let height = img.height || maxDim;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Downscales a transparent PNG signature safely via Canvas when Firebase Storage is unreachable,
 * keeping transparency crisp while preventing oversized inline PNG payloads from failing Firestore writes.
 */
async function recompressPngDataUrlSafely(
  dataUrl: string,
  maxWidth = 520
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let width = img.width || maxWidth;
        let height = img.height || Math.round(maxWidth * 0.45);
        if (width > maxWidth) {
          height = Math.max(1, Math.round((height * maxWidth) / width));
          width = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/png');
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Storage upload timed out'));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Uploads a single base64 image or signature to Firebase Storage and returns its permanent download URL.
 * If already an HTTPS Storage URL, returns it as-is.
 * If Storage is offline or rules are not deployed yet, returns a safely compressed valid data URL.
 */
export async function uploadImageToStorage(
  rawSrc: string,
  pathPrefix: string,
  preferPng = false
): Promise<string> {
  const safeSrc = sanitizeImageDataUrl(rawSrc);
  if (!safeSrc) return '';
  if (isStorageDownloadUrl(safeSrc)) return safeSrc;

  // Automatically compress incident / inspection / field photos via HTML5 Canvas
  // (max width 1024px, JPEG quality 0.65, target < 200 KB) before uploading to Firebase Storage.
  // Transparent PNG signatures (preferPng = true) stay crisp PNGs.
  let preparedSrc = safeSrc;
  if (!preferPng) {
    const isAlreadyCompactJpeg =
      /^data:image\/jpe?g;base64,/i.test(safeSrc) &&
      estimateDataUrlByteSize(safeSrc) < IMAGE_COMPRESSION_TARGET_MAX_BYTES;
    if (!isAlreadyCompactJpeg) {
      const compressed = await compressImageDataUrl(safeSrc, {
        maxWidth: IMAGE_COMPRESSION_MAX_WIDTH,
        quality: IMAGE_COMPRESSION_JPEG_QUALITY,
        maxBytes: IMAGE_COMPRESSION_TARGET_MAX_BYTES,
      });
      if (compressed) {
        preparedSrc = compressed;
      }
    }
  }

const MAX_STORAGE_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB hard ceiling matching storage.rules

  if (firebaseStorage) {
    try {
      const parsed = dataUrlToBlob(preparedSrc);
      if (parsed) {
        if (parsed.blob.size === 0 || parsed.blob.size > MAX_STORAGE_IMAGE_BYTES) {
          throw new Error('Image exceeds the 5 MB raster image upload limit.');
        }
        const safePrefix = pathPrefix.replace(/[^a-zA-Z0-9/_-]/g, '_');
        const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const storageRef = ref(
          firebaseStorage,
          `hse_media/${safePrefix}_${uniqueSuffix}.${parsed.ext}`
        );
        await withTimeout(
          uploadBytes(storageRef, parsed.blob, {
            contentType: parsed.mime,
            cacheControl: 'public,max-age=31536000',
          }),
          STORAGE_UPLOAD_TIMEOUT_MS
        );
        const downloadUrl = await withTimeout(
          getDownloadURL(storageRef),
          STORAGE_UPLOAD_TIMEOUT_MS
        );
        return downloadUrl;
      }
    } catch (err) {
      console.warn('Firebase Storage upload unavailable, keeping valid compressed image:', err);
    }
  }

  // Never slice base64 strings! Re-compress via canvas tightly so Firestore write units
  // (billed per 1 KiB) stay minimal if Storage is unreachable.
  if (preferPng && preparedSrc.length > 90_000) {
    const compactPng = await recompressPngDataUrlSafely(preparedSrc, 520);
    if (compactPng.length > 90_000) {
      return recompressPngDataUrlSafely(compactPng, 360);
    }
    return compactPng;
  }
  if (!preferPng && preparedSrc.length > 18_000) {
    const compact = await recompressDataUrlSafely(preparedSrc, 320, 0.38);
    if (compact.length > 18_000) {
      return recompressDataUrlSafely(compact, 220, 0.32);
    }
    return compact;
  }
  return preparedSrc;
}

export async function uploadImagesToStorage(
  images: string[] | undefined,
  folderPath: string
): Promise<string[]> {
  if (!Array.isArray(images) || images.length === 0) return [];
  const uploaded = await Promise.all(
    images.map((src, idx) => uploadImageToStorage(src, `${folderPath}/img_${idx + 1}`))
  );
  return uploaded.filter(Boolean);
}

/**
 * Safely deletes Firebase Storage media files associated with purged records.
 * Ignores non-Storage URLs (e.g., inline data URLs) and already-deleted objects.
 */
export async function deleteStorageMediaUrls(
  rawUrls: Array<string | undefined | null>
): Promise<{ attempted: number; deleted: number; failed: number }> {
  const uniqueStorageUrls = Array.from(
    new Set(
      rawUrls
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => u.length > 0 && isStorageDownloadUrl(u))
    )
  );

  if (!firebaseStorage || uniqueStorageUrls.length === 0) {
    return { attempted: uniqueStorageUrls.length, deleted: 0, failed: 0 };
  }

  let deleted = 0;
  let failed = 0;
  const CONCURRENCY = 6;

  for (let i = 0; i < uniqueStorageUrls.length; i += CONCURRENCY) {
    const batch = uniqueStorageUrls.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (url) => {
        try {
          const objectRef = ref(firebaseStorage!, url);
          await withTimeout(deleteObject(objectRef), STORAGE_DELETE_TIMEOUT_MS);
          deleted += 1;
        } catch (err) {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code || '')
              : '';
          if (code === 'storage/object-not-found') {
            deleted += 1;
          } else {
            failed += 1;
          }
        }
      })
    );
  }

  return { attempted: uniqueStorageUrls.length, deleted, failed };
}
