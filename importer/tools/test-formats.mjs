// Checks .mtl reading, finding textures by name, painted colours and shared vertices (npm test bundles it first)
import * as THREE from "three";
import { decodeText, findFile, guessTextures, isNormalMap, matchPictures, parseMtl, pictureRole } from "../src/materials.js";
import { paintToPicture } from "../src/paint.js";
import { weld } from "../src/formats.js";

let bad = 0;
const check = (ok, what) => (ok ? console.log("ok  ", what) : (bad++, console.log("FAIL", what)));
const files = (...paths) => paths.map((path) => ({ name: path.split("/").pop(), path, url: path }));

const mtl = parseMtl("# x\r\nnewmtl Body Skin\r\nKd 0.8 0.8 0.8\r\nTr 0\r\nd 0.5\r\nmap_Kd -s 2 2 2 -o 0.5 C:\\art\\my skin.png\r\nbump -bm 0.30 n.png\r\nnewmtl b\nmap_Kd 4 eyes.tga\nmap_Bump -imfchan r -clamp on \"a b.png\"");
const skin = mtl.get("Body Skin");
check(skin.maps.colour.file === "C:\\art\\my skin.png" && String(skin.maps.colour.s) === "2,2,2" && skin.maps.colour.o[0] === 0.5, "a texture line with options, spaces and a full path");
check(skin.maps.bump.file === "n.png" && skin.opacity === 0.5 && skin.colour[0] === 0.8, "strength, see-through and colour");
check(mtl.get("b").maps.colour.file === "4 eyes.tga" && mtl.get("b").maps.bump.file === "a b.png", "a name that starts with a number, and one in quotes");
check(decodeText(new Uint8Array([0x63, 0xe9])) === "cé" && decodeText(new TextEncoder().encode("髪")) === "髪", "old and new text encodings");

const some = files("Skin.png", "tex/body/skin.png", "tex/face/skin.png", "tex/hair.png", "100%.png", "my skin.jpg");
check(findFile(some, "D:\\x\\face\\SKIN.PNG").path === "tex/face/skin.png", "the same name in the folder that was meant");
check(findFile(some, "skin.png").path === "Skin.png", "the nearest one otherwise");
check(findFile(some, "hair.tga").path === "tex/hair.png" && findFile(some, "hair.dds").path === "tex/hair.png", "saved as another kind of picture");
check(findFile(some, "my%20skin.jpg")?.path === "my skin.jpg" && findFile(some, "100%.png")?.path === "100%.png", "coded names, and names with a %");
check(findFile(some, "nose.png") === null, "nothing when it isn't there");

for (const [name, role] of [["Body_BaseColor.png", "colour"], ["body_N.png", "normal"], ["T_Body_D.tga", "colour"], ["bodyNormalGL.jpg", "normal"], ["body_rough.png", "other"], ["texture_0.png", "colour"], ["body.png", ""], ["Body_Base_Color_2k.png", "colour"]])
  check(pictureRole(name).role === role, `${name} is ${role ? `of ${role}` : "anything"}`);
const guess = (list, names, model, only) => guessTextures(files(...list), names, model, only);
const body = guess(["Body_BaseColor.png", "Body_Normal.png", "Body_Roughness.png", "Head_BaseColor.png"], ["M_Body", "Head", "Eyes"], "hero", false);
check(body.get("M_Body")?.colour.name === "Body_BaseColor.png" && body.get("M_Body").normal?.name === "Body_Normal.png" && body.get("Head")?.colour.name === "Head_BaseColor.png" && !body.has("Eyes"), "textures called like the materials; none for a stranger");
check(guess(["texture_0.png"], ["Material.001"], "hero", true).get("Material.001")?.colour.name === "texture_0.png", "the only colour picture for the only material");
check(!guess(["holiday.png", "invoice.jpg"], ["Material"], "hero", true).size, "not just any picture that lies there");
check(!guess(["other game/textures/x/y/Body_BaseColor.png"], ["Body"], "hero", true).size, "nor one from deep inside another folder");

