// Matches a model's bones to the game skeleton's main bones by name. Knows the naming of Mixamo, Unreal,
// Unity / VRM / VRoid, Character Creator, Daz, Blender Rigify, 3ds Max Biped, Source and GTA rigs.

const SIDES = { L: "Left", R: "Right" };
const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"];

// The slots the importer fills. game: the GTA VI bone the slot's bone becomes.
export const SLOTS = (() => {
  const slots = [
    { id: "hips", label: "Hips", game: "SKEL_Pelvis", group: "Body", required: true },
    { id: "neck", label: "Neck", game: "SKEL_Neck0", group: "Body", required: true },
    { id: "head", label: "Head", game: "SKEL_Head", group: "Body", required: true },
  ];
  for (const s of ["L", "R"]) {
    const side = SIDES[s];
    slots.push(
      { id: `${s}.clavicle`, label: "Shoulder", game: `SKEL_${s}_Clavicle`, group: `${side} arm` },
      { id: `${s}.upperArm`, label: "Upper arm", game: `SKEL_${s}_UpperArm`, group: `${side} arm`, required: true },
      { id: `${s}.forearm`, label: "Forearm", game: `SKEL_${s}_Forearm`, group: `${side} arm`, required: true },
      { id: `${s}.hand`, label: "Hand", game: `SKEL_${s}_Hand`, group: `${side} arm`, required: true },
      { id: `${s}.thigh`, label: "Thigh", game: `SKEL_${s}_Thigh`, group: `${side} leg`, required: true },
      { id: `${s}.calf`, label: "Calf", game: `SKEL_${s}_Calf`, group: `${side} leg`, required: true },
      { id: `${s}.foot`, label: "Foot", game: `SKEL_${s}_Foot`, group: `${side} leg`, required: true },
      { id: `${s}.toe`, label: "Toes", game: `SKEL_${s}_Toe0`, group: `${side} leg` },
    );
    FINGERS.forEach((f, fi) => {
      const joints = fi === 0 ? [1, 2, 3] : [0, 1, 2, 3];
      for (const j of joints) {
        const gameJoint = fi === 0 ? j - 1 : j; // the game's thumb is Finger00-02, other fingers Fx0 (palm) to Fx3
        slots.push({
          id: `${s}.${f.toLowerCase()}${j}`,
          label: j === 0 ? `${f} (palm)` : `${f} ${j}`,
          game: `SKEL_${s}_Finger${fi}${gameJoint}`,
          group: `${side} fingers`,
          finger: { side: s, f: fi, j },
        });
      }
    });
  }
  return slots;
})();
export const SLOT = new Map(SLOTS.map((s) => [s.id, s]));

const PARTS = [
  ["upperArm", /^(upperarm|uparm|arm|shldrbend|shldr)$/],
  ["forearm", /^(forearm|lowerarm|lowarm|forearmbend|elbow)$/],
  ["hand", /^(hand|wrist)$/],
  ["clavicle", /^(shoulder|clavicle|clav|collar|collarbone)$/],
  ["thigh", /^(upleg|upperleg|thigh|thighbend|hip)$/],
  ["calf", /^(leg|lowerleg|lowleg|calf|shin|knee)$/],
  ["foot", /^(foot|ankle)$/],
  ["toe", /^(toebase|toes?|ball|toe0)$/],
];
const SKIP = /(twist|roll|ik|pole|ctrl|control|target|helper|mch|socket|attach|prop|weapon|nub|tip$|(?<!b)end$|share|corrective)/;

// MMD names can use full-width digits and Japanese side prefixes.
const mmd = new Map(Object.entries({
  "下半身": "hips",
  "首": "neck",
  "頭": "head",
  "肩": "shoulder",
  "腕": "upperarm",
  "ひじ": "elbow",
  "肘": "elbow",
  "手首": "wrist",
  "足": "thigh",
  "ひざ": "knee",
  "膝": "knee",
  "足首": "ankle",
  "つま先": "toe",
  "親指": "thumb",
  "人指": "index",
  "人差指": "index",
  "中指": "middle",
  "薬指": "ring",
  "小指": "little"
}));

