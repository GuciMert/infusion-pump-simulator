/* Infusion pump and patient model. Pure functions, no DOM: the page and the Node tests both load this file.
   Time is in minutes, volume in mL. Every constant names its source or says "assumed". */
(function (root) {
  "use strict";
  const LN2 = Math.LN2;

  /* ---------- drug library (what a pump's dose error reduction software holds) ---------- */
  const DRUGS = {
    noradrenaline: { label: "Noradrenaline", bag: "8 mg in 250 mL", conc: 32, concUnit: "µg/mL", doseUnit: "µg/kg/min", perKg: true, perMin: true, soft: 1, hard: 3, step: 0.01 },
    heparin: { label: "Heparin", bag: "25,000 units in 250 mL", conc: 100, concUnit: "units/mL", doseUnit: "units/kg/h", perKg: true, perMin: false, soft: 25, hard: 40, step: 1 },
    insulin: { label: "Insulin (regular)", bag: "100 units in 100 mL", conc: 1, concUnit: "units/mL", doseUnit: "units/h", perKg: false, perMin: false, soft: 10, hard: 20, step: 0.5 },
    morphine: { label: "Morphine", bag: "100 mg in 100 mL", conc: 1, concUnit: "mg/mL", doseUnit: "mg/h", perKg: false, perMin: false, soft: 5, hard: 10, step: 0.5 }
  };

  /* dose -> rate in mL/h, the calculation the pump does after the nurse enters dose and weight */
  function rateFor(drugKey, dose, kg) {
    const d = DRUGS[drugKey];
    return dose * (d.perKg ? kg : 1) * (d.perMin ? 60 : 1) / d.conc;
  }
  /* "ok" | "soft" (asks for confirmation) | "hard" (refused) | "invalid" */
  function limitFor(drugKey, dose) {
    const d = DRUGS[drugKey];
    if (!(dose > 0) || !isFinite(dose)) return "invalid";
    return dose > d.hard ? "hard" : dose > d.soft ? "soft" : "ok";
  }

  /* ---------- pump ---------- */
  const POST_OCCLUSION_BOLUS = 0.5;   /* mL stored in the line while pressure builds; assumed, order of magnitude of published bench tests */
  const BATTERY_MIN = 240;            /* minutes on a full battery; assumed */
  function newPump() {
    return { spiked: false, primed: false, loaded: false, clampOpen: false, doorOpen: true, mains: true, battery: BATTERY_MIN, on: true,
      drug: null, dose: 0, kg: 0, rate: 0, vtbi: 0, running: false, alarm: null,
      bag: 0, infused: 0, ghost: 0, kink: false, air: false, stored: 0, fault: false, falseAir: false, freeFlow: false, sensorDead: false };
  }
  function raise(p, code) { p.alarm = code; p.running = false; }
  const ALARMS = {
    occlusion: "Downstream occlusion", upstream: "Upstream occlusion", air: "Air in line", door: "Door open",
    empty: "Infusion complete", battery: "Battery depleted", lowbatt: "Low battery", fault: "System error 351", notset: "Set not loaded"
  };

  /* Advance the pump by dt minutes. Returns the volume (mL) that reached the patient. */
  function stepPump(p, dt) {
    let out = 0;
    if (!p.on) return 0;
    if (!p.mains) {
      p.battery = Math.max(0, p.battery - dt);
      if (p.battery <= 0) { p.on = false; p.running = false; p.alarm = "battery"; return 0; }
    } else p.battery = Math.min(BATTERY_MIN, p.battery + dt * 2);
    /* free flow: set in the pump, door open, roller clamp open: gravity empties the bag (FDA: broken or bypassed anti-free-flow) */
    if (p.loaded && p.doorOpen && p.clampOpen && p.spiked && p.bag > 0 && p.freeFlow) {
      out = Math.min(p.bag, 20 * dt); p.bag -= out; p.infused += out; return out;   /* 1,200 mL/h, assumed gravity rate */
    }
    if (!p.running) return 0;
    if (p.fault) { raise(p, "fault"); return 0; }
    if (!p.loaded) { raise(p, "notset"); return 0; }
    if (p.doorOpen) { raise(p, "door"); return 0; }
    if (!p.spiked || p.bag <= 0) { raise(p, p.spiked ? "empty" : "upstream"); return 0; }
    if (!p.primed || p.air || p.falseAir) { raise(p, "air"); return 0; }
    if (!p.clampOpen || p.kink) {              /* the pump keeps pushing until the pressure limit: that volume is released later */
      p.stored = Math.min(POST_OCCLUSION_BOLUS, p.stored + p.rate / 60 * dt);
      if (p.sensorDead) { p.ghost += p.rate / 60 * dt; return 0; }   /* failed sensor: no alarm, and the display counts volume that went nowhere */
      if (p.stored >= Math.min(POST_OCCLUSION_BOLUS, p.rate / 60 * 2)) raise(p, "occlusion");
      return 0;
    }
    out = Math.min(p.rate / 60 * dt, p.bag, p.vtbi > 0 ? p.vtbi : Infinity);
    p.bag -= out; p.infused += out;
    if (p.vtbi > 0) { p.vtbi -= out; if (p.vtbi <= 1e-9) { p.vtbi = 0; raise(p, "empty"); } }
    if (p.bag <= 1e-9) raise(p, "empty");
    if (!p.mains && p.battery < 30 && !p.alarm) { p.alarm = "lowbatt"; }   /* advisory: the pump keeps running */
    return out;
  }
  /* Clearing a downstream occlusion with the line open to the patient sends the stored volume in at once. */
  function releaseOcclusion(p, clampedFirst) {
    const bolus = clampedFirst ? 0 : p.stored;
    p.kink = false; p.stored = 0;
    return bolus;
  }

  /* ---------- patient ---------- */
  const P = {
    /* Noradrenaline: one compartment. Beloeil et al. 2005: CL 3 L/min, t1/2 2 min at SAPS II 20; 0.9 L/min, 6.8 min at SAPS II 60.
       Both give V = CL * t1/2 / ln 2 of about 8.7 L. CL between the two points is interpolated on 1/SAPS. */
    ne: { V: 8.7, cl: function (saps) { return 0.9 + (3 - 0.9) * (1 / saps - 1 / 60) / (1 / 20 - 1 / 60); },
      map0: 50, emax: 50, ec50: 6 },          /* pressure response: Emax form with assumed values, not from the paper */
    /* Heparin: one compartment, half-life 60 min at a 100 units/kg bolus (Hirsh et al. 2001), volume 70 mL/kg (about blood volume; assumed).
       aPTT ratio = exp(k * C): k is set so that Raschke's 18 units/kg/h settles at a ratio of 2.0, inside his 1.5 to 2.3 target. */
    hep: { vPerKg: 0.07, half: 60, k: 1.87, aptt0: 30, apttMax: 150 },
    /* Insulin and glucose: ICING model, population values of Lin et al. 2011 (Comput Methods Programs Biomed). */
    ins: { pG: 0.006, SI: 3e-4, aG: 0.0154, EGP: 1.16, CNS: 0.3, VG: 13.3, VI: 3.15, aI: 0.0017, nC: 0.003, nI: 0.003, nK: 0.0542, nL: 0.1578,
      uen: 14 },                              /* endogenous insulin reaching plasma, mU/min; held constant here (assumed) */
    /* Morphine: one compartment inside the label ranges (clearance 0.9 to 1.2 L/kg/h, here 1.05; volume 1.0 to 4.7 L/kg, here 3), which gives
       the label's half-life of about 2 h.
       Ventilation: effect-site half-time 3.8 h and C25 28 nM = 8 µg/L (Romberg et al. 2003); a hyperbolic curve makes C50 = 3 * C25. */
    mor: { vPerKg: 3, clPerKg: 1.05 / 60, ke0: LN2 / 228, c50: 24, rr0: 18, rrSpan: 0.7, c50pain: 15, pain0: 8 }   /* pain follows plasma: assumed */
  };

  function newPatient(drugKey, kg) {
    const s = { drug: drugKey, kg: kg, t: 0, saps: 40, sens: 1, feed: 0.5, c: 0, ce: 0, G: 12, I: 20, Q: 10 };   /* sens scales the response to the drug */
    if (drugKey === "heparin") s.c = 80 * kg / (P.hep.vPerKg * kg) / 1000;   /* the 80 units/kg bolus has been given; units/mL */
    if (drugKey === "insulin") for (let i = 0; i < 6000; i++) stepPatient(s, 0, 0.5);   /* settle untreated */
    s.t = 0;
    return vitals(s), s;
  }

  /* amount = drug mass delivered in this step, in the library's mass unit (µg, units, units, mg); dt in minutes */
  function stepPatient(s, amount, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.25)), h = dt / n, a = amount / n;
    for (let i = 0; i < n; i++) {
      if (s.drug === "noradrenaline") {
        s.c += a / P.ne.V - P.ne.cl(s.saps) / P.ne.V * s.c * h;                      /* µg/L */
      } else if (s.drug === "heparin") {
        s.c += a / (P.hep.vPerKg * s.kg * 1000) - LN2 / P.hep.half * s.c * h;        /* units/mL */
      } else if (s.drug === "insulin") {
        const q = P.ins, u = a * 1000;                                              /* mU in this sub-step */
        const dG = -q.pG * s.G - q.SI * s.sens * s.G * s.Q / (1 + q.aG * s.Q) + (s.feed + q.EGP - q.CNS) / q.VG;
        const dQ = q.nI * (s.I - s.Q) - q.nC * s.Q / (1 + q.aG * s.Q);
        const dI = -q.nK * s.I - q.nL * s.I / (1 + q.aI * s.I) - q.nI * (s.I - s.Q) + q.uen / q.VI;
        s.G = Math.max(0.5, s.G + dG * h); s.Q = Math.max(0, s.Q + dQ * h); s.I = Math.max(0, s.I + dI * h + u / q.VI);
      } else if (s.drug === "morphine") {
        const V = P.mor.vPerKg * s.kg, cl = P.mor.clPerKg * s.kg;
        s.c += a * 1000 / V - cl / V * s.c * h;                                      /* µg/L */
        s.ce += P.mor.ke0 * (s.c - s.ce) * h;
      }
      s.t += h;
    }
    return vitals(s);
  }

  /* What the bedside monitor and the laboratory show. Links from drug to vital sign other than those cited above are assumed. */
  function vitals(s) {
    const v = { map: 82, hr: 78, rr: 14, spo2: 97, pain: 0, glucose: null, aptt: null };
    if (s.drug === "noradrenaline") {
      v.map = P.ne.map0 + P.ne.emax * s.c / (P.ne.ec50 / s.sens + s.c);
      v.hr = 125 - 0.6 * (v.map - 50); v.rr = 20; v.spo2 = v.map < 55 ? 91 : 96;
    } else if (s.drug === "heparin") {
      v.aptt = Math.min(P.hep.apttMax, P.hep.aptt0 * Math.exp(P.hep.k * s.sens * s.c));
    } else if (s.drug === "insulin") {
      v.glucose = s.G; v.hr = s.G < 3.5 ? 112 : 84;
    } else if (s.drug === "morphine") {
      const d = s.ce / (P.mor.c50 + s.ce);
      v.rr = P.mor.rr0 * (1 - P.mor.rrSpan * d);
      v.spo2 = Math.max(70, 97 - Math.max(0, 10 - v.rr) * 3.5);
      v.pain = P.mor.pain0 * (1 - s.c / (P.mor.c50pain + s.c));
      v.hr = 72 + v.pain * 3;
    }
    s.v = v;
    return v;
  }

  /* Raschke et al. 1993, weight-based nomogram: change in units/kg/h for an aPTT in seconds (control 30 s). */
  function raschke(aptt) {
    if (aptt < 35) return { bolus: 80, change: 4, hold: 0 };
    if (aptt <= 45) return { bolus: 40, change: 2, hold: 0 };
    if (aptt <= 70) return { bolus: 0, change: 0, hold: 0 };
    if (aptt <= 90) return { bolus: 0, change: -2, hold: 0 };
    return { bolus: 0, change: -3, hold: 60 };
  }

  /* The checks the page prints and the Node test asserts: the model against the published values it claims to follow. */
  function halfTime(s) { const c0 = s.c; let t = 0; while (s.c > c0 / 2 && t < 1e4) { stepPatient(s, 0, 0.05); t += 0.05; } return t; }
  function settle(drugKey, kg, perMin, minutes, tweak) {
    const s = newPatient(drugKey, kg); if (tweak) tweak(s);
    for (let t = 0; t < minutes; t += 0.5) stepPatient(s, perMin * 0.5, 0.5);
    return s;
  }
  function selfTest() {
    const rows = [], add = function (what, got, want, tol, src) { rows.push({ what: what, got: got, want: want, tol: tol, src: src, ok: Math.abs(got - want) <= tol }); };
    add("Noradrenaline clearance at SAPS II 20, L/min", P.ne.cl(20), 3, 0.001, "Beloeil 2005");
    add("Noradrenaline clearance at SAPS II 60, L/min", P.ne.cl(60), 0.9, 0.001, "Beloeil 2005");
    add("Noradrenaline half-life at SAPS II 20, min", halfTime(settle("noradrenaline", 70, 7, 60, function (s) { s.saps = 20; })), 2, 0.1, "Beloeil 2005");
    add("Noradrenaline half-life at SAPS II 60, min", halfTime(settle("noradrenaline", 70, 7, 120, function (s) { s.saps = 60; })), 6.8, 0.2, "Beloeil 2005");
    add("Heparin half-life, min", halfTime(newPatient("heparin", 70)), 60, 1, "Hirsh 2001");
    add("aPTT ratio at 18 units/kg/h, steady state", settle("heparin", 70, 18 * 70 / 60, 720).v.aptt / P.hep.aptt0, 2.0, 0.1, "Raschke 1993 (target 1.5 to 2.3)");
    add("Morphine half-life, h", halfTime(settle("morphine", 70, 2 / 60, 1500)) / 60, 2, 0.1, "label (1.5 to 2 h)");
    add("Ventilatory depression at 8 µg/L (28 nM) effect-site morphine", 8 / (P.mor.c50 + 8), 0.25, 0.001, "Romberg 2003");
    const g = newPatient("insulin", 70), g0 = g.G; for (let i = 0; i < 240; i++) stepPatient(g, 0, 0.5);
    add("Untreated glucose drift over 2 h, mmol/L", g.G - g0, 0, 0.05, "steady state of the ICING equations");
    add("0.1 µg/kg/min from 32 µg/mL at 70 kg, mL/h", rateFor("noradrenaline", 0.1, 70), 13.125, 0.001, "arithmetic");
    const p = newPump(); Object.assign(p, { spiked: true, primed: true, loaded: true, clampOpen: true, doorOpen: false, bag: 250, rate: 60, running: true });
    let v = 0; for (let i = 0; i < 240; i++) v += stepPump(p, 0.25);
    add("Volume delivered in 60 min at 60 mL/h, mL", v, 60, 0.001, "conservation");
    add("Bag plus infused after that hour, mL", p.bag + p.infused, 250, 0.001, "conservation");
    p.kink = true; for (let i = 0; i < 40; i++) stepPump(p, 0.25);
    add("Bolus when a kink is released with the line open, mL", releaseOcclusion(Object.assign({}, p), false), POST_OCCLUSION_BOLUS, 0.001, "model assumption");
    add("Bolus when the line is clamped first, mL", releaseOcclusion(p, true), 0, 0, "model assumption");
    return rows;
  }

  const api = { selfTest, DRUGS, ALARMS, P, rateFor, limitFor, newPump, stepPump, releaseOcclusion, newPatient, stepPatient, vitals, raschke, POST_OCCLUSION_BOLUS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Model = api;
})(typeof self !== "undefined" ? self : this);
