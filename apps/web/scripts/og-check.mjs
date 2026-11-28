// Objective check on the OG card: with Oswald embedded, identical copy must be
// measurably narrower than the same text in Satori's sans fallback.
import path from "node:path";
import { readFile } from "node:fs/promises";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve("../../.tmp/playwright");
const { chromium } = await import("playwright");

const files = process.argv.slice(2);
const pngs = await Promise.all(files.map(async (file) => (await readFile(file)).toString("base64")));
const band = { y: Number(process.env.BAND_Y ?? 60), h: Number(process.env.BAND_H ?? 60) };

const browser = await chromium.launch();
const page = await browser.newPage();
const widths = await page.evaluate(
  async ({ payload, band }) => {
    const out = {};
    for (const [name, b64] of Object.entries(payload)) {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, band.y, img.width, band.h);
      let min = img.width;
      let max = 0;
      for (let y = 0; y < band.h; y += 1) {
        for (let x = 0; x < img.width; x += 1) {
          const i = (y * img.width + x) * 4;
          if (data[i] > 180 && data[i + 1] > 180 && data[i + 2] > 180) {
            if (x < min) min = x;
            if (x > max) max = x;
          }
        }
      }
      out[name] = max - min;
    }
    return out;
  },
  {
    payload: Object.fromEntries(files.map((file, index) => [path.basename(file), pngs[index]])),
    band,
  },
);
console.log(JSON.stringify(widths));
await browser.close();
