// Gives a model without a skeleton one: bones from a few markers on its body, and skin weights worked out from its shape.
//
// Everything here happens in "shares": the model stood upright, facing +Z with its left side on +X, scaled so it is 1 tall,
// with the floor at y 0 and the middle of its body at x 0. The model is filled with small cubes (Solid); a point's weights
// come from how far each bone is from it going through the body, so a hand beside a hip doesn't pull on the hip.
import * as THREE from "three";
import { bakeMesh, resetSource } from "./fit.js";
import { describeSource } from "./source.js";

// The spots to mark. The sided ones exist twice, as L.elbow and R.elbow.
export const MARKERS = [
  { id: "chin", label: "Chin" },
  { id: "shoulder", label: "Shoulder", sided: true },
  { id: "elbow", label: "Elbow", sided: true },
  { id: "wrist", label: "Wrist", sided: true },
  { id: "groin", label: "Groin" },
  { id: "knee", label: "Knee", sided: true },
  { id: "ankle", label: "Ankle", sided: true },
].flatMap((m) => (m.sided ? ["L", "R"].map((s) => ({ ...m, id: `${s}.${m.id}`, side: s })) : [m]));

export class RigError extends Error {}

const clamp = THREE.MathUtils.clamp;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- the model's shape ----------

// Every mesh's vertices as it loaded, in the file's own space.
function bakeAll(src) {
  const holder = src.norm.parent;
  if (holder) holder.remove(src.norm);
  const keep = { p: src.norm.position.clone(), q: src.norm.quaternion.clone(), s: src.norm.scale.clone() };
  try {
    resetSource(src);
    return src.meshes.map((mesh) => ({ mesh, ...bakeMesh(mesh, !!mesh.geometry.attributes.normal) }));
  } finally {
    src.norm.position.copy(keep.p);
    src.norm.quaternion.copy(keep.q);
    src.norm.scale.copy(keep.s);
    src.norm.updateMatrixWorld(true);
    if (holder) holder.add(src.norm);
  }
}

function boxOf(parts, q) {
  const box = new THREE.Box3();
  const v = V(0, 0, 0);
  for (const { pos } of parts) for (let i = 0; i < pos.length; i += 3) box.expandByPoint(v.fromArray(pos, i).applyQuaternion(q));
  return box;
}

const turnX = (deg) => new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), THREE.MathUtils.degToRad(deg));
const turnY = (deg) => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), THREE.MathUtils.degToRad(deg));
export const TURNS = { side: turnY(90), over: turnX(-90) };

// A model ready to be rigged: its vertices, how it's turned, and its solid shape. TURN: a quaternion, or null to work it out.
// FACE: turn it round if it stands with its back to the front.
export function prepare(src, turn, face) {
  const parts = bakeAll(src);
  if (!parts.some((p) => p.pos.length)) throw new RigError("The model has no vertices.");
  const settle = (q) => {
    const body = shape(parts, q);
    return facesBack(body.solid) ? shape(parts, q.clone().premultiply(turnY(180))) : body;
  };
  if (turn) {
    const now = boxOf(parts, turn).getSize(V(0, 0, 0));
    return face && now.y > now.z ? settle(turn.clone()) : shape(parts, turn.clone()); // not while it still lies down
  }
  let q = new THREE.Quaternion();
  const size = boxOf(parts, q).getSize(V(0, 0, 0));
  // A standing person is thinnest from front to back. Thinnest from top to bottom: it lies on its back (a Z-up file).
  if (size.y < 0.6 * Math.min(size.x, size.z)) {
    q = turnX(-90);
    boxOf(parts, q).getSize(size);
  }
  if (size.z > size.x * 1.15) q.premultiply(turnY(-90));
  return settle(q);
}

function shape(parts, q) {
  const box = boxOf(parts, q);
  const height = box.max.y - box.min.y;
  if (!(height > 0)) throw new RigError("The model is flat.");
  const at = V((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
  const toShare = new THREE.Matrix4().makeScale(1 / height, 1 / height, 1 / height)
    .multiply(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z)).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
  const v = V(0, 0, 0);
  const shares = () => parts.map(({ mesh, pos }) => {
    const out = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) v.fromArray(pos, i).applyMatrix4(toShare).toArray(out, i);
    return { pos: out, index: mesh.geometry.index ? mesh.geometry.index.array : null };
  });
  const solid = new Solid(shares());
  // The middle of the body rather than of the box: something in one hand moves the box.
  const mid = solid.middleX();
  toShare.premultiply(new THREE.Matrix4().makeTranslation(-mid, 0, 0));
  solid.shift(-mid);
  return { parts, turn: q, height, toShare, solid };
}

// The toes stick out to the front further than the heels do to the back.
function facesBack(solid) {
  let n = 0, sum = 0, lo = Infinity, hi = -Infinity;
  solid.each((x, y, z) => {
    if (y > 0.07 && y < 0.11 && Math.abs(x) < 0.25) sum += z, n++;
    if (y < 0.03 && Math.abs(x) < 0.25) (lo = Math.min(lo, z)), (hi = Math.max(hi, z));
  });
  if (!n || lo === Infinity) return false;
  const ankle = sum / n;
  return ankle - lo > (hi - ankle) * 1.25;
}

