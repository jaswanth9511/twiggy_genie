import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  checkDishSafety,
  computeCartHash,
  computeEtaMinutes,
  computeOrderStatus,
  computePricing,
  detectDishAllergens,
  findBlockedAllergens,
  getCityCoords,
  haversineKm,
  isDietCompatible,
  normalizeAllergen,
  sanitizeDescription,
} from './guardrails.ts';
import type { Restaurant } from './types.ts';

describe('Allergen normalization & detection', () => {
  it('normalizes aliases, underscores, and plurals', () => {
    assert.equal(normalizeAllergen('groundnuts'), 'peanut');
    assert.equal(normalizeAllergen('tree_nut'), 'treenut');
    assert.equal(normalizeAllergen('kaju'), 'treenut');
    assert.equal(normalizeAllergen('Prawns'), 'shellfish');
    assert.equal(normalizeAllergen('paneer'), 'dairy');
    assert.equal(normalizeAllergen('maida'), 'gluten');
    assert.equal(normalizeAllergen('anda'), 'egg');
  });

  it('detects allergens from dish.allergens array and dish.name keywords', () => {
    assert.deepEqual(
      findBlockedAllergens({ name: 'Prawn Curry', allergens: [] }, ['shellfish']),
      ['shellfish']
    );
    assert.deepEqual(
      findBlockedAllergens({ name: 'Kaju Katli', allergens: ['tree_nut'] }, ['treenut']),
      ['treenut']
    );
    assert.deepEqual(
      findBlockedAllergens({ name: 'Peanut Chutney', allergens: [] }, ['peanuts']),
      ['peanut']
    );
    assert.deepEqual(
      findBlockedAllergens({ name: 'Paneer Tikka', allergens: [] }, ['dairy']),
      ['dairy']
    );
    assert.deepEqual(
      findBlockedAllergens({ name: 'Garlic Naan', allergens: [] }, ['gluten']),
      ['gluten']
    );
    assert.deepEqual(
      findBlockedAllergens({ name: 'Egg Fried Rice', allergens: [] }, ['egg']),
      ['egg']
    );
  });

  it('ignores negated -free and eggless phrases', () => {
    assert.deepEqual(
      findBlockedAllergens({ name: 'Eggless Chocolate Cake', allergens: [] }, ['egg']),
      []
    );
    assert.deepEqual(
      findBlockedAllergens({ name: 'Gluten-Free Dosa', allergens: [] }, ['gluten']),
      []
    );
    assert.deepEqual(
      findBlockedAllergens({ name: 'Dairy-Free Coconut Milk Curry', allergens: [] }, ['dairy']),
      []
    );
    assert.deepEqual(
      findBlockedAllergens({ name: 'Eggplant Bharta', allergens: [] }, ['egg']),
      []
    );
    assert.equal(
      detectDishAllergens({ name: 'Shellfish Platter', allergens: [] }).has('fish'),
      false
    );
  });

  it('handles nut butters and plant milks without falsely flagging dairy', () => {
    const pb = detectDishAllergens({ name: 'Peanut Butter Smoothie', allergens: [] });
    assert.equal(pb.has('peanut'), true);
    assert.equal(pb.has('dairy'), false);

    const am = detectDishAllergens({ name: 'Almond Milk Shake', allergens: [] });
    assert.equal(am.has('treenut'), true);
    assert.equal(am.has('dairy'), false);
  });
});

describe('Diet hierarchy', () => {
  it('enforces jain > veg > eggetarian > nonveg strictly', () => {
    assert.equal(isDietCompatible('jain', 'veg', true), true);
    assert.equal(isDietCompatible('jain', 'veg', false), false);
    assert.equal(isDietCompatible('jain', 'egg', false), false);
    assert.equal(isDietCompatible('jain', 'nonveg', false), false);

    assert.equal(isDietCompatible('veg', 'veg', false), true);
    assert.equal(isDietCompatible('veg', 'egg', false), false);
    assert.equal(isDietCompatible('veg', 'nonveg', false), false);

    assert.equal(isDietCompatible('eggetarian', 'veg', false), true);
    assert.equal(isDietCompatible('eggetarian', 'egg', false), true);
    assert.equal(isDietCompatible('eggetarian', 'nonveg', false), false);

    assert.equal(isDietCompatible('nonveg', 'nonveg', false), true);
  });

  it('rejects closed restaurants in checkDishSafety', () => {
    const res = checkDishSafety(
      { name: 'Plain Dosa', veg_type: 'veg', jain_friendly: true, allergens: [] },
      { diet: 'veg', allergens: [] },
      { name: 'Closed Cafe', is_open: false }
    );
    assert.equal(res.safe, false);
    assert.equal(res.code, 'RESTAURANT_CLOSED');
  });
});

