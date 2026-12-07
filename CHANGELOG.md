# Changelog

## 2.0.1, December 2026

A polish pass on the interface. No model or scenario changed.

- The notes sit under the bedside card, so the column beside the action list is no longer empty.
- On narrow screens the pump follows the bedside picture, and what the patient says is printed under the picture because the speech bubble is too small to read there.
- One-line hints, captions and pump messages end without a period.
- The run bar's corners nest with the buttons inside it, lamp colours are tokens, buttons have a pressed state and a short colour transition.
- The bed's number plate hangs on the wall of the scene, and the small labels in the scene are larger.

## 2.0.0, December 2026

A new simulator replaces the usability pilot tool of versions 1.x.

- A working pump with a drug library, dose limits, alarms and a battery, next to an animated patient with a monitor.
- Thirteen scenarios across noradrenaline, heparin, insulin and morphine, with the user as the nurse.
- Patient models from the literature, each constant marked as cited or assumed, and a self-test table on the page.
- Device faults from the FDA's list of reported infusion pump problems, with MAUDE problem codes and counts.
- A debrief with a chart after every shift.
- Tests: the model against published values in Node, and every scenario in a browser.

## 1.2, December 2026

The earlier project: a fictional pump screen for a usability pilot comparing a direct start with a summary before the start. Its code is in the history of this repository.
