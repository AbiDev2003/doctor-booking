import { Router } from "express";
import type { Request, Response } from "express";
import { $Enums } from "../generated/prisma/client.js";
import { config } from "../config.js";
import { AppError } from "../lib/appError.js";
import { logger } from "../lib/logger.js";
import { getClientIp } from "../lib/clientIp.js";
import { verifyPaymentSignature, verifyWebhookSignature } from "../lib/paymentSignature.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { getRequestId } from "../middleware/requestId.js";
import {
  collectOfflinePaymentSchema,
  completeHandBackSchema,
  createPaymentOrderSchema,
  outstandingPaymentsQuerySchema,
  refundIdParamSchema,
  verifyPaymentSchema,
  voidOfflinePaymentSchema,
} from "../schemas/payments.js";
import { createPaymentOrder } from "../services/payments/paymentOrder.service.js";
import { convertPayment } from "../services/payments/paymentConvert.service.js";
import { collectOfflinePayment, voidOfflinePayment } from "../services/payments/offlinePayment.service.js";
import { listOutstandingPayments } from "../services/payments/outstandingPayments.service.js";
import { listPatientPayments } from "../services/payments/patientPayments.service.js";
import {
  completeDeskHandBack,
  kickRefundWorker,
  listPendingDeskHandBacks,
  retryFailedRefund,
} from "../services/payments/refund.service.js";
import type { ActorContext } from "../services/doctors/doctor.service.js";

/**
 * Online and desk payment routes.
 * Patients create orders and verify payments; STAFF/ADMIN record offline payments, and only ADMIN can retry failed refunds.
 * Verify and webhook requests share one conversion service; signatures are checked before conversion.
 * The server derives the actor and amount; clients never submit a price.
 */
export const paymentsRouter = Router();

/**
 * Handles Razorpay webhooks without session auth; verify the signature against the raw body and webhook secret.
 * Register before router-wide `requireAuth`.
 * Acknowledge valid business rejections with 200 to stop futile retries; surface infrastructure failures as 500.
 */
