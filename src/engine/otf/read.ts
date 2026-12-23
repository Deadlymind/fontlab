// Reads a font file the way the OpenType specification describes it, for the tests only. Nothing here comes
// from the code that writes fonts. Whatever breaks a rule of the specification ends up in `problems`.

export type Dot = { readonly x: number; readonly y: number; readonly on: boolean };
/** One closed outline as straight pieces, close enough to its curves for measuring. */
export type Ring = readonly (readonly [number, number])[];
type Edges = { left: number; bottom: number; right: number; top: number };
export type ReadGlyph = { readonly advance: number; readonly bearing: number; readonly rings: readonly Ring[]; readonly points: number };
export type ReadFont = {
  readonly problems: string[];
  readonly kind: "otf" | "ttf";
  readonly tables: ReadonlyMap<string, DataView>;
  readonly glyphs: readonly ReadGlyph[];
  readonly names: ReadonlyMap<number, string>;
  readonly codes: ReadonlyMap<number, number>;
  readonly metrics: Readonly<Record<string, number>>;
  /** What is added between two glyphs. */
  readonly kern: (first: number, second: number) => number;
  /** The glyphs after the contextual alternates have done their work. */
  readonly shaped: (glyphs: readonly number[]) => number[];
};

const tagOf = (view: DataView, at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
const sumOf = (bytes: Uint8Array): number => {
  let sum = 0;
  for (let at = 0; at < bytes.length; at += 4) sum = (sum + (bytes[at] ?? 0) * 0x1000000 + (((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0))) % 0x100000000;
  return sum;
};
/** The three numbers in front of a list that is searched by halving. */
const search = (count: number, size: number) => {
  const step = Math.floor(Math.log2(count));
  return [2 ** step * size, step, (count - 2 ** step) * size];
};
const curve = (ring: [number, number][], points: readonly (readonly [number, number])[]) => {
  const from = ring[ring.length - 1];
  const all = [from, ...points];
  for (let step = 1; step <= 12; step += 1) {
    let now = all.map(([x, y]) => [x, y] as [number, number]);
    while (now.length > 1) now = now.slice(1).map(([x, y], at) => [now[at][0] + ((x - now[at][0]) * step) / 12, now[at][1] + ((y - now[at][1]) * step) / 12]);
    ring.push(now[0]);
  }
};
export const areaOf = (ring: Ring): number => ring.reduce((sum, [x, y], at) => sum + ring[(at + ring.length - 1) % ring.length][0] * y - x * ring[(at + ring.length - 1) % ring.length][1], 0) / 2;
export const boxOfRings = (rings: readonly Ring[]): Edges => {
  const all = rings.flat();
  return { left: Math.min(...all.map(([x]) => x)), right: Math.max(...all.map(([x]) => x)), bottom: Math.min(...all.map(([, y]) => y)), top: Math.max(...all.map(([, y]) => y)) };
};
/** How often a ring runs around a place. */
export const windingAt = (rings: readonly Ring[], x: number, y: number): number => {
  let winding = 0;
  for (const ring of rings) {
    ring.forEach(([bx, by], at) => {
      const [ax, ay] = ring[(at + ring.length - 1) % ring.length];
      if (ay <= y === by <= y) return;
      if (ax + ((y - ay) / (by - ay)) * (bx - ax) > x) winding += by > ay ? 1 : -1;
    });
  }
  return winding;
};

export function readFont(file: Uint8Array): ReadFont {
  const problems: string[] = [];
  const must = (right: boolean, problem: string) => {
    if (!right) problems.push(problem);
  };
  const whole = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const version = whole.getUint32(0);
  must(version === 0x4f54544f || version === 0x00010000, "unknown kind of file");
  const kind = version === 0x4f54544f ? "otf" : "ttf";
  const count = whole.getUint16(4);
  must([6, 8, 10].map((at) => whole.getUint16(at)).join() === search(count, 16).join(), "the search numbers of the table directory are wrong");

  // Table directory
  const tables = new Map<string, DataView>();
  const places: [from: number, to: number][] = [[0, 12 + count * 16]];
  let last = "";
  for (let which = 0; which < count; which += 1) {
    const at = 12 + which * 16;
    const tag = tagOf(whole, at);
    const [sum, from, length] = [4, 8, 12].map((more) => whole.getUint32(at + more));
    must(tag > last, `${tag} is out of order`);
    last = tag;
    must(from % 4 === 0, `${tag} does not begin at a multiple of four`);
    must(from + length <= file.length, `${tag} reaches beyond the end of the file`);
    const bytes = file.slice(from, from + length);
    if (tag === "head") bytes.fill(0, 8, 12);
    must(sumOf(bytes) === sum, `the checksum of ${tag} is wrong`);
    places.push([from, from + length]);
    for (let pad = from + length; pad % 4 && pad < file.length; pad += 1) must(file[pad] === 0, `${tag} is not filled up with zeros`);
    tables.set(tag, new DataView(file.buffer, file.byteOffset + from, length));
  }
  places.sort((a, b) => a[0] - b[0]);
  places.forEach(([from], at) => {
    if (at) must(from === (places[at - 1][1] + 3) >> 2 << 2, "there is a gap or an overlap between two tables");
  });
  must(file.length === (places[places.length - 1][1] + 3) >> 2 << 2, "there is something behind the last table");
  must(sumOf(file) === 0xb1b0afba, "the checksum of the whole file is wrong");
  const table = (tag: string): DataView => {
    const found = tables.get(tag);
    if (!found) throw new Error(`${tag} is missing`);
    return found;
  };
  for (const tag of ["OS/2", "cmap", "head", "hhea", "hmtx", "maxp", "name", "post", ...(kind === "otf" ? ["CFF "] : ["glyf", "loca"])]) must(tables.has(tag), `${tag} is missing`);

  // Heads and measures
  const head = table("head");
  must(head.byteLength === 54, "head has the wrong length");
  must(head.getUint32(0) === 0x00010000 && head.getUint32(12) === 0x5f0f3cf5, "head has no magic number");
  const maxp = table("maxp");
  must(maxp.getUint32(0) === (kind === "otf" ? 0x00005000 : 0x00010000) && maxp.byteLength === (kind === "otf" ? 6 : 32), "maxp has the wrong version");
  const glyphCount = maxp.getUint16(4);
  const hhea = table("hhea");
  must(hhea.byteLength === 36 && hhea.getUint32(0) === 0x00010000 && hhea.getInt16(32) === 0, "hhea has the wrong shape");
  for (let at = 24; at < 32; at += 2) must(hhea.getInt16(at) === 0, "a reserved field of hhea is used");
  const longs = hhea.getUint16(34);
  const hmtx = table("hmtx");
  must(longs > 0 && longs <= glyphCount && hmtx.byteLength === longs * 4 + (glyphCount - longs) * 2, "hmtx has the wrong length");
  const os2 = table("OS/2");
  must(os2.getUint16(0) === 4 && os2.byteLength === 96, "OS/2 is not version 4");
  const post = table("post");
  must([0x00020000, 0x00030000].includes(post.getUint32(0)) && (post.getUint32(0) !== 0x00030000 || post.byteLength === 32), "post has the wrong version");
  const metrics = {
    unitsPerEm: head.getUint16(18), left: head.getInt16(36), bottom: head.getInt16(38), right: head.getInt16(40), top: head.getInt16(42), macStyle: head.getUint16(44), flags: head.getUint16(16), longLoca: head.getInt16(50), revision: head.getUint32(4) / 65536,
    created: head.getUint32(20) * 2 ** 32 + head.getUint32(24), modified: head.getUint32(28) * 2 ** 32 + head.getUint32(32),
    ascender: hhea.getInt16(4), descender: hhea.getInt16(6), lineGap: hhea.getInt16(8), widest: hhea.getUint16(10), leastLeft: hhea.getInt16(12), leastRight: hhea.getInt16(14), extent: hhea.getInt16(16),
    average: os2.getInt16(2), weight: os2.getUint16(4), width: os2.getUint16(6), licence: os2.getUint16(8), selection: os2.getUint16(62), firstCode: os2.getUint16(64), lastCode: os2.getUint16(66),
    typoAscender: os2.getInt16(68), typoDescender: os2.getInt16(70), typoLineGap: os2.getInt16(72), winAscent: os2.getUint16(74), winDescent: os2.getUint16(76), codePages: os2.getUint32(78), xHeight: os2.getInt16(86), capHeight: os2.getInt16(88), breakCode: os2.getUint16(92), context: os2.getUint16(94),
    underline: post.getInt16(8), underlineThickness: post.getInt16(10), slant: post.getInt32(4) / 65536, panoseKind: os2.getUint8(32), panoseWeight: os2.getUint8(34),
  };
  must(metrics.unitsPerEm >= 16 && metrics.unitsPerEm <= 16384, "impossible units per em");
  // Bold and italic are said twice and have to agree.
  must(Boolean(metrics.macStyle & 1) === Boolean(metrics.selection & 32) && Boolean(metrics.macStyle & 2) === Boolean(metrics.selection & 1), "head and OS/2 disagree about bold or italic");
  must(!(metrics.selection & 64) || !(metrics.selection & 33), "regular and bold at once");
  must(Boolean(metrics.selection & 97), "neither regular nor bold nor italic");

  // Names
  const name = table("name");
  const names = new Map<number, string>();
  const strings = name.getUint16(4);
  let order = "";
  must(name.getUint16(0) === 0, "name has a version other than 0");
  for (let which = 0; which < name.getUint16(2); which += 1) {
    const [platform, encoding, language, id, length, from] = [0, 2, 4, 6, 8, 10].map((more) => name.getUint16(6 + which * 12 + more));
    const key = [platform, encoding, language, id].map((value) => String(value).padStart(5, "0")).join();
    must(key > order, "the names are out of order");
    order = key;
    must(strings + from + length <= name.byteLength, `name ${id} reaches beyond its table`);
    if (platform !== 3 || encoding !== 1) continue;
    let text = "";
    for (let at = 0; at < length; at += 2) text += String.fromCharCode(name.getUint16(strings + from + at));
    must(text.length > 0, `name ${id} is empty`);
    names.set(id, text);
  }
  for (const id of [1, 2, 3, 4, 5, 6]) must(names.has(id), `name ${id} is missing`);
  must(/^[!-~]{1,63}$/.test(names.get(6) ?? "") && !/[[\](){}<>/%]/.test(names.get(6) ?? ""), "the PostScript name has characters it must not have");
  must(["Regular", "Bold", "Italic", "Bold Italic"].includes(names.get(2) ?? ""), "name 2 is not one of the four styles that old programs know");
  must((names.get(2) === "Bold") === Boolean(metrics.selection & 32), "name 2 and OS/2 disagree about bold");
  must(/^Version \d+\.\d+/.test(names.get(5) ?? ""), "name 5 is not a version");

  // Characters
  const cmap = table("cmap");
  const codes = new Map<number, number>();
  let before = "";
  for (let which = 0; which < cmap.getUint16(2); which += 1) {
    const [platform, encoding, at] = [cmap.getUint16(4 + which * 8), cmap.getUint16(6 + which * 8), cmap.getUint32(8 + which * 8)];
    const key = `${platform}.${String(encoding).padStart(3, "0")}`;
    must(key > before, "the character maps are out of order");
    before = key;
    const own = new Map<number, number>();
    const format = cmap.getUint16(at);
    if (format === 4) {
      const segments = cmap.getUint16(at + 6) / 2;
      must(cmap.getUint16(at + 2) === 16 + segments * 8, "character map 4 has the wrong length");
      must([8, 10, 12].map((more) => cmap.getUint16(at + more)).join() === search(segments, 2).join(), "the search numbers of character map 4 are wrong");
      let beforeEnd = -1;
      for (let one = 0; one < segments; one += 1) {
        const end = cmap.getUint16(at + 14 + one * 2);
        const start = cmap.getUint16(at + 16 + segments * 2 + one * 2);
        const delta = cmap.getUint16(at + 16 + segments * 4 + one * 2);
        const range = cmap.getUint16(at + 16 + segments * 6 + one * 2);
        must(start > beforeEnd && end >= start, "the pieces of character map 4 are out of order");
        must(range === 0, "character map 4 uses a list of glyphs");
        beforeEnd = end;
        for (let code = start; code <= end; code += 1) if ((code + delta) & 0xffff) own.set(code, (code + delta) & 0xffff);
      }
      must(beforeEnd === 0xffff, "character map 4 does not end with 0xFFFF");
    } else if (format === 12) {
      let beforeEnd = -1;
      for (let one = 0; one < cmap.getUint32(at + 12); one += 1) {
        const [start, end, glyph] = [0, 4, 8].map((more) => cmap.getUint32(at + 16 + one * 12 + more));
        must(start > beforeEnd && end >= start, "the pieces of character map 12 are out of order");
        beforeEnd = end;
        for (let code = start; code <= end; code += 1) own.set(code, glyph + code - start);
      }
      must(cmap.getUint32(at + 4) === 16 + cmap.getUint32(at + 12) * 12, "character map 12 has the wrong length");
    } else problems.push(`character map of format ${format}`);
    for (const [code, glyph] of own) {
      must(glyph < glyphCount, `character ${code.toString(16)} leads to a glyph that is not there`);
      must((codes.get(code) ?? glyph) === glyph, `two maps disagree about ${code.toString(16)}`);
      codes.set(code, glyph);
    }
    if (format === 12) must([...codes.keys()].every((code) => own.has(code)), "the long character map lacks something that the short one has");
  }
  const sorted = [...codes.keys()].sort((a, b) => a - b);
  must(metrics.firstCode === Math.min(0xffff, sorted[0]) && metrics.lastCode === Math.min(0xffff, sorted[sorted.length - 1]), "OS/2 names the wrong first or last character");

  // Outlines. In a TrueType file every glyph has a box around all its points, in the other kind its edge has to be measured.
  const drawn = kind === "otf" ? postScriptGlyphs(table("CFF "), glyphCount, problems) : trueTypeGlyphs(table("glyf"), table("loca"), metrics.longLoca, glyphCount, maxp, problems);
  const off = kind === "otf" ? 1 : 0;
  const near = (found: number, right: number, what: string) => must(Math.abs(found - right) <= off, `${what} is ${found}, not ${Math.round(right)}`);
  const boxes = drawn.map(({ rings, box }) => box ?? (rings.length ? boxOfRings(rings) : null));
  const glyphs = drawn.map(({ rings, points, width }, id): ReadGlyph => {
    const advance = hmtx.getUint16(Math.min(id, longs - 1) * 4);
    const bearing = id < longs ? hmtx.getInt16(id * 4 + 2) : hmtx.getInt16(longs * 4 + (id - longs) * 2);
    if (width !== undefined) must(width === advance, `glyph ${id} has two widths: ${width} and ${advance}`);
    // Many programs move a glyph when its left edge here is not the one of its outline.
    near(bearing, boxes[id]?.left ?? 0, `the left edge of glyph ${id}`);
    return { advance, bearing, rings, points };
  });
  const inked = glyphs.filter((_, id) => boxes[id]);
  const all = boxes.filter((box) => box !== null);
  near(metrics.left, Math.min(...all.map(({ left }) => left)), "head.xMin");
  near(metrics.bottom, Math.min(...all.map(({ bottom }) => bottom)), "head.yMin");
  near(metrics.right, Math.max(...all.map(({ right }) => right)), "head.xMax");
  near(metrics.top, Math.max(...all.map(({ top }) => top)), "head.yMax");
  near(metrics.widest, Math.max(...glyphs.map(({ advance }) => advance)), "hhea.advanceWidthMax");
  near(metrics.leastLeft, Math.min(...all.map(({ left }) => left)), "hhea.minLeftSideBearing");
  near(metrics.leastRight, Math.min(...inked.map(({ advance }, at) => advance - all[at].right)), "hhea.minRightSideBearing");
  near(metrics.extent, Math.max(...all.map(({ right }) => right)), "hhea.xMaxExtent");
  const wide = glyphs.filter(({ advance }) => advance > 0);
  must(Math.abs(metrics.average - wide.reduce((sum, { advance }) => sum + advance, 0) / wide.length) <= 0.5, "OS/2.xAvgCharWidth is not the average width");
  must(metrics.winAscent >= metrics.top && metrics.winDescent >= -metrics.bottom, "Windows would cut off ink above or below");

  const kern = tables.has("GPOS") ? kernIn(table("GPOS"), glyphCount, problems) : () => 0;
  const shaped = tables.has("GSUB") ? turnsIn(table("GSUB"), glyphCount, problems) : (all: readonly number[]) => [...all];
  return { problems, kind, tables, glyphs, names, codes, metrics, kern, shaped };
}

type Drawn = { rings: Ring[]; points: number; box?: Edges; width?: number };

function trueTypeGlyphs(glyf: DataView, loca: DataView, long: number, count: number, maxp: DataView, problems: string[]): Drawn[] {
  const at = (id: number) => (long ? loca.getUint32(id * 4) : loca.getUint16(id * 2) * 2);
  if (loca.byteLength !== (count + 1) * (long ? 4 : 2)) problems.push("loca has the wrong length");
  let [mostPoints, mostContours] = [0, 0];
  const out: Drawn[] = [];
  const read = (id: number): Drawn => {
    const [from, to] = [at(id), at(id + 1)];
    if (to < from || to > glyf.byteLength) problems.push(`glyph ${id} lies outside of glyf`);
    if (to === from) return { rings: [], points: 0 };
    const contours = glyf.getInt16(from);
    const box = { left: glyf.getInt16(from + 2), bottom: glyf.getInt16(from + 4), right: glyf.getInt16(from + 6), top: glyf.getInt16(from + 8) };
    if (contours <= 0) {
      problems.push(`glyph ${id} is made of others or empty`);
      return { rings: [], points: 0, box };
    }
    let place = from + 10;
    const ends: number[] = [];
    for (let one = 0; one < contours; one += 1, place += 2) ends.push(glyf.getUint16(place));
    ends.forEach((end, one) => {
      if (end <= (ends[one - 1] ?? -1)) problems.push(`the contours of glyph ${id} are out of order`);
    });
    place += 2 + glyf.getUint16(place);
    const points = ends[ends.length - 1] + 1;
    const flags: number[] = [];
    while (flags.length < points) {
      const flag = glyf.getUint8(place++);
      flags.push(flag);
      if (flag & 128) problems.push(`glyph ${id} uses a reserved flag`);
      if (flag & 8) for (let more = glyf.getUint8(place++); more > 0; more -= 1) flags.push(flag);
    }
    const axis = (short: number, same: number) => {
      let value = 0;
      return flags.map((flag) => {
        if (flag & short) value += flag & same ? glyf.getUint8(place++) : -glyf.getUint8(place++);
        else if (!(flag & same)) {
          value += glyf.getInt16(place);
          place += 2;
        }
        return value;
      });
    };
    const xs = axis(2, 16);
    const ys = axis(4, 32);
    if (place > to || to - place > 3) problems.push(`glyph ${id} does not end where it should`);
    if ([Math.min(...xs) - box.left, Math.min(...ys) - box.bottom, Math.max(...xs) - box.right, Math.max(...ys) - box.top].some(Boolean)) problems.push(`the box of glyph ${id} is not the one around its points`);
    const rings = ends.map((end, one) => {
      const dots: Dot[] = [];
      for (let point = (ends[one - 1] ?? -1) + 1; point <= end; point += 1) dots.push({ x: xs[point], y: ys[point], on: Boolean(flags[point] & 1) });
      return quadratic(dots);
    });
    mostPoints = Math.max(mostPoints, points);
    mostContours = Math.max(mostContours, contours);
    return { rings, points, box };
  };
  for (let id = 0; id < count; id += 1) out.push(read(id));
  if (at(count) !== glyf.byteLength) problems.push("loca does not end with glyf");
  if (maxp.getUint16(6) !== mostPoints || maxp.getUint16(8) !== mostContours) problems.push(`maxp counts ${maxp.getUint16(6)} points and ${maxp.getUint16(8)} contours, there are ${mostPoints} and ${mostContours}`);
  if (![1, 2].includes(maxp.getUint16(14))) problems.push("maxp has an impossible number of zones");
  return out;
}

/** Between two handles stands a point that the file leaves out. */
function quadratic(dots: readonly Dot[]): Ring {
  const all: Dot[] = [];
  dots.forEach((dot, at) => {
    const next = dots[(at + 1) % dots.length];
    all.push(dot);
    if (!dot.on && !next.on) all.push({ x: (dot.x + next.x) / 2, y: (dot.y + next.y) / 2, on: true });
  });
  const first = all.findIndex(({ on }) => on);
  const ring: [number, number][] = [[all[first].x, all[first].y]];
  for (let step = 1; step <= all.length; step += 1) {
    const dot = all[(first + step) % all.length];
    if (dot.on) {
      ring.push([dot.x, dot.y]);
      continue;
    }
    const after = all[(first + step + 1) % all.length];
    curve(ring, [[dot.x, dot.y], [after.x, after.y]]);
    step += 1;
  }
  return closed(ring);
}
const closed = (ring: [number, number][]): Ring => {
  const [x, y] = ring[ring.length - 1];
  return ring.length > 1 && x === ring[0][0] && y === ring[0][1] ? ring.slice(0, -1) : ring;
};

function postScriptGlyphs(cff: DataView, count: number, problems: string[]): Drawn[] {
  const index = (at: number): { items: [number, number][]; end: number } => {
    const items = cff.getUint16(at);
    if (!items) return { items: [], end: at + 2 };
    const size = cff.getUint8(at + 2);
    const offset = (one: number) => {
      let value = 0;
      for (let byte = 0; byte < size; byte += 1) value = value * 256 + cff.getUint8(at + 3 + one * size + byte);
      return value;
    };
    const base = at + 3 + (items + 1) * size - 1;
    if (offset(0) !== 1) problems.push("a list in CFF does not begin at 1");
    return { items: Array.from({ length: items }, (_, one): [number, number] => [base + offset(one), base + offset(one + 1)]), end: base + offset(items) };
  };
  const dictionary = (from: number, to: number) => {
    const out = new Map<number, number[]>();
    let stack: number[] = [];
    for (let at = from; at < to; ) {
      const byte = cff.getUint8(at++);
      if (byte <= 21) {
        const operator = byte === 12 ? 1200 + cff.getUint8(at++) : byte;
        out.set(operator, stack);
        stack = [];
      } else if (byte === 28) {
        stack.push(cff.getInt16(at));
        at += 2;
      } else if (byte === 29) {
        stack.push(cff.getInt32(at));
        at += 4;
      } else if (byte >= 32 && byte <= 246) stack.push(byte - 139);
      else if (byte >= 247 && byte <= 250) stack.push((byte - 247) * 256 + cff.getUint8(at++) + 108);
      else if (byte >= 251 && byte <= 254) stack.push(-(byte - 251) * 256 - cff.getUint8(at++) - 108);
      else problems.push(`unknown number ${byte} in a CFF dictionary`);
    }
    return out;
  };
  if (cff.getUint8(0) !== 1) problems.push("CFF has the wrong version");
  const nameList = index(cff.getUint8(2));
  const topList = index(nameList.end);
  const stringList = index(topList.end);
  const globals = index(stringList.end);
  if (nameList.items.length !== 1 || topList.items.length !== 1 || globals.items.length) problems.push("CFF holds more than one font");
  const top = dictionary(...topList.items[0]);
  const chars = index(top.get(17)?.[0] ?? 0);
  if (chars.items.length !== count) problems.push(`CFF has ${chars.items.length} glyphs, maxp ${count}`);
  const charset = top.get(15)?.[0] ?? 0;
  // Every glyph has a name of its own.
  const named = new Set<number>();
  const format = cff.getUint8(charset);
  for (let at = charset + 1, seen = 1; seen < count; ) {
    const first = cff.getUint16(at);
    const more = format === 2 ? cff.getUint16(at + 2) : cff.getUint8(at + 2);
    at += format === 2 ? 4 : 3;
    if (format !== 1 && format !== 2) {
      problems.push("unknown list of names in CFF");
      break;
    }
    for (let one = 0; one <= more; one += 1, seen += 1) named.add(first + one);
  }
  if (named.size !== count - 1 || Math.max(...named) >= 391 + stringList.items.length) problems.push("the names of the glyphs in CFF are wrong");
  const strings = stringList.items.map(([from, to]) => String.fromCharCode(...Array.from({ length: to - from }, (_, at) => cff.getUint8(from + at))));
  if (new Set(strings.slice(3)).size !== strings.length - 3) problems.push("two glyphs have the same name");
  if (strings.slice(3).some((text) => !/^[A-Za-z_][\w.]{0,62}$/.test(text))) problems.push("a glyph has a name with characters it must not have");
  const [size, from] = top.get(18) ?? [0, 0];
  const hidden = dictionary(from, from + size);
  const nominal = hidden.get(21)?.[0] ?? 0;
  const usual = hidden.get(20)?.[0] ?? 0;
  const subs = hidden.has(19) ? index(from + (hidden.get(19)?.[0] ?? 0)).items : [];
  const bias = subs.length < 1240 ? 107 : subs.length < 33900 ? 1131 : 32768;

  return chars.items.map(([begin, end], id): Drawn => {
    let stack: number[] = [];
    let width: number | undefined;
    let [x, y] = [0, 0];
    let points = 0;
    const rings: [number, number][][] = [];
    let done = false;
    const run = (first: number, last: number, depth: number) => {
      for (let at = first; at < last && !done; ) {
        const byte = cff.getUint8(at++);
        if (byte === 28) {
          stack.push(cff.getInt16(at));
          at += 2;
        } else if (byte >= 32 && byte <= 246) stack.push(byte - 139);
        else if (byte >= 247 && byte <= 250) stack.push((byte - 247) * 256 + cff.getUint8(at++) + 108);
        else if (byte >= 251 && byte <= 254) stack.push(-(byte - 251) * 256 - cff.getUint8(at++) - 108);
        else if (byte === 21) {
          if (width === undefined) width = stack.length > 2 ? nominal + (stack.shift() ?? 0) : usual;
          if (stack.length !== 2) problems.push(`glyph ${id}: a move with ${stack.length} numbers`);
          x += stack[0];
          y += stack[1];
          rings.push([[x, y]]);
          points += 1;
          stack = [];
        } else if (byte === 5) {
          if (!stack.length || stack.length % 2) problems.push(`glyph ${id}: lines with ${stack.length} numbers`);
          for (let one = 0; one < stack.length; one += 2) {
            x += stack[one];
            y += stack[one + 1];
            rings[rings.length - 1].push([x, y]);
            points += 1;
          }
          stack = [];
        } else if (byte === 8) {
          if (!stack.length || stack.length % 6) problems.push(`glyph ${id}: curves with ${stack.length} numbers`);
          for (let one = 0; one < stack.length; one += 6) {
            const [ax, ay] = [x + stack[one], y + stack[one + 1]];
            const [bx, by] = [ax + stack[one + 2], ay + stack[one + 3]];
            [x, y] = [bx + stack[one + 4], by + stack[one + 5]];
            curve(rings[rings.length - 1], [[ax, ay], [bx, by], [x, y]]);
            points += 1;
          }
          stack = [];
        } else if (byte === 10) {
          const which = (stack.pop() ?? 0) + bias;
          if (!subs[which] || depth > 9) problems.push(`glyph ${id} calls something that is not there`);
          else run(...subs[which], depth + 1);
        } else if (byte === 11) return;
        else if (byte === 14) {
          if (width === undefined) width = stack.length ? nominal + stack[0] : usual;
          done = true;
        } else problems.push(`glyph ${id}: unknown operator ${byte}`);
        if (stack.length > 48) problems.push(`glyph ${id}: more than 48 numbers at once`);
      }
    };
    run(begin, end, 0);
    if (!done) problems.push(`glyph ${id} does not end`);
    return { rings: rings.map(closed), points, width };
  });
}

/** Glyphs that a coverage table lists, in its order. */
function covered(view: DataView, at: number): number[] {
  if (view.getUint16(at) === 1) return Array.from({ length: view.getUint16(at + 2) }, (_, one) => view.getUint16(at + 4 + one * 2));
  return Array.from({ length: view.getUint16(at + 2) }, (_, one) => [view.getUint16(at + 4 + one * 6), view.getUint16(at + 6 + one * 6)]).flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, more) => first + more));
}
const ascending = (values: readonly number[]) => values.every((value, at) => !at || value > values[at - 1]);

