import {
  expandRequirements,
  sendLowStockAlertEmails,
  TriggeredAlert,
} from "@/app/services/inventoryService";
import productsModel from "@/app/modals/productsModel";
import inventoryMovementModel from "@/app/modals/inventoryMovementModel";
import mongoose from "mongoose";

/**
 * Legacy helper retained for backward compatibility.
 * New callers should use deductInventoryForOrder / deductInventoryForSubscription
 * from @/app/services/inventoryService for full idempotency and package BOM support.
 */
export async function decreaseStock(cart: any[]) {
  if (!Array.isArray(cart) || cart.length === 0) return;

  const requirements = await expandRequirements({ cart });
  const alerts: TriggeredAlert[] = [];

  for (const req of requirements) {
    const product: any = await productsModel.findById(req.productId).lean();
    if (!product) continue;

    const variant = product.variations?.find(
      (v: any) => (v.name || "") === req.variantName
    );
    const attribute = variant?.attributes?.find(
      (a: any) => a.name === req.attributeName
    );
    if (!variant || !attribute) continue;

    const previousStock = Number(attribute.stock) || 0;
    const actualDecrement = Math.min(previousStock, req.quantity);
    const newStock = Math.max(0, previousStock - actualDecrement);
    const soldWhileOutOfStock = previousStock < req.quantity;

    if (actualDecrement > 0) {
      await productsModel.findOneAndUpdate(
        { _id: req.productId },
        {
          $inc: {
            "variations.$[v].attributes.$[a].stock": -actualDecrement,
          },
        },
        {
          arrayFilters: [
            { "v.name": variant.name },
            { "a.name": attribute.name },
          ],
        }
      );
    }

    await inventoryMovementModel.create({
      productId: new mongoose.Types.ObjectId(req.productId),
      productTitle: req.productTitle,
      variantName: req.variantName,
      attributeName: req.attributeName,
      type: req.type,
      delta: -req.quantity,
      previousStock,
      newStock,
      soldWhileOutOfStock,
      sourceType: "order",
      performedBy: "system",
    });

    const threshold =
      typeof attribute.lowStockThreshold === "number"
        ? attribute.lowStockThreshold
        : null;
    if (
      (newStock === 0 && !attribute.outOfStockAlertSent) ||
      (threshold !== null && newStock <= threshold && !attribute.lowStockAlertSent)
    ) {
      alerts.push({
        productId: req.productId,
        productTitle: req.productTitle,
        itemType: req.itemType,
        variantName: req.variantName,
        attributeName: req.attributeName,
        previousStock,
        newStock,
        lowStockThreshold: threshold,
        severity: newStock === 0 ? "out_of_stock" : "low_stock",
        soldWhileOutOfStock,
      });
    }
  }

  if (alerts.length > 0) {
    await sendLowStockAlertEmails(alerts).catch((err) =>
      console.error("[decreaseStock] Alert email error:", err)
    );
  }
}
