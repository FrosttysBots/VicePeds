// Checks the rig the importer builds, on the blocky test characters, whose real joints are known (npm test bundles it first)
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describeSource } from "../src/source.js";
import { autoMap } from "../src/bonemap.js";
import { fit } from "../src/fit.js";
import { TARGETS } from "../src/skeleton.js";
import { MARKERS, guessMarkers, prepare, rig, TURNS } from "../src/rig.js";

globalThis.self = globalThis;
let bad = 0;
const check = (ok, what) => (ok ? console.log("ok  ", what) : (bad++, console.log("FAIL", what)));
const load = async (name) => {
  const bytes = readFileSync(new URL(`../test-assets/${name}`, import.meta.url)); // dist/ and tools/ are both one folder down
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  return describeSource({ root: gltf.scene, animations: [], fileName: name, name: name.replace(/\.\w+$/, "") });
};
const SLOT = { shoulder: "upperArm", elbow: "forearm", wrist: "hand", knee: "calf", ankle: "foot" };

for (const name of ["blocky_mixamo.glb", "blocky_unreal.glb", "blocky_zup.glb"]) {
  const src = await load(name);
  const body = prepare(src);
  const marks = guessMarkers(body);
  const real = autoMap(src.info, TARGETS.male);
  const toShare = body.toShare.clone().multiply(src.norm.matrixWorld.clone().invert());
  let worst = 0, where = "";
  for (const { id, side } of MARKERS) {
    const bone = side && src.bones[real.get(`${side}.${SLOT[id.slice(2)]}`)];
    if (!bone) continue;
    const off = bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(toShare).distanceTo(marks[id]);
    if (off > worst) [worst, where] = [off, id];
  }
  check(worst < 0.1, `${name}: dots found, the worst (${where}) ${(worst * 100).toFixed(1)}% of the height off`);
  for (const stiff of [false, true]) {
    const out = rig(src, body, marks, { stiff });
    const map = autoMap(out.info, TARGETS.male);
    check(map.size === 19, `${name}${stiff ? ", stiff" : ""}: ${map.size} joints mapped by themselves`);
    const f = fit(out, map, TARGETS.male, {});
    let off = 0;
    for (const m of f.meshes) {
      const W = m.geometry.attributes.skinWeight;
      for (let v = 0; v < W.count; v++) off = Math.max(off, Math.abs(W.getX(v) + W.getY(v) + W.getZ(v) + W.getW(v) - 1));
    }
    check(off < 1e-3, `${name}${stiff ? ", stiff" : ""}: every vertex follows its bones fully`);
  }
  const over = TURNS.over.clone();
  const tipped = prepare(src, over.clone().multiply(body.turn), true);
  const twice = prepare(src, over.clone().multiply(tipped.turn), true);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(body.turn.clone().invert()).applyQuaternion(twice.turn);
  check(up.y < -0.99, `${name}: tipped over twice, it's upside down from before`);
}
console.log(bad ? `${bad} failed` : "all good");
process.exit(bad ? 1 : 0);
