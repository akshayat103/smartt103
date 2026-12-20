/**
 * Compresses raster image files on the client before uploading to Supabase Storage.
 * - Leaves non-image files (e.g. PDFs) and small files (< 120 KB) untouched.
 * - Scales down images larger than maxDimension (default 1600px) and re-encodes
 *   as JPEG at quality 0.82 (virtually lossless visually, ~80-90% smaller).
 * - Falls back to the original file if compression fails or doesn't shrink it.
 */
export async function compressImageForUpload(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<File> {
  if (
    !file.type.startsWith("image/") ||
    file.type === "image/svg+xml" ||
    file.type === "image/gif" ||
    file.size < 120 * 1024
  ) {
    return file;
  }

  const maxDimension = options?.maxDimension ?? 1600;
  const quality = options?.quality ?? 0.82;

  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = dataUrl;
    });

    const longestSide = Math.max(img.width, img.height);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    // Fill white background in case PNG has transparency before converting to JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality)
    );

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  }
}
