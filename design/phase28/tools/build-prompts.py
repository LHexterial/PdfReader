#!/usr/bin/env python3
"""Phase 28 · builds prompts.md from delegation.md: the general prompt with each work order's number, title and
branch filled in, followed by that work order's extra notes, and the command that creates its worktree.

    python3 design/phase28/tools/build-prompts.py
"""
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent
s = (root / 'delegation.md').read_text()
template = re.search(r"## The prompt.*?```text\n(.*?)```", s, re.S).group(1)
branches = s[s.index('## Branches'):s.index('## The prompt')]
rows = re.findall(r"^\| (\d+) \| ([^|]+?) \| `([^`]+)`(?: itself)? \| ([^|]+?) \|$", branches, re.M)
section = s[s.index('## Extra notes per work order'):s.index("## When it's done")]
notes = {m.group(1): ' '.join(line.strip() for line in m.group(2).strip().splitlines())
         for m in re.finditer(r"^- \*\*WP(\d+)\.\*\* (.*?)(?=^- \*\*WP|\Z)", section, re.S | re.M)}
order = re.findall(r"^\| (\d) \| ([^|]+) \|", s[s.index('## Order'):s.index('## Branches')], re.M)
wave = {n: int(w) for w, wps in order for n in re.findall(r"WP(\d+)", wps)}
if len(rows) != 14 or len(notes) != 14 or len(wave) != 14:
    raise SystemExit(f'expected 14 work orders, found {len(rows)} branches, {len(notes)} notes, {len(wave)} in Order')

out = [
    '# Phase 28 · Agent prompts, ready to paste', '',
    'Generated from [`delegation.md`](delegation.md) by `tools/build-prompts.py`: the general prompt with each work',
    "order's number, title and branch filled in, followed by its extra notes. If you edit `delegation.md`, run",
    '`python3 design/phase28/tools/build-prompts.py` again rather than editing this page by hand.', '',
    "**Before each prompt:** create the agent's worktree with the command above its block. WP13 has no worktree: it",
    'runs on `phase28-craft` itself, in `../lexipdf-phase28-craft`, after everything else has merged. The order and the merge rules are in',
    '[`delegation.md`](delegation.md) (*Order*). Paste the whole `text` block as the agent\'s first message.', '',
]
for n, title, branch, size in rows:
    title = title.strip()
    out += [f'## WP{n} · {title} (wave {wave[n]}, size {size.split(" (")[0]})', '']
    prompt = template.replace('<n>', n).replace('<title>', title)
    if branch == 'phase28-craft':
        prompt = prompt.replace(
            'Work on branch <branch>, cut from phase28-craft, in your own worktree.',
            'Work on phase28-craft itself, in its worktree ../lexipdf-phase28-craft, after every other work order has merged.')
    else:
        out += ['```bash', f'git worktree add ../lexipdf-p28-{branch.split("/")[1]} -b {branch} phase28-craft', '```', '']
        prompt = prompt.replace('<branch>', branch)
    if '<' in re.sub(r'<(?:state|theme|locale)>', '', prompt.replace('<n>', '')) and '<branch>' in prompt:
        raise SystemExit(f'WP{n}: unfilled placeholder')
    out += ['```text', prompt.rstrip('\n'), '', f'Extra notes for WP{n}: {notes[n]}', '```', '']
(root / 'prompts.md').write_text('\n'.join(out))
print(f'wrote design/phase28/prompts.md ({len(rows)} prompts)')