/** The lookups that a feature uses in both scripts, and where they stand. */
function lookupsOf(view: DataView, feature: string, problems: string[]): { used: number[]; all: { kind: number; tables: number[] }[] } {
  if (view.getUint32(0) !== 0x00010000) problems.push(`${feature}: wrong version`);
  const [scripts, features, lookups] = [4, 6, 8].map((at) => view.getUint16(at));
  const used = new Set<string>();
  for (let one = 0; one < view.getUint16(scripts); one += 1) {
    const script = scripts + view.getUint16(scripts + 6 + one * 6);
    const settings = script + view.getUint16(script);
    const chosen = Array.from({ length: view.getUint16(settings + 4) }, (_, which) => view.getUint16(settings + 6 + which * 2));
    used.add(chosen.flatMap((which) => {
      const at = features + 2 + which * 6;
      if (tagOf(view, at) !== feature) return [];
      const place = features + view.getUint16(at + 4);
      return Array.from({ length: view.getUint16(place + 2) }, (_, more) => view.getUint16(place + 4 + more * 2));
    }).join());
  }
  if (used.size !== 1) problems.push(`${feature}: the scripts do not share it`);
  const all = Array.from({ length: view.getUint16(lookups) }, (_, one) => {
    const at = lookups + view.getUint16(lookups + 2 + one * 2);
    return { kind: view.getUint16(at), tables: Array.from({ length: view.getUint16(at + 4) }, (_, which) => at + view.getUint16(at + 6 + which * 2)) };
  });
  return { used: [...used][0]?.split(",").filter(Boolean).map(Number) ?? [], all };
}

