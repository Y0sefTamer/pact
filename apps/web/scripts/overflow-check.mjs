import path from "node:path";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve("../../.tmp/playwright");
const { chromium } = await import("playwright");
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await page.goto("http://localhost:3000/design", { waitUntil: "networkidle" });
const out = await page.evaluate(() => {
  const logs = [];
  const measure = (el) => {
    const prev = el.getAttribute("style") ?? "";
    el.style.width = "min-content";
    const w = el.getBoundingClientRect().width;
    el.setAttribute("style", prev);
    return Math.round(w);
  };
  const card = [...document.querySelectorAll("section")].find((s) => s.textContent.includes("asked the group for help"));
  if (!card) return ["no card"];
  logs.push(`card ${card.tagName}.${card.className.slice(0, 40)} min=${measure(card)}`);
  const walk = (el, depth) => {
    const m = measure(el);
    logs.push(`${" ".repeat(depth)}${el.tagName}.${String(el.className).slice(0, 34)} min=${m}`);
    if (depth < 4) for (const child of [...el.children]) walk(child, depth + 1);
  };
  for (const child of [...card.children]) walk(child, 1);
  return logs.slice(0, 24);
});
console.log(out.join("\n"));
await browser.close();
