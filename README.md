# AI Agent SaaS — Project Guide

Multi-tenant AI Agent platform sold to companies on monthly subscriptions. The
first channel is an **embeddable web chat widget** that clients drop onto their
site with one `<script>` tag. (This repo was pivoted from an older lead-gen
product; that code was removed.)

## Stack
- Node.js + Express 5 (ESM, `"type": "module"`)
- MongoDB via Mongoose
- Anthropic Claude via the official `@anthropic-ai/sdk`
- Vanilla-JS embeddable widget (no framework, zero build)
- Admin dashboard (React + Tailwind) — **not built yet, comes last**

## Architecture rules (do not break these)

1. **LLM provider abstraction.** The Claude client is created ONLY from env vars
   (`ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL`). Never hardcode a key or base URL
   anywhere. Switching between the AgentRouter relay (dev) and the official
   Anthropic API (prod) must be a pure env change. All Claude calls go through
   `services/llm.service.js` — never call the SDK directly from a controller/route.
   - Empty `ANTHROPIC_BASE_URL` → mapped to `undefined` so the SDK uses the
     official endpoint. Never pass an empty string to the SDK.

2. **Env precedence gotcha.** OS-level environment variables OVERRIDE `.env`
   (dotenv does not overwrite already-set vars). On this machine
   `ANTHROPIC_API_KEY` and `ANTHROPIC_BASE_URL` are set as Windows env vars, so
   they win over `backend/.env`. To switch providers, change the OS env vars (or
   clear them and use `.env`). `config/env.js` is the single source of config.

3. **Security boundary = tenant `publicApiKey`.** The widget sends this key from
   the browser; it is NOT a secret. CORS is intentionally open (`cors()` with any
   origin, no credentials) because the widget runs on arbitrary client sites. The
   server validates the key, account status, and token budget on every request.

4. **Claude model IDs.** Default `claude-opus-5`. Valid: `claude-opus-5`,
   `claude-sonnet-5`, `claude-haiku-4-5`, `claude-opus-4-8`, `claude-fable-5`.
   Never append date suffixes. Modern models (opus-5/sonnet-5/opus-4.x/fable-5)
   **reject a non-default `temperature` with a 400** — `llm.service.js` only
   forwards `temperature` for models that accept it; otherwise steer tone via the
   system prompt.

5. **Scope discipline.** No authentication, billing, or extra channels
   (WhatsApp/voice) yet. Stay on the web-widget core loop.

6. **After a corrected mistake,** add a short rule here to prevent a repeat.

## Data models
- **Tenant** — a paying company. `publicApiKey` (widget identity), `subscriptionStatus`,
  `monthlyTokenLimit` / `currentCycleTokensUsed` / `cycleResetAt`, `isActive`.
- **Agent** — belongs to a Tenant. `name`, `systemPrompt`, `knowledgeBase` (plain
  text, appended to system prompt), `model`, `maxTokens`, `temperature`, `isActive`.
- **Conversation** — belongs to Tenant + Agent. `externalSessionId` (browser
  session), `messages[]` (`role`, `content`, `tokensUsed`, `createdAt`). Unique
  index on `{ tenant, agent, externalSessionId }`.

## Chat API
`POST /api/chat` — body `{ agentPublicKey, sessionId, message }`. Streams the
reply as Server-Sent Events. Frame types (JSON in each `data:` line):
- `{ "type": "delta", "text": "..." }` — repeated as tokens arrive
- `{ "type": "done", "tokensUsed": N, "tokensRemaining": M }`
- `{ "type": "error", "message": "..." }`

Pre-stream failures (bad input, unknown key, inactive account, limit reached,
rate limit) return a normal JSON error with a 4xx status BEFORE streaming starts.
Rate limit: 20 messages/minute per `sessionId` (falls back to IP).

## Project layout
```
backend/
  index.js                    # express bootstrap, CORS, mount /api/chat, serve /widget.js + /public
  config/{env,database}.js
  models/{Tenant,Agent,Conversation}.js
  controllers/chat.controller.js
  routes/chat.routes.js
  services/llm.service.js     # the ONLY Anthropic SDK touchpoint
  middleware/{errorHandler,rateLimit}.js
  widget/embed.js             # embeddable vanilla-JS widget, served at /widget.js
  scripts/seed.js             # demo Tenant + Agent
  public/demo.html            # mock client site for local testing
```

## Run & test
```bash
cd backend
npm install
npm run dev                     # starts on http://localhost:5000
node scripts/seed.js            # prints the demo public agent key + a demo URL
```
- **Phase 1 (API):** `curl -N -X POST http://localhost:5000/api/chat -H "Content-Type: application/json" -d '{"agentPublicKey":"<KEY>","sessionId":"test-1","message":"What are your hours?"}'` — watch SSE frames stream back.
- **Phase 2 (widget):** open `http://localhost:5000/demo.html?key=<KEY>`, click the bubble, chat.

