import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateDayHourly,
  aggregateMonthWeekly,
  aggregateUserStatusByYear,
  aggregateWeekDaily,
  aggregateYearMonthly,
  getLatestReadingDate,
} from "../src/shared/utils/readingCharts.ts";

const sampleHourly = [
  {
    id: "H1",
    customerId: "EU001",
    meterId: "M001",
    zoneId: "Z001",
    timestamp: "2026-11-30T00:00:00",
    units: 0.5,
  },
  {
    id: "H2",
    customerId: "EU001",
    meterId: "M001",
    zoneId: "Z001",
    timestamp: "2026-11-30T18:00:00",
    units: 1.25,
  },
  {
    id: "H3",
    customerId: "EU002",
    meterId: "M003",
    zoneId: "Z001",
    timestamp: "2026-11-30T18:00:00",
    units: 2.0,
  },
];

const sampleDaily = [
  { id: "D1", customerId: "EU001", meterId: "M001", zoneId: "Z001", date: "2026-11-02", units: 6.5 },
  { id: "D2", customerId: "EU001", meterId: "M001", zoneId: "Z001", date: "2026-11-10", units: 8.0 },
  { id: "D3", customerId: "EU001", meterId: "M001", zoneId: "Z001", date: "2026-11-29", units: 7.5 },
  { id: "D4", customerId: "EU001", meterId: "M001", zoneId: "Z001", date: "2026-01-15", units: 12.0 },
];

test("aggregateDayHourly returns 24 buckets and filters by customerId", () => {
  const points = aggregateDayHourly(sampleHourly, "2026-11-30", {
    customerId: "EU001",
  });
  assert.equal(points.length, 24);
  assert.equal(points[0].label, "00:00");
  assert.equal(points[0].units, 0.5);
  assert.equal(points[18].units, 1.25);
  assert.equal(points[12].units, 0);
});

test("aggregateWeekDaily returns 7 days combining daily and hourly readings", () => {
  const points = aggregateWeekDaily(sampleHourly, sampleDaily, "2026-11-30", {
    customerId: "EU001",
  });
  assert.equal(points.length, 7);
  assert.equal(points[5].key, "2026-11-29");
  assert.equal(points[5].units, 7.5);
  assert.equal(points[6].key, "2026-11-30");
  assert.equal(points[6].units, 1.75);
});

test("aggregateMonthWeekly returns Week 1 through Week 5 buckets", () => {
  const points = aggregateMonthWeekly(sampleHourly, sampleDaily, "2026-11", {
    customerId: "EU001",
  });
  assert.equal(points.length, 5);
  assert.equal(points[0].units, 6.5);
  assert.equal(points[1].units, 8.0);
  assert.equal(points[4].units, 9.25);
});

test("aggregateYearMonthly returns 12 monthly buckets", () => {
  const points = aggregateYearMonthly(sampleHourly, sampleDaily, "2026", {
    customerId: "EU001",
  });
  assert.equal(points.length, 12);
  assert.equal(points[0].label, "Jan");
  assert.equal(points[0].units, 12);
  assert.equal(points[10].label, "Nov");
  assert.equal(points[10].units, 23.75);
});

test("getLatestReadingDate uses the newest available date and ignores future records", () => {
  assert.equal(
    getLatestReadingDate(sampleHourly, sampleDaily, "2026-11-30"),
    "2026-11-30",
  );
  assert.equal(
    getLatestReadingDate([], sampleDaily, "2026-01-31"),
    "2026-01-15",
  );
  assert.equal(getLatestReadingDate([], [], "2026-11-30"), null);
});

test("aggregateUserStatusByYear counts active vs deactivated users by year", () => {
  const users = [
    { createdAt: "2024-01-01", deactivatedAt: null, status: "Active" },
    { createdAt: "2025-02-01", deactivatedAt: "2026-06-01", status: "Inactive" },
    { createdAt: "2026-03-01", deactivatedAt: null, status: "Active" },
  ];
  assert.deepEqual(aggregateUserStatusByYear(users, 2025), { active: 2, deactivated: 0 });
  assert.deepEqual(aggregateUserStatusByYear(users, 2026), { active: 2, deactivated: 1 });
});

test("aggregateUserStatusByYear counts the API's Deactivated status without a timestamp", () => {
  const users = [
    { createdAt: "2026-01-01", status: "Active" },
    { createdAt: "2026-01-01", status: "Deactivated" },
    { createdAt: "2026-01-01", deactivatedAt: null, status: "Deactivated" },
  ];
  assert.deepEqual(aggregateUserStatusByYear(users, 2026), { active: 1, deactivated: 2 });
});
