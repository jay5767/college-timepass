import { isCustomAvatarDataUrl } from "@ctp/shared";

export const CUSTOM_AVATAR_STORAGE_KEY = "ctp-custom-avatar-photo";

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read this image file."));
    img.src = src;
  });
}

/**
 * Center-crops an uploaded image into a square and compresses it into a compact
 * JPEG/WebP data URL guaranteed to stay well under MAX_CUSTOM_AVATAR_LENGTH.
 */
export async function processCustomAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (JPG, PNG, or WebP).");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("Image file is too large (max 15 MB).");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error("Invalid image dimensions.");
    }

    const cropSize = Math.min(srcW, srcH);
    const sx = Math.floor((srcW - cropSize) / 2);
    const sy = Math.floor((srcH - cropSize) / 2);

    const attempts: Array<{ size: number; mime: "image/webp" | "image/jpeg"; quality: number }> = [
      { size: 128, mime: "image/webp", quality: 0.84 },
      { size: 128, mime: "image/jpeg", quality: 0.82 },
      { size: 112, mime: "image/jpeg", quality: 0.72 },
      { size: 96, mime: "image/jpeg", quality: 0.6 },
      { size: 72, mime: "image/jpeg", quality: 0.5 },
    ];

    for (const { size, mime, quality } of attempts) {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas is unavailable in this browser.");
      ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, size, size);
      const encoded = canvas.toDataURL(mime, quality);
      if (isCustomAvatarDataUrl(encoded)) {
        return encoded;
      }
    }

    throw new Error("Could not compress image small enough for multiplayer sync.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function loadSavedCustomAvatar(): string | null {
  try {
    const raw = localStorage.getItem(CUSTOM_AVATAR_STORAGE_KEY);
    return isCustomAvatarDataUrl(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveCustomAvatar(dataUrl: string | null): void {
  try {
    if (dataUrl && isCustomAvatarDataUrl(dataUrl)) {
      localStorage.setItem(CUSTOM_AVATAR_STORAGE_KEY, dataUrl);
    } else {
      localStorage.removeItem(CUSTOM_AVATAR_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota issues cleanly.
  }
}
