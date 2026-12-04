#!/usr/bin/env python3
# Makes the illustrated user guide ("Financial planning made simple", with Mitra the guide) from the built site:
# takes phone-size screenshots of the site served at BASE, lays out 20 branded pages, and writes
#   OUT/guide.pdf, OUT/p01.jpg ... OUT/p20.jpg (page images for the in-site guide) and OUT/index.json.
# Usage: python3 make_guide.py http://localhost:8000/ _site/guide     (needs: pip install playwright pillow)
import asyncio, json, sys, pathlib, tempfile, glob, os
from playwright.async_api import async_playwright
from PIL import Image

BASE, OUTDIR = sys.argv[1], pathlib.Path(sys.argv[2])
G = pathlib.Path(tempfile.mkdtemp())
(G / 'shots').mkdir(); (G / 'img').mkdir(); OUTDIR.mkdir(parents=True, exist_ok=True)
URL = os.environ.get('SITE_URL', 'https://shekhartejwani.github.io/mf-tracker/').split('://')[-1].rstrip('/')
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
          const pick=re=>f.filter(x=>re.test(x.sub)).sort((a,b)=>(b.aum||0)-(a.aum||0))[0]?.code; return {flexi:pick(/Flexi/), large:pick(/Large Cap/), mid:pick(/Mid Cap/), small:pick(/Small Cap/), idx:pick(/Index/)}; })()''')
        print(codes)
        await pg.evaluate('''c => { localStorage.setItem('mft:watch', JSON.stringify([{t:'f',id:c.flexi},{t:'f',id:c.mid},{t:'f',id:c.small}]));
          localStorage.setItem('mft:portfolio', JSON.stringify([{id:'a1',t:'f',code:c.flexi,date:'2022-04-05',units:420.5,amount:25000,lots:[['2022-04-05',10000],['2023-04-05',15000]]},{id:'a2',t:'f',code:c.large,date:'2021-06-10',units:350,amount:20000},{id:'a3',t:'f',code:c.mid,date:'2023-01-10',units:900,amount:30000}])); }''', codes)
        await pg.reload(); await waitfor(pg,'() => window.MF && document.querySelector("#hIdx").children.length>0'); await pg.wait_for_timeout(2500)
        await shot(pg,'01_home')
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
        await pg.goto(URL+'#global'); await pg.wait_for_timeout(3000); await shot(pg,'23_world')
        await pg.goto(URL+'#commodities'); await pg.wait_for_timeout(3000); await shot(pg,'24_comm')
        await pg.goto(URL+'#news'); await pg.wait_for_timeout(3500); await shot(pg,'25_news')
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
        'wave': '<path d="M158 196 Q186 170 196 124" stroke="#13305f" stroke-width="20" fill="none" stroke-linecap="round"/><circle cx="197" cy="114" r="13" fill="#f2c29b"/><path d="M188 100 l-4 -10 M197 98 v-11 M206 101 l4 -10" stroke="#f2c29b" stroke-width="5" stroke-linecap="round"/>',
        'point': '<path d="M158 200 Q186 196 204 182" stroke="#13305f" stroke-width="20" fill="none" stroke-linecap="round"/><circle cx="208" cy="179" r="12" fill="#f2c29b"/><path d="M214 176 l14 -6" stroke="#f2c29b" stroke-width="7" stroke-linecap="round"/>',
        'thumb': '<path d="M158 200 Q190 190 192 160" stroke="#13305f" stroke-width="20" fill="none" stroke-linecap="round"/><rect x="180" y="140" width="26" height="24" rx="8" fill="#f2c29b"/><rect x="186" y="118" width="10" height="28" rx="5" fill="#f2c29b"/>',
    }[pose]
    return f'''<svg width="{size}" height="{size*1.18:.0f}" viewBox="0 0 230 272" xmlns="http://www.w3.org/2000/svg" aria-label="Mitra, your guide">
  <ellipse cx="112" cy="262" rx="78" ry="9" fill="#0b1f44" opacity=".12"/>
  <path d="M46 258 Q46 178 112 172 Q178 178 178 258 Z" fill="#13305f"/>
  <path d="M92 175 L112 200 L132 175" fill="none" stroke="{TEAL}" stroke-width="7" stroke-linejoin="round"/>
  <rect x="99" y="150" width="26" height="28" rx="9" fill="#e3a982"/>
  <g transform="translate(14 196) rotate(-10)"><rect x="0" y="0" width="58" height="72" rx="8" fill="#fff" stroke="#0b1f44" stroke-width="4"/>
    <path d="M10 54 L22 40 L32 46 L48 22" fill="none" stroke="{TEAL2}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="48" cy="22" r="4" fill="{TEAL2}"/></g>
  <path d="M66 200 Q52 214 50 232" stroke="#13305f" stroke-width="20" fill="none" stroke-linecap="round"/><circle cx="52" cy="236" r="12" fill="#f2c29b"/>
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
body {{ font-family: Inter, 'Segoe UI', Arial, sans-serif; color: {NAVY}; -webkit-print-color-adjust: exact; print-color-adjust: exact }}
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
def guide(text, pose='point', size=190): return f'<div class="guide"><div class="bub"><span class="nm">Mitra says</span>{text}</div>{mitra(pose, size)}</div>'

