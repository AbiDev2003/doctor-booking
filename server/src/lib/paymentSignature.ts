import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verifies Razorpay checkout and webhook signatures.
 * Checkout signs `orderId|paymentId`; webhooks sign the raw request body.
 * Compare equal-length buffers with `timingSafeEqual`; invalid signatures return false.
 * The webhook route must preserve the raw body for verification.
 */

/** `HMAC_SHA256(secret, orderId + "|" + paymentId)` as lowercase hex — the checkout signature. */
export function computePaymentSignature(secret: string, orderId: string, paymentId: string): string {
  return createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
}

function safeEquals(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** True when the browser-submitted triple carries the genuine checkout signature. */
export function verifyPaymentSignature(input: {
  readonly secret: string;
  readonly orderId: string;
  readonly paymentId: string;
  readonly signature: string;
}): boolean {
  if (input.signature.length !== 64) return false;
  return safeEquals(computePaymentSignature(input.secret, input.orderId, input.paymentId), input.signature);
}

/** True when the webhook's `X-Razorpay-Signature` matches `HMAC_SHA256(secret, rawBody)`. */
export function verifyWebhookSignature(input: {
  readonly secret: string;
  readonly rawBody: Buffer;
  readonly signature: string;
}): boolean {
  if (input.signature.length !== 64) return false;
  const expected = createHmac("sha256", input.secret).update(input.rawBody).digest("hex");
  return safeEquals(expected, input.signature);
}