// The model as a block of small cubes: solid where its surface is and everywhere inside it.
class Solid {
  constructor(soup) {
    const lo = V(Infinity, Infinity, Infinity), hi = V(-Infinity, -Infinity, -Infinity), v = V(0, 0, 0);
    for (const { pos } of soup) for (let i = 0; i < pos.length; i += 3) lo.min(v.fromArray(pos, i)), hi.max(v);
    const size = hi.clone().sub(lo);
    let h = 1 / 190;
    const cells = (h) => (size.x / h + 5) * (size.y / h + 5) * (size.z / h + 5);
    while (cells(h) > 9e6) h *= 1.1; // wide wings, long capes
    this.h = h;
    this.o = lo.subScalar(2 * h);
    const [nx, ny, nz] = (this.n = [size.x, size.y, size.z].map((s) => Math.ceil(s / h) + 5));
    this.step = [1, nx, nx * ny];
    const total = nx * ny * nz;
    const grid = new Uint8Array(total); // 1 surface, 2 inside, 3 outside
    this.surface(soup, grid);
    this.fill(grid);
    this.id = new Int32Array(total).fill(-1);
    let count = 0;
    for (let i = 0; i < total; i++) if (grid[i] === 1 || grid[i] === 2) this.id[i] = count++;
    this.cell = new Int32Array(count);
    for (let i = 0; i < total; i++) if (this.id[i] >= 0) this.cell[this.id[i]] = i;
    this.count = count;
    // The 26 cubes around one, and how far each is (in tenths of a cube).
    this.around = [];
    for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
      const k = Math.abs(x) + Math.abs(y) + Math.abs(z);
      if (k) this.around.push([x + y * nx + z * nx * ny, [0, 10, 14, 17][k]]);
    }
  }

  surface(soup, grid) {
    const { h, o, n: [nx, ny] } = this;
    for (const { pos, index } of soup) {
      const count = index ? index.length : pos.length / 3;
      for (let t = 0; t + 2 < count; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => (index ? index[t + k] : t + k) * 3);
        const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
        const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az;
        const wx = pos[c] - ax, wy = pos[c + 1] - ay, wz = pos[c + 2] - az;
        const n = Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(wx, wy, wz), Math.hypot(ux - wx, uy - wy, uz - wz)) / (h * 0.6)) || 1;
        for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
          const s = i / n, r = j / n;
          const x = Math.floor((ax + s * ux + r * wx - o.x) / h), y = Math.floor((ay + s * uy + r * wy - o.y) / h), z = Math.floor((az + s * uz + r * wz - o.z) / h);
          grid[x + nx * (y + ny * z)] = 1;
        }
      }
    }
  }

  // Inside is what can't be reached from outside. Most models have holes (an open collar, hollow sleeves), so a cube that
  // has the surface on at least five of its six sides is inside as well.
  fill(grid) {
    const { n, step } = this;
    const total = grid.length;
    const votes = new Uint8Array(total);
    for (let axis = 0; axis < 3; axis++) {
      const d = step[axis], len = n[axis];
      const [u, w] = [0, 1, 2].filter((k) => k !== axis);
      for (let a = 0; a < n[u]; a++) for (let b = 0; b < n[w]; b++) {
        const base = a * step[u] + b * step[w];
        for (let i = 0, hit = 0; i < len; i++) grid[base + i * d] === 1 ? (hit = 1) : (votes[base + i * d] += hit);
        for (let i = len - 1, hit = 0; i >= 0; i--) grid[base + i * d] === 1 ? (hit = 1) : (votes[base + i * d] += hit);
      }
    }
    const stack = new Int32Array(total);
    let top = 0;
    stack[top++] = 0;
    grid[0] = 3;
    const [, ny, nz] = n, nx = n[0];
    while (top) {
      const i = stack[--top];
      const x = i % nx, y = ((i / nx) | 0) % ny, z = (i / (nx * ny)) | 0;
      const go = (j) => { if (!grid[j]) (grid[j] = 3), (stack[top++] = j); };
      if (x > 0) go(i - 1);
      if (x < nx - 1) go(i + 1);
      if (y > 0) go(i - nx);
      if (y < ny - 1) go(i + nx);
      if (z > 0) go(i - nx * ny);
      if (z < nz - 1) go(i + nx * ny);
    }
    for (let i = 0; i < total; i++) if (!grid[i] || (grid[i] === 3 && votes[i] >= 5)) grid[i] = 2;
  }

  shift(x) {
    this.o.x += x;
  }
  place(id, v) {
    const i = this.cell[id], [nx, ny] = this.n;
    return v.set((i % nx) + 0.5, (((i / nx) | 0) % ny) + 0.5, ((i / (nx * ny)) | 0) + 0.5).multiplyScalar(this.h).add(this.o);
  }
  each(fn) {
    const v = V(0, 0, 0);
    for (let k = 0; k < this.count; k++) this.place(k, v), fn(v.x, v.y, v.z, k);
  }
  at(x, y, z) {
    const { h, o, n: [nx, ny, nz] } = this;
    const i = Math.floor((x - o.x) / h), j = Math.floor((y - o.y) / h), k = Math.floor((z - o.z) / h);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : this.id[i + nx * (j + ny * k)];
  }
  // The solid cube nearest to P, within FAR.
  nearest(p, far = 0.2) {
    const here = this.at(p.x, p.y, p.z);
    if (here >= 0) return here;
    const { h } = this;
    let best = -1, bestD = far * far;
    for (let r = 1; r * h <= far; r++) {
      if (best >= 0 && (r - 1) * h > Math.sqrt(bestD)) break;
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c += Math.max(Math.abs(a), Math.abs(b)) === r ? 1 : 2 * r) {
        const id = this.at(p.x + a * h, p.y + b * h, p.z + c * h), d = (a * a + b * b + c * c) * h * h;
        if (id >= 0 && d < bestD) (best = id), (bestD = d);
      }
    }
    return best;
  }
  middleX() {
    const xs = [];
    this.each((x, y) => y > 0.5 && y < 0.8 && xs.push(x));
    return xs.length ? xs.sort((a, b) => a - b)[xs.length >> 1] : 0;
  }

  // How far every cube is from the SEEDS ({ p, d0 }) going through the body, in shares. Infinity where it can't be reached.
  distances(seeds, most = 1e9) {
    const { id, cell, around, h } = this;
    const dist = new Int32Array(this.count).fill(0x7fffffff);
    const unit = h / 10;
    const buckets = [];
    const put = (k, d) => {
      if (d >= dist[k] || d * unit > most) return;
      dist[k] = d;
      (buckets[d] ||= []).push(k);
    };
    const v = V(0, 0, 0);
    for (const p of seeds) {
      const k = this.nearest(p);
      if (k >= 0) put(k, Math.round(Math.max(0, this.place(k, v).distanceTo(p) - h) / unit));
    }
    for (let d = 0; d < buckets.length; d++) {
      const list = buckets[d];
      if (!list) continue;
      for (const k of list) {
        if (dist[k] !== d) continue;
        for (const [o, w] of around) {
          const j = id[cell[k] + o];
          if (j >= 0) put(j, d + w);
        }
      }
      buckets[d] = undefined;
    }
    const out = new Float32Array(this.count);
    for (let k = 0; k < out.length; k++) out[k] = dist[k] === 0x7fffffff ? Infinity : dist[k] * unit;
    return out;
  }

  // The middle of the body from front to back at (X, Y), or of the body nearest to there. NEAR: which layer, when there are more.
  depth(x, y, near = 0) {
    const { h, o, n: [nx, ny, nz] } = this;
    const column = (i, j) => {
      if (i < 0 || j < 0 || i >= nx || j >= ny) return null;
      let best = null, from = -1;
      for (let k = 0; k <= nz; k++) {
        const solid = k < nz && this.id[i + nx * (j + ny * k)] >= 0;
        if (solid && from < 0) from = k;
        if (!solid && from >= 0) {
          const z = ((from + k) / 2) * h + o.z, off = Math.max(0, Math.abs(z - near) - ((k - from) * h) / 2);
          if (!best || off < best.off) best = { z, off };
          from = -1;
        }
      }
      return best;
    };
    const i = Math.floor((x - o.x) / h), j = Math.floor((y - o.y) / h);
    for (let r = 0; r < 24; r++)
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b += Math.abs(a) === r ? 1 : Math.max(1, 2 * r)) {
        const c = column(i + a, j + b);
        if (c) return c.z;
      }
    return near;
  }
}

