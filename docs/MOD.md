# The mod: every menu item, and how it works

The short version is in the [README](../README.md). This page has all of it.

The main page shows who you are now. It has these items:

- **Back to my own character**: returns to the character you had before the first swap.
- **Save to My list**: saves the current model to `VicePeds.ini`.
- **Surprise me**: swaps you into a random character (Story characters are left out, since some of them don't work).
- **Recent**: the last 15 characters you swapped into, newest first (`[recent]` in the ini).
- **My list**: your saved characters. You can also type model names under `[my_list]` in the ini, one per line.
- **Custom Characters**: the new people the game loaded from `mods\Custom Characters` (`.character` files, made with the
  importer's **Save as new character**). Picking one opens their page: **Play as** makes you them (with the
  camera adjustment and Match my size set to their height), **Put in front of me** has them stand there, and
  **Remove the ones I put here** takes those away. The list also shows files that were left out and why, files that need a restart, a switch for loading them at the next
  start, and `.glb` files, which the importer still has to save as a character. How it works: [tools/characters](../tools/characters/README.md).
- **Leads, Story characters, Gangs, Service men/women, Ambient men/women**: all 1,032 spawnable characters from
  ViceHook's spawn list, plus 354 cutscene characters in Story characters.
- **Preview**: a box beside the list shows the highlighted character, facing you, before you pick it; Left / Right
  (or the d-pad) turn it. A giant stands further off, so all of him fits. On character pages the view switches to a sky studio: the plugin's own camera 250 m above
  you, looking away from the sun, with a soft light on the character, so nothing stands in front of it; leaving the
  page brings the game camera back. If the game won't make that camera, the preview stands in the world instead,
  as described next. ViceHook
  can only draw 2D, so the character is a real one spawned in the world behind the box: frozen, unhurt, not solid,
  and removed when you move on or close the menu. You are hidden while it shows so you don't stand in front of
  it. It spawns once the selection rests for a quarter second, so scrolling spawns nothing. A character the game
  won't spawn shows "The game refused this one", so you know before you pick it. The background is the game world,
  and indoors the character can end up inside a wall.
- **Settings**:
  - **Menu style**: **Fullscreen** (the default) has the list on a dark panel at the left, and beside it the highlighted character,
    or Ocean Drive at dusk. Their name stands large under them. **Window** is the same menu smaller, with a preview box beside
    the list, placed by Menu location.
  - **Menu location** (window style only): top, middle or bottom, each left, center or right. **Reset location** goes back to top left.
  - **Color**: 13 themes, each a gradient of two colours. The first four have a Vice City look: **Vice Nights**
    (hot pink to cyan, the default), **Ocean Drive Sunset**, **Miami Teal** and **Palm Purple**. **Reset color** goes
    back to Vice Nights. A theme you picked before keeps working.
  - **Animations**: the selection glides, long lists scroll smoothly and pages slide in. The overlay is painted again only while
    something moves. Off, every change is instant (`animate` in the ini's `[menu]`).
  - **Close after picking** (on by default, `close_on_pick` in the ini's `[menu]`): becoming someone (any character,
    Surprise me, Play as, Back to my own character) closes the menu. Put in front of me leaves it open.
  - **Search characters** (the main page's first row, or start typing on any page): letters, digits and space type into
    it; Backspace takes one off and Esc empties it, then goes back. It searches every character once (labels and model
    names), custom ones included. Each typed word has to match a word as a whole, its start or inside it; failing that a
    near word counts, with up to 1 letter wrong in words of 3-4 letters, 2 in 5-7 and 3 in longer ones (wrong, missing,
    extra or two swapped), shown under "Did you mean". `plugin/src/search.cpp`, tested on every name by `tests/searchtest.cpp`.
  - **Use the mouse** (on by default, `mouse` in the ini's `[menu]`): point at a row to pick it, click to select, right click
    to go back, the wheel scrolls the list and the scroll bar can be dragged. While the game hides its pointer (VODKA's mouse
    look), the menu draws its own and the camera stays still; with the pointer unlocked (F6 in VODKA) the real one is used.
    While the menu is open, clicks and the wheel don't reach the game. ViceHook gives plugins no mouse, so
    `plugin/src/mouse.cpp` reads it with a low-level mouse hook that runs only while the menu is open and the game is in front.
  - **Message when you load in**: the notice at the top of the screen with the mod's name and the key that opens the
    menu. It shows for 9 seconds each time you load into the game (`welcome` in the ini's `[menu]`).
  - **Keybinds**: every menu key with its current key and **Change**. Pick one, then press the new key; Esc
    cancels. A key another action already uses is refused and the row waits for another, as are Esc, Insert
    (ViceHook reloads plugins), `` ` `` (ViceHook's console), Shift, Ctrl, Alt, the Windows keys and the lock keys.
    **Reset keybinds** puts all the default keys back. If you move Open menu to F1 to F12, the plugin tells you
    which other mod also uses that key.

  - **Fit the camera to my size** (experimental, off by default). For an imported Jason
    replacement, enable this in F3 → Settings and close the menu. The camera scales the third-person
    view around the character's feet using 1.83 m as the reference. At 8.35 m the original offsets
    multiply by 4.56. The option persists as `custom_camera` in the ini's `[menu]` section.
    The importer writes `mods/VicePeds.camera` on install, swap or restore. Own proportions uses
    the fitted GLB height. A fit reskinned to Jason uses the high-detail mesh bounds. The plugin
    checks the archive size and timestamp on load and leaves the normal view alone without a match.
    Test outdoors on foot first. The scripted view relies on the gameplay camera continuing to update
    and has no separate wall collision check for the extra distance. Opening the menu releases it.
    If the game camera stops following while walking, the plugin can suspend adjustment until toggled.
  - **Character preview**: turns the preview box on or off.
  - **Hide me during preview**: for the in-world preview only (when there is no studio): On hides you while a
    preview is up; Off keeps you visible, in front of it at times.

  Changes apply at once and are saved in `VicePeds.ini`.

You must be on foot and alive to swap. Dying while swapped respawns you as the same model. If you also use ViceMenu,
go back to your own character there before swapping here: two swap tools tracking your own character at once would
lose it, so this plugin refuses while ViceMenu's Change model is in use. A save load or mission that gives you
a new ped ends the swap and puts your own character back.

## How it works

`SET_PLAYER_MODEL` does nothing in game build 1.0.2.1. The plugin does what the game's own lead switch does instead
(ViceHook `docs/research/player-model.md`):

1. Hide and freeze the current character ("park" it).
2. Spawn a ped of the chosen model at the same spot (`spawnPed`).
3. Move the player into it: `CHANGE_PLAYER_PED(GET_PLAYER_INDEX(), ped, FALSE, TRUE, FALSE)`
   (native `0x0AB768C90340657C`).

Your own character stays parked until you go back. The swap state is kept in an environment variable, so it survives
a plugin reload (Insert).

Model keys are the low 64 bits of MurmurHash3 x64_128 (seed 0) of the lowercase model name. `plugin/src/modelkey.h`
computes them, and `tests/keytest.cpp` checks the result against all 1,032 keys in the spawn list.

## Model writer

`tools/zdd/build.py` writes a fitted character (the importer's `.glb`) as the game's own model files, in a mod folder that
`vicerpf mod pack` turns into archives. `tools/zdd/install.py` runs all of it, checks the result and puts it in place; the importer's
Install button starts that. How each format was worked out is in [tools/zdd/NOTES.md](../tools/zdd/NOTES.md). It needs the patched
vicerpf in `external/vicerpf`, which takes parts whose size changes.

**Outfit probe.** GTA VI dresses the player from his inventory, so which kits (clothes, body skin, teeth) Jason
wears is only known in game. **Settings → Outfit probe** asks the game, for each of the 19,828 kits of
`character_kits_streamed.zmt`, how many the current character holds (the plain inventory native ViceHook reads the
cash balance with; nothing is changed) and writes them to `mods\VicePeds-probe.txt`. It runs as its own script.
`tools/gen_kitids.py` makes the kit list (`plugin/src/kitids.h`).
What it writes, what was checked and what is still open (the shared skin and clothes pieces, textures) is in
`tools/zdd/NOTES.md`.

**Any pants carry the character.** With `--into jeans`, the builder also edits the game's kit list so that every men's trousers and shorts wardrobe item draws Jason's carrier jeans (`tools/zdd/wardrobe.py`, 613 items). Whatever pants he puts on, he shows the custom character, so nobody has to equip the jeans. It also gives them all the look (colour and pattern) of Jason's own jeans, since each item otherwise paints its own look over the carrier. Turn it off with `--no-all-pants`.

## Character names

The menu shows readable names ("Jason", "Hipster Tourist (Swimwear)", "Polilla Negra Leader") instead of model names.
The model name of the selected character is shown at the bottom of the menu. `tools/pedlabels.py` makes the names:
it splits each model name into words and reorders them, and hand-written names in `PART_LABELS` and `LABELS` override
it. Characters that would share a name get age, wealth, build or area added, then a number. To change a name, edit
`tools/pedlabels.py`, run `python tools/pedlabels.py` to review every name, then `python tools/gen_peds.py` and
rebuild.

The Story characters group also has 354 cutscene (`cs_`) characters, typed from SixNG's character list into
`tools/cutscene_peds.tsv` with their labels.

> **Some cutscene characters don't work.** They were added in bulk, and there wasn't time to test each one in game.
> A character that doesn't work is either refused by the game ("The game refused …", and you stay as you are) or
> spawns looking wrong, for example with parts missing. Save before trying them. The menu says the same at the top
> of the Story characters page.

To add more, put `model_name<TAB>Label` lines in that file and run `python tools/gen_peds.py`.

Two-letter codes such as VD, PG or KL are the game's area codes from the model names. Their real area names aren't
known yet.

## The menu's look

`plugin/src/style.cpp` draws with what ViceHook offers: rectangles, text and pictures. The pictures (the dusk scene, the rounded
selection in each color, switches, keys) are made by `tools/menu-art/make.cjs` into `plugin/art` and built into the plugin, which puts
them in `mods\VicePeds` when it starts. If one is missing, the menu uses plain rectangles. To make them again, for example after
changing a theme's colors in `main.cpp`: `cd importer; node_modules/.bin/electron ../tools/menu-art/make.cjs`, then build.

To see the menu without the game: `sh tests/menushot.sh look 1920 1080 "color=teal"` puts pictures of its pages in `build/shot/look`,
painted by ViceHook's own overlay code.
