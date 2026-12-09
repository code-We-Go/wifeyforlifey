// Client- and server-safe helper for accountFeatures access evaluation.
// Do NOT import mongoose models here so this file stays safe for Client Components.

export interface AccountFeatureConfig {
  featureKey: string;
  label?: string;
  accessType: "free" | "subscription";
  requiredPackages: string[];
  enabled?: boolean;
  order?: number;
}

const MINI_PACKAGE_IDS = new Set([
  "68bf6ae9c4d5c1af12cdcd37", // PACKAGE_IDS.MINI
  "6a2d9aec3def6ce76dc7babc", // PACKAGE_IDS.MINI_WEDDING
]);

const FULL_WEDDING_PACKAGE_ID = "6965e63c6df4503dda02c12b";

/**
 * Normalizes an array of accountFeatures documents from /api/account-features into a keyed map.
 */
export function parseAccountFeatures(
  features: any[] | null | undefined
): Record<string, AccountFeatureConfig> {
  const map: Record<string, AccountFeatureConfig> = {};
  if (!Array.isArray(features)) return map;

  for (const f of features) {
    if (!f?.featureKey) continue;
    map[String(f.featureKey)] = {
      featureKey: String(f.featureKey),
      label: f.label,
      accessType: f.accessType === "free" ? "free" : "subscription",
      requiredPackages: Array.isArray(f.requiredPackages)
        ? f.requiredPackages
            .map((p: any) => String(p?._id || p || ""))
            .filter(Boolean)
        : [],
      enabled: f.enabled,
      order: f.order,
    };
  }
  return map;
}

/**
 * Collects all active (non-expired) package IDs held by a user across NextAuth session,
 * weddingPlanningBestie, and an optional fetched subscription document.
 */
export function getUserActivePackageIds(
  user: any,
  subscriptionDoc?: any
): string[] {
  const now = Date.now();
  const activeIds = new Set<string>();

  const addIfActive = (
    rawPkgId: any,
    expiryDate: any,
    subscribedFlag?: boolean
  ) => {
    if (subscribedFlag === false) return;
    const pkgId =
      typeof rawPkgId === "object" && rawPkgId !== null
        ? String(rawPkgId._id || rawPkgId.id || "")
        : String(rawPkgId || "");
    if (!pkgId) return;

    const isMini = MINI_PACKAGE_IDS.has(pkgId);
    if (!isMini && expiryDate) {
      const expiryMs = new Date(expiryDate).getTime();
      if (!isNaN(expiryMs) && expiryMs <= now) return;
    }
    activeIds.add(pkgId);
  };

  if (user) {
    if (user.isSubscribed && user.subscription?.packageId) {
      addIfActive(
        user.subscription.packageId,
        user.subscriptionExpiryDate,
        true
      );
    }

    if (user.weddingPlanningBestie?.isSubscribed) {
      addIfActive(
        FULL_WEDDING_PACKAGE_ID,
        user.weddingPlanningBestie.expiryDate,
        true
      );
    }

    if (Array.isArray(user.subscriptions)) {
      for (const sub of user.subscriptions) {
        addIfActive(
          sub?.packageID ?? sub?.packageId,
          sub?.expiryDate ?? user.subscriptionExpiryDate,
          sub?.subscribed
        );
      }
    }
  }

  if (subscriptionDoc?.subscribed) {
    addIfActive(
      subscriptionDoc.packageID ?? subscriptionDoc.packageId,
      subscriptionDoc.expiryDate,
      true
    );
  }

  return Array.from(activeIds);
}

/**
 * Evaluates whether a user has access to an account feature according to its
 * dashboard config (`accessType` + `requiredPackages`).
 */
export function hasAccountFeatureAccess(
  config: AccountFeatureConfig | undefined,
  user: any,
  subscriptionDoc?: any
): boolean {
  if (config?.accessType === "free") {
    return true;
  }

  const activePackageIds = getUserActivePackageIds(user, subscriptionDoc);

  if (config && config.requiredPackages.length > 0) {
    return config.requiredPackages.some((reqId) =>
      activePackageIds.includes(reqId)
    );
  }

  // Fallback when no specific requiredPackages are configured: any active subscription
  return (
    activePackageIds.length > 0 ||
    Boolean(user?.isSubscribed) ||
    Boolean(user?.weddingPlanningBestie?.isSubscribed)
  );
}
