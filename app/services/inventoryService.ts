import mongoose from "mongoose";
import productsModel from "@/app/modals/productsModel";
import packageModel from "@/app/modals/packageModel";
import ordersModel from "@/app/modals/ordersModel";
import subscriptionsModel from "@/app/modals/subscriptionsModel";
import inventoryMovementModel, {
  InventoryMovementType,
  InventorySourceType,
} from "@/app/modals/inventoryMovementModel";
import settingsModel from "@/app/modals/settingsModel";
import { sendMail } from "@/lib/email";

export interface InventorySettings {
  alertsEnabled: boolean;
  alertRecipientEmails: string[];
  autoRestockOnReturn: boolean;
}

export interface FulfillmentItemRef {
  productId: string;
  variantName?: string;
  attributeName?: string;
  quantity: number;
}

export interface OrderFulfillmentRule {
  id: string;
  name: string;
  enabled: boolean;
  conditions: {
    packageIds?: string[];
    productIds?: string[];
    minTotalCartQty?: number;
    edition?: "all" | "ar" | "en";
    onlyWhenGift?: boolean;
    outletMode?: "all" | "outlet_only" | "standard_only";
  };
  action: "replace" | "add" | "skip";
  item?: FulfillmentItemRef;
  quantityMode?: "fixed" | "per_matching_qty";
}

export interface OrderFulfillmentSlot {
  id: string;
  name: string;
  enabled: boolean;
  appliesToOrders: boolean;
  appliesToNewSubscriptions: boolean;
  defaultItem: FulfillmentItemRef | null;
  rules: OrderFulfillmentRule[];
}

export interface ResolvedFulfillmentItem {
  slotId?: string;
  slotName?: string;
  productId: string;
  productTitle: string;
  itemType: string;
  variantName: string;
  attributeName: string;
  quantity: number;
}

export interface StockRequirement {
  productId: string;
  productTitle: string;
  itemType: string;
  variantName: string;
  attributeName: string;
  quantity: number;
  type: InventoryMovementType;
  packageId?: string;
}

export interface TriggeredAlert {
  productId: string;
  productTitle: string;
  itemType: string;
  variantName: string;
  attributeName: string;
  previousStock: number;
  newStock: number;
  lowStockThreshold: number | null;
  severity: "low_stock" | "out_of_stock";
  soldWhileOutOfStock: boolean;
}

const DEFAULT_SETTINGS: InventorySettings = {
  alertsEnabled: true,
  alertRecipientEmails: [
    process.env.ADMIN_ALERT_EMAIL || "orders@shopwifeyforlifey.com",
  ],
  autoRestockOnReturn: false,
};

