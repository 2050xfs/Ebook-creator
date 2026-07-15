import { AssetPackage, StoredAsset } from "../types";

const STORAGE_KEY = 'ai-asset-sprint:library';

/**
 * Downscale a base64 cover so a library of assets fits inside the
 * ~5MB localStorage quota. Full-resolution art stays in memory for exports
 * during the session; the library keeps a working copy.
 */
const compressCover = (dataUrl: string, maxWidth = 640, quality = 0.8): Promise<string> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

export const loadLibrary = (): StoredAsset[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("Failed to load library:", error);
    return [];
  }
};

export const saveToLibrary = async (asset: AssetPackage): Promise<void> => {
  const stored: StoredAsset = {
    ...asset,
    coverImageBase64: asset.coverImageBase64 ? await compressCover(asset.coverImageBase64) : null,
    createdAt: new Date(asset.createdAt).toISOString(),
  };

  const library = loadLibrary().filter(item => item.id !== asset.id);
  library.unshift(stored);

  // If quota is exceeded, drop the oldest assets until the save fits.
  for (let attempt = library.length; attempt > 0; attempt--) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(library.slice(0, attempt)));
      return;
    } catch (error) {
      if (attempt === 1) {
        console.error("Failed to save asset to library:", error);
        return;
      }
    }
  }
};

export const deleteFromLibrary = (id: string): StoredAsset[] => {
  const library = loadLibrary().filter(item => item.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
  } catch (error) {
    console.error("Failed to update library:", error);
  }
  return library;
};

export const storedToAsset = (stored: StoredAsset): AssetPackage => ({
  ...stored,
  salesAssets: stored.salesAssets ?? null,
  createdAt: new Date(stored.createdAt),
});
