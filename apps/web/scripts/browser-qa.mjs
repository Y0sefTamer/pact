// Batch 8 browser QA, without a wallet extension.
//
//   node scripts/browser-qa.mjs
//
// What it can prove in this environment: every route renders, the hidden Demo
// Sprint stays hidden unless ?demo=1, the wallet gate is what a fresh visitor
// sees, and no page logs a console error. What it cannot prove: connecting a
// real Wallet Standard wallet (Phantom/Solflare) or signing with one — see
// docs/qa-browser-wallet.md.
//
// Exits 1 on the first failed expectation.
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(repoRoot, ".tmp/playwright");
const { chromium } = await import("playwright");

const base = (process.env.SHOT_BASE ?? "http://localhost:3000").replace(/\/$/, "");
const pact = process.env.QA_PACT ?? "DS5dyCnMH8mWDBdXMkjaRnkqMxYUxbAgK9BqSoxzjyXo";
const views = [
  { name: "390", width: 390, height: 844 },
  { name: "1280", width: 1280, height: 800 },
];

const checks = [
  {
    route: "/new",
    must: ["Group Trip", "Shared Milestone", "30-Day Discipline"],
    mustNot: ["Demo Sprint"],
    note: "the picker hides Demo Sprint",
  },
  {
    route: "/new?demo=1",
    must: ["Demo Sprint", "$10.00", "90-second"],
    mustNot: [],
    note: "?demo=1 reveals the 90-second sprint",
  },
  {
    route: `/pact/${pact}`,
    must: ["Connect a wallet to continue", "Sign in"],
    mustNot: [],
    note: "a visitor without a wallet gets the gate, not an error",
  },
  {
    route: `/recap/${pact}`,
    must: ["finished together", "Start your own pact"],
    mustNot: [],
    note: "the recap renders from chain data",
  },
  {
    route: "/design",
    must: ["Active pact dashboard", "Hardship and waiver", "Recap", "Palette"],
    mustNot: [],
    note: "every fixture block is present",
  },
];

const browser = await chromium.launch();
let failures = 0;
for (const view of views) {
  const context = await browser.newContext({ viewport: { width: view.width, height: view.height } });
  for (const check of checks) {
    const page = await context.newPage();
    const errors = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(String(error)));

    const problems = [];
    try {
      await page.goto(`${base}${check.route}`, { waitUntil: "networkidle", timeout: 45_000 });
      await page.waitForTimeout(1_500);
      // Oswald headings are uppercased by CSS, so compare case-insensitively.
      const body = (await page.locator("body").innerText()).toLowerCase();
      for (const text of check.must) {
        if (!body.includes(text.toLowerCase())) problems.push(`missing "${text}"`);
      }
      for (const text of check.mustNot) {
        if (body.includes(text.toLowerCase())) problems.push(`unexpected "${text}"`);
      }
      for (const error of errors.filter((entry) => !entry.includes("favicon"))) {
        problems.push(`console: ${error.slice(0, 140)}`);
      }
    } catch (error) {
      problems.push(String(error).slice(0, 160));
    }
    failures += problems.length;
    console.log(
      `${problems.length === 0 ? "PASS" : "FAIL"} ${check.route} @${view.name} — ${check.note}`,
    );
    for (const problem of problems) console.log(`  - ${problem}`);
    await page.close();
  }
  await context.close();
}
await browser.close();
process.exitCode = failures > 0 ? 1 : 0;
