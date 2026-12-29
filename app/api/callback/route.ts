import { NextResponse } from "next/server";
import crypto from "crypto";
import mongoose from "mongoose";
import { ConnectDB } from "@/app/config/db";
import ordersModel from "@/app/modals/ordersModel";
import subscriptionsModel from "@/app/modals/subscriptionsModel";
import UserModel from "@/app/modals/userModel";
import { isPackagePreOrder } from "@/lib/constants";
import { LoyaltyPointsModel } from "@/app/modals/rewardModel";
import { LoyaltyTransactionModel } from "@/app/modals/loyaltyTransactionModel";
import packageModel from "@/app/modals/packageModel";
import { DiscountModel } from "@/app/modals/Discount";
import { sendMail } from "@/lib/email";
import { addContactToBrevo } from "@/lib/brevo";
import BostaService from "@/app/services/bostaService";
import { generateEmailBody } from "@/utils/generateOrderEmail";
import { getUserPreferredLanguage } from "@/utils/getUserPreferredLanguage";
import subscriptionPaymentModel from "@/app/modals/subscriptionPaymentModel";
import PendingPaymentModel from "@/app/modals/pendingPaymentModel";
import {
  deductInventoryForOrder,
  deductInventoryForSubscription,
} from "@/app/services/inventoryService";

// ─── Database Connection ─────────────────────────────────────────────
const loadDB = async () => {
  try {
    await ConnectDB();
    console.log("Database connected successfully.");
  } catch (error) {
    console.error("Database connection failed:", error);
    throw error;
  }
};

// ─── HMAC Verification ──────────────────────────────────────────────
function verifyHmac(queryParams: Record<string, string>): boolean {
  // Skip HMAC in development for local testing (Postman, etc.)
  // if (process.env.NODE_ENV !== "production") {
  //   console.log("⏭️ Skipping HMAC verification (non-production environment)");
  //   return true;
  // }

  const hmacSecret = process.env.PAYMOB_HMAC_SECRET;
  if (!hmacSecret) {
    console.warn(
      "⚠️ PAYMOB_HMAC_SECRET not configured — rejecting callback"
    );
    return false; // In production, reject if secret is missing
  }

  const receivedHmac = queryParams.hmac;
  if (!receivedHmac) {
    console.error("❌ No HMAC in callback query params");
    return false;
  }

  // Paymob HMAC fields in the exact required order
  const hmacFields = [
    "amount_cents",
    "created_at",
    "currency",
    "error_occured",
    "has_parent_transaction",
    "id",
    "integration_id",
    "is_3d_secure",
    "is_auth",
    "is_capture",
    "is_refunded",
    "is_standalone_payment",
    "is_voided",
    "order",
    "owner",
    "pending",
    "source_data.pan",
    "source_data.sub_type",
    "source_data.type",
    "success",
  ];

  const concatenated = hmacFields
    .map((field) => queryParams[field] || "")
    .join("");

  const calculatedHmac = crypto
    .createHmac("sha512", hmacSecret)
    .update(concatenated)
    .digest("hex");

  const isValid = calculatedHmac === receivedHmac;
  if (!isValid) {
    console.error("❌ HMAC verification failed");
    console.error("Expected:", calculatedHmac);
    console.error("Received:", receivedHmac);
  }
  return isValid;
}

// ─── POST Body HMAC Verification ────────────────────────────────────
function verifyPostHmac(obj: any, receivedHmac: string): boolean {
  // Skip HMAC in development for local testing
  if (process.env.NODE_ENV !== "production") {
    console.log("⏭️ Skipping POST HMAC verification (non-production environment)");
    return true;
  }

  const hmacSecret = process.env.PAYMOB_HMAC_SECRET;
  if (!hmacSecret) {
    console.warn(
      "⚠️ PAYMOB_HMAC_SECRET not configured — rejecting callback"
    );
    return false;
  }
  if (!receivedHmac) {
    console.error("❌ No HMAC provided for POST callback");
    return false;
  }

  // For POST callbacks, extract values from the obj in the same field order
  const concatenated = [
    obj.amount_cents,
    obj.created_at,
    obj.currency,
    obj.error_occured,
    obj.has_parent_transaction,
    obj.id,
    obj.integration_id,
    obj.is_3d_secure,
    obj.is_auth,
    obj.is_capture,
    obj.is_refunded,
    obj.is_standalone_payment,
    obj.is_voided,
    obj.order?.id,
    obj.owner,
    obj.pending,
    obj.source_data?.pan,
    obj.source_data?.sub_type,
    obj.source_data?.type,
    obj.success,
  ]
    .map((v) => (v === undefined || v === null ? "" : String(v)))
    .join("");

  const calculatedHmac = crypto
    .createHmac("sha512", hmacSecret)
    .update(concatenated)
    .digest("hex");

  const isValid = calculatedHmac === receivedHmac;
  if (!isValid) {
    console.error("❌ POST HMAC verification failed");
  }
  return isValid;
}

