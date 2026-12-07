"""Assemble the single self-contained page: python3 build.py writes index.html from src/."""
import pathlib
R = pathlib.Path(__file__).parent
part = lambda name: (R / "src" / name).read_text(encoding="utf-8")
html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Infusion Pump Simulator</title>
<meta name="description" content="A bedside simulator of a volumetric infusion pump: four high-alert drugs, published patient models, and the pump problems reported to the FDA. Educational model, not for clinical use.">
<style>
{part("fonts.css")}{part("styles.css")}</style>
</head>
<body>
{part("body.html")}<script>
{part("model.js")}</script>
<script>
{part("app.js")}</script>
</body>
</html>
"""
(R / "index.html").write_text(html, encoding="utf-8")
print("index.html", len(html.encode("utf-8")), "bytes")
