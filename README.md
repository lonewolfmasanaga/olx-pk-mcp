# olx-pk-mcp

Read-only MCP server for [OLX Pakistan](https://www.olx.com.pk). Adapted from
[l-margiela/olx-mcp](https://github.com/l-margiela/olx-mcp) (MIT), which covers European OLX sites.
Not affiliated with OLX.

## Tools

| Tool | What it does |
|---|---|
| `search_ads` | Search by words, city or area, category, price range, condition, featured status, seller verification, photos, age, excluded words and attributes such as `pta_approved`. Sort by relevance, newest or price. |
| `get_ad_details` | Full ad text, all photo links, specs, dates, featured status and expiry, seller name. Up to 5 ads. |
| `get_ad_images` | Loads an ad's photos so Claude can look at them. |
| `find_locations`, `find_categories` | Look up the code for a city, area or category. |

## Setup

Needs Node.js 20 or newer, and Microsoft Edge or Chrome. No browser is downloaded.

```powershell
git clone https://github.com/lonewolfmasanaga/olx-pk-mcp.git
cd olx-pk-mcp
npm install
npm run build
```

Connect it to Claude Code, using the full path to this folder:

```powershell
claude mcp add --scope user olx-pk -- node "FULL\PATH\TO\olx-pk-mcp\dist\index.js"
```

Then restart Claude Code. Optional environment variables: `OLX_PK_BROWSER` (path to another
Chromium-based browser) and `OLX_PK_DELAY_MS` (pause between pages; default 2000, minimum 1000).

## Good to know

- **Price, city, category and condition** are filtered by OLX across all ads. **Featured, photos, seller,
  age, words and attributes** are filtered here, only among the pages read (about 33 ads each, up to 3 per call).
- OLX pins featured ads above the rest whatever the sort order. Results are re-sorted within the pages read.
- OLX pads thin city results with nearby cities. Those are dropped unless `includeNearby` is set.
- `postedOrRefreshedAt` moves when a seller refreshes or features an ad. `createdAt` in the details is the original date.
- Phone numbers stay masked, as in the text the site shows.
- OLX search does not work with Urdu script. Use English or Roman Urdu.
- If OLX shows its security check, the tool reports it and stops. It does not try to get past it.
- It reads data embedded in OLX's pages, so a site redesign can break it. `npm run test:live` shows whether it still works.

## Tests

`npm test` runs offline. `npm run test:live` checks the real site and takes about 45 seconds.
