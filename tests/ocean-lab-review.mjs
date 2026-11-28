// Local visual acceptance pass. Uses an existing Playwright installation and Chrome.
// See docs/sea-v3/PHASE-2.md for the command and review conditions.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const base = process.env.BASE_URL || "http://localhost:3045";
const output = process.env.OCEAN_REVIEW_DIR || join(tmpdir(), "ocean-lab-browser-review");
await mkdir(output, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const errors = [];

async function visit(context, path) {
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  const response = await page.goto(base + path);
  assert.equal(response?.status(), 200, path);
  return page;
}

async function capture(page, name) {
  await page.screenshot({ path: join(output, name + ".png") });
}

try {
  // Measure on a warmed scene, separately from screenshots and video encoding.
  const viewport = { width: 1200, height: 800 };
  const timing = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const measured = await visit(timing, "/lab/ocean");
  await measured.getByRole("button", { name: "Dive in" }).click();
  await measured.locator('[data-phase="explore"]').waitFor();
  const intervals = await measured.evaluate(() => new Promise(resolve => {
    const frames = [];
    let first;
    let previous;
    function tick(now) {
      first ??= now;
      if (previous !== undefined) frames.push(now - previous);
      previous = now;
      if (now - first >= 8000) resolve(frames.sort((a, b) => a - b));
      else requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }));
  const at = q => intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * q))];
  const projectCount = await measured.locator("#ocean-index a").count();
  assert(projectCount >= 4);
  const result = { browser: browser.version(), viewport, deviceScaleFactor: 1, sampleCount: intervals.length,
    p50: at(.5), p95: at(.95), maximum: at(1), over50ms: intervals.filter(t => t > 50).length };
  await writeFile(join(output, "frame-timing.json"), JSON.stringify(result, null, 2));
  await timing.close();

  const context = await browser.newContext({
    viewport, deviceScaleFactor: 1, recordVideo: { dir: output, size: viewport },
  });
  const page = await visit(context, "/lab/ocean");
  const enter = page.getByRole("button", { name: "Dive in" });
  await enter.waitFor();
  await capture(page, "surface");
  // The recording covers the complete dive. Screenshot timestamps are best effort.
  await enter.click();
  await page.waitForTimeout(570);
  await capture(page, "approach");
  await page.waitForTimeout(120);
  await capture(page, "crossing");
  await page.locator('[data-phase="explore"]').waitFor();
  const first = page.locator('[data-organism="ir-worldview-inventory"]');
  await first.waitFor({ state: "visible" });
  await capture(page, "jellyfish");

  await page.mouse.move(600, 440);
  await page.mouse.wheel(0, 320);
  await page.waitForTimeout(650);
  await capture(page, "forward");
  await page.mouse.wheel(0, -320);
  await page.waitForTimeout(650);
  await capture(page, "backward");

  await page.getByRole("button", { name: "Recenter" }).click();
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(360);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.down("w");
  await page.waitForTimeout(1600);
  await page.keyboard.up("w");
  await capture(page, "near-project");

  await page.getByRole("button", { name: "Recenter" }).click();
  await page.locator("summary").click();
  await page.getByLabel("Project form").selectOption("pearl");
  await page.locator("summary").click();
  await capture(page, "pearls");
  await first.click();
  await page.waitForURL("**/projects/ir-worldview-inventory");
  await context.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mobilePage = await visit(phone, "/zh/lab/ocean");
  assert.equal(await mobilePage.locator("html").getAttribute("lang"), "zh-Hans");
  await mobilePage.getByRole("button", { name: "下潜", exact: true }).tap();
  await mobilePage.getByRole("button", { name: "前进" }).tap();
  await mobilePage.waitForTimeout(500);
  await mobilePage.getByRole("button", { name: "回到原位" }).tap();
  await capture(mobilePage, "phone-zh");
  await phone.close();

  for (const options of [{ javaScriptEnabled: false }, { reducedMotion: "reduce" }, {}]) {
    const fallback = await browser.newContext(options);
    if (!Object.keys(options).length) {
      await fallback.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          return kind === "webgl2" ? null : original.call(this, kind, ...args);
        };
      });
    }
    const p = await visit(fallback, "/lab/ocean");
    if (options.reducedMotion) await p.getByText("Reduced motion is on.", { exact: false }).waitFor();
    if (!Object.keys(options).length) await p.getByText("The 3D ocean is unavailable.", { exact: false }).waitFor();
    assert.equal(await p.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
    assert.equal(await p.locator("#ocean-index a").count(), projectCount);
    assert.equal(await p.locator("canvas").count(), 0);
    await fallback.close();
  }
  assert.deepEqual(errors, []);
  console.log(result, output);
} finally {
  await browser.close();
}
