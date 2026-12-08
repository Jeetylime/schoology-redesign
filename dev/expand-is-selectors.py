#!/usr/bin/env python3
"""
Rewrite selectors whose subject (rightmost compound) is a multi-item :is()
list into a plain selector list, so Chrome can file each rule under its
class / id / tag instead of testing it against every element on every
style recalculation.

    html.sgyr X :is(.a, #b .c):hover { … }
 →  html.sgyr X .a:not(#sgyr-s):hover, html.sgyr X #b .c:hover { … }

Specificity is kept exactly: :is() takes its most specific argument's
specificity, so less specific arguments are padded with never-matching
:not(#sgyr-s) / :not(.sgyr-s) / :not(sgyr-s) (each adds one id / class /
type to the count without changing what matches).

Usage:
    python3 dev/expand-is-selectors.py styles/a.css [...]          # in place
    python3 dev/expand-is-selectors.py --out DIR styles/a.css [...] # copies
"""

import pathlib
import re
import sys


def split_top(text, sep=','):
    """Split on `sep` outside () and []."""
    out, depth, cur, quote = [], 0, [], None
    for ch in text:
        if quote:
            cur.append(ch)
            if ch == quote:
                quote = None
            continue
        if ch in '"\'':
            quote = ch
        elif ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if ch == sep and depth == 0:
            out.append(''.join(cur))
            cur = []
        else:
            cur.append(ch)
    out.append(''.join(cur))
    return out


def compounds(selector):
    """Split a complex selector into [(combinator_before, compound)], top level only."""
    parts, depth, cur, quote = [], 0, [], None
    comb = ''
    i = 0
    s = selector.strip()
    while i < len(s):
        ch = s[i]
        if quote:
            cur.append(ch)
            if ch == quote:
                quote = None
            i += 1
            continue
        if ch in '"\'':
            quote = ch
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if depth == 0 and (ch.isspace() or ch in '>+~'):
            # read the whole combinator run
            j = i
            run = ''
            while j < len(s) and (s[j].isspace() or s[j] in '>+~'):
                run += s[j]
                j += 1
            if cur:
                parts.append((comb, ''.join(cur)))
                cur = []
            comb = run.strip() or ' '
            i = j
            continue
        cur.append(ch)
        i += 1
    if cur:
        parts.append((comb, ''.join(cur)))
    return parts


def specificity(selector):
    """(ids, classes, types) of one complex selector."""
    a = b = c = 0
    s = selector
    i = 0
    while i < len(s):
        ch = s[i]
        if ch == '#':
            a += 1
            i += 1
            while i < len(s) and (s[i].isalnum() or s[i] in '-_\\'):
                i += 1
            continue
        if ch == '.':
            b += 1
            i += 1
            while i < len(s) and (s[i].isalnum() or s[i] in '-_\\'):
                i += 1
            continue
        if ch == '[':
            b += 1
            depth = 1
            i += 1
            while i < len(s) and depth:
                if s[i] == '[':
                    depth += 1
                elif s[i] == ']':
                    depth -= 1
                i += 1
            continue
        if ch == ':':
            if s[i:i + 2] == '::':
                c += 1
                i += 2
                while i < len(s) and (s[i].isalnum() or s[i] == '-'):
                    i += 1
                if i < len(s) and s[i] == '(':
                    i = match_paren(s, i) + 1
                continue
            m = re.match(r':([a-zA-Z-]+)', s[i:])
            name = m.group(1).lower()
            i += 1 + len(name)
            if name in ('before', 'after', 'first-line', 'first-letter'):
                c += 1
                continue
            if i < len(s) and s[i] == '(':
                end = match_paren(s, i)
                inner = s[i + 1:end]
                i = end + 1
                if name == 'where':
                    continue
                if name in ('is', 'not', 'has', 'matches'):
                    best = max((specificity(x) for x in split_top(inner)), default=(0, 0, 0))
                    a, b, c = a + best[0], b + best[1], c + best[2]
                    continue
                if name in ('nth-child', 'nth-last-child') and ' of ' in inner:
                    best = max((specificity(x) for x in split_top(inner.split(' of ', 1)[1])), default=(0, 0, 0))
                    a, b, c = a + best[0], b + best[1] + 1, c + best[2]
                    continue
                b += 1
                continue
            b += 1
            continue
        if ch.isalpha() or ch == '*':
            if ch != '*':
                c += 1
            while i < len(s) and (s[i].isalnum() or s[i] in '-_*'):
                i += 1
            continue
        i += 1
    return (a, b, c)


