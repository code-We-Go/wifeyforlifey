import { NextRequest, NextResponse } from "next/server";
import { ConnectDB } from "@/app/config/db";
import ordersModel from "@/app/modals/ordersModel";
import subscriptionsModel from "@/app/modals/subscriptionsModel";
import {
  getInventorySettings,
  restockInventoryForSource,
} from "@/app/services/inventoryService";
import mongoose from "mongoose";

// Connect to database
// const loadDB = async () => {
//   await ConnectDB();
// };

// loadDB();

// Bosta webhook status mapping based on state codes
const BOSTA_STATUS_MAPPING: { [key: string]: string } = {
  // Pickup requested — New
  "10": "order_created",
  // Waiting for route — In progress (Cash Collection)
  "11": "order_created",
  // Route Assigned — In progress
  "20": "order_created",
  // Picked up from business — Picked up (Send, Exchange)
  "21": "picked_up",
  // Picking up from consignee — Heading to customer (CRP, Exchange)
  "22": "picked_up",
  // Picked up from consignee — Picked up (CRP, Exchange)
  "23": "picked_up",
  // Received at warehouse — In progress
  "24": "in_progress",
  // Fulfilled — Fulfilled (Fulfillment)
  "25": "in_progress",
  // In transit between Hubs — In progress
  "30": "in_progress",
  // Picking up — Heading to customer (Cash Collection)
  "40": "picked_up",
  // Picked up — Heading to customer/you
  "41": "out_for_delivery",
  // Delivered — Successful
  "45": "delivered",
  // Returned to business — Successful (Exchange, CRP, RTO)
  "46": "delivered",
  // Exception — In progress
  "47": "exception",
  // Terminated — Terminated
  "48": "cancelled",
  // Canceled — In progress
  "49": "cancelled",
  // Returned to stock — Returned (Fulfillment)
  "60": "returned",
  // Lost — Unsuccessful
  "100": "cancelled",
  // Damaged — Unsuccessful
  "101": "cancelled",
  // Investigation — In progress
  "102": "investigation",
  // Awaiting your action — Awaiting your action (Exchange, CRP, RTO)
  "103": "awaiting_action",
  // Archived — Archived
  "104": "cancelled",
  // On hold — In progress
  "105": "on_hold",
};

interface BostaWebhookPayload {
  _id: string;
  trackingNumber: string;
  state: string;
  type:
  | "SEND"
  | "EXCHANGE"
  | "CUSTOMER_RETURN_PICKUP"
  | "RTO"
  | "SIGN_AND_RETURN"
  | "FXF_SEND";
  cod?: string; // only in Delivered state
  timeStamp: string;
  isConfirmedDelivery: boolean;
  deliveryPromiseDate: string; // DD-MM-YYYY format
  exceptionReason?: string; // only in Exception state
  exceptionCode?: string; // only in Exception state
  businessReference: string;
  numberOfAttempts: string;
}

