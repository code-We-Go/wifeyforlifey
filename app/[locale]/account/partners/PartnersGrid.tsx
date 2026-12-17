"use client";

import React, { useState, useEffect, useMemo } from "react";
import PartnerCard from "./PartnerCard";
import PartnerCardSkeleton from "./PartnerCardSkeleton";
import { thirdFont } from "@/fonts";
import { useSession } from "next-auth/react";
import { useRouter } from "@/i18n/routing";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Lock, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Partner {
  _id?: string;
  category: string;
  subCategory: string;
  brand: string;
  offer: string;
  discount: string;
  code: string;
  link: string;
  bookingMethod: string;
}

interface PartnersGridProps {
  isFree?: boolean;
  requiredPackages?: string[];
}

export default function PartnersGrid({
  isFree,
  requiredPackages = [],
}: PartnersGridProps) {
  const t = useTranslations("accountPage");
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<string[]>([]);
  const [subCategories, setSubCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>("All");
  
  const { data: session, status: sessionStatus } = useSession();
  const router = useRouter();
  const [userSubs, setUserSubs] = useState<any[]>([]);
  const [allPackages, setAllPackages] = useState<any[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(true);
  const [lockedPartnerPackages, setLockedPartnerPackages] = useState<any[]>([]);
  const [isLockModalOpen, setIsLockModalOpen] = useState(false);

  // Helper to extract string ID from potential $oid object or string
  const extractId = (id: any): string => {
    if (!id) return "";
    if (typeof id === "string") return id;
    if (typeof id === "object" && id.$oid) return id.$oid;
    return String(id);
  };

  // Fetch partners data from API
  useEffect(() => {
    const fetchPartners = async () => {
      setLoading(true);
      try {
        const response = await fetch('/api/partners');
        const data = await response.json();
        
        if (data.partners) {
          setPartners(data.partners);
        } else {
          console.error('No partners data found');
          setPartners([]);
        }
      } catch (error) {
        console.error('Error fetching partners:', error);
        setPartners([]);
      } finally {
        setLoading(false);
      }
    };

    fetchPartners();
  }, []);

  useEffect(() => {
    const fetchSubsAndPackages = async () => {
      if (sessionStatus !== "authenticated" || !session?.user?.email) {
        setLoadingSubs(false);
        return;
      }

      try {
        setLoadingSubs(true);
        // Fetch subscriptions
        const trackEmail = session.user.subSubscription?.parentEmail || session.user.email;
        const subRes = await fetch(
          `/api/subscriptions/track?email=${encodeURIComponent(
            trackEmail
          )}&all=true`
        );
        if (subRes.ok) {
          const subs = await subRes.json();
          setUserSubs(Array.isArray(subs) ? subs : [subs]);
        }

        // Fetch all active packages
        const pkgRes = await fetch("/api/packages?all=true&active=true");
        if (pkgRes.ok) {
          const pkgs = await pkgRes.json();
          setAllPackages(pkgs.data || []);
        }
      } catch (error) {
        console.error("Failed to fetch subs/packages", error);
      } finally {
        setLoadingSubs(false);
      }
    };

    fetchSubsAndPackages();
  }, [session?.user?.email, sessionStatus]);

  const checkAccess = (partnerId: string) => {
    if (isFree) return true;
    if (!partnerId) return true;
    if (sessionStatus !== "authenticated") return false;

    const now = Date.now();
    for (const sub of userSubs) {
      if (!sub || !sub.subscribed) continue;

      const subPkgId = String(sub.packageID?._id || sub.packageID || "");
      const isMini =
        subPkgId === "68bf6ae9c4d5c1af12cdcd37" ||
        subPkgId === "6a2d9aec3def6ce76dc7babc";
      const isExpired =
        !isMini &&
        sub.expiryDate &&
        new Date(sub.expiryDate).getTime() < now;
      if (isExpired) continue;

      // Enforce dashboard accountFeatures requiredPackages when configured
      if (requiredPackages.length > 0 && !requiredPackages.includes(subPkgId)) {
        continue;
      }

      // Check package-level partner access
      const pkg = sub?.packageID; // populated package object
      if (pkg) {
        const pkgPartners = Array.isArray(pkg.packagePartners)
          ? pkg.packagePartners
          : [];
        // If specific partners are selected on this package, only those selected partners are unlocked
        if (pkgPartners.length > 0) {
          if (
            pkgPartners.some(
              (id: any) => String(extractId(id)) === String(partnerId)
            )
          ) {
            return true;
          }
          continue;
        }
        // When no specific subset is selected on the package, allow all if accessAllPartners or authorized via requiredPackages
        if (pkg.accessAllPartners || requiredPackages.length > 0) {
          return true;
        }
      }
    }
    return false;
  };

  const getRequiredPackages = (partnerId: string) => {
    const matchesPartner = (pkg: any) => {
      const pkgPartners = Array.isArray(pkg.packagePartners)
        ? pkg.packagePartners
        : [];
      if (pkgPartners.length > 0) {
        return pkgPartners.some(
          (id: any) => String(extractId(id)) === String(partnerId)
        );
      }
      return Boolean(pkg.accessAllPartners);
    };

    if (requiredPackages.length > 0) {
      const configured = allPackages.filter(
        (pkg) =>
          requiredPackages.includes(String(pkg._id)) && matchesPartner(pkg)
      );
      if (configured.length > 0) return configured;
    }
    return allPackages.filter(matchesPartner);
  };

    const hasMiniPackage = useMemo(() => {
      return userSubs.some(
        (sub) =>
          sub.subscribed &&
          (extractId(sub.packageID?._id || sub.packageID) ===
            "68bf6ae9c4d5c1af12cdcd37" ||
          extractId(sub.packageID?._id || sub.packageID) ===
            "6a2d9aec3def6ce76dc7babc")
      );
    }, [userSubs]);
  const handleLockedPartnerClick = (partnerId: string) => {
    const pkgs = getRequiredPackages(partnerId);
    setLockedPartnerPackages(pkgs);
    setIsLockModalOpen(true);
  };

  // Extract categories and subcategories when partners data changes
  useEffect(() => {
    if (partners.length > 0) {
      // Extract unique categories and subcategories
      const uniqueCategories = Array.from(
        new Set(partners.map((partner) => partner.category))
      ).filter(Boolean);

      const uniqueSubCategories = Array.from(
        new Set(partners.map((partner) => partner.subCategory))
      ).filter(Boolean);

      setCategories(["All", ...uniqueCategories]);
      setSubCategories(["All", ...uniqueSubCategories]);
    }
  }, [partners]);

  // Filter partners based on selected category and subcategory
  const filteredPartners = partners.filter((partner) => {
    const categoryMatch =
      selectedCategory === "All" || partner.category === selectedCategory;
    const subCategoryMatch =
      selectedSubCategory === "All" ||
      partner.subCategory === selectedSubCategory;
    return categoryMatch && subCategoryMatch;
  });

  // Handle category change
  const handleCategoryChange = (category: string) => {
    setSelectedCategory(category);
    // Reset subcategory when category changes
    if (category !== "All") {
      setSelectedSubCategory("All");
    }
  };

  return (
    <div className="container mx-auto py-8">
      <h2
        className={`${thirdFont.className} tracking-normal text-4xl font-semibold text-lovely mb-8`}
      >
        {t("ourPartners")}
      </h2>

      {/* Filters */}
      <div className="mb-8 flex flex-wrap gap-4">
        <div className="space-y-2">
          <h3 className="text-lovely font-medium">{t("categories")}</h3>
          <div className="flex flex-wrap gap-2">
            {categories.map((category) => (
              <button
                key={category}
                onClick={() => handleCategoryChange(category)}
                className={`px-4 py-2 rounded-full text-sm ${
                  selectedCategory === category
                    ? "bg-lovely text-creamey"
                    : "bg-creamey text-lovely border border-lovely"
                }`}
              >
                {category === "All" ? t("all") : category}
              </button>
            ))}
          </div>
        </div>

        {selectedCategory !== "All" && (
          <div className="space-y-2">
            <h3 className="text-lovely font-medium">{t("subCategories")}</h3>
            <div className="flex flex-wrap gap-2">
              {subCategories
                .filter(
                  (subCat) =>
                    subCat === "All" ||
                    partners.some(
                      (p) =>
                        p.category === selectedCategory &&
                        p.subCategory === subCat
                    )
                )
                .map((subCategory) => (
                  <button
                    key={subCategory}
                    onClick={() => setSelectedSubCategory(subCategory)}
                    className={`px-4 py-2 rounded-full text-sm ${
                      selectedSubCategory === subCategory
                        ? "bg-lovely text-creamey"
                        : "bg-creamey text-lovely border border-lovely"
                    }`}
                  >
                    {subCategory === "All" ? t("all") : subCategory}
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Partners Grid */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-6">
          {[...Array(8)].map((_, index) => (
            <PartnerCardSkeleton key={index} />
          ))}
        </div>
      ) : (
        <>
          {filteredPartners.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-lovely text-lg">
                {t("noPartnersFound")}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {filteredPartners.map((partner, index) => {
                const partnerId = extractId(partner._id);
                const isLocked = !checkAccess(partnerId);
                const requiredPkgs = getRequiredPackages(partnerId);
                return (
                  <PartnerCard 
                    key={index} 
                    partner={partner} 
                    isLocked={isFree?false:isLocked}
                    onLockedClick={() => handleLockedPartnerClick(partnerId)}
                    requiredPackages={requiredPkgs}
                  />
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Lock Guidance Modal */}
      <Dialog open={isLockModalOpen} onOpenChange={setIsLockModalOpen}>
        <DialogContent className="max-w-md bg-creamey rounded-3xl p-8 border-none shadow-2xl">
          <div className="flex flex-col items-center text-center">
            <div className="bg-creamey/30 p-4 rounded-full mb-6">
              <Lock size={40} className="text-lovely" />
            </div>
            <DialogTitle className="text-2xl font-bold text-lovely mb-4">
              {t("partnerLocked")}
            </DialogTitle>
            <p className="text-lovely/70 mb-8">
              {t("partnerLockedDesc")}
            </p>

            <div className="w-full space-y-3">
              {lockedPartnerPackages.map((pkg) => (
                <button
                  key={pkg._id}
                  onClick={() => {
                    const pkgId = extractId(pkg._id);
                    const isFullExperience =
                      pkgId === "687396821b4da119eb1c13fe" || pkgId === "6965e63c6df4503dda02c12b";
                    router.push(
                      `/subscription/${pkgId}${
                        isFullExperience && hasMiniPackage ? "?upgrade=true" : ""
                      }`
                    );
                    setIsLockModalOpen(false);
                  }}
                  className="w-full flex items-center hover:bg-pinkey cursor-pointer justify-between p-4 hover:text-lovely bg-pinkey/80  rounded-2xl border border-lovely/60 transition-all group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full overflow-hidden bg-white">
                      {pkg.imgUrl && (
                        <img
                          src={pkg.imgUrl}
                          alt={pkg.name}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <span className="font-semibold text-lovely transition-colors">
                      {pkg.name}
                    </span>
                  </div>
                  <ChevronRight size={20} className="text-lovely/50 rtl:rotate-180" />
                </button>
              ))}
            </div>

            <Button
              variant="ghost"
              onClick={() => setIsLockModalOpen(false)}
              className="mt-6 text-lovely/60 hover:text-lovely"
            >
              {t("maybeLater")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
