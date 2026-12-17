// The Fix textures panel: the model's parts with the picture each one has, and the pictures there are to put on them.
// Pictures come from files the user gives or from the model's folder; "From .blend" is the other way (main.js).
import * as THREE from "three";
import { isNormalMap, isPicture, loadPicture, matchPictures, nearPictures, pictureRole } from "./materials.js";
import { fromBottom, hasPicture, isGlass } from "./textures.js";

const $ = (id) => document.getElementById(id);
const WIDTH = 332; // of the panel and its margin, as in index.html
const MOST = 90; // pictures in the tray
const some = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;

// ctx: { viewer, host, source(), status(text, isError), busy(), before(), changed(fixed), closed() }
export function texturePanel(ctx) {
  const { viewer } = ctx;
  const panel = { shown: false };
  let parts = [], chosen = null, past = [], given = [], around = [], busy = false, scrolled = null;

  // ---------- the model's parts: one per material ----------
  function findParts() {
    const src = ctx.source(), found = new Map();
    for (const mesh of src?.meshes || [])
      for (const m of [].concat(mesh.material)) {
        if (!m) continue;
        if (!found.has(m)) found.set(m, { material: m, meshes: [], uv: false });
        const p = found.get(m);
        p.meshes.push(mesh);
        p.uv ||= !!mesh.geometry.attributes.uv;
      }
    // A part keeps its place and number when its material is replaced by another.
    parts = [...found.values()].map((p, id) => ({
      ...p, id,
      label: p.material.name || p.meshes[0].name || `Part ${id + 1}`,
      bare: p.uv && !hasPicture(p.material) && !isGlass(p.material),
    }));
    if (chosen !== null && !parts[chosen]) chosen = null;
  }
  const namesOf = (p) => [p.material.name, hasPicture(p.material) ? "" : p.material.map?.name, ...new Set(p.meshes.map((m) => m.name)), parts.length === 1 ? ctx.source().name : ""];

  // ---------- putting pictures on ----------
  function remember() {
    past.push({ fixed: ctx.source().fixed || ctx.source().partly, wore: ctx.source().meshes.map((m) => [m, m.material]) });
    if (past.length > 60) past.shift();
  }
  // PICTURES: { colour, normal } textures; null takes one off, undefined leaves it.
  function wear(part, pictures) {
    const was = part.material, bottom = fromBottom(ctx.source());
    const now = new THREE.MeshStandardMaterial({ name: was.name, side: was.side, roughness: 0.8, metalness: 0, map: was.map || null, normalMap: was.normalMap || null });
    if (was.color) now.color.copy(was.color);
    if (was.normalScale) now.normalScale.copy(was.normalScale);
    for (const [key, t] of [["map", pictures.colour], ["normalMap", pictures.normal]]) {
      if (t === undefined) continue;
      now[key] = t;
      if (!t) continue;
      const old = was[key];
      t.flipY = bottom;
      // Where the picture sits on the model is the model's business, not the file's.
      if (old && hasPicture(was)) (t.channel = old.channel), t.repeat.copy(old.repeat), t.offset.copy(old.offset), (t.rotation = old.rotation), t.center.copy(old.center);
      t.needsUpdate = true;
    }
    if (pictures.colour) now.color.setRGB(1, 1, 1);
    // three.js turns green round for glTF meshes without tangents (see applyFix in textures.js).
    if (pictures.normal) now.normalScale.set(1, !bottom && was.normalMap && was.normalScale ? Math.sign(was.normalScale.y) || 1 : bottom ? 1 : -1);
    for (const mesh of part.meshes) mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => (m === was ? now : m)) : now;
  }
  // FILES for one part: pictures of it, told apart by name, or by how they look when the name doesn't say.
  async function read(files) {
    const out = {}, failed = [];
    for (const f of files) {
      const { role } = pictureRole(f.name);
      if (role === "other" && files.length > 1) continue;
      const t = await loadPicture(f, role !== "normal");
      if (!t) failed.push(f.name);
      else if (role === "normal" || (role !== "colour" && isNormalMap(t))) (t.colorSpace = THREE.NoColorSpace), (out.normal = t);
      else out.colour = t;
    }
    return { out, failed };
  }
  async function put(pairs) {
    const src = ctx.source(), ready = [], failed = [];
    for (const [part, files] of pairs) {
      const r = await read(files);
      failed.push(...r.failed);
      if (r.out.colour || r.out.normal) ready.push([part, r.out]);
    }
    if (ctx.source() !== src) return { done: 0, failed };
    if (ready.length) {
      remember();
      for (const [part, pictures] of ready) wear(part, pictures);
      ctx.changed(true);
      findParts();
    }
    return { done: ready.length, failed };
  }
  // One thing at a time, and the panel says so meanwhile.
  async function work(what) {
    if (busy || !ctx.source()) return;
    if (ctx.busy()) return ctx.status("One moment: the .blend file is still being read.", true);
    busy = true;
    show();
    try {
      await what();
    } catch (e) {
      console.error(e);
      ctx.status(`That didn't work: ${e.message}`, true);
    } finally {
      busy = false;
      show();
    }
  }

  // ---------- what the user does ----------
  // Files dropped or chosen; PART: the number of the part they were dropped on.
  panel.add = async (files, part) => {
    const pictures = files.filter((f) => isPicture(f.name));
    if (!pictures.length) return ctx.status(files.length ? `${files[0].name} isn't a picture this can read. Use .png, .jpg, .tga, .bmp, .tif or .webp.` : "", true);
    const fresh = pictures.map((f) => ({ name: f.name, path: f.name, url: URL.createObjectURL(f) }));
    await panel.open(true);
    if (!panel.shown) return fresh.forEach((f) => URL.revokeObjectURL(f.url));
    for (const f of fresh) {
      const old = given.findIndex((g) => g.name === f.name);
      if (old >= 0) given.splice(old, 1);
      given.push(f);
    }
    await work(async () => {
      if (part !== undefined && parts[part]) return give(parts[part], fresh);
      ctx.status(`Reading ${some(fresh.length, "picture")}…`);
      const match = matchPictures(fresh, parts.filter((p) => p.uv).map((p) => ({ id: p.id, names: namesOf(p), bare: p.bare })));
      const { done, failed } = await put([...match.parts].map(([id, { colour, normal }]) => [parts[id], [colour, normal].filter(Boolean)]));
      const open = parts.filter((p) => p.bare).length, left = match.left.filter((f) => !failed.includes(f.name));
      if (failed.length) ctx.status(`Couldn't read ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}.`, true);
      else if (!done) ctx.status(`No part is called like ${fresh.length === 1 ? "that picture" : "those pictures"}. Click a part, then the picture it should get.`);
      else ctx.status(`Put pictures on ${some(done, "part")} by name.${left.length ? ` ${some(left.length, "picture")} fit nothing: click a part, then its picture.` : open ? ` ${some(open, "part")} still ${open === 1 ? "has" : "have"} none.` : ""}`, false, true);
      if (chosen === null && (left.length || !done)) chosen = (parts.find((p) => p.bare) || parts.find((p) => p.uv))?.id ?? null;
    });
  };
  async function give(part, files) {
    if (!part.uv) return ctx.status(`${part.label} has no texture coordinates, so a picture can't be put on it.`, true);
    // A colour picture brings its surface picture along.
    if (files.length === 1 && pictureRole(files[0].name).role !== "normal") {
      const about = pictureRole(files[0].name).about;
      const mate = about && [...given, ...around].find((f) => ((r) => r.role === "normal" && r.about === about)(pictureRole(f.name)));
      if (mate) files = [...files, mate];
    }
    ctx.status(`Reading ${files[0].name}…`);
    const { done, failed } = await put([[part, files]]);
    if (done) ctx.status(`${files[0].name} is on ${part.label} now.`, false, true);
    else ctx.status(`Couldn't read ${failed[0] || files[0].name}.`, true);
  }
  function flip(part) {
    const turned = (t) => {
      if (!t) return undefined;
      const c = t.clone();
      c.flipY = !t.flipY;
      c.needsUpdate = true;
      return c;
    };
    remember();
    const was = part.material, map = turned(was.map), normal = turned(was.normalMap);
    const now = was.clone();
    if (map) now.map = map;
    if (normal) now.normalMap = normal;
    for (const mesh of part.meshes) mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => (m === was ? now : m)) : now;
    ctx.changed(true);
    findParts();
    show();
    ctx.status(`Turned ${part.label}'s picture over.`);
  }
  panel.undo = () => {
    if (busy || ctx.busy() || !past.length) return;
    const last = past.pop();
    for (const [mesh, material] of last.wore) mesh.material = material;
    ctx.changed(last.fixed);
    findParts();
    show();
    ctx.status("Undone.");
  };

  // QUIET: pictures are about to be added, so don't look for any first.
  panel.open = async (quiet) => {
    if (panel.shown || !ctx.source()?.meshes.length) return;
    if (ctx.before() === false) return;
    const src = ctx.source();
    panel.shown = true;
    chosen = null;
    findParts();
    $("texPanel").classList.remove("hidden");
    $("fixTextures").classList.add("on");
    document.body.classList.add("texturing");
    viewer.setSide(WIDTH);
    viewer.frame();
    show();
    around = [];
    if (ctx.host?.listResources && src.path) {
      const files = await ctx.host.listResources(src.path).catch(() => []);
      if (ctx.source() !== src) return;
      around = nearPictures(files.map((f) => ({ ...f, path: f.path || f.name })), src.name);
    }
    show();
    if (quiet || busy) return;
    const bare = parts.filter((p) => p.bare);
    const match = matchPictures(around, bare.map((p) => ({ id: p.id, names: namesOf(p), bare: true })), true);
    if (match.parts.size) {
      await work(async () => {
        const { done } = await put([...match.parts].map(([id, { colour, normal }]) => [parts[id], [colour, normal].filter(Boolean)]));
        if (done) ctx.status(`Found pictures for ${some(done, "part")} in the model's folder, by name. Undo takes them off.`, false, true);
      });
    } else if (!parts.some((p) => p.uv)) ctx.status("This model has no texture coordinates, so images can't be put on it. It needs them from the program it was made in (UV unwrapping).", true);
    else ctx.status(bare.length ? `${some(bare.length, "part")} ${bare.length === 1 ? "has" : "have"} no picture. Drop the model's images here, or click a part.` : "Every part has a picture. Click one to change it.");
  };
  panel.close = () => {
    if (!panel.shown || busy) return;
    hide();
    ctx.closed();
  };
  function hide() {
    panel.shown = false;
    $("texPanel").classList.add("hidden");
    $("fixTextures").classList.remove("on");
    document.body.classList.remove("texturing");
    viewer.setFlash(null);
    viewer.setSide(0);
  }
  // Another model was opened. SAME: the same one with other bones, whose pictures stay at hand.
  panel.forget = (same) => {
    if (panel.shown) hide();
    past = [];
    chosen = null;
    if (same) return;
    for (const f of given) URL.revokeObjectURL(f.url);
    given = [];
    around = [];
  };
  // The materials were changed from outside (by the .blend file): what came before can't be brought back.
  panel.refresh = () => {
    past = [];
    if (panel.shown) findParts(), show();
  };

  // ---------- drawing it ----------
  const small = new WeakMap(); // image -> its thumbnail
  function thumbnail(texture) {
    const image = texture?.image;
    if (!image?.width) return null;
    if (!small.has(image)) {
      const c = document.createElement("canvas"), g = c.getContext("2d"), k = Math.min(1, 72 / Math.max(image.width, image.height));
      c.width = Math.max(1, Math.round(image.width * k));
      c.height = Math.max(1, Math.round(image.height * k));
      try {
        if (image.data) {
          const full = document.createElement("canvas");
          full.width = image.width;
          full.height = image.height;
          full.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
          g.drawImage(full, 0, 0, c.width, c.height);
        } else g.drawImage(image, 0, 0, c.width, c.height);
        small.set(image, c.toDataURL());
      } catch {
        return null;
      }
    }
    return small.get(image);
  }
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  function swatch(p) {
    const el = make("span", "swatch"), picture = hasPicture(p.material) && thumbnail(p.material.map);
    if (picture) el.style.backgroundImage = `url(${picture})`;
    else if (p.material.color) el.style.backgroundColor = `#${p.material.color.getHexString()}`;
    return el;
  }
  function show() {
    if (!panel.shown) return;
    viewer.setFlash(null);
    const bare = parts.filter((p) => p.bare).length;
    const able = parts.filter((p) => p.uv).length;
    $("texCount").textContent = busy ? "Working…" : able ? `${able - bare} of ${able} done` : "";
    $("texUndo").disabled = busy || !past.length;
    for (const id of ["texChoose", "texBlend", "texDone", "texClose"]) $(id).disabled = busy;
    const at = $("texParts").scrollTop;
    $("texParts").replaceChildren(...parts.map((p) => {
      const row = make("button", `part${p.id === chosen ? " sel" : ""}${p.bare ? " bare" : ""}`);
      row.dataset.part = p.id;
      const text = make("span", "text");
      text.append(make("b", "", p.label), make("small", "", !p.uv ? "Can't take a picture" : p.bare ? "No picture" : hasPicture(p.material) ? p.material.map.name || "Has its picture" : "Clear"));
      row.title = p.label;
      row.append(swatch(p), text);
      row.onclick = () => {
        chosen = chosen === p.id ? null : p.id;
        show();
      };
      row.onpointerenter = () => viewer.setFlash(p.material.name);
      row.onpointerleave = () => viewer.setFlash(null);
      return row;
    }));
    $("texParts").scrollTop = at;
    $("texPick").classList.toggle("hidden", chosen === null); // takes room from the list
    if (chosen !== scrolled) $("texParts").querySelector(".sel")?.scrollIntoView({ block: "nearest" });
    scrolled = chosen;

    const p = chosen === null ? null : parts[chosen];
    if (!p) return;
    $("texPickName").textContent = p.label;
    $("texFlip").disabled = busy || !hasPicture(p.material);
    const order = { colour: 0, "": 0, normal: 1, other: 2 }, seen = new Set();
    const tray = [...given].reverse().concat(around).filter((f) => !seen.has(f.name) && seen.add(f.name))
      .map((f) => ({ f, rank: order[pictureRole(f.name).role] })).sort((a, b) => a.rank - b.rank).slice(0, MOST);
    $("texTray").replaceChildren(...tray.map(({ f }) => {
      const b = make("button", "pic");
      b.title = f.name;
      b.disabled = busy || !p.uv;
      if (/\.(tga|tiff?)$/i.test(f.name)) b.append(make("span", "swatch", f.name.split(".").pop().toUpperCase()));
      else {
        const img = make("img", "swatch");
        img.loading = "lazy";
        img.alt = "";
        img.src = f.url;
        b.append(img);
      }
      b.append(make("small", "", f.name));
      b.onclick = () => work(() => give(p, [f]));
      return b;
    }));
    $("texNone").classList.toggle("hidden", tray.length > 0);
  }

  $("texChoose").onclick = () => $("texInput").click();
  $("texInput").onchange = () => {
    const files = [...$("texInput").files];
    $("texInput").value = "";
    // With a part picked and one picture chosen, it's meant for that part.
    if (files.length) panel.add(files, chosen !== null && files.length === 1 ? chosen : undefined);
  };
  $("texFlip").onclick = () => chosen !== null && !busy && flip(parts[chosen]);
  $("texUndo").onclick = () => panel.undo();
  $("texClose").onclick = $("texDone").onclick = () => panel.close();

  // Files held over a part are for that part.
  let over = null;
  const hold = (row) => {
    if (row === over) return;
    over?.classList.remove("over");
    over = row;
    over?.classList.add("over");
  };
  window.addEventListener("dragover", (e) => panel.shown && hold(e.target.closest?.("#texParts .part") || null));
  for (const ev of ["drop", "dragleave"]) window.addEventListener(ev, (e) => (ev === "drop" || !e.relatedTarget) && hold(null));
  panel.partAt = (target) => {
    const row = panel.shown && target?.closest?.("#texParts .part");
    return row ? Number(row.dataset.part) : undefined;
  };

  // A click on the model picks the part that was hit.
  let down = null;
  const view = viewer.container;
  view.addEventListener("pointerdown", (e) => (down = panel.shown && e.button === 0 ? [e.clientX, e.clientY] : null));
  view.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || !panel.shown) return;
    const box = view.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), viewer.camera);
    const holder = viewer.fittedHolder.visible && viewer.fittedHolder.children.length ? viewer.fittedHolder : viewer.originalHolder;
    const hit = ray.intersectObject(holder, true).find((h) => h.object.isMesh && h.object.visible);
    if (!hit) return;
    const m = Array.isArray(hit.object.material) ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material;
    const p = parts.find((x) => x.material === m) || parts.find((x) => x.material.name === m?.name);
    if (!p) return;
    chosen = p.id;
    show();
  });
  return panel;
}