function kernIn(gpos: DataView, count: number, problems: string[]): (first: number, second: number) => number {
  const { used, all } = lookupsOf(gpos, "kern", problems);
  const classes = (at: number): Map<number, number> => {
    const out = new Map<number, number>();
    let last = -1;
    if (gpos.getUint16(at) !== 2) problems.push("kern: unknown list of classes");
    for (let one = 0; one < gpos.getUint16(at + 2); one += 1) {
      const [from, to, group] = [0, 2, 4].map((more) => gpos.getUint16(at + 4 + one * 6 + more));
      if (from <= last || to < from || to >= count) problems.push("kern: the classes are out of order");
      last = to;
      for (let glyph = from; glyph <= to; glyph += 1) out.set(glyph, group);
    }
    return out;
  };
  const subtables = used.flatMap((which) => all[which].tables.map((at) => {
    if (all[which].kind !== 2 || gpos.getUint16(at) !== 2 || gpos.getUint16(at + 4) !== 4 || gpos.getUint16(at + 6)) problems.push("kern: not a table for pairs of classes");
    const glyphs = covered(gpos, at + gpos.getUint16(at + 2));
    if (!ascending(glyphs)) problems.push("kern: the covered glyphs are out of order");
    const [first, second] = [classes(at + gpos.getUint16(at + 8)), classes(at + gpos.getUint16(at + 10))];
    const [rows, columns] = [gpos.getUint16(at + 12), gpos.getUint16(at + 14)];
    if (Math.max(...first.values()) >= rows || Math.max(...second.values()) >= columns) problems.push("kern: a class without a row");
    if (at + 16 + rows * columns * 2 > gpos.byteLength) problems.push("kern: the values reach beyond the table");
    return { covers: new Set(glyphs), value: (a: number, b: number) => gpos.getInt16(at + 16 + ((first.get(a) ?? 0) * columns + (second.get(b) ?? 0)) * 2) };
  }));
  return (first, second) => subtables.find(({ covers }) => covers.has(first))?.value(first, second) ?? 0;
}

