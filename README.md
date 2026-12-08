# WHOOP MCP Server — Extended Edition

A Model Context Protocol (MCP) server for WHOOP API integration, extended with persistent token storage, a local HTTP API for web apps, and Strava integration.

Built on top of [nissand/whoop-mcp-server-claude](https://github.com/nissand/whoop-mcp-server-claude).

---

## What's in this fork

| Feature | Description |
|---|---|
| **Persistent tokens** | Access + refresh tokens saved to disk; auto-loaded on startup; silent 401 refresh — no re-auth needed |
| **Local HTTP API** | REST endpoints on `localhost:3001` for web apps to pull live WHOOP + Strava data |
| **Strava integration** | Last 7 days of rides (distance, elevation, power, suffer score) via Strava OAuth |
| **Claude API proxy** | `/api/chat` endpoint so browser apps can call Claude without exposing an API key |

---

## Prerequisites

- Node.js 18+
- Claude Desktop (the local HTTP server runs as part of the MCP process)
- WHOOP developer credentials — [developer.whoop.com](https://developer.whoop.com)
- Strava API credentials — [strava.com/settings/api](https://www.strava.com/settings/api)
- Anthropic API key — [console.anthropic.com](https://console.anthropic.com)

---

## Setup

### 1. Clone and build

```bash
git clone https://github.com/AndySq2023/whoop-mcp-server-claude.git ~/whoop-mcp
cd ~/whoop-mcp
npm install && npm run build
```

### 2. Configure credentials

Create a `.env` file:

```env
# WHOOP
WHOOP_CLIENT_ID=your_whoop_client_id
WHOOP_CLIENT_SECRET=your_whoop_client_secret
WHOOP_REDIRECT_URI=http://localhost:3000/callback

# Strava
STRAVA_CLIENT_ID=your_strava_client_id
STRAVA_CLIENT_SECRET=your_strava_client_secret
STRAVA_REFRESH_TOKEN=your_strava_refresh_token

# Anthropic
ANTHROPIC_API_KEY=sk-ant-...
```

#### Getting your Strava refresh token

1. Create an app at [strava.com/settings/api](https://www.strava.com/settings/api) with callback domain `localhost`
2. Visit this URL (replace `YOUR_CLIENT_ID`):
   ```
   https://www.strava.com/oauth/authorize?client_id=YOUR_CLIENT_ID&redirect_uri=http://localhost&response_type=code&scope=read,activity:read_all
   ```
3. After approving, copy the `code` from the redirect URL
4. Exchange it for a refresh token:
   ```bash
   curl -X POST https://www.strava.com/oauth/token \
     -d client_id=YOUR_CLIENT_ID \
     -d client_secret=YOUR_CLIENT_SECRET \
     -d code=YOUR_CODE \
     -d grant_type=authorization_code
   ```
5. Copy `refresh_token` from the response into `.env`

### 3. Add to Claude Desktop

Edit `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "whoop": {
      "command": "node",
      "args": ["/Users/YOUR_USERNAME/whoop-mcp/dist/index.js"],
      "env": {
        "WHOOP_CLIENT_ID": "...",
        "WHOOP_CLIENT_SECRET": "...",
        "WHOOP_REDIRECT_URI": "http://localhost:3000/callback",
        "STRAVA_CLIENT_ID": "...",
        "STRAVA_CLIENT_SECRET": "...",
        "STRAVA_REFRESH_TOKEN": "...",
        "ANTHROPIC_API_KEY": "sk-ant-..."
      }
    }
  }
}
```

Restart Claude Desktop. The WHOOP MCP tools will appear and the local HTTP API will start automatically.

### 4. Authorize WHOOP (first time only)

Ask Claude: *"Get me the WHOOP authorization URL"* — visit the link, approve, paste the callback URL back. Tokens are saved permanently after this; you won't need to do it again.

---

## Local HTTP API

The server exposes a REST API on `http://localhost:3001` for use by local web apps.

| Endpoint | Method | Description |
|---|---|---|
| `/api/whoop` | GET | Live recovery score, HRV, RHR, sleep efficiency, SpO2 |
| `/api/strava` | GET | Last 7 days of rides with distance, elevation, power |
| `/api/chat` | POST | Proxy to Claude API (body: `{ system, messages }`) |

Example:

```bash
curl http://localhost:3001/api/whoop
curl http://localhost:3001/api/strava
curl -X POST http://localhost:3001/api/chat \
  -H "Content-Type: application/json" \
  -d '{"system":"You are a cycling coach.","messages":[{"role":"user","content":"Should I train hard today?"}]}'
```

---

## MCP Tools (Claude Desktop)

All original WHOOP MCP tools are available:

- `whoop-get-user-profile` / `whoop-get-user-body-measurements`
- `whoop-get-recovery-collection` / `whoop-get-recovery-for-cycle`
- `whoop-get-sleep-collection` / `whoop-get-sleep-by-id`
- `whoop-get-workout-collection` / `whoop-get-workout-by-id`
- `whoop-get-cycle-collection` / `whoop-get-cycle-by-id`
- `whoop-get-authorization-url` / `whoop-exchange-code-for-token`
- `whoop-refresh-token` / `whoop-set-access-token` / `whoop-revoke-user-access`

---

## Project structure

```
src/
├── index.ts        # Entry point — starts MCP server, HTTP API
├── mcp-server.ts   # MCP tool definitions and handlers
├── whoop-api.ts    # WHOOP API client with persistent token storage
└── types.ts        # TypeScript types
```

---

## Credits

Original server by [nissand](https://github.com/nissand/whoop-mcp-server-claude). Extended with persistent auth, Strava, and local HTTP API.

## License

MIT
