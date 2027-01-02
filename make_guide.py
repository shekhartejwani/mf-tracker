#!/usr/bin/env python3
# Makes the illustrated user guide ("Financial planning made simple", with FundVaani the guide) from the built site:
# takes phone-size screenshots of the site served at BASE, lays out the branded pages (guide_text.ORDER), and writes
#   OUT/guide.pdf, OUT/p01.jpg ... OUT/pNN.jpg (page images for the in-site guide) and OUT/index.json.
# Usage: python3 make_guide.py http://localhost:8000/ _site/guide     (needs: pip install playwright pillow)
import asyncio, json, sys, pathlib, tempfile, glob, os
from playwright.async_api import async_playwright
from PIL import Image

BASE, OUTDIR = sys.argv[1], pathlib.Path(sys.argv[2])
G = pathlib.Path(tempfile.mkdtemp())
(G / 'shots').mkdir(); (G / 'img').mkdir(); OUTDIR.mkdir(parents=True, exist_ok=True)
URL = os.environ.get('SITE_URL', 'https://fundvaani.in/').split('://')[-1].rstrip('/')
FUNDPAGE = next((p.name for p in (pathlib.Path(sys.argv[3]) if len(sys.argv) > 3 else pathlib.Path('_site')).glob('f/parag-parikh-flexi-cap-fund-direct-*.html')), 'parag-parikh-flexi-cap-fund-direct-122639.html')

# ---------------- screenshots ----------------
async def waitfor(pg, fn, n=80):
    for _ in range(n):
        try:
            if await pg.evaluate(fn): return True
        except Exception: pass
        await pg.wait_for_timeout(250)
    return False
async def shot(pg, name, top=0, h=None, sel=None):
    await pg.wait_for_timeout(600)
    if sel:
        el = await pg.query_selector(sel); await el.scroll_into_view_if_needed(); await pg.wait_for_timeout(300)
        await el.screenshot(path=OUT+name+'.png'); return
    await pg.evaluate(f'window.scrollTo(0,{top})'); await pg.wait_for_timeout(500)
    await pg.screenshot(path=OUT+name+'.png', clip={'x':0,'y':0,'width':390,'height':h or 844})
