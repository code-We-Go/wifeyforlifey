// Client- and server-safe helper for Partner Session subscriber-only eligibility.
// Do NOT import mongoose models here so this file stays safe for Client Components.

export type AllowedSubscriptionPlan = "full_gehaz" | "full_wedding";

export const FULL_PLAN_PACKAGE_IDS: Record<AllowedSubscriptionPlan, string> = {
  full_gehaz: "687396821b4da119eb1c13fe", // PACKAGE_IDS.FULL_EXPERIENCE
  full_wedding: "6965e63c6df4503dda02c12b", // PACKAGE_IDS.WEDDING_PLANNING_BESTIE
};

export interface UserSubscriptionLike {
  packageID?: any;
  packageId?: any;
  subscribed?: boolean;
  expiryDate?: string | Date | null;
}

export interface SessionAccessConfig {
  subscribersOnly?: boolean;
  allowedSubscriptionPlans?: AllowedSubscriptionPlan[] | string[];
}

export interface SessionAccessResult {
  canBook: boolean;
  reason?: "not_logged_in" | "subscription_required";
  requiredPlans: AllowedSubscriptionPlan[];
  activeFullPlans: AllowedSubscriptionPlan[];
}

/**
 * Extracts all active (non-expired) Full Gehaz / Full Wedding plans held by a user.
 * Supports NextAuth session user objects, mobileAuth user objects, and raw DB subscription arrays.
 */
export function getActiveFullPlans(
  userOrSubscriptions:
    | {
        isSubscribed?: boolean;
        subscription?: { packageId?: any; packageID?: any; expiryDate?: any } | null;
        subscriptionExpiryDate?: string | Date | null;
        subscriptions?: UserSubscriptionLike[];
      }
    | UserSubscriptionLike[]
    | null
    | undefined
): AllowedSubscriptionPlan[] {
  if (!userOrSubscriptions) return [];

  const now = Date.now();
  const activePlans = new Set<AllowedSubscriptionPlan>();

  const checkEntry = (
    rawPkgId: any,
    rawExpiry: any,
    subscribedFlag?: boolean
  ) => {
    if (subscribedFlag === false) return;
    if (!rawPkgId) return;

    const pkgId =
      typeof rawPkgId === "object" && rawPkgId !== null
        ? String(rawPkgId._id || rawPkgId.id || "")
        : String(rawPkgId);

    if (!pkgId) return;

    if (!rawExpiry) return;
    const expiryMs = new Date(rawExpiry).getTime();
    if (isNaN(expiryMs) || expiryMs <= now) return;

    if (pkgId === FULL_PLAN_PACKAGE_IDS.full_gehaz) {
      activePlans.add("full_gehaz");
    } else if (pkgId === FULL_PLAN_PACKAGE_IDS.full_wedding) {
      activePlans.add("full_wedding");
    }
  };

  if (Array.isArray(userOrSubscriptions)) {
    for (const sub of userOrSubscriptions) {
      checkEntry(sub.packageID ?? sub.packageId, sub.expiryDate, sub.subscribed);
    }
    return Array.from(activePlans);
  }

  // Single primary subscription field (NextAuth / mobileAuth)
  if (userOrSubscriptions.subscription) {
    checkEntry(
      userOrSubscriptions.subscription.packageId ??
        userOrSubscriptions.subscription.packageID,
      userOrSubscriptions.subscription.expiryDate ??
        userOrSubscriptions.subscriptionExpiryDate,
      userOrSubscriptions.isSubscribed
    );
  }

  // Full subscriptions array (multi-subscription support)
  if (Array.isArray(userOrSubscriptions.subscriptions)) {
    for (const sub of userOrSubscriptions.subscriptions) {
      checkEntry(
        sub.packageID ?? sub.packageId,
        sub.expiryDate ?? userOrSubscriptions.subscriptionExpiryDate,
        sub.subscribed
      );
    }
  }

  return Array.from(activePlans);
}

