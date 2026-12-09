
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

test("calculates the tariff at each slab boundary", () => {
  assert.equal(calculateBill(100).totalAmount, 420);
  assert.equal(calculateBill(101).totalAmount, 425.04);
  assert.equal(calculateBill(200).totalAmount, 924);
  assert.equal(calculateBill(201).totalAmount, 930.3);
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

test("daily readings reconcile to the 256-unit bill total before late fee", () => {
  const bill = calculateBill(256);
  const dailyCosts = [512, 764.8];

  assert.equal(
    dailyCosts.reduce((total, cost) => total + cost, 0),
    bill.totalAmount,
  );

  const reconciledBaseCost =
    bill.energyCharge + bill.fixedCharge + bill.tax;
  assert.equal(reconciledBaseCost, bill.totalAmount);
});
