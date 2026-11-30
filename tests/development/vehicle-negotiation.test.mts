import assert from "node:assert/strict";
import test from "node:test";
import { negotiateVehicle } from "../../apps/commerce-backend/src/storefront/vehicle-negotiation.ts";

test("the car demo negotiates three rounds and keeps all fees within the ceiling", () => {
  const result = negotiateVehicle(2_950_000);
  assert.deepEqual(result.rounds.map(r => [r.bidMinor, r.dealerMinor]), [
    [2_590_000, 2_770_000], [2_650_000, 2_700_000], [2_670_000, 2_670_000],
  ]);
  assert.deepEqual(result.agreement, { priceMinor: 2_670_000, totalMinor: 2_950_000 });
});

test("the car demo refuses a budget below the all-in floor and never repeats an offer", () => {
  const budget = 2_949_999;
  const result = negotiateVehicle(budget);
  assert.equal(result.agreement, null);
  assert.ok(result.rounds.every(r => r.bidMinor + 280_000 <= budget));
  assert.equal(new Set(result.rounds.map(r => r.bidMinor)).size, result.rounds.length);
  assert.throws(() => negotiateVehicle(2_950_000.5));
  assert.equal(negotiateVehicle(100).rounds.length, 0);
});
