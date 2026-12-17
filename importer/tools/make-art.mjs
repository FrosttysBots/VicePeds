// Draws the importer's scenery into art/: the sunset sky and the palms that stand in front of it. node tools/make-art.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "art");
let seed = 7;
const rnd = (a, b) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
const n = (v) => +v.toFixed(1);

// A palm leaf from (0, 0): a rib that rises and droops, with thin leaflets hanging from both sides.
function frond(angle, length, droop) {
  // It leaves the crown along ANGLE and arches over to its own side, so even the steep ones hang.
  const side = Math.cos(angle) < 0 ? -1 : 1, c = Math.abs(Math.cos(angle)), s = Math.sin(angle);
  const ex = side * (c * 0.78 + 0.2) * length, ey = -s * length * 0.62 + droop;
  const cx = side * (c * 0.5 + 0.06) * length, cy = -s * length * 0.8 - length * 0.1;
  const at = (t) => [2 * t * (1 - t) * cx + t * t * ex, 2 * t * (1 - t) * cy + t * t * ey];
  const dir = (t) => {
    const x = 2 * (1 - 2 * t) * cx + 2 * t * ex, y = 2 * (1 - 2 * t) * cy + 2 * t * ey, l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  let d = "";
  const N = 30;
  for (let i = 2; i <= N; i++) {
    const t = i / N, [x, y] = at(t), [dx, dy] = dir(t);
    const long = length * 0.34 * Math.sin(Math.PI * Math.min(0.97, 0.16 + t * 0.8)) * rnd(0.82, 1.08);
    for (const side of [-1, 1]) {
      // Leaflets lean forwards along the rib and are pulled down by their weight.
      let lx = dx * 0.62 - dy * side * 0.7, ly = dy * 0.62 + dx * side * 0.7 + 0.5;
      const l = Math.hypot(lx, ly);
      lx /= l, ly /= l;
      const w = length * 0.013;
      d += `M${n(x - dx * w)} ${n(y - dy * w)}Q${n(x + lx * long * 0.5 + dx * w)} ${n(y + ly * long * 0.42)} ${n(x + lx * long)} ${n(y + ly * long)}Q${n(x + lx * long * 0.45 + dx * w * 2.4)} ${n(y + ly * long * 0.36)} ${n(x + dx * w)} ${n(y + dy * w)}Z`;
    }
  }
  const [mx, my] = [cx, cy], r = length * 0.011;
  return d + `M0 ${n(-r)}Q${n(mx)} ${n(my - r)} ${n(ex)} ${n(ey)}Q${n(mx)} ${n(my + r)} 0 ${n(r)}Z`;
}

// A palm with its foot at (x, y): a slim trunk that leans, and a crown of leaves.
function palm(x, y, height, lean, size) {
  const tx = x + lean, ty = y - height, w = size * 0.05;
  const bx = x + lean * 0.12, by = y - height * 0.55;
  let d = `M${n(x - w * 1.5)} ${n(y)}Q${n(bx - w)} ${n(by)} ${n(tx - w * 0.62)} ${n(ty)}L${n(tx + w * 0.62)} ${n(ty)}Q${n(bx + w)} ${n(by)} ${n(x + w * 1.5)} ${n(y)}Z`;
  const leaves = [];
  for (const a of [-34, -10, 12, 34, 54, 72, 86, 97, 111, 128, 147, 168, 190, 213]) {
    const flat = Math.abs(Math.cos((a * Math.PI) / 180));
    leaves.push(frond(((a + rnd(-5, 5)) * Math.PI) / 180, size * rnd(0.86, 1.06), size * (0.2 + 0.26 * flat)));
  }
  return `<path d="${d}"/><g transform="translate(${n(tx)} ${n(ty)})"><path d="${leaves.join("")}"/><circle r="${n(size * 0.06)}"/></g>`;
}

const svg = (w, h, body, more = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${more}>${body}</svg>\n`;

// Low stepped hotels along the water, as on Ocean Drive.
function hotel(x, w, h) {
  const y = 640, s = w * 0.16;
  return `<path d="M${x} ${y}v${-h * 0.72}h${s}v${-h * 0.16}h${s}v${-h * 0.12}h${w - 4 * s}v${h * 0.12}h${s}v${h * 0.16}h${s}V${y}z"/>`;
}
const cuts = [[628, 7], [600, 6], [575, 5]]; // three stripes through the sun
const sky = svg(1200, 1000, `<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2140"/><stop offset=".3" stop-color="#5b3a66"/><stop offset=".62" stop-color="#c0637c"/><stop offset=".86" stop-color="#ef957f"/><stop offset="1" stop-color="#ffc195"/></linearGradient>
<linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3b3"/><stop offset="1" stop-color="#ff9f96"/></linearGradient>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a4564"/><stop offset=".35" stop-color="#3c2744"/><stop offset="1" stop-color="#1b1526"/></linearGradient>
<mask id="cut"><rect width="1200" height="640" fill="#fff"/>${cuts.map(([y, h]) => `<rect y="${y - h}" width="1200" height="${h}" fill="#000"/>`).join("")}</mask></defs>
<rect width="1200" height="640" fill="url(#sky)"/>
<circle cx="600" cy="540" r="150" fill="url(#sun)" mask="url(#cut)"/>
<g fill="#8d4a68" opacity=".75">${hotel(60, 84, 40)}${hotel(150, 60, 62)}${hotel(216, 96, 34)}${hotel(318, 52, 50)}${hotel(846, 70, 44)}${hotel(922, 54, 66)}${hotel(982, 100, 36)}${hotel(1088, 64, 54)}</g>
<rect y="640" width="1200" height="360" fill="url(#sea)"/>
<g fill="#ffb79a">${[[656, 250, 3, 0.5], [672, 190, 3, 0.36], [692, 230, 3, 0.24], [718, 150, 3, 0.15], [750, 180, 3, 0.08]].map(([y, w, h, o]) => `<rect x="${600 - w / 2}" y="${y}" width="${w}" height="${h}" rx="1.5" opacity="${o}"/>`).join("")}</g>`,
  'preserveAspectRatio="xMidYMid slice"');

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "sky.svg"), sky);
fs.writeFileSync(path.join(out, "palms-left.svg"), svg(420, 900, `<g fill="#1d1529">${palm(96, 905, 640, 62, 190)}${palm(20, 905, 420, -8, 150)}</g>`, 'preserveAspectRatio="xMinYMax meet"'));
fs.writeFileSync(path.join(out, "palms-right.svg"), svg(420, 900, `<g fill="#1d1529">${palm(345, 905, 500, -70, 175)}</g>`, 'preserveAspectRatio="xMaxYMax meet"'));
for (const f of fs.readdirSync(out)) console.log(f, fs.statSync(path.join(out, f)).size);