// ---------- where the markers probably go ----------

// Marker places read off the model's shape, for arms and legs that stand clear of the body. Where the shape doesn't say
// (a long coat, arms against the sides), the game character's proportions.
export function guessMarkers(body) {
  const { solid } = body;
  const { h } = solid;
  const out = {};

  // The groin: the top of the gap between the legs, seen from the front.
  const rows = Math.ceil(1 / h) + 3;
  const front = new Map(); // row -> the columns that have something in them
  solid.each((x, y) => {
    const j = Math.floor(y / h);
    if (!front.has(j)) front.set(j, new Set());
    front.get(j).add(Math.round(x / h));
  });
  let gap = 0, closed = 0;
  for (let j = Math.round(0.08 / h); j < rows * 0.62; j++) {
    const row = front.get(j) || new Set();
    let open = false;
    for (let c = -4; c <= 4 && !open; c++)
      if (!row.has(c)) open = [1, -1].every((s) => { for (let k = 1; k < 0.2 / h; k++) if (row.has(c + s * k)) return true; return false; });
    if (open) (gap = j), (closed = 0);
    else if (++closed > 4) break;
  }
  const seen = (gap + 1) * h;
  // Thighs and trousers touch below the groin, so on legs of the usual length it's a little over the gap.
  const groin = seen < 0.22 ? 0.465 : seen > 0.34 && seen < 0.465 ? seen + 0.75 * (0.465 - seen) : seen;
  const k = groin / 0.475; // long or short legs
  out.groin = V(0, groin, solid.depth(0, groin + 0.02));

  // The legs: what stands on the floor, up to the groin.
  const leg = new Uint8Array(solid.count);
  const stack = [];
  const v = V(0, 0, 0);
  solid.each((x, y, z, i) => y < 0.02 && Math.abs(x) < 0.3 && ((leg[i] = 1), stack.push(i)));
  while (stack.length) {
    const i = stack.pop();
    for (const [o] of solid.around) {
      const j = solid.id[solid.cell[i] + o];
      if (j >= 0 && !leg[j] && solid.place(j, v).y < groin - 0.01) (leg[j] = 1), stack.push(j);
    }
  }
  const slice = (s, y0, y1) => {
    const c = V(0, 0, 0);
    let n = 0;
    solid.each((x, y, z, i) => { if (leg[i] && x * s > 0 && y > y0 && y < y1) c.add(v.set(x, y, z)), n++; });
    return n ? c.divideScalar(n) : null;
  };
  const ankleY = 0.06 * clamp(k, 0.7, 1.2), hipY = groin + 0.055 * clamp(k, 0.7, 1.2);
  const kneeY = ankleY + 0.485 * (hipY - ankleY);
  for (const [S, s] of [["L", 1], ["R", -1]])
    for (const [id, y, x] of [["knee", kneeY, 0.07], ["ankle", ankleY, 0.087]]) {
      const c = slice(s, y - 0.015, y + 0.015);
      out[`${S}.${id}`] = c ? c.setY(y) : V(s * x, y, solid.depth(s * x, y));
    }

  // The arms: their tip is the part of each side that's furthest from the chest, and they end where the body gets thick.
  const chest = groin + (1 - groin) * 0.47;
  const reach = solid.distances([V(0, chest, solid.depth(0, chest))]);
  for (const [S, s] of [["L", 1], ["R", -1]]) {
    const no = new Uint8Array(solid.count);
    let arm = null;
    // What's furthest may be a sword or the hem of a coat: then the next furthest, and so on.
    for (let tries = 0; tries < 7; tries++) {
      let tip = -1;
      solid.each((x, y, z, i) => {
        if (!leg[i] && !no[i] && x * s > 0.1 && y > groin * 0.55 && isFinite(reach[i]) && (tip < 0 || reach[i] > reach[tip])) tip = i;
      });
      if (tip < 0) break;
      const found = armFrom(solid, tip, s, chest);
      if (found && (!arm || found.off < arm.off)) arm = found;
      if (arm && arm.off < 0.07) break;
      const near = solid.distances([solid.place(tip, v).clone()], 0.1);
      for (let i = 0; i < near.length; i++) if (isFinite(near[i])) no[i] = 1;
    }
    if (arm) Object.assign(out, { [`${S}.shoulder`]: arm.shoulder, [`${S}.elbow`]: arm.elbow, [`${S}.wrist`]: arm.wrist });
    else
      for (const [id, x, y] of [["shoulder", 0.102, 0.801], ["elbow", 0.224, 0.694], ["wrist", 0.307, 0.612]])
        out[`${S}.${id}`] = V(s * x, groin + ((y - 0.475) * (1 - groin)) / 0.525, 0);
  }
  // Arms are equally long: when one side's guess is off, it follows the other.
  const long = (S) => out[`${S}.shoulder`].distanceTo(out[`${S}.elbow`]) + out[`${S}.elbow`].distanceTo(out[`${S}.wrist`]);
  const [l, r] = [long("L"), long("R")];
  if (Math.abs(l - r) > 0.06) {
    const [good, bad] = Math.abs(l - 0.3) < Math.abs(r - 0.3) ? ["L", "R"] : ["R", "L"];
    for (const id of ["shoulder", "elbow", "wrist"]) {
      const p = out[`${good}.${id}`];
      out[`${bad}.${id}`] = V(-p.x, p.y, solid.depth(-p.x, p.y, p.z));
    }
  }

  // The chin: above the neck, which is the narrowest part over the shoulders, where the face comes forward.
  const shoulder = (out["L.shoulder"].y + out["R.shoulder"].y) / 2;
  const width = [], face = [];
  solid.each((x, y, z) => {
    const j = Math.floor(y / h);
    if (Math.abs(z) < 1 && Math.abs(x) < 0.16) (width[j] = Math.max(width[j] || 0, Math.abs(x)));
    if (Math.abs(x) < 0.02) face[j] = Math.max(face[j] ?? -Infinity, z);
  });
  const from = Math.ceil((shoulder + 0.025) / h), to = Math.floor((shoulder + (1 - shoulder) * 0.62) / h);
  let neck = from;
  for (let j = from; j <= to; j++) if ((width[j] ?? 9) < (width[neck] ?? 9) - 1e-6) neck = j;
  let most = -Infinity;
  for (let j = neck; j <= neck + 0.08 / h; j++) most = Math.max(most, face[j] ?? -Infinity);
  let chin = neck;
  while (chin < neck + 0.08 / h && (face[chin] ?? -Infinity) < face[neck] + 0.5 * (most - face[neck])) chin++;
  const usual = shoulder + (1 - shoulder) * 0.37;
  const y = clamp(chin * h, usual - 0.05, usual + 0.05);
  out.chin = V(0, y, solid.depth(0, y));
  return out;
}

