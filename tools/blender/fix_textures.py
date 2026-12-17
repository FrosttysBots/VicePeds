"""Recover the colours a model lost when it was exported from Blender: runs inside Blender, on the .blend file it came from.

    blender -b --factory-startup --disable-autoexec <file.blend> -P fix_textures.py -- <job.json> <out folder>

Exporters only keep colours that are one plain image. Here every material that works its colour out with nodes is baked
into an image, with its surface detail, on the model's own texture coordinates. The .blend file is never saved, and
--disable-autoexec keeps scripts inside it from running.

job.json: {"materials": [names the model uses], "lost": [those without a picture for their colour], "meshes": [its mesh
names]}. Writes the images and result.json:
{"baked": {material: {"colour": file, "normal": file or null}}, "plain": [names that needed nothing],
"skipped": {material: why}}. Prints a line "STEP {...}" as it goes.
"""
import json
import os
import re
import sys

import bpy
import numpy as np

SMALL, LARGE, MARGIN = 512, 2048, 16


def say(text):
    print("STEP " + json.dumps({"text": text}), flush=True)


def key(name):
    """A mesh name as both Blender and the importer (three.js) know it: without the marks one of them takes out."""
    return re.sub(r"[^0-9a-z]", "", name.lower())


def nodes_under(tree, seen=None):
    seen = set() if seen is None else seen
    if tree is None or tree.name_full in seen:
        return
    seen.add(tree.name_full)
    for n in tree.nodes:
        yield n
        if n.type == "GROUP":
            yield from nodes_under(n.node_tree, seen)


def source(socket):
    """The node and socket that feed SOCKET, past reroutes, or None."""
    while socket.is_linked:
        link = socket.links[0]
        if link.from_node.type != "REROUTE":
            return link.from_node, link.from_socket
        socket = link.from_node.inputs[0]
    return None


def find(node, *names):
    return next((node.inputs[n] for n in names if n in node.inputs), None)


def is_plain(socket, uv_names):
    """Does an exporter keep this colour as it is: one colour, or an image straight on the model's coordinates?"""
    got = source(socket)
    if not got:
        return True
    node = got[0]
    if node.type == "RGB":
        return True
    if node.type != "TEX_IMAGE" or got[1].name != "Color" or node.projection != "FLAT":
        return False
    at = source(node.inputs["Vector"])
    return not at or at[0].type == "UVMAP" and at[0].uv_map in ("", *uv_names)


def find_images(folder):
    """Images that aren't where the .blend file says: look beside it, two folders deep and no further (it may lie in
    a downloads folder full of other things)."""
    lost = [i for i in bpy.data.images if i.source == "FILE" and not i.packed_file and i.filepath and not os.path.isfile(bpy.path.abspath(i.filepath, library=i.library))]
    if not lost:
        return
    files, places, looked = {}, [(folder, 0)], 0
    while places and looked < 300:
        place, depth = places.pop(0)
        looked += 1
        try:
            with os.scandir(place) as entries:
                for e in entries:
                    if e.is_dir(follow_symlinks=False):
                        if depth < 2:
                            places.append((e.path, depth + 1))
                    else:
                        files.setdefault(e.name.lower(), e.path)
        except OSError:
            continue
    for i in lost:
        there = files.get(re.split(r"[\\/]", i.filepath)[-1].lower())
        if there:
            i.filepath = there
            i.reload()


def output_of(mat):
    outs = [n for n in mat.node_tree.nodes if n.type == "OUTPUT_MATERIAL"]
    return next((n for n in outs if n.is_active_output), outs[0] if outs else None)


