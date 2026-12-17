// Writes blocky test characters into test-assets/: a T-posed humanoid in centimetres with
//   blocky_mixamo.glb  Mixamo bone names, Y-up
//   blocky_zup.glb     the same, Z-up and facing -Y (as from Blender without axis conversion)
//   blocky_unreal.glb  Unreal bone names
// Bones are oriented with +Y along the bone (like Mixamo's), so local rotations aren't identity.
import * as THREE from "three";
import { writeFileSync, mkdirSync } from "node:fs";

const joints = [];
const add = (name, parent, p) => joints.push({ name, parent, p: new THREE.Vector3(...p) });
add("Hips", null, [0, 95, 0]);
add("Spine", "Hips", [0, 105, 0]);
add("Spine1", "Spine", [0, 117, 0]);
add("Spine2", "Spine1", [0, 130, 0]);
add("Neck", "Spine2", [0, 148, 0]);
add("Head", "Neck", [0, 158, 0]);
add("HeadTop_End", "Head", [0, 180, 0]);
const FING = {
  Thumb: [[73, 141, 3], [76, 140.5, 5], [78.5, 140, 6.5], [80.5, 139.8, 7.5]],
  Index: [[79, 142, 2.2], [83.5, 142, 2.2], [86.5, 142, 2.2], [89, 142, 2.2]],
  Middle: [[79.5, 142, 0], [84.5, 142, 0], [87.5, 142, 0], [90, 142, 0]],
  Ring: [[79, 142, -2], [83.5, 142, -2], [86.5, 142, -2], [88.5, 142, -2]],
  Pinky: [[78, 142, -3.8], [81.5, 142, -3.8], [84, 142, -3.8], [86, 142, -3.8]],
};
for (const [S, sx] of [["Left", 1], ["Right", -1]]) {
  const m = (p) => [p[0] * sx, p[1], p[2]];
  add(`${S}Shoulder`, "Spine2", m([5, 142, 0]));
  add(`${S}Arm`, `${S}Shoulder`, m([18, 142, 0]));
  add(`${S}ForeArm`, `${S}Arm`, m([45, 142, 0]));
  add(`${S}Hand`, `${S}ForeArm`, m([70, 142, 0]));
  for (const [f, pts] of Object.entries(FING)) pts.forEach((p, i) => add(`${S}Hand${f}${i + 1}`, i ? `${S}Hand${f}${i}` : `${S}Hand`, m(p)));
  add(`${S}UpLeg`, "Hips", m([9, 92, 0]));
  add(`${S}Leg`, `${S}UpLeg`, m([9, 50, 0]));
  add(`${S}Foot`, `${S}Leg`, m([9, 8, 0]));
  add(`${S}ToeBase`, `${S}Foot`, m([9, 2, 12]));
  add(`${S}Toe_End`, `${S}ToeBase`, m([9, 2, 20]));
}
const byName = new Map(joints.map((j, i) => [j.name, i]));

// Box segments: [bone, to joint, width, depth].
const segs = [
  ["Hips", "Spine", 30, 20], ["Spine", "Spine1", 30, 19], ["Spine1", "Spine2", 32, 20], ["Spine2", "Neck", 34, 20],
  ["Neck", "Head", 10, 10], ["Head", "HeadTop_End", 19, 22],
];
for (const S of ["Left", "Right"]) {
  segs.push([`${S}Shoulder`, `${S}Arm`, 9, 9], [`${S}Arm`, `${S}ForeArm`, 9, 9], [`${S}ForeArm`, `${S}Hand`, 7, 7], [`${S}Hand`, `${S}HandMiddle1`, 3, 9]);
  for (const f of Object.keys(FING)) for (let i = 1; i <= 3; i++) segs.push([`${S}Hand${f}${i}`, `${S}Hand${f}${i + 1}`, 1.6, 1.6]);
  segs.push([`${S}UpLeg`, `${S}Leg`, 15, 15], [`${S}Leg`, `${S}Foot`, 11, 11], [`${S}Foot`, `${S}ToeBase`, 10, 8], [`${S}ToeBase`, `${S}Toe_End`, 9, 5]);
}
const ends = new Set(joints.filter((j) => !joints.some((k) => k.parent === j.name)).map((j) => j.name));

