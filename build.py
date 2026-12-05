"""Assemble index.html: one self-contained page (styles, fonts, markup, script).

The numbers in the page's "Validation" section are not typed by hand. They come from
tests/validation.json, which the test scripts write. `python3 build.py --draft` builds a page
with placeholders so that the tests have something to run against; a normal build fails if a
number is missing.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).parent
DRAFT = "--draft" in sys.argv
read = lambda name: (ROOT / "src" / name).read_text(encoding="utf-8")

styles, fonts, body, app = read("styles.css"), read("fonts.css"), read("body.html"), read("app.js")
assert "</script" not in app.lower() and "</style" not in styles.lower()

keys = sorted(set(re.findall(r"\{\{(\w+)\}\}", body)))
numbers = {}
source = ROOT / "tests" / "validation.json"
if source.exists():
    numbers = json.loads(source.read_text(encoding="utf-8"))
missing = [k for k in keys if k not in numbers]
if missing and not DRAFT:
    sys.exit("validation.json is missing: " + ", ".join(missing))
body = re.sub(r"\{\{(\w+)\}\}", lambda m: str(numbers.get(m.group(1), "…")), body)

page = f"""<!DOCTYPE html>
<html lang="en" translate="no">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="only light">
<meta name="google" content="notranslate">
<title>Infusion Pump Simulator</title>
<style>
{styles.rstrip()}
</style>
<!-- Fira Sans: Digitized data copyright 2012-2016, The Mozilla Foundation and Telefonica S.A.
     Literata: Copyright 2017 The Literata Project Authors (https://github.com/googlefonts/literata).
     Both under the SIL Open Font License 1.1 (https://openfontlicense.org). Subset for Turkish and embedded in the page:
     the same rendering on every computer, no network needed, no font swap during a task. -->
<style id="fonts">
{fonts.rstrip()}
</style>
</head>
<body>
{body.rstrip()}
<script>
{app.rstrip()}
</script>
</body>
</html>
"""

# Characters that cannot be seen in an editor but would change a comparison or a CSV file.
hidden = sorted({hex(ord(c)) for c in page if ord(c) in (0xFEFF, 0x200B, 0x200C, 0x200D, 0x2060, 0x00AD)})
assert not hidden, hidden
assert "{{" not in body and "@@" not in app

out = ROOT / "index.html"
out.write_text(page, encoding="utf-8")
print("index.html", out.stat().st_size, "bytes;", page.count("\n") + 1, "lines;",
      "DRAFT (placeholders)" if missing else "validation numbers: " + str(len(keys)))