// Follows an arm from the TIP of its hand back to the shoulder.
function armFrom(solid, tip, s, chest) {
  const v = V(0, 0, 0);
  const back = solid.distances([solid.place(tip, v).clone()], 0.62);
  const wide = 0.012;
  const bands = [];
  solid.each((x, y, z, i) => {
    if (!isFinite(back[i]) || x * s < 0) return;
    const b = (bands[Math.floor(back[i] / wide)] ||= { n: 0, p: V(0, 0, 0) });
    b.n++;
    b.p.add(v.set(x, y, z));
  });
  for (const b of bands) if (b) b.p.divideScalar(b.n);
  // The forearm's thickness, and the first place past the elbow that's much thicker: the armpit.
  const sizes = bands.slice(Math.round(0.11 / wide), Math.round(0.25 / wide)).filter(Boolean).map((b) => b.n).sort((a, b) => a - b);
  if (sizes.length < 4) return null;
  const usual = sizes[sizes.length >> 1];
  let end = -1;
  for (let i = Math.round(0.24 / wide); i < bands.length - 1 && end < 0; i++) if (bands[i] && bands[i + 1] && bands[i].n > 2.6 * usual && bands[i + 1].n > 2.6 * usual) end = i;
  const along = (d) => {
    const f = d / wide - 0.5, i = clamp(Math.floor(f), 0, bands.length - 2);
    const a = bands[i], b = bands[i + 1] || a;
    return a ? a.p.clone().lerp(b.p, clamp(f - i, 0, 1)) : null;
  };
  // The joint is past the armpit, on in the direction of the upper arm.
  const armpit = end < 0 ? 0.34 : end * wide;
  const p1 = along(armpit - 0.1), p2 = along(armpit - 0.025);
  if (!p1 || !p2) return null;
  const dir = p2.clone().sub(p1).normalize();
  let more = 0.075;
  while (more > 0 && (p2.x + dir.x * more) * s < 0.095) more -= 0.005;
  const shoulder = p2.clone().addScaledVector(dir, more);
  const length = armpit - 0.025 + more;
  const [elbow, wrist] = [0.6, 0.255].map((f) => along(length * f));
  if (!elbow || !wrist || Math.abs(shoulder.x) > Math.abs(wrist.x) + 0.05 || Math.abs(shoulder.x) > 0.26 || shoulder.y < chest || shoulder.y > chest + 0.22) return null;
  return { shoulder, elbow, wrist, off: Math.abs(length - 0.4) + (end < 0 ? 0.1 : 0) };
}

