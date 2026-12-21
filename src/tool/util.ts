export function download(
  data: string | Blob,
  name: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(
    typeof data === "string" ? new Blob([data], { type }) : data,
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
export function raster(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Image too large"))),
      "image/png",
    ),
  );
}
export async function image(src: string) {
  const im = new Image();
  im.src = src;
  await im.decode();
  return im;
}
export async function svgImage(svg: string) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    return await image(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
