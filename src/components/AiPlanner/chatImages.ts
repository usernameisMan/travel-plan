export const MAX_CHAT_IMAGES = 4;

/** Full-size copy for the model and a small one to show in the chat and keep in localStorage */
export interface ChatImage {
  full: string;
  thumb: string;
}

// Vercel rejects request bodies over 4.5 MB, so four images have to fit in one message
const MAX_FULL_CHARS = 900_000;
const MAX_FULL_SIDE = 2048;
const MAX_THUMB_SIDE = 320;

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
      reject(new Error(`Cannot read image: ${file.type || "unknown type"}`));
    };
    img.src = url;
  });
}

function toJpeg(img: HTMLImageElement, maxSide: number, quality: number): string {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");
  // JPEG has no transparency; without this, transparent screenshots turn black
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}

export async function prepareChatImage(file: File): Promise<ChatImage> {
  const img = await loadImage(file);
  if (!img.naturalWidth || !img.naturalHeight) throw new Error("Image has no size");

  let side = MAX_FULL_SIDE;
  let full = toJpeg(img, side, 0.85);
  while (full.length > MAX_FULL_CHARS && side > 600) {
    side = Math.round(side * 0.8);
    full = toJpeg(img, side, 0.75);
  }
  if (full.length > MAX_FULL_CHARS) throw new Error("Image is too large");
  return { full, thumb: toJpeg(img, MAX_THUMB_SIDE, 0.7) };
}