async def take_shots(URL, OUT):
    globals()['OUT'] = OUT
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True, bypass_csp=True)
        # The floating Mitra is the guide's own invitation: keep him out of the screenshots.
        await ctx.add_init_script("document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='.fmitra{display:none!important}';document.head.appendChild(s)})")
        pg=await ctx.new_page()
        await pg.goto(URL+'#home'); await waitfor(pg,'() => window.MF && document.querySelector("#hIdx") && document.querySelector("#hIdx").children.length>0')
        codes = await pg.evaluate('''(() => { const f=window.MF.funds.filter(x=>x.plan==='Direct'&&x.opt==='Growth'&&x.aum>20000);
          if (!f.length) f.push(...window.MF.funds.filter(x=>x.plan==='Direct'&&x.opt==='Growth')); // fund sizes missing: still make the guide
          const pick=re=>f.filter(x=>re.test(x.sub)).sort((a,b)=>(b.aum||0)-(a.aum||0))[0]?.code; return {flexi:pick(/Flexi/), large:pick(/Large Cap/), mid:pick(/Mid Cap/), small:pick(/Small Cap/), idx:pick(/Index/)}; })()''')
        print(codes)
        await pg.evaluate('''c => { localStorage.setItem('mft:watch', JSON.stringify([{t:'f',id:c.flexi},{t:'f',id:c.mid},{t:'f',id:c.small}]));
          localStorage.setItem('mft:portfolio', JSON.stringify([{id:'a1',t:'f',code:c.flexi,date:'2022-04-05',units:420.5,amount:25000,lots:[['2022-04-05',10000],['2023-04-05',15000]]},{id:'a2',t:'f',code:c.large,date:'2021-06-10',units:350,amount:20000},{id:'a3',t:'f',code:c.mid,date:'2023-01-10',units:900,amount:30000}])); }''', codes)
        await pg.reload(); await waitfor(pg,'() => window.MF && document.querySelector("#hIdx").children.length>0'); await pg.wait_for_timeout(2500)
        await shot(pg,'01_home')
        try: await shot(pg,'34_hsec', sel='#hSec')
        except Exception as e: print('hsec', e)
        await shot(pg,'02_movers', sel='#mvList')
        await shot(pg,'03_why', sel='#sumHome')
        # funds list
        await pg.goto(URL+'#performance'); await waitfor(pg,'() => document.querySelectorAll("#tbody tr").length>5'); await shot(pg,'04_funds')
        await shot(pg,'05_presets', sel='#presets')
        # fund dialog
        await pg.evaluate(f'window.MF.openFund({codes["flexi"]})'); await waitfor(pg,'() => document.getElementById("dlg").open && document.querySelector("#dSvg path")'); await pg.wait_for_timeout(2000)
        await pg.screenshot(path=OUT+'06_fund.png')
        await shot(pg,'07_facts', sel='#dFacts')
        await pg.click('#dClose'); await pg.wait_for_timeout(300)
        # plan
        await pg.goto(URL+'#plan'); await waitfor(pg,'() => !!document.querySelector("#pMix .slot")'); await pg.wait_for_timeout(1000)
        await shot(pg,'10_plan_form', sel='#planForm')
        await shot(pg,'11_plan_result', sel='#pResult')
        await shot(pg,'12_mix', sel='#pEdit')
        await pg.click('#pEdit .madd summary'); await pg.wait_for_timeout(300); await shot(pg,'13_mix_add', sel='#pEdit')
        await pg.click('#pEdit .madd summary')
        await shot(pg,'14_slot', sel='#pMix .slot')
        # calculators
        await pg.goto(URL+'#calc?sip'); await waitfor(pg,'() => !!document.querySelector("#calcResult")'); await pg.wait_for_timeout(800); await shot(pg,'15_calc_sip')
        await pg.click('#cTabs [data-k="dvr"]'); await pg.wait_for_timeout(600); await shot(pg,'16_dvr', sel='#calcResult'); 
        await pg.evaluate('document.getElementById("calcFig").scrollIntoView()'); await pg.wait_for_timeout(300)
        await (await pg.query_selector('#calcFig')).screenshot(path=OUT+'16b_dvr_chart.png')
        await pg.click('#cTabs [data-k="tax"]'); await pg.wait_for_timeout(600); await shot(pg,'17_tax_form', sel='#calcForm'); await shot(pg,'17b_tax_res', sel='#calcResult')
        await (await pg.query_selector('#calcNote')).screenshot(path=OUT+'17c_tax_note.png')
        # watch / portfolio
        await pg.goto(URL+'#watch'); await pg.wait_for_timeout(2500); await shot(pg,'18_watch')
        await pg.goto(URL+'#portfolio'); await pg.wait_for_timeout(2500); await shot(pg,'19_port_stats', sel='#pStats'); await shot(pg,'20_cas', sel='#casBox'); await shot(pg,'21_port_list', sel='#pList'); await shot(pg,'21b_padd', sel='#pAdd')
        # stocks world news commodities
        await pg.goto(URL+'#stocks'); await pg.wait_for_timeout(3500); await shot(pg,'22_stocks')
        try: await shot(pg,'35_ssec', sel='#sSectors')
        except Exception as e: print('ssec', e)
        await pg.goto(URL+'#global'); await pg.wait_for_timeout(3000); await shot(pg,'23_world')
        await pg.goto(URL+'#commodities'); await pg.wait_for_timeout(3000); await shot(pg,'24_comm')
        await pg.goto(URL+'#news'); await pg.wait_for_timeout(3500); await shot(pg,'25_news')
        # plan: global tab
        await pg.goto(URL+'#plan'); await waitfor(pg,'() => !!document.querySelector("#pMix .slot")')
        await pg.evaluate("document.getElementById('pGShare').value=15; document.getElementById('pGShare').dispatchEvent(new Event('input',{bubbles:true}))")
        await pg.click('#pTabs [data-pt="gl"]'); await waitfor(pg,'() => !!document.querySelector(".gmine")'); await pg.wait_for_timeout(1500)
        await shot(pg,'28_gl_mine', sel='.gmine'); await shot(pg,'29_gl_fx', sel='.gfx')
        await pg.evaluate("document.querySelector('.gh2').scrollIntoView()"); await pg.evaluate('window.scrollBy(0,-60)'); await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT+'30_gl_market.png')
        # IPOs and bonds
        await pg.goto(URL+'#ipo'); await waitfor(pg,'() => document.querySelectorAll("#ipPipe *").length>3'); await pg.wait_for_timeout(1500); await shot(pg,'31_ipo')
        try: await shot(pg,'37_ipsec', sel='#ipSectors')
        except Exception as e: print('ipsec', e)
        await pg.click('#ipJump [data-m="us"]'); await pg.wait_for_timeout(800)
        r = await pg.query_selector('#ipgList .iprow') or await pg.query_selector('#ipgUp .iprow')
        if r: await r.click(); await pg.wait_for_timeout(800); await shot(pg,'32_ipo_det', sel='.ipgd')
        await pg.goto(URL+'#bonds'); await pg.wait_for_timeout(3500); await shot(pg,'33_bonds')
        # search
        await pg.goto(URL+'#home'); await pg.wait_for_timeout(2500); await pg.fill('#gq','parag'); await pg.wait_for_timeout(800); await shot(pg,'26_search',h=600)
        await pg.goto(URL+'#performance'); await waitfor(pg,'() => document.querySelectorAll("#tbody tr").length>5')
        await pg.evaluate(f'window.MF.openFund({codes["flexi"]})'); await waitfor(pg,'() => document.getElementById("dlg").open'); await pg.wait_for_timeout(800)
        # compare: add 3
        await pg.click('#dCmp'); await pg.click('#dClose')
        for k in ['large','mid']:
            await pg.evaluate(f'window.MF.openFund({codes[k]})'); await waitfor(pg,'() => document.getElementById("dlg").open'); await pg.wait_for_timeout(800)
            await pg.click('#dCmp'); await pg.click('#dClose')
        await pg.wait_for_timeout(500)
        btn = await pg.query_selector('#cmpBar button.cgo, #cmpBar [data-go], #cmpBar button')
        print('cmpbar', await pg.inner_text('#cmpBar'))
        await shot(pg,'08_cmpbar', sel='#cmpBar')
        bs = await pg.query_selector_all('#cmpBar button')
        for x in bs:
            t=(await x.inner_text()).lower()
            if 'compare' in t: await x.click(); break
        await waitfor(pg,'() => document.getElementById("cdlg").open'); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=OUT+'09_compare.png')
        await pg.keyboard.press('Escape')
        await pg.goto(URL+'f/'+FUNDPAGE); await pg.wait_for_timeout(1500); await pg.screenshot(path=OUT+'27_fundpage.png')
        await b.close()

