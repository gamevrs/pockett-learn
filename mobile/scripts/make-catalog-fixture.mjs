// Writes src/fixtures/catalog.json: the app's catalog, in the exact shape of GET /api/app/catalog
// (contract §1), built by the site's src/lib/app/catalog.ts. The app bundles it as the first-launch catalog
// (so Learn works offline on the very first open) and the unit tests read it.
//   node scripts/make-catalog-fixture.mjs        (from mobile/)
// Loads the real content through the site's resolve hook (../scripts/ts-alias-hooks.mjs) so "@/..." works in Node.
process.env.NODE_NO_WARNINGS = "1";
import { register } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const SRC = path.join(REPO, "src");
register(pathToFileURL(path.join(REPO, "scripts/ts-alias-hooks.mjs")).href);

const href = (p) => pathToFileURL(path.join(SRC, p)).href;
// The site's own builder, so the bundled copy is always what GET /api/app/catalog serves (Visual Lab included).
const { buildCatalog } = await import(href("lib/app/catalog.ts"));
const catalog = buildCatalog(new Date().toISOString());
const { version, tracks } = catalog;

const out = path.join(HERE, "../src/fixtures/catalog.json");
mkdirSync(path.dirname(out), { recursive: true });
const json = JSON.stringify(catalog);
writeFileSync(out, json + "\n");
const lessons = tracks.reduce((n, t) => n + t.modules.reduce((m, mod) => m + mod.lessons.length, 0), 0);
console.log(`catalog ${version}: ${tracks.length} tracks, ${lessons} lessons, ${catalog.visualLab?.sims.length ?? 0} simulators, ${json.length} bytes (${gzipSync(json).length} gzipped) → ${path.relative(process.cwd(), out)}`);
