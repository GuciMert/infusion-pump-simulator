# Infusion pump bedside simulator

One volumetric pump, one adult intensive care patient, four high-alert drugs. You play the nurse: hang the bag, prime the line, program the pump, start the infusion and deal with what goes wrong. The patient responds through published pharmacokinetic models, and the faults are the kinds of problem that reach the FDA in adverse event reports.

It is a mathematical model of an idealised pump and patient for teaching and for a portfolio. It is not a basis for clinical decisions.

![The bedside during a downstream occlusion alarm](docs/screenshots/bedside.png)

## What is in it

- Thirteen beds across noradrenaline, heparin, insulin and morphine. Some infusions start from an empty pole, others are taken over while they run. Event timing shifts a little on every run.
- A pump with a drug library, weight-based dose calculation, soft and hard dose limits, a review screen, titration without stopping, and alarms for an open door, a missing set, air, an empty bag and a downstream occlusion.
- Device faults taken from the FDA's list of reported infusion pump problems: a decimal key that misses a press, key bounce, a weight screen in pounds, a system error, false air alarms, a blocked line with no alarm, free flow through an open door, a cracked latch, a weak battery, a leak. A table on the page gives the matching MAUDE problem codes and report counts for product code FRN.
- A patient whose monitor, face, breathing and laboratory results follow the drug: one-compartment noradrenaline kinetics (Beloeil 2005), heparin with the Raschke nomogram (1993), the ICING insulin and glucose model (Lin 2011), and morphine with a slow effect site for breathing (Romberg 2003).
- A debrief after every shift: a chart of the patient against the target, what went well, what went wrong and what the bed was built to teach, with references.

Every constant in `src/model.js` names its source or says that it is assumed. The page repeats this in its model section and prints a self-test table computed in the browser.

## Run it

Open `index.html`. It is one self-contained file with no network requests.

To rebuild it from the sources and run the checks:

```
python3 build.py              # src/ -> index.html
node tests/model.test.js      # the model against the published values
npm install                   # playwright, once
node tests/e2e.js             # every bed in a real browser
```

`tests/e2e.js` uses the Chromium that Playwright installs, or the browser named in the `CHROME` environment variable. `SHOTS=1` also rewrites the screenshots in `docs/screenshots`.

## Files

| Path | What it holds |
|---|---|
| `index.html` | The built page. GitHub Pages serves this file. |
| `src/model.js` | Pump mechanics and patient physiology as pure functions, shared by the page and the Node test. |
| `src/app.js` | Beds, the pump's front panel, the nurse's actions, animation and the debrief. |
| `src/body.html`, `src/styles.css` | The page and its written part: setup steps, reported problems, model, limits, references. |
| `src/fonts.css`, `make_fonts.py` | Fira Sans and Literata subsets embedded as data URIs, and the script that makes them. |
| `tests/` | `model.test.js` (Node only) and `e2e.js` (Playwright). |

## Limits

One typical patient per drug, one compartment each, and assumed links from drug level to bedside signs wherever the page says so. The glucose model saturates and understates hypoglycaemia after a large overdose. The pump copies no product, and its limits and alarm texts are invented. MAUDE counts are counts of reports, not failure rates. There is no sound.

## Licence

MIT, see `LICENSE`. The embedded fonts are Fira Sans and Literata, both under the SIL Open Font License.
