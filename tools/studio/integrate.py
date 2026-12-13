#!/usr/bin/env python3
"""Head Director integration check for one worker's worktree.

usage:  python3 tools/studio/integrate.py W11 /path/to/worktree [--commit "message"]

* lists every changed/new/deleted file in the worktree (git status, untracked included)
* checks each path against the worker's ownership (docs/STUDIO_PLAN.md §1)
* for index.html, checks that a non-W5 worker only changed lines inside its own [Wn ...] block
* --commit: commits the worker's OWNED changes on the worktree branch (violations are left
  uncommitted and listed) so the Director can `git merge` the branch into the main branch.
"""
import fnmatch, os, re, subprocess, sys

COMMON = ['docs/studio/reports/{id}.md', 'docs/studio/shots/{id}/*', 'tools/qa/scenarios/{low}-*.json']
OWN = {
    'W01': ['game/www/js/gameplay/physics.js', 'game/www/js/gameplay/tricks.js', 'game/www/js/gameplay/respawn.js', 'docs/studio/CONTROLS.md'],
    'W02': ['game/www/js/world/*', 'game/www/assets/world/*'],
    'W03': ['game/www/js/models/*', 'game/www/assets/models/*', 'game/www/img/shop-*.png'],
    'W04': ['game/www/js/core/render.js', 'game/www/js/core/loop.js', 'game/www/js/gameplay/camera.js', 'game/www/js/lib/three-extras/*'],
    'W05': ['game/www/index.html', 'game/www/css/*', 'game/www/js/ui/*', 'game/www/js/gameplay/input.js', 'game/www/img/*', 'game/www/assets/ui/*', 'game/www/assets/fonts/*'],
    'W06': ['game/www/js/modes/*', 'game/www/css/modes.css'],
    'W07': ['game/www/js/progression/*'],
    'W08': ['game/www/js/audio/*', 'game/www/js/fx/*', 'game/www/assets/audio/*'],
    'W09': ['game/www/js/assets/materials.js', 'game/www/js/art/*', 'game/www/assets/textures/*', 'docs/art/*'],
    'W10': ['game/www/js/assets/gltf-lite.js', 'game/www/js/assets/props-lib.js', 'game/www/js/props/*', 'game/www/models/*.glb', 'tools/models/*', 'docs/models/*'],
    'W11': ['game/www/js/anim/*', 'docs/anim/*'],
}
BLOCKS = {'W01': ['W1 gameplay'], 'W02': ['W2 world'], 'W03': ['W3 models'], 'W04': ['W4 render', 'W4 camera'],
          'W06': ['W6 modes'], 'W07': ['W7 progression'], 'W08': ['W8 audio+fx'], 'W09': ['W9 materials', 'W9 lookdev'],
          'W10': ['W10 assets+props'], 'W11': ['W11 anim']}


def git(wt, *a):
    return subprocess.run(['git', '-C', wt] + list(a), capture_output=True, text=True, check=True).stdout


def owned(wid, path):
    pats = OWN[wid] + [p.format(id=wid, low=wid.lower()) for p in COMMON]
    if wid == 'W05' and path == 'game/www/index.html':
        return True
    return any(fnmatch.fnmatch(path, p) or fnmatch.fnmatch(path, p.replace('/*', '/**/*')) for p in pats)


def index_ok(wid, wt):
    """non-W5 workers: every changed line of index.html must be inside the worker's own blocks."""
    base = git(wt, 'show', 'HEAD:game/www/index.html').splitlines()
    diff = git(wt, 'diff', '-U0', 'HEAD', '--', 'game/www/index.html')
    ranges = []  # inclusive line ranges (old file) allowed to change
    for name in BLOCKS.get(wid, []):
        b = [i for i, l in enumerate(base, 1) if l.strip() == '<!-- [%s] -->' % name]
        e = [i for i, l in enumerate(base, 1) if l.strip() == '<!-- [/%s] -->' % name]
        if b and e:
            ranges.append((b[0] + 1, e[0]))  # insertions right before the end marker are inside
    bad = []
    for m in re.finditer(r'^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@', diff, re.M):
        start, n = int(m.group(1)), int(m.group(2) or 1)
        lo, hi = (start + 1, start + 1) if n == 0 else (start, start + n - 1)  # n==0: pure insertion after line `start`
        if not any(a <= lo and hi <= b for a, b in ranges):
            bad.append('index.html hunk at old line %d (+%d) is outside %s' % (start, n, BLOCKS.get(wid)))
    return bad


def main():
    wid, wt = sys.argv[1].upper(), os.path.abspath(sys.argv[2])
    if wid not in OWN:
        sys.exit('unknown worker ' + wid)
    st = git(wt, 'status', '--porcelain', '--untracked-files=all')
    files, viol = [], []
    for line in st.splitlines():
        code, path = line[:2], line[3:]
        if ' -> ' in path:
            path = path.split(' -> ')[1]
        path = path.strip('"')
        files.append((code, path))
        if path == 'game/www/index.html' and wid != 'W05':
            viol += index_ok(wid, wt)
        elif not owned(wid, path):
            viol.append('not owned: %s %s' % (code.strip(), path))
    print('%s  %d changed files' % (wid, len(files)))
    for code, p in files:
        print('  %-2s %s' % (code.strip(), p))
    print('VIOLATIONS: %d' % len(viol))
    for v in viol:
        print('  !! ' + v)
    if '--commit' in sys.argv:
        msg = sys.argv[sys.argv.index('--commit') + 1]
        ok = [p for c, p in files if (p == 'game/www/index.html' and (wid == 'W05' or not index_ok(wid, wt))) or (p != 'game/www/index.html' and owned(wid, p))]
        if ok:
            subprocess.run(['git', '-C', wt, 'add', '-A', '--'] + ok, check=True)
            subprocess.run(['git', '-C', wt, '-c', 'user.name=E-Scooter Park Studio', '-c', 'user.email=studio@escooterpark.local',
                            'commit', '-q', '-m', msg + TRAILER], check=True)
            print('committed %d owned files on %s' % (len(ok), git(wt, 'rev-parse', '--abbrev-ref', 'HEAD').strip()))


TRAILER = ('\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n'
           'Claude-Session: https://claude.ai/code/session_01YWrYfn5czVjjhRzat6okoo')


if __name__ == '__main__':
    main()
