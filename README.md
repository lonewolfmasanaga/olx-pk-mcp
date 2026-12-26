<p align="center">
  <img src="assets/banner.png" alt="olx-pk-mcp: let your AI agent dig through OLX Pakistan">
</p>

<p align="center">
  <a href="https://github.com/lonewolfmasanaga/olx-pk-mcp/actions/workflows/test.yml"><img src="https://github.com/lonewolfmasanaga/olx-pk-mcp/actions/workflows/test.yml/badge.svg" alt="Test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-e4175c" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-20%2B-23b26d" alt="Node.js 20 or newer">
</p>

Say what you want to buy. Your AI agent searches [olx.com.pk](https://www.olx.com.pk), reads the full ads, looks at the
photos and tells you which ones are worth a call. No API key and no OLX login.

<p align="center">
  <img src="assets/demo.png" width="820" alt="Example chat: the agent compares three iPhone 13 ads in Lahore, notices a cracked back in one ad's photos, and recommends another">
</p>

## Install

You need [Node.js](https://nodejs.org) 20 or newer, [Git](https://git-scm.com), and Microsoft Edge or Google Chrome.

It works with any AI app or agent that can run a local [MCP](https://modelcontextprotocol.io) server. Pick yours:

| App | Run this once |
|---|---|
| **Claude Code** | `claude mcp add --scope user olx-pk -- npx -y github:lonewolfmasanaga/olx-pk-mcp` |
| **Codex** | `codex mcp add olx-pk -- npx -y github:lonewolfmasanaga/olx-pk-mcp` |
| **Gemini CLI** | `gemini mcp add --scope user olx-pk npx -y github:lonewolfmasanaga/olx-pk-mcp` |
| **GitHub Copilot CLI** | `copilot mcp add olx-pk -- npx -y github:lonewolfmasanaga/olx-pk-mcp` |
| **OpenCode** | `opencode mcp add olx-pk -- npx -y github:lonewolfmasanaga/olx-pk-mcp` (version 2: put `--global` before the `--`) |
| **Cline** | `cline mcp add olx-pk --yes -- npx -y github:lonewolfmasanaga/olx-pk-mcp` |

**Claude Desktop, Cursor, Windsurf and most others** take this in their MCP settings file:

```json
{
  "mcpServers": {
    "olx-pk": {
      "command": "npx",
      "args": ["-y", "github:lonewolfmasanaga/olx-pk-mcp"]
    }
  }
}
```

If the app asks for a command instead, give it `npx -y github:lonewolfmasanaga/olx-pk-mcp`.
**On Windows**, if it doesn't start, put `cmd /c` in front: `cmd /c npx -y github:lonewolfmasanaga/olx-pk-mcp`
(in JSON, `"command": "cmd"` and `"args": ["/c", "npx", "-y", "github:lonewolfmasanaga/olx-pk-mcp"]`).

<details>
<summary><b>Run it from a local copy</b> (starts faster, and you can change the code)</summary>

<br>

```bash
git clone https://github.com/lonewolfmasanaga/olx-pk-mcp.git
cd olx-pk-mcp
npm install
```

Then use `node "/full/path/to/olx-pk-mcp/dist/index.js"` in place of the `npx` command.

</details>

Restart the app afterwards. The first start downloads and builds the server, which can take half a minute. If the app
gives up waiting, run `npx -y github:lonewolfmasanaga/olx-pk-mcp` in a terminal, press Ctrl+C once it says "ready", and
restart the app.

## Things to ask

- *Honda Civic in Karachi under 30 lac, posted this week, skip featured ads.*
- *Find a used PS5 in Islamabad with photos. Which seller describes it best?*
- *What are people asking for a 1.5 ton inverter AC in Multan? Give me the usual range.*
- *Open this ad and look at every photo. Anything the seller isn't telling me?* (paste the link)
- *Lahore mein 2 lac se kam ka gaming laptop dhoondo.*

## What it can filter

| | |
|---|---|
| **Place** | Province, city or area, such as "Punjab", "Pindi" or "DHA Karachi". Ads OLX slips in from other cities are removed. |
| **Price** | Lowest, highest or both, in rupees |
| **Featured** | Show all, only featured, or none. Every ad is marked either way. |
| **Condition** | New, used and the other conditions OLX lists. Works best together with a category. |
| **Category** | 585 OLX categories, by name |
| **Seller** | Verified sellers only |
| **Freshness** | Posted or refreshed in the last few days |
| **Details** | PTA approved, brand, model and other specs; words to avoid; ads with photos only |
| **Order** | Relevance, newest, cheapest or most expensive |

<details>
<summary><b>The five tools</b></summary>

<br>

| Tool | What it does |
|---|---|
| `search_ads` | Searches with the filters above and returns price, place, featured status, specs and a link for each ad |
| `get_ad_details` | Full text, all photo links, specs, dates, seller name and when a promotion ends, for up to 5 ads |
| `get_ad_images` | Loads up to 8 photos at a time so the AI can look at them (needs a model that can see images) |
| `find_locations` | Finds the code for a city or area |
| `find_categories` | Finds the code for a category |

</details>

## Good to know

- **Some filters only see the pages that were read.** OLX itself filters place, price and category across all its ads, and
  condition too if you name a category. Featured, seller, freshness and detail filters apply to the pages read: about 33 ads each, up to 3 per search.
  Ask for more pages if you get few results.
- **Cheapest first brings out bait.** Very low prices are often accessories or fake prices, so set a minimum price too.
- **Search in English or Roman Urdu.** OLX's own search finds nothing for Urdu script.
- **It only reads.** It can't log in, message sellers or post ads, and it hides phone numbers it
  recognises in ad titles, links and text. Numbers inside photos are not hidden.
- **It goes easy on OLX.** Pages load one at a time with a pause between them. If OLX shows a security check, it stops
  and tells you.
- **It can break.** It reads OLX's web pages, so a redesign may stop it until it is updated.
  [Open an issue](https://github.com/lonewolfmasanaga/olx-pk-mcp/issues) if that happens.

<details>
<summary><b>Settings</b></summary>

<br>

| Environment variable | What it does |
|---|---|
| `OLX_PK_BROWSER` | Path to another Chromium-based browser |
| `OLX_PK_DELAY_MS` | Pause between pages in milliseconds. Default 2000, minimum 1000. |

</details>

## Contributing

Bug reports and pull requests are welcome. `npm test` runs offline. After `npm run build`, `npm run test:live` checks
the real site in about a minute.

## Credits

Adapted from [l-margiela/olx-mcp](https://github.com/l-margiela/olx-mcp), which covers European OLX sites.
[MIT license](LICENSE). This is an unofficial project, not affiliated with or endorsed by OLX. Check OLX's terms
before relying on it, and use it for personal searches, not bulk collection.