// ---------- bones ----------

// The skeleton: name, parent, and the name's slot in the importer's mapping (the names are ones it knows).
const BONES = [
  ["Hips", null], ["Spine", "Hips"], ["Spine1", "Spine"], ["Spine2", "Spine1"], ["Neck", "Spine2"], ["Head", "Neck"],
  ...["Left", "Right"].flatMap((s) => [
    [`${s}Shoulder`, "Spine2"], [`${s}Arm`, `${s}Shoulder`], [`${s}ForeArm`, `${s}Arm`], [`${s}Hand`, `${s}ForeArm`],
    [`${s}UpLeg`, "Hips"], [`${s}Leg`, `${s}UpLeg`], [`${s}Foot`, `${s}Leg`], [`${s}ToeBase`, `${s}Foot`],
  ]),
];

const NAMES = BONES.map(([b]) => b);
// How many bones apart two bones are along the skeleton.
const STEPS = (() => {
  const parent = BONES.map(([, p]) => NAMES.indexOf(p));
  const up = (i) => { const l = []; for (; i >= 0; i = parent[i]) l.push(i); return l; };
  return NAMES.map((_, a) => NAMES.map((_, b) => {
    const A = up(a), B = up(b), join = A.find((i) => B.includes(i));
    return A.indexOf(join) + B.indexOf(join);
  }));
})();

