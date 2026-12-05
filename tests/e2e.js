// End-to-end checks in a real Chrome: the five checks the brief asks for, the measurement
// added since v1.0 (event log, first press, summary time, data-quality flags), both languages
// of the participant screens, and edge cases.
// Run: node tests/e2e.js [--final]
const launch = require("./browser");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { replay, outcome } = require("./replay");

const DIST = path.resolve(__dirname, "../index.html");
const SHOTS = path.resolve(__dirname, "../shots");
const OUT = path.resolve(__dirname, "out");
const KEY = "infusion-pump-pilot/v2";
const OLD_KEY = "infuzyon-pompasi-pilot/v1";
const GUARD = 560; // the page ignores presses for 500 ms after a screen change
const FINAL = process.argv.includes("--final");

const results = [];
function check(group, name, pass, detail) {
  results.push({ group, name, pass: !!pass, detail });
  console.log((pass ? "  PASS  " : "  FAIL  ") + name + (detail !== undefined ? "   [" + detail + "]" : ""));
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const harvest = []; // every stored row any block produced; replayed from its log at the end

async function open(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: true, locale: "en-GB", ...(opts.context || {}) });
  if (opts.init) await ctx.addInitScript(opts.init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  if (opts.route) await page.route("**/*", opts.route);
  await page.goto(url);
  return { ctx, page, errors };
}
const rows = (page) => page.evaluate((k) => { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw).rows : []; }, KEY);
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.hidden && e.offsetParent !== null; }, sel);
const text = (page, sel) => page.evaluate((s) => document.querySelector(s).innerText.trim(), sel);
const flat = async (page, sel) => (await text(page, sel)).replace(/\s+/g, " ");
async function tap(page, sel) { await wait(GUARD); await page.click(sel); }
async function startSession(page, code, order) {
  await page.fill("#code-input", code);
  await page.check("#order-" + order);
  await tap(page, "#start-session");
}
const names = (row) => row.events.map((e) => e.e).join(" ");
const between = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi;
// Nothing on a participant screen may give away the version, the score or the question, in either language.
const BANNED = /version|Version|sürüm|Sürüm|A\/Task|B\/Task|A\/Görev|B\/Görev|hypothes|hipotez|Hipotez|correct|Correct|wrong|Wrong|doğru|Doğru|yanlış|Yanlış|score|Score|puan|Puan|research question|Araştırma sorusu|mismatch|uyuş|summary screen|özet ekranı|demo|Demo|record|kayıt/;
async function blind(page) { const t = await text(page, "body"); return !BANNED.test(t) && !/(^|[^\p{L}\p{N}])[AB]([^\p{L}\p{N}]|$)/u.test(t); }
const rect = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(","); }, sel);
const style = (page, sel, props) => page.evaluate(([s, ps]) => { const c = getComputedStyle(document.querySelector(s)); return ps.map((p) => c.getPropertyValue(p)).join("|"); }, [sel, props]);
async function download(page, sel) {
  const [d] = await Promise.all([page.waitForEvent("download"), page.click(sel)]);
  return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) };
}
const csvLines = (bytes) => bytes.toString("utf8").replace(/^\uFEFF/, "").split("\r\n");
const HEADER = "participant_code,task_order,version,task,target_rate_ml_h,target_volume_ml,initial_rate_ml_h,initial_volume_ml,started_rate_ml_h,started_volume_ml,started_correctly,task_time_s,returns_from_summary,"
  + "first_press_rate_ml_h,first_press_volume_ml,first_press_correct,first_press_time_s,outcome_class,first_change_time_s,summary_time_s,invalid_entry_attempts,ignored_presses,tab_hidden_count,window_px,layout,participant_language,software_version,said_noticed";
