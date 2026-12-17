// Checks joints placed by hand on the blocky test characters: node tools/test-placing.mjs (npm test bundles it first)
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describeSource } from "../src/source.js";
import { autoMap, SLOTS } from "../src/bonemap.js";
import { fit } from "../src/fit.js";
import { TARGETS } from "../src/skeleton.js";

globalThis.self = globalThis;
let bad = 0;
const check = (ok, what) => (ok ? console.log("ok  ", what) : (bad++, console.log("FAIL", what)));
const load = async (name) => {
  const bytes = readFileSync(new URL(`../test-assets/${name}`, import.meta.url.includes("dist") ? new URL("../tools/x", import.meta.url) : import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  return describeSource({ root: gltf.scene, animations: [], fileName: name, name: name.replace(/\.\w+$/, "") });
};
const target = TARGETS.male;
const near = (a, b, d) => a.distanceTo(b) <= d;
// How much skin each game bone holds, and the worst sum of a vertex's weights.
const skin = (f) => {
  const held = new Map();
  let worst = 0;
  for (const m of f.meshes) {
    const { skinIndex: I, skinWeight: W } = m.geometry.attributes;
    for (let v = 0; v < I.count; v++) {
      let sum = 0;
      for (let c = 0; c < 4; c++) {
        const w = W.getComponent(v, c);
        sum += w;
        const n = f.skeleton.bones[I.getComponent(v, c)].name;
        held.set(n, (held.get(n) || 0) + w);
      }
      worst = Math.max(worst, Math.abs(sum - 1));
    }
  }
  return { held, worst };
};

for (const name of ["blocky_mixamo.glb", "blocky_zup.glb"]) {
  const src = await load(name);
  const map = autoMap(src.info, target);
  const plain = fit(src, map, target, { heightMode: "model" });
  for (const height of [0.12, 1.83, 9.15]) {
    const f = fit(src, map, target, { heightMode: "custom", height });
    check(Math.abs(f.height - height) < 0.01 * height, `${name} at ${height} m`);
    // Every joint put exactly where it already is changes nothing.
    const same = fit(src, map, target, { heightMode: "custom", height, placed: new Map([...f.joints].map(([id, p]) => [id, f.share(p)])) });
    const off = Math.max(...[...f.bones].map(([n, b]) => b.getWorldPosition(new THREE.Vector3()).distanceTo(same.bones.get(n).getWorldPosition(new THREE.Vector3()))));
    check(off < height * 0.002, `  placing joints where they are moves no bone (${(off * 1000).toFixed(3)} mm)`);
    // Moved joints land where they were put.
    const to = f.joints.get("L.forearm").clone().add(new THREE.Vector3(0.03, 0.02, -0.01).multiplyScalar(height));
    const moved = fit(src, map, target, { heightMode: "custom", height, placed: new Map([["L.forearm", f.share(to)]]) });
    check(near(moved.bones.get("SKEL_L_Forearm").getWorldPosition(new THREE.Vector3()), to, height * 1e-4), "  a moved joint lands where it was put");
  }
  // Take joints away one at a time, and add them by hand: near where the model really had them, with their skin.
  const full = skin(plain);
  for (const slot of SLOTS.filter((s) => map.has(s.id) && /^(neck|L\.(forearm|hand|calf|foot|toe|index2))$/.test(s.id))) {
    const less = new Map(map);
    less.delete(slot.id);
    const f = fit(src, less, target, { heightMode: "model", placed: new Map([[slot.id, null]]) });
    const gap = f.joints.get(slot.id).distanceTo(plain.joints.get(slot.id));
    const now = skin(f);
    const got = now.held.get(slot.game) || 0, had = full.held.get(slot.game) || 0;
    check(gap < 0.1, `  ${slot.id} added ${(gap * 100).toFixed(1)} cm from the model's own`);
    check(got > 0 && now.worst < 1e-4, `  ${slot.id} holds ${got.toFixed(0)} vertices' worth of skin (${had.toFixed(0)} with its bone)`);
  }
}
console.log(bad ? `${bad} failed` : "all good");
process.exit(bad ? 1 : 0);