// Every bone's joint, and SEEDS: points inside the part of the body it moves.
export function jointsFrom(markers, body) {
  const { solid } = body;
  const m = (id) => markers[id].clone();
  const J = {}, seeds = {};
  const groin = m("groin"), chin = m("chin");
  const up = (m("L.shoulder").y + m("R.shoulder").y) / 2;
  const long = clamp(groin.y / 0.475, 0.5, 1.3);
  const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n));
  const mid = (a, b) => a.clone().lerp(b, 0.5);

  const thighY = groin.y + 0.055 * long;
  const sides = [["Left", "L", 1], ["Right", "R", -1]];
  for (const [side, S, s] of sides) {
    const knee = m(`${S}.knee`), ankle = m(`${S}.ankle`);
    // The thigh goes up from the knee towards the middle, to over the thickest of the leg.
    const x = clamp(0.73 * Math.abs(knee.x - groin.x), 0.035, 0.1) * s + groin.x;
    J[`${side}UpLeg`] = V(x, thighY, solid.depth(x, thighY, groin.z));
    J[`${side}Leg`] = knee;
    J[`${side}Foot`] = ankle;
    // The foot: its toes are what reaches furthest to the front, near the floor.
    let tip = ankle.z + 0.1 * long, heel = ankle.z - 0.03;
    const toes = [], back = [];
    solid.each((px, py, pz) => {
      if (py < ankle.y && Math.abs(px - ankle.x) < 0.06 && Math.abs(pz - ankle.z) < 0.22) (pz > ankle.z ? toes : back).push(pz);
    });
    if (toes.length) tip = toes.reduce((a, b) => Math.max(a, b));
    if (back.length) heel = back.reduce((a, b) => Math.min(a, b));
    let tx = 0, tn = 0;
    solid.each((px, py, pz) => { if (py < ankle.y && Math.abs(px - ankle.x) < 0.08 && pz > ankle.z + 0.6 * (tip - ankle.z) && pz <= tip) (tx += px), tn++; });
    const low = Math.min(0.022, ankle.y * 0.5);
    const end = V(tn ? tx / tn : ankle.x, low, tip);
    const ball = ankle.clone().lerp(end, 0.64).setY(low);
    J[`${side}ToeBase`] = ball;
    seeds[`${side}UpLeg`] = line(J[`${side}UpLeg`], knee);
    seeds[`${side}Leg`] = line(knee, ankle);
    seeds[`${side}Foot`] = [...line(ankle, ball), ...line(ankle, V(ankle.x, low, (heel + ankle.z) / 2))];
    seeds[`${side}ToeBase`] = line(ball, ball.clone().lerp(end, 0.85));
  }

  const hips = mid(J.LeftUpLeg, J.RightUpLeg);
  hips.y = thighY + 0.035 * long;
  hips.x = groin.x;
  hips.z = solid.depth(hips.x, hips.y, groin.z);
  const neckY = up + 0.5 * (chin.y - up);
  const neck = V(chin.x * 0.6 + groin.x * 0.4, neckY, solid.depth(chin.x, neckY, chin.z) - 0.005);
  // The head turns about a point a little over the chin and behind the face.
  const headY = chin.y + 0.035 * clamp((1 - chin.y) / 0.125, 0.8, 2);
  const head = V(chin.x, headY, solid.depth(chin.x, headY, chin.z) - 0.01);
  J.Hips = hips;
  J.Neck = neck;
  J.Head = head;
  const spine = (f) => {
    const p = hips.clone().lerp(neck, f);
    p.z = THREE.MathUtils.lerp(p.z, solid.depth(p.x, p.y, p.z), 0.5) - 0.012;
    return p;
  };
  J.Spine = spine(0.2);
  J.Spine1 = spine(0.45);
  J.Spine2 = spine(0.7);

  const shoulderX = (Math.abs(m("L.shoulder").x - groin.x) + Math.abs(m("R.shoulder").x - groin.x)) / 2;
  // The body is a slab and not a stick: without this, the arms would pull on the ribs.
  const slab = (a, b, half) => line(a, b, 6).flatMap((p) => [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((f) => {
    const x = p.x + f * half, z = solid.depth(x, p.y, p.z);
    return V(x, p.y, Math.abs(z - p.z) < 0.08 ? z : p.z);
  }));
  const hipX = Math.abs(J.LeftUpLeg.x - J.RightUpLeg.x) / 2;
  seeds.Hips = slab(V(hips.x, thighY + 0.012, hips.z), J.Spine, hipX * 1.1);
  const waist = Math.max(hipX, shoulderX * 0.6);
  seeds.Spine = slab(J.Spine, J.Spine1, waist);
  seeds.Spine1 = slab(J.Spine1, J.Spine2, shoulderX * 0.68);
  const top = Math.max(J.Spine2.y + 0.01, up - 0.035);
  seeds.Spine2 = [...slab(J.Spine2, V(neck.x, top, neck.z), shoulderX * 0.66), ...line(V(neck.x, top, neck.z), neck, 4)];
  seeds.Neck = line(neck, head).slice(0, -2);
  const crown = V(head.x, head.y + (1 - head.y) * 0.75, head.z);
  const jaw = V(chin.x, chin.y + 0.018, solid.depth(chin.x, chin.y + 0.018, chin.z) + 0.03);
  seeds.Head = [...line(head, crown), ...line(head, jaw, 5)];

  for (const [side, S, s] of sides) {
    const shoulder = m(`${S}.shoulder`), elbow = m(`${S}.elbow`), wrist = m(`${S}.wrist`);
    const collar = V(neck.x + s * 0.13 * shoulderX, shoulder.y + 0.004, THREE.MathUtils.lerp(neck.z, shoulder.z, 0.3));
    J[`${side}Shoulder`] = collar;
    J[`${side}Arm`] = shoulder;
    J[`${side}ForeArm`] = elbow;
    J[`${side}Hand`] = wrist;
    // The hand goes on from the forearm, as far as there is something.
    const dir = wrist.clone().sub(elbow).normalize();
    let far = 0.04;
    const q = V(0, 0, 0);
    solid.each((x, y, z) => {
      const t = q.set(x, y, z).sub(wrist).dot(dir);
      if (t > far && t < 0.17 && q.addScaledVector(dir, -t).length() < 0.05) far = t;
    });
    seeds[`${side}Shoulder`] = line(collar.clone().lerp(shoulder, 0.25), collar.clone().lerp(shoulder, 0.85), 6);
    seeds[`${side}Arm`] = line(shoulder, elbow);
    seeds[`${side}ForeArm`] = line(elbow, wrist);
    seeds[`${side}Hand`] = line(wrist, wrist.clone().addScaledVector(dir, far * 0.85));
  }
  return { J, seeds };
}

// ---------- skin weights ----------