// ─── Partner Session Handler ─────────────────────────────────────────
async function handlePartnerSession(
  paymobOrderId: string,
  referenceId: string,
  isSuccess: boolean
) {
  const PartnerSessionOrderModel = (
    await import("@/app/modals/partnerSessionOrderModel")
  ).default;

  const partnerOrder = (mongoose.Types.ObjectId.isValid(referenceId)
    ? await PartnerSessionOrderModel.findById(referenceId)
    : null) || (await PartnerSessionOrderModel.findOne({ paymentID: referenceId }));

  if (!partnerOrder) {
    console.error(
      `Partner session order not found for referenceId: ${referenceId}`
    );
    return { success: false, redirect: "payment/failed" };
  }

  if (!isSuccess) {
    partnerOrder.status = "failed";
    await partnerOrder.save();
    return { success: false, redirect: "payment/failed" };
  }

  partnerOrder.status = "paid";
  await partnerOrder.save();

  // Record booking in partner session bookings array
  let session: any = null;
  try {
    const PartnerSessionModel = (
      await import("@/app/modals/partnerSessionModel")
    ).default;
    session = await PartnerSessionModel.findById(partnerOrder.sessionId);
    if (session) {
      const existingBooking = session.bookings?.find(
        (b: any) => b.orderId && b.orderId === partnerOrder._id?.toString()
      );
      if (!existingBooking) {
        session.bookings = session.bookings || [];
        session.bookings.push({
          orderId: partnerOrder._id?.toString(),
          clientFirstName: partnerOrder.clientFirstName,
          clientLastName: partnerOrder.clientLastName,
          clientEmail: partnerOrder.clientEmail,
          clientPhone: partnerOrder.clientPhone,
          variantTitle: partnerOrder.variantTitle,
          bookedAt: new Date(),
          status: "paid",
        });
        await session.save();
      } else {
        // Update existing booking status to paid
        existingBooking.status = "paid";
        await session.save();
      }
    }
  } catch (err) {
    console.error("Failed to append callback booking to session:", err);
  }

  // Send confirmation emails
  try {
    const { sendMail } = await import("@/lib/email");
    const { SessionBookingPartnerMail } = await import(
      "@/utils/SessionBookingPartnerMail"
    );
    const body = SessionBookingPartnerMail(
      partnerOrder.sessionTitle,
      partnerOrder.clientFirstName,
      partnerOrder.clientLastName,
      partnerOrder.clientEmail,
      partnerOrder.clientPhone
    );
    await sendMail({
      to: partnerOrder.partnerEmail,
      subject: "New Session Confirmed",
      name: partnerOrder.partnerName,
      body,
      from: "partners@shopwifeyforlifey.com",
    });
    await sendMail({
      to: "orders@shopwifeyforlifey.com",
      subject: "New Session Confirmed",
      name: partnerOrder.partnerName,
      body,
      from: "partners@shopwifeyforlifey.com",
    });

    const clientLang = await getUserPreferredLanguage({
      email: partnerOrder.clientEmail,
      fallbackLang: "ar",
    });

    if (String(partnerOrder.sessionId) === "6acfa82b936fe79b1c127ed6") {
      const { getAppliancesMasterClassEmailHtml } = await import(
        "@/utils/AppliancesMasterClassSessionMail"
      );
      const appliancesEmailHtml = getAppliancesMasterClassEmailHtml({
        clientName: `${partnerOrder.clientFirstName} ${partnerOrder.clientLastName}`.trim(),
        orderId: partnerOrder._id?.toString(),
      });
      await sendMail({
        to: partnerOrder.clientEmail,
        subject: "تأكيد حجز ورشة أجهزة بيتك - Appliances Master Class 💕",
        name: `${partnerOrder.clientFirstName} ${partnerOrder.clientLastName}`.trim(),
        body: appliancesEmailHtml,
        from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
      });
    } else if (String(partnerOrder.sessionId) === "6a88988e5e832f13002e8653") {
      const { getSexEducationSessionEmailHtml } = await import(
        "@/utils/SexEducationSessionMail"
      );
      await sendMail({
        to: partnerOrder.clientEmail,
        subject:
          clientLang === "ar"
            ? "تأكيد حجز جلسة الثقافة الجنسية 💕"
            : "Your Sex Education FAQs Session Booking Confirmation 💕",
        name: `${partnerOrder.clientFirstName} ${partnerOrder.clientLastName}`.trim(),
        body: getSexEducationSessionEmailHtml(clientLang),
        from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
      });
    } else {
      const { SessionBookingClientMail } = await import(
        "@/utils/SessionBookingClientMail"
      );
      const clientBody = SessionBookingClientMail({
        clientFirstName: partnerOrder.clientFirstName,
        clientLastName: partnerOrder.clientLastName,
        sessionTitle: partnerOrder.variantTitle
          ? `${partnerOrder.sessionTitle} - ${partnerOrder.variantTitle}`
          : partnerOrder.sessionTitle,
        partnerName: partnerOrder.partnerName,
        sessionType: partnerOrder.sessionType || (session?.sessionType as any) || "one-to-one",
        partnerWhatsApp: partnerOrder.whatsappNumber,
        meetingLink: partnerOrder.meetingLink || partnerOrder.link,
        finalPrice: partnerOrder.finalPrice,
        orderId: partnerOrder._id?.toString(),
        lang: clientLang,
      });
      await sendMail({
        to: partnerOrder.clientEmail,
        subject:
          clientLang === "ar"
            ? `تم تأكيد حجزكِ: ${partnerOrder.sessionTitle} 💕`
            : `Your Booking is Confirmed: ${partnerOrder.sessionTitle} 💕`,
        name: `${partnerOrder.clientFirstName} ${partnerOrder.clientLastName}`.trim(),
        body: clientBody,
        from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
      });
    }
  } catch (e) {
    console.error("Failed to send partner/client confirmation email", e);
  }

  return {
    success: true,
    redirect: `payment/success?session=true&orderId=${partnerOrder._id}`,
  };
}

