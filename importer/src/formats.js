// Formats besides FBX and glTF: OBJ, Collada, STL, PLY, 3DS and USDZ. Each reader gives the model's root object, ready
// for describeSource(); tidy() makes up for what these files leave out.
import * as THREE from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { ColladaLoader } from "three/addons/loaders/ColladaLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";
import { TDSLoader } from "three/addons/loaders/TDSLoader.js";
import { USDLoader } from "three/addons/loaders/USDLoader.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { decodeText, findFile, guessTextures, loadPicture, makeMaterials, parseMtl } from "./materials.js";
import { paintToPicture } from "./paint.js";

export const OTHER_EXT = /\.(obj|dae|stl|ply|3ds|usdz)$/i;
const plainMaterial = (name) => new THREE.MeshStandardMaterial({ name, roughness: 0.8, metalness: 0 });

// Corners that are the same in every way become one vertex. Groups keep their places.
export function weld(geometry) {
  if (geometry.index) return geometry;
  const names = Object.keys(geometry.attributes), count = geometry.attributes.position.count;
  const size = names.reduce((s, n) => s + geometry.attributes[n].itemSize, 0);
  const row = new Float32Array(size), bits = new Uint32Array(row.buffer), all = new Float32Array(count * size);
  const buckets = new Uint32Array(1 << Math.ceil(Math.log2(count * 2 + 2))), next = new Uint32Array(count + 1);
  const index = new Uint32Array(count);
  let used = 0;
  for (let i = 0; i < count; i++) {
    let c = 0, hash = 2166136261;
    for (const n of names) for (let k = 0; k < geometry.attributes[n].itemSize; k++) row[c++] = geometry.attributes[n].getComponent(i, k) + 0; // no -0
    for (let k = 0; k < size; k++) hash = Math.imul(hash ^ bits[k] ^ (bits[k] >>> 15), 16777619);
    const b = (hash ^ (hash >>> 13)) & (buckets.length - 1);
    let id = buckets[b];
    same: for (; id; id = next[id]) {
      for (let k = 0; k < size; k++) if (all[(id - 1) * size + k] !== row[k]) continue same;
      break;
    }
    if (!id) {
      id = ++used;
      all.set(row, (id - 1) * size);
      next[id] = buckets[b];
      buckets[b] = id;
    }
    index[i] = id - 1;
  }
  const out = new THREE.BufferGeometry();
  let at = 0;
  for (const n of names) {
    const items = geometry.attributes[n].itemSize, values = new Float32Array(used * items);
    for (let i = 0; i < used; i++) for (let k = 0; k < items; k++) values[i * items + k] = all[i * size + at + k];
    out.setAttribute(n, new THREE.BufferAttribute(values, items));
    at += items;
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  for (const g of geometry.groups) out.addGroup(g.start, g.count, g.materialIndex);
  out.name = geometry.name;
  return out;
}

// Reads the model. FILES: what lies beside it ([{ name, path, url }]). Returns { root, animations, notes }.
export async function readOther(ext, buffer, { name, files, manager, missing }) {
  const notes = [];
  const own = name.replace(/\.[^.]+$/, "");
  let root, animations = [], smooth = false;
  const loaded = new Map(); // url -> texture, or null when it can't be read
  const load = async (file, colour) => {
    const key = file.url + (colour ? "" : " plain");
    if (!loaded.has(key)) loaded.set(key, await loadPicture(file, colour, manager));
    return loaded.get(key);
  };

  if (ext === "obj") {
    const text = decodeText(buffer);
    root = new OBJLoader(manager).parse(text);
    smooth = !/^\s*vn\s/m.test(text);
    await objMaterials(root, own, files, load, missing, notes);
  } else if (ext === "dae") {
    const collada = new ColladaLoader(manager).parse(decodeText(buffer), "");
    if (!collada?.scene) throw new Error("it isn't a Collada file");
    root = collada.scene;
    animations = root.animations || collada.animations || [];
  } else if (ext === "3ds") {
    root = new TDSLoader(manager).parse(buffer, "");
  } else if (ext === "usdz") {
    root = await new Promise((done, fail) => {
      new USDLoader(manager).parse(buffer, "", done, fail);
    });
    animations = root.animations || [];
  } else {
    const geometry = ext === "stl" ? new STLLoader(manager).parse(buffer) : new PLYLoader(manager).parse(buffer);
    if (ext === "ply" && !geometry.index) throw new Error("it's a cloud of points without a surface. Export it as a mesh");
    smooth = ext === "stl" || !geometry.attributes.normal;
    if (ext === "stl") geometry.clearGroups();
    root = new THREE.Group();
    const mesh = new THREE.Mesh(geometry, plainMaterial(own));
    mesh.name = own;
    root.add(mesh);
    const said = ext === "ply" && new TextDecoder("latin1").decode(buffer.slice(0, 4096)).split(/end_header/)[0].match(/^comment\s+TextureFile\s+(.+?)\s*$/im);
    if (said) {
      const file = findFile(files, said[1]);
      mesh.material.map = file && (await load(file, true));
      if (!mesh.material.map) missing.add(said[1].split(/[\\/]/).pop());
    }
  }

  // Lines and points have no surface.
  const extra = [];
  root.traverse((o) => (o.isLine || o.isPoints) && extra.push(o));
  extra.forEach((o) => o.removeFromParent());
  return { root, animations, notes, finish: () => tidy(root, { own, files, load, smooth, notes }) };
}

async function objMaterials(root, own, files, load, missing, notes) {
  const names = new Set();
  root.traverse((o) => o.isMesh && [].concat(o.material).forEach((m) => names.add(m.name || "")));
  const beside = files.filter((f) => /\.mtl$/i.test(f.name));
  const asked = [...new Set(root.materialLibraries || [])];
  const libraries = new Set(), gone = [];
  for (const ask of asked) {
    // "mtllib a.mtl b.mtl" names two, "mtllib my file.mtl" one.
    const one = findFile(beside, ask);
    const several = one ? [one] : ask.split(/(?<=\.mtl)\s+/i).map((a) => findFile(beside, a));
    several.filter(Boolean).forEach((f) => libraries.add(f));
    if (!several.some(Boolean)) gone.push(ask.split(/[\\/]/).pop());
  }
  let renamed = null;
  if (!libraries.size) {
    // Renamed since, or never mentioned: the one called like the model, else the only one in its folder.
    const here = beside.filter((f) => !/[\\/]/.test(f.path));
    renamed = here.find((f) => f.name.toLowerCase() === `${own}.mtl`.toLowerCase()) || (here.length === 1 ? here[0] : null);
  }
  const read = async (f) => parseMtl(decodeText(await (await fetch(f.url)).arrayBuffer()));
  const mtl = new Map();
  for (const f of libraries) for (const [name, m] of await read(f)) if (!mtl.has(name)) mtl.set(name, m);
  if (renamed) {
    const found = await read(renamed);
    // Somebody else's material file has none of this model's materials.
    if ([...found.keys()].some((n) => names.has(n))) {
      for (const [name, m] of found) mtl.set(name, m);
      if (gone.length) notes.push({ level: "info", text: `Used ${renamed.name} for its materials: ${gone[0]} isn't there` });
      gone.length = 0;
    }
  }
  if (gone.length) notes.push({ level: "warn", text: `Its material file, ${gone[0]}, isn't beside it. Put it in the same folder and open the model again, or press Fix textures if you have its images or .blend file.` });
  const made = await makeMaterials(names, mtl, files, load, missing);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => made.get(m.name || "")) : made.get(o.material.name || "");
  });
}

