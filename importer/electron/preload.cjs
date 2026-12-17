// What the page may ask of the Electron shell: a dropped file's path, the textures beside a model, saving, and
// putting the character into the game.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("csHost", {
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || "";
    } catch {
      return "";
    }
  },
  listResources: (modelPath) => ipcRenderer.invoke("list-resources", modelPath),
  // Putting the character into the game (tools/zdd/install.py). ACTION: status, install, normal or swap,
  // or character: save it as a new person for the game (tools/characters/make.py).
  game: (action, name, bytes, options) => ipcRenderer.invoke("game", { ...options, action, name, bytes }),
  // Getting back colours that were lost on export, from the .blend file (tools/blender/fix_textures.py).
  fixTextures: (job) => ipcRenderer.invoke("fix-textures", job),
  // A .blend file read by Blender, as a .glb (tools/blender/open_blend.py).
  openBlend: (from) => ipcRenderer.invoke("open-blend", from),
  onFixStep: (f) => ipcRenderer.on("fix-step", (_e, text) => f(text)),
  // The game's animations: the list of clip dictionaries, and one of them as it is in the archive.
  animations: () => ipcRenderer.invoke("animations"),
  animation: (path) => ipcRenderer.invoke("animation", path),
  // The settings the app keeps itself (settings.cjs). Every ACTION, and none, answers with how they are now.
  settings: (action, value) => ipcRenderer.invoke("settings", { action, value }),
  onGameStep: (f) => ipcRenderer.on("game-step", (_e, step) => f(step)),
  saveFile: (name, bytes, filterName, extension) => ipcRenderer.invoke("save-file", { name, bytes, filterName, extension }),
});
