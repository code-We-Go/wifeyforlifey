"use client";

import React, { useState, useEffect } from "react";
import FavoriteCard from "./FavoriteCard";
import FavoriteCardSkeleton from "./FavoriteCardSkeleton";
import { thirdFont } from "@/fonts";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Lock } from "lucide-react";
import { Link } from "@/i18n/routing";
import { useLocale, useTranslations } from "next-intl";

interface IFavorite {
  _id: string;
  title: string;
  image: string;
  link: string;
  clickCount: number;
  category: string;
  subCategory: string;
  brand: string;
  price?: number;
  maxPrice?: number;
  createdAt: Date;
  updatedAt: Date;
}

interface FavoritesGridProps {
  isSubscribed?: boolean;
}

export default function FavoritesGrid({
  isSubscribed = true,
}: FavoritesGridProps) {
  const t = useTranslations("accountPage");
  const locale = useLocale();
  const [favorites, setFavorites] = useState<IFavorite[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [isServerPreview, setIsServerPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [subCategories, setSubCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>("All");
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 1000000]);
  const [maxPriceValue, setMaxPriceValue] = useState<number>(100000);

  // Fetch favorites data from API
  useEffect(() => {
    const fetchFavorites = async () => {
      setLoading(true);
      setApiError(null);
      try {
        const response = await fetch("/api/favorites?preview=true");
        const data = await response.json();

        if (!response.ok || data.error) {
          setApiError(data.error ?? "Failed to fetch favorites");
          setFavorites([]);
          return;
        }

        if (data.favorites) {
          setFavorites(data.favorites);
          setTotalCount(
            typeof data.totalCount === "number"
              ? data.totalCount
              : data.favorites.length
          );
          setIsServerPreview(Boolean(data.isPreview));

          // Find the maximum price for the slider
          const pricesArray = data.favorites
            .map((fav: IFavorite) => {
              const price = fav.maxPrice && fav.maxPrice > 0 ? fav.maxPrice : fav.price;
              return price && price > 0 ? price : null;
            })
            .filter((price: number | null): price is number => price !== null);

          const maxPrice = pricesArray.length > 0 ? Math.max(...pricesArray) : 1000000;
          setMaxPriceValue(maxPrice);
          setPriceRange([0, maxPrice]);
        } else {
          console.error("No favorites data found");
          setFavorites([]);
        }
      } catch (error) {
        console.error("Error fetching favorites:", error);
        setApiError("Something went wrong. Please try again later.");
        setFavorites([]);
      } finally {
        setLoading(false);
      }
    };

    fetchFavorites();
  }, []);

  // Extract categories and subcategories when favorites data changes
  useEffect(() => {
    if (favorites.length > 0) {
      // Extract unique categories and subcategories
      const uniqueCategories = Array.from(
        new Set(favorites.map((favorite) => favorite.category))
      ).filter(Boolean);

      const uniqueSubCategories = Array.from(
        new Set(favorites.map((favorite) => favorite.subCategory))
      ).filter(Boolean);

      setCategories(["All", ...uniqueCategories]);
      setSubCategories(["All", ...uniqueSubCategories]);
    }
  }, [favorites]);

  // Update max price when category or subcategory changes
  useEffect(() => {
    if (favorites.length > 0) {
      // Filter favorites by category and subcategory (without price filter)
      const categoryFilteredFavorites = favorites.filter((favorite) => {
        const categoryMatch =
          selectedCategory === "All" || favorite.category === selectedCategory;
        const subCategoryMatch =
          selectedSubCategory === "All" ||
          favorite.subCategory === selectedSubCategory;
        return categoryMatch && subCategoryMatch;
      });

      // Calculate max price from filtered items
      const pricesArray = categoryFilteredFavorites
        .map((fav: IFavorite) => {
          const price = fav.maxPrice && fav.maxPrice > 0 ? fav.maxPrice : fav.price;
          return price && price > 0 ? price : null;
        })
        .filter((price: number | null): price is number => price !== null);

      const maxPrice = pricesArray.length > 0 ? Math.max(...pricesArray) : 1000000;
      setMaxPriceValue(maxPrice);
      setPriceRange([0, maxPrice]);
    }
  }, [favorites, selectedCategory, selectedSubCategory]);

  // Filter favorites based on selected category, subcategory, and price range
  const filteredFavorites = favorites.filter((favorite) => {
    const categoryMatch =
      selectedCategory === "All" || favorite.category === selectedCategory;
    const subCategoryMatch =
      selectedSubCategory === "All" ||
      favorite.subCategory === selectedSubCategory;

    // If the slider covers the full range, skip price filtering entirely
    const isFullPriceRange =
      priceRange[0] === 0 && priceRange[1] >= maxPriceValue;
    if (isFullPriceRange) {
      return categoryMatch && subCategoryMatch;
    }

    // Price filtering logic
    const hasPrice = (favorite.price ?? 0) > 0;
    const hasMaxPrice = (favorite.maxPrice ?? 0) > 0;

    // Items without any price information are always shown
    if (!hasPrice && !hasMaxPrice) {
      return categoryMatch && subCategoryMatch;
    }

    // Use price as both min and max when maxPrice is 0 or missing
    const minPrice = hasPrice ? favorite.price! : 0;
    const maxPrice = hasMaxPrice ? favorite.maxPrice! : minPrice;

    const priceMatch =
      (minPrice >= priceRange[0] && minPrice <= priceRange[1]) ||
      (maxPrice >= priceRange[0] && maxPrice <= priceRange[1]) ||
      (minPrice <= priceRange[0] && maxPrice >= priceRange[1]);

    return categoryMatch && subCategoryMatch && priceMatch;
  });

  // Handle category change
  const handleCategoryChange = (category: string) => {
    setSelectedCategory(category);
    // Always reset subcategory when category changes
    setSelectedSubCategory("All");
  };

  // Handle price range change
  const handlePriceRangeChange = (values: number[]) => {
    setPriceRange([values[0], values[1]]);
  };

  return (
    <div className="container mx-auto py-8">
      <h2
        className={`${thirdFont.className} tracking-normal text-4xl font-semibold text-lovely mb-8`}
      >
        {t("wifeyFavorites")}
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
                className={`px-4 py-2 rounded-full text-sm ${selectedCategory === category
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
                    favorites.some(
                      (p) =>
                        p.category === selectedCategory &&
                        p.subCategory === subCat
                    )
                )
                .map((subCategory) => (
                  <button
                    key={subCategory}
                    onClick={() => setSelectedSubCategory(subCategory)}
                    className={`px-4 py-2 rounded-full text-sm ${selectedSubCategory === subCategory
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

        {/* Price Range Filter */}
        <div className="w-full space-y-2">
          <h3 className="text-lovely font-medium">{t("priceRange")}</h3>
          <div className="px-4">
            <Slider
              defaultValue={[0, maxPriceValue]}
              max={maxPriceValue}
              step={1}
              value={[priceRange[0], priceRange[1]]}
              onValueChange={handlePriceRangeChange}
              className="my-6"
            />
            <div className="flex justify-between text-sm text-lovely">
              <span>{priceRange[0]} {t("currency")}</span>
              <span>{priceRange[1]} {t("currency")}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Favorites Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(8)].map((_, index) => (
            <FavoriteCardSkeleton key={index} />
          ))}
        </div>
      ) : (
        <>
          {apiError ? (
            <div className="text-center py-12">
              <p className="text-red-500 text-lg">{apiError}</p>
            </div>
          ) : filteredFavorites?.length === 0 ? (
            <div className="text-center py-12">
              {favorites.length === 0 ? (
                // Truly no favorites exist in the database at all
                <p className="text-lovely text-lg">
                  {t("noFavoritesYet")}
                </p>
              ) : (
                // Favorites exist but current filters are hiding all of them
                <>
                  <p className="text-lovely text-lg">
                    {t("noFavoritesMatch")}
                  </p>
                  <button
                    onClick={() => {
                      setSelectedCategory("All");
                      setSelectedSubCategory("All");
                      setPriceRange([0, maxPriceValue]);
                    }}
                    className="mt-4 px-6 py-2 rounded-full text-sm bg-lovely text-creamey hover:opacity-80 transition-opacity"
                  >
                    {t("resetFilters")}
                  </button>
                </>
              )}
            </div>
          ) : (
            (() => {
              const hasFullAccess = isSubscribed && !isServerPreview;
              const FREE_PREVIEW_COUNT = 3;
              const visibleFavorites = hasFullAccess
                ? filteredFavorites
                : filteredFavorites.slice(0, FREE_PREVIEW_COUNT);
              const totalAvailable =
                !hasFullAccess && totalCount !== null
                  ? Math.max(totalCount, filteredFavorites.length)
                  : filteredFavorites.length;
              const lockedCount = hasFullAccess
                ? 0
                : Math.max(0, totalAvailable - FREE_PREVIEW_COUNT);
              const blurredPreviewFavorites = hasFullAccess
                ? []
                : filteredFavorites.slice(
                    FREE_PREVIEW_COUNT,
                    FREE_PREVIEW_COUNT + 3
                  );

              return (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {visibleFavorites?.map((favorite) => (
                      <FavoriteCard key={favorite._id} favorite={favorite} />
                    ))}
                  </div>

                  {!hasFullAccess && lockedCount > 0 && (
                    <div className="relative overflow-hidden rounded-2xl border-2 border-lovely/30 bg-creamey/60 p-4 min-h-[260px]">
                      {/* Blurred preview cards behind the overlay */}
                      {blurredPreviewFavorites.length > 0 && (
                        <div
                          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 blur-sm opacity-50 pointer-events-none select-none"
                          aria-hidden="true"
                        >
                          {blurredPreviewFavorites.map((favorite) => (
                            <FavoriteCard
                              key={favorite._id}
                              favorite={favorite}
                            />
                          ))}
                        </div>
                      )}

                      {/* Unlock CTA Overlay */}
                      <div className="absolute inset-0 z-10 flex items-center justify-center bg-creamey/75 backdrop-blur-[2px] p-4">
                        <div className="max-w-md w-full rounded-2xl border-2 border-lovely bg-creamey p-6 text-center shadow-xl space-y-3">
                          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-lovely/15 text-lovely">
                            <Lock className="h-6 w-6" />
                          </div>
                          <h3
                            className={`${thirdFont.className} text-xl font-bold text-lovely`}
                          >
                            {locale === "ar"
                              ? `افتحي +${lockedCount} منتج تاني من مفضلات وايفي`
                              : `Unlock ${lockedCount} More Wifey Favorites`}
                          </h3>
                          <p className="text-sm text-lovely/85 leading-relaxed">
                            {locale === "ar"
                              ? "اشتركي في الباقة الكاملة عشان تشوفي كل اختياراتنا المفضلة للجهاز والفرح بالأسعار واللينكات المباشرة."
                              : "Subscribe to the Full Wifey Experience to unlock our complete curated list of favorite bridal finds with prices and direct links."}
                          </p>
                          <Link
                            href="/package/GehazBestiePlanner"
                            className="inline-block pt-1"
                          >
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
          )}
        </>
      )}
    </div>
  );
}