// ─── Subscription Handler ────────────────────────────────────────────
async function handleSubscription(
  paymobOrderId: string,
  referenceId: string,
  isSuccess: boolean
) {
  // Ensure packageModel is registered for populate
  console.log("registering" + packageModel);

  // ─── Idempotency guard: prevent duplicate subscription creation ───
  // If a confirmed subscription already exists for this paymentID, another
  // callback already handled it. Return success without creating a duplicate.
  const existingConfirmedSub = await subscriptionsModel.findOne({
    paymentID: paymobOrderId,
    subscribed: true,
  });
  if (existingConfirmedSub) {
    console.log(`⏭️ Subscription already exists for paymentID ${paymobOrderId}, skipping duplicate creation`);
    // Fix any orphaned subscriptionPayment records still in "pending" state
    await subscriptionPaymentModel.updateMany(
      { paymentID: paymobOrderId, status: "pending" },
      { status: "confirmed" }
    );
    const giftParam = existingConfirmedSub.isGift ? "&gift=true" : "";
    return { success: true, redirect: `payment/success?subscription=true${giftParam}` };
  }

  const isPaymobObjectId = mongoose.Types.ObjectId.isValid(paymobOrderId);
  const isRefObjectId = referenceId && mongoose.Types.ObjectId.isValid(referenceId);

  const queryConditions: any[] = [{ paymentID: paymobOrderId }];
  if (isPaymobObjectId) queryConditions.push({ _id: paymobOrderId });
  if (isRefObjectId) queryConditions.push({ _id: referenceId });

  const paymentOps = await subscriptionPaymentModel
    .find({ $or: queryConditions })
    .populate({ path: "to", model: packageModel, strictPopulate: false })
    .populate({ path: "from", model: packageModel, strictPopulate: false });

  if (!paymentOps || paymentOps.length === 0) {
    console.error(
      `Subscription payments not found for paymentID/paymobOrderId: ${paymobOrderId}`
    );
    return { success: false, redirect: "payment/failed" };
  }

  if (!isSuccess) {
    await subscriptionPaymentModel.updateMany(
      { $or: queryConditions },
      { status: "failed" }
    );
    return { success: false, redirect: "payment/failed" };
  }

  console.log("=== PROCESSING MULTI/SINGLE SUBSCRIPTION PAYMENT ===");
  console.log("Total payments found:", paymentOps.length);

  let finalRedirect = "payment/success";

  for (let idx = 0; idx < paymentOps.length; idx++) {
    const paymentOp = paymentOps[idx];
    const isFirstOfMulti = idx === 0;

    console.log(`Processing subscription payment index: ${idx}, ID: ${paymentOp._id}`);
    console.log("paymentOp.to._id:", (paymentOp as any)?.to?._id?.toString());
    console.log("paymentOp.isGift:", paymentOp.isGift);
    console.log("paymentOp.email:", paymentOp.email);

    const isUpgradeProcess = paymentOp?.process === "upgrade";
    const isRenewProcess = paymentOp?.process === "renew";

    // Compute expiry for subscription based on package duration
    const expiryDate = new Date();
    const targetPackage = paymentOp.to as any;
    const pkgId = targetPackage?._id?.toString();
    const durationToUse = paymentOp.selectedDuration ?? targetPackage?.duration;

    if (typeof durationToUse === "number" && durationToUse > 0) {
      expiryDate.setMonth(expiryDate.getMonth() + durationToUse);
    } else if (pkgId === "68bf6ae9c4d5c1af12cdcd37" || pkgId === "6a2d9aec3def6ce76dc7babc") {
      // Mini subscription: expiry is now
    } else if (pkgId === "687396821b4da119eb1c13fe") {
      // Legacy fallback
      expiryDate.setFullYear(expiryDate.getFullYear() + 1);
    } else if (pkgId === "6965e63c6df4503dda02c12b") {
      // Legacy fallback
      expiryDate.setMonth(expiryDate.getMonth() + 6);
    }

    // For gifts, use recipient email for account linkage and loyalty.
    // If it's a gift and the recipient email is empty, let it be empty (do not fall back to sender's email).
    const subscriptionEmail =
      paymentOp.isGift
        ? (paymentOp.giftRecipientEmail || "")
        : paymentOp.email;
    console.log("subscriptionEmail:", subscriptionEmail);

    // Build subscription data
    const resolvedPackageId =
      (paymentOp.to as any)?._id || paymentOp.to || paymentOp.packageID;

    // Determine isPreOrder using the shared single source of truth helper
    const resolvedPackageIdStr = resolvedPackageId?.toString();
    const isPreOrder = isPackagePreOrder({
      packageId: resolvedPackageIdStr,
      edition: paymentOp.edition,
      isOutlet: Boolean(paymentOp.isOutlet),
      process: paymentOp.process,
    });

    const subscriptionData: any = {
      paymentID: paymentOp.paymentID || paymobOrderId,
      email: subscriptionEmail,
      packageID: resolvedPackageId,
      selectedDuration: paymentOp.selectedDuration,
      subscribed: true,
      expiryDate,
      status: isUpgradeProcess || isRenewProcess ? "delivered" : "order_created",
      process: paymentOp.process,
      cart: paymentOp.cart || [],
      redeemedLoyaltyPoints: paymentOp.redeemedLoyaltyPoints,
      appliedDiscount: paymentOp.appliedDiscount,
      appliedDiscountAmount: paymentOp.appliedDiscountAmount,
      // User info
      firstName: paymentOp.firstName,
      lastName: paymentOp.lastName,
      phone: paymentOp.phone,
      whatsAppNumber: paymentOp.whatsAppNumber,
      // Gift info
      isGift: paymentOp.isGift,
      pickupFromBazar: paymentOp.pickupFromBazar,
      giftSenderEmail: paymentOp.isGift ? paymentOp.giftSenderEmail : undefined,
      giftRecipientEmail: paymentOp.giftRecipientEmail,
      specialMessage: paymentOp.specialMessage,
      giftCardName: paymentOp.giftCardName,
      // Address info
      country: paymentOp.country,
      address: paymentOp.address,
      apartment: paymentOp.apartment,
      city: paymentOp.city,
      state: paymentOp.state,
      postalZip: paymentOp.postalZip,
      // Billing info
      billingEmail: paymentOp.billingEmail,
      billingCountry: paymentOp.billingCountry,
      billingFirstName: paymentOp.billingFirstName,
      billingLastName: paymentOp.billingLastName,
      billingState: paymentOp.billingState,
      billingAddress: paymentOp.billingAddress,
      billingApartment: paymentOp.billingApartment,
      billingPostalZip: paymentOp.billingPostalZip,
      billingCity: paymentOp.billingCity,
      billingPhone: paymentOp.billingPhone,
      billingWhatsAppNumber: paymentOp.billingWhatsAppNumber,
      // Payment info
      total: paymentOp.total,
      subTotal: paymentOp.subTotal,
      shipping: paymentOp.shipping,
      currency: paymentOp.currency,
      paymentMethod: paymentOp.paymentMethod,
      instapayReciept: paymentOp.instapayReciept,
      edition: paymentOp.edition,
      editionName: paymentOp.editionName,
      isOutlet: Boolean(paymentOp.isOutlet),
      isPreOrder,
      // Bosta fields
      bostaCity: paymentOp.bostaCity,
      bostaCityName: paymentOp.bostaCityName,
      bostaZone: paymentOp.bostaZone,
      bostaZoneName: paymentOp.bostaZoneName,
      bostaDistrict: paymentOp.bostaDistrict,
      bostaDistrictName: paymentOp.bostaDistrictName,
      // Preserve any admin fulfillment edits made while payment was pending
      ...(paymentOp.fulfillmentItemsManuallySet
        ? {
          fulfillmentItems: paymentOp.fulfillmentItems || [],
          fulfillmentItemsManuallySet: true,
        }
        : {}),
    };

    // For NEW subscriptions only: pull the package cost and store it on the record
    if (paymentOp.process === "new" && typeof targetPackage?.cost === "number") {
      subscriptionData.cost = targetPackage.cost;
      console.log(`[handleSubscription] Storing package cost on new subscription: ${targetPackage.cost}`);
    }

    // Always create a new subscription document (preserves history)
    const created = await subscriptionsModel.create(subscriptionData);
    let updatedSub: any = created;

    // Mark subscriptionPayment as confirmed IMMEDIATELY after subscription creation.
    // This must happen before any slow downstream work (emails, Bosta, Brevo)
    // so the expire-orders cron job won't mark it "failed" while we're still processing.
    await subscriptionPaymentModel.findByIdAndUpdate(paymentOp._id, {
      status: "confirmed",
    });
    if (subscriptionEmail) {
      await UserModel.findOneAndUpdate(
        { email: subscriptionEmail },
        {
          isSubscribed: true,
          $push: { subscriptions: created._id },
        }
      );
    }

    // Deduct inventory for package BOM components + any cart items (idempotent & non-blocking)
    try {
      await deductInventoryForSubscription(created._id, "callback");
    } catch (invError) {
      console.error("[handleSubscription] Inventory deduction error:", invError);
    }

    // Ensure package is populated for downstream logic
    if (updatedSub?._id) {
      updatedSub = await subscriptionsModel.findById(updatedSub._id).populate({
        path: "packageID",
        model: packageModel,
        strictPopulate: false,
      });
    }

    // Loyalty earn for subscription — use paid amount (subTotal = total minus shipping)
    // just like purchase transactions, no specific bonusID
    if (subscriptionEmail && paymentOp.subTotal > 0) {
      await LoyaltyTransactionModel.create({
        email: subscriptionEmail,
        type: "earn",
        reason: "subscription",
        amount: paymentOp.subTotal,
      });
    }

    if (subscriptionEmail && paymentOp.redeemedLoyaltyPoints > 0) {
      await LoyaltyTransactionModel.create({
        email: subscriptionEmail,
        type: "spend",
        reason: "subscription",
        amount: paymentOp.redeemedLoyaltyPoints,
      });
    }

    // Discount usage (only increment ONCE for the whole transaction)
    if (isFirstOfMulti && paymentOp.appliedDiscount && paymentOp.appliedDiscountAmount) {
      await DiscountModel.findByIdAndUpdate(paymentOp.appliedDiscount, {
        $inc: { usageCount: 1 },
      });
    }

    // Bosta integration (skip for upgrade, renew, or pickup from bazar, and only do ONCE per order)
    const isPickup = paymentOp.pickupFromBazar === true;
    try {
      if (updatedSub?._id && process.env.BOSTA_API && !isUpgradeProcess && !isRenewProcess && !isPickup && isFirstOfMulti) {
        const bostaService = new BostaService();
        const webhookUrl = `https://www.shopwifeyforlifey.com/api/webhooks/bosta`;
        const deliveryPayload = bostaService.createDeliveryPayload(
          updatedSub,
          webhookUrl,
          paymentOps.length
        );
        console.log(
          "Creating Bosta delivery for subscription:",
          updatedSub._id
        );
        const bostaResult = await bostaService.createDelivery(deliveryPayload, updatedSub);
        console.log("bostaResult" + JSON.stringify(bostaResult));
        // Handle both wrapped {success, data: {_id, trackingNumber}} and direct {_id} response formats
        // Prefer trackingNumber for shipmentID as it's the customer-facing identifier
        const bostaTrackingNumber = bostaResult?.data?.trackingNumber || bostaResult?.trackingNumber;
        const bostaShipmentID = bostaTrackingNumber || bostaResult?.data?._id || bostaResult?._id;
        if (bostaShipmentID) {
          await subscriptionsModel.findByIdAndUpdate(updatedSub._id, {
            shipmentID: bostaShipmentID,
            status: "order_created",
          });
          console.log(
            "Bosta delivery created successfully:",
            bostaTrackingNumber
          );
        } else {
          console.error("Failed to create Bosta delivery — no shipmentID in response:", JSON.stringify(bostaResult));
        }
      }
    } catch (bostaError) {
      console.error("Bosta integration error:", bostaError);
    }

    // Send email notifications
    try {
      if (updatedSub) {
        // Resolve package name reliably (populated subscription -> populated paymentOp.to -> direct DB lookup)
        let resolvedPackageName =
          (updatedSub.packageID as any)?.name ||
          (paymentOp.to as any)?.name ||
          (targetPackage as any)?.name;

        if (!resolvedPackageName) {
          const fallbackPkgId =
            (updatedSub.packageID as any)?._id ||
            updatedSub.packageID ||
            (paymentOp.to as any)?._id ||
            paymentOp.to ||
            paymentOp.packageID;
          if (fallbackPkgId && mongoose.Types.ObjectId.isValid(String(fallbackPkgId))) {
            const pkgDoc = await packageModel
              .findById(fallbackPkgId)
              .select("name")
              .lean();
            resolvedPackageName = (pkgDoc as any)?.name;
          }
        }

        // Admin notification
        if (!isUpgradeProcess && !isRenewProcess) {
          await sendMail({
            to: "orders@shopwifeyforlifey.com",
            name: "NEW BESTIEEE",
            subject: "NEW BESTIEEEE",
            body: `
            <h2>New Subscription Notification</h2>
            <p>A new subscription has been successfully created:</p>
            <ul>
              <li><strong>Email:</strong> ${paymentOp.email}</li>
              ${updatedSub.isGift
                ? `<li><strong>Gift:</strong> Yes</li>
                  <li><strong>Gift Recipient Email:</strong> ${updatedSub.giftRecipientEmail || "N/A"
                }</li>
                  <li><strong>Gift Sender Email:</strong> ${updatedSub.giftSenderEmail || "N/A"
                }</li>
              <li><strong>Special Message:</strong> ${updatedSub.specialMessage || "N/A"
                }</li>
               <li><strong>Gift Card:</strong> ${updatedSub.giftCardName || "N/A"
                }</li>`
                : ""
              }
              <li><strong>Package:</strong> ${resolvedPackageName || "N/A"
              }</li>
              ${updatedSub.edition || updatedSub.editionName
                ? `<li><strong>Planner Edition / لغة البلانر:</strong> <span style="color:#d63384;font-weight:bold;">${updatedSub.editionName ||
                (updatedSub.edition === "ar"
                  ? "النسخة العربية (Arabic Edition)"
                  : "English Edition")
                }</span></li>`
                : ""
              }
              ${updatedSub.isOutlet
                ? `<li><strong>Condition / الحالة:</strong> <span style="color:#047857;font-weight:bold;">OUTLET COPY (Ready to ship)</span></li>`
                : ""
              }
              <li><strong>Contact First Name:</strong> ${updatedSub.billingFirstName || "N/A"
              }</li>
              <li><strong>Contact Last Name:</strong> ${updatedSub.billingLastName || "N/A"
              }</li>
              <li><strong>Contact Phone:</strong> ${updatedSub.billingPhone || "N/A"}</li>
              <li><strong>Contact WhatsApp Number:</strong> ${updatedSub.billingWhatsAppNumber || "N/A"}</li>
              <li><strong>Country:</strong> ${updatedSub.country || "N/A"
              }</li>
              ${updatedSub.cart && updatedSub.cart.length > 0
                ? `<li><strong>Bundled Cart Items:</strong>
                      <ul>
                        ${updatedSub.cart
                  .map(
                    (item: any) =>
                      `<li>${item.productName} x ${item.quantity} ${item.variant
                        ? `(${item.variant.name}${item.attributes?.name
                          ? `: ${item.attributes.name}`
                          : ""
                        })`
                        : ""
                      }</li>`
                  )
                  .join("")}
                      </ul>
                     </li>`
                : ""
              }
            </ul>
          `,
            from: "noreply@shopwifeyforlifey.com",
          });
          console.log("Subscription notification email sent successfully");
        } else if (isUpgradeProcess) {
          const fromPackageName = (paymentOp.from as any)?.name || "N/A";
          const toPackageName = (paymentOp.to as any)?.name || "N/A";
          await sendMail({
            to: "orders@shopwifeyforlifey.com",
            name: "UPGRADE ALERT",
            subject: "Subscription Upgrade Notification",
            body: `
            <h2>Subscription Upgrade Notification</h2>
            <p>A user has successfully upgraded their subscription:</p>
            <ul>
              <li><strong>Email:</strong> ${updatedSub.email || paymentOp.email || updatedSub.giftSenderEmail || "N/A"}</li>
              <li><strong>First Name:</strong> ${updatedSub.firstName || "N/A"}</li>
              <li><strong>Last Name:</strong> ${updatedSub.lastName || "N/A"}</li>
              <li><strong>Phone:</strong> ${updatedSub.phone || "N/A"}</li>
              <li><strong>Upgraded From:</strong> ${fromPackageName}</li>
              <li><strong>Upgraded To:</strong> ${toPackageName}</li>
            </ul>
            `,
            from: "noreply@shopwifeyforlifey.com",
          });
          console.log("Upgrade notification email sent successfully");

          // Send upgrade confirmation email to the subscriber based on target package
          const firstName = updatedSub.firstName || "Wifey";
          const toPkgId = (paymentOp.to as any)?._id?.toString();
          const subUserLang = await getUserPreferredLanguage({
            email: updatedSub.email,
            fallbackLang: "ar",
          });

          if (toPkgId === "6965e63c6df4503dda02c12b") {
            // Wedding Planning Experience upgrade
            const { generateWeddingPlanningExperienceUpgradeEmail } = await import(
              "@/utils/weddingPlanningExperienceUpgradeEmail copy"
            );
            await sendMail({
              to: updatedSub.email,
              name: firstName,
              subject:
                subUserLang === "ar"
                  ? "تم ترقية باقتكِ بنجاح! 💖"
                  : "Your Package Has Been Upgraded! 💖",
              body: generateWeddingPlanningExperienceUpgradeEmail(firstName, subUserLang),
              from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
            });
            console.log("Wedding Planning upgrade email sent to", updatedSub.email);

            await addContactToBrevo({
              email: updatedSub.email || paymentOp.email,
              listId: 16,
              firstName: updatedSub.firstName || paymentOp.firstName,
              lastName: updatedSub.lastName || paymentOp.lastName,
              phone: updatedSub.phone || paymentOp.phone,
            });
          } else if (toPkgId === "687396821b4da119eb1c13fe") {
            // Gehaz Bestie Experience upgrade
            const { generateGehazBestieExperienceUpgradeEmail } = await import(
              "@/utils/gehazBestieExperienceUpgradeEmail"
            );
            await sendMail({
              to: updatedSub.email,
              name: firstName,
              subject:
                subUserLang === "ar"
                  ? "تم ترقية باقتكِ بنجاح! 💖"
                  : "Your Package Has Been Upgraded! 💖",
              body: generateGehazBestieExperienceUpgradeEmail(firstName, subUserLang),
              from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
            });
            console.log("Gehaz Bestie upgrade email sent to", updatedSub.email);

            await addContactToBrevo({
              email: updatedSub.email || paymentOp.email,
              listId: 5,
              firstName: updatedSub.firstName || paymentOp.firstName,
              lastName: updatedSub.lastName || paymentOp.lastName,
              phone: updatedSub.phone || paymentOp.phone,
            });
          }
        } else if (isRenewProcess) {
          const packageName = resolvedPackageName || "N/A";
          await sendMail({
            to: "orders@shopwifeyforlifey.com",
            name: "RENEWAL ALERT",
            subject: "Subscription Renewal Notification",
            body: `
            <h2>Subscription Renewal Notification</h2>
            <p>A user has successfully renewed their subscription:</p>
            <ul>
              <li><strong>Email:</strong> ${updatedSub.email || paymentOp.email || updatedSub.giftSenderEmail || "N/A"}</li>
              <li><strong>First Name:</strong> ${updatedSub.firstName || updatedSub.billingFirstName || "N/A"}</li>
              <li><strong>Last Name:</strong> ${updatedSub.lastName || updatedSub.billingLastName || "N/A"}</li>
              <li><strong>Phone:</strong> ${updatedSub.phone || updatedSub.billingPhone || "N/A"}</li>
              <li><strong>Package:</strong> ${packageName}</li>
            </ul>
            `,
            from: "noreply@shopwifeyforlifey.com",
          });
          console.log("Renewal notification email sent successfully");
        }

        // Gift flow (only send once per order/transaction)
        if (updatedSub.isGift && isFirstOfMulti) {
          const { giftMail } = await import("@/utils/giftMail");
          const recipientEmail = updatedSub.giftSenderEmail || paymentOp.giftSenderEmail || paymentOp.email;
          const senderName = updatedSub.billingFirstName || paymentOp.billingFirstName || "Bestie";
          const purchaserLang = await getUserPreferredLanguage({
            email: recipientEmail,
            fallbackLang: "ar",
          });
          await sendMail({
            to: recipientEmail,
            name: senderName,
            subject:
              purchaserLang === "ar"
                ? "شكراً لشرائكِ هدية مميزة! 🎁💖"
                : "Thank You for Your Gift Purchase! 🎁",
            body: giftMail(updatedSub._id.toString(), updatedSub.cart, purchaserLang),
            from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
          });
          console.log("Gift email sent successfully to purchaser:", recipientEmail);
        } else if (paymentOp.process === "new") {
          // Welcome emails & Brevo contact sync based on package ID
          const subPkgId =
            (updatedSub.packageID as any)?._id?.toString() ||
            (updatedSub.packageID as any)?.toString() ||
            (paymentOp.to as any)?._id?.toString() ||
            (paymentOp.to as any)?.toString();
          const targetEmail =
            (updatedSub.email || subscriptionEmail || paymentOp.email || "").trim().toLowerCase();
          const targetFirstName =
            updatedSub.firstName || paymentOp.firstName || updatedSub.billingFirstName || paymentOp.billingFirstName || "Wifey";
          const targetLastName =
            updatedSub.lastName || paymentOp.lastName || updatedSub.billingLastName || paymentOp.billingLastName || "";
          const targetPhone =
            updatedSub.phone || updatedSub.billingPhone || paymentOp.phone || "";
          const targetLang: "en" | "ar" =
            updatedSub.edition === "en" || updatedSub.edition === "ar"
              ? updatedSub.edition
              : await getUserPreferredLanguage({
                  email: targetEmail,
                  fallbackLang: "en",
                });

          if (subPkgId === "687396821b4da119eb1c13fe") {
            // Full Experience (Brevo List 5)
            const { generateWelcomeEmail } = await import(
              "@/utils/FullExperienceEmail"
            );
            try {
              await sendMail({
                to: targetEmail,
                name: targetFirstName,
                subject:
                  targetLang === "ar"
                    ? "أهلًا بيكي يا وايفي"
                    : "You're in, beautiful! Welcome to the Wifeys community 💗",
                body: generateWelcomeEmail(targetFirstName, updatedSub, targetLang),
                from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
              });
              console.log(
                "Welcome email sent successfully to",
                targetEmail
              );
            } catch (mailError) {
              console.error("Failed to send Full Experience welcome email:", mailError);
            }

            await addContactToBrevo({
              email: targetEmail,
              listId: 5,
              firstName: targetFirstName,
              lastName: targetLastName,
              phone: targetPhone,
            });
          } else if (subPkgId === "68bf6ae9c4d5c1af12cdcd37") {
            // Mini Experience (Brevo List 4)
            const { generateMiniExperienceMail } = await import(
              "@/utils/MiniExperienceEmail"
            );
            try {
              await sendMail({
                to: targetEmail,
                name: targetFirstName,
                subject:
                  targetLang === "ar"
                    ? "أهلاً بيكي في رحلة جهازك المصغّرة! 💕"
                    : "Welcome to the Mini Wifey Experience! 💕",
                body: generateMiniExperienceMail(targetFirstName, updatedSub, targetLang),
                from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
              });
              console.log(
                "Mini Experience email sent successfully to",
                targetEmail
              );
            } catch (mailError) {
              console.error("Failed to send Mini Experience email:", mailError);
            }

            await addContactToBrevo({
              email: targetEmail,
              listId: 4,
              firstName: targetFirstName,
              lastName: targetLastName,
              phone: targetPhone,
            });
          } else if (subPkgId === "6a2d9aec3def6ce76dc7babc") {
            // Mini Wedding Planning Experience (Brevo List 17)
            const { generateWelcomeEmail } = await import(
              "@/utils/weddingPlanningExperienceEmail"
            );
            try {
              await sendMail({
                to: targetEmail,
                name: targetFirstName,
                subject:
                  targetLang === "ar"
                    ? "أهلاً بيكي في فرحك مع وايفي المصغرة! 💕"
                    : "Welcome to the Mini Wedding Planning Experience! 💕",
                body: generateWelcomeEmail(targetFirstName, updatedSub, targetLang),
                from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
              });
              console.log(
                "Mini Wedding Planning Experience email sent successfully to",
                targetEmail
              );
            } catch (mailError) {
              console.error("Failed to send Mini Wedding Planning Experience email:", mailError);
            }

            await addContactToBrevo({
              email: targetEmail,
              listId: 17,
              firstName: targetFirstName,
              lastName: targetLastName,
              phone: targetPhone,
            });
          } else if (subPkgId === "6965e63c6df4503dda02c12b") {
            // Full Wedding Planning Experience (Brevo List 16)
            const { generateWelcomeEmail } = await import(
              "@/utils/weddingPlanningExperienceEmail"
            );
            try {
              await sendMail({
                to: targetEmail,
                name: targetFirstName,
                subject:
                  targetLang === "ar"
                    ? "أهلاً بيكي في فرحك مع وايفي الكاملة! 💕"
                    : "Welcome to the Wedding Planning Experience! 💕",
                body: generateWelcomeEmail(targetFirstName, updatedSub, targetLang),
                from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
              });
              console.log(
                "Wedding Planning Experience email sent successfully to",
                targetEmail
              );
            } catch (mailError) {
              console.error("Failed to send Wedding Planning Experience email:", mailError);
            }

            await addContactToBrevo({
              email: targetEmail,
              listId: 16,
              firstName: targetFirstName,
              lastName: targetLastName,
              phone: targetPhone,
            });
          }
        }
      }
    } catch (emailError) {
      console.error(
        "Failed to send subscription notification email:",
        emailError
      );
    }

    // Link user account (ensure subscription is in the array)
    const subscribedUser = (updatedSub?._id && subscriptionEmail)
      ? await UserModel.findOneAndUpdate(
        { email: subscriptionEmail },
        { isSubscribed: true, $addToSet: { subscriptions: updatedSub._id } }
      )
      : null;

    // (subscriptionPayment is already marked "confirmed" right after creation above)

    // Determine redirect based on the first subscription's package type
    if (isFirstOfMulti) {
      const giftParam = updatedSub?.isGift ? "&gift=true" : "";
      if (
        (updatedSub?.packageID as any)?._id?.toString() ===
        "68bf6ae9c4d5c1af12cdcd37" ||
        (updatedSub?.packageID as any)?._id?.toString() ===
        "6a2d9aec3def6ce76dc7babc"
      ) {
        finalRedirect = `payment/success?subscription=mini${subscribedUser ? "&account=true" : ""
          }&process=${paymentOp.process}${giftParam}`;
      } else if (
        (updatedSub?.packageID as any)?._id?.toString() ===
        "6965e63c6df4503dda02c12b"
      ) {
        finalRedirect = `payment/success?subscription=wedding${subscribedUser ? "&account=true" : ""
          }&process=${paymentOp.process}${giftParam}`;
      } else {
        finalRedirect = `payment/success?subscription=true${subscribedUser ? "&account=true" : ""
          }&process=${paymentOp.process}${giftParam}`;
      }
    }
  }

  return {
    success: true,
    redirect: finalRedirect,
  };
}

