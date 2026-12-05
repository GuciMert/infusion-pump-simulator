"""Collect the numbers the page prints in its "Validation" section from the two test runs."""
import datetime
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).parent
e2e = json.loads((HERE / "out" / "e2e.json").read_text(encoding="utf-8"))
timing = json.loads((HERE / "out" / "timing.json").read_text(encoding="utf-8"))
if e2e["passed"] != e2e["total"] or not timing["passed"]:
    sys.exit("a test run failed; no numbers written")

minus = lambda text: str(text).replace("-", "−")
numbers = {k: minus(v) for k, v in timing["page"].items()}
# Two numbers that put the largest difference in context: the typical size of the difference, and how
# precisely the outside clock could place the two presses in the trial where the difference was largest.
ordinary = [t for t in timing["trials"] if not t["busy"]]
sizes = sorted(abs(t["error"]) for t in ordinary)
middle = len(sizes) // 2
median = sizes[middle] if len(sizes) % 2 else (sizes[middle - 1] + sizes[middle]) / 2
worst = max(ordinary, key=lambda t: abs(t["error"]))
numbers.update({
    "timing_median": "%.1f" % median,
    "worst_window": "%d" % round(worst["high"] - worst["low"]),
    "outside_bounds": sum(1 for t in ordinary if t["recorded"] < t["low"] - 1 or t["recorded"] > t["high"] + 1),
})
today = datetime.date.today()
numbers.update({
    "date": "%d %s" % (today.day, today.strftime("%B %Y")),  # the day the two runs were merged
    "browser": "Chrome " + e2e["browser"].split(".")[0],
    "e2e_passed": e2e["passed"], "e2e_total": e2e["total"],
    "selftests": e2e["selftests"],
    "replay_rows": e2e["replay"] + timing["summary"]["rows"],
})
(HERE / "validation.json").write_text(json.dumps(numbers, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(numbers, ensure_ascii=False))
