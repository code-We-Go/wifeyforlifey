"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2, ExternalLink, Sparkles, Package as PackageIcon } from "lucide-react";
import Link from "next/link";
import { IOrder, ISubscription } from "@/app/interfaces/interfaces";
import { PACKAGE_IDS } from "@/app/modals/userModel";

type TrackingItem = IOrder | ISubscription;

// Type guard to check if item is an order
const isOrder = (item: TrackingItem): item is IOrder => {
  return (item as IOrder).cart !== undefined;
};

// Type guard to check if item is a subscription
const isSubscription = (item: TrackingItem): item is ISubscription => {
  return (item as ISubscription).packageID !== undefined;
};

// Helper to determine if an order or planner is a pre-order
const checkIfPreOrder = (item: TrackingItem | null): boolean => {
  if (!item) return false;
  // Outlet copies are in-stock & ready to ship (not pre-orders)
  if ((item as any).isOutlet === true) return false;
  // If explicitly flagged
  if ((item as any).isPreOrder === true) return true;

  // Process upgrade or renew is digital-only, not pre-order delivery
  if ((item as any).process === "upgrade" || (item as any).process === "renew") {
    return false;
  }

  // Edition check: Arabic edition is pre-order
  if ((item as any).edition === "ar") return true;
  const editionName = ((item as any).editionName || "").toLowerCase();
  if (
    editionName.includes("ar") ||
    editionName.includes("عرب") ||
    editionName.includes("pre-order") ||
    editionName.includes("مسبق")
  ) {
    return true;
  }

  // Subscription package check:
  if (isSubscription(item)) {
    const rawPkg = item.packageID;
    const pkgId =
      typeof rawPkg === "object" && rawPkg !== null
        ? (rawPkg as any)._id?.toString()
        : rawPkg?.toString();

    // Gehaz Bestie Planners (Full Experience and Mini)
    if (pkgId === PACKAGE_IDS.FULL_EXPERIENCE || pkgId === PACKAGE_IDS.MINI) {
      return true;
    }
  }

  // Order cart check:
  if (isOrder(item) && item.cart && item.cart.length > 0) {
    return item.cart.some((cartItem: any) => {
      if (cartItem.isPreOrder === true) return true;
      if (cartItem.edition === "ar") return true;
      const name = (cartItem.productName || "").toLowerCase();
      return (
        name.includes("pre-order") ||
        name.includes("preorder") ||
        name.includes("حجز مسبق") ||
        name.includes("طلب مسبق")
      );
    });
  }

  return false;
};

