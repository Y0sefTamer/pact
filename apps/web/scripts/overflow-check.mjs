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
  const active = [...document.querySelectorAll("section.p-8")].find((s) => s.textContent.includes("Your depositActive"));
  const grid = active.parentElement.parentElement;
  const open = grid.children[1].querySelector("section.p-8");
  const walk = (el, depth) => {
    logs.push(`${" ".repeat(depth)}${el.tagName}.${String(el.className).slice(0, 40)} min=${measure(el)}`);
    if (depth < 6) for (const child of [...el.children]) walk(child, depth + 1);
  };
  walk(open, 0);
  return logs.slice(0, 26);
});
console.log(out.join("\n"));
await browser.close();