# ---------------- page layout ----------------
# Builds the illustrated user guide for India MF Tracker as 1080x1350 pages (HTML), rendered to PDF with Chromium.
NAVY, NAVY2, TEAL, TEAL2, SOFT = '#0b1f44', '#13305f', '#2dd4bf', '#0f9488', '#f3f6fb'

# ---------- Mitra, the guide (original character) ----------
def mitra(pose='wave', size=230):
    arm_r = {
        'wave': '<path d="M158 196 Q186 170 196 124" stroke="#2f6fd6" stroke-width="20" fill="none" stroke-linecap="round"/><path d="M187 104 l-4 -14 M194 102 l-1 -16 M201 102 l1 -16 M208 104 l4 -13" stroke="#f2c29b" stroke-width="6.5" stroke-linecap="round"/><path d="M186 117 l-11 -9" stroke="#f2c29b" stroke-width="7" stroke-linecap="round"/><rect x="183" y="101" width="28" height="25" rx="10" fill="#f2c29b"/>',
        'point': '<path d="M158 200 Q186 196 202 184" stroke="#2f6fd6" stroke-width="20" fill="none" stroke-linecap="round"/><path d="M209 175 l15 -5" stroke="#f2c29b" stroke-width="6.5" stroke-linecap="round"/><path d="M201 172 l3 -9" stroke="#f2c29b" stroke-width="6.5" stroke-linecap="round"/><rect x="194" y="170" width="22" height="23" rx="9" fill="#f2c29b"/><circle cx="215.5" cy="181" r="4" fill="#f2c29b"/><circle cx="215.5" cy="186.5" r="4" fill="#f2c29b"/><circle cx="214.5" cy="191.5" r="3.8" fill="#f2c29b"/><path d="M207 183.8 h10 M207 189.2 h9" stroke="#d99b74" stroke-width="1.4" stroke-linecap="round"/>',
        'thumb': '<path d="M158 200 Q190 190 192 160" stroke="#2f6fd6" stroke-width="20" fill="none" stroke-linecap="round"/><rect x="186" y="118" width="10" height="28" rx="5" fill="#f2c29b"/><rect x="180" y="140" width="27" height="25" rx="8" fill="#f2c29b"/><path d="M184 146.5 h21 M184 152.5 h21 M184 158.5 h21" stroke="#d99b74" stroke-width="1.6" stroke-linecap="round"/>',
    }[pose]
    return f'''<svg width="{size}" height="{size*1.18:.0f}" viewBox="0 0 230 272" xmlns="http://www.w3.org/2000/svg" aria-label="FundVaani, your guide">
  <ellipse cx="112" cy="262" rx="78" ry="9" fill="#0b1f44" opacity=".12"/>
  <path d="M46 258 Q46 178 112 172 Q178 178 178 258 Z" fill="#2f6fd6"/>
  <path d="M92 175 L112 200 L132 175" fill="none" stroke="{TEAL}" stroke-width="7" stroke-linejoin="round"/>
  <rect x="99" y="150" width="26" height="28" rx="9" fill="#e3a982"/>
  <g transform="translate(14 196) rotate(-10)"><rect x="0" y="0" width="58" height="72" rx="8" fill="#fff" stroke="#0b1f44" stroke-width="4"/>
    <path d="M10 54 L22 40 L32 46 L48 22" fill="none" stroke="{TEAL2}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="48" cy="22" r="4" fill="{TEAL2}"/></g>
  <path d="M66 200 Q52 214 50 232" stroke="#2f6fd6" stroke-width="20" fill="none" stroke-linecap="round"/><circle cx="52" cy="236" r="12" fill="#f2c29b"/><path d="M51 231 h8 M50 236 h10 M51 241 h8" stroke="#d99b74" stroke-width="1.3" stroke-linecap="round"/>
  {arm_r}
  <circle cx="58" cy="112" r="10" fill="#e3a982"/><circle cx="166" cy="112" r="10" fill="#e3a982"/>
  <circle cx="112" cy="106" r="54" fill="#f2c29b"/>
  <path d="M56 104 Q54 46 112 44 Q170 46 168 102 Q158 76 134 70 Q112 86 80 84 Q64 88 56 104Z" fill="#2b2140"/>
  <path d="M120 46 Q140 30 150 44" fill="#2b2140"/>
  <circle cx="91" cy="112" r="15" fill="#e8f7f5" stroke="#0b1f44" stroke-width="4"/><circle cx="133" cy="112" r="15" fill="#e8f7f5" stroke="#0b1f44" stroke-width="4"/>
  <path d="M106 112 h12 M76 109 l-16 -4 M148 109 l16 -4" stroke="#0b1f44" stroke-width="4" stroke-linecap="round"/>
  <circle cx="92" cy="114" r="5" fill="#0b1f44"/><circle cx="134" cy="114" r="5" fill="#0b1f44"/><circle cx="94" cy="112" r="1.6" fill="#fff"/><circle cx="136" cy="112" r="1.6" fill="#fff"/>
  <circle cx="76" cy="134" r="7" fill="#f59e8b" opacity=".55"/><circle cx="148" cy="134" r="7" fill="#f59e8b" opacity=".55"/>
  <path d="M96 134 Q112 150 128 134" fill="none" stroke="#0b1f44" stroke-width="4.5" stroke-linecap="round"/>
</svg>'''

