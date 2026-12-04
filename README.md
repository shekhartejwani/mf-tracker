# India MF Tracker

A free website for Indian investors that works on desktop and phone and refreshes itself every day.

- **Markets (home page):** a moving price ticker, cards for Nifty, Sensex, Bank Nifty, Midcap, India VIX, USD/INR, gold and the S&P 500 with today's mini charts, Nifty sector indices, rupee exchange rates (refreshed every 30 seconds), commodities, US bond yields, market movers (gainers, losers, most active, 52-week highs and lows), "Why markets moved", top funds and the visitor's watchlist.
- **Search** across every fund, stock and world market from the top bar.
- **Ready-made fund lists:** tax savers, low-cost index funds, consistent performers, steadier equity funds, safe parking, international funds, biggest funds.
- **Watchlist and portfolio tracker:** star any fund, stock or index; add holdings to see value, gain and yearly return (XIRR). Saved only in the visitor's browser, with a backup download.
- **Calculators:** SIP with yearly step-up, lump sum, retirement corpus, SWP and goal planner.
- **Installable app:** visitors can add the site to their phone or computer like an app.

- **Performance:** returns for every Indian mutual fund scheme (about 8,700 active schemes from 55 fund houses) over 1 day, 1 week, 1, 3 and 6 months, and 1, 3, 5 and 10 years, with rankings, filters and a chart for each fund. Each fund also shows its size (AUM), expense ratio with a "Low cost" label, 3-year risk numbers against its category average, SIP returns and rolling returns. Visitors can compare up to 3 funds side by side.
- **Plan:** a visitor enters a monthly SIP, a one-time amount, a number of years and a risk level. The site suggests a category mix and projects a value range from past category returns. It can also work out the SIP needed to reach a target amount.
- **Stocks:** every BSE-listed company (about 4,500, which covers practically all NSE-listed companies too), with returns for every period, sector view and price charts.
- **Global:** 22 world stock market indices, about 230 of the largest companies across 17 countries, and 21 US-listed country ETFs, with returns in local currency or in rupees, plus the Indian funds that invest in each market.
- **Commodities:** 18 futures (COMEX/NYMEX metals and energy, ICE Brent and softs, CBOT grains), 14 commodity ETFs, and Indian gold, silver and commodity funds.
- **News:** headlines from established publishers and official regulators, refreshed about every 15 minutes, tagged by topic and sector and linked to the companies they mention, plus a live price strip.
- **Baskets:** visitors combine funds with their own weights and see the basket's returns and growth chart. Baskets are saved in the visitor's browser and can be shared as a link.

## How it updates itself

A free GitHub Actions job (`.github/workflows/daily.yml`) runs every day at 00:20 IST and 07:50 IST. It downloads fresh data, rebuilds the site and publishes it on GitHub Pages. A second job (`.github/workflows/news.yml`) runs about every 15 minutes and publishes the latest headlines and prices to the `live-data` branch, which the site reads directly. Nothing needs to be done by hand. To refresh straight away: open the **Actions** tab, choose **Update data and deploy site**, and click **Run workflow**.

If a data source is down when the job runs, the previous day's site stays live and the next run catches up.

## Where the data comes from

| What | Source | How often |
|---|---|---|
| Latest NAV of every scheme, with fund house, category, plan and option | AMFI, `portal.amfiindia.com/spages/NAVAll.txt` | Daily |
| NAVs on each period's start date (used for the returns) | AMFI NAV history report | Daily |
| Fund size (average AUM, latest quarter, all plans of a scheme) | AMFI average AUM report (`amfiindia.com/api/average-aum-schemewise`) | Quarterly, checked daily |
| Expense ratio (TER) for each plan | AMFI TER disclosure (`amfiindia.com/api/populate-te-rdata-revised`) | Daily |
| Full daily NAV history behind each fund's chart | `api.mfapi.in`, a free service that republishes AMFI data, loaded live in the browser | On demand |
| Indian stock prices, volumes, 1-day change, BSE group | BSE official end-of-day file (bhavcopy) | Daily |
| Indian stock returns over 1 week to 10 years | Yahoo Finance split- and bonus-adjusted history | Daily |
| World indices, global stocks, commodities, ETFs and exchange rates | Yahoo Finance (free and unofficial; any symbol that fails is skipped) | Daily |
| News headlines | RBI, SEBI and BSE (official); Economic Times, Mint, BusinessLine, Moneycontrol, Wall Street Journal, Financial Times, BBC | About every 15 minutes |
| Price ticker, index cards, sectors, bond yields | Yahoo Finance (exchange data can be delayed) | About every 5 minutes |
| Rupee exchange rates on the Markets page | Coinbase public exchange-rate feed, loaded live in the browser | Every 30 seconds |

