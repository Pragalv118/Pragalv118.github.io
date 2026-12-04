#!/usr/bin/env python3
"""Build data/test{A,B}.json from the question sources in src/, and validate them.

Checks:
  * every question has id, module, skill, domain, difficulty, question, answer, explanation, trap
  * MC questions: exactly 4 distinct choices, answer in A-D
  * math questions: a `check` function computes the answer from the problem; for MC, exactly
    one choice value (`cv`) equals the computed answer and it is the keyed one; for SPR every
    accepted form equals the computed value
  * skill counts per module match the plan in research/blueprint.md
  * no duplicate ids, passages or questions (within and across tests)
Usage: python3 tools/build.py A B   (or: python3 tools/build.py S  for the sample)
"""
import hashlib, importlib.util, json, math, sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
sys.path.insert(0, str(SRC))

DOMAIN = {
    "Words in Context": "Craft and Structure",
    "Text Structure and Purpose": "Craft and Structure",
    "Cross-Text Connections": "Craft and Structure",
    "Central Ideas and Details": "Information and Ideas",
    "Command of Evidence (Textual)": "Information and Ideas",
    "Command of Evidence (Quantitative)": "Information and Ideas",
    "Inferences": "Information and Ideas",
    "Boundaries": "Standard English Conventions",
    "Form, Structure, and Sense": "Standard English Conventions",
    "Transitions": "Expression of Ideas",
    "Rhetorical Synthesis": "Expression of Ideas",
    "Linear Equations in One Variable": "Algebra",
    "Linear Equations in Two Variables": "Algebra",
    "Linear Functions": "Algebra",
    "Systems of Linear Equations": "Algebra",
    "Linear Inequalities": "Algebra",
    "Equivalent Expressions": "Advanced Math",
    "Nonlinear Equations": "Advanced Math",
    "Nonlinear Functions": "Advanced Math",
    "Ratios, Rates, and Percentages": "Problem-Solving and Data Analysis",
    "Statistics and Data": "Problem-Solving and Data Analysis",
    "Probability": "Problem-Solving and Data Analysis",
    "Area, Volume, Lines, and Angles": "Geometry and Trigonometry",
    "Right Triangles and Trigonometry": "Geometry and Trigonometry",
    "Circles": "Geometry and Trigonometry",
}
RW_PLAN = {"Words in Context": 5, "Text Structure and Purpose": 2, "Cross-Text Connections": 1,
           "Central Ideas and Details": 2, "Command of Evidence (Textual)": 1,
           "Command of Evidence (Quantitative)": 2, "Inferences": 2, "Boundaries": 4,
           "Form, Structure, and Sense": 3, "Transitions": 3, "Rhetorical Synthesis": 2}
M_PLAN = {"Linear Equations in One Variable": 1, "Linear Equations in Two Variables": 2,
          "Linear Functions": 2, "Systems of Linear Equations": 2, "Linear Inequalities": 1,
          "Equivalent Expressions": 2, "Nonlinear Equations": 3, "Nonlinear Functions": 3,
          "Ratios, Rates, and Percentages": 1, "Statistics and Data": 1, "Probability": 1,
          "Area, Volume, Lines, and Angles": 1, "Right Triangles and Trigonometry": 1, "Circles": 1}
MODULES = ["rw1", "rw2e", "rw2h", "m1", "m2e", "m2h"]
RW_ORDER = list(RW_PLAN)  # display order within an RW module


