import { sendMail } from "@/lib/email";
import { generateEmailBody } from "@/utils/generateOrderEmail";
import { getUserPreferredLanguage } from "@/utils/getUserPreferredLanguage";
import { ConnectDB } from "@/app/config/db";
import ordersModel from "@/app/modals/ordersModel";
import subscriptionsModel from "@/app/modals/subscriptionsModel";
import axios from "axios";
import { NextResponse } from "next/server";
import productsModel from "@/app/modals/productsModel";
import { LoyaltyTransactionModel } from "@/app/modals/loyaltyTransactionModel";
import { DiscountModel } from "@/app/modals/Discount";
import BostaService, { BostaAddress } from "@/app/services/bostaService";
import UserModel, { PACKAGE_IDS } from "@/app/modals/userModel";
import subscriptionPaymentModel from "@/app/modals/subscriptionPaymentModel";
import PendingPaymentModel from "@/app/modals/pendingPaymentModel";
import packageModel from "@/app/modals/packageModel";
import { deductInventoryForOrder } from "@/app/services/inventoryService";

const loadDB = async () => {
  console.log("hna");
  await ConnectDB();
};

export async function POST(request: Request) {
  await loadDB();
  const data = await request.json();
  console.log("dataMigo" + JSON.stringify(data))
  console.log("shippinga" + data.shipping);

  const items = data.cart || [];
  console.log("items" + items.length);

  if (data.cash === "cash") {
    console.log("BOSTACHECK" + data.bostaZone);
    try {
      console.log("redeemedLoyaltyPoints" + data.loyalty.redeemedPoints);
      console.log("appliedDiscount" + data.appliedDiscount);

      const res = await ordersModel.create({
        email: data.email,
        orderID: "",
        country: data.country,
        firstName: data.firstName,
        lastName: data.lastName,
        address: data.address,
        apartment: data.apartment,
        postalZip: data.postalZip,
        city: data.bostaCityName,
        state: data.bostaZoneName,
        phone: data.phone,
        isGift: data.isGift,
        giftRecipientEmail: data.giftRecipientEmail ? data.giftRecipientEmail.toLowerCase() : data.giftRecipientEmail,
        specialMessage: data.specialMessage,
        giftCardName: data.giftCardName,
        redeemedLoyaltyPoints: data.loyalty.redeemedPoints,
        appliedDiscount: data.appliedDiscount,
        appliedDiscountAmount: data.appliedDiscountAmount,
        cash: data.cash, // Payment method: Cash or not
        paymentMethod: data.paymentMethod,
        cart: items,
        subTotal: data.subTotal,
        shipping: data.shipping,
        total: data.total,
        billingCountry: data.billingCountry,
        billingFirstName: data.billingFirstName,
        billingState: data.billingState,
        billingLastName: data.billingLastName,
        billingEmail: data.billingEmail,
        billingPhone: data.billingPhone,
        billingAddress: data.billingAddress,
        billingApartment: data.billingApartment,
        billingPostalZip: data.billingPostalZip,
        bostaCity: data.bostaCity,
        bostaCityName: data.bostaCityName,
        bostaZone: data.bostaZone || "",
        bostaZoneName: data.bostaZoneName || "",
        bostaDistrict: data.bostaDistrict || "",
        bostaDistrictName: data.bostaDistrictName || "",
      });

      // Deduct inventory atomically & idempotently for Cash order
      try {
        await deductInventoryForOrder(res._id, "cash_checkout");
      } catch (invErr) {
        console.error("[payment:cash] Inventory deduction error:", invErr);
      }

      const loyalty = await LoyaltyTransactionModel.create({
        email: data.email,
        type: "earn",
        reason: "purchase",
        amount: data.subTotal,
      });
      if (data.loyalty.redeemedPoints > 0) {
        const loyalty = await LoyaltyTransactionModel.create({
          email: data.email,
          type: "spend",
          reason: "purchase",
          amount: data.loyalty.redeemedPoints,
        });
      }
      if (data.appliedDiscountAmount > 0) {
        await DiscountModel.findByIdAndUpdate(data.appliedDiscount, {
          $inc: { usageCount: 1 },
        });
      }
      console.log("orderID" + res._id);
      console.log(data.subTotal);
      console.log(data.shipping);
      console.log(data.state);

      // Create Bosta delivery if enabled
      try {
        if (process.env.BOSTA_API) {
          const bostaService = new BostaService();

          // Default pickup address (you should configure this in your environment)
          // const pickupAddress: BostaAddress = {
          //   city: process.env.BOSTA_PICKUP_CITY || "Cairo",
          //   zoneId: process.env.BOSTA_PICKUP_ZONE_ID || "NQz5sDOeG",
          //   districtId: process.env.BOSTA_PICKUP_DISTRICT_ID || "aiJudRHeOt",
          //   firstLine:
          //     process.env.BOSTA_PICKUP_ADDRESS || "Your Business Address",
          //   secondLine: process.env.BOSTA_PICKUP_ADDRESS_2 || "",
          //   buildingNumber: process.env.BOSTA_PICKUP_BUILDING || "123",
          //   floor: process.env.BOSTA_PICKUP_FLOOR || "1",
          //   apartment: process.env.BOSTA_PICKUP_APARTMENT || "1",
          // };

          // // Default return address
          // const returnAddress: BostaAddress = {
          //   city: process.env.BOSTA_RETURN_CITY || "Cairo",
          //   zoneId: process.env.BOSTA_RETURN_ZONE_ID || "NQz5sDOeG",
          //   districtId: process.env.BOSTA_RETURN_DISTRICT_ID || "aiJudRHeOt",
          //   firstLine:
          //     process.env.BOSTA_RETURN_ADDRESS || "Your Return Address",
          //   secondLine: process.env.BOSTA_RETURN_ADDRESS_2 || "",
          //   buildingNumber: process.env.BOSTA_RETURN_BUILDING || "123",
          //   floor: process.env.BOSTA_RETURN_FLOOR || "1",
          //   apartment: process.env.BOSTA_RETURN_APARTMENT || "1",
          // };

          const webhookUrl = `https://www.shopwifeyforlifey.com/api/webhooks/bosta`;

          const deliveryPayload = bostaService.createDeliveryPayload(
            res,
            // pickupAddress,
            // returnAddress,
            webhookUrl
          );

          console.log("Creating Bosta delivery for order:", res._id);
          const bostaResult = await bostaService.createDelivery(
            deliveryPayload,
            res
          );
          // console.log("bostaResult" + bostaResult);
          console.log("bostaResult" + JSON.stringify(bostaResult));
          // Handle both wrapped {success, data: {_id, trackingNumber}} and direct {_id} response formats
          // Prefer trackingNumber for shipmentID as it's the customer-facing identifier
          const bostaTrackingNumber = bostaResult?.data?.trackingNumber || bostaResult?.trackingNumber;
          const bostaShipmentID = bostaTrackingNumber || bostaResult?.data?._id || bostaResult?._id;
          if (bostaShipmentID) {
            // Update order with shipment ID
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
            console.error(
              "Failed to create Bosta delivery — no shipmentID in response:",
              JSON.stringify(bostaResult)
            );
            // Don't fail the order creation if Bosta fails
          }
        }
      } catch (bostaError) {
        console.error("Bosta integration error:", bostaError);
        // Don't fail the order creation if Bosta fails
      }

      const customerLang = await getUserPreferredLanguage({
        email: data.email,
        fallbackLang: "ar",
      });

      // If it's a gift, send gift email to purchaser
      if (data.isGift) {
        const { giftMail } = await import("@/utils/giftMail");
        await sendMail({
          to: data.email,
          name: data.firstName,
          subject:
            customerLang === "ar"
              ? "شكراً لشرائكِ هدية مميزة! 🎁💖"
              : "Thank You for Your Gift Purchase! 🎁",
          body: giftMail(res._id.toString(), items, customerLang),
          from: "Wifey For Lifey <orders@shopwifeyforlifey.com>",
        });
      }

      // Send to customer
      await sendMail({
        to: data.email,
        from: "noreply@shopwifeyforlifey.com",
        name: "Order Confirmation",
        subject:
          customerLang === "ar"
            ? "تأكيد طلبكِ من Wifey for Lifey 💕"
            : "Order Confirmation",
        body: generateEmailBody(
          items,
          data.firstName,
          data.lastName,
          data.phone,
          data.email,
          data.total,
          data.subTotal,
          data.shipping,
          data.currency,
          data.address,
          res._id,
          data.cash,
          data.country,
          data.state,
          data.city,
          data.postalZip,
          data.apartment,
          customerLang
        ),
      });

      // Send to admin
      await sendMail({
        to: "orders@shopwifeyforlifey.com",
        from: "noreply@shopwifeyforlifey.com",
        name: "Order Confirmation",
        subject: "Order Confirmation (Admin Copy)",
        body: generateEmailBody(
          items,
          data.firstName,
          data.lastName,
          data.phone,
          data.email,
          data.total,
          data.subTotal,
          data.shipping,
          data.currency,
          data.address,
          res._id,
          data.cash,
          data.country,
          data.state,
          data.city,
          data.postalZip,
          data.apartment,
          "en"
        ),
      });

      // await sendMail({
      //     to: "anchuva.store@gmail.com",
      //     name: "Order Confirmation",
      //     subject: "Order Confirmation",
      //     body:generateEmailBody(items,data.firstName,data.lastName,data.phone,data.email, data.total,data.subTotal,data.shipping,data.currency,data.address,res._id,data.cash,data.country,data.state,data.city,data.postalZip,data.apartment)
      //     // body: `<a href=${verificationLink}> click here to verify your account</a>`,
      //     //   body: compileWelcomeTemplate("Vahid", "youtube.com/@sakuradev"),
      // });
      return NextResponse.json({ token: "wiig" }, { status: 200 });
    } catch (err: any) {
      return NextResponse.json({ message: err.message }, { status: 400 });
    }
  }
  else if (data.cash === "instapay") {
    const specialReference = `instapay-ref-${Date.now()}-${Math.floor(
      Math.random() * 1000
    )}`;

    try {
      if (data.subscription) {
        // Subscription flow for Instapay
        const user = await UserModel.findOne({ email: data.email }).populate({
          path: "subscriptions",
          options: { sort: { expiryDate: -1 } },
        });

        // Find the main subscription (exclude Bestie)
        const mainSub = user?.subscriptions?.find(
          (sub: any) =>
            sub.packageID?.toString() !== PACKAGE_IDS.WEDDING_PLANNING_BESTIE
        ) as any;
        const fromPackageID = mainSub?.packageID || null;

        const subPayment = await subscriptionPaymentModel.create({
          paymentID: specialReference,
          email: data.email,
          userID: user?._id,
          process: data.process || "new",
          from: fromPackageID,
          to: data.subscription,
          paymentMethod: "instapay",
          instapayReciept: data.instapayReciept,
          cart: items,
          // Parity fields from subscription schema
          packageID: data.subscription,
          selectedDuration: data.selectedDuration,
          subscribed: false,
          redeemedLoyaltyPoints: data.loyalty?.redeemedPoints || 0,
          appliedDiscount: data.appliedDiscount,
          appliedDiscountAmount: data.appliedDiscountAmount,
          // User information
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          whatsAppNumber: data.whatsAppNumber,
          // Gift information
          isGift: data.isGift,
          pickupFromBazar: data.pickupFromBazar,
          giftRecipientEmail: data.giftRecipientEmail ? data.giftRecipientEmail.toLowerCase() : data.giftRecipientEmail,
          specialMessage: data.specialMessage,
          giftCardName: data.giftCardName,
          // Address information
          country: data.country,
          address: data.address,
          apartment: data.apartment,
          city: data.bostaCityName,
          state: data.bostaZoneName,
          postalZip: data.postalZip,
          // Billing information
          billingCountry: data.billingCountry,
          billingFirstName: data.billingFirstName,
          billingLastName: data.billingLastName,
          billingState: data.billingState,
          billingAddress: data.billingAddress,
          billingApartment: data.billingApartment,
          billingPostalZip: data.billingPostalZip,
          billingCity: data.billingCity,
          billingPhone: data.billingPhone,
          // Payment information
          total: data.total,
          subTotal: data.subTotal,
          shipping: data.shipping,
          currency: data.currency,
          // Bosta
          bostaCity: data.bostaCity,
          bostaCityName: data.bostaCityName,
          bostaZone: data.bostaZone,
          bostaZoneName: data.bostaZoneName,
          bostaDistrict: data.bostaDistrict,
          bostaDistrictName: data.bostaDistrictName,
          // Status
          status: "pending",
          expiresAt: new Date(Date.now() + 20 * 60 * 1000),
        });

        // Register in PendingPayment for tracking
        await PendingPaymentModel.create({
          paymobOrderId: specialReference,
          productType: "subscription",
          referenceId: subPayment._id,
        });


        // Resolve package name from DB since subPayment.packageID is an unpopulated ObjectId
        let instapayPackageName = (subPayment.packageID as any)?.name;
        if (!instapayPackageName && subPayment.packageID) {
          const pkgDoc = await packageModel
            .findById(subPayment.packageID)
            .select("name")
            .lean();
          instapayPackageName = (pkgDoc as any)?.name;
        }

        // Send to admin about this subscription
        await sendMail({
          to: "orders@shopwifeyforlifey.com",
          name: "NEW Pending Subscription Request",
          subject: "NEW Pending Subscription Request",
          body: `
          <h2>New Subscription Notification</h2>
          <p>A new subscription has been successfully created:</p>
          <ul>
            <li><strong>Email:</strong> ${subPayment.email}</li>
            ${subPayment.isGift
              ? `<li><strong>Gift:</strong> Yes</li>
            <li><strong>Gift Recipient Email:</strong> ${subPayment.giftRecipientEmail || "N/A"
              }</li>
            <li><strong>Special Message:</strong> ${subPayment.specialMessage || "N/A"
              }</li>
             <li><strong>Gift Card:</strong> ${subPayment.giftCardName || "N/A"
              }</li>`
              : ""
            }
            <li><strong>Package:</strong> ${instapayPackageName || "N/A"
            }</li>
            <li><strong>First Name:</strong> ${subPayment.firstName || "N/A"
            }</li>
            <li><strong>Last Name:</strong> ${subPayment.lastName || "N/A"
            }</li>
            <li><strong>Phone:</strong> ${subPayment.phone || "N/A"}</li>
            <li><strong>Country:</strong> ${subPayment.country || "N/A"
            }</li>
          </ul>
        `,
          from: "noreply@shopwifeyforlifey.com",
        });

        return NextResponse.json(
          {
            token: "wiig",
            success: true,
            subscriptionId: subPayment._id.toString(),
          },
          { status: 200 }
        );
      } else {
        // Order flow for Instapay
        const res = await ordersModel.create({
          email: data.email,
          orderID: specialReference,
          country: data.country,
          firstName: data.firstName,
          lastName: data.lastName,
          address: data.address,
          apartment: data.apartment,
          postalZip: data.postalZip,
          city: data.bostaCityName || data.city,
          state: data.bostaZoneName || data.state,
          phone: data.phone,
          isGift: data.isGift,
          giftRecipientEmail: data.giftRecipientEmail,
          specialMessage: data.specialMessage,
          giftCardName: data.giftCardName,
          redeemedLoyaltyPoints: data.loyalty?.redeemedPoints || 0,
          appliedDiscount: data.appliedDiscount,
          appliedDiscountAmount: data.appliedDiscountAmount,
          cash: data.cash,
          paymentMethod: "instapay",
          instapayReciept: data.instapayReciept,
          cart: items,
          subTotal: data.subTotal,
          shipping: data.shipping,
          total: data.total,
          billingCountry: data.billingCountry,
          billingFirstName: data.billingFirstName,
          billingState: data.billingState,
          billingLastName: data.billingLastName,
          billingEmail: data.billingEmail,
          billingPhone: data.billingPhone,
          billingAddress: data.billingAddress,
          billingApartment: data.billingApartment,
          billingPostalZip: data.billingPostalZip,
          bostaCity: data.bostaCity,
          bostaCityName: data.bostaCityName,
          bostaZone: data.bostaZone || "",
          bostaZoneName: data.bostaZoneName || "",
          bostaDistrict: data.bostaDistrict || "",
          bostaDistrictName: data.bostaDistrictName || "",
        });

        // Register in PendingPayment for consistency
        await PendingPaymentModel.create({
          paymobOrderId: specialReference,
          productType: "order",
          referenceId: res._id,
        });

        console.log("orderID" + res._id);

        // Send to customer


        // Send to admin
        await sendMail({
          to: "orders@shopwifeyforlifey.com",
          from: "noreply@shopwifeyforlifey.com",
          name: "Order Confirmation",
          subject: "Order Confirmation (Admin Copy)",
          body: generateEmailBody(
            items,
            data.firstName,
            data.lastName,
            data.phone,
            data.email,
            data.total,
            data.subTotal,
            data.shipping,
            data.currency,
            data.address,
            res._id,
            data.cash,
            data.country,
            data.state,
            data.city,
            data.postalZip,
            data.apartment
          ),
        });

        return NextResponse.json(
          {
            token: "wiig",
            success: true,
            orderId: res._id.toString(),
          },
          { status: 200 }
        );
      }
    } catch (err: any) {
      console.error("Instapay error:", err);
      return NextResponse.json({ message: err.message }, { status: 400 });
    }
  }
  else if (data.cash === "card") {
    console.log("amount" + data.total);
    try {
      const specialReference = `ref-${Date.now()}-${Math.floor(
        Math.random() * 1000
      )}`;
      console.log(specialReference);
      console.log("firstDebug" + data.subscription);
      console.log("total" + data.total);
      if (data.subscription) {
        let userSub = null;
        if (data.process === "upgrade" || data.process === "renew") {
          userSub = await UserModel.findOne({ email: data.email }).populate({
            path: "subscriptions",
            options: { sort: { expiryDate: -1 } },
          });
        }
        // Find the main subscription (exclude Bestie)
        const existingSub = userSub?.subscriptions?.find(
          (sub: any) =>
            sub.packageID?.toString() !== PACKAGE_IDS.WEDDING_PLANNING_BESTIE
        ) as any;

        const order = await axios.post(
          "https://accept.paymob.com/v1/intention/",
          {
            amount: data.total * 100,
            currency: "EGP",
            payment_methods: [5220324, 5220322, 5220323, 5613242],
            // "items": [
            //   {
            //     "name": "Item name",
            //     "amount": 2000,
            //     "description": "Item description",
            //     "quantity": 1
            //   }
            // ],
            billing_data: {
              apartment: existingSub?.apartment || data.appartment || "apartment",
              first_name: existingSub?.firstName || data.firstName || "firstName",
              last_name: existingSub?.lastName || data.lastName || "lastName",
              street: existingSub?.address || "street",
              building: "building",
              phone_number: existingSub?.phone || data.phone || "phone",
              city: existingSub?.city || data.city || "city",
              country: existingSub?.country || data.country || "country",
              email: existingSub?.email || data.email || "email",
              floor: "floor",
              state: existingSub?.state || data.state || "state",
            },
            extras: {
              ee: "subscription",
            },
            special_reference: specialReference,
            expiration: 3600,
            notification_url: `${process.env.testUrl}api/callback`,
            redirection_url: `${process.env.testUrl}api/callback`,
          }, // Request body
          {
            headers: {
              "Content-Type": "application/json",
              Authorization: `Token ${process.env.PaymobSecretKey}`,
            },
          }
        );
        console.log("order" + JSON.stringify(order.data, null, 2));
        console.log("orderData" + order.data.payment_keys[0].order_id);

        if (data.process === "upgrade" || data.process === "renew") {
          // Upgrade/Renew flow: record a pending payment operation, do NOT mutate subscription here
          const user = userSub;

          const fromPackageID = existingSub?.packageID || null;
          await subscriptionPaymentModel.create({
            paymentID: order.data.payment_keys[0].order_id,
            email: data.isGift ? (data.giftRecipientEmail || "") : data.email,
            userID: user?._id,
            process: data.process,
            from: fromPackageID,
            to: data.subscription,
            paymentMethod: data.paymentMethod,
            cart: items,
            // Parity fields from subscription schema
            packageID: data.subscription,
            selectedDuration: data.selectedDuration,
            subscribed: false,
            redeemedLoyaltyPoints: data.loyalty?.redeemedPoints || 0,
            appliedDiscount: data.appliedDiscount,
            appliedDiscountAmount: data.appliedDiscountAmount,
            // User information
            firstName: data.firstName,
            lastName: data.lastName,
            phone: data.phone,
            whatsAppNumber: data.whatsAppNumber,
            // Gift information
            isGift: data.isGift,
            pickupFromBazar: data.pickupFromBazar,
            giftSenderEmail: data.isGift ? data.email : undefined,
            giftRecipientEmail: data.giftRecipientEmail,
            specialMessage: data.specialMessage,
            giftCardName: data.giftCardName,
            // Address information
            country: data.country,
            address: data.address,
            apartment: data.apartment,
            city: data.bostaCityName,
            state: data.bostaZoneName,
            postalZip: data.postalZip,
            // Billing information
            billingCountry: data.billingCountry,
            billingFirstName: data.billingFirstName,
            billingLastName: data.billingLastName,
            billingState: data.billingState,
            billingAddress: data.billingAddress,
            billingApartment: data.billingApartment,
            billingPostalZip: data.billingPostalZip,
            billingCity: data.billingCity,
            billingPhone: data.billingPhone,
            // Payment information
            total: data.total,
            subTotal: data.subTotal,
            shipping: data.shipping,
            currency: data.currency,
            // Bosta
            bostaCity: data.bostaCity,
            bostaCityName: data.bostaCityName,
            bostaZone: data.bostaZone,
            bostaZoneName: data.bostaZoneName,
            bostaDistrict: data.bostaDistrict,
            bostaDistrictName: data.bostaDistrictName,
            // Status
            status: "pending",
            expiresAt: new Date(Date.now() + 20 * 60 * 1000),
          });

          // Register in PendingPayment for callback lookup
          await PendingPaymentModel.create({
            paymobOrderId: String(order.data.payment_keys[0].order_id),
            productType: "subscription",
            referenceId: (await subscriptionPaymentModel.findOne({ paymentID: order.data.payment_keys[0].order_id }))._id,
          });

          return NextResponse.json(
            { token: order.data.client_secret },
            { status: 200 }
          );
        } else {
          // New subscription flow: record a pending payment operation, do NOT create subscription yet
          const user = await UserModel.findOne({ email: data.email }).populate({
            path: "subscriptions",
            options: { sort: { expiryDate: -1 } },
          });

          // Find the main subscription (exclude Bestie)
          const mainSub = user?.subscriptions?.find(
            (sub: any) =>
              sub.packageID?.toString() !== PACKAGE_IDS.WEDDING_PLANNING_BESTIE
          ) as any;
          const fromPackageID = mainSub?.packageID || null;
          await subscriptionPaymentModel.create({
            paymentID: order.data.payment_keys[0].order_id,
            email: data.isGift ? (data.giftRecipientEmail || "") : data.email,
            userID: user?._id,
            process: "new",
            from: fromPackageID,
            to: data.subscription,
            paymentMethod: data.paymentMethod,
            cart: items,
            // Parity fields from subscription schema
            packageID: data.subscription,
            selectedDuration: data.selectedDuration,
            subscribed: false,
            redeemedLoyaltyPoints: data.loyalty?.redeemedPoints || 0,
            appliedDiscount: data.appliedDiscount,
            appliedDiscountAmount: data.appliedDiscountAmount,
            // User information
            firstName: data.firstName,
            lastName: data.lastName,
            phone: data.phone,
            whatsAppNumber: data.whatsAppNumber,
            // Gift information
            isGift: data.isGift,
            pickupFromBazar: data.pickupFromBazar,
            giftRecipientEmail: data.giftRecipientEmail,
            giftSenderEmail: data.isGift ? data.email : undefined,
            specialMessage: data.specialMessage,
            giftCardName: data.giftCardName,
            // Address information
            country: data.country,
            address: data.address,
            apartment: data.apartment,
            city: data.bostaCityName,
            state: data.bostaZoneName,
            postalZip: data.postalZip,
            // Billing information
            billingCountry: data.billingCountry,
            billingFirstName: data.billingFirstName,
            billingLastName: data.billingLastName,
            billingState: data.billingState,
            billingAddress: data.billingAddress,
            billingApartment: data.billingApartment,
            billingPostalZip: data.billingPostalZip,
            billingCity: data.billingCity,
            billingPhone: data.billingPhone,
            // Payment information
            total: data.total,
            subTotal: data.subTotal,
            shipping: data.shipping,
            currency: data.currency,
            // Bosta
            bostaCity: data.bostaCity,
            bostaCityName: data.bostaCityName,
            bostaZone: data.bostaZone,
            bostaZoneName: data.bostaZoneName,
            bostaDistrict: data.bostaDistrict,
            bostaDistrictName: data.bostaDistrictName,
            // Status
            status: "pending",
            expiresAt: new Date(Date.now() + 20 * 60 * 1000),
          });

          // Register in PendingPayment for callback lookup
          await PendingPaymentModel.create({
            paymobOrderId: String(order.data.payment_keys[0].order_id),
            productType: "subscription",
            referenceId: (await subscriptionPaymentModel.findOne({ paymentID: order.data.payment_keys[0].order_id }))._id,
          });

          return NextResponse.json(
            { token: order.data.client_secret },
            { status: 200 }
          );
        }
      } else {
        const order = await axios.post(
          "https://accept.paymob.com/v1/intention/",
          {
            amount: data.total * 100,
            currency: "EGP",
            payment_methods: [5220324, 5220322, 5220323, 5613242],
            // "items": [
            //   {
            //     "name": "Item name",
            //     "amount": 2000,
            //     "description": "Item description",
            //     "quantity": 1
            //   }
            // ],
            billing_data: {
              apartment: data.appartment,
              first_name: data.firstName,
              last_name: data.lastName,
              street: "street",
              building: "building",
              phone_number: data.phone,
              city: data.city,
              country: data.country,
              email: data.email,
              floor: "floor",
              state: data.state,
            },
            extras: {
              subtotal: data.subtotal, // e.g., total without delivery
            },
            special_reference: specialReference,
            expiration: 3600,
            notification_url: `${process.env.testUrl}api/callback`,
            redirection_url: `${process.env.testUrl}api/callback`,
          }, // Request body
          {
            headers: {
              "Content-Type": "application/json",
              Authorization: `Token ${process.env.PaymobSecretKey}`,
            },
          }
        );
        console.log("order" + JSON.stringify(order.data, null, 2));
        console.log("orderData" + order.data.payment_keys[0].order_id);
        console.log("orderID " + order.data.payment_keys[0].order_id);
        console.log("subTotal " + order.data.payment_keys[0].order_id);
        // Note: Card order inventory is deducted on confirmation in /api/callback
        await ordersModel.create({
          email: data.email,
          orderID: order ? order.data.payment_keys[0].order_id : "",
          country: data.country,
          firstName: data.firstName,
          lastName: data.lastName,
          address: data.address,
          apartment: data.apartment,
          postalZip: data.postalZip,
          city: data.bostaCityName,
          state: data.bostaZoneName,
          phone: data.phone,
          isGift: data.isGift,
          giftRecipientEmail: data.giftRecipientEmail,
          specialMessage: data.specialMessage,
          giftCardName: data.giftCardName,
          cash: data.cash, // Payment method: Cash or not
          paymentMethod: data.paymentMethod,
          cart: items,
          shipping: data.shipping,
          total: data.total,
          subTotal: data.subTotal,
          redeemedLoyaltyPoints: data.loyalty.redeemedPoints,
          appliedDiscount: data.appliedDiscount,
          appliedDiscountAmount: data.appliedDiscountAmount,
          billingCountry: data.billingCountry,
          billingFirstName: data.billingFirstName,
          billingState: data.billingState,
          billingLastName: data.billingLastName,
          billingEmail: data.billingEmail,
          billingPhone: data.billingPhone,
          billingAddress: data.billingAddress,
          billingApartment: data.billingApartment,
          billingPostalZip: data.billingPostalZip,
          bostaCity: data.bostaCity,
          bostaCityName: data.bostaCityName,
          bostaZone: data.bostaZone || "",
          bostaZoneName: data.bostaZoneName || "",
          bostaDistrict: data.bostaDistrict || "",
          bostaDistrictName: data.bostaDistrictName || "",
          expiresAt: new Date(Date.now() + 20 * 60 * 1000),
        });

        // Register in PendingPayment for callback lookup
        const createdOrder = await ordersModel.findOne({ orderID: order.data.payment_keys[0].order_id });
        if (createdOrder) {
          await PendingPaymentModel.create({
            paymobOrderId: String(order.data.payment_keys[0].order_id),
            productType: "order",
            referenceId: createdOrder._id,
          });
        }

        return NextResponse.json(
          { token: order.data.client_secret },
          { status: 200 }
        );
      }

      // return NextResponse.json({token:payment.data.token}, { status: 200 })
    } catch (error: any) {
      console.error(error);
      return NextResponse.json(
        {
          message: "Internal server error please try again later",
          error: error.message,
        },
        { status: 500 }
      );
    }
  }
}