// Splits a bone name into side and part: "mixamorig:LeftForeArm" -> { side: "L", part: "forearm" }.
export function classify(name) {
  // Loaders drop ":" and "." from names, so "mixamorig:Hips" arrives as "mixamorigHips" and "upper_arm.L" as "upper_armL".
  let raw = String(name).split(/[:|]/).pop().replace(/^mixamorig\d*_?/i, "");
  const jp = raw.normalize("NFKC").match(/^([左右]?)(\D+?)(\d*)$/);
  if (jp && mmd.has(jp[2])) {
    raw = (jp[1] === "左" ? "L_" : jp[1] === "右" ? "R_" : "") + mmd.get(jp[2]) + jp[3];
  }
  // Bip_Thumb_0_L_08 has a digit for the joint and a separate export index.
  if (/^bip_/i.test(raw)) raw = raw.replace(/_0\d+$/, "").slice(4);
  let side = null;
  const tail = raw.match(/^(.*[a-z0-9])([LR])$/); // Rigify after the dot is gone: upper_armL, thumb01R
  if (tail && !/(^|[_\s.-])[LR]$/.test(raw)) {
    side = tail[2];
    raw = tail[1];
  }
  const daz = !side && raw.match(/^([lr])([A-Z].*)$/); // Daz: lShldrBend, rForearmBend
  if (daz) {
    side = daz[1].toUpperCase();
    raw = daz[2];
  }
  let s = raw.toLowerCase().replace(/^valvebiped\.?/, "");
  s = s.replace(/^(cc_base_|bip0*1[ _]?|def[-_]|org[-_]|j_bip_|skel_|bn_|b_|jnt_|jt_)/, "");
  const tokens = [];
  for (const t of s.split(/[\s_.\-]+/).filter(Boolean)) {
    if (!side && (t === "l" || t === "left")) side = "L";
    else if (!side && (t === "r" || t === "right")) side = "R";
    else if (t !== "c") tokens.push(t);
  }
  let j = tokens.join("");
  if (!side) {
    const m = j.match(/^(left|right)(.+)$/) || j.match(/^(.+?)(left|right)$/);
    if (m) {
      const word = m[1] === "left" || m[1] === "right" ? m[1] : m[2];
      side = word === "left" ? "L" : "R";
      j = m[1] === word ? m[2] : m[1];
    }
  }
  const out = { side, part: null, key: j };
  if (/^neck(twist|lower|upper)?\d*$/.test(j) && !side) return { ...out, part: "neck" };
  if (SKIP.test(j)) return out;
  if (!side) {
    if (/^(hips?|pelvis)$/.test(j)) out.part = "hips";
    else if (/^head0?1?$/.test(j)) out.part = "head"; // Source: Bip01_Head1
    return out;
  }
  for (const [part, re] of PARTS) if (re.test(j)) return { ...out, part };
  const f = j
    .replace(/^hand/, "")
    .replace(/^f(?=index|middle|ring|pinky)/, "")
    .match(/^(thumb|index|middle|mid|ring|pinky|pinkie|little|finger)(?:finger)?(proximal|intermediate|distal|metacarpal|\d+)?$/);
  if (f) {
    const names = { thumb: 0, index: 1, middle: 2, mid: 2, ring: 3, pinky: 4, pinkie: 4, little: 4 };
    let fi = names[f[1]];
    if (f[1] === "finger") {
      if (!f[2] || !/^\d/.test(f[2])) return out;
      fi = Number(f[2][0]);
      if (fi > 4) return out;
    }
    return { ...out, part: "finger", finger: fi, meta: f[2] === "metacarpal" };
  }
  return out;
}

