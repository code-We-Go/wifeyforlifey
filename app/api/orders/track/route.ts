import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { ConnectDB } from "@/app/config/db";
import ordersModel from "@/app/modals/ordersModel";
import { IOrder } from "@/app/interfaces/interfaces";
import BostaService from "@/app/services/bostaService";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get("orderId");

    if (!orderId) {
      return NextResponse.json(
        { message: "Order ID is required" },
        { status: 400 }
      );
    }

    await ConnectDB();

    // Try to find by MongoDB ObjectId first
    let order: any = null;
    try {
      if (ObjectId.isValid(orderId)) {
        order = await ordersModel.findOne({ _id: new ObjectId(orderId) });
      }
    } catch (error) {
      console.error("Error finding by ObjectId:", error);
    }

    // If not found by ObjectId, try by orderID
    if (!order) {
      order = await ordersModel.findOne({ orderID: orderId });
    }

    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    const orderObj: any = order.toObject ? order.toObject() : { ...order };

    // If shipment exists on Bosta, fetch live estimated delivery / deliveryPromiseDate if not already stored
    if (order.shipmentID && !order.deliveryPromiseDate) {
      try {
        const bostaService = new BostaService();
        const bostaDelivery = await bostaService.getDeliveryDetails(order.shipmentID);
        if (bostaDelivery?.deliveryPromiseDate) {
          orderObj.deliveryPromiseDate = bostaDelivery.deliveryPromiseDate;
          await ordersModel.findByIdAndUpdate(order._id, {
            deliveryPromiseDate: bostaDelivery.deliveryPromiseDate,
          });
        }
      } catch (err) {
        console.error("Failed to fetch live Bosta delivery promise date for order:", err);
      }
    }

    return NextResponse.json(orderObj);
  } catch (error) {
    console.error("Error fetching order:", error);
    return NextResponse.json(
      { message: "Failed to fetch order status" },
      { status: 500 }
    );
  }
}