LOGO = f'<svg width="54" height="54" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="{NAVY2}"/><path d="M7 21l6-6 4 4 8-9" fill="none" stroke="{TEAL}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>'

CSS = f'''
@page {{ size: 1080px 1350px; margin: 0 }}
* {{ box-sizing: border-box; margin: 0; padding: 0 }}
body {{ font-family: Inter, 'Noto Sans Devanagari', 'Noto Sans Gujarati', 'Segoe UI', Arial, sans-serif; color: {NAVY}; -webkit-print-color-adjust: exact; print-color-adjust: exact }}
.pg {{ width: 1080px; height: 1350px; position: relative; overflow: hidden; background: {SOFT}; page-break-after: always; display: flex; flex-direction: column }}
.hd {{ background: {NAVY}; color: #fff; padding: 40px 56px 34px; position: relative }}
.hd .brand {{ display: flex; align-items: center; gap: 14px; font-weight: 800; font-size: 26px; color: #cfe0ff }}
.hd .brand svg {{ width: 40px; height: 40px }}
.chip {{ position: absolute; right: 56px; top: 44px; background: {TEAL}; color: {NAVY}; font-weight: 800; font-size: 22px; padding: 8px 18px; border-radius: 30px }}
.hd h1 {{ font-size: 58px; line-height: 1.08; margin-top: 22px; letter-spacing: -.5px }}
.hd p {{ font-size: 27px; color: {TEAL}; margin-top: 10px; font-weight: 600 }}
.bd {{ flex: 1; padding: 36px 56px 0; display: flex; gap: 40px; position: relative; overflow: hidden }}
.bd.g {{ padding-bottom: 250px }}
.phone {{ background: #0b1f44; border-radius: 44px; padding: 14px; box-shadow: 0 18px 40px rgba(11,31,68,.25); flex: none; align-self: flex-start }}
.phone .scr {{ border-radius: 32px; overflow: hidden; background: #fff }}
.phone img {{ display: block; width: 100% }}
.card {{ background: #fff; border-radius: 22px; box-shadow: 0 8px 24px rgba(11,31,68,.10); overflow: hidden; border: 1px solid #e3e9f2 }}
.card img {{ display: block; width: 100% }}
.bd > .card {{ align-self: flex-start }}
.steps {{ list-style: none; display: flex; flex-direction: column; gap: 22px; counter-reset: s }}
.steps li {{ display: flex; gap: 18px; font-size: 28px; line-height: 1.32; counter-increment: s }}
.steps li::before {{ content: counter(s); flex: none; width: 48px; height: 48px; border-radius: 50%; background: {TEAL2}; color: #fff; font-weight: 800; font-size: 25px; display: flex; align-items: center; justify-content: center; margin-top: -4px }}
.steps b {{ color: {NAVY} }}
.guide {{ position: absolute; left: 56px; right: 40px; bottom: 80px; display: flex; align-items: flex-end; justify-content: flex-end; gap: 0 }}
.bub {{ background: #fff; border: 3px solid {TEAL}; border-radius: 26px; padding: 18px 24px; font-size: 25px; line-height: 1.32; max-width: 720px; position: relative; margin-bottom: 70px; margin-right: 4px; box-shadow: 0 8px 20px rgba(11,31,68,.10) }}
.bub::after {{ content: ''; position: absolute; right: -16px; bottom: 40px; border: 14px solid transparent; border-left-color: {TEAL}; border-right: 0 }}
.bub .nm {{ display: block; font-weight: 800; color: {TEAL2}; font-size: 20px; letter-spacing: .06em; text-transform: uppercase; margin-bottom: 4px }}
.ft {{ height: 72px; background: {NAVY}; color: #cfe0ff; display: flex; align-items: center; justify-content: space-between; padding: 0 56px; font-size: 22px }}
.ft b {{ color: {TEAL} }}
.note {{ font-size: 21px; color: #5b6b86; line-height: 1.4 }}
.tag {{ display: inline-block; background: #e8f7f5; color: {TEAL2}; font-weight: 800; border-radius: 10px; padding: 3px 10px; font-size: 22px }}
.col {{ display: flex; flex-direction: column; gap: 24px; flex: 1; min-width: 0 }}
.grid2 {{ display: grid; grid-template-columns: 1fr 1fr; gap: 22px }}
.grid3 {{ display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px }}
.tile {{ background: #fff; border-radius: 22px; padding: 26px; border: 1px solid #e3e9f2; box-shadow: 0 6px 18px rgba(11,31,68,.07) }}
.tile h3 {{ font-size: 30px; margin: 10px 0 6px }} .tile p {{ font-size: 23px; color: #3b4a66; line-height: 1.38 }}
.ico {{ width: 64px; height: 64px; border-radius: 18px; background: {NAVY}; display: flex; align-items: center; justify-content: center; color: {TEAL}; font-size: 34px; font-weight: 900 }}
'''

