// Reads the game's clip dictionaries (.zcd in anim.rpf): clips, the animations they are cut from, and the packed
// channels that hold each bone's movement. A dictionary is one block whose pointers count from BASE.
//
// An animation is a list of tracks (bone, kind) and of sequences of up to `limit` frames. A sequence holds channels
// sorted by type, each naming its track and which part of the value it is (x, y, z or w). A clip is a stretch of one
// or more animations, which split the bones between them by how often they need a frame.
const BASE = 0x50000000;
const HEAD = 32; // bytes before a sequence's data
const TYPES = 11;

// Track kinds: the joaat of the kind's name.
export const ROTATION = 0x98e1750c; // "bonerotation"
export const TRANSLATION = 0xf791a95f;
export const MOVER_POSITION = 0x7e58c0a0; // where the character is, and which way it faces
export const MOVER_ROTATION = 0x103ca38a;

export function joaat(text) {
  let h = 0;
  for (const c of text.toLowerCase()) {
    h = (h + c.charCodeAt(0)) | 0;
    h = (h + (h << 10)) | 0;
    h ^= h >>> 6;
  }
  h = (h + (h << 3)) | 0;
  h ^= h >>> 11;
  return (h + (h << 15)) >>> 0;
}

class Block {
  constructor(bytes) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u16(o) { return this.view.getUint16(o, true); }
  u32(o) { return this.view.getUint32(o, true); }
  f32(o) { return this.view.getFloat32(o, true); }
  // Where a pointer leads, or -1 for none.
  at(o) {
    const low = this.u32(o) - BASE;
    return this.u32(o + 4) === 0 && low >= 0 && low < this.bytes.length ? low : -1;
  }
  text(o) {
    let s = "";
    for (; o >= 0 && this.bytes[o]; o++) s += String.fromCharCode(this.bytes[o]);
    return s;
  }
  // The nodes of a hash table: [key, where the object is].
  *nodes(o) {
    const table = this.at(o);
    for (let i = 0, n = this.u32(o + 8); table >= 0 && i < n; i++)
      for (let x = this.at(table + 8 * i); x >= 0; x = this.at(x + 16)) yield [this.u32(x), this.at(x + 8)];
  }
  // n bits (up to 32) from bit p after byte o. Past the end reads as 0.
  bits(o, p, n) {
    if (!n) return 0;
    const w = o + (p >>> 5) * 4;
    const s = p & 31;
    const word = (k) => (k + 4 <= this.bytes.length ? this.view.getUint32(k, true) : 0);
    let v = word(w) >>> s;
    if (s + n > 32) v |= word(w + 4) << (32 - s);
    return n === 32 ? v >>> 0 : (v & ((1 << n) - 1)) >>> 0;
  }
}

const bad = (why) => new Error(`This animation could not be read (${why}).`);

// Channel type 10, whole numbers in steps of `step`: the bend (change of the change) from each frame to the next, in
// blocks of 8 frames with a bit width each, spread over 8 lanes of words. Every 64 frames start from a stored value.
function packed(b, o, words, counts, step, base, frames) {
  const offsetBits = counts & 255;
  const valueBits = (counts >>> 8) & 255;
  const chunks = (frames + 63) >> 6;
  const blocks = (frames + 6) >> 3;
  let p = chunks * (offsetBits + valueBits);
  const widths = new Uint8Array(blocks);
  let total = 0;
  for (let i = 0; i < blocks; i++) {
    let n = 0;
    while (!b.bits(o, p++, 1)) if (++n > 32) throw bad("block width");
    total += widths[i] = n;
  }
  const lanes = o + ((p + 31) >> 5) * 4;
  const laneWords = (total + 31) >> 5;
  if (((p + 31) >> 5) + laneWords * 8 !== words) throw bad("packed size");
  const out = new Float32Array(frames);
  let value = 0;
  let change = 0;
  for (let i = 0, f = 0, at = 0; i <= blocks; i++) {
    if (!(i & 7) && i >> 3 < chunks) {
      const start = b.bits(o, chunks * offsetBits + (i >> 3) * valueBits, valueBits);
      if (i && start !== value) throw bad("chunk start");
      value = start;
      change = 0;
      if (!i) out[f++] = value * step + base;
    }
    if (i === blocks) break;
    const n = widths[i];
    for (let lane = 0; lane < 8; lane++) {
      const s = at & 31;
      const w = lanes + ((at >> 5) * 8 + lane) * 4;
      let z = 0;
      if (n) {
        z = b.u32(w) >>> s;
        if (s + n > 32) z |= b.u32(w + 32) << (32 - s);
        if (n < 32) z &= (1 << n) - 1;
      }
      change += (z >>> 1) ^ -(z & 1);
      value += change;
      if (f < frames) out[f++] = value * step + base;
    }
    at += n;
  }
  return out;
}

