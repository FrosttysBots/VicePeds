// Colours painted on a model's vertices (sculpting programs, scans, AI generators), turned into a small picture. The
// game only knows pictures, so without this the model would be white there.
//
// A picture is flat, and colours have three parts. The colours of most models lie close to a few flat sheets through
// all colours, so each triangle goes to the sheet that suits it, and each sheet is a tile of the picture. Neighbours on
// the same sheet stay joined, which the installer needs to make the simpler versions for a distance.
import * as THREE from "three";

const TILES = 3, TILE = 128, EDGE = 6, SHEETS = TILES * TILES - 1; // the last tile is left out

const toScreen = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

// The flat sheet through colours C (r, g, b, …) of the triangles in LIST: its middle and its two long directions.
function sheetOf(C, list) {
  const mid = [0, 0, 0], n = list.length * 3 || 1;
  for (const t of list) for (let i = t * 9; i < t * 9 + 9; i++) mid[(i - t * 9) % 3] += C[i] / n;
  const M = [0, 0, 0, 0, 0, 0];
  for (const t of list)
    for (let i = t * 9; i < t * 9 + 9; i += 3) {
      const x = C[i] - mid[0], y = C[i + 1] - mid[1], z = C[i + 2] - mid[2];
      (M[0] += x * x), (M[1] += x * y), (M[2] += x * z), (M[3] += y * y), (M[4] += y * z), (M[5] += z * z);
    }
  const times = ([x, y, z]) => [M[0] * x + M[1] * y + M[2] * z, M[1] * x + M[3] * y + M[4] * z, M[2] * x + M[4] * y + M[5] * z];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (v) => ((k) => (k > 1e-12 ? v.map((x) => x / k) : null))(Math.hypot(...v));
  const axes = [];
  for (const start of [[0.8, 0.5, 0.33], [0.3, -0.7, 0.64]]) {
    let v = start;
    const apart = (w) => axes.reduce((u, a) => ((k) => u.map((x, i) => x - k * a[i]))(dot(u, a)), w);
    v = unit(apart(v)) || unit(apart([0, 1, 0])) || unit(apart([1, 0, 0]));
    for (let i = 0; i < 40; i++) v = unit(apart(times(v))) || v;
    axes.push(v);
  }
  const [a, b] = axes;
  const normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return { mid, a, b, normal };
}

