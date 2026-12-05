// Screenshots of every screen, for looking at the design. Not a test.
// Run: node tests/shots.js
const launch = require("./browser");
const http = require("http");
const fs = require("fs");
const path = require("path");

const DIST = path.resolve(__dirname, "../index.html");
const SHOTS = path.resolve(__dirname, "../shots");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const GUARD = 560;

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = http.createServer((req, res) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(DIST)); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const URL = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await launch();
  const errors = [];
  async function open(width, height) {
    const ctx = await browser.newContext({ viewport: { width, height }, locale: "en-GB", deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(URL);
    await page.evaluate(() => document.fonts.ready);
    return { ctx, page };
  }
  const shot = (page, name, full) => page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: !!full });
  async function tap(page, sel) { await wait(GUARD); await page.click(sel); }

  {
    const { ctx, page } = await open(1440, 900);
    await shot(page, "en_01_landing_1440");
    await shot(page, "en_02_landing_full", true);
    await tap(page, "#demo-start");
    await shot(page, "en_03_ready_demo");
    await tap(page, "#begin-task");
    await wait(300);
    await shot(page, "en_04_task_A_1440");
    await tap(page, "#settings-primary");
    await wait(200);
    await shot(page, "en_05_reveal_A");
    await tap(page, "#reveal-again");
    await tap(page, "#begin-task");
    await tap(page, "#settings-primary");
    await wait(200);
    await shot(page, "en_06_summary_B_1440");
    await tap(page, "#summary-edit");
    await page.fill("#rate-input", "150");
    await tap(page, "#settings-primary");
    await tap(page, "#summary-start");
    await wait(200);
    await shot(page, "en_07_reveal_B");
    await ctx.close();
  }
  {
    const { ctx, page } = await open(1280, 720);
    await page.fill("#code-input", "P01");
    await page.check("#order-2");
    await tap(page, "#start-session");
    await shot(page, "en_09_ready_1280");
    await tap(page, "#begin-task");
    await wait(200);
    await shot(page, "en_10_task_B_1280");
    await page.fill("#rate-input", "");
    await page.fill("#volume-input", "1,200");
    await tap(page, "#settings-primary");
    await wait(150);
    await shot(page, "en_11_errors_1280");
    await page.fill("#rate-input", "120");
    await page.fill("#volume-input", "240");
    await tap(page, "#settings-primary");
    await wait(150);
    await shot(page, "en_12_summary_1280");
    await tap(page, "#summary-start");
    await wait(150);
    await shot(page, "en_13_done_1280");
    await tap(page, "#next-task");
    await tap(page, "#begin-task");
    await tap(page, "#settings-primary");
    await wait(150);
    await shot(page, "en_14_end_1280");
    await tap(page, "#open-results");
    await wait(150);
    await shot(page, "en_16_results_full", true);
    await tap(page, "#new-session");
    // a Turkish session
    await page.check("#lang-tr");
    await page.fill("#code-input", "P02");
    await page.check("#order-1");
    await tap(page, "#start-session");
    await shot(page, "tr_01_ready_1280");
    await tap(page, "#begin-task");
    await wait(200);
    await shot(page, "tr_02_task_A_1280");
    await page.fill("#rate-input", "12.5");
    await tap(page, "#settings-primary");
    await wait(150);
    await shot(page, "tr_03_error_1280");
    await page.fill("#rate-input", "120");
    await tap(page, "#settings-primary");
    await tap(page, "#next-task");
    await tap(page, "#begin-task");
    await tap(page, "#settings-primary");
    await wait(150);
    await shot(page, "tr_04_summary_1280");
    await tap(page, "#summary-start");
    await wait(150);
    await shot(page, "tr_05_end_1280");
    await tap(page, "#open-results");
    await wait(150);
    await shot(page, "tr_06_results_full", true);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(390, 844);
    await shot(page, "en_18_landing_390");
    await tap(page, "#demo-start");
    await tap(page, "#begin-task");
    await wait(200);
    await shot(page, "en_19_task_390", true);
    await ctx.close();
  }
  {
    // between the phone and the desktop layout: the form is at its narrowest next to the pump
    const { ctx, page } = await open(900, 800);
    await shot(page, "en_20_landing_900");
    await ctx.close();
  }
  await browser.close();
  server.close();
  console.log(errors.length ? "console errors:\n" + errors.join("\n") : "no console errors");
})().catch((e) => { console.error(e); process.exit(1); });
