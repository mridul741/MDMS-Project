import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateBill, TARIFF } from "../src/shared/utils/tariff.ts";

test("calculateBill handles 0 units (fixed charge + 5% tax)", () => {
  const bill = calculateBill(0);
  assert.equal(bill.energyCharge, 0);
  assert.equal(bill.fixedCharge, 50);
  assert.equal(bill.tax, 2.5);
  assert.equal(bill.lateFee, 0);
  assert.equal(bill.totalAmount, 52.5);
});

test("calculateBill handles slab 1 boundary (100 units)", () => {
  const bill = calculateBill(100);
  assert.equal(bill.firstSlabUnits, 100);
  assert.equal(bill.secondSlabUnits, 0);
  assert.equal(bill.thirdSlabUnits, 0);
  assert.equal(bill.energyCharge, 350);
  assert.equal(bill.tax, 20);
  assert.equal(bill.totalAmount, 420);
});

test("calculateBill handles slab 2 start (101 units)", () => {
  const bill = calculateBill(101);
  assert.equal(bill.firstSlabUnits, 100);
  assert.equal(bill.secondSlabUnits, 1);
  assert.equal(bill.thirdSlabUnits, 0);
  assert.equal(bill.energyCharge, 354.8);
  assert.equal(bill.tax, 20.24);
  assert.equal(bill.totalAmount, 425.04);
});

test("calculateBill handles slab 2 boundary (200 units)", () => {
  const bill = calculateBill(200);
  assert.equal(bill.firstSlabUnits, 100);
  assert.equal(bill.secondSlabUnits, 100);
  assert.equal(bill.thirdSlabUnits, 0);
  assert.equal(bill.energyCharge, 830);
  assert.equal(bill.tax, 44);
  assert.equal(bill.totalAmount, 924);
});

test("calculateBill handles slab 3 start (201 units)", () => {
  const bill = calculateBill(201);
  assert.equal(bill.firstSlabUnits, 100);
  assert.equal(bill.secondSlabUnits, 100);
  assert.equal(bill.thirdSlabUnits, 1);
  assert.equal(bill.energyCharge, 836);
  assert.equal(bill.tax, 44.3);
  assert.equal(bill.totalAmount, 930.3);
});

test("calculateBill matches worked brief example (256 units on-time and overdue)", () => {
  const onTime = calculateBill(256, false, TARIFF);
  assert.equal(onTime.energyCharge, 1166);
  assert.equal(onTime.fixedCharge, 50);
  assert.equal(onTime.tax, 60.8);
  assert.equal(onTime.lateFee, 0);
  assert.equal(onTime.totalAmount, 1276.8);

  const overdue = calculateBill(256, true, TARIFF);
  assert.equal(overdue.lateFee, 25);
  assert.equal(overdue.totalAmount, 1301.8);
});

test("calculateBill rejects negative units", () => {
  assert.throws(() => calculateBill(-1), /non-negative/i);
});
