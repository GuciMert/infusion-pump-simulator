(function () {
  "use strict";

  /* =====================================================================
     1. Study definition
     Numbers are kept as text and compared as canonical strings, never as floats.
     The stored form uses a point as the decimal mark, whatever the participant typed.
     ===================================================================== */
  const SOFTWARE = "v1.2";
  const TASKS = {
    1: { target: { rate: "120", volume: "240" }, initial: { rate: "102", volume: "240" } },
    2: { target: { rate: "150", volume: "300" }, initial: { rate: "105", volume: "300" } }
  };
  const SEQUENCES = [
    { id: 1, label: "A/Task 1 then B/Task 2", trials: [{ version: "A", task: 1 }, { version: "B", task: 2 }] },
    { id: 2, label: "B/Task 1 then A/Task 2", trials: [{ version: "B", task: 1 }, { version: "A", task: 2 }] },
    { id: 3, label: "A/Task 2 then B/Task 1", trials: [{ version: "A", task: 2 }, { version: "B", task: 1 }] },
    { id: 4, label: "B/Task 2 then A/Task 1", trials: [{ version: "B", task: 2 }, { version: "A", task: 1 }] }
  ];
  /* Presses made within this time after a screen change are not acted on, so that the second
     press of a double click cannot land on a button of the new screen. On the task buttons
     every ignored press is logged. */
  const GUARD_MS = 500;
  const STORE_KEY = "infusion-pump-pilot/v2";
  const LEGACY_KEY = "infuzyon-pompasi-pilot/v1"; /* version 1.0, Turkish only */
  const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
  /* Below this width the card and the pump stack (same limit as in styles.css). */
  const STACKED_QUERY = "(max-width:719px)";

  /* =====================================================================
     2. Participant screens in two languages
     The page and the data files are in English. What the participant reads, and the
     questions the researcher asks afterwards, come in the language chosen for the session.
     The example numbers in the messages are kept far from the task values on purpose.
     ===================================================================== */
  const LANGS = {
    en: {
      mark: ".",
      ui: {
        footer: "Training simulation",
        readyTitle: "Start when you are ready",
        readyText: 'When you press "Begin task", the task card and the pump appear.',
        readyFine: "This is a training simulation. There is no real patient or medication.",
        begin: "Begin task",
        taskTitle: "Task",
        cardTitle: "Task card",
        cardInstruction: "Set the pump to the values on the task card and start it.",
        rate: "Flow rate", volume: "Volume to be infused", rateUnit: "mL/h", volumeUnit: "mL",
        settingsTitle: "Settings", summaryTitle: "Summary",
        start: "Start", next: "Continue", edit: "Edit",
        standby: "Standby", plate: "fictional training pump",
        doneTitle: "Task complete", nextTask: "Go to the next task",
        endText: "Both tasks are finished, thank you. Please let the researcher know.",
        researcher: "Researcher screen"
      },
      position: function (index, total) { return "Next task: " + index + " of " + total; },
      demoPosition: "Demo task",
      errors: {
        empty: "This field is empty. Enter a number greater than zero.",
        negative: "The value cannot be negative. Enter a number greater than zero.",
        zero: "The value cannot be zero. Enter a number greater than zero.",
        separator: "Use a point for decimals, not a comma (example: 12.5).",
        nan: "This is not a number. Type digits only (example: 75)."
      },
      questions: [
        "What did you think of the pump overall?",
        "Did you have any trouble using it? What kind of trouble?",
        "Was anything confusing? What was it?",
        "Do you think you made a mistake in either task?",
        "Was there a moment when you were about to make a mistake and caught it?"
      ],
      ask: {
        pair: function (rate, volume) { return rate + " mL/h and " + volume + " mL"; },
        wrongA: '"What did you look at just before you started the pump?"',
        wrongB: '"What did you look at when the summary appeared? What did that screen tell you?"',
        then: function (started, card) { return ' Then: "The pump started at ' + started + "; the card said " + card + '. How do you think that happened?"'; },
        corrected: '"Tell me about the moment you went back from the summary. What caught your eye?"',
        spoiled: '"What did you want to change after you went back from the summary?"',
        first: '"You changed the value on the pump in this task. What made you decide to do that?"',
        invalid: '"What happened while you were typing the number? What did the message tell you?"',
        returns: '"What were you trying to do when you moved back and forth between the summary and the settings?"',
        ignored: '"When you pressed the button, did what you expected happen?"'
      }
    },
    tr: {
      mark: ",",
      ui: {
        footer: "Eğitim simülasyonu",
        readyTitle: "Hazır olduğunuzda başlayın",
        readyText: "“Göreve başla” düğmesine bastığınızda görev kartı ve pompa ekrana gelir.",
        readyFine: "Bu bir eğitim simülasyonudur. Gerçek hasta ya da ilaç yoktur.",
        begin: "Göreve başla",
        taskTitle: "Görev",
        cardTitle: "Görev kartı",
        cardInstruction: "Pompayı görev kartındaki değerlere göre ayarlayın ve başlatın.",
        rate: "Akış hızı", volume: "Verilecek toplam hacim", rateUnit: "mL/saat", volumeUnit: "mL",
        settingsTitle: "Ayarlar", summaryTitle: "Özet",
        start: "Başlat", next: "Devam", edit: "Düzenle",
        standby: "Beklemede", plate: "kurgusal eğitim pompası",
        doneTitle: "Görev tamamlandı", nextTask: "Sonraki göreve geç",
        endText: "İki görev de bitti, teşekkürler. Lütfen araştırmacıya haber verin.",
        researcher: "Araştırmacı ekranı"
      },
      position: function (index, total) { return "Sıradaki görev: " + index + " / " + total; },
      demoPosition: "Demo görevi",
      errors: {
        empty: "Bu alan boş. Sıfırdan büyük bir sayı girin.",
        negative: "Değer negatif olamaz. Sıfırdan büyük bir sayı girin.",
        zero: "Değer sıfır olamaz. Sıfırdan büyük bir sayı girin.",
        separator: "Nokta kullanılamaz. Ondalık için virgül yazın (örnek: 12,5).",
        nan: "Bu bir sayı değil. Yalnızca rakam yazın (örnek: 75)."
      },
      questions: [
        "Pompayı genel olarak nasıl buldunuz?",
        "Kullanırken zorlandığınız bir yer oldu mu? Nasıl bir zorluktu?",
        "Kafanızı karıştıran bir şey oldu mu? Neydi?",
        "Görevlerde yaptığınızı düşündüğünüz bir hata var mı?",
        "Hata yapmak üzereyken fark edip düzelttiğiniz bir an oldu mu?"
      ],
      ask: {
        pair: function (rate, volume) { return rate + " mL/saat ve " + volume + " mL"; },
        wrongA: "“Pompayı başlatmadan hemen önce nelere baktınız?”",
        wrongB: "“Özet ekranı açıldığında neye baktınız? O ekran size ne söylüyordu?”",
        then: function (started, card) { return " Ardından: “Pompa " + started + " ile başladı, kartta " + card + " yazıyordu. Sizce bu nasıl oldu?”"; },
        corrected: "“Özet ekranından geri döndüğünüz anı anlatır mısınız? Ne dikkatinizi çekti?”",
        spoiled: "“Özetten geri döndükten sonra neyi değiştirmek istediniz?”",
        first: "“Bu görevde pompadaki değeri değiştirdiniz. Buna neye bakarak karar verdiniz?”",
        invalid: "“Sayıyı yazarken ne oldu? Çıkan ileti size ne anlattı?”",
        returns: "“Özet ile ayar ekranı arasında gidip gelirken ne yapmaya çalışıyordunuz?”",
        ignored: "“Düğmeye bastığınızda beklediğiniz şey oldu mu?”"
      }
    }
  };
  const ENTRY_LABELS = { empty: "empty", negative: "negative", zero: "zero", separator: "wrong decimal mark", nan: "not a number" };

  /* =====================================================================
     3. Pure functions: entry parsing, measurement, outcome class, CSV
     ===================================================================== */
  const NUMBER = { ".": /^[0-9]+(?:\.[0-9]+)?$/, ",": /^[0-9]+(?:,[0-9]+)?$/ };
  const NEGATIVE = { ".": /^[-\u2212]\s*[0-9]+(?:\.[0-9]+)?$/, ",": /^[-\u2212]\s*[0-9]+(?:,[0-9]+)?$/ };

  /* "0120" -> "120", "12.50" -> "12.5", "120.0" -> "120". The text must already match NUMBER[mark].
     The result always uses a point, so that values typed in different languages compare equal. */
  function canonical(text, mark) {
    const parts = text.split(mark);
    const whole = parts[0].replace(/^0+(?=[0-9])/, "");
    const frac = (parts[1] || "").replace(/0+$/, "");
    return frac ? whole + "." + frac : whole;
  }
  /* A stored value as the participant's language writes it. */
  function shown(value, mark) { return value.replace(".", mark); }

  /* Reads the text of a field. Returns { ok: true, value } or { ok: false, code }.
     Codes: empty, negative, separator (the other language's decimal mark), nan, zero.
     The other mark is never guessed at: "1,200" can be read as two different numbers. */
  function parseEntry(raw, mark) {
    const text = String(raw == null ? "" : raw).trim();
    if (text === "") return { ok: false, code: "empty" };
    if (NEGATIVE[mark].test(text)) return { ok: false, code: "negative" };
    if (!NUMBER[mark].test(text)) {
      const other = mark === "." ? "," : ".";
      return { ok: false, code: /^[0-9.,]+$/.test(text) && text.indexOf(other) !== -1 ? "separator" : "nan" };
    }
    const value = canonical(text, mark);
    if (value === "0") return { ok: false, code: "zero" };
    return { ok: true, value: value };
  }

  function isCorrectStart(task, rate, volume) {
    return rate === task.target.rate && volume === task.target.volume;
  }

  /* Whole milliseconds to seconds with three decimals. No division, so no rounding error. */
  function formatMs(ms, decimalMark) {
    const rest = String(ms % 1000);
    return Math.floor(ms / 1000) + decimalMark + "000".slice(rest.length) + rest;
  }
  /* A duration for reading on screen: one decimal is enough. */
  function plainSeconds(ms) { return (ms / 1000).toFixed(1); }
  function times(n, one, many) { return n + " " + (n === 1 ? one : many); }

  /* When a press happened. The browser stamps the event with the moment of the press; the
     handler runs whenever the main thread is free. If the stamp is not plausible (missing, in
     the future, older than 5 seconds, or on another clock) the handler's own time is used. */
  function eventTime(event, nowOverride) {
    const now = typeof nowOverride === "number" ? nowOverride : performance.now();
    const stamp = event && typeof event.timeStamp === "number" ? event.timeStamp : NaN;
    return stamp > 0 && stamp <= now + 1 && now - stamp < 5000 ? stamp : now;
  }

  /* The smallest step the browser clock can show (ms), sampled for at most 40 ms. If the clock
     does not move in that time the result is Infinity. Some privacy settings round the clock to
     100 ms, and in such a browser there is no point in talking about milliseconds. */
  function clockStep() {
    const wallBegin = Date.now();
    const begin = performance.now();
    let last = begin, step = Infinity, changes = 0;
    for (let i = 0; i < 5000000; i += 1) {
      const now = performance.now();
      if (now !== last) { step = Math.min(step, now - last); last = now; changes += 1; }
      if (changes >= 200 || now - begin > 40 || Date.now() - wallBegin > 60) break;
    }
    return step;
  }

  /* Every measure of a trial comes out of its event log. The durations and counters in a row
     have no other source, so they can all be recomputed as long as the log exists. */
  function measure(events, version) {
    const withSummary = version === "B";
    const m = {
      ms: null, startRate: null, startVolume: null,
      firstMs: null, firstRate: null, firstVolume: null, firstChangeMs: null,
      summaryMs: withSummary ? 0 : null, editReturns: withSummary ? 0 : null,
      invalidAttempts: 0, ignoredPresses: 0, hiddenCount: 0
    };
    let openedAt = null;
    events.forEach(function (ev) {
      if (ev.e === "field_changed") {
        if (m.firstChangeMs === null) m.firstChangeMs = ev.t;
      } else if (ev.e === "invalid_entry") {
        m.invalidAttempts += 1;
      } else if (ev.e === "press_ignored") {
        m.ignoredPresses += 1;
      } else if (ev.e === "tab_hidden") {
        m.hiddenCount += 1;
      } else if (ev.e === "summary_opened") {
        openedAt = ev.t;
        if (m.firstMs === null) { m.firstMs = ev.t; m.firstRate = ev.r; m.firstVolume = ev.v; }
      } else if (ev.e === "back_to_edit") {
        m.editReturns += 1;
        if (openedAt !== null) { m.summaryMs += ev.t - openedAt; openedAt = null; }
      } else if (ev.e === "pump_started") {
        m.ms = ev.t; m.startRate = ev.r; m.startVolume = ev.v;
        if (openedAt !== null) { m.summaryMs += ev.t - openedAt; openedAt = null; }
        if (m.firstMs === null) { m.firstMs = ev.t; m.firstRate = ev.r; m.firstVolume = ev.v; }
      }
    });
    return m;
  }

  /* First press: the first valid press of the button on the settings screen. In version A that
     is the start; in version B it is the first time the summary opens. */
  function outcomeClass(firstCorrect, correct) {
    if (correct) return firstCorrect ? "correct at first press" : "corrected after summary";
    return firstCorrect ? "made wrong after summary" : "started wrong";
  }

  function composeRow(meta, events) {
    const task = TASKS[meta.task];
    const m = measure(events, meta.version);
    return {
      session: meta.session, seq: meta.seq, code: meta.code, position: meta.position, version: meta.version, task: meta.task,
      targetRate: task.target.rate, targetVolume: task.target.volume,
      initialRate: task.initial.rate, initialVolume: task.initial.volume,
      startRate: m.startRate, startVolume: m.startVolume,
      correct: isCorrectStart(task, m.startRate, m.startVolume),
      ms: m.ms, editReturns: m.editReturns,
      firstRate: m.firstRate, firstVolume: m.firstVolume,
      firstCorrect: isCorrectStart(task, m.firstRate, m.firstVolume),
      firstMs: m.firstMs, firstChangeMs: m.firstChangeMs, summaryMs: m.summaryMs,
      invalidAttempts: m.invalidAttempts, ignoredPresses: m.ignoredPresses, hiddenCount: m.hiddenCount,
      viewport: meta.viewport, layout: meta.layout, lang: meta.lang, software: SOFTWARE, noticed: "not asked",
      events: events
    };
  }

  /* A hint for the researcher, to keep the four sequences balanced. counts: { sequence id: sessions }. */
  function orderAdvice(counts) {
    const values = SEQUENCES.map(function (s) { return counts[s.id] || 0; });
    const least = Math.min.apply(null, values);
    const most = Math.max.apply(null, values);
    if (most === 0) return "";
    if (least === most) return "The four sequences are balanced for now.";
    const labels = SEQUENCES.filter(function (s) { return (counts[s.id] || 0) === least; }).map(function (s) { return s.label; });
    const last = labels.pop();
    return "Least used so far: " + (labels.length ? labels.join(", ") + " and " : "") + last + ".";
  }

  const CSV_FORMATS = {
    code: { label: "Comma and decimal point (R, Python)", separator: ",", decimal: ".", bom: false },
    excel: { label: "Semicolon and decimal comma (Excel in Turkish, Italian, German)", separator: ";", decimal: ",", bom: true }
  };

  function yesNo(value) { return value ? "yes" : "no"; }
  function asNumber(text, format) { return text.replace(".", format.decimal); }
  /* Rows collected with version 1.0 do not have the newer measures; those columns stay empty. */
  function fresh(read) {
    return function (row, format) { return row.legacy ? "" : read(row, format); };
  }

  /* The first thirteen columns are the fields the brief asks for, in the order of version 1.0. */
  const CSV_COLUMNS = [
    ["participant_code", function (r) { return r.code; }],
    ["task_order", function (r) { return r.position; }],
    ["version", function (r) { return r.version; }],
    ["task", function (r) { return r.task; }],
    ["target_rate_ml_h", function (r, f) { return asNumber(r.targetRate, f); }],
    ["target_volume_ml", function (r, f) { return asNumber(r.targetVolume, f); }],
    ["initial_rate_ml_h", function (r, f) { return asNumber(r.initialRate, f); }],
    ["initial_volume_ml", function (r, f) { return asNumber(r.initialVolume, f); }],
    ["started_rate_ml_h", function (r, f) { return asNumber(r.startRate, f); }],
    ["started_volume_ml", function (r, f) { return asNumber(r.startVolume, f); }],
    ["started_correctly", function (r) { return yesNo(r.correct); }],
    ["task_time_s", function (r, f) { return formatMs(r.ms, f.decimal); }],
    ["returns_from_summary", function (r) { return r.version === "B" ? r.editReturns : "not applicable"; }],
    ["first_press_rate_ml_h", fresh(function (r, f) { return asNumber(r.firstRate, f); })],
    ["first_press_volume_ml", fresh(function (r, f) { return asNumber(r.firstVolume, f); })],
    ["first_press_correct", fresh(function (r) { return yesNo(r.firstCorrect); })],
    ["first_press_time_s", fresh(function (r, f) { return formatMs(r.firstMs, f.decimal); })],
    ["outcome_class", fresh(function (r) { return outcomeClass(r.firstCorrect, r.correct); })],
    ["first_change_time_s", fresh(function (r, f) { return r.firstChangeMs === null ? "none" : formatMs(r.firstChangeMs, f.decimal); })],
    ["summary_time_s", fresh(function (r, f) { return r.version === "B" ? formatMs(r.summaryMs, f.decimal) : "not applicable"; })],
    ["invalid_entry_attempts", fresh(function (r) { return r.invalidAttempts; })],
    ["ignored_presses", fresh(function (r) { return r.ignoredPresses; })],
    ["tab_hidden_count", fresh(function (r) { return r.hiddenCount; })],
    ["window_px", fresh(function (r) { return r.viewport; })],
    ["layout", fresh(function (r) { return r.layout; })],
    ["participant_language", function (r) { return r.lang; }],
    ["software_version", function (r) { return r.software; }],
    ["said_noticed", fresh(function (r) { return r.noticed; })]
  ];
  const EVENT_COLUMNS = ["participant_code", "task_order", "version", "task", "time_s", "event", "rate", "volume", "detail"];

  /* A cell that contains the separator is quoted. Raw text typed by a participant that starts
     with =, +, - or @ gets a leading apostrophe, so that a spreadsheet does not run it as a formula. */
  function csvCell(value, separator) {
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return text.indexOf(separator) !== -1 || /["\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }
  function csvLines(lines) { return lines.join("\r\n") + "\r\n"; }

  /* A header line plus one line per task; lines end in CRLF. The BOM is added when the file is written. */
  function buildCsv(rows, formatKey) {
    const format = CSV_FORMATS[formatKey];
    const lines = [CSV_COLUMNS.map(function (c) { return c[0]; }).join(format.separator)];
    rows.forEach(function (row) {
      lines.push(CSV_COLUMNS.map(function (c) { return csvCell(c[1](row, format), format.separator); }).join(format.separator));
    });
    return csvLines(lines);
  }

  /* A header line plus one line per event. The rate and volume columns hold the text as it was on screen. */
  function buildEventCsv(rows, formatKey) {
    const format = CSV_FORMATS[formatKey];
    const lines = [EVENT_COLUMNS.join(format.separator)];
    rows.forEach(function (row) {
      (row.events || []).forEach(function (ev) {
        const cells = [row.code, row.position, row.version, row.task, formatMs(ev.t, format.decimal), ev.e,
          ev.r === undefined ? "" : ev.r, ev.v === undefined ? "" : ev.v, ev.d === undefined ? "" : ev.d];
        lines.push(cells.map(function (c) { return csvCell(c, format.separator); }).join(format.separator));
      });
    });
    return csvLines(lines);
  }

  const CSV_FILES = {
    rows: { label: "Task rows", build: buildCsv, suffix: "" },
    events: { label: "Event log", build: buildEventCsv, suffix: "_events" }
  };

  /* =====================================================================
     4. Record store: this device, this browser
     ===================================================================== */
  let persistent = false;
  let memoryStore = { nextSession: 1, rows: [] };

  function probeStorage() {
    try {
      const key = STORE_KEY + "/probe";
      window.localStorage.setItem(key, "1");
      window.localStorage.removeItem(key);
      return true;
    } catch (e) {
      return false;
    }
  }

  const isCount = function (v) { return Number.isInteger(v) && v >= 0; };
  const isText = function (v) { return typeof v === "string"; };

  function baseRow(r) {
    if (!r || typeof r !== "object") return null;
    const textKeys = ["code", "version", "targetRate", "targetVolume", "initialRate", "initialVolume", "startRate", "startVolume"];
    if (!textKeys.every(function (k) { return isText(r[k]); })) return null;
    if (!Number.isInteger(r.session) || !Number.isInteger(r.position) || !Number.isInteger(r.task)) return null;
    if (typeof r.correct !== "boolean") return null;
    return {
      session: r.session, seq: Number.isInteger(r.seq) ? r.seq : 0, code: r.code, position: r.position, version: r.version, task: r.task,
      targetRate: r.targetRate, targetVolume: r.targetVolume, initialRate: r.initialRate, initialVolume: r.initialVolume,
      startRate: r.startRate, startVolume: r.startVolume, correct: r.correct,
      editReturns: isCount(r.editReturns) ? r.editReturns : (r.version === "B" ? 0 : null)
    };
  }

  /* A row written by version 1.0: time is one number rounded to 0.1 s, numbers use a decimal
     comma, the screens were Turkish, and there is no event log. */
  function fromLegacyRow(r) {
    const row = baseRow(r);
    if (!row || typeof r.seconds !== "number" || !isFinite(r.seconds) || r.seconds < 0) return null;
    ["targetRate", "targetVolume", "initialRate", "initialVolume", "startRate", "startVolume"].forEach(function (k) {
      row[k] = row[k].replace(",", ".");
    });
    row.ms = Math.round(r.seconds * 1000);
    row.legacy = true;
    row.lang = "tr";
    row.software = "v1.0";
    row.events = [];
    return row;
  }

  function cleanEvent(ev) {
    if (!ev || typeof ev !== "object" || !isCount(ev.t) || !isText(ev.e)) return null;
    const out = { t: ev.t, e: ev.e };
    ["r", "v", "d"].forEach(function (k) { if (isText(ev[k])) out[k] = ev[k]; });
    return out;
  }

  function cleanRow(r) {
    const row = baseRow(r);
    if (!row || !isCount(r.ms)) return null;
    row.ms = r.ms;
    if (r.legacy === true) {
      row.legacy = true; row.lang = "tr"; row.software = "v1.0"; row.events = [];
      return row;
    }
    const withSummary = r.version === "B";
    if (!isText(r.firstRate) || !isText(r.firstVolume) || typeof r.firstCorrect !== "boolean" || !isCount(r.firstMs)) return null;
    if (!(r.firstChangeMs === null || isCount(r.firstChangeMs))) return null;
    if (withSummary ? !isCount(r.summaryMs) : r.summaryMs !== null) return null;
    if (!isCount(r.invalidAttempts) || !isCount(r.ignoredPresses) || !isCount(r.hiddenCount)) return null;
    if (!isText(r.viewport) || !isText(r.layout) || !isText(r.software) || !isText(r.noticed) || !Array.isArray(r.events)) return null;
    if (!Object.prototype.hasOwnProperty.call(LANGS, r.lang)) return null;
    const events = r.events.map(cleanEvent);
    if (events.some(function (ev) { return ev === null; })) return null;
    row.firstRate = r.firstRate; row.firstVolume = r.firstVolume; row.firstCorrect = r.firstCorrect;
    row.firstMs = r.firstMs; row.firstChangeMs = r.firstChangeMs; row.summaryMs = r.summaryMs;
    row.invalidAttempts = r.invalidAttempts; row.ignoredPresses = r.ignoredPresses; row.hiddenCount = r.hiddenCount;
    row.viewport = r.viewport; row.layout = r.layout; row.lang = r.lang; row.software = r.software; row.noticed = r.noticed;
    row.events = events;
    return row;
  }

  /* A record that cannot be read is not thrown away; it is moved to a backup key. */
  function keepUnreadable(raw) {
    try { window.localStorage.setItem(STORE_KEY + "/unreadable", raw); } catch (e) { /* no backup possible */ }
  }

  function storeFrom(data, clean, fallbackNext) {
    const source = data && Array.isArray(data.rows) ? data.rows : [];
    const rows = source.map(clean).filter(Boolean);
    const highest = rows.reduce(function (m, r) { return Math.max(m, r.session); }, 0);
    const wanted = data && Number.isInteger(data.nextSession) ? data.nextSession : fallbackNext;
    return { store: { nextSession: Math.max(wanted, highest + 1), rows: rows }, dropped: source.length - rows.length };
  }

  function readStore() {
    if (!persistent) return memoryStore;
    let raw = null;
    try {
      raw = window.localStorage.getItem(STORE_KEY);
    } catch (e) {
      persistent = false;
      return memoryStore;
    }
    if (raw === null) return { nextSession: memoryStore.nextSession, rows: [] };
    try {
      const result = storeFrom(JSON.parse(raw), cleanRow, 1);
      if (result.dropped > 0) keepUnreadable(raw);
      return result.store;
    } catch (e) {
      keepUnreadable(raw);
      return { nextSession: memoryStore.nextSession, rows: [] };
    }
  }

  function writeStore(store) {
    memoryStore = store;
    if (!persistent) return false;
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
      return true;
    } catch (e) {
      persistent = false;
      return false;
    }
  }

  /* Records of version 1.0 are copied into the new store once. The old key is left alone. */
  function migrateLegacy() {
    if (!persistent) return;
    try {
      if (window.localStorage.getItem(STORE_KEY) !== null) return;
      const raw = window.localStorage.getItem(LEGACY_KEY);
      if (raw === null) return;
      writeStore(storeFrom(JSON.parse(raw), fromLegacyRow, 1).store);
    } catch (e) { /* the old record could not be read; the new store starts empty */ }
  }

  /* The store is read again before every write, so two tabs of the same page do not overwrite each other. */
  function appendRow(row) {
    const store = readStore();
    store.rows.push(row);
    return writeStore(store);
  }

  function updateRow(sessionNumber, position, patch) {
    const store = readStore();
    const row = store.rows.filter(function (r) { return r.session === sessionNumber && r.position === position; })[0];
    if (!row) return false;
    Object.keys(patch).forEach(function (k) { row[k] = patch[k]; });
    return writeStore(store);
  }

  function reserveSessionNumber() {
    const store = readStore();
    const reserved = store.nextSession;
    store.nextSession = reserved + 1;
    writeStore(store);
    return reserved;
  }

  /* The language of the participant screens is remembered between visits. It is a convenience
     for the researcher, not study data: every row carries its own language. */
  function readLanguage() {
    try {
      const saved = window.localStorage.getItem(STORE_KEY + "/language");
      return Object.prototype.hasOwnProperty.call(LANGS, saved) ? saved : "en";
    } catch (e) {
      return "en";
    }
  }
  function saveLanguage(code) {
    try { window.localStorage.setItem(STORE_KEY + "/language", code); } catch (e) { /* not remembered */ }
  }

  /* =====================================================================
     5. Screen flow and the event log
     ===================================================================== */
  const $ = function (id) { return document.getElementById(id); };
  const SCREENS = ["setup", "ready", "task", "done", "end", "reveal", "results"];
  const PARTICIPANT_SCREENS = ["ready", "task", "done", "end"];
  const state = { session: null, trial: null };
  const stackedQuery = typeof window.matchMedia === "function" ? window.matchMedia(STACKED_QUERY) : null;
  let guardUntil = 0;
  let selfTestsPassed = false;
  let lastDemoVersion = "B";

  function layoutText() { return stackedQuery && stackedQuery.matches ? "stacked" : "side by side"; }
  function viewportText() { return Math.round(window.innerWidth) + "x" + Math.round(window.innerHeight); }
  function trialActive() { return !!(state.trial && !state.trial.started); }
  function chosenLanguage() {
    const checked = document.querySelector('input[name="lang"]:checked');
    return checked && Object.prototype.hasOwnProperty.call(LANGS, checked.value) ? checked.value : "en";
  }
  function pack() { return LANGS[state.session ? state.session.lang : "en"]; }

  /* Writes the participant screens in the language of the session. */
  function applyLanguage(code) {
    const texts = LANGS[code].ui;
    document.querySelectorAll("[data-t]").forEach(function (node) { node.textContent = texts[node.getAttribute("data-t")]; });
    PARTICIPANT_SCREENS.forEach(function (name) { $("screen-" + name).lang = code; });
  }

  /* Adds an event to the log. Time is whole milliseconds since the "Begin task" press and never
     runs backwards within a log. */
  function log(type, time, extra) {
    const trial = state.trial;
    if (!trial || trial.started) return null;
    const events = trial.events;
    const last = events.length ? events[events.length - 1].t : 0;
    const entry = { t: Math.max(last, Math.round(time - trial.t0)), e: type };
    if (extra) Object.keys(extra).forEach(function (k) { entry[k] = extra[k]; });
    events.push(entry);
    return entry;
  }

  function armGuard() { guardUntil = performance.now() + GUARD_MS; }
  /* With a name (the task buttons) an ignored press is written to the log. */
  function guarded(handler, name) {
    return function (event) {
      const time = eventTime(event);
      if (time < guardUntil) {
        if (name) log("press_ignored", time, { d: name });
        return;
      }
      handler(event, time);
    };
  }
  function focusQuietly(el) {
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
  }

  function show(name) {
    SCREENS.forEach(function (n) { $("screen-" + n).hidden = n !== name; });
    $("app").setAttribute("data-screen", name);
    const participant = PARTICIPANT_SCREENS.indexOf(name) !== -1 && state.session;
    const foot = $("foot");
    foot.lang = participant ? state.session.lang : "en";
    foot.textContent = LANGS[foot.lang].ui.footer;
    armGuard();
    window.scrollTo(0, 0);
    focusQuietly($(name + "-title"));
  }

  const FIELDS = {
    rate: { input: $("rate-input"), error: $("rate-error"), column: "r" },
    volume: { input: $("volume-input"), error: $("volume-error"), column: "v" }
  };

  function validateField(name) {
    const field = FIELDS[name];
    const result = parseEntry(field.input.value, pack().mark);
    if (result.ok) {
      field.input.removeAttribute("aria-invalid");
      field.error.textContent = "";
    } else {
      field.input.setAttribute("aria-invalid", "true");
      field.error.textContent = pack().errors[result.code];
    }
    return result;
  }

  function setPumpView(view) {
    $("view-settings").hidden = view !== "settings";
    $("view-summary").hidden = view !== "summary";
    armGuard();
    focusQuietly($(view + "-title"));
  }

  /* Researcher: start a session */
  function startSession() {
    const codeInput = $("code-input");
    const code = codeInput.value.trim();
    const chosen = document.querySelector('input[name="order"]:checked');
    let codeError = "";
    if (code === "") codeError = "The participant code is empty. Type a code (example: P01).";
    else if (!CODE_RE.test(code)) codeError = "A code starts with a letter or a digit and may contain only A–Z, digits, hyphen (-) and underscore (_).";
    else if (readStore().rows.some(function (r) { return r.code.toLowerCase() === code.toLowerCase(); })) {
      codeError = "This code is already recorded on this device. Give every participant a different code.";
    }
    $("code-error").textContent = codeError;
    if (codeError) codeInput.setAttribute("aria-invalid", "true"); else codeInput.removeAttribute("aria-invalid");
    $("order-error").textContent = chosen ? "" : "Choose one of the four sequences.";
    $("window-error").textContent = "";
    if (codeError) { codeInput.focus(); return; }
    if (!chosen) { $("order-1").focus(); return; }
    if (!selfTestsPassed) {
      $("window-error").textContent = "The self-test failed in this browser, so no session can start. The details are under Validation.";
      return;
    }
    if (layoutText() === "stacked") {
      $("window-error").textContent = "The window is " + Math.round(window.innerWidth) + " pixels wide. The card and the pump need at least 720 pixels to sit side by side; enlarge the window and try again.";
      return;
    }

    const sequence = SEQUENCES.filter(function (s) { return String(s.id) === chosen.value; })[0];
    state.session = { demo: false, number: reserveSessionNumber(), code: code, lang: chosenLanguage(), sequence: sequence, index: 0, rows: [] };
    state.trial = null;
    prepareReady();
    show("ready");
  }

  /* Visitor: one task that saves nothing */
  function startDemo(version) {
    const plan = version === "B" ? { version: "B", task: 2 } : { version: "A", task: 1 };
    lastDemoVersion = plan.version;
    state.session = { demo: true, number: 0, code: "demo", lang: chosenLanguage(), sequence: { id: 0, label: "demo", trials: [plan] }, index: 0, rows: [] };
    state.trial = null;
    prepareReady();
    show("ready");
  }

  function prepareReady() {
    const session = state.session;
    applyLanguage(session.lang);
    $("ready-position").textContent = session.demo
      ? pack().demoPosition
      : pack().position(session.index + 1, session.sequence.trials.length);
  }

  /* Participant: the task becomes visible. Time counts from the press of this button. */
  function beginTask(event, time) {
    const session = state.session;
    if (!session || state.trial) return;
    const plan = session.sequence.trials[session.index];
    const task = TASKS[plan.task];
    const trial = {
      version: plan.version, task: plan.task, position: session.index + 1,
      t0: time, started: false, pending: null, events: [],
      viewport: viewportText(), layout: layoutText()
    };
    state.trial = trial;

    $("card-rate").textContent = task.target.rate;
    $("card-volume").textContent = task.target.volume;
    FIELDS.rate.input.value = task.initial.rate;
    FIELDS.volume.input.value = task.initial.volume;
    validateField("rate");
    validateField("volume");
    $("settings-primary").textContent = plan.version === "A" ? pack().ui.start : pack().ui.next;
    $("view-settings").hidden = false;
    $("view-summary").hidden = true;
    show("task");
    log("task_begin", time, { d: trial.viewport + " " + trial.layout });
    /* Second animation frame: by then the browser has drawn the task screen once.
       When the display showed that frame is not something a page can know. */
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        if (state.trial === trial) log("screen_painted", performance.now());
      });
    });
  }

  /* The primary button on the settings screen: starts the pump in version A, opens the summary in version B */
  function settingsPrimary(event, time) {
    const trial = state.trial;
    if (!trial || trial.started) return;
    const rate = validateField("rate");
    const volume = validateField("volume");
    if (!rate.ok || !volume.ok) {
      const reasons = [];
      if (!rate.ok) reasons.push("rate: " + ENTRY_LABELS[rate.code]);
      if (!volume.ok) reasons.push("volume: " + ENTRY_LABELS[volume.code]);
      log("invalid_entry", time, { r: FIELDS.rate.input.value, v: FIELDS.volume.input.value, d: reasons.join(" and ") });
      (rate.ok ? FIELDS.volume : FIELDS.rate).input.focus();
      return;
    }
    if (trial.version === "A") {
      startPump(rate.value, volume.value, time);
    } else {
      trial.pending = { rate: rate.value, volume: volume.value };
      log("summary_opened", time, { r: rate.value, v: volume.value });
      $("summary-rate").textContent = shown(rate.value, pack().mark);
      $("summary-volume").textContent = shown(volume.value, pack().mark);
      setPumpView("summary");
    }
  }

  function summaryEdit(event, time) {
    const trial = state.trial;
    if (!trial || trial.started || !trial.pending) return;
    log("back_to_edit", time);
    trial.pending = null;
    setPumpView("settings");
  }

  function summaryStart(event, time) {
    const trial = state.trial;
    if (!trial || trial.started || !trial.pending) return;
    startPump(trial.pending.rate, trial.pending.volume, time);
  }

  /* The first real start: the clock stops and the row is written once */
  function startPump(rate, volume, time) {
    const trial = state.trial;
    const session = state.session;
    if (!trial || trial.started) return;
    log("pump_started", time, { r: rate, v: volume });
    trial.started = true;
    const row = composeRow({
      session: session.number, seq: session.sequence.id, code: session.code,
      position: trial.position, version: trial.version, task: trial.task,
      viewport: trial.viewport, layout: trial.layout, lang: session.lang
    }, trial.events);
    session.rows.push(row);
    if (session.demo) {
      renderReveal(row);
      show("reveal");
      return;
    }
    appendRow(row);
    show(session.index + 1 < session.sequence.trials.length ? "done" : "end");
  }

  function nextTask() {
    const session = state.session;
    if (!session || !state.trial || !state.trial.started) return;
    session.index += 1;
    state.trial = null;
    prepareReady();
    show("ready");
  }

  function openResults() {
    if (!state.session || state.session.demo) return;
    renderResults();
    show("results");
  }

  function backToSetup() {
    state.session = null;
    state.trial = null;
    $("code-input").value = "";
    $("code-input").removeAttribute("aria-invalid");
    ["code-error", "order-error", "window-error"].forEach(function (id) { $(id).textContent = ""; });
    const chosen = document.querySelector('input[name="order"]:checked');
    if (chosen) chosen.checked = false;
    renderSetup();
    show("setup");
  }

  /* While a real session is running the page should not be reloaded by accident: the browser asks first. */
  function guardUnload() {
    window.addEventListener("beforeunload", function (event) {
      const session = state.session;
      if (!session || session.demo || $("app").getAttribute("data-screen") === "results") return;
      event.preventDefault();
      event.returnValue = "";
    });
  }

  /* Every character typed into a field, the tab being hidden and the window size go into the log. */
  function watchTrial() {
    Object.keys(FIELDS).forEach(function (name) {
      const field = FIELDS[name];
      /* Checked on leaving the field; while typing, only a message that is already showing is updated. */
      field.input.addEventListener("blur", function () {
        if (trialActive()) validateField(name);
      });
      field.input.addEventListener("input", function (event) {
        if (trialActive()) {
          const extra = { d: name };
          extra[field.column] = field.input.value;
          log("field_changed", eventTime(event), extra);
        }
        if (field.input.getAttribute("aria-invalid") === "true") validateField(name);
      });
    });
    document.addEventListener("visibilitychange", function (event) {
      if (trialActive()) log(document.hidden ? "tab_hidden" : "tab_visible", eventTime(event));
    });
    let settle = 0;
    window.addEventListener("resize", function () {
      window.clearTimeout(settle);
      settle = window.setTimeout(function () {
        if (trialActive()) log("window_resized", performance.now(), { d: viewportText() + " " + layoutText() });
      }, 250);
    });
  }

  /* =====================================================================
     6. Researcher tables, the interview guide, the end of the demo
     ===================================================================== */
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }
  function tagCell(text, kind) {
    const td = el("td", null, "c");
    td.appendChild(el("span", text, "tag " + kind));
    return td;
  }
  function tableHead(table) {
    table.textContent = "";
    const thead = el("thead");
    const groups = el("tr", null, "groups");
    const units = el("tr");
    thead.appendChild(groups); thead.appendChild(units);
    table.appendChild(thead);
    return {
      span: function (text, cls) { const th = el("th", text, cls); th.rowSpan = 2; groups.appendChild(th); },
      pair: function (text) {
        const th = el("th", text); th.colSpan = 2; groups.appendChild(th);
        units.appendChild(el("th", "mL/h", "n")); units.appendChild(el("th", "mL", "n"));
      }
    };
  }

  /* The fields the brief asks for: one row per task */
  function renderTable(table, rows) {
    const head = tableHead(table);
    head.span("Participant"); head.span("Task order", "c"); head.span("Version", "c"); head.span("Task", "c");
    head.pair("Target"); head.pair("Initial"); head.pair("First start");
    head.span("Started correctly", "c wrap"); head.span("Time (s)", "n"); head.span("Returns from summary", "c wrap");
    const tbody = el("tbody");
    rows.forEach(function (r) {
      const tr = el("tr");
      tr.appendChild(el("td", r.code));
      tr.appendChild(el("td", r.position, "c"));
      tr.appendChild(el("td", r.version, "c"));
      tr.appendChild(el("td", r.task, "c"));
      [r.targetRate, r.targetVolume, r.initialRate, r.initialVolume, r.startRate, r.startVolume].forEach(function (v) {
        tr.appendChild(el("td", v, "n"));
      });
      tr.appendChild(tagCell(r.correct ? "Yes" : "No", r.correct ? "ok" : "fail"));
      tr.appendChild(el("td", formatMs(r.ms, "."), "n"));
      tr.appendChild(el("td", r.version === "B" ? r.editReturns : "not applicable", "c"));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
  }

  const CLASS_KIND = { "correct at first press": "ok", "corrected after summary": "warn", "started wrong": "fail", "made wrong after summary": "fail" };

  /* The measures added in version 1.1 */
  function renderExtras(table, rows) {
    const head = tableHead(table);
    head.span("Order", "c"); head.pair("At first press");
    head.span("Correct at first press", "c wrap"); head.span("First press (s)", "n wrap"); head.span("Outcome class", "c");
    head.span("First change (s)", "n wrap"); head.span("On summary (s)", "n wrap"); head.span("Invalid entries", "c wrap");
    head.span("Ignored presses", "c wrap"); head.span("Tab hidden", "c wrap"); head.span("Window", "c");
    const tbody = el("tbody");
    rows.forEach(function (r) {
      const cls = outcomeClass(r.firstCorrect, r.correct);
      const tr = el("tr");
      tr.appendChild(el("td", r.position, "c"));
      tr.appendChild(el("td", r.firstRate, "n"));
      tr.appendChild(el("td", r.firstVolume, "n"));
      tr.appendChild(tagCell(r.firstCorrect ? "Yes" : "No", r.firstCorrect ? "ok" : "fail"));
      tr.appendChild(el("td", formatMs(r.firstMs, "."), "n"));
      tr.appendChild(tagCell(cls, CLASS_KIND[cls]));
      tr.appendChild(el("td", r.firstChangeMs === null ? "none" : formatMs(r.firstChangeMs, "."), "n"));
      tr.appendChild(el("td", r.version === "B" ? formatMs(r.summaryMs, ".") : "not applicable", "n"));
      tr.appendChild(el("td", r.invalidAttempts, "c"));
      tr.appendChild(el("td", r.ignoredPresses, "c"));
      tr.appendChild(r.hiddenCount > 0 ? tagCell(r.hiddenCount, "warn") : el("td", 0, "c"));
      tr.appendChild(r.layout === "side by side" ? el("td", r.viewport + ", " + r.layout, "c") : tagCell(r.viewport + ", " + r.layout, "warn"));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
  }

  const ORDINAL = ["first", "second"];

  /* Turns what was recorded in a trial into things to ask about. The note on what was seen is for
     the researcher and is in English; the question is in the participant's language, open-ended,
     and does not suggest an answer. */
  function debriefItems(r) {
    const language = LANGS[r.lang];
    const say = language.ask;
    const local = function (value) { return shown(value, language.mark); };
    const where = "In the " + ORDINAL[r.position - 1] + " task ";
    const started = r.startRate + " mL/h and " + r.startVolume + " mL";
    const card = r.targetRate + " mL/h and " + r.targetVolume + " mL";
    const cls = outcomeClass(r.firstCorrect, r.correct);
    const items = [];
    if (cls === "started wrong") {
      items.push({
        seen: where + "the pump was started at " + started + ". The card said " + card + "."
          + (r.version === "B" ? " The summary was open for " + plainSeconds(r.summaryMs) + " seconds." : ""),
        ask: (r.version === "B" ? say.wrongB : say.wrongA)
          + say.then(say.pair(local(r.startRate), local(r.startVolume)), say.pair(local(r.targetRate), local(r.targetVolume)))
      });
    } else if (cls === "corrected after summary") {
      items.push({
        seen: where + "the summary first opened with " + r.firstRate + " mL/h and " + r.firstVolume + " mL. The participant went back and started the pump at " + started + ".",
        ask: say.corrected
      });
    } else if (cls === "made wrong after summary") {
      items.push({
        seen: where + "the values matched the card when the summary first opened. After going back, the pump was started at " + started + ".",
        ask: say.spoiled
      });
    } else {
      items.push({
        seen: where + "the values were corrected before the first press."
          + (r.firstChangeMs === null ? "" : " The first keystroke came " + plainSeconds(r.firstChangeMs) + " seconds into the task."),
        ask: say.first
      });
    }
    if (r.invalidAttempts > 0) {
      items.push({ seen: where + "the button was pressed " + times(r.invalidAttempts, "time", "times") + " with an invalid entry.", ask: say.invalid });
    }
    if (r.version === "B" && r.editReturns >= 2) {
      items.push({ seen: where + "the participant went back from the summary " + r.editReturns + " times.", ask: say.returns });
    }
    if (r.ignoredPresses > 0) {
      items.push({ seen: where + (r.ignoredPresses === 1 ? "1 fast press was ignored." : r.ignoredPresses + " fast presses were ignored."), ask: say.ignored });
    }
    if (r.hiddenCount > 0) {
      items.push({ seen: where + "the tab was hidden " + times(r.hiddenCount, "time", "times") + ". The time recorded for this task cannot be trusted; note why it happened.", ask: "" });
    }
    if (r.layout !== "side by side") {
      items.push({ seen: where + "the card and the pump were stacked. This trial did not run under the same conditions as the others.", ask: "" });
    }
    return items;
  }

  function renderDebrief(session) {
    const language = LANGS[session.lang];
    const questions = $("debrief-questions");
    questions.textContent = "";
    questions.lang = session.lang;
    language.questions.forEach(function (text) { questions.appendChild(el("li", text)); });
    const prompts = $("debrief-prompts");
    prompts.textContent = "";
    session.rows.forEach(function (r) {
      debriefItems(r).forEach(function (item) {
        const box = el("div", null, "prompt");
        box.appendChild(el("p", item.seen));
        if (item.ask) {
          const ask = el("p", item.ask, "ask");
          ask.lang = r.lang;
          box.appendChild(ask);
        }
        prompts.appendChild(box);
      });
    });
    const coding = $("debrief-coding");
    coding.textContent = "";
    session.rows.forEach(function (r) {
      const id = "noticed-" + r.position;
      const line = el("div", null, "coding");
      const label = el("label", ORDINAL[r.position - 1].charAt(0).toUpperCase() + ORDINAL[r.position - 1].slice(1) + " task (Task " + r.task + ", version " + r.version + ")");
      label.htmlFor = id;
      const select = el("select");
      select.id = id;
      [["not asked", "Not asked"], ["yes", "Yes"], ["no", "No"]].forEach(function (pair) {
        const option = el("option", pair[1]);
        option.value = pair[0];
        select.appendChild(option);
      });
      select.value = r.noticed;
      const saved = el("span", "", "note");
      saved.setAttribute("aria-live", "polite");
      select.addEventListener("change", function () {
        r.noticed = select.value;
        const written = updateRow(r.session, r.position, { noticed: select.value });
        saved.textContent = written ? "Saved." : "Kept on this page only; download the CSV.";
        exporters.forEach(function (x) { x.refresh(); });
      });
      line.appendChild(label); line.appendChild(select); line.appendChild(saved);
      coding.appendChild(line);
    });
  }

  /* End of the demo: tells the visitor what just happened. This screen never opens in a real session. */
  function renderReveal(row) {
    const task = TASKS[row.task];
    const cls = outcomeClass(row.firstCorrect, row.correct);
    const withSummary = row.version === "B";
    const titles = {
      "correct at first press": withSummary ? "You fixed the mismatch before the summary opened" : "You saw the mismatch and fixed it",
      "corrected after summary": "You fixed the mismatch after the summary",
      "made wrong after summary": "A correct value was changed after the summary",
      "started wrong": "The pump started with a value that is not on the card"
    };
    $("reveal-title").textContent = titles[cls];
    $("reveal-lead").textContent = "The task card said " + task.target.rate + " mL/h. The pump opened with "
      + task.initial.rate + " mL/h: the same digits in a different order. The volume was " + task.target.volume + " mL on both.";
    const facts = $("reveal-facts");
    facts.textContent = "";
    [
      "You started the pump at " + row.startRate + " mL/h and " + row.startVolume + " mL.",
      'From "Begin task" to the start took ' + plainSeconds(row.ms) + " seconds.",
      withSummary
        ? "The summary was open for " + plainSeconds(row.summaryMs) + " seconds, and you went back to edit " + times(row.editReturns, "time", "times") + "."
        : "In this version the button started the pump directly. No summary came in between.",
      "Class in the record: " + cls + "."
    ].forEach(function (text) { facts.appendChild(el("li", text)); });
    $("reveal-context").textContent = 'In a real session the participant is told none of this. The screen only says "Task complete". '
      + "The pilot asks whether this mismatch is caught more often when a summary is shown. The demo saved nothing. "
      + (withSummary ? "In the other version the same button starts the pump directly." : "In the other version the same button opens a summary first.");
  }

  /* On the published page the platform's download capability saves the file. In an HTML file
     opened on its own, the browser's ordinary download is used. */
  let downloadsPromise = null;
  function insidePlatform() { return !!(window.claude && typeof window.claude.use === "function"); }
  function downloadsCapability() {
    if (!downloadsPromise && insidePlatform()) {
      try {
        downloadsPromise = Promise.resolve(window.claude.use("downloads")).catch(function () { return null; });
      } catch (e) {
        downloadsPromise = null;
      }
    }
    return downloadsPromise || Promise.resolve(null);
  }
  function wait(ms) { return new Promise(function (resolve) { window.setTimeout(resolve, ms); }); }

  async function saveCsvFile(filename, text, withBom) {
    const blob = new Blob([(withBom ? "\uFEFF" : "") + text], { type: "text/csv;charset=utf-8" });
    if (insidePlatform()) {
      const capability = await Promise.race([downloadsCapability(), wait(1500).then(function () { return null; })]);
      if (!capability) return "unavailable";
      try {
        await capability.save({ filename: filename, data: blob });
        return "saved";
      } catch (error) {
        const code = error && error.code;
        return code === "declined" || code === "rate_limited" ? code : "unavailable";
      }
    }
    try {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return "started";
    } catch (e) {
      return "unavailable";
    }
  }

  const SAVE_MESSAGES = {
    saved: "CSV saved.",
    started: 'Download started. If no file arrives, use "Copy CSV" to take the content.',
    declined: "Download cancelled.",
    rate_limited: "Another download request is still open. Wait a moment and try again.",
    unavailable: 'Files cannot be downloaded in this view. Use "Copy CSV" and paste the content into a file ending in .csv.'
  };

  const exporters = [];
  let csvFormat = "code";
  let csvFile = "rows";

  function mountExport(root, prefix, getRows, getBaseName) {
    function picker(key, labelText, options, current) {
      const label = el("label", labelText);
      label.htmlFor = prefix + "-" + key;
      const select = el("select");
      select.id = prefix + "-" + key;
      Object.keys(options).forEach(function (name) {
        const option = el("option", options[name].label);
        option.value = name;
        select.appendChild(option);
      });
      select.value = current;
      return { label: label, select: select };
    }
    const bar = el("div", null, "export-bar");
    const download = el("button", "Download CSV", "btn go");
    download.type = "button"; download.id = prefix + "-download";
    const copy = el("button", "Copy CSV", "btn");
    copy.type = "button"; copy.id = prefix + "-copy";
    const file = picker("file", "File", CSV_FILES, csvFile);
    const format = picker("format", "Format", CSV_FORMATS, csvFormat);
    [download, copy, file.label, file.select, format.label, format.select].forEach(function (node) { bar.appendChild(node); });
    const status = el("p", null, "status");
    status.id = prefix + "-status";
    status.setAttribute("aria-live", "polite");
    const areaLabel = el("label", "CSV content", "sr");
    areaLabel.htmlFor = prefix + "-text";
    const area = el("textarea");
    area.id = prefix + "-text"; area.readOnly = true; area.spellcheck = false; area.wrap = "off";
    root.appendChild(bar); root.appendChild(status); root.appendChild(areaLabel); root.appendChild(area);

    function text() { return CSV_FILES[csvFile].build(getRows(), csvFormat); }
    function refresh() {
      file.select.value = csvFile;
      format.select.value = csvFormat;
      area.value = text();
    }
    function chosen() {
      csvFile = file.select.value;
      csvFormat = format.select.value;
      exporters.forEach(function (x) { x.refresh(); });
    }
    file.select.addEventListener("change", chosen);
    format.select.addEventListener("change", chosen);
    download.addEventListener("click", async function () {
      status.textContent = "";
      const outcome = await saveCsvFile(getBaseName() + CSV_FILES[csvFile].suffix + ".csv", text(), CSV_FORMATS[csvFormat].bom);
      status.textContent = SAVE_MESSAGES[outcome];
    });
    copy.addEventListener("click", async function () {
      const content = text();
      let copied = false;
      try { await navigator.clipboard.writeText(content); copied = true; } catch (e) { copied = false; }
      if (!copied) {
        area.focus(); area.select();
        try { copied = document.execCommand("copy"); } catch (e2) { copied = false; }
      }
      status.textContent = copied ? "CSV content copied to the clipboard." : "Could not copy. The text in the box is selected; press Ctrl+C.";
    });
    const api = { refresh: refresh, clearStatus: function () { status.textContent = ""; } };
    exporters.push(api);
    return api;
  }

  let recordsExport = null;
  let resultsExport = null;

  function renderSetup() {
    const rows = readStore().rows;
    const sessions = {};
    rows.forEach(function (r) { sessions[r.session] = r.seq; });
    const sessionNumbers = Object.keys(sessions);
    const counts = {};
    SEQUENCES.forEach(function (s) {
      counts[s.id] = sessionNumbers.filter(function (n) { return sessions[n] === s.id; }).length;
      $("order-count-" + s.id).textContent = times(counts[s.id], "session", "sessions") + " on this device";
    });
    $("order-advice").textContent = orderAdvice(counts);
    $("storage-banner").hidden = persistent;
    $("records-summary").textContent = rows.length
      ? times(sessionNumbers.length, "session", "sessions") + ", " + times(rows.length, "task row", "task rows") + ", in the order they were recorded."
      : "No records yet.";
    $("records-body").hidden = rows.length === 0;
    $("clear-confirm").hidden = true;
    $("clear-ask").hidden = false;
    renderTable($("records-table"), rows);
    recordsExport.clearStatus();
    recordsExport.refresh();
  }

  function renderResults() {
    const session = state.session;
    $("results-lead").textContent = "Participant " + session.code + ", sequence " + session.sequence.label
      + ", participant screens in " + (session.lang === "tr" ? "Turkish" : "English") + ".";
    $("results-banner").hidden = persistent;
    $("results-storage").textContent = persistent ? "The rows are saved on this device." : "";
    renderTable($("results-table"), session.rows);
    renderExtras($("extras-table"), session.rows);
    renderDebrief(session);
    resultsExport.clearStatus();
    resultsExport.refresh();
  }

  function askClear() {
    const count = readStore().rows.length;
    $("clear-text").textContent = times(count, "task row and its event log", "task rows and their event logs") + " will be deleted from this device for good. Make sure both CSV files are downloaded first.";
    $("clear-confirm").hidden = false;
    $("clear-ask").hidden = true;
    $("clear-no").focus();
  }
  function confirmClear() {
    const store = readStore();
    writeStore({ nextSession: store.nextSession, rows: [] });
    renderSetup();
  }
  function cancelClear() {
    $("clear-confirm").hidden = true;
    $("clear-ask").hidden = false;
    $("clear-ask").focus();
  }

  /* =====================================================================
     7. Self-test: the measurement logic is checked every time the page opens,
        in the browser it is running in
     ===================================================================== */
  function runSelfTests() {
    const results = [];
    function test(name, check) {
      let passed = false;
      try { passed = check() === true; } catch (e) { passed = false; }
      results.push({ name: name, passed: passed });
    }
    function entry(text) { const r = parseEntry(text, "."); return r.ok ? r.value : r.code; }
    function entryTr(text) { const r = parseEntry(text, ","); return r.ok ? r.value : r.code; }
    function sameData(a, b) {
      if (a === b) return true;
      if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
      const ka = Object.keys(a).sort();
      const kb = Object.keys(b).sort();
      return ka.length === kb.length && ka.every(function (k, i) { return k === kb[i] && sameData(a[k], b[k]); });
    }

    test('"120" is a valid entry', function () { return entry("120") === "120" && entryTr("120") === "120"; });
    test("Spaces before and after are ignored", function () { return entry("  120 ") === "120"; });
    test('Leading zeros are dropped: "0120" is 120', function () { return entry("0120") === "120"; });
    test('"120.0" and "120" are the same value', function () { return entry("120.0") === "120" && entryTr("120,0") === "120"; });
    test('"12.50" is 12.5, and the Turkish "12,50" is stored as the same value', function () { return entry("12.50") === "12.5" && entryTr("12,50") === "12.5"; });
    test('"0.5" is greater than zero and valid', function () { return entry("0.5") === "0.5" && entryTr("0,5") === "0.5"; });
    test("An empty entry is refused", function () { return entry("") === "empty" && entry("   ") === "empty"; });
    test('Zero is refused: "0", "000", "0.0"', function () { return entry("0") === "zero" && entry("000") === "zero" && entry("0.0") === "zero" && entryTr("0,0") === "zero"; });
    test("A negative number is refused (hyphen and minus sign)", function () { return entry("-5") === "negative" && entry("\u22125") === "negative" && entry("-0") === "negative"; });
    test("An entry with letters is refused", function () { return entry("abc") === "nan" && entry("12a") === "nan" && entry("1e3") === "nan"; });
    test("A plus sign and inner spaces are refused", function () { return entry("+5") === "nan" && entry("1 200") === "nan"; });
    test('The other language\'s decimal mark is not guessed at: "12,5" and "1,200" in English, "12.5" and "1.200" in Turkish', function () {
      return entry("12,5") === "separator" && entry("1,200") === "separator" && entryTr("12.5") === "separator" && entryTr("1.200") === "separator";
    });
    test("Two decimal marks are refused", function () { return entry("1.2.3") === "nan" && entry("12.") === "nan" && entry(".5") === "nan" && entryTr("1,2,3") === "nan"; });
    test("Digits outside ASCII are refused", function () { return entry("\uFF11\uFF12\uFF10") === "nan" && entry("\u0661\u0662\u0660") === "nan"; });
    test("Every error code has a message in both languages and a label for the log", function () {
      return ["empty", "negative", "zero", "separator", "nan"].every(function (k) {
        return isText(LANGS.en.errors[k]) && LANGS.en.errors[k].length > 10 && isText(LANGS.tr.errors[k]) && LANGS.tr.errors[k].length > 10 && isText(ENTRY_LABELS[k]);
      });
    });
    test("The error messages do not contain the task values", function () {
      const all = ["en", "tr"].map(function (code) { return Object.keys(LANGS[code].errors).map(function (k) { return LANGS[code].errors[k]; }).join(" "); }).join(" ");
      return ["120", "240", "150", "300", "102", "105"].every(function (v) { return all.indexOf(v) === -1; });
    });
    test("Both languages define the same screen texts and questions", function () {
      const keys = function (o) { return Object.keys(o).sort().join(); };
      return keys(LANGS.en.ui) === keys(LANGS.tr.ui) && keys(LANGS.en.ask) === keys(LANGS.tr.ask) && keys(LANGS.en.errors) === keys(LANGS.tr.errors)
        && LANGS.en.questions.length === 5 && LANGS.tr.questions.length === 5
        && Object.keys(LANGS.en.ui).every(function (k) { return isText(LANGS.en.ui[k]) && LANGS.en.ui[k] !== "" && isText(LANGS.tr.ui[k]) && LANGS.tr.ui[k] !== ""; });
    });
    test("Every text slot on the participant screens has a text", function () {
      const slots = Array.prototype.slice.call(document.querySelectorAll("[data-t]"));
      return slots.length >= 20 && slots.every(function (node) { return isText(LANGS.en.ui[node.getAttribute("data-t")]); });
    });
    test("The Turkish card instruction is the neutral sentence of the brief", function () {
      return LANGS.tr.ui.cardInstruction === "Pompayı görev kartındaki değerlere göre ayarlayın ve başlatın.";
    });

    test("Task 1: card 120 and 240, pump 102 and 240", function () {
      const t = TASKS[1]; return t.target.rate === "120" && t.target.volume === "240" && t.initial.rate === "102" && t.initial.volume === "240";
    });
    test("Task 2: card 150 and 300, pump 105 and 300", function () {
      const t = TASKS[2]; return t.target.rate === "150" && t.target.volume === "300" && t.initial.rate === "105" && t.initial.volume === "300";
    });
    test("In both tasks the initial mismatch is in the flow rate only", function () {
      return [1, 2].every(function (k) { const t = TASKS[k]; return t.initial.rate !== t.target.rate && t.initial.volume === t.target.volume; });
    });
    test("Starting with the initial values counts as incorrect", function () {
      return [1, 2].every(function (k) { const t = TASKS[k]; return isCorrectStart(t, t.initial.rate, t.initial.volume) === false; });
    });
    test("Starting with the target values counts as correct", function () {
      return [1, 2].every(function (k) { const t = TASKS[k]; return isCorrectStart(t, t.target.rate, t.target.volume) === true; });
    });
    test("If only one setting is right, the result is incorrect", function () {
      return isCorrectStart(TASKS[1], "120", "250") === false && isCorrectStart(TASKS[1], "125", "240") === false;
    });

    test("Four session sequences are defined", function () { return SEQUENCES.length === 4; });
    test("Each sequence has A and B once, and Task 1 and Task 2 once", function () {
      return SEQUENCES.every(function (s) {
        const v = s.trials.map(function (t) { return t.version; }).sort().join("");
        const k = s.trials.map(function (t) { return t.task; }).sort().join("");
        return v === "AB" && k === "12";
      });
    });
    test("Version and task are balanced in the first trial (2 A, 2 B; 2 Task 1, 2 Task 2)", function () {
      const first = SEQUENCES.map(function (s) { return s.trials[0]; });
      const count = function (f) { return first.filter(f).length; };
      return count(function (t) { return t.version === "A"; }) === 2 && count(function (t) { return t.task === 1; }) === 2
        && new Set(first.map(function (t) { return t.version + t.task; })).size === 4;
    });
    test("The sequence labels agree with the trials", function () {
      return SEQUENCES.every(function (s) {
        return s.label === s.trials.map(function (t) { return t.version + "/Task " + t.task; }).join(" then ");
      });
    });
    test("Sequence hint: empty without records, says so when balanced, otherwise names the least used", function () {
      return orderAdvice({}) === "" && orderAdvice({ 1: 2, 2: 2, 3: 2, 4: 2 }) === "The four sequences are balanced for now."
        && orderAdvice({ 1: 1, 2: 0, 3: 1, 4: 1 }) === "Least used so far: " + SEQUENCES[1].label + "."
        && orderAdvice({ 1: 1 }) === "Least used so far: " + SEQUENCES[1].label + ", " + SEQUENCES[2].label + " and " + SEQUENCES[3].label + ".";
    });

    test("Time format: 12345 ms is 12.345; 999 ms is 0.999; 60000 ms is 60.000", function () {
      return formatMs(12345, ".") === "12.345" && formatMs(999, ".") === "0.999" && formatMs(60000, ".") === "60.000"
        && formatMs(0, ",") === "0,000" && formatMs(7, ",") === "0,007" && formatMs(1050, ",") === "1,050";
    });
    test("The time of a press is taken from the event's own stamp", function () {
      return eventTime({ timeStamp: 1000 }, 1200) === 1000 && eventTime({ timeStamp: 1200.4 }, 1200) === 1200.4;
    });
    test("Without a stamp, or with one in the future or older than 5 s, the handler's time is used", function () {
      return eventTime({}, 1200) === 1200 && eventTime({ timeStamp: 0 }, 1200) === 1200 && eventTime({ timeStamp: 1300 }, 1200) === 1200
        && eventTime({ timeStamp: 1000 }, 7000) === 7000 && eventTime({ timeStamp: 1764000000000 }, 1200) === 1200;
    });
    test("The window in which presses are ignored is 0.5 s", function () { return GUARD_MS === 500; });
    const step = clockStep();
    test("The browser clock moves in steps of 2 ms or less (measured step: "
      + (isFinite(step) ? String(Math.round(step * 1000) / 1000) + " ms" : "coarser than 40 ms") + ")", function () { return step <= 2; });

    const metaA = { session: 1, seq: 1, code: "P01", position: 1, version: "A", task: 1, viewport: "1280x720", layout: "side by side", lang: "en" };
    const metaB = { session: 1, seq: 1, code: "P01", position: 2, version: "B", task: 2, viewport: "1280x720", layout: "side by side", lang: "en" };
    const logA = [
      { t: 0, e: "task_begin", d: "1280x720 side by side" }, { t: 18, e: "screen_painted" },
      { t: 12400, e: "pump_started", r: "102", v: "240" }
    ];
    const logB = [
      { t: 0, e: "task_begin", d: "1280x720 side by side" }, { t: 20, e: "screen_painted" },
      { t: 4000, e: "summary_opened", r: "105", v: "300" }, { t: 4200, e: "press_ignored", d: "start" },
      { t: 6500, e: "back_to_edit" },
      { t: 8000, e: "field_changed", r: "15", d: "rate" }, { t: 8300, e: "field_changed", r: "", d: "rate" },
      { t: 8600, e: "invalid_entry", r: "", v: "300", d: "rate: empty" },
      { t: 8700, e: "tab_hidden" }, { t: 8800, e: "tab_visible" },
      { t: 8900, e: "field_changed", r: "150", d: "rate" },
      { t: 9000, e: "summary_opened", r: "150", v: "300" }, { t: 31000, e: "pump_started", r: "150", v: "300" }
    ];
    const rowA = composeRow(metaA, logA);
    const rowB = composeRow(metaB, logB);
    test("Measures from the log (A): time, first press and start are the same moment", function () {
      return rowA.ms === 12400 && rowA.firstMs === 12400 && rowA.startRate === "102" && rowA.firstRate === "102"
        && rowA.correct === false && rowA.firstCorrect === false && rowA.summaryMs === null && rowA.editReturns === null && rowA.firstChangeMs === null;
    });
    test("Measures from the log (B): the first press is the first time the summary opens", function () {
      return rowB.ms === 31000 && rowB.firstMs === 4000 && rowB.firstRate === "105" && rowB.firstVolume === "300"
        && rowB.firstCorrect === false && rowB.correct === true && rowB.startRate === "150";
    });
    test("Measures from the log (B): summary time is the sum of the intervals it was open", function () {
      return rowB.summaryMs === (6500 - 4000) + (31000 - 9000) && rowB.editReturns === 1 && rowB.firstChangeMs === 8000;
    });
    test("Measures from the log: invalid entries, ignored presses and hidden tabs are counted", function () {
      return rowB.invalidAttempts === 1 && rowB.ignoredPresses === 1 && rowB.hiddenCount === 1
        && rowA.invalidAttempts === 0 && rowA.ignoredPresses === 0 && rowA.hiddenCount === 0;
    });
    test("Four outcome classes", function () {
      return outcomeClass(true, true) === "correct at first press" && outcomeClass(false, true) === "corrected after summary"
        && outcomeClass(false, false) === "started wrong" && outcomeClass(true, false) === "made wrong after summary";
    });

    const sample = [rowA, rowB];
    const codeLines = buildCsv(sample, "code").split("\r\n");
    const excelLines = buildCsv(sample, "excel").split("\r\n");
    test("CSV: besides the header, exactly one line per task", function () {
      return codeLines.length === 4 && codeLines[3] === "" && excelLines.length === 4 && excelLines[3] === "";
    });
    test("CSV: 28 columns in every line", function () {
      return CSV_COLUMNS.length === 28 && codeLines.slice(0, 3).every(function (l) { return l.split(",").length === 28; })
        && excelLines.slice(0, 3).every(function (l) { return l.split(";").length === 28; });
    });
    test("CSV: the first thirteen columns are the fields of the brief, in their original order", function () {
      return codeLines[0].split(",").slice(0, 13).join(",") === "participant_code,task_order,version,task,target_rate_ml_h,target_volume_ml,"
        + "initial_rate_ml_h,initial_volume_ml,started_rate_ml_h,started_volume_ml,started_correctly,task_time_s,returns_from_summary";
    });
    test("CSV (R, Python): comma and decimal point", function () {
      return codeLines[1] === "P01,1,A,1,120,240,102,240,102,240,no,12.400,not applicable,102,240,no,12.400,started wrong,none,not applicable,0,0,0,1280x720,side by side,en,v1.2,not asked";
    });
    test("CSV (Excel): semicolon and decimal comma", function () {
      return excelLines[2] === "P01;2;B;2;150;300;105;300;150;300;yes;31,000;1;105;300;no;4,000;corrected after summary;8,000;24,500;1;1;1;1280x720;side by side;en;v1.2;not asked";
    });
    test('CSV: returns and summary time are "not applicable" in version A and numbers in version B', function () {
      const a = codeLines[1].split(","), b = codeLines[2].split(",");
      return a[12] === "not applicable" && a[19] === "not applicable" && b[12] === "1" && b[19] === "24.500";
    });
    test("CSV: a cell that contains the separator is quoted", function () {
      return csvCell("a;b", ";") === '"a;b"' && csvCell('a"b', ";") === '"a""b"' && csvCell("12,5", ";") === "12,5" && csvCell("12,5", ",") === '"12,5"';
    });
    test("CSV: raw text that starts with =, +, - or @ is not read as a formula", function () {
      return csvCell("=1+1", ";") === "'=1+1" && csvCell("-5", ";") === "'-5" && csvCell("+5", ",") === "'+5" && csvCell("@a", ";") === "'@a" && csvCell("120", ";") === "120";
    });
    const eventLines = buildEventCsv(sample, "code").split("\r\n");
    test("Event log: besides the header, exactly one line per event, nine columns", function () {
      return eventLines.length === 1 + logA.length + logB.length + 1 && eventLines[eventLines.length - 1] === ""
        && eventLines.slice(0, -1).every(function (l) { return l.split(",").length === 9; });
    });
    test("Event log: time, event name and values", function () {
      return eventLines[0] === "participant_code,task_order,version,task,time_s,event,rate,volume,detail"
        && eventLines[1] === "P01,1,A,1,0.000,task_begin,,,1280x720 side by side"
        && eventLines[3] === "P01,1,A,1,12.400,pump_started,102,240,"
        && eventLines[9] === "P01,2,B,2,8.000,field_changed,15,,rate";
    });
    test("Time never runs backwards in an event log", function () {
      return [logA, logB].every(function (list) { return list.every(function (ev, i) { return i === 0 || ev.t >= list[i - 1].t; }); });
    });

    test("A row from version 1.0: time becomes milliseconds, decimal commas become points, newer columns stay empty", function () {
      const old = fromLegacyRow({ session: 3, seq: 2, code: "E07", position: 1, version: "B", task: 1, targetRate: "120", targetVolume: "240",
        initialRate: "102", initialVolume: "240", startRate: "12,5", startVolume: "240", correct: false, seconds: 12.4, editReturns: 1 });
      const cells = old ? buildCsv([old], "excel").split("\r\n")[1].split(";") : [];
      return !!old && old.ms === 12400 && old.startRate === "12.5" && cells.length === 28
        && cells.slice(0, 13).join(";") === "E07;1;B;1;120;240;102;240;12,5;240;no;12,400;1"
        && cells.slice(13, 25).every(function (c) { return c === ""; }) && cells[25] === "tr" && cells[26] === "v1.0" && cells[27] === ""
        && cleanRow(JSON.parse(JSON.stringify(old))).ms === 12400;
    });
    test("A row read back from the store is the row that was written", function () {
      const back = cleanRow(JSON.parse(JSON.stringify(rowB)));
      return sameData(back, rowB) && cleanRow({ code: "P01" }) === null
        && cleanRow(Object.assign({}, rowB, { events: [{ t: -1, e: "x" }] })) === null
        && cleanRow(Object.assign({}, rowB, { lang: "xx" })) === null;
    });
    test("The number fields take six characters at most", function () {
      return FIELDS.rate.input.maxLength === 6 && FIELDS.volume.input.maxLength === 6;
    });
    test("Participant code rule: letters, digits, hyphen, underscore", function () {
      return CODE_RE.test("P01") && CODE_RE.test("p-07_b") && !CODE_RE.test("=P01") && !CODE_RE.test("P 01") && !CODE_RE.test("") && !CODE_RE.test("-P1");
    });
    return results;
  }

  function renderSelfTests() {
    const results = runSelfTests();
    const failed = results.filter(function (r) { return !r.passed; });
    selfTestsPassed = failed.length === 0;
    const summary = $("selftest-summary");
    summary.textContent = "";
    summary.appendChild(el("span", results.length - failed.length + " of " + results.length + " tests passed", "tag " + (failed.length ? "fail" : "ok")));
    summary.appendChild(document.createTextNode(failed.length
      ? " A test failed, so no session can start in this browser."
      : " Entry checking, the outcome rule, the session sequences, measurement from the log, the clock step and the CSV format were checked in this browser a moment ago."));
    const tbody = $("selftest-table").querySelector("tbody");
    tbody.textContent = "";
    results.forEach(function (r) {
      const tr = el("tr");
      tr.appendChild(el("td", r.name));
      tr.appendChild(tagCell(r.passed ? "Passed" : "Failed", r.passed ? "ok" : "fail"));
      tbody.appendChild(tr);
    });
  }

  /* =====================================================================
     8. Start-up
     ===================================================================== */
  persistent = probeStorage();
  migrateLegacy();
  memoryStore = readStore();

  recordsExport = mountExport($("records-export"), "records", function () { return readStore().rows; }, function () { return "infusion-pilot_all-records"; });
  resultsExport = mountExport($("results-export"), "results", function () { return state.session ? state.session.rows : []; }, function () { return "infusion-pilot_" + state.session.code; });

  $("lang-" + readLanguage()).checked = true;
  Array.prototype.forEach.call(document.querySelectorAll('input[name="lang"]'), function (radio) {
    radio.addEventListener("change", function () { saveLanguage(chosenLanguage()); });
  });

  $("start-session").addEventListener("click", guarded(startSession));
  $("demo-start").addEventListener("click", guarded(function () { startDemo("A"); }));
  $("begin-task").addEventListener("click", guarded(beginTask));
  $("settings-primary").addEventListener("click", guarded(settingsPrimary, "settings button"));
  $("summary-edit").addEventListener("click", guarded(summaryEdit, "edit"));
  $("summary-start").addEventListener("click", guarded(summaryStart, "start"));
  $("next-task").addEventListener("click", guarded(nextTask));
  $("open-results").addEventListener("click", guarded(openResults));
  $("new-session").addEventListener("click", guarded(backToSetup));
  $("reveal-again").addEventListener("click", guarded(function () { startDemo(lastDemoVersion === "A" ? "B" : "A"); }));
  $("reveal-home").addEventListener("click", guarded(backToSetup));
  $("clear-ask").addEventListener("click", askClear);
  $("clear-yes").addEventListener("click", confirmClear);
  $("clear-no").addEventListener("click", cancelClear);

  watchTrial();
  guardUnload();
  renderSelfTests();
  renderSetup();
  downloadsCapability();
})();
