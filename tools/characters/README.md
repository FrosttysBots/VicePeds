# New characters: mods\Custom Characters

Drop a `.character` file into `VODKA\mods\Custom Characters` and the next start of the game has that person in it, with a
model, skeleton, outfit and images of their own. Nobody is replaced. Take the file out and they are gone.

| Part | What it does |
| --- | --- |
| `make.py` | Makes a `.character` file from the importer's `.glb` (the **Save as new character** button), or from the character installed in Jason's place (`--installed`, `--shelf`). Builds with `tools/zdd/build.py`, as Install does, then gives everything names made from the character's id. Puts the loader in VODKA's mods folder when it is missing or older. |
| `loader/` | `CustomCharacters.exe` (Rust). Merges the folder's files into `mods\rpf\common.rpf` and `mods\rpf\data\ttdb\ui\platform.ttpf`. `load` does that; `check` only reads files and says if they are good. |
| `loader/CustomCharacters.cpp` | `mods\CustomCharacters.dll`. VODKA loads the .dll mods by name before the game, so this runs the loader before `vicerpf_mods.dll` lists `mods\rpf`. |
| `outfit.py`, `store.py`, `hashes.py` | Parts of `make.py`: the outfit file, the image store, and the game's hashes of names. |

Times: 2 characters 0.3 s, 26 characters 0.8 s, nothing changed 0.02 s.

What the loader guards against: damaged, cut or foreign files and two files with the same id are skipped with a reason
(`loader\log.txt`, and the F3 menu). Another mod's `common.rpf` is kept in `loader\base`, built on, and put back when there are
no characters. If anything fails, its files are taken out and the game starts without characters. `loader\off.txt` (the
menu's switch) turns it off.

Limits: 500 characters. The male skeleton only. They walk with the body of the man they are copied from
(`cs_lance_the_dancer`), so a giant still fits through his gaps. `common.rpf` grows by about 2 to 4 MB a character.

Build: `tools\build.ps1` does it all. By hand: `cargo build --release` in `loader/` (it uses `external/vicerpf-carve`, vicerpf with
`patches/vicerpf-carve.patch`), and the CMake target `CustomCharacters`.
