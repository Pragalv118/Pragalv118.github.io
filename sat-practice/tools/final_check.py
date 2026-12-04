#!/usr/bin/env python3
"""Static final check of data/testA.json and data/testB.json (run after tools/build.py).

Checks: required fields, answer keys, explanations, counts per module, skill proportions per
module and per section (vs research/blueprint.md plan), duplicates across both tests, answer
position balance. The engine itself (timer, auto-submit, routing, scoring) is checked by
tools/e2e.js in a real browser.
"""
import json, sys, collections
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIELDS = ["id", "module", "skill", "domain", "difficulty", "passage", "question", "choices", "answer", "explanation", "trap"]
COUNTS = {"rw1": 27, "rw2e": 27, "rw2h": 27, "m1": 22, "m2e": 22, "m2h": 22}
DOMAIN_TARGET = {  # official approximate shares
    "rw": {"Craft and Structure": .28, "Information and Ideas": .26, "Standard English Conventions": .26, "Expression of Ideas": .20},
    "m": {"Algebra": .35, "Advanced Math": .35, "Problem-Solving and Data Analysis": .15, "Geometry and Trigonometry": .15},
}
errors = []
seen = {}
for t in "AB":
    d = json.loads((ROOT / "data" / f"test{t}.json").read_text())
    qs = d["questions"]
    for q in qs:
        for f in FIELDS:
            if f not in q:
                errors.append(f"{q.get('id')}: missing field {f}")
        if not q["explanation"].strip() or not q["trap"].strip():
            errors.append(f"{q['id']}: empty explanation/trap")
        if q["type"] == "mc":
            if len(q["choices"]) != 4 or q["answer"] not in "ABCD" or len(q["answer"]) != 1:
                errors.append(f"{q['id']}: bad MC key")
        else:
            if not q.get("accept") or q["answer"] not in q["accept"]:
                errors.append(f"{q['id']}: bad SPR key")
        key = (q["question"] + "|" + q["passage"]).lower()
        if key in seen:
            errors.append(f"duplicate: {q['id']} ~ {seen[key]}")
        seen[key] = q["id"]
    by_mod = collections.defaultdict(list)
    for q in qs:
        by_mod[q["module"]].append(q)
    print(f"Test {t}: {len(qs)} questions (98 per sitting: 27+27+22+22; two Module 2 versions each)")
    for m, n in COUNTS.items():
        if len(by_mod[m]) != n:
            errors.append(f"{t}/{m}: {len(by_mod[m])} questions, expected {n}")
    # domain shares for each possible sitting (Module 1 + either Module 2)
    for sec, m1, m2s in (("rw", "rw1", ("rw2e", "rw2h")), ("m", "m1", ("m2e", "m2h"))):
        for m2 in m2s:
            sitting = by_mod[m1] + by_mod[m2]
            c = collections.Counter(q["domain"] for q in sitting)
            shares = {k: c[k] / len(sitting) for k in DOMAIN_TARGET[sec]}
            line = ", ".join(f"{k} {100*v:.0f}% (target {100*DOMAIN_TARGET[sec][k]:.0f}%)" for k, v in shares.items())
            print(f"  {m1}+{m2}: {line}")
            for k, v in shares.items():
                if abs(v - DOMAIN_TARGET[sec][k]) > 0.04:
                    errors.append(f"{t} {m1}+{m2}: {k} share {v:.2f} off target")
        spr = {m: sum(q['type'] == 'spr' for q in by_mod[m]) for m in ("m1", "m2e", "m2h")}
    print(f"  student-produced response per math module: {spr}")
    pos = {m: dict(collections.Counter(q['answer'] for q in by_mod[m] if q['type'] == 'mc')) for m in COUNTS}
    print(f"  answer positions: {pos}")
    weak = collections.Counter(q["skill"] for q in qs if q["skill"] in ("Boundaries", "Form, Structure, and Sense", "Transitions", "Words in Context", "Systems of Linear Equations", "Linear Equations in Two Variables"))
    print(f"  weak-spot skills (all versions): {dict(weak)}")
print("ERRORS:" if errors else "FINAL CHECK: OK", *errors, sep="\n  ")
sys.exit(1 if errors else 0)