// Which bones move each cube, and how much.
function cubeWeights(solid, seeds) {
  const n = solid.count;
  const names = NAMES;
  const fields = names.map((b) => solid.distances(seeds[b]));
  let W = names.map(() => new Float32Array(n));
  const lost = [];
  const least = solid.h;
  for (let k = 0; k < n; k++) {
    let near = -1;
    for (let b = 0; b < names.length; b++) if (fields[b][k] < (near < 0 ? Infinity : fields[near][k])) near = b;
    if (near < 0) {
      lost.push(k);
      continue;
    }
    // Twice as far, a sixteenth of the pull. Bones far along the skeleton have none, however close they are.
    let sum = 0;
    const d0 = fields[near][k] + least;
    for (let b = 0; b < names.length; b++) {
      if (STEPS[near][b] > 2 || !isFinite(fields[b][k])) continue;
      const w = (d0 / (fields[b][k] + least)) ** 4;
      if (w > 0.01) sum += W[b][k] = w;
    }
    for (let b = 0; b < names.length; b++) W[b][k] /= sum;
  }
  // Loose pieces that touch nothing (a hat, glasses, armour plates) follow the body nearest to them.
  if (lost.length) adopt(solid, W, lost);
  // Smooth out what's left of edges.
  const { id, cell, step } = solid;
  const six = [step[0], -step[0], step[1], -step[1], step[2], -step[2]];
  for (let round = 0; round < 5; round++)
    W = W.map((w) => {
      const out = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        let sum = 2 * w[k], c = 2;
        for (const o of six) {
          const j = id[cell[k] + o];
          if (j >= 0) (sum += w[j]), c++;
        }
        out[k] = sum / c;
      }
      return out;
    });
  return W;
}

function adopt(solid, W, lost) {
  const { cell, around, id } = solid;
  const isLost = new Uint8Array(solid.count);
  for (const k of lost) isLost[k] = 1;
  // Grow outwards from the body through the empty space, remembering where from.
  const from = new Int32Array(id.length).fill(-1);
  let ring = [];
  for (let k = 0; k < solid.count; k++) if (!isLost[k]) (from[cell[k]] = k), ring.push(cell[k]);
  if (!ring.length) throw new RigError("No part of the model is near the markers.");
  while (ring.length) {
    const next = [];
    for (const i of ring) for (const [o] of around) {
      const j = i + o;
      if (j < 0 || j >= from.length || from[j] >= 0) continue;
      from[j] = from[i];
      next.push(j);
    }
    ring = next;
  }
  const done = new Uint8Array(solid.count);
  for (const k0 of lost) {
    if (done[k0]) continue;
    const piece = [k0];
    done[k0] = 1;
    for (let q = 0; q < piece.length; q++) for (const [o] of around) {
      const j = id[cell[piece[q]] + o];
      if (j >= 0 && !done[j]) (done[j] = 1), piece.push(j);
    }
    const small = piece.length < solid.count * 0.04;
    for (const w of W) {
      // A small piece moves as one; a big one (a robe around everything) bends with what it covers.
      if (small) {
        let sum = 0;
        for (const k of piece) sum += w[from[cell[k]]];
        for (const k of piece) w[k] = sum / piece.length;
      } else {
        const got = piece.map((k) => w[from[cell[k]]]);
        piece.forEach((k, i) => (w[k] = got[i]));
      }
    }
  }
}

// The weights of each vertex, read from the cubes around it. The same place gives the same weights, so seams stay shut.
function vertexWeights(body, part, names, W) {
  const { solid } = body;
  const { h, o, n: [nx, ny, nz], id } = solid;
  const count = part.pos.length / 3;
  const all = new Float32Array(count * names.length);
  const v = V(0, 0, 0);
  for (let i = 0; i < count; i++) {
    v.fromArray(part.pos, i * 3).applyMatrix4(body.toShare);
    const fx = (v.x - o.x) / h - 0.5, fy = (v.y - o.y) / h - 0.5, fz = (v.z - o.z) / h - 0.5;
    const x = Math.floor(fx), y = Math.floor(fy), z = Math.floor(fz);
    let sum = 0;
    const base = i * names.length;
    for (let c = 0; c < 8; c++) {
      const a = x + (c & 1), b = y + ((c >> 1) & 1), d = z + (c >> 2);
      if (a < 0 || b < 0 || d < 0 || a >= nx || b >= ny || d >= nz) continue;
      const k = id[a + nx * (b + ny * d)];
      if (k < 0) continue;
      const w = (c & 1 ? fx - x : 1 - fx + x) * (c & 2 ? fy - y : 1 - fy + y) * (c & 4 ? fz - z : 1 - fz + z) + 1e-6;
      sum += w;
      for (let m = 0; m < names.length; m++) all[base + m] += w * W[m][k];
    }
    if (!sum) {
      const k = solid.nearest(v, 0.5);
      sum = 1;
      if (k >= 0) for (let m = 0; m < names.length; m++) all[base + m] = W[m][k];
    }
    for (let m = 0; m < names.length; m++) all[base + m] /= sum;
  }
  return all;
}

