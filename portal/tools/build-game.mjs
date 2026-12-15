// Build a Vite/React game from game-sources/<id> and copy the result to public/games/<id>/.
// Usage (needs Node 18+ and internet on YOUR computer):  node tools/build-game.mjs uno-game
import { spawnSync } from "node:child_process";
import { existsSync, rmSync, mkdirSync, cpSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const id = process.argv[2];
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "game-sources", id || "");
if (!id || !existsSync(join(src, "package.json"))) {
  console.error("Usage: node tools/build-game.mjs <game-id>\nFolders available in game-sources/: " + readdirSync(join(root, "game-sources")).join(", "));
  process.exit(1);
}
const run = (cmd) => {
  console.log("\n> " + cmd);
  if (spawnSync(cmd, { cwd: src, stdio: "inherit", shell: true }).status !== 0) { console.error("FAILED: " + cmd); process.exit(1); }
};
if (!existsSync(join(src, "node_modules"))) run("npm install");
run("npm run build");

const dist = join(src, "dist");
if (!existsSync(join(dist, "index.html"))) { console.error("dist/index.html not found"); process.exit(1); }
const out = join(root, "public", "games", id);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(dist, out, { recursive: true });

const html = readFileSync(join(out, "index.html"), "utf8");
if (html.includes("/src/main.tsx")) console.warn("WARNING: index.html still points to /src/main.tsx (build did not run correctly).");
if (existsSync(join(out, "assets"))) console.warn('NOTE: build has an assets/ folder. Set  base: "/games/' + id + '/"  in vite.config.ts and build again.');
if (/https?:\/\/(fonts|cdn|unpkg|cdnjs)/.test(html)) console.warn("WARNING: the game loads files from outside (fonts/CDN). They may be blocked in Iran. Copy them into the game folder.");
console.log("\nDone: public/games/" + id + "/index.html\nNext: set status to \"live\" for this game in public/games.js, then upload the site again.");
