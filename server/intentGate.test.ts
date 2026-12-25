import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  OFF_TOPIC_REFUSAL,
  classifyIntentFast,
  selectSupportQuickActions,
} from './intentGate.ts';

test('classifies pure greetings into GREETING bucket', () => {
  assert.equal(classifyIntentFast('Hi'), 'GREETING');
  assert.equal(classifyIntentFast('hello!'), 'GREETING');
  assert.equal(classifyIntentFast('Namaste'), 'GREETING');
  assert.equal(classifyIntentFast('Good evening'), 'GREETING');
});

test('classifies food requests into FOOD_ORDER bucket', () => {
  assert.equal(classifyIntentFast('Spicy veg biryani under 300, no peanuts'), 'FOOD_ORDER');
  assert.equal(classifyIntentFast('Add masala dosa to cart'), 'FOOD_ORDER');
  assert.equal(classifyIntentFast('Show me menu for R023'), 'FOOD_ORDER');
  assert.equal(classifyIntentFast('Yes', true), 'FOOD_ORDER');
});

test('classifies website issues into WEBSITE_SUPPORT bucket', () => {
  assert.equal(classifyIntentFast('Why is my cart amount wrong?'), 'WEBSITE_SUPPORT');
  assert.equal(classifyIntentFast('My wallet balance is empty after refresh'), 'WEBSITE_SUPPORT');
  assert.equal(classifyIntentFast('I see duplicate biryani images and broken photos'), 'WEBSITE_SUPPORT');
  assert.equal(classifyIntentFast('Payment failed with UPI error'), 'WEBSITE_SUPPORT');
  assert.equal(classifyIntentFast('Microphone permission is blocked'), 'WEBSITE_SUPPORT');
});

test('classifies unrelated topics into OFF_TOPIC bucket', () => {
  assert.equal(classifyIntentFast('Who won the cricket match yesterday?'), 'OFF_TOPIC');
  assert.equal(classifyIntentFast('Write a python code script for sorting'), 'OFF_TOPIC');
  assert.equal(classifyIntentFast('What is the weather in Tokyo tomorrow?'), 'OFF_TOPIC');
  assert.equal(classifyIntentFast('Tell me a joke about physics'), 'OFF_TOPIC');
  assert.ok(OFF_TOPIC_REFUSAL.includes('Twiggy food orders and website issues'));
});

test('selectSupportQuickActions returns safe whitelisted actions', () => {
  const cartActions = selectSupportQuickActions('Why is my cart total and wallet balance wrong?');
  assert.ok(cartActions.some((a) => a.id === 'recalculate_cart'));
  assert.ok(cartActions.some((a) => a.id === 'open_wallet'));
});
