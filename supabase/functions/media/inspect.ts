// Pure byte-level checks. No Deno or Node APIs, so the same file is unit-tested locally.

export type Mime = "video/mp4" | "video/quicktime" | "video/webm" | "image/jpeg" | "image/png" | "text/csv";

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Decide what a file really is from its contents, ignoring its name and claimed type. */
export function sniff(b: Uint8Array): Mime | null {
  if (b.length >= 12 && ascii(b, 4, 4) === "ftyp") {
    const brand = ascii(b, 8, 4);
    if (brand === "qt  ") return "video/quicktime";
    // Still-image and audio-only brands share the container: refuse them.
    if (/^(heic|heix|hevc|hevx|mif1|msf1|avif|avis|M4A |M4B |M4P )$/.test(brand)) return null;
    return "video/mp4";
  }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return ascii(b, 0, Math.min(b.length, 64)).includes("webm") ? "video/webm" : null;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && PNG_SIG.every((v, i) => b[i] === v)) return "image/png";
  return null;
}

/** Our reports are plain UTF-8 CSV with a fixed first line. Anything else is refused. */
export function isReportCsv(b: Uint8Array): boolean {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(b);
    return text.replace(/^﻿/, "").startsWith("Setline workout report") && !text.includes("\0");
  } catch {
    return false;
  }
}

// ---------- MP4 / QuickTime ----------

interface Box {
  type: string;
  start: number;
  body: number;
  end: number;
}

function boxes(b: Uint8Array, from: number, to: number): Box[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Box[] = [];
  let p = from;
  while (p + 8 <= to) {
    let size = v.getUint32(p);
    let head = 8;
    if (size === 1) {
      if (p + 16 > to) throw new Error("BAD_CONTAINER");
      size = Number(v.getBigUint64(p + 8));
      head = 16;
    } else if (size === 0) size = to - p;
    if (size < head || p + size > to) {
      // QuickTime user-data lists may end in a 4-byte zero; anything else is damage.
      throw new Error("BAD_CONTAINER");
    }
    out.push({ type: ascii(b, p + 4, 4), start: p, body: p + head, end: p + size });
    p += size;
  }
  return out;
}

/** Structure check plus real duration, read from the file itself. */
export function inspectMp4(b: Uint8Array): { duration: number; hasVideo: boolean } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const top = boxes(b, 0, b.length);
  const moov = top.find((x) => x.type === "moov");
  if (!moov || !top.some((x) => x.type === "mdat")) throw new Error("BAD_CONTAINER");
  const inside = boxes(b, moov.body, moov.end);

  const readDuration = (x: Box) => {
    const v1 = b[x.body] === 1;
    const scale = v.getUint32(x.body + (v1 ? 20 : 12));
    const units = v1 ? Number(v.getBigUint64(x.body + 24)) : v.getUint32(x.body + 16);
    return scale > 0 && units !== 0xffffffff ? units / scale : 0;
  };

  const mvhd = inside.find((x) => x.type === "mvhd");
  if (!mvhd) throw new Error("BAD_CONTAINER");
  let duration = readDuration(mvhd);
  let hasVideo = false;
  const scales = new Map<number, number>();
  for (const trak of inside.filter((x) => x.type === "trak")) {
    const parts = boxes(b, trak.body, trak.end);
    const mdia = parts.find((x) => x.type === "mdia");
    if (!mdia) continue;
    const media = boxes(b, mdia.body, mdia.end);
    const hdlr = media.find((x) => x.type === "hdlr");
    if (hdlr && ascii(b, hdlr.body + 8, 4) === "vide") hasVideo = true;
    const mdhd = media.find((x) => x.type === "mdhd");
    const tkhd = parts.find((x) => x.type === "tkhd");
    if (mdhd) {
      duration = Math.max(duration, readDuration(mdhd));
      if (tkhd) scales.set(v.getUint32(tkhd.body + (b[tkhd.body] === 1 ? 20 : 12)), v.getUint32(mdhd.body + (b[mdhd.body] === 1 ? 20 : 12)));
    }
  }

  // Browser recordings are fragmented: the header says 0 and the time is spread over the fragments.
  const ends = new Map<number, number>();
  for (const moof of top.filter((x) => x.type === "moof")) {
    for (const traf of boxes(b, moof.body, moof.end).filter((x) => x.type === "traf")) {
      const parts = boxes(b, traf.body, traf.end);
      const tfhd = parts.find((x) => x.type === "tfhd");
      if (!tfhd) continue;
      const id = v.getUint32(tfhd.body + 4);
      const scale = scales.get(id) ?? 0;
      if (!scale) continue;
      const hflags = v.getUint32(tfhd.body) & 0xffffff;
      let q = tfhd.body + 8 + (hflags & 1 ? 8 : 0) + (hflags & 2 ? 4 : 0);
      const dflt = hflags & 8 ? v.getUint32(q) : 0;
      const tfdt = parts.find((x) => x.type === "tfdt");
      let t = tfdt ? (b[tfdt.body] === 1 ? Number(v.getBigUint64(tfdt.body + 4)) : v.getUint32(tfdt.body + 4)) : (ends.get(id) ?? 0) * scale;
      for (const trun of parts.filter((x) => x.type === "trun")) {
        const flags = v.getUint32(trun.body) & 0xffffff;
        const count = v.getUint32(trun.body + 4);
        q = trun.body + 8 + (flags & 1 ? 4 : 0) + (flags & 4 ? 4 : 0);
        const stride = [0x100, 0x200, 0x400, 0x800].reduce((n, f) => n + (flags & f ? 4 : 0), 0);
        if (q + stride * count > trun.end) throw new Error("BAD_CONTAINER");
        if (flags & 0x100) for (let i = 0; i < count; i++) t += v.getUint32(q + i * stride);
        else t += dflt * count;
      }
      ends.set(id, Math.max(ends.get(id) ?? 0, t / scale));
    }
  }
  for (const end of ends.values()) duration = Math.max(duration, end);
  return { duration, hasVideo };
}

