// Draws the pictures of the in-game menu into plugin/art/ (built into VicePeds.asi, see plugin/src/art.rc), and the
// letter widths of its font into plugin/src/widths.h. The theme colors are read from plugin/src/main.cpp.
//   cd importer; node_modules\.bin\electron ..\tools\menu-art\make.cjs
const { app, BrowserWindow } = require("electron");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", ".."), out = path.join(root, "plugin", "art");
const main = fs.readFileSync(path.join(root, "plugin", "src", "main.cpp"), "utf8");
const themes = [...main.matchAll(/\{L"(\w+)", "[^"]+", 0x(\w{6})FF, 0x(\w{6})FF, 0x(\w{6})FF, 0x(\w{6})FF\}/g)].map((m) => ({ id: m[1], bar: "#" + m[2], bar2: "#" + m[3], a: "#" + m[4], b: "#" + m[5] }));
const svg = (n) => "data:image/svg+xml;base64," + fs.readFileSync(path.join(root, "importer", "art", n)).toString("base64");

async function draw({ themes, palmL, palmR, mark }) {
  const K = 1.5 * 1080; // pixels per screen height: sharp up to 1620p
  const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
  const [pl, pr, mk] = await Promise.all([palmL, palmR, mark].map(load));
  const files = {}, canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.round(w); c.height = Math.round(h); return [c, c.getContext("2d"), c.width, c.height]; };
  const png = (n, c) => (files[n + ".png"] = c.toDataURL("image/png").split(",")[1]);
  const line = (g, x0, y0, x1, y1, stops) => { const l = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([t, c]) => l.addColorStop(t, c)); return l; };
  const glow = (g, x, y, r, stops) => { const l = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([t, c]) => l.addColorStop(t, c)); g.fillStyle = l; };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mix = (a, b, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");

  { // The scene behind the menu: dusk over Ocean Drive. The list covers its left third, so the sun sits right of the middle.
    const [c, g, W, H] = canvas(1920, 1080), hz = 690, sx = 1290;
    g.fillStyle = line(g, 0, 0, 0, hz, [[0, "#171029"], [.28, "#33204a"], [.55, "#7a3b64"], [.78, "#cf6674"], [.92, "#f49a7c"], [1, "#ffc593"]]); g.fillRect(0, 0, W, hz);
    glow(g, sx, hz - 110, 900, [[0, "rgba(255,190,140,.55)"], [.35, "rgba(255,130,130,.22)"], [1, "rgba(255,120,140,0)"]]); g.fillRect(0, 0, W, hz);
    // long thin clouds, lit from below
    g.filter = "blur(5px)";
    for (let i = 0; i < 30; i++) { const y = 130 + rnd() * 440, w = 180 + rnd() * 620, x = rnd() * W - 100, h = 3 + rnd() * 11; g.fillStyle = `rgba(${y > 380 ? "255,176,150" : "196,112,150"},${(.05 + rnd() * .13).toFixed(3)})`; g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, 7); g.fill(); }
    g.filter = "none";
    { const [s, q] = canvas(480, 480); q.fillStyle = line(q, 0, 40, 0, 440, [[0, "#fff0c9"], [.5, "#ffc79a"], [1, "#ff8f93"]]); q.beginPath(); q.arc(240, 240, 200, 0, 7); q.fill(); q.globalCompositeOperation = "destination-out"; [[262, 4], [294, 6], [328, 9], [364, 12]].forEach(([y, h]) => q.fillRect(0, y, 480, h)); g.drawImage(s, sx - 240, hz - 350); }
    // the skyline: far towers, then the low hotels along the water
    const block = (x, w, h, color, steps) => { g.fillStyle = color; for (let i = 0; i < steps; i++) g.fillRect(Math.round(x + (w * i) / steps / 2.6), Math.round(hz - h * (.74 + (.26 * (i + 1)) / steps)), Math.round(w - (w * i) / steps / 1.3), Math.ceil(h)); };
    g.save(); g.beginPath(); g.rect(0, 0, W, hz); g.clip();
    for (let x = 560; x < W; x += 34 + rnd() * 74) { const near = Math.abs(x - sx) / 700; if (near < .2) continue; block(x, 22 + rnd() * 34, 26 + rnd() * 120 * Math.min(1, near), "#a9566f", 1 + (rnd() * 3 | 0)); }
    for (let x = 600; x < W; x += 60 + rnd() * 70) { if (Math.abs(x + 30 - sx) < 150) continue; const w = 54 + rnd() * 60, h = 24 + rnd() * 40; block(x, w, h, "#6b3657", 3); g.fillStyle = "rgba(255,214,160,.75)"; for (let k = 0; k < 7; k++) if (rnd() > .4) g.fillRect(Math.round(x + 8 + rnd() * (w - 16)), Math.round(hz - 6 - rnd() * h * .55), 2, 3); }
    g.restore();
    // palms on the shore, small and soft, the left ones leaning the other way
    const shore = (x, h, left) => { const w = h * 420 / 900; g.save(); g.translate(x, hz + 2 - h); if (left) g.scale(-1, 1); g.globalAlpha = .9; g.drawImage(pr, -w / 2, 0, w, h); g.restore(); };
    shore(830, 330, true); shore(905, 235, true); shore(1700, 250); shore(1620, 175);
    // the sea and the sun's path on it
    g.fillStyle = line(g, 0, hz, 0, H, [[0, "#8a4a67"], [.14, "#5a3454"], [.5, "#2a1c38"], [1, "#130d1c"]]); g.fillRect(0, hz, W, H - hz);
    g.fillStyle = "rgba(255,214,176,.8)"; g.fillRect(0, hz, W, 1.5);
    for (let i = 0; i < 330; i++) { const t = Math.pow(rnd(), 1.6), y = hz + 4 + t * 330, spread = 60 + t * 250, x = sx + (rnd() + rnd() - 1) * spread, w = (10 + rnd() * 60) * (.5 + t); g.fillStyle = `rgba(255,${190 - t * 60 | 0},${150 - t * 10 | 0},${((1 - t) * (.12 + rnd() * .5)).toFixed(3)})`; g.fillRect(x - w / 2, y, w, 1 + t * 2.4); }
    for (let i = 0; i < 260; i++) { const t = rnd(), w = 20 + rnd() * 90; g.fillStyle = `rgba(255,170,170,${(.02 + rnd() * .05).toFixed(3)})`; g.fillRect(rnd() * W, hz + 6 + t * 370, w, 1); }
    // quiet edges, so white text reads anywhere on it
    g.fillStyle = line(g, 0, H * .62, 0, H, [[0, "rgba(16,10,24,0)"], [1, "rgba(16,10,24,.86)"]]); g.fillRect(0, H * .62, W, H * .38);
    g.fillStyle = line(g, 0, 0, 0, 240, [[0, "rgba(16,10,24,.55)"], [1, "rgba(16,10,24,0)"]]); g.fillRect(0, 0, W, 240);
    const d = g.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) { const e = (rnd() - .5) * 7; d.data[i] += e; d.data[i + 1] += e; d.data[i + 2] += e; } g.putImageData(d, 0, 0); // grain: no bands
    files["scene.jpg"] = c.toDataURL("image/jpeg", .9).split(",")[1];
  }
  { // The palm in front: it slides a little as pages open.
    const [c, g, W, H] = canvas(560, 1200); g.drawImage(pr, 0, 0, 560, 1200); g.globalCompositeOperation = "source-in"; g.fillStyle = line(g, 0, 0, 0, H, [[0, "#1b1226"], [1, "#0d0814"]]); g.fillRect(0, 0, W, H); png("palm", c);
  }
  { // Darkness at the stage's foot and left edge, over the preview
    const [c, g, W, H] = canvas(640, 560), d = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const b = Math.max(0, (y / H - .62) / .36), l = Math.max(0, 1 - x / W / .16), t = Math.max(0, 1 - y / H / .12); const a = 1 - (1 - .88 * b * b * (3 - 2 * b)) * (1 - .45 * l * l) * (1 - .25 * t); const i = (y * W + x) * 4; d.data[i] = 14; d.data[i + 1] = 9; d.data[i + 2] = 21; d.data[i + 3] = a * 255 + rnd() - .5; }
    g.putImageData(d, 0, 0); png("shade", c);
  }
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const PW = .596 * K, PH = .0378 * K;
  for (const t of themes) {
    { const [c, g, W, H] = canvas(PW, PH); g.fillStyle = line(g, 0, 0, W, 0, [[0, t.a], [1, mix(t.a, t.b, .55)]]); rr(g, 0, 0, W, H, H * .24); g.fill(); g.fillStyle = line(g, 0, 0, 0, H, [[0, "rgba(255,255,255,.22)"], [.5, "rgba(255,255,255,0)"]]); g.fill(); png("pill-" + t.id, c); }
    { const [c, g, W, H] = canvas(.040 * K, .0225 * K); g.fillStyle = line(g, 0, 0, W, 0, [[0, t.bar], [1, t.bar2]]); rr(g, 0, 0, W, H, H / 2); g.fill(); png("dot-" + t.id, c); g.fillStyle = "#fff"; g.beginPath(); g.arc(W - H / 2, H / 2, H * .36, 0, 7); g.fill(); png("on-" + t.id, c); }
  }
  for (const [n, track, x, knob] of [["off", "rgba(255,255,255,.17)", 0, "#b9aec2"], ["on-sel", "#1a1022", 1, "#fff"], ["off-sel", "rgba(26,16,34,.34)", 0, "#fff"]]) { const [c, g, W, H] = canvas(.040 * K, .0225 * K); g.fillStyle = track; rr(g, 0, 0, W, H, H / 2); g.fill(); g.fillStyle = knob; g.beginPath(); g.arc(x ? W - H / 2 : H / 2, H / 2, H * .36, 0, 7); g.fill(); png(n, c); }
  [.030, .046, .064, .090, .124].forEach((w, i) => { const [c, g, W, H] = canvas(w * K, .030 * K); g.fillStyle = "rgba(255,255,255,.13)"; rr(g, 1.5, 1.5, W - 3, H - 3, H * .24); g.fill(); g.strokeStyle = "rgba(255,255,255,.30)"; g.lineWidth = 1.5; g.stroke(); png("key" + i, c); });
  { const [c, g, W, H] = canvas(.50 * K, .112 * K), m = .010 * K; g.shadowColor = "rgba(8,4,14,.7)"; g.shadowBlur = m; g.fillStyle = "rgba(24,17,33,.96)"; rr(g, m, m, W - 2 * m, H - 2 * m, .014 * K); g.fill(); png("card", c); }
  { const s = K / 1080, [c, g, W, H] = canvas(280 * s, 46 * s); g.imageSmoothingQuality = "high"; g.drawImage(mk, 0, 0, H, H); g.fillStyle = "#fff6ef"; g.font = `600 ${23 * s}px Bahnschrift`; g.textBaseline = "middle"; g.fillText("VicePeds", 58 * s, 24 * s); png("logo", c); const [c2, g2] = canvas(.076 * K, .076 * K); g2.imageSmoothingQuality = "high"; g2.drawImage(mk, 0, 0, c2.width, c2.height); png("mark", c2); }
  { // The menu's mouse pointer, for where the game hides the real one: its tip 0.1067 of the width and 0.06 of the height in.
    const H = .030 * K, [c, g, W] = canvas(.75 * H, H), s = H * .84, ox = .08 * H, oy = .06 * H, pts = [[0, 0], [0, .8], [.21, .63], [.35, .94], [.49, .88], [.36, .58], [.62, .58]];
    g.beginPath(); pts.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](ox + x * s, oy + y * s)); g.closePath(); g.lineJoin = "round";
    g.shadowColor = "rgba(8,4,14,.6)"; g.shadowBlur = .10 * H; g.shadowOffsetY = .03 * H; g.fillStyle = "#1a1022"; g.fill(); g.shadowColor = "transparent";
    g.lineWidth = .07 * H; g.strokeStyle = "#1a1022"; g.stroke(); g.fillStyle = line(g, 0, oy, 0, oy + s, [[0, "#ffffff"], [1, "#f3e6ee"]]); g.fill(); png("pointer", c); }
  for (const [n, color] of [["search", "#d6cbdb"], ["search-ink", "#1a1022"]]) { // the search's magnifier, on a dark row and on the selection
    const [c, g, W] = canvas(.030 * K, .030 * K); g.strokeStyle = color; g.lineCap = "round"; g.lineWidth = W * .11;
    g.beginPath(); g.arc(W * .42, W * .42, W * .26, 0, 7); g.stroke(); g.beginPath(); g.moveTo(W * .62, W * .62); g.lineTo(W * .86, W * .86); g.stroke(); png(n, c); }
  const g = document.createElement("canvas").getContext("2d"); g.font = "600 1000px 'Segoe UI'";
  files.widths = Array.from({ length: 95 }, (_, i) => Math.round(g.measureText(String.fromCharCode(32 + i)).width));
  return files;
}
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }); await w.loadURL("data:text/html,<body>");
  const files = await w.webContents.executeJavaScript(`(${draw})(${JSON.stringify({ themes, palmL: svg("palms-left.svg"), palmR: svg("palms-right.svg"), mark: "data:image/png;base64," + fs.readFileSync(path.join(root, "importer", "art", "logo.png")).toString("base64") })})`);
  fs.mkdirSync(out, { recursive: true });
  const { widths, ...pictures } = files, names = Object.keys(pictures).sort();
  for (const n of names) fs.writeFileSync(path.join(out, n), Buffer.from(pictures[n], "base64"));
  fs.writeFileSync(path.join(root, "plugin", "src", "widths.h"), `// Made by tools/menu-art/make.cjs: how wide Segoe UI Semibold's characters from space to ~ are, in thousandths of the size.\n#pragma once\ninline constexpr short kWidths[95] = {${widths.join(", ").replace(/((?:\d+, ){19})/g, "$1\n    ")}};\n`);
  fs.writeFileSync(path.join(root, "plugin", "src", "art.rc"), `// Made by tools/menu-art/make.cjs: the menu's pictures, built into the plugin.\n${names.map((n) => `${n} RCDATA "../art/${n}"`).join("\n")}\n`);
  console.log(themes.length, "themes,", names.length, "pictures,", Math.round(names.reduce((s, n) => s + fs.statSync(path.join(out, n)).size, 0) / 1024), "KB");
  app.quit();
});
