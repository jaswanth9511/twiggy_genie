# Twiggy Genie — Architecture

## 1. Three-Tier MCP Architecture

Every front door—whether the built-in Genie chat UI, Claude Desktop, Cursor, MCP Inspector, or an automated test runner—talks to the **exact same** stateless Streamable HTTP `/mcp` server using a Bearer token. No client bypasses the code-enforced guardrails.

```mermaid
flowchart LR
  subgraph FrontDoors["Front Doors"]
    UI["Twiggy Genie UI\n(React + Tailwind)"]
    CD["Claude Desktop\n(mcp-remote)"]
    CU["Cursor / MCP Inspector"]
    EV["Eval Runner & curl"]
  end

  subgraph Server["Node.js / Express Server (port 3000)"]
    Chat["POST /api/chat\n(SSE + Gemini Interactions API)"]
    MCP["POST /mcp\n(Stateless Streamable HTTP\n8 Exact Tools + Zod)"]
    REST["/api/auth, /api/cart,\n/api/orders, /api/eval/token"]
    Guard["Code-Enforced Guardrails\n(Allergen, Diet, Closed,\nInjection Shield, 2-Step Lock)"]
    Repo["Repository Layer\n(Postgres / SQLite / JSON)"]
  end

  UI --> Chat
  UI --> REST
  Chat -->|"HTTP JSON-RPC + Bearer"| MCP
  CD -->|"Bearer token"| MCP
  CU -->|"Bearer token"| MCP
  EV -->|"Bearer token"| MCP
  MCP --> Guard
  REST --> Guard
  Guard --> Repo
```

## 2. Two-Step Confirmation ID Lock

Because LLMs can hallucinate arguments or be tricked by prompt injections in restaurant descriptions, order placement is split into two server-enforced steps bound by a SHA-256 hash of the canonical cart:

```mermaid
sequenceDiagram
  actor User
  participant Genie as Genie (/api/chat)
  participant MCP as MCP Server (/mcp)
  participant DB as Database

  User->>Genie: "Order Mysore Masala Dosa"
  Genie->>MCP: add_to_cart(D0001, 1)
  MCP->>DB: Check open, allergen, diet -> save cart_items
  MCP-->>Genie: ok + cart summary
  Genie->>MCP: preview_order()
  MCP->>DB: Re-verify guardrails + store conf_<uuid>\n(user_id, sha256(cart), expires_at=+5m, used_at=NULL)
  MCP-->>Genie: confirmation_id + breakdown + warnings
  Note over Genie: Turn guard blocks place_order\nin the same turn as preview_order
  Genie-->>User: Shows breakdown & confirmation ID (waits)

  User->>Genie: "Yes, confirm" (or clicks Confirm)
  Genie->>MCP: place_order(confirmation_id, high_value_confirmed?)
  MCP->>DB: Verify owner, unexpired, unused, cart_hash match
  alt total > Rs 2,000 and high_value_confirmed != true
    MCP-->>Genie: 409 HIGH_VALUE_CONFIRM_REQUIRED
    Genie-->>User: Asks for second explicit confirmation
  else valid
    MCP->>DB: TX: mark used_at, insert order with DB user.address,\nclear cart_items
    MCP-->>Genie: Order created (PLACED)
    Genie-->>User: Confirmation + live tracker
  end
```

## 3. Database Schema

Migrations run automatically and idempotently on startup (`CREATE TABLE IF NOT EXISTS`). When `DATABASE_URL` is set, PostgreSQL (`pg`) is used; otherwise a persistent local SQLite database (`data/twiggy.db` via `better-sqlite3`, with an automatic JSON file fallback) is created and seeded from `./dataset/*.json`.

| Table | Purpose | Key Columns |
|---|---|---|
| `users` | Accounts, eval users & safety profiles | `id`, `email` (unique), `password_hash` (scrypt), `city`, `address`, `lat`, `lng`, `diet`, `allergens` (JSON), `default_budget`, `is_eval` |
| `auth_tokens` | Opaque Bearer tokens (never stored raw) | `token_hash` (SHA-256 PK), `user_id` (FK) |
| `restaurants` | Seeded catalog (`R001`–`R120`) | `id`, `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band` |
| `dishes` | Seeded menu (`D0001`–`D3000`) | `id`, `restaurant_id` (FK), `name`, `veg_type`, `jain_friendly`, `spice_level`, `allergens` (JSON), `price`, `prep_minutes`, `rating` |
| `cart_items` | Per-user shopping cart | `(user_id, dish_id)` PK, `quantity`, `updated_at` |
| `order_confirmations` | 5-minute 2-step checkout locks | `id` (`conf_<uuid>`), `user_id`, `cart_hash`, `total_amount`, `requires_high_value_confirm`, `expires_at`, `used_at` |
| `orders` | Placed orders & status snapshots | `id`, `user_id`, `items` (JSON), `delivery_address`, `subtotal`, `delivery_fee`, `tax`, `total_amount`, `eta_minutes`, `status`, `placed_at`, `cancelled_at` |

## 4. ETA & Pricing Math

- **Distance**: Haversine great-circle distance (`R = 6,371 km`) between restaurant `(lat, lng)` and user `(lat, lng)` (defaults to the city center for Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, or Pune).
- **Travel time**: `ceil((distance_km / 25) * 60)` minutes at `25 km/h` average urban speed.
- **ETA**: `prep_minutes + travel_minutes + 4` (4-minute pickup buffer).
- **Pricing**:
  - `subtotal` = sum of `dish.price * quantity`
  - `delivery_fee` = `₹0` (transparent free delivery so tight-budget intents like desserts under ₹150 work cleanly)
  - `tax` = `round(subtotal * 0.05)` (5% GST)
  - `total` = `subtotal + delivery_fee + tax`
  - `exceeds_user_budget` = `total > user.default_budget`
  - `requires_high_value_confirm` = `total > 2000`

## 5. Deterministic Order Status Simulator

No `setInterval` timers run on the server. On every `track_order` or `GET /api/orders` read, elapsed seconds since `placed_at` are mapped deterministically:

- `0–14s`: `PLACED`
- `15–44s`: `ACCEPTED`
- `45–119s`: `PREPARING`
- `120–179s`: `OUT_FOR_DELIVERY`
- `180s+`: `DELIVERED` (unless `cancelled_at` is set → `CANCELLED`)

When the status advances, the updated value is persisted back to the database.

## 6. Key Design Trade-Offs

- **Stateless MCP per request**: Instantiating `McpServer` + `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` per HTTP POST adds negligible overhead (~1ms) while eliminating cross-user session collisions and making the server safe to scale horizontally on Cloud Run.
- **Zero-bypass Genie agent**: `/api/chat` invokes the live `/mcp` HTTP endpoint over loopback with the user's Bearer token rather than importing tool functions directly, ensuring every guardrail and schema check is exercised identically for built-in and external AI clients.
- **In-memory browser tokens**: The React client holds the Bearer token in memory state rather than `localStorage` to avoid XSS token exfiltration.
- **Multi-restaurant carts allowed**: Evaluators can test adding arbitrary dish IDs sequentially without surprise cart-wipe errors; ETA is computed as the maximum ETA across items.
