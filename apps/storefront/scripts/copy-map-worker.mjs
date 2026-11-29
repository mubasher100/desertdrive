// Copies maplibre-gl's worker script into public/ so the site serves it itself.
//
// maplibre-gl 6 is ESM and looks for its worker NEXT TO its own file
// (`new URL("./maplibre-gl-worker.mjs", import.meta.url)`). Bundled by Next,
// "its own file" is a hashed chunk under /_next/static, the worker is not
// beside it, and the English map dies with "Worker failed to load" — then
// falls back to raster tiles, quietly, which is how it would have shipped
// broken (found by looking, 29 Nov 2026). map-picker points the library at
// this copy with setWorkerUrl().
//
// Run before every build and dev start (package.json), so the copy always
// matches the installed version. public/vendor is not committed.
import { copyFileSync, mkdirSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const here = dirname(fileURLToPath(import.meta.url))
const from = join(dirname(require.resolve("maplibre-gl/package.json")), "dist", "maplibre-gl-worker.mjs")
const to = join(here, "..", "public", "vendor", "maplibre-gl-worker.mjs")

mkdirSync(dirname(to), { recursive: true })
copyFileSync(from, to)
console.log(`map worker: copied maplibre-gl ${require("maplibre-gl/package.json").version} → public/vendor/maplibre-gl-worker.mjs`)
