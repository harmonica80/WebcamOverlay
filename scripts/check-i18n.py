# Lists Chinese interface text in src/ that has no entry in src/i18n-strings.js.
# Run after changing any text in the pages or scripts:  python3 scripts/check-i18n.py
# Each new key needs [English, Simplified Chinese, Japanese, Korean]; text that is built
# from parts ("播放中：" + names) also needs a key with {0} for the whole sentence.
import re, glob, json, sys
from html.parser import HTMLParser
CJK = re.compile(r'[\u3400-\u9fff]')
keys = {}  # key -> set(files)
def add(k, f):
    k = k.strip()
    if not k or not CJK.search(k): return
    k = re.sub(r'[ \t\r\n]+', ' ', k) if '\n' not in k else k
    keys.setdefault(k, set()).add(f)

class P(HTMLParser):
    def __init__(s, f): super().__init__(); s.f = f; s.skip = 0
    def handle_starttag(s, tag, attrs):
        if tag in ('script', 'style'): s.skip += 1
        for a, v in attrs:
            if a in ('title', 'aria-label', 'placeholder', 'alt') and v: add(v, s.f)
    def handle_endtag(s, tag):
        if tag in ('script', 'style'): s.skip -= 1
    def handle_data(s, d):
        if not s.skip: add(d, s.f)

def html_text(src, f):
    p = P(f); p.feed(src); p.close()

LIT = re.compile(r"'((?:\\.|[^'\\\n])*)'|\"((?:\\.|[^\"\\\n])*)\"|`((?:\\.|\$\{(?:[^{}]|\{[^{}]*\})*\}|[^`\\])*)`", re.S)
def unescape(s): return s.replace("\\'", "'").replace('\\"', '"').replace('\\n', '\n').replace('\\\\', '\\')

def tmpl_to_pattern(s):
    # replace ${...} (balanced roughly) with {n}
    out, n, i = '', 0, 0
    while i < len(s):
        if s.startswith('${', i):
            depth, j = 1, i + 2
            while j < len(s) and depth:
                if s[j] == '{': depth += 1
                elif s[j] == '}': depth -= 1
                j += 1
            inner = s[i+2:j-1]
            # nested literals inside expression
            for m in LIT.finditer(inner): handle_lit(m, CUR[0])
            out += '{%d}' % n; n += 1; i = j
        else:
            out += s[i]; i += 1
    return out
CUR = ['']
def handle_lit(m, f):
    s = m.group(1) if m.group(1) is not None else (m.group(2) if m.group(2) is not None else m.group(3))
    if s is None or not CJK.search(s): return
    if m.group(3) is not None: s = tmpl_to_pattern(s)
    s = unescape(s)
    if '<' in s and '>' in s: html_text(s, f)
    else: add(s, f)

import os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src')
files = [f for f in glob.glob(ROOT + '/*.js') + glob.glob(ROOT + '/*.html') if not f.endswith(('i18n-strings.js', 'i18n.js'))]
for f in sorted(files):
    src = open(f, encoding='utf-8').read()
    name = f.split('/')[-1]
    if f.endswith('.html'):
        html_text(re.sub(r'<script[\s\S]*?</script>', '', src), name)
        for sc in re.findall(r'<script>([\s\S]*?)</script>', src):
            CUR[0] = name
            for m in LIT.finditer(sc): handle_lit(m, name)
    else:
        # strip comments
        code = re.sub(r'(?m)^\s*//.*$', '', src)
        code = re.sub(r'/\*[\s\S]*?\*/', '', code)
        CUR[0] = name
        for m in LIT.finditer(code): handle_lit(m, name)
import subprocess
listed = subprocess.run(['node', '-e', 'process.stdout.write(JSON.stringify(Object.keys(require(process.argv[1]))))', os.path.join(ROOT, 'i18n-strings.js')], capture_output=True, text=True, check=True).stdout
known = set(json.loads(listed))
NATIVE = {'简体中文', '日本語'}
missing = [k for k in keys if k not in known and k not in NATIVE]
for k in missing: print('missing:', repr(k), sorted(keys[k]))
print(f'{len(keys)} interface strings, {len(missing)} without a translation in src/i18n-strings.js')
sys.exit(1 if missing else 0)
