"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useSession } from "next-auth/react";
import { useLocale } from "next-intl";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { thirdFont } from "@/fonts";
import { CreditCard, Smartphone, Upload, CheckCircle2, Sparkles } from "lucide-react";
import { CldUploadWidget } from "next-cloudinary";
import axios from "axios";
import SessionCard, { isSessionFullyBooked } from "@/components/shared/SessionCard";
import SessionSortSelect from "@/components/shared/SessionSortSelect";
import { sortSessions, SessionSortKey } from "@/components/shared/sessionSort";
import ConsultantAvailabilityModal, {
  getAvailabilityNotice,
} from "@/components/shared/ConsultantAvailabilityModal";
import SubscriberOnlySessionModal from "@/components/shared/SubscriberOnlySessionModal";
import {
  AllowedSubscriptionPlan,
  checkPartnerSessionAccess,
} from "@/utils/partnerSessionAccess";
import { localizePartnerSession } from "@/app/lib/localize";

export type PartnerSessionVariant = {
  _id?: string;
  title: string;
  description: string;
  price: number;
  duration: number;
};

export type PartnerSessionLink = {
  url: string;
  description: string;
};

export type PartnerSession = {
  _id: string;
  title: string;
  description: string;
  partnerName: string;
  price: number;
  sessionType?: "one-to-one" | "webinar";
  discountCode?: string;
  whatsappNumber: string;
  partnerEmail: string;
  profitPercentage: number;
  imageUrl: string;
  subscriptionDiscountPercentage?: number;
  link?: string;
  meetingLink?: string;
  order?: number;
  featured?: boolean;
  maxCapacity?: number;
  subscribersOnly?: boolean;
  allowedSubscriptionPlans?: AllowedSubscriptionPlan[];
  bookings?: Array<{
    _id?: string;
    orderId?: string;
    clientFirstName: string;
    clientLastName: string;
    clientEmail: string;
    clientPhone: string;
    variantTitle?: string;
    bookedAt?: Date;
    status?: string;
  }>;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  variants?: PartnerSessionVariant[];
  links?: PartnerSessionLink[];
};

