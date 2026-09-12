import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const assets = join(process.cwd(), "dist", "assets");
const files = readdirSync(assets).map((name) => ({
  name,
  bytes: statSync(join(assets, name)).size,
}));
const html = readFileSync(join(process.cwd(), "dist", "index.html"), "utf8");
const entryMatch = html.match(/<script\s+type="module"\s+crossorigin\s+src="\/assets\/([^"/]+\.js)"><\/script>/);
const initial = entryMatch ? files.filter(({ name }) => name === entryMatch[1]) : [];
const mapChunks = files.filter(({ name }) => /^MapWorkspace-.*\.js$/.test(name));
const sourceMaps = files.filter(({ name }) => name.endsWith(".map"));

if (initial.length !== 1 || initial[0].bytes > 300 * 1024) {
  throw new Error(`Landing initial JS budget exceeded: ${JSON.stringify(initial)}`);
}
if (mapChunks.length !== 1) {
  throw new Error(`Expected one lazy MapWorkspace chunk: ${JSON.stringify(mapChunks)}`);
}
if (sourceMaps.length > 0) {
  throw new Error(`Production source maps must not be public: ${sourceMaps.map((f) => f.name).join(", ")}`);
}

console.log(`Bundle budgets OK: initial ${(initial[0].bytes / 1024).toFixed(1)} KiB; map workspace lazy-loaded`);
