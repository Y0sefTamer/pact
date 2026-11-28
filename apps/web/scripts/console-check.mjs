import path from "node:path";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve("../../.tmp/playwright");
const { chromium } = await import("playwright");
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
page.on("pageerror", (err) => errors.push(String(err)));
for (const route of process.argv.slice(2).filter((a) => a.startsWith("/"))) {
  await page.goto("http://localhost:3000" + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  console.log(`${route}: ${errors.filter((e) => !e.includes("favicon")).length} console errors`);
  for (const e of errors.slice(0, 6)) console.log("  " + e.slice(0, 200));
  errors.length = 0;
}
await browser.close();