def img(name): return (G / 'img' / f'{name}.jpg').as_uri()
def phone(name, w=400, h=None, top=0):
    st = f'height:{h}px;' if h else ''
    return f'<div class="phone" style="width:{w}px"><div class="scr" style="{st}"><img src="{img(name)}" style="margin-top:-{top}px"></div></div>'
def card(name, w=None, h=None, top=0):
    st = (f'width:{w}px;' if w else '') + (f'height:{h}px;' if h else '')
    return f'<div class="card" style="{st}"><img src="{img(name)}" style="margin-top:-{top}px"></div>'
def steps(items): return '<ol class="steps">' + ''.join(f'<li><span>{t}</span></li>' for t in items) + '</ol>'
def guide(text, pose='point', size=190): return f'<div class="guide"><div class="bub"><span class="nm">{T["says"]}</span>{text}</div>{mitra(pose, size)}</div>'

from guide_text import LANGS, ORDER
TOTAL = len(ORDER) + 2
T = LANGS['en']
def page(n, k, body, pose='point', chip=None):
    c = T[k]; tip = c.get('tip')
    chip = chip or T['step'].format(i=n - 3, n=TOTAL - 4)
    return f"""<section class="pg"><div class="hd"><div class="brand">{LOGO}FundVaani</div><span class="chip">{chip}</span>
<h1>{c['title']}</h1><p>{c['sub']}</p></div><div class="bd{' g' if tip else ''}">{body}</div>{guide(tip, pose) if tip else ''}
<div class="ft"><span>{T['fp_a']} <b>{T['fp_b']}</b></span><span><b>{URL}</b></span><span>{n}/{TOTAL}</span></div></section>"""

