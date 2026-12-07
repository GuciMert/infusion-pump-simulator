// node tests/e2e.js : every bed in a real browser, the right way and the wrong way, with the clock driven by hand.
// Needs playwright (npm install) and writes screenshots to docs/screenshots when SHOTS=1.
const path = require("path"), launch = require("./browser.js");
const FILE = "file://" + path.join(__dirname, "..", "index.html");
let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) pass++; else { fail++; console.log("FAIL", what); } };

(async () => {
  const b = await launch(), pg = await b.newPage({ viewport: { width: 1320, height: 900 } });
  const errs = []; pg.on("pageerror", (e) => errs.push(String(e))); pg.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await pg.goto(FILE);
  await pg.evaluate(() => {
    window.T = {
      keys: (s) => { for (const k of s.split(" ")) Sim.key(k); },
      acts: (s) => { for (const a of s.split(" ")) Sim.act(a); },
      choose: (i) => document.querySelector('[data-c="' + i + '"]').click(),
      setup: () => T.acts("label hang prime door connect clamp"),
      marks: (tone) => Sim.state().marks.filter((m) => m.tone === tone).map((m) => m.text),
      st: () => { const S = Sim.state(), p = S.pump; return { t: S.t, alarm: p.alarm, on: p.on, running: p.running, rate: p.rate, dose: p.dose, bag: p.bag, screen: S.screen, entry: S.entry, v: S.pat.v, kink: p.kink, over: S.over, leak: S.leak, card: S.card && S.card.title, started: S.started, ghost: p.ghost, primed: p.primed, mains: p.mains }; }
    };
  });
  const run = (fn, arg) => pg.evaluate(fn, arg);
  const st = () => run(() => T.st());

  // the model table on the page agrees with itself
  ok(await pg.locator("#selfRows tr").count() >= 12, "self-test rows are printed");
  ok(await pg.locator("#selfRows .fail").count() === 0, "no self-test row differs");
  ok(await pg.locator(".bed").count() === 13, "thirteen beds to pick from");

  // Bed 4, done properly: setup, start, kink handled safely, titration when the patient gets worse
  await run(() => { Sim.begin("n1", true); T.keys("start"); });
  ok((await st()).started === false, "Start with nothing programmed does not start the clock");
  await run(() => { T.setup(); T.keys("1 7 0 enter 0 . 1 enter enter enter start"); Sim.advance(10); });
  let s = await st();
  ok(s.running && Math.abs(s.rate - 13.125) < 1e-9 && !s.alarm, "n1 runs at 13.1 mL/h with no alarm");
  ok(s.v.map > 65 && s.v.map < 80, "n1 MAP reaches the target on 0.1 µg/kg/min, got " + s.v.map);
  await run(() => Sim.advance(15)); s = await st();
  ok(s.alarm === "occlusion" && !s.running, "the kink raises a downstream occlusion alarm");
  await run(() => { T.acts("check"); T.choose(1); T.keys("clear"); T.acts("clamp"); T.keys("start"); Sim.advance(5); }); s = await st();
  ok(s.running && !s.kink && !s.alarm, "clamp, release, straighten, unclamp, restart: running again");
  ok((await run(() => T.marks("bad"))).length === 0, "no harm recorded on the safe path");
  await run(() => Sim.advance(18)); s = await st();
  ok(s.v.map < 65, "when the patient gets sicker the same dose no longer holds 65, got " + s.v.map);
  await run(() => { T.keys("dose 0 . 2 enter enter"); Sim.advance(10); }); s = await st();
  ok(s.dose === 0.2 && s.running && s.v.map > 65, "titrated to 0.2 without stopping, MAP back over 65");
  await run(() => Sim.advance(60)); s = await st();
  ok(s.over && await pg.locator("#debrief").isVisible(), "the shift ends and the debrief opens");
  ok(await pg.locator("#debrief .tag.bad").count() === 0 && await pg.locator("#debrief .tag.good").count() >= 1, "clean debrief for the careful nurse");
  ok(await pg.locator("#debrief svg polyline").count() === 1, "the debrief has a chart");

  // Bed 4, the careless way: skipped steps alarm, the kink is yanked straight
  await run(() => { Sim.begin("n1", true); T.acts("hang"); T.keys("1 7 0 enter 0 . 1 enter enter enter start"); Sim.advance(1); });
  ok((await st()).alarm === "notset", "no set in the pump: alarm");
  await run(() => { T.keys("clear"); T.acts("door"); T.keys("start"); Sim.advance(1); });
  ok((await st()).alarm === "air", "unprimed line: air alarm");
  await run(() => { T.keys("clear"); T.acts("door prime door connect"); T.keys("start"); Sim.advance(3); });
  ok((await st()).alarm === "occlusion", "roller clamp left closed: occlusion alarm");
  await run(() => { T.keys("clear"); T.acts("clamp"); });
  ok((await run(() => T.marks("bad"))).some((m) => /pressurised/.test(m)), "opening the clamp on a pressurised line is recorded as a bolus");
  await run(() => { T.keys("start"); Sim.advance(25); T.acts("check"); T.choose(0); });
  ok((await run(() => T.marks("bad"))).some((m) => /straightened while it was open/.test(m)), "straightening an open kinked line is recorded as a bolus");

  // Bed 2: the decimal key
  await run(() => { Sim.begin("n3", true); T.setup(); T.keys("1 6 0 enter 0 . 1"); });
  ok((await st()).entry === "01", "the decimal press is lost: the screen shows 01");
  await run(() => { T.keys("enter enter"); });
  ok(/112\.5 mL\/h/.test(await pg.locator("#lcd").innerText()), "the review screen shows the tenfold rate");
  await run(() => { T.keys("enter start"); });
  ok((await run(() => T.marks("bad"))).some((m) => /10 times the ordered dose/.test(m)), "starting it is recorded as ten times the order");
  await run(() => { Sim.advance(5); T.keys("dose 0 . 1 enter enter"); });
  ok((await run(() => T.marks("good"))).some((m) => /brought back to the ordered dose/.test(m)) && (await st()).dose === 0.1, "the second try at the decimal works and the correction is recorded");
  await run(() => { Sim.begin("n3", true); T.setup(); T.keys("1 6 0 enter 0 . 1 clear 0 . 1 enter enter enter start"); });
  ok((await run(() => T.marks("good"))).some((m) => /caught it before Start/.test(m)), "retyping before Start is recorded as a catch");

  // Bed 7: the bag runs dry, then the battery
  await run(() => { Sim.begin("n2", true); Sim.advance(20); }); s = await st();
  ok(s.alarm === "empty" && !s.primed && s.bag === 0, "n2 bag runs dry after 18 min");
  await run(() => Sim.advance(15));
  ok((await st()).v.map < 60, "a quarter of an hour without noradrenaline: MAP under 60");
  await run(() => { Sim.begin("n2", true); Sim.advance(5); T.keys("stop"); T.acts("hang"); T.keys("volume 2 4 0 enter start"); Sim.advance(30); }); s = await st();
  ok(s.running && !s.alarm && s.v.map > 70 && (await run(() => T.marks("good"))).some((m) => /before it ran dry/.test(m)), "changing the bag early keeps the pressure");
  await run(() => Sim.advance(10)); s = await st();
  ok(!s.mains && s.alarm === "lowbatt" && s.card === "Off to CT", "the porter unplugs the pump: battery advisory");
  await run(() => Sim.advance(15)); s = await st();
  ok(!s.on && s.alarm === "battery", "an ignored weak battery runs flat");
  await run(() => { T.acts("plug"); T.keys("power start"); Sim.advance(1); });
  ok((await st()).running, "plugged in and switched on again, it runs");

  // Bed 9: blocked line, no alarm
  await run(() => { Sim.begin("n4", true); Sim.advance(27); }); s = await st();
  ok(!s.alarm && s.running && s.ghost > 0 && s.v.map < 60, "n4: no alarm, display counting, MAP falling (" + s.v.map.toFixed(0) + ")");
  await run(() => { T.acts("check"); T.choose(1); T.acts("clamp swap"); T.choose(0); T.keys("1 9 0 enter 0 . 1 5 enter enter enter start"); T.acts("report"); Sim.advance(10); }); s = await st();
  ok(s.running && s.v.map > 65, "found, straightened, pump swapped and reprogrammed: MAP back");
  ok((await run(() => T.marks("good"))).some((m) => /taken out of use/.test(m)), "taking the faulty pump out of use is recorded");

  // Bed 12: system error, then the six-hour aPTT and the nomogram
  await run(() => { Sim.begin("h1", true); T.setup(); T.keys("2 8 0 enter 1 8 enter enter enter start"); Sim.advance(151); }); s = await st();
  ok(Math.abs(s.rate - 14.4) < 1e-9 && s.alarm === "fault", "h1: 14.4 mL/h, then system error");
  await run(() => T.keys("clear")); ok((await st()).alarm === "fault", "Clear does nothing on a system error");
  await run(() => { T.keys("power power start"); Sim.advance(7); });
  ok((await st()).alarm === "fault" && (await run(() => T.marks("bad"))).some((m) => /switched off and on/.test(m)), "off and on again: it comes back, and that is recorded");
  await run(() => { T.acts("swap"); T.choose(0); T.keys("2 8 0 enter 1 8 enter enter enter start"); Sim.advance(360 - Sim.state().t); T.acts("aptt"); Sim.advance(46); }); s = await st();
  ok(s.card && /aPTT/.test(s.card) && s.v.aptt > 70 && s.v.aptt <= 90, "aPTT comes back 45 min later in the 71 to 90 row, got " + s.v.aptt.toFixed(0));
  await run(() => T.keys("dose 1 6 enter enter"));
  ok((await run(() => T.marks("good"))).some((m) => /nomogram says down 2/.test(m)), "following the nomogram is recorded");

  // Bed 15: pounds
  await run(() => { Sim.begin("h2", true); T.setup(); T.keys("2 8 0 enter 1 8 enter enter"); });
  ok(/80 lb = 36\.3 kg/.test(await pg.locator("#lcd").innerText()), "the review screen shows the converted weight");
  await run(() => { T.keys("enter start"); Sim.advance(400); });
  ok((await run(() => T.marks("bad"))).some((m) => /0\.5 times the ordered dose/.test(m)) && (await st()).v.aptt < 46, "80 typed as pounds: half the dose, aPTT under target");
  await run(() => { Sim.begin("h2", true); T.setup(); T.keys("2 unit 8 0 enter 1 8 enter enter enter start"); });
  ok(Math.abs((await st()).rate - 14.4) < 1e-9, "switching the unit to kg gives the right rate");

  // Bed 11: wrong bag, then air and a broken free-flow clip
  await run(() => { Sim.begin("h3", true); T.acts("label"); });
  ok(/do not match/.test(await pg.locator("#card").innerText()), "the label does not match the order");
  await run(() => { T.choose(0); T.acts("hang prime door connect clamp"); T.keys("2 6 5 enter 1 8 enter enter enter start"); Sim.advance(121); });
  ok((await st()).alarm === "air" && (await run(() => T.marks("good"))).some((m) => /sent it back/.test(m)), "right bag fetched; later a true air alarm");
  await run(() => { T.keys("clear"); T.acts("clamp door prime door connect clamp"); T.keys("start"); Sim.advance(5); }); s = await st();
  ok(s.running && !s.alarm && (await run(() => T.marks("bad"))).length === 0, "clamp first, then door: air removed with no free flow");
  await run(() => { Sim.begin("h3", true); T.setup(); T.keys("2 6 5 enter 1 8 enter enter enter start"); Sim.advance(121); T.keys("clear"); });
  const bag0 = (await st()).bag;
  await run(() => { T.acts("door"); Sim.advance(1); }); s = await st();
  ok(bag0 - s.bag > 15 && (await run(() => T.marks("bad"))).some((m) => /free-flow clip/.test(m)), "door opened with the clamp open: free flow, " + (bag0 - s.bag).toFixed(0) + " mL in a minute");

  // Bed 3: the feed stops
  await run(() => { Sim.begin("i1", true); T.setup(); T.keys("3 4 enter enter enter start"); Sim.advance(181); }); s = await st();
  ok(s.card === "The feed has been stopped", "radiology tells the nurse the feed is off");
  await run(() => Sim.advance(300)); s = await st();
  ok(s.v.glucose < 4, "insulin running on without feed: glucose under 4, got " + s.v.glucose.toFixed(1));
  await run(() => { T.acts("sugar"); }); ok((await st()).v.glucose > 6.5, "10 g of glucose lifts it by about 4 mmol/L");

  // Bed 6: key bounce and the soft limit, then false air alarms
  await run(() => { Sim.begin("i2", true); T.setup(); T.keys("3 1"); });
  ok((await st()).entry === "11", "one press of 1 registers as 11");
  await run(() => T.keys("enter")); ok((await st()).screen === "soft", "11 units/h hits the soft limit");
  await run(() => { T.keys("back 1 enter enter enter start"); Sim.advance(125); }); s = await st();
  ok(s.dose === 1 && s.alarm === "air", "retyped to 1; later an air alarm");
  await run(() => T.acts("check")); ok(/no air in it anywhere/.test(await pg.locator("#card").innerText()), "checking the line finds no air");
  await run(() => { T.keys("clear start"); Sim.advance(12); }); ok((await st()).alarm === "air", "the false alarm comes back");
  await run(() => { Sim.begin("i2", true); T.keys("3 2 5"); }); ok((await st()).entry === "225", "bounce on the first digit only");
  await run(() => T.keys("enter")); ok((await st()).screen === "hard", "225 units/h is refused by the hard limit");

  // Bed 8: cracked latch
  await run(() => { Sim.begin("i3", true); Sim.advance(61); }); ok((await st()).alarm === "door", "i3: the door springs open");
  await run(() => T.acts("door")); ok((await st()).card === "The door will not stay shut", "closing it does not hold");

  // Bed 14: ten times the order at handover
  await run(() => { Sim.begin("m1", true); T.acts("double"); });
  ok(/do not say the same thing/.test(await pg.locator("#card").innerText()), "the colleague reads 10 mg/h against an order of 1");
  await run(() => { T.keys("dose 1 enter enter"); });
  ok((await run(() => T.marks("good"))).some((m) => /brought back/.test(m)), "corrected at handover");
  await run(() => { Sim.begin("m1", true); Sim.advance(480); }); s = await st();
  ok(s.over && s.v.rr < 10 && await pg.locator("#debrief .tag.bad").count() >= 1, "left alone, breathing is under 10 by the end (" + s.v.rr.toFixed(1) + ")");

  // Bed 16: infusion complete with a full bag, then the unplugged pump
  await run(() => { Sim.begin("m2", true); Sim.advance(151); }); s = await st();
  ok(s.alarm === "empty" && s.bag > 50, "m2: volume complete with " + s.bag.toFixed(0) + " mL in the bag");
  await run(() => { T.keys("clear start"); }); ok(/Set the volume/.test(await pg.locator("#lcd").innerText()), "Start asks for a volume");
  await run(() => { T.keys("volume 7 0 enter start"); Sim.advance(60); }); ok((await st()).running, "volume reset, running");
  await run(() => Sim.advance(60)); ok((await st()).alarm === "lowbatt", "unplugged by someone: low battery advisory an hour later");

  // Bed 10: leak
  await run(() => { Sim.begin("m3", true); Sim.advance(300); }); s = await st();
  ok(s.leak && !s.alarm && s.v.pain > 5, "m3: leak, no alarm, pain coming back (" + s.v.pain.toFixed(1) + ")");
  await run(() => { T.acts("check"); T.choose(0); }); ok(!(await st()).leak, "found and tightened");

  // every bed survives a shift with nobody touching anything, with its own random timing
  for (const id of await run(() => Sim.beds)) {
    await run((x) => { Sim.begin(x); if (!Sim.state().started) { T.setup(); Sim.state().pump.on = true; Sim.finish(); } else Sim.advance(1000); }, id);
    ok(await pg.locator("#debrief h2").isVisible(), id + " reaches its debrief");
  }

  // a human clicking, with the real clock: pick a bed, press keys, see time pass
  await run(() => { document.querySelector('[data-go=""]').click(); });
  await pg.click('[data-go="m2"]'); await pg.click('[data-speed="4"]'); await pg.waitForTimeout(1200);
  ok((await st()).t > 5, "the clock runs by itself at 4x");
  await pg.click('[data-k="stop"]'); ok(!(await st()).running && /Paused/.test(await pg.locator("#lcd").innerText()), "the Stop key on the panel pauses the pump");
  await pg.click('[data-k="start"]'); ok((await st()).running, "and Start runs it again");
  await pg.click("#a-assess"); ok(/Pain score/.test(await pg.locator("#card").innerText()), "looking at the patient reports a pain score");

  // nothing wider than the window, at three widths
  for (const w of [1320, 900, 390]) {
    await pg.setViewportSize({ width: w, height: 900 });
    ok(await run(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll at " + w + " px");
  }
  ok(errs.length === 0, "no errors in the console: " + errs.join(" | "));

  if (process.env.SHOTS) {
    const out = path.join(__dirname, "..", "docs", "screenshots"); require("fs").mkdirSync(out, { recursive: true });
    await pg.setViewportSize({ width: 1320, height: 1000 });
    await run(() => { Sim.begin("n1", true); T.setup(); T.keys("1 7 0 enter 0 . 1 enter enter enter start"); Sim.advance(23); });
    await pg.waitForTimeout(2500); await pg.locator("#run").screenshot({ path: path.join(out, "bedside.png") });
    await run(() => { T.acts("check"); T.choose(1); T.keys("clear"); T.acts("clamp"); T.keys("start"); Sim.advance(70); });
    await pg.waitForTimeout(300); await pg.locator("#debrief").screenshot({ path: path.join(out, "debrief.png") });
  }
  await b.close();
  console.log(pass + " checks passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
})();
