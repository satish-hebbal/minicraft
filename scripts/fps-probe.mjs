// Quick A/B FPS probe: measures steady-state FPS with and without the V2 §4
// shadow layers, at 2x and 3x zoom. Dev-only diagnostic; not part of verify.
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-gpu", "--use-gl=angle", "--use-angle=d3d11", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto("http://localhost:5173/", { waitUntil: "networkidle" });
await page.waitForTimeout(2000);
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(2000);
await page.keyboard.press("Enter");
await page.waitForTimeout(600);
await page.keyboard.press("Enter");
await page.waitForTimeout(2500);

const fps = () =>
  page.evaluate(async () => {
    const frames = [];
    let last = performance.now();
    await new Promise((resolve) => {
      let n = 0;
      const loop = () => {
        const now = performance.now();
        frames.push(now - last);
        last = now;
        if (++n < 120) requestAnimationFrame(loop);
        else resolve();
      };
      requestAnimationFrame(loop);
    });
    const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
    return Math.round(1000 / avg);
  });

const setZoom = (idx) =>
  page.evaluate((i) => {
    const s = window.__STATE;
    while (s.zoomIndex > i) s.cycleZoom(-1);
    while (s.zoomIndex < i) s.cycleZoom(1);
  }, idx);

const setShadows = (on) =>
  page.evaluate((v) => {
    const w = window.__WORLD;
    w.player.shadow?.setVisible(v);
    for (const npcs of w.npcsByChunk.values()) for (const n of npcs) n.shadow?.setVisible(v);
  }, on);

for (const zoomIdx of [1, 2]) {
  await setZoom(zoomIdx);
  for (const shadows of [true, false]) {
    await setShadows(shadows);
    await page.waitForTimeout(800);
    console.log(`zoom index ${zoomIdx} (${zoomIdx + 1}x) shadows=${shadows}: ${await fps()} fps`);
  }
}
await browser.close();
