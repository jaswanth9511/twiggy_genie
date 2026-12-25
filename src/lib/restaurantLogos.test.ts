import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { getRestaurantLogoSpec } from './restaurantLogos.ts';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
}

const restaurants = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'dataset/restaurants.json'), 'utf8')
) as RawRestaurant[];

test('all 120 restaurants generate unique brand logo keys within each city', () => {
  const byCity = new Map<string, Set<string>>();
  for (const r of restaurants) {
    const spec = getRestaurantLogoSpec(r.id, r.name, r.cuisine);
    assert.ok(spec.monogram.length >= 1 && spec.monogram.length <= 2);
    if (!byCity.has(r.city)) byCity.set(r.city, new Set());
    const set = byCity.get(r.city)!;
    assert.equal(
      set.has(spec.key),
      false,
      `Duplicate logo key ${spec.key} for ${r.id} (${r.name}) in ${r.city}`
    );
    set.add(spec.key);
  }
});

test('all 120 restaurants produce high global logo uniqueness', () => {
  const allKeys = new Set(
    restaurants.map((r) => getRestaurantLogoSpec(r.id, r.name, r.cuisine).key)
  );
  assert.equal(
    allKeys.size,
    restaurants.length,
    `Expected ${restaurants.length} unique logo specs, got ${allKeys.size}`
  );
});
