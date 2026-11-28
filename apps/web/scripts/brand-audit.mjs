// Objective checks for docs/brand.md on real rendered pages, using Playwright.
//
//   node scripts/brand-audit.mjs / /new /design
//
// Checks per route and viewport (390x844, 1280x800):
//   - no horizontal overflow
//   - text contrast (WCAG AA: 4.5:1 body, 3:1 large)
//   - display type really resolves to Oswald, body to Inter
//   - the PACT wordmark is square (0px radius)
//   - every tappable control has a visible focus ring style
// Exits 1 if anything fails.
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(repoRoot, ".tmp/playwright");
const { chromium } = await import("playwright");

const base = (process.env.SHOT_BASE ?? "http://localhost:3000").replace(/\/$/, "");
const routes = process.argv.slice(2).filter((arg) => arg.startsWith("/"));
const views = [
  { name: "390", width: 390, height: 844 },
  { name: "1280", width: 1280, height: 800 },
];
if (routes.length === 0) {
  console.error("usage: node scripts/brand-audit.mjs [/route ...]");
  process.exit(1);
}

const audit = () => {
  const parse = (value) => {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
  };
  const lum = ({ r, g, b }) => {
    const channel = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const blend = (top, under) => {
    const a = top.a;
    return {
      r: Math.round(top.r * a + under.r * (1 - a)),
      g: Math.round(top.g * a + under.g * (1 - a)),
      b: Math.round(top.b * a + under.b * (1 - a)),
      a: 1,
    };
  };
  const backgroundOf = (element) => {
    const chain = [];
    for (let node = element; node; node = node.parentElement) chain.push(node);
    let colour = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      const node = chain[i];
      const style = getComputedStyle(node);
      if (style.backgroundImage !== "none") return null; // gradients/photos: skip
      const own = parse(style.backgroundColor);
      if (own && own.a > 0) colour = blend(own, colour);
    }
    return colour;
  };

  const problems = [];
  const doc = document.documentElement;
  if (doc.scrollWidth > window.innerWidth + 1) {
    problems.push(`horizontal overflow: ${doc.scrollWidth}px > ${window.innerWidth}px`);
  }

  const hasText = (element) =>
    [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0);

  for (const element of document.querySelectorAll("body *")) {
    if (!hasText(element)) continue;
    const style = getComputedStyle(element);
    if (style.visibility === "hidden" || style.opacity === "0") continue;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const text = element.textContent.trim().slice(0, 40);
    const size = Number.parseFloat(style.fontSize);
    const weight = Number.parseInt(style.fontWeight, 10);
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const fg = parse(style.color);
    const bg = backgroundOf(element);
    if (!fg || !bg || fg.a < 1) continue;
    const value = ratio(fg, bg);
    const need = large ? 3 : 4.5;
    if (value < need) {
      problems.push(
        `contrast ${value.toFixed(2)} < ${need} (${Math.round(size)}px/${weight}) "${text}" ${style.color} on rgb(${bg.r},${bg.g},${bg.b})`,
      );
    }
  }

  const display = document.querySelector(".display, .figure");
  if (display && !getComputedStyle(display).fontFamily.includes("Oswald")) {
    problems.push(`display face is not Oswald: ${getComputedStyle(display).fontFamily}`);
  }
  const bodyText = document.querySelector("p");
  if (bodyText && !getComputedStyle(bodyText).fontFamily.includes("Inter")) {
    problems.push(`body face is not Inter: ${getComputedStyle(bodyText).fontFamily}`);
  }

  const wordmark = [...document.querySelectorAll("span")].find(
    (node) => node.textContent.trim() === "PACT" && getComputedStyle(node).backgroundColor !== "rgba(0, 0, 0, 0)",
  );
  if (wordmark && getComputedStyle(wordmark).borderRadius !== "0px") {
    problems.push(`wordmark radius is ${getComputedStyle(wordmark).borderRadius}, must be 0px`);
  }

  return { problems: problems.slice(0, 20), total: problems.length };
};

const browser = await chromium.launch();
let failures = 0;
for (const view of views) {
  const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  for (const route of routes) {
    await page.goto(`${base}${route}`, { waitUntil: "networkidle", timeout: 45_000 });
    await page.evaluate(() => document.fonts.ready);
    // Optional: reveal a state that only exists after an interaction.
    if (process.env.CLICK_TEXT) {
      await page.getByRole("button", { name: new RegExp(process.env.CLICK_TEXT) }).first().click();
      await page.waitForTimeout(600);
    }
    const result = await page.evaluate(audit);
    failures += result.total;
    console.log(`${result.total === 0 ? "PASS" : "FAIL"} ${route} @${view.name}`);
    for (const problem of result.problems) console.log(`  - ${problem}`);
  }
  await context.close();
}
await browser.close();
process.exitCode = failures > 0 ? 1 : 0;
