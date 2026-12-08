import { NextResponse } from "next/server";
import { ConnectDB } from "@/app/config/db";
import PartnerSessionModel from "@/app/modals/partnerSessionModel";
import PartnerSessionOrderModel from "@/app/modals/partnerSessionOrderModel";
import { DiscountModel } from "@/app/modals/Discount";
import PendingPaymentModel from "@/app/modals/pendingPaymentModel";
import axios from "axios";
import { PACKAGE_IDS } from "@/app/modals/userModel";
import subscriptionsModel from "@/app/modals/subscriptionsModel";
import { authenticateRequest } from "@/app/lib/mobileAuth";
import {
  checkPartnerSessionAccess,
  getActiveFullPlans,
  getRequiredPlansLabel,
} from "@/utils/partnerSessionAccess";

export async function POST(req: Request) {
  try {
    await ConnectDB();
    const data = await req.json();
    const { sessionId, firstName, lastName, email, phone, discountCode, variantIndex, paymentMethod, instapayReceipt } = data;
    if (!sessionId || !firstName || !lastName || !email || !phone) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const partnerSession = await PartnerSessionModel.findById(sessionId);
    if (!partnerSession || !partnerSession.isActive) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Webinar capacity validation
    if (
      partnerSession.sessionType === "webinar" &&
      typeof partnerSession.maxCapacity === "number" &&
      partnerSession.maxCapacity > 0
    ) {
      const bookingsCount = Array.isArray(partnerSession.bookings)
        ? partnerSession.bookings.length
        : 0;

      if (bookingsCount >= partnerSession.maxCapacity) {
        return NextResponse.json(
          { error: "This webinar session is fully booked" },
          { status: 400 }
        );
      }
    }

    // Resolve variant details if variantIndex is provided
    let sessionTitle = partnerSession.title;
    let variantTitle: string | undefined = undefined;
    let variantDuration: number | undefined = undefined;
    let basePrice = Number(partnerSession.price) || 0;

    if (
      typeof variantIndex === "number" &&
      partnerSession.variants &&
      partnerSession.variants[variantIndex]
    ) {
      const variant = partnerSession.variants[variantIndex];
      variantTitle = variant.title;
      variantDuration = variant.duration;
      sessionTitle = variant.title || partnerSession.title;
      // Variant price takes absolute priority over base session price
      if (variant.price !== undefined && variant.price !== null && !isNaN(Number(variant.price))) {
        basePrice = Number(variant.price);
      }
    }

    // Resolve authenticated user subscription state from NextAuth session or mobile token
    const { isAuthenticated, user: authUser } = await authenticateRequest(req);

    // Query authoritative active subscriptions from DB when authenticated (handles multi-subscription & fresh upgrades)
    let dbSubscriptions: any[] | undefined = undefined;
    if (isAuthenticated && authUser?.email) {
      const normalizedEmail = String(authUser.email).toLowerCase().trim();
      dbSubscriptions = await subscriptionsModel
        .find({
          $or: [
            { email: normalizedEmail },
            { giftRecipientEmail: normalizedEmail },
          ],
          subscribed: true,
        })
        .select("packageID subscribed expiryDate")
        .lean();
    }

    // Enforce subscriber-only access for restricted sessions (Web + Mobile)
    if (partnerSession.subscribersOnly) {
      const access = checkPartnerSessionAccess(partnerSession, {
        isAuthenticated,
        user: authUser,
        dbSubscriptions,
      });

      if (!access.canBook) {
        if (access.reason === "not_logged_in") {
          return NextResponse.json(
            {
              error: "Please sign in with an active subscription to book this session.",
              code: "LOGIN_REQUIRED",
              requiredPlans: access.requiredPlans,
            },
            { status: 401 }
          );
        }

        const planLabel = getRequiredPlansLabel(access.requiredPlans, false);
        return NextResponse.json(
          {
            error: `This session is exclusive to ${planLabel} subscribers.`,
            code: "SUBSCRIPTION_REQUIRED",
            requiredPlans: access.requiredPlans,
          },
          { status: 403 }
        );
      }
    }

    let hasActiveSubscription = false;
    if (isAuthenticated && authUser) {
      const activeFullPlans =
        dbSubscriptions !== undefined
          ? getActiveFullPlans(dbSubscriptions)
          : getActiveFullPlans(authUser);
      hasActiveSubscription = activeFullPlans.length > 0;
    }

    let finalPrice = basePrice;
    let appliedCode: string | undefined = undefined;
    let subscriptionDiscountAmount = 0;

    // Apply subscription discount based on session configuration (percentage)
    const subPercent = hasActiveSubscription
      ? Number(partnerSession.subscriptionDiscountPercentage || 0)
      : 0;
    let priceAfterSubscription = basePrice;
    if (hasActiveSubscription && subPercent > 0) {
      priceAfterSubscription = Math.max(
        0,
        Math.round(basePrice - (basePrice * subPercent) / 100)
      );
      subscriptionDiscountAmount = Math.max(
        0,
        basePrice - priceAfterSubscription
      );
      finalPrice = priceAfterSubscription;
    }
    if (discountCode) {
      try {
        const found = await DiscountModel.findOne({
          code: new RegExp(`^${discountCode.trim()}$`, "i"),
          isActive: true,
          redeemType: { $in: ["All", "Sessions"] },
          "conditions.validFrom": { $lte: new Date() },
          "conditions.validUntil": { $gte: new Date() },
          $or: [
            { "conditions.minimumOrderAmount": { $exists: false } },
            { "conditions.minimumOrderAmount": null },
            { "conditions.minimumOrderAmount": { $lte: basePrice } },
          ],
        });
        if (found) {
          let priceAfterCode = basePrice;
          if (found.calculationType === "PERCENTAGE" && found.value) {
            priceAfterCode = Math.max(
              0,
              Math.round(basePrice - (basePrice * found.value) / 100)
            );
          } else if (
            found.calculationType === "FIXED_AMOUNT" &&
            typeof found.value === "number"
          ) {
            priceAfterCode = Math.max(0, Math.round(basePrice - found.value));
          } else {
            priceAfterCode = basePrice; // FREE_SHIPPING/unsupported -> no price change
          }
          // Choose the best discount (lower price) between subscription and code
          if (priceAfterCode < finalPrice) {
            finalPrice = priceAfterCode;
            appliedCode = found.code;
            // Code discount outranks subscription discount; unset subscription discount impact
            subscriptionDiscountAmount = 0;
          }
        }
      } catch {}
    } else {
      // Check for active automatic discounts for sessions
      try {
        const autoDiscounts = await DiscountModel.find({
          isActive: true,
          applicationType: "AUTOMATIC",
          redeemType: { $in: ["All", "Sessions"] },
          "conditions.validFrom": { $lte: new Date() },
          "conditions.validUntil": { $gte: new Date() },
          $or: [
            { "conditions.minimumOrderAmount": { $exists: false } },
            { "conditions.minimumOrderAmount": null },
            { "conditions.minimumOrderAmount": { $lte: basePrice } },
          ],
        });

        if (autoDiscounts && autoDiscounts.length > 0) {
          // Sort by highest valid minimumOrderAmount descending
          autoDiscounts.sort(
            (a, b) =>
              (b.conditions?.minimumOrderAmount || 0) -
              (a.conditions?.minimumOrderAmount || 0)
          );
          const bestAuto = autoDiscounts[0];
          let priceAfterAuto = basePrice;
          if (bestAuto.calculationType === "PERCENTAGE" && bestAuto.value) {
            priceAfterAuto = Math.max(
              0,
              Math.round(basePrice - (basePrice * bestAuto.value) / 100)
            );
          } else if (
            bestAuto.calculationType === "FIXED_AMOUNT" &&
            typeof bestAuto.value === "number"
          ) {
            priceAfterAuto = Math.max(0, Math.round(basePrice - bestAuto.value));
          }

          if (priceAfterAuto < finalPrice) {
            finalPrice = priceAfterAuto;
            appliedCode = bestAuto.code;
            subscriptionDiscountAmount = 0;
          }
        }
      } catch {}
    }

    if (finalPrice <= 0) {
      finalPrice = 0;
    }

    const profitPercentage = partnerSession.profitPercentage || 0;
    let ourProfitAmount = 0;
    // If subscription discount is applied, it comes from our profit share
    if (finalPrice === 0) {
      ourProfitAmount = 0;
    } else if (hasActiveSubscription && subPercent > 0 && !appliedCode) {
      const baseProfit = Math.round((basePrice * profitPercentage) / 100);
      ourProfitAmount = Math.max(0, baseProfit - subscriptionDiscountAmount);
    } else {
      ourProfitAmount = Math.round((finalPrice * profitPercentage) / 100);
    }

    const sessionMeetingLink =
      (partnerSession.meetingLink && partnerSession.meetingLink.trim()) ||
      (partnerSession.link && partnerSession.link.trim()) ||
      "";

    // ─── Free Session Flow (finalPrice === 0) ───────────────────────────
    if (finalPrice === 0) {
      const freeOrder = await PartnerSessionOrderModel.create({
        sessionId: partnerSession._id,
        sessionTitle,
        partnerName: partnerSession.partnerName,
        partnerEmail: partnerSession.partnerEmail,
        whatsappNumber: partnerSession.whatsappNumber,
        clientFirstName: firstName,
        clientLastName: lastName,
        clientEmail: email,
        clientPhone: phone,
        appliedDiscountCode: appliedCode,
        basePrice,
        finalPrice: 0,
        subscriptionDiscountAmount,
        profitPercentage,
        ourProfitAmount: 0,
        paymentID: "FREE",
        variantTitle,
        variantDuration,
        link: sessionMeetingLink,
        meetingLink: sessionMeetingLink,
        sessionType: partnerSession.sessionType || "one-to-one",
        status: "paid",
      });

      // Record in partner session bookings array
      try {
        await PartnerSessionModel.findByIdAndUpdate(partnerSession._id, {
          $push: {
            bookings: {
              orderId: freeOrder._id?.toString(),
              clientFirstName: firstName,
              clientLastName: lastName,
              clientEmail: email,
              clientPhone: phone,
              variantTitle,
              bookedAt: new Date(),
              status: "paid",
            },
          },
        });
      } catch (err) {
        console.error("Failed to append booking record to session:", err);
      }

      // Send confirmation emails
      try {
        const { sendMail } = await import("@/lib/email");
        const { SessionBookingPartnerMail } = await import(
          "@/utils/SessionBookingPartnerMail"
        );
        const body = SessionBookingPartnerMail(
          sessionTitle,
          firstName,
          lastName,
          email,
          phone
        );
        await sendMail({
          to: partnerSession.partnerEmail,
          subject: "New Session Confirmed",
          name: partnerSession.partnerName,
          body,
          from: "partners@shopwifeyforlifey.com",
        });
        await sendMail({
          to: "orders@shopwifeyforlifey.com",
          subject: "New Session Confirmed",
          name: partnerSession.partnerName,
          body,
          from: "partners@shopwifeyforlifey.com",
        });

        if (String(partnerSession._id) === "6acfa82b936fe79b1c127ed6") {
          const { getAppliancesMasterClassEmailHtml } = await import(
            "@/utils/AppliancesMasterClassSessionMail"
          );
          const appliancesBody = getAppliancesMasterClassEmailHtml({
            clientName: `${firstName} ${lastName}`.trim(),
            orderId: freeOrder._id?.toString(),
          });
          await sendMail({
            to: email,
            subject: "تأكيد حجز ورشة أجهزة بيتك - Appliances Master Class 💕",
            name: `${firstName} ${lastName}`.trim(),
            body: appliancesBody,
            from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
          });
        } else if (String(partnerSession._id) === "6a88988e5e832f13002e8653") {
          const { sexEducationSessionEmailHtml } = await import(
            "@/utils/SexEducationSessionMail"
          );
          await sendMail({
            to: email,
            subject: "Your Sex Education FAQs Session Booking Confirmation 💕",
            name: `${firstName} ${lastName}`.trim(),
            body: sexEducationSessionEmailHtml,
            from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
          });
        } else {
          const { SessionBookingClientMail } = await import(
            "@/utils/SessionBookingClientMail"
          );
          const clientBody = SessionBookingClientMail({
            clientFirstName: firstName,
            clientLastName: lastName,
            sessionTitle: variantTitle ? `${sessionTitle} - ${variantTitle}` : sessionTitle,
            partnerName: partnerSession.partnerName,
            sessionType: partnerSession.sessionType,
            partnerWhatsApp: partnerSession.whatsappNumber,
            meetingLink: sessionMeetingLink,
            finalPrice: 0,
            orderId: freeOrder._id?.toString(),
          });
          await sendMail({
            to: email,
            subject: `Your Booking is Confirmed: ${sessionTitle} 💕`,
            name: `${firstName} ${lastName}`.trim(),
            body: clientBody,
            from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
          });
        }
      } catch (e) {
        console.error("Failed to send partner/client confirmation email for free booking", e);
      }

      const isWebinar = partnerSession.sessionType === "webinar";
      const redirectTarget = sessionMeetingLink
        ? sessionMeetingLink
        : !isWebinar && partnerSession.whatsappNumber
        ? `https://wa.me/${String(partnerSession.whatsappNumber).replace(/[^0-9]/g, "")}`
        : `/payment/success?session=true&orderId=${freeOrder._id}`;

      return NextResponse.json(
        {
          success: true,
          isFree: true,
          link: redirectTarget,
          orderId: freeOrder._id,
        },
        { status: 200 }
      );
    }

    // ─── InstaPay Flow (manual receipt review) ──────────────────────────
    if (paymentMethod === "instapay") {
      if (!instapayReceipt) {
        return NextResponse.json(
          { error: "Please upload your InstaPay receipt screenshot" },
          { status: 400 }
        );
      }

      const instapayOrder = await PartnerSessionOrderModel.create({
        sessionId: partnerSession._id,
        sessionTitle,
        partnerName: partnerSession.partnerName,
        partnerEmail: partnerSession.partnerEmail,
        whatsappNumber: partnerSession.whatsappNumber,
        clientFirstName: firstName,
        clientLastName: lastName,
        clientEmail: email,
        clientPhone: phone,
        appliedDiscountCode: appliedCode,
        basePrice,
        finalPrice,
        subscriptionDiscountAmount,
        profitPercentage,
        ourProfitAmount,
        paymentID: `instapay-${Date.now()}`,
        paymentMethod: "instapay",
        instapayReceipt,
        variantTitle,
        variantDuration,
        link: sessionMeetingLink,
        meetingLink: sessionMeetingLink,
        sessionType: partnerSession.sessionType || "one-to-one",
        status: "instapay_review",
      });

      // Record in partner session bookings array
      try {
        await PartnerSessionModel.findByIdAndUpdate(partnerSession._id, {
          $push: {
            bookings: {
              orderId: instapayOrder._id?.toString(),
              clientFirstName: firstName,
              clientLastName: lastName,
              clientEmail: email,
              clientPhone: phone,
              variantTitle,
              bookedAt: new Date(),
              status: "instapay_review",
            },
          },
        });
      } catch (err) {
        console.error("Failed to append instapay booking record to session:", err);
      }

      // Register PendingPayment record for callback/approval tracking
      await PendingPaymentModel.create({
        paymobOrderId: instapayOrder.paymentID,
        productType: "partner_session",
        referenceId: instapayOrder._id,
      });

      // Notify admin about the pending instapay review
      try {
        const { sendMail } = await import("@/lib/email");
        await sendMail({
          to: "orders@shopwifeyforlifey.com",
          subject: `New InstaPay Session Booking - Pending Review`,
          name: "Admin",
          body: `
            <h2>New InstaPay Session Booking</h2>
            <p><strong>Session:</strong> ${sessionTitle}</p>
            <p><strong>Client:</strong> ${firstName} ${lastName}</p>
            <p><strong>Email:</strong> ${email}</p>
            <p><strong>Phone:</strong> ${phone}</p>
            <p><strong>Amount:</strong> EGP ${finalPrice}</p>
            <p><strong>Receipt:</strong> <a href="${instapayReceipt}">View Receipt</a></p>
            <p><strong>Order ID:</strong> ${instapayOrder._id}</p>
          `,
          from: "partners@shopwifeyforlifey.com",
        });
      } catch (e) {
        console.error("Failed to send instapay review notification email", e);
      }

      return NextResponse.json(
        {
          success: true,
          isInstapay: true,
          orderId: instapayOrder._id,
          message: "Your booking is under review. Our team will verify your payment within 24 hours.",
        },
        { status: 200 }
      );
    }

    // ─── Paid Session Flow (Paymob) ─────────────────────────────────────
    const specialReference = `partner-${Date.now()}-${Math.floor(
      Math.random() * 1000
    )}`;
    const order = await axios.post(
      "https://accept.paymob.com/v1/intention/",
      {
        amount: finalPrice * 100,
        currency: "EGP",
        payment_methods: [5220324, 5220322, 5220323, 5613242],
        billing_data: {
          apartment: "",
          first_name: firstName,
          last_name: lastName,
          street: "street",
          building: "building",
          phone_number: phone,
          city: "Cairo",
          country: "EG",
          email,
          floor: "floor",
          state: "Cairo",
        },
        extras: {
          ee: "partner_session",
        },
        special_reference: specialReference,
        expiration: 3600,
        notification_url: `${process.env.testUrl}api/callback`,
        redirection_url: `${process.env.testUrl}api/callback`,
      },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Token ${process.env.PaymobSecretKey}`,
        },
      }
    );

    await PartnerSessionOrderModel.create({
      sessionId: partnerSession._id,
      sessionTitle,
      partnerName: partnerSession.partnerName,
      partnerEmail: partnerSession.partnerEmail,
      whatsappNumber: partnerSession.whatsappNumber,
      clientFirstName: firstName,
      clientLastName: lastName,
      clientEmail: email,
      clientPhone: phone,
      appliedDiscountCode: appliedCode,
      basePrice,
      finalPrice,
      subscriptionDiscountAmount,
      profitPercentage,
      ourProfitAmount,
      paymentID: order.data.payment_keys?.[0]?.order_id || undefined,
      variantTitle,
      variantDuration,
      link: sessionMeetingLink,
      meetingLink: sessionMeetingLink,
      status: "pending",
    });

    // Register in PendingPayment for callback lookup
    const createdPartnerOrder = await PartnerSessionOrderModel.findOne({
      paymentID: order.data.payment_keys?.[0]?.order_id,
    });
    if (createdPartnerOrder && order.data.payment_keys?.[0]?.order_id) {
      await PendingPaymentModel.create({
        paymobOrderId: String(order.data.payment_keys[0].order_id),
        productType: "partner_session",
        referenceId: createdPartnerOrder._id,
      });
    }

    return NextResponse.json(
      { token: order.data.client_secret },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Partner session booking error", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 }
    );
  }
}
