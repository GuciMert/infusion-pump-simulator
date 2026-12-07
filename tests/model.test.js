// node tests/model.test.js : the model against the published values it claims to follow
const assert = require("assert");
const M = require("../src/model.js");
const near = (a, b, tol, what) => { assert(Math.abs(a - b) <= tol, what + ": got " + a + ", wanted " + b + " ± " + tol); console.log("ok  ", what, "(" + (+a.toFixed(3)) + ")"); };
const run = (s, perMin, minutes) => { for (let t = 0; t < minutes; t += 0.5) M.stepPatient(s, perMin * 0.5, 0.5); return s; };

// the same rows the page prints
for (const r of M.selfTest()) { assert(r.ok, r.what + ": got " + r.got + ", wanted " + r.want + " ± " + r.tol); console.log("ok   self-test:", r.what, "(" + (+r.got.toFixed(3)) + ")"); }
{ const p = M.newPump(); Object.assign(p, { spiked: true, primed: true, loaded: true, clampOpen: true, doorOpen: false, bag: 250, rate: 30, running: true, kink: true, sensorDead: true });
  let v = 0; for (let i = 0; i < 40; i++) v += M.stepPump(p, 0.5); assert.strictEqual(v, 0); assert.strictEqual(p.alarm, null); near(p.ghost, 10, 1e-9, "a pump with a failed pressure sensor raises no alarm and counts 10 mL it never delivered"); }

// dose calculation
near(M.rateFor("noradrenaline", 0.1, 70), 13.125, 1e-9, "0.1 µg/kg/min of 32 µg/mL at 70 kg is 13.1 mL/h");
near(M.rateFor("heparin", 18, 70), 12.6, 1e-9, "18 units/kg/h of 100 units/mL at 70 kg is 12.6 mL/h");
assert.strictEqual(M.limitFor("morphine", 20), "hard"); assert.strictEqual(M.limitFor("morphine", 6), "soft"); assert.strictEqual(M.limitFor("insulin", 4), "ok"); assert.strictEqual(M.limitFor("insulin", NaN), "invalid");

// noradrenaline: Beloeil 2005 end points, and decay after a stop
near(M.P.ne.cl(20), 3, 1e-9, "noradrenaline clearance at SAPS II 20 (L/min)");
near(M.P.ne.cl(60), 0.9, 1e-9, "noradrenaline clearance at SAPS II 60 (L/min)");
for (const [saps, half] of [[20, 2], [60, 6.8]]) {
  const s = M.newPatient("noradrenaline", 70); s.saps = saps; run(s, 7, 120); const c0 = s.c; run(s, 0, half);
  near(s.c / c0, 0.5, 0.03, "noradrenaline falls by half in " + half + " min at SAPS II " + saps);
}
{ const s = M.newPatient("noradrenaline", 70); near(s.v.map, 50, 0.01, "untreated shock patient starts at MAP 50"); run(s, 7, 60); assert(s.v.map > 65 && s.v.map < 90, "0.1 µg/kg/min brings MAP into 65 to 90, got " + s.v.map); console.log("ok   MAP on 0.1 µg/kg/min", s.v.map.toFixed(1)); }

// heparin: half-life and Raschke's starting dose
{ const s = M.newPatient("heparin", 70); const c0 = s.c; run(s, 0, 60); near(s.c / c0, 0.5, 0.01, "heparin falls by half in 60 min");
  const t = M.newPatient("heparin", 70); run(t, 18 * 70 / 60, 600); near(t.v.aptt / 30, 2.0, 0.1, "18 units/kg/h settles at an aPTT ratio of 2.0");
  assert.deepStrictEqual(M.raschke(100), { bolus: 0, change: -3, hold: 60 }); assert.deepStrictEqual(M.raschke(60), { bolus: 0, change: 0, hold: 0 }); assert.deepStrictEqual(M.raschke(30), { bolus: 80, change: 4, hold: 0 }); }

