"use client";

import { useState, useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import axios from "axios";
import { useSession } from "next-auth/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronRight, ChevronLeft, ExternalLink, Package, ArrowUpDown, ChevronUp, ChevronDown, X, Images, Lock } from "lucide-react";
import { thirdFont } from "@/fonts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const WEDDING_EXPERIENCE_PACKAGE_ID = "6965e63c6df4503dda02c12b";
const WEDDING_BESTIE_SLUG = "WeddingBestiePlanner";

const WEDDING_CATEGORY_TRANSLATIONS: Record<string, string> = {
  "decorations": "ديكورات الفرح",
  "catering": "الكاترينج والضيافة",
  "bride crew": "فريق العروسة",
  "groom crew": "فريق العريس",
  "food": "الأكل",
  "entertainment": "فقرات الفرح",
  "wedding memories": "ذكريات الفرح",
  "venues": "أماكن الفرح",
  "transportation": "عربيات التنقل",
  "wedding dress": "فستان فرحك",
};

const WEDDING_SUBCATEGORY_TRANSLATIONS: Record<string, string> = {
  "photographer": "مصور فوتوغرافي",
  "photographers": "مصورين فوتوغرافي",
  "photography": "تصوير فوتوغرافي",
  "videographer": "مصور فيديو",
  "videographers": "مصوري فيديو",
  "videography": "تصوير فيديو",
  "makeup artist": "ميك أب آرتيست",
  "makeup artists": "ميك أب آرتيست",
  "hair stylist": "مصفف شعر",
  "hair stylists": "مصففي شعر",
  "wedding planner": "منظم أفراح",
  "wedding planners": "منظمي أفراح",
  "dj": "دي جي",
  "zaffa": "زفة",
  "band": "فرقة موسيقية",
  "open air": "أماكن مفتوحة (أوبن إير)",
  "open air venues": "أماكن مفتوحة (أوبن إير)",
  "indoor venues": "قاعات مغلقة",
  "ballrooms": "قاعات أفراح",
  "invitations": "كروت دعوة",
  "bouquets": "بوكيهات ورد",
  "flowers": "زهور وتنسيق",
  "wedding cake": "تورتة الفرح",
  "catering": "بوفيه وكاترينج",
  "limousine": "ليموزين وتوصيل",
  "rings": "دبل ومجوهرات",
  "suits": "بدل عريس",
};

interface WeddingBestieTabProps {
  isFree?: boolean;
  requiredPackages?: string[];
}

const WeddingBestieTab = ({
  isFree = false,
  requiredPackages = [],
}: WeddingBestieTabProps) => {
  const t = useTranslations("accountPage");
  const { data: session } = useSession();
  const router = useRouter();
  const locale = useLocale();

  const getCategoryName = (cat: any) => {
    if (!cat) return "";
    if (locale === "ar") {
      const lower = (cat.originalName || cat.categoryName || cat.name || "").toLowerCase().trim();
      return (
        WEDDING_CATEGORY_TRANSLATIONS[lower] ||
        cat.translations?.ar?.categoryName ||
        cat.name ||
        cat.categoryName ||
        ""
      );
    }
    return cat.originalName || cat.categoryName || cat.name;
  };

  const getSubcategoryName = (sub: any) => {
    if (!sub) return "";
    if (locale === "ar") {
      const lower = (sub.originalName || sub.subCategoryName || sub.name || "").toLowerCase().trim();
      return (
        sub.translations?.ar?.subCategoryName ||
        sub.translations?.ar?.name ||
        WEDDING_SUBCATEGORY_TRANSLATIONS[lower] ||
        sub.name ||
        sub.subCategoryName ||
        ""
      );
    }
    return sub.originalName || sub.subCategoryName || sub.name || "";
  };
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<any | null>(null);
  const [subcategories, setSubcategories] = useState<any[]>([]);
  const [loadingSubcategories, setLoadingSubcategories] = useState(false);
  const [selectedSubcategory, setSelectedSubcategory] = useState<any | null>(null);
  const [vendors, setVendors] = useState<any[]>([]);
  const [totalAllVendors, setTotalAllVendors] = useState<number | null>(null);
  const [loadingVendors, setLoadingVendors] = useState(false);
  const [hasSubscription, setHasSubscription] = useState<boolean | null>(null);
  const [checkingSubscription, setCheckingSubscription] = useState(false);
  const [minPrice, setMinPrice] = useState<number>(0);
  const [maxPrice, setMaxPrice] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc" | null>(null);

  // Vendor Details Modal state
  const [selectedVendorDetails, setSelectedVendorDetails] = useState<any | null>(null);

  // Lightbox Modal state
  const [lightboxData, setLightboxData] = useState<{
    images: string[];
    currentIndex: number;
    vendorName: string;
  } | null>(null);

  const formatPriceRange = (vendor: any) => {
    if (!vendor) return t("notAvailable");
    const egp = locale === "ar" ? "جنيه" : "EGP";
    const notAvailable = t("notAvailable");

    const fromNum = vendor.fromPrice != null && vendor.fromPrice !== "" ? Number(vendor.fromPrice) : null;
    const toNum = vendor.toPrice != null && vendor.toPrice !== "" ? Number(vendor.toPrice) : null;

    const hasFrom = fromNum != null && !isNaN(fromNum) && fromNum > 0;
    const hasTo = toNum != null && !isNaN(toNum) && toNum > 0;

    if (hasFrom && hasTo) {
      if (fromNum === toNum) {
        return `${fromNum} ${egp}`;
      }
      return locale === "ar"
        ? `من ${fromNum} إلى ${toNum} ${egp}`
        : `From ${fromNum} To ${toNum} ${egp}`;
    }

    if (hasFrom) {
      return locale === "ar"
        ? `من ${fromNum} ${egp}`
        : `From ${fromNum} ${egp}`;
    }

    if (hasTo) {
      return `${toNum} ${egp}`;
    }

    return notAvailable;
  };

  const renderVendorLinks = (vendor: any) => {
    const linkList = Array.isArray(vendor.link)
      ? vendor.link.filter(Boolean)
      : vendor.link
        ? [vendor.link]
        : [];

    if (linkList.length === 0) return null;

    const getLinkLabel = (url: string, index: number, total: number) => {
      const lower = url.toLowerCase();
      if (lower.includes("instagram.com")) return "Instagram";
      if (lower.includes("facebook.com")) return "Facebook";
      if (lower.includes("tiktok.com")) return "TikTok";
      if (lower.includes("youtube.com")) return "YouTube";
      if (lower.includes("pinterest.com")) return "Pinterest";
      if (total === 1) return "Portfolio";
      return `Link ${index + 1}`;
    };

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {linkList.map((href: string, idx: number) => {
          const label = getLinkLabel(href, idx, linkList.length);
          const isInstagram = label === "Instagram" || href.toLowerCase().includes("instagram.com");

          if (!hasSubscription && isInstagram) {
            return (
              <span
                key={idx}
                title="Locked for subscribers only"
                className="inline-flex items-center text-[11px] md:text-xs font-bold text-lovely/50 gap-1 bg-pinkey/40 px-3 py-1 rounded-full whitespace-nowrap border border-lovely/15 cursor-not-allowed select-none"
              >
                <Lock className="h-3 w-3 text-lovely/60" />
                <span>Instagram</span>
              </span>
            );
          }

          return (
            <Link
              key={idx}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center text-[11px] md:text-xs font-bold text-lovely hover:underline gap-1 bg-lovely/10 px-3 py-1 rounded-full transition-all hover:bg-lovely/20 whitespace-nowrap"
            >
              {label}
              <ExternalLink className="h-3 w-3" />
            </Link>
          );
        })}
      </div>
    );
  };

  const openLightbox = (vendor: any, startIdx: number = 0) => {
    const allImgs: string[] = [];
    if (typeof vendor.coverImage === "string" && vendor.coverImage.trim()) {
      allImgs.push(vendor.coverImage.trim());
    }
    if (Array.isArray(vendor.images)) {
      vendor.images.forEach((img: string) => {
        if (typeof img === "string" && img.trim() && !allImgs.includes(img.trim())) {
          allImgs.push(img.trim());
        }
      });
    }
    if (typeof vendor.image === "string" && vendor.image.trim() && !allImgs.includes(vendor.image.trim())) {
      allImgs.push(vendor.image.trim());
    }

    if (allImgs.length > 0) {
      const validIndex = startIdx >= 0 && startIdx < allImgs.length ? startIdx : 0;
      setLightboxData({
        images: allImgs,
        currentIndex: validIndex,
        vendorName: vendor.name,
      });
    }
  };

  const handleNextImage = () => {
    if (!lightboxData) return;
    setLightboxData((prev) =>
      prev
        ? {
          ...prev,
          currentIndex: (prev.currentIndex + 1) % prev.images.length,
        }
        : null
    );
  };

  const handlePrevImage = () => {
    if (!lightboxData) return;
    setLightboxData((prev) =>
      prev
        ? {
          ...prev,
          currentIndex:
            (prev.currentIndex - 1 + prev.images.length) % prev.images.length,
        }
        : null
    );
  };

  const requiredPackagesKey = requiredPackages.join(",");

  useEffect(() => {
    fetchCategories();
  }, [locale]);

  useEffect(() => {
    if (isFree) {
      setHasSubscription(true);
    } else if (session?.user?.email) {
      checkSubscription();
    } else {
      setHasSubscription(false);
    }
  }, [session?.user?.email, isFree, requiredPackagesKey]);

  const fetchCategories = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`/api/categories?type=wedding-planning&locale=${locale}`);
      setCategories(res.data || []);
    } catch (error) {
      console.error("Error fetching categories:", error);
    } finally {
      setLoading(false);
    }
  };

  const checkSubscription = async () => {
    if (isFree) {
      setHasSubscription(true);
      return true;
    }
    if (!session?.user?.email) return false;

    const allowedPackages =
      requiredPackages.length > 0
        ? requiredPackages
        : [WEDDING_EXPERIENCE_PACKAGE_ID];

    // Sub-subscription users (groom/bridesmaids) inherit parent access
    if (session.user.subSubscription && session.user.isSubscribed) {
      setHasSubscription(true);
      return true;
    }

    setCheckingSubscription(true);
    try {
      const trackEmail = session.user.subSubscription?.parentEmail || session.user.email;
      const res = await axios.get(`/api/subscriptions/track?email=${encodeURIComponent(trackEmail)}&all=true`);
      const subscriptions = Array.isArray(res.data) ? res.data : [res.data];

      const isValid = subscriptions.some((sub: any) => {
        const pkgId = String(sub.packageID?._id || sub.packageID || "");
        const isCorrectPackage = allowedPackages.includes(pkgId);
        const isMini =
          pkgId === "68bf6ae9c4d5c1af12cdcd37" ||
          pkgId === "6a2d9aec3def6ce76dc7babc";
        const isNotExpired =
          isMini || !sub.expiryDate || new Date(sub.expiryDate) > new Date();
        return isCorrectPackage && isNotExpired && sub.subscribed;
      });

      setHasSubscription(isValid);
      return isValid;
    } catch (error) {
      console.error("Error checking subscription:", error);
      setHasSubscription(false);
      return false;
    } finally {
      setCheckingSubscription(false);
    }
  };

  const handleCategoryClick = (category: any) => {
    setSelectedCategory(category);
    const subs = category.subcategories || [];
    setSubcategories(subs);
    setSelectedSubcategory(null);
    // Fetch all vendors for all subcategories in this category
    fetchAllVendorsForCategory(subs);
  };

  const fetchAllVendorsForCategory = async (subs: any[]) => {
    if (!subs.length) {
      setVendors([]);
      return;
    }
    try {
      setLoadingVendors(true);
      const ids = subs.map((s: any) => s._id).join(",");
      let url = `/api/wedding-planning-vendors?subCategoryIDs=${ids}`;
      if (minPrice) url += `&minPrice=${minPrice}`;
      if (maxPrice) url += `&maxPrice=${maxPrice}`;
      if (sortOrder) url += `&sortBy=price&sortOrder=${sortOrder}`;
      const res = await axios.get(url);
      setVendors(res.data.data || []);
      if (typeof res.data.totalAllVendors === "number") {
        setTotalAllVendors(res.data.totalAllVendors);
      }
    } catch (error) {
      console.error("Error fetching vendors:", error);
    } finally {
      setLoadingVendors(false);
    }
  };

  const handleSubcategoryClick = async (subcategory: any) => {
    setSelectedSubcategory(subcategory);
    fetchVendors(subcategory._id);
  };

  const handleShowAll = () => {
    setSelectedSubcategory(null);
    fetchAllVendorsForCategory(subcategories);
  };

  const fetchVendors = async (subCategoryID: string) => {
    try {
      setLoadingVendors(true);
      let url = `/api/wedding-planning-vendors?subCategoryID=${subCategoryID}`;
      if (minPrice) url += `&minPrice=${minPrice}`;
      if (maxPrice) url += `&maxPrice=${maxPrice}`;
      if (sortOrder) url += `&sortBy=price&sortOrder=${sortOrder}`;
      const res = await axios.get(url);
      setVendors(res.data.data || []);
      if (typeof res.data.totalAllVendors === "number") {
        setTotalAllVendors(res.data.totalAllVendors);
      }
    } catch (error) {
      console.error("Error fetching vendors:", error);
    } finally {
      setLoadingVendors(false);
    }
  };

  const handleApplyFilters = () => {
    if (selectedSubcategory) {
      fetchVendors(selectedSubcategory._id);
    } else if (selectedCategory) {
      fetchAllVendorsForCategory(subcategories);
    }
  };

  useEffect(() => {
    if (selectedSubcategory || selectedCategory) {
      handleApplyFilters();
    }
  }, [sortOrder]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-48 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {hasSubscription === false && (
        <div className="bg-pinkey/50 border-2 border-lovely/30 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3 text-center sm:text-left">

            <div>
              <h4 className={`text-lg font-bold text-lovely ${thirdFont.className}`}>
                Unlock Full Wedding Planning Bestie Details
              </h4>
              <p className="text-xs text-lovely/80">
                Subscribe to the Wedding Experience package to unlock vendor prices, complete package details, and notes.
              </p>
            </div>
          </div>
          <Link href={`/package/${WEDDING_BESTIE_SLUG}`} className="flex-shrink-0 w-full sm:w-auto">
            <Button className="bg-lovely text-creamey hover:bg-lovely/90 rounded-full font-bold px-6 shadow-md w-full sm:w-auto text-xs uppercase tracking-wider">
              Subscribe Now
            </Button>
          </Link>
        </div>
      )}

      {!selectedCategory ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((category) => (
            <Card
              key={category._id}
              className="cursor-pointer overflow-hidden border-none shadow-lg hover:scale-[1.02] transition-transform duration-300"
              onClick={() => handleCategoryClick(category)}
            >
              <div className="relative h-40 w-full">
                <Image
                  src="/patterns/patternPinkey.png"
                  alt={getCategoryName(category)}
                  fill
                  className="object-cover blur-[2px]"
                />
                <div className="absolute inset-0 bg-black/10 flex items-center justify-center p-4 text-center">
                  <h3 className={`text-3xl leading-relaxed lg:text-4xl tracking-wide font-bold text-creamey drop-shadow-md ${thirdFont.className}`}>
                    {getCategoryName(category)}
                  </h3>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-lovely mb-4">
            <button
              onClick={() => setSelectedCategory(null)}
              className="text-sm font-medium hover:underline"
            >
              {t("weddingPlanningBestie")}
            </button>
            <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            <span className="text-sm font-bold">{getCategoryName(selectedCategory)}</span>
          </div>
          <div className="bg-pinkey/30 border border-lovely/15 rounded-xl p-4 text-[11px] md:text-xs text-lovely/80 leading-relaxed">
            <span className="font-bold text-lovely mr-1 rtl:mr-0 rtl:ml-1">{t("vendorDisclaimerNote")}</span>
            {t("vendorDisclaimerText")}
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              variant={!selectedSubcategory ? "default" : "outline"}
              className={!selectedSubcategory ? "bg-lovely text-creamey" : "border-lovely hover:bg-pinkey hover:text-lovely text-lovely"}
              onClick={handleShowAll}
            >
              {t("all")}
            </Button>
            {subcategories.map((sub) => (
              <Button
                key={sub._id}
                variant={selectedSubcategory?._id === sub._id ? "default" : "outline"}
                className={selectedSubcategory?._id === sub._id ? "bg-lovely text-creamey" : "border-lovely bg-creamey hover:bg-pinkey hover:text-lovely text-lovely"}
                onClick={() => handleSubcategoryClick(sub)}
              >
                {getSubcategoryName(sub)}
              </Button>
            ))}
          </div>

          <div className="bg-pinkey/50 p-4 rounded-xl border border-lovely/20 flex flex-wrap items-end gap-4">
            <div className="space-y-1 flex-1 min-w-[200px]">
              <label className="text-xs font-bold text-lovely">{t("searchVendorName")}</label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("searchVendorPlaceholder")}
                className="w-full placeholder:text-pinkey p-2 rounded-lg border border-lovely/30 bg-creamey text-lovely focus:outline-none focus:ring-2 focus:ring-lovely/50"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-lovely">{t("minPrice")}</label>
              <input
                type="number"
                value={minPrice || ""}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMinPrice(val);
                }}
                placeholder={t("priceFrom")}
                className="w-32 placeholder:text-pinkey p-2 rounded-lg border border-lovely/30 bg-creamey text-lovely focus:outline-none focus:ring-2 focus:ring-lovely/50"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-lovely">{t("maxPrice")}</label>
              <input
                type="number"
                value={maxPrice || ""}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMaxPrice(val);
                }}
                placeholder={t("priceTo")}
                className="w-32 placeholder:text-pinkey p-2 rounded-lg border border-lovely/30 bg-creamey text-lovely focus:outline-none focus:ring-2 focus:ring-lovely/50"
              />
            </div>
            <Button
              onClick={handleApplyFilters}
              className="bg-lovely text-creamey hover:bg-lovely/80"
            >
              {t("applyFilters")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : sortOrder === "desc" ? null : "asc")}
              className="border-lovely/30 bg-creamey text-lovely hover:bg-pinkey flex items-center gap-1.5 text-xs font-semibold h-10 px-3"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>
                {sortOrder === "asc"
                  ? t("priceSortLowToHigh")
                  : sortOrder === "desc"
                    ? t("priceSortHighToLow")
                    : t("priceSortDefault")}
              </span>
            </Button>
            {(searchQuery || minPrice > 0 || maxPrice > 0 || sortOrder !== null) && (
              <Button
                variant="ghost"
                onClick={() => {
                  setSearchQuery("");
                  setMinPrice(0);
                  setMaxPrice(0);
                  setSortOrder(null);
                  if (selectedSubcategory) {
                    fetchVendors(selectedSubcategory._id);
                  } else if (selectedCategory) {
                    fetchAllVendorsForCategory(subcategories);
                  }
                }}
                className="text-lovely/70 hover:text-lovely"
              >
                {t("clear")}
              </Button>
            )}
          </div>

          {(() => {
            const filteredVendors = vendors.filter((v) =>
              searchQuery.trim()
                ? v.name?.toLowerCase().includes(searchQuery.toLowerCase().trim())
                : true
            );

            return (
              <div className="mt-8">
                <h3 className={`text-xl md:text-2xl tracking-wide font-bold text-lovely uppercase mb-6 ${thirdFont.className}`}>
                  {selectedSubcategory
                    ? (locale === "ar" ? `مزودي خدمة ${getSubcategoryName(selectedSubcategory)}` : `${getSubcategoryName(selectedSubcategory)} Vendors`)
                    : (locale === "ar" ? `كل مزودي خدمة ${getCategoryName(selectedCategory)}` : `All ${getCategoryName(selectedCategory)} Vendors`)}
                  {filteredVendors.length !== vendors.length && (
                    <span className="text-sm font-normal text-lovely/70 ml-2 rtl:ml-0 rtl:mr-2">
                      {locale === "ar" ? `(تم عرض ${filteredVendors.length} من ${vendors.length})` : `(${filteredVendors.length} of ${vendors.length} shown)`}
                    </span>
                  )}
                </h3>

                {loadingVendors ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div key={i} className="bg-pinkey/20 border border-lovely/10 rounded-2xl p-4 flex flex-col justify-between gap-4">
                        <div className="flex items-center gap-4 w-full">
                          <Skeleton className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl flex-shrink-0" />
                          <div className="space-y-2 flex-1 w-full min-w-0">
                            <Skeleton className="h-6 w-3/4" />
                            <Skeleton className="h-4 w-1/2" />
                            <Skeleton className="h-4 w-2/3" />
                          </div>
                        </div>
                        <Skeleton className="h-9 w-full rounded-full" />
                      </div>
                    ))}
                  </div>
                ) : filteredVendors.length > 0 ? (
                  (() => {
                    const hasFullAccess = Boolean(hasSubscription);
                    const FREE_PREVIEW_COUNT = 3;
                    const visibleVendors = hasFullAccess
                      ? filteredVendors
                      : filteredVendors.slice(0, FREE_PREVIEW_COUNT);
                    const lockedCount = hasFullAccess
                      ? 0
                      : Math.max(0, filteredVendors.length - FREE_PREVIEW_COUNT);
                    const blurredPreviewVendors = hasFullAccess
                      ? []
                      : filteredVendors.slice(
                        FREE_PREVIEW_COUNT,
                        FREE_PREVIEW_COUNT + 3
                      );

                    const subscribeHref =
                      requiredPackages.length === 1 &&
                        requiredPackages[0] === "687396821b4da119eb1c13fe"
                        ? "/package/GehazBestiePlanner"
                        : `/package/${WEDDING_BESTIE_SLUG}`;

                    const renderVendorCard = (vendor: any, isPreviewBlur = false) => {
                      const coverImg =
                        (typeof vendor.coverImage === "string" && vendor.coverImage.trim()) ||
                        (Array.isArray(vendor.images) && vendor.images.find((img: any) => typeof img === "string" && img.trim())) ||
                        (typeof vendor.image === "string" && vendor.image.trim()) ||
                        null;

                      return (
                        <div
                          key={vendor._id}
                          className="bg-pinkey/20 border border-lovely/15 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm hover:shadow-md hover:border-lovely/30 transition-all duration-200"
                        >
                          {/* Info Section */}
                          <div className="flex items-center gap-4 flex-1 min-w-0">
                            {/* Cover / Logo Image */}
                            <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex-shrink-0 rounded-2xl overflow-hidden border border-lovely/20 bg-pinkey/30 flex items-center justify-center">
                              {coverImg ? (
                                <Image
                                  src={coverImg}
                                  alt={vendor.name || "Vendor"}
                                  fill
                                  className="object-cover"
                                />
                              ) : (
                                <span className="text-lovely/40 text-[10px] sm:text-xs font-medium text-center px-1">
                                  {t("noCover")}
                                </span>
                              )}
                            </div>

                            {/* Content */}
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <h4 className="text-base sm:text-lg font-bold text-lovely truncate" title={vendor.name}>
                                {vendor.name}
                              </h4>

                              <div className="text-xs sm:text-sm text-lovely/90 font-medium">
                                <span className="font-bold text-lovely">{t("priceRange")}: </span>
                                {hasSubscription || !isPreviewBlur ? (
                                  formatPriceRange(vendor)
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-bold text-lovely bg-pinkey/60 px-2 py-0.5 rounded-md text-xs">
                                    •••••• <Lock className="w-3 h-3 opacity-70" />
                                  </span>
                                )}
                              </div>

                              {renderVendorLinks(vendor)}
                            </div>
                          </div>

                          {/* Action Section */}
                          <div className="flex items-center justify-end w-full pt-2 border-t border-lovely/10">
                            <Button
                              type="button"
                              disabled={isPreviewBlur}
                              onClick={() => !isPreviewBlur && setSelectedVendorDetails(vendor)}
                              className="bg-lovely text-creamey hover:bg-lovely/80 rounded-full px-5 py-2 text-xs font-bold shadow-sm transition-all w-full sm:w-auto"
                            >
                              {t("seeMore")}
                            </Button>
                          </div>
                        </div>
                      );
                    };

                    return (
                      <div className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {visibleVendors.map((vendor) => renderVendorCard(vendor, false))}
                        </div>

                        {!hasFullAccess && lockedCount > 0 && (
                          <div className="relative overflow-hidden rounded-2xl border-2 border-lovely/30 bg-creamey/60 p-4 min-h-[260px] lg:min-h-[360px]">
                            {/* Blurred preview cards behind the overlay */}
                            {blurredPreviewVendors.length > 0 && (
                              <div
                                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 blur-sm opacity-50 pointer-events-none select-none"
                                aria-hidden="true"
                              >
                                {blurredPreviewVendors.map((vendor) =>
                                  renderVendorCard(vendor, true)
                                )}
                              </div>
                            )}

                            {/* Unlock CTA Overlay */}
                            <div className="absolute inset-0 z-10 flex items-center justify-center bg-creamey/75 backdrop-blur-[2px] p-4">
                              <div className="max-w-md w-full rounded-2xl border-2 border-lovely bg-creamey p-6 text-center shadow-xl space-y-3">
                                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-lovely/15 text-lovely">
                                  <Lock className="h-6 w-6" />
                                </div>
                                <h3 className={`${thirdFont.className} text-xl font-bold text-lovely`}>
                                  {locale === "ar"
                                    ? `افتحي +${lockedCount} مزود خدمة تاني في ${getCategoryName(selectedCategory)}`
                                    : `Unlock ${lockedCount} More in ${getCategoryName(selectedCategory)}`}
                                </h3>
                                {totalAllVendors && totalAllVendors > filteredVendors.length && (
                                  <div className="inline-flex items-center gap-1.5 rounded-full bg-pinkey/60 border border-lovely/20 px-3 py-1 text-xs font-bold text-lovely">
                                    {locale === "ar"
                                      ? ` إجمالي ${totalAllVendors} مزود خدمة في ${categories.length} أقسام مختلفة`
                                      : ` ${totalAllVendors} total wedding vendors across ${categories.length} categories`}
                                  </div>
                                )}
                                <p className="text-sm text-lovely/85 leading-relaxed">
                                  {locale === "ar"
                                    ? "اشتركي في الباقة الكاملة عشان تشوفي كل مزودي خدمات الفرح، الأسعار الكاملة، تفاصيل الباقات واللينكات المباشرة."
                                    : "Subscribe to unlock the complete directory of vetted wedding vendors, full pricing, package details, and direct links."}
                                </p>
                                <Link href={subscribeHref} className="inline-block pt-1">
                                  <Button className="rounded-full bg-lovely text-creamey hover:bg-lovely/90 px-6 py-2.5 font-bold shadow-md">
                                    {locale === "ar"
                                      ? "اشتركي الآن وافتحي الكل 💕"
                                      : "Subscribe to Unlock All 💕"}
                                  </Button>
                                </Link>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <div className="text-center py-12 bg-creamey rounded-xl border border-lovely/10">
                    <p className="text-lovely/60">{t("noVendorsFound")}</p>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* ─── Vendor Details Modal ("See More") ────────────────────────────────────── */}
      {selectedVendorDetails && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="relative bg-creamey border-2 border-lovely/30 rounded-2xl max-w-2xl w-full p-5 md:p-7 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in duration-200">

            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-lovely/15 pb-4">
              <div className="space-y-1">
                <h3 className={`text-2xl font-bold text-lovely ${thirdFont.className}`}>
                  {selectedVendorDetails.name}
                </h3>
                <div className="text-xs md:text-sm text-lovely/80 font-medium">
                  <span className="font-bold text-lovely">{t("priceRange")}: </span>
                  {formatPriceRange(selectedVendorDetails)}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSelectedVendorDetails(null)}
                className="text-lovely hover:bg-lovely/10 rounded-full"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* External Links */}
            {renderVendorLinks(selectedVendorDetails) && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-lovely uppercase tracking-wider">Links</h4>
                {renderVendorLinks(selectedVendorDetails)}
              </div>
            )}

            {/* Images Section */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-lovely uppercase tracking-wider flex items-center gap-1.5">
                <Images className="w-4 h-4" /> Images
              </h4>
              {(() => {
                const allImgs: string[] = [];
                if (typeof selectedVendorDetails.coverImage === "string" && selectedVendorDetails.coverImage.trim()) {
                  allImgs.push(selectedVendorDetails.coverImage.trim());
                }
                if (Array.isArray(selectedVendorDetails.images)) {
                  selectedVendorDetails.images.forEach((img: string) => {
                    if (typeof img === "string" && img.trim() && !allImgs.includes(img.trim())) {
                      allImgs.push(img.trim());
                    }
                  });
                }
                if (typeof selectedVendorDetails.image === "string" && selectedVendorDetails.image.trim() && !allImgs.includes(selectedVendorDetails.image.trim())) {
                  allImgs.push(selectedVendorDetails.image.trim());
                }

                if (allImgs.length === 0) {
                  return (
                    <div className="p-4 bg-pinkey/20 rounded-xl text-center text-xs text-lovely/60">
                      No images available for this vendor.
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {allImgs.map((img, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => openLightbox(selectedVendorDetails, idx)}
                        className="relative aspect-square rounded-xl overflow-hidden border border-lovely/20 group hover:ring-2 hover:ring-lovely focus:outline-none transition-all cursor-pointer"
                        title="Click to expand image"
                      >
                        <Image
                          src={img}
                          alt={`${selectedVendorDetails.name} ${idx + 1}`}
                          fill
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Package Section */}
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold text-lovely uppercase tracking-wider flex items-center gap-1.5">
                <Package className="w-4 h-4" /> Package Details
              </h4>
              {hasSubscription ? (
                <div className="bg-pinkey/30 border border-lovely/15 rounded-xl p-4 text-xs md:text-sm text-lovely/90 whitespace-pre-line leading-relaxed min-h-[60px]">
                  {selectedVendorDetails.package || "No package details provided."}
                </div>
              ) : (
                <div className="relative bg-pinkey/30 border border-lovely/20 rounded-xl p-5 text-center overflow-hidden flex flex-col items-center justify-center gap-3">
                  <div className="flex items-center gap-2 text-lovely font-bold text-sm">
                    <Lock className="w-4 h-4" /> Package Details Locked
                  </div>
                  <p className="text-xs text-lovely/80 max-w-md">
                    Subscribe to the Wedding Planning Bestie to unlock complete vendor package details, pricing, and inclusions.
                  </p>
                  <Link href={`/package/${WEDDING_BESTIE_SLUG}`}>
                    <Button size="sm" className="bg-lovely text-creamey hover:bg-lovely/80 rounded-full font-bold text-xs px-5 shadow-sm">
                      Subscribe to Unlock
                    </Button>
                  </Link>
                </div>
              )}
            </div>

            {/* Notes Section */}
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold text-lovely uppercase tracking-wider flex items-center gap-1.5">
                Notes
              </h4>
              {hasSubscription ? (
                <div className="bg-pinkey/20 border border-lovely/15 rounded-xl p-4 text-xs md:text-sm text-lovely/80 italic leading-relaxed min-h-[50px]">
                  {selectedVendorDetails.notes || "No notes available."}
                </div>
              ) : (
                <div className="bg-pinkey/20 border border-lovely/15 rounded-xl p-4 text-xs text-lovely/70 italic flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Lock className="w-3.5 h-3.5 text-lovely" /> Notes are exclusive to subscribers
                  </span>
                  <Link href={`/package/${WEDDING_BESTIE_SLUG}`}>
                    <span className="text-lovely underline font-bold cursor-pointer hover:opacity-80">
                      Unlock Notes
                    </span>
                  </Link>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="pt-2 flex justify-end">
              <Button
                onClick={() => setSelectedVendorDetails(null)}
                className="bg-lovely text-creamey hover:bg-lovely/80 rounded-full px-6 text-xs font-bold"
              >
                Close
              </Button>
            </div>

          </div>
        </div>
      )}

      {/* ─── Image Lightbox Popup Modal ────────────────────────────────────── */}
      {lightboxData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative bg-creamey border-2 border-lovely/30 rounded-2xl max-w-3xl w-full p-4 md:p-6 shadow-2xl flex flex-col items-center gap-4 overflow-hidden animate-in fade-in zoom-in duration-200">

            {/* Header */}
            <div className="w-full flex items-center justify-between border-b border-lovely/10 pb-3">
              <div>
                <h3 className={`text-xl font-bold text-lovely ${thirdFont.className}`}>
                  {lightboxData.vendorName}
                </h3>
                <p className="text-xs text-lovely/70 font-medium">
                  Image {lightboxData.currentIndex + 1} of {lightboxData.images.length}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setLightboxData(null)}
                className="text-lovely hover:bg-lovely/10 rounded-full"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* Main Image Display */}
            <div className="relative w-full aspect-video sm:aspect-[16/10] max-h-[60vh] rounded-xl overflow-hidden bg-black/5 border border-lovely/20 flex items-center justify-center">
              <Image
                src={lightboxData.images[lightboxData.currentIndex]}
                alt={`${lightboxData.vendorName} Image ${lightboxData.currentIndex + 1}`}
                fill
                className="object-contain"
              />

              {/* Previous Button */}
              {lightboxData.images.length > 1 && (
                <button
                  type="button"
                  onClick={handlePrevImage}
                  className="absolute left-2 top-1/2 -translate-y-1/2 bg-creamey/90 text-lovely p-2 rounded-full shadow-lg border border-pinkey hover:bg-lovely hover:text-creamey transition-all"
                  title="Previous Image"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              {/* Next Button */}
              {lightboxData.images.length > 1 && (
                <button
                  type="button"
                  onClick={handleNextImage}
                  className="absolute right-2 top-1/2 -translate-y-1/2 bg-creamey/90 text-lovely p-2 rounded-full shadow-lg border border-pinkey hover:bg-lovely hover:text-creamey transition-all"
                  title="Next Image"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Thumbnails Bar */}
            {lightboxData.images.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto max-w-full py-1">
                {lightboxData.images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setLightboxData((prev) => (prev ? { ...prev, currentIndex: idx } : null))
                    }
                    className={`relative w-12 h-12 rounded-md overflow-hidden border-2 transition-all flex-shrink-0 ${idx === lightboxData.currentIndex
                      ? "border-lovely scale-105 shadow-md"
                      : "border-pinkey/50 opacity-60 hover:opacity-100"
                      }`}
                  >
                    <Image src={img} alt="Thumb" fill className="object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default WeddingBestieTab;