def build_html(lang='en'):
    global T
    T = LANGS[lang]
    u = lambda xs: [x.replace('{URL}', URL) for x in xs]
    st = lambda k: steps(T[k]['steps'])
    P = []
    # 1 cover
    P.append(f"""<section class="pg" style="background:{NAVY};color:#fff">
<div style="padding:80px 72px 0"><div style="display:flex;align-items:center;gap:20px;font-size:40px;font-weight:800">{LOGO.replace('width="54" height="54"','width="84" height="84"')}FundVaani</div>
<h1 style="font-size:{104 if lang == 'en' else 96}px;line-height:1.1;margin-top:70px;letter-spacing:-1px">{T['fp_a']}<br><span style="color:{TEAL}">{T['fp_b']}.</span></h1>
<p style="font-size:36px;color:#cfe0ff;margin-top:34px;line-height:1.4;max-width:820px">{T['cover_p']}</p>
<div style="display:flex;gap:14px;margin-top:40px;flex-wrap:wrap">{''.join(f'<span style="background:{NAVY2};border:2px solid {TEAL};color:{TEAL};border-radius:40px;padding:10px 24px;font-size:26px;font-weight:800">{t}</span>' for t in T['chips'])}</div></div>
<div style="position:absolute;left:72px;bottom:150px;background:#fff;color:{NAVY};border-radius:30px;padding:30px 36px;font-size:31px;line-height:1.45;max-width:600px;box-shadow:0 20px 40px rgba(0,0,0,.25)"><b style="color:{TEAL2};font-size:24px;letter-spacing:.06em">{T['hi_t']}</b><br>{T['hi_b']}</div>
<div style="position:absolute;right:60px;bottom:80px">{mitra('wave', 380)}</div>
<div style="position:absolute;left:0;right:0;bottom:0;height:76px;background:{TEAL};color:{NAVY};display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:800">{T['open']}: {URL}</div></section>""")
    # 2 what you get
    icons = ['₹', '✓', '◎', '%', '★', '⌂']
    P.append(page(2, 'p2', '<div class="col"><div class="grid3">' + ''.join(f'<div class="tile"><div class="ico">{i}</div><h3>{h}</h3><p>{t}</p></div>' for i, (h, t) in zip(icons, T['p2']['tiles']))
        + f'</div><p class="note" style="font-size:23px">{T["p2"]["note"]}</p></div>', 'thumb', chip=T['overview']))
    # 3 install
    def mock(lines):
        return '<div class="tile" style="padding:22px 26px">' + ''.join(f'<div style="display:flex;gap:14px;align-items:center;font-size:24px;margin:12px 0"><span style="flex:none;width:44px;height:44px;border-radius:12px;background:{SOFT};border:2px solid #d6deea;display:flex;align-items:center;justify-content:center;font-size:24px">{ic}</span><span>{t}</span></div>' for ic, t in lines) + '</div>'
    big = LOGO.replace('width="54" height="54"', 'width="96" height="96"')
    P.append(page(3, 'p3', '<div class="col"><div class="grid2">'
        + '<div><h3 style="font-size:34px;margin-bottom:12px">Android <span class="tag">Chrome</span></h3>' + mock(list(zip(['🌐', '⋮', '⊕', '✓'], u(T['p3']['and'])))) + '</div>'
        + '<div><h3 style="font-size:34px;margin-bottom:12px">iPhone <span class="tag">Safari</span></h3>' + mock(list(zip(['🌐', '⇪', '⊕', '✓'], u(T['p3']['ios'])))) + '</div>'
        + f'</div><div class="tile" style="display:flex;gap:24px;align-items:center;max-width:600px">{big}<div style="font-size:25px;line-height:1.4">{T["p3"]["icon"]}</div></div></div>', 'wave', chip=T['start']))
    # content pages with screenshots + steps, in guide_text.ORDER
    L = {
      'p4': lambda: (phone('01_home', 360, 700) + '<div class="col">' + st('p4') + '</div>', 'point'),
      'p5': lambda: (phone('03_why', 360, 700) + '<div class="col">' + st('p5') + '</div>', 'point'),
      'p6': lambda: (phone('04_funds', 360, 700) + '<div class="col">' + st('p6') + card('05_presets', 560) + '</div>', 'point'),
      'p7': lambda: (phone('06_fund', 360, 700) + '<div class="col">' + st('p7') + card('07_facts', 480, 300) + '</div>', 'point'),
      'p8': lambda: (phone('09_compare', 360, 700) + '<div class="col">' + st('p8') + card('08_cmpbar', 560) + '</div>', 'point'),
      'p9': lambda: (card('10_plan_form', 420) + '<div class="col">' + st('p9') + card('11_plan_result', 480) + '</div>', 'point'),
      'p10': lambda: (card('12_mix', 420) + '<div class="col">' + st('p10') + card('13_mix_add', 470, 196) + '</div>', 'point'),
      'p11': lambda: (card('14_slot', 440) + '<div class="col">' + st('p11') + '</div>', 'point'),
      'm78': lambda: (phone('09_compare', 360, 700) + '<div class="col">' + st('m78') + card('07_facts', 480, 260) + '</div>', 'point'),
      'm1011': lambda: (card('12_mix', 420) + '<div class="col">' + st('m1011') + card('14_slot', 470, 300) + '</div>', 'point'),
      'mcalc': lambda: (phone('15_calc_sip', 360, 700) + '<div class="col">' + st('mcalc') + card('16_dvr', 480, 260) + '</div>', 'thumb'),
      'mtrack': lambda: ('<div class="col" style="flex:0 0 410px">' + card('19_port_stats', 410, 330) + card('20_cas', 410, 300) + '</div><div class="col">' + st('mtrack') + '</div>', 'point'),
      'pg1': lambda: ('<div class="col" style="flex:0 0 430px">' + card('28_gl_mine', 430, 380) + card('29_gl_fx', 430, 270) + '</div><div class="col">' + st('pg1') + '</div>', 'point'),
      'pg2': lambda: (phone('30_gl_market', 360, 700) + '<div class="col">' + st('pg2') + '</div>', 'thumb'),
      'p12': lambda: (phone('15_calc_sip', 360, 700) + '<div class="col">' + st('p12') + '</div>', 'thumb'),
      'p13': lambda: ('<div class="col" style="flex:0 0 520px">' + card('16_dvr', 520) + card('16b_dvr_chart', 520) + '</div><div class="col">' + st('p13') + '</div>', 'point'),
      'p14': lambda: (card('17_tax_form', 420) + '<div class="col">' + st('p14') + card('17b_tax_res', 480) + '</div>', 'point'),
      'p15': lambda: (phone('18_watch', 360, 700) + '<div class="col">' + st('p15') + '</div>', 'thumb'),
      'p16': lambda: ('<div class="col" style="flex:0 0 400px">' + card('19_port_stats', 400) + card('21b_padd', 400) + '</div><div class="col">' + st('p16') + card('21_port_list', 470, 230) + '</div>', 'point'),
      'p17': lambda: (card('20_cas', 430) + '<div class="col">' + st('p17') + '</div>', 'thumb'),
      'p18': lambda: ('<div class="col"><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px">' + ''.join(f'<div><div class="phone" style="padding:8px;border-radius:26px"><div class="scr" style="height:400px;border-radius:20px"><img src="{img(n)}"></div></div><p style="text-align:center;font-weight:800;font-size:25px;margin-top:10px">{t}</p></div>' for n, t in zip(['22_stocks', '23_world', '24_comm', '25_news'], T['p18']['labels'])) + '</div>' + st('p18') + '</div>', 'point'),
      'pip': lambda: (phone('31_ipo', 360, 700) + '<div class="col">' + st('pip') + '</div>', 'point'),
      'pnw': lambda: (phone('25_news', 360, 700) + '<div class="col">' + st('pnw') + card('03_why', 470, 300) + '</div>', 'point'),
      'psc': lambda: ('<div class="col" style="flex:0 0 440px">' + card('34_hsec', 440, 300) + card('35_ssec', 440, 330) + '</div><div class="col">' + st('psc') + card('37_ipsec', 480, 220) + '</div>', 'point'),
      'pck': lambda: ('<div class="col">' + st('pck') + '</div>', 'thumb'),
      'pbd': lambda: (phone('33_bonds', 360, 700) + '<div class="col">' + st('pbd') + '</div>', 'thumb'),
      'p19': lambda: (phone('27_fundpage', 360, 700) + '<div class="col">' + st('p19') + '</div>', 'wave'),
    }
    for k in ORDER[2:]:
        body, pose = L[k]()
        P.append(page(len(P) + 1, k, body, pose))
    # 20 closing
    E = T['end']
    P.append(f"""<section class="pg" style="background:{NAVY};color:#fff">
<div style="padding:80px 72px 0"><div style="display:flex;align-items:center;gap:20px;font-size:36px;font-weight:800">{LOGO.replace('width="54" height="54"','width="72" height="72"')}FundVaani</div>
<h1 style="font-size:84px;line-height:1.12;margin-top:60px">{E['h1a']}<br><span style="color:{TEAL}">{E['h1b']}</span></h1>
<div style="margin-top:44px;background:#fff;color:{NAVY};border-radius:30px;padding:34px 40px;max-width:640px">
<div style="font-size:26px;color:#5b6b86">{E['open_in']}</div><div style="font-size:38px;font-weight:900;color:{TEAL2};margin-top:6px;word-break:break-all">{URL}</div>
<div style="font-size:26px;margin-top:20px;line-height:1.5">{E['install']}</div></div>
<ul style="list-style:none;margin-top:40px;font-size:28px;line-height:1.7;color:#cfe0ff">{''.join(f'<li><b style="color:{TEAL}">✓</b> {b}</li>' for b in E['bullets'])}</ul></div>
<div style="position:absolute;right:50px;bottom:180px">{mitra('wave', 360)}</div>
<div style="position:absolute;left:72px;right:72px;bottom:96px;font-size:18px;color:#8fa3c4;line-height:1.5">{E['disc']}</div>
<div style="position:absolute;left:0;right:0;bottom:0;height:72px;background:{TEAL};color:{NAVY};display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:800">{T['fp_a']} {T['fp_b']}</div></section>""")
    assert len(P) == TOTAL, len(P)
    return f'<!DOCTYPE html><html lang="{lang}"><head><meta charset="utf-8"><style>{CSS}</style></head><body>{"".join(P)}</body></html>'