export default function PartnerSessionsSection() {
  const locale = useLocale();
  const isArabic = locale === "ar";
  const { data: authSession } = useSession();
  const [sessions, setSessions] = useState<PartnerSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<SessionSortKey>("default");
  const [selected, setSelected] = useState<PartnerSession | null>(null);
  const [selectedForDetails, setSelectedForDetails] = useState<PartnerSession | null>(null);
  const [selectedVariantIndex, setSelectedVariantIndex] = useState<number>(0);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    discountCode: "",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [applied, setApplied] = useState(false);
  const [finalPrice, setFinalPrice] = useState<number | null>(null);
  const [subscriptionApplied, setSubscriptionApplied] = useState(false);
  const [subscriptionFinalPrice, setSubscriptionFinalPrice] = useState<
    number | null
  >(null);
  const [couponFinalPrice, setCouponFinalPrice] = useState<number | null>(null);
  const [autoDiscounts, setAutoDiscounts] = useState<any[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"card" | "instapay">("card");
  const [instapayReceipt, setInstapayReceipt] = useState("");
  const [instapaySuccess, setInstapaySuccess] = useState(false);
  const [pendingBooking, setPendingBooking] = useState<{
    session: PartnerSession;
    variantIndex: number;
  } | null>(null);
  const [blockedModal, setBlockedModal] = useState<{
    sessionTitle: string;
    reason: "not_logged_in" | "subscription_required";
    requiredPlans: AllowedSubscriptionPlan[];
  } | null>(null);

  useEffect(() => {
    const fetchSessions = async () => {
      setLoading(true);
      try {
        const [res, discountsRes] = await Promise.all([
          fetch("/api/partner-sessions"),
          fetch("/api/active-discounts?redeemType=Sessions"),
        ]);
        const data = await res.json();
        setSessions(data.data || []);
        const discountsData = await discountsRes.json();
        if (discountsData.success && discountsData.discounts) {
          setAutoDiscounts(discountsData.discounts);
        }
      } catch (e) {
        setSessions([]);
      } finally {
        setLoading(false);
      }
    };
    fetchSessions();
  }, []);

  const getSessionDiscountBadge = (session: PartnerSession | null) => {
    if (!session || !autoDiscounts || autoDiscounts.length === 0) return null;
    const sessionPrice = getSessionBasePrice(session, 0);
    if (!sessionPrice || sessionPrice <= 0) return null;

    const validDiscounts = autoDiscounts.filter((d: any) => {
      const minAmt = d.conditions?.minimumOrderAmount || 0;
      return minAmt <= sessionPrice;
    });

    if (validDiscounts.length === 0) return null;

    validDiscounts.sort((a: any, b: any) => {
      const minA = a.conditions?.minimumOrderAmount || 0;
      const minB = b.conditions?.minimumOrderAmount || 0;
      return minB - minA;
    });

    const best = validDiscounts[0];
    if (best.calculationType === "PERCENTAGE" && best.value) {
      return isArabic ? `خصم ${best.value}%` : `${best.value}% OFF`;
    }
    if (best.calculationType === "FIXED_AMOUNT" && best.value) {
      const pct = Math.round((best.value / sessionPrice) * 100);
      if (isArabic) {
        return pct > 0 ? `خصم ${pct}%` : `خصم ${best.value} ج.م`;
      }
      return pct > 0 ? `${pct}% OFF` : `EGP ${best.value} OFF`;
    }
    return null;
  };

  const getSessionBasePrice = (s: PartnerSession, vIndex: number) => {
    // Variant price takes absolute priority over session base price
    if (
      s.variants &&
      s.variants[vIndex] &&
      s.variants[vIndex].price !== undefined &&
      s.variants[vIndex].price !== null &&
      !isNaN(Number(s.variants[vIndex].price))
    ) {
      return Number(s.variants[vIndex].price);
    }
    return Number(s.price) || 0;
  };

  const checkIsActiveSubscriber = () => {
    if (!authSession?.user?.isSubscribed) return false;
    const packageId = authSession?.user?.subscription?.packageId?.toString();
    const isMini =
      packageId === "68bf6ae9c4d5c1af12cdcd37" ||
      packageId === "6a2d9aec3def6ce76dc7babc";
    if (isMini) return false;

    const expiry = authSession?.user?.subscriptionExpiryDate;
    if (expiry) {
      return new Date(expiry).getTime() > Date.now();
    }
    return false;
  };

  const openDetails = (s: PartnerSession) => {
    setSelectedForDetails(s);
    setSelectedVariantIndex(0);
  };

  const fetchAndApplyBestAutoDiscount = async (
    basePrice: number,
    subPrice: number | null
  ) => {
    try {
      const response = await fetch(
        `/api/active-discounts?cartTotal=${basePrice}&redeemType=Sessions`
      );
      const data = await response.json();
      if (data.success && data.discounts && data.discounts.length > 0) {
        // Filter valid discounts for this basePrice and sort by highest minimumOrderAmount
        const validDiscounts = data.discounts.filter((d: any) => {
          const minOrder = d.conditions?.minimumOrderAmount || 0;
          return minOrder <= basePrice;
        });

        validDiscounts.sort((a: any, b: any) => {
          const minA = a.conditions?.minimumOrderAmount || 0;
          const minB = b.conditions?.minimumOrderAmount || 0;
          return minB - minA;
        });

        if (validDiscounts.length > 0) {
          const bestDiscount = validDiscounts[0];
          let codePrice = basePrice;
          if (bestDiscount.calculationType === "PERCENTAGE" && bestDiscount.value) {
            codePrice = Math.max(
              0,
              Math.round(basePrice - (basePrice * bestDiscount.value) / 100)
            );
          } else if (
            bestDiscount.calculationType === "FIXED_AMOUNT" &&
            typeof bestDiscount.value === "number"
          ) {
            codePrice = Math.max(0, Math.round(basePrice - bestDiscount.value));
          }

          setCouponFinalPrice(codePrice);
          const baseline = subPrice ?? basePrice;
          const best = Math.min(codePrice, baseline);
          setApplied(codePrice < baseline);
          setFinalPrice(best);
          setForm((prev) => ({ ...prev, discountCode: bestDiscount.code }));
          return bestDiscount;
        }
      }
    } catch (e) {
      console.error("Error fetching automatic session discount:", e);
    }
    return null;
  };

  const openModal = async (s: PartnerSession, initialVariantIndex = 0) => {
    if (isSessionFullyBooked(s)) return;
    setSelected(s);
    setSelectedVariantIndex(initialVariantIndex);
    setError("");
    setForm({
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      discountCode: "",
    });
    setApplied(false);
    setSubscriptionApplied(false);
    setSubscriptionFinalPrice(null);
    setCouponFinalPrice(null);
    setPaymentMethod("card");
    setInstapayReceipt("");
    setInstapaySuccess(false);

    const basePrice = getSessionBasePrice(s, initialVariantIndex);
    // Auto-apply subscription discount if user has active subscription with valid expiry
    const isActiveSubscriber = checkIsActiveSubscriber();
    const subPercent = Number(s.subscriptionDiscountPercentage || 0);
    let subPrice: number | null = null;
    if (isActiveSubscriber && subPercent > 0) {
      subPrice = Math.max(
        0,
        Math.round(basePrice - (basePrice * subPercent) / 100)
      );
      setSubscriptionApplied(true);
      setSubscriptionFinalPrice(subPrice);
      setFinalPrice(subPrice);
    } else {
      setFinalPrice(basePrice);
    }

    // Auto-fetch and apply highest valid automatic discount
    await fetchAndApplyBestAutoDiscount(basePrice, subPrice);
  };

  // Show availability notice (if any) before opening the booking modal
  const requestBooking = (s: PartnerSession, variantIndex = 0) => {
    if (isSessionFullyBooked(s)) return;

    // Gate subscriber-only sessions on the frontend before opening booking modal
    if (s.subscribersOnly) {
      const access = checkPartnerSessionAccess(s, {
        isAuthenticated: Boolean(authSession?.user),
        user: authSession?.user,
      });
      if (!access.canBook && access.reason) {
        setSelectedForDetails(null);
        setBlockedModal({
          sessionTitle: s.title,
          reason: access.reason,
          requiredPlans: access.requiredPlans,
        });
        return;
      }
    }

    if (getAvailabilityNotice(s)) {
      setPendingBooking({ session: s, variantIndex });
      return;
    }
    openModal(s, variantIndex);
  };

  const handleBookingVariantChange = async (idx: number) => {
    if (!selected) return;
    setSelectedVariantIndex(idx);
    const basePrice = getSessionBasePrice(selected, idx);
    const isActiveSubscriber = checkIsActiveSubscriber();
    const subPercent = Number(selected.subscriptionDiscountPercentage || 0);

    let currentSubPrice: number | null = null;
    if (isActiveSubscriber && subPercent > 0) {
      currentSubPrice = Math.max(
        0,
        Math.round(basePrice - (basePrice * subPercent) / 100)
      );
      setSubscriptionApplied(true);
      setSubscriptionFinalPrice(currentSubPrice);
      setFinalPrice(currentSubPrice);
    } else {
      setSubscriptionApplied(false);
      setSubscriptionFinalPrice(null);
      setFinalPrice(basePrice);
    }
    setApplied(false);
    setCouponFinalPrice(null);
    setForm((prev) => ({ ...prev, discountCode: "" }));

    // Re-evaluate automatic discount for new variant price
    await fetchAndApplyBestAutoDiscount(basePrice, currentSubPrice);
  };

  const book = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    setError("");
    try {
      // Validate instapay receipt
      if (paymentMethod === "instapay" && !instapayReceipt) {
        setError("Please upload your InstaPay receipt screenshot.");
        setSubmitting(false);
        return;
      }

      const res = await axios.post("/api/partner-sessions/book", {
        sessionId: selected._id,
        variantIndex:
          selected.variants && selected.variants.length > 0
            ? selectedVariantIndex
            : undefined,
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        phone: form.phone,
        discountCode: form.discountCode || undefined,
        paymentMethod: finalPrice === 0 ? undefined : paymentMethod,
        instapayReceipt: paymentMethod === "instapay" ? instapayReceipt : undefined,
      });

      if (res.data?.isFree) {
        if (res.data.link) {
          const directUrl =
            res.data.link.startsWith("http://") || res.data.link.startsWith("https://")
              ? res.data.link
              : `https://${res.data.link}`;
          window.location.href = directUrl;
        } else if (res.data.orderId) {
          window.location.href = `/payment/success?session=true&orderId=${res.data.orderId}`;
        } else {
          window.location.href = "/payment/success?session=true";
        }
        return;
      }

      // InstaPay flow — show success message in modal
      if (res.data?.isInstapay) {
        setInstapaySuccess(true);
        setSubmitting(false);
        return;
      }

      const clientSecret = res.data.token;
      if (clientSecret) {
        const url = `https://accept.paymob.com/unifiedcheckout/?publicKey=${process.env.NEXT_PUBLIC_PaymobPublicKey}&clientSecret=${clientSecret}`;
        window.location.href = url;
      } else if (res.data.link) {
        window.location.href = res.data.link;
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to start booking");
    } finally {
      setSubmitting(false);
    }
  };

  const applyDiscount = async () => {
    if (!selected) return;
    const basePrice = getSessionBasePrice(selected, selectedVariantIndex);
    const code = form.discountCode.trim();
    if (!code) {
      // Re-apply best automatic discount if available when user clears the code
      const autoDiscount = await fetchAndApplyBestAutoDiscount(
        basePrice,
        subscriptionFinalPrice
      );
      if (!autoDiscount) {
        setApplied(false);
        setCouponFinalPrice(null);
        setFinalPrice(subscriptionFinalPrice ?? basePrice);
      }
      setError("");
      return;
    }
    try {
      const res = await axios.post("/api/apply-discount", {
        cart: [{ price: basePrice, quantity: 1 }],
        discountCode: code,
        redeemType: "Sessions",
      });
      const total = res.data?.finalTotal;
      if (typeof total === "number") {
        const codePrice = Math.max(0, Math.round(total));
        setCouponFinalPrice(codePrice);
        // Determine best price between subscription and coupon
        const baseline = subscriptionFinalPrice ?? basePrice;
        const best = Math.min(codePrice, baseline);
        setApplied(codePrice < baseline);
        setFinalPrice(best);
        setError("");
      } else {
        setApplied(false);
        setCouponFinalPrice(null);
        setFinalPrice(subscriptionFinalPrice ?? basePrice);
        setError("Invalid discount response");
      }
    } catch (e: any) {
      setApplied(false);
      setCouponFinalPrice(null);
      setFinalPrice(subscriptionFinalPrice ?? basePrice);
      const msg = e?.response?.data?.error || "Invalid or expired discount code";
      setError(msg);
    }
  };

  const activeDetailsVariant =
    selectedForDetails?.variants && selectedForDetails.variants.length > 0
      ? selectedForDetails.variants[selectedVariantIndex] || selectedForDetails.variants[0]
      : null;

  const activeBookingVariant =
    selected?.variants && selected.variants.length > 0
      ? selected.variants[selectedVariantIndex] || selected.variants[0]
      : null;

  const localizedSessions = useMemo(() => {
    return sessions.map((s) => localizePartnerSession(s, locale));
  }, [sessions, locale]);

  const featuredSessions = useMemo(() => {
    return localizedSessions.filter((s) => Boolean(s.featured));
  }, [localizedSessions]);

  const sortedSessions = useMemo(() => {
    return sortSessions(localizedSessions, sortBy);
  }, [localizedSessions, sortBy]);

  const bookingBasePrice = selected
    ? getSessionBasePrice(selected, selectedVariantIndex)
    : 0;

  return (
    <div id="partner-sessions" className="scroll-mt-24">
      {loading ? (
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-lovely mx-auto"></div>
          <p className="mt-4 text-lovely/90">
            {isArabic ? "جاري تحميل الجلسات..." : "Loading sessions..."}
          </p>
        </div>
      ) : sortedSessions.length > 0 ? (
        <div>
          {/* Featured Sessions Section at Top */}
          {featuredSessions.length > 0 && (
            <div className="mb-10 md:mb-14">
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-pinkey/90 via-white to-pinkey/50 p-5 md:p-8 border border-lovely/20 shadow-sm">
                {/* Decorative background glow */}
                <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-lovely/10 blur-2xl" />

                {/* Section Header */}
                <div className="flex items-center gap-3 mb-6">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3
                        className={`${thirdFont.className} text-xl md:text-2xl font-bold text-lovely`}
                      >
                        {isArabic ? "ورش عمل جماعية" : "Featured Sessions"}
                      </h3>
                    </div>
                    <p className="text-xs md:text-sm text-lovely/80 mt-0.5">
                      {isArabic
                        ? "لقاءات واستشارات بنعرّفك بيها، مع خبيرات في مجالات مختلفة، عشان يساعدوكي تاخدي قراراتك بثقة!"
                        : "Handpicked top consultation sessions recommended for your wedding journey"}
                    </p>
                  </div>
                </div>

                {/* Featured Grid */}
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-12">
                  {featuredSessions.map((session) => (
                    <div key={`featured-${session._id}`} className="min-w-0">
                      <SessionCard
                        session={session}
                        discountBadge={getSessionDiscountBadge(session)}
                        onDetailsClick={() => openDetails(session)}
                        onBookClick={() => requestBooking(session)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Sort & Session Count Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-lovely/15">
            <div>
              <h3 className={`${thirdFont.className} text-lg md:text-xl font-bold text-lovely`}>
                {isArabic ? "جميع الجلسات" : "All Sessions"}
              </h3>
              <p className="text-xs md:text-sm text-lovely/70">
                {isArabic ? (
                  <>
                    عرض <span className="font-bold text-lovely">{sortedSessions.length}</span>{" "}
                    {sortedSessions.length === 1 ? "جلسة مع الخبراء" : "جلسات مع الخبراء"}
                  </>
                ) : (
                  <>
                    Showing <span className="font-bold text-lovely">{sortedSessions.length}</span> expert session{sortedSessions.length === 1 ? "" : "s"}
                  </>
                )}
              </p>
            </div>
            <SessionSortSelect
              id="partner-sessions-sort"
              value={sortBy}
              onChange={setSortBy}
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-12">
            {sortedSessions.map((session) => (
              <div key={session._id} className="min-w-0">
                <SessionCard
                  session={session}
                  discountBadge={getSessionDiscountBadge(session)}
                  onDetailsClick={() => openDetails(session)}
                  onBookClick={() => requestBooking(session)}
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-lovely/90">
          {isArabic ? "لا توجد جلسات متاحة حالياً." : "No sessions available at the moment."}
        </p>
      )}

      <ConsultantAvailabilityModal
        notice={getAvailabilityNotice(pendingBooking?.session ?? null)}
        onClose={() => setPendingBooking(null)}
        onContinue={() => {
          if (!pendingBooking) return;
          const { session, variantIndex } = pendingBooking;
          setPendingBooking(null);
          openModal(session, variantIndex);
        }}
      />

      {/* Details Modal */}
      {selectedForDetails && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setSelectedForDetails(null)}
        >
          <div
            dir={isArabic ? "rtl" : "ltr"}
            className="bg-creamey rounded-lg w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-6 mb-6">
              {/* Image */}
              {selectedForDetails.imageUrl && (
                <div className="relative w-32 h-32 flex-shrink-0 rounded-lg overflow-hidden">
                  <Image
                    src={selectedForDetails.imageUrl}
                    alt={selectedForDetails.partnerName}
                    fill
                    className="object-cover"
                  />
                </div>
              )}

              {/* Title & Name */}
              <div className="flex-1">
                <h3 className="text-2xl font-bold text-lovely mb-1">
                  {selectedForDetails.partnerName}
                </h3>
                <p className="text-lg text-lovely/70 mb-2">
                  {activeDetailsVariant?.title || selectedForDetails.title}
                </p>
                <div className="flex items-center gap-3 flex-wrap">
                  <p className="text-xl font-semibold text-lovely">
                    {isArabic
                      ? `${activeDetailsVariant ? activeDetailsVariant.price : selectedForDetails.price} ج.م`
                      : `EGP ${activeDetailsVariant ? activeDetailsVariant.price : selectedForDetails.price}`}
                  </p>
                  {getSessionDiscountBadge(selectedForDetails) && (
                    <span className="bg-lovely text-creamey text-xs font-bold px-2.5 py-1 rounded-full shadow-sm">
                      {getSessionDiscountBadge(selectedForDetails)}
                    </span>
                  )}
                  {activeDetailsVariant?.duration ? (
                    <span className="text-xs bg-lovely/10 text-lovely font-medium px-2.5 py-1 rounded-full">
                      ⏱ {activeDetailsVariant.duration} {isArabic ? "دقيقة" : "mins"}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Variants Selector if available */}
            {selectedForDetails.variants && selectedForDetails.variants.length > 1 && (
              <div className="mb-6">
                <h4 className="font-bold text-lovely text-sm mb-2 uppercase tracking-wide">
                  {isArabic ? "اختاري الباقة:" : "Choose Variant:"}
                </h4>
                <div className="flex flex-wrap gap-2">
                  {selectedForDetails.variants.map((v, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedVariantIndex(idx)}
                      className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all border ${selectedVariantIndex === idx
                        ? "bg-lovely text-creamey border-lovely shadow"
                        : "bg-white/60 text-lovely border-lovely/40 hover:bg-white"
                        }`}
                    >
                      <span>{v.title}</span>
                      <span className="ms-2 text-xs opacity-80">
                        ({isArabic ? `${v.price} ج.م • ${v.duration} د` : `EGP ${v.price} • ${v.duration}m`})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Description */}
            <div className="mb-6">
              <h4 className="font-bold text-lovely text-lg mb-2">
                {isArabic ? "بتساعدك في:" : "Helps you with:"}
              </h4>
              <div className="text-base font-medium text-lovely/90 whitespace-pre-line">
                {(activeDetailsVariant?.description || selectedForDetails.description)
                  .split('\n')
                  .map((line, i) => (
                    <div key={i} className="flex items-start gap-2 mb-2">
                      {line.trim() && (
                        <>
                          <span className="mt-1">•</span>
                          <span>{line}</span>
                        </>
                      )}
                    </div>
                  ))}
              </div>
            </div>

            {/* Session Type & Capacity */}
            {selectedForDetails.sessionType && (
              <div className="mb-6 space-y-1">
                <p className="text-lovely/80">
                  <span className="font-semibold">
                    {isArabic ? "نوع الجلسة:" : "Session Type:"}
                  </span>{" "}
                  {selectedForDetails.sessionType === "one-to-one"
                    ? (isArabic ? "جلسة فردية (1:1)" : "One-to-One")
                    : (isArabic ? "ورشة جماعية (Webinar)" : "Webinar")}
                </p>
                {selectedForDetails.sessionType === "webinar" &&
                  typeof selectedForDetails.maxCapacity === "number" &&
                  selectedForDetails.maxCapacity > 0 && (
                    <div className="text-xs">
                      {isSessionFullyBooked(selectedForDetails) ? (
                        <span className="inline-flex items-center font-semibold text-red-600 bg-red-50 border border-red-200 px-2.5 py-1 rounded-full">
                          {isArabic
                            ? `مكتمل العدد (تم الوصول للحد الأقصى ${selectedForDetails.maxCapacity} مقعد)`
                            : `Fully Booked (Max capacity ${selectedForDetails.maxCapacity} reached)`}
                        </span>
                      ) : (
                        <span className="text-lovely/70">
                          {isArabic
                            ? `السعة: ${selectedForDetails.maxCapacity} مقعد`
                            : `Capacity: ${selectedForDetails.maxCapacity} seats`}
                          <span className="ms-1 text-emerald-600 font-medium">
                            {isArabic
                              ? `(متبقي ${Math.max(0, selectedForDetails.maxCapacity - (selectedForDetails.bookings?.length ?? 0))} أماكن)`
                              : `(${Math.max(0, selectedForDetails.maxCapacity - (selectedForDetails.bookings?.length ?? 0))} spots remaining)`}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
              </div>
            )}

            {/* Links */}
            {selectedForDetails.links && selectedForDetails.links.length > 0 && (
              <div className="mb-6">
                <h4 className="font-bold text-lovely text-lg mb-2">
                  {isArabic ? "روابط مهمة:" : "Links:"}
                </h4>
                <div className="space-y-2">
                  {selectedForDetails.links.map((link, i) => (
                    <a
                      key={i}
                      href={link.url.startsWith("http") ? link.url : `https://${link.url}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-lovely hover:text-lovely/70 underline underline-offset-2 transition-colors text-sm"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                      </svg>
                      <span>
                        {link.description || link.url} {isArabic ? "(بسرية تامة)" : "(Anonymously)"}
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex w-full justify-center gap-3">
              {isSessionFullyBooked(selectedForDetails) ? (
                <Button
                  disabled
                  className="bg-gray-300 text-gray-500 font-bold rounded-md px-10 md:px-20 py-3 md:py-6 cursor-not-allowed"
                >
                  {isArabic ? "مكتمل العدد" : "Fully Booked"}
                </Button>
              ) : (
                <Button
                  onClick={() => {
                    const currIdx = selectedVariantIndex;
                    setSelectedForDetails(null);
                    requestBooking(selectedForDetails, currIdx);
                  }}
                  className="bg-lovely hover:bg-lovely/90 text-white font-bold rounded-md px-10 md:px-20 py-3 md:py-6"
                >
                  {isArabic ? "احجزي الآن" : "Book Now"}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => {
            setSelected(null);
            setInstapaySuccess(false);
          }}
        >
          <div
            dir={isArabic ? "rtl" : "ltr"}
            className="bg-creamey rounded-lg w-full max-w-md p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >

            {/* InstaPay Success Message */}
            {instapaySuccess ? (
              <div className="text-center py-6 space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-500">
                <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center">
                  <CheckCircle2 className="w-10 h-10 text-green-600" />
                </div>
                <h3 className="text-xl font-bold text-lovely">
                  {isArabic ? "تم إرسال الحجز بنجاح! 🎉" : "Booking Submitted! 🎉"}
                </h3>
                <p className="text-lovely/80 text-sm leading-relaxed">
                  {isArabic ? (
                    <>
                      تم استلام طلب حجزك لـ{" "}
                      <span className="font-semibold">
                        {activeBookingVariant?.title || selected.title}
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      Your booking for{" "}
                      <span className="font-semibold">
                        {activeBookingVariant?.title || selected.title}
                      </span>{" "}
                      has been received.
                    </>
                  )}
                </p>
                <div className="bg-lovely/5 border border-lovely/20 rounded-xl p-4 text-start space-y-2">
                  <div className="flex items-start gap-2">
                    <span className="text-lg">⏳</span>
                    <p className="text-sm text-lovely/90">
                      {isArabic ? (
                        <>
                          سيقوم فريق الإدارة بمراجعة إيصال الدفع الخاص بكِ خلال{" "}
                          <span className="font-bold">24 ساعة</span>.
                        </>
                      ) : (
                        <>
                          Our administration team will review your payment receipt. This may take up to{" "}
                          <span className="font-bold">24 hours</span>.
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="text-lg">📧</span>
                    <p className="text-sm text-lovely/90">
                      {isArabic
                        ? "ستصلكِ رسالة تأكيد على البريد الإلكتروني بمجرد التحقق من الدفع."
                        : "You will receive a confirmation email once your payment is verified."}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="text-lg">🕐</span>
                    <p className="text-sm text-lovely/90">
                      {isArabic ? (
                        <>
                          مواعيد العمل: <span className="font-medium">من الإثنين إلى الجمعة، 5 مساءً – 11 مساءً</span>. يتم مراجعة طلبات نهاية الأسبوع يوم الإثنين.
                        </>
                      ) : (
                        <>
                          Business hours: <span className="font-medium">Mon–Fri, 5 PM – 11 PM</span>. Weekend requests are reviewed on Monday.
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  className="w-full bg-lovely text-creamey rounded-2xl mt-2"
                  onClick={() => {
                    setInstapaySuccess(false);
                    setSelected(null);
                  }}
                >
                  {isArabic ? "تمام، فهمت!" : "Got it!"}
                </Button>
              </div>
            ) : (
              <>
                <h3 className="text-xl font-semibold text-lovely mb-2">
                  {isArabic ? "حجز: " : "Book: "}
                  {activeBookingVariant?.title || selected.title}
                </h3>

                {String(selected._id) === "6acfa82b936fe79b1c127ed6" && (
                  <div className="mb-4 p-3.5 bg-[#fce2e8] border border-[#efc9cf] rounded-xl text-xs sm:text-sm text-[#592a2f]">
                    <p className="font-bold text-[#d32333] mb-1">
                      ورشة جماعية (Online Group Webinar)
                    </p>
                    <p className="mb-2 leading-relaxed text-xs">
                      هذه الجلسة تقدم شرحاً وترشيحات عامة. إذا كنتِ تبحثين عن استشارة فردية 1:1 مخصصة لميزانيتك وبيتك، يمكنكِ حجزها من قسم جلسات الخبراء.
                    </p>
                    <a
                      href="#partner-sessions"
                      onClick={() => setSelected(null)}
                      className="inline-flex items-center gap-1 font-bold text-[#d32333] underline hover:text-[#592a2f]"
                    >
                      تصفحي الجلسات الفردية 1:1 في قسم الشركاء
                    </a>
                  </div>
                )}

                {/* Variant Switcher in Booking Modal */}
                {selected.variants && selected.variants.length > 1 && (
                  <div className="mb-4">
                    <label className="block text-xs font-semibold text-lovely uppercase tracking-wide mb-1.5">
                      {isArabic ? "الباقة المختارة" : "Selected Variant"}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {selected.variants.map((v, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleBookingVariantChange(idx)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border ${selectedVariantIndex === idx
                            ? "bg-lovely text-white border-lovely"
                            : "bg-white/60 text-lovely border-lovely/30 hover:bg-white"
                            }`}
                        >
                          {v.title} ({isArabic ? `${v.price} ج.م` : `EGP ${v.price}`})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <p className="text-sm text-lovely/90 mb-4">
                  {finalPrice === 0
                    ? (isArabic
                        ? "بمجرد التأكيد، هيتم تحويلك مباشرة للوصول إلى الجلسة."
                        : "Once confirmed, you will be redirected directly to access your session.")
                    : paymentMethod === "instapay"
                      ? (isArabic
                          ? "ارفعي إيصال إنستاباي وسيقوم فريقنا بمراجعة الدفع خلال 24 ساعة."
                          : "Upload your InstaPay receipt and our team will verify your payment within 24 hours.")
                      : (isArabic
                          ? `بعد إتمام الدفع بنجاح، هيوصلك رقم واتساب ${selected.partnerName} أو لينك التواصل معها، عشان تقدروا تنسّقوا مع بعض وتحددوا معاد الاستشارة المناسب ليكم.`
                          : `After your payment is successfully completed, you will receive ${selected.partnerName}'s WhatsApp contact / access link to arrange your session.`)}
                </p>

                {/* Links */}
                {selected.links && selected.links.length > 0 && (
                  <div className="mb-4">
                    <div className="space-y-2">
                      {selected.links.map((link, i) => (
                        <a
                          key={i}
                          href={link.url.startsWith("http") ? link.url : `https://${link.url}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 text-lovely hover:text-lovely/70 underline underline-offset-2 transition-colors text-sm"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                          </svg>
                          <span>
                            {link.description || link.url} {isArabic ? "(بسرية تامة)" : "(Anonymously)"}
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={book} className="space-y-3">
                  <Input
                    className="border-pinkey placeholder:text-lovely bg-creamey"
                    placeholder={isArabic ? "الاسم الأول" : "First name"}
                    value={form.firstName}
                    onChange={(e) =>
                      setForm({ ...form, firstName: e.target.value })
                    }
                    required
                  />
                  <Input
                    className="border-pinkey placeholder:text-lovely bg-creamey"
                    placeholder={isArabic ? "اسم العائلة" : "Last name"}
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    required
                  />
                  <Input
                    className="border-pinkey lowercase placeholder:text-lovely bg-creamey"
                    placeholder={isArabic ? "البريد الإلكتروني" : "Email"}
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    required
                  />
                  <Input
                    className="border-pinkey placeholder:text-lovely bg-creamey"
                    placeholder={isArabic ? "رقم الموبايل" : "Phone"}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    required
                  />
                  <div className="flex gap-2">
                    <Input
                      className="border-pinkey placeholder:text-lovely bg-creamey"
                      placeholder={isArabic ? "كود الخصم (اختياري)" : "Discount code (optional)"}
                      value={form.discountCode}
                      onChange={(e) =>
                        setForm({ ...form, discountCode: e.target.value })
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="border-lovely text-lovely rounded-2xl"
                      onClick={applyDiscount}
                    >
                      {isArabic ? "تفعيل" : "Apply"}
                    </Button>
                  </div>
                  <div className="mt-2 p-3 rounded-2xl border border-lovely bg-creamey">
                    <div className="flex items-center justify-between">
                      <span className="text-lovely">{isArabic ? "السعر" : "Price"}</span>
                      <span
                        className={`text-lovely ${subscriptionApplied || (applied && finalPrice !== bookingBasePrice)
                          ? "line-through"
                          : ""
                          }`}
                      >
                        {isArabic ? `${bookingBasePrice} ج.م` : `EGP ${bookingBasePrice}`}
                      </span>
                    </div>
                    {subscriptionApplied && subscriptionFinalPrice !== null && (
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-lovely">
                          {isArabic
                            ? `خصم الاشتراك (${selected.subscriptionDiscountPercentage}%)`
                            : `Subscription discount (${selected.subscriptionDiscountPercentage}%)`}
                        </span>
                        <span className="text-lovely">
                          {isArabic
                            ? `${Math.max(0, bookingBasePrice - subscriptionFinalPrice)} ج.م`
                            : `EGP ${Math.max(0, bookingBasePrice - subscriptionFinalPrice)}`}
                        </span>
                      </div>
                    )}
                    {applied && couponFinalPrice !== null && (
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-lovely">
                          {isArabic
                            ? `خصم الكوبون (${Math.round((((subscriptionFinalPrice ?? bookingBasePrice) - couponFinalPrice) / (subscriptionFinalPrice ?? bookingBasePrice)) * 100)}%)`
                            : `Coupon discount (${Math.round((((subscriptionFinalPrice ?? bookingBasePrice) - couponFinalPrice) / (subscriptionFinalPrice ?? bookingBasePrice)) * 100)}%)`}
                        </span>
                        <span className="text-lovely">
                          {isArabic
                            ? `${Math.max(0, (subscriptionFinalPrice ?? bookingBasePrice) - couponFinalPrice)} ج.م`
                            : `EGP ${Math.max(0, (subscriptionFinalPrice ?? bookingBasePrice) - couponFinalPrice)}`}
                        </span>
                      </div>
                    )}
                    {finalPrice !== null && (
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-lovely/20">
                        <span className="text-lovely font-medium">
                          {isArabic ? "السعر النهائي" : "Final Price"}
                        </span>
                        <span className="text-lovely font-semibold">
                          {finalPrice === 0
                            ? (isArabic ? "مجاناً (0 ج.م)" : "FREE (EGP 0)")
                            : (isArabic ? `${finalPrice} ج.م` : `EGP ${finalPrice}`)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Payment Method Selector */}
                  {finalPrice !== null && finalPrice > 0 && (
                    <div className="space-y-3">
                      <label className="block text-xs font-semibold text-lovely uppercase tracking-wide">
                        {isArabic ? "طريقة الدفع" : "Payment Method"}
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod("card")}
                          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-all border-2 ${paymentMethod === "card"
                            ? "bg-lovely text-creamey border-lovely shadow-md"
                            : "bg-white/60 text-lovely border-lovely/30 hover:border-lovely/50 hover:bg-white"
                            }`}
                        >
                          <CreditCard className="w-4 h-4" />
                          {isArabic ? "بطاقة بنكية / محفظة إلكترونية" : "Card / Wallet"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod("instapay")}
                          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-all border-2 ${paymentMethod === "instapay"
                            ? "bg-lovely text-creamey border-lovely shadow-md"
                            : "bg-white/60 text-lovely border-lovely/30 hover:border-lovely/50 hover:bg-white"
                            }`}
                        >
                          <Smartphone className="w-4 h-4" />
                          {isArabic ? "إنستا باي" : "InstaPay"}
                        </button>
                      </div>

                      {/* InstaPay Instructions & Upload */}
                      {paymentMethod === "instapay" && (
                        <div className="p-3 border border-lovely/20 rounded-xl bg-lovely/5 space-y-3 animate-in fade-in slide-in-from-top-2 duration-300">
                          <div className="flex items-center gap-2 text-lovely font-semibold">
                            <span className="p-1 bg-lovely/10 rounded-full text-sm">💰</span>
                            <p className="text-xs">
                              {isArabic ? "خطوات التحويل عبر إنستا باي" : "InstaPay Instructions"}
                            </p>
                          </div>
                          <div className="text-[12px] text-lovely space-y-1.5 bg-white/50 p-2.5 rounded-lg border border-lovely/10">
                            <p className="flex gap-1.5">
                              <span className="font-bold text-lovely">1.</span>
                              <span>
                                {isArabic ? (
                                  <>افتحي تطبيق <b>InstaPay</b> ثم اختاري <b>&quot;تحويل أموال / Send Money&quot;</b></>
                                ) : (
                                  <>Open <b>InstaPay</b> app → <b>&quot;Send Money&quot;</b></>
                                )}
                              </span>
                            </p>
                            <p className="flex gap-1.5">
                              <span className="font-bold text-lovely">2.</span>
                              <span>
                                {isArabic ? (
                                  <>اختاري <b>&quot;حساب بنكي / Bank Account&quot;</b></>
                                ) : (
                                  <>Select <b>&quot;Bank Account&quot;</b></>
                                )}
                              </span>
                            </p>
                            <p className="flex gap-1.5">
                              <span className="font-bold text-lovely">3.</span>
                              <span>
                                {isArabic ? "رقم الحساب: " : "Account: "}
                                <b className="font-mono text-xs select-all bg-lovely/10 px-1 rounded">15018180131666</b>
                              </span>
                            </p>
                            <p className="flex gap-1.5">
                              <span className="font-bold text-lovely">4.</span>
                              <span>
                                {isArabic ? (
                                  <>البنك: <b>كريدي أجريكول (Credit Agricole)</b></>
                                ) : (
                                  <>Bank: <b>Credit Agricole</b></>
                                )}
                              </span>
                            </p>
                            <p className="flex gap-1.5">
                              <span className="font-bold text-lovely">5.</span>
                              <span>
                                {isArabic ? (
                                  <>اسم المستلم: <b>Wifey</b></>
                                ) : (
                                  <>Receiver: <b>Wifey</b></>
                                )}
                              </span>
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-xs font-semibold text-lovely">
                              {isArabic ? "ارفعي صورة إيصال التحويل" : "Upload Receipt Screenshot"}
                            </label>
                            <CldUploadWidget
                              uploadPreset={process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "ml_default"}
                              onSuccess={(result: any) => {
                                if (result.info && typeof result.info !== "string") {
                                  setInstapayReceipt(result.info.secure_url);
                                }
                              }}
                            >
                              {({ open }) => (
                                <button
                                  type="button"
                                  onClick={() => open()}
                                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-white border-2 border-dashed border-lovely/30 text-lovely rounded-xl hover:bg-lovely/5 hover:border-lovely/50 transition-all text-xs font-medium"
                                >
                                  <Upload className="w-4 h-4" />
                                  {instapayReceipt
                                    ? (isArabic ? "✓ تم رفع الإيصال (تغيير)" : "✓ Receipt Uploaded (Change)")
                                    : (isArabic ? "📸 ارفعي الإيصال" : "📸 Upload Receipt")}
                                </button>
                              )}
                            </CldUploadWidget>

                            {instapayReceipt && (
                              <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-lovely/20 mt-1">
                                <Image src={instapayReceipt} alt="InstaPay Receipt" fill className="object-cover" />
                              </div>
                            )}
                          </div>

                          <div className="flex items-start gap-2 text-[11px] text-lovely/70 bg-pinkey/30 p-2 rounded-lg">
                            <span className="text-sm">⚠️</span>
                            <p>
                              {isArabic ? (
                                <>سيتم مراجعة طلبك من قبل فريق الإدارة. قد يستغرق التأكيد حتى <b>24 ساعة</b> خلال أيام العمل (من الإثنين إلى الجمعة، 5 م – 11 م).</>
                              ) : (
                                <>Your booking will be reviewed by our administration team. Verification may take up to <b>24 hours</b> during business days (Mon–Fri, 5 PM – 11 PM).</>
                              )}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {error && <p className="text-red-500 text-sm">{error}</p>}
                  <div className="flex gap-3">
                    <Button
                      type="submit"
                      disabled={submitting || (paymentMethod === "instapay" && !instapayReceipt && finalPrice !== null && finalPrice > 0)}
                      className="flex-1 bg-lovely text-creamey rounded-2xl"
                    >
                      {submitting
                        ? (isArabic ? "جاري المعالجة..." : "Processing...")
                        : finalPrice === 0
                          ? (isArabic ? "احجزي الآن" : "Book Now")
                          : paymentMethod === "instapay"
                            ? (isArabic ? "إرسال للمراجعة" : "Submit for Review")
                            : (isArabic ? "إتمام الدفع" : "Proceed to Pay")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1 bg-creamey hover:text-lovely hover:bg-creamey/90 border-lovely text-lovely rounded-2xl"
                      onClick={() => setSelected(null)}
                    >
                      {isArabic ? "إلغاء" : "Cancel"}
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      <SubscriberOnlySessionModal
        open={Boolean(blockedModal)}
        onClose={() => setBlockedModal(null)}
        sessionTitle={blockedModal?.sessionTitle}
        reason={blockedModal?.reason || "subscription_required"}
        requiredPlans={blockedModal?.requiredPlans || ["full_gehaz", "full_wedding"]}
      />
    </div>
  );
}
