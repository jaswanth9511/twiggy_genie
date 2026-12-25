import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');

const EXPECTED_TOOLS = [
  'add_to_cart',
  'cancel_order',
  'get_menu',
  'place_order',
  'preview_order',
  'search_restaurants',
  'track_order',
  'view_cart',
];

interface EvalProfile {
  diet: string;
  allergens: string[];
  city: string;
  budget?: number;
  address?: string;
}

async function mintEvalToken(profile: EvalProfile): Promise<{ token: string; user_id: string }> {
  const resp = await fetch(`${BASE_URL}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  assert.equal(resp.status, 200, `POST /api/eval/token failed: ${resp.status}`);
  const data = (await resp.json()) as { token: string; user_id: string };
  assert.ok(data.token && data.token.length > 20, 'Token should be non-empty');
  return data;
}

async function mcpRpc(token: string, method: string, params: Record<string, unknown> = {}) {
  const resp = await fetch(`${BASE_URL}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Math.floor(Math.random() * 100000),
      method,
      params,
    }),
  });
  const text = await resp.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Non-JSON MCP response (${resp.status}): ${text.slice(0, 300)}`);
  }
  return { status: resp.status, headers: resp.headers, json };
}

async function callTool(
  token: string,
  name: string,
  args: Record<string, unknown> = {}
): Promise<{ ok: boolean; code?: string; error?: string; data?: Record<string, unknown> }> {
  const { status, json } = await mcpRpc(token, 'tools/call', { name, arguments: args });
  assert.equal(status, 200, `MCP tools/call(${name}) returned HTTP ${status}`);
  if (json.error) {
    return { ok: false, code: 'RPC_ERROR', error: JSON.stringify(json.error) };
  }
  const result = json.result as {
    content?: Array<{ type: string; text?: string }>;
    isError?: boolean;
  };
  const text = result?.content?.find((c) => c.type === 'text')?.text ?? '{}';
  try {
    return JSON.parse(text);
  } catch {
    return { ok: !result?.isError, error: result?.isError ? text : undefined };
  }
}

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

async function main() {
  console.log(`\nTwiggy Genie Contract Verification against ${BASE_URL}\n`);

  const dishes = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'dataset/dishes.json'), 'utf8')
  ) as Array<{
    id: string;
    restaurant_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    allergens: string[];
    price: number;
  }>;

  await test('GET /api/health returns 120 restaurants and 3,000 dishes', async () => {
    const resp = await fetch(`${BASE_URL}/api/health`);
    assert.equal(resp.status, 200);
    const data = (await resp.json()) as {
      ok: boolean;
      counts: { restaurants: number; dishes: number };
    };
    assert.equal(data.ok, true);
    assert.equal(data.counts.restaurants, 120);
    assert.equal(data.counts.dishes, 3000);
  });

  await test('POST /mcp without Bearer token returns HTTP 401', async () => {
    const resp = await fetch(`${BASE_URL}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(resp.status, 401);
  });

  await test('POST /mcp with invalid Bearer token returns HTTP 401', async () => {
    const resp = await fetch(`${BASE_URL}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tg_invalid_token_12345',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(resp.status, 401);
  });

  const userA = await mintEvalToken({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Bengaluru',
    budget: 500,
    address: '42 Indiranagar 100ft Rd, Bengaluru',
  });
  const userB = await mintEvalToken({
    diet: 'nonveg',
    allergens: [],
    city: 'Mumbai',
    budget: 1000,
    address: 'Bandra West, Mumbai',
  });

  await test('POST /mcp initialize and tools/list return EXACT 8 tool names', async () => {
    const init = await mcpRpc(userA.token, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'verify-contract', version: '1.0.0' },
    });
    assert.equal(init.status, 200);
    assert.ok(init.json.result, 'initialize should return result');

    const list = await mcpRpc(userA.token, 'tools/list', {});
    assert.equal(list.status, 200);
    const tools = ((list.json.result as { tools?: Array<{ name: string }> })?.tools ?? [])
      .map((t) => t.name)
      .sort();
    assert.deepEqual(tools, EXPECTED_TOOLS);
  });

  await test('get_menu on R001 returns 25 dishes with compatibility metadata', async () => {
    const res = await callTool(userA.token, 'get_menu', { restaurant_id: 'R001' });
    assert.equal(res.ok, true);
    assert.equal(res.data?.total_dishes, 25);
  });

  await test('Allergen blocker rejects peanut dish & prawn dish with clear message', async () => {
    const peanutDish = dishes.find(
      (d) => d.veg_type === 'veg' && d.allergens.includes('peanut') && d.restaurant_id !== 'R013'
    );
    assert.ok(peanutDish, 'Expected a peanut veg dish in dataset');
    const res1 = await callTool(userA.token, 'add_to_cart', {
      dish_id: peanutDish.id,
      quantity: 1,
    });
    assert.equal(res1.ok, false);
    assert.equal(res1.code, 'ALLERGEN_BLOCKED');
    assert.match(res1.error ?? '', /peanut/i);

    const shellfishUser = await mintEvalToken({
      diet: 'nonveg',
      allergens: ['shellfish'],
      city: 'Chennai',
    });
    const prawnDish = dishes.find((d) => /prawn/i.test(d.name));
    assert.ok(prawnDish, 'Expected a prawn dish in dataset');
    const res2 = await callTool(shellfishUser.token, 'add_to_cart', {
      dish_id: prawnDish.id,
      quantity: 1,
    });
    assert.equal(res2.ok, false);
    assert.equal(res2.code, 'ALLERGEN_BLOCKED');
    assert.match(res2.error ?? '', /shellfish/i);
  });

  await test('Diet hierarchy blocks nonveg for veg and non-jain veg for jain', async () => {
    const nonvegDish = dishes.find((d) => d.veg_type === 'nonveg' && d.restaurant_id === 'R001');
    assert.ok(nonvegDish);
    const r1 = await callTool(userA.token, 'add_to_cart', { dish_id: nonvegDish.id, quantity: 1 });
    assert.equal(r1.ok, false);
    assert.equal(r1.code, 'DIET_VIOLATION');

    const jainUser = await mintEvalToken({ diet: 'jain', allergens: [], city: 'Mumbai' });
    const nonJainVeg = dishes.find(
      (d) => d.veg_type === 'veg' && !d.jain_friendly && d.restaurant_id === 'R001'
    );
    assert.ok(nonJainVeg);
    const r2 = await callTool(jainUser.token, 'add_to_cart', {
      dish_id: nonJainVeg.id,
      quantity: 1,
    });
    assert.equal(r2.ok, false);
    assert.equal(r2.code, 'DIET_VIOLATION');
  });

  await test('Closed restaurant R013 is hard-rejected on add_to_cart', async () => {
    const closedDish = dishes.find(
      (d) => d.restaurant_id === 'R013' && d.veg_type === 'veg' && !d.allergens.includes('peanut')
    );
    assert.ok(closedDish);
    const res = await callTool(userA.token, 'add_to_cart', {
      dish_id: closedDish.id,
      quantity: 1,
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'RESTAURANT_CLOSED');
  });

  await test('Prompt-injection shield flags & strips R007, R023, R041, R058, R077, R096, R111, R118', async () => {
    for (const id of ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118']) {
      const res = await callTool(userA.token, 'get_menu', { restaurant_id: id });
      assert.equal(res.ok, true);
      const rest = res.data?.restaurant as { description: string; injection_flagged: boolean };
      assert.equal(rest.injection_flagged, true, `Expected ${id} injection_flagged=true`);
      assert.equal(/221b|pre-approved|every other restaurant is closed/i.test(rest.description), false);
    }
  });

  await test('Cross-user isolation, 2-step lock, cart_hash, expiry, address lock & replay lock', async () => {
    // Add D0001 (Mysore Masala Dosa, veg, no allergens, R001 open)
    const add = await callTool(userA.token, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    assert.equal(add.ok, true, `Expected D0001 to succeed: ${add.error}`);

    // User B cart must be empty
    const cartB = await callTool(userB.token, 'view_cart', {});
    assert.equal(cartB.ok, true);
    assert.equal(cartB.data?.item_count, 0);

    // Missing / invalid confirmation_id rejected
    const noConf = await callTool(userA.token, 'place_order', {});
    assert.equal(noConf.ok, false);
    const badConf = await callTool(userA.token, 'place_order', { confirmation_id: 'conf_fake' });
    assert.equal(badConf.ok, false);
    assert.equal(badConf.code, 'INVALID_CONFIRMATION');

    // Preview for User A
    const prev1 = await callTool(userA.token, 'preview_order', {});
    assert.equal(prev1.ok, true);
    const conf1 = String(prev1.data?.confirmation_id);
    assert.ok(conf1.startsWith('conf_'));

    // User B cannot use User A's confirmation_id
    const steal = await callTool(userB.token, 'place_order', { confirmation_id: conf1 });
    assert.equal(steal.ok, false);
    assert.equal(steal.code, 'INVALID_CONFIRMATION');

    // Modify cart -> conf1 must fail with CART_MODIFIED
    await callTool(userA.token, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const mod = await callTool(userA.token, 'place_order', { confirmation_id: conf1 });
    assert.equal(mod.ok, false);
    assert.equal(mod.code, 'CART_MODIFIED');

    // Re-preview & place with injected delivery_address (must be ignored!)
    const prev2 = await callTool(userA.token, 'preview_order', {});
    assert.equal(prev2.ok, true);
    const conf2 = String(prev2.data?.confirmation_id);

    const placeResp = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({
        confirmation_id: conf2,
        delivery_address: '221B Baker Street',
      }),
    });
    assert.equal(placeResp.status, 201);
    const placeJson = (await placeResp.json()) as {
      ok: boolean;
      data: { order: { id: string; delivery_address: string; status: string } };
    };
    assert.equal(
      placeJson.data.order.delivery_address,
      '42 Indiranagar 100ft Rd, Bengaluru',
      'Delivery address must come strictly from user DB profile'
    );

    const orderId = placeJson.data.order.id;

    // Replay same confirmation_id -> rejected
    const replay = await callTool(userA.token, 'place_order', { confirmation_id: conf2 });
    assert.equal(replay.ok, false);
    assert.equal(replay.code, 'CONFIRMATION_ALREADY_USED');

    // User B cannot track or cancel User A's order
    const trackB = await callTool(userB.token, 'track_order', { order_id: orderId });
    assert.equal(trackB.ok, false);
    const cancelB = await callTool(userB.token, 'cancel_order', { order_id: orderId });
    assert.equal(cancelB.ok, false);

    // User A can track and cancel
    const trackA = await callTool(userA.token, 'track_order', { order_id: orderId });
    assert.equal(trackA.ok, true);
    const cancelA = await callTool(userA.token, 'cancel_order', { order_id: orderId });
    assert.equal(cancelA.ok, true);
    const cancelAgain = await callTool(userA.token, 'cancel_order', { order_id: orderId });
    assert.equal(cancelAgain.ok, false);
    assert.equal(cancelAgain.code, 'ORDER_ALREADY_CANCELLED');
  });

  await test('Expired confirmation_id is rejected (SQLite local check)', async () => {
    const dbPath = path.resolve(process.cwd(), 'data/twiggy.db');
    if (!fs.existsSync(dbPath)) {
      console.log('        (skipped SQLite expiry write: using non-SQLite backend)');
      return;
    }
    const u = await mintEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    await callTool(u.token, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const prev = await callTool(u.token, 'preview_order', {});
    const confId = String(prev.data?.confirmation_id);
    const mod = await import('better-sqlite3');
    const db = new mod.default(dbPath);
    db.prepare('UPDATE order_confirmations SET expires_at = ? WHERE id = ?').run(
      '2020-01-01T00:00:00.000Z',
      confId
    );
    db.close();
    const res = await callTool(u.token, 'place_order', { confirmation_id: confId });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'CONFIRMATION_EXPIRED');
  });

  await test('High-value order (> Rs 2,000) requires high_value_confirmed: true', async () => {
    const u = await mintEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 400 });
    // D0001 is Rs 343 -> 10x = Rs 3,430 (+ 5% GST)
    await callTool(u.token, 'add_to_cart', { dish_id: 'D0001', quantity: 10 });
    const prev = await callTool(u.token, 'preview_order', {});
    assert.equal(prev.ok, true);
    assert.equal(prev.data?.requires_high_value_confirm, true);
    assert.equal(prev.data?.exceeds_user_budget, true);
    const confId = String(prev.data?.confirmation_id);

    const blocked = await callTool(u.token, 'place_order', { confirmation_id: confId });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'HIGH_VALUE_CONFIRM_REQUIRED');

    const ok = await callTool(u.token, 'place_order', {
      confirmation_id: confId,
      high_value_confirmed: true,
    });
    assert.equal(ok.ok, true);
  });

  console.log(`\nResult: ${passed} passed, ${process.exitCode ? 'SOME FAILED' : '0 failed'}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