const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "moof", "traf", "edts", "mvex"]);
/** User data (GPS, device, names), QuickTime/iTunes metadata, and vendor/XMP blocks. */
const PRIVATE_BOXES = new Set(["udta", "meta", "uuid"]);
const TIMED = new Set(["mvhd", "tkhd", "mdhd"]);

/**
 * Returns a copy with descriptive metadata blanked. Boxes are turned into same-size `free` padding,
 * so sample offsets stay valid and the picture and sound are untouched.
 */
export function stripMp4(input: Uint8Array): Uint8Array {
  const b = input.slice();
  const v = new DataView(b.buffer);
  const blank = (x: Box) => {
    b.set([0x66, 0x72, 0x65, 0x65], x.start + 4); // "free"
    b.fill(0, x.body, x.end);
  };
  const isMetadataTrack = (trak: Box) => {
    const mdia = boxes(b, trak.body, trak.end).find((x) => x.type === "mdia");
    const hdlr = mdia && boxes(b, mdia.body, mdia.end).find((x) => x.type === "hdlr");
    return !!hdlr && !["vide", "soun"].includes(ascii(b, hdlr.body + 8, 4));
  };
  /** Timed metadata (iPhones store some) lives in mdat: wipe the samples, then the track. */
  const wipeSamples = (trak: Box) => {
    const find = (p: Box, t: string) => boxes(b, p.body, p.end).find((x) => x.type === t);
    const mdia = find(trak, "mdia");
    const minf = mdia && find(mdia, "minf");
    const stbl = minf && find(minf, "stbl");
    if (!stbl) return;
    const stsz = find(stbl, "stsz");
    const stsc = find(stbl, "stsc");
    const stco = find(stbl, "stco");
    const co64 = find(stbl, "co64");
    const table = stco ?? co64;
    if (!stsz || !stsc || !table) return;
    const fixed = v.getUint32(stsz.body + 4);
    const total = v.getUint32(stsz.body + 8);
    const runs = v.getUint32(stsc.body + 4);
    const chunks = v.getUint32(table.body + 4);
    let sample = 0;
    let run = 0;
    for (let c = 1; c <= chunks && sample < total; c++) {
      while (run + 1 < runs && v.getUint32(stsc.body + 8 + (run + 1) * 12) <= c) run++;
      const per = v.getUint32(stsc.body + 8 + run * 12 + 4);
      let at = stco ? v.getUint32(table.body + 8 + (c - 1) * 4) : Number(v.getBigUint64(table.body + 8 + (c - 1) * 8));
      for (let i = 0; i < per && sample < total; i++, sample++) {
        const size = fixed || v.getUint32(stsz.body + 12 + sample * 4);
        if (at + size > b.length) throw new Error("BAD_CONTAINER");
        b.fill(0, at, at + size);
        at += size;
      }
    }
  };
  const walk = (from: number, to: number) => {
    for (const x of boxes(b, from, to)) {
      if (PRIVATE_BOXES.has(x.type)) blank(x);
      else if (x.type === "trak" && isMetadataTrack(x)) {
        wipeSamples(x);
        blank(x);
      } else {
        if (TIMED.has(x.type)) b.fill(0, x.body + 4, x.body + 4 + (b[x.body] === 1 ? 16 : 8)); // creation + modification time
        if (CONTAINERS.has(x.type)) walk(x.body, x.end);
      }
    }
  };
  walk(0, b.length);
  return b;
}

/** Keep only the PNG chunks needed to draw the picture. */
export function stripPng(b: Uint8Array): Uint8Array {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const keep = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND", "sRGB", "gAMA", "cHRM"]);
  const parts: Uint8Array[] = [b.slice(0, 8)];
  let p = 8;
  let ended = false;
  while (p + 12 <= b.length && !ended) {
    const size = v.getUint32(p);
    const type = ascii(b, p + 4, 4);
    if (p + 12 + size > b.length) throw new Error("BAD_CONTAINER");
    if (keep.has(type)) parts.push(b.slice(p, p + 12 + size));
    ended = type === "IEND";
    p += 12 + size;
  }
  if (!ended) throw new Error("BAD_CONTAINER");
  const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of parts) {
    out.set(x, at);
    at += x.length;
  }
  return out;
}

export async function sha256(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", b as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