function TrackOrderPage() {
  const locale = useLocale();
  const isAr = locale === "ar";
  const searchParams = useSearchParams();
  const orderIdFromUrl = searchParams.get("orderId");
  const subscriptionIdFromUrl = searchParams.get("subscriptionId");
  const emailFromUrl = searchParams.get("email");

  const [trackingId, setTrackingId] = useState(
    orderIdFromUrl || subscriptionIdFromUrl || ""
  );
  const [email, setEmail] = useState(emailFromUrl || "");
  const [trackingType, setTrackingType] = useState<"order" | "subscription">(
    subscriptionIdFromUrl ? "subscription" : "order"
  );
  const [trackingStatus, setTrackingStatus] = useState<TrackingItem | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Fetch status when component mounts if ID or email is in URL
  useEffect(() => {
    if (orderIdFromUrl) {
      fetchOrderStatus(orderIdFromUrl);
    } else if (subscriptionIdFromUrl) {
      fetchSubscriptionStatus(subscriptionIdFromUrl);
    } else if (emailFromUrl) {
      fetchSubscriptionByEmail(emailFromUrl);
    }
  }, [orderIdFromUrl, subscriptionIdFromUrl, emailFromUrl]);

  const fetchOrderStatus = async (id: string) => {
    if (!id.trim()) {
      setError("Please enter an order ID");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/orders/track?orderId=${id}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to fetch order status");
      }

      setTrackingStatus(data);
      setTrackingType("order");
    } catch (err: any) {
      setError(
        err.message || "An error occurred while fetching the order status"
      );
      setTrackingStatus(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchSubscriptionStatus = async (id: string) => {
    if (!id.trim()) {
      setError("Please enter a subscription ID");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/subscriptions/track?subscriptionId=${id}`
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to fetch subscription status");
      }

      setTrackingStatus(data);
      setTrackingType("subscription");
    } catch (err: any) {
      setError(
        err.message ||
        "An error occurred while fetching the subscription status"
      );
      setTrackingStatus(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchSubscriptionByEmail = async (emailAddress: string) => {
    if (!emailAddress.trim()) {
      setError("Please enter an email address");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/subscriptions/track?email=${encodeURIComponent(emailAddress)}`
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to fetch subscription status");
      }

      setTrackingStatus(data);
      setTrackingType("subscription");
    } catch (err: any) {
      setError(
        err.message ||
        "An error occurred while fetching the subscription status"
      );
      setTrackingStatus(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (trackingType === "order") {
      fetchOrderStatus(trackingId);
    } else if (email) {
      fetchSubscriptionByEmail(email);
    } else {
      fetchSubscriptionStatus(trackingId);
    }
  };

  // const getStatusColor = (status: string) => {
  //   switch (status.toLowerCase()) {
  //     case "processing":
  //     case "pending":
  //       return "text-yellow-600";
  //     case "shipped":
  //     case "confirmed":
  //       return "text-blue-600";
  //     case "delivered":
  //       return "text-green-600";
  //     case "cancelled":
  //     case "returned":
  //       return "text-red-600";
  //     default:
  //       return "text-creamey";
  //   }
  // };

  const getEstimatedDeliveryDate = (createdAt: Date | string, isPre: boolean) => {
    const createdTime = new Date(createdAt).getTime();
    // Pre-orders take ~10 business days (~15 calendar days), standard takes ~3-5 business days (~5 calendar days)
    const daysToAdd = isPre ? 15 : 7;
    return new Date(createdTime + daysToAdd * 24 * 60 * 60 * 1000).toLocaleDateString(
      isAr ? "ar-EG" : "en-US",
      {
        year: "numeric",
        month: "short",
        day: "numeric",
      }
    );
  };

  const formatBostaDate = (dateStr?: string): string | null => {
    if (!dateStr) return null;
    try {
      // Check for DD-MM-YYYY format from Bosta
      const parts = dateStr.trim().split("-");
      if (parts.length === 3 && parts[0].length <= 2 && parts[2].length === 4) {
        const [day, month, year] = parts;
        const d = new Date(Number(year), Number(month) - 1, Number(day));
        if (!isNaN(d.getTime())) {
          return d.toLocaleDateString(isAr ? "ar-EG" : "en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
          });
        }
      }
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString(isAr ? "ar-EG" : "en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
      }
    } catch {
      return dateStr;
    }
    return dateStr;
  };

  return (
    <div className="container mx-auto py-12 px-4" dir={isAr ? "rtl" : "ltr"}>
      <h1 className="text-3xl font-bold text-lovely mb-8 text-center">
        {isAr
          ? trackingType === "order"
            ? "تتبعي طلبك"
            : "تتبعي البلانر الخاص بك"
          : `Track Your ${trackingType === "order" ? "Order" : "Planner"}`}
      </h1>

      <div className="max-w-2xl mx-auto bg-creamey rounded-lg shadow-md p-6 mb-8">
        <div className="flex justify-center mb-4">
          <div className="flex rounded-md overflow-hidden">
            <button
              onClick={() => setTrackingType("order")}
              className={`px-4 py-2 cursor-pointer font-medium ${trackingType === "order"
                ? "bg-lovely text-creamey"
                : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                }`}
            >
              {isAr ? "تتبع الطلب" : "Track Order"}
            </button>
            <button
              onClick={() => setTrackingType("subscription")}
              className={`px-4 py-2 cursor-pointer font-medium ${trackingType === "subscription"
                ? "bg-lovely text-creamey"
                : "bg-gray-200 text-gray-700 hover:bg-gray-300"
                }`}
            >
              {isAr ? "تتبع البلانر" : "Track Planner"}
            </button>
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col gap-4 mb-6">
          {trackingType === "order" ? (
            <div className="flex flex-col sm:flex-row gap-4">
              <Input
                type="text"
                placeholder={isAr ? "أدخلي رقم الطلب الخاص بك" : "Enter your order ID"}
                value={trackingId}
                onChange={(e) => setTrackingId(e.target.value)}
                className="flex-grow bg-creamey border-pinkey"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <Input
                  type="text"
                  placeholder={isAr ? "أدخلي رقم الاشتراك الخاص بك" : "Enter your subscription ID"}
                  value={trackingId}
                  onChange={(e) => setTrackingId(e.target.value)}
                  className="flex-grow bg-creamey border-pinkey"
                />
              </div>
              <div className="flex items-center">
                <hr className="flex-grow border-lovely/90" />
                <span className="px-4 text-lovely/90 font-medium">{isAr ? "أو" : "OR"}</span>
                <hr className="flex-grow border-lovely/90" />
              </div>
              <div className="flex flex-col sm:flex-row gap-4">
                <Input
                  type="email"
                  placeholder={isAr ? "أدخلي بريدك الإلكتروني" : "Enter your email address"}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="flex-grow lowercase bg-creamey border-pinkey"
                />
              </div>
            </div>
          )}
          <Button
            type="submit"
            disabled={loading}
            className="bg-lovely text-creamey hover:bg-lovely/90 w-full cursor-pointer font-semibold"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin rtl:ml-2 rtl:mr-0" />
                {isAr ? "جاري البحث..." : "Searching..."}
              </>
            ) : trackingType === "order" ? (
              isAr ? "تتبع الطلب" : "Track Order"
            ) : (
              isAr ? "تتبع البلانر" : "Track Planner"
            )}
          </Button>
        </form>

        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
            {error}
          </div>
        )}

        {trackingStatus && trackingType === "order" && isOrder(trackingStatus) && (
          <div className="border bg-lovely text-creamey rounded-lg p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-xl font-semibold">
                {`${isAr ? "طلب" : "Order"} #${trackingStatus.orderID || trackingStatus._id}`}
              </h2>
              {checkIfPreOrder(trackingStatus) ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-pink-100 text-lovely border border-pink-300 shadow-2xs">
                  <Sparkles className="w-3.5 h-3.5 text-lovely" />
                  {isAr ? "طلب مسبق (Pre-order)" : "Pre-order"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-creamey/20 text-creamey border border-creamey/30">
                  <PackageIcon className="w-3.5 h-3.5 text-creamey" />
                  {isAr ? "طلب عادي" : "Standard Order"}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              <div className="flex gap-2">
                <p className="text-creamey mb-1">{isAr ? "تاريخ الطلب:" : "Order Date:"}</p>
                <p className="font-medium">
                  {trackingStatus.createdAt
                    ? new Date(trackingStatus.createdAt).toLocaleDateString(
                      isAr ? "ar-EG" : "en-US",
                      { year: "numeric", month: "short", day: "numeric" }
                    )
                    : "N/A"}
                </p>
              </div>

              <div className="flex gap-2">
                <p className="text-creamey mb-1">{isAr ? "حالة الشحن:" : "Shipping Status:"}</p>
                <p className="font-medium">
                  {(trackingStatus.status || "order_created")
                    .replace(/_/g, " ")
                    .replace(/\b\w/g, (c: string) => c.toUpperCase())}
                </p>
              </div>

              <div>
                <p className="text-creamey mb-1">{isAr ? "نوع الطلب:" : "Order Type:"}</p>
                <p className="font-medium">
                  {checkIfPreOrder(trackingStatus) ? (
                    <span className="text-pink-200 font-semibold">
                      {isAr ? "طلب مسبق (Pre-order)" : "Pre-order"}
                    </span>
                  ) : (
                    <span>{isAr ? "طلب عادي (Standard)" : "Standard Order"}</span>
                  )}
                </p>
              </div>

              {/* Only ONE estimated delivery date shown */}
              {trackingStatus.deliveryPromiseDate ? (
                <div>
                  <p className="text-creamey mb-1">
                    {isAr ? "تاريخ التوصيل المؤكد (بوسطة):" : "Estimated Delivery (Bosta):"}
                  </p>
                  <p className="font-medium text-base">
                    {formatBostaDate(trackingStatus.deliveryPromiseDate)}
                  </p>
                  <p className="text-xs text-creamey/80 mt-0.5">
                    {isAr ? "محدد بواسطة شركة الشحن بوسطة" : "Confirmed delivery date by Bosta"}
                  </p>
                </div>
              ) : trackingStatus.createdAt ? (
                <div>
                  <p className="text-creamey mb-1">
                    {isAr
                      ? (checkIfPreOrder(trackingStatus)
                        ? "تاريخ التوصيل المتوقع (طلب مسبق):"
                        : "تاريخ التوصيل المتوقع:")
                      : (checkIfPreOrder(trackingStatus)
                        ? "Estimated Delivery (Pre-order):"
                        : "Estimated Delivery:")}
                  </p>
                  <p className="font-medium text-base">
                    {getEstimatedDeliveryDate(
                      trackingStatus.createdAt,
                      checkIfPreOrder(trackingStatus)
                    )}
                  </p>
                  <p className="text-xs text-creamey/80 mt-0.5">
                    {checkIfPreOrder(trackingStatus)
                      ? (isAr ? "يستغرق حتى 10 أيام عمل" : "Takes up to 10 business days")
                      : (isAr ? "توصيل قياسي (3-5 أيام عمل)" : "Standard shipping (3-5 business days)")}
                  </p>
                </div>
              ) : null}

              {trackingStatus.shipmentID && (
                <div>
                  <p className="text-creamey mb-1">{isAr ? "رقم التتبع:" : "Tracking Number:"}</p>
                  <p className="font-medium">{trackingStatus.shipmentID}</p>
                  <a
                    href={`https://bosta.co/en-eg/tracking-shipments?shipment-number=${trackingStatus.shipmentID}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs underline hover:opacity-80 inline-flex items-center gap-1 mt-1 text-creamey font-medium"
                  >
                    {isAr ? "متابعة الحالة على بوسطة" : "Check status on Bosta"}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              <div className="flex gap-2">
                <p className="text-creamey mb-1">{isAr ? "المبلغ الإجمالي:" : "Total Amount:"}</p>
                <p className="font-medium">
                  EGP {trackingStatus.total?.toFixed(2) || "0.00"}
                </p>
              </div>
            </div>

            <div className="mb-6">
              <h3 className="font-semibold mb-2">{isAr ? "عنوان الشحن:" : "Shipping Address:"}</h3>
              <p>{trackingStatus.address || "N/A"}</p>
              <p>
                {trackingStatus.city || "N/A"},{" "}
                {trackingStatus.country || "N/A"}
              </p>
              {trackingStatus.postalZip && (
                <p>{isAr ? "الرمز البريدي: " : "Postal Code: "}{trackingStatus.postalZip}</p>
              )}
            </div>

            <div>
              <h3 className="font-semibold mb-2">
                {isAr ? "عناصر الطلب:" : "Order Items:"}
              </h3>
              <ul className="divide-y divide-creamey/20">
                {trackingStatus.cart && trackingStatus.cart.length > 0 ? (
                  trackingStatus.cart.map((item, index) => {
                    const isItemPreOrder =
                      (item as any).isPreOrder ||
                      (item as any).edition === "ar" ||
                      /pre-?order|حجز مسبق|طلب مسبق/i.test(item.productName || "");
                    return (
                      <li key={index} className="py-2.5 flex justify-between items-center">
                        <div className="flex flex-col">
                          <p className="font-medium flex items-center gap-2">
                            <span>{item.productName} x {item.quantity}</span>
                            {isItemPreOrder && (
                              <span className="text-[10px] bg-pink-100 text-lovely font-bold px-2 py-0.5 rounded-full border border-pink-300">
                                {isAr ? "طلب مسبق" : "Pre-order"}
                              </span>
                            )}
                          </p>
                        </div>
                        <p className="font-semibold">
                          EGP {item.price ? (item.price * item.quantity).toFixed(2) : "0.00"}
                        </p>
                      </li>
                    );
                  })
                ) : (
                  <li className="py-2">{isAr ? "لا توجد عناصر" : "No items found"}</li>
                )}
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-creamey/20">
              <p className="text-sm text-creamey">
                {isAr ? "هل تحتاج مساعدة بخصوص طلبك؟ " : "Need help with your order? "}
                <Link href="/contact" className="hover:underline font-semibold">
                  {isAr ? "تواصلي معنا" : "Contact us"}
                </Link>
              </p>
            </div>
          </div>
        )}

        {trackingStatus && trackingType === "subscription" && isSubscription(trackingStatus) && (
          <div className="border bg-lovely text-creamey rounded-lg p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-xl font-semibold">
                {`${isAr ? "بلانر" : "Planner"} #${trackingStatus.shipmentID || trackingStatus._id}`}
              </h2>

              {(trackingStatus as any).process === "upgrade" || (trackingStatus as any).process === "renew" ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-pink-100 text-lovely border border-pink-300">
                  <Sparkles className="w-3.5 h-3.5 text-lovely" />
                  {(trackingStatus as any).process === "upgrade"
                    ? (isAr ? "ترقية الباقة (تفعيل فوري)" : "Package Upgrade (Instant)")
                    : (isAr ? "تجديد الباقة (تفعيل فوري)" : "Package Renewal (Instant)")}
                </span>
              ) : checkIfPreOrder(trackingStatus) ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-pink-100 text-lovely border border-pink-300 shadow-2xs">
                  <Sparkles className="w-3.5 h-3.5 text-lovely" />
                  {isAr ? "طلب مسبق (Pre-order)" : "Pre-order"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-creamey/20 text-creamey border border-creamey/30">
                  <PackageIcon className="w-3.5 h-3.5 text-creamey" />
                  {isAr ? "طلب عادي" : "Standard Order"}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              <div>
                <p className="text-creamey mb-1">{isAr ? "تاريخ الاشتراك:" : "Subscription Date:"}</p>
                <p className="font-medium">
                  {trackingStatus.createdAt
                    ? new Date(trackingStatus.createdAt).toLocaleDateString(
                      isAr ? "ar-EG" : "en-US",
                      { year: "numeric", month: "short", day: "numeric" }
                    )
                    : "N/A"}
                </p>
              </div>

              <div>
                <p className="text-creamey mb-1">{isAr ? "حالة الشحن:" : "Shipping Status:"}</p>
                <p className="font-medium">
                  {(trackingStatus.status || "order_created")
                    .replace(/_/g, " ")
                    .replace(/\b\w/g, (c: string) => c.toUpperCase())}
                </p>
              </div>

              <div>
                <p className="text-creamey mb-1">{isAr ? "نوع الطلب:" : "Order Type:"}</p>
                <p className="font-medium">
                  {(trackingStatus as any).process === "upgrade" || (trackingStatus as any).process === "renew" ? (
                    <span>{isAr ? "تفعيل رقمي (بدون شحن)" : "Digital Activation (No Shipping)"}</span>
                  ) : checkIfPreOrder(trackingStatus) ? (
                    <span className="text-pink-200 font-semibold">
                      {isAr ? "طلب مسبق (Pre-order)" : "Pre-order"}
                    </span>
                  ) : (
                    <span>{isAr ? "طلب عادي (Standard)" : "Standard Order"}</span>
                  )}
                </p>
              </div>

              {/* Only ONE estimated delivery date shown */}
              {(trackingStatus as any).process === "upgrade" || (trackingStatus as any).process === "renew" ? (
                <div>
                  <p className="text-creamey mb-1">{isAr ? "التفعيل:" : "Activation:"}</p>
                  <p className="font-medium">
                    {isAr ? "تفعيل فوري للمميزات الرقمية" : "Instant access to online features"}
                  </p>
                </div>
              ) : trackingStatus.deliveryPromiseDate ? (
                <div>
                  <p className="text-creamey mb-1">
                    {isAr ? "تاريخ التوصيل المؤكد (بوسطة):" : "Estimated Delivery (Bosta):"}
                  </p>
                  <p className="font-medium text-base">
                    {formatBostaDate(trackingStatus.deliveryPromiseDate)}
                  </p>
                  <p className="text-xs text-creamey/80 mt-0.5">
                    {isAr ? "محدد بواسطة شركة الشحن بوسطة" : "Confirmed delivery date by Bosta"}
                  </p>
                </div>
              ) : trackingStatus.createdAt ? (
                <div>
                  <p className="text-creamey mb-1">
                    {isAr
                      ? (checkIfPreOrder(trackingStatus)
                        ? "تاريخ التوصيل المتوقع (طلب مسبق):"
                        : "تاريخ التوصيل المتوقع:")
                      : (checkIfPreOrder(trackingStatus)
                        ? "Estimated Delivery (Pre-order):"
                        : "Estimated Delivery:")}
                  </p>
                  <p className="font-medium text-base">
                    {getEstimatedDeliveryDate(
                      trackingStatus.createdAt,
                      checkIfPreOrder(trackingStatus)
                    )}
                  </p>
                  <p className="text-xs text-creamey/80 mt-0.5">
                    {checkIfPreOrder(trackingStatus)
                      ? (isAr ? "يستغرق حتى 10 أيام عمل" : "Takes up to 10 business days")
                      : (isAr ? "توصيل قياسي (3-5 أيام عمل)" : "Standard shipping (3-5 business days)")}
                  </p>
                </div>
              ) : null}

              {trackingStatus.email && (
                <div>
                  <p className="text-creamey mb-1">{isAr ? "البريد الإلكتروني:" : "Email:"}</p>
                  <p className="font-medium">{trackingStatus.email}</p>
                </div>
              )}

              <div className="flex gap-2">
                <p className="text-creamey mb-1">{isAr ? "المبلغ الإجمالي:" : "Total Amount:"}</p>
                <p className="font-medium">
                  EGP {trackingStatus.total?.toFixed(2) || "0.00"}
                </p>
              </div>

              {trackingStatus.shipmentID && (
                <div>
                  <p className="text-creamey mb-1">{isAr ? "رقم التتبع:" : "Tracking Number:"}</p>
                  <p className="font-medium">{trackingStatus.shipmentID}</p>
                  <a
                    href={`https://bosta.co/en-eg/tracking-shipments?shipment-number=${trackingStatus.shipmentID}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs underline hover:opacity-80 inline-flex items-center gap-1 mt-1 text-creamey font-medium"
                  >
                    {isAr ? "متابعة الحالة على بوسطة" : "Check status on Bosta"}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            {/* Planner Details */}
            <div className="mb-6">
              <h3 className="font-semibold mb-2">
                {isAr ? "تفاصيل البلانر:" : "Planner Details:"}
              </h3>
              <div className="bg-creamey/10 rounded-lg p-3.5 space-y-2 border border-creamey/20">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-base">
                    {trackingStatus.packageID && typeof trackingStatus.packageID === "object" && (trackingStatus.packageID as any).name
                      ? (trackingStatus.packageID as any).name
                      : "Wifey Planner"}
                  </p>
                  {checkIfPreOrder(trackingStatus) && (
                    <span className="text-[10px] bg-pink-100 text-lovely font-bold px-2.5 py-0.5 rounded-full border border-pink-300">
                      {isAr ? "طلب مسبق" : "Pre-order"}
                    </span>
                  )}
                </div>
                {((trackingStatus as any).editionName || (trackingStatus as any).edition) && (
                  <p className="text-sm">
                    {isAr ? "النسخة: " : "Edition: "}
                    <span className="font-semibold">
                      {(trackingStatus as any).editionName ||
                        ((trackingStatus as any).edition === "ar"
                          ? (isAr ? "النسخة العربية" : "Arabic Edition")
                          : (isAr ? "النسخة الإنجليزية" : "English Edition"))}
                    </span>
                  </p>
                )}
                {trackingStatus.subscribed !== undefined && (
                  <p className="text-sm">
                    {isAr ? "حالة الاشتراك: " : "Subscription Active: "}
                    <span className="font-semibold">
                      {trackingStatus.subscribed
                        ? (isAr ? "مفعّل" : "Yes")
                        : (isAr ? "غير مفعّل" : "No")}
                    </span>
                  </p>
                )}
              </div>
            </div>

            {trackingStatus.address && (
              <div className="mb-6">
                <h3 className="font-semibold mb-2">{isAr ? "عنوان الشحن:" : "Shipping Address:"}</h3>
                <p>{trackingStatus.address || "N/A"}</p>
                <p>
                  {trackingStatus.city || "N/A"},{" "}
                  {trackingStatus.country || "N/A"}
                </p>
                {trackingStatus.postalZip && (
                  <p>{isAr ? "الرمز البريدي: " : "Postal Code: "}{trackingStatus.postalZip}</p>
                )}
              </div>
            )}

            <div className="mt-6 pt-4 border-t border-creamey/20">
              <p className="text-sm text-creamey">
                {isAr ? "هل تحتاج مساعدة بخصوص البلانر؟ " : "Need help with your planner? "}
                <Link href="/contact" className="hover:underline font-semibold">
                  {isAr ? "تواصلي معنا" : "Contact us"}
                </Link>
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TrackingPageWrapper() {
  return (
    <Suspense fallback={<div>Loading</div>}>
      <TrackOrderPage />
    </Suspense>
  );
}
