const MAX_ROTATE_DIMENSION_PX = 2048;

function stripWidthQueryParam(urlStr: string): string {
  const [baseAndQuery, hash = ""] = urlStr.split("#");
  const qIndex = baseAndQuery.indexOf("?");
  if (qIndex === -1) return urlStr;
  const base = baseAndQuery.slice(0, qIndex);
  const params = new URLSearchParams(baseAndQuery.slice(qIndex + 1));
  params.delete("w");
  const qs = params.toString();
  const next = qs ? `${base}?${qs}` : base;
  return hash ? `${next}#${hash}` : next;
}

/**
 * Resolves a same-origin full-resolution fetch URL for any property photo
 * so offscreen canvas rotation never triggers cross-origin canvas taint errors.
 */
export function resolveSameOriginImageFetchUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return trimmed;

  if (
    trimmed.startsWith("/api/storage/media/") ||
    trimmed.startsWith("/api/storage/public-shares/") ||
    trimmed.startsWith("/uploads/") ||
    trimmed.startsWith("/api/proxy-image") ||
    trimmed.startsWith("/api/public-image")
  ) {
    return stripWidthQueryParam(trimmed);
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.pathname.startsWith("/api/storage/media/") ||
        parsed.pathname.startsWith("/api/storage/public-shares/") ||
        parsed.pathname.startsWith("/uploads/") ||
        parsed.pathname.startsWith("/api/proxy-image") ||
        parsed.pathname.startsWith("/api/public-image")
      ) {
        return stripWidthQueryParam(`${parsed.pathname}${parsed.search}`);
      }
    } catch {
      // Fall through to proxy wrapper
    }
    return `/api/proxy-image?url=${encodeURIComponent(trimmed)}`;
  }

  return stripWidthQueryParam(trimmed);
}

function decodeImageUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Nu s-a putut încărca fotografia pentru rotire."));
    img.src = src;
  });
}

/**
 * Loads a property image into an untainted HTMLImageElement via same-origin fetch + ObjectURL.
 */
export async function loadImageElementFromUrl(rawUrl: string): Promise<HTMLImageElement> {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    throw new Error("Adresa fotografiei lipsește.");
  }

  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return decodeImageUrl(trimmed);
  }

  const fetchUrl = resolveSameOriginImageFetchUrl(trimmed);
  const response = await fetch(fetchUrl, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`Nu s-a putut descărca fotografia pentru rotire (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await decodeImageUrl(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Renders a loaded HTMLImageElement rotated by 90°, 180°, or 270° clockwise into a JPEG data URL.
 */
export function rotateImageElementToDataUrl(
  img: HTMLImageElement,
  angleDeg: 90 | 180 | 270
): string {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH) {
    throw new Error("Dimensiunile fotografiei sunt invalide.");
  }

  const maxSide = Math.max(natW, natH);
  const scale = maxSide > MAX_ROTATE_DIMENSION_PX ? MAX_ROTATE_DIMENSION_PX / maxSide : 1;
  const drawW = Math.max(1, Math.round(natW * scale));
  const drawH = Math.max(1, Math.round(natH * scale));

  const isQuarterTurn = angleDeg === 90 || angleDeg === 270;
  const canvas = document.createElement("canvas");
  canvas.width = isQuarterTurn ? drawH : drawW;
  canvas.height = isQuarterTurn ? drawW : drawH;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Contextul grafic pentru rotirea imaginii nu este disponibil.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

  return canvas.toDataURL("image/jpeg", 0.92);
}
