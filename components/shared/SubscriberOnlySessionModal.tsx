"use client";

import React from "react";
import { Lock, X } from "lucide-react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { thirdFont } from "@/fonts";
import {
  AllowedSubscriptionPlan,
  getRequiredPlansLabel,
} from "@/utils/partnerSessionAccess";

interface SubscriberOnlySessionModalProps {
  open: boolean;
  onClose: () => void;
  sessionTitle?: string;
  reason: "not_logged_in" | "subscription_required";
  requiredPlans: AllowedSubscriptionPlan[];
}

export default function SubscriberOnlySessionModal({
  open,
  onClose,
  sessionTitle,
  reason,
  requiredPlans,
}: SubscriberOnlySessionModalProps) {
  const locale = useLocale();
  const isAr = locale === "ar";

  if (!open) return null;

  const hasGehaz = requiredPlans.includes("full_gehaz");
  const hasWedding = requiredPlans.includes("full_wedding");
  const plansLabel = getRequiredPlansLabel(requiredPlans, isAr);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-2xl border-2 border-lovely bg-creamey p-6 shadow-2xl text-lovely"
        dir={isAr ? "rtl" : "ltr"}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 end-4 text-lovely/70 hover:text-lovely transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex flex-col items-center text-center space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-lovely/15 text-lovely">
            <Lock className="h-6 w-6" />
          </div>

          <h3 className={`${thirdFont.className} text-xl font-bold text-lovely`}>
            {isAr ? "جلسة حصرية للمشتركات" : "Exclusive to Full Subscribers"}
          </h3>

          {sessionTitle && (
            <p className="text-sm font-semibold text-lovely/80">{sessionTitle}</p>
          )}

          <p className="text-sm leading-relaxed text-lovely/90">
            {reason === "not_logged_in"
              ? isAr
                ? `هذه الجلسة متاحة للحجز فقط لمشتركات ${plansLabel}. سجلي دخولك لو عندك اشتراك فعّال، أو استكشفي الباقات للاشتراك الآن.`
                : `This session is exclusively bookable by active subscribers of ${plansLabel}. Sign in if you already have an active subscription, or explore our packages to join.`
              : isAr
                ? `هذه الجلسة متاحة للحجز فقط لمشتركات ${plansLabel}. اشتركي أو رقّي باقتك لفتح الحجز.`
                : `This session is exclusively bookable by active subscribers of ${plansLabel}. Subscribe or upgrade your package to unlock booking.`}
          </p>

          <div className="flex w-full flex-col gap-2.5 pt-2">
            {reason === "not_logged_in" && (
              <Link href="/login" onClick={onClose} className="w-full">
                <Button className="w-full rounded-full bg-lovely text-creamey hover:bg-lovely/90 font-bold">
                  {isAr ? "تسجيل الدخول" : "Sign In"}
                </Button>
              </Link>
            )}

            {hasGehaz && (
              <Link
                href="/package/GehazBestiePlanner"
                onClick={onClose}
                className="w-full"
              >
                <Button
                  variant={reason === "not_logged_in" ? "outline" : "default"}
                  className={`w-full rounded-full font-bold ${
                    reason === "not_logged_in"
                      ? "border-lovely text-lovely bg-creamey hover:bg-lovely/10"
                      : "bg-lovely text-creamey hover:bg-lovely/90"
                  }`}
                >
                  {isAr
                    ? "استكشفي رحلة الجهاز الكاملة"
                    : "Explore Full Gehaz Experience"}
                </Button>
              </Link>
            )}

            {hasWedding && (
              <Link
                href="/package/WeddingBestiePlanner"
                onClick={onClose}
                className="w-full"
              >
                <Button
                  variant={
                    reason === "not_logged_in" || hasGehaz ? "outline" : "default"
                  }
                  className={`w-full rounded-full font-bold ${
                    reason === "not_logged_in" || hasGehaz
                      ? "border-lovely text-lovely bg-creamey hover:bg-lovely/10"
                      : "bg-lovely text-creamey hover:bg-lovely/90"
                  }`}
                >
                  {isAr
                    ? "استكشفي رحلة الفرح الكاملة"
                    : "Explore Full Wedding Experience"}
                </Button>
              </Link>
            )}

            <button
              type="button"
              onClick={onClose}
              className="mt-1 text-xs font-semibold text-lovely/70 hover:text-lovely underline cursor-pointer"
            >
              {isAr ? "إغلاق" : "Close"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
