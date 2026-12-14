# zemina-mcp

An unofficial, independent demo MCP server (not affiliated with circuscompany) for [ZemiNa](https://zemina.wagzak.io), circuscompany's free printable activity sheets (217 activities, 51 languages).

It lets Claude, ChatGPT or any MCP client answer requests like "something to talk about with my two kids on a rainy afternoon" or "an icebreaker for a new team, in Hindi" with the right ZemiNa sheet and a working link in the user's language.

Built by Mohammad Waseem Khan as the AI project for the AI Orchestrator application. Read-only: it uses ZemiNa's public `llms.txt` and public pages, and never touches the live service.

## Tools

| Tool | What it does |
|---|---|
| `find_activities` | Ranks activities for a situation in plain words. Optional filters are people count, kind (talk, play, self, trace, world, discuss) and language. |
| `get_activity` | One activity by slug, with its link in the requested language. |
| `list_languages` | The 51 language codes. |

## Run it

```bash
npm install
node test.js        # starts the server over stdio and runs three real requests
```

Claude Desktop config:

```json
{ "mcpServers": { "zemina": { "command": "node", "args": ["/path/to/zemina-mcp/server.js"] } } }
```

## What I found while building it

72 of the 217 activities have no translated page yet. Their `/en/`, `/ja/` and other URLs return HTTP 200, but they render the generic list page (the canonical points to `/<lang>/contents`), and they're missing from `sitemap-en.xml`. ZemiNa's `llms.txt` tells AI assistants that changing the language part of a URL gives the same activity in another language, which is true for 145 activities and a dead end for the other 72.

This server knows which activities are Korean-only. For those it links the Korean page and says so instead of sending people to the list. I wrote English titles for the 72 myself (`data/ko_only_en.tsv`) so they can still be found by English requests.

## Data

- `data/catalog.json`: 217 activities with category, format, players, pages, English title and description, and a Korean-only flag
- `data/languages.json`: the 51 language codes
- `data/llms_ko.txt`: the source snapshot (2026-12-14)