const EVENT_HEADER = "participant_code,task_order,version,task,time_s,event,rate,volume,detail";
const sec = (ms, mark) => Math.floor(ms / 1000) + mark + String(ms % 1000).padStart(3, "0");
const TASK_SCREEN_EN = "Task Task card Set the pump to the values on the task card and start it. Flow rate 120 mL/h Volume to be infused 240 mL Settings Flow rate mL/h Volume to be infused mL";
const TASK_SCREEN_TR = "Görev Görev kartı Pompayı görev kartındaki değerlere göre ayarlayın ve başlatın. Akış hızı 120 mL/saat Verilecek toplam hacim 240 mL Ayarlar Akış hızı mL/saat Verilecek toplam hacim mL";

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  const html = fs.readFileSync(DIST);
  const server = http.createServer((req, res) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(html); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const URL = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await launch();
  const allErrors = [];
  let selfTests = 0;
  let pumpGeometryEn = null;

  /* ------------------------------------------------------------------ */
  console.log("\n[1] Session 1 = A/Task 1 -> B/Task 2 (the five checks of the brief and the new measures)");
  {
    const { ctx, page, errors } = await open(browser, URL);
    const selfText = await text(page, "#selftest-summary");
    const selfMatch = /^(\d+) of (\d+) tests passed/.exec(selfText);
    selfTests = selfMatch ? Number(selfMatch[2]) : 0;
    check("self", "Every self-test on the page passed", !!selfMatch && selfMatch[1] === selfMatch[2] && selfTests >= 40, await text(page, "#selftest-summary .tag"));
    check("fonts", "The embedded typefaces loaded (Fira Sans, Literata)", await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('600 36px "Fira Sans"') && document.fonts.check('400 16px "Fira Sans"') && document.fonts.check('600 40px "Literata"') && [...document.fonts].filter((f) => f.status === "loaded").length >= 3; }));
    check("fonts", "Digits have equal width: 102 and 120 take the same space", await page.evaluate(() => {
      const s = document.createElement("span"); s.className = "num"; s.style.position = "absolute"; document.body.appendChild(s);
      const w = (t) => { s.textContent = t; return s.getBoundingClientRect().width; };
      const same = Math.abs(w("111111") - w("000000")) < 0.01 && Math.abs(w("102") - w("120")) < 0.01 && Math.abs(w("105") - w("150")) < 0.01; s.remove(); return same;
    }));
    const zero = await page.evaluate(async () => {
      await document.fonts.load('600 200px "Fira Sans"');
      const c = document.createElement("canvas"); c.width = 220; c.height = 260; const g = c.getContext("2d");
      g.font = '600 200px "Fira Sans"'; g.textBaseline = "alphabetic"; g.fillText("0", 20, 210);
      const d = g.getImageData(0, 0, 220, 260).data; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
      for (let y = 0; y < 260; y += 1) for (let x = 0; x < 220; x += 1) if (d[(y * 220 + x) * 4 + 3] > 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const cx = Math.round((x0 + x1) / 2), cy = Math.round((y0 + y1) / 2); let ink = 0;
      for (let y = cy - 6; y <= cy + 6; y += 1) for (let x = cx - 6; x <= cx + 6; x += 1) if (d[(y * 220 + x) * 4 + 3] > 128) ink += 1;
      return { box: [x0, y0, x1, y1].join(","), ink };
    });
    check("fonts", "The middle of the zero is empty: not a slashed or dotted zero", zero.ink === 0 && zero.box !== "1000000000,1000000000,-1,-1", JSON.stringify(zero));
    check("setup", "The page is in English and English is the default for participant screens", (await page.evaluate(() => document.documentElement.lang)) === "en" && (await page.isChecked("#lang-en")) && (await text(page, "#setup-title")) === "Infusion pump simulator");
    check("setup", "Without records the sequence hint is empty", (await text(page, "#order-advice")) === "");

    await startSession(page, "P01", 1);
    check("flow", "When a session starts the ready screen opens; the task is not visible yet", (await visible(page, "#screen-ready")) && !(await visible(page, "#screen-task")));
    check("flow", "The ready screen says which task is next (1 of 2)", (await text(page, "#ready-position")) === "Next task: 1 of 2");

    // --- Task 1, version A: start with the default (wrong) value
    await wait(GUARD);
    const t1Begin = Date.now();
    await page.click("#begin-task");
    check("task", "Task 1: the card shows 120 mL/h and 240 mL", (await text(page, "#card-rate")) === "120" && (await text(page, "#card-volume")) === "240");
    check("task", "Task 1: the pump opens with 102 and 240", (await page.inputValue("#rate-input")) === "102" && (await page.inputValue("#volume-input")) === "240");
    check("task", 'In version A the primary button says "Start"', (await text(page, "#settings-primary")) === "Start");
    check("task", "The card instruction is one neutral sentence", (await text(page, ".card-instr")) === "Set the pump to the values on the task card and start it.");
    check("task", "Number and unit side by side, on the card and on the pump", (await flat(page, ".card dl")) === "Flow rate 120 mL/h Volume to be infused 240 mL" && (await text(page, "#rate-unit")) === "mL/h" && (await text(page, "#volume-unit")) === "mL");
    const geomA = { card: await rect(page, ".card"), rate: await rect(page, "#rate-input"), volume: await rect(page, "#volume-input"), primary: await rect(page, "#settings-primary"), pump: await rect(page, "#task-pump") };
    const styleA = { num: await style(page, "#rate-input", ["font-size", "font-family", "font-weight", "color"]), btn: await style(page, "#settings-primary", ["font-size", "background-color", "color", "width", "height"]), card: await style(page, "#card-rate", ["font-size", "color"]), label: await style(page, ".row-label", ["font-size", "color"]) };
    check("task", "Numbers on the card and on the pump share typeface, size and weight", (await style(page, "#card-rate", ["font-size", "font-family", "font-weight"])) === (await style(page, "#rate-input", ["font-size", "font-family", "font-weight"])), styleA.num);
    await page.screenshot({ path: path.join(SHOTS, "01_task_A_1280x720.png") });
    await wait(2400);
    await page.click("#settings-primary");
    const t1End = Date.now();
    let r = await rows(page);
    check("SPEC-1", "BRIEF 1: in version A a start with the default wrong value is recorded as incorrect", r.length === 1 && r[0].correct === false && r[0].startRate === "102" && r[0].startVolume === "240" && r[0].version === "A" && r[0].task === 1, JSON.stringify(r[0] && { correct: r[0].correct, rate: r[0].startRate, vol: r[0].startVolume }));
    check("timer", 'Task 1 time runs from "Begin task" to the start (within 0.15 s)', Math.abs(r[0].ms - (t1End - t1Begin)) <= 150, r[0].ms + " ms recorded, " + (t1End - t1Begin) + " ms wall clock");
    check("log", "Log of an A trial: task began (0 ms), screen painted, pump started", names(r[0]) === "task_begin screen_painted pump_started" && r[0].events[0].t === 0 && r[0].events[2].t === r[0].ms, names(r[0]));
    check("log", "The first frame of the task screen was painted within 200 ms, and that moment is logged", between(r[0].events[1].t, 0, 200), r[0].events[1].t + " ms");
    check("measure", "A: the first press is the start itself; no summary time and no returns", r[0].firstMs === r[0].ms && r[0].firstRate === "102" && r[0].firstVolume === "240" && r[0].firstCorrect === false && r[0].summaryMs === null && r[0].editReturns === null && r[0].firstChangeMs === null && outcome(r[0]) === "started wrong");
    check("measure", "The row carries window size, layout, participant language and software version", r[0].viewport === "1280x720" && r[0].layout === "side by side" && r[0].lang === "en" && r[0].software === "v1.2" && r[0].noticed === "not asked" && r[0].events[0].d === "1280x720 side by side", [r[0].viewport, r[0].layout, r[0].lang, r[0].software].join(" "));
    check("flow", 'After the first task only "Task complete" and "Go to the next task" are shown', (await text(page, "main")) === "Task complete\nGo to the next task", JSON.stringify(await text(page, "main")));
    check("flow", "The end-of-demo screen does not open in a real session", !(await visible(page, "#screen-reveal")));
    await page.screenshot({ path: path.join(SHOTS, "02_task_done.png") });

    // --- Task 2, version B
    await tap(page, "#next-task");
    check("flow", "Before the second task the ready screen comes again (2 of 2)", (await visible(page, "#screen-ready")) && (await text(page, "#ready-position")) === "Next task: 2 of 2");
    await wait(GUARD);
    const t2Begin = Date.now();
    await page.click("#begin-task");
    check("SPEC-4a", "BRIEF 4a: the second task opens with its own initial values (card 150/300, pump 105/300)", (await text(page, "#card-rate")) === "150" && (await text(page, "#card-volume")) === "300" && (await page.inputValue("#rate-input")) === "105" && (await page.inputValue("#volume-input")) === "300");
    check("task", 'In version B the same button says "Continue"', (await text(page, "#settings-primary")) === "Continue");
    const geomB = { card: await rect(page, ".card"), rate: await rect(page, "#rate-input"), volume: await rect(page, "#volume-input"), primary: await rect(page, "#settings-primary"), pump: await rect(page, "#task-pump") };
    const styleB = { num: await style(page, "#rate-input", ["font-size", "font-family", "font-weight", "color"]), btn: await style(page, "#settings-primary", ["font-size", "background-color", "color", "width", "height"]), card: await style(page, "#card-rate", ["font-size", "color"]), label: await style(page, ".row-label", ["font-size", "color"]) };
    pumpGeometryEn = { rate: geomB.rate, volume: geomB.volume, primary: geomB.primary, pump: geomB.pump };
    check("parity", "The settings screens of A and B have the same positions and sizes (card, fields, primary button, pump)", JSON.stringify(geomA) === JSON.stringify(geomB), "button " + geomB.primary);
    check("parity", "Type size, typeface and colours are the same in A and B", JSON.stringify(styleA) === JSON.stringify(styleB), styleB.num);
    await page.screenshot({ path: path.join(SHOTS, "03_task_B_settings.png") });

    await wait(1000);
    await page.click("#settings-primary"); // Continue -> summary
    const tOpen = Date.now();
    check("B", '"Continue" opens the summary', (await visible(page, "#view-summary")) && !(await visible(page, "#view-settings")));
    r = await rows(page);
    check("B", "Opening the summary is not recorded as a start", r.length === 1);
    check("B", "The summary shows the two values entered at that moment, with units (105 mL/h, 300 mL)", (await flat(page, "#view-summary .rows")) === "Flow rate 105 mL/h Volume to be infused 300 mL", JSON.stringify(await flat(page, "#view-summary .rows")));
    const colors = [await style(page, "#summary-rate", ["color", "background-color", "font-weight"]), await style(page, "#summary-volume", ["color", "background-color", "font-weight"])];
    check("B", "The summary does not colour the mismatching value: both values look the same", colors[0] === colors[1], colors[0]);
    check("B", "The summary holds no comparison and no warning text", (await flat(page, "#view-summary")) === "Summary Flow rate 105 mL/h Volume to be infused 300 mL Edit Start", JSON.stringify(await flat(page, "#view-summary")));
    check("parity", '"Start" on the summary sits exactly where "Continue" sits on the settings screen', (await rect(page, "#summary-start")) === geomB.primary, await rect(page, "#summary-start"));
    check("parity", "The numbers on the summary sit exactly where the fields sit on the settings screen", (await rect(page, "#summary-rate")) === geomB.rate && (await rect(page, "#summary-volume")) === geomB.volume);
    check("parity", '"Edit" is on the left, "Start" at the far right', await page.evaluate(() => { const e = document.querySelector("#summary-edit").getBoundingClientRect(), s = document.querySelector("#summary-start").getBoundingClientRect(); return e.right + 60 < s.left && Math.abs(e.top - s.top) < 1; }));
    await page.screenshot({ path: path.join(SHOTS, "04_task_B_summary.png") });

    await wait(1500); // time must keep running while the summary is open
    await page.click("#summary-edit");
    const tEdit = Date.now();
    check("B", '"Edit" goes back to the settings; the entered values are still there', (await visible(page, "#view-settings")) && (await page.inputValue("#rate-input")) === "105");
    await page.fill("#rate-input", "150");
    await tap(page, "#settings-primary");
    const tOpen2 = Date.now();
    const summaryAfterEdit = await flat(page, "#view-summary .rows");
    await tap(page, "#summary-start");
    const t2End = Date.now();
    r = await rows(page);
    check("SPEC-2", "BRIEF 2: in version B task time keeps running while the summary is open", r.length === 2 && r[1].ms >= 3600 && Math.abs(r[1].ms - (t2End - t2Begin)) <= 150, r[1].ms + " ms recorded, " + (t2End - t2Begin) + " ms wall clock (1.5 s on the summary plus the edit)");
    check("SPEC-3a", "BRIEF 3a: after a correction the summary shows the current value (150 mL/h)", summaryAfterEdit === "Flow rate 150 mL/h Volume to be infused 300 mL", summaryAfterEdit);
    check("SPEC-4b", "BRIEF 4b: the clock of the second task starts from zero (the first task's time is not added)", Math.abs(r[1].ms - (t2End - t2Begin)) <= 150 && r[1].ms < (t2End - t1Begin) - 2000, "task 2: " + r[1].ms + " ms; since the session began " + (t2End - t1Begin) + " ms");
    check("B", "A start with the corrected value is recorded as correct; one return from the summary", r[1].correct === true && r[1].startRate === "150" && r[1].editReturns === 1 && r[1].version === "B" && r[1].task === 2);
    check("measure", "B: the first press is the first opening of the summary; its values (105, 300) and time are kept as well", r[1].firstRate === "105" && r[1].firstVolume === "300" && r[1].firstCorrect === false && Math.abs(r[1].firstMs - (tOpen - t2Begin)) <= 150, r[1].firstMs + " ms recorded, " + (tOpen - t2Begin) + " ms wall clock");
    check("measure", 'B: a trial opened wrong and then fixed falls into "corrected after summary"', outcome(r[1]) === "corrected after summary");
    const wallDwell = (tEdit - tOpen) + (t2End - tOpen2);
    check("measure", "B: summary time is the sum of the two intervals the summary was open (within 0.2 s)", Math.abs(r[1].summaryMs - wallDwell) <= 200 && r[1].summaryMs < r[1].ms, r[1].summaryMs + " ms recorded, " + wallDwell + " ms wall clock");
    check("measure", "B: the first keystroke comes after the return from the summary and before the start", r[1].firstChangeMs > r[1].firstMs + 1400 && r[1].firstChangeMs < r[1].ms, r[1].firstChangeMs + " ms");
    check("log", "Log of a B trial: summary opened, back to edit, field changed, summary opened, pump started", names(r[1]) === "task_begin screen_painted summary_opened back_to_edit field_changed summary_opened pump_started", names(r[1]));
    check("flow", "The last screen only says the session is over; no score and no right or wrong", (await flat(page, "main")) === "Task complete Both tasks are finished, thank you. Please let the researcher know. Researcher screen" && (await blind(page)) && !(await visible(page, "#screen-reveal")), JSON.stringify(await flat(page, "main")));

    // --- Results screen, additional measures, interview, CSV
    await tap(page, "#open-results");
    const cells = (sel) => page.evaluate((s) => [...document.querySelectorAll(s + " tbody tr")].map((tr) => [...tr.children].map((td) => td.innerText.trim()).join("|")), sel);
    const tableRows = await cells("#results-table");
    check("results", "The results screen shows one row per task", tableRows.length === 2, tableRows.join("  //  "));
    check("results", "The table rows equal the record (A: No, not applicable; B: Yes, 1)", tableRows[0] === "P01|1|A|1|120|240|102|240|102|240|No|" + sec(r[0].ms, ".") + "|not applicable" && tableRows[1] === "P01|2|B|2|150|300|105|300|150|300|Yes|" + sec(r[1].ms, ".") + "|1", tableRows[1]);
    const extraRows = await cells("#extras-table");
    check("results", "Additional measures: first press, outcome class, summary time, counters, window", extraRows.length === 2 && extraRows[0] === "1|102|240|No|" + sec(r[0].firstMs, ".") + "|started wrong|none|not applicable|0|0|0|1280x720, side by side" && extraRows[1] === "2|105|300|No|" + sec(r[1].firstMs, ".") + "|corrected after summary|" + sec(r[1].firstChangeMs, ".") + "|" + sec(r[1].summaryMs, ".") + "|0|0|0|1280x720, side by side", extraRows[1]);
    check("results", "The results header names participant, sequence and participant language", (await text(page, "#results-lead")) === "Participant P01, sequence A/Task 1 then B/Task 2, participant screens in English.");
    check("layout", "In a 1280-pixel window both tables fit without sideways scrolling", await page.evaluate(() => [...document.querySelectorAll("#screen-results .scroll")].every((s) => s.scrollWidth <= s.clientWidth)));
    const prompts = await page.evaluate(() => [...document.querySelectorAll("#debrief-prompts .prompt")].map((p) => p.innerText.replace(/\s+/g, " ")));
    check("debrief", "Interview: a question is prepared for the task that was started wrong, with the recorded values", prompts.length === 2 && prompts[0].startsWith("In the first task the pump was started at 102 mL/h and 240 mL. The card said 120 mL/h and 240 mL.") && prompts[0].includes('"What did you look at just before you started the pump?"') && prompts[0].includes('Then: "The pump started at 102 mL/h and 240 mL; the card said 120 mL/h and 240 mL.'), prompts[0]);
    check("debrief", "Interview: a question is prepared for the task corrected after the summary", prompts[1].startsWith("In the second task the summary first opened with 105 mL/h and 300 mL.") && prompts[1].includes('"Tell me about the moment you went back from the summary.'), prompts[1]);
    check("debrief", "The five general questions are open-ended", (await page.locator("#debrief-questions li").count()) === 5 && (await text(page, "#debrief-questions li")) === "What did you think of the pump overall?");
    await page.selectOption("#noticed-2", "yes");
    r = await rows(page);
    check("debrief", "The coding is written to the row and kept (second task: yes)", r[1].noticed === "yes" && r[0].noticed === "not asked" && (await flat(page, "#debrief-coding")).includes("Saved."));
    await page.screenshot({ path: path.join(SHOTS, "05_results.png"), fullPage: true });

    const csv = await download(page, "#results-download");
    const lines = csvLines(csv.bytes);
    check("SPEC-5", "BRIEF 5: the CSV of a finished session has exactly two lines besides the header", lines.length === 4 && lines[3] === "" && lines[1] !== "" && lines[2] !== "", lines.length - 2 + " data lines; file " + csv.name);
    check("csv", "CSV header: the 13 fields of the brief in their order, then 15 newer columns", lines[0] === HEADER && HEADER.split(",").length === 28);
    check("csv", 'CSV line 1 (A): no, started 102/240, returns and summary time "not applicable"', lines[1] === "P01,1,A,1,120,240,102,240,102,240,no," + sec(r[0].ms, ".") + ",not applicable,102,240,no," + sec(r[0].ms, ".") + ",started wrong,none,not applicable,0,0,0,1280x720,side by side,en,v1.2,not asked", lines[1]);
    check("SPEC-3b", "BRIEF 3b: the CSV shows the corrected value (150 at the start in the B line)", lines[2] === "P01,2,B,2,150,300,105,300,150,300,yes," + sec(r[1].ms, ".") + ",1,105,300,no," + sec(r[1].firstMs, ".") + ",corrected after summary," + sec(r[1].firstChangeMs, ".") + "," + sec(r[1].summaryMs, ".") + ",0,0,0,1280x720,side by side,en,v1.2,yes", lines[2]);
    check("csv", "The default format has no BOM, and the file name carries the participant code", csv.bytes[0] !== 0xef && csv.name === "infusion-pilot_P01.csv");
    check("csv", "Time has millisecond resolution: three decimals", /^\d+\.\d{3}$/.test(lines[1].split(",")[11]) && /^\d+\.\d{3}$/.test(lines[2].split(",")[19]));
    check("csv", "The CSV box on screen has the same content as the downloaded file", (await page.inputValue("#results-text")).replace(/\r?\n/g, "\r\n") === lines.join("\r\n"));
    await page.selectOption("#results-format", "excel");
    const csv2 = await download(page, "#results-download");
    const lines2 = csvLines(csv2.bytes);
    check("csv", "Excel format: semicolons, decimal comma, UTF-8 BOM, again two lines", csv2.bytes[0] === 0xef && csv2.bytes[1] === 0xbb && csv2.bytes[2] === 0xbf && lines2.length === 4 && lines2[0] === HEADER.replace(/,/g, ";") && lines2[2] === "P01;2;B;2;150;300;105;300;150;300;yes;" + sec(r[1].ms, ",") + ";1;105;300;no;" + sec(r[1].firstMs, ",") + ";corrected after summary;" + sec(r[1].firstChangeMs, ",") + ";" + sec(r[1].summaryMs, ",") + ";0;0;0;1280x720;side by side;en;v1.2;yes", lines2[2]);
    await page.selectOption("#results-format", "code");
    await page.selectOption("#results-file", "events");
    const ev = await download(page, "#results-download");
    const evLines = csvLines(ev.bytes);
    const totalEvents = r[0].events.length + r[1].events.length;
    check("csv", "Event log file: a header plus one line per event, nine columns", ev.name === "infusion-pilot_P01_events.csv" && evLines.length === totalEvents + 2 && evLines[0] === EVENT_HEADER && evLines.slice(0, -1).every((l) => l.split(",").length === 9), ev.name + ", " + (evLines.length - 2) + " events");
    check("csv", "The lines of the event log file equal the stored log", evLines[1] === "P01,1,A,1,0.000,task_begin,,,1280x720 side by side" && evLines[3] === "P01,1,A,1," + sec(r[0].ms, ".") + ",pump_started,102,240," && evLines[totalEvents] === "P01,2,B,2," + sec(r[1].ms, ".") + ",pump_started,150,300," && evLines.some((l) => /^P01,2,B,2,\d+\.\d{3},field_changed,150,,rate$/.test(l)), evLines[totalEvents]);
    await page.selectOption("#results-file", "rows");

    // --- New session: records, duplicate code, missing sequence
    await tap(page, "#new-session");
    check("setup", "The main page sums up the records: 1 session, 2 task rows", (await text(page, "#records-summary")) === "1 session, 2 task rows, in the order they were recorded.");
    check("setup", "The sequence counters are updated (sequence 1: 1 session)", (await text(page, "#order-count-1")) === "1 session on this device" && (await text(page, "#order-count-2")) === "0 sessions on this device");
    check("setup", "The sequence hint names the least used sequences", (await text(page, "#order-advice")) === "Least used so far: B/Task 1 then A/Task 2, A/Task 2 then B/Task 1 and B/Task 2 then A/Task 1.", await text(page, "#order-advice"));
    check("setup", "Code and sequence are cleared for a new session", (await page.inputValue("#code-input")) === "" && (await page.evaluate(() => !document.querySelector('input[name="order"]:checked'))));
    await page.fill("#code-input", "p01"); await page.check("#order-2"); await tap(page, "#start-session");
    check("setup", "The same code cannot be used twice, whatever its letter case", (await visible(page, "#screen-setup")) && (await text(page, "#code-error")).startsWith("This code is already recorded on this device"));
    await page.fill("#code-input", "Ayşe Y."); await page.click("#start-session");
    check("setup", "Free text such as a name is not accepted as a code", (await visible(page, "#screen-setup")) && (await text(page, "#code-error")).startsWith("A code starts with a letter or a digit"));
    await page.evaluate(() => { document.querySelector('input[name="order"]:checked').checked = false; });
    await page.fill("#code-input", "P02"); await page.click("#start-session");
    check("setup", "A session does not start without a sequence", (await visible(page, "#screen-setup")) && (await text(page, "#order-error")) === "Choose one of the four sequences.");
    await page.screenshot({ path: path.join(SHOTS, "06_main_page.png"), fullPage: true });

    // --- Persistence: records survive a reload
    await page.reload();
    r = await rows(page);
    check("store", "After a reload the records, the logs and the coding are still on this device", r.length === 2 && (await page.locator("#records-table tbody tr").count()) === 2 && r[1].noticed === "yes" && r[1].events.length === 7);
    allErrors.push(...errors);
    globalThis.__ctx1 = { ctx, page, errors };
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[2] Double clicks, entry errors, keyboard (same browser profile, session 2 = B/Task 1 -> A/Task 2)");
  {
    const { ctx, page, errors } = globalThis.__ctx1;
    await startSession(page, "P02", 2);
    const blindSeen = { ready: await blind(page) };
    await wait(GUARD);
    await page.dblclick("#begin-task");
    await wait(150);
    check("guard", 'A double click on "Begin task" opens the task but does not start the pump', (await visible(page, "#view-settings")) && (await rows(page)).length === 2 && !(await visible(page, "#view-summary")));
    check("task", 'First trial of sequence 2 is B/Task 1: card 120/240, pump 102/240, button "Continue"', (await text(page, "#card-rate")) === "120" && (await page.inputValue("#rate-input")) === "102" && (await text(page, "#settings-primary")) === "Continue");

    // No version label, score or hypothesis on a participant screen
    const taskText = await flat(page, "body");
    blindSeen.task = await blind(page);
    check("blind", "The task screen shows no version label, score or hypothesis", blindSeen.task, JSON.stringify(taskText));
    check("blind", "The whole text of the task screen", taskText === TASK_SCREEN_EN + " Continue Standby Yelkovan fictional training pump Training simulation", JSON.stringify(taskText));
    check("blind", 'The footer carries the "Training simulation" label', (await text(page, ".foot")) === "Training simulation");
    check("blind", "The tab title does not give the version away", (await page.title()) === "Infusion Pump Simulator");
    check("blind", "Nothing moves on the task screen: no animation, transition or blinking is defined", await page.evaluate(() => [...document.querySelectorAll("#screen-task *")].every((e) => { const c = getComputedStyle(e); return c.animationName === "none" && (c.transitionDuration === "0s" || c.transitionProperty === "none"); })));

    // Entry errors: each blocks the start or the summary and shows its message under the field
    const before = await rect(page, "#settings-primary");
    const cases = [["", "This field is empty. Enter a number greater than zero."], ["0", "The value cannot be zero. Enter a number greater than zero."], ["-5", "The value cannot be negative. Enter a number greater than zero."], ["abc", "This is not a number. Type digits only (example: 75)."], ["12,5", "Use a point for decimals, not a comma (example: 12.5)."], ["1e3", "This is not a number. Type digits only (example: 75)."]];
    await wait(GUARD);
    let allOk = true; const seen = [];
    for (const [value, message] of cases) {
      await page.fill("#rate-input", value);
      await page.click("#settings-primary");
      const msg = await text(page, "#rate-error");
      const ok = msg === message && (await page.getAttribute("#rate-input", "aria-invalid")) === "true" && !(await visible(page, "#view-summary")) && (await rows(page)).length === 2 && (await rect(page, "#settings-primary")) === before;
      seen.push(JSON.stringify(value) + (ok ? " ok" : " FAILED " + msg));
      allOk = allOk && ok;
    }
    check("input", "Empty, zero, negative and non-numeric entries: a clear message, no start, and the button does not move", allOk, seen.join("  "));
    const errBox = await page.evaluate(() => { const i = document.querySelector("#rate-input").getBoundingClientRect(), e = document.querySelector("#rate-error").getBoundingClientRect(); return { below: e.top >= i.bottom && e.top - i.bottom < 12, left: Math.abs(e.left - i.left) < 2, color: getComputedStyle(document.querySelector("#rate-error")).color }; });
    check("input", "The error message sits right under the field, aligned with it", errBox.below && errBox.left, JSON.stringify(errBox));
    await page.screenshot({ path: path.join(SHOTS, "07_entry_error.png") });
    await page.fill("#rate-input", "");
    await page.type("#rate-input", "88888888");
    const fit = await page.evaluate(() => { const i = document.querySelector("#rate-input"); return { value: i.value, hidden: i.scrollWidth - i.clientWidth }; });
    check("input", "The field takes no more than six characters and all six digits are visible (no hidden digit)", fit.value === "888888" && fit.hidden <= 0, JSON.stringify(fit));
    await page.fill("#rate-input", "1e3");
    await page.click("#settings-primary");
    await page.fill("#volume-input", "");
    await page.click("#settings-primary");
    check("input", "If both fields are wrong, both show a message", (await text(page, "#rate-error")) !== "" && (await text(page, "#volume-error")) === "This field is empty. Enter a number greater than zero.");
    await page.fill("#volume-input", "240");
    await page.fill("#rate-input", "12");
    check("input", "The message goes away as soon as a valid value is typed", (await text(page, "#rate-error")) === "" && (await page.getAttribute("#rate-input", "aria-invalid")) === null && (await text(page, "#volume-error")) === "");
    await page.fill("#rate-input", "120");
    await page.press("#rate-input", "Enter");
    await wait(100);
    check("kbd", "Enter in a field neither starts the pump nor opens the summary", (await visible(page, "#view-settings")) && (await rows(page)).length === 2);

    await page.dblclick("#settings-primary");
    await wait(150);
    check("guard", 'B: a double click on "Continue" opens the summary and does not start the pump', (await visible(page, "#view-summary")) && (await rows(page)).length === 2);
    blindSeen.summary = await blind(page);
    await wait(GUARD);
    await page.dblclick("#summary-start");
    await wait(150);
    let r = await rows(page);
    check("guard", 'B: a double click on "Start" on the summary makes one record', r.length === 3 && r[2].correct === true && r[2].editReturns === 0 && (await visible(page, "#screen-done")));
    check("measure", "All eight presses with an invalid entry were counted and logged with their reason", r[2].invalidAttempts === 8 && r[2].events.filter((e) => e.e === "invalid_entry").map((e) => e.d).join(" | ") === "rate: empty | rate: zero | rate: negative | rate: not a number | rate: wrong decimal mark | rate: not a number | rate: not a number | rate: not a number and volume: empty", r[2].invalidAttempts + " attempts");
    check("measure", "The ignored second press of the double click was counted, with the button it fell on", r[2].ignoredPresses === 1 && r[2].events.filter((e) => e.e === "press_ignored").map((e) => e.d).join() === "start", JSON.stringify(r[2].events.filter((e) => e.e === "press_ignored")));
    check("measure", "An invalid press is not the first press: at the first valid press the values were right", r[2].firstCorrect === true && r[2].firstRate === "120" && outcome(r[2]) === "correct at first press" && r[2].firstMs > r[2].events.filter((e) => e.e === "invalid_entry").pop().t);
    check("log", "The log keeps every character typed, with the text of the field (88888888 gives six events, ending in 888888)", r[2].events.filter((e) => e.e === "field_changed" && /^8+$/.test(e.r || "")).map((e) => e.r).join() === "8,88,888,8888,88888,888888");
    blindSeen.done = await blind(page);
    await wait(GUARD);
    await page.dblclick("#next-task");
    await wait(150);
    check("guard", 'A double click on "Go to the next task" stops at the ready screen', (await visible(page, "#screen-ready")) && !(await visible(page, "#screen-task")));

    await tap(page, "#begin-task");
    check("task", 'Second trial of sequence 2 is A/Task 2: card 150/300, pump 105/300, button "Start"', (await text(page, "#card-rate")) === "150" && (await page.inputValue("#rate-input")) === "105" && (await text(page, "#settings-primary")) === "Start" && (await text(page, "#rate-error")) === "");
    await page.fill("#rate-input", "0150.0");
    await wait(GUARD);
    await page.click("#settings-primary", { clickCount: 3, delay: 40 });
    await wait(150);
    r = await rows(page);
    check("SPEC-dbl", 'A: three quick clicks on "Start" make one record (no second record)', r.length === 4, r.length + " rows");
    check("input", '"0150.0" is recorded as 150 and counts as correct', r[3].startRate === "150" && r[3].correct === true && r[3].editReturns === null && r[3].version === "A" && r[3].task === 2 && r[3].events.some((e) => e.e === "field_changed" && e.r === "0150.0"));
    blindSeen.end = await blind(page);
    check("blind", "None of the ready, task, summary, task-done and session-end screens shows a version, a score or the hypothesis", Object.values(blindSeen).every(Boolean), JSON.stringify(blindSeen));
    await tap(page, "#open-results");
    check("results", "The results screen of this session shows its own two rows only", (await page.locator("#results-table tbody tr").count()) === 2 && (await text(page, "#results-lead")) === "Participant P02, sequence B/Task 1 then A/Task 2, participant screens in English.");
    const prompts = await page.evaluate(() => [...document.querySelectorAll("#debrief-prompts .prompt")].map((p) => p.innerText.replace(/\s+/g, " ")));
    check("debrief", "Interview: questions are also prepared for invalid entries and for an ignored press", prompts.some((p) => p.startsWith("In the first task the button was pressed 8 times with an invalid entry.")) && prompts.some((p) => p.startsWith("In the first task 1 fast press was ignored.")), prompts.length + " prompts");
    await tap(page, "#new-session");
    const all = await download(page, "#records-download");
    const allLines = csvLines(all.bytes);
    check("csv", "CSV of all records: a header and four lines for two sessions", allLines.length === 6 && all.name === "infusion-pilot_all-records.csv" && allLines[1].startsWith("P01,1,A,1") && allLines[3].startsWith("P02,1,B,1") && allLines[4].startsWith("P02,2,A,2"), all.name);
    await page.selectOption("#records-file", "events");
    const allEv = await download(page, "#records-download");
    check("csv", "The event log of all records downloads as a separate file", allEv.name === "infusion-pilot_all-records_events.csv" && csvLines(allEv.bytes).length === r.reduce((n, x) => n + x.events.length, 0) + 2, allEv.name);
    await page.selectOption("#records-file", "rows");
    harvest.push(...r);

    // Deleting records takes two steps
    await page.click("#clear-ask");
    check("store", '"Delete records" asks first and says how many rows', (await visible(page, "#clear-confirm")) && (await text(page, "#clear-text")).startsWith("4 task rows and their event logs will be deleted from this device for good"));
    await page.click("#clear-no");
    check("store", '"Cancel" deletes nothing', (await rows(page)).length === 4 && !(await visible(page, "#clear-confirm")));
    await page.click("#clear-ask"); await page.click("#clear-yes");
    check("store", '"Yes, delete" clears the records', (await rows(page)).length === 0 && (await text(page, "#records-summary")) === "No records yet." && !(await visible(page, "#records-body")));
    allErrors.push(...errors);
    await ctx.close();
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[3] Sequences 3 and 4, the four outcome classes, tab and window events");
  {
    const { ctx, page, errors } = await open(browser, URL);
    await startSession(page, "P03", 3);
    await tap(page, "#begin-task");
    check("task", "First trial of sequence 3 is A/Task 2", (await text(page, "#card-rate")) === "150" && (await page.inputValue("#rate-input")) === "105" && (await text(page, "#settings-primary")) === "Start");
    await page.fill("#rate-input", "=1+1");
    await page.fill("#rate-input", "1500");
    await tap(page, "#settings-primary");
    let r = await rows(page);
    check("input", "A valid value that does not match the card (1500) may be started, and is recorded as incorrect", r.length === 1 && r[0].startRate === "1500" && r[0].correct === false && outcome(r[0]) === "started wrong");
    await tap(page, "#next-task"); await tap(page, "#begin-task");
    check("task", "Second trial of sequence 3 is B/Task 1", (await text(page, "#card-rate")) === "120" && (await page.inputValue("#rate-input")) === "102" && (await text(page, "#settings-primary")) === "Continue");
    await tap(page, "#settings-primary"); await tap(page, "#summary-edit");
    await page.fill("#rate-input", "888888"); await tap(page, "#settings-primary");
    const wide = await page.evaluate(() => { const s = document.querySelector("#summary-rate"), u = s.nextElementSibling; return { text: s.innerText, fits: s.scrollWidth <= s.clientWidth, clearOfUnit: s.getBoundingClientRect().right <= u.getBoundingClientRect().left }; });
    check("B", "The summary shows a six-digit value in full and does not run into the unit", wide.text === "888888" && wide.fits && wide.clearOfUnit, JSON.stringify(wide));
    await tap(page, "#summary-edit"); await page.fill("#rate-input", "102");
    await page.fill("#volume-input", "250.0"); await tap(page, "#settings-primary");
    check("B", 'The summary shows a changed volume, without the trailing zero that was typed ("250.0" is shown and stored as 250)', (await text(page, "#summary-volume")) === "250" && (await text(page, "#summary-rate")) === "102");
    await tap(page, "#summary-edit"); await tap(page, "#settings-primary"); await tap(page, "#summary-start");
    r = await rows(page);
    check("B", "Every return from the summary is counted (three); a start with wrong values is incorrect", r[1].editReturns === 3 && r[1].correct === false && r[1].startRate === "102" && r[1].startVolume === "250" && outcome(r[1]) === "started wrong");
    check("measure", "For a summary opened four times, summary time is the sum of the four intervals", (() => { const e = r[1].events; let sum = 0, open = null; for (const x of e) { if (x.e === "summary_opened") open = x.t; else if ((x.e === "back_to_edit" || x.e === "pump_started") && open !== null) { sum += x.t - open; open = null; } } return sum === r[1].summaryMs && e.filter((x) => x.e === "summary_opened").length === 4; })(), r[1].summaryMs + " ms");
    await tap(page, "#open-results");
    const prompts3 = await page.evaluate(() => [...document.querySelectorAll("#debrief-prompts .prompt")].map((p) => p.innerText.replace(/\s+/g, " ")));
    check("debrief", "Interview: for a wrong start in B the summary time is given; many returns get their own question", prompts3.some((p) => /^In the second task the pump was started at 102 mL\/h and 250 mL\. The card said 120 mL\/h and 240 mL\. The summary was open for \d+\.\d seconds\./.test(p) && p.includes('"What did you look at when the summary appeared?')) && prompts3.some((p) => p.startsWith("In the second task the participant went back from the summary 3 times.")), prompts3.length + " prompts");
    await page.selectOption("#results-file", "events");
    const ev3 = csvLines((await download(page, "#results-download")).bytes);
    check("csv", 'The "=1+1" a participant typed sits in the event log as text, not as a formula', ev3.some((l) => /,field_changed,'=1\+1,,rate$/.test(l)) && !ev3.some((l) => /,=1\+1,/.test(l)));
    await page.selectOption("#results-file", "rows");
    await tap(page, "#new-session");

    await startSession(page, "P04", 4); await tap(page, "#begin-task");
    check("task", "First trial of sequence 4 is B/Task 2", (await text(page, "#card-rate")) === "150" && (await page.inputValue("#rate-input")) === "105" && (await text(page, "#settings-primary")) === "Continue");
    await page.fill("#rate-input", "150");
    await tap(page, "#settings-primary");
    // the tab goes to the background and comes back (the browser's event is produced by hand)
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
    await wait(120);
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); document.dispatchEvent(new Event("visibilitychange")); });
    await tap(page, "#summary-edit");
    await page.fill("#rate-input", "105");
    await tap(page, "#settings-primary"); await tap(page, "#summary-start");
    r = await rows(page);
    check("measure", 'A trial right at the first press and changed to wrong after the summary falls into "made wrong after summary"', r.length === 3 && r[2].firstCorrect === true && r[2].correct === false && r[2].firstRate === "150" && r[2].startRate === "105" && outcome(r[2]) === "made wrong after summary");
    check("measure", "A hidden tab is counted and logged as two events", r[2].hiddenCount === 1 && /tab_hidden tab_visible/.test(names(r[2])), names(r[2]));
    await tap(page, "#next-task"); await tap(page, "#begin-task");
    await page.fill("#rate-input", "120");
    await page.setViewportSize({ width: 1100, height: 700 });
    await wait(500);
    await tap(page, "#settings-primary");
    r = await rows(page);
    check("measure", 'An A trial where the mismatch was seen and fixed falls into "correct at first press"', r.length === 4 && r[3].version === "A" && r[3].correct === true && r[3].firstCorrect === true && outcome(r[3]) === "correct at first press" && r[3].firstChangeMs !== null && r[3].firstChangeMs < r[3].ms);
    check("measure", "A window resized during a task is logged; the row keeps the size at the start of the task", r[3].viewport === "1280x720" && r[3].events.some((e) => e.e === "window_resized" && e.d === "1100x700 side by side"), JSON.stringify(r[3].events.filter((e) => e.e === "window_resized")));
    await page.setViewportSize({ width: 1280, height: 720 });
    await tap(page, "#open-results");
    const extra4 = await page.evaluate(() => [...document.querySelectorAll("#extras-table tbody tr")].map((tr) => tr.innerText.replace(/\s+/g, " ")));
    const prompts4 = await page.evaluate(() => [...document.querySelectorAll("#debrief-prompts .prompt")].map((p) => p.innerText.replace(/\s+/g, " ")));
    check("results", "The additional measures show the trial that was made wrong and the one that was fixed", extra4[0].includes("made wrong after summary") && extra4[1].includes("correct at first press"), extra4[0]);
    check("debrief", "Interview: separate notes for the trial made wrong, the trial fixed, and the hidden tab", prompts4.some((p) => p.startsWith("In the first task the values matched the card when the summary first opened.")) && prompts4.some((p) => p.startsWith("In the first task the tab was hidden 1 time.")) && prompts4.some((p) => p.startsWith("In the second task the values were corrected before the first press.")), prompts4.length + " notes");
    await tap(page, "#new-session");
    check("setup", "The hint stays while the four sequences are not used equally; the counters count sessions", (await text(page, "#order-count-3")) === "1 session on this device" && (await text(page, "#order-count-4")) === "1 session on this device" && (await text(page, "#order-advice")) === "Least used so far: A/Task 1 then B/Task 2 and B/Task 1 then A/Task 2.");

    await startSession(page, "P05", 1); await tap(page, "#begin-task");
    const asked = [];
    page.on("dialog", (d) => { asked.push(d.type()); d.accept(); });
    await page.reload();
    check("flow", "If the page is reloaded during a real session, the browser asks first", asked.join() === "beforeunload", asked.join() || "nothing was asked");
    check("flow", "A reload in the middle of a task returns to the main page; the unfinished task leaves no record", (await visible(page, "#screen-setup")) && (await rows(page)).length === 4);
    harvest.push(...(await rows(page)));
    allErrors.push(...errors);
    await ctx.close();
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[4] Participant screens in Turkish (session = B/Task 1 -> A/Task 2)");
  {
    const { ctx, page, errors } = await open(browser, URL);
    await page.check("#lang-tr");
    await startSession(page, "T01", 2);
    const blindSeen = { ready: await blind(page) };
    check("tr", "Turkish ready screen: position, heading and footer", (await text(page, "#ready-position")) === "Sıradaki görev: 1 / 2" && (await text(page, "#ready-title")) === "Hazır olduğunuzda başlayın" && (await text(page, "#begin-task")) === "Göreve başla" && (await text(page, ".foot")) === "Eğitim simülasyonu");
    check("tr", "The participant screens are marked as Turkish for screen readers", (await page.getAttribute("#screen-ready", "lang")) === "tr" && (await page.getAttribute("#screen-task", "lang")) === "tr" && (await page.getAttribute("#foot", "lang")) === "tr");
    await tap(page, "#begin-task");
    const trText = await flat(page, "body");
    blindSeen.task = await blind(page);
    check("tr", "The Turkish card instruction is the neutral sentence of the brief", (await text(page, ".card-instr")) === "Pompayı görev kartındaki değerlere göre ayarlayın ve başlatın.");
    check("tr", "The whole text of the Turkish task screen; nothing is left in English", trText === TASK_SCREEN_TR + " Devam Beklemede Yelkovan kurgusal eğitim pompası Eğitim simülasyonu", JSON.stringify(trText));
    const geomTr = { rate: await rect(page, "#rate-input"), volume: await rect(page, "#volume-input"), primary: await rect(page, "#settings-primary"), pump: await rect(page, "#task-pump") };
    check("tr", "Pump, fields and primary button sit in the same place in both languages", JSON.stringify(geomTr) === JSON.stringify(pumpGeometryEn), geomTr.primary);
    await page.screenshot({ path: path.join(SHOTS, "09_task_turkish.png") });
    await wait(GUARD);
    await page.fill("#rate-input", "12.5");
    await page.click("#settings-primary");
    check("tr", "Turkish screens take a decimal comma: a point is refused, with the reason in Turkish", (await text(page, "#rate-error")) === "Nokta kullanılamaz. Ondalık için virgül yazın (örnek: 12,5)." && !(await visible(page, "#view-summary")));
    await page.fill("#rate-input", "");
    await page.click("#settings-primary");
    check("tr", "The other messages are Turkish too", (await text(page, "#rate-error")) === "Bu alan boş. Sıfırdan büyük bir sayı girin.");
    await page.fill("#rate-input", "12,50");
    await page.click("#settings-primary");
    check("tr", "A value typed with a comma shows with a comma on the summary (12,5 mL/saat)", (await flat(page, "#view-summary")) === "Özet Akış hızı 12,5 mL/saat Verilecek toplam hacim 240 mL Düzenle Başlat", JSON.stringify(await flat(page, "#view-summary")));
    blindSeen.summary = await blind(page);
    await tap(page, "#summary-edit");
    await page.fill("#rate-input", "120");
    await tap(page, "#settings-primary"); await tap(page, "#summary-start");
    check("tr", 'After the first task only "Görev tamamlandı" and "Sonraki göreve geç" are shown', (await text(page, "main")) === "Görev tamamlandı\nSonraki göreve geç", JSON.stringify(await text(page, "main")));
    blindSeen.done = await blind(page);
    let r = await rows(page);
    check("tr", "The row stores numbers in one form whatever the language: 12,5 is kept as 12.5", r.length === 1 && r[0].lang === "tr" && r[0].firstRate === "12.5" && r[0].startRate === "120" && r[0].correct === true && outcome(r[0]) === "corrected after summary" && r[0].invalidAttempts === 2);
    check("tr", "The log keeps the typed text as typed and the accepted value in the stored form", r[0].events.some((e) => e.e === "field_changed" && e.r === "12,50") && r[0].events.some((e) => e.e === "summary_opened" && e.r === "12.5") && r[0].events.filter((e) => e.e === "invalid_entry").map((e) => e.d).join(" | ") === "rate: wrong decimal mark | rate: empty");
    await tap(page, "#next-task");
    check("tr", "Second ready screen in Turkish (2 / 2)", (await text(page, "#ready-position")) === "Sıradaki görev: 2 / 2");
    await tap(page, "#begin-task");
    check("tr", 'Second trial is A/Task 2 and the button says "Başlat"', (await text(page, "#card-rate")) === "150" && (await page.inputValue("#rate-input")) === "105" && (await text(page, "#settings-primary")) === "Başlat");
    await tap(page, "#settings-primary");
    blindSeen.end = await blind(page);
    check("tr", "Turkish end screen", (await flat(page, "main")) === "Görev tamamlandı İki görev de bitti, teşekkürler. Lütfen araştırmacıya haber verin. Araştırmacı ekranı");
    check("tr", "No Turkish participant screen shows a version, a score or the hypothesis", Object.values(blindSeen).every(Boolean), JSON.stringify(blindSeen));
    await tap(page, "#open-results");
    r = await rows(page);
    check("tr", "The researcher's screen stays in English and names the participant language", (await text(page, "#results-title")) === "Session results" && (await text(page, "#results-lead")) === "Participant T01, sequence B/Task 1 then A/Task 2, participant screens in Turkish." && (await text(page, ".foot")) === "Training simulation");
    const promptsTr = await page.evaluate(() => [...document.querySelectorAll("#debrief-prompts .prompt")].map((p) => p.innerText.replace(/\s+/g, " ")));
    check("tr", "The interview questions are in the participant's language; the notes for the researcher are in English", (await text(page, "#debrief-questions li")) === "Pompayı genel olarak nasıl buldunuz?" && promptsTr.some((p) => p.startsWith("In the second task the pump was started at 105 mL/h and 300 mL. The card said 150 mL/h and 300 mL.") && p.includes("“Pompayı başlatmadan hemen önce nelere baktınız?”") && p.includes("Ardından: “Pompa 105 mL/saat ve 300 mL ile başladı, kartta 150 mL/saat ve 300 mL yazıyordu.")) && promptsTr.some((p) => p.includes("“Özet ekranından geri döndüğünüz anı anlatır mısınız?")), promptsTr[promptsTr.length - 1]);
    const trCsv = csvLines((await download(page, "#results-download")).bytes);
    check("tr", "The CSV of a Turkish session has the same English columns and marks the language", trCsv[0] === HEADER && trCsv[1].startsWith("T01,1,B,1,120,240,102,240,120,240,yes,") && trCsv[1].includes(",12.5,240,no,") && trCsv[1].endsWith(",2,0,0,1280x720,side by side,tr,v1.2,not asked") && trCsv[2].endsWith(",0,0,0,1280x720,side by side,tr,v1.2,not asked"), trCsv[1]);
    await page.selectOption("#results-format", "excel");
    const trExcel = csvLines((await download(page, "#results-download")).bytes);
    check("tr", "In the semicolon format the same value is written with a decimal comma (12,5)", trExcel[1].includes(";12,5;240;no;"), trExcel[1]);
    await page.selectOption("#results-format", "code");
    await tap(page, "#new-session");
    check("tr", "The choice of language is kept for the next session and after a reload", (await page.isChecked("#lang-tr")));
    await page.reload();
    check("tr", "After a reload the language choice is still Turkish and the page is still English", (await page.isChecked("#lang-tr")) && (await text(page, "#setup-title")) === "Infusion pump simulator" && (await text(page, ".foot")) === "Training simulation");
    await tap(page, "#demo-start");
    check("tr", "The demo follows the chosen language", (await text(page, "#ready-position")) === "Demo görevi" && (await text(page, "#begin-task")) === "Göreve başla");
    harvest.push(...r);
    allErrors.push(...errors);
    await ctx.close();
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[5] Download paths and a browser without persistent storage");
  {
    const quick = async (page, code) => {
      await startSession(page, code, 1); await tap(page, "#begin-task"); await tap(page, "#settings-primary");
      await tap(page, "#next-task"); await tap(page, "#begin-task"); await tap(page, "#settings-primary"); await tap(page, "#summary-start"); await tap(page, "#open-results");
    };
    // The published page: the platform's download capability
    let s = await open(browser, URL, { init: () => { window.claude = { use: async (name) => (name === "downloads" ? { save: async (req) => { window.__saved = { filename: req.filename, type: Object.prototype.toString.call(req.data), text: await req.data.text() }; return { status: "saved" }; } } : null) }; } });
    await quick(s.page, "P77");
    await s.page.click("#results-download"); await wait(200);
    const saved = await s.page.evaluate(() => window.__saved);
    check("dl", "Platform download capability: save({filename, data}) is called with a Blob holding the header and two lines", !!saved && saved.filename === "infusion-pilot_P77.csv" && saved.type === "[object Blob]" && saved.text.split("\r\n").length === 4 && (await text(s.page, "#results-status")) === "CSV saved.", saved && saved.filename);
    await s.page.selectOption("#results-file", "events");
    await s.page.click("#results-download"); await wait(200);
    const saved2 = await s.page.evaluate(() => window.__saved);
    check("dl", "The event log is saved the same way", !!saved2 && saved2.filename === "infusion-pilot_P77_events.csv" && saved2.text.includes(",pump_started,"), saved2 && saved2.filename);
    harvest.push(...(await rows(s.page)));
    allErrors.push(...s.errors); await s.ctx.close();

    s = await open(browser, URL, { init: () => { window.claude = { use: async () => ({ save: async () => { throw { code: "declined", message: "no" }; } }) }; } });
    await quick(s.page, "P78"); await s.page.click("#results-download"); await wait(200);
    check("dl", "If the download is declined, the status line says so", (await text(s.page, "#results-status")) === "Download cancelled.");
    allErrors.push(...s.errors); await s.ctx.close();

    s = await open(browser, URL, { init: () => { window.claude = { use: async () => null }; } });
    await quick(s.page, "P79"); await s.page.click("#results-download"); await wait(200);
    check("dl", "Without the capability, copying is offered instead", (await text(s.page, "#results-status")).startsWith("Files cannot be downloaded in this view."));
    await s.ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
    await s.page.click("#results-copy"); await wait(150);
    const clip = await s.page.evaluate(() => navigator.clipboard.readText());
    check("dl", '"Copy CSV" puts the content on the clipboard', clip.split(/\r?\n/).filter(Boolean).length === 3 && (await text(s.page, "#results-status")) === "CSV content copied to the clipboard.");
    allErrors.push(...s.errors); await s.ctx.close();

    // No persistent storage
    s = await open(browser, URL, { init: () => { Storage.prototype.setItem = function () { throw new DOMException("denied", "SecurityError"); }; } });
    check("store", "Without persistent storage the main page warns", await visible(s.page, "#storage-banner"));
    await quick(s.page, "P80");
    check("store", "A session still completes without persistent storage; the results screen warns and shows two rows", (await visible(s.page, "#results-banner")) && (await s.page.locator("#results-table tbody tr").count()) === 2);
    await s.page.selectOption("#noticed-1", "no");
    const d = await download(s.page, "#results-download");
    const dLines = csvLines(d.bytes);
    check("store", "Without persistent storage the CSV still downloads, and the coding goes into the file", dLines.length === 4 && dLines[1].endsWith(",no") && (await flat(s.page, "#debrief-coding")).includes("Kept on this page only"));
    await tap(s.page, "#new-session");
    check("store", "Without persistent storage the records are listed for as long as the page stays open", (await s.page.locator("#records-table tbody tr").count()) === 2);
    allErrors.push(...s.errors); await s.ctx.close();

    // The HTML file opened on its own (file://)
    s = await open(browser, "file://" + DIST);
    await quick(s.page, "P90");
    const f = await download(s.page, "#results-download");
    check("dl", "The HTML file opened on its own also runs a session and downloads the CSV", f.name === "infusion-pilot_P90.csv" && csvLines(f.bytes).length === 4);
    harvest.push(...(await rows(s.page)));
    allErrors.push(...s.errors); await s.ctx.close();
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[6] Layout");
  for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080], [1024, 768], [800, 700], [720, 700], [600, 800], [390, 844]]) {
    const { ctx, page, errors } = await open(browser, URL, { context: { viewport: { width: w, height: h } } });
    const m0 = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    check("layout", w + "x" + h + ": no sideways overflow on the main page", m0.sw <= m0.cw, JSON.stringify(m0));
    const desktop = w >= 720;
    await startSession(page, "L" + w, 2);
    if (desktop) {
      await tap(page, "#begin-task");
    } else {
      check("layout", w + "x" + h + ": if card and pump do not fit side by side, a real session does not start and the reason is given", (await visible(page, "#screen-setup")) && (await text(page, "#window-error")).startsWith("The window is " + w + " pixels wide.") && (await rows(page)).length === 0, await text(page, "#window-error"));
      await tap(page, "#demo-start"); await tap(page, "#begin-task");
      await page.fill("#rate-input", "120"); await tap(page, "#settings-primary");
      check("layout", w + "x" + h + ": the demo also runs in a narrow window", await visible(page, "#screen-reveal"));
      await tap(page, "#reveal-again"); await tap(page, "#begin-task");
    }
    const m = await page.evaluate(() => { const c = document.querySelector(".card").getBoundingClientRect(), p = document.querySelector("#task-pump").getBoundingClientRect(), f = document.querySelector(".foot").getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight, cardRight: c.right, pumpLeft: p.left, cardBottom: c.bottom, pumpTop: p.top, pumpBottom: p.bottom, footBottom: f.bottom }; });
    const okNoX = m.sw <= m.cw;
    if (desktop) check("layout", w + "x" + h + ": card on the left, pump on the right; no scrolling in either direction", okNoX && m.cardRight < m.pumpLeft && m.sh <= m.ch, JSON.stringify({ sh: m.sh, ch: m.ch }));
    else check("layout", w + "x" + h + ": card above, pump below; no sideways overflow", okNoX && m.cardBottom <= m.pumpTop, JSON.stringify({ sw: m.sw, cw: m.cw }));
    await page.screenshot({ path: path.join(SHOTS, "task_" + w + "x" + h + ".png"), fullPage: !desktop });
    await tap(page, "#settings-primary");
    const m2 = await page.evaluate(() => { const d = document.querySelector("#task-pump .display").getBoundingClientRect(), a = document.querySelector("#summary-start").getBoundingClientRect(), e = document.querySelector("#summary-edit").getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, inside: a.right <= d.right - 8 && e.left >= d.left + 8 && e.right < a.left }; });
    check("layout", w + "x" + h + ": no sideways overflow on the summary, and both buttons are inside the screen", m2.sw <= m2.cw && m2.inside, JSON.stringify(m2));
    if (desktop) {
      await tap(page, "#summary-start");
      const row = (await rows(page))[0];
      check("layout", w + "x" + h + ': the row records the window size and the "side by side" layout', row.viewport === w + "x" + h && row.layout === "side by side", row.viewport + " " + row.layout);
      harvest.push(row);
    } else {
      await page.screenshot({ path: path.join(SHOTS, "summary_" + w + "x" + h + ".png"), fullPage: true });
    }
    allErrors.push(...errors);
    await ctx.close();
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[7] Demo");
  {
    const { ctx, page, errors } = await open(browser, URL);
    check("demo", "The top of the main page does not give the mismatch away", !/102|105|120|150|mismatch/.test(await text(page, ".doors")) && !/102|105|120|150|mismatch/.test(await text(page, ".masthead")));
    await tap(page, "#demo-start");
    check("demo", 'The ready screen of the demo says "Demo task"', (await visible(page, "#screen-ready")) && (await text(page, "#ready-position")) === "Demo task");
    await tap(page, "#begin-task");
    const demoTask = await flat(page, "#screen-task");
    check("demo", "The task screen of the demo is the participant's screen (A/Task 1)", demoTask === TASK_SCREEN_EN + " Start Standby Yelkovan fictional training pump", JSON.stringify(demoTask));
    await tap(page, "#settings-primary");
    check("demo", "The end of the demo says what happened: card, pump, started value, class", (await visible(page, "#screen-reveal")) && (await text(page, "#reveal-title")) === "The pump started with a value that is not on the card" && (await flat(page, "#reveal-lead")).startsWith("The task card said 120 mL/h. The pump opened with 102 mL/h") && (await flat(page, "#reveal-facts")).includes("You started the pump at 102 mL/h and 240 mL.") && (await flat(page, "#reveal-facts")).includes("Class in the record: started wrong."), await text(page, "#reveal-title"));
    check("demo", "The demo saves nothing", (await rows(page)).length === 0 && (await page.evaluate((k) => localStorage.getItem(k), KEY)) === null);
    await page.screenshot({ path: path.join(SHOTS, "08_demo_end.png") });
    await tap(page, "#reveal-again"); await tap(page, "#begin-task");
    check("demo", '"Try the other version" opens the version with a summary (B/Task 2)', (await text(page, "#card-rate")) === "150" && (await page.inputValue("#rate-input")) === "105" && (await text(page, "#settings-primary")) === "Continue");
    await tap(page, "#settings-primary"); await tap(page, "#summary-edit");
    await page.fill("#rate-input", "150");
    await tap(page, "#settings-primary"); await tap(page, "#summary-start");
    check("demo", "A demo corrected after the summary is described with the right class", (await text(page, "#reveal-title")) === "You fixed the mismatch after the summary" && /The summary was open for \d+\.\d seconds, and you went back to edit 1 time\./.test(await flat(page, "#reveal-facts")), await text(page, "#reveal-title"));
    await tap(page, "#reveal-home");
    check("demo", '"Back to the main page" returns without leaving a record', (await visible(page, "#screen-setup")) && (await text(page, "#records-summary")) === "No records yet." && (await rows(page)).length === 0);
    const asked = [];
    page.on("dialog", (d) => { asked.push(d.type()); d.accept(); });
    await tap(page, "#demo-start"); await tap(page, "#begin-task");
    await page.reload();
    check("demo", "During a demo the page reloads without asking", asked.length === 0 && (await visible(page, "#screen-setup")));
    await startSession(page, "P60", 1);
    check("demo", "After a demo a real session starts as usual", (await text(page, "#ready-position")) === "Next task: 1 of 2");
    allErrors.push(...errors);
    await ctx.close();
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[8] Records of version 1.0, and a failing self-test");
  {
    const legacy = { nextSession: 5, rows: [
      { session: 3, seq: 2, code: "E07", position: 1, version: "B", task: 1, targetRate: "120", targetVolume: "240", initialRate: "102", initialVolume: "240", startRate: "120", startVolume: "240", correct: true, seconds: 12.4, editReturns: 1 },
      { session: 3, seq: 2, code: "E07", position: 2, version: "A", task: 2, targetRate: "150", targetVolume: "300", initialRate: "105", initialVolume: "300", startRate: "12,5", startVolume: "300", correct: false, seconds: 7, editReturns: null }
    ] };
    let s = await open(browser, URL, { init: "localStorage.setItem(" + JSON.stringify(OLD_KEY) + ", " + JSON.stringify(JSON.stringify(legacy)) + ");" });
    let r = await rows(s.page);
    check("legacy", "The two rows of version 1.0 are copied into the new store; time becomes milliseconds, a decimal comma becomes a point", r.length === 2 && r[0].legacy === true && r[0].ms === 12400 && r[1].ms === 7000 && r[1].startRate === "12.5" && r[0].software === "v1.0" && r[0].lang === "tr" && (await text(s.page, "#records-summary")) === "1 session, 2 task rows, in the order they were recorded.");
    check("legacy", "The old store is left untouched", (await s.page.evaluate((k) => localStorage.getItem(k), OLD_KEY)) === JSON.stringify(legacy));
    const old = csvLines((await download(s.page, "#records-download")).bytes);
    check("legacy", "CSV of old rows: the brief's columns are filled, newer columns are empty, language tr, version v1.0", old[1] === "E07,1,B,1,120,240,102,240,120,240,yes,12.400,1" + ",".repeat(13) + "tr,v1.0," && old[2] === "E07,2,A,2,150,300,105,300,12.5,300,no,7.000,not applicable" + ",".repeat(13) + "tr,v1.0," && old[1].split(",").length === 28, old[2]);
    await s.page.fill("#code-input", "e07"); await s.page.check("#order-1"); await tap(s.page, "#start-session");
    check("legacy", "A code from the old records cannot be used again", (await text(s.page, "#code-error")).startsWith("This code is already recorded on this device"));
    await startSession(s.page, "E08", 1); await tap(s.page, "#begin-task"); await tap(s.page, "#settings-primary");
    r = await rows(s.page);
    check("legacy", "A new session continues above the old session numbers, and its row has a log", r.length === 3 && r[2].session === 5 && r[2].legacy === undefined && r[2].events.length === 3);
    harvest.push(r[2]);
    allErrors.push(...s.errors); await s.ctx.close();

    // A page whose self-test is broken: the field limit is raised to 7 characters
    const broken = html.toString("utf8").replace('id="rate-input" type="text" inputmode="decimal" maxlength="6"', 'id="rate-input" type="text" inputmode="decimal" maxlength="7"');
    s = await open(browser, URL, { route: (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: broken }) });
    check("self", "On a broken page the self-test catches it", broken !== html.toString("utf8") && /^\d+ of \d+ tests passed A test failed/.test(await flat(s.page, "#selftest-summary")) && (await s.page.locator("#selftest-table .tag.fail").count()) === 1, await flat(s.page, "#selftest-summary"));
    await startSession(s.page, "P70", 1);
    check("self", "If the self-test fails, a real session does not start", (await visible(s.page, "#screen-setup")) && (await text(s.page, "#window-error")).startsWith("The self-test failed in this browser") && (await rows(s.page)).length === 0);
    await s.ctx.close();

    // A browser that rounds its clock to 100 ms (as some privacy settings do)
    s = await open(browser, URL, { init: () => { const real = performance.now.bind(performance); performance.now = () => Math.floor(real() / 100) * 100; } });
    const coarse = await flat(s.page, "#selftest-summary");
    await s.page.evaluate(() => { document.querySelector("#valid-title").closest("section").querySelector("details").open = true; });
    const failedName = await s.page.evaluate(() => [...document.querySelectorAll("#selftest-table tbody tr")].filter((tr) => tr.querySelector(".tag.fail")).map((tr) => tr.children[0].innerText).join(" | "));
    await startSession(s.page, "P71", 1);
    check("self", "In a browser that rounds its clock to 100 ms the self-test catches it and no session starts", /A test failed/.test(coarse) && /^The browser clock moves in steps of 2 ms or less \(measured step: (100 ms|coarser than 40 ms)\)$/.test(failedName) && (await visible(s.page, "#screen-setup")) && (await text(s.page, "#window-error")).startsWith("The self-test failed in this browser"), failedName);
    await s.ctx.close();
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[9] The text of the page");
  {
    const { ctx, page, errors } = await open(browser, URL);
    const body = await page.evaluate(() => document.querySelector("#screen-setup").innerText);
    const cited = [...new Set([...body.matchAll(/\[(\d+(?:,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(/,\s*/).map(Number)))].sort((a, b) => a - b);
    const refs = await page.locator(".refs li").count();
    check("text", "Every source cited in the text is in the list, and every source in the list is cited", refs === 21 && cited.length === 21 && cited[0] === 1 && cited[20] === 21, "cited: " + cited.join(","));
    check("text", "No name or model of a real pump appears; the device name is labelled as fictional", !/SP-01|SP-200|Alaris|Baxter|B\. ?Braun|Fresenius|Hospira|Medtronic|Mindray|SLGO/i.test(body) && (await text(page, "#pump-name")).replace(/\s+/g, " ") === "Yelkovan fictional training pump");
    check("text", "No drug name, patient detail or dose calculation on the page", !/heparin|insulin|insülin|morphine|morfin|mg\/kg|patient name|hasta adı/i.test(body));
    check("text", "The data dictionary explains all 28 columns of the CSV", await page.evaluate((header) => { const t = document.querySelector("#dict-title").closest("section").innerText; return header.split(",").every((c) => t.includes(c)); }, HEADER));
    check("text", "The event dictionary explains all eleven event types of the log", await page.evaluate(() => { const t = document.querySelector("#dict-title").closest("section").innerText; return ["task_begin", "screen_painted", "field_changed", "invalid_entry", "summary_opened", "back_to_edit", "press_ignored", "tab_hidden", "tab_visible", "window_resized", "pump_started"].every((e) => t.includes(e)); }));
    check("text", "The prose has no long dash and no typographic quotation marks left over from a draft", !/[\u2014\u201C\u201D\u2018\u2019]/.test(body), (body.match(/[\u2014\u201C\u201D\u2018\u2019]/g) || []).join(""));
    const toc = await page.evaluate(() => ({
      entries: [...document.querySelectorAll(".contents a")].map((a) => { const h = document.querySelector(a.getAttribute("href")); return [a.innerText.trim(), h ? h.innerText.trim() : ""]; }),
      headings: [...document.querySelectorAll("#screen-setup .block > h2")].map((h) => h.innerText.trim())
    }));
    check("text", "The contents list names every section of the page in order, and each entry points at its heading", toc.headings.length === 9 && toc.entries.length === 9 && toc.entries.every((entry, i) => entry[0] === toc.headings[i] && entry[1] === toc.headings[i]), toc.entries.map((entry) => entry[0]).join(" | "));
    await page.click('.contents a[href="#limits-title"]');
    const tocTop = await page.evaluate(() => Math.round(document.querySelector("#limits-title").getBoundingClientRect().top));
    check("text", "Choosing an entry of the contents list brings its section to the top of the window", tocTop >= 0 && tocTop <= 60 && (await visible(page, "#screen-setup")), tocTop + " px from the top");
    const placeholders = (body.match(/…/g) || []).length;
    if (FINAL) {
      const v = JSON.parse(fs.readFileSync(path.resolve(__dirname, "validation.json"), "utf8"));
      const section = await page.evaluate(() => document.querySelector("#valid-title").closest("section").innerText.replace(/\s+/g, " "));
      check("text", "The numbers in the Validation section come from the test output; none is typed by hand or left empty", placeholders === 0 && section.includes("at most " + v.timing_max + " ms") && section.includes(v.e2e_passed + " of " + v.e2e_total + " passed") && section.includes(v.replay_rows + " rows, no difference") && section.includes(v.selftests + " of " + v.selftests + " passed") && v.selftests === selfTests, "self-tests " + selfTests);
    } else {
      check("text", "In a draft build the validation numbers are left empty (the final build fills them from the test output)", placeholders > 10, placeholders + " empty slots");
    }
    allErrors.push(...errors);
    await ctx.close();
  }

  /* ------------------------------------------------------------------ */
  console.log("\n[10] Every row recomputed from its event log");
  {
    const problems = harvest.flatMap((row) => replay(row).problems);
    const classes = {};
    harvest.forEach((row) => { const c = outcome(row); classes[c] = (classes[c] || 0) + 1; });
    check("replay", "The times, counters and values of every collected row were recomputed from its own log with separate code; no difference", harvest.length >= 15 && problems.length === 0, harvest.length + " rows" + (problems.length ? "; " + problems.slice(0, 4).join(" | ") : ""));
    check("replay", "The recomputed rows include all four outcome classes", Object.keys(classes).length === 4, JSON.stringify(classes));
    check("replay", "The logs cover versions A and B, both tasks, all four sequences and both languages", ["A", "B"].every((v) => harvest.some((x) => x.version === v)) && [1, 2].every((t) => harvest.some((x) => x.task === t)) && [1, 2, 3, 4].every((q) => harvest.some((x) => x.seq === q)) && ["en", "tr"].every((l) => harvest.some((x) => x.lang === l)));
  }

  check("console", "No console error in any run", allErrors.length === 0, allErrors.slice(0, 3).join(" | ") || "0 errors");

  const version = browser.version();
  await browser.close();
  server.close();
  const failed = results.filter((r) => !r.pass);
  console.log("\n" + (results.length - failed.length) + " of " + results.length + " checks passed" + (failed.length ? "\nFAILED:\n" + failed.map((f) => " - " + f.name + (f.detail ? " [" + f.detail + "]" : "")).join("\n") : ""));
  fs.writeFileSync(path.join(OUT, "e2e.json"), JSON.stringify({ passed: results.length - failed.length, total: results.length, selftests: selfTests, replay: harvest.length, browser: version, final: FINAL, results }, null, 1));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error("TEST CRASHED:", e); process.exit(2); });
