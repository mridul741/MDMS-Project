import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createPaymentProcessor } from "../src/features/end-user/services/paymentFlow.ts";

const payment = {
  id: "42",
  billId: "7",
  customerId: "3",
  amount: 417.38,
  paymentMethod: "UPI",
  transactionId: "pay_test_42",
  status: "Success",
  paidAt: "2026-12-08T04:00:00.000Z",
};

const order = {
  keyId: "rzp_test_public",
  orderId: "order_test_7",
  billId: "7",
  amount: 41738,
  currency: "INR",
};

let originalWindow;

afterEach(() => {
  if (originalWindow === undefined) {
    delete globalThis.window;
  } else {
    globalThis.window = originalWindow;
    originalWindow = undefined;
  }
});

function installCheckout(openAction) {
  originalWindow = globalThis.window;
  let checkoutOptions;
  let failureHandler;

  class MockRazorpay {
    constructor(options) {
      checkoutOptions = options;
    }

    on(event, handler) {
      assert.equal(event, "payment.failed");
      failureHandler = handler;
    }

    open() {
      openAction({
        options: checkoutOptions,
        fail: failureHandler,
      });
    }
  }

  globalThis.window = { Razorpay: MockRazorpay };
}

function successfulCheckout({ options }) {
  options.handler({
    razorpay_order_id: order.orderId,
    razorpay_payment_id: payment.transactionId,
    razorpay_signature: "verified-signature",
  });
}

test("creates a server order and verifies Razorpay Checkout success", async () => {
  installCheckout(successfulCheckout);
  const requests = [];
  const processPayment = createPaymentProcessor({
    post: async (url, body) => {
      requests.push({ url, body });
      return {
        data: url === "/payments/orders" ? order : payment,
      };
    },
  });

  const result = await processPayment("7", "3");

  assert.deepEqual(requests, [
    { url: "/payments/orders", body: { billId: 7 } },
    {
      url: "/payments/verify",
      body: {
        billId: 7,
        razorpayOrderId: order.orderId,
        razorpayPaymentId: payment.transactionId,
        razorpaySignature: "verified-signature",
      },
    },
  ]);
  assert.equal(result.status, "Success");
});

test("restricts checkout to UPI, card and net banking", async () => {
  installCheckout(({ options }) => {
    assert.deepEqual(options.method, {
      upi: true,
      card: true,
      netbanking: true,
    });
    options.handler({
      razorpay_order_id: order.orderId,
      razorpay_payment_id: payment.transactionId,
      razorpay_signature: "verified-signature",
    });
  });
  const processPayment = createPaymentProcessor({
    post: async (url) => ({
      data: url === "/payments/orders" ? order : payment,
    }),
  });

  await processPayment("7", "3");
});

test("records failed Razorpay attempts and permits retry", async () => {
  let attempt = 0;
  installCheckout(({ options, fail }) => {
    attempt++;
    if (attempt === 1) {
      fail({
        error: {
          description: "Payment declined.",
          metadata: {
            order_id: order.orderId,
            payment_id: "pay_test_failed",
          },
        },
      });
      return;
    }

    successfulCheckout({ options });
  });

  const requests = [];
  const processPayment = createPaymentProcessor({
    post: async (url, body) => {
      requests.push({ url, body });
      if (url === "/payments/orders") return { data: order };
      if (url === "/payments/failures") {
        return { data: { ...payment, status: "Failed" } };
      }
      return { data: payment };
    },
  });

  await assert.rejects(processPayment("7", "3"), /Payment declined/);
  assert.equal((await processPayment("7", "3")).status, "Success");
  assert.ok(requests.some(({ url, body }) =>
    url === "/payments/failures" &&
    body.razorpayPaymentId === "pay_test_failed"));
});

test("blocks concurrent and duplicate payments for a paid bill", async () => {
  installCheckout(successfulCheckout);
  let releaseOrder;
  let markOrderRequestStarted;
  const orderRequestStarted = new Promise((resolve) => {
    markOrderRequestStarted = resolve;
  });

  const processPayment = createPaymentProcessor({
    post: async (url) => {
      if (url === "/payments/orders" && !releaseOrder) {
        markOrderRequestStarted();
        await new Promise((resolve) => {
          releaseOrder = resolve;
        });
      }
      return { data: url === "/payments/orders" ? order : payment };
    },
  });

  const firstAttempt = processPayment("7", "3");
  await orderRequestStarted;
  await assert.rejects(
    processPayment("7", "3"),
    /already in progress/,
  );
  releaseOrder();
  await firstAttempt;

  await assert.rejects(
    processPayment("7", "3"),
    /already been paid/,
  );
});