TOTAL = 20
def page(n, title, sub, body, tip=None, pose='point', chip=None):
    chip = chip or f'Step {n - 3} of {TOTAL - 4}'
    return f'''<section class="pg"><div class="hd"><div class="brand">{LOGO}India MF Tracker</div><span class="chip">{chip}</span>
<h1>{title}</h1><p>{sub}</p></div><div class="bd{' g' if tip else ''}">{body}</div>{guide(tip, pose) if tip else ''}
<div class="ft"><span>Financial planning <b>made simple</b></span><span><b>{URL}</b></span><span>{n}/{TOTAL}</span></div></section>'''


def build_html():
    P = []
    # 1 cover
    P.append(f'''<section class="pg" style="background:{NAVY};color:#fff">
    <div style="padding:80px 72px 0"><div style="display:flex;align-items:center;gap:20px;font-size:40px;font-weight:800">{LOGO.replace('width="54" height="54"','width="84" height="84"')}India MF Tracker</div>
    <h1 style="font-size:104px;line-height:1.0;margin-top:70px;letter-spacing:-2px">Financial planning<br><span style="color:{TEAL}">made simple.</span></h1>
    <p style="font-size:36px;color:#cfe0ff;margin-top:34px;line-height:1.35;max-width:820px">Every Indian mutual fund, stock and market in one free app, explained in plain words.</p>
    <div style="display:flex;gap:14px;margin-top:40px;flex-wrap:wrap">{''.join(f'<span style="background:{NAVY2};border:2px solid {TEAL};color:{TEAL};border-radius:40px;padding:10px 24px;font-size:26px;font-weight:800">{t}</span>' for t in ['100% free','No sign-up','No ads','Updated daily'])}</div></div>
    <div style="position:absolute;left:72px;bottom:150px;background:#fff;color:{NAVY};border-radius:30px;padding:30px 36px;font-size:31px;line-height:1.4;max-width:600px;box-shadow:0 20px 40px rgba(0,0,0,.25)"><b style="color:{TEAL2};font-size:24px;letter-spacing:.06em">HI, I'M MITRA!</b><br>I'll be your guide. In the next pages I'll show you, step by step, how to use every part of the app.</div>
    <div style="position:absolute;right:60px;bottom:80px">{mitra('wave', 380)}</div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:76px;background:{TEAL};color:{NAVY};display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:800">Open: {URL}</div></section>''')

    # 2 what you get
    tiles = [('₹', 'Every fund, ranked', '8,700+ mutual funds with returns from 1 day to 10 years, fees and risk.'),
             ('✓', 'In plain words', '“₹1 lakh 5 years ago is worth ₹1.8 lakh today”, not just jargon.'),
             ('◎', 'Plan your SIP', 'Tell it your amount, years and comfort with risk. Get a ready mix.'),
             ('%', '7 calculators', 'SIP, lump sum, retirement, goal, SWP, Direct vs Regular, tax.'),
             ('★', 'Track your money', 'Watchlist and portfolio with your real yearly return (XIRR).'),
             ('⌂', 'Private by design', 'No login. What you save stays on your own phone.')]
    P.append(page(2, 'What you get', 'One app for funds, markets and planning',
      '<div class="col"><div class="grid2">' + ''.join(f'<div class="tile"><div class="ico">{i}</div><h3>{h}</h3><p>{t}</p></div>' for i, h, t in tiles) + '</div></div>',
      None, chip='Overview') .replace('</div></section>', f'</div><div style="position:absolute;right:30px;bottom:84px">{mitra("thumb",170)}</div></section>', 1) if False else page(2, 'What you get', 'One app for funds, markets and planning',
      '<div class="col"><div class="grid3">' + ''.join(f'<div class="tile"><div class="ico">{i}</div><h3>{h}</h3><p>{t}</p></div>' for i, h, t in tiles) + f'</div><p class="note" style="font-size:23px">Data comes from official sources (AMFI, BSE) and refreshes on its own every day. Also covers Indian stocks, world markets, commodities and news.</p></div>',
      'Everything here is free. You don\'t need an account or to give your phone number.', 'thumb', chip='Overview'))

    # 3 install
    def mock(lines):
        return f'<div class="tile" style="padding:22px 26px">' + ''.join(f'<div style="display:flex;gap:14px;align-items:center;font-size:24px;margin:12px 0"><span style="flex:none;width:44px;height:44px;border-radius:12px;background:{SOFT};border:2px solid #d6deea;display:flex;align-items:center;justify-content:center;font-size:24px">{ic}</span><span>{t}</span></div>' for ic, t in lines) + '</div>'
    P.append(page(3, 'Install it as an app', 'Free, takes 10 seconds, opens like any app',
      '<div class="col"><div class="grid2">'
      f'<div><h3 style="font-size:34px;margin-bottom:12px">Android <span class="tag">Chrome</span></h3>' + mock([('🌐', f'Open <b>{URL}</b>'), ('⋮', 'Tap the <b>⋮ menu</b> (top right)'), ('⊕', 'Tap <b>Install app</b> or <b>Add to Home screen</b>'), ('✓', 'Tap <b>Install</b>. Done!')]) + '</div>'
      f'<div><h3 style="font-size:34px;margin-bottom:12px">iPhone <span class="tag">Safari</span></h3>' + mock([('🌐', f'Open <b>{URL}</b> in <b>Safari</b>'), ('⇪', 'Tap <b>Share</b> (square with arrow)'), ('⊕', 'Scroll and tap <b>Add to Home Screen</b>'), ('✓', 'Tap <b>Add</b>. Done!')]) + '</div>'
      f'</div><div class="tile" style="display:flex;gap:24px;align-items:center;max-width:600px">{LOGO.replace("width=\"54\" height=\"54\"","width=\"96\" height=\"96\"")}<div style="font-size:25px;line-height:1.4">Look for this icon on your home screen. On a computer, click <b>Install</b> at the top of the site.</div></div></div>',
      'Once installed, it opens full screen, with no browser bar, and still updates itself every day.', 'wave', chip='Get started'))

    # 4 markets home
    P.append(page(4, 'Markets today', 'The home screen: what is happening right now',
      phone('01_home', 360, 700) + '<div class="col">' + steps([
        'The <b>live strip</b> at the top keeps moving: Sensex, Nifty, gold, dollar-rupee and more.',
        'Cards show the <b>main indices</b> with a small chart. Green is up, red is down.',
        'Use the <b>search bar</b> to find any fund, stock or index by name.',
        'The bottom bar takes you to <b>Funds, Stocks, News</b> and <b>Mine</b> (your watchlist and portfolio).']) + '</div>',
      'Tap any index card to see its full chart and how it did over 1 week to 10 years.'))

    # 5 why markets moved
    P.append(page(5, 'Why did markets move?', 'The real reasons, from today\'s news, in one place',
      phone('03_why', 360, 700) + '<div class="col">' + steps([
        'Scroll down on <b>Markets</b> (or open <b>News</b>) to find <b>“Why markets moved”</b>.',
        'See <b>how many stocks rose</b>, which <b>sectors led or lagged</b> and which <b>big names</b> moved.',
        'Each reason shows <b>which newspapers</b> reported it. Tap it to read the full story.',
        'Separate cards for <b>US, Europe, Asia</b> and <b>commodities</b>.']) + '</div>',
      'Reasons come only from trusted publishers like Mint, Economic Times, BBC and Reuters.'))

    # 6 find a fund
    P.append(page(6, 'Find the right fund', 'Rank all 8,700+ funds in one tap',
      phone('04_funds', 360, 700) + '<div class="col">' + steps([
        'Open <b>Mutual funds</b>. Pick a period at the top: <b>1D, 1W … 1Y, 3Y, 5Y, 10Y</b>.',
        'Tap a <b>ready-made list</b>: tax savers (ELSS), low-cost index funds, steady funds and more.',
        'Filter by <b>category, fund house</b> or <b>Direct / Regular</b>, and sort by return, cost or size.',
        'Tap any fund name to open its details.']) + card('05_presets', 560) + '</div>',
      'Pick <b>Direct</b> plans: same fund, lower yearly fee, more money for you.'))

    # 7 fund details
    P.append(page(7, 'Understand any fund', 'Chart, cost and risk on one screen',
      phone('06_fund', 360, 700) + '<div class="col">' + steps([
        'See the <b>price chart</b> for 1 week to 10 years. Switch to <b>SIP returns</b> or <b>Rolling returns</b>.',
        'Green labels like <b>Low cost</b> and <b>Steadier than peers</b> sum it up at a glance.',
        'Check the <b>yearly fee</b>, <b>fund size</b> and <b>ups and downs</b> compared with similar funds.',
        'Tap <b>★</b> to add it to your watchlist, or <b>+ Compare</b> to compare it.']) + card('07_facts', 480, 300) + '</div>',
      'Every number has a one-line explanation under it. No finance degree needed!'))

    # 8 compare
    P.append(page(8, 'Compare up to 3 funds', 'See which one did better, side by side',
      phone('09_compare', 360, 700) + '<div class="col">' + steps([
        'In any fund, tap <b>+ Compare</b>. Do this for up to <b>3 funds</b>.',
        'A <b>Compare</b> bar appears at the bottom. Tap <b>Compare 3 funds</b>.',
        'The chart starts all funds at <b>₹100</b>, so the highest line grew the most.',
        'The table below compares <b>returns, cost and risk</b>. The best value in each row is in bold.']) + card('08_cmpbar', 560) + '</div>',
      'Comparing two funds from the same category gives the fairest picture.'))

    # 9 plan 1
    P.append(page(9, 'Plan your investment', 'Turn your monthly SIP into a clear plan',
      card('10_plan_form', 420) + '<div class="col">' + steps([
        'Open <b>Plan &amp; calculators</b>. Enter your <b>monthly SIP</b> and any <b>one-time amount</b>.',
        'Slide to choose <b>how many years</b> you will stay invested.',
        'Pick how much <b>ups and downs</b> you can handle: <b>Very low</b> to <b>Very high</b>.',
        'Add a <b>goal amount</b> to see if you are on track.']) + card('11_plan_result', 480) + '</div>',
      'Shorter time or lower risk means more safe debt funds; longer time means more shares.'))

    # 10 plan 2 mix
    P.append(page(10, 'Make the mix your own', 'Start from the suggestion, change anything you like',
      card('12_mix', 420) + '<div class="col">' + steps([
        'You get a <b>suggested mix</b> based on your risk and years.',
        'Use <b>− / +</b> to change any share, or type an exact %. The rest adjusts so it stays <b>100%</b>.',
        'Tap <b>×</b> to remove a part, like gold or mid cap.',
        'Tap <b>+ Add another category</b>: international, silver, tax saver, arbitrage, gilt and more.']) + card('13_mix_add', 470, 196) + '</div>',
      'If your mix gets riskier than usual for your settings, I\'ll warn you. Tap <b>Back to suggested</b> to undo.'))

    # 11 plan 3 funds
    P.append(page(11, 'Pick your funds', 'The best options in every part of your plan',
      card('14_slot', 440) + '<div class="col">' + steps([
        'Each part of the plan lists <b>up to 4 standout funds</b>.',
        'Labels tell you why: <b>Top scored, Highest return, Best risk-adjusted, Lowest cost, Largest fund</b>.',
        'Tap a fund to <b>choose it</b>. Tap <b>Details</b> to see its full page.',
        'Tap <b>Turn this into a basket</b> to track your whole plan together.']) + '</div>',
      '“Top scored” is a score of past numbers only, not a recommendation. Always read the scheme documents.'))

    # 12 calculators
    P.append(page(12, '7 handy calculators', 'Quick what-if numbers for every money question',
      phone('15_calc_sip', 360, 700) + '<div class="col">' + steps([
        '<b>SIP</b>: what a monthly SIP grows to, with a yearly step-up.',
        '<b>Lump sum</b>: what a one-time investment can become.',
        '<b>Retirement</b> and <b>Goal</b>: how much to invest each month to get there.',
        '<b>SWP</b>: how long your money lasts if you withdraw monthly.',
        '<b>Direct vs Regular</b> and <b>Tax on selling</b>: see the next two pages.']) + '</div>',
      'Change any number and the result and chart update instantly.', 'thumb'))

    # 13 direct vs regular
    P.append(page(13, 'Direct vs Regular', 'How much agent commission really costs you',
      '<div class="col" style="flex:0 0 520px">' + card('16_dvr', 520) + card('16b_dvr_chart', 520) + '</div><div class="col">' + steps([
        'Enter your <b>SIP</b>, <b>years</b> and both <b>yearly fees</b>.',
        'See how much <b>less</b> the Regular plan gives you.',
        'Every Regular fund\'s page shows its <b>own extra cost</b>.']) + '</div>',
      'Example: ₹10,000 a month for 20 years. Regular can cost you about <b>₹10.8 lakh</b>!'))

    # 14 tax
    P.append(page(14, 'Tax when you sell', 'Know the tax before you redeem',
      card('17_tax_form', 420) + '<div class="col">' + steps([
        'Choose the <b>type of fund</b>: equity, debt, gold/international and so on.',
        'Enter <b>amount invested</b>, <b>value when you sell</b> and <b>months held</b>.',
        'Pick your <b>tax slab</b>. Add any equity gains you already took this year.',
        'See the <b>estimated tax</b> and what you keep.']) + card('17b_tax_res', 480) + '</div>',
      'It also tells you if <b>waiting a few more months</b> would lower your tax. Rules for FY 2026-27.'))

    # 15 watchlist
    P.append(page(15, 'Your watchlist', 'Keep an eye on funds and stocks you like',
      phone('18_watch', 360, 700) + '<div class="col">' + steps([
        'Tap <b>★</b> on any fund, stock or index to save it.',
        'Open <b>Mine → Watchlist</b> to see today\'s move and 1-year return together.',
        'Tap <b>×</b> to remove one.',
        'Your watchlist also shows on the <b>Markets</b> home screen.']) + '</div>',
      'Your list is saved only on this phone. Use <b>Backup</b> in Portfolio to move it to another device.', 'thumb'))

    # 16 portfolio
    P.append(page(16, 'Track your portfolio', 'Your real gain and yearly return in one place',
      '<div class="col" style="flex:0 0 400px">' + card('19_port_stats', 400) + card('21b_padd', 400) + '</div><div class="col">' + steps([
        'Open <b>Mine → Portfolio</b>. Under <b>Add a holding</b>, type the fund name.',
        'Enter the <b>date</b>, <b>amount</b> (and units if you know them). Tap <b>Add</b>.',
        'See <b>invested, value today, total gain, today\'s change</b> and your <b>yearly return (XIRR)</b>.',
        'Use <b>Backup</b> to save a file and <b>Restore</b> on a new phone.']) + card('21_port_list', 470, 230) + '</div>',
      'XIRR is your true yearly return, counting when each rupee went in.'))

    # 17 CAS import
    P.append(page(17, 'Import all your funds in one go', 'Use your free CAMS / KFintech statement',
      card('20_cas', 430) + '<div class="col">' + steps([
        'Get your free <b>Consolidated Account Statement</b> (CAS) from the <b>CAMS</b> or <b>KFintech</b> website. Choose <b>Detailed</b>, from your first investment until today.',
        'It arrives by <b>email as a PDF</b>, locked with the password you set.',
        'In <b>Portfolio</b>, tap <b>Choose statement PDF</b> and type the password.',
        'Check the list and tap <b>Add to my portfolio</b>. All funds and purchase dates come in.']) + '</div>',
      'The PDF is read <b>on your phone only</b>. Nothing is uploaded anywhere.', 'thumb'))

    # 18 stocks world news
    P.append(page(18, 'Stocks, world and news', 'The whole market, not just funds',
      '<div class="col"><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px">' + ''.join(f'<div><div class="phone" style="padding:8px;border-radius:26px"><div class="scr" style="height:400px;border-radius:20px"><img src="{img(n)}"></div></div><p style="text-align:center;font-weight:800;font-size:25px;margin-top:10px">{t}</p></div>' for n, t in [('22_stocks', 'Stocks'), ('23_world', 'World'), ('24_comm', 'Commodities'), ('25_news', 'News')]) + '</div>' + steps([
        '<b>Stocks</b>: 4,400+ BSE and NSE stocks, top gainers and losers, every sector.',
        '<b>World</b>: 20+ global indices, in rupees or local currency.',
        '<b>Commodities</b>: gold, silver, crude oil and more.',
        '<b>News</b>: 300+ headlines from trusted sources, updated every few minutes.']) + '</div>',
      None))

    # 19 fund pages and sharing
    P.append(page(19, 'Share with friends', 'Every fund has its own page in simple words',
      phone('27_fundpage', 360, 700) + '<div class="col">' + steps([
        'In any fund, tap <b>Fund page</b> for a simple summary, like: <b>“₹1 lakh 5 years ago is worth ₹1.8 lakh today”</b>.',
        'Tap <b>Share on WhatsApp</b> to send it. A neat preview card shows in the chat.',
        'Browse <b>All fund categories</b> (link at the bottom of the site) for every category ranked.',
        'Read <b>How we calculate</b> to see where every number comes from.']) + '</div>',
      'Found something useful? Share the app so your family can plan better too!', 'wave'))

    # 20 closing
    P.append(f'''<section class="pg" style="background:{NAVY};color:#fff">
    <div style="padding:80px 72px 0"><div style="display:flex;align-items:center;gap:20px;font-size:36px;font-weight:800">{LOGO.replace('width="54" height="54"','width="72" height="72"')}India MF Tracker</div>
    <h1 style="font-size:84px;line-height:1.05;margin-top:60px">Start now.<br><span style="color:{TEAL}">It's free.</span></h1>
    <div style="margin-top:44px;background:#fff;color:{NAVY};border-radius:30px;padding:34px 40px;max-width:640px">
    <div style="font-size:26px;color:#5b6b86">Open in your browser</div><div style="font-size:38px;font-weight:900;color:{TEAL2};margin-top:6px;word-break:break-all">{URL}</div>
    <div style="font-size:26px;margin-top:20px;line-height:1.45">Then <b>install it as an app</b>:<br>Android: ⋮ menu → <b>Install app</b><br>iPhone: Share → <b>Add to Home Screen</b></div></div>
    <ul style="list-style:none;margin-top:40px;font-size:28px;line-height:1.7;color:#cfe0ff">
    <li><b style="color:{TEAL}">✓</b> No sign-up, no ads, no fees</li><li><b style="color:{TEAL}">✓</b> Your data stays on your phone</li><li><b style="color:{TEAL}">✓</b> Official data, updated every day</li></ul></div>
    <div style="position:absolute;right:50px;bottom:180px">{mitra('wave', 360)}</div>
    <div style="position:absolute;left:72px;right:72px;bottom:96px;font-size:18px;color:#8fa3c4;line-height:1.45">Mutual fund investments are subject to market risks; read all scheme-related documents carefully. Past performance does not guarantee future returns. India MF Tracker is a free educational tool, not registered with SEBI as an investment adviser, and does not give investment advice.</div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:72px;background:{TEAL};color:{NAVY};display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:800">Financial planning made simple</div></section>''')

    assert len(P) == TOTAL, len(P)
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body>{"".join(P)}</body></html>'


