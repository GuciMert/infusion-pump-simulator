// Is the recorded time the time that passed? Each press is sent to Chrome over the DevTools
// protocol and timed on the Node side with the monotonic clock, in a different process from
// the page. The page's row is then compared with that outside clock.
//
//   1. 40 trials, 0.7 to 30 s between "Begin task" and the first real start (A and B mixed).
//   2. In version B the first press and the time on the summary are compared the same way.
//   3. 10 trials in which the page's main thread is kept busy for 250 ms while the start
//      press arrives: the handler runs late, the recorded time must not.
//   4. Paint latency of the task screen, from the event log.
//   5. Every row is recomputed from its event log by tests/replay.js.
//
// Run: node tests/timing.js
const launch = require("./browser");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { replay } = require("./replay");

const DIST = path.resolve(__dirname, "../index.html");
const OUT = path.resolve(__dirname, "out");
const KEY = "infusion-pump-pilot/v2";
const GUARD = 560;
const SESSIONS = Number(process.env.SESSIONS || 20);          // 40 trials
const BUSY_SESSIONS = Number(process.env.BUSY_SESSIONS || 5);  // 10 trials
const BLOCK_MS = 250;
const ORDERS = { 1: ["A", "B"], 2: ["B", "A"], 3: ["A", "B"], 4: ["B", "A"] };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hr = () => Number(process.hrtime.bigint()) / 1e6; // ms, monotonic
async function waitUntil(t) { const d = t - hr(); if (d > 0) await wait(d); }
function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const random = mulberry32(20261128);
const logUniform = (lo, hi) => Math.round(Math.exp(Math.log(lo) + random() * (Math.log(hi) - Math.log(lo))));
function stats(values) {
  const n = values.length, mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  return { n, mean, sd, min: Math.min(...values), max: Math.max(...values), maxAbs: Math.max(...values.map(Math.abs)) };
}
const one = (x) => x.toFixed(1);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const html = fs.readFileSync(DIST);
  const server = http.createServer((req, res) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(html); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const URL = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: "en-GB" });
  // An independent clock inside the page: wall-clock time and handler time of every click.
  await ctx.addInitScript(() => {
    window.__taps = [];
    document.addEventListener("click", (e) => {
      const id = e.target && e.target.id;
      if (id) window.__taps.push({ id, wall: Date.now(), now: performance.now(), stamp: e.timeStamp });
    }, true);
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(URL);
  const cdp = await ctx.newCDPSession(page);

  async function centre(sel) { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }
  const mouse = (type, at, extra) => cdp.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, ...(extra || {}) });
  const BUTTON = { button: "left", clickCount: 1 };
  // The click fires on release. Chrome stamps the event when it handles the command, somewhere between a and b.
  async function press(sel) {
    const at = await centre(sel);
    await mouse("mouseMoved", at);
    await mouse("mousePressed", at, { ...BUTTON, buttons: 1 });
    const a = hr();
    await mouse("mouseReleased", at, { ...BUTTON, buttons: 0 });
    const b = hr();
    return { a, b, mid: (a + b) / 2 };
  }
  // The same press, sent while the page's main thread is busy. The acknowledgement only comes back
  // after the block, so the outside time of the press is the moment the commands were sent.
  async function pressWhileBusy(sel) {
    const at = await centre(sel);
    await mouse("mouseMoved", at);
    await page.evaluate((ms) => { setTimeout(() => { const end = performance.now() + ms; while (performance.now() < end) { /* busy */ } }, 20); }, BLOCK_MS);
    await wait(70);
    const a = hr();
    const down = mouse("mousePressed", at, { ...BUTTON, buttons: 1 });
    const up = mouse("mouseReleased", at, { ...BUTTON, buttons: 0 });
    const sent = hr();
    await Promise.all([down, up]);
    const b = hr();
    return { a, b, mid: (a + sent) / 2, ackAfter: b - sent };
  }
  async function tap(sel) { await wait(GUARD); await page.click(sel); }
  const rows = () => page.evaluate((k) => { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw).rows : []; }, KEY);
  const taps = () => page.evaluate(() => { const t = window.__taps; window.__taps = []; return t; });

  const trials = [];
  const allRows = [];
  async function session(index, busy) {
    const order = (index % 4) + 1;
    const code = (busy ? "M" : "T") + String(index + 1).padStart(2, "0");
    await page.fill("#code-input", code);
    await page.check("#order-" + order);
    await tap("#start-session");
    for (let position = 0; position < 2; position += 1) {
      const version = ORDERS[order][position];
      let target = busy ? logUniform(1500, 3000) : logUniform(version === "A" ? 700 : 1400, 12000);
      if (!busy && index === SESSIONS - 1 && position === 0) target = 30000; // one long trial
      await wait(GUARD);
      await taps();
      const p0 = await press("#begin-task");
      let pOpen = null;
      if (version === "B") {
        const openAt = Math.min(target - 680, Math.max(680, Math.round(target * (0.3 + 0.3 * random()))));
        await waitUntil(p0.mid + openAt);
        pOpen = await press("#settings-primary");
      }
      await waitUntil(p0.mid + target);
      const startSel = version === "A" ? "#settings-primary" : "#summary-start";
      const p1 = busy ? await pressWhileBusy(startSel) : await press(startSel);
      const seen = await taps();
      const all = await rows();
      const row = all[all.length - 1];
      const tapBegin = seen.find((t) => t.id === "begin-task");
      const tapStart = seen.filter((t) => t.id === startSel.slice(1)).pop();
      const paint = row.events.find((e) => e.e === "screen_painted");
      const trial = {
        code, position: position + 1, version, busy, target,
        recorded: row.ms, outside: p1.mid - p0.mid, low: p1.a - p0.b, high: p1.b - p0.a,
        error: row.ms - (p1.mid - p0.mid),
        wallError: row.ms - (tapStart.wall - tapBegin.wall),
        handlerLag: tapStart.now - tapStart.stamp,
        paint: paint ? paint.t : null,
        window: p1.b - p1.a
      };
      if (pOpen) {
        trial.firstError = row.firstMs - (pOpen.mid - p0.mid);
        trial.summaryError = row.summaryMs - (p1.mid - pOpen.mid);
      }
      trials.push(trial);
      allRows.push(row);
      console.log([code + "/" + trial.position, version, busy ? "busy" : "    ", "recorded " + String(row.ms).padStart(6) + " ms", "outside clock " + trial.outside.toFixed(1).padStart(8), "diff " + trial.error.toFixed(1).padStart(6),
        "wall " + String(trial.wallError).padStart(4), "handler lag " + trial.handlerLag.toFixed(1).padStart(6), "paint " + trial.paint].join("  "));
      if (position === 0) await tap("#next-task");
    }
    await tap("#open-results");
    await tap("#new-session");
  }

  console.log("[1] Ordinary trials");
  for (let i = 0; i < SESSIONS; i += 1) await session(i, false);
  console.log("[2] Main thread busy for " + BLOCK_MS + " ms during the press");
  for (let i = 0; i < BUSY_SESSIONS; i += 1) await session(i, true);

  const normal = trials.filter((t) => !t.busy), busy = trials.filter((t) => t.busy);
  const err = stats(normal.map((t) => t.error));
  const wall = stats(normal.map((t) => t.wallError));
  const parts = stats(normal.filter((t) => t.firstError !== undefined).flatMap((t) => [t.firstError, t.summaryError]));
  const paint = stats(trials.map((t) => t.paint));
  const lagNormal = stats(normal.map((t) => t.handlerLag));
  const busyErr = stats(busy.map((t) => t.error));
  const busyLag = stats(busy.map((t) => t.handlerLag));
  // The recorded time must lie between the latest possible begin and the earliest possible start, +-1 ms for rounding.
  const outOfBounds = normal.filter((t) => t.recorded < t.low - 1 || t.recorded > t.high + 1);
  const problems = allRows.flatMap((row) => replay(row).problems);
  const durations = normal.map((t) => t.recorded);

  const checks = [
    [SESSIONS * 2 + " ordinary trials were completed", normal.length === SESSIONS * 2],
    ["Every recorded time lies within the bounds of the outside clock (1 ms either way)", outOfBounds.length === 0],
    ["The recorded time differs from the outside clock by 10 ms at most", err.maxAbs <= 10],
    ["It differs from the wall clock inside the page by 10 ms at most", wall.maxAbs <= 10],
    ["In B trials the first press and the summary time differ by 10 ms at most", parts.maxAbs <= 10],
    ["In the busy trials the handler ran at least 100 ms late (the condition really occurred)", busyLag.min >= 100],
    ["In the busy trials the recorded time was still within 15 ms of the outside clock", busyErr.maxAbs <= 15],
    ["Every row was recomputed from its event log; no difference", problems.length === 0],
    ["No console error", errors.length === 0]
  ];
  console.log("");
  checks.forEach(([name, pass]) => console.log((pass ? "  PASS  " : "  FAIL  ") + name));
  console.log("\nOrdinary: n=" + err.n + " diff mean " + err.mean.toFixed(2) + " sd " + err.sd.toFixed(2) + " max " + err.maxAbs.toFixed(2) + " ms; wall clock max " + wall.maxAbs + " ms; parts max " + parts.maxAbs.toFixed(2) + " ms (n=" + parts.n + ")");
  console.log("Durations " + Math.min(...durations) + " to " + Math.max(...durations) + " ms; handler lag mean " + lagNormal.mean.toFixed(2) + " max " + lagNormal.max.toFixed(2) + " ms; press window mean " + stats(normal.map((t) => t.window)).mean.toFixed(2) + " ms");
  console.log("Busy: n=" + busyErr.n + " handler lag mean " + busyLag.mean.toFixed(1) + " (" + busyLag.min.toFixed(1) + " to " + busyLag.max.toFixed(1) + ") ms; diff mean " + busyErr.mean.toFixed(2) + " max " + busyErr.maxAbs.toFixed(2) + " ms");
  console.log("Paint: mean " + paint.mean.toFixed(1) + " max " + paint.max + " ms (n=" + paint.n + ")");
  if (problems.length) console.log(problems.slice(0, 10).join("\n"));
  if (errors.length) console.log(errors.slice(0, 5).join("\n"));

  const version = browser.version();
  await browser.close();
  server.close();
  const failed = checks.filter((c) => !c[1]);
  fs.writeFileSync(path.join(OUT, "timing.json"), JSON.stringify({
    passed: failed.length === 0, browser: version, block: BLOCK_MS,
    summary: { err, wall, parts, paint, lagNormal, busyErr, busyLag, minDuration: Math.min(...durations), maxDuration: Math.max(...durations), rows: allRows.length },
    page: {
      timing_n: err.n, timing_mean: one(err.mean), timing_sd: one(err.sd), timing_max: one(err.maxAbs),
      dur_min: one(Math.min(...durations) / 1000), dur_max: one(Math.max(...durations) / 1000),
      wall_max: String(wall.maxAbs), parts_max: one(parts.maxAbs), parts_n: parts.n,
      busy_block: BLOCK_MS, busy_n: busyErr.n, busy_lag: Math.round(busyLag.mean), busy_err: one(busyErr.maxAbs),
      paint_mean: Math.round(paint.mean), paint_max: paint.max
    },
    checks: checks.map(([name, pass]) => ({ name, pass })), trials
  }, null, 1));
  console.log("\n" + (checks.length - failed.length) + " of " + checks.length + " checks passed");
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error("TEST CRASHED:", e); process.exit(2); });