def prepare_images():
    crops = {'35_ssec': (0, 0, 780, 900), '37_ipsec': (0, 0, 780, 700), '28_gl_mine': (0, 0, 780, 1300), '29_gl_fx': (0, 0, 780, 900), '32_ipo_det': (0, 0, 780, 900), '03_why': (0, 0, 780, 1110), '07_facts': (0, 0, 716, 1000), '13_mix_add': (0, 1092, 716, 1952), '21_port_list': (0, 0, 716, 900)}
    for f in glob.glob(str(G / 'shots' / '*.png')):
        n = os.path.basename(f)[:-4]; im = Image.open(f).convert('RGB')
        if n in crops: im = im.crop((0, crops[n][1], im.width, min(im.height, crops[n][3])))
        im.save(G / 'img' / f'{n}.jpg', quality=86, optimize=True)

async def render(html_text, out):
    out.mkdir(parents=True, exist_ok=True)
    (G / 'guide.html').write_text(html_text)
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1080, 'height': 1350})
        await pg.goto((G / 'guide.html').as_uri()); await pg.wait_for_timeout(1500)
        await pg.pdf(path=str(out / 'guide.pdf'), width='1080px', height='1350px', print_background=True, prefer_css_page_size=True)
        els = await pg.query_selector_all('.pg')
        for i, el in enumerate(els):
            png = G / f'p{i+1:02d}.png'; await el.screenshot(path=str(png))
            Image.open(png).convert('RGB').resize((720, 900), Image.LANCZOS).save(out / f'p{i+1:02d}.jpg', quality=82, optimize=True)
        await b.close()
    return len(els)