// ─── Order Handler ───────────────────────────────────────────────────
async function handleOrder(
  paymobOrderId: string,
  referenceId: string,
  isSuccess: boolean
) {
  if (!isSuccess) {
    await ordersModel.findByIdAndUpdate(referenceId, { payment: "failed" });
    return { success: false, redirect: "payment/failed" };
  }

  const res = await ordersModel.findByIdAndUpdate(
    referenceId,
    { payment: "confirmed" },
    { new: true }
  );

  if (!res) {
    console.error(`Order not found for referenceId: ${referenceId}`);
    return { success: false, redirect: "payment/failed" };
  }

  if (!res.orderID && paymobOrderId && !mongoose.Types.ObjectId.isValid(paymobOrderId)) {
    res.orderID = paymobOrderId;
    await ordersModel.findByIdAndUpdate(res._id, { orderID: paymobOrderId });
  }

  // Deduct inventory for confirmed shop order (Card / InstaPay approval) — idempotent & non-blocking
  try {
    await deductInventoryForOrder(res._id, "callback");
  } catch (invError) {
    console.error("[handleOrder] Inventory deduction error:", invError);
  }

  // Bosta integration
  try {
    if (process.env.BOSTA_API) {
      const bostaService = new BostaService();
      const webhookUrl = `https://www.shopwifeyforlifey.com/api/webhooks/bosta`;
      const deliveryPayload = bostaService.createDeliveryPayload(
        res,
        webhookUrl
      );
      console.log("Creating Bosta delivery for order:", res._id);
      const bostaResult = await bostaService.createDelivery(deliveryPayload, res);
      console.log("bostaResult" + JSON.stringify(bostaResult));
      // Handle both wrapped {success, data: {_id, trackingNumber}} and direct {_id} response formats
      // Prefer trackingNumber for shipmentID as it's the customer-facing identifier
      const bostaTrackingNumber = bostaResult?.data?.trackingNumber || bostaResult?.trackingNumber;
      const bostaShipmentID = bostaTrackingNumber || bostaResult?.data?._id || bostaResult?._id;
      if (bostaShipmentID) {
        console.log("shipmentID" + bostaShipmentID);
        await ordersModel.findByIdAndUpdate(res._id, {
          shipmentID: bostaShipmentID,
          status: "order_created",
        });
        console.log(
          "Bosta delivery created successfully:",
          bostaTrackingNumber
        );
      } else {
        console.error("Failed to create Bosta delivery — no shipmentID in response:", JSON.stringify(bostaResult));
      }
    }
  } catch (bostaError) {
    console.error("Bosta integration error:", bostaError);
  }

  const orderCustomerLang = await getUserPreferredLanguage({
    email: res.email,
    fallbackLang: "ar",
  });

  // Send order confirmation email to customer
  await sendMail({
    to: res.email,
    name: res.firstName + " " + res.lastName,
    subject:
      orderCustomerLang === "ar"
        ? "تأكيد طلبكِ من Wifey for Lifey 💕"
        : "Order Confirmation",
    body: generateEmailBody(
      res.cart,
      res.firstName,
      res.lastName,
      res.phone,
      res.email,
      res.total,
      res.subTotal,
      res.shipping,
      res.currency,
      res.address,
      res._id,
      res.cash,
      res.country,
      res.state,
      res.city,
      res.postalZip,
      res.apartment,
      orderCustomerLang
    ),
    from: "orders@shopwifeyforlifey.com",
  });

  // Send order confirmation email to admin
  await sendMail({
    to: "orders@shopwifeyforlifey.com",
    name: res.firstName + " " + res.lastName,
    subject: "Order Confirmation (Admin Copy)",
    body: generateEmailBody(
      res.cart,
      res.firstName,
      res.lastName,
      res.phone,
      res.email,
      res.total,
      res.subTotal,
      res.shipping,
      res.currency,
      res.address,
      res._id,
      res.cash,
      res.country,
      res.state,
      res.city,
      res.postalZip,
      res.apartment,
      "en"
    ),
    from: "orders@shopwifeyforlifey.com",
  });

  // Gift email
  if (res.isGift) {
    console.log("isGift" + res.isGift);
    const { giftMail } = await import("@/utils/giftMail");
    await sendMail({
      to: res.email,
      name: res.firstName,
      subject:
        orderCustomerLang === "ar"
          ? "شكراً لشرائكِ هدية مميزة! 🎁💖"
          : "Thank You for Your Gift Purchase! 🎁",
      body: giftMail(res._id.toString(), res.cart, orderCustomerLang),
      from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
    });
  }

  // Loyalty earn — BUG FIX: use subTotal (purchase amount), not redeemedLoyaltyPoints
  const loyaltyEmail =
    res.isGift && res.giftRecipientEmail
      ? res.giftRecipientEmail
      : res.email;
  await LoyaltyTransactionModel.create({
    email: loyaltyEmail,
    type: "earn",
    reason: "purchase",
    amount: res.subTotal,
  });

  if (res.redeemedLoyaltyPoints > 0) {
    await LoyaltyTransactionModel.create({
      email: loyaltyEmail,
      type: "spend",
      reason: "purchase",
      amount: res.redeemedLoyaltyPoints,
    });
  }

  // Discount usage — BUG FIX: use res.appliedDiscount (from the order document)
  if (res.appliedDiscountAmount > 0 && res.appliedDiscount) {
    await DiscountModel.findByIdAndUpdate(res.appliedDiscount, {
      $inc: { usageCount: 1 },
    });
  }

  // Check if user has an account
  const orderUser = await UserModel.findOne({ email: res.email });
  const giftParam = res.isGift ? "gift=true" : "";
  const accountParam = orderUser ? "account=true" : "";
  const queryParams = [giftParam, accountParam].filter(Boolean).join("&");
  return { success: true, redirect: `payment/success${queryParams ? `?${queryParams}` : ""}` };
}

