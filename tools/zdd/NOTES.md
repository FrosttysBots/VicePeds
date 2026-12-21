# Model writer: notes

Step 3 of CharacterSwap: write a custom character into GTA VI's own model format so it replaces Jason or
Lucia. Jason's eyes and jeans have drawn animated test boxes in game.
Layout details are from vicerpf's `docs/FORMAT.md` ("Models"); the findings below are new.

## Use

```
python -I tools/zdd/build.py <character.glb> --target jason --game "C:\Games\GTA6\GTA6 Xbox" --mod <mod folder> [--hide-face] [--keep-shape]
vicerpf mod check "C:\Games\GTA6\GTA6 Xbox" <mod folder>
vicerpf mod pack  "C:\Games\GTA6\GTA6 Xbox" <mod folder> -o <VODKA mods>\rpf
```

- `<character.glb>` is what the importer exports (the character on the game skeleton).
- `--target lucia` uses Lucia's head and the female skeleton.
- `--hide-face` also writes the target's eyes, eyecap, lashes, brows, stubble, hair and piercings as parts
  that draw nothing.
- `--keep-shape` keeps the model's own shape. By default each vertex is re-skinned onto the game's rest
  pose (`rest joint × the export's inverse bind matrix`), so the mesh bends at the game's joints.
- vicerpf must be **CharacterSwap's patched build** (`external/vicerpf`, see "vicerpf patch" below):
  upstream 0.3.3 refuses parts whose blocks change length.

`writer.py part …` and `writer.py zfid …` write one file each; `compare.py` compares a written part with
the game's vertex by vertex.

## What the writer writes

The game's own part is the template: its drawable, models, shaders and declarations stay. Every geometry
of every level of detail gets the character's mesh. Per geometry:

- **Vertex data**: the 128-byte header, then every stream of the template's declaration, tightly packed in
  the template's order. The header words are rebuilt by the rule below; +0x60 position offsets, +0x6C axis
  order (kept), +0x70 scales.
