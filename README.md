# Infusion pump simulator

A made-up infusion pump in a browser, with two versions of its start screen. It was built for a usability pilot with nursing students. The pilot asks one question: does a summary shown before the pump starts help someone notice a setting that does not match the order? Every press is timed and logged. No real device, patient, drug or dose appears anywhere in it.

![The task screen: a task card next to the pump](docs/screenshots/task.png)

## Try it

Open `index.html` in a browser. It is one self-contained file and needs no network. "Start the demo" runs one task and then explains what was measured. With GitHub Pages switched on (Settings, Pages, "Deploy from a branch", `main`, `/ (root)`), the same file is served as a web page.

That page is also the write-up. It says what is measured, why each design decision was taken and which source it rests on, how the software was validated, where its limits are, what each column of the data means, and it ends with the reference list.

## The pilot in short

| | |
|---|---|
| Design | 2 x 2 crossover with four counterbalanced sequences |
| Version A | "Start" on the settings screen starts the pump |
| Version B | "Continue" in the same place opens a summary with "Edit" and "Start" |
| Task 1 | The card says 120 mL/h and 240 mL. The pump opens with 102 mL/h and 240 mL |
| Task 2 | The card says 150 mL/h and 300 mL. The pump opens with 105 mL/h and 300 mL |
| Main outcome | Both settings match the card at the first real start |
| Also recorded | Values and time at the first press, time on the summary, returns from it, invalid entries, ignored presses, and an event log of every trial |
| Output | One CSV row per task (28 columns) and one event-log file, kept in the browser until they are downloaded |

Participant screens come in English or Turkish. They show no version label, no score and no hint at the question. The researcher's page and the data files are in English.

This is a formative evaluation in the sense of IEC 62366-1 and the FDA human factors guidance. It is not a medical device, and it does not stand in for the validation test of one.

![The summary of version B](docs/screenshots/summary.png)

## Status

No session has been run with a participant yet. The validation so far is automated and was done in Chrome only. The numbers, and what was not checked, are in the "Validation" section of the page and in `tests/validation.json`.

## Layout

```
src/        styles.css, body.html, app.js, fonts.css (the two typefaces, embedded)
build.py    puts the four files together as index.html
index.html  the built page; this is what a browser or GitHub Pages opens
docs/       screenshots for this file
tests/      e2e.js      checks in a real browser
            timing.js   recorded time against a clock outside the page
            replay.js   recomputes every row from its event log with separate code
            merge.py    collects the numbers the page prints
            validate.sh the whole sequence in one command
```

## Build and test

Python 3 and Node 18 or later are needed.

```sh
npm install                      # Playwright, for the tests
npx playwright install chromium  # or set CHROME=/path/to/chrome
python3 build.py                 # writes index.html
npm test                         # browser checks, about 5 minutes
npm run validate                 # timing, checks and the final page, about 15 minutes
```

The numbers in the "Validation" section are not typed by hand. `build.py` takes them from `tests/validation.json`, which the test runs write, and refuses to build a final page if one is missing.

## Typefaces

Fira Sans and Literata, both under the SIL Open Font License 1.1, are subset and embedded so that every participant sees the same rendering and nothing loads during a task. `src/fonts.css` is generated. To regenerate it, run `npm install` inside `fonts/` and then `python3 make_fonts.py` (needs `fonttools` and `brotli`).