// ─── Core Callback Processing ────────────────────────────────────────
async function processCallback(paymobOrderId: string, isSuccess: boolean) {
  console.log("==========================================");
  console.log("🔍 Processing callback for order:", paymobOrderId);
  console.log("Success:", isSuccess);
  console.log("==========================================");

  // Atomic claim: grab any record in pending, failed, or processing state.
  // "confirmed" is the only terminal success state — everything else is
  // (re-)claimable so we handle retries, stuck serverless functions, and
  // out-of-order Paymob webhooks in a single pass.
  const isObjectId = mongoose.Types.ObjectId.isValid(paymobOrderId);
  const searchFilter = isObjectId
    ? { $or: [{ paymobOrderId: String(paymobOrderId) }, { referenceId: paymobOrderId }] }
    : { paymobOrderId: String(paymobOrderId) };

  const claimableStatuses = ["pending", "failed"];
  const pendingPayment = await PendingPaymentModel.findOneAndUpdate(
    {
      ...searchFilter,
      status: { $in: claimableStatuses },
    },
    { status: "processing" },           // atomically mark as in-progress
    { new: true }
  );

  if (!pendingPayment) {
    // Either no record exists, or it's already confirmed.
    const existing = await PendingPaymentModel.findOne(searchFilter);

    if (!existing) {
      // Direct fallback for partner session orders (e.g. from Dashboard InstaPay Approval)
      const PartnerSessionOrderModel = (
        await import("@/app/modals/partnerSessionOrderModel")
      ).default;
      const partnerOrder = (isObjectId
        ? await PartnerSessionOrderModel.findById(paymobOrderId)
        : null) || (await PartnerSessionOrderModel.findOne({ paymentID: paymobOrderId }));

      if (partnerOrder) {
        console.log(`📦 Found PartnerSessionOrder directly for ID: ${paymobOrderId}`);
        return await handlePartnerSession(
          paymobOrderId,
          partnerOrder._id.toString(),
          isSuccess
        );
      }

      // Direct fallback for orders (e.g. from Dashboard InstaPay Approval)
      const directOrder = (isObjectId
        ? await ordersModel.findById(paymobOrderId)
        : null) || (await ordersModel.findOne({ orderID: paymobOrderId }));

      if (directOrder) {
        console.log(`📦 Found Order directly for ID: ${paymobOrderId}`);
        return await handleOrder(
          directOrder.orderID || paymobOrderId,
          directOrder._id.toString(),
          isSuccess
        );
      }

      // Direct fallback for subscriptions (e.g. from Dashboard InstaPay Approval)
      const directSubPayment = (isObjectId
        ? await subscriptionPaymentModel.findById(paymobOrderId)
        : null) || (await subscriptionPaymentModel.findOne({ paymentID: paymobOrderId }));

      if (directSubPayment) {
        console.log(`📦 Found SubscriptionPayment directly for ID: ${paymobOrderId}`);
        return await handleSubscription(
          directSubPayment.paymentID || paymobOrderId,
          directSubPayment._id.toString(),
          isSuccess
        );
      }

      console.error(
        `❌ No PendingPayment found for Paymob order: ${paymobOrderId}`
      );
      return { success: false, redirect: "payment/failed" };
    }

    // If the record is still "processing", another callback is actively handling it.
    // Return early — do NOT call the handler again or we'll create duplicates.
    if (existing.status === "processing") {
      console.log(
        `⏳ Payment is being processed by another callback (order: ${paymobOrderId}), skipping`
      );
      if (existing.productType === "partner_session") {
        return { success: true, redirect: `payment/success?session=true&orderId=${existing.referenceId}` };
      } else if (existing.productType === "subscription") {
        return { success: true, redirect: `payment/success?subscription=true` };
      }
      return { success: true, redirect: `payment/success` };
    }

    // Record is "confirmed" — return the appropriate success redirect
    console.log(
      `⏭️ Payment already confirmed (order: ${paymobOrderId}), skipping`
    );
    if (existing.productType === "partner_session") {
      return {
        success: true,
        redirect: `payment/success?session=true&orderId=${existing.referenceId}`,
      };
    } else if (existing.productType === "subscription") {
      // Look up subscription to check gift status
      const existingSub = await subscriptionsModel.findOne({ paymentID: String(paymobOrderId) });
      const giftParam = existingSub?.isGift ? "&gift=true" : "";
      return { success: true, redirect: `payment/success?subscription=true${giftParam}` };
    } else {
      // Look up order to check gift status
      const existingOrder = await ordersModel.findById(existing.referenceId);
      const giftParam = existingOrder?.isGift ? "?gift=true" : "";
      return { success: true, redirect: `payment/success${giftParam}` };
    }
  }

  console.log(
    `📦 Product type: ${pendingPayment.productType}, Reference: ${pendingPayment.referenceId}`
  );

  let result: { success: boolean; redirect: string };

  try {
    switch (pendingPayment.productType) {
      case "partner_session":
        result = await handlePartnerSession(
          paymobOrderId,
          pendingPayment.referenceId.toString(),
          isSuccess
        );
        break;
      case "subscription":
        result = await handleSubscription(
          pendingPayment.paymobOrderId || paymobOrderId,
          pendingPayment.referenceId.toString(),
          isSuccess
        );
        break;
      case "order":
        result = await handleOrder(
          pendingPayment.paymobOrderId || paymobOrderId,
          pendingPayment.referenceId.toString(),
          isSuccess
        );
        break;
      default:
        console.error(
          `Unknown product type: ${pendingPayment.productType}`
        );
        result = { success: false, redirect: "payment/failed" };
    }

    // Mark PendingPayment as processed
    await PendingPaymentModel.findByIdAndUpdate(pendingPayment._id, {
      status: isSuccess ? "confirmed" : "failed",
      processedAt: new Date(),
    });

    return result;
  } catch (error) {
    console.error("Error processing callback:", error);
    // Mark as failed so we can investigate
    await PendingPaymentModel.findByIdAndUpdate(pendingPayment._id, {
      status: "failed",
      processedAt: new Date(),
    });
    return { success: false, redirect: "payment/failed" };
  }
}

