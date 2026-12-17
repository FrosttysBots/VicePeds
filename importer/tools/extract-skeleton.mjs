// Pulls GTA VI's ped skeleton out of SixNG character exports into data/skeleton_<kind>.json: every joint of the
// skin with its parent and rest transform (local translation and rotation), parents first. The importer fits
// models onto these. Run it again after a new SixNG export:  node tools/extract-skeleton.mjs [sixng work/out dir]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2] || "";
const sources = [
  { kind: "male", label: "Male (Jason's skeleton)", file: "characters/cs_jason/cs_jason_outfit1.glb", top: "cs_jason" },
  { kind: "female", label: "Female (Lucia's skeleton)", file: "characters/cs_lucia/cs_lucia_outfit1.glb", top: "cs_lucia" },
];

for (const s of sources) {
  const path = join(out, s.file);
  if (!existsSync(path)) {
    console.log(`skipped ${s.kind}: ${path} not found`);
    continue;
  }
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path} is not a GLB`);
  const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
  const nodes = gltf.nodes;
  const parent = new Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
  const joints = gltf.skins[0].joints;
  const isJoint = new Set(joints);
  // Parents first.
  const order = [];
  const seen = new Set();
  const visit = (j) => {
    if (seen.has(j)) return;
    if (isJoint.has(parent[j])) visit(parent[j]);
    seen.add(j);
    order.push(j);
  };
  joints.forEach(visit);
  const index = new Map(order.map((j, k) => [j, k]));
  const round = (a, d) => a.map((v) => +v.toFixed(d));
  const bones = order.map((j) => {
    const n = nodes[j];
    if (n.matrix) throw new Error(`${n.name}: a matrix, not translation / rotation / scale`);
    const bone = {
      n: n.name,
      p: isJoint.has(parent[j]) ? index.get(parent[j]) : -1,
      t: round(n.translation || [0, 0, 0], 6),
      r: round(n.rotation || [0, 0, 0, 1], 7),
    };
    // A few facial helpers are scaled (FB_Teeth_Additive_Bot).
    if (n.scale && n.scale.some((v) => Math.abs(v - 1) > 1e-6)) bone.s = round(n.scale, 6);
    return bone;
  });
  const roots = bones.filter((b) => b.p < 0).map((b) => b.n);
  // How tall the character is and where its soles are, from the meshes' bind positions. Soles come from the
  // feet and shoes (a watch, for one, is stored at the origin and only moved to the wrist by its bones);
  // the top from the head, not a hat.
  let minY = Infinity, maxY = -Infinity, triangles = 0;
  for (const m of gltf.meshes) for (const pr of m.primitives) triangles += (gltf.accessors[pr.indices]?.count ?? 0) / 3;
  const range = (test) => {
    let lo = Infinity, hi = -Infinity;
    for (const m of gltf.meshes) {
      if (!test(m.name || "")) continue;
      for (const pr of m.primitives) {
        const acc = gltf.accessors[pr.attributes.POSITION];
        if (acc?.min && acc?.max) {
          lo = Math.min(lo, acc.min[1]);
          hi = Math.max(hi, acc.max[1]);
        }
      }
    }
    return [lo, hi];
  };
  minY = range((n) => /(feet|foot|shoe|boot|sneaker|sandal|heel)/i.test(n))[0];
  maxY = range((n) => /_head_/i.test(n) && !/(eye|teeth|hair|lash|brow)/i.test(n))[1];
  if (!isFinite(minY) || !isFinite(maxY)) throw new Error(`${s.file}: no feet / shoes or head mesh to measure from`);
  const data = { kind: s.kind, label: s.label, source: s.file, top: s.top, height: +(maxY - minY).toFixed(4), triangles: Math.round(triangles),
                 feetY: +minY.toFixed(4), roots, bones };
  writeFileSync(`data/skeleton_${s.kind}.json`, JSON.stringify(data));
  console.log(`${s.kind}: ${bones.length} bones, ${data.height} m tall, soles at y ${data.feetY}, ${data.triangles} triangles`);
}
