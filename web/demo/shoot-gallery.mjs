// Takes the web shot of every gallery story. Run by gallery/shoot-web.sh,
// which starts the gallery server and the demo.
//
//   node demo/shoot-gallery.mjs <demo-url> <stories.json-url> <out-dir> [names…]
//
// HALYARD_THEME names a demo theme (see demo/pick-theme.ts), such as atlas
// or coral; HALYARD_COLOR_SCHEME=dark shoots in dark. Both default to the
// plain light look.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const [demo, storiesURL, out, ...only] = process.argv.slice(2);
const theme = process.env.HALYARD_THEME ?? "";
if (theme && !/^[a-z0-9-]+$/.test(theme)) throw new Error(`bad theme ${theme}`);
const colorScheme = process.env.HALYARD_COLOR_SCHEME === "dark" ? "dark" : "light";
const stories = (await (await fetch(storiesURL)).json()).filter((s) => !only.length || only.includes(s.name));
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
  colorScheme,
  locale: "en-US",
  timezoneId: "UTC",
  reducedMotion: "reduce",
});
for (const s of stories) {
  if (!/^[a-z0-9-]+$/.test(s.name)) throw new Error(`bad story name ${s.name}`);
  const page = await context.newPage();
  // Before any script runs, so the app never sees the real date.
  await page.clock.setFixedTime(new Date("2026-12-04T12:00:00Z"));
  const url = `${demo}/gallery.html?${new URLSearchParams({ base: s.base, path: s.path, ...(theme && { theme }) })}`;
  await page.goto(url);
  let { shot, prev } = await settle(page);
  // A story may click through to the state it shows, such as an open region.
  for (const sel of s.click ?? []) {
    try {
      await page.locator(sel).first().click({ timeout: 5000 });
    } catch (e) {
      throw new Error(`web ${s.name}: cannot click ${sel}: ${e.message}`);
    }
    ({ shot, prev } = await settle(page));
  }
  // A page that never settles keeps its last picture, with a warning.
  if (!shot) console.error(`::warning::web ${s.name}: the page did not settle`);
  await writeFile(join(out, `${s.name}.png`), shot ?? prev);
  console.log(`web ${s.name}`);
  await page.close();
}
await writeFile(join(out, "ENV"), `Chromium ${browser.version()}\n`);
await browser.close();

/**
 * Waits for two equal screenshots in a row, since streams stay open and the
 * network never idles. shot is null when the page did not settle.
 */
async function settle(page) {
  await page.waitForTimeout(1000);
  let prev = await page.screenshot({ animations: "disabled", caret: "hide" });
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(500);
    const cur = await page.screenshot({ animations: "disabled", caret: "hide" });
    if (cur.equals(prev)) return { shot: cur, prev };
    prev = cur;
  }
  return { shot: null, prev };
}