def match_paren(s, i):
    depth = 0
    for j in range(i, len(s)):
        if s[j] == '(':
            depth += 1
        elif s[j] == ')':
            depth -= 1
            if depth == 0:
                return j
    raise ValueError('unbalanced: ' + s)


def pad(arg, target):
    have = specificity(arg)
    need = (target[0] - have[0], target[1] - have[1], target[2] - have[2])
    extra = ':not(#sgyr-s)' * max(0, need[0]) + ':not(.sgyr-s)' * max(0, need[1]) + ':not(sgyr-s)' * max(0, need[2])
    if not extra:
        return arg
    # Padding goes on the argument's own subject (its last compound).
    parts = compounds(arg)
    last_comb, last = parts[-1]
    m = re.search(r'(::?(?:before|after|first-line|first-letter|placeholder|selection|marker|backdrop|-webkit-[a-z-]+)(?:\([^)]*\))?)$', last)
    if m and last.endswith(m.group(1)) and m.group(1).startswith('::'):
        last = last[:m.start(1)] + extra + m.group(1)
    else:
        last = last + extra
    prefix = arg.strip()[: len(arg.strip()) - len(parts[-1][1])]
    return prefix + last


def expand_selector(sel):
    """Return a list of selectors equivalent to `sel` (one if nothing to do)."""
    parts = compounds(sel)
    if not parts:
        return [sel]
    comb, last = parts[-1]
    if not last.startswith(':is('):
        return [sel]
    end = match_paren(last, 3)
    args = [x.strip() for x in split_top(last[4:end])]
    if len(args) < 2:
        return [sel]
    suffix = last[end + 1:]
    head = sel.strip()[: len(sel.strip()) - len(last)]
    target = max(specificity(a) for a in args)
    out = []
    for arg in args:
        a = pad(arg, target)
        if suffix:
            # attach the suffix to the argument's subject
            if '::' in suffix and re.search(r'::[a-z-]+(\([^)]*\))?$', a):
                pass
            a = a + suffix
        out.append(head + a)
    return out


def transform(css):
    def repl(m):
        sel = m.group(1)
        stripped = sel.strip()
        if not stripped or stripped.startswith('@') or re.fullmatch(r'(from|to|\d+%)(\s*,\s*(from|to|\d+%))*', stripped):
            return m.group(0)
        lead = sel[: len(sel) - len(sel.lstrip())]
        items = []
        changed = False
        for part in split_top(stripped):
            exp = expand_selector(part)
            if len(exp) > 1 or exp[0] != part:
                changed = True
            items.extend(x.strip() for x in exp)
        if not changed:
            return m.group(0)
        indent = re.match(r'[ \t]*', lead.split('\n')[-1]).group(0)
        return lead + (',\n' + indent).join(items) + ' {'
    # Comments are kept: only selector text before "{" is rewritten.
    out, pos = [], 0
    for m in re.finditer(r'/\*[\s\S]*?\*/', css):
        out.append(re.sub(r'([^{};]+)\{', repl, css[pos:m.start()]))
        out.append(m.group(0))
        pos = m.end()
    out.append(re.sub(r'([^{};]+)\{', repl, css[pos:]))
    return ''.join(out)


def main(argv):
    out_dir = None
    if argv and argv[0] == '--out':
        out_dir = pathlib.Path(argv[1])
        argv = argv[2:]
    for name in argv:
        p = pathlib.Path(name)
        css = p.read_text()
        new = transform(css)
        if out_dir:
            dest = out_dir / p
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(new)
        elif new != css:
            p.write_text(new)
            print('rewrote', name)


if __name__ == '__main__':
    main(sys.argv[1:])