// insulin: untreated patient is hyperglycaemic and steady; insulin lowers glucose; stopping the feed lowers it further
{ const s = M.newPatient("insulin", 70); const g0 = s.G; assert(g0 > 10 && g0 < 16, "untreated glucose 10 to 16 mmol/L, got " + g0); run(s, 0, 120); near(s.G, g0, 0.05, "untreated glucose is at steady state");
  run(s, 4 / 60, 360); const g1 = s.G; assert(g1 < g0 - 2 && g1 > 4, "4 units/h for 6 h lowers glucose but not below 4, got " + g1); console.log("ok   glucose after 6 h on 4 units/h", g1.toFixed(1));
  s.feed = 0; run(s, 4 / 60, 240); assert(s.G < g1 - 1, "with the feed stopped glucose keeps falling, got " + s.G); console.log("ok   glucose 4 h after the feed stops", s.G.toFixed(1)); }

// morphine: label half-life, Romberg's C25, slow effect site
{ const s = M.newPatient("morphine", 70); run(s, 2 / 60, 2000); const c0 = s.c; run(s, 0, 119); near(s.c / c0, 0.5, 0.02, "morphine plasma half-life about 2 h");
  const d = 8 / (M.P.mor.c50 + 8); near(d, 0.25, 1e-9, "8 µg/L (28 nM) at the effect site gives 25% depression");
  const a = M.newPatient("morphine", 70); run(a, 20 / 60, 60); const rr1 = a.v.rr; run(a, 20 / 60, 240); assert(rr1 > 12 && a.v.rr < 9, "a tenfold dose looks harmless at 1 h (RR " + rr1.toFixed(1) + ") and is not at 5 h (RR " + a.v.rr.toFixed(1) + ")"); console.log("ok   tenfold morphine: RR", rr1.toFixed(1), "at 1 h,", a.v.rr.toFixed(1), "at 5 h"); }

// pump: volume is conserved, alarms fire for the reasons they name
{ const p = M.newPump(); Object.assign(p, { spiked: true, primed: true, loaded: true, clampOpen: true, doorOpen: false, bag: 250, rate: 60, running: true });
  let v = 0; for (let i = 0; i < 120; i++) v += M.stepPump(p, 0.5); near(v, 60, 1e-6, "60 mL/h for 60 min delivers 60 mL"); near(p.bag + p.infused, 250, 1e-6, "bag plus infused stays 250 mL");
  p.kink = true; let w = 0; for (let i = 0; i < 20 && !p.alarm; i++) w += M.stepPump(p, 0.25); assert.strictEqual(p.alarm, "occlusion"); near(w, 0, 0, "nothing reaches the patient behind a kink");
  near(M.releaseOcclusion(Object.assign({}, p), false), 0.5, 1e-9, "releasing the kink with the line open sends the stored 0.5 mL"); near(M.releaseOcclusion(p, true), 0, 0, "clamping first sends nothing");
  const q = M.newPump(); Object.assign(q, { spiked: true, primed: false, loaded: true, clampOpen: true, doorOpen: false, bag: 250, rate: 10, running: true }); M.stepPump(q, 1); assert.strictEqual(q.alarm, "air");
  const b = M.newPump(); Object.assign(b, { spiked: true, primed: true, loaded: true, clampOpen: true, doorOpen: false, bag: 250, rate: 10, running: true, mains: false, battery: 2 }); for (let i = 0; i < 10; i++) M.stepPump(b, 0.5); assert.strictEqual(b.on, false); assert.strictEqual(b.alarm, "battery");
  const e = M.newPump(); Object.assign(e, { spiked: true, primed: true, loaded: true, clampOpen: true, doorOpen: false, bag: 1, rate: 60, running: true }); let x = 0; for (let i = 0; i < 10; i++) x += M.stepPump(e, 0.5); near(x, 1, 1e-9, "an empty bag stops the delivery at what was in it"); assert.strictEqual(e.alarm, "empty");
  console.log("ok   alarms: occlusion, air, battery, empty"); }
console.log("\nall model checks passed");
