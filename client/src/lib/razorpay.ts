import type { PaymentOrder } from "./api";

/**
 * Browser-side Razorpay Checkout integration.
 * Checkout loads on demand and returns the gateway response or `"dismissed"`.
 * Only the server verifies payment and creates the appointment.
 */

/** Checkout result: the gateway response or `"dismissed"`; dismissal does not indicate payment status. */
export type CheckoutResult = CheckoutSuccess | "dismissed";

/** Razorpay response fields passed unchanged for server-side signature verification. */
export interface CheckoutSuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

/** The subset of checkout.js options this app uses — nothing speculative. */
interface RazorpayCheckoutOptions {
  key: string;
  order_id: string;
  name?: string;
  handler?: (response: CheckoutSuccess) => void;
  modal?: { ondismiss?: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => { open: () => void };
  }
}

const CHECKOUT_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

/** The single in-flight load, shared by every tap on the page. */
let checkoutScript: Promise<void> | null = null;

function loadCheckoutScript(): Promise<void> {
  if (!checkoutScript) {
    checkoutScript = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = CHECKOUT_SCRIPT_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        // Cleared so a transient failure does not poison every future tap.
        checkoutScript = null;
        reject(new Error("The payment window failed to load. Check your connection and try again."));
      };
      document.body.appendChild(script);
    });
  }
  return checkoutScript;
}

/**
 * Opens Checkout and resolves with the gateway response or `"dismissed"`.
 * The caller must verify payment on the server; closing the modal proves nothing.
 * Success and dismiss callbacks can both fire, so the promise settles once.
 */
export async function openRazorpayCheckout(
  order: PaymentOrder,
  options: { merchantName?: string } = {},
): Promise<CheckoutResult> {
  await loadCheckoutScript();

  const Checkout = window.Razorpay;
  if (!Checkout) {
    throw new Error("The payment window failed to load. Try again.");
  }

  return new Promise<CheckoutResult>((resolve) => {
    let settled = false;
    const settle = (outcome: CheckoutResult): void => {
      if (!settled) {
        settled = true;
        resolve(outcome);
      }
    };

    const checkout = new Checkout({
      key: order.keyId,
      order_id: order.orderId,
      ...(options.merchantName !== undefined && { name: options.merchantName }),
      handler: (response) => settle(response),
      modal: { ondismiss: () => settle("dismissed") },
    });
    checkout.open();
  });
}
