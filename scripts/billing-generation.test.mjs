import assert from "node:assert/strict";
import { test } from "node:test";
import { generateMonthlyBillsWithApi } from "../src/features/end-user/services/billingServiceCore.ts";

const meter = {
  id: "M1",
  meterNumber: "METER-1",
  endUserId: "U1",
  zoneId: "Z1",
  type: "Smart",
  status: "Active",
};

const readings = [
  {
    id: "R1",
    customerId: "U1",
    meterId: "M1",
    zoneId: "Z1",
    date: "2026-11-01",
    units: 100,
  },
  {
    id: "R2",
    customerId: "U1",
    meterId: "M1",
    zoneId: "Z1",
    date: "2026-11-30",
    units: 156,
  },
];

function createApi({ bills = [], meters = [meter], billDays = readings } = {}) {
  const created = [];
  return {
    created,
    api: {
      get: async (url) => ({
        data:
          url === "/bills"
            ? bills
            : url === "/billDays"
              ? billDays
              : meters,
      }),
      post: async (_url, bill) => {
        created.push(bill);
        return { data: bill };
      },
    },
  };
}

test("generates bills with due date on the 12th of the following month", async () => {
  const { api, created } = createApi();

  const result = await generateMonthlyBillsWithApi("2026-11", api);

  assert.equal(result.created.length, 1);
  assert.equal(created[0].dueDate, "2026-12-12");
  assert.equal(created[0].status, "Pending");
});

test("running bill generation again skips an existing meter-month", async () => {
  const existingBill = {
    id: "BILL00001",
    customerId: "U1",
    meterId: "M1",
    billingPeriod: "2026-11",
  };
  const { api, created } = createApi({ bills: [existingBill] });

  const result = await generateMonthlyBillsWithApi("2026-11", api);

  assert.equal(result.created.length, 0);
  assert.equal(result.skipped, 1);
  assert.equal(created.length, 0);
});

test("does not generate bills for inactive meters", async () => {
  const { api, created } = createApi({
    meters: [{ ...meter, status: "Inactive" }],
  });

  const result = await generateMonthlyBillsWithApi("2026-11", api);

  assert.equal(result.created.length, 0);
  assert.equal(created.length, 0);
});

test("adds the overdue fee when generating an already overdue period", async () => {
  const { api, created } = createApi({
    billDays: [
      { ...readings[0], date: "2026-10-01" },
      { ...readings[1], date: "2026-10-30" },
    ],
  });

  const result = await generateMonthlyBillsWithApi("2026-10", api);

  assert.equal(result.created.length, 1);
  assert.equal(created[0].status, "Overdue");
  assert.equal(created[0].amount, 1301.8);
});
