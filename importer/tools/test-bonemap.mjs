// Checks the bone name matcher against naming from common rigs: node tools/test-bonemap.mjs
import { classify, autoMap } from "../src/bonemap.js";
const cases = [
  ["Bip_Pelvis_01", null, "hips"], ["Bip_Collar_L_04", "L", "clavicle"], ["Bip_UpperArm_L_05", "L", "upperArm"],
  ["Bip_LowerArm_R_041", "R", "forearm"], ["Bip_Hip_R_059", "R", "thigh"], ["Bip_Knee_R_060", "R", "calf"],
  ["Bip_Index_0_L_011", "L", "finger"], ["Bip_Ring_2_R_00", "R", "finger"], ["Bn_Tire01_R_064", "R", null],
  ["下半身", null, "hips"], ["左腕", "L", "upperArm"], ["右ひじ", "R", "forearm"], ["右足首", "R", "foot"],
  ["左親指０", "L", "finger"], ["左ひざ", "L", "calf"], ["右足ＩＫ", null, null], ["右つま先", "R", "toe"],
  ["mixamorig:LeftForeArm", "L", "forearm"], ["mixamorigLeftForeArm", "L", "forearm"], ["mixamorig1:RightUpLeg", "R", "thigh"],
  ["mixamorigHips", null, "hips"], ["mixamorigLeftHandThumb1", "L", "finger"], ["mixamorigNeck", null, "neck"],
  ["L_LowArm", "L", "forearm"], ["R_LowLeg", "R", "calf"], ["L_Clav", "L", "clavicle"], ["L_UpLeg_Helper1", "L", null], ["R_LowArm_Twist3", "R", null],
  ["upperarm_l", "L", "upperArm"], ["calf_r", "R", "calf"], ["ball_l", "L", "toe"], ["neck_01", null, "neck"], ["pelvis", null, "hips"],
  ["index_metacarpal_l", "L", "finger"], ["upperarm_twist_01_l", "L", null],
  ["LeftUpperArm", "L", "upperArm"], ["RightLowerLeg", "R", "calf"], ["LeftToes", "L", "toe"], ["LeftIndexProximal", "L", "finger"],
  ["J_Bip_L_UpperArm", "L", "upperArm"], ["J_Bip_C_Hips", null, "hips"], ["J_Bip_R_Foot", "R", "foot"],
  ["CC_Base_L_Upperarm", "L", "upperArm"], ["CC_Base_Hip", null, "hips"], ["CC_Base_NeckTwist01", null, "neck"], ["CC_Base_L_UpperarmTwist01", "L", null],
  ["lShldrBend", "L", "upperArm"], ["rForearmBend", "R", "forearm"], ["lShin", "L", "calf"], ["lCollar", "L", "clavicle"], ["neckLower", null, "neck"],
  ["DEF-upper_arm.L", "L", "upperArm"], ["DEF-upper_armL", "L", "upperArm"], ["DEF-shinR", "R", "calf"], ["DEF-f_index01L", "L", "finger"],
  ["Bip01 L Thigh", "L", "thigh"], ["Bip01_L_Thigh", "L", "thigh"], ["Bip01 Pelvis", null, "hips"], ["Bip01 R Finger12", "R", "finger"],
  ["ValveBiped.Bip01_L_UpperArm", "L", "upperArm"], ["ValveBipedBip01_L_UpperArm", "L", "upperArm"],
  ["SKEL_L_UpperArm", "L", "upperArm"], ["SKEL_R_Calf", "R", "calf"], ["SKEL_Head", null, "head"], ["SKEL_L_Finger21", "L", "finger"],
  ["ValveBipedBip01_Head1", null, "head"], ["ValveBiped.Bip01_Neck1", null, "neck"], ["HeadTop_End", null, null], ["mixamorigLeftToe_End", "L", null], ["root", null, null], ["SKEL_ROOT", null, null],
];
let bad = 0;
for (const [name, side, part] of cases) {
  const c = classify(name);
  const ok = c.side === side && c.part === part;
  if (!ok) bad++;
  if (!ok) console.log(`FAIL ${name}: got ${c.side} ${c.part} (${c.key}), want ${side} ${part}`);
}
console.log(`${cases.length - bad} of ${cases.length} names classified correctly`);
// Numbered spines: which bones become the hips, neck and head. [names down the spine, hips, neck, head]
for (const [rig, names, want] of [
  ["Rigify", ["spine", "spine001", "spine002", "spine003", "spine004", "spine005", "spine006"], ["spine", "spine004", "spine006"]],
  ["Meshy", ["spine", "spine001", "spine002", "spine003", "spine004", "spine005", "spine006_end"], ["spine", "spine004", "spine005"]],
]) {
  const bones = names.map((name, i) => ({ name, parent: i - 1, depth: i, weight: 1, children: [i + 1] }));
  for (const s of ["L", "R"]) bones.push({ name: `shoulder${s}`, parent: 3, depth: 4, weight: 1, children: [] });
  const map = autoMap(bones);
  const got = ["hips", "neck", "head"].map((slot) => bones[map.get(slot)]?.name);
  if (String(got) !== String(want)) bad++, console.log(`FAIL ${rig}: got ${got}, want ${want}`);
  else console.log(`${rig}'s numbered spine mapped correctly`);
}
const indexed = ["_rootJoint", "Pelvis_01", "Spine_02", "Neck_04", "Head_05", "Bip01_L_Clavicle_09",
  "_L_UpperArm_010", "_L_Foot_026", "_L_Toe0_027", "_L_Toe0_end_040", "_R_Foot_030", "_R_Toe0_031"];