// One sequence: its frames and, per track, its channels [{part, value | values, worked}].
function sequence(b, o) {
  const size = b.u32(o + 4);
  const framesAt = b.u32(o + 12);
  const frames = b.u16(o + 22);
  const stride = b.u16(o + 24);
  const d = o + HEAD;
  const list = d + framesAt + stride * frames;
  let name = list + TYPES * 2;
  let at = d;
  let bit = 0; // in each frame's row
  const tracks = new Map();
  const perFrame = (bits, f) => {
    const from = bit;
    bit += bits;
    const out = new Float32Array(frames);
    for (let i = 0; i < frames; i++) out[i] = f(b.bits(d + framesAt + stride * i, from, bits));
    return out;
  };
  // Raw floats come before the others in a row, so types are read in order.
  for (let type = 0; type < TYPES; type++) {
    const n = b.u16(list + 2 * type);
    for (let c = 0; c < n; c++, name += 2) {
      const word = b.u16(name);
      const ch = { type, part: word & 3 };
      if (type === 0 || type === 1) {
        ch.value = [b.f32(at), b.f32(at + 4), b.f32(at + 8)];
        at += 12;
      } else if (type === 2) {
        ch.value = b.f32(at);
        at += 4;
      } else if (type === 3) {
        const one = new DataView(new ArrayBuffer(4));
        ch.values = perFrame(32, (v) => (one.setUint32(0, v), one.getFloat32(0)));
      } else if (type === 4) {
        const step = b.f32(at + 4);
        const base = b.f32(at + 8);
        ch.values = perFrame(b.u32(at), (v) => v * step + base);
        at += 12;
      } else if (type === 5) {
        const [width, words] = [b.u32(at + 4), b.u32(at + 8)];
        const [step, base, table] = [b.f32(at + 12), b.f32(at + 16), at + 20];
        ch.values = perFrame(b.u32(at), (v) => b.bits(table, v * width, width) * step + base);
        at += 20 + words * 4;
      } else if (type === 10) {
        const words = b.u32(at);
        ch.values = packed(b, at + 16, words - 4, b.u32(at + 4), b.f32(at + 8), b.f32(at + 12), frames);
        at += words * 4;
      } else if (type !== 7 && type !== 8) throw bad(`channel type ${type}`);
      if (!tracks.has(word >>> 2)) tracks.set(word >>> 2, []);
      tracks.get(word >>> 2).push(ch);
    }
    if (n & 3) name += (4 - (n & 3)) * 2;
  }
  if (at !== d + framesAt || name > d + size) throw bad("sizes");
  return { frames, tracks };
}

const partOf = (ch, f) => (ch.values ? ch.values[f] : ch.value);

// A track's value on one frame: [x, y, z, w] or [x, y, z]. A turn leaves out one part (type 7 says which), worked out
// from the other three; type 8 marks one that has all four.
function quaternion(channels, f, out) {
  const whole = channels.find((c) => c.type === 0);
  if (whole) {
    const [x, y, z] = whole.value;
    return ((out[0] = x), (out[1] = y), (out[2] = z), (out[3] = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z))), out);
  }
  const left = channels.find((c) => c.type === 7)?.part ?? -1;
  let sum = 0;
  out[0] = out[1] = out[2] = out[3] = 0;
  for (const c of channels) {
    if (c.type > 6 && c.type < 9) continue;
    const v = partOf(c, f);
    out[left >= 0 && c.part >= left ? c.part + 1 : c.part] = v;
    sum += v * v;
  }
  if (left >= 0) out[left] = Math.sqrt(Math.max(0, 1 - sum));
  else {
    const k = 1 / (Math.sqrt(sum) || 1);
    for (let i = 0; i < 4; i++) out[i] *= k;
  }
  return out;
}
function vector(channels, f, out) {
  const whole = channels.find((c) => c.type === 1);
  out[0] = out[1] = out[2] = 0;
  if (whole) return ((out[0] = whole.value[0]), (out[1] = whole.value[1]), (out[2] = whole.value[2]), out);
  for (const c of channels) if (c.part < 3) out[c.part] = partOf(c, f);
  return out;
}