export async function POST(request: Request) {
  await ConnectDB();

  try {
    const payload: BostaWebhookPayload = await request.json();

    // Convert state to string to handle both numeric and string values from Bosta
    const stateCode = String(payload.state);

    console.log("Received Bosta webhook:", {
      _id: payload._id,
      trackingNumber: payload.trackingNumber,
      state: payload.state,
      stateCode,
      stateType: typeof payload.state,
      type: payload.type,
      businessReference: payload.businessReference,
      timeStamp: payload.timeStamp,
      isConfirmedDelivery: payload.isConfirmedDelivery,
    });

    // Validate required fields — state is always required, businessReference can be empty (fallback to shipmentID)
    if (payload.state === undefined || payload.state === null) {
      console.error("Bosta webhook missing required field: state", { state: payload.state });
      return NextResponse.json(
        { error: "Missing required field: state" },
        { status: 400 }
      );
    }

    // Map Bosta status to our order status
    // Handle both numeric state codes (e.g. 45) and string states
    const orderStatus =
      BOSTA_STATUS_MAPPING[stateCode] ||
      BOSTA_STATUS_MAPPING[stateCode.toUpperCase()] ||
      "order_created";

    console.log(`Bosta state mapping: ${stateCode} -> ${orderStatus}`);

    // Try to find by businessReference first (prioritizing ObjectId, fallback to orderID)
    let order = null;
    if (payload.businessReference) {
      if (mongoose.Types.ObjectId.isValid(payload.businessReference)) {
        order = await ordersModel.findById(payload.businessReference);
      }
      if (!order) {
        order = await ordersModel.findOne({ orderID: payload.businessReference });
      }
    }

    if (!order) {
      // If order not found, check subscriptions (prioritizing ObjectId, fallback to paymentID/orderID)
      let subscription = null;
      if (payload.businessReference) {
        if (mongoose.Types.ObjectId.isValid(payload.businessReference)) {
          subscription = await subscriptionsModel.findById(payload.businessReference);
        }
        if (!subscription) {
          subscription = await subscriptionsModel.findOne({
            $or: [
              { paymentID: payload.businessReference },
              { orderID: payload.businessReference },
            ],
          });
        }
      }

      // Fallback: try finding by shipmentID if not found by _id
      if (!subscription) {
        subscription = await subscriptionsModel.findOne({ shipmentID: payload._id });
        if (subscription) {
          console.log(`Subscription found via shipmentID fallback: ${subscription._id}`);
        }
      }

      // Second fallback: try finding orders by shipmentID
      if (!subscription) {
        const orderByShipment = await ordersModel.findOne({ shipmentID: payload._id });
        if (orderByShipment) {
          console.log(`Order found via shipmentID fallback: ${orderByShipment._id}`);
          // Update order and return
          const orderUpdateData: Record<string, any> = {
            status: orderStatus,
            updatedAt: new Date(),
          };
          if (payload.deliveryPromiseDate) {
            orderUpdateData.deliveryPromiseDate = payload.deliveryPromiseDate;
          }
          if (orderStatus === "delivered") {
            orderUpdateData.payment = "confirmed";
          }
          await ordersModel.findByIdAndUpdate(
            orderByShipment._id,
            orderUpdateData,
            { new: true }
          );
          console.log(`Order ${orderByShipment._id} updated to status: ${orderStatus} via shipmentID fallback`);
          return NextResponse.json({
            success: true,
            message: "Order status updated successfully (via shipmentID fallback)",
            orderId: orderByShipment._id,
            newStatus: orderStatus,
          });
        }
      }

      if (!subscription) {
        console.error(`Neither order nor subscription found for businessReference: ${payload.businessReference} or shipmentID: ${payload._id}`);
        return NextResponse.json(
          {
            error: `Order or subscription not found for businessReference: ${payload.businessReference}`,
          },
          { status: 404 }
        );
      }

      // Update subscription status, shipmentID, and tracking number
      const subUpdateData: Record<string, any> = {
        status: orderStatus,
        shipmentID: payload._id,
      };
      if (payload.deliveryPromiseDate) {
        subUpdateData.deliveryPromiseDate = payload.deliveryPromiseDate;
      }

      const updatedSubscription = await subscriptionsModel.findByIdAndUpdate(
        subscription._id,
        subUpdateData,
        { new: true }
      );

      // Also update sibling subscriptions from the same payment batch
      if (updatedSubscription?.paymentID) {
        const siblingUpdateData: Record<string, any> = { status: orderStatus, shipmentID: payload._id };
        if (payload.deliveryPromiseDate) {
          siblingUpdateData.deliveryPromiseDate = payload.deliveryPromiseDate;
        }
        const siblingResult = await subscriptionsModel.updateMany(
          {
            paymentID: updatedSubscription.paymentID,
            _id: { $ne: updatedSubscription._id },
          },
          siblingUpdateData
        );
        if (siblingResult.modifiedCount > 0) {
          console.log(
            `Also updated ${siblingResult.modifiedCount} sibling subscription(s) with paymentID: ${updatedSubscription.paymentID}`
          );
        }
      }

      console.log(
        `Subscription ${subscription._id} updated to status: ${orderStatus}`,
        {
          trackingNumber: payload.trackingNumber,
          bostaState: stateCode,
          previousStatus: subscription.status,
          newStatus: updatedSubscription?.status,
          deliveryAttempts: payload.numberOfAttempts,
          timestamp: new Date().toISOString(),
        }
      );

      // Optional auto-restock on return (60) or cancellation (48/49) — excluding lost/damaged (100/101)
      if (stateCode === "60" || stateCode === "48" || stateCode === "49") {
        try {
          const invSettings = await getInventorySettings();
          if (invSettings.autoRestockOnReturn) {
            const restockReason =
              stateCode === "60" ? "return_restock" : "cancellation_restock";
            await restockInventoryForSource(
              "subscription",
              subscription._id,
              restockReason,
              "bosta_webhook"
            );
            if (updatedSubscription?.paymentID) {
              const siblings = await subscriptionsModel
                .find({
                  paymentID: updatedSubscription.paymentID,
                  _id: { $ne: updatedSubscription._id },
                })
                .select("_id")
                .lean();
              for (const sib of siblings as any[]) {
                await restockInventoryForSource(
                  "subscription",
                  sib._id,
                  restockReason,
                  "bosta_webhook"
                );
              }
            }
          }
        } catch (restockErr) {
          console.error("[Bosta webhook] Subscription restock error:", restockErr);
        }
      }

      return NextResponse.json({
        success: true,
        message: "Subscription status updated successfully",
        subscriptionId: subscription._id,
        newStatus: orderStatus,
      });
    }

    // Update the order
    const orderUpdateData: Record<string, any> = {
      status: orderStatus,
      shipmentID: payload._id,
      updatedAt: new Date(),
    };
    if (payload.deliveryPromiseDate) {
      orderUpdateData.deliveryPromiseDate = payload.deliveryPromiseDate;
    }
    if (orderStatus === "delivered") {
      orderUpdateData.payment = "confirmed";
    }
    const updatedOrder = await ordersModel.findByIdAndUpdate(
      order._id,
      orderUpdateData,
      { new: true }
    );

    console.log(
      `Order ${order._id} updated to status: ${orderStatus}`,
      {
        trackingNumber: payload.trackingNumber,
        bostaState: payload.state,
        deliveryAttempts: payload.numberOfAttempts,
      }
    );

    // Optional auto-restock on return (60) or cancellation (48/49) — excluding lost/damaged (100/101)
    if (stateCode === "60" || stateCode === "48" || stateCode === "49") {
      try {
        const invSettings = await getInventorySettings();
        if (invSettings.autoRestockOnReturn) {
          const restockReason =
            stateCode === "60" ? "return_restock" : "cancellation_restock";
          await restockInventoryForSource(
            "order",
            order._id,
            restockReason,
            "bosta_webhook"
          );
        }
      } catch (restockErr) {
        console.error("[Bosta webhook] Order restock error:", restockErr);
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "Order status updated successfully",
        orderId: payload.businessReference,
        newStatus: orderStatus,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Bosta webhook error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// Handle GET requests (for webhook verification if needed)
export async function GET(request: NextRequest) {
  await ConnectDB();

  return NextResponse.json(
    { message: "Bosta webhook endpoint is active" },
    { status: 200 }
  );
}