// GEOMETRY's "color" as a picture: { geometry, texture }, or null when it's one colour all over. The geometry comes back
// with an index and its own texture coordinates; its other attributes and groups are kept.
export function paintToPicture(geometry) {
  const colour = geometry.attributes.color, index = geometry.index;
  const corners = index ? index.count : geometry.attributes.position.count, count = Math.floor(corners / 3);
  const at = (i) => (index ? index.getX(i) : i);
  const C = new Float32Array(count * 9);
  const low = [1, 1, 1], high = [0, 0, 0];
  for (let i = 0; i < count * 3; i++)
    for (let k = 0; k < 3; k++) {
      const raw = colour.getComponent(at(i), k);
      const v = Number.isFinite(raw) ? Math.min(1, Math.max(0, toScreen(raw))) : 1;
      C[i * 3 + k] = v;
      if (v < low[k]) low[k] = v;
      if (v > high[k]) high[k] = v;
    }
  if (!count || high.every((h, k) => h - low[k] < 0.02)) return null;

  const off = (s, t) => {
    let e = 0;
    for (let i = t * 9; i < t * 9 + 9; i += 3) e += ((C[i] - s.mid[0]) * s.normal[0] + (C[i + 1] - s.mid[1]) * s.normal[1] + (C[i + 2] - s.mid[2]) * s.normal[2]) ** 2;
    return e;
  };
  const all = Array.from({ length: count }, (_, i) => i);
  const sheet = new Uint8Array(count);
  let sheets = [sheetOf(C, all)];
  // More sheets only while some triangles are visibly off theirs.
  for (;;) {
    for (let round = 0; round < 6 && sheets.length > 1; round++) {
      const lists = sheets.map(() => []);
      for (let t = 0; t < count; t++) {
        let best = 0, least = Infinity;
        sheets.forEach((s, k) => ((e) => e < least && ((best = k), (least = e)))(off(s, t)));
        sheet[t] = best;
        lists[best].push(t);
      }
      sheets = sheets.map((s, k) => (lists[k].length ? sheetOf(C, lists[k]) : s));
    }
    let bad = [];
    for (let t = 0; t < count; t++) if (off(sheets[sheet[t]], t) > 3 * 0.05 ** 2) bad.push(t);
    if (bad.length < count * 0.01 || sheets.length >= SHEETS) break;
    sheets.push(sheetOf(C, bad));
  }

  // How far each sheet's colours reach along it, and its tile.
  const reach = sheets.map(() => [Infinity, -Infinity, Infinity, -Infinity]);
  const along = new Float32Array(count * 6);
  for (let t = 0; t < count; t++) {
    const s = sheets[sheet[t]], r = reach[sheet[t]];
    for (let c = 0; c < 3; c++) {
      const i = t * 9 + c * 3, x = C[i] - s.mid[0], y = C[i + 1] - s.mid[1], z = C[i + 2] - s.mid[2];
      const u = x * s.a[0] + y * s.a[1] + z * s.a[2], v = x * s.b[0] + y * s.b[1] + z * s.b[2];
      (along[t * 6 + c * 2] = u), (along[t * 6 + c * 2 + 1] = v);
      (r[0] = Math.min(r[0], u)), (r[1] = Math.max(r[1], u)), (r[2] = Math.min(r[2], v)), (r[3] = Math.max(r[3], v));
    }
  }
  const tiles = Math.ceil(Math.sqrt(sheets.length)), side = tiles * TILE, inner = TILE - 2 * EDGE;
  const data = new Uint8Array(side * side * 4).fill(255);
  sheets.forEach((s, k) => {
    const r = reach[k];
    if (!(r[1] >= r[0])) return;
    const x0 = (k % tiles) * TILE, y0 = Math.floor(k / tiles) * TILE;
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const u = r[0] + ((x + 0.5 - EDGE) / inner) * (r[1] - r[0]), v = r[2] + ((y + 0.5 - EDGE) / inner) * (r[3] - r[2]);
        for (let c = 0; c < 3; c++) data[((y0 + y) * side + x0 + x) * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, s.mid[c] + u * s.a[c] + v * s.b[c])));
      }
  });

  // One vertex per old vertex and sheet.
  const ids = new Map(), from = [], uv = [], order = new Uint32Array(count * 3);
  for (let i = 0; i < count * 3; i++) {
    const t = Math.floor(i / 3), k = sheet[t], key = at(i) * (SHEETS + 1) + k;
    let id = ids.get(key);
    if (id === undefined) {
      ids.set(key, (id = from.length));
      from.push(at(i));
      const r = reach[k], j = t * 6 + (i % 3) * 2;
      uv.push(
        ((k % tiles) * TILE + EDGE + (inner * (along[j] - r[0])) / (r[1] - r[0] || 1)) / side,
        (Math.floor(k / tiles) * TILE + EDGE + (inner * (along[j + 1] - r[2])) / (r[3] - r[2] || 1)) / side,
      );
    }
    order[i] = id;
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    if (name === "color" || /^uv/.test(name)) continue;
    const values = new a.array.constructor(from.length * a.itemSize);
    from.forEach((v, i) => {
      for (let c = 0; c < a.itemSize; c++) values[i * a.itemSize + c] = a.isInterleavedBufferAttribute ? a.data.array[v * a.data.stride + a.offset + c] : a.array[v * a.itemSize + c];
    });
    out.setAttribute(name, new THREE.BufferAttribute(values, a.itemSize, a.normalized));
  }
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(order, 1));
  for (const g of geometry.groups) out.addGroup(g.start, g.count, g.materialIndex);
  out.name = geometry.name;

  const texture = new THREE.DataTexture(data, side, side);
  texture.name = "painted colours";
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { geometry: out, texture };
}
