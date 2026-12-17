// glTF binary: the fitted model on the GTA VI skeleton, with the game's bone names, rest pose and hierarchy.
// tools/zdd (install.py, build.py) reads it and writes the game's own model files.
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

// GLTFExporter turns pictures that count from the bottom the right way up, but not ones held as plain pixels (.tga and
// .tiff files): they would come out upside down. Lends those a canvas; returns what takes it back.
function uprightPixels(root) {
  const lent = new Map();
  root.traverse((o) => {
    for (const m of [].concat(o.material || []))
      for (const t of Object.values(m)) {
        const image = t?.isTexture && t.flipY && !lent.has(t) && t.image;
        if (!image?.data || image.data.length !== image.width * image.height * 4) continue;
        const c = document.createElement("canvas");
        c.width = image.width;
        c.height = image.height;
        c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
        lent.set(t, image);
        t.image = c;
      }
  });
  return () => lent.forEach((image, t) => (t.image = image));
}

export const glb = {
  id: "glb",
  label: "glTF binary on the GTA VI skeleton (.glb)",
  filterName: "glTF binary",
  extension: "glb",
  async export(fitted) {
    const back = uprightPixels(fitted.root);
    try {
      return new Uint8Array(await new GLTFExporter().parseAsync(fitted.root, { binary: true, onlyVisible: false }));
    } finally {
      back();
    }
  },
};
