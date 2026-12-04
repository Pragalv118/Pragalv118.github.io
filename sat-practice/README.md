# Digital SAT Practice — two full tests

A static website with two complete, original practice tests in the format of the Digital SAT
(Bluebook): four timed modules per test, an adaptive Module 2 in each section, a question
navigator, flag-for-review, answer eliminator, review mode with explanations and "trap" notes,
and a score report with a rough scaled-score estimate and a "focus on these topics next" list.

* Plain HTML, CSS and JavaScript. No framework, no build step needed to serve it.
* Questions live in `data/testA.json` and `data/testB.json`.
* Progress (answers, flags, timer deadline) is saved in `localStorage`; "Reset test" clears it.
* Light and dark mode; works on laptop and phone.

> All questions are original practice material written in the style of the Digital SAT.
> The skill mix follows the official College Board blueprint (see `research/blueprint.md`);
> this is **not** a prediction of actual test questions. SAT® is a trademark of the College
> Board, which is not affiliated with this project.

## Test structure

| Module | Questions | Time |
|---|---|---|
| Reading and Writing, Module 1 | 27 | 32 min |
| Reading and Writing, Module 2 (easier or harder) | 27 | 32 min |
| Math, Module 1 | 22 | 35 min |
| Math, Module 2 (easier or harder) | 22 | 35 min |

Each test is 98 questions per sitting. Because each Module 2 exists in an easier and a harder
version, each test contains 147 written questions (294 in total). Routing rule: 70% or more
correct on Module 1 → harder Module 2.

## Run it locally

```bash
cd sat-practice        # the folder that contains index.html
python3 -m http.server 8000
```

Then open http://localhost:8000 in a browser. (Opening `index.html` directly from disk does not
work in every browser because the page loads the JSON files with `fetch`.)

## Publish on GitHub Pages

Option 1, its own repository:

1. Create a new repository on GitHub (for example `sat-practice`) and push these files to `main`.
2. In the repository, go to **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
3. After a minute the site is live at `https://<your-username>.github.io/sat-practice/`.

Option 2, a folder in an existing Pages site: copy this folder into your `<username>.github.io`
repository (for example as `sat-practice/`) and push. It is served at
`https://<username>.github.io/sat-practice/`.

## Editing or adding questions

Questions are written in Python source files in `src/` (one file per module and version) and
compiled to JSON by the build script, which also verifies them:

```bash
pip install sympy
python3 tools/build.py A B        # writes data/testA.json and data/testB.json
python3 tools/final_check.py      # fields, counts, domain proportions, duplicates, answer balance
```

`tools/build.py` checks every question and fails if anything is wrong:

* every question has a skill, domain, difficulty, explanation and trap note;
* every **math** question has a `check()` function that solves the problem in code (with SymPy).
  For multiple choice it asserts that exactly one choice equals the computed answer and that it
  is the keyed one; for student-produced responses it asserts that every accepted form equals
  the computed value;
* the skill counts in each module match the plan in `research/blueprint.md`;
* no duplicate questions within or across tests;
* answer positions are shuffled (balanced A/B/C/D) and the letter references inside the
  explanations are rewritten to match.

Browser test of the engine (timer, auto-submit on time-out, refresh persistence, adaptive routing
in both directions, raw scores, report, review filters, mobile layout), using Playwright:

```bash
python3 -m http.server 8000 &
SCEN=1 node tools/e2e.js A     # strong R&W Module 1 -> harder; weak Math Module 1 -> easier
SCEN=2 node tools/e2e.js B     # the opposite routing
```

## Files

```
index.html            home page: choose a test, structure, blueprint shortlist
test.html             test runner (module timer, navigator, review, score report)
css/style.css         styles (light/dark)
js/common.js          storage, answer checking, rough score estimate
js/test.js            test engine
data/testA.json       Practice Test A (147 questions)
data/testB.json       Practice Test B (147 questions)
research/blueprint.md official structure, domain weights, skill shortlist, sources, skill plan
src/                  question sources (Python) with math verification functions
tools/                build, final check, browser test
```

## About the score estimate

The scaled score is a deliberately simple, transparent estimate: raw percentage in each section,
adjusted for which Module 2 you were routed to (the harder module unlocks the top of the scale).
The real SAT uses item response theory with unpublished question weights, so treat the estimate
as a ballpark (about ±50–80 per section).