// CORS headers for cross-origin API calls (e.g. from dashboard)
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

// ─── OPTIONS Handler (CORS Preflight) ────────────────────────────────
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

// ─── GET Handler (Transaction Response Callback — browser redirect) ──
export async function GET(request: Request) {
  await loadDB();

  console.log("==========================================");
  console.log("🚀 CALLBACK ROUTE HIT - GET REQUEST");
  console.log("==========================================");

  try {
    const { searchParams } = new URL(request.url);
    const data: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      data[key] = value;
    });

    console.log("GET Callback Received:", data);
    console.log("Order ID:", data.order);
    console.log("Success:", data.success);

    // HMAC verification
    // if (!verifyHmac(data)) {
    //   console.error("❌ HMAC verification failed — rejecting callback");
    //   return NextResponse.redirect(`${process.env.NEXT_PUBLIC_BASE_URL}/payment/failed`);
    // }

    const isSuccess = data.success === "true";
    const paymobOrderId = data.order;

    if (!paymobOrderId) {
      console.error("❌ No order ID in callback");
      // If it's an API call, return JSON with CORS headers
      if (searchParams.get("json") === "true") {
        return NextResponse.json(
          { success: false, message: "No order ID in callback" },
          { status: 400, headers: corsHeaders }
        );
      }
      return NextResponse.redirect(`${process.env.testUrl}payment/failed`);
    }

    const result = await processCallback(paymobOrderId, isSuccess);

    // If it's an explicit API call (e.g. dashboard Instapay Approve button),
    // return JSON instead of a browser redirect.
    // IMPORTANT: Only trust the explicit `json=true` query param.
    // Do NOT sniff Accept / sec-fetch-mode — a real Paymob browser redirect
    // can satisfy those conditions and would then serve raw JSON to the customer.
    const isApiCall = searchParams.get("json") === "true";

    if (isApiCall) {
      return NextResponse.json(
        {
          success: result.success,
          redirect: result.redirect,
          message: "GET Callback handled successfully",
        },
        { headers: corsHeaders }
      );
    }

    return NextResponse.redirect(
      `${process.env.testUrl}${result.redirect}`
    );
  } catch (error) {
    console.error("Error handling GET request:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500, headers: corsHeaders }
    );
  }
}

