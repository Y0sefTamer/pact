// Screenshot a route at the two viewports the brand spec is judged at.
//
//   node scripts/shot.mjs /design /new
//   SHOT_BASE=http://127.0.0.1:3000 SHOT_DIR=../../.tmp/shots node scripts/shot.mjs /
//
// Writes `.tmp/shots/<slug>-390.png` and `<slug>-1280.png` (repo root by default).
// Chromium lives in the repo-level `.tmp/playwright` cache, so no download is needed.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(repoRoot, ".tmp/playwright");
const { chromium } = await import("playwright");

const base = (process.env.SHOT_BASE ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const outDir = path.resolve(here, process.env.SHOT_DIR ?? "../../../.tmp/shots");
const routes = process.argv.slice(2).filter((arg) => arg.startsWith("/"));
const views = [
  { name: "390", width: 390, height: 844 },
  { name: "1280", width: 1280, height: 800 },
];

if (routes.length === 0) {
  console.error("usage: node scripts/shot.mjs [/route ...]");
  process.exit(1);
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();

for (const view of views) {
  const context = await browser.newContext({
    viewport: { width: view.width, height: view.height },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  for (const route of routes) {
    const slug = route === "/" ? "home" : route.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "-");
    const file = path.join(outDir, `${slug}-${view.name}.png`);
    try {
      const response = await page.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 45_000 });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: file, fullPage: true });
      console.log(`${response?.status() ?? "???"} ${route} @${view.name} -> ${path.relative(repoRoot, file)}`);
    } catch (error) {
      console.error(`FAILED ${route} @${view.name}: ${error.message}`);
      process.exitCode = 1;
    }
  }
  await context.close();
}

await browser.close();
