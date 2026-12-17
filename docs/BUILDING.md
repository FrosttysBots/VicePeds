# Building from source

You need **git**, **Visual Studio 2022** with *Desktop development with C++*, **Rust** ([rustup.rs](https://rustup.rs)),
**Node.js 22 or newer**, and **Python 3.10 or newer** with Pillow. Then, in the project's folder:

```powershell
powershell -ExecutionPolicy Bypass -File tools\build.ps1
```

It downloads ViceHook's SDK and vicerpf (at the exact versions this was made with), applies the changes in `patches/`, builds
everything and runs the tests. Nothing is copied into the game.

| You get | In |
| --- | --- |
| `VicePeds.asi`, `CustomCharacters.dll` | `build\Release` |
| `vicerpf_mods.dll` | `build\modloader\Release` |
| `CustomCharacters.exe` | `tools\characters\loader\target\release` |
| the importer | `VicePeds Importer\VicePeds Importer.exe` |
| the release .zip files, with `-Package` | `release` |

To work on the importer alone: `npm ci`, then `npm start` in `importer/`. npm asks before it runs esbuild's and Electron's
install scripts; both are needed.

## What is where

| Folder | What |
| --- | --- |
| `plugin/` | the F3 menu: a [ViceHook](https://github.com/0x000NULL/vicehook) plugin in C++. [docs/MOD.md](MOD.md) |
| `importer/` | the desktop app: Electron and three.js. [importer/README.md](../importer/README.md) |
| `tools/zdd/` | turns a fitted character into the game's model files, and installs it. [NOTES.md](../tools/zdd/NOTES.md) is the research log |
| `tools/characters/` | makes `.character` files, and the loader that puts them in the game. [README](../tools/characters/README.md) |
| `tools/blender/` | scripts that run inside Blender: open a `.blend`, get lost colours back |
| `tools/menu-art/` | draws the menu's pictures |
| `tools/data/` | lists of the game's file and clothing names |
| `patches/` | our changes to vicerpf. `vicerpf.patch`: replaced models may change size. `vicerpf-carve.patch`: the same, and it can make new archives |
| `tests/` | the mod's tests. They run its menu in a pretend game, so the real one isn't needed |

`sh tests/menushot.sh <name> 1920 1080 "style=window;color=teal"` (Git Bash) makes pictures of the menu without the game.