const mapped = autoMap(indexed.map((name, depth) => ({ name, depth, parent: depth - 1, children: [], weight: 1 })));
for (const [slot, i] of Object.entries({ hips: 1, neck: 3, head: 4, "L.clavicle": 5, "L.upperArm": 6,
  "L.foot": 7, "L.toe": 8, "R.foot": 10, "R.toe": 11 })) {
  if (mapped.get(slot) !== i) bad++, console.log("FAIL indexed joint", slot, mapped.get(slot));
}
// An accessory pelvis must not win over the main rig. Last finger joints can be unweighted.
const bip = ["Bn_Pelvis_058", "Bip_Pelvis_01", "Bip_Neck_024", "Bip_Head_025"];
for (const side of ["L", "R"]) {
  for (const part of ["Collar", "UpperArm", "LowerArm", "Hand", "Hip", "Knee", "Foot", "Toe"])
    bip.push("Bip_" + part + "_" + side + "_0" + bip.length);
  for (const digit of ["Thumb", "Index", "Middle", "Ring", "Pinky"])
    for (let j = 0; j < 3; j++) bip.push("Bip_" + digit + "_" + j + "_" + side + "_0" + bip.length);
}
const rig = bip.map((name, depth) => ({ name, depth, parent: depth - 1, children: [], weight: 0 }));
const result = autoMap(rig);
if (result.size !== 49 || new Set(result.values()).size !== 49 || result.get("hips") !== 1 ||
    !bip[result.get("R.ring3")]?.startsWith("Bip_Ring_2_R_")) throw Error("Indexed Bip mapping failed");
console.log("49 indexed Bip joints mapped without duplicates");
// Check glTF node associations for both VRM formats with anonymous source names.
const { loadFiles } = await import("../src/source.js");
for (const extensions of [
  { VRMC_vrm: { humanoid: { humanBones: { hips: { node: 0 }, leftUpperArm: { node: 1 } } } } },
  { VRM: { humanoid: { humanBones: [{ bone: "hips", node: 0 }, { bone: "leftUpperArm", node: 1 }] } } },
]) {
  const data = { asset: { version: "2.0" }, extensions, scenes: [{ nodes: [0] }],
    nodes: [{ name: "anon0", children: [1] }, { name: "anon1" }] };
  const file = { name: "roles.gltf", arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(data)).buffer };
  const { root } = await loadFiles([file]);
  const joints = data.nodes.map(({ name }, depth) => ({ name, depth, humanoid: root.getObjectByName(name).vrmHumanoidRole }));
  const roles = autoMap(joints);
  if (roles.get("hips") !== 0 || roles.get("L.upperArm") !== 1) throw Error("VRM role mapping failed");
}
console.log("VRM 0.x and 1.0 role mapping passed");
process.exit(bad ? 1 : 0);