/**
 * Normalizes a session's required plans. When `subscribersOnly` is true and no plans
 * are explicitly saved, defaults to allowing both Full Gehaz and Full Wedding.
 */
export function getRequiredPlans(
  session?: SessionAccessConfig | null
): AllowedSubscriptionPlan[] {
  if (!session?.subscribersOnly) return [];
  const raw = Array.isArray(session.allowedSubscriptionPlans)
    ? session.allowedSubscriptionPlans
    : [];
  const valid = raw.filter(
    (p): p is AllowedSubscriptionPlan =>
      p === "full_gehaz" || p === "full_wedding"
  );
  return valid.length > 0 ? valid : ["full_gehaz", "full_wedding"];
}

/**
 * Evaluates whether a user is allowed to book a given partner session.
 */
export function checkPartnerSessionAccess(
  session: SessionAccessConfig | null | undefined,
  opts: {
    isAuthenticated: boolean;
    user?: any;
    dbSubscriptions?: UserSubscriptionLike[];
  }
): SessionAccessResult {
  const requiredPlans = getRequiredPlans(session);

  if (!session?.subscribersOnly) {
    return {
      canBook: true,
      requiredPlans: [],
      activeFullPlans: [],
    };
  }

  if (!opts.isAuthenticated) {
    return {
      canBook: false,
      reason: "not_logged_in",
      requiredPlans,
      activeFullPlans: [],
    };
  }

  const activeFullPlans = opts.dbSubscriptions
    ? getActiveFullPlans(opts.dbSubscriptions)
    : getActiveFullPlans(opts.user);

  const hasMatch = requiredPlans.some((plan) => activeFullPlans.includes(plan));

  if (!hasMatch) {
    return {
      canBook: false,
      reason: "subscription_required",
      requiredPlans,
      activeFullPlans,
    };
  }

  return {
    canBook: true,
    requiredPlans,
    activeFullPlans,
  };
}

/**
 * Returns a localized badge label for a subscriber-only session card.
 */
export function getSubscribersOnlyBadgeText(
  session: SessionAccessConfig | null | undefined,
  isArabic: boolean
): string | null {
  if (!session?.subscribersOnly) return null;
  const plans = getRequiredPlans(session);
  const hasGehaz = plans.includes("full_gehaz");
  const hasWedding = plans.includes("full_wedding");

  if (hasGehaz && hasWedding) {
    return isArabic ? "حصري للباقة الكاملة" : "Full Subscribers Only";
  }
  if (hasGehaz) {
    return isArabic ? "لمشتركات رحلة الجهاز الكاملة" : "Full Gehaz Only";
  }
  if (hasWedding) {
    return isArabic ? "لمشتركات رحلة الفرح الكاملة" : "Full Wedding Only";
  }
  return isArabic ? "للمشتركات فقط" : "Subscribers Only";
}

/**
 * Returns a human-readable localized description of which subscription is required.
 */
export function getRequiredPlansLabel(
  requiredPlans: AllowedSubscriptionPlan[],
  isArabic: boolean
): string {
  const hasGehaz = requiredPlans.includes("full_gehaz");
  const hasWedding = requiredPlans.includes("full_wedding");

  if (hasGehaz && hasWedding) {
    return isArabic
      ? "رحلة الجهاز الكاملة مع وايفي أو فرحك مع وايفي الكاملة"
      : "The Full Wifey Experience (Gehaz) or Full Wedding Experience";
  }
  if (hasGehaz) {
    return isArabic
      ? "رحلة الجهاز الكاملة مع وايفي"
      : "The Full Wifey Experience (Full Gehaz)";
  }
  if (hasWedding) {
    return isArabic
      ? "فرحك مع وايفي الكاملة"
      : "Full Wedding Experience";
  }
  return isArabic ? "الباقة الكاملة" : "a Full Subscription";
}