class Animation {
  constructor(b, o) {
    this.b = b;
    this.frames = b.u16(o + 0x24);
    this.limit = b.u16(o + 0x26);
    this.duration = b.f32(o + 0x28);
    const list = b.at(o + 0x50);
    this.places = Array.from({ length: b.u16(o + 0x58) }, (_, i) => b.at(list + 8 * i));
    this.read = [];
    const t = b.at(o + 0x60);
    this.tracks = Array.from({ length: b.u16(o + 0x68) }, (_, i) => ({ bone: b.u32(t + 12 * i), kind: b.u32(t + 12 * i + 4), shape: b.u32(t + 12 * i + 8) }));
  }
  sequence(i) {
    return (this.read[i] ||= sequence(this.b, this.places[i]));
  }
  // The values of one track on frames [from, to], in game axes.
  values(track, from, to) {
    const turn = this.tracks[track].shape === 0;
    const size = turn ? 4 : 3;
    const out = new Float32Array((to - from + 1) * size);
    const one = [0, 0, 0, 0];
    for (let f = from; f <= to; f++) {
      const s = Math.min(Math.floor(f / this.limit), this.places.length - 1);
      const seq = this.sequence(s);
      const channels = seq.tracks.get(track);
      if (!channels) return null;
      (turn ? quaternion : vector)(channels, Math.min(f - s * this.limit, seq.frames - 1), one);
      for (let k = 0; k < size; k++) out[(f - from) * size + k] = one[k];
    }
    return out;
  }
}

// The clips of a dictionary: [{name, duration, tracks()}]. tracks() reads the movement, in the importer's axes (Y up):
// [{bone, kind, turn, times, values}], bone being the joaat of its name.
export function readClips(bytes) {
  const b = new Block(bytes);
  const own = new Map();
  let elsewhere = 0;
  const items = b.at(0x70);
  for (let i = 0; i < b.u16(0x78); i++) {
    const pack = b.at(items + 16 * i);
    if (pack < 0 || b.bytes[items + 16 * i + 12] !== 1) elsewhere++;
    else for (const [, o] of b.nodes(pack + 0x48)) own.set(o, null);
  }
  const animation = (o) => own.get(o) || (own.set(o, new Animation(b, o)), own.get(o));
  const clips = [];
  for (const [, c] of b.nodes(0x48)) {
    const name = b.text(b.at(c + 0x28)).replace(/^pack:\//, "").replace(/\.clip$/, "");
    const part = b.at(c + 0x68);
    const layers = [];
    let duration = 0;
    if (part >= 0 && b.u16(c + 0x70)) {
      duration = b.f32(part + 16);
      const l = b.at(part);
      for (let i = 0; l >= 0 && i < b.u16(part + 8); i++) {
        const o = l + 56 * i;
        const from = b.at(o);
        if (own.has(from)) layers.push({ from, start: b.f32(o + 0x28), end: b.f32(o + 0x2c), rate: b.f32(o + 0x30) || 1 });
      }
    }
    clips.push({
      name, duration, parts: b.u16(c + 0x70), layers, missing: !layers.length,
      tracks() {
        const out = [];
        const seen = new Set();
        for (const { from, start, end, rate } of layers) {
          const a = animation(from);
          const fps = a.duration > 0 ? (a.frames - 1) / a.duration : 30;
          const first = Math.max(0, Math.min(a.frames - 1, Math.round(start * fps)));
          const last = Math.max(first, Math.min(a.frames - 1, Math.round(end * fps)));
          const times = Float32Array.from({ length: last - first + 1 }, (_, i) => i / fps / rate);
          a.tracks.forEach((t, i) => {
            const key = `${t.bone} ${t.kind}`;
            if (![ROTATION, TRANSLATION, MOVER_POSITION, MOVER_ROTATION].includes(t.kind) || seen.has(key)) return;
            const values = a.values(i, first, last);
            if (!values) return;
            seen.add(key);
            const size = t.shape === 0 ? 4 : 3;
            for (let k = 0; k < values.length; k += size) [values[k + 1], values[k + 2]] = [values[k + 2], -values[k + 1]];
            out.push({ bone: t.bone, kind: t.kind, turn: size === 4, times, values });
          });
        }
        return out;
      },
    });
  }
  clips.sort((a, b2) => a.name.localeCompare(b2.name, "en", { numeric: true }));
  return { clips, elsewhere };
}