// ─── POST Handler (Transaction Processed Callback — server-to-server) ─
export async function POST(request: Request) {
  await loadDB();

  try {
    const body = await request.json();
    console.log("POST Callback Received:", JSON.stringify(body, null, 2));

    const obj = body.obj;
    if (!obj) {
      console.error("❌ No obj in POST callback body");
      return NextResponse.json(
        { error: "Invalid callback payload" },
        { status: 400 }
      );
    }

    // HMAC verification for POST
    const { searchParams } = new URL(request.url);
    // const hmacFromQuery = searchParams.get("hmac") || body.hmac || "";
    // if (!verifyPostHmac(obj, hmacFromQuery)) {
    //   console.error("❌ POST HMAC verification failed — rejecting callback");
    //   return NextResponse.json(
    //     { error: "HMAC verification failed" },
    //     { status: 403 }
    //   );
    // }

    const isSuccess = obj.success === true;
    const paymobOrderId = String(obj.order?.id || obj.order);

    if (!paymobOrderId) {
      console.error("❌ No order ID in POST callback");
      return NextResponse.json(
        { error: "Missing order ID" },
        { status: 400 }
      );
    }

    console.log(
      `POST callback — order: ${paymobOrderId}, success: ${isSuccess}`
    );

    const result = await processCallback(paymobOrderId, isSuccess);

    return NextResponse.json({
      message: "POST Callback handled successfully",
      processed: result.success,
      productType: result.redirect,
    });
  } catch (error) {
    console.error("Error handling POST request:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
