// Every way the importer can save a fitted model. An exporter is
//   { id, label, filterName, extension, async export(fitted) -> Uint8Array }
// where fitted is what fit() returned (fitted.root holds the game skeleton and skinned meshes, in rest pose).
import { glb } from "./glb.js";

export const EXPORTERS = [glb];