function turnsIn(gsub: DataView, count: number, problems: string[]): (glyphs: readonly number[]) => number[] {
  const { used, all } = lookupsOf(gsub, "calt", problems);
  const sets = (at: number, from: number): { sets: Set<number>[]; end: number } => {
    const some = gsub.getUint16(from);
    return {
      sets: Array.from({ length: some }, (_, one) => {
        const glyphs = covered(gsub, at + gsub.getUint16(from + 2 + one * 2));
        if (!ascending(glyphs) || glyphs.some((glyph) => glyph >= count)) problems.push("calt: the covered glyphs are out of order");
        return new Set(glyphs);
      }),
      end: from + 2 + some * 2,
    };
  };
  const swap = (which: number, glyph: number): number => {
    for (const at of all[which].tables) {
      if (all[which].kind !== 1 || gsub.getUint16(at) !== 2) problems.push("calt: not one glyph for another");
      const place = covered(gsub, at + gsub.getUint16(at + 2)).indexOf(glyph);
      if (place >= 0) return gsub.getUint16(at + 6 + place * 2);
    }
    return glyph;
  };
  const rules = used.flatMap((which) => all[which].tables.map((at) => {
    if (all[which].kind !== 6 || gsub.getUint16(at) !== 3) problems.push("calt: not a rule about neighbours");
    const back = sets(at, at + 2);
    const own = sets(at, back.end);
    const ahead = sets(at, own.end);
    if (own.sets.length !== 1 || gsub.getUint16(ahead.end) !== 1 || gsub.getUint16(ahead.end + 2)) problems.push("calt: a rule for more than one glyph");
    return { back: back.sets, own: own.sets[0], ahead: ahead.sets, lookup: gsub.getUint16(ahead.end + 4) };
  }));
  return (glyphs) => {
    const out = [...glyphs];
    out.forEach((glyph, at) => {
      const rule = rules.find(({ back, own, ahead }) => own.has(glyph) && back.every((set, one) => set.has(out[at - 1 - one])) && ahead.every((set, one) => set.has(out[at + 1 + one])));
      if (rule) out[at] = swap(rule.lookup, glyph);
    });
    return out;
  };
}