AMFI (the Association of Mutual Funds in India) is the official industry body that SEBI requires every fund house to report its NAVs to. None of the sources needs an API key.

**How returns are worked out:** return = latest NAV ÷ NAV on the period's start date − 1. If the start date fell on a holiday, the last NAV before it is used. Returns up to 1 year are absolute; 3, 5 and 10 years are annualised (CAGR), as fund factsheets show them. IDCW-option NAVs drop when a payout is made, so compare Growth options for performance.

**How the risk numbers are worked out:** from 36 monthly returns over the last 3 years (AMFI NAVs). Volatility is the yearly standard deviation of those returns. Sharpe = (3-year yearly return − safe rate) ÷ volatility; Sortino uses only the downside swings instead. The safe rate is the median 3-year return of overnight funds. Beta compares the fund's monthly moves with a Nifty 50 index fund. Category averages use the Growth option of every open-ended fund in the same category. "Low cost" means the expense ratio is in the cheapest 25% of its category for that plan.

**SIP and rolling returns** are worked out in the visitor's browser from the full NAV history: the SIP view invests ₹10,000 on the same date each month and reports the yearly return (XIRR); the rolling view shows the return of every 1, 3 or 5-year holding period in the fund's history.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `extra.css` | The page and its design |
| `app.js` | Mutual funds view, fund details and data loading |
| `stocks.js` | Indian stocks |
| `global.js` | Global markets and Commodities |
| `news.js` | News and the price strip |
| `tools.js` | Plan and Baskets |
| `build-data.mjs` | Downloads AMFI data and writes `data/funds.json` |
| `build-stocks.mjs` | Downloads BSE and Yahoo data and writes `data/stocks.json` and chart files |
| `build-global.mjs` | Downloads world markets and commodities and writes `data/global.json` and chart files |
| `build-news.mjs` | Downloads headlines and prices and writes `data/news.json` |
| `yahoo.mjs` | Shared helpers for the Yahoo Finance downloads |
| `build-standalone.mjs` | Bundles the whole site into one HTML file that opens by double-click |
| `.github/workflows/daily.yml` | The daily update-and-publish job |
| `.github/workflows/news.yml` | The 15-minute news and price job |

The live site also publishes `mf-tracker-offline.html`: a single file that opens in Chrome or Edge without a server and pulls fresh data from the site whenever it is opened online.

## Custom domain (optional)

In the repository go to **Settings → Pages → Custom domain**, enter your domain, then add the DNS record GitHub shows at your domain registrar.

## Notes

- Nothing on the site is investment advice. The Plan section is rule-based and educational, and its pre-filled funds are simply past top performers.
- News: only the sources listed above are used; there are no aggregators or social media. The site shows headlines and links only, and article text stays with the publisher. Topic, sector and company tags are added automatically from the headline and can occasionally be off. NSE's own website blocks automated downloads, so stock prices come from BSE, where nearly every NSE company is also listed. LBMA benchmark prices are not freely redistributable, so COMEX gold and silver are shown.
- mfapi.in and Yahoo Finance are free services without guarantees. If mfapi.in is unavailable, fund charts fall back to an approximate line; if Yahoo fails, the Global section keeps the last published data.