const UNREAL = (n) => {
  const side = n.startsWith("Left") ? "_l" : n.startsWith("Right") ? "_r" : "";
  const b = n.replace(/^(Left|Right)/, "");
  const fixed = { Hips: "pelvis", Spine: "spine_01", Spine1: "spine_02", Spine2: "spine_03", Neck: "neck_01", Head: "head", HeadTop_End: "head_end",
    Shoulder: "clavicle", Arm: "upperarm", ForeArm: "lowerarm", Hand: "hand", UpLeg: "thigh", Leg: "calf", Foot: "foot", ToeBase: "ball", Toe_End: "ball_end" };
  if (fixed[b]) return fixed[b] + side;
  const f = b.match(/^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/);
  return f ? `${f[1].toLowerCase()}_0${f[2]}${side}` : n;
};

function build(file, rename, transform) {
  const P = joints.map((j) => transform(j.p.clone()));
  // World rotation of each bone: +Y along the bone towards its first child.
  const W = joints.map((j, i) => {
    const child = joints.findIndex((k) => k.parent === j.name);
    if (child < 0) return null;
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), P[child].clone().sub(P[i]).normalize());
  });
  joints.forEach((j, i) => {
    if (!W[i]) W[i] = W[byName.get(j.parent)].clone();
  });
  const nodes = joints.map((j, i) => {
    const pi = j.parent ? byName.get(j.parent) : -1;
    const pq = pi >= 0 ? W[pi] : new THREE.Quaternion();
    const t = pi >= 0 ? P[i].clone().sub(P[pi]).applyQuaternion(pq.clone().invert()) : P[i].clone();
    const r = pq.clone().invert().multiply(W[i]);
    return { name: rename(j.name), translation: t.toArray(), rotation: r.toArray(), children: [] };
  });
  joints.forEach((j, i) => j.parent && nodes[byName.get(j.parent)].children.push(i));
  nodes.forEach((n) => !n.children.length && delete n.children);

  // Mesh.
  const pos = [], nrm = [], jnt = [], wgt = [], idx = [];
  const tmp = new THREE.Vector3();
  for (const [bone, to, w, d] of segs) {
    const bi = byName.get(bone);
    const pi = joints[bi].parent ? byName.get(joints[bi].parent) : bi;
    const a = joints[bi].p, b = joints[byName.get(to)].p;
    const dir = b.clone().sub(a).normalize();
    const ref = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(dir, ref).normalize();
    const v = new THREE.Vector3().crossVectors(u, dir).normalize();
    const base = pos.length / 3;
    const rings = [0, 0.25, 0.5, 0.75, 1];
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    rings.forEach((t) => {
      const c = a.clone().lerp(b, t);
      for (const [su, sv] of corners) {
        const p = c.clone().addScaledVector(u, (su * w) / 2).addScaledVector(v, (sv * d) / 2);
        transform(p);
        pos.push(p.x, p.y, p.z);
        const n = transform(tmp.copy(u).multiplyScalar(su).addScaledVector(v, sv).normalize().add(new THREE.Vector3(0, 0, 0)), true);
        nrm.push(n.x, n.y, n.z);
        if (t === 0 && pi !== bi) {
          jnt.push(bi, pi, 0, 0);
          wgt.push(0.5, 0.5, 0, 0);
        } else {
          jnt.push(bi, 0, 0, 0);
          wgt.push(1, 0, 0, 0);
        }
      }
    });
    for (let r = 0; r < rings.length - 1; r++)
      for (let k = 0; k < 4; k++) {
        const a0 = base + r * 4 + k, a1 = base + r * 4 + ((k + 1) % 4), b0 = a0 + 4, b1 = a1 + 4;
        idx.push(a0, a1, b1, a0, b1, b0);
      }
    const last = base + (rings.length - 1) * 4;
    idx.push(base, base + 2, base + 1, base, base + 3, base + 2, last, last + 1, last + 2, last, last + 2, last + 3);
  }
  const ibm = [];
  joints.forEach((_, i) => ibm.push(...new THREE.Matrix4().compose(P[i], W[i], new THREE.Vector3(1, 1, 1)).invert().elements));

  // GLB.
  const parts = [];
  let offset = 0;
  const views = [], accessors = [];
  const push = (typed, target, accessor) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (offset % 4)) % 4;
    if (pad) parts.push(new Uint8Array(pad)), (offset += pad);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    parts.push(bytes);
    offset += bytes.length;
    accessors.push({ bufferView: views.length - 1, ...accessor });
    return accessors.length - 1;
  };
  const n = pos.length / 3;
  const mins = [0, 1, 2].map((c) => Math.min(...pos.filter((_, i) => i % 3 === c)));
  const maxs = [0, 1, 2].map((c) => Math.max(...pos.filter((_, i) => i % 3 === c)));
  const aPos = push(new Float32Array(pos), 34962, { componentType: 5126, count: n, type: "VEC3", min: mins, max: maxs });
  const aNrm = push(new Float32Array(nrm), 34962, { componentType: 5126, count: n, type: "VEC3" });
  const aJ = push(new Uint16Array(jnt), 34962, { componentType: 5123, count: n, type: "VEC4" });
  const aW = push(new Float32Array(wgt), 34962, { componentType: 5126, count: n, type: "VEC4" });
  const aI = push(new Uint32Array(idx), 34963, { componentType: 5125, count: idx.length, type: "SCALAR" });
  const aB = push(new Float32Array(ibm), null, { componentType: 5126, count: joints.length, type: "MAT4" });
  const bodyNode = nodes.length;
  nodes.push({ name: "Body", mesh: 0, skin: 0 });
  const armature = nodes.length;
  nodes.push({ name: "Armature", children: [0] });
  const json = {
    asset: { version: "2.0", generator: "VicePeds test model" },
    scene: 0,
    scenes: [{ nodes: [armature, bodyNode] }],
    nodes,
    meshes: [{ name: "Body", primitives: [{ attributes: { POSITION: aPos, NORMAL: aNrm, JOINTS_0: aJ, WEIGHTS_0: aW }, indices: aI, material: 0 }] }],
    materials: [{ name: "Skin", pbrMetallicRoughness: { baseColorFactor: [0.78, 0.6, 0.48, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    skins: [{ joints: joints.map((_, i) => i), inverseBindMatrices: aB, skeleton: 0 }],
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: offset }],
  };
  const bin = new Uint8Array(offset + ((4 - (offset % 4)) % 4));
  let o = 0;
  for (const p of parts) bin.set(p, o), (o += p.length);
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const total = 12 + 8 + js.length + 8 + bin.length;
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(total, 8);
  const c1 = Buffer.alloc(8);
  c1.writeUInt32LE(js.length, 0);
  c1.writeUInt32LE(0x4e4f534a, 4);
  const c2 = Buffer.alloc(8);
  c2.writeUInt32LE(bin.length, 0);
  c2.writeUInt32LE(0x004e4942, 4);
  mkdirSync("test-assets", { recursive: true });
  writeFileSync(`test-assets/${file}`, Buffer.concat([head, c1, js, c2, Buffer.from(bin)]));
  console.log(`test-assets/${file}: ${joints.length} bones, ${n} vertices, ${idx.length / 3} triangles`);
}

const same = (p) => p;
const zUp = (p) => p.set(p.x, -p.z, p.y);
build("blocky_mixamo.glb", (n) => `mixamorig:${n}`, same);
build("blocky_zup.glb", (n) => `mixamorig:${n}`, zUp);
build("blocky_unreal.glb", UNREAL, same);