export function escapeHtml(input: unknown): string {
  const str = String(input ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function getInventorySettings(): Promise<InventorySettings> {
  try {
    const doc = await settingsModel
      .findOne({ key: "inventory_settings" })
      .lean<{ value?: Partial<InventorySettings> }>();
    const val = doc?.value || {};
    const emails = Array.isArray(val.alertRecipientEmails)
      ? val.alertRecipientEmails
        .map((e) => String(e || "").trim())
        .filter(Boolean)
      : DEFAULT_SETTINGS.alertRecipientEmails;

    return {
      alertsEnabled:
        typeof val.alertsEnabled === "boolean"
          ? val.alertsEnabled
          : DEFAULT_SETTINGS.alertsEnabled,
      alertRecipientEmails:
        emails.length > 0 ? emails : DEFAULT_SETTINGS.alertRecipientEmails,
      autoRestockOnReturn:
        typeof val.autoRestockOnReturn === "boolean"
          ? val.autoRestockOnReturn
          : DEFAULT_SETTINGS.autoRestockOnReturn,
    };
  } catch (err) {
    console.error("[InventoryService] Failed to load settings:", err);
    return DEFAULT_SETTINGS;
  }
}

export async function getOrderFulfillmentRules(): Promise<OrderFulfillmentSlot[]> {
  try {
    const doc = await settingsModel
      .findOne({ key: "inventory_order_rules" })
      .lean<{ value?: { slots?: OrderFulfillmentSlot[] } }>();
    const slots = doc?.value?.slots;
    return Array.isArray(slots) ? slots : [];
  } catch (err) {
    console.error("[InventoryService] Failed to load order fulfillment rules:", err);
    return [];
  }
}

/**
 * Evaluate configured order-level fulfillment slots (e.g. Box, Thank You Card)
 * against a shop order or new subscription context.
 */
export async function resolveOrderFulfillmentItems(params: {
  sourceType: "order" | "subscription";
  process?: "new" | "renew" | "upgrade" | string;
  cart?: any[];
  packageId?: string;
  edition?: "ar" | "en" | string;
  isGift?: boolean;
  giftCardName?: string;
  isOutlet?: boolean;
}): Promise<ResolvedFulfillmentItem[]> {
  // Never apply order-level fulfillment items on subscription renewals or upgrades
  if (params.sourceType === "subscription") {
    const effectiveProcess = params.process || "new";
    if (effectiveProcess !== "new") {
      return [];
    }
  }

  const slots = await getOrderFulfillmentRules();
  if (!slots.length) return [];

  const cart = Array.isArray(params.cart) ? params.cart : [];
  const totalCartQty = cart.reduce(
    (sum, item) => sum + Math.max(1, Number(item?.quantity) || 1),
    0
  );
  const cartProductQtyMap = new Map<string, number>();
  for (const item of cart) {
    const pid = item?.productId?.toString();
    if (!pid) continue;
    cartProductQtyMap.set(
      pid,
      (cartProductQtyMap.get(pid) || 0) + Math.max(1, Number(item?.quantity) || 1)
    );
  }

  const effectivePackageId = params.packageId ? String(params.packageId) : "";
  const effectiveEdition = params.edition === "ar" ? "ar" : "en";
  const effectiveGift = Boolean(params.isGift || params.giftCardName);
  const effectiveOutlet = Boolean(params.isOutlet);

  interface RawSlotPick {
    slotId: string;
    slotName: string;
    item: FulfillmentItemRef;
  }

  const rawPicks: RawSlotPick[] = [];

  for (const slot of slots) {
    if (!slot || slot.enabled === false) continue;
    if (params.sourceType === "order" && slot.appliesToOrders === false) continue;
    if (
      params.sourceType === "subscription" &&
      slot.appliesToNewSubscriptions === false
    ) {
      continue;
    }

    let baseItem: FulfillmentItemRef | null = slot.defaultItem
      ? {
        ...slot.defaultItem,
        quantity: Math.max(1, Math.floor(Number(slot.defaultItem.quantity) || 1)),
      }
      : null;
    let baseOverridden = false;
    const extraItems: FulfillmentItemRef[] = [];

    const rules = Array.isArray(slot.rules) ? slot.rules : [];
    for (const rule of rules) {
      if (!rule || rule.enabled === false) continue;
      const cond = rule.conditions || {};

      let matchedQty = 0;

      // 1. Package condition
      const pkgIds = Array.isArray(cond.packageIds)
        ? cond.packageIds.filter(Boolean).map(String)
        : [];
      if (pkgIds.length > 0) {
        if (!effectivePackageId || !pkgIds.includes(effectivePackageId)) {
          continue;
        }
        matchedQty = Math.max(matchedQty, 1);
      }

      // 2. Product condition
      const prodIds = Array.isArray(cond.productIds)
        ? cond.productIds.filter(Boolean).map(String)
        : [];
      if (prodIds.length > 0) {
        let sumMatchedProducts = 0;
        for (const pid of prodIds) {
          sumMatchedProducts += cartProductQtyMap.get(pid) || 0;
        }
        if (sumMatchedProducts <= 0) {
          continue;
        }
        matchedQty = sumMatchedProducts;
      }

      // 3. Min total cart qty condition
      if (
        typeof cond.minTotalCartQty === "number" &&
        cond.minTotalCartQty > 0 &&
        totalCartQty < cond.minTotalCartQty
      ) {
        continue;
      }

      // 4. Edition condition
      if (cond.edition && cond.edition !== "all") {
        if (cond.edition !== effectiveEdition) continue;
      }

      // 5. Gift condition
      if (cond.onlyWhenGift && !effectiveGift) {
        continue;
      }

      // 6. Outlet condition
      if (cond.outletMode === "outlet_only" && !effectiveOutlet) continue;
      if (cond.outletMode === "standard_only" && effectiveOutlet) continue;

      const multiplier =
        rule.quantityMode === "per_matching_qty" ? Math.max(1, matchedQty || 1) : 1;

      if (rule.action === "skip") {
        if (!baseOverridden) {
          baseItem = null;
          baseOverridden = true;
        }
      } else if (rule.action === "replace" && rule.item?.productId) {
        if (!baseOverridden) {
          const qty =
            Math.max(1, Math.floor(Number(rule.item.quantity) || 1)) * multiplier;
          baseItem = { ...rule.item, quantity: qty };
          baseOverridden = true;
        }
      } else if (rule.action === "add" && rule.item?.productId) {
        const qty =
          Math.max(1, Math.floor(Number(rule.item.quantity) || 1)) * multiplier;
        extraItems.push({ ...rule.item, quantity: qty });
      }
    }

    if (baseItem && baseItem.productId) {
      rawPicks.push({ slotId: slot.id, slotName: slot.name, item: baseItem });
    }
    for (const extra of extraItems) {
      rawPicks.push({ slotId: slot.id, slotName: slot.name, item: extra });
    }
  }

  if (rawPicks.length === 0) return [];

  const productIds = Array.from(
    new Set(
      rawPicks
        .map((p) => p.item.productId?.toString())
        .filter((id): id is string =>
          Boolean(id && mongoose.Types.ObjectId.isValid(id))
        )
    )
  );
  if (productIds.length === 0) return [];

  const dbProducts = await productsModel
    .find({ _id: { $in: productIds } })
    .lean();
  const productMap = new Map<string, any>(
    dbProducts.map((p: any) => [p._id.toString(), p])
  );

  const resolvedList: ResolvedFulfillmentItem[] = [];
  for (const pick of rawPicks) {
    const prod = productMap.get(pick.item.productId.toString());
    if (!prod) continue;
    const resolved = resolveVariantAndAttribute(
      prod,
      pick.item.variantName,
      pick.item.attributeName
    );
    if (!resolved) continue;

    resolvedList.push({
      slotId: pick.slotId,
      slotName: pick.slotName,
      productId: prod._id.toString(),
      productTitle: prod.title || "Item",
      itemType: prod.itemType || "packaging",
      variantName: resolved.variant.name || "",
      attributeName: resolved.attribute.name,
      quantity: Math.max(1, Math.floor(Number(pick.item.quantity) || 1)),
    });
  }

  return resolvedList;
}

function resolveVariantAndAttribute(
  product: any,
  variantName?: string,
  attributeName?: string
): { variant: any; attribute: any } | null {
  if (!product || !Array.isArray(product.variations) || product.variations.length === 0) {
    return null;
  }

  const variant = variantName
    ? product.variations.find((v: any) => v.name === variantName) ||
    product.variations[0]
    : product.variations[0];

  if (!variant || !Array.isArray(variant.attributes) || variant.attributes.length === 0) {
    return null;
  }

  const attribute = attributeName
    ? variant.attributes.find((a: any) => a.name === attributeName) ||
    variant.attributes[0]
    : variant.attributes[0];

  if (!attribute) return null;
  return { variant, attribute };
}

async function expandProductBundle(
  product: any,
  multiplier: number,
  requirements: StockRequirement[],
  visited: Set<string>,
  depth: number,
  packageId?: string
): Promise<void> {
  if (depth > 2) return;
  const prodIdStr = product._id.toString();
  if (visited.has(prodIdStr)) return;
  visited.add(prodIdStr);

  const components = Array.isArray(product.bundleComponents)
    ? product.bundleComponents
    : [];
  if (components.length === 0) return;

  const compIds = components
    .map((c: any) => c.productId?.toString())
    .filter((id: string | undefined): id is string =>
      Boolean(id && mongoose.Types.ObjectId.isValid(id))
    );
  if (compIds.length === 0) return;

  const compProducts = await productsModel.find({ _id: { $in: compIds } }).lean();
  const compMap = new Map<string, any>(
    compProducts.map((p: any) => [p._id.toString(), p])
  );

  for (const comp of components) {
    const cid = comp.productId?.toString();
    if (!cid) continue;
    const targetProduct = compMap.get(cid);
    if (!targetProduct) continue;

    const resolved = resolveVariantAndAttribute(
      targetProduct,
      comp.variantName,
      comp.attributeName
    );
    if (!resolved) continue;

    const qty = Math.max(1, Number(comp.quantity) || 1) * multiplier;
    requirements.push({
      productId: targetProduct._id.toString(),
      productTitle: targetProduct.title || "Item",
      itemType: targetProduct.itemType || "product",
      variantName: resolved.variant.name || "",
      attributeName: resolved.attribute.name,
      quantity: qty,
      type: packageId ? "package_sale" : "bundle_component_sale",
      packageId,
    });

    await expandProductBundle(
      targetProduct,
      qty,
      requirements,
      new Set(visited),
      depth + 1,
      packageId
    );
  }
}

export async function expandRequirements(params: {
  cart?: any[];
  packageId?: string;
  packageQuantity?: number;
  edition?: "ar" | "en" | string;
  isGift?: boolean;
  giftCardName?: string;
  isOutlet?: boolean;
  process?: "new" | "renew" | "upgrade" | string;
}): Promise<StockRequirement[]> {
  const rawReqs: StockRequirement[] = [];

  // 1. Expand standalone cart items + any composite bundleComponents
  if (Array.isArray(params.cart) && params.cart.length > 0) {
    const cartProductIds = Array.from(
      new Set(
        params.cart
          .map((item) => item?.productId?.toString())
          .filter((id): id is string =>
            Boolean(id && mongoose.Types.ObjectId.isValid(id))
          )
      )
    );
    const dbProducts = await productsModel
      .find({ _id: { $in: cartProductIds } })
      .lean();
    const productMap = new Map<string, any>(
      dbProducts.map((p: any) => [p._id.toString(), p])
    );

    for (const item of params.cart) {
      const pid = item?.productId?.toString();
      if (!pid) continue;
      const product = productMap.get(pid);
      if (!product) continue;

      const resolved = resolveVariantAndAttribute(
        product,
        item.variant?.name,
        item.attributes?.name
      );
      if (!resolved) continue;

      const qty = Math.max(1, Number(item.quantity) || 1);
      rawReqs.push({
        productId: product._id.toString(),
        productTitle: product.title || item.productName || "Product",
        itemType: product.itemType || "product",
        variantName: resolved.variant.name || "",
        attributeName: resolved.attribute.name,
        quantity: qty,
        type: "sale",
      });

      await expandProductBundle(product, qty, rawReqs, new Set(), 1);
    }
  }

  // 2. Expand Package Linked Products (inventoryComponents)
  if (params.packageId && mongoose.Types.ObjectId.isValid(params.packageId)) {
    const pkg: any = await packageModel.findById(params.packageId).lean();
    const components = Array.isArray(pkg?.inventoryComponents)
      ? pkg.inventoryComponents
      : [];

    if (components.length > 0) {
      const pkgQty = Math.max(1, Number(params.packageQuantity) || 1);
      const effectiveProcess = params.process || "new";
      const effectiveEdition = params.edition === "ar" ? "ar" : "en";
      const effectiveGift = Boolean(params.isGift || params.giftCardName);
      const effectiveOutlet = Boolean(params.isOutlet);

      const matchingComponents = components.filter((comp: any) => {
        const allowedProcesses =
          Array.isArray(comp.onlyOnProcess) && comp.onlyOnProcess.length > 0
            ? comp.onlyOnProcess
            : ["new"];
        if (!allowedProcesses.includes(effectiveProcess)) return false;

        if (comp.edition && comp.edition !== "all") {
          if (comp.edition !== effectiveEdition) return false;
        }

        if (comp.onlyWhenGift && !effectiveGift) return false;

        if (comp.outletMode === "outlet_only" && !effectiveOutlet) return false;
        if (comp.outletMode === "standard_only" && effectiveOutlet) return false;

        return true;
      });

      const compIds = Array.from(
        new Set(
          matchingComponents
            .map((c: any) => c.productId?.toString())
            .filter((id: string | undefined): id is string =>
              Boolean(id && mongoose.Types.ObjectId.isValid(id))
            )
        )
      );

      if (compIds.length > 0) {
        const compProducts = await productsModel
          .find({ _id: { $in: compIds } })
          .lean();
        const compMap = new Map<string, any>(
          compProducts.map((p: any) => [p._id.toString(), p])
        );

        for (const comp of matchingComponents) {
          const cid = comp.productId?.toString();
          if (!cid) continue;
          const targetProduct = compMap.get(cid);
          if (!targetProduct) continue;

          let targetVariantName: string | undefined = comp.variantName;
          let targetAttributeName: string | undefined = comp.attributeName;
          if (comp.variantSource === "edition" && Array.isArray(comp.optionMap)) {
            const mapped = comp.optionMap.find(
              (m: any) => m?.value === effectiveEdition
            );
            if (mapped?.attributeName) {
              targetVariantName = mapped.variantName ?? targetVariantName;
              targetAttributeName = mapped.attributeName;
            }
          }

          const resolved = resolveVariantAndAttribute(
            targetProduct,
            targetVariantName,
            targetAttributeName
          );
          if (!resolved) continue;

          const qty = Math.max(1, Number(comp.quantity) || 1) * pkgQty;
          rawReqs.push({
            productId: targetProduct._id.toString(),
            productTitle: targetProduct.title || "Item",
            itemType: targetProduct.itemType || "product",
            variantName: resolved.variant.name || "",
            attributeName: resolved.attribute.name,
            quantity: qty,
            type: "package_sale",
            packageId: params.packageId,
          });

          await expandProductBundle(
            targetProduct,
            qty,
            rawReqs,
            new Set(),
            1,
            params.packageId
          );
        }
      }
    }
  }

  // 3. Aggregate duplicate entries
  const aggregated = new Map<string, StockRequirement>();
  for (const req of rawReqs) {
    const key = `${req.productId}::${req.variantName}::${req.attributeName}::${req.type}`;
    const existing = aggregated.get(key);
    if (existing) {
      existing.quantity += req.quantity;
    } else {
      aggregated.set(key, { ...req });
    }
  }

  return Array.from(aggregated.values());
}

async function applyAtomicDeduction(
  req: StockRequirement,
  context: {
    sourceType: InventorySourceType;
    sourceId?: string;
    performedBy?: string;
    note?: string;
  }
): Promise<TriggeredAlert | null> {
  let previousStock = 0;
  let newStock = 0;
  let soldWhileOutOfStock = false;
  let lowStockThreshold: number | null = null;
  let lowStockAlertSent = false;
  let outOfStockAlertSent = false;

  // Atomic CAS loop (up to 3 attempts) to guarantee non-negative stock under concurrency
  // Never blocks checkout if stock is 0 or less than requested quantity.
  for (let attempt = 0; attempt < 3; attempt++) {
    const product: any = await productsModel.findById(req.productId).lean();
    if (!product) return null;

    const variant = product.variations?.find(
      (v: any) => (v.name || "") === req.variantName
    );
    const attribute = variant?.attributes?.find(
      (a: any) => a.name === req.attributeName
    );
    if (!variant || !attribute) return null;

    previousStock = Number(attribute.stock) || 0;
    lowStockThreshold =
      typeof attribute.lowStockThreshold === "number"
        ? attribute.lowStockThreshold
        : null;
    lowStockAlertSent = Boolean(attribute.lowStockAlertSent);
    outOfStockAlertSent = Boolean(attribute.outOfStockAlertSent);

    const actualDecrement = Math.min(previousStock, req.quantity);
    soldWhileOutOfStock = previousStock < req.quantity;
    newStock = Math.max(0, previousStock - actualDecrement);

    if (actualDecrement === 0) {
      // Stock is already 0 — keep selling without blocking, log & check alert
      break;
    }

    const updated = await productsModel.findOneAndUpdate(
      {
        _id: req.productId,
        variations: {
          $elemMatch: {
            name: variant.name,
            attributes: {
              $elemMatch: {
                name: attribute.name,
                stock: { $gte: actualDecrement },
              },
            },
          },
        },
      },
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
        new: true,
      }
    );

    if (updated) {
      break;
    }
  }

  // Record audit movement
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
    sourceType: context.sourceType,
    sourceId: context.sourceId,
    packageId: req.packageId
      ? new mongoose.Types.ObjectId(req.packageId)
      : undefined,
    performedBy: context.performedBy || "system",
    note:
      context.note ||
      (soldWhileOutOfStock
        ? `Sold while stock was insufficient (${previousStock} available, ${req.quantity} needed)`
        : undefined),
  });

  // Evaluate per-attribute alert rules
  const hitOutOfStock = newStock === 0 && !outOfStockAlertSent;
  const hitLowStock =
    lowStockThreshold !== null &&
    newStock <= lowStockThreshold &&
    !lowStockAlertSent;

  if (!hitOutOfStock && !hitLowStock) {
    return null;
  }

  const updateFields: Record<string, any> = {
    "variations.$[v].attributes.$[a].lastLowStockAlertAt": new Date(),
  };
  const matchGuard: Record<string, any> = { name: req.attributeName };

  if (hitOutOfStock) {
    updateFields["variations.$[v].attributes.$[a].outOfStockAlertSent"] = true;
    if (lowStockThreshold !== null) {
      updateFields["variations.$[v].attributes.$[a].lowStockAlertSent"] = true;
    }
    matchGuard.outOfStockAlertSent = { $ne: true };
  } else if (hitLowStock) {
    updateFields["variations.$[v].attributes.$[a].lowStockAlertSent"] = true;
    matchGuard.lowStockAlertSent = { $ne: true };
  }

  // Atomically claim alert flag so concurrent orders don't send duplicate emails
  const claimed = await productsModel.findOneAndUpdate(
    {
      _id: req.productId,
      variations: {
        $elemMatch: {
          name: req.variantName,
          attributes: { $elemMatch: matchGuard },
        },
      },
    },
    { $set: updateFields },
    {
      arrayFilters: [
        { "v.name": req.variantName },
        { "a.name": req.attributeName },
      ],
      new: true,
    }
  );

  if (!claimed) return null;

  return {
    productId: req.productId,
    productTitle: req.productTitle,
    itemType: req.itemType,
    variantName: req.variantName,
    attributeName: req.attributeName,
    previousStock,
    newStock,
    lowStockThreshold,
    severity: hitOutOfStock ? "out_of_stock" : "low_stock",
    soldWhileOutOfStock,
  };
}

