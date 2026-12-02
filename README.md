# India MF Tracker

A free website for Indian investors that works on desktop and phone and refreshes itself every day.

- **Performance:** returns for every Indian mutual fund scheme (about 8,700 active schemes from 55 fund houses) over 1 day, 1 week, 1, 3 and 6 months, and 1, 3, 5 and 10 years, with rankings, filters and a chart for each fund.
- **Plan:** a visitor enters a monthly SIP, a one-time amount, a number of years and a risk level. The site suggests a category mix and projects a value range from past category returns. It can also work out the SIP needed to reach a target amount.
- **Global:** 20 world stock market indices and 21 US-listed country ETFs, with returns in local currency or in rupees, plus the Indian funds that invest in each market.
- **Baskets:** visitors combine funds with their own weights and see the basket's returns and growth chart. Baskets are saved in the visitor's browser and can be shared as a link.

## How it updates itself

A free GitHub Actions job (`.github/workflows/update.yml`) runs every day at 00:20 IST and 07:50 IST. It downloads fresh data, rebuilds the site and publishes it on GitHub Pages. Nothing needs to be done by hand. To refresh straight away: open the **Actions** tab, choose **Update data and deploy site**, and click **Run workflow**.

If a data source is down when the job runs, the previous day's site stays live and the next run catches up.

## Where the data comes from

| What | Source | How often |
|---|---|---|
| Latest NAV of every scheme, with fund house, category, plan and option | AMFI, `portal.amfiindia.com/spages/NAVAll.txt` | Daily |
| NAVs on each period's start date (used for the returns) | AMFI NAV history report | Daily |
| Full daily NAV history behind each fund's chart | `api.mfapi.in`, a free service that republishes AMFI data, loaded live in the browser | On demand |
| World indices, country ETFs and exchange rates | Yahoo Finance chart feed (free and unofficial; any ticker that fails is skipped) | Daily |

AMFI (the Association of Mutual Funds in India) is the official industry body that SEBI requires every fund house to report its NAVs to. None of the sources needs an API key.

**How returns are worked out:** return = latest NAV ÷ NAV on the period's start date − 1. If the start date fell on a holiday, the last NAV before it is used. Returns up to 1 year are absolute; 3, 5 and 10 years are annualised (CAGR), as fund factsheets show them. IDCW-option NAVs drop when a payout is made, so compare Growth options for performance.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css` | The page and its design |
| `app.js` | Performance view, fund details and data loading |
| `tools.js` | Plan and Baskets |
| `global.js` | Global markets |
| `build-data.mjs` | Downloads AMFI data and writes `data/funds.json` |
| `build-global.mjs` | Downloads world market data and writes `data/global.json` |
| `build-standalone.mjs` | Bundles the whole site into one HTML file that opens by double-click |
| `.github/workflows/update.yml` | The daily update-and-publish job |

The live site also publishes `mf-tracker-offline.html`: a single file that opens in Chrome or Edge without a server and pulls fresh data from the site whenever it is opened online.

## Custom domain (optional)

In the repository go to **Settings → Pages → Custom domain**, enter your domain, then add the DNS record GitHub shows at your domain registrar.

## Notes

- Nothing on the site is investment advice. The Plan section is rule-based and educational, and its pre-filled funds are simply past top performers.
- mfapi.in and Yahoo Finance are free services without guarantees. If mfapi.in is unavailable, fund charts fall back to an approximate line; if Yahoo fails, the Global section keeps the last published data.
