import type { PaymentRecord } from "../../../shared/contracts/data";

interface PaymentApi {
  post<T>(
    url: string,
    body: unknown,
  ): Promise<{ data: T }>;
}

interface RazorpayOrder {
  keyId: string;
  orderId: string;
  billId: string;
  amount: number;
  currency: string;
}

interface RazorpayCheckoutResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailure {
  error: {
    description?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  method: {
    upi: boolean;
    card: boolean;
    netbanking: boolean;
  };
  handler: (result: RazorpayCheckoutResult) => void;
  modal: {
    ondismiss: () => void;
  };
  theme: {
    color: string;
  };
}

interface RazorpayCheckoutInstance {
  open(): void;
  on(event: "payment.failed", handler: (failure: RazorpayFailure) => void): void;
}

interface RazorpayCheckoutConstructor {
  new (options: RazorpayCheckoutOptions): RazorpayCheckoutInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayCheckoutConstructor;
  }
}

const RAZORPAY_CHECKOUT_URL = "https://checkout.razorpay.com/v1/checkout.js";
let checkoutScriptPromise: Promise<void> | null = null;

function loadRazorpayCheckout(): Promise<void> {
  if (window.Razorpay) {
    return Promise.resolve();
  }

  if (checkoutScriptPromise) {
    return checkoutScriptPromise;
  }

  const scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_URL;
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) {
        resolve();
      } else {
        reject(new Error("Razorpay Checkout could not be initialized."));
      }
    };
    script.onerror = () => {
      reject(new Error("Unable to load Razorpay Checkout. Check your connection and retry."));
    };
    document.body.appendChild(script);
  });
  const retryableScriptPromise = scriptPromise.catch((error: unknown) => {
    checkoutScriptPromise = null;
    throw error;
  });
  checkoutScriptPromise = retryableScriptPromise;
  return retryableScriptPromise;
}

function requireBillId(billId: string): number {
  const parsedBillId = Number(billId);
  if (!Number.isSafeInteger(parsedBillId) || parsedBillId < 1) {
    throw new Error("This bill has an invalid ID and cannot be paid.");
  }

  return parsedBillId;
}

export function createPaymentProcessor(api: PaymentApi) {
  const activeBills = new Set<string>();
  const paidBills = new Set<string>();

  return async (
    billId: string,
    customerId: string,
  ): Promise<PaymentRecord> => {
    const requestKey = `${customerId}:${billId}`;
    if (paidBills.has(requestKey)) {
      throw new Error("This bill has already been paid.");
    }

    if (activeBills.has(requestKey)) {
      throw new Error("A payment for this bill is already in progress.");
    }

    activeBills.add(requestKey);
    try {
      const numericBillId = requireBillId(billId);
      const orderResponse = await api.post<RazorpayOrder>("/payments/orders", {
        billId: numericBillId,
      });
      const order = orderResponse.data;

      await loadRazorpayCheckout();
      if (!window.Razorpay) {
        throw new Error("Razorpay Checkout is unavailable. Please retry.");
      }

      const payment = await new Promise<PaymentRecord>((resolve, reject) => {
        let settled = false;
        let verificationStarted = false;

        const rejectOnce = (error: Error) => {
          if (settled) return;
          settled = true;
          reject(error);
        };

        const checkout = new window.Razorpay!({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          name: "MDMS",
          description: `Electricity bill ${billId}`,
          order_id: order.orderId,
          method: {
            upi: true,
            card: true,
            netbanking: true,
          },
          handler: (result) => {
            verificationStarted = true;
            void api.post<PaymentRecord>("/payments/verify", {
              billId: numericBillId,
              razorpayOrderId: result.razorpay_order_id,
              razorpayPaymentId: result.razorpay_payment_id,
              razorpaySignature: result.razorpay_signature,
            }).then(({ data }) => {
              if (settled) return;
              if (data.status !== "Success") {
                rejectOnce(new Error("Payment verification did not succeed. Please retry."));
                return;
              }
              settled = true;
              resolve(data);
            }).catch((error: unknown) => {
              rejectOnce(error instanceof Error
                ? error
                : new Error("Unable to verify the payment. Please retry."));
            });
          },
          modal: {
            ondismiss: () => {
              if (!verificationStarted) {
                rejectOnce(new Error("Payment was cancelled. You can try again."));
              }
            },
          },
          theme: {
            color: "#2563eb",
          },
        });

        checkout.on("payment.failed", (failure) => {
          const paymentId = failure.error.metadata?.payment_id;
          const orderId = failure.error.metadata?.order_id ?? order.orderId;
          const message = failure.error.description || "Payment failed. Please retry.";

          if (!paymentId) {
            rejectOnce(new Error(message));
            return;
          }

          void api.post<PaymentRecord>("/payments/failures", {
            billId: numericBillId,
            razorpayOrderId: orderId,
            razorpayPaymentId: paymentId,
          }).then(() => {
            rejectOnce(new Error(message));
          }).catch((error: unknown) => {
            const detail = error instanceof Error ? ` ${error.message}` : "";
            rejectOnce(new Error(`${message} The failed attempt could not be saved.${detail}`));
          });
        });

        checkout.open();
      });

      paidBills.add(requestKey);
      return payment;
    } finally {
      activeBills.delete(requestKey);
    }
  };
}
