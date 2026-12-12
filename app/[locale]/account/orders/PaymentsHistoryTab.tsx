"use client";

import React, { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import axios from "axios";
import type { UnifiedPayment } from "@/app/api/account/payments/route";

type FilterCategory = "all" | "order" | "subscription" | "session";

interface PaymentsHistoryTabProps {
  onCountLoaded?: (count: number) => void;
}

export default function PaymentsHistoryTab({
  onCountLoaded,
}: PaymentsHistoryTabProps) {
  const locale = useLocale();
  const isAr = locale === "ar";

  const [payments, setPayments] = useState<UnifiedPayment[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    order: 0,
    subscription: 0,
    session: 0,
  });
  const [filter, setFilter] = useState<FilterCategory>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    axios
      .get("/api/account/payments")
      .then((res) => {
        if (cancelled) return;
        const list: UnifiedPayment[] = Array.isArray(res.data?.payments)
          ? res.data.payments
          : [];
        setPayments(list);
        if (res.data?.counts) {
          setCounts(res.data.counts);
          onCountLoaded?.(res.data.counts.all ?? list.length);
        } else {
          onCountLoaded?.(list.length);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to fetch payments:", err);
        setError(
          isAr
            ? "تعذر تحميل سجل المدفوعات. يرجى المحاولة مرة أخرى."
            : "Failed to load payment history. Please try again.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAr, onCountLoaded]);

  const filtered =
    filter === "all"
      ? payments
      : payments.filter((p) => p.category === filter);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const categoryLabel = (cat: UnifiedPayment["category"]) => {
    if (cat === "subscription") return isAr ? "اشتراك" : "Subscription";
    if (cat === "session") return isAr ? "جلسة استشارية" : "Session";
    return isAr ? "طلب متجر" : "Shop Order";
  };

  const categoryBadgeClass = (cat: UnifiedPayment["category"]) => {
    if (cat === "subscription") return "bg-pinkey text-lovely";
    if (cat === "session") return "bg-purple-100 text-purple-800";
    return "bg-amber-100 text-amber-900";
  };

  const paymentStatusLabel = (status: UnifiedPayment["paymentStatus"]) => {
    switch (status) {
      case "paid":
        return isAr ? "مدفوع" : "Paid";
      case "review":
        return isAr ? "قيد المراجعة" : "Under Review";
      case "failed":
        return isAr ? "فشل الدفع" : "Failed";
      case "cancelled":
        return isAr ? "ملغي" : "Cancelled";
      default:
        return isAr ? "قيد الانتظار" : "Pending";
    }
  };

  const paymentStatusClass = (status: UnifiedPayment["paymentStatus"]) => {
    switch (status) {
      case "paid":
        return "bg-emerald-100 text-emerald-800";
      case "review":
        return "bg-blue-100 text-blue-800";
      case "failed":
      case "cancelled":
        return "bg-red-100 text-red-800";
      default:
        return "bg-yellow-100 text-yellow-800";
    }
  };

  const paymentMethodLabel = (method?: string) => {
    if (!method) return "";
    const m = method.toLowerCase();
    if (m === "card") return isAr ? "بطاقة بنكية" : "Card";
    if (m === "instapay") return "InstaPay";
    if (m === "cash") return isAr ? "الدفع عند الاستلام" : "Cash on Delivery";
    return method;
  };

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString(isAr ? "ar-EG" : "en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return iso;
    }
  };

  const formatFulfillment = (status?: string) => {
    if (!status) return "";
    const mapAr: Record<string, string> = {
      order_created: "تم إنشاء الطلب",
      picked_up: "تم الاستلام من المخزن",
      in_progress: "جاري التجهيز",
      out_for_delivery: "خرج للتوصيل",
      delivered: "تم التوصيل",
      cancelled: "ملغي",
      returned: "مرتجع",
      confirmed: "مؤكد",
      pending: "قيد الانتظار",
      shipped: "تم الشحن",
    };
    if (isAr && mapAr[status]) return mapAr[status];
    return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const filterOptions: { key: FilterCategory; label: string; count: number }[] = [
    { key: "all", label: isAr ? "الكل" : "All", count: counts.all },
    {
      key: "subscription",
      label: isAr ? "الاشتراكات" : "Subscriptions",
      count: counts.subscription,
    },
    {
      key: "order",
      label: isAr ? "طلبات المتجر" : "Shop Orders",
      count: counts.order,
    },
    {
      key: "session",
      label: isAr ? "الجلسات" : "Sessions",
      count: counts.session,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header & Category Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-lovely">
            {isAr ? "جميع المدفوعات" : "Payments log"}
          </h2>
          <p className="text-xs text-lovely/70">
            {isAr
              ? "سجل كامل لاشتراكاتك، طلبات المتجر، والجلسات الاستشارية"
              : "Complete history of your subscriptions, shop orders, and booked sessions"}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filterOptions.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${active
                  ? "bg-lovely text-creamey"
                  : "border border-pinkey bg-white text-lovely hover:bg-pinkey/30"
                  }`}
              >
                {opt.label} ({opt.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-pinkey bg-white/70"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-pinkey bg-white/60 p-10 text-center">
          <p className="text-sm font-semibold text-lovely">
            {isAr ? "لا توجد مدفوعات حتى الآن" : "No payments found yet"}
          </p>
          <p className="mt-1 text-xs text-lovely/70">
            {isAr
              ? "ستظهر هنا جميع اشتراكاتك وطلباتك وجلساتك بمجرد إتمامها."
              : "Your subscriptions, shop orders, and booked sessions will appear here."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => {
            const isExpanded = Boolean(expandedIds[p.id]);
            const hasDetails =
              (Array.isArray(p.items) && p.items.length > 1) ||
              Boolean(p.shipmentID);

            return (
              <div
                key={p.id}
                className="overflow-hidden rounded-xl border border-pinkey bg-white shadow-sm"
              >
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${categoryBadgeClass(
                          p.category,
                        )}`}
                      >
                        {categoryLabel(p.category)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${paymentStatusClass(
                          p.paymentStatus,
                        )}`}
                      >
                        {paymentStatusLabel(p.paymentStatus)}
                      </span>
                      {p.fulfillmentStatus &&
                        p.category !== "session" &&
                        p.paymentStatus === "paid" && (
                          <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-medium text-gray-700">
                            {formatFulfillment(p.fulfillmentStatus)}
                          </span>
                        )}
                      {p.isGift && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                          {isAr ? "هدية" : "Gift"}
                        </span>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-lovely">
                      {isAr && p.titleAr ? p.titleAr : p.title}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-lovely/70">
                      <span>{formatDate(p.date)}</span>
                      {/* <span>•</span> */}
                      {/* <span className="font-mono">#{p.reference}</span> */}
                      {p.subtitle && (
                        <>
                          <span>•</span>
                          <span>{p.subtitle}</span>
                        </>
                      )}
                      {p.edition && (
                        <>
                          <span>•</span>
                          <span>
                            {p.edition === "ar"
                              ? isAr
                                ? "النسخة العربية"
                                : "Arabic Edition"
                              : isAr
                                ? "النسخة الإنجليزية"
                                : "English Edition"}
                          </span>
                        </>
                      )}
                      {p.items?.length === 1 && p.items[0].quantity > 1 && (
                        <>
                          <span>•</span>
                          <span>
                            {isAr ? "الكمية:" : "Qty:"} {p.items[0].quantity}
                          </span>
                        </>
                      )}
                      {p.paymentMethod && (
                        <>
                          <span>•</span>
                          <span>{paymentMethodLabel(p.paymentMethod)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <div className="text-lg font-bold text-lovely whitespace-nowrap">
                      {p.amount.toLocaleString()}{" "}
                      <span className="text-xs font-medium">
                        {isAr ? "ج.م" : p.currency === "EGP" ? "LE" : p.currency}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {p.meetingLink && (
                        <a
                          href={p.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-lovely px-3 py-1.5 text-xs font-semibold text-creamey hover:opacity-90"
                        >
                          {isAr ? "رابط الجلسة" : "Session Link"}
                        </a>
                      )}
                      {hasDetails && (
                        <button
                          type="button"
                          onClick={() => toggleExpand(p.id)}
                          className="rounded-lg border border-pinkey px-3 py-1.5 text-xs font-semibold text-lovely hover:bg-pinkey/20"
                        >
                          {isExpanded
                            ? isAr
                              ? "إخفاء التفاصيل"
                              : "Hide Details"
                            : isAr
                              ? "عرض التفاصيل"
                              : "View Details"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Expandable Details */}
                {isExpanded && hasDetails && (
                  <div className="border-t border-pinkey/60 bg-creamey/40 px-4 py-3 space-y-3">
                    {p.shipmentID && (
                      <div className="text-xs text-lovely">
                        <span className="font-semibold">
                          {isAr ? "رقم الشحنة (بوسطة):" : "Shipment Tracking:"}
                        </span>{" "}
                        <span className="font-mono">{p.shipmentID}</span>
                      </div>
                    )}

                    {p.items && p.items.length > 0 && (
                      <ul className="divide-y divide-pinkey/40">
                        {p.items.map((item, idx) => (
                          <li
                            key={idx}
                            className="flex items-center justify-between gap-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {item.imageUrl && (
                                <img
                                  src={item.imageUrl}
                                  alt={item.name}
                                  className="h-10 w-10 shrink-0 rounded-md border border-pinkey object-cover"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-lovely">
                                  {item.name}
                                </p>
                                <p className="text-lovely/70">
                                  {isAr ? "الكمية:" : "Qty:"} {item.quantity}
                                  {item.variant ? ` • ${item.variant}` : ""}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 font-semibold text-lovely">
                              {Number(item.price || 0).toLocaleString()}{" "}
                              {isAr ? "ج.م" : "LE"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