export async function sendLowStockAlertEmails(
  alerts: TriggeredAlert[]
): Promise<void> {
  if (!alerts.length) return;

  const settings = await getInventorySettings();
  if (!settings.alertsEnabled || settings.alertRecipientEmails.length === 0) {
    return;
  }

  // Find which packages reference these alerted items for impact visibility
  const productIds = alerts.map((a) => new mongoose.Types.ObjectId(a.productId));
  const affectedPackages = await packageModel
    .find({ "inventoryComponents.productId": { $in: productIds } })
    .select("name inventoryComponents.productId")
    .lean();

  const packageImpactMap = new Map<string, string[]>();
  for (const pkg of affectedPackages as any[]) {
    for (const comp of pkg.inventoryComponents || []) {
      const pid = comp.productId?.toString();
      if (!pid) continue;
      const list = packageImpactMap.get(pid) || [];
      if (!list.includes(pkg.name)) list.push(pkg.name);
      packageImpactMap.set(pid, list);
    }
  }

  const hasOutOfStock = alerts.some((a) => a.severity === "out_of_stock");
  const subject = hasOutOfStock
    ? `[URGENT] Out of Stock Alert — ${alerts.length} item(s) need restocking`
    : `[Wifey Inventory] Low Stock Alert — ${alerts.length} item(s) below threshold`;

  const rowsHtml = alerts
    .map((a) => {
      const badgeBg = a.severity === "out_of_stock" ? "#DC2626" : "#D97706";
      const badgeText =
        a.severity === "out_of_stock" ? "OUT OF STOCK" : "LOW STOCK";
      const impacted = packageImpactMap.get(a.productId) || [];
      const impactedText =
        impacted.length > 0 ? impacted.map(escapeHtml).join(", ") : "Standalone / Direct";

      return `
        <tr style="border-bottom: 1px solid #F3E8E8;">
          <td style="padding: 12px; font-weight: 600; color: #3D1F28;">
            ${escapeHtml(a.productTitle)}
            <div style="font-size: 12px; font-weight: 400; color: #6B7280;">
              ${escapeHtml(a.variantName ? `${a.variantName} / ${a.attributeName}` : a.attributeName)}
              (${escapeHtml(a.itemType)})
            </div>
          </td>
          <td style="padding: 12px; text-align: center;">
            <span style="display: inline-block; padding: 3px 8px; border-radius: 999px; background: ${badgeBg}; color: #FFFFFF; font-size: 11px; font-weight: 700;">
              ${badgeText}
            </span>
          </td>
          <td style="padding: 12px; text-align: center; font-weight: 700; color: ${a.newStock === 0 ? "#DC2626" : "#3D1F28"};">
            ${a.newStock}
          </td>
          <td style="padding: 12px; text-align: center; color: #6B7280;">
            ${a.lowStockThreshold !== null ? a.lowStockThreshold : "—"}
          </td>
          <td style="padding: 12px; font-size: 12px; color: #4B5563;">
            ${impactedText}
          </td>
        </tr>
      `;
    })
    .join("");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 680px; margin: 0 auto; background: #FFFDFB; border: 1px solid #F3E8E8; border-radius: 12px; overflow: hidden;">
      <div style="background: #612E3C; color: #FFFFFF; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 18px;">Wifey for Lifey — Inventory Alert</h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.9;">
          The following item(s) have reached or dropped below their configured low-stock threshold. Checkout remains active.
        </p>
      </div>
      <div style="padding: 20px 24px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <thead>
            <tr style="background: #FAF5F5; text-align: left; color: #612E3C;">
              <th style="padding: 10px 12px;">Item</th>
              <th style="padding: 10px 12px; text-align: center;">Status</th>
              <th style="padding: 10px 12px; text-align: center;">Current Stock</th>
              <th style="padding: 10px 12px; text-align: center;">Threshold</th>
              <th style="padding: 10px 12px;">Used In</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
        <p style="margin-top: 20px; font-size: 12px; color: #6B7280;">
          Restock items from the Wifey Admin Dashboard (Inventory page). Once restocked above the threshold, alerts automatically reset.
        </p>
      </div>
    </div>
  `;

  const fromEmail =
    process.env.SMTP_FROM || "noreply@shopwifeyforlifey.com";

  await Promise.allSettled(
    settings.alertRecipientEmails.map((recipient) =>
      sendMail({
        to: recipient,
        name: "Wifey Admin",
        subject,
        body: html,
        from: fromEmail,
      })
    )
  );
}

/**
 * Idempotently deduct inventory for a confirmed shop order.
 */
export async function deductInventoryForOrder(
  orderId: string | mongoose.Types.ObjectId,
  performedBy = "system"
): Promise<{ skipped: boolean; deductedCount: number; alertsCount: number }> {
  const claimedOrder: any = await ordersModel.findOneAndUpdate(
    { _id: orderId, inventoryDeducted: { $ne: true } },
    { $set: { inventoryDeducted: true, inventoryDeductedAt: new Date() } },
    { new: true }
  );

  if (!claimedOrder) {
    return { skipped: true, deductedCount: 0, alertsCount: 0 };
  }

  const requirements = await expandRequirements({
    cart: claimedOrder.cart || [],
  });

  // Resolve order-level fulfillment items (or keep manually set ones)
  let fulfillmentItems: ResolvedFulfillmentItem[] = [];
  if (
    claimedOrder.fulfillmentItemsManuallySet &&
    Array.isArray(claimedOrder.fulfillmentItems)
  ) {
    fulfillmentItems = claimedOrder.fulfillmentItems.map((fi: any) => ({
      slotId: fi.slotId,
      slotName: fi.slotName,
      productId: fi.productId?.toString(),
      productTitle: fi.productTitle || "Item",
      itemType: "packaging",
      variantName: fi.variantName || "",
      attributeName: fi.attributeName || "",
      quantity: Math.max(1, Math.floor(Number(fi.quantity) || 1)),
    }));
  } else {
    fulfillmentItems = await resolveOrderFulfillmentItems({
      sourceType: "order",
      cart: claimedOrder.cart || [],
      edition: claimedOrder.edition,
      isGift: claimedOrder.isGift,
      giftCardName: claimedOrder.giftCardName,
    });
    if (fulfillmentItems.length > 0) {
      await ordersModel.updateOne(
        { _id: claimedOrder._id },
        {
          $set: {
            fulfillmentItems: fulfillmentItems.map((fi) => ({
              slotId: fi.slotId,
              slotName: fi.slotName,
              productId: new mongoose.Types.ObjectId(fi.productId),
              productTitle: fi.productTitle,
              variantName: fi.variantName,
              attributeName: fi.attributeName,
              quantity: fi.quantity,
            })),
          },
        }
      );
    }
  }

  // Merge fulfillment items into requirements (aggregated by SKU)
  const fulfillmentAgg = new Map<string, StockRequirement>();
  for (const fi of fulfillmentItems) {
    if (!fi.productId || !fi.attributeName) continue;
    const key = `${fi.productId}::${fi.variantName}::${fi.attributeName}`;
    const existing = fulfillmentAgg.get(key);
    if (existing) {
      existing.quantity += fi.quantity;
    } else {
      fulfillmentAgg.set(key, {
        productId: fi.productId,
        productTitle: fi.productTitle,
        itemType: fi.itemType || "packaging",
        variantName: fi.variantName,
        attributeName: fi.attributeName,
        quantity: fi.quantity,
        type: "order_fulfillment",
      });
    }
  }
  const allRequirements = [...requirements, ...Array.from(fulfillmentAgg.values())];

  const alerts: TriggeredAlert[] = [];
  for (const req of allRequirements) {
    const alert = await applyAtomicDeduction(req, {
      sourceType: "order",
      sourceId: claimedOrder._id.toString(),
      performedBy,
    });
    if (alert) alerts.push(alert);
  }

  if (alerts.length > 0) {
    await sendLowStockAlertEmails(alerts).catch((err) =>
      console.error("[InventoryService] Alert email error:", err)
    );
  }

  return {
    skipped: false,
    deductedCount: allRequirements.length,
    alertsCount: alerts.length,
  };
}

/**
 * Idempotently deduct inventory for a confirmed subscription (Package BOM + any Cart items).
 */
export async function deductInventoryForSubscription(
  subscriptionId: string | mongoose.Types.ObjectId,
  performedBy = "system"
): Promise<{ skipped: boolean; deductedCount: number; alertsCount: number }> {
  const claimedSub: any = await subscriptionsModel.findOneAndUpdate(
    { _id: subscriptionId, inventoryDeducted: { $ne: true } },
    { $set: { inventoryDeducted: true, inventoryDeductedAt: new Date() } },
    { new: true }
  );

  if (!claimedSub) {
    return { skipped: true, deductedCount: 0, alertsCount: 0 };
  }

  const packageIdStr =
    (claimedSub.packageID as any)?._id?.toString() ||
    claimedSub.packageID?.toString();

  // Always expand standalone cart items
  const cartRequirements = await expandRequirements({
    cart: claimedSub.cart || [],
  });

  // Resolve package linked products + order-level fulfillment items
  // If admin already manually edited fulfillmentItems on this subscription,
  // use those verbatim as the single source of truth (no duplicate package deduction).
  let fulfillmentItems: ResolvedFulfillmentItem[] = [];
  if (
    claimedSub.fulfillmentItemsManuallySet &&
    Array.isArray(claimedSub.fulfillmentItems)
  ) {
    fulfillmentItems = claimedSub.fulfillmentItems.map((fi: any) => ({
      slotId: fi.slotId,
      slotName: fi.slotName,
      productId: fi.productId?.toString(),
      productTitle: fi.productTitle || "Item",
      itemType: "packaging",
      variantName: fi.variantName || "",
      attributeName: fi.attributeName || "",
      quantity: Math.max(1, Math.floor(Number(fi.quantity) || 1)),
    }));
  } else {
    const [pkgRequirements, ruleItems] = await Promise.all([
      packageIdStr
        ? expandRequirements({
            packageId: packageIdStr,
            packageQuantity: 1,
            edition: claimedSub.edition,
            isGift: claimedSub.isGift,
            giftCardName: claimedSub.giftCardName,
            isOutlet: claimedSub.isOutlet,
            process: claimedSub.process || "new",
          })
        : Promise.resolve([]),
      resolveOrderFulfillmentItems({
        sourceType: "subscription",
        process: claimedSub.process || "new",
        cart: claimedSub.cart || [],
        packageId: packageIdStr,
        edition: claimedSub.edition,
        isGift: claimedSub.isGift,
        giftCardName: claimedSub.giftCardName,
        isOutlet: claimedSub.isOutlet,
      }),
    ]);

    const pkgFulfillmentItems: ResolvedFulfillmentItem[] = pkgRequirements.map(
      (req) => ({
        slotId: `pkg_${packageIdStr}_${req.productId}`,
        slotName: "Package",
        productId: req.productId,
        productTitle: req.productTitle,
        itemType: req.itemType || "product",
        variantName: req.variantName,
        attributeName: req.attributeName,
        quantity: req.quantity,
      })
    );

    fulfillmentItems = [...pkgFulfillmentItems, ...ruleItems];

    if (fulfillmentItems.length > 0) {
      await subscriptionsModel.updateOne(
        { _id: claimedSub._id },
        {
          $set: {
            fulfillmentItems: fulfillmentItems.map((fi) => ({
              slotId: fi.slotId,
              slotName: fi.slotName,
              productId: new mongoose.Types.ObjectId(fi.productId),
              productTitle: fi.productTitle,
              variantName: fi.variantName,
              attributeName: fi.attributeName,
              quantity: fi.quantity,
            })),
          },
        }
      );
    }
  }

  const fulfillmentAgg = new Map<string, StockRequirement>();
  for (const fi of fulfillmentItems) {
    if (!fi.productId || !fi.attributeName) continue;
    const isPkgItem = String(fi.slotId || "").startsWith("pkg_");
    const movType: InventoryMovementType = isPkgItem
      ? "package_sale"
      : "order_fulfillment";
    const key = `${fi.productId}::${fi.variantName}::${fi.attributeName}::${movType}`;
    const existing = fulfillmentAgg.get(key);
    if (existing) {
      existing.quantity += fi.quantity;
    } else {
      fulfillmentAgg.set(key, {
        productId: fi.productId,
        productTitle: fi.productTitle,
        itemType: fi.itemType || "packaging",
        variantName: fi.variantName,
        attributeName: fi.attributeName,
        quantity: fi.quantity,
        type: movType,
        packageId: packageIdStr,
      });
    }
  }
  const allRequirements = [...cartRequirements, ...Array.from(fulfillmentAgg.values())];

  const alerts: TriggeredAlert[] = [];
  for (const req of allRequirements) {
    const alert = await applyAtomicDeduction(req, {
      sourceType: "subscription",
      sourceId: claimedSub._id.toString(),
      performedBy,
    });
    if (alert) alerts.push(alert);
  }

  if (alerts.length > 0) {
    await sendLowStockAlertEmails(alerts).catch((err) =>
      console.error("[InventoryService] Alert email error:", err)
    );
  }

  return {
    skipped: false,
    deductedCount: allRequirements.length,
    alertsCount: alerts.length,
  };
}

/**
 * Idempotently restock inventory for a returned or cancelled order/subscription.
 */
export async function restockInventoryForSource(
  sourceType: "order" | "subscription",
  sourceId: string | mongoose.Types.ObjectId,
  reason: "cancellation_restock" | "return_restock",
  performedBy = "system"
): Promise<{ skipped: boolean; restockedCount: number }> {
  const model: any = sourceType === "order" ? ordersModel : subscriptionsModel;
  const claimed = await model.findOneAndUpdate(
    {
      _id: sourceId,
      inventoryDeducted: true,
      inventoryRestocked: { $ne: true },
    },
    { $set: { inventoryRestocked: true } },
    { new: true }
  );

  if (!claimed) {
    return { skipped: true, restockedCount: 0 };
  }

  const sourceIdStr = claimed._id.toString();
  // Aggregate net delta across all non-restock movements for this source
  // so manual fulfillment item swaps/reductions are accurately reflected on return/cancellation.
  const sourceMovements = await inventoryMovementModel
    .find({
      sourceType,
      sourceId: sourceIdStr,
      type: { $nin: ["cancellation_restock", "return_restock"] },
    })
    .lean();

  const netBySku = new Map<
    string,
    {
      productId: any;
      productTitle?: string;
      variantName: string;
      attributeName: string;
      netDelta: number;
    }
  >();

  for (const mov of sourceMovements as any[]) {
    const key = `${mov.productId.toString()}::${mov.variantName || ""}::${mov.attributeName}`;
    const existing = netBySku.get(key);
    const d = Number(mov.delta) || 0;
    if (existing) {
      existing.netDelta += d;
    } else {
      netBySku.set(key, {
        productId: mov.productId,
        productTitle: mov.productTitle,
        variantName: mov.variantName || "",
        attributeName: mov.attributeName,
        netDelta: d,
      });
    }
  }

  let restockedCount = 0;

  for (const mov of Array.from(netBySku.values())) {
    if (mov.netDelta >= 0) continue;
    const qtyToRestore = Math.abs(mov.netDelta);
    if (qtyToRestore <= 0) continue;

    const product: any = await productsModel.findById(mov.productId).lean();
    if (!product) continue;

    const variant = product.variations?.find(
      (v: any) => (v.name || "") === mov.variantName
    );
    const attribute = variant?.attributes?.find(
      (a: any) => a.name === mov.attributeName
    );
    if (!variant || !attribute) continue;

    const previousStock = Number(attribute.stock) || 0;
    const newStock = previousStock + qtyToRestore;
    const threshold =
      typeof attribute.lowStockThreshold === "number"
        ? attribute.lowStockThreshold
        : null;

    const setFields: Record<string, any> = {};
    if (newStock > 0) {
      setFields["variations.$[v].attributes.$[a].outOfStockAlertSent"] = false;
    }
    if (threshold !== null && newStock > threshold) {
      setFields["variations.$[v].attributes.$[a].lowStockAlertSent"] = false;
    }

    const updateDoc: Record<string, any> = {
      $inc: { "variations.$[v].attributes.$[a].stock": qtyToRestore },
    };
    if (Object.keys(setFields).length > 0) {
      updateDoc.$set = setFields;
    }

    await productsModel.findOneAndUpdate(
      { _id: mov.productId },
      updateDoc,
      {
        arrayFilters: [
          { "v.name": mov.variantName },
          { "a.name": mov.attributeName },
        ],
      }
    );

    await inventoryMovementModel.create({
      productId: mov.productId,
      productTitle: mov.productTitle || product.title,
      variantName: mov.variantName,
      attributeName: mov.attributeName,
      type: reason,
      delta: qtyToRestore,
      previousStock,
      newStock,
      soldWhileOutOfStock: false,
      sourceType: performedBy === "bosta_webhook" ? "bosta_webhook" : "admin",
      sourceId: sourceIdStr,
      performedBy,
      note: `Restocked from ${sourceType} (${reason})`,
    });

    restockedCount++;
  }

  return { skipped: false, restockedCount };
}
