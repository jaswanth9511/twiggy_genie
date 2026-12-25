import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  ALL_FOOD_IMAGES,
  assignUniqueMenuImages,
  assignUniqueRestaurantImages,
} from './foodImages.ts';

interface RawRestaurant {
  id: string;
  name: string;
  cuisine: string;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
}

const restaurants = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'dataset/restaurants.json'), 'utf8')
) as RawRestaurant[];
const dishes = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'dataset/dishes.json'), 'utf8')
) as RawDish[];

test('every photo path in ALL_FOOD_IMAGES exists on disk and is unique', () => {
  const seen = new Set<string>();
  for (const url of ALL_FOOD_IMAGES) {
    assert.equal(seen.has(url), false, `Duplicate URL in ALL_FOOD_IMAGES: ${url}`);
    seen.add(url);
    const diskPath = url.startsWith('/images/')
      ? path.resolve(process.cwd(), 'public', url.slice(1))
      : path.resolve(process.cwd(), url.slice(1));
    assert.equal(fs.existsSync(diskPath), true, `Missing image file on disk: ${diskPath}`);
  }
});

test('assignUniqueMenuImages produces zero duplicate photos inside every 25-dish restaurant menu', () => {
  for (const r of restaurants) {
    const menu = dishes.filter((d) => d.restaurant_id === r.id);
    const map = assignUniqueMenuImages(menu, r.cuisine, r.id);
    const urls = menu.map((d) => map.get(d.id)!);
    const unique = new Set(urls);
    assert.equal(
      unique.size,
      menu.length,
      `Restaurant ${r.id} (${r.name}) had duplicate menu images (${unique.size}/${menu.length})`
    );
  }
});

test('assignUniqueRestaurantImages avoids repeating adjacent cover images', () => {
  const map = assignUniqueRestaurantImages(restaurants.slice(0, 24));
  let prev = '';
  for (const r of restaurants.slice(0, 24)) {
    const url = map.get(r.id)!;
    assert.ok(url);
    assert.notEqual(url, prev, `Adjacent restaurants shared cover photo: ${url}`);
    prev = url;
  }
});
