// Single source of truth for package IDs (safe to import in both server and client components)
export const PACKAGE_IDS = {
  FULL_EXPERIENCE: "687396821b4da119eb1c13fe",
  MINI: "68bf6ae9c4d5c1af12cdcd37",
  MINI_WEDDING: "6a2d9aec3def6ce76dc7babc",
  WEDDING_PLANNING_BESTIE: "6965e63c6df4503dda02c12b",
} as const;

// Single source of truth for whether a package purchase is a pre-order
// (safe to import in both server and client components)
export function isPackagePreOrder(params: {
  packageId?: string | null;
  edition?: "ar" | "en" | string | null;
  isOutlet?: boolean;
  process?: string | null;
}): boolean {
  const { packageId, edition, isOutlet, process } = params;
  // Outlet copies are in-stock & ready to ship
  if (isOutlet) return false;
  // Upgrades & renewals are digital-only
  if (process === "upgrade" || process === "renew") return false;
  // Only Gehaz Bestie Planners (Full & Mini) have pre-orders
  if (
    packageId !== PACKAGE_IDS.FULL_EXPERIENCE &&
    packageId !== PACKAGE_IDS.MINI
  ) {
    return false;
  }
  // Currently English Edition is on pre-order (Arabic Edition is in-stock)
  return edition !== "ar";
}
