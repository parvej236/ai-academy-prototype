// Renders the painted home page backdrop layers to WebP.
// Usage: PW=<path to playwright-core/index.mjs> node render.mjs [outDir]
// Writes <name>.webp (full size) and <name>-sm.webp (half size) per layer.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PW || "playwright-core");
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] || path.join(here, "../../frontend/public/paint"));
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(600_000);
await page.setContent("<!doctype html><html><body></body></html>");
await page.addScriptTag({ path: path.join(here, "paint.js") });

const files = await page.evaluate(() => {
  const layers = window.paintAll();
  const res = {};
  for (const [name, c] of Object.entries(layers)) {
    res[name] = c.toDataURL("image/webp", 0.86);
    const s = document.createElement("canvas");
    s.width = Math.round(c.width / 2);
    s.height = Math.round(c.height / 2);
    const x = s.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(c, 0, 0, s.width, s.height);
    res[name + "-sm"] = s.toDataURL("image/webp", 0.86);
    res[name + ":size"] = `${c.width}x${c.height}`;
  }
  return res;
});

for (const [name, data] of Object.entries(files)) {
  if (name.endsWith(":size")) {
    console.log(name.replace(":size", ""), data);
    continue;
  }
  fs.writeFileSync(path.join(out, name + ".webp"), Buffer.from(data.split(",")[1], "base64"));
}
await browser.close();
console.log("written to", out);
