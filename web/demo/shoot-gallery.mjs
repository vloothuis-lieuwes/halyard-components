// Takes the web shot of every gallery story. Run by gallery/shoot-web.sh,
// which starts the gallery server and the demo.
//
//   node demo/shoot-gallery.mjs <demo-url> <stories.json-url> <out-dir> [names…]
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const [demo, storiesURL, out, ...only] = process.argv.slice(2);
const stories = (await (await fetch(storiesURL)).json()).filter((s) => !only.length || only.includes(s.name));
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  colorScheme: "light",
  locale: "en-US",
  timezoneId: "UTC",
  reducedMotion: "reduce",
});
let failed = false;
for (const s of stories) {
  if (!/^[a-z0-9-]+$/.test(s.name)) throw new Error(`bad story name ${s.name}`);
  const page = await context.newPage();
  // Before any script runs, so the app never sees the real date.
  await page.clock.setFixedTime(new Date("2026-12-04T12:00:00Z"));
  const url = `${demo}/gallery.html?${new URLSearchParams({ base: s.base, path: s.path })}`;
  await page.goto(url);
  // Streams stay open, so wait for two equal screenshots in a row instead of network idle.
  await page.waitForTimeout(1000);
  let prev = await page.screenshot({ animations: "disabled", caret: "hide" });
  let shot = null;
  for (let i = 0; i < 30 && !shot; i++) {
    await page.waitForTimeout(500);
    const cur = await page.screenshot({ animations: "disabled", caret: "hide" });
    if (cur.equals(prev)) shot = cur;
    prev = cur;
  }
  if (!shot) {
    console.error(`web ${s.name}: the page did not settle`);
    failed = true;
  } else {
    await writeFile(join(out, `${s.name}.png`), shot);
    console.log(`web ${s.name}`);
  }
  await page.close();
}
await writeFile(join(out, "ENV"), `Chromium ${browser.version()}\n`);
await browser.close();
process.exit(failed ? 1 : 0);