// After everything has loaded: textures by name for materials without one, painted colours as a picture, smooth
// shading where the file has none, and shared vertices.
async function tidy(root, { own, files, load, smooth, notes }) {
  const meshes = [];
  root.traverse((o) => o.isMesh && o.geometry?.attributes.position && meshes.push(o));
  const hasImage = (t) => !!(t?.image && (t.image.width || t.image.naturalWidth));
  const painted = (o) => {
    const c = o.geometry.attributes.color;
    if (!c) return false;
    for (let i = 0; i < c.count; i++) if (!(Math.abs(c.getX(i) - c.getX(0)) + Math.abs(c.getY(i) - c.getY(0)) + Math.abs(c.getZ(i) - c.getZ(0)) < 0.02)) return true;
    return false;
  };
  const materials = new Set(), bare = new Map();
  for (const o of meshes) {
    const colours = painted(o);
    for (const m of [].concat(o.material)) {
      materials.add(m);
      for (const key of ["map", "normalMap", "bumpMap"]) if (m[key] && !hasImage(m[key])) m[key] = null; // didn't load
      if (m.map && m.map.colorSpace !== THREE.SRGBColorSpace) (m.map.colorSpace = THREE.SRGBColorSpace), (m.map.needsUpdate = true); // 3DS
      if (!m.map && !colours && o.geometry.attributes.uv) bare.set(m, m.name || "");
    }
  }
  const guessed = guessTextures(files, [...new Set(bare.values())], own, materials.size === 1);
  const found = [];
  for (const [m, name] of bare) {
    const g = guessed.get(name);
    const map = g && (await load(g.colour, true));
    if (!map) continue;
    m.map = map;
    m.color?.setRGB(1, 1, 1);
    if (g.normal && !m.normalMap) m.normalMap = await load(g.normal, false);
    if (!found.includes(g.colour.name)) found.push(g.colour.name);
    m.needsUpdate = true;
  }
  // Its colours were found without the material file: nothing to do about that one.
  if (found.length && [...bare.keys()].every((m) => m.map)) notes.splice(0, notes.length, ...notes.filter((n) => !/material file/.test(n.text)));
  if (found.length) notes.push({ level: "info", text: `Textures matched by their names: ${found.slice(0, 4).join(", ")}${found.length > 4 ? ` and ${found.length - 4} more` : ""}. Check that they look right` });

  let paint = 0;
  for (const o of meshes) {
    if (smooth) {
      o.geometry.deleteAttribute("normal");
      // It treats points closer than 0.01 as one, whatever the model's size: make it big meanwhile.
      o.geometry.computeBoundingBox();
      const size = o.geometry.boundingBox.getSize(new THREE.Vector3()), k = 2000 / (Math.max(size.x, size.y, size.z) || 1);
      o.geometry = toCreasedNormals(o.geometry.scale(k, k, k), THREE.MathUtils.degToRad(50)).scale(1 / k, 1 / k, 1 / k);
    }
    const a = o.geometry.attributes, mats = [].concat(o.material);
    if (a.color) {
      const picture = mats.every((m) => !m.map) && painted(o) ? paintToPicture(weld(o.geometry)) : null;
      if (picture) {
        paint++;
        o.geometry = picture.geometry;
        const now = mats.map((m) => Object.assign(plainMaterial(m.name), { map: picture.texture, side: m.side }));
        o.material = Array.isArray(o.material) ? now : now[0];
      } else {
        // One colour all over, unless it only multiplies a picture.
        const c = [a.color.getX(0), a.color.getY(0), a.color.getZ(0)];
        if (c.every(Number.isFinite) && mats.every((m) => !m.map && m.color)) {
          const now = mats.map((m) => ((n) => (n.color.multiply(new THREE.Color(...c)), n))(m.clone()));
          o.material = Array.isArray(o.material) ? now : now[0];
        }
        o.geometry.deleteAttribute("color");
        for (const m of [].concat(o.material)) m.vertexColors = false;
      }
    }
    if (!o.isSkinnedMesh) o.geometry = weld(o.geometry);
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
  }
  if (paint) notes.push({ level: "ok", text: "Its painted colours were turned into a texture, as the game needs" });
}