async def make_og(out):
    """The link-preview picture (og.png, 1200x630) shown when the site is shared on WhatsApp and elsewhere."""
    html = f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{{margin:0;padding:0;box-sizing:border-box}}
body{{width:1200px;height:630px;background:{NAVY};color:#fff;font-family:Inter,'Noto Sans',Arial,sans-serif;position:relative;overflow:hidden}}
.w{{position:absolute;left:80px;top:80px}}.b{{display:flex;align-items:center;gap:26px;font-size:50px;font-weight:800;letter-spacing:-.5px}}
h1{{font-size:58px;line-height:1.2;margin-top:50px;letter-spacing:-.5px}}h1 span{{color:{TEAL}}}p{{font-size:29px;color:#cfe0ff;margin-top:30px;line-height:1.45}}
.c{{display:inline-block;margin-top:34px;background:{TEAL};color:{NAVY};font-weight:800;font-size:24px;padding:14px 26px;border-radius:40px}}</style></head><body>
<svg width="1200" height="630" style="position:absolute;left:0;top:0"><path d="M0 500 L130 470 L260 490 L400 420 L500 440 L640 355 L760 385 L900 297 L1040 320 L1200 228" fill="none" stroke="#1d4a85" stroke-width="7"/></svg>
<div class="w"><div class="b">{LOGO.replace('width="54" height="54"', 'width="80" height="80"')}FundVaani</div>
<h1>Every Indian mutual fund,<br><span>ranked and tracked daily</span></h1>
<p>Returns 1 day to 10 years · expense ratios · planner<br>calculators · live markets · news</p><div class="c">Free · independent · data from AMFI</div></div></body></html>'''
    (G / 'og.html').write_text(html)
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1200, 'height': 630})
        await pg.goto((G / 'og.html').as_uri()); await pg.wait_for_timeout(800)
        await pg.screenshot(path=str(out)); await b.close()

if __name__ == '__main__':
    if len(sys.argv) > 3:
        try: asyncio.run(make_og(pathlib.Path(sys.argv[3]) / 'og.png')); print('Link preview picture: og.png')
        except Exception as e: print('og.png not made:', e)
    # English in OUT/, Hindi in OUT/hi/, Gujarati in OUT/gu/ (same screenshots, translated text).
    asyncio.run(take_shots(BASE, str(G / 'shots') + '/'))
    prepare_images()
    langs = {}
    for lang in LANGS:
        out = OUTDIR if lang == 'en' else OUTDIR / lang
        n = asyncio.run(render(build_html(lang), out))
        langs[lang] = {'pages': n, 'pdf': ('' if lang == 'en' else lang + '/') + 'guide.pdf', 'file': LANGS[lang]['file']}
        print(f'Guide ({lang}): {n} pages, {(out / "guide.pdf").stat().st_size / 1e6:.1f} MB')
    (OUTDIR / 'index.json').write_text(json.dumps({'pages': langs['en']['pages'], 'pdf': 'guide.pdf', 'langs': langs}))