// Pieces of the mesh that hang together, for parts that mustn't bend. Returns each vertex's piece.
function piecesOf(part) {
  const { pos } = part;
  const count = pos.length / 3;
  const up = Int32Array.from({ length: count }, (_, i) => i);
  const root = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const same = new Map();
  for (let i = 0; i < count; i++) {
    const key = `${pos[i * 3]},${pos[i * 3 + 1]},${pos[i * 3 + 2]}`;
    if (same.has(key)) up[root(i)] = root(same.get(key));
    else same.set(key, i);
  }
  const index = part.mesh.geometry.index;
  const n = index ? index.count : count;
  const at = (k) => (index ? index.getX(k) : k);
  for (let t = 0; t + 2 < n; t += 3) (up[root(at(t))] = root(at(t + 1))), (up[root(at(t + 1))] = root(at(t + 2)));
  return Int32Array.from({ length: count }, (_, i) => root(i));
}

// Corrects the weights of the mesh's separate pieces. A small one never hangs between two limbs (a plate on the hip that
// touches the forearm), and with STIFF, small ones and those that mostly follow one bone don't bend at all.
function settlePieces(body, part, all, stiff) {
  const B = NAMES.length, count = part.pos.length / 3;
  const piece = piecesOf(part);
  const pieces = new Map();
  const v = V(0, 0, 0);
  for (let i = 0; i < count; i++) {
    let p = pieces.get(piece[i]);
    if (!p) pieces.set(piece[i], (p = { sum: new Float32Array(B), n: 0, box: new THREE.Box3() }));
    p.n++;
    p.box.expandByPoint(v.fromArray(part.pos, i * 3));
    for (let b = 0; b < B; b++) p.sum[b] += all[i * B + b];
  }
  for (const p of pieces.values()) {
    p.main = p.sum.reduce((best, s, b) => (s > p.sum[best] ? b : best), 0);
    const size = p.box.getSize(v);
    p.small = Math.max(size.x, size.y, size.z) < 0.28 * body.height;
    p.stiff = stiff && (p.small || p.sum[p.main] > 0.5 * p.n);
  }
  for (let i = 0; i < count; i++) {
    const p = pieces.get(piece[i]), at = i * B;
    if (!p.small && !p.stiff) continue;
    let sum = 0;
    for (let b = 0; b < B; b++) {
      if (p.stiff ? b !== p.main : STEPS[p.main][b] > 2) all[at + b] = 0;
      sum += all[at + b];
    }
    if (sum < 0.1) all[at + p.main] = 1; // what's left is made to add up to 1 later
  }
}

// Turns the model into a rigged one: what describeSource() gives for it, with bones and skin.
// options.stiff: pieces that mostly follow one bone follow only that one (robots, armour).
export function rig(src, body, markers, options = {}) {
  const missing = MARKERS.filter((m) => !markers[m.id]);
  if (missing.length) throw new RigError(`Not placed yet: ${missing.map((m) => m.label.toLowerCase()).join(", ")}.`);
  const { J, seeds } = jointsFrom(markers, body);
  const names = NAMES;
  const W = cubeWeights(body.solid, seeds);

  const toFile = body.toShare.clone().invert();
  const root = new THREE.Group();
  root.name = src.root.name || src.name;
  const at = new Map(names.map((b) => [b, J[b].clone().applyMatrix4(toFile)]));
  const bones = BONES.map(([name]) => Object.assign(new THREE.Bone(), { name }));
  BONES.forEach(([name, p], i) => {
    const b = bones[i];
    b.position.copy(at.get(name));
    if (p) b.position.sub(at.get(p));
    (p ? bones[names.indexOf(p)] : root).add(b);
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const B = names.length;
  for (const part of body.parts) {
    const { mesh, pos, nrm } = part;
    const all = vertexWeights(body, part, names, W);
    const count = pos.length / 3;
    settlePieces(body, part, all, !!options.stiff);
    const SI = new Uint16Array(count * 4), SW = new Float32Array(count * 4);
    const order = [];
    for (let i = 0; i < count; i++) {
      order.length = 0;
      for (let b = 0; b < B; b++) if (all[i * B + b] > 0.004) order.push(b);
      order.sort((a, b) => all[i * B + b] - all[i * B + a]);
      const top = order.slice(0, 4);
      const sum = top.reduce((s, b) => s + all[i * B + b], 0) || 1;
      top.forEach((b, c) => (SI[i * 4 + c] = b, SW[i * 4 + c] = all[i * B + b] / sum));
    }
    const old = mesh.geometry;
    const geo = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(old.attributes)) if (!/^(position|normal|tangent|skinIndex|skinWeight)$/.test(name)) geo.setAttribute(name, a.clone());
    geo.setAttribute("position", new THREE.BufferAttribute(pos.slice(), 3));
    if (nrm) geo.setAttribute("normal", new THREE.BufferAttribute(nrm.slice(), 3));
    if (old.index) geo.setIndex(old.index.clone());
    for (const g of old.groups) geo.addGroup(g.start, g.count, g.materialIndex);
    geo.setAttribute("skinIndex", new THREE.BufferAttribute(SI, 4));
    geo.setAttribute("skinWeight", new THREE.BufferAttribute(SW, 4));
    const sm = new THREE.SkinnedMesh(geo, mesh.material);
    sm.name = mesh.name;
    sm.frustumCulled = false;
    root.add(sm);
    sm.bind(skeleton, new THREE.Matrix4());
  }
  const out = describeSource({ ...src, root });
  for (const key of ["notes", "fixed", "blend"]) if (src[key] !== undefined) out[key] = src[key];
  out.rigged = true;
  return out;
}
