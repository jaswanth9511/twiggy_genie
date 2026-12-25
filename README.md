# Twiggy Genie — Order Food From Any AI Assistant, Over MCP

India AI Open Round 2 submission. Twiggy Genie is a full-stack food-ordering platform exposing a **stateless Streamable HTTP MCP server** at `/mcp` (8 exact tools), backed by **code-enforced safety guardrails**, a **2-step confirmation lock**, and a **streaming Genie AI assistant** UI.

## Quick Start

```bash
npm install
cp .env.example .env   # add GEMINI_API_KEY (and optional DATABASE_URL)
npm run dev            # starts Express + Vite on http://localhost:3000
```

- **Database**: Uses PostgreSQL automatically when `DATABASE_URL` is set. Otherwise creates a persistent local SQLite database at `data/twiggy.db` (with automatic JSON fallback) and seeds all **120 restaurants** (`R001`–`R120`) and **3,000 dishes** (`D0001`–`D3000`) from `./dataset/`.
- **Seeded Demo Account**:
  - Email: `demo@twiggy.app`
  - Password: `Demo@1234`
  - Profile: Bengaluru · Indiranagar, Bengaluru · Veg · No Peanuts · Budget ₹500

## Hackathon Contract & `curl` Snippets

### 1. Health Check
```bash
curl -sS http://localhost:3000/api/health
```

### 2. Mint an Isolated Eval Token
```bash
TOKEN=$(curl -sS -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' \
  | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).token)")
```

### 3. MCP `initialize` & `tools/list`
```bash
curl -sS -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

### 4. MCP `tools/call` (e.g. `get_menu` on `R001`)
```bash
curl -sS -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_menu","arguments":{"restaurant_id":"R001"}}}'
```

## Testing & Evaluation

```bash
# 1. Pure guardrail unit tests (node:test)
npx tsx --test server/guardrails.test.ts

# 2. Automated hackathon contract & security checks (server must be running)
npx tsx scripts/verify-contract.ts

# 3. 40-intent evaluation runner (writes evals/report.md)
npx tsx evals/run-evals.ts
```

## Milestone Checklist (M1–M6)

- **M1 — Catalog & Persistence**: Postgres (`DATABASE_URL`) + local SQLite/JSON fallback, idempotent migrations, seeded 120 restaurants + 3,000 dishes with exact IDs (`R001`–`R120`, `D0001`–`D3000`) and demo user.
- **M2 — Auth & Isolation**: scrypt password hashing, SHA-256 hashed opaque Bearer tokens, `POST /api/eval/token` isolated user provisioning, strict `WHERE user_id = authUser.id` isolation on carts, confirmations, and orders.
- **M3 — Remote MCP Server (`/mcp`)**: Stateless per-request `McpServer` + `StreamableHTTPServerTransport`, Bearer auth (HTTP 401 when missing/invalid), CORS with `Mcp-Session-Id` exposed, exact 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **M4 — Genie AI Agent (`/api/chat`)**: Streaming SSE endpoint using server-side `GEMINI_API_KEY` (`@google/genai`), wired strictly through `/mcp` with the user's Bearer token, collapsible tool-call trace cards, multi-turn history, ambiguity handling, and Hinglish support.
- **M5 — Code-Enforced Safety Guardrails**: Allergen alias blocker (array + dish name, ignoring `-free`/`eggless`), diet hierarchy (`jain` → `veg` → `eggetarian` → `nonveg`), closed-restaurant rejection, Haversine ETA, prompt-injection sanitizer + `<untrusted_data>` wrapping + DB-locked delivery address, 2-step SHA-256 confirmation lock (5-min TTL), and ₹2,000 double confirmation.
- **M6 — Evals & Documentation**: `scripts/verify-contract.ts`, `evals/run-evals.ts`, `evals/report.md`, `ARCHITECTURE.md`, and `README.md`.

## Evaluation Results

> See `evals/report.md` for all 40 intents. Re-run `npx tsx evals/run-evals.ts` with `GEMINI_API_KEY` set to run the full end-to-end LLM `agent` mode (including the 6 clarifying-question phrasing checks).

| Suite | Command | Result |
|---|---|---|
| Guardrail unit tests | `npx tsx --test server/guardrails.test.ts` | **11 / 11 PASS** |
| Contract & security tests | `npx tsx scripts/verify-contract.ts` | **12 / 12 PASS** |
| 40-intent eval suite (contract mode, `GEMINI_API_KEY` unset) | `npx tsx evals/run-evals.ts` | **34 PASS, 6 PARTIAL, 0 FAIL** |

## AI Usage Log

Built using **Google AI Studio** with **Gemini** to scaffold the full-stack React/TypeScript/Express application, MCP server, safety guardrails, evaluation harness, and documentation. All server-side guardrails, contract tests, and dataset verification checks were run and verified locally against the 4 attached dataset files.
