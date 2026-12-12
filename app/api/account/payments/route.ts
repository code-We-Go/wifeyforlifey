import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/authOptions";
import { ConnectDB } from "@/app/config/db";
import ordersModel from "@/app/modals/ordersModel";
import subscriptionsModel from "@/app/modals/subscriptionsModel";
import subscriptionPaymentModel from "@/app/modals/subscriptionPaymentModel";
import PartnerSessionOrderModel from "@/app/modals/partnerSessionOrderModel";
import "@/app/modals/packageModel";

export interface UnifiedPayment {
  id: string;
  reference: string;
  category: "order" | "subscription" | "session";
  title: string;
  titleAr?: string;
  subtitle?: string;
  date: string;
  amount: number;
  currency: string;
  paymentMethod?: string;
  paymentStatus: "paid" | "pending" | "review" | "failed" | "cancelled";
  fulfillmentStatus?: string;
  process?: string;
  edition?: string;
  isGift?: boolean;
  shipmentID?: string;
  meetingLink?: string;
  items?: {
    name: string;
    quantity: number;
    price: number;
    imageUrl?: string;
    variant?: string;
  }[];
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeOrderPaymentStatus(
  payment?: string,
  status?: string,
): UnifiedPayment["paymentStatus"] {
  if (status === "cancelled" || status === "returned") return "cancelled";
  if (payment === "confirmed") return "paid";
  if (payment === "failed") return "failed";
  return "pending";
}

function normalizeSubscriptionPaymentStatus(
  subscribed?: boolean,
  status?: string,
): UnifiedPayment["paymentStatus"] {
  if (status === "cancelled" || status === "returned") return "cancelled";
  if (status === "failed") return "failed";
  if (
    subscribed ||
    [
      "confirmed",
      "order_created",
      "picked_up",
      "in_progress",
      "out_for_delivery",
      "delivered",
      "shipped",
      "paid",
    ].includes(status || "")
  ) {
    return "paid";
  }
  return "pending";
}

function normalizeSessionPaymentStatus(
  status?: string,
): UnifiedPayment["paymentStatus"] {
  if (status === "paid") return "paid";
  if (status === "instapay_review") return "review";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "cancelled";
  return "pending";
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const userEmail = session?.user?.email?.trim().toLowerCase();
    const userId = (session?.user as any)?.id;

    if (!userEmail) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ConnectDB();

    const emailRegex = new RegExp(`^${escapeRegex(userEmail)}$`, "i");

    const [orders, subscriptions, subPayments, sessionOrders] =
      await Promise.all([
        ordersModel
          .find({
            $or: [{ email: emailRegex }, { billingEmail: emailRegex }],
          })
          .sort({ createdAt: -1 })
          .lean(),
        subscriptionsModel
          .find({
            $or: [
              { email: emailRegex },
              { billingEmail: emailRegex },
              { giftSenderEmail: emailRegex },
            ],
          })
          .populate("packageID", "name translations imgUrl")
          .sort({ createdAt: -1 })
          .lean(),
        subscriptionPaymentModel
          .find({
            $or: [
              { email: emailRegex },
              { billingEmail: emailRegex },
              ...(userId ? [{ userID: userId }] : []),
            ],
          })
          .populate("to", "name translations imgUrl")
          .populate("from", "name translations")
          .sort({ createdAt: -1 })
          .lean(),
        PartnerSessionOrderModel.find({
          clientEmail: emailRegex,
        })
          .sort({ createdAt: -1 })
          .lean(),
      ]);

    const unified: UnifiedPayment[] = [];
    const seenSubPaymentIds = new Set<string>();

    // 1. Shop Orders
    for (const ord of orders as any[]) {
      const cartItems = Array.isArray(ord.cart) ? ord.cart : [];
      const firstTitle = cartItems[0]?.productName;
      const title =
        cartItems.length > 1
          ? `${firstTitle} + ${cartItems.length - 1} more`
          : firstTitle || "Shop Order";

      unified.push({
        id: `order_${ord._id.toString()}`,
        reference: ord.orderID || ord._id.toString().slice(-8).toUpperCase(),
        category: "order",
        title,
        subtitle:
          cartItems.length > 0
            ? `${cartItems.length} item${cartItems.length > 1 ? "s" : ""}`
            : undefined,
        date: (ord.createdAt || new Date()).toISOString(),
        amount: Number(ord.total ?? ord.subTotal ?? 0),
        currency: ord.currency || "EGP",
        paymentMethod: ord.cash || undefined,
        paymentStatus: normalizeOrderPaymentStatus(ord.payment, ord.status),
        fulfillmentStatus: ord.status || undefined,
        edition: ord.edition || undefined,
        isGift: Boolean(ord.isGift),
        shipmentID: ord.shipmentID || undefined,
        items: cartItems.map((c: any) => ({
          name: c.productName || "Product",
          quantity: Number(c.quantity) || 1,
          price: Number(c.price) || 0,
          imageUrl: c.imageUrl || undefined,
          variant: [
            c.variant?.name && c.variant.name !== "Default"
              ? c.variant.name
              : "",
            c.attributes?.name && c.attributes.name !== "Standard"
              ? c.attributes.name
              : "",
          ]
            .filter(Boolean)
            .join(" / "),
        })),
      });
    }

    // 2. Subscriptions
    for (const sub of subscriptions as any[]) {
      if (sub.paymentID) {
        seenSubPaymentIds.add(String(sub.paymentID));
      }
      const pkg = sub.packageID as any;
      const pkgNameEn = pkg?.name || "Wifey Subscription";
      const pkgNameAr = pkg?.translations?.ar?.name || pkgNameEn;
      const cartItems = Array.isArray(sub.cart) ? sub.cart : [];

      const itemsList: UnifiedPayment["items"] = [
        {
          name: pkgNameEn,
          quantity: 1,
          price: Number(sub.subTotal ?? sub.total ?? 0),
          imageUrl: pkg?.imgUrl || undefined,
          variant:
            sub.edition === "ar"
              ? "Arabic Edition"
              : sub.edition === "en"
                ? "English Edition"
                : undefined,
        },
        ...cartItems.map((c: any) => ({
          name: c.productName || "Add-on",
          quantity: Number(c.quantity) || 1,
          price: Number(c.price) || 0,
          imageUrl: c.imageUrl || undefined,
        })),
      ];

      unified.push({
        id: `sub_${sub._id.toString()}`,
        reference: sub.paymentID || sub._id.toString().slice(-8).toUpperCase(),
        category: "subscription",
        title: pkgNameEn,
        titleAr: pkgNameAr,
        subtitle: sub.isGift
          ? "Gift Subscription"
          : sub.process === "renew"
            ? "Renewal"
            : sub.process === "upgrade"
              ? "Upgrade"
              : "New Subscription",
        date: (sub.createdAt || new Date()).toISOString(),
        amount: Number(sub.total ?? sub.subTotal ?? 0),
        currency: sub.currency || "EGP",
        paymentMethod: sub.paymentMethod || undefined,
        paymentStatus: normalizeSubscriptionPaymentStatus(
          sub.subscribed,
          sub.status,
        ),
        fulfillmentStatus: sub.status || undefined,
        process: sub.process || "new",
        edition: sub.edition || undefined,
        isGift: Boolean(sub.isGift),
        shipmentID: sub.shipmentID || undefined,
        items: itemsList,
      });
    }

    // 3. Subscription Payments (renewals / upgrades / extra payments not already in subscriptions)
    for (const sp of subPayments as any[]) {
      if (sp.paymentID && seenSubPaymentIds.has(String(sp.paymentID))) {
        continue;
      }
      const toPkg = sp.to as any;
      const pkgNameEn = toPkg?.name || "Subscription Payment";
      const pkgNameAr = toPkg?.translations?.ar?.name || pkgNameEn;

      unified.push({
        id: `subpay_${sp._id.toString()}`,
        reference: sp.paymentID || sp._id.toString().slice(-8).toUpperCase(),
        category: "subscription",
        title: pkgNameEn,
        titleAr: pkgNameAr,
        subtitle:
          sp.process === "renew"
            ? "Renewal"
            : sp.process === "upgrade"
              ? "Upgrade"
              : "Subscription",
        date: (sp.createdAt || new Date()).toISOString(),
        amount: Number(sp.total ?? sp.price ?? sp.subTotal ?? 0),
        currency: sp.currency || "EGP",
        paymentMethod: sp.paymentMethod || undefined,
        paymentStatus: normalizeSubscriptionPaymentStatus(
          sp.subscribed,
          sp.status,
        ),
        fulfillmentStatus: sp.status || undefined,
        process: sp.process || "new",
        edition: sp.edition || undefined,
        isGift: Boolean(sp.isGift),
        shipmentID: sp.shipmentID || undefined,
      });
    }

    // 4. Expert / Partner Sessions & Webinars
    for (const sess of sessionOrders as any[]) {
      const detailsParts = [
        sess.partnerName ? `with ${sess.partnerName}` : "",
        sess.variantTitle || "",
        sess.variantDuration ? `${sess.variantDuration} min` : "",
      ].filter(Boolean);

      unified.push({
        id: `session_${sess._id.toString()}`,
        reference:
          sess.paymentID || sess._id.toString().slice(-8).toUpperCase(),
        category: "session",
        title: sess.sessionTitle || "1:1 Expert Session",
        subtitle: detailsParts.join(" • ") || undefined,
        date: (sess.createdAt || new Date()).toISOString(),
        amount: Number(sess.finalPrice ?? sess.basePrice ?? 0),
        currency: "EGP",
        paymentMethod: sess.paymentMethod || undefined,
        paymentStatus: normalizeSessionPaymentStatus(sess.status),
        meetingLink:
          sess.status === "paid"
            ? sess.meetingLink || sess.link || undefined
            : undefined,
      });
    }

    // Sort newest first
    unified.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );

    const counts = {
      all: unified.length,
      order: unified.filter((p) => p.category === "order").length,
      subscription: unified.filter((p) => p.category === "subscription").length,
      session: unified.filter((p) => p.category === "session").length,
    };

    return NextResponse.json({ payments: unified, counts }, { status: 200 });
  } catch (error) {
    console.error("[GET /api/account/payments] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch payment history" },
      { status: 500 },
    );
  }
}
