// Recompute every measure of a task row from its event log, with code that shares nothing
// with the page. If the page's own derivation (measure() in src/app.js) had a mistake, the
// two would disagree here.
const TARGET = { 1: ["120", "240"], 2: ["150", "300"] };
const INITIAL = { 1: ["102", "240"], 2: ["105", "300"] };
const MARK = { en: ".", tr: "," };

// "0150.0" -> "150"; "12,50" typed in a Turkish session -> "12.5".
// Returns null for anything that is not a plain positive decimal in that language.
function canon(text, mark) {
  const pattern = mark === "," ? /^(\d+)(?:,(\d+))?$/ : /^(\d+)(?:\.(\d+))?$/;
  const m = pattern.exec(String(text).trim());
  if (!m) return null;
  const whole = m[1].replace(/^0+/, "") || "0";
  const frac = (m[2] || "").replace(/0+$/, "");
  return frac ? whole + "." + frac : whole;
}

function replay(row) {
  const problems = [];
  const ev = row.events || [];
  const where = row.code + "/" + row.position;
  const names = ev.map((x) => x.e);
  const count = (name) => names.filter((n) => n === name).length;
  const isB = row.version === "B";
  const mark = MARK[row.lang];
  if (!mark) return { problems: [where + ": unknown participant language " + row.lang], derived: null };

  // ---- shape of the log
  if (!ev.length) return { problems: [where + ": empty log"], derived: null };
  if (names[0] !== "task_begin" || ev[0].t !== 0) problems.push("log does not open with task_begin at 0");
  if (names[names.length - 1] !== "pump_started") problems.push("log does not end with pump_started");
  if (count("task_begin") !== 1 || count("pump_started") !== 1) problems.push("begin or start event is not unique");
  if (count("screen_painted") > 1) problems.push("more than one paint event");
  ev.forEach((x, i) => {
    if (!Number.isInteger(x.t) || x.t < 0) problems.push("time is not a whole number of ms at #" + i);
    if (i > 0 && x.t < ev[i - 1].t) problems.push("time runs backwards at #" + i);
  });
  if (!isB && (count("summary_opened") || count("back_to_edit"))) problems.push("summary events in a version A log");
  if (isB && count("summary_opened") !== count("back_to_edit") + 1) problems.push("summary opened and closed unevenly");

  // ---- walk the log: field text, summary state, intervals
  const text = { rate: INITIAL[row.task][0], volume: INITIAL[row.task][1] };
  const valid = (t) => canon(t, mark) !== null && canon(t, mark) !== "0";
  let open = null, dwell = 0, first = null, firstChange = null, start = null;
  let invalid = 0, ignored = 0, hidden = 0, returns = 0;
  for (const x of ev) {
    if (x.e === "field_changed") {
      if (open !== null) problems.push("a field changed while the summary was open");
      if (x.d !== "rate" && x.d !== "volume") problems.push("field_changed names no field");
      text[x.d] = x.d === "rate" ? x.r : x.v;
      if (firstChange === null) firstChange = x.t;
    } else if (x.e === "invalid_entry") {
      invalid += 1;
      if (x.r !== text.rate || x.v !== text.volume) problems.push("invalid-entry event does not carry the field text");
      if (valid(text.rate) && valid(text.volume)) problems.push("a valid pair was logged as invalid");
    } else if (x.e === "press_ignored") {
      ignored += 1;
    } else if (x.e === "tab_hidden") {
      hidden += 1;
    } else if (x.e === "summary_opened") {
      if (open !== null) problems.push("summary opened twice");
      if (x.r !== canon(text.rate, mark) || x.v !== canon(text.volume, mark)) problems.push("summary values differ from the field text");
      open = x.t;
      if (first === null) first = x;
    } else if (x.e === "back_to_edit") {
      if (open === null) problems.push("edit without an open summary"); else { dwell += x.t - open; open = null; }
      returns += 1;
    } else if (x.e === "pump_started") {
      if (isB) {
        if (open === null) problems.push("version B started without an open summary"); else { dwell += x.t - open; open = null; }
      }
      if (x.r !== canon(text.rate, mark) || x.v !== canon(text.volume, mark)) problems.push("started values differ from the field text");
      start = x;
      if (first === null) first = x;
    }
  }
  if (!start || !first) return { problems: problems.concat("no start").map((p) => where + ": " + p), derived: null };

  const right = (x) => x.r === TARGET[row.task][0] && x.v === TARGET[row.task][1];
  const derived = {
    targetRate: TARGET[row.task][0], targetVolume: TARGET[row.task][1],
    initialRate: INITIAL[row.task][0], initialVolume: INITIAL[row.task][1],
    startRate: start.r, startVolume: start.v, correct: right(start), ms: start.t,
    editReturns: isB ? returns : null,
    firstRate: first.r, firstVolume: first.v, firstCorrect: right(first), firstMs: first.t,
    firstChangeMs: firstChange, summaryMs: isB ? dwell : null,
    invalidAttempts: invalid, ignoredPresses: ignored, hiddenCount: hidden
  };
  for (const key of Object.keys(derived)) {
    if (derived[key] !== row[key]) problems.push(key + ": row has " + JSON.stringify(row[key]) + ", log gives " + JSON.stringify(derived[key]));
  }
  return { problems: problems.map((p) => where + ": " + p), derived };
}

function outcome(row) {
  if (row.correct) return row.firstCorrect ? "correct at first press" : "corrected after summary";
  return row.firstCorrect ? "made wrong after summary" : "started wrong";
}

module.exports = { replay, canon, outcome, TARGET, INITIAL };
