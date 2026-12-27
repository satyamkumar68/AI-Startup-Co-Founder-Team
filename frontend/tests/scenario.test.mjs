import test from 'node:test';
import assert from 'node:assert/strict';
import { scenario, economics } from '../src/services/scenario.ts';

test('annual addressable revenue and monthly contribution', () => {
  assert.deepEqual(scenario([1000, 50, 10, 100, 40, 900]), {
    tam: 1200000, sam: 600000, som: 60000, customers: 50, monthly: 2100, breakEven: 15
  });
  assert.equal(scenario([100, 20, 10, 5, 6, 100]).breakEven, null);
});

test('100,000 accounts at INR 24,000 per year, 30% reachable, 2% adoption', () => {
  const {tam, sam, som} = scenario([100000, 30, 2, 2000, 0, 0]);
  assert.equal(som, 14400000);
  assert.ok(som <= sam && sam <= tam);
  assert.throws(() => scenario([10, 110, 5, 5, 0, 0]), RangeError);
});

test('undefined ratios and nonpositive burn', () => {
  const empty = economics([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(empty, {mrr: 0, arr: 0, net: 0, margin: null, cac: null, ltv: null, runway: null});
  const result = economics([100, 100, 10, 100, 20, 1000, 300, 3, 5, 5000]);
  assert.deepEqual(result, {mrr: 1000, arr: 12000, net: -500, margin: 80, cac: 100, ltv: 1600, runway: 10});
});