// bones: [{ name, parent, depth, weight, children }] for the model. Returns Map slotId -> bone index.
export function autoMap(bones, target) {
  const map = new Map();
  const slotByGame = new Map(SLOTS.map((s) => [s.game.toLowerCase(), s.id]));
  // A rig that already uses the game's names maps one to one.
  bones.forEach((b, i) => {
    const slot = slotByGame.get(String(b.name).split(/[:|]/).pop().toLowerCase());
    if (slot && !map.has(slot)) map.set(slot, i);
  });

  // Some exporters append _01, _02, ... _010 to every joint. Only strip
  // a trailing index on rigs with this convention, preserving Toe0 and Head1.
  const numbered = /_0\d+$/;
  const indexed = bones.filter((b) => numbered.test(b.name)).length >= Math.max(4, bones.length / 2);
  const info = bones.map((b) => {
    const raw = classify(b.humanoid || b.name);
    if (b.humanoid || /^bip_/i.test(b.name)) return raw;
    if (!indexed || !numbered.test(b.name)) return raw;
    const base = classify(b.name.replace(numbered, ""));
    // A generic Finger_013 is not evidence that this is thumb joint 0.
    if (/finger\d*_0\d+$/i.test(b.name)) return { ...base, part: null };
    return base.part ? base : raw;
  });
  const byDepth = bones.map((_, i) => i).sort((a, b) => bones[a].depth - bones[b].depth);
  // Prefer declared VRM roles, then actual Bip joints over Bn helper duplicates.
  const priority = (i) => bones[i].humanoid ? 0 : /^bip_/i.test(bones[i].name) ? 1 : 2;
  const candidates = [...byDepth].sort((a, b) => priority(a) - priority(b));
  const take = (slot, test) => {
    if (map.has(slot)) return;
    const i = candidates.find((k) => test(info[k], k) && ![...map.values()].includes(k));
    if (i !== undefined) map.set(slot, i);
  };
  take("hips", (c) => c.part === "hips");
  take("neck", (c) => c.part === "neck");
  take("head", (c) => c.part === "head");
  for (const s of ["L", "R"]) for (const [part] of PARTS) take(`${s}.${part}`, (c) => c.side === s && c.part === part);

  // A spine of numbered bones with no other names (Blender Rigify, Meshy): spine is the hips, the last one the head,
  // and the first one above the shoulders the neck. Rigify has spine.004 to .006 there, Meshy spine004 and 005.
  const spine = byDepth.filter((k) => /^spine\d*$/.test(info[k].key) && !info[k].side);
  const chest = bones[[map.get("L.clavicle"), map.get("L.upperArm")].find((k) => k !== undefined)]?.parent;
  const above = spine.slice(spine.indexOf(chest) + 1);
  if (!map.has("hips") && !map.has("head") && spine.includes(chest) && chest !== spine[0] && above.length) {
    map.set("hips", spine[0]);
    map.set("head", above[above.length - 1]);
    if (!map.has("neck") && above.length > 1) map.set("neck", above[0]);
  }

  // Fingers: each finger's bones in hierarchy order, without unweighted end bones.
  for (const s of ["L", "R"]) {
    for (let fi = 0; fi < 5; fi++) {
      const prefix = `${s}.${FINGERS[fi].toLowerCase()}`;
      if (SLOTS.some((sl) => sl.id.startsWith(prefix) && map.has(sl.id))) continue;
      let chain = byDepth.filter((k) => info[k].side === s && info[k].part === "finger" && info[k].finger === fi);
      // Keep explicitly named joints even when a rigid model gives the tip no direct weights.
      chain = chain.filter((k) => bones[k].humanoid || /^bip_/i.test(bones[k].name) ||
        !(bones[k].children.length === 0 && bones[k].weight <= 1e-6 && chain.length > 1));
      if (fi === 0) chain.slice(0, 3).forEach((k, n) => map.set(`${prefix}${n + 1}`, k));
      else {
        const hasPalm = chain.length >= 4 || info[chain[0]]?.meta;
        chain.slice(0, 4).forEach((k, n) => map.set(`${prefix}${hasPalm ? n : n + 1}`, k));
      }
    }
  }
  return map;
}
