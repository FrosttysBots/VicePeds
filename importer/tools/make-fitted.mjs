// A test character fitted to the game's male or female skeleton, saved as the importer exports it (for tools/zdd tests):
// esbuild tools/make-fitted.mjs --bundle --platform=node --format=esm --loader:.json=json --outfile=dist/make-fitted.mjs
// node dist/make-fitted.mjs <test-assets file> <male|female> <out.glb>
import { readFileSync, writeFileSync } from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describeSource } from "../src/source.js";
import { autoMap } from "../src/bonemap.js";
import { fit } from "../src/fit.js";
import { TARGETS } from "../src/skeleton.js";
import { glb } from "../src/exporters/glb.js";

globalThis.self = globalThis;
globalThis.FileReader ??= class {  // what GLTFExporter reads its blobs with
  readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); }
  readAsDataURL(b) { b.arrayBuffer().then((r) => { this.result = `data:${b.type};base64,` + Buffer.from(r).toString("base64"); this.onloadend?.(); }); }
};
const [file, kind, out] = process.argv.slice(2);
const bytes = readFileSync(file);
const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
const src = describeSource({ root: gltf.scene, animations: [], fileName: file, name: "test" });
const target = TARGETS[kind];
const fitted = fit(src, autoMap(src.info, target), target, { heightMode: "model" });
writeFileSync(out, await glb.export(fitted));
console.log("wrote", out);