- **Streams**: positions quantized over each axis's own range (24/24/16 bits); normals in the 10-bit
  octahedral form (format 0x29), or three 10-bit fields (0x18); tangents from the first texture
  coordinates (0x18, handedness in the top two bits); up to 8 bone weights as bytes adding up to 255, and
  bone numbers into the part's bone list (16-byte or 4-byte form); texture coordinates as `round(uv ×
  8192)` (or two floats); colours and slot 33 get the template's most common value.
- **Meshlets**: up to 128 vertices and 128 triangles each, triangles in Morton order of their centres,
  records as decoded below, no normal cone.
- **Structs**: declaration offsets, the vertex buffer's and meshlet buffer's lengths in units, the meshlet
  object's counts, the model's bounds, the bone list (sorted joaat hashes; a longer one is appended to the
  virtual block), the bone counts of the model and geometry, the drawable's sphere and box (1 m higher).
- **Blocks**: the physical block keeps the template's number of memory blocks, with every buffer inside the
  first; the virtual block stays one block. The page map is left as it is.
- A self-check reads the result back and refuses it unless it has the template's drawables and models and
  every geometry has the character's vertex and triangle counts.

The head's **face data** (`.zfid`, one per level of detail) is written for the new vertex count with every
offset zero.

## Checks done (2026-12-15)

- Jason's `+hi` head rebuilt from SixNG's export of the same mesh: texture coordinates identical on 8,983
  of 8,983 vertices, skin identical on 8,983 of 8,983, positions within 0.002 mm (median; SixNG's data has
  a few vertices 6 mm off), normals of the 10-bit form identical. (The game's 8-bit normals are decoded
  differently by SixNG and vicerpf, so those can't be compared.)
- A head that grows (2,958 → 8,983 vertices) was packed with `vicerpf mod pack`: the rebuilt archive lists
  the new sizes (virtual 3,632, physical 2,031,616), `vicerpf cat` reads back the written bytes exactly, and
  vicerpf's own model reader (`convert`) decodes it as 8,983 vertices and 13,320 triangles with the right
  bounds and two weight sets.
- A full Jason mod (3 heads, 4 face-data files, 16 hidden pieces): `vicerpf mod check` finds no error in
  any of the 23 files. Each written head differs from the template only in the fields listed above, and
  every page map is unchanged.
- Lucia's head re-skinned onto Jason: it moves from her head height (z 0.42 to 0.71) to his (0.51 to 0.81)
  and keeps its own size.

## Where Jason and Lucia are

All in `packs.rpf/packs/base/models/metapeds_player.rpf` (356 entries, every one named
`player_story000_00_*` for Lucia or `player_story000_01_*` for Jason).

| Piece | Files |
| --- | --- |
| Head | `…_head_mr1_cau_000_m` (`+hi`, base, `+lo`); Lucia: `…_head_fr1_lat_000_m` |
| Face data | `.zfid` of the head, `_lod`, `_lod2`, `_lod3` |
| Face pieces | `_eyes` (3), `_eyecap` (2), lashes, brows, stubble, 5 hair pieces, piercing (3) |
| Clothes | his own copies, e.g. `player_story000_01_tshirtcrewneck_…`, `…_pantsjeans_…` |

Not in this archive: the skin of the arms, torso and legs (`hand_mr1_000_nude_cull`,
`feet_mr1_000_nude_cull`), teeth and some clothes. Those are shared with every male (or female) ped, so
they can't be blanked without changing everyone: **the open problem** (below).

**Levels of detail.** The face data has one entry per vertex, which pairs each file with a level of detail:
`.zfid` 8,983 vertices = `+hi`; `_lod` 2,958 = the base file's first model; `_lod2` 1,680 = its second;
`_lod3` 599 = `+lo`. So the game draws `+hi` close up. The writer gives every one the whole character.

## Found

- **Vertex data is packed tight.** A 128-byte header, then each stream one after another, n × size bytes,
  no padding. Within a stream the vertices are one after another (four u32 bone words per vertex, the
  number in the low 12 bits: 11,832 of 11,832 in Jason's head).
- **The header's first 24 words.** Word 0 is always 0x4042 and word 23 always 0x200. Every other non-zero
  word is `((offset - 64) << 8) | code`, where the offset is a stream's start plus 0 to 16 times n. 19,289
  of 19,289 words of the player archive fit. They point inside streams at multiples of n, so they describe
  some other layout than the file's (perhaps what the game builds for the GPU); the writer keeps each
  word's stream, multiple and code.
- **Meshlet records** `{ u16 a, u16 b, u16 first ref, u16 first tri, u32 c, u16 d, u16 e }` (10,837
  meshlets of the player archive):
  - `a = (triangles - 1) << 7 | (vertices - 1)`: 10,837 of 10,837.
  - `c` bits 0-11, 12-23 and `d` bits 0-11 are three cells X, Y, Z (each + 2048) of 1/16 m; `b` is a half
    float. The sphere of centre `((X, Y, Z) + 0.5) / 16` and radius `b` holds every vertex of its meshlet
    in 10,837 of 10,837 (radius / needed: 0.999 to 1.48).
  - `e` and `d` bits 14-15: a normal cone, not decoded. `e = 0` comes with `d` bits 14-15 = 0 in 7,216 of
    7,216, in two thirds of all meshlets, including ones whose triangles face every way: no cone.
  - The buffer's header word +2 is 0x8000 in all; the meshlet object holds `{ u16 meshlets, u16
    triangles, u32 references << 8 }`. No part of the player archive uses u32 references.
- **Bounds.** A drawable's box is its models' box 1 m higher in z (348 of 348 drawables); the sphere is
  the box's centre and half diagonal. A model's box (+0x18) is `(min x, y, z, min x)` and `(max x, y, z,
  max x)`. The vertex buffer's +0x28 points at a 32-byte handle object `{0, 0, 0x1402FFFFFFFFFFFF, 0}`;
  what follows it is whatever comes next (a model's box in one file, the page map in another).
- **Space.** A part's vertices are in the space of SixNG's export, with glTF's y up turned to z up:
  `game (x, y, z) = gltf (x, -z, y)`, feet near z = -1. Texture coordinates are not flipped.
- **Bones.** A part's bone list is the joaat of bone names in rising order; Jason's head's 51 are all names
  of the importer's skeleton file (mostly `BM_*` deformation bones, not `SKEL_*`).
- **Memory blocks.** The page map (root +0x08) has a slot per memory block, and its +8 and +9 bytes count
  the virtual and physical blocks: (1, 1) for the base and `+hi` heads, (1, 2) for `+lo`. A physical
  block of a 64 KiB multiple plus a remainder is two separate blocks: nothing may lie across.
- **Face data (`.zfid`)**: 8 header words `{ 1, three float offsets, three float scales, 0 }`, then two
  words per vertex packed like positions (24/24/16 bits). Decoded they are small offsets (median 3 mm, at
  most 9 mm), smooth across the mesh (2.7 mm between neighbours, 4.5 mm between random vertices). What the
  game does with them isn't known; the writer writes zeros.

## vicerpf patch (`external/vicerpf`)

Upstream vicerpf 0.3.3 refuses a resource whose physical block changes length, because a raw file doesn't
say where its virtual block ends. The patch adds a **sized resource file**: `VRES`, u32 1, u32 virtual
bytes, u32 physical bytes, then the two blocks. `mod pack`/`mod check` read it, and the writer then takes
both new sizes (`core/src/write.rs` `new_item`, `src/modpack.rs` `sized`, `check_raw_sized`). Tests: 34 core
and 128 app tests pass, including two new ones. It's MIT, so the patch could be offered upstream.

## Initial open questions (see later results below)

- **Whether the game draws it.** Confirmed for eyes and jeans below.
- **The shared pieces.** Jason's arms, torso and legs skin, teeth, watch and some clothes come from shared
  archives; they'd still be drawn with the new body. Hiding them needs his outfit data (which pieces he
  wears) or ViceHook's inventory natives.
- **Textures.** The new mesh uses the head's shader and so Jason's face textures, mapped by the new
  model's texture coordinates. Its own textures would go into the texture stores.
- **Normal bits 20-30** (with bit 31 set) hold data in the game's files; the writer leaves them 0.
- **Normal cones** of meshlets: not written (no culling by facing; slightly slower, never wrong).
- **More than 65,536 vertices** or **more than one geometry per model**: refused for now.

## In-game test installed (2026-12-15)

Lucia's head on Jason (`work/writer/mod_lucia_head_on_jason`, built with `--hide-face`) packed into
`%LOCALAPPDATA%\VODKA\mods\rpf\packs.rpf` (4.8 GB), with `vicerpf_mods.dll` built from
`external/vicerpf/tools/modloader` into `build/modloader/Release` (its test harness passes for larp) and
copied into the mods folder. All 23 entries read back identical from the installed archive. The loader logs
to `mods\vicerpf_mods.log`. To remove the test: delete `mods\rpf` (and `vicerpf_mods.dll` if no other
rebuilt archive is wanted).

## What Jason wears (research 2026-12-15)

GTA VI builds characters the way RDR2 does (metapeds): a ped is a list of **kits** (wearable items), and
every kit points at the pieces it draws. The files, all in `packs.rpf/packs/base` (converted with
`vicerpf convert`; field names are unknown hashes):

| File | What it holds |
| --- | --- |
| `data/metapeds.zmt` | One record per ped model (2,714), like GTA V's `peds.meta`: Jason's has his 64-bit model key, joaat, name `Jason`, ped type `player`, personality `Default`. No piece list. |
| `models/metapeds_<x>.zmt` | Each archive's piece catalogue: per piece its name64 (the archive entry hash of the base file), with its `+lo` and `+hi` files. `metapeds_player.zmt` lists 350 of the archive's 356 entries. |
| `data/character_kits_streamed.zmt` | 19,828 kits. Each has an id (32-bit, names unknown) and variants (`Base`, `left`, `right`, ...); a variant's `_0x41ACF8EB` is the piece it draws (name64, little-endian hex), with three more 64-bit references beside it (textures or materials, not decoded). |
| `data/kit_settings.zmt` | A generic table that sets values per kit (no ped names). |

Found:

- **The body skin and teeth are kits too**, shared by every male: `hand_mr1_000_nude_cull` is the piece of
  kits `0x0F6195A2`, `0xA64618DA`, `0x3799C88D`, `0xB9BAB173`, `0x2DFAD671`; `feet_mr1_000_nude_cull` of
  `0xF040CAEF`, `0x5813E06E`, `0xA653999B`, `0x25789079`, `0xE13A2B84`; teeth `0xD156CFA8`. 48 kits use
  Jason's own pieces (his clothes and eyes; his head is no kit).
- **No data file says which kits Jason wears.** None of the 116 metadata files at the top of packs.rpf
  names his skin, teeth or clothing kit ids beside him. As in RDR2, what the player wears is his
  **inventory** (equipped items), set by the scripts and kept in the save. ViceHook already reads the
  player's inventory (`_INVENTORY_GET_INVENTORY_ID_FROM_PED`, docs/MONEY-LOOKS-MOVEMENT.md), and the
  natives list has `_INVENTORY_GET_INVENTORY_ITEM_EQUIPPED_IN_SLOT` and `_INVENTORY_EQUIP_ITEM_WITH_GUID`.

So:

1. **His own clothes, face pieces and accessories** are Jason-only pieces: `build.py --hide-clothes`
   writes 147 of the 154 as parts that draw nothing (every geometry of a many-geometry model). Seven are
   left: cloth-simulated shirts, whose physical block holds more than geometry buffers.
2. **The shared skin and teeth** can't be blanked in their archives (every male would lose his body). Two
   ways, both needing the game:
   - **Read what Jason has equipped** (a plugin probe over the inventory slots). If the skin and teeth kits
     he wears are used by no other ped, their piece reference in `character_kits_streamed.zmt` can point at
     a blanked piece of his own (a value edit, which `vicerpf mod pack` takes from the XML); if they are
     shared, that changes everyone.
   - **Unequip them at run time** with the inventory natives while the custom character is on. Whether
     the game allows a ped with no body kit (RDR2 treats some items as intrinsic:
     `_ITEMDATABASE_IS_INTRINSIC_ITEM`) is unknown.

## In-game results (2026-12-15)

**Outfit probe** (Settings → Outfit probe, as Jason, model `fbf1dae41545b75d`, inventory `0xC0000003`, cash 397):
46 of the 19,828 kit ids are in his inventory, all with count 1. They are **inventory items, not the kits that draw
pieces**: each points at a kit through `_0x080EEC39` (e.g. `0x0B1BCE4D` → `0xC9FD268A`, his jeans kit), and that
kit (or the one it points at) lists the pieces. `work/meta/kit_parent.json` holds every item → kit link. What he
holds is his **wardrobe**, owned not worn: tank tops, t-shirts, shirts, shorts, jeans, track pants, shoes, socks,
caps, shades, a watch, a chain, a hoodie, a sweatshirt, **chest hair** (`chesthairfull_mr1_003`) and **hair**
(`0xE2E1E38B` → `cs_jason_hairflow_mr1_000/001` in `metapeds_cutscene_g_l.rpf`, or `hairflow_mr1_024`). Two
(`0x840502D0`, a phone case prop, and `0xCA00E972`) have no parent. **No body skin or teeth kit is held**: the body
is not an inventory item, so it can't be taken off through the inventory natives. Only 2 of the 46 point at
Jason-only pieces (`player_story000_01_pantsjeans_mr1_002`, `player_story000_01_sweatshirtcrewneck_mr1_000`):
the rest of what he wears is shared with every man in the game.

**Lucia's head on Jason: not seen.** In the screenshot (white t-shirt, camo shorts, long wavy hair, full beard) Jason
has his own face and his eyes, though the installed mod blanks his eyes. The loader did redirect `packs.rpf` (both
opens), and the rebuilt archive holds the new head and the blank eyes (checked by reading them back). Its log has
only 49 `ReadFile` reads, none in the rebuilt `metapeds_player.rpf` (it moved to the end, `0x11A070000`): resources
come through DirectStorage, which the loader doesn't log. So either the game never reads our copy of
`metapeds_player.rpf` under VODKA, or the face it draws doesn't come from those files. Leads:
- the face engine: `face_engine.rpf/player_story000_01_head_mr1_cau_000_m.zfc` and 4–5 MB compute graphs
  (`facial_compute_graphs.rpf/player_story000_01_head_mr1_cau_000_m.zcgc`, `player_story000_01.zcgc`, and a
  `..._cau_001_m` head that has graphs but no model) may build the face;
- his hair and beard aren't the `player_story000_01_*` pieces the mod hides: the hair is the cutscene
  `cs_jason_hairflow` (inventory), so hiding the player hair pieces can't show anything.
- A decisive test: blank a piece he visibly wears that the face engine can't touch (`cs_jason_hairflow_mr1_000/001`
  and `hairflow_mr1_024`). Gone in game: the loader works and the face is the problem. Still there: the game doesn't
  read our archive under VODKA.

**The menu key was F6**, which is also VODKA's cursor lock/unlock hotkey (VODKA reads its hotkeys itself, so
`blockGameKey` can't keep them): every press toggled the mouse cursor. The menu now opens with F3, F5–F10 and [ ]
are refused as menu keys, and a saved F6 is moved to F3 on load.

**Update, same day: the loader works.** A closer screenshot of the Lucia-head test shows Jason with **no eyes**
(closed lids, skin where the eyes were): the blank eye parts in our archive were drawn, so the game reads our
`packs.rpf` and our `metapeds_player.rpf` under VODKA. His face is still his own, so the head part is not what
draws his face: the face engine (above) does. The original `+hi` head has 8,983 vertices; the base 2,958 (and
1,680 at its second level); `+lo` 599.

**Carrier test installed** (`work/writer/mod_shapes_eyes`, built with
`build.py --test-shapes --into eyes --target jason`, packed over the Lucia-head test): the eyes' three files
carry 5 boxes (120 vertices) tied to `SKEL_Head` (0.38 m, around the head), both `SKEL_*_UpperArm` and both
`SKEL_*_Hand`. Everything else is the game's own; the head reads back identical to the game's. `mod check`: 0
errors. Expected: boxes drawn with the eyes' shader and textures (eye-coloured, maybe glossy), moving with him.
Seen: the writer's meshes are drawn from a part other than the head, and the next step is a proper carrier
(a clothing part with a normal cloth shader: Jason's own `pantsjeans_mr1_002`, which he owns but must wear).
Nothing seen, or a crash: the eyes' shader can't take it, or the writer's skinning is wrong.

**Carrier test: it works (in game, 2026-12-15).** The user's screenshot shows all five boxes on Jason: the head box
around his head (hiding the face), the shoulder blocks, and the hand blocks at his hands while he stands in his
idle pose (arms down, not the rest A-pose), so the skinning follows the animation. Each face shows the eye texture
whole (UV 0..1), lit and shaded by the game. So the writer's geometry, bones, weights, UVs and meshlets are right,
and a custom mesh can be drawn from a Jason-only part other than the head. Next: a carrier with a cloth shader
(his own jeans), and the character's own textures in place of the carrier's.

**Jeans carrier test installed** (`work/writer/mod_shapes_jeans`, `build.py --test-shapes --into jeans --target
jason`, packed over the eyes test, so his eyes are his own again): the same five boxes in both versions of his own
jeans, `player_story000_01_pantsjeans_mr1_002_regular_mw_long_full` and its `_holsterright_alt_00`, all three files
of each (the jeans have tangent slot 9 and their `+lo` only 4 influences; the writer took both). `mod check`: 0
errors. They show only while he wears those jeans (owned: inventory item `0x0B1BCE4D`, kit `0xC9FD268A`).

**Launch crashes, and the loader fix (2026-12-15).** From the install of `vicerpf_mods.dll` on, 4 of 6 launches
crashed at once (0xC0000005, before the title started; VODKA's launcher blames its MFG unlocker by default). In each,
`vicerpf_mods.log` stops after `entry RVA ...`, inside the loader's scan of the game executable, which it had
mapped with `LoadLibraryExW(LOAD_LIBRARY_AS_IMAGE_RESOURCE)` from within the DLL load notification, where the
loader must not be called. Our copy of `tools/modloader/vicerpf_mods.cpp` now reads the executable with plain file
reads into a buffer laid out like the image, scans it under SEH, and hooks nothing if the scan faults (the game
then runs on its own archives). The harness passes for VIctory, larp and darner; given the real executable it
finds the same entry (0x56A1EC8), CreateFileW slot (0x6793900) and signature switch (0x8EC200) as a good launch.
Installed; the previous DLL is in `build/previous/vicerpf_mods-before-fileread.dll`. Not yet launched.

**Jeans carrier: works (in game, 2026-12-15), and the fixed loader launched.** In his own jeans the five boxes are
drawn with the jeans' denim material and texture, and his legs are gone between the shirt and the shoes: the jeans
part hides the leg skin under it (the body skin is culled where clothes cover it), which a custom character wants.
In other trousers he looks normal. So a custom character shows only while he wears these jeans, for now.

Why the Lucia head showed Jason's face: the game's `+hi` heads of Jason and Lucia both have 8,983 vertices, very
likely the same topology. The face engine writes the face's vertex positions itself (its compute graphs hold them),
into the head's buffer, so with Lucia's head of the same layout the result was Jason's face again. Don't blank the
head to a few vertices: the face engine would still write 8,983 of them (a likely GPU fault). Hide the face by
covering it, or by finding how the face engine is told which head to drive.

**Wearing the carrier without equipping it (2026-12-15).** Equipping from the plugin would need the inventory's
GUID natives (`INVENTORY_GET_GUID_FROM_ITEMID`, `_INVENTORY_EQUIP_ITEM_WITH_GUID`), whose GUID layout and slot ids
are undocumented (only the first is even "corroborated"). Instead, the kit file does it:
- `character_kits_streamed.zmt` holds 19,828 records of type _0xF795E8BA (kits) and 1,425 of _0xA9D57751
  (outfits: lists of item ids). A kit either names pieces (base kits) or names none and takes them from its
  parent `_0x080EEC39`, which is what wardrobe items do (Jason's 46 held ids are all such items). Parent chains
  are inheritance, not categories (jeans -> pantschinos, shorts -> player shortssports ...).
- Every outfit that uses one of Jason's 10 other pants items has other items of his and no women's pieces;
  the few with one shared item hold Jason markers (cs_jason_haircaesar, player_story000_01_jackettrack) or look
  like his barber/appearance pool (6F85613A: beards, piercings, hairstyles). No other file of the character
  pack names these ids (raw search of all 116). So items look player-only, though this is not proven.
- `wardrobe.py` (and build.py with --into jeans, unless --no-all-pants) gives every item whose drawn piece is
  men's trousers or shorts (`^(player_story000_01_)?(pants|shorts)[a-z]*_mr1_`) the carrier jeans kit C9FD268A
  as its parent: 613 items, one value each; base kits untouched. Variant names of an item that the jeans kit
  lacks (e.g. 0x73115D8B) are an open question: the game may fall back to Base or draw nothing.
- Packed with the jeans test (7 files, 0 errors); read back from mods\rpf: 613 lines differ from the game's,
  0 from the mod's. Not yet seen in game.

**All pants carry the character: works (in game, 2026-12-15).** Four different pants and shorts (blue jeans, beige,
grey, red striped swim shorts) all show the five boxes, and the legs are hidden in each. No pants drew nothing.
But each item keeps its **own texture** on the carrier mesh: the colour/texture is chosen per item, not by the
kit whose pieces are drawn. Candidates: the item catalogue (catalog_sp.zmt records of type _0xBE8D71A3 carry
`_0xA26A72DD` entries with a texture `Dict` (name64) and `ID`), kit_settings.zmt (names some items), and the
compound texture recipes (packs.rpf/packs/base/compound_textures/*.zmt). For custom textures, every redirected
item must pick the carrier's texture too, or the model's texture must go where all of them read it.

**Where an item's texture comes from (2026-12-15, offline).** A base kit's variant names four things: the model piece
(`_0x41ACF8EB`, found in models/metapeds_*.zmt), a shared compound texture recipe (`_0xEAD733FC`, the same
9d9f88237296672e in 2,698 kits, defined in compound_textures/character_textures_misc_ag.zmt) and two compound
textures (`_0xD689B17F`, `_0x9D1000D8`, in character_textures_misc_pz.zmt for pants). Base kits have
`_0xE13EBAF8` = 0; every wardrobe item sets it (5,340 distinct values; siblings of one kit differ, so it's the
colour/pattern look). No file of the character pack names those values, and none are file names. So after the
redirect each item still applied its own look to the jeans' textures (the four colours seen in game).
wardrobe.py now also gives every item that draws the carrier (the 613 redirected and the 23 other items of
Jason's jeans kit) the look of the jeans item he owns, 0x0B1BCE4D = 0xC245D616 (the blue denim seen in game):
636 looks. Packed (7 files, 0 errors), read back: 1,249 values differ from the game's, 0 from the mod's. Not yet
seen in game. If all pants turn blue denim, the custom texture step is: replace what the jeans' two compound
textures and that look produce.

**One look for all pants: works (in game, 2026-12-15).** Every pants and shorts item now shows the same blue denim
boxes. So `_0xE13EBAF8` is the item's look, and every wardrobe item that draws the carrier ends up with one texture
result: the jeans kit's compound textures (`_0xD689B17F` 0a702cfa559f8bc9, `_0x9D1000D8` 3d01c717a1e5eecb, recipe
`_0xEAD733FC` 9d9f88237296672e) with look 0xC245D616. Next: replace what that produces with the model's texture.

**Own textures (2026-12-15).** Cloth parts (the jeans) have no colour image: colour comes from a material-id
map, garment presets (data.rpf/data/pedgarmentpresets_v2.zmt, keyed by the item's look) and tints, so there
is nothing to repaint. Kits name a textured part's images directly: `_0xEAD733FC` = colour image (on cloth it
is the compound recipe instead), `_0xD689B17F` = normal. Those images live in the loose stores
`data/ttdb/peds/ttdb_peds_*_3.ttpf`; vicerpf replaces one with `<store>.ttpf/<hash>.png`, same size only.
Jason's eye colour image 242b967b64e4e425 (512, ttdb_peds_1_3) is used only by his eyes kit CB3B9D2C and kit
99313652. Test installed: test shapes in the eyes part + tools/zdd/test_texture.py image in that slot
(mod work/writer/mod_tex_eyes). Readback: the image matches (mean diff < 0.1/255), an untouched store image
is identical, kits and jeans are the game's own. All three installed eye models matched the generated files byte-for-byte
after excluding the generated files' 16-byte VRES wrapper.

## Eye texture probe

**First texture result, 2026-12-15.** The user saw boxes with eyes. The loader logged both redirects and
reads at 0 and 0x1000 of the rebuilt store. These reads do not verify which image reached the shader.
Only one loose TTPF index contained 242b967b64e4e425. Its original PNG shows the iris.
That hash occurs in a type-6 parameter (id F298E1EE) in each model and in kit CB3B9D2C
(Base, left, right). The second kit using this colour, 99313652, stays unchanged.

**Installed, awaiting observation.** The new test uses stock textures from the same store with the
same dimensions and format. No modified TTPF is active. Look for a sixth, smaller box on top of the
head box before interpreting the result. Inspect the large box close up and from farther away.

- Blue fabric with red and grey patches suggests the model parameter supplies colour.
- Gold watch with a dark dial suggests the kit supplies colour.
- Original iris with the sixth box means neither change visibly selected its image. Check runtime
  overrides and cached or alternate texture sources before drawing conclusions about store redirection.
- Without the sixth box, verify which archive loaded first.

Rebuild in a fresh directory from the project root using the extracted names and stock kit XML.

```powershell
Get-Content work/meta/player_entries.txt | ForEach-Object { ($_ -split ' ')[0] } | Set-Content work/eye_probe/names.txt -Encoding ascii
$env:VICERPF_NAMES = (Resolve-Path work/eye_probe/names.txt).Path
python -I tools/zdd/build.py --test-shapes --into eyes --target jason --eye-probe work/meta/packs.rpf/packs/base/data/character_kits_streamed.zmt.xml --game "C:\Games\GTA6\GTA6 Xbox" --mod work/writer/mod_eye_source
```

The four files passed mod check. All three packed model payloads matched and the re-exported XML
matched exactly. The raw kit changes were the three colour hashes and the trailing CHKS checksum.
The previous rpf folder is preserved at work/eye_probe/previous_mod_tex_eyes. To restore it with the game
closed, move the current mods/rpf folder aside and put the backup back as mods/rpf.

### Streamed eye test (2026-12-15)

The screenshot of the six boxes shows the small cube on top and the iris on every visible box.
Neither the blue model colour nor the gold shared kit colour appeared in this run.

Each ped can have its own records under packs.rpf/packs/base/data/character_kits_streamed.rpf.
Of 2,715 extracted files, Jason's fbf1dae41545b75d.zkit contains three copies of the eye piece
82d38ac5e3b9aa3d followed by colour 242b967b64e4e425 and normal 010a3a958f93af6e.
The iris is shared by many streamed kits, so changing the image globally could affect other peds.

Installed work/writer/mod_streamed_eyes, built with the same names list as above and
`--test-shapes --target jason --into eyes --streamed-eye-probe` instead of the earlier probe.
The top cube is now a wide bar. Only the streamed colour words at decimal offsets 11520, 11704,
11888 changed to bbf9314fecc2bb75 (gold watch). The models use their original texture references,
the shared ZMT is stock, and there is no modded texture store. Four files passed mod check with no
warnings. Packed readback matched all four and the original shared ZMT. The prior packs.rpf is
backed up as work/eye_probe/previous_eye_source.rpf.

Pending in game. A watch with the wide bar would support the streamed kit as a colour source.
An iris with the wide bar would leave the source unresolved. This tests selection of a stock image,
not custom PNG delivery.

### Paired texture name test (2026-12-15)

The wide-bar screenshot shows the iris again. Changing the three streamed colour words alone
did not visibly change the texture. SixNG showed ped_standard_eye. The actual Jason and Lucia
eye drawables both have shader 89A1CF72 = joaat("ped_standard_eye"). The shader parameter
C8E8C282 is DiffuseTex. F298E1EE, previously described as the parameter ID, is instead a
32-bit value eight bytes before the texture name pointer's target. Its function is unconfirmed.
Jason and Lucia differ in this field and the 64-bit colour hash. The four other texture slots
match. The inspector's 47-ped usage count does not establish that all use Jason's player ZDD.

Installed work/writer/mod_paired_eyes with --test-shapes --target jason --into eyes --paired-eye-probe.
Two upright blocks replace the bar. The probe follows the shader's DiffuseTex pointer and substitutes
both fields (F298E1EE / 242b967b64e4e425 to 9EA17B34 / 6A3151FB93A8BD7F) from Lucia's watchdress
282c904f6e5dbd10.zdd, keeping local pointers. The donor is a 512 square DXGI 99 white ERAS dial
with black strap and gold background. Both kit files match stock, no TTPF edits. All three packed
models passed mod check and payload comparison. Backup work/eye_probe/previous_streamed_eyes.rpf.

Pending in game. A dial would show that this model edit can select a stock image. To isolate
the 32-bit field, repeat with the same donor and only the 64-bit edit. An iris would leave
runtime override or fallback possible. Neither outcome by itself demonstrates custom PNG loading.

### Combined eye test (2026-12-15)

The two upright blocks and the unchanged iris were visible together. The paired model edit
alone did not select the white watch dial. It remains unknown which texture fields take priority.

Installed work/writer/mod_combined_eyes. Rebuild with the same names list and arguments as the
original eye probe, replacing --eye-probe with --combined-eye-probe and using a fresh output folder.
Three upright blocks mark this build. The model's two name fields stay as in the paired test.
Both CB3B9D2C in the shared ZMT and Jason's streamed ZKIT now use the same white ERAS dial
6a3151fb93a8bd7f in their three eye variants. No texture store edits. Five files passed mod check.
Packed ZDD payloads matched exactly. The two kit files differ from stock only in the six expected
colour fields and the ZMT checksum. Backup work/eye_probe/previous_paired_eyes.rpf.

Pending in game. A dial would show that this combination works, without proving all changes
are required. An iris would leave the source unresolved. Next investigate the texture catalogue
and runtime selection before repeating any individual hash substitutions.

### Eye catalogue test (2026-12-15)

The three-block screenshot still showed an iris. Matching the model and both kits to the white
dial did not visibly select it. Several eye images share iris detail and vein patterns. The
screenshot does not uniquely identify the image. Extracted candidates are in work/eye_probe/variants.

Installed work/writer/mod_catalogue_eyes built with --test-shapes --target jason --into eyes
--catalogue-eye-probe using the names list above. Four upright blocks. Both kit files and model
texture references are stock. In metaped_textures_e.zmt the first map has two groups of 16 slots
(96 bytes each plus a 16-byte tag array per group). Each selected slot repeats its key at +32.
The test leaves keys untouched and changes the repeats, then recomputes CHKS. These are shared
records and may temporarily affect other peds. No TTPF changes.

| Key | Value offset | Diagnostic image |
| --- | --- | --- |
| 1955d5c1bb8a433b | 720 | Red cap |
| 242b967b64e4e425 | 816 | White ERAS dial |
| 39e23c8d94a8e2a1 | 2080 | Blue fabric |
| acfb3becebe4ffa9 | 2176 | Gold watch |

Four files passed mod check. All three packed model payloads matched the generated files.
Packed catalogue changes were limited to the four values and checksum. Both packed kits matched
the original game. Backup work/eye_probe/previous_combined_eyes.rpf. Pending in game. An unchanged
iris would leave open a different key or selection outside this catalogue. Restore the stock
catalogue after the experiment.

### Four-block control (2026-12-15)

The catalogue test screenshot shows Jason without any visible boxes. The loader logged both
packs.rpf redirects. All three models and the modified catalogue matched the installed archive
on readback. This does not establish that the edited catalogue caused the disappearance.

Installed work/writer/mod_catalogue_control (--test-shapes --target jason --into eyes
--catalogue-control). The three ZDD files are byte-identical to the four-block test.
Only 7f3ff63865fd022e.zmt (metaped_textures_e) differed by digest between the two archives
when comparing entries by (hash, type). The control restores the original catalogue and both
kits match stock. The prior archive is work/eye_probe/previous_catalogue_eyes.rpf.

**Result (2026-12-15).** The user reported the blocks still missing and supplied a
control screenshot. Restoring the original catalogue
did not restore visible geometry. Both four-block runs are inconclusive for texture selection.
The three-block combined run remains the last visible reference. Work paused at the user's
request with the control installed. See the BLUF and engineering handoff.

### Review of the eye tests (2026-12-15, after the BLUF)

Read from files and logs only; nothing installed, built or changed.

- **The store redirect reaches streamed textures.** VODKA's DirectStorage cache
  (`%APPDATA%\app.skuza.vodka\cache\dstorage`, index.bin = 48-byte header, then 72-byte records: path hash,
  file size, file time, offset, stored size, size, options, data offset, path length, size, checksum) holds 56
  chunks read from the rebuilt ttdb_peds_1_3.ttpf (965,491,200 bytes). It keeps BCPack chunks only. All the
  eye images are zlib, so it cannot show which eye image was read.
- **The image on the boxes is Jason's own, or a near twin.** The PNGs' transparency hides the veins: read
  without alpha, 242b967b64e4e425 has the brown pupil ring and the vein pattern of the screenshots. Vein
  correlation puts it first in 04-combined (0.858) but its twins are close (306f... 0.853), so this is likely,
  not proven.
- **No other reference explains it.** In the character pack and Jason's .zkit the image is named only by his
  three eye records, the model, kit 99313652 (other peds' eyes) and metaped_textures_e. What picks it at
  runtime is still unknown.
- **The four-block models are sound.** Field by field they differ from the three-block ones only in counts,
  offsets and the texture name.
- **Open hypothesis: a part may not outgrow its original 4 KiB page count.** Base eye file, physical bytes:
  game 19,456 (5 pages); three blocks 20,384 (5, drawn); four blocks 22,880 (6, not drawn). No part that was
  seen in game had a base file using more pages than the original; the jeans used far fewer (151 -> 17).
  The +lo file did grow in visible builds, but it may never have been loaded. Correlation only: no stored
  size was found (hits for these numbers in metapeds_player.zmt are chance, they are file offsets).
- **Next test:** the jeans carrier with many more vertices than the original's 151 pages hold. Boxes drawn =
  no size limit. Boxes gone = real characters must fit the original's size. If the limit is real the eyes
  (19 KB, about 190 vertices) can never carry a character.
- **Texture lead for the jeans:** garments can carry a "garment decal" with a real 1024 x 1024 colour image
  (data.rpf/data/decoration_presets.zmt, images in data/ttdb/peds/decorations_*.ttpf), e.g. the tank top's.

### Size test (installed 2026-12-15 05:16, not yet run in game)

`size_test.py` -> work/writer/mod_size_test. No eye, texture or catalogue changes: those are the game's again.

| Jason wears | Carrier | Blocks on the head box | Mesh | Physical pages, +hi / base / +lo |
|---|---|---|---|---|
| any shorts (283 items; he owns 8) | shortsswim_mr1_000, kit BAAA3CE2 | 1 | 324 vertices | 69->17 / 80->32 / 10->7 |
| any trousers (315 items; he owns 3) | pantsjeans_mr1_002, kit C9FD268A | 3 | 25,392 vertices | 144->624 / 151->1233 / 32->512 |

- Both show: no size limit, a full character fits. Only shorts: the limit is real (or the mesh size itself).
  Only trousers: the shorts carrier is at fault, and size is still fine. Neither: suspect the install first.
- Why these two: the writer replaces models of one geometry only. Of Jason's legwear with a kit, pantswork and
  shortssports have several. shortsswim has never been seen in game as a carrier.
- Checks: mod check 0 errors; all nine parts equal their sources in the installed archive; six untouched
  entries equal the game's; vicerpf decodes both base meshes with the right triangle counts.
- The archive it replaced: work/eye_probe/previous_catalogue_control.rpf.

### Size test, first result and second build (2026-12-15)

- **First build in game (two screenshots): drawn, but scrambled** into shards metres across. The dense stripes
  fit the trousers' mesh; which outfit it was, and whether the shorts were tried, was not said. So a part that
  outgrows its file is not simply skipped, which weakens the page-count idea from the eye tests.
- **That mesh was outside anything the game has.** Largest of the game's own character parts (24,423 listed, the
  900 largest decoded) against the first build's trousers:

| | Game's largest | First build |
|---|---|---|
| vertices / triangles / meshlets in a geometry | 32,766 / 65,025 / 509 | 25,392 / 46,464 / 364 |
| vertex data in a geometry | 2,123,564 bytes | 2,234,624 |
| physical size, base file | 2,883,584 | 5,050,368 |
| physical size, +lo file | 418,992 | 2,097,152 |

- No size field that the writer misses was found: every field of the geometry, its buffers and headers that
  follows the vertex, triangle or meshlet count in the 1,698 player geometries is one it writes.
- **Second build** (work/writer/mod_size_test2, installed): all values inside those limits (size_test.py now
  refuses others), +lo gets a coarser mesh, and every file still needs more pages than its original.
  Trousers 8,112 vertices (base 401 pages, was 151); shorts 11,664 vertices (base 688 pages, was 80).
- If the trousers are right: growth is fine, and a character must stay inside the table. If they are scrambled:
  growth itself breaks the part, so next fit a mesh inside the original's pages. Replaced archive:
  work/eye_probe/previous_size_test.rpf.

### The scramble's cause: a vertex count in the declaration (2026-12-15)

- **Second build in game:** trousers partly right. The three blocks and one side's shoulder and hand boxes were
  clean; the boxes written last were shards. Good = the first 6 of 8 boxes, 6,084 vertices; the original +hi
  jeans have 6,105. The shorts (original 2,426) were broken from early on.
- **Declaration +0x138, u32: vertex count << 10 | bytes a vertex << 2 | 1.** Right in all 1,698 geometries of
  the player archive. The writer left the template's count there, so vertices past it were garbage. Meshes
  smaller than the template's (the first jeans boxes, all the eye builds) were never hurt by it.
- writer.py now writes it and check_part refuses a part where it is not the geometry's. Any part built before
  this with more vertices than its template is wrong and needs a rebuild (the head builds too).
- The size-limit and page-count ideas above are not needed to explain the shards. The eye build that drew
  nothing (216 vertices) is NOT explained by this: its +hi and first base level count 434 and 230.
- **Third build** (work/writer/mod_size_test3, installed 05:37): the second one with only these counts changed.
  Not yet seen in game. Replaced archive: work/eye_probe/previous_size_test2.rpf.

**Third build confirmed in game (2026-12-15, two wardrobe screenshots):** both outfits clean, every box in place.
So the vertex count was the whole cause. Proven: 20,808 triangles / 11,664 vertices close up, files well past their
original page counts, and shortsswim_mr1_000 (kit BAAA3CE2) as a second carrier, which keeps each item's own colour.

Trial build, not installed (2026-12-15): a skinned mesh of 195 bones with up to 8 weights a vertex (Jason's hands,
from his own export) goes into the jeans and reads back with every weight on the right bone. build.py now refuses a
character beyond the game's own largest (32,766 points, 65,025 triangles, 210 bones).

### First real character (installed 2026-12-15, not yet seen in game)

The user's Test.glb from the importer (an avatar: body, head, hair, top, shorts, shoes; 58 bones used) in the jeans
carrier, all 613 trousers and shorts items. `build.py <glb> --target jason --into jeans`, work/writer/mod_character.

- The importer exports unshared vertices (three a triangle), so load is followed by reduce.weld. The source was
  74,090 triangles; without teeth and lashes (--skip) 62,406.
- **reduce.py**: quadric edge collapse onto existing vertices, so UVs, normals and weights stay; seams stay closed,
  open edges collapse along themselves; hair gets 20% of the triangles; the front of the head weighs 25 times.
- build.py writes a mesh per file: +hi 24,000 triangles / 17,006 points, base 13,999 / 10,850 (both its levels),
  +lo 5,000 / 4,597 (--triangles). All files are inside the game's own largest. With --into head every file gets the +hi mesh (its .zfid files hold one vertex count).
- Checked: readback equal, untouched entries equal, rendered from the packed archive (docs/character-tests).
- Expected: denim look, Jason's own head, shirt, hands and shoes still drawn. Replaced archive:
  work/eye_probe/previous_size_test3.rpf.

**Crash at start-up, 2026-12-15 05:54:53, first launch with mod_character (cause not known).** Breakpoint 0x80000003
at game+0x31f50, 11 s after launch, before any character was loaded. First time in launcher.log. From the code
bytes it looks like the game's small-block allocator failing while text was parsed (a reading, not proven); the
call stack goes through one of VODKA's hooks (vodka.exe+0x8b5bd).
The build was checked and nothing is wrong with it: `verify --data` decodes all 80,470 entries with 0 problems; the
kit file is byte for byte the one of mod_shapes_jeans, which worked; only the six jeans models differ from the
game; the last seven reads in vicerpf_mods.log are modularsystem files equal to the game's. If it happens again at
the same address, start once with work/eye_probe/previous_size_test3.rpf (booted fine) to tell build from chance.

**First real character confirmed in game (2026-12-15, two screenshots):** whole body in place in the denim look, and
the user found every animation they tried flawless (wardrobe idle and aiming a pistol are pictured). The start-up
crash did not come back on the next launch, with the same build. Jason's head, hair, beard, shirt, hands and shoes show through.

### Hiding Jason (installed 2026-12-15, not yet seen in game)

How the game hides what clothes cover, read from the files:

- **Cull regions.** Byte 0 of vertex slot 26 is the vertex's region + 1; 0 is no region. Jason's head uses 1-171 (71
  values), his eyes 200 and 201, the close-up teeth 210, the shared body (`hand_mr1_000_nude_cull`) 1-231, the feet
  1-250. Eyecap: 0. Brows and lashes: no slot 26. The writer used to copy the jeans' commonest value (region 32 or
  9), so a garment hiding that trouser region could have hidden the character: it now writes 0.
- **Hide lists.** A base kit's variant has a layer (`_0x1D52BC91`) and a list `_0x35FF19D7` of { layer, 256 bits }:
  bit n hides region n on that layer. All 17,741 lists rise by layer. Layers: 0xB4D9D470 body, 0xE0622B84 legs and
  feet, 0xC31870ED head, eyes, teeth, hair, 0xD23C8F39 body hair, 0x64B4D967 trousers, 0xA9E764EB trousers over
  boots, 0x6593DC29 shoes, 0xBF1F8F5F boots, 0xFE838E0E socks, 0x15793985 t-shirts, 0x752A6EBA shirts, 0xBBFA031C
  sweatshirts, 0x8DCE12C6 jackets, 0xF0ACEDC1 hats, 0x9C572C78 eyewear. 0x275822C4: unknown.
- **Variant requests.** `_0x83698D93` names variants that the other worn items switch to. Full-head masks name
  0x612D31EA, at which hair and beard kits draw the game's own invisible piece (`scextrahiddenpoly`). Hair is
  strands: the hair model itself is one dummy triangle without regions, so blanking it does nothing.
- vicerpf can lengthen a list but not an empty one, and the jeans kit's lists are empty (inherited from 14156F6C,
  which 18 base kits use). So the jeans kit's parent is now **6EF6CC56** (same piece, variants and tags; used by two
  other base kits, which get 14156F6C instead), with all 21 variants' lists set to all ones and 0x612D31EA requested.
- 3,153 wardrobe items (men's tops, shoes, socks, gloves, hats, eyewear, jewellery, watches, underwear, body hair)
  take 9896B788 as parent, a men's base kit that draws the invisible piece. 571 outfits use such items: none holds a
  women's or other body type's piece. Not proven that no ambient man uses them (the same was accepted for trousers).
- Not hidden on purpose: masks, helmets, goggles, bags, holsters, armour, headphones, full-body suits. Not hidden: the
  slider sandals 93682317 he holds (a base kit, not an item).
- Eyecap, brows and lashes (Jason-only models) are blanked, as in the Lucia-head test.
- `build.py --hide-target` (default with --into jeans and a .glb), `wardrobe.hide_target`. Mod: work/writer/mod_character2;
  previous archive: work/eye_probe/previous_mod_character.rpf (confirmed in game).

### Modmee Character Editor, read for leads (2026-12-15)

https://github.com/Modmee/modmee-character-editor (0.35.2, GPL-3.0-or-later; read as text, nothing run or installed, no code copied).
It has its own experimental importer (GLB/glTF/VRM; Lucia only, needs VISE, adds a separate slot by plugin). What helps here:

- **Its carrier is `giletlifevest_mr1_000_regular_c_full_ws20` (metapeds_g.rpf), because its shader takes a plain colour
  image.** Checked in our game files: shader 0x7574b09b has the sampler 0xc8e8c282 (diffuse), set to texture key
  614cf4e0a1a4fa8a. Jason's jeans (shader 0xd5ed50f4) have no such sampler. The vest is one geometry per level in streams
  our writer already writes (no tangents; +lo 4 influences). Its key is in none of the 57 .ttpf stores.
- It sets vertex constants so the material shows the image unchanged (its slot numbers differ from ours: 1, 4, 12,
  13, 15), and zeroes the detail layer (material parameter 0x6022028b: 1.5, 1.5, 28, 28 -> 0, 0, 28, 28).
- It bakes all materials into one 2048 BC1 atlas and loads it from a store of its own at run time.
- Its notes mark several steps GUESS and its guide calls the import experimental: a lead, not proof in game.

Plan: the vest's file as the template, written under the jeans' names (with the jeans' name hash), its diffuse key and
the jeans kit's `_0xEAD733FC` set to an image we replace in the ped stores. Open: which image (same size only, used by
nobody else), and whether the kit or the model's key wins (the unresolved eye question).

**Hiding Jason, in game (2026-12-15):** head, hair, beard, skin, clothes and shoes all gone, the character alone. One
miss: his genitals were drawn. Every trousers variant names 0x6E40CCF6 first in `_0x83698D93`, at which kits DC180DCE
and 6D069BF3 (category 0x44925BFD) and the genital hair kits draw the invisible piece; hide_target had overwritten that entry. Now
it keeps 0x6E40CCF6 and puts 0x612D31EA and 0x90E97AD8 after it (63 values). Mod: work/writer/mod_character3;
previous archive: work/eye_probe/previous_mod_character2.rpf.

### An NPC wore the character: moved to clothes only Jason has (2026-12-15)

**Seen in game:** a man in the street drawn as the character (denim skin, his own orange shirt and shoes). The carrier
jeans C9FD268A are named by 130 other characters' outfit files, 117 of the redirected trousers and 820 of the hidden
clothes by others too, and the hide list kit 6EF6CC56 by 92. Missed because only the .zmt had been searched: **each
character's outfits are in `packs.rpf/packs/base/data/character_kits_streamed.rpf`, 2,715 .zkit files** holding a copy of every kit
and item they use (Jason's: player_story000_01.zkit). Edits in the .zmt reach them.

- **Carrier now AAF748C6** (Jason's pantswork_mr1_000): in no .zkit at all. Its files are the jeans' files with the
  name hash changed (joaat, once per file); its two variants take the jeans' cloth references (wardrobe.wear_like).
- **Hide list now on 6F696CAC**: in no .zkit, same tags as 14156F6C, variants Base and 0x0CA9532A as the carrier's.
  Its one user, Lucia's jeans CFCE184C, gets C2335420 (same tags; 18 regions differ and it hides boot tops too). Only
  6 and 7 layers: body, legs, head, socks, shoes, boots, and hats in the second.
- `wardrobe.shared_kits`: items another character's file names are left alone. 540 trousers and 2,472 clothes items changed;
  of the 3,033 changed records 0 are named by another character's file. Cost: in a shared pair of trousers Jason is himself, and a shared
  top shows over the character (tops have no regions). He owns one such top, AFEC22C6 (tshirtcrewneck_mr1_012).
- **2026-12-21: AFEC22C6 isn't shared after all.** It showed over a player's character (white T-shirt and a band of chest).
  The one other file holding it, a_f_x_aa_beachpop_swim_mixed_mid_00 (a women's file), has it once, amid words no other
  file holds: chance, as 2,715 files of 128 million words hold about one kit id in fifty somewhere. Real mentions are
  named more than once, or sit by another kit id, a small number or a marker word many files hold (lists of a name and
  its kind: 80055F78/4740587A/44E21C90 before, 3AA5D196/99A5E7AE after). Checks: lone ids amid one-off words are a men's
  item in a women's file or back 19 times to 18 (real mentions 94,688 to 6,960), and 97 of them against 88 for 21,251
  random numbers; lone ids by marker words 115 to 1. `wardrobe.shared_kits` now leaves the chance ones out (lone_at):
  17 more of Jason's clothes and 15 of Lucia's are his or hers alone (places.py BUILD 7). 0FC8E536, Lucia's tights,
  stays shared: the same three words around it in two files.
- Still shared: his brows and lashes are blank files, and 3 and 7 other characters use those items.
- Mod: work/writer/mod_character4. Its model files are mod_character3's; Test.glb is no longer where it was, and
  Downloads/model_male.glb gives slightly different meshes. Previous archive: work/eye_probe/previous_mod_character3.rpf.

**Confirmed in game (2026-12-15):** with mod_character4 Jason is the character on the work trousers carrier, nothing of him
showing, and the same NPC is back in his own jeans and skin.

### The model's own textures (confirmed in game 2026-12-15)

**The life vest isn't needed: the jeans' own shader shows a plain image when the kit names one.** Jason's Chelsea boots
(kit 49DEFA03) use the jeans' shaders (d5ed50f4, +lo ea8d09d0) with no diffuse slot, and show a colour image from their kit. Found by
comparing kits; the recipe, all taken from those boots:

| Where | Cloth (jeans) | Plain image (boots) | Ours |
|---|---|---|---|
| kit `_0xEAD733FC` | 9d9f88237296672e, the shared recipe | `..._c0_000_ab` | 120d713e5b4bc26b |
| kit `_0xD689B17F` | compound | `..._c0_000_nm` | f912ffb0fec5ccd3 |
| kit `_0x9D1000D8` | compound | `..._c0_000_m` (in no store; a list of two in metaped_textures_player) | 535e13f28ae835fe, his henley's |
| kit list `_0xB70A22C1` | 0x1A271DE4 | 0x1D543995 = b46fb7c500240862 (256 px, peds_loose) | the same |
| item look `_0xE13EBAF8` | set per item | 0 in every item seen | 0 |
| model parameter 0xDC50E20B | 0, 0 | 1, 1 (93 of 115 plain parts; a few have 0, 0) | 1, 1 |
| model's four textures | its own wrinkles and patterns | 5d7a3a87cc19967d four times (32-bit 5c74c225 at -8) | the same |


- **Image names are name64 of plain names**: `<piece without its ending>_c0_000_ab` (colour), `_nm`, `_m`.
- **The images replaced** are a baseball glove's, 2048 x 2048, both in ttdb_peds_3_3.ttpf, named by no kit and no .zkit
  (so nobody else should show them). A store's descriptor holds the size: width - 1 in bits 0-13, height - 1 in 14-27 of word 0.
- **The game's normal maps have green down (DirectX)**, glTF's up: the sign of dR/dy x dG/dx over the image is +0.35 to
  +0.58 in four of the game's, -0.14 to -0.43 in the model's (its eyes +0.71, already right).
- `atlas.py` (needs Pillow): all textures in one 2048 image, normals turned round, atlas.glb with moved coordinates. `build.py --textures <folder>`.
  `preview.py` draws a packed part with its packed image (docs/character-tests/textured1-preview.png).
- Model: Downloads/model_male.glb. Mod work/writer/mod_textured1. Checked: parts, kits and both images read back from the installed files;
  6,475 images in the store with the same names and sizes, 8 others compared equal.
- Undo: put work/eye_probe/previous_mod_character4.rpf back as mods/rpf/packs.rpf and remove mods/rpf/data.
- If he is still denim: look at what picks the images. If he is one flat or odd colour: the store's image isn't reaching the shader
  (the eye tests never saw a replaced image). If the colours are right and the light is odd: the normal or shine image.
- **Seen in game:** colours of face, skin, T-shirt and shorts are right, so replaced store images do show. Not judged yet: shine,
  far distance. Trainers right. Brown speckles on the T-shirt were Jason's chest hair: gone with the next fix.

### Jason's chest and arm hair showed through (mod_textured2, fixed and confirmed in game 2026-12-15)

- Cause: the NPC fix leaves shared items alone, and his outfit file names body hair that others wear too: 6EDD85EF (547 others)
  and B2024167 (13). The chest hair item he holds, 83675BCE, is his alone and was already hidden.
- Fix: the body hair layer 0xD23C8F39 is in the carrier's hide lists (as in those of the game's T-shirts and gloves), all
  256 regions. It took the boots' place (0xBF1F8F5F), since the shorter list holds six: boots he shares with others would now
  show over the character. He owns none; his outfit file names some (Chelsea, logger, tactical).
- Leg hair (C8C73DA0, shared as well) was gone before this, being on the legs' layer 0xE0622B84.
- Undo: work/eye_probe/previous_mod_textured1.rpf back as mods/rpf/packs.rpf (the image store is the same).

### One button (2026-12-15)

- `install.py` does the whole thing: atlas.py, build.py, vicerpf check and pack, readback, exchange. The importer's Install
  window runs it (electron/main.cjs) and shows the JSON lines it prints. About a minute.
- It owns two files, mods/rpf/packs.rpf and mods/rpf/data/ttdb/peds/ttdb_peds_3_3.ttpf, known by size and time in
  work/installer/installed.json. One earlier character is kept in work/installer/shelf. Unknown files there: it stops.
  mod_textured2 was recorded as "Model Male" with `install.py adopt`. `test_install.py` fails each move in turn.
- CHARACTERSWAP_WORK and CHARACTERSWAP_VODKA point it at other folders, for tests.
- vicerpf's names.txt is copied to work/meta: the one in %LOCALAPPDATA%\vicerpf was made from inside the Claude app, and
  programs started outside it don't see that folder.
- atlas.py now takes any glTF triangles: shared corners, no texture coordinates, second sets, texture transforms.
- build.py joins the bones that move least with the ones above them when a character uses more than 210.
- Seen in game: the user installed Shrek with the button, and he showed up, out of shape (next section).

### A skeleton of his own, so the character keeps its shape (confirmed in game 2026-12-15)

- **Problem:** the game poses everyone on Jason's joints, so build.py moves each vertex with its bones onto them. A model built
  differently is bent out of shape: Shrek's upper arms start 0.22 m from Jason's, his hips 0.29 m lower.
- **Where the joints are:** a person's definition in packs/base/data/metapeds.zmt names a fragment (`_0x93124EBD`, name64) of
  packs/base/models/metaped_fragments.rpf; its skeleton has 560 bones. Jason's is ambient_malebody, shared by 1,491 people.
- **Slot:** ambient_malebodyalien has the same bones and places and an identical physics file (metaped_fragments_bvh.rpf, same
  name), and one user. That one now gets ambient_malebody; Jason (AE2449EF) gets the freed one, rewritten. `skeleton.py`.
- **What is written:** each bone's place, in three tables that agree in the game's file to 7e-6: record +0x10, place matrix,
  inverse bind matrix. Turns stay. SKEL_ROOT and SKEL_Pelvis stay at Jason's height; their children take up the difference.
- **Three checksums** at skeleton +0x60, +0x64, +0x68: the first two are the same for skeletons that differ in lengths only (child
  and infant), the third isn't. How they are made is unknown (not CRC32, joaat or FNV of the tables tried). No file of packs.rpf,
  common.rpf or data.rpf up to 20 MB, nor the rigs and walking clips tried, nor the executable, holds the third. It gets a
  value of its own.
- Bones the skeleton lacks (339 of the importer's; clothes bring them) give their weights to the nearest one above.
- Use: `install.py install ... --own-skeleton`, or the box in the Install window. " (own proportions)" is added to the name, so
  the other fit of the same model stays on the shelf. Ticked by default in the window since it was seen in game; install.py itself needs the option.
- Checked: skeleton, shared skeleton, people list, parts and images read back from the packed files; Shrek and Model Male posed on
  the packed skeleton (docs/character-tests/own-skeleton-preview.png; the poses there are made up, not the game's).
- **Seen in game:** the user's Shrek "looks right". So a replaced fragment loads, the third checksum's value doesn't matter, and
  the animations don't bring Jason's bone places along. Not reported one by one: arms and shoulders; feet on the ground, walking and on stairs; hands on weapons and
  steering wheels; falling over (the physics body is still Jason's size). If limbs snap back to Jason's lengths, the animations carry
  bone places of their own. Undo: the window's "Bring back" button.
- Side effect: while this is in, whatever Jason himself wears would be drawn on the character's proportions too.

Also: installing a character again under its name no longer pushes the one on the shelf out. The importer now knows Source's `Bip01_Head1`.

### Big models flattened from a distance (2026-12-15, fixed in the files, not yet seen in game)

- **Seen:** a 9.15 m robot turns into a flat jumble when the camera is far away, and is whole when it is close.
- **Cause:** a drawable's extension (+0xB0) points (+0x40) at one tilted box per geometry, 0x50 bytes: min xyz, max xyz (w 0),
  then three unit axes as rows; corners are the min / max of axis . vertex. Geometry count: u16 at extension +0x48 and +0x4C.
  From about 15 m on the game draws the meshlet levels squeezed into that box, and ours still had the jeans' own, about 1 m.
- **Checked:** the rule holds for all 1,698 geometries of the 348 drawables in metapeds_player.rpf.
- **Fix:** `writer.tilted_boxes` writes them from the mesh, `check_part` refuses a part that sticks out. Also written now: the bone
  count at model +0x30 (kept the jeans'), and the distances between levels grow with the model's height (1x to 8x).
- A character installed before this keeps the fault, the one on the shelf too: install it again.

### Collision that fits the model (2026-12-15, `solid_body.py`, not yet seen in game)

Two bodies. Field names are joaat with the capitals kept.
- **Walking capsule:** `data.rpf/data/pedbounds.zmt`, 108 shapes, named by a person's `_0xD6ECDA08` (PedCapsuleName). Jason's is
  0x0B57B5CA, shared by 1,498 people, so the unused 0xF0542A15 is rewritten and Jason pointed at it. Radii follow the chest's width
  (at most 1.4x his scale), heights are scaled about the ground, mass by the cube of the height (5 to 2000 kg).
- **Hit shapes** (bullets, cars, ragdoll): inside the skeleton fragment; 21 groups, 28 capsules and boxes, each sized and placed from
  the skin of its bones. SKEL_Pelvis stays at Jason's height, so its shape is placed between the thighs instead.
- Needs the own-proportions skeleton. `install.py --body`, or the box in the Install window. It rebuilds `data.rpf` (0.48 GB) as well.
- **Checked:** 9.31 m, 1.83 m and 0.12 m Shrek and the 9.15 m robot: hit shapes hold 93 to 97% of the mesh; the game's own file comes
  out the same when nothing changes, but for 9 sums of inertia (0.5 to 5%). Packed and read back through the app into a stand-in folder.
- A giant no longer fits through doors, and one 9 m tall has a 1.6 m radius.

### The camera settings in data.rpf (2026-12-15, read only)

`data.rpf/data/camera/cam_*.rpf`: 360 files of numbered properties (`_0xE4D02AA8` number, `_0x002B79A4` value). Worked out from the values:
74 distance (least, most, start), 76 turn limits, 83 tilt limits, 42 lens, 97 / 101 / 114 probably offsets sideways / forward / up. So the
game's own camera could be moved back by scaling 74, without a script camera. Not known: which entries are Jason's normal camera.

### The camera was far too far off with the fitted body (2026-12-15, fix installed, not yet seen in game)

- **Seen:** the 9.15 m robot keeps its shape from afar now (first in-game sight of the tilted box fix), but the camera was 70 to 90 m away.
- **Likely cause:** worked out from the screenshot, the game's own camera was about 15 m off; Jason's is 1.2 to 4.5 m (property 74). So
  the game seems to back off by itself for a bigger walking capsule, and follow.cpp multiplied that by 5 again. Not measured directly.
- **Fix** (`framing.h`): the distance is capped at 1.9 heights, counting what the game did. Once its camera is far enough off by itself
  (he stands about still, 1.5 s) the plugin uses the game's camera as it is, with no script camera. ViceHook.log says which, in metres.
- Settings has "Camera distance" (50 to 200%, ini `[menu] camera_distance`).
