
import assert from "node:assert/strict";
import { test } from "node:test";
import { processPayment } from "../src/features/end-user/services/paymentService.ts";

function createMockApi(initialBill, initialPayments = []) {
  let bill = { ...initialBill };
  const payments = [...initialPayments];

  const api = {
    get: async (url) => {
      if (url.startsWith("/bills/")) {
        return { data: bill };
      }

      if (url === "/payments") {
        return { data: payments };
      }

      throw new Error(`Unexpected GET: ${url}`);
    },

    post: async (_url, data) => {
      const payment = {
        ...data,
        id: `PAY${payments.length + 1}`,
      };

      payments.push(payment);
      return { data: payment };
    },

    patch: async (_url, data) => {
      bill = { ...bill, ...data };
      return { data: bill };
    },

    delete: async (url) => {
      const id = url.split("/").pop();
      const index = payments.findIndex((payment) => payment.id === id);

      if (index >= 0) payments.splice(index, 1);

      return { data: {} };
    },
  };

  return {
    api,
    getBill: () => bill,
    getPayments: () => payments,
  };
}

const pendingBill = {
  id: "BILLTEST01",
  customerId: "EU001",
  meterId: "M001",
  zoneId: "Z001",
  billingPeriod: "2026-11",
  billingStartDate: "2026-11-01",
  billingEndDate: "2026-11-30",
  unitsConsumed: 100,
  amount: 417.38,
  dueDate: "2026-12-12",
  paidDate: null,
  status: "Pending",
};

test("successful payment creates a record and marks bill as paid", async () => {
  const mock = createMockApi(pendingBill);

  const payment = await processPayment(
    pendingBill.id,
    pendingBill.customerId,
    "UPI",
    mock.api,
  );

  assert.equal(payment.status, "Success");
  assert.equal(payment.amount, pendingBill.amount);
  assert.equal(payment.paymentMethod, "UPI");
  assert.equal(mock.getPayments().length, 1);
  assert.equal(mock.getBill().status, "Paid");
  assert.ok(mock.getBill().paidDate);
});

test("rejects payment for an already paid bill", async () => {
  const mock = createMockApi({
    ...pendingBill,
    status: "Paid",
    paidDate: "2026-12-08",
  });

  await assert.rejects(
    processPayment(pendingBill.id, pendingBill.customerId, "UPI", mock.api),
    /already been paid/,
  );

  assert.equal(mock.getPayments().length, 0);
});

test("rejects payment when bill belongs to another customer", async () => {
  const mock = createMockApi(pendingBill);

  await assert.rejects(
    processPayment(pendingBill.id, "EU999", "Card", mock.api),
    /Bill not found for this customer/,
  );

  assert.equal(mock.getPayments().length, 0);
});

test("rejects payment when a successful payment already exists", async () => {
  const existingPayment = {
    id: "PAY001",
    billId: pendingBill.id,
    customerId: pendingBill.customerId,
    amount: pendingBill.amount,
    paymentMethod: "UPI",
    transactionId: "MDMS-EXISTING",
    status: "Success",
    paidAt: "2026-12-08T04:00:00.000Z",
  };

  const mock = createMockApi(pendingBill, [existingPayment]);

  await assert.rejects(
    processPayment(pendingBill.id, pendingBill.customerId, "UPI", mock.api),
    /successful payment already exists/,
  );

  assert.equal(mock.getPayments().length, 1);
});

test("rolls back payment record when bill update fails", async () => {
  const mock = createMockApi(pendingBill);

  const failingApi = {
    ...mock.api,
    patch: async () => {
      throw new Error("Bill update failed");
    },
  };

  await assert.rejects(
    processPayment(
      pendingBill.id,
      pendingBill.customerId,
      "Net Banking",
      failingApi,
    ),
    /payment record was rolled back/,
  );

  assert.equal(mock.getPayments().length, 0);
  assert.equal(mock.getBill().status, "Pending");
});