paymentsRouter.post("/webhook", async (req, res, next) => {
  try {
    const secret = config.RAZORPAY_WEBHOOK_SECRET;
    if (secret === undefined) {
      throw new AppError(503, "WEBHOOK_NOT_CONFIGURED", "Webhook verification is not configured.");
    }

    const rawBody = req.body;
    if (!Buffer.isBuffer(rawBody)) {
      // Reached when the content-type was not application/json: nothing
      // signed a body, because nothing arrived as one.
      throw new AppError(400, "WEBHOOK_BODY_INVALID", "Webhook body must be the signed JSON payload.");
    }

    const signature = req.get("x-razorpay-signature") ?? "";
    if (!verifyWebhookSignature({ secret, rawBody, signature })) {
      throw new AppError(403, "WEBHOOK_SIGNATURE_INVALID", "Webhook signature mismatch.");
    }

    let event: { event?: unknown; payload?: { payment?: { entity?: { order_id?: unknown; id?: unknown } } } };
    try {
      event = JSON.parse(rawBody.toString("utf8")) as typeof event;
    } catch {
      logger.warn("razorpay webhook arrived with an unparsable body");
      res.json({ status: "ignored" });
      return;
    }

    if (event.event !== "order.paid") {
      // Acknowledge events we do not act on so Razorpay stops redelivering them.
      res.json({ status: "ignored" });
      return;
    }

    const entity = event.payload?.payment?.entity;
    const orderId = typeof entity?.order_id === "string" ? entity.order_id : null;
    const paymentId = typeof entity?.id === "string" ? entity.id : null;
    if (orderId === null || paymentId === null) {
      logger.warn({ event: event.event }, "order.paid webhook without order/payment ids");
      res.json({ status: "ignored" });
      return;
    }

    try {
      await convertPayment({
        orderId,
        gatewayPaymentId: paymentId,
        actor: { name: "system" },
        ...requestMeta(req, res),
      });
      kickRefundWorker();
      res.json({ status: "processed" });
    } catch (err) {
      if (err instanceof AppError) {
        // Signature-valid but not convertible: 200 ends the retry loop; the
        // log carries the reason and the settlement has queued any refund.
        logger.warn({ code: err.code, orderId, paymentId }, "webhook conversion rejected");
        kickRefundWorker();
        res.json({ status: "rejected", code: err.code });
        return;
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

paymentsRouter.use(requireAuth);

const patientOnly = requireRole($Enums.UserRole.PATIENT);
const staffOnly = requireRole($Enums.UserRole.ADMIN, $Enums.UserRole.STAFF);
const adminOnly = requireRole($Enums.UserRole.ADMIN);

/** The `req.user` behind `requireAuth`, or a 401 if a future route miswires (pattern: routes/appointments.ts). */
function authenticatedUser(req: Request): NonNullable<Request["user"]> {
  if (!req.user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication required");
  }
  return req.user;
}

function actorOf(req: Request): ActorContext {
  const user = authenticatedUser(req);
  return { id: user.id, role: user.role, name: user.name };
}

/** Every mutation carries §20's ip/requestId; assembled once per route. */
function requestMeta(req: Request, res: Response): { ip: string | null; requestId: string } {
  return { ip: getClientIp(req), requestId: getRequestId(res) };
}

/** GET /mine — the signed-in patient's own payments and refunds (Day 30, §27). */
paymentsRouter.get("/mine", patientOnly, async (req, res, next) => {
  try {
    const result = await listPatientPayments({ patientId: authenticatedUser(req).id });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/** POST /offline/collect — record money taken at the desk for an existing booking. */
paymentsRouter.post("/offline/collect", staffOnly, async (req, res, next) => {
  try {
    const body = collectOfflinePaymentSchema.parse(req.body);
    const payment = await collectOfflinePayment({
      actor: actorOf(req),
      appointmentId: body.appointmentId,
      method: body.method,
      amountPaise: body.amountPaise,
      ...requestMeta(req, res),
    });
    res.json({ message: "Pay-at-clinic payment recorded.", payment });
  } catch (err) {
    next(err);
  }
});

/** POST /offline/void — write off an unpaid receivable (reason required). */
paymentsRouter.post("/offline/void", staffOnly, async (req, res, next) => {
  try {
    const body = voidOfflinePaymentSchema.parse(req.body);
    const payment = await voidOfflinePayment({
      actor: actorOf(req),
      appointmentId: body.appointmentId,
      reason: body.reason,
      ...requestMeta(req, res),
    });
    res.json({ message: "Unpaid pay-at-clinic payment voided.", payment });
  } catch (err) {
    next(err);
  }
});

/** GET /outstanding — unpaid receivables, overdue first (ADMIN + STAFF). */
paymentsRouter.get("/outstanding", staffOnly, async (req, res, next) => {
  try {
    const query = outstandingPaymentsQuerySchema.parse(req.query);
    res.json(await listOutstandingPayments({ limit: query.limit }));
  } catch (err) {
    next(err);
  }
});

/** GET /refunds/desk-hand-backs — the staff queue of physical refunds owed. */
paymentsRouter.get("/refunds/desk-hand-backs", staffOnly, async (_req, res, next) => {
  try {
    const handBacks = await listPendingDeskHandBacks();
    res.json({ handBacks });
  } catch (err) {
    next(err);
  }
});

/** POST /refunds/:id/hand-back — record the CASH/UPI paid back to the patient. */
paymentsRouter.post("/refunds/:id/hand-back", staffOnly, async (req, res, next) => {
  try {
    const { id } = refundIdParamSchema.parse(req.params);
    const { method } = completeHandBackSchema.parse(req.body);
    const refund = await completeDeskHandBack({
      refundId: id,
      method,
      actor: actorOf(req),
      ...requestMeta(req, res),
    });
    res.json({ message: "Refund handed back.", refund });
  } catch (err) {
    next(err);
  }
});

/** POST /refunds/:id/retry — ADMIN puts a FAILED gateway refund back in the worker queue. */
paymentsRouter.post("/refunds/:id/retry", adminOnly, async (req, res, next) => {
  try {
    const { id } = refundIdParamSchema.parse(req.params);
    const refund = await retryFailedRefund({
      refundId: id,
      actor: actorOf(req),
      ...requestMeta(req, res),
    });
    kickRefundWorker();
    res.json({ message: "Refund retry queued.", refund });
  } catch (err) {
    next(err);
  }
});

/** POST /orders — §8.6's seat hold + the gateway order the checkout opens with (§17 step 1). */
paymentsRouter.post("/orders", patientOnly, async (req, res, next) => {
  try {
    const { slotId } = createPaymentOrderSchema.parse(req.body);
    const order = await createPaymentOrder({ actor: actorOf(req), slotId, ...requestMeta(req, res) });
    res.status(201).json({ message: "Payment order created.", order });
  } catch (err) {
    next(err);
  }
});

/** POST /verify — §17 steps 3–5 from the browser's side of the checkout. */
paymentsRouter.post("/verify", patientOnly, async (req, res, next) => {
  try {
    const body = verifyPaymentSchema.parse(req.body);

    const keySecret = config.RAZORPAY_KEY_SECRET;
    if (keySecret === undefined) {
      // No secret, no verification — same honest 503 as the order route, and
      // the webhook (which needs a different secret) is no substitute for it.
      throw new AppError(503, "PAYMENTS_NOT_CONFIGURED", "Online payments are not configured yet.");
    }

    // §17 step 3, literally: recompute HMAC_SHA256(secret, order_id + "|" +
    // payment_id) and compare — the browser's word is never the proof.
    const genuine = verifyPaymentSignature({
      secret: keySecret,
      orderId: body.razorpay_order_id,
      paymentId: body.razorpay_payment_id,
      signature: body.razorpay_signature,
    });
    if (!genuine) {
      throw new AppError(400, "PAYMENT_SIGNATURE_INVALID", "The payment could not be verified.");
    }

    const actor = actorOf(req);
    const appointment = await convertPayment({
      orderId: body.razorpay_order_id,
      gatewayPaymentId: body.razorpay_payment_id,
      expectedPatientId: actor.id,
      actor,
      ...requestMeta(req, res),
    });
    kickRefundWorker();
    res.json({ message: "Payment verified.", appointment });
  } catch (err) {
    kickRefundWorker();
    next(err);
  }
});