/**
 * What is wrong with the shape of a glyph. Outer edges run counter-clockwise in one kind of file and clockwise in the other,
 * the edges of holes run the other way round, and no edge crosses another one.
 */
export function flawsOf(rings: readonly Ring[], kind: "otf" | "ttf"): string[] {
  const out: string[] = [];
  const ink = kind === "otf" ? 1 : -1;
  for (const [which, ring] of rings.entries()) {
    const area = areaOf(ring);
    if (ring.length < 3 || Math.abs(area) < 1) {
      out.push(`contour ${which} is empty`);
      continue;
    }
    if (ring.some(([x, y], at) => x === ring[(at + 1) % ring.length][0] && y === ring[(at + 1) % ring.length][1])) out.push(`contour ${which} has a point twice`);
    // A place just inside the contour, next to its longest side.
    const sides = ring.map(([x, y], at) => ({ x, y, to: ring[(at + 1) % ring.length] })).sort((a, b) => Math.hypot(b.to[0] - b.x, b.to[1] - b.y) - Math.hypot(a.to[0] - a.x, a.to[1] - a.y));
    const { x, y, to } = sides[0];
    const long = Math.hypot(to[0] - x, to[1] - y);
    const way = Math.sign(area) * 0.01;
    const [px, py] = [(x + to[0]) / 2 - ((to[1] - y) / long) * way, (y + to[1]) / 2 + ((to[0] - x) / long) * way];
    const depth = rings.filter((other) => other !== ring && windingAt([other], px, py) !== 0).length;
    if (Math.sign(area) !== (depth % 2 ? -ink : ink)) out.push(`contour ${which} runs the wrong way`);
  }
  // Edges that cross. Neighbours share a point and are left out.
  type Edge = { ax: number; ay: number; bx: number; by: number; ring: number; at: number; size: number };
  const edges: Edge[] = rings.flatMap((ring, which) => ring.map(([ax, ay], at) => ({ ax, ay, bx: ring[(at + 1) % ring.length][0], by: ring[(at + 1) % ring.length][1], ring: which, at, size: ring.length })));
  edges.sort((a, b) => Math.min(a.ax, a.bx) - Math.min(b.ax, b.bx));
  let crossings = 0;
  edges.forEach((a, first) => {
    const end = Math.max(a.ax, a.bx);
    for (let second = first + 1; second < edges.length; second += 1) {
      const b = edges[second];
      if (Math.min(b.ax, b.bx) > end) break;
      if (Math.max(a.ay, a.by) < Math.min(b.ay, b.by) || Math.max(b.ay, b.by) < Math.min(a.ay, a.by)) continue;
      if (a.ring === b.ring && ((a.at + 1) % a.size === b.at || (b.at + 1) % b.size === a.at)) continue;
      const side = (px: number, py: number, qx: number, qy: number, x: number, y: number) => Math.sign((qx - px) * (y - py) - (qy - py) * (x - px));
      if (side(a.ax, a.ay, a.bx, a.by, b.ax, b.ay) * side(a.ax, a.ay, a.bx, a.by, b.bx, b.by) < 0 && side(b.ax, b.ay, b.bx, b.by, a.ax, a.ay) * side(b.ax, b.ay, b.bx, b.by, a.bx, a.by) < 0) crossings += 1;
    }
  });
  if (crossings) out.push(`${crossings} crossings`);
  return out;
}