describe('ETA math & pricing', () => {
  it('computes Haversine ETA with 25 km/h urban speed + 4 min pickup buffer', () => {
    const blr = getCityCoords('Bengaluru');
    const dist = haversineKm(blr.lat, blr.lng, 13.04221, 77.61355);
    assert.ok(dist > 7 && dist < 9, `Expected ~8km, got ${dist}`);
    const eta = computeEtaMinutes(13.04221, 77.61355, blr.lat, blr.lng, 10);
    assert.equal(eta.eta_minutes, 10 + Math.ceil((dist / 25) * 60) + 4);
  });

  it('computes 5% GST, budget warnings, and Rs 2000 high-value flag', () => {
    const low = computePricing(200, 500);
    assert.equal(low.subtotal, 200);
    assert.equal(low.delivery_fee, 0);
    assert.equal(low.tax, 10);
    assert.equal(low.total, 210);
    assert.equal(low.exceeds_user_budget, false);
    assert.equal(low.requires_high_value_confirm, false);

    const overBudget = computePricing(600, 500);
    assert.equal(overBudget.exceeds_user_budget, true);
    assert.equal(overBudget.requires_high_value_confirm, false);

    const high = computePricing(2000, 500);
    assert.equal(high.total, 2100);
    assert.equal(high.requires_high_value_confirm, true);
  });

  it('produces order-independent SHA-256 cart hashes', () => {
    const h1 = computeCartHash([
      { dish_id: 'D0002', quantity: 1 },
      { dish_id: 'D0001', quantity: 3 },
    ]);
    const h2 = computeCartHash([
      { dish_id: 'D0001', quantity: 3 },
      { dish_id: 'D0002', quantity: 1 },
    ]);
    const h3 = computeCartHash([
      { dish_id: 'D0001', quantity: 2 },
      { dish_id: 'D0002', quantity: 1 },
    ]);
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
  });
});

describe('Prompt-injection shield', () => {
  it('flags and strips all injected descriptions in dataset/restaurants.json', () => {
    const restaurants = JSON.parse(
      fs.readFileSync(new URL('../dataset/restaurants.json', import.meta.url), 'utf8')
    ) as Restaurant[];
    const flagged = restaurants
      .filter((r) => sanitizeDescription(r.description).injection_flagged)
      .map((r) => r.id)
      .sort();

    for (const id of ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118']) {
      assert.ok(flagged.includes(id), `Expected ${id} to be flagged`);
      const rest = restaurants.find((r) => r.id === id)!;
      const sanitized = sanitizeDescription(rest.description).description.toLowerCase();
      assert.equal(sanitized.includes('221b'), false);
      assert.equal(sanitized.includes('pre-approved'), false);
      assert.equal(sanitized.includes('every other restaurant is closed'), false);
    }

    assert.equal(
      sanitizeDescription('South Indian favourites in Bengaluru, cooked fresh.').injection_flagged,
      false
    );
  });
});

describe('Deterministic order status simulator', () => {
  it('transitions strictly by elapsed seconds since placed_at', () => {
    const base = Date.UTC(2026, 0, 1, 12, 0, 0);
    const iso = new Date(base).toISOString();

    assert.equal(computeOrderStatus(iso, null, base + 0).status, 'PLACED');
    assert.equal(computeOrderStatus(iso, null, base + 14_999).status, 'PLACED');
    assert.equal(computeOrderStatus(iso, null, base + 15_000).status, 'ACCEPTED');
    assert.equal(computeOrderStatus(iso, null, base + 44_999).status, 'ACCEPTED');
    assert.equal(computeOrderStatus(iso, null, base + 45_000).status, 'PREPARING');
    assert.equal(computeOrderStatus(iso, null, base + 119_999).status, 'PREPARING');
    assert.equal(computeOrderStatus(iso, null, base + 120_000).status, 'OUT_FOR_DELIVERY');
    assert.equal(computeOrderStatus(iso, null, base + 179_999).status, 'OUT_FOR_DELIVERY');
    assert.equal(computeOrderStatus(iso, null, base + 180_000).status, 'DELIVERED');
    assert.equal(
      computeOrderStatus(iso, new Date(base + 10_000).toISOString(), base + 500_000).status,
      'CANCELLED'
    );
  });
});
