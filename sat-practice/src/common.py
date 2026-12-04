"""Shared stems and a helper for writing questions compactly."""
WIC = "Which choice completes the text with the most logical and precise word or phrase?"
SEC = "Which choice completes the text so that it conforms to the conventions of Standard English?"
TR = "Which choice completes the text with the most logical transition?"
INF = "Which choice most logically completes the text?"
MAIN = "Which choice best states the main idea of the text?"
STRUCT = "Which choice best describes the overall structure of the text?"
FUNC = "Which choice best describes the function of the underlined sentence in the text as a whole?"
RS = "The student wants to {goal}. Which choice most effectively uses relevant information from the notes to accomplish this goal?"
NOTES = "<p>While researching a topic, a student has taken the following notes:</p>"


def Q(id, module, skill, diff, p, q, ch, a, ex, trap, **kw):
    d = dict(id=id, module=module, skill=skill, diff=diff, p=p, q=q, ch=ch, a=a, ex=ex, trap=trap)
    d.update(kw)
    return d


def notes(*items):
    return NOTES + "<ul>" + "".join(f"<li>{i}</li>" for i in items) + "</ul>"


def table(caption, header, rows):
    h = "".join(f"<th>{c}</th>" for c in header)
    r = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>" for row in rows)
    return f'<div class="caption">{caption}</div><table><tr>{h}</tr>{r}</table>'


MCQ = "Which choice is correct?"


def MQ(id, module, skill, diff, q, a, check, ex, trap, ch=None, cv=None, p="", accept=None):
    """Math question. MC: give ch (display) and optionally cv (sympy-parsable values used for checking).
    SPR: omit ch, give a (canonical) and accept (all accepted forms). check() computes the answer."""
    d = dict(id=id, module=module, skill=skill, diff=diff, p=p, q=q, a=a, check=check, ex=ex, trap=trap)
    if ch is None:
        d.update(type="spr", ch=[], accept=accept or [a])
    else:
        d.update(type="mc", ch=ch, cv=cv)
    return d


def I(v):
    """italic variable"""
    return f"<i>{v}</i>"
