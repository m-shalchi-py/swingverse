// Make a single-file game work WITHOUT the global internet:
// downloads the files it loads from CDNs (three.js, tailwind, ...) next to the game and rewrites the links.
// Usage (on YOUR computer, with internet):  node tools/localize-game.mjs air-defense
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";

const id = process.argv[2];
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "public", "games", id || "");
const htmlPath = join(dir, "index.html");
if (!id || !existsSync(htmlPath)) { console.error("Usage: node tools/localize-game.mjs <game-id>"); process.exit(1); }

let html = readFileSync(htmlPath, "utf8");
const web = "/games/" + id + "/vendor/";           // where files will be served from
const vendor = join(dir, "vendor");

async function get(url) {
  for (const u of [url, url.replace("cdn.jsdelivr.net/npm/", "unpkg.com/")]) {
    try { const r = await fetch(u); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch { /* try next */ }
  }
  throw new Error("download failed: " + url);
}
function save(rel, buf) { const f = join(vendor, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, buf); }
const done = new Set();
async function fetchTree(baseUrl, rel, saveRel) {      // download a JS file and the relative files it imports
  if (done.has(saveRel)) return; done.add(saveRel);
  const buf = await get(baseUrl + rel); save(saveRel, buf); console.log("  +", saveRel);
  const src = buf.toString("utf8");
  for (const m of src.matchAll(/(?:from|import)\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const next = posix.normalize(posix.join(posix.dirname(rel), m[1]));
    await fetchTree(baseUrl, next, posix.join(posix.dirname(saveRel), m[1]).replace(/^\.\//, ""));
  }
}

// 1) import map (three.js and its add-ons)
const im = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
if (im) {
  const map = JSON.parse(im[1]);
  for (const [key, url] of Object.entries(map.imports)) {
    if (!/^https?:/.test(url)) continue;
    if (key.endsWith("/")) {                                   // folder of add-ons, e.g. three/addons/
      const used = new Set([...html.matchAll(new RegExp(key.replace(/[/.]/g, "\\$&") + "([A-Za-z0-9_./-]+\\.js)", "g"))].map((m) => m[1]));
      const sub = key.replace(/\W+/g, "-").replace(/^-+|-+$/g, "") + "/";
      for (const f of used) await fetchTree(url, f, sub + f);
      map.imports[key] = web + sub;
    } else {
      const name = key.replace(/\W+/g, "-") + ".js";
      await fetchTree(url.slice(0, url.lastIndexOf("/") + 1), url.slice(url.lastIndexOf("/") + 1), name);
      map.imports[key] = web + name;
    }
  }
  html = html.replace(im[0], '<script type="importmap">\n    ' + JSON.stringify(map) + "\n  </script>");
}

// 2) plain <script src="https://..."> tags (e.g. Tailwind browser build)
for (const m of [...html.matchAll(/<script([^>]*?)src="(https?:\/\/[^"]+)"([^>]*)><\/script>/g)]) {
  const name = m[2].replace(/^https?:\/\/[^/]+\//, "").replace(/^npm\//, "").replace(/@[^/]*$/, "").replace(/^@/, "").replace(/\W+/g, "-").slice(0, 60) + ".js";
  save(name, await get(m[2])); console.log("  +", name);
  html = html.replace(m[0], "<script" + m[1] + 'src="' + web + name + '"' + m[3] + "></script>");
}

// 3) Google Fonts -> local Vazirmatn
html = html.replace(/\s*<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>/g, "");
if (!html.includes("/fonts/vazirmatn.woff2")) {
  html = html.replace("</head>", '<style>@font-face{font-family:"Vazirmatn";src:url("/fonts/vazirmatn.woff2") format("woff2");font-weight:100 900;font-display:swap}</style>\n</head>');
}
writeFileSync(htmlPath, html);
const left = html.match(/https?:\/\/(?!www\.w3\.org)[^"'\s)<>]+/g);
console.log("\nDone: " + id + " is now offline-ready." + (left ? "\nStill references: " + [...new Set(left)].join(", ") : ""));
