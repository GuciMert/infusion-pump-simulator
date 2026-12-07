"""Subset Fira Sans and Literata to the glyphs the page uses and emit src/fonts.css with the fonts
inlined as data: URIs, so the page is one self-contained file. Needs fontTools and the two
@fontsource packages listed in fonts/package.json (npm install inside fonts/)."""
import base64, io, pathlib
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / "fonts/node_modules/@fontsource"

LATIN = (
    list(range(0x20, 0x7F))
    + [0xA0, 0xB0, 0xB1, 0xB5, 0xB7, 0xD7, 0xE9, 0x2264, 0x2265]  # nbsp ° ± µ · × é ≤ ≥
    + [0xC2, 0xC7, 0xCE, 0xD6, 0xDB, 0xDC, 0xE2, 0xE7, 0xEE, 0xF6, 0xFB, 0xFC]  # Â Ç Î Ö Û Ü â ç î ö û ü
    + [0x131, 0x2013, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2212]
)
EXT = [0x11E, 0x11F, 0x130, 0x15E, 0x15F]  # Ğ ğ İ Ş ş

FACES = [
    ("Fira Sans", "fira-sans", 400),
    ("Fira Sans", "fira-sans", 500),
    ("Fira Sans", "fira-sans", 600),
    ("Literata", "literata", 600),
]


def urange(cps):
    cps = sorted(cps)
    out, start, prev = [], cps[0], cps[0]
    for c in cps[1:] + [None]:
        if c is not None and c == prev + 1:
            prev = c
            continue
        out.append(f"U+{start:04X}" if start == prev else f"U+{start:04X}-{prev:04X}")
        if c is not None:
            start = prev = c
    return ",".join(out)


def make(pkg, script, weight, cps):
    path = SRC / pkg / "files" / f"{pkg}-{script}-{weight}-normal.woff2"
    font = TTFont(path)
    have = set(font.getBestCmap())
    keep = [c for c in cps if c in have]
    missing = [hex(c) for c in cps if c not in have]
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "tnum", "lnum", "pnum", "ccmp", "locl", "mark", "mkmk"]
    opts.name_IDs = [1, 2]
    opts.hinting = False
    opts.desubroutinize = True
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=keep)
    sub.subset(font)
    buf = io.BytesIO()
    font.flavor = "woff2"
    font.save(buf)
    return buf.getvalue(), keep, missing


rules, total = [], 0
for family, pkg, weight in FACES:
    for script, cps in (("latin", LATIN), ("latin-ext", EXT)):
        data, keep, missing = make(pkg, script, weight, cps)
        total += len(data)
        b64 = base64.b64encode(data).decode("ascii")
        rules.append(
            f'@font-face{{font-family:"{family}";font-style:normal;font-weight:{weight};font-display:block;'
            f'src:url(data:font/woff2;base64,{b64}) format("woff2");unicode-range:{urange(keep)}}}'
        )
        print(f"{family} {weight} {script}: {len(data)} bytes, {len(keep)} glyphs, missing {missing}")

(ROOT / "src/fonts.css").write_text("\n".join(rules) + "\n", encoding="utf-8")
print("total woff2 bytes:", total, "| css bytes:", (ROOT / "src/fonts.css").stat().st_size)
