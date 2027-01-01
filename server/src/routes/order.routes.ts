import { Router, Request, Response, NextFunction } from "express";
import {
  createOrderFromCart,
  listUserOrders,
  listAllOrders,
  getOrderById,
  cancelOrder,
  updateOrderStatus,
  allocateOrderVariant,
} from "../services/order.service.js";
import { requireAuth } from "../middleware/auth.js";
import { requireAdmin } from "../middleware/auth.js";
import { validateParams } from "../middleware/validate.js";
import { uploadProductImages } from "../middleware/upload.js";
import {
  uploadReturnDamageImages,
  submitReturnRequest,
  reviewReturnRequest,
} from "../services/order-return.service.js";
import { ORDER_STATUSES, type OrderStatus } from "../types/index.js";
import { z } from "zod";

const router = Router();

// All order routes require authentication
router.use(requireAuth);

// Create order from cart
router.post("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: "User not authenticated" });
    }

    const {
      shippingAddress,
      billingAddress,
      email,
      phone,
      notes,
      paymentMethod,
      couponCode,
      confirmPriceChanges,
      expectedTotal,
      idempotencyKey,
    } = req.body;

    const resolvedIdempotencyKey =
      (typeof idempotencyKey === "string" && idempotencyKey.trim()) ||
      (typeof req.headers["idempotency-key"] === "string" && req.headers["idempotency-key"].trim()) ||
      (typeof req.headers["x-idempotency-key"] === "string" && req.headers["x-idempotency-key"].trim()) ||
      undefined;

    if (!resolvedIdempotencyKey) {
      return res.status(400).json({
        success: false,
        error: "Missing required idempotency key. Please provide an idempotency key (idempotencyKey in body or Idempotency-Key header) to ensure safe order placement.",
      });
    }

    if (!shippingAddress || !email || !phone) {
      return res.status(400).json({
        success: false,
        error: "Missing required fields: shippingAddress, email, phone",
      });
    }

    const order = await createOrderFromCart(userId, {
      shipping_address: shippingAddress,
      billing_address: billingAddress,
      phone_number: phone,
      email,
      notes,
      payment_method: paymentMethod || "razorpay",
      couponCode,
      confirmPriceChanges: Boolean(confirmPriceChanges),
      expectedTotal: typeof expectedTotal === "number" ? expectedTotal : (expectedTotal ? Number(expectedTotal) : undefined),
      idempotencyKey: resolvedIdempotencyKey,
    });

    return res.json({ success: true, data: order });
  } catch (error) {
    next(error);
    return;
  }
});

// Get user's orders
router.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: "User not authenticated" });
    }

    const orders = await listUserOrders(userId);
    return res.json({ success: true, data: orders });
  } catch (error) {
    next(error);
    return;
  }
});

// Admin: List all customer orders (must precede /:orderId)
router.get("/admin/all", requireAdmin, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = typeof req.query.status === "string" && req.query.status !== "all" ? req.query.status : undefined;
    const paymentStatus = typeof req.query.paymentStatus === "string" ? req.query.paymentStatus : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const { orders, total } = await listAllOrders({ status, paymentStatus, search }, { limit, offset });
    return res.json({ success: true, data: orders, meta: { total, limit, offset } });
  } catch (error) {
    next(error);
    return;
  }
});

// Get specific order by ID
router.get(
  "/:orderId",
  validateParams(z.object({ orderId: z.string() })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      const isAdmin = req.user?.role === "admin";
      if (!userId) {
        return res.status(401).json({ success: false, error: "User not authenticated" });
      }

      const { orderId } = req.params;
      const order = await getOrderById(userId, orderId, isAdmin);
      return res.json({ success: true, data: order });
    } catch (error) {
      next(error);
      return;
    }
  }
);

// Cancel order
router.post(
  "/:orderId/cancel",
  validateParams(z.object({ orderId: z.string() })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, error: "User not authenticated" });
      }

      const { orderId } = req.params;
      const order = await cancelOrder(userId, orderId);
      return res.json({ success: true, data: order });
    } catch (error) {
      next(error);
      return;
    }
  }
);

// Customer: Request return for a delivered damaged product (with damage photos)
router.post(
  "/:orderId/return-request",
  validateParams(z.object({ orderId: z.string() })),
  uploadProductImages.array("images", 5),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, error: "User not authenticated" });
      }

      const { orderId } = req.params;
      const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      const imageUrls = await uploadReturnDamageImages(orderId, files);
      const returnRequest = await submitReturnRequest(userId, orderId, { reason, imageUrls });
      return res.status(201).json({ success: true, data: returnRequest });
    } catch (error) {
      next(error);
      return;
    }
  }
);

// Admin: Approve or decline a return request
router.patch(
  "/admin/:orderId/return-request",
  requireAdmin,
  validateParams(z.object({ orderId: z.string() })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { orderId } = req.params;
      const { decision, adminNote } = req.body ?? {};
      if (decision !== "approved" && decision !== "rejected") {
        return res.status(400).json({
          success: false,
          error: "Decision must be 'approved' or 'rejected'.",
        });
      }

      const result = await reviewReturnRequest(orderId, req.user?.id, { decision, adminNote });
      return res.json({ success: true, data: result });
    } catch (error) {
      next(error);
      return;
    }
  }
);

// Admin: Update order status
router.patch(
  "/admin/:orderId/status",
  requireAdmin,
  validateParams(z.object({ orderId: z.string() })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { orderId } = req.params;
      const { status, trackingNumber } = req.body;

      console.log('Admin order status update:', { orderId, status, trackingNumber });

      if (!status || !(ORDER_STATUSES as readonly string[]).includes(status)) {
        return res.status(400).json({
          success: false,
          error: `Invalid status. Must be one of: ${ORDER_STATUSES.join(", ")}`,
        });
      }

      const order = await updateOrderStatus(orderId, status as OrderStatus, trackingNumber, req.user?.id);
      return res.json({ success: true, data: order });
    } catch (error) {
      next(error);
      return;
    }
  }
);

// Admin: Allocate variant for seller-random assortment
router.patch(
  "/admin/:orderId/allocate-variant",
  requireAdmin,
  validateParams(z.object({ orderId: z.string() })),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { orderId } = req.params;
      const { itemIndex, materialCode, variantSku } = req.body;

      if (typeof itemIndex !== "number" || !materialCode || !variantSku) {
        return res.status(400).json({
          success: false,
          error: "itemIndex (number), materialCode (string), and variantSku (string) are required",
        });
      }

      const order = await allocateOrderVariant(
        orderId,
        itemIndex,
        String(materialCode),
        String(variantSku),
        req.user?.id
      );

      return res.json({ success: true, data: order });
    } catch (error) {
      next(error);
      return;
    }
  }
);

export default router;
