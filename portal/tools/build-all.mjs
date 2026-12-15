// One command to prepare everything: builds all games in game-sources/, makes games that load files from a CDN offline-ready,
// and switches the built games to "live" in public/games.js.   Run via build-all.bat (Windows) or: node tools/build-all.mjs
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const node = (script, ...args) => spawnSync(process.execPath, [join(root, "tools", script), ...args], { stdio: "inherit" }).status === 0;
const report = [];

function goLive(id) {                                  // status "soon" -> "live" for this game in games.js
  const f = join(root, "public", "games.js");
  let src = readFileSync(f, "utf8");
  const i = src.indexOf('id: "' + id + '"');
  if (i < 0) return false;
  const j = src.indexOf("{ id:", i + 1);
  const seg = src.slice(i, j < 0 ? src.length : j);
  const next = seg.replace('status: "soon"', 'status: "live"');
  src = src.slice(0, i) + next + (j < 0 ? "" : src.slice(j));
  new Function(src);                                   // syntax check before saving
  writeFileSync(f, src);
  return true;
}

const srcDir = join(root, "game-sources");
for (const id of existsSync(srcDir) ? readdirSync(srcDir) : []) {
  if (!statSync(join(srcDir, id)).isDirectory() || !existsSync(join(srcDir, id, "package.json"))) continue;
  console.log("\n=============== " + id + " ===============");
  const nm = join(srcDir, id, "node_modules");
  const clean = () => { try { rmSync(nm, { recursive: true, force: true }); } catch { /* ignore */ } };
  clean();                                             // remove a broken/half-installed leftover
  const ok = node("build-game.mjs", id);
  if (ok) goLive(id);
  clean();                                             // free disk space (about 300-500 MB per game)
  report.push([id, ok]);
}
// make single-file games work without the global internet: any public/games/<id>/index.html that still loads scripts,
// import maps or Google Fonts from the internet gets those files downloaded next to it (tools/localize-game.mjs)
const gamesDir = join(root, "public", "games");
for (const id of existsSync(gamesDir) ? readdirSync(gamesDir) : []) {
  const f = join(gamesDir, id, "index.html");
  if (id.startsWith("_") || !existsSync(f)) continue;
  const html = readFileSync(f, "utf8");
  const needs = /<script[^>]+src="https?:\/\//.test(html) || /<script type="importmap">[\s\S]*?https?:\/\//.test(html) || /<link[^>]+fonts\.(googleapis|gstatic)\.com/.test(html);
  if (!needs) continue;
  console.log("\n=============== " + id + " (offline files) ===============");
  report.push([id, node("localize-game.mjs", id)]);
}
console.log("\n=============== RESULT ===============");
for (const [id, ok] of report) console.log((ok ? "  OK      " : "  FAILED  ") + id);
console.log("\nNext: zip the project folder WITHOUT node_modules (see the guide) and upload it.");
process.exit(report.every(([, ok]) => ok) ? 0 : 1);
