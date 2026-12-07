/* The bedside: scenarios, the pump's front panel, what the nurse can do, the animation and the debrief.
   All physiology and pump mechanics live in model.js. Time here is in simulated minutes unless a name says otherwise. */
(function () {
  "use strict";
  const M = window.Model, $ = function (id) { return document.getElementById(id); };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const n = function (x, d) { return String(+(+x).toFixed(d === undefined ? 1 : d)); };
  const clock = function (t) { const m = Math.floor(480 + t); return String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
  const span = function (min) { return min < 90 ? Math.round(min) + " min" : n(min / 60, 1) + " h"; };
  const show = function (id, on) { $(id).toggleAttribute("hidden", !on); };
  const conc = function (d, c) { c = c === undefined ? d.conc : c; return n(c, 0) + " " + (c === 1 ? d.concUnit.replace("units", "unit") : d.concUnit); };

  /* ---------- what differs between the four drugs at the bedside ---------- */
  const UI = {
    noradrenaline: { vol: 250, dur: 90, speed: 0.5, main: "map", label: "Mean arterial pressure, mmHg", lo: 60, hi: 90, band: [65, 75], y: [40, 120], bag: ["Noradrenaline", "8 mg", "in 250 mL"] },
    heparin: { vol: 250, dur: 720, speed: 4, main: "aptt", label: "aPTT, seconds (the true value, measured or not)", lo: 46, hi: 90, loAfter: 360, hiAfter: 240, band: [46, 70], y: [0, 160], bag: ["Heparin", "25,000 units", "in 250 mL"] },
    insulin: { vol: 100, dur: 600, speed: 3, main: "glucose", label: "Blood glucose, mmol/L (the true value, measured or not)", lo: 4, hi: 12, hiAfter: 240, band: [6, 10], y: [0, 16], bag: ["Insulin", "100 units", "in 100 mL"] },
    morphine: { vol: 100, dur: 480, speed: 2.5, main: "rr", label: "Breaths per minute", lo: 10, hi: 99, band: [10, 20], y: [0, 24], bag: ["Morphine", "100 mg", "in 100 mL"] }
  };

  /* ---------- the beds ---------- */
  const SC = [
    { id: "n1", drug: "noradrenaline", bed: "Bed 4", who: "Septic shock, 70 kg", kg: 70, dose: 0.1, mode: "new", events: [[20, "kink"], [45, "worse"]],
      brief: "Admitted an hour ago in septic shock. Fluids have not brought the pressure up and the doctor has ordered noradrenaline. The bag is on the trolley and the pump is on the stand.",
      theme: "Bed 4 was built around a kinked line. While the pump pushes against a blockage, a small volume collects in the line under pressure. Straighten the line while it is open to the patient and that volume goes in at once: at 32 µg/mL, half a millilitre is 16 µg in a second. Later the patient needed more drug for the same pressure, which is what titrating to a target is for [5]." },
    { id: "n2", drug: "noradrenaline", bed: "Bed 7", who: "Septic shock, 80 kg", kg: 80, dose: 0.2, mode: "run", bag: 9, events: [[40, "unplug"]],
      brief: "You take over from the night shift. Noradrenaline runs at 0.2 µg/kg/min and the pressure is steady. A spare bag is on the trolley. A CT scan is booked for this morning.",
      theme: "Bed 7 was about looking ahead. Noradrenaline has a half-life of a few minutes [4], so a bag that runs dry or a battery that dies shows on the monitor almost at once. The next bag goes up before the old one is empty, and a pump that leaves the wall socket needs a battery somebody has checked. Batteries that empty early are a reported problem of their own [1, 3]." },
    { id: "n3", drug: "noradrenaline", bed: "Bed 2", who: "Septic shock, 60 kg", kg: 60, dose: 0.1, mode: "new", trap: "decimal", events: [[40, "better"]],
      brief: "Septic shock, pressure still low after fluids. Noradrenaline is ordered. The bag is on the trolley and the pump is on the stand.",
      theme: "Bed 2 had a decimal key that missed its first press, so 0.1 became 1. Nothing on the pump objects, because 1 µg/kg/min is inside the library's limits. The only defence is reading the review screen against the order before Start. Thimbleby and Cairns describe this out by ten error and how a device could catch it [14]. The FDA lists the mirror image, key bounce [1]. Later the patient improved, and the right move was down." },
    { id: "n4", drug: "noradrenaline", bed: "Bed 9", who: "Septic shock, 90 kg", kg: 90, dose: 0.15, mode: "run", bag: 180, events: [[15, "silent"]],
      brief: "You take over a stable patient on noradrenaline at 0.15 µg/kg/min. The night nurse says the pump has been no trouble.",
      theme: "Bed 9 had a pump whose pressure sensor had failed. The line was blocked, the display kept counting millilitres and no alarm came. The patient and the still drip chamber told the truth. A pump that gives no alarm for an occlusion is one of the FDA's examples [1]. Such a pump is taken out of use and reported." },
    { id: "h1", drug: "heparin", bed: "Bed 12", who: "Pulmonary embolism, 80 kg", kg: 80, dose: 18, mode: "new", sens: 1.35, events: [[150, "fault"]],
      brief: "Pulmonary embolism confirmed on CT. The doctor gave the heparin bolus ten minutes ago and has ordered the infusion. The bag is on the trolley.",
      theme: "Bed 12 followed Raschke's nomogram [6]. This patient was more sensitive to heparin than average, so the six-hour aPTT came back above the target and the nomogram asked for a lower rate. Before that, the pump stopped with a system error. Switching it off and on brings the infusion back for a few minutes, and the fault with it. Software faults that take a pump out of use are on the FDA list [1]." },
    { id: "h2", drug: "heparin", bed: "Bed 15", who: "Deep vein thrombosis, 80 kg (176 lb)", kg: 80, dose: 18, mode: "new", lb: true, events: [],
      brief: "Deep vein thrombosis of the left leg. The bolus has been given and the infusion is ordered. This pump came back from another ward this morning.",
      theme: "Bed 15 had a weight screen that opened in pounds. Type 80 for an 80 kg patient and the pump works with 36 kg, less than half the dose, and nothing warns you. The FDA names unclear units, pounds or kilograms, as an example of poor interface design [1]. The review screen showed the converted weight, and the six-hour aPTT showed the result." },
    { id: "h3", drug: "heparin", bed: "Bed 11", who: "Pulmonary embolism, 65 kg", kg: 65, dose: 18, mode: "new", bagConc: 200, bagLabel: ["Heparin", "50,000 units", "in 250 mL"], freeFlow: true, events: [[120, "air"]],
      brief: "Pulmonary embolism. The bolus has been given. Pharmacy has just sent the bag up with the porter.",
      theme: "Bed 11 received a bag with twice the concentration the pump's library assumes. The pump cannot know. It delivers the right millilitres of the wrong solution, and only the label read against the order catches that. Later, air in the line meant opening the door, and this pump's free-flow clip was broken: with the roller clamp open, the bag empties into the patient by gravity. The clamp is closed before the door is opened [1, 3]." },
    { id: "i1", drug: "insulin", bed: "Bed 3", who: "After bowel surgery, on enteral feed", kg: 75, dose: 4, mode: "new", sens: 1.5, events: [[180, "feedstop"]],
      brief: "Day 3 after bowel surgery, fed through a tube, glucose 11.4 mmol/L this morning. The doctor has ordered an insulin infusion.",
      theme: "Bed 3 was about the feed. Insulin and nutrition are one system: when the enteral feed stops for a scan and the insulin runs on, glucose falls [8]. The pump has no way of knowing. NICE-SUGAR is the reason the target is no tighter than 10 mmol/L: aiming lower raised mortality and severe hypoglycaemia [9]." },
    { id: "i2", drug: "insulin", bed: "Bed 6", who: "Pneumonia, on enteral feed", kg: 68, dose: 1, mode: "new", trap: "bounce", events: [[120, "falseair"]],
      brief: "Pneumonia, fed through a tube, glucose 11.4 mmol/L. The doctor wants to start insulin low.",
      theme: "Bed 6 had a key that registered twice, so 1 unit/h became 11. That is above the soft limit, and the pump asked. A soft limit is easy to confirm away, which is why the FDA's key bounce example matters [1]. Then came air alarms with no air in the line. Clearing a false alarm again and again teaches people to stop believing alarms. The pump is swapped and reported [1, 3]." },
    { id: "i3", drug: "insulin", bed: "Bed 8", who: "Pancreatitis, on enteral feed", kg: 82, dose: 3, mode: "run", pre: [[120, 3]], events: [[60, "latch"], [200, "better"]],
      brief: "You take over an insulin infusion that has run at 3 units/h for two hours. The last glucose was 9.3 mmol/L.",
      theme: "Bed 8 had a cracked door latch. Cracks and breaks are the most frequent problem codes in the reports for infusion pumps [3]. A door cannot be held shut by hand or with tape. Later the patient's insulin sensitivity doubled, as it does when a critical illness eases [8], and the dose that was right in the morning became too much." },
    { id: "m1", drug: "morphine", bed: "Bed 14", who: "Day 1 after hip surgery, 70 kg", kg: 70, dose: 1, runDose: 10, mode: "run", pre: [[300, 1], [60, 10]], events: [],
      brief: "You take over from the night shift. The night nurse changed the morphine bag an hour ago and says the patient has been comfortable since.",
      theme: "Bed 14 was a handover. The pump had been running at ten times the order for an hour and the patient looked comfortable. Morphine depresses breathing through an effect site that lags the blood by hours [11], so the harm arrives long after the mistake. Reading the pump against the order at every handover is the check that finds it. In one observational study 11.5% of infusions carried an error [15]." },
    { id: "m2", drug: "morphine", bed: "Bed 16", who: "Day 1 after laparotomy, 85 kg", kg: 85, dose: 2, mode: "run", pre: [[360, 2]], vtbi: 5, events: [[200, "cleaner"]],
      brief: "You take over a morphine infusion at 2 mg/h. Pain has been 3 out of 10 overnight.",
      theme: "Bed 16 was two small things. The volume to be infused had been set far below what was in the bag, so the pump stopped with \"Infusion complete\" while the bag was nearly full. And somebody unplugged the pump: it says so only on its status line until the battery runs low. Battery problems are on the FDA list [1]." },
    { id: "m3", drug: "morphine", bed: "Bed 10", who: "Day 2 after thoracotomy, 64 kg", kg: 64, dose: 2, mode: "run", pre: [[360, 2]], events: [[60, "leak"]],
      brief: "You take over a morphine infusion at 2 mg/h. The patient was turned and washed half an hour ago.",
      theme: "Bed 10 had a loose connection at the cannula. The pump did everything right and the morphine went into the sheet. No alarm exists for that. The wet patch and the returning pain were the signals. Fluid leaks have a problem code of their own in the reports [3]." }
  ];

  let S = null, lastFrame = 0, lastSlow = 0, sig = "";
  const mass = function (dose) { return dose * (S.d.perKg ? S.sc.kg : 1) / (S.d.perMin ? 1 : 60); };   /* ordered mass per minute */
  const ratio = function () { return S.pump.rate / 60 * S.bagConc / mass(S.sc.dose); };                 /* delivered over ordered */
  const note = function (text) { S.notes.unshift({ t: S.t, text: text }); };
  const mark = function (tone, text) { S.marks.push({ t: S.t, tone: tone, text: text }); };
  const card = function (who, title, lines, choices) { S.card = { who: who, title: title, lines: lines || [], choices: choices || [] }; };
  const bleeding = function () { return S.f.over120 > 45; };
  const later = function (min, key) { S.events.push({ at: S.t + min, key: key }); S.events.sort(function (a, b) { return a.at - b.at; }); };

  /* ---------- start a bed ---------- */
  function begin(id, fixed) {
    const sc = SC.find(function (x) { return x.id === id; }), d = M.DRUGS[sc.drug], u = UI[sc.drug];
    const p = M.newPump(), pat = M.newPatient(sc.drug, sc.kg);
    if (sc.sens) pat.sens = sc.sens;
    p.freeFlow = !!sc.freeFlow;
    S = { sc: sc, d: d, u: u, pump: p, pat: pat, t: 0, started: false, over: false, mul: 1, connected: false, bagConc: sc.bagConc || d.conc, leak: false, latch: false,
      screen: "drug", entry: "", prog: {}, tit: null, wUnit: sc.lb ? "lb" : "kg", trap: sc.trap || null, msg: "", events: [], marks: [], notes: [], card: null,
      lab: null, labDue: null, hist: [], lo: 0, hi: 0, pain: 0, under: 0, min: Infinity, max: -Infinity, flow: 0, f: {}, breath: 0, beat: 0, drip: 0, dash: 0, tx: 0 };
    S.events = sc.events.map(function (e) { return { at: e[0] * (fixed ? 1 : 0.85 + 0.3 * Math.random()), key: e[1] }; }).sort(function (a, b) { return a.at - b.at; });
    if (sc.mode === "run") {
      Object.assign(p, { spiked: true, primed: true, loaded: true, clampOpen: true, doorOpen: false, bag: sc.bag || u.vol * 0.8, drug: sc.drug, kg: sc.kg, dose: sc.runDose || sc.dose });
      p.rate = M.rateFor(sc.drug, p.dose, sc.kg); p.vtbi = sc.vtbi || p.bag; p.running = true;
      S.connected = true; S.started = true; S.screen = "run"; S.f.labelRead = true;
      (sc.pre || [[60, sc.dose]]).forEach(function (seg) { for (let t = 0; t < seg[0]; t += 0.5) M.stepPatient(pat, mass(seg[1]) * 0.5, 0.5); });
      if (sc.runDose) S.f.wrongStart = sc.runDose / sc.dose;
    }
    card("Handover", sc.bed + ": " + sc.who, [sc.brief, sc.mode === "run" ? "The clock is already running." : "The clock starts when you first press Start on the pump. The list under the order sheet shows the steps."]);
    note(sc.mode === "run" ? "Shift started. Infusion running." : "Shift started. Nothing is set up yet.");
    show("picker", false); show("debrief", false); show("run", true);
    $("barWhat").textContent = sc.bed + ", " + d.label.toLowerCase(); $("bedNo").textContent = sc.bed;
    $("order").innerHTML = orderHtml();
    const lab = sc.bagLabel || u.bag; $("bagL1").textContent = lab[0]; $("bagL2").textContent = lab[1]; $("bagL3").textContent = lab[2];
    const c = $("trace").getContext("2d"); c.fillStyle = "#1D2420"; c.fillRect(0, 0, 900, 112);
    sig = ""; render();
    $("run").scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }

  function orderHtml() {
    const sc = S.sc, d = S.d, k = sc.drug;
    let h = "<h3>Order sheet</h3><p class='meta'>" + sc.bed + ", " + sc.who.charAt(0).toLowerCase() + sc.who.slice(1) + "</p><div class='lines'>";
    if (k === "noradrenaline") h += "<p>Noradrenaline 8 mg in 250 mL glucose 5% (32 µg/mL).</p><p>Start at <b>" + n(sc.dose, 2) + " µg/kg/min</b>. Weight " + sc.kg + " kg.</p><p>Titrate in steps of 0.05 to keep the mean arterial pressure between 65 and 75 mmHg. Call the doctor above 0.5.</p>";
    if (k === "heparin") h += "<p>Heparin 25,000 units in 250 mL sodium chloride 0.9% (100 units/mL).</p><p>Bolus 80 units/kg given. Infuse <b>" + sc.dose + " units/kg/h</b>. Weight " + (sc.lb ? "80 kg (176 lb)" : sc.kg + " kg") + ".</p><p>aPTT six hours after the start and six hours after every change. Adjust by the nomogram [6].</p>" +
      "<table><thead><tr><th>aPTT, s</th><th>Bolus, units/kg</th><th>Change, units/kg/h</th></tr></thead><tbody><tr><td>under 35</td><td>80</td><td>up 4</td></tr><tr><td>35 to 45</td><td>40</td><td>up 2</td></tr><tr><td>46 to 70</td><td>none</td><td>none</td></tr><tr><td>71 to 90</td><td>none</td><td>down 2</td></tr><tr><td>over 90</td><td>none, hold 1 h</td><td>down 3</td></tr></tbody></table>";
    if (k === "insulin") h += "<p>Insulin (regular) 100 units in 100 mL sodium chloride 0.9% (1 unit/mL).</p><p>Start at <b>" + sc.dose + " " + (sc.dose === 1 ? "unit" : "units") + "/h</b>.</p><p>Bedside glucose every hour. Target 6 to 10 mmol/L.</p>" +
      "<table><thead><tr><th>Glucose, mmol/L</th><th>Do</th></tr></thead><tbody><tr><td>over 12</td><td>up 1 unit/h</td></tr><tr><td>10.1 to 12</td><td>up 0.5 unit/h</td></tr><tr><td>6 to 10</td><td>no change</td></tr><tr><td>4 to 5.9</td><td>halve the rate</td></tr><tr><td>under 4</td><td>stop, give 10 g glucose, call the doctor</td></tr></tbody></table><p class='meta'>If the feed stops, tell the doctor</p>";
    if (k === "morphine") h += "<p>Morphine 100 mg in 100 mL sodium chloride 0.9% (1 mg/mL).</p><p>Infuse <b>" + sc.dose + " mg/h</b>.</p><p>Breathing and pain score every hour. Under 10 breaths per minute: stop the infusion and call the doctor.</p>";
    return h + "</div><p class='meta'>Orders are written for this exercise</p>";
  }

  /* ---------- time ---------- */
  function advance(dt) {
    const p = S.pump;
    while (dt > 1e-9 && !S.over) {
      const h = Math.min(0.25, dt), before = p.alarm, bag0 = p.bag; dt -= h;
      const out = M.stepPump(p, h);
      S.flow = out / h * 60;
      if (bag0 > 0 && p.bag <= 1e-9) { p.primed = false; mark("bad", "The bag ran dry at " + clock(S.t) + ". The chamber emptied, air got into the line, and the infusion stood still until a new bag was hung and the line primed."); }
      M.stepPatient(S.pat, (S.connected && !S.leak ? out : 0) * S.bagConc, h);
      S.t += h;
      if (p.alarm && p.alarm !== before) onAlarm(p.alarm);
      while (S.events.length && S.events[0].at <= S.t) EV[S.events.shift().key]();
      if (S.labDue && S.t >= S.labDue) labBack();
      const v = S.pat.v, u = S.u, y = v[u.main];
      if (y < u.lo && S.t >= (u.loAfter || 0)) S.lo += h;
      if (y > u.hi && S.t >= (u.hiAfter || 0)) S.hi += h;
      if (v.pain >= 7) S.pain += h;
      if (y < u.band[0]) S.under += h;
      if (v.aptt > 120 && S.t > 120) S.f.over120 = (S.f.over120 || 0) + h;   /* the bolus peak does not count: bleeding needs time */
      S.min = Math.min(S.min, y); S.max = Math.max(S.max, y);
      if (!S.hist.length || S.t - S.hist[S.hist.length - 1].t >= u.dur / 240) S.hist.push({ t: S.t, y: y, dose: p.running ? p.dose : 0 });
      if (S.t >= u.dur) finish();
    }
  }

  function onAlarm(a) {
    const p = S.pump;
    note("Pump alarm: " + M.ALARMS[a] + ".");
    if (a === "battery") mark("bad", "The battery ran flat at " + clock(S.t) + " and the pump switched itself off.");
    if (a === "empty" && p.bag > 1) S.f.completeAt = S.t;
    if (a === "air" && p.falseAir) S.f.falseAlarms = (S.f.falseAlarms || 0) + 1;
    if (a === "fault") S.f.deviceFault = true;
  }

  /* ---------- what the shift throws at you ---------- */
  const EV = {
    kink: function () { S.pump.kink = true; S.f.kinkAt = S.t; },
    silent: function () { S.pump.kink = true; S.pump.sensorDead = true; S.f.kinkAt = S.t; S.f.silent = true; S.f.deviceFault = true; },
    worse: function () { S.pat.sens = 0.45; },
    better: function () { S.pat.sens *= 2; },
    unplug: function () { const p = S.pump; p.mains = false; p.battery = Math.min(p.battery, 13); S.f.unplugAt = S.t; S.f.weakBattery = true;
      card("Porter", "Off to CT", ["The porter has unplugged the pump and is wheeling the bed to the scanner. The pump runs on its battery now.", "There is a socket in the scanner room."]); note("Pump unplugged for the transfer to CT."); },
    cleaner: function () { const p = S.pump; p.mains = false; p.battery = Math.min(p.battery, 80); S.f.unplugAt = S.t; },
    air: function () { S.pump.air = true; S.f.airAt = S.t; },
    falseair: function () { S.pump.falseAir = true; S.f.deviceFault = true; },
    fault: function () { S.pump.fault = true; },
    latch: function () { S.latch = true; S.pump.doorOpen = true; S.f.deviceFault = true; },
    feedstop: function () { S.pat.feed = 0; S.f.feedAt = S.t;
      card("Radiology", "The feed has been stopped", ["The patient is going for a CT scan with contrast. The enteral feed was stopped at " + clock(S.t) + " and will stay off for some hours."]); note("Enteral feed stopped for a scan."); },
    leak: function () { S.leak = true; S.f.leakAt = S.t; }
  };

  function labBack() {
    const v = S.pat.v.aptt, e = M.raschke(v);
    S.labDue = null; S.lab = { name: "aPTT", text: n(v, 0) + " s", t: S.t };
    S.f.expect = { change: e.change, aptt: v, t: S.t, dose: S.pump.dose };
    card("Laboratory", "aPTT " + n(v, 0) + " seconds", ["Control is 30 seconds, so this is " + n(v / 30, 1) + " times control.", "Find the row in the nomogram on the order sheet."]);
    note("aPTT result: " + n(v, 0) + " s.");
  }

  /* ---------- the pump's keys ---------- */
  function key(k) {
    const p = S.pump; S.msg = "";
    if (S.over) return;
    if (k === "power") power();
    else if (!p.on) return;
    else if (p.alarm && p.alarm !== "lowbatt") { if (k === "clear") clearAlarm(); else S.msg = "Press Clear to acknowledge the alarm"; }
    else if (/^[0-9.]$/.test(k)) digit(k);
    else if (k === "clear") { if (p.alarm === "lowbatt") p.alarm = null; S.entry = ""; }
    else if (k === "back") back();
    else if (k === "enter") enter();
    else if (k === "unit") S.wUnit = S.wUnit === "kg" ? "lb" : "kg";
    else if (k === "dose" || k === "volume") { if (p.rate > 0 && (S.screen === "run" || S.screen === "paused")) { S.tit = k; S.screen = k === "dose" ? "dose" : "vtbi"; S.entry = ""; } else S.msg = p.rate > 0 ? "Finish this screen first" : "Nothing is programmed yet"; }
    else if (k === "newprog") { p.running = false; S.tit = null; S.prog = {}; S.entry = ""; S.screen = "drug"; }
    else if (k === "start") start();
    else if (k === "stop" && p.running) { p.running = false; S.screen = "paused"; note("Pump paused."); feedActed("paused"); }
    render();
  }

  function digit(k) {
    const scr = S.screen;
    if (scr === "drug") { const key = Object.keys(M.DRUGS)[+k - 1]; if (key) { S.prog = { drug: key }; S.entry = ""; S.screen = M.DRUGS[key].perKg ? "weight" : "dose"; } return; }
    if (scr !== "weight" && scr !== "dose" && scr !== "vtbi") return;
    if (scr === "dose" && !S.tit && S.trap && !S.f.trapUsed) {   /* the faulty keypad, once per pump */
      if (S.trap === "decimal" && k === ".") { S.f.trapUsed = true; S.f.deviceFault = true; return; }
      if (S.trap === "bounce" && k !== ".") { S.f.trapUsed = true; S.f.deviceFault = true; S.entry += k; }
    }
    if (k === "." && S.entry.indexOf(".") >= 0) return;
    if (S.entry.length < 6) S.entry += k;
  }

  function back() {
    const g = S.prog, to = { weight: "drug", dose: S.tit ? "" : g.drug && M.DRUGS[g.drug].perKg ? "weight" : "drug", vtbi: S.tit ? "" : "dose", review: S.tit ? "dose" : "vtbi", soft: "dose", hard: "dose" }[S.screen];
    S.entry = "";
    if (to) S.screen = to; else if (S.tit) { S.tit = null; S.screen = S.pump.running ? "run" : "paused"; }
  }

  function enter() {
    const p = S.pump, g = S.prog, v = parseFloat(S.entry), drug = S.tit ? p.drug : g.drug;
    if (S.screen === "weight") {
      if (!(v > 0)) { S.msg = "Enter the weight"; return; }
      g.wEntry = n(v, 1) + " " + S.wUnit; g.kg = S.wUnit === "lb" ? v * 0.45359237 : v; if (S.wUnit === "lb") S.f.lbSeen = true; S.entry = ""; S.screen = "dose";
    } else if (S.screen === "dose") {
      const lim = M.limitFor(drug, v);
      if (lim === "invalid") { S.msg = "Enter the dose"; return; }
      g.newDose = v; S.entry = "";
      if (lim === "ok") afterDose(); else S.screen = lim;
    } else if (S.screen === "soft") { note("Soft limit overridden: " + n(g.newDose, 2) + " " + M.DRUGS[drug].doseUnit + "."); S.f.override = true; afterDose(); }
    else if (S.screen === "hard") S.screen = "dose";
    else if (S.screen === "vtbi") {
      if (!(v > 0)) { S.msg = "Enter the volume"; return; }
      S.entry = "";
      if (S.tit) { p.vtbi = v; S.tit = null; S.screen = p.running ? "run" : "paused"; note("Volume to be infused set to " + n(v, 0) + " mL."); } else { g.vtbi = v; S.screen = "review"; }
    } else if (S.screen === "review") {
      if (S.tit) { const old = p.dose; p.dose = g.newDose; p.rate = M.rateFor(p.drug, p.dose, p.kg || 1); S.tit = null; S.screen = p.running ? "run" : "paused"; doseChanged(old); }
      else { p.drug = g.drug; p.kg = g.kg || 0; p.dose = g.dose; p.rate = M.rateFor(g.drug, g.dose, g.kg || 1); p.vtbi = g.vtbi; S.screen = "paused";
        note("Pump programmed: " + M.DRUGS[g.drug].label.toLowerCase() + " " + n(g.dose, 2) + " " + M.DRUGS[g.drug].doseUnit + ", " + n(p.rate, 1) + " mL/h."); if (S.started) wrongFixed(); }
    }
  }
  function afterDose() { const g = S.prog; if (S.tit) S.screen = "review"; else { g.dose = g.newDose; S.entry = S.pump.bag > 0 ? String(Math.round(S.pump.bag)) : ""; S.screen = "vtbi"; } }

  function start() {
    const p = S.pump;
    if (!(p.rate > 0)) { S.msg = "Program the infusion first"; return; }
    if (S.screen !== "paused" && S.screen !== "run") { S.msg = "Finish this screen first"; return; }
    if (p.running) return;
    if (!(p.vtbi > 0)) { S.msg = "Set the volume to be infused"; return; }
    p.running = true; S.screen = "run"; note("Start pressed at " + n(p.rate, 1) + " mL/h.");
    if (S.f.completeAt != null) { mark("good", "\"Infusion complete\" with a full bag: you reset the volume and restarted after " + span(S.t - S.f.completeAt) + "."); S.f.completeAt = null; }
    if (!S.started) {
      S.started = true;
      const r = ratio();
      if (Math.abs(r - 1) > 0.1) { S.f.wrongStart = r; mark("bad", "The infusion was started at " + n(r, 1) + " times the ordered dose: " + whyWrong() + "."); }
      else if (S.f.trapUsed) mark("good", "The keypad registered a different number from the one you pressed. You caught it before Start.");
      else if (S.f.lbSeen) mark("good", "The weight screen opened in pounds. The pump still ended up with the right weight.");
      if (!S.f.labelRead) mark("note", "The bag went up without its label being read against the order.");
      if (S.f.override) mark("note", "A soft limit was confirmed away during programming.");
    }
  }
  function whyWrong() {
    const p = S.pump, sc = S.sc;
    if (S.bagConc !== S.d.conc) return "the bag holds " + n(S.bagConc, 0) + " " + S.d.concUnit + ", and the pump's library assumes " + n(S.d.conc, 0);
    if (p.drug !== sc.drug) return "the pump was set to " + M.DRUGS[p.drug].label.toLowerCase() + " from its library";
    if (S.d.perKg && Math.abs(p.kg - sc.kg) > 1) return "the pump was told " + n(p.kg, 1) + " kg and the patient weighs " + sc.kg;
    return "the pump was set to " + n(p.dose, 2) + " " + S.d.doseUnit + " and the order says " + n(sc.dose, 2);
  }
  function wrongFixed() {
    if (S.f.wrongStart && Math.abs(ratio() - 1) <= 0.1) { mark("good", "The pump was brought back to the ordered dose at " + clock(S.t) + (S.sc.runDose ? ", " + span(S.t) + " into your shift." : ".")); S.f.wrongStart = 0; }
  }
  function feedActed(how) { if (S.f.feedAt != null && !S.f.feedDone) { S.f.feedDone = true; mark("good", "Insulin " + how + " " + span(S.t - S.f.feedAt) + " after the feed stopped."); } }
  function doseChanged(old) {
    const p = S.pump, e = S.f.expect;
    note("Dose changed from " + n(old, 2) + " to " + n(p.dose, 2) + " " + M.DRUGS[p.drug].doseUnit + ".");
    wrongFixed();
    if (e) { const ok = Math.abs(p.dose - e.dose - e.change) <= 0.5;
      mark(ok ? "good" : "bad", "aPTT " + n(e.aptt, 0) + " s: the nomogram says " + (e.change ? (e.change > 0 ? "up " : "down ") + Math.abs(e.change) : "no change") + ", you went from " + n(e.dose, 1) + " to " + n(p.dose, 1) + " units/kg/h."); S.f.expect = null; }
    if (p.dose < old) feedActed("reduced");
  }

  function power() {
    const p = S.pump;
    if (p.on) { p.on = false; p.running = false; p.alarm = null; note("Pump switched off."); return; }
    if (!p.mains && p.battery <= 0) { card("Pump", "Nothing happens", ["The battery is flat and the pump is not plugged in."]); return; }
    p.on = true; p.alarm = null; S.tit = null; S.screen = p.rate > 0 ? "paused" : "drug"; note("Pump switched on.");
    if (p.fault) { p.fault = false; later(6, "fault"); mark("bad", "After the system error the pump was switched off and on and kept in use. The error came back."); }
  }
  function clearAlarm() {
    const p = S.pump, a = p.alarm;
    if (a === "fault") { S.msg = "The pump does not respond to its keys"; return; }
    p.alarm = null; if (p.rate > 0) { S.screen = "paused"; S.tit = null; S.entry = ""; }
    if (a === "air" && p.falseAir) { p.falseAir = false; later(10, "falseair"); }
  }

  /* ---------- what the nurse can do with her hands ---------- */
  function bolus(ml, why) {
    if (!(ml > 0)) return;
    const amount = ml * S.bagConc;
    if (S.connected && !S.leak) { M.stepPatient(S.pat, amount, 0); mark("bad", why + " " + n(ml, 1) + " mL went into the patient at once, which is " + n(amount, 0) + " " + S.d.concUnit.split("/")[0] + "."); }
  }
  function swap() {
    const o = S.pump, p = M.newPump(), bad = o.fault || o.sensorDead || S.latch || S.f.falseAlarms >= 1 || S.f.trapUsed || S.f.weakBattery || S.f.cycled || o.freeFlow && S.f.freeFlowed;
    Object.assign(p, { spiked: o.spiked, primed: o.primed, bag: o.bag, clampOpen: o.clampOpen, air: o.air, kink: o.kink, loaded: o.loaded, doorOpen: !o.loaded });
    S.pump = p; S.latch = false; S.trap = null; S.wUnit = "kg"; S.screen = "drug"; S.prog = {}; S.tit = null; S.entry = "";
    S.events = S.events.filter(function (e) { return e.key !== "fault" && e.key !== "falseair"; });
    note("Pump swapped for another one."); S.f.swapped = true; S.f.weakBattery = false;
    mark(bad ? "good" : "note", bad ? "The faulty pump was taken out of use at " + clock(S.t) + "." : "A working pump was swapped at " + clock(S.t) + ": three minutes without the infusion for nothing.");
    if (S.started) advance(3);
    card("Pump", "A different pump is on the stand", ["Fetching it and moving the set across took three minutes. It is plugged in, the door is shut, and it knows nothing: program it again."]);
  }
  function straighten(safe) {
    const p = S.pump, found = S.t - S.f.kinkAt;
    if (safe) { if (p.running) { p.running = false; S.screen = "paused"; } p.clampOpen = false; M.releaseOcclusion(p, true);
      mark("good", "Kinked line: you clamped it and let the pressure off at the pump before straightening it, " + span(found) + " after it kinked."); note("Line clamped, pressure released, kink straightened. The clamp is still closed."); }
    else { const b = M.releaseOcclusion(p, !p.clampOpen); if (b > 0) bolus(b, "The kinked line was straightened while it was open to the patient."); else mark("good", "Kinked line straightened with the clamp closed, " + span(found) + " after it kinked."); note("Kink straightened."); }
    S.card = null;
  }

  const ACT = [
    { g: "Bag and line", id: "label", label: "Read the bag label", on: function () { return true; }, run: function () {
        const sc = S.sc, lab = sc.bagLabel && S.bagConc !== S.d.conc ? sc.bagLabel : S.u.bag, wrong = S.bagConc !== S.d.conc;
        S.f.labelRead = true;
        card("Bag label", lab.join(" "), ["That is " + conc(S.d, S.bagConc) + ". The order sheet says " + conc(S.d) + "."].concat(wrong ? ["The label and the order do not match."] : ["Drug, amount and volume match the order."]),
          wrong ? [{ label: "Send it back and fetch the right bag", run: function () { S.bagConc = S.d.conc; if (S.pump.spiked) S.pump.bag = S.u.vol; mark(S.started ? "note" : "good", S.started ? "The wrong bag was found and replaced at " + clock(S.t) + ", after it had been running." : "The bag from pharmacy had twice the ordered concentration. You read the label and sent it back before it reached the patient."); if (S.started) wrongFixed(); const l = S.u.bag; $("bagL1").textContent = l[0]; $("bagL2").textContent = l[1]; $("bagL3").textContent = l[2]; note("Wrong bag returned to pharmacy. Correct bag fetched."); S.card = null; } }, { label: "Use it anyway", run: function () { S.card = null; } }] : []); } },
    { g: "Bag and line", id: "hang", label: function () { return S.pump.spiked ? "Hang a new bag" : "Hang the bag and spike it"; }, on: function () { return !S.pump.running; }, run: function () {
        const p = S.pump; if (p.spiked && p.bag > 1 && S.sc.bag < 30 && !S.f.dryMark) { S.f.dryMark = true; mark("good", "The bag was changed with " + n(p.bag, 0) + " mL left, before it ran dry."); }
        p.spiked = true; p.bag = S.u.vol; note("New bag hung: " + S.u.vol + " mL."); if (p.alarm === "empty") { p.alarm = null; S.screen = p.rate > 0 ? "paused" : S.screen; } } },
    { g: "Bag and line", id: "prime", label: "Prime the line", on: function () { return S.pump.spiked; }, run: function () {
        const p = S.pump;
        if (p.loaded && !p.doorOpen) return card("Line", "The set is inside the pump", ["To run fluid through the line you have to take the set out. Open the door first."]);
        if (p.air && S.f.airAt != null) { mark("good", "Air in the line: you flushed it out before restarting, " + span(S.t - S.f.airAt) + " after it appeared."); S.f.airAt = null; }
        p.primed = true; p.air = false; p.bag = Math.max(0, p.bag - 15); p.loaded = false;
        if (S.connected) { S.connected = false; note("Line disconnected from the patient, flushed clear of air. Reconnect it."); } else note("Line primed. No air left in it."); } },
    { g: "Bag and line", id: "door", label: function () { return S.pump.doorOpen ? "Load the set and close the door" : "Open the pump door"; }, on: function () { return true; }, run: function () {
        const p = S.pump;
        if (p.doorOpen) { p.loaded = true; if (S.latch) return card("Pump", "The door will not stay shut", ["The latch is cracked. The door swings open again as soon as you let go."]); p.doorOpen = false; note("Set loaded, door closed."); return; }
        p.doorOpen = true; note("Pump door opened.");
        if (p.loaded && p.clampOpen && p.spiked && p.bag > 0) {
          if (p.freeFlow) { S.f.freeFlowed = true; S.f.deviceFault = true; mark("bad", "The door was opened with the roller clamp open, and the free-flow clip on this pump was broken. The bag ran into the patient by gravity until the clamp or the door was closed."); card("Line", "The chamber is running in a stream", ["Fluid is pouring through the drip chamber. Nothing in the pump is holding the line."]); }
          else note("The free-flow clip closed the line as the door opened.");
        } else if (p.freeFlow && p.loaded && S.started && !S.f.ffGood) { S.f.ffGood = true; mark("good", "You closed the roller clamp before opening the door. On this pump the free-flow clip was broken, so the clamp was the only thing holding the bag back."); } } },
    { g: "Bag and line", id: "clamp", label: function () { return S.pump.clampOpen ? "Close the roller clamp" : "Open the roller clamp"; }, on: function () { return S.pump.spiked; }, run: function () {
        const p = S.pump; p.clampOpen = !p.clampOpen; note("Roller clamp " + (p.clampOpen ? "opened." : "closed."));
        if (p.clampOpen && p.stored > 0 && !p.kink) { const b = p.stored; p.stored = 0; bolus(b, "The clamp was opened on a line the pump had pressurised."); } } },
    { g: "Bag and line", id: "connect", label: function () { return S.connected ? "Disconnect the line from the patient" : "Connect the line to the patient"; }, on: function () { return S.pump.spiked; }, run: function () {
        S.connected = !S.connected; note(S.connected ? "Line connected to the cannula." : "Line disconnected from the cannula."); } },
    { g: "Bag and line", id: "check", label: "Check the line from bag to arm", on: function () { return true; }, run: function () {
        const p = S.pump, L = [], C = []; S.f.lineChecked = true;
        L.push(p.spiked ? "Bag: about " + n(p.bag, 0) + " mL left." : "No bag on the stand.");
        if (p.spiked) L.push(S.flow > 600 ? "Drip chamber: running in a stream." : S.flow > 0 ? "Drip chamber: drops are falling." : "Drip chamber: nothing is dripping.");
        if (p.spiked) L.push("Roller clamp: " + (p.clampOpen ? "open." : "closed."));
        if (p.air || (p.spiked && !p.primed)) L.push("There is air in the line above the pump."); else if (p.alarm === "air") L.push("You follow the line from the chamber to the cannula. There is no air in it anywhere.");
        if (p.kink) { L.push("The line is kinked where it runs under the bed rail."); C.push({ label: "Straighten it", run: function () { straighten(false); } }, { label: "Clamp it, let the pressure off at the pump, then straighten it", run: function () { straighten(true); } });
          if (S.f.silent && !S.f.silentFound) { S.f.silentFound = true; mark(S.t - S.f.kinkAt <= 8 ? "good" : "bad", "The line had been blocked for " + span(S.t - S.f.kinkAt) + " with no alarm when you found it. The pump's display had kept counting."); } }
        if (S.leak) { L.push("The connection at the cannula is loose and the sheet under the arm is wet."); C.push({ label: "Tighten the connection and change the sheet", run: function () { S.leak = false; mark(S.t - S.f.leakAt <= 90 ? "good" : "bad", "The leak at the cannula was found and fixed " + span(S.t - S.f.leakAt) + " after it started."); note("Connection tightened."); S.card = null; } }); }
        L.push(S.connected ? "Cannula: the line is connected" + (S.leak ? "." : " and the site looks healthy.") : "The line is not connected to the patient.");
        card("Line", "From the bag down to the arm", L, C); } },
    { g: "Pump", id: "plug", label: "Plug the pump into the wall", on: function () { return !S.pump.mains; }, run: function () {
        const p = S.pump; p.mains = true; if (p.alarm === "lowbatt") p.alarm = null; note("Pump plugged in.");
        if (S.f.unplugAt != null && p.on) mark("good", "The pump was back on mains power " + span(S.t - S.f.unplugAt) + " after it was unplugged, with " + n(p.battery, 0) + " min of battery left."); S.f.unplugAt = null; } },
    { g: "Pump", id: "swap", label: "Swap the pump for another one", on: function () { return true; }, run: function () {
        card("Pump", "Swap the pump?", ["Fetching another pump and moving the set across takes about three minutes. The infusion stands still for that time."], [{ label: "Swap it", run: swap }, { label: "Keep this one", run: function () { S.card = null; } }]); } },
    { g: "Pump", id: "report", label: "Tag the pump and report the fault", on: function () { return !S.f.reported; }, run: function () {
        S.f.reported = true; note("Pump tagged as faulty and reported to clinical engineering."); mark(S.f.deviceFault ? "good" : "note", S.f.deviceFault ? "The fault was reported, so the pump does not go back into the pool for the next patient." : "A pump was reported that had shown no fault."); } },
    { g: "Patient", id: "assess", label: "Look at the patient and ask how they feel", on: function () { return true; }, run: function () { S.f.assessed = true; card("Patient", "At the bedside", assess()); } },
    { g: "Patient", id: "glucose", label: "Measure blood glucose", on: function () { return S.sc.drug === "insulin"; }, run: function () {
        const g = S.pat.v.glucose; S.lab = { name: "Glucose", text: n(g, 1) + " mmol/L", t: S.t }; S.f.glu = (S.f.glu || 0) + 1; note("Bedside glucose: " + n(g, 1) + " mmol/L."); } },
    { g: "Patient", id: "sugar", label: "Give 10 g glucose IV", on: function () { return S.sc.drug === "insulin"; }, run: function () {
        const g = S.pat.v.glucose; S.pat.G += 55.5 / M.P.ins.VG; M.vitals(S.pat); note("10 g glucose given IV."); mark(g < 4 ? "good" : "note", g < 4 ? "Glucose was " + n(g, 1) + " mmol/L and you gave 10 g of glucose." : "10 g of glucose was given at a glucose of " + n(g, 1) + " mmol/L."); } },
    { g: "Patient", id: "aptt", label: "Send blood for aPTT", on: function () { return S.sc.drug === "heparin" && !S.labDue; }, run: function () {
        S.labDue = S.t + 45; S.f.apttSent = (S.f.apttSent || []).concat(S.t); note("Blood sent for aPTT. The laboratory needs about 45 minutes.");
        if (S.f.apttSent.length === 1) mark(S.started && Math.abs(S.t - 360) <= 45 ? "good" : "note", "First aPTT sent " + span(S.t) + " after the start. The order asks for six hours."); } },
    { g: "Patient", id: "hbolus", label: "Give a heparin bolus", on: function () { return S.sc.drug === "heparin"; }, run: function () {
        const give = function (u) { return function () { M.stepPatient(S.pat, u * S.sc.kg, 0); note("Heparin bolus " + u + " units/kg given."); const e = S.f.expect ? M.raschke(S.f.expect.aptt).bolus : 0; mark(e === u ? "good" : "bad", "A heparin bolus of " + u + " units/kg was given" + (e === u ? ", as the nomogram asks." : e ? ". The nomogram asked for " + e + "." : " with no nomogram row asking for one.")); S.card = null; }; };
        card("Heparin", "Bolus from a syringe", ["The nomogram decides whether a bolus is due and how large."], [{ label: "40 units/kg", run: give(40) }, { label: "80 units/kg", run: give(80) }, { label: "No bolus", run: function () { S.card = null; } }]); } },
    { g: "Team", id: "double", label: "Ask a colleague to check the pump against the order", on: function () { return S.pump.rate > 0 || S.screen === "review"; }, run: function () {
        const p = S.pump, sc = S.sc, d = S.d, L = []; S.f.doubleChecked = true;
        const dose = S.screen === "review" && !S.tit ? S.prog.dose : p.dose, drug = S.screen === "review" && !S.tit ? S.prog.drug : p.drug, kg = S.screen === "review" && !S.tit ? S.prog.kg : p.kg;
        L.push("Order: " + d.label.toLowerCase() + " " + n(sc.dose, 2) + " " + d.doseUnit + (d.perKg ? ", " + sc.kg + " kg." : "."));
        L.push("Pump: " + M.DRUGS[drug].label.toLowerCase() + " " + n(dose, 2) + " " + M.DRUGS[drug].doseUnit + (M.DRUGS[drug].perKg ? ", " + n(kg, 1) + " kg." : "."));
        const same = drug === sc.drug && Math.abs(dose - sc.dose) < 1e-6 && (!d.perKg || Math.abs(kg - sc.kg) < 1);
        L.push(same ? "\"Drug, dose and weight are the same on both.\"" : "\"These two do not say the same thing.\"" + (S.started && !S.f.wrongStart && drug === sc.drug && (!d.perKg || Math.abs(kg - sc.kg) < 1) ? " The dose may have been changed on purpose since the order was written." : ""));
        card("Colleague", "Independent double check", L); } },
    { g: "Team", id: "doctor", label: "Call the doctor", on: function () { return true; }, run: function () { card("Doctor", "On the phone", doctor()); note("Doctor called."); } }
  ];

  function assess() {
    const v = S.pat.v, k = S.sc.drug, L = [];
    if (k === "noradrenaline") L.push(v.map < 55 ? "Drowsy, cold hands, mottled knees." : v.map > 92 ? "Says the head is pounding. The pulse is slow and hard." : v.map < 65 ? "Sleepy but answers. Hands are cool." : "Awake, warm hands.");
    if (k === "heparin") L.push(bleeding() ? "Blood is oozing around the cannula and there is a new bruise on the forearm." : "No bleeding at the cannula, no new bruises.");
    if (k === "insulin") L.push(v.glucose < 3 ? "Confused, sweating, trembling. Does not answer properly." : v.glucose < 4 ? "Sweaty and shaky. Says they feel anxious and hungry." : "Awake and comfortable." + (S.pat.feed ? " The feed is running." : " The feed pump is switched off."));
    if (k === "morphine") { L.push(v.rr < 8 ? "Hard to rouse. Slow, shallow breaths, small pupils." : v.rr < 10 ? "Asleep, wakes to voice, drifts off again mid-sentence." : "Awake and talking."); if (v.rr >= 8) L.push("Pain score: " + Math.round(v.pain) + " out of 10."); }
    L.push("Breathing " + Math.round(v.rr) + " per minute.");
    if (S.leak) L.push("The sheet under the forearm is wet.");
    return L;
  }
  function doctor() {
    const p = S.pump, v = S.pat.v, k = S.sc.drug;
    if (p.alarm && p.alarm !== "lowbatt" || !p.on) return ["\"Sort the pump out first. If it cannot be trusted, get another one.\""];
    if (S.f.wrongStart) return ["\"Read me what the pump says and what I wrote. They should be the same.\""];
    if (k === "noradrenaline") return [v.map < 65 ? "\"Pressure under 65? Go up by 0.05 and look again in a few minutes. If nothing changes when you go up, check that the drug is reaching the patient.\"" : v.map > 80 ? "\"That is more pressure than we need. Come down by 0.05 at a time.\"" : "\"Between 65 and 75 is where I want it. Leave it.\""];
    if (k === "heparin") return [S.lab ? "\"Use the nomogram row for " + S.lab.text + ".\"" : "\"Send an aPTT six hours after the start and follow the nomogram.\"", bleeding() ? "\"Bleeding? Stop the infusion now. I am coming.\"" : ""].filter(Boolean);
    if (k === "insulin") return [!S.pat.feed ? "\"No feed going in? Then halve the insulin now and check the glucose every half hour.\"" : S.lab ? "\"Follow the scale for " + S.lab.text + ".\"" : "\"Check a glucose and follow the scale.\""];
    return [v.rr < 10 ? "\"Under 10 breaths a minute: stop the infusion now and stay with the patient. I am coming.\"" : v.pain >= 5 ? "\"If the pain is back, first make sure the morphine is reaching the patient.\"" : "\"Leave it as ordered. Watch the breathing.\""];
  }

  /* ---------- end of shift ---------- */
  function finish() {
    if (S.over) return;
    S.over = true; S.pump.running = false;
    const f = S.f, p = S.pump, k = S.sc.drug, u = S.u, T = S.t;
    if (f.wrongStart) mark("bad", S.sc.runDose ? "The pump ran at " + n(f.wrongStart, 0) + " times the order for the whole shift. It was never read against the order sheet." : "The wrong dose was never corrected.");
    if (p.sensorDead && !f.swapped) mark("bad", "The pump with the failed pressure sensor stayed in use" + (f.silentFound ? " after the blockage was found." : " and the blocked line was not found."));
    if (p.kink && !f.silent) mark("bad", "The line was still kinked at the end of the shift.");
    if (S.leak) mark("bad", "The leak at the cannula was not found. From " + clock(f.leakAt) + " on, the morphine went into the sheet.");
    if (f.falseAlarms >= 2 && !f.swapped) mark("note", "The air alarm went off " + f.falseAlarms + " times with no air in the line, and the pump stayed in use.");
    if (S.latch) mark("bad", "The pump with the cracked latch was still on the stand at the end.");
    if (f.deviceFault && !f.reported && (f.swapped || f.trapUsed || f.freeFlowed)) mark("note", "The faulty pump was not reported. It will be back in the equipment pool tomorrow.");
    if (f.feedAt != null && !f.feedDone) mark("bad", "The feed stopped at " + clock(f.feedAt) + " and the insulin ran on unchanged.");
    if (f.unplugAt != null && p.on) mark("note", "The pump was still on battery at the end of the shift.");
    if (f.completeAt != null) mark("bad", "The pump stopped with \"Infusion complete\" at " + clock(f.completeAt) + " and was not restarted.");
    if (f.expect && f.expect.change && T - f.expect.t > 60) mark("bad", "The aPTT of " + n(f.expect.aptt, 0) + " s came back at " + clock(f.expect.t) + " and the rate was not changed.");
    if (k === "heparin" && !f.apttSent && T > 420) mark("bad", "No aPTT was sent. Nobody knows how anticoagulated this patient is.");
    if (k === "insulin") { const due = Math.floor(T / 60); if (due >= 2) mark((f.glu || 0) >= due - 1 ? "good" : "bad", "Glucose was measured " + (f.glu || 0) + " times in " + span(T) + ". The order asks for every hour."); }
    if (!S.started) mark("note", "The infusion was never started.");
    if (k === "noradrenaline" && S.under > 15) mark("bad", "The pressure was under the target of 65 mmHg for " + span(S.under) + " in all.");

    let verdict;
    if (k === "noradrenaline") verdict = "Mean arterial pressure was under 60 mmHg for " + span(S.lo) + " and over 90 mmHg for " + span(S.hi) + " of " + span(T) + ". It ranged from " + n(S.min, 0) + " to " + n(S.max, 0) + ".";
    if (k === "heparin") verdict = "The aPTT was above 90 seconds for " + span(S.hi) + " (after the bolus had worn off) and below 46 seconds for " + span(S.lo) + " (after the first six hours).";
    if (k === "insulin") verdict = "Glucose was under 4 mmol/L for " + span(S.lo) + ". The lowest value was " + n(S.min, 1) + " mmol/L" + (S.min <= 2.2 ? ", which counts as severe hypoglycaemia [9]." : ".");
    if (k === "morphine") verdict = "Breathing was under 10 per minute for " + span(S.lo) + ", slowest " + n(S.min, 0) + ". Pain was 7 or more for " + span(S.pain) + ".";
    if (!S.hist.length) verdict = "The clock never started, so there is nothing to chart.";

    const tones = { good: "Went well", bad: "Went wrong", note: "Worth noting" };
    const marks = S.marks.length ? S.marks.map(function (m) { return "<li><span class='tag " + m.tone + "'>" + tones[m.tone] + "</span><span>" + m.text + "</span></li>"; }).join("") : "<li><span class='tag note'>Worth noting</span><span>Nothing was recorded. A quiet shift, or a short one.</span></li>";
    $("debrief").innerHTML = "<h2>Debrief: " + S.sc.bed + ", " + S.d.label.toLowerCase() + "</h2><p class='verdict'>" + verdict + "</p>" +
      (S.hist.length ? "<h3>" + u.label + "</h3>" + chart() : "") + "<h3>What you did</h3><ul class='marks'>" + marks + "</ul>" +
      "<h3>What this bed was about</h3><p>" + S.sc.theme + "</p><p class='again'><button class='act go' data-go='" + S.sc.id + "'>Run this bed again</button><button class='act strong' data-go=''>Pick another bed</button></p>";
    show("debrief", true); render();
    $("debrief").scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" }); $("debrief").focus({ preventScroll: true });
  }

  function chart() {
    const u = S.u, W = 720, H = 220, L = 44, R = 12, T = 12, B = 28, dur = Math.max(S.t, 1);
    const x = function (t) { return L + (W - L - R) * t / dur; }, y = function (v) { return T + (H - T - B) * (1 - (Math.min(u.y[1], Math.max(u.y[0], v)) - u.y[0]) / (u.y[1] - u.y[0])); };
    const pts = S.hist.map(function (h) { return n(x(h.t), 1) + "," + n(y(h.y), 1); }).join(" ");
    const dmax = Math.max.apply(null, S.hist.map(function (h) { return h.dose; }).concat(S.sc.dose)) * 1.15, yd = function (d) { return H - B - 40 * d / dmax; };
    let dose = ""; S.hist.forEach(function (h, i) { dose += (i ? " L" : "M") + n(x(h.t), 1) + " " + n(yd(i ? S.hist[i - 1].dose : h.dose), 1) + " L" + n(x(h.t), 1) + " " + n(yd(h.dose), 1); });
    let ticks = ""; for (let i = 0; i <= 4; i++) { const v = u.y[0] + (u.y[1] - u.y[0]) * i / 4; ticks += "<line x1='" + L + "' x2='" + (W - R) + "' y1='" + y(v) + "' y2='" + y(v) + "' stroke='#C4CBC4' stroke-width='1'/><text x='" + (L - 8) + "' y='" + (y(v) + 4) + "' text-anchor='end'>" + n(v, 0) + "</text>"; }
    for (let i = 0; i <= 4; i++) { const t = dur * i / 4; ticks += "<text x='" + x(t) + "' y='" + (H - 8) + "' text-anchor='" + (i === 0 ? "start" : i === 4 ? "end" : "middle") + "'>" + clock(t) + "</text>"; }
    return "<svg class='chart' viewBox='0 0 " + W + " " + H + "' role='img' aria-label='" + u.label + " over the shift, with the target band and the dose on the pump'>" +
      "<rect x='" + L + "' y='" + y(u.band[1]) + "' width='" + (W - L - R) + "' height='" + (y(u.band[0]) - y(u.band[1])) + "' fill='#E4F1E9'/>" + ticks +
      "<path d='" + dose + "' fill='none' stroke='#59645D' stroke-width='1.5' stroke-dasharray='4 3'/><polyline points='" + pts + "' fill='none' stroke='#17201C' stroke-width='2' stroke-linejoin='round'/>" +
      "</svg><p class='cap'>Solid line: the patient. Shaded band: the target. Dashed line: the dose on the pump while it ran, on its own scale.</p>";
  }

  /* ---------- drawing: things that change when something happens ---------- */
  function lcdHtml() {
    const p = S.pump, g = S.prog, drug = S.tit ? p.drug : g.drug, d = drug ? M.DRUGS[drug] : null;
    if (!p.on) return "";
    const top = "<div class='top'><span>" + (p.drug ? M.DRUGS[p.drug].label + " " + conc(M.DRUGS[p.drug]) : "No program") + "</span><span id='lcdPow'></span></div>";
    const msg = S.msg ? "<p class='band warn'>" + S.msg + "</p>" : "";
    let s;
    if (p.alarm && p.alarm !== "lowbatt") s = "<p class='band alarm'>" + M.ALARMS[p.alarm] + "</p><p>" + ({ occlusion: "Pressure is building below the pump", upstream: "No fluid is coming from above the pump", air: "The detector sees air in the line", door: "The door is not shut", empty: p.bag > 1 ? "The volume to be infused has been given" : "The bag is empty", notset: "No set is loaded", fault: "The pump has stopped. Take it out of use." }[p.alarm]) + "</p><p class='hint'>" + (p.alarm === "fault" ? "" : "Find the cause, then press Clear") + "</p>";
    else if (S.screen === "drug") s = "<p class='ttl'>Drug library: press a number</p><ol>" + Object.keys(M.DRUGS).map(function (k) { return "<li>" + M.DRUGS[k].label + ", " + conc(M.DRUGS[k]) + "</li>"; }).join("") + "</ol>";
    else if (S.screen === "weight") s = "<p class='ttl'>Patient weight</p><div class='entry' id='lcdEntry'>" + (S.entry || "&nbsp;") + "<small>" + S.wUnit + "</small></div><button class='soft' data-k='unit'>Change unit: kg or lb</button><p class='hint'>Enter to accept, Back to return</p>";
    else if (S.screen === "dose") s = "<p class='ttl'>" + (S.tit ? "New dose" : "Dose") + "</p><div class='entry' id='lcdEntry'>" + (S.entry || "&nbsp;") + "<small>" + d.doseUnit + "</small></div><p class='hint'>" + (S.tit ? "Now " + n(p.dose, 2) + " " + d.doseUnit + ". " : "") + "Enter to accept, Clear to retype.</p>";
    else if (S.screen === "soft") s = "<p class='band warn'>Above the soft limit</p><p><b>" + n(g.newDose, 2) + " " + d.doseUnit + "</b> is more than the usual maximum of " + d.soft + " for " + d.label.toLowerCase() + ".</p><p class='hint'>Enter to confirm this dose. Back to retype it.</p>";
    else if (S.screen === "hard") s = "<p class='band alarm'>Above the hard limit</p><p><b>" + n(g.newDose, 2) + " " + d.doseUnit + "</b> is more than " + d.hard + ". The pump will not accept it.</p><p class='hint'>Enter or Back to retype</p>";
    else if (S.screen === "vtbi") s = "<p class='ttl'>Volume to be infused</p><div class='entry' id='lcdEntry'>" + (S.entry || "&nbsp;") + "<small>mL</small></div><p class='hint'>Enter to accept, Clear to retype</p>";
    else if (S.screen === "review") { const dose = S.tit ? g.newDose : g.dose, kg = S.tit ? p.kg : g.kg, rate = M.rateFor(drug, dose, kg || 1), vt = S.tit ? p.vtbi : g.vtbi;
      s = "<p class='ttl'>Review, then Enter to confirm</p><div class='row'><span>Drug</span><b>" + d.label + " " + conc(d) + "</b></div>" + (d.perKg ? "<div class='row'><span>Weight</span><b>" + (S.tit || /kg$/.test(g.wEntry) ? n(kg, 1) + " kg" : g.wEntry + " = " + n(kg, 1) + " kg") + "</b></div>" : "") +
        "<div class='row'><span>Dose</span><b>" + n(dose, 2) + " " + d.doseUnit + "</b></div><div class='row'><span>Rate</span><b>" + n(rate, 1) + " mL/h</b></div><div class='row'><span>Volume</span><b>" + n(vt, 0) + " mL in " + span(vt / rate * 60) + "</b></div>"; }
    else { const run = S.screen === "run" && p.running, pd = M.DRUGS[p.drug];
      s = "<p class='ttl'>" + (run ? "Infusing" : p.rate > 0 ? "Paused, press Start to run" : "Ready") + "</p><div class='big'>" + n(p.rate, 1) + "<small>mL/h</small></div>" + (run ? "<div class='bars'><i></i><i></i><i></i><i></i></div>" : "") +
        "<div class='row'><span>Dose</span><b>" + n(p.dose, 2) + " " + pd.doseUnit + (pd.perKg ? " at " + n(p.kg, 1) + " kg" : "") + "</b></div><div class='row'><span>Given</span><b id='lcdInf'></b></div><div class='row'><span>Left to give</span><b id='lcdLeft'></b></div>" +
        "<div><button class='soft' data-k='volume'>Set volume</button> " + (run ? "" : "<button class='soft' data-k='newprog'>New program</button>") + "</div>"; }
    return top + "<div class='scr'>" + (p.alarm === "lowbatt" ? "<p class='band warn'>Low battery. Plug the pump in.</p>" : "") + msg + s + "</div>";
  }

  function render() {
    const p = S.pump;
    $("lcd").innerHTML = lcdHtml(); $("lcd").classList.toggle("dark", !p.on);
    const lamp = !p.on ? "" : p.alarm && p.alarm !== "lowbatt" ? "alarm" : p.alarm ? "adv" : p.running ? "run" : "";
    $("lamp").className = "lamp " + lamp; $("sLamp").setAttribute("class", "lampdot " + (lamp || "off"));
    $("lampT").textContent = !p.on ? "Off" : lamp === "alarm" ? "Alarm" : lamp === "adv" ? "Advisory" : lamp === "run" ? "Infusing" : "Standby";

    let h = "", group = "";
    ACT.forEach(function (a, i) {
      if (!a.on()) return;
      if (a.g !== group) { h += (group ? "</div></div>" : "") + "<div><h3>" + a.g + "</h3><div class='row'>"; group = a.g; }
      h += "<button class='act' data-a='" + i + "' id='a-" + a.id + "'" + (S.over ? " disabled" : "") + ">" + (typeof a.label === "function" ? a.label() : a.label) + "</button>";
    });
    $("hands").innerHTML = h + "</div></div>";

    const c = S.card;
    $("card").innerHTML = c ? "<p class='who'>" + c.who + "</p><h3>" + c.title + "</h3><div class='body'>" + (c.lines.length > 1 ? "<ul>" + c.lines.map(function (l) { return "<li>" + l + "</li>"; }).join("") + "</ul>" : "<p>" + (c.lines[0] || "") + "</p>") + "</div>" +
      (c.choices.length ? "<div class='choices'>" + c.choices.map(function (ch, i) { return "<button class='act strong' data-c='" + i + "'" + (S.over ? " disabled" : "") + ">" + ch.label + "</button>"; }).join("") + "</div>" : "") : "<p class='who'>Bedside</p><h3>Nothing new</h3><div class='body'><p>What you find and what people tell you appears here</p></div>";
    $("notes").innerHTML = S.notes.slice(0, 40).map(function (x) { return "<li><time>" + clock(x.t) + "</time><span>" + (x.text.indexOf(". ") < 0 ? x.text.replace(/\.$/, "") : x.text) + "</span></li>"; }).join("");

    const f = S.f, steps = S.sc.mode === "new" && !S.f.swapped
      ? [["Bag label read against the order", f.labelRead], ["Bag hung and spiked", p.spiked], ["Line primed", p.primed], ["Set loaded, door closed", p.loaded && !p.doorOpen], ["Line connected to the patient", S.connected], ["Roller clamp open", p.clampOpen && p.spiked], ["Pump programmed and reviewed", p.rate > 0], ["Started", S.started]]
      : [["Pump read against the order", f.doubleChecked], ["Line checked from bag to arm", f.lineChecked], ["Patient looked at", f.assessed], ["Pump on mains power", p.mains], ["Infusion running", p.running]];
    $("check").innerHTML = "<h3>" + (S.sc.mode === "new" && !S.f.swapped ? "Before the first drop" : "Taking over") + "</h3><ul class='steps'>" + steps.map(function (s) { return "<li class='" + (s[1] ? "done" : "") + "'>" + s[0] + "</li>"; }).join("") + "</ul><p class='meta'>The list shows what has been done, not whether it was done right</p>";

    show("bag", p.spiked); show("airB", p.spiked && (p.air || !p.primed)); show("doorShut", !p.doorOpen); show("doorOpenG", p.doorOpen); show("setIn", p.loaded);
    show("lineOn", p.spiked && S.connected); show("lineOff", p.spiked && !S.connected); show("kinkG", p.kink); show("leak", S.leak);
    show("cableIn", p.mains); show("cableOut", !p.mains);
    $("wheel").setAttribute("fill", p.clampOpen ? "#2FA36B" : "#17201C"); $("wheel").setAttribute("cx", p.clampOpen ? 574 : 568); $("clampT").textContent = p.clampOpen ? "clamp open" : "clamp closed";
    $("miniA").textContent = !p.on ? "" : p.rate > 0 ? n(p.rate, 1) + " mL/h" : "no program"; $("miniB").textContent = $("lampT").textContent;
    document.querySelectorAll(".speed button").forEach(function (b) { b.setAttribute("aria-pressed", String(+b.dataset.speed === S.mul)); });
    $("endBtn").disabled = S.over;
    slow();
  }

  /* ---------- drawing: things that change all the time ---------- */
  function slow() {
    const p = S.pump, v = S.pat.v, k = S.sc.drug, u = S.u;
    $("barClock").textContent = clock(S.t);
    $("barLeft").textContent = S.over ? "shift over" : S.started ? span(Math.max(0, u.dur - S.t)) + " of the shift left" + (p.alarm && p.alarm !== "lowbatt" ? ", clock slowed for the alarm" : "") : "clock starts with the first Start";
    const set = function (id, tile, val, bad) { $(id).textContent = val; $(tile).classList.toggle("bad", bad); };
    set("vHr", "tHr", Math.round(v.hr), v.hr > 120 || v.hr < 45); set("vMap", "tMap", Math.round(v.map), v.map < 60 || v.map > 92);
    set("vSpo2", "tSpo2", Math.round(v.spo2), v.spo2 < 90); set("vRr", "tRr", Math.round(v.rr), v.rr < 10);
    $("labName").textContent = S.lab ? S.lab.name : k === "heparin" ? "aPTT" : k === "insulin" ? "Glucose" : "Last result";
    $("labVal").textContent = S.lab ? S.lab.text : S.labDue ? "in the lab" : k === "insulin" && !S.started ? "11.4 mmol/L" : "none yet";
    $("labWhen").textContent = S.lab ? "measured at " + clock(S.lab.t) : S.labDue ? "result at about " + clock(S.labDue) : k === "insulin" && !S.started ? "this morning" : "";
    const pow = $("lcdPow"); if (pow) pow.textContent = p.mains ? "Mains" : "Battery " + Math.ceil(p.battery) + " min";
    $("power").textContent = !p.on && !p.mains && p.battery <= 0 ? "Battery flat" : p.mains ? "Mains power" : "On battery";
    const inf = $("lcdInf"); if (inf) { inf.textContent = n(p.infused + p.ghost, 1) + " mL"; $("lcdLeft").textContent = p.vtbi > 0 ? n(p.vtbi, 1) + " mL, " + span(p.vtbi / p.rate * 60) : "0 mL"; }
    const fy = 42 + 92 * (1 - Math.max(0, p.bag) / u.vol); $("bagFluid").setAttribute("y", n(fy, 1)); $("bagFluid").setAttribute("height", n(134 - fy, 1));
    show("pool", p.bag > 0 || p.primed); show("puddle", S.flow > 0 && !S.connected);

    const out = k === "morphine" && v.rr < 10 || k === "insulin" && v.glucose < 3 || k === "noradrenaline" && v.map < 50;
    show("eyesOpen", !out); show("eyesShut", out);
    $("mouth").setAttribute("d", v.pain >= 5 && !out ? "M87 247 q6 -5 12 -1" : out ? "M89 246 h9" : "M87 245 q6 3 12 -1");
    $("head").setAttribute("fill", v.spo2 < 88 ? "#B9B4C9" : v.map < 56 ? "#DCD3C6" : "#E3BFA3"); $("arm").setAttribute("fill", v.spo2 < 88 ? "#B9B4C9" : "#E3BFA3");
    show("sweat", k === "insulin" && v.glucose < 4 || k === "noradrenaline" && v.map < 56); show("bleed", k === "heparin" && bleeding());
    const say = out ? "" : k === "morphine" && v.pain >= 5 ? "It hurts. " + Math.round(v.pain) + " out of 10." : k === "insulin" && v.glucose < 4 ? "I feel shaky and sweaty." : k === "noradrenaline" && v.map < 58 ? "I feel faint." : k === "noradrenaline" && v.map > 92 ? "My head is pounding." : k === "heparin" && bleeding() ? "My nose is bleeding." : "";
    show("bubble", !!say); $("bubbleT").textContent = say; $("says").textContent = say ? "The patient says: \"" + say + "\"" : "";
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.25, (now - lastFrame) / 1000 || 0); lastFrame = now;
    if (!S) return;
    const p = S.pump, v = S.pat.v;
    if (S.started && !S.over && S.mul > 0) advance(dt * Math.min(S.u.speed * S.mul, (p.alarm && p.alarm !== "lowbatt") || S.flow > 600 ? 0.25 : Infinity));   /* slow down while something needs hands */
    const now2 = [p.alarm, p.on, p.running, S.screen, S.events.length, !!S.labDue, S.lab && S.lab.t, S.over, p.primed, p.kink, p.air, S.leak, p.mains, p.doorOpen, S.card && S.card.title, S.notes.length, S.marks.length].join("|");
    if (now2 !== sig) { sig = now2; render(); }
    if (now - lastSlow > 250) { lastSlow = now; slow(); }

    /* breathing, drops and flow run in real time, whatever the clock does */
    S.breath += v.rr / 60 * dt; S.beat += v.hr / 60 * dt;
    if (!calm) $("chest").setAttribute("ry", n(20 + 3.5 * Math.sin(S.breath * 2 * Math.PI), 2));
    const flowing = S.flow > 0 && p.spiked;
    if (flowing && !calm) {
      const every = 3600 / (S.flow * 20), fall = Math.min(0.9, 0.3 / every); S.drip = (S.drip + dt / every) % 1;   /* a 20 drops per mL chamber */
      const d = $("drop"); d.removeAttribute("hidden");
      if (S.drip < 1 - fall) { d.setAttribute("cy", 146); d.setAttribute("r", n(0.8 + 1.6 * S.drip / (1 - fall), 2)); } else { d.setAttribute("cy", n(146 + 16 * (S.drip - 1 + fall) / fall, 1)); d.setAttribute("r", 2.2); }
      S.dash -= dt * (6 + 5 * Math.sqrt(S.flow)); $("flow").setAttribute("stroke-dashoffset", n(S.dash, 1));
    } else show("drop", false);
    show("stream", S.flow > 600); show("flow", flowing && S.connected && !calm);
    trace(dt);
  }

  function trace(dt) {
    const c = $("trace").getContext("2d"), W = 900, x0 = S.tx, x1 = x0 + dt * 110;
    if (calm) return;
    const ecg = function (ph) { const g = function (m, w, a) { return a * Math.exp(-Math.pow((ph - m) / w, 2)); }; return g(0.18, 0.035, 0.12) - g(0.275, 0.012, 0.15) + g(0.3, 0.014, 1) - g(0.325, 0.012, 0.22) + g(0.55, 0.06, 0.25); };
    c.fillStyle = "#1D2420"; c.fillRect(x0 % W, 0, Math.min(40, W), 112);
    const beat0 = S.beat - S.pat.v.hr / 60 * dt, br0 = S.breath - S.pat.v.rr / 60 * dt, N = 6;   /* six points a frame, or the QRS spike slips between frames */
    const seg = function (color, f) { c.strokeStyle = color; c.lineWidth = 2; c.beginPath(); for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N; if (x > W) break; if (i) c.lineTo(x, f(i / N)); else c.moveTo(x, f(0)); } c.stroke(); };
    seg("#7BE0A0", function (k) { return 44 - 36 * ecg((beat0 + (S.beat - beat0) * k) % 1); });
    seg("#F4D06F", function (k) { return 88 - 14 * Math.sin((br0 + (S.breath - br0) * k) * 2 * Math.PI); });
    S.tx = x1 % W;
  }

  /* ---------- wiring ---------- */
  const drugs = Object.keys(UI);
  $("beds").innerHTML = drugs.map(function (k) {
    return "<div><h3>" + M.DRUGS[k].label + "</h3><ul>" + SC.filter(function (s) { return s.drug === k; }).map(function (s) {
      return "<li><button class='act bed' data-go='" + s.id + "'><b>" + s.bed + "</b><span>" + s.who + "</span><span>" + (s.mode === "new" ? "New infusion" : "Infusion running, you take over") + "</span></button></li>"; }).join("") + "</ul></div>";
  }).join("");
  document.addEventListener("click", function (e) {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.go !== undefined) { if (b.dataset.go) begin(b.dataset.go); else { S = null; show("run", false); show("debrief", false); show("picker", true); $("shift").scrollIntoView(); } }
    else if (b.id === "surprise") begin(SC[Math.floor(Math.random() * SC.length)].id);
    else if (!S) return;
    else if (b.dataset.k) key(b.dataset.k);
    else if (b.dataset.a) { S.card = null; ACT[+b.dataset.a].run(); render(); }
    else if (b.dataset.c) { S.card.choices[+b.dataset.c].run(); render(); }
    else if (b.dataset.speed) { S.mul = +b.dataset.speed; render(); }
    else if (b.id === "endBtn") finish();
  });

  $("selfRows").innerHTML = M.selfTest().map(function (r) { return "<tr><td>" + r.what + "</td><td>" + n(r.got, 3) + "</td><td>" + n(r.want, 3) + (r.tol ? " ± " + r.tol : "") + "</td><td>" + r.src + "</td><td class='" + (r.ok ? "ok'>agrees" : "fail'>differs") + "</td></tr>"; }).join("");

  /* for the browser test: drive the clock by hand instead of waiting for it */
  window.Sim = { beds: SC.map(function (s) { return s.id; }), begin: begin, state: function () { return S; }, key: key, advance: function (min) { advance(min); render(); }, act: function (id) { const b = $("a-" + id); if (!b) throw new Error("no such action on screen: " + id); b.click(); }, finish: finish };
  requestAnimationFrame(frame);
})();