def load(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.QUESTIONS


def num(x):
    if isinstance(x, str):
        s = x.strip().replace("−", "-")
        if "/" in s:
            a, b = s.split("/")
            return Fraction(a) / Fraction(b)
        return Fraction(s)
    if isinstance(x, float):
        return x
    return Fraction(x)


def same(a, b):
    """True if a and b are equal: numbers/expressions via sympy, otherwise exact string match."""
    import sympy
    try:
        A = a if not isinstance(a, str) else sympy.sympify(a.replace("−", "-"))
        B = b if not isinstance(b, str) else sympy.sympify(b.replace("−", "-"))
        d = sympy.sympify(A) - sympy.sympify(B)
        if d.free_symbols:
            return sympy.simplify(d) == 0
        return abs(complex(d)) < 1e-9
    except Exception:
        return str(a).strip() == str(b).strip()



import random, re
LETTER = re.compile(r'(?<![\w°/])([A-D])(?![\w/])')
A_VERBS = ("gives", "shows", "covers", "does", "compares", "states", "names", "sums", "explains",
           "mentions", "contradicts", "creates", "is ", "looks", "also", "uses")
NONREF_PREFIX = ("angle ", "sin ", "cos ", "tan ", "printer ", "Printer ", "spinner ", "Spinner ", "set ",
                 "of ", "so ", "for ", "when ", "\"", "“")
NO_SHUFFLE = {"B-m1-09"}
SKIP_FIELDS = {("B-m2h-21", "explanation"), ("B-m2h-02", "explanation")}


def letter_refs(qid, field, text):
    """Return list of (start, letter) for standalone letters that refer to answer choices."""
    if (qid, field) in SKIP_FIELDS:
        return []
    refs = []
    for m in LETTER.finditer(text):
        i, L = m.start(), m.group(1)
        before, after = text[max(0, i - 12):i], text[i + 1:i + 25]
        if before.endswith("(") and after.startswith(")"):
            refs.append((i, L)); continue
        if before.endswith("(") or after.startswith(")"):
            continue
        if after.startswith((" = ", " + ", " +", " −")):
            continue
        if before.endswith(NONREF_PREFIX):
            continue
        if L == "A" and not after.startswith((" (", ":", ",", " and", " ") ) :
            continue
        if L == "A" and after.startswith(" ") and not after.startswith((" (",) + tuple(" " + v for v in A_VERBS)):
            continue
        refs.append((i, L))
    return refs


def remap(qid, field, text, mapping):
    out, last = [], 0
    for i, L in letter_refs(qid, field, text):
        out.append(text[last:i]); out.append(mapping[L]); last = i + 1
    out.append(text[last:])
    res = "".join(out)
    res = re.sub(r'\b([A-D]), ([A-D]) and ([A-D])\b', lambda m: "{}, {} and {}".format(*sorted(m.groups())), res)
    res = re.sub(r'(?<![(,] )\b([A-D]) and ([A-D])\b(?! are complementary)', lambda m: "{} and {}".format(*sorted(m.groups())), res)
    return res


def shuffle_choices(items):
    """Balance answer positions per module. Math choices that are all numbers are sorted ascending."""
    letters = "ABCD"
    by_mod = {}
    for q in items:
        if q["type"] == "mc":
            by_mod.setdefault(q["module"], []).append(q)
    log = []
    for mod, qs in by_mod.items():
        rng = random.Random("seed-" + mod + qs[0]["id"][:1])
        targets = [letters[i % 4] for i in range(len(qs))]
        rng.shuffle(targets)
        for q, tgt in zip(qs, targets):
            if q["id"] in NO_SHUFFLE:
                continue
            old = q["choices"]
            correct = letters.index(q["answer"])
            nums = q.get("_cv")
            order = None
            if False and nums is not None:
                try:
                    vals = [float(v) for v in nums]
                    order = sorted(range(4), key=lambda j: vals[j])
                except Exception:
                    order = None
            if order is None:
                others = [j for j in range(4) if j != correct]
                rng.shuffle(others)
                order = others[:]
                order.insert(letters.index(tgt), correct)
            mapping = {letters[j]: letters[order.index(j)] for j in range(4)}
            q["choices"] = [old[j] for j in order]
            q["answer"] = mapping[q["answer"]]
            assert q["choices"][letters.index(q["answer"])] == old[correct], q["id"]
            for f in ("explanation", "trap"):
                q[f] = remap(q["id"], f, q[f], mapping)
            log.append((q["id"], mapping))
    for q in items:
        q.pop("_cv", None)
    return log


def build(test_id, strict=True):
    files = sorted(SRC.glob(f"test{test_id}_*.py"))
    qs = []
    for f in files:
        qs += load(f)
    errors, out = [], []
    letters = "ABCD"
    for q in qs:
        qid = q.get("id", "?")
        try:
            assert q.get("module") in MODULES, "bad module"
            assert q.get("skill") in DOMAIN, f"unknown skill {q.get('skill')}"
            assert q.get("diff") in ("easy", "medium", "hard"), "difficulty"
            for k in ("q", "ex", "trap"):
                assert q.get(k) and len(q[k].strip()) > 5, f"missing {k}"
            typ = q.get("type", "mc")
            item = {"id": qid, "module": q["module"], "skill": q["skill"], "domain": DOMAIN[q["skill"]],
                    "difficulty": q["diff"], "type": typ, "passage": q.get("p", ""), "question": q["q"],
                    "choices": q.get("ch", []), "answer": q.get("a"), "explanation": q["ex"], "trap": q["trap"]}
            is_math = q["module"].startswith("m")
            if typ == "mc":
                ch = q["ch"]
                assert len(ch) == 4 and len(set(ch)) == 4, "need 4 distinct choices"
                assert q["a"] in letters, "answer must be A-D"
                if is_math:
                    assert callable(q.get("check")), "math MC needs check()"
                    val = q["check"]()
                    cv = q.get("cv") or ch
                    hits = [i for i, c in enumerate(cv) if same(c, val)]
                    assert hits == [letters.index(q["a"])], f"computed {val!r}; matching choices {hits}; keyed {q['a']}"
                    try:
                        import sympy
                        item["_cv"] = [float(sympy.sympify(str(c).replace("−", "-").replace("$", ""))) for c in cv]
                    except Exception:
                        item["_cv"] = None
            else:
                assert is_math, "SPR only in math"
                assert callable(q.get("check")), "SPR needs check()"
                val = q["check"]()
                acc = q.get("accept") or [q["a"]]
                assert q["a"] in acc, "canonical answer must be in accept list"
                for a in acc:
                    assert same(a, val), f"accepted form {a!r} != computed {val!r}"
                item["accept"] = acc
                item["choices"] = []
            out.append(item)
        except AssertionError as e:
            errors.append(f"{qid}: {e}")
        except Exception as e:
            errors.append(f"{qid}: {type(e).__name__}: {e}")

    # duplicates
    ids = [q["id"] for q in out]
    for i in set(ids):
        if ids.count(i) > 1:
            errors.append(f"duplicate id {i}")
    seen = {}
    for q in out:
        key = (q["passage"].strip().lower()[:160], q["question"].strip().lower())
        if key in seen:
            errors.append(f"duplicate content {q['id']} ~ {seen[key]}")
        seen[key] = q["id"]

    # plan counts
    report = []
    if strict:
        for m in MODULES:
            plan = RW_PLAN if m.startswith("rw") else M_PLAN
            mq = [q for q in out if q["module"] == m]
            counts = {s: sum(1 for q in mq if q["skill"] == s) for s in plan}
            for s, n in plan.items():
                if counts[s] != n:
                    errors.append(f"{test_id}/{m}: {s} has {counts[s]}, plan {n}")
            if m.startswith("m"):
                spr = sum(1 for q in mq if q["type"] == "spr")
                report.append(f"{m}: {len(mq)} q, SPR {spr}")
                if not (5 <= spr <= 6):
                    errors.append(f"{test_id}/{m}: SPR count {spr} (want 5-6)")
            else:
                report.append(f"{m}: {len(mq)} q")

    # order: RW by skill group, then difficulty; math by difficulty
    rank = {"easy": 0, "medium": 1, "hard": 2}
    def sortkey(q):
        if q["module"].startswith("rw"):
            return (MODULES.index(q["module"]), RW_ORDER.index(q["skill"]), rank[q["difficulty"]])
        return (MODULES.index(q["module"]), rank[q["difficulty"]], q.get("_o", 0))
    out.sort(key=sortkey)
    shuffle_choices(out)
    return out, errors, report


def main():
    tests = sys.argv[1:] or ["A", "B"]
    allq, failed = {}, False
    for t in tests:
        out, errors, report = build(t, strict=(t != "S"))
        print(f"== Test {t}: {len(out)} questions ==")
        for r in report:
            print("  ", r)
        if errors:
            failed = True
            print(f"  {len(errors)} ERRORS:")
            for e in errors:
                print("   -", e)
        blob = json.dumps(out, sort_keys=True, ensure_ascii=False)
        data = {"id": t, "title": "Practice Test " + t if t != "S" else "Sample Test",
                "version": hashlib.sha1(blob.encode()).hexdigest()[:10], "questions": out}
        (ROOT / "data" / f"test{t}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1))
        allq[t] = out
    # cross-test duplicates
    if len(allq) > 1:
        keys = {}
        for t, out in allq.items():
            for q in out:
                k = q["question"].strip().lower() + "|" + q["passage"].strip().lower()[:160]
                if k in keys and keys[k][0] != t:
                    print(f"  CROSS-TEST DUPLICATE: {t}/{q['id']} ~ {keys[k]}")
                    failed = True
                keys[k] = (t, q["id"])
    print("RESULT:", "FAIL" if failed else "OK")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