def spread(rgba):
    """Carry the colours at the edge of what was baked outwards, and fill the rest with the average."""
    have = rgba[..., 3] > 0.5
    rgb = rgba[..., :3].copy()
    if not have.any():
        return None
    mean = rgb[have].mean(0)
    high, wide = have.shape
    for _ in range(MARGIN):
        beside = np.zeros_like(have)
        beside[1:] |= have[:-1]
        beside[:-1] |= have[1:]
        beside[:, 1:] |= have[:, :-1]
        beside[:, :-1] |= have[:, 1:]
        y, x = np.nonzero(beside & ~have)
        if not len(y):
            break
        near, count = np.zeros((len(y), 3), np.float32), np.zeros(len(y), np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            v, u = np.clip(y + dy, 0, high - 1), np.clip(x + dx, 0, wide - 1)
            h = have[v, u]
            near += rgb[v, u] * h[:, None]
            count += h
        rgb[y, x] = near / count[:, None]
        have[y, x] = True
    rgb[~have] = mean
    return rgb


def save(image, path):
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    rgb = spread(px.reshape(h, w, 4))
    if rgb is None:
        return False
    out = np.ones((h, w, 4), np.float32)
    out[..., :3] = rgb
    image.pixels.foreach_set(out.ravel())
    image.filepath_raw, image.file_format = path, "PNG"
    image.save()
    return True


def main():
    job_file, folder = sys.argv[sys.argv.index("--") + 1:][:2]
    with open(job_file, encoding="utf-8") as f:
        job = json.load(f)
    result = {"baked": {}, "plain": [], "skipped": {}}
    scene = bpy.context.scene
    say("Reading the materials")
    find_images(os.path.dirname(bpy.data.filepath))

    meshes = {key(n) for n in job["meshes"]}
    by_name = {m.name.lower(): m for m in bpy.data.materials}
    wanted = {}  # material -> the model's name for it
    for name in job["materials"]:
        mat = by_name.get(name.lower())
        if mat:
            wanted[mat.name] = name
        else:
            result["skipped"][name] = "the .blend file has no material of this name"

    users = {n: [] for n in wanted}
    for o in bpy.data.objects:
        if o.type == "MESH" and len(o.data.polygons) and o.data.uv_layers is not None:
            used = {p for p in {s.material.name for s in o.material_slots if s.material} if p in users}
            for n in used:
                users[n].append(o)
    jobs = {}
    for n, name in wanted.items():
        mat = bpy.data.materials[n]
        own = [o for o in users[n] if key(o.name) in meshes or key(o.data.name) in meshes]
        objects = [o for o in own or users[n] if len(o.data.uv_layers)]
        if not objects:
            result["skipped"][name] = "its mesh has no texture coordinates, or isn't in the .blend file"
            continue
        out = output_of(mat) if mat.node_tree else None
        top = source(out.inputs["Surface"]) if out else None
        if not top:
            result["plain"].append(name)
            continue
        shader = top[0] if top[0].type == "BSDF_PRINCIPLED" else None
        uv_names = {o.data.uv_layers[0].name for o in objects}
        glow = find(shader, "Emission Color", "Emission") if shader else None
        strength = find(shader, "Emission Strength") if shader else None
        glows = bool(glow and glow.is_linked and (strength is None or strength.is_linked or strength.default_value > 0))
        had = name in job.get("lost", []) and shader and shader.inputs["Base Color"].is_linked  # a picture that went missing
        if shader and not had and is_plain(shader.inputs["Base Color"], uv_names) and not (glows and shader.inputs["Base Color"].is_linked is False):
            result["plain"].append(name)
            continue
        images = [x.image for x in nodes_under(mat.node_tree) if x.type == "TEX_IMAGE" and x.image]
        lost = [i.name for i in images if not i.has_data and not (i.size[0] and i.size[1])]
        if lost:
            result["skipped"][name] = f"the .blend file's image {lost[0]} is missing"
            continue
        big = max([max(i.size) for i in images] or [1024])
        size = min(LARGE, max(SMALL, 1 << (int(big) - 1).bit_length()))
        jobs[n] = {"name": name, "objects": objects, "out": out, "shader": shader, "glow": glow if glows else None,
                   "strength": strength, "size": size}

    # Every face goes to the first square of its texture coordinates, which is where the model reads a repeating image.
    objects = {o.name: o for j in jobs.values() for o in j["objects"]}
    for o in objects.values():
        me = o.data
        if "cs_bake" not in me.uv_layers:
            a = np.empty(len(me.loops) * 2, np.float32)
            me.uv_layers[0].data.foreach_get("uv", a)
            a = a.reshape(-1, 2)
            start = np.empty(len(me.polygons), np.int32)
            count = np.empty(len(me.polygons), np.int32)
            me.polygons.foreach_get("loop_start", start)
            me.polygons.foreach_get("loop_total", count)
            order = np.argsort(start)
            face = np.repeat(np.arange(len(start)), count[order])
            middle = np.stack([np.bincount(face, a[:, k], len(start)) / count[order] for k in (0, 1)], 1)
            a -= np.floor(middle)[face]
            over = np.zeros(len(start), bool)
            np.logical_or.at(over, face, ((a < -0.02) | (a > 1.02)).any(1))
            o["cs_over"] = float(over.mean())
            layer = me.uv_layers.new(name="cs_bake", do_init=False)
            if layer is None:
                o["cs_over"] = 2.0
                continue
            layer.data.foreach_set("uv", a.ravel())
            me["cs_over"] = o["cs_over"]
        me.uv_layers.active = me.uv_layers["cs_bake"]
        o["cs_over"] = me.get("cs_over", o.get("cs_over", 0))
    for n in list(jobs):
        worst = max(o["cs_over"] for o in jobs[n]["objects"])
        if worst > 0.1:
            result["skipped"][jobs[n]["name"]] = ("its mesh has too many sets of texture coordinates" if worst > 1 else
                                                  "its texture repeats across single faces, which one image can't hold")
            del jobs[n]

    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 8, False
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                break
    except (KeyError, AttributeError):
        pass  # the processor does it
    scene.render.bake.margin = 0
    scene.render.bake.normal_space = "TANGENT"

    # What each material shows while colours are baked, and the image it is baked into. A material that isn't wanted but
    # shares a mesh with one that is gets a small image of its own, as Blender wants one for each.
    holders = {}
    for o in {o.name: o for j in jobs.values() for o in j["objects"]}.values():
        for s in o.material_slots:
            if s.material and s.material.name not in holders:
                if s.material.node_tree is None:
                    s.material.use_nodes = True
                t = s.material.node_tree.nodes.new("ShaderNodeTexImage")
                s.material.node_tree.nodes.active = t
                t.image = bpy.data.images.new("cs_spare", 8, 8)
                holders[s.material.name] = t
    for n, j in jobs.items():
        tree = bpy.data.materials[n].node_tree
        j["was"] = source(j["out"].inputs["Surface"])[1]
        if not j["shader"]:
            continue
        base = j["shader"].inputs["Base Color"]
        got = source(base)
        if got:
            colour = got[1]
        else:
            rgb = tree.nodes.new("ShaderNodeRGB")
            rgb.outputs[0].default_value = base.default_value
            colour = rgb.outputs[0]
        if j["glow"]:
            scaled, add = tree.nodes.new("ShaderNodeVectorMath"), tree.nodes.new("ShaderNodeVectorMath")
            scaled.operation, add.operation = "SCALE", "ADD"
            tree.links.new(source(j["glow"])[1], scaled.inputs[0])
            power = source(j["strength"]) if j["strength"] else None
            if power:
                tree.links.new(power[1], scaled.inputs["Scale"])
            else:
                scaled.inputs["Scale"].default_value = j["strength"].default_value if j["strength"] else 1
            tree.links.new(colour, add.inputs[0])
            tree.links.new(scaled.outputs[0], add.inputs[1])
            colour = add.outputs[0]
        show = tree.nodes.new("ShaderNodeEmission")
        tree.links.new(colour, show.inputs["Color"])
        j["show"] = show.outputs[0]

    for c in list(bpy.data.collections):
        c.hide_render = c.hide_viewport = False
    for o in bpy.data.objects:
        if o.animation_data:
            o.animation_data_clear()

    def bake(o, kind, fresh):
        if o.name not in bpy.context.view_layer.objects:
            scene.collection.objects.link(o)
        o.hide_viewport = o.hide_render = False
        o.hide_set(False)
        for x in bpy.context.selected_objects:
            x.select_set(False)
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        if kind == "DIFFUSE":
            bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, use_clear=False, margin=0)
        else:
            bpy.ops.object.bake(type=kind, use_clear=False, margin=0)

    for i, (n, j) in enumerate(jobs.items()):
        tree, files = bpy.data.materials[n].node_tree, {"colour": None, "normal": None}
        say(f"Baking {i + 1} of {len(jobs)}: {j['name']}")
        detail = j["shader"] and j["shader"].inputs["Normal"].is_linked
        try:
            for what in ("colour", "normal") if detail else ("colour",):
                im = bpy.data.images.new(f"cs_{what}", j["size"], j["size"], alpha=True)
                im.colorspace_settings.name = "sRGB" if what == "colour" else "Non-Color"
                im.pixels.foreach_set(np.zeros(j["size"] ** 2 * 4, np.float32))
                holders[n].image = im
                tree.links.new(j["show"] if what == "colour" and j["shader"] else j["was"], j["out"].inputs["Surface"])
                for o in j["objects"]:
                    bake(o, "NORMAL" if what == "normal" else "EMIT" if j["shader"] else "DIFFUSE", False)
                file = f"{i:03d}_{what}.png"
                if save(im, os.path.join(folder, file)):
                    files[what] = file
                holders[n].image = None
                bpy.data.images.remove(im)
                holders[n].image = bpy.data.images["cs_spare"]
        except RuntimeError as e:
            result["skipped"][j["name"]] = "Blender couldn't bake it: " + str(e).strip().splitlines()[-1][:160]
            continue
        if files["colour"]:
            result["baked"][j["name"]] = files
        else:
            result["skipped"][j["name"]] = "nothing of it was drawn"
    with open(os.path.join(folder, "result.json"), "w", encoding="utf-8") as f:
        json.dump(result, f)


try:
    main()
except Exception as e:  # noqa: BLE001  Blender would go on and exit with 0
    import traceback
    traceback.print_exc()
    print("FAILED " + json.dumps({"text": f"{type(e).__name__}: {e}"}), flush=True)
    sys.exit(1)
