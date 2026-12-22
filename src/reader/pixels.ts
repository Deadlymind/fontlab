// Pictures as pixels, for the reader of paper sheets and for tracing.

export type Pixels = { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray };

/** A canvas to read from, on the page or in a worker. */
const contextOf = (width: number, height: number): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null => {
  if (typeof document === "undefined") return new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d", { willReadFrequently: true });
};

/** Decodes a picture, the right way up and with its longer side at most `limit` pixels. */
export async function pixelsOf(source: Blob, limit: number): Promise<Pixels> {
  const picture = await createImageBitmap(source, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, limit / Math.max(picture.width, picture.height));
    const width = Math.max(1, Math.round(picture.width * scale));
    const height = Math.max(1, Math.round(picture.height * scale));
    const context = contextOf(width, height);
    if (!context) throw new Error("This browser cannot read pictures.");
    // Transparent places are paper.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, 0, 0, width, height);
    return { width, height, data: context.getImageData(0, 0, width, height).data };
  } finally {
    picture.close();
  }
}
