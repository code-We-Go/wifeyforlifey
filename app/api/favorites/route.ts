import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/app/lib/mobileAuth";
import { connectToDatabase } from "@/utils/mongodb";
import FavoritesModel from "@/app/modals/favoritesModel";
import UserModel from "@/app/modals/userModel";
import { ConnectDB } from "@/app/config/db";
import subscriptionsModel from "@/app/modals/subscriptionsModel";
import accountFeatureModel from "@/app/modals/accountFeatureModel";
import SubSubscriptionModel from "@/app/modals/subSubscriptionModel";

// GET /api/favorites - Get all favorites for the current user
export async function GET(req: NextRequest) {
  await ConnectDB();
  // Connect to database
  try {
    // Check authentication
    const {
      isAuthenticated,
      user: authUser,
      authType,
    } = await authenticateRequest(req);

    if (!isAuthenticated || !authUser) {
      console.warn("[favorites] Unauthenticated request");
      return NextResponse.json(
        { error: "You must be logged in to view favorites" },
        { status: 401 }
      );
    }

    console.log(`[favorites] Auth OK — email: ${authUser.email}, authType: ${authType}`);

    console.log("register" + subscriptionsModel);

    let user = authUser;

    const url = new URL(req.url);
    const allowPreview = url.searchParams.get("preview") === "true";

    const favConfig = await accountFeatureModel.findOne({ featureKey: "favorites" });
    const isFree = favConfig?.accessType === "free";
    const requiredPkgIds: string[] = Array.isArray(favConfig?.requiredPackages)
      ? favConfig.requiredPackages.map((p: any) => String(p?._id || p || "")).filter(Boolean)
      : [];

    let isPreviewMode = false;

    if (!isFree) {
      if (!user) {
        console.warn(`[favorites] User not found in DB for email: ${authUser.email}`);
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }

      const normalizedEmail = String(user.email || "").toLowerCase().trim();
      const activeSubQuery: any = {
        $or: [
          { email: normalizedEmail },
          { giftRecipientEmail: normalizedEmail },
        ],
        subscribed: true,
        $and: [
          {
            $or: [
              { expiryDate: { $gt: new Date() } },
              { expiryDate: { $exists: false } },
              { expiryDate: null },
              {
                packageID: {
                  $in: [
                    "68bf6ae9c4d5c1af12cdcd37",
                    "6a2d9aec3def6ce76dc7babc",
                  ],
                },
              },
            ],
          },
        ],
      };
      if (requiredPkgIds.length > 0) {
        activeSubQuery.packageID = { $in: requiredPkgIds };
      }

      let hasActiveSubscription = false;

      // Check session/token flags first ONLY when no specific requiredPackages are configured
      if (requiredPkgIds.length === 0) {
        hasActiveSubscription = Boolean(
          user.isSubscribed ||
            (user.weddingPlanningBestie && user.weddingPlanningBestie.isSubscribed)
        );
      }

      if (!hasActiveSubscription) {
        // Check database directly for an active matching subscription
        const activeSub = await subscriptionsModel.findOne(activeSubQuery);

        if (activeSub) {
          hasActiveSubscription = true;
        } else {
          // Check for sub-subscription
          const subSub = await SubSubscriptionModel.findOne({
            inviteeEmail: user.email,
            status: "accepted",
          }).populate("parentSubscription");

          if (subSub && subSub.parentSubscription?.subscribed) {
            const parentExpiry = subSub.parentSubscription.expiryDate;
            const isParentActive =
              !parentExpiry || new Date(parentExpiry).getTime() > Date.now();
            const parentPkgId = String(
              subSub.parentSubscription.packageID?._id ||
                subSub.parentSubscription.packageID ||
                ""
            );
            const matchesPkg =
              requiredPkgIds.length === 0 || requiredPkgIds.includes(parentPkgId);
            if (isParentActive && matchesPkg) {
              hasActiveSubscription = true;
            }
          }
        }
      }

      if (!hasActiveSubscription) {
        if (!allowPreview) {
          console.warn(`[favorites] Subscription expired or missing for: ${authUser.email}`);
          return NextResponse.json(
            { error: "You need a subscription to access favorites" },
            { status: 403 }
          );
        }
        isPreviewMode = true;
      }
    }

    // Get query parameters for filtering
    const minPrice = url.searchParams.get("minPrice");
    const maxPrice = url.searchParams.get("maxPrice");
    const category = url.searchParams.get("category");
    const subCategory = url.searchParams.get("subCategory");

    // Build query
    const query: any = {};

    // Add price filter if provided
    if (minPrice || maxPrice) {
      query.$or = [];

      // Case 1: maxPrice is 0 or not set, so price is the actual price
      const priceQuery: any = {};
      if (minPrice) priceQuery.$gte = Number(minPrice);
      if (maxPrice) priceQuery.$lte = Number(maxPrice);

      if (Object.keys(priceQuery).length > 0) {
        // For items where maxPrice is 0 or not set
        query.$or.push({
          $and: [
            { price: priceQuery },
            { $or: [{ maxPrice: 0 }, { maxPrice: { $exists: false } }] },
          ],
        });

        // For items with a price range (where maxPrice > 0)
        query.$or.push({
          $and: [
            { price: { $gte: minPrice ? Number(minPrice) : 0 } },
            {
              maxPrice: {
                $gt: 0,
                $lte: maxPrice ? Number(maxPrice) : Number.MAX_SAFE_INTEGER,
              },
            },
          ],
        });
      }
    }

    // Add category filter if provided
    if (category && category !== "All") {
      query.category = category;
    }

    // Add subCategory filter if provided
    if (subCategory && subCategory !== "All") {
      query.subCategory = subCategory;
    }

    console.log(`[favorites] DB query: ${JSON.stringify(query)}`);

    // Fetch favorites (limit to 6 items when in preview mode for non-subscribers)
    if (isPreviewMode) {
      const [favorites, totalCount] = await Promise.all([
        FavoritesModel.find(query).sort({ createdAt: -1 }).limit(6),
        FavoritesModel.countDocuments(query),
      ]);
      return NextResponse.json({
        favorites,
        totalCount,
        isPreview: true,
      });
    }

    const favorites = await FavoritesModel.find(query).sort({ createdAt: -1 });

    console.log(`[favorites] Found ${favorites.length} favorite(s) for: ${authUser.email}`);

    if (favorites.length === 0) {
      // Extra diagnostic: count ALL documents in the collection ignoring the query
      const totalInCollection = await FavoritesModel.countDocuments({});
      console.warn(`[favorites] 0 results returned — total docs in collection: ${totalInCollection}, query used: ${JSON.stringify(query)}`);
    }

    return NextResponse.json({ favorites, totalCount: favorites.length, isPreview: false });
  } catch (error) {
    console.error("[favorites] Unexpected error:", error);
    return NextResponse.json(
      { error: "Failed to fetch favorites" },
      { status: 500 }
    );
  }
}
