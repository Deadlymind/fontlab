// Packing: deflate as the browser brings it, and ZIP files with several files in them.
import { Bytes } from "./otf/bytes";

export async function deflated(bytes: Uint8Array, format: CompressionFormat = "deflate"): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes.slice()]).stream().pipeThrough(new CompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const table = Uint32Array.from({ length: 256 }, (_, value) => {
  let rest = value;
  for (let bit = 0; bit < 8; bit += 1) rest = rest & 1 ? (rest >>> 1) ^ 0xedb88320 : rest >>> 1;
  return rest;
});
export function crc32(bytes: Uint8Array): number {
  let rest = 0xffffffff;
  for (const byte of bytes) rest = table[(rest ^ byte) & 255] ^ (rest >>> 8);
  return (rest ^ 0xffffffff) >>> 0;
}

/** ZIP is little-endian, so its numbers go in the other way round. */
const low16 = (value: number) => [value & 255, (value >>> 8) & 255];
const low32 = (value: number) => [...low16(value & 0xffff), ...low16(value >>> 16)];

export async function zipped(files: readonly { name: string; bytes: Uint8Array }[], date = new Date()): Promise<Uint8Array<ArrayBuffer>> {
  const time = [...low16((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)), ...low16((Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate())];
  const out = new Bytes();
  const list = new Bytes();
  for (const { name, bytes } of files) {
    const packed = await deflated(bytes, "deflate-raw");
    const title = new TextEncoder().encode(name);
    // Version 2.0, names in UTF-8, deflated.
    const about = [...low16(20), ...low16(0x800), ...low16(8), ...time, ...low32(crc32(bytes)), ...low32(packed.length), ...low32(bytes.length), ...low16(title.length), 0, 0];
    list.u8(0x50, 0x4b, 1, 2, ...low16(20), ...about, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...low32(out.length)).add(title);
    out.u8(0x50, 0x4b, 3, 4, ...about).add(title).add(packed);
  }
  const begin = out.length;
  out.add(list.done()).u8(0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...low16(files.length), ...low16(files.length), ...low32(list.length), ...low32(begin), 0, 0);
  return out.done();
}
