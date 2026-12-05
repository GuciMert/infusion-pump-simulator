#!/bin/sh
# The whole validation, in the order the numbers depend on each other. About 15 minutes.
# The page's "Validation" section is filled from what these runs write, never by hand.
set -e
cd "$(dirname "$0")/.."
rm -f tests/validation.json
python3 build.py --draft      # a page with empty slots for the numbers
node tests/timing.js          # recorded time against an outside clock
node tests/e2e.js             # the browser checks
python3 tests/merge.py        # collect the numbers into tests/validation.json
python3 build.py              # the page with the numbers in it
node tests/e2e.js --final     # the same checks on the page that ships
