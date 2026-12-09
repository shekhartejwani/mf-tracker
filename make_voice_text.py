# Builds voice-text.js: what FundVaani says aloud (guide pages and "explain this screen"), in English, Hindi and Gujarati.
# The words come from guide_text.py, so the spoken and printed guides always match.
# Run after changing guide_text.py:  python3 make_voice_text.py
import json, re
from guide_text import LANGS, ORDER

def clean(s):
    s = s.replace('{URL}', 'FundVaani').replace('<br>', ' ').replace('&amp;', '&')
    s = re.sub(r'<[^>]+>', '', s)
    s = re.sub(r'[“”"★⋮⊕⇪→▾📘👋💡✓]', '', s).replace('−', 'minus').replace(' / ', ' or ')
    s = re.sub(r'\(\s*\)', '', s)
    return re.sub(r'\s+', ' ', s).strip()

def end(s):
    s = clean(s)
    return s if not s or s[-1] in '.!?।' else s + '.'

def page(T, k):
    c = T[k]
    parts = [end(c['title']), end(c['sub'])]
    if 'tiles' in c: parts += [end(f'{h}: {t}') for h, t in c['tiles']]
    if 'and' in c: parts += ['Android:'] + [end(x) for x in c['and']] + ['iPhone:'] + [end(x) for x in c['ios']] + [end(c['icon'])]
    parts += [end(x) for x in c.get('steps', [])]
    if c.get('tip'): parts.append(end(c['tip']))
    return ' '.join(p for p in parts if p)

SCREENS = {  # app screen -> guide pages that explain it
    'home': ['p4', 'psc'], 'news': ['pnw'], 'performance': ['p6', 'm78'], 'plan': ['p9', 'm1011', 'pg1', 'pg2'], 'ipo': ['pip'], 'bonds': ['pbd'],
    'baskets': ['m1011'], 'calc': ['mcalc', 'p14'], 'watch': ['mtrack'], 'portfolio': ['mtrack'],
    'stocks': ['p18', 'psc'], 'global': ['p18'], 'commodities': ['p18'],
}

out = {}
for lang, T in LANGS.items():
    E = T['end']
    pages = [' '.join([end(T['hi_t'].capitalize() if T['hi_t'].isupper() else T['hi_t']), end(T['hi_b']), end(T['cover_p'])])]
    pages += [page(T, k) for k in ORDER]
    pages.append(' '.join([end(E['h1a']), end(E['h1b']), end(E['install'])] + [end(b) for b in E['bullets']]))
    out[lang] = {'pages': pages, 'screens': {v: ' '.join(page(T, k) for k in ks) for v, ks in SCREENS.items()}}

with open('voice-text.js', 'w', encoding='utf-8') as f:
    f.write('// What FundVaani says aloud. Made by make_voice_text.py from guide_text.py; edit those, not this file.\n')
    f.write('window.MF_VOICE = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('voice-text.js', sum(len(p) for L in out.values() for p in L['pages']), 'chars')
