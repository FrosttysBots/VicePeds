// Prints what a GLB holds: meshes, skins, the skeleton's root bones and the main SKEL_ chain with rest transforms.
import { readFileSync } from "node:fs";
const buf = readFileSync(process.argv[2]);
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB");
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
const nodes = gltf.nodes;
console.log("asset", JSON.stringify(gltf.asset));
console.log("scenes", gltf.scenes?.length, "nodes", nodes.length, "meshes", gltf.meshes?.length, "skins", gltf.skins?.length,
  "materials", gltf.materials?.length, "images", gltf.images?.length, "animations", gltf.animations?.length ?? 0);
const parent = new Array(nodes.length).fill(-1);
nodes.forEach((n, i) => (n.children || []).forEach(c => (parent[c] = i)));
for (const [i, s] of (gltf.skins || []).entries()) console.log("skin", i, "joints", s.joints.length, "skeleton", s.skeleton, nodes[s.skeleton]?.name);
const roots = nodes.map((n, i) => i).filter(i => parent[i] < 0);
console.log("root nodes:", roots.map(i => `${i}:${nodes[i].name}`).join(", "));
const want = process.argv[3] ? new RegExp(process.argv[3]) : /^SKEL_/;
const depth = i => (parent[i] < 0 ? 0 : 1 + depth(parent[i]));
for (const [i, n] of nodes.entries()) {
  if (!want.test(n.name || "")) continue;
  const f = a => (a ? a.map(v => +v.toFixed(3)).join(",") : "-");
  console.log(`${"  ".repeat(Math.min(depth(i), 12))}${n.name} [parent ${nodes[parent[i]]?.name}] t(${f(n.translation)}) r(${f(n.rotation)}) s(${f(n.scale)})${n.matrix ? " matrix" : ""}`);
}
for (const [i, m] of (gltf.meshes || []).entries()) {
  const p = m.primitives[0];
  console.log("mesh", i, m.name, "prims", m.primitives.length, "attrs", Object.keys(p.attributes).join(" "));
  if (i > 6) { console.log("..."); break; }
}