// Pictures the user gives, put on the model's parts.
const match = (list, parts, sure) => {
  const r = matchPictures(files(...list), parts.map((p, id) => ({ id, names: [].concat(p), bare: true })), sure);
  return [parts.map((_, id) => r.parts.get(id)?.colour?.name || ""), r.left.map((f) => f.name), r.parts];
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const all = match(["hero_body_D.png", "hero_head_D.png", "hero_body_N.png", "hero_head_rough.png"], ["M_Hero_Head", "M_Hero_Body"]);
check(same(all[0], ["hero_head_D.png", "hero_body_D.png"]) && all[2].get(1).normal.name === "hero_body_N.png" && !all[2].get(0).normal, "given pictures: by name, surface pictures along, others left out");
check(same(match(["LeftEye.png", "eye_R.png"], ["RightEye", "Eye_L"])[0], ["eye_R.png", "LeftEye.png"]), "left and right aren't mixed up");
check(same(match(["armor_02.png", "armor_01.png"], ["Armor1", "Armor2", "Armor3"])[0], ["armor_01.png", "armor_02.png", ""]), "nor numbers");
check(same(match(["outfit_top.png", "hair.png"], ["outfit_top", "outfit_bottom", "haircut"])[0], ["outfit_top.png", "", "hair.png"]), "nor the top and the bottom of an outfit");
const flat = (r, g, b) => ({ image: { width: 32, height: 32, data: new Uint8Array(4096).map((_, i) => [r, g, b, 255][i % 4]) } });
check(isNormalMap(flat(128, 128, 255)) && isNormalMap(flat(160, 120, 250)) && !isNormalMap(flat(0, 0, 255)) && !isNormalMap(flat(200, 200, 200)) && !isNormalMap(flat(230, 190, 170)) && !isNormalMap(flat(170, 200, 230)) && !isNormalMap(flat(90, 120, 200)), "a surface image is told from a blue, grey or skin-coloured one");
check(same(match(["shirt.png"], [["Material.003", "Tshirt_mesh"], ["Material.004", "Shoes"]])[0], ["shirt.png", ""]), "by the name of the mesh when the material's says nothing");
check(same(match(["IMG_1.png", "IMG_2.png"], ["Body", "Head"])[0], ["", ""]) && match(["IMG_1.png", "IMG_2.png"], ["Body", "Head"])[1].length === 2, "nothing by guess when names say nothing");
check(same(match(["Body.png", "IMG_2.png"], ["Body", "Head"])[0], ["Body.png", "IMG_2.png"]) && same(match(["Body.png", "IMG_2.png"], ["Body", "Head"], true)[0], ["Body.png", ""]), "the last picture for the last part, unless only names count");

// A strip of triangles in every hue: all colours have to survive, and neighbours have to stay joined.
const n = 4000, P = [], C = [], c = new THREE.Color();
for (let i = 0; i < n; i++) for (const y of [0, 1]) P.push(i, y, 0), c.setHSL(i / n, 0.9, 0.3 + 0.4 * y), C.push(c.r, c.g, c.b);
const I = [];
for (let i = 0; i + 1 < n; i++) I.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
const g = new THREE.BufferGeometry();
g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
g.setIndex(I);
const made = paintToPicture(g);
const { data, width } = made.texture.image, uv = made.geometry.attributes.uv, pos = made.geometry.attributes.position;
let worst = 0, sum = 0;
for (let v = 0; v < uv.count; v++) {
  const x = Math.min(width - 1, Math.floor(uv.getX(v) * width)), y = Math.min(width - 1, Math.floor(uv.getY(v) * width)), id = pos.getX(v) * 2 + pos.getY(v);
  c.setRGB(C[id * 3], C[id * 3 + 1], C[id * 3 + 2]).convertLinearToSRGB();
  const off = Math.max(...[c.r, c.g, c.b].map((s, k) => Math.abs(s - data[(y * width + x) * 4 + k] / 255)));
  (worst = Math.max(worst, off)), (sum += off);
}
check(worst < 0.2 && sum / uv.count < 0.04, `painted colours of every hue: ${((sum / uv.count) * 100).toFixed(1)}% off on average, ${(worst * 100).toFixed(0)}% at worst`);
check(uv.count < pos.count * 1.5 && uv.count < n * 2 * 1.2, `${uv.count} vertices for ${n * 2}: neighbours stay joined`);
const welded = weld(g.toNonIndexed());
check(welded.attributes.position.count === n * 2 && welded.index.count === I.length, "equal corners become one vertex");
console.log(bad ? `${bad} failed` : "all good");
process.exit(bad ? 1 : 0);
