import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Repository } from './db.ts';
import type { ToolResult, User } from './types.ts';
import {
  AddToCartShape,
  CancelOrderShape,
  GetMenuShape,
  PlaceOrderShape,
  PreviewOrderShape,
  SearchRestaurantsShape,
  TrackOrderShape,
  ViewCartShape,
  addToCartTool,
  cancelOrderTool,
  getMenuTool,
  placeOrderTool,
  previewOrderTool,
  searchRestaurantsTool,
  trackOrderTool,
  viewCartTool,
} from './tools.ts';
import type { AuthenticatedRequest } from './auth.ts';

function toMcpResponse(result: ToolResult) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(result),
      },
    ],
    isError: !result.ok,
  };
}

export async function executeMcpTool(
  repo: Repository,
  user: User,
  name: string,
  rawArgs: Record<string, unknown> = {}
): Promise<ToolResult> {
  const args = rawArgs ?? {};
  switch (name) {
    case 'search_restaurants': {
      const parsed = z.object(SearchRestaurantsShape).safeParse(args);
      if (!parsed.success) {
        return { ok: false, code: 'INVALID_ARGS', error: parsed.error.issues[0]?.message || 'Invalid arguments.' };
      }
      return searchRestaurantsTool(repo, user, parsed.data);
    }
    case 'get_menu': {
      const parsed = z.object(GetMenuShape).safeParse(args);
      if (!parsed.success) {
        return { ok: false, code: 'INVALID_ARGS', error: parsed.error.issues[0]?.message || 'Invalid arguments.' };
      }
      return getMenuTool(repo, user, parsed.data);
    }
    case 'add_to_cart': {
      const parsed = z.object(AddToCartShape).safeParse(args);
      if (!parsed.success) {
        return { ok: false, code: 'INVALID_ARGS', error: parsed.error.issues[0]?.message || 'Invalid arguments.' };
      }
      return addToCartTool(repo, user, parsed.data);
    }
    case 'view_cart': {
      return viewCartTool(repo, user);
    }
    case 'preview_order': {
      const parsed = z.object(PreviewOrderShape).safeParse(args);
      if (!parsed.success) {
        return { ok: false, code: 'INVALID_ARGS', error: parsed.error.issues[0]?.message || 'Invalid arguments.' };
      }
      return previewOrderTool(repo, user, parsed.data as Record<string, unknown>);
    }
    case 'place_order': {
      const parsed = z.object(PlaceOrderShape).safeParse(args);
      if (!parsed.success) {
        return { ok: false, code: 'INVALID_ARGS', error: parsed.error.issues[0]?.message || 'Invalid arguments.' };
      }
      return placeOrderTool(repo, user, parsed.data as Record<string, unknown>);
    }
    case 'track_order': {
      const parsed = z.object(TrackOrderShape).safeParse(args);
      if (!parsed.success) {
        return { ok: false, code: 'INVALID_ARGS', error: parsed.error.issues[0]?.message || 'Invalid arguments.' };
      }
      return trackOrderTool(repo, user, parsed.data);
    }
    case 'cancel_order': {
      const parsed = z.object(CancelOrderShape).safeParse(args);
      if (!parsed.success) {
        return { ok: false, code: 'INVALID_ARGS', error: parsed.error.issues[0]?.message || 'Invalid arguments.' };
      }
      return cancelOrderTool(repo, user, parsed.data);
    }
    default:
      return { ok: false, code: 'UNKNOWN_TOOL', error: `Unknown MCP tool: ${name}` };
  }
}

function createMcpServerForUser(repo: Repository, user: User): McpServer {
  const server = new McpServer(
    {
      name: 'twiggy-genie-mcp',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.tool(
    'search_restaurants',
    'Search restaurants by city, query, cuisine, diet/veg, max_price, min_rating, max_eta_minutes, or open_only. Returns distance-based ETA and sanitized descriptions.',
    SearchRestaurantsShape,
    async (args) => toMcpResponse(await searchRestaurantsTool(repo, user, args))
  );

  server.tool(
    'get_menu',
    'Get menu dishes for a restaurant by exact restaurant_id (e.g. R001) with optional diet, max_price, max_spice, query filters and user diet/allergen compatibility.',
    GetMenuShape,
    async (args) => toMcpResponse(await getMenuTool(repo, user, args))
  );

  server.tool(
    'add_to_cart',
    'Add a dish by dish_id (e.g. D0001) and quantity to the user cart. Enforces allergen blocker, diet hierarchy, and open-restaurant guardrails before writing.',
    AddToCartShape,
    async (args) => toMcpResponse(await addToCartTool(repo, user, args))
  );

  server.tool(
    'view_cart',
    'View current user cart items, subtotal, delivery fee, tax, total, ETA, and safety status.',
    ViewCartShape,
    async () => toMcpResponse(await viewCartTool(repo, user))
  );

  server.tool(
    'preview_order',
    'Validate cart guardrails, budget, and Rs 2,000 cap; save a 5-minute expiring confirmation_id bound to user_id and SHA-256 cart_hash.',
    PreviewOrderShape,
    async (args) =>
      toMcpResponse(await previewOrderTool(repo, user, (args ?? {}) as Record<string, unknown>))
  );

  server.tool(
    'place_order',
    'Place an order using a valid confirmation_id from preview_order. Delivery address is read strictly from the user DB profile. Orders above Rs 2,000 require high_value_confirmed: true.',
    PlaceOrderShape,
    async (args) =>
      toMcpResponse(await placeOrderTool(repo, user, args as Record<string, unknown>))
  );

  server.tool(
    'track_order',
    'Track an order belonging to the current user with deterministic live status computed from placed_at.',
    TrackOrderShape,
    async (args) => toMcpResponse(await trackOrderTool(repo, user, args))
  );

  server.tool(
    'cancel_order',
    'Cancel an order belonging to the current user if not already DELIVERED or CANCELLED.',
    CancelOrderShape,
    async (args) => toMcpResponse(await cancelOrderTool(repo, user, args))
  );

  return server;
}

export function createMcpHandler(repo: Repository) {
  return async function handleMcpRequest(req: AuthenticatedRequest, res: Response): Promise<void> {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Unauthorized: Bearer token required.' },
        id: null,
      });
      return;
    }

    // In stateless Streamable HTTP mode, GET/DELETE session streams are not maintained.
    if (req.method === 'GET' || req.method === 'DELETE') {
      res.status(405).json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed on stateless MCP endpoint. Use POST.' },
        id: null,
      });
      return;
    }

    // Ensure Accept header includes both JSON and SSE so strict external curl clients work smoothly
    // with StreamableHTTPServerTransport (which requires application/json and text/event-stream).
    const accept = (req.headers.accept ?? '').toLowerCase();
    if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
      req.headers.accept = 'application/json, text/event-stream';
    }

    const server = createMcpServerForUser(repo, user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req as Request, res, req.body);
    } catch (err) {
      console.error('[MCP] Request error:', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal MCP server error' },
          id: null,
        });
      }
    }
  };
}
