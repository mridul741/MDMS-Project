
import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateBill } from "../src/features/end-user/services/billingCalculator.ts";

test("calculates the official tariff for 256 units", () => {
  const bill = calculateBill(256);

  assert.equal(bill.firstSlabCharge, 350);
  assert.equal(bill.secondSlabCharge, 480);
  assert.equal(bill.thirdSlabCharge, 336);
  assert.equal(bill.energyCharge, 1166);
  assert.equal(bill.fixedCharge, 50);
  assert.equal(bill.tax, 60.8);
  assert.equal(bill.lateFee, 0);
  assert.equal(bill.totalAmount, 1276.8);
});

test("adds a flat ₹25 late fee", () => {
  const bill = calculateBill(256, true);

  assert.equal(bill.lateFee, 25);
  assert.equal(bill.totalAmount, 1301.8);
});

test("calculates consumption below 100 units", () => {
  const bill = calculateBill(80);

  assert.equal(bill.firstSlabUnits, 80);
  assert.equal(bill.secondSlabUnits, 0);
  assert.equal(bill.thirdSlabUnits, 0);
  assert.equal(bill.totalAmount, 346.5);
});

test("calculates consumption across the first two slabs", () => {
  const bill = calculateBill(150);

  assert.equal(bill.firstSlabUnits, 100);
  assert.equal(bill.secondSlabUnits, 50);
  assert.equal(bill.thirdSlabUnits, 0);
  assert.equal(bill.totalAmount, 672);
});

test("handles zero consumption", () => {
  const bill = calculateBill(0);

  assert.equal(bill.energyCharge, 0);
  assert.equal(bill.fixedCharge, 50);
  assert.equal(bill.tax, 2.5);
  assert.equal(bill.totalAmount, 52.5);
});

test("rejects negative or invalid consumption", () => {
  assert.throws(() => calculateBill(-10), /non-negative/);
  assert.throws(() => calculateBill(Number.NaN), /non-negative/);
  assert.throws(() => calculateBill(Number.POSITIVE_INFINITY), /non-negative/);
});