def prepare_images():
    crops = {'03_why': (0, 0, 780, 1110), '07_facts': (0, 0, 716, 1000), '13_mix_add': (0, 1092, 716, 1952), '21_port_list': (0, 0, 716, 900)}
    for f in glob.glob(str(G / 'shots' / '*.png')):
        n = os.path.basename(f)[:-4]; im = Image.open(f).convert('RGB')
        if n in crops: im = im.crop((0, crops[n][1], im.width, min(im.height, crops[n][3])))
        im.save(G / 'img' / f'{n}.jpg', quality=86, optimize=True)

async def render(html_text):
    (G / 'guide.html').write_text(html_text)
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1080, 'height': 1350})
        await pg.goto((G / 'guide.html').as_uri()); await pg.wait_for_timeout(1500)
        await pg.pdf(path=str(OUTDIR / 'guide.pdf'), width='1080px', height='1350px', print_background=True, prefer_css_page_size=True)
        els = await pg.query_selector_all('.pg')
        for i, el in enumerate(els):
            png = G / f'p{i+1:02d}.png'; await el.screenshot(path=str(png))
            Image.open(png).convert('RGB').resize((720, 900), Image.LANCZOS).save(OUTDIR / f'p{i+1:02d}.jpg', quality=82, optimize=True)
        await b.close()
    return len(els)

if __name__ == '__main__':
    asyncio.run(take_shots(BASE, str(G / 'shots') + '/'))
    prepare_images()
    n = asyncio.run(render(build_html()))
    (OUTDIR / 'index.json').write_text(json.dumps({'pages': n, 'pdf': 'guide.pdf'}))
    print(f'Guide: {n} pages, {(OUTDIR / "guide.pdf").stat().st_size / 1e6:.1f} MB')
