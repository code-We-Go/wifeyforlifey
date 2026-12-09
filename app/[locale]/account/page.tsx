"use client";

import {
  UserCircle,
  Heart,
  ShoppingBag,
  Gift,
  BadgeCheck,
  BadgeAlert,
  Package,
  Truck,
  CheckCircle,
  Edit,
  Camera,
  ShoppingCart,
  Trash2,
  Crown,
  Handshake,
  Percent,
  CirclePercent,
  BookHeart,
  Star,
  Sparkles,
  Bell,
  MessageCircle,
  Reply,
  User,
  UserPlus,
} from "lucide-react";
import { useEffect, useState, useContext, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useRouter, Link } from "@/i18n/routing";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import axios from "axios";
import ProfileSkeleton from "@/components/skeletons/ProfileSkeleton";
import { lifeyFont, thirdFont } from "@/fonts";
import { wishListContext } from "@/app/context/wishListContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import CartItemSmall from "@/components/cart/CartItemSmall";
import { useAuth } from "@/hooks/useAuth";
import {
  ILoyaltyTransaction,
  IOrder,
  INotification,
} from "@/app/interfaces/interfaces";
import { useCart } from "@/providers/CartProvider";
import { UploadDropzone } from "@/utils/uploadthing";
import { compressImage } from "@/utils/imageCompression";
import PartnersGrid from "./partners/PartnersGrid";
import FavoritesGrid from "./favorites/FavoritesGrid";
import InspoTab from "./inspo/InspoTab";
import ShoppingBestieTab from "./shopping-bestie/ShoppingBestieTab";
import InvitationsTab from "./invitations/InvitationsTab";
import WeddingBestieTab from "./wedding-bestie/WeddingBestieTab";
import { generateDeviceFingerprint } from "@/utils/fingerprint";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { VideoPlaylist } from "@/app/interfaces/interfaces";

const AccountPage = () => {
  const t = useTranslations("accountPage");
  const locale = useLocale();
  const { data: session, status } = useSession();
  const router = useRouter();
  const { wishList, setWishList } = useContext(wishListContext);
  const searchParams = useSearchParams();
  const defaultTab = searchParams.get("tab") || "partners";

  const [isPartnersFree, setIsPartnersFree] = useState(false);
  const [isFavoritesFree, setIsFavoritesFree] = useState(false);
  const [isInspoFree, setIsInspoFree] = useState(false);
  const [isShoppingBestieFree, setIsShoppingBestieFree] = useState(false);
  const [shoppingBestieRequiredPackages, setShoppingBestieRequiredPackages] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/account-features")
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data) {
          const pConfig = data.data.find((f: any) => f.featureKey === "partners");
          if (pConfig?.accessType === "free") {
            setIsPartnersFree(true);
          }
          const fConfig = data.data.find((f: any) => f.featureKey === "favorites");
          if (fConfig?.accessType === "free") {
            setIsFavoritesFree(true);
          }
          const iConfig = data.data.find((f: any) => f.featureKey === "inspo");
          if (iConfig?.accessType === "free") {
            setIsInspoFree(true);
          }
          const sbConfig = data.data.find((f: any) => f.featureKey === "shopping-bestie");
          if (sbConfig) {
            setIsShoppingBestieFree(sbConfig.accessType === "free");
            setShoppingBestieRequiredPackages(
              Array.isArray(sbConfig.requiredPackages)
                ? sbConfig.requiredPackages.map((p: any) => String(p?._id || p))
                : []
            );
          }
        }
      })
      .catch(console.error);
  }, []);

  const [activeTab, setActiveTab] = useState(defaultTab);

  // Set the default tab in URL on initial load if not already present
  useEffect(() => {
    if (!searchParams.get("tab")) {
      router.push(`/account?tab=${activeTab}`, { scroll: false });
    }
  }, []);
  const [orders, setOrders] = useState<IOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [editingInfo, setEditingInfo] = useState(false);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const { loyaltyPoints, refreshLoyaltyPoints } = useAuth();
  const [userInfo, setUserInfo] = useState({
    name: "",
    firstName: "",
    lastName: "",
    email: "",
    imageUrl: "",
    birthDate: "",
    weddingDate: "",
  });
  const [isDetailsModalOpen, setDetailsModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<IOrder | null>(null);
  const [modalStatus, setModalStatus] = useState<string>("pending");
  const [modalPayment, setModalPayment] = useState<string>("pending");
  const [showUploader, setShowUploader] = useState(false);
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);
  const [playlists, setPlaylists] = useState<VideoPlaylist[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [playlistsError, setPlaylistsError] = useState<string | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    null
  );
  const [savingSelection, setSavingSelection] = useState(false);
  const [subscriptionDoc, setSubscriptionDoc] = useState<any | null>(null);
  const [shouldPromptChoosePlaylist, setShouldPromptChoosePlaylist] =
    useState(false);
  const [invitationsCount, setInvitationsCount] = useState(0);
  const [totalSpotsCount, setTotalSpotsCount] = useState(0);

  // Continue Watching (latest progress record)
  type ContinueItem = {
    playlistId: string;
    videoId: string;
    thumbnailUrl?: string;
    playlistTitle?: string;
    videoTitle?: string;
  } | null;
  const [continueItem, setContinueItem] = useState<ContinueItem>(null);
  const [continueLoading, setContinueLoading] = useState(false);
  const handleRemoveFromWishlist = (
    productId: string,
    variant: any,
    attributes: any
  ) => {
    setWishList((prevList) =>
      prevList.filter(
        (item) =>
          item.productId !== productId ||
          item.variant !== variant ||
          item.attributes !== attributes
      )
    );
    toast({
      title: "Removed from wishlist",
      description: "Item has been removed from your wishlist.",
    });
  };
  const { addItem } = useCart();
  const { toast } = useToast();
  const [loyaltyTransactions, setLoyaltyTransactions] = useState<
    ILoyaltyTransaction[]
  >([]);
  const [loadingLoyalty, setLoadingLoyalty] = useState(false);

  const [notifications, setNotifications] = useState<INotification[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);

  // Helper functions for notifications
  const formatNotificationDate = (dateString: string | Date): string => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) return "Just now";
    if (diffInSeconds < 3600)
      return `${Math.floor(diffInSeconds / 60)} minutes ago`;
    if (diffInSeconds < 86400)
      return `${Math.floor(diffInSeconds / 3600)} hours ago`;
    if (diffInSeconds < 604800)
      return `${Math.floor(diffInSeconds / 86400)} days ago`;

    return date.toLocaleDateString();
  };

  const formatLoyaltyType = (type?: string) => {
    if (!type) return "-";
    const lower = type.toLowerCase();
    if (lower === "earn") {
      return t("loyaltyEarn");
    }
    if (lower === "spend") {
      return t("loyaltySpend");
    }
    return type;
  };

  const formatLoyaltyReason = (reason?: string) => {
    if (!reason) return "-";
    const r = reason.toLowerCase().trim();
    if (r === "first name" || r === "firstname") return t("loyaltyReasonFirstName");
    if (r === "purchase") return t("loyaltyReasonPurchase");
    if (r === "last name" || r === "lastname") return t("loyaltyReasonLastName");
    if (r === "spend") return t("loyaltySpend");
    return reason;
  };

  const getNotificationText = (notification: INotification): string => {
    switch (notification.actionType) {
      case "like":
        return `liked your ${notification.targetType}`;
      case "comment":
        return `commented on your ${notification.targetType}`;
      case "reply":
        return `replied to your comment`;
      default:
        return `interacted with your ${notification.targetType}`;
    }
  };

  const fetchNotifications = async () => {
    if (!session?.user?.id) return;
    setLoadingNotifications(true);
    try {
      const response = await axios.get("/api/notifications");
      setNotifications(response.data.notifications);
      const unreadCount = response.data.notifications.filter(
        (n: INotification) => !n.read
      ).length;
      setUnreadNotificationsCount(unreadCount);
    } catch (error) {
      console.error("Error fetching notifications:", error);
      toast({
        title: "Error",
        description: "Failed to load notifications",
        variant: "destructive",
      });
    } finally {
      setLoadingNotifications(false);
    }
  };

  const markNotificationAsRead = async (notificationId: string) => {
    try {
      await axios.put("/api/notifications", { notificationId });
      // Update local state
      setNotifications((prev) =>
        prev.map((notification) =>
          notification._id === notificationId
            ? { ...notification, read: true }
            : notification
        )
      );
      // Update unread count
      setUnreadNotificationsCount((prev) => Math.max(0, prev - 1));
    } catch (error) {
      console.error("Error marking notification as read:", error);
    }
  };

  const markAllNotificationsAsRead = async () => {
    try {
      await axios.put("/api/notifications", { markAll: true });
      // Update local state
      setNotifications((prev) =>
        prev.map((notification) => ({ ...notification, read: true }))
      );
      // Reset unread count
      setUnreadNotificationsCount(0);
    } catch (error) {
      console.error("Error marking all notifications as read:", error);
    }
  };

  const fetchLoyaltyTransactions = async () => {
    if (!session?.user?.email) return;
    setLoadingLoyalty(true);
    try {
      const response = await axios.post("/api/loyalty/transactions", {
        email: session.user.email,
      });
      console.log("responseAccount" + response.data.transactions.length);
      setLoyaltyTransactions(response.data.transactions || []);
    } catch (error) {
      console.error("Error fetching loyalty transactions:", error);
      toast({
        title: "Error",
        description: "Failed to fetch loyalty transactions",
        variant: "destructive",
      });
    } finally {
      setLoadingLoyalty(false);
    }
  };

  useEffect(() => {
    if (activeTab === "Loyality") {
      fetchLoyaltyTransactions();
    } else if (activeTab === "notifications") {
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, session?.user?.email]);

  const handleMoveToCart = (item: any) => {
    addItem(item);
    handleRemoveFromWishlist(item.productId, item.variant, item.attributes);
    toast({
      title: "Added to cart",
      description: `${item.productName} has been moved to your cart.`,
    });
  };

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/login");
    }
  }, [status, router]);

  useEffect(() => {
    if (session?.user) {
      setIsDataLoading(true);
      Promise.all([
        fetchUserData(),
        fetchUserOrders(),
        fetchNotifications()
      ]).finally(() => {
        setIsDataLoading(false);
      });

      // Check for fingerprint in sessionStorage for Google login tracking
      if (typeof window !== "undefined") {
        const fingerprint = sessionStorage.getItem("deviceFingerprint");
        console.log(
          "Account page - Retrieved fingerprint from sessionStorage:",
          fingerprint
        );

        if (fingerprint) {
          // Clear it after use
          sessionStorage.removeItem("deviceFingerprint");
          console.log("Account page - Cleared fingerprint from sessionStorage");

          // Record login with fingerprint
          if (session.user.id) {
            recordLoginAttempt(
              session.user.id,
              fingerprint,
              session?.user?.firstName || ""
            );
          } else {
            console.error("Cannot record login attempt: User ID is undefined");
          }
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id, session?.user?.email, session?.user?.firstName]);

  useEffect(() => {
    const fetchSubscription = async () => {
      try {
        if (!session?.user?.email) return;
        const res = await axios.get(
          `/api/subscriptions/track?email=${encodeURIComponent(
            session.user.email
          )}`
        );
        const subDoc = res.data || null;
        setSubscriptionDoc(subDoc);

        // Compute total spots allowed
        const slotsConfig = subDoc?.packageID?.subSubscriptionSlots || [];
        const totalSpots = slotsConfig.reduce((acc: number, curr: any) => acc + (curr.maxCount || 0), 0);
        setTotalSpotsCount(totalSpots);

        if (totalSpots > 0) {
          const invRes = await axios.get("/api/sub-subscriptions");
          const activeInvites = (invRes.data.data || []).filter((i: any) => i.status !== "revoked").length;
          setInvitationsCount(activeInvites);
        }
      } catch (e) {
        setSubscriptionDoc(null);
      }
    };
    fetchSubscription();
  }, [session?.user?.email]);

  // Check renewal availability directly from the package (not from the latest subscription doc,
  // which may belong to another package or be an unpaid attempt)
  const [renewablePackages, setRenewablePackages] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const ids: string[] = [];
    const fullExpiry = session?.user?.subscriptionExpiryDate
      ? new Date(session.user.subscriptionExpiryDate as any)
      : null;
    const fullExpired =
      session?.user?.subscription?.packageId === "687396821b4da119eb1c13fe" &&
      (!session?.user?.isSubscribed || (fullExpiry !== null && fullExpiry < new Date()));
    if (fullExpired) ids.push("687396821b4da119eb1c13fe");
    if (session?.user?.weddingPlanningBestie && !session.user.weddingPlanningBestie.isSubscribed) {
      ids.push("6965e63c6df4503dda02c12b");
    }
    if (ids.length === 0) return;

    let cancelled = false;
    Promise.all(
      ids.map(async (id) => {
        try {
          const res = await axios.get(`/api/packages?packageID=${id}`);
          return [id, (res.data?.data?.renewals?.length || 0) > 0] as const;
        } catch {
          return [id, false] as const;
        }
      })
    ).then((entries) => {
      if (!cancelled) setRenewablePackages(Object.fromEntries(entries));
    });
    return () => {
      cancelled = true;
    };
  }, [
    session?.user?.subscription?.packageId,
    session?.user?.isSubscribed,
    session?.user?.subscriptionExpiryDate,
    session?.user?.weddingPlanningBestie?.isSubscribed,
  ]);

  useEffect(() => {
    try {
      if (!session?.user?.isSubscribed && subscriptionDoc) {
        const pkg = String(subscriptionDoc?.packageID || "");
        const isMiniPkg = pkg === "68bf6ae9c4d5c1af12cdcd37" || pkg === "6a2d9aec3def6ce76dc7babc";
        const subscribed = !!subscriptionDoc?.subscribed;
        const createdAt = subscriptionDoc?.createdAt
          ? new Date(subscriptionDoc.createdAt)
          : null;
        const cutoff = new Date("2025-11-15");
        const allowed = Array.isArray(subscriptionDoc?.allowedPlaylists)
          ? subscriptionDoc.allowedPlaylists
          : [];
        const emptyAllowed = allowed.length === 0;
        const cond =
          isMiniPkg &&
          subscribed &&
          createdAt &&
          createdAt > cutoff &&
          emptyAllowed;
        setShouldPromptChoosePlaylist(!!cond);
      } else {
        setShouldPromptChoosePlaylist(false);
      }
    } catch {
      setShouldPromptChoosePlaylist(false);
    }
  }, [session?.user?.isSubscribed, subscriptionDoc]);

  useEffect(() => {
    const fetchPlaylists = async () => {
      setLoadingPlaylists(true);
      setPlaylistsError(null);
      try {
        const pkgId =
          subscriptionDoc?.packageID?._id ||
          subscriptionDoc?.packageID ||
          session?.user?.subscription?.packageId;
        const isMiniPkg = pkgId === "68bf6ae9c4d5c1af12cdcd37" || pkgId === "6a2d9aec3def6ce76dc7babc";
        const url =
          isMiniPkg
            ? `/api/playlists?all=true&packageId=${pkgId}`
            : "/api/playlists?all=true";
        const res = await fetch(url, {
          cache: "no-store",
        });
        const data = await res.json();
        if (res.ok) {
          setPlaylists(data.data || []);
        } else {
          setPlaylistsError(data.error || "Failed to load playlists");
        }
      } catch (e) {
        setPlaylistsError("Failed to load playlists");
      } finally {
        setLoadingPlaylists(false);
      }
    };
    if (isPlaylistModalOpen) fetchPlaylists();
  }, [isPlaylistModalOpen]);

  // Fetch latest progress for subscribed users to power Continue Watching
  useEffect(() => {
    const loadContinueWatching = async () => {
      try {
        setContinueLoading(true);
        const res = await fetch(`/api/playlist-progress`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error("Failed to load progress list");
        }
        const data = await res.json();
        const list = (data?.progressList || []) as any[];
        // Find the most recent entry that has a lastWatchedVideoID or any watched video
        const latest = list.find(
          (p) =>
            (p?.lastWatchedVideoID ||
              (Array.isArray(p?.videosWatched) && p.videosWatched.length > 0)) &&
            p?.playlistID
        );
        if (latest) {
          let videoObj = latest.lastWatchedVideoID;
          const vId = String(videoObj?._id || videoObj || "");

          // If videoObj has no title, look inside playlistID.videos
          if (!videoObj?.title && Array.isArray(latest.playlistID?.videos)) {
            const foundInPlaylist = latest.playlistID.videos.find(
              (v: any) => String(v?._id || v) === vId
            );
            if (foundInPlaylist?.title) {
              videoObj = foundInPlaylist;
            }
          }

          // If still no title, fallback to the latest video from videosWatched
          if (
            !videoObj?.title &&
            Array.isArray(latest.videosWatched) &&
            latest.videosWatched.length > 0
          ) {
            const lastWatched = latest.videosWatched[latest.videosWatched.length - 1];
            if (lastWatched?.title) {
              videoObj = lastWatched;
            }
          }

          let videoTitle =
            (locale === "ar"
              ? videoObj?.translations?.ar?.title || videoObj?.title
              : videoObj?.title ||
                videoObj?.translations?.en?.title ||
                videoObj?.translations?.ar?.title) ||
            videoObj?.title ||
            "";

          const playlistTitle =
            (locale === "ar"
              ? latest.playlistID?.translations?.ar?.title ||
                latest.playlistID?.title
              : latest.playlistID?.title ||
                latest.playlistID?.translations?.en?.title ||
                latest.playlistID?.translations?.ar?.title) ||
            latest.playlistID?.title ||
            "";

          const finalVideoId = String(videoObj?._id || vId || "");
          const finalPlaylistId = String(
            latest.playlistID?._id || latest.playlistID
          );

          // If videoTitle is still missing, attempt fetching video details
          if (!videoTitle && finalVideoId && finalVideoId !== "undefined") {
            try {
              const vRes = await fetch(`/api/videos/${finalVideoId}`);
              if (vRes.ok) {
                const vData = await vRes.json();
                const fetchedVid = vData?.data || vData;
                if (fetchedVid) {
                  videoTitle =
                    (locale === "ar"
                      ? fetchedVid?.translations?.ar?.title || fetchedVid?.title
                      : fetchedVid?.title ||
                        fetchedVid?.translations?.en?.title ||
                        fetchedVid?.translations?.ar?.title) ||
                    fetchedVid?.title ||
                    "";
                }
              }
            } catch (err) {
              console.warn("Could not fetch video fallback", err);
            }
          }

          setContinueItem({
            playlistId: finalPlaylistId,
            videoId: finalVideoId,
            thumbnailUrl:
              videoObj?.thumbnailUrl ||
              latest.lastWatchedVideoID?.thumbnailUrl ||
              latest.playlistID?.thumbnailUrl,
            playlistTitle,
            videoTitle: videoTitle || playlistTitle,
          });
        } else {
          setContinueItem(null);
        }
      } catch (e) {
        console.warn("Continue Watching load failed", e);
        setContinueItem(null);
      } finally {
        setContinueLoading(false);
      }
    };

    // Only attempt after session state is known
    if (status !== "loading") {
      loadContinueWatching();
    }
  }, [status, session?.user?.isSubscribed, locale]);

  // Function to record login attempt with device fingerprint
  const recordLoginAttempt = async (
    userId: string,
    customFingerprint: string,
    firstName: string
  ) => {
    try {
      console.log(
        "Account page - Recording login with fingerprint:",
        customFingerprint
      );

      // Import the generateDeviceFingerprint utility
      const { generateDeviceFingerprint } = await import("@/utils/fingerprint");

      // Get comprehensive device info
      const deviceInfo = generateDeviceFingerprint() || {
        // Fallback if fingerprinting fails
        fingerprint: customFingerprint,
        userAgent: navigator.userAgent,
      };

      // Send to API endpoint
      await axios.post("/api/auth/login-tracking", {
        userId,
        email: session?.user?.email,
        firstName: firstName,
        success: true,
        ...deviceInfo,
        timestamp: new Date(),
      });

      console.log("Account page - Login tracking data sent successfully");
    } catch (error) {
      console.error("Account page - Error recording login attempt:", error);
    }
  };

  const [isUploading, setIsUploading] = useState(false);

  const handleComperession = async (files: File[]) => {
    setIsUploading(true);
    try {
      const compressedFiles = await Promise.all(
        files.map(async (file) => {
          if (file.type.startsWith("image/")) {
            return await compressImage(file);
          }
          return file;
        })
      );
      return compressedFiles;
    } catch (error) {
      console.error("Error during compression:", error);
      return files;
    } finally {
      setIsUploading(false);
    }
  };

  const fetchUserData = async () => {
    if (!session?.user?.email) return;

    try {
      const response = await axios.get(
        `/api/user/profile?email=${session.user.email}`
      );
      const userData = response.data.user;
      console.log("userFront" + userData.lastName);

      setUserInfo({
        name: userData.username || "User",
        firstName: userData.firstName || "",
        lastName: userData.lastName || "",
        email: userData.email || "user@example.com",
        imageUrl: userData.imageURL || "",
        birthDate: userData.birthDate
          ? new Date(userData.birthDate).toISOString().split("T")[0]
          : "",
        weddingDate: userData.weddingDate
          ? new Date(userData.weddingDate).toISOString().split("T")[0]
          : "",
      });
    } catch (error) {
      console.error("Error fetching user data:", error);
      // Fallback to session data if API call fails
      setUserInfo({
        name: session.user.name || "User",
        firstName: session.user.firstName || "",
        lastName: session.user.lastName || "",
        email: session.user.email || "user@example.com",
        imageUrl: session.user.image || "",
        birthDate: "",
        weddingDate: "",
      });
    }
  };

  const fetchUserOrders = async () => {
    if (!session?.user?.email) return;

    setLoading(true);
    try {
      const response = await axios.get(
        `/api/orders?email=${session.user.email}`
      );
      setOrders(response.data.orders || []);
    } catch (error) {
      console.error("Error fetching orders:", error);
      toast({
        title: "Error",
        description: "Failed to fetch orders",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "delivered":
        return <CheckCircle className="h-4 w-4 text-creamey" />;
      case "out_for_delivery":
      case "in_progress":
      case "shipped":
        return <Truck className="h-4 w-4 text-creamey" />;
      case "picked_up":
      case "order_created":
      case "confirmed":
      case "pending":
      default:
        return <Package className="h-4 w-4 text-creamey" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "delivered":
        return "bg-green-100 text-green-800";
      case "out_for_delivery":
        return "bg-purple-100 text-purple-800";
      case "in_progress":
      case "picked_up":
      case "shipped":
        return "bg-blue-100 text-blue-800";
      case "order_created":
      case "confirmed":
        return "bg-yellow-100 text-yellow-800";
      case "cancelled":
      case "returned":
        return "bg-red-100 text-red-800";
      case "exception":
      case "investigation":
      case "awaiting_action":
      case "on_hold":
        return "bg-orange-100 text-orange-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const handleSaveInfo = async () => {
    if (!session?.user?.email) return;

    try {
      // Get current user data to check if dates are being added for the first time
      const currentUserResponse = await axios.get(
        `/api/user/profile?email=${session.user.email}`
      );
      const currentUser = currentUserResponse.data.user;

      const isFirstTimeBirthDate = !currentUser.birthDate && userInfo.birthDate;
      const isFirstTimeWeddingDate =
        !currentUser.weddingDate && userInfo.weddingDate;
      const isFirstTimeFirstName =
        currentUser.firstName === "" && userInfo.firstName;
      const isFirstTimeLastName =
        currentUser.lastName === "" && userInfo.lastName;

      const response = await axios.put(`/api/user/profile`, {
        email: session.user.email,
        username: userInfo.name,
        firstName: userInfo.firstName,
        lastName: userInfo.lastName,
        imageURL: userInfo.imageUrl,
        birthDate: userInfo.birthDate,
        weddingDate: userInfo.weddingDate,
      });

      if (response.data.success) {
        // Award loyalty points for first-time entries
        const bonusTypes = [
          { check: isFirstTimeBirthDate, type: "birthday" },
          { check: isFirstTimeWeddingDate, type: "wedding" },
          { check: isFirstTimeFirstName, type: "firstname" },
          { check: isFirstTimeLastName, type: "lastname" },
        ];
        for (const bonus of bonusTypes) {
          if (bonus.check) {
            try {
              const bonusResponse = await axios.post(
                "/api/loyalty/award-bonus",
                {
                  email: session.user.email,
                  bonusType: bonus.type,
                }
              );
              if (bonusResponse.data.success) {
                toast({
                  variant: "added",
                  title: "🎉 Loyalty Points Earned!",
                  description: bonusResponse.data.message,
                });
              }
            } catch (bonusError) {
              console.error(`Error awarding ${bonus.type} bonus:`, bonusError);
            }
          }
        }

        toast({
          variant: "added",
          title: "Success",
          description: "Profile information updated successfully",
        });
        setEditingInfo(false);

        // Refresh user data and loyalty points to get updated information
        fetchUserData();
        refreshLoyaltyPoints();
      }
    } catch (error) {
      console.error("Error updating profile:", error);
      toast({
        title: "Error",
        description: "Failed to update profile information",
        variant: "destructive",
      });
    }
  };

  // Show loading state while session is loading or data is fetching
  if (status === "loading" || (status === "authenticated" && isDataLoading)) {
    return (
      <div className="fixed min-h-screen w-full inset-0 z-50 bg-[#f9f2de] flex items-center justify-center">
        <Image
          src="/weddingPlanningPlanner/loadingAccount.GIF"
          alt="Loading..."
          width={500}
          height={500}
        />
      </div>
    );
  }

  // Show loading state while session is loading
  if (!session?.user) {
    return <div>Not authenticated</div>;
  }

  const user = {
    name: session.user.name || "User",
    email: session.user.email || "user@example.com",
    isSubscribed: session.user.isSubscribed || false,
    subscription: session.user.subscription,
    weddingPlanningBestie: session.user.weddingPlanningBestie,
    subscriptionExpiryDate: session.user.subscriptionExpiryDate,
    subSubscription: session.user.subSubscription,
    imgUrl: session.user.image,
    loyaltyPoints: loyaltyPoints,
    wishlistItems: wishList.length,
    orders: orders.length,
  };

  const stats = [
    {
      name: t("loyaltyPoints"),
      value: user.loyaltyPoints.lifeTimePoints,
      icon: Gift,
      color: "text-lovely",
      bgColor: "bg-creamey",
    },
    {
      name: t("wishlistItems"),
      value: user.wishlistItems,
      icon: Heart,
      color: "text-lovely",
      bgColor: "bg-creamey",
    },
    {
      name: t("totalOrders"),
      value: user.orders,
      icon: ShoppingBag,
      color: "text-lovely",
      bgColor: "bg-creamey",
    },
  ];

  const tabs = [
    { id: "partners", label: t("tabDiscounts"), icon: CirclePercent },
    { id: "favorites", label: t("tabFavorites"), icon: Star },
    { id: "inspo", label: t("tabInspo"), icon: Sparkles },
    { id: "shopping-bestie", label: t("tabShoppingBestie"), icon: ShoppingCart },
    { id: "wedding-planning-bestie", label: t("tabWeddingPlanningBestie"), icon: BookHeart },
    { id: "notifications", label: t("tabNotifications"), icon: Bell },
    { id: "Loyality", label: t("tabLoyalty"), icon: Gift },
    { id: "info", label: t("tabInfo"), icon: UserCircle },
    { id: "invitations", label: t("tabInvitations"), icon: UserPlus },
    { id: "wishlist", label: t("tabWishlist"), icon: Heart },
    { id: "orders", label: t("tabOrders"), icon: ShoppingBag },
  ];

  return (
    <div className="space-y-6 text-creamey">
      {/* Profile Header */}
      <div className="w-full flex flex-col sm:flex-row sm:justify-between gap-4">
        <div className="flex items-center space-x-4 rtl:space-x-reverse min-w-0">
          {userInfo.imageUrl ? (
            <div className="rounded-full h-24 w-24 border-2 border-lovely relative flex-shrink-0">
              <Image
                className="rounded-full object-cover"
                alt={user.name}
                src={userInfo.imageUrl}
                fill
                unoptimized
              />
            </div>
          ) : (
            <div className="h-20 w-20 rounded-full bg-gray-200 flex items-center justify-center flex-shrink-0">
              <UserCircle className="h-16 w-16 text-gray-400" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1
              className={`text-2xl sm:text-4xl font-bold text-lovely tracking-normal break-words ${thirdFont.className}`}
            >
              {user.name}
            </h1>
            <p className="text-sm font-semibold text-lovely/80 break-all">
              {userInfo.firstName} {userInfo.lastName}
            </p>
            <p className="text-sm font-semibold text-lovely/80 break-all">
              {user.email}
            </p>
            <div className="text-sm font-semibold flex flex-col gap-2 text-lovely/80 mb-4 mt-2">
              <span className="font-bold underline">{t("yourSubscriptions")}</span>

              {/* No Subscriptions at all */}
              {!user.subscription?.packageId && !user.weddingPlanningBestie && (
                <span className="flex items-center gap-2">{t("noSubscriptions")} <BadgeAlert className="h-4 w-4" /></span>
              )}

              {/* Full Experience */}
              {user.subscription?.packageId === "687396821b4da119eb1c13fe" && (
                <div className="flex items-center gap-2">
                  {user.isSubscribed ? (
                    <BadgeCheck className="text-lovely/80 h-4 w-4 mb-1" />
                  ) : (
                    <BadgeAlert className="text-red-500 h-4 w-4 mb-1" />
                  )}
                  <span className={user.isSubscribed ? "" : "text-red-500"}>{t("fullWifeyExperience")}</span>
                  {user.subscriptionExpiryDate && (
                    <span className={`text-xs  ${user.isSubscribed ? "text-lovely/60" : "text-red-500"}`}>
                      {(() => {
                        const expiry = new Date(user.subscriptionExpiryDate);
                        const now = new Date();
                        const tenYearsFromNow = new Date(now.getFullYear() + 10, now.getMonth(), now.getDate());

                        if (expiry > tenYearsFromNow) {
                          return <span className="inline-flex gap-2 items-end">{t("lifetimeWifey")} <Crown className="h-3 w-3" /></span>;
                        }

                        const prefix = expiry < new Date() ? t("expired") : t("expires");
                        return `(${prefix}: ${expiry.toLocaleDateString()})`;
                      })()}
                    </span>
                  )}
                </div>
              )}

              {/* Mini Experience */}
              {user.subscription?.packageId === "68bf6ae9c4d5c1af12cdcd37" && (
                <div className="flex items-center gap-2">
                  <BadgeCheck className="text-lovely/80 h-4 w-4 mb-1" /> {t("miniExperience")}
                </div>
              )}

              {/* Mini Wedding Experience */}
              {(user.subscription?.packageId === "6a2d9aec3def6ce76dc7babc" ||
                (subscriptionDoc?.packageID?._id || subscriptionDoc?.packageID) === "6a2d9aec3def6ce76dc7babc") && (
                  <div className="flex items-center gap-2">
                    <BadgeCheck className="text-lovely/80 h-4 w-4 mb-1" /> {t("miniWeddingExperience")}
                  </div>
                )}

              {/* Wedding Planning Bestie */}
              {user.weddingPlanningBestie && (
                <div className="flex items-center gap-2">
                  {user.weddingPlanningBestie.isSubscribed ? (
                    <BadgeCheck className="text-lovely/80 h-4 w-4 mb-1" />
                  ) : (
                    <BadgeAlert className="text-red-500 h-4 w-4 mb-1" />
                  )}
                  <span className={user.weddingPlanningBestie.isSubscribed ? "" : "text-red-500"}>{t("weddingPlanningBestie")}</span>
                  {user.weddingPlanningBestie.expiryDate && (
                    <span className={`text-xs  ${user.weddingPlanningBestie.isSubscribed ? "text-lovely/60" : "text-red-500"}`}>
                      ({new Date(user.weddingPlanningBestie.expiryDate) < new Date() ? t("expired") : t("expires")}: {new Date(user.weddingPlanningBestie.expiryDate).toLocaleDateString()})
                    </span>
                  )}
                </div>
              )}

              {/* Sub-Subscription (Groom / Bridesmaids via parent invite) */}
              {user.subSubscription && (
                <div className="flex items-center gap-2">
                  {user.isSubscribed ? (
                    <BadgeCheck className="text-lovely/80 h-4 w-4 mb-1" />
                  ) : (
                    <BadgeAlert className="text-red-500 h-4 w-4 mb-1" />
                  )}
                  <span className={user.isSubscribed ? "" : "text-red-500"}>
                    {user.subSubscription.role === "groom" ? t("groomAccess") : t("bridesmaidAccess")}
                  </span>
                  {user.subSubscription.parentExpiryDate && (
                    <span className={`text-xs ${user.isSubscribed ? "text-lovely/60" : "text-red-500"}`}>
                      {(() => {
                        const expiry = new Date(user.subSubscription.parentExpiryDate!);
                        const now = new Date();
                        const tenYearsFromNow = new Date(now.getFullYear() + 10, now.getMonth(), now.getDate());

                        if (expiry > tenYearsFromNow) {
                          return <span className="inline-flex gap-2 items-end">{t("lifetime")} <Crown className="h-3 w-3" /></span>;
                        }

                        const prefix = expiry < new Date() ? t("expired") : t("expires");
                        return `(${prefix}: ${expiry.toLocaleDateString()})`;
                      })()}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex md:gap-4 flex-col md:flex-row">
              {session?.user?.subscription?.packageId ===
                "68bf6ae9c4d5c1af12cdcd37" && (
                  <Link href="/subscription/687396821b4da119eb1c13fe?upgrade=true">
                    <Button
                      size="sm"
                      className="mt-2 bg-lovely text-creamey rounded-md hover:bg-lovely/80 whitespace-normal h-auto py-2 text-center"
                    >
                      {t("upgradeFullExperience")}
                    </Button>
                  </Link>
                )}

              {(session?.user?.subscription?.packageId === "6a2d9aec3def6ce76dc7babc" ||
                (subscriptionDoc?.packageID?._id || subscriptionDoc?.packageID) === "6a2d9aec3def6ce76dc7babc") && (
                  <Link href="/subscription/6965e63c6df4503dda02c12b?upgrade=true">
                    <Button
                      size="sm"
                      className="mt-2 bg-lovely text-creamey rounded-md hover:bg-lovely/80 whitespace-normal h-auto py-2 text-center"
                    >
                      {t("upgradeWeddingPlanning")}
                    </Button>
                  </Link>
                )}

              {/* Full Experience Renew */}
              {user.subscription?.packageId === "687396821b4da119eb1c13fe" &&
                (!user.isSubscribed ||
                  (user.subscriptionExpiryDate && new Date(user.subscriptionExpiryDate) < new Date())) &&
                renewablePackages["687396821b4da119eb1c13fe"] && (
                  <Link href={`/subscription/687396821b4da119eb1c13fe?renew=true`}>
                    <Button
                      size="sm"
                      className="mt-2 bg-lovely text-creamey rounded-md hover:bg-lovely/80 whitespace-normal h-auto py-2 text-center"
                    >
                      {t("renewFullExperience")}
                    </Button>
                  </Link>
                )}

              {/* Wedding Planning Bestie Renew */}
              {user.weddingPlanningBestie && !user.weddingPlanningBestie.isSubscribed &&
                renewablePackages["6965e63c6df4503dda02c12b"] && (
                  <Link href={`/subscription/6965e63c6df4503dda02c12b?renew=true`}>
                    <Button
                      size="sm"
                      className="mt-2 bg-lovely text-creamey rounded-md hover:bg-lovely/80 whitespace-normal h-auto py-2 text-center"
                    >
                      {t("renewWeddingPlanning")}
                    </Button>
                  </Link>
                )}

              {((subscriptionDoc?.packageID?._id ||
                subscriptionDoc?.packageID ||
                session?.user?.subscription?.packageId) ===
                "68bf6ae9c4d5c1af12cdcd37" ||
                (subscriptionDoc?.packageID?._id ||
                  subscriptionDoc?.packageID ||
                  session?.user?.subscription?.packageId) ===
                "6a2d9aec3def6ce76dc7babc") &&
                !subscriptionDoc?.miniSubscriptionActivated && (
                  <div className="mt-2">
                    <Button
                      size="sm"
                      className="bg-lovely text-creamey rounded-md hover:bg-lovely/80 whitespace-normal h-auto py-2 text-center"
                      onClick={() => setIsPlaylistModalOpen(true)}
                    >
                      {t("activateMiniExperience")}
                    </Button>
                  </div>
                )}

              {totalSpotsCount > 0 && (
                <div className="">
                  <p
                    className="bg-creamey font-bold hover:cursor-pointer underline text-sm text-lovely rounded-md  hover:bg-creamey/80 whitespace-normal h-auto py-2 text-center"
                    onClick={() => {
                      setActiveTab("invitations");
                      router.push('/account?tab=invitations', { scroll: false });
                      setTimeout(() => {
                        document.getElementById("tabs-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }, 100);
                    }}
                  >
                    {t("invitationsBadge", { count: invitationsCount, total: totalSpotsCount })}
                  </p>
                </div>
              )}
            </div>

          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stat) => (
          <div
            key={stat.name}
            className="relative overflow-hidden rounded-lg bg-lovely px-4 py-5 shadow sm:px-6"
          >
            <dt>
              <div className={`absolute rounded-md ${stat.bgColor} p-3`}>
                <stat.icon
                  className={`h-6 w-6 ${stat.color}`}
                  aria-hidden="true"
                />
              </div>
              <p className="ms-16 truncate text-sm text-creamey font-semibold">
                {stat.name}
              </p>
            </dt>
            <dd className="ms-16 flex items-baseline">
              <p className="text-2xl font-semibold text-creamey">
                {stat.value}
              </p>
            </dd>
          </div>
        ))}
      </div>

      {/* Continue Watching (subscribed users) */}
      {continueLoading && (
        <div className="bg-creamey text-lovely rounded-xl p-4 md:p-6 shadow-md">
          <div className="flex items-center gap-4">
            <div className="relative w-40 h-24 rounded overflow-hidden flex-shrink-0">
              <Skeleton className="w-full h-full" />
            </div>
            <div className="flex-1 min-w-0">
              <Skeleton className="h-6 w-40 mb-2" />
              <Skeleton className="h-4 w-3/4 mb-2" />
              <Skeleton className="h-4 w-1/2" />
              <div className="mt-2">
                <Skeleton className="h-10 w-24 rounded" />
              </div>
            </div>
          </div>
        </div>
      )}

      {!continueLoading && continueItem && (
        <div className="bg-creamey text-lovely rounded-xl p-4 md:p-6 shadow-md">
          <div className="flex items-center gap-4">
            <div className="relative w-40 h-24 rounded overflow-hidden flex-shrink-0">
              <img
                src={continueItem.thumbnailUrl || "/video/1.png"}
                alt={continueItem.videoTitle || t("continueWatching")}
                className="object-cover w-full h-full"
              />
              <Link
                href={`/playlists/${continueItem.playlistId}?videoId=${continueItem.videoId}`}
                className="absolute inset-0 flex items-center justify-center group"
              >
                <span className="sr-only">{t("continueButton")}</span>
              </Link>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-lovely/80 bg-pinkey/40 px-2.5 py-0.5 rounded-full">
                  {t("continueWatching")}
                </span>
              </div>
              <h3 className="text-lg font-bold text-lovely mt-1 truncate">
                {continueItem.videoTitle || continueItem.playlistTitle || t("latestWatched")}
              </h3>
              {continueItem.playlistTitle && continueItem.videoTitle && continueItem.playlistTitle !== continueItem.videoTitle && (
                <p className="text-xs text-lovely/70 truncate mt-0.5">
                  {continueItem.playlistTitle}
                </p>
              )}
              <div className="mt-2">
                <Button
                  onClick={() =>
                    router.push(
                      `/playlists/${continueItem.playlistId}?videoId=${continueItem.videoId}`
                    )
                  }
                  className="bg-lovely text-creamey hover:bg-lovely text-xs sm:text-sm h-8 sm:h-9"
                >
                  {t("continueButton")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div id="tabs-section" className="border-b border-pinkey overflow-x-auto scrollbar-hide scroll-mt-20">
        <nav className="-mb-px flex gap-4 sm:gap-8 min-w-max">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                // Update URL with the new tab
                router.push(`/account?tab=${tab.id}`, { scroll: false });
                if (
                  tab.id === "notifications" &&
                  unreadNotificationsCount > 0
                ) {
                  markAllNotificationsAsRead();
                }
              }}
              className={`flex items-center gap-1.5 sm:gap-2 py-2 px-1 border-b-2 font-medium text-xs sm:text-sm whitespace-nowrap ${activeTab === tab.id
                  ? "border-lovely text-lovely font-semibold"
                  : "border-transparent text-lovely/90 hover:text-lovely duration-300 hover:border-lovely"
                }`}
            >
              <div className="relative">
                <tab.icon className="h-4 w-4" />
                {tab.id === "notifications" && unreadNotificationsCount > 0 && (
                  <div className="absolute max-md:-left-2 pt-[2px] -top-2 md:-right-2 bg-lovely text-creamey text-xs rounded-full h-4 w-4 flex items-center text-center justify-center">
                    <span>
                      {unreadNotificationsCount > 9
                        ? "9+"
                        : unreadNotificationsCount}
                    </span>
                  </div>
                )}
              </div>
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div className="mt-6">
        {activeTab === "notifications" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-lovely">
                {t("notificationsTitle")}
              </h2>
            </div>
            {loadingNotifications ? (
              <div className="space-y-4">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="flex items-start space-x-3 rtl:space-x-reverse p-3 rounded-lg bg-gray-50 animate-pulse"
                  >
                    <div className="h-10 w-10 rounded-full bg-gray-200"></div>
                    <div className="flex-1">
                      <div className="h-4 w-1/4 bg-gray-200 rounded mb-2"></div>
                      <div className="h-3 w-3/4 bg-gray-200 rounded mb-2"></div>
                      <div className="h-3 w-1/2 bg-gray-200 rounded"></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : notifications.length === 0 ? (
              <div className="text-center py-8">
                <Bell className="h-12 w-12 mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500">{t("noNotifications")}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {notifications.length === 0 ? (
                  <div className="text-center py-8">
                    <Bell className="h-12 w-12 text-lovely mx-auto mb-4" />
                    <p className="text-lovely">{t("noNotificationsYet")}</p>
                  </div>
                ) : (
                  notifications.map((notification) => {
                    // Create a wrapper component based on whether there's a link
                    const NotificationWrapper = ({
                      children,
                    }: {
                      children: React.ReactNode;
                    }) => {
                      // Function to mark notification as read when clicked
                      const handleNotificationClick = async () => {
                        if (!notification.read) {
                          try {
                            // Mark notification as read
                            const response = await fetch(
                              `/api/notifications/${notification._id}/read`,
                              {
                                method: "PUT",
                              }
                            );

                            if (response.ok) {
                              // Update UI to show notification as read
                              setNotifications((prev) =>
                                prev.map((n) =>
                                  n._id === notification._id
                                    ? { ...n, read: true }
                                    : n
                                )
                              );
                            }
                          } catch (error) {
                            console.error(
                              "Error marking notification as read:",
                              error
                            );
                          }
                        }
                      };

                      if (notification.link) {
                        console.log("link" + notification.link);
                        return (
                          <Link
                            href={notification.link}
                            onClick={handleNotificationClick}
                            className="block cursor-pointer hover:bg-gray-50 transition-colors"
                          >
                            {children}
                          </Link>
                        );
                      }

                      return <div>{children}</div>;
                    };

                    return (
                      <div
                        key={notification._id}
                        className={`border rounded-lg overflow-hidden ${notification.read
                            ? "border-gray-200"
                            : "border-lovely"
                          }`}
                      >
                        <NotificationWrapper>
                          <div className="p-4">
                            <div className="flex items-start justify-between">
                              <div className="flex items-start space-x-3">
                                <div className="relative">
                                  {notification.userId?.imageURL ? (
                                    <div className="relative ">
                                      <div className="rounded-full w-10 h-10 overflow-hidden">
                                        <Image
                                          src={notification.userId.imageURL}
                                          alt={
                                            notification.userId?.firstName ||
                                            "User"
                                          }
                                          width={40}
                                          height={40}
                                          className=""
                                        />
                                      </div>
                                      <div className="absolute -bottom-1 -right-1 bg-lovely rounded-full p-1">
                                        {notification.actionType === "like" && (
                                          <Heart className="h-3 w-3 text-white" />
                                        )}
                                        {notification.actionType ===
                                          "comment" && (
                                            <MessageCircle className="h-3 w-3 text-white" />
                                          )}
                                        {notification.actionType ===
                                          "reply" && (
                                            <Reply className="h-3 w-3 text-white" />
                                          )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="relative">
                                      <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center">
                                        <User className="h-6 w-6 text-gray-500" />
                                      </div>
                                      <div className="absolute -bottom-1 -right-1 bg-lovely rounded-full p-1">
                                        {notification.actionType === "like" && (
                                          <Heart className="h-3 w-3 text-white" />
                                        )}
                                        {notification.actionType ===
                                          "comment" && (
                                            <MessageCircle className="h-3 w-3 text-white" />
                                          )}
                                        {notification.actionType ===
                                          "reply" && (
                                            <Reply className="h-3 w-3 text-white" />
                                          )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                                <div>
                                  <p className="text-lovely font-medium">
                                    {notification.userId.firstName +
                                      notification.userId.lastName}{" "}
                                    {getNotificationText(notification)}
                                  </p>
                                  {notification.content && (
                                    <p className="text-sm text-lovely/70 mt-1">
                                      &quot;
                                      {notification.content.length > 100
                                        ? notification.content.substring(
                                          0,
                                          100
                                        ) + "..."
                                        : notification.content}
                                      &quot;
                                    </p>
                                  )}
                                  <p className="text-xs text-lovely/60 mt-2">
                                    {formatNotificationDate(
                                      notification.createdAt
                                    )}
                                  </p>
                                </div>
                              </div>
                              {!notification.read && (
                                <div className="h-2 w-2 rounded-full bg-lovely flex-shrink-0"></div>
                              )}
                            </div>
                          </div>
                        </NotificationWrapper>
                      </div>
                    );
                  })
                )}
              </div>
            )}{" "}
          </div>
        )}

        {activeTab === "orders" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-lovely">
                {t("recentOrdersTitle")}
              </h2>
            </div>

            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="animate-pulse">
                    <div className="h-20 bg-gray-200 rounded-lg"></div>
                  </div>
                ))}
              </div>
            ) : orders.length === 0 ? (
              <div className="text-center py-8">
                <ShoppingBag className="h-12 w-12 text-lovely mx-auto mb-4" />
                <p className="text-lovely">{t("noOrders")}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.slice(0, 3).map((order) => (
                  <div
                    key={order._id}
                    className="bg-lovely text-creamey rounded-lg shadow overflow-hidden"
                  >
                    <div className="border-b px-4 py-5 text-creamey sm:px-6">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div className="flex items-center text-creamey space-x-3 rtl:space-x-reverse min-w-0">
                          {getStatusIcon(order.status || "pending")}
                          <h3 className="text-lg font-medium leading-6 truncate">
                            {t("orderNumber", { id: order._id })}
                          </h3>
                        </div>
                        <div className="flex items-center space-x-4 rtl:space-x-reverse flex-shrink-0">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(
                              order.status || "pending"
                            )}`}
                          >
                            {order.status
                              ? order.status.charAt(0).toUpperCase() +
                              order.status.slice(1)
                              : "Pending"}
                          </span>
                          <span className="text-sm text-creamey">
                            {new Date(
                              order.createdAt || ""
                            ).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="px-4 py-5 sm:px-6">
                      <div className="flex justify-between items-center">
                        <div className="text-sm text-creamey">
                          <span className="font-medium">{t("total")}</span>{" "}
                          {order.total} {t("currency")}
                        </div>
                        <Button
                          className="bg-creamey text-lovely hover:bg-everGreen hover:text-creamey duration-300 transition"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedOrder(order);
                            setModalStatus(order.status || "pending");
                            setModalPayment(order.payment || "pending");
                            setDetailsModal(true);
                          }}
                        >
                          {t("viewDetails")}
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
                <Button
                  className="bg-lovely text-creamey rounded-2xl hover:border hover:border-lovely hover:bg-creamey hover:text-lovely"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAllOrders(!showAllOrders)}
                >
                  {showAllOrders ? t("hideAll") : t("seeAll")}
                </Button>
              </div>
            )}
          </div>
        )}

        {activeTab === "wishlist" && (
          <div>
            <h2 className="text-lg text-lovely mb-4 font-semibold">
              {t("wishlistTitle")}
            </h2>
            {wishList.length === 0 ? (
              <div className="text-center py-8">
                <Heart className="h-12 w-12 text-lovely mx-auto mb-4" />
                <p className="text-lovely font-semibold">
                  {t("wishlistEmpty")}
                </p>
              </div>
            ) : (
              <div className="grid w-full gap-4">
                {wishList.slice(0, 6).map((item, index) => (
                  <div
                    key={index}
                    className="bg-card bg-everGreen text-creamey rounded-lg p-4 md:p-6 shadow-sm"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                      {/* Product */}
                      <div className="md:col-span-5 flex items-center space-x-4 rtl:space-x-reverse">
                        <div className="relative w-16 h-16 overflow-hidden md:h-20 md:w-20 rounded-md flex-shrink-0">
                          <img
                            src={item.imageUrl}
                            alt={item.productName}
                            className="object-cover"
                          />
                        </div>
                        <div>
                          <h5 className="font-medium line-clamp-1">
                            {item.productName}
                          </h5>
                        </div>
                      </div>

                      <div className="md:col-span-1 hidden md:block text-center">
                        {item.variant.name}
                      </div>
                      <div className="md:col-span-1 hidden md:block text-center">
                        {item.attributes.name}
                      </div>

                      {/* Price */}
                      <div className="md:col-span-1 hidden md:block text-center">
                        {item.price.toFixed(2)} {t("currency")}
                      </div>

                      {/* Actions */}
                      <div className="md:col-span-4 flex items-center justify-end space-x-2 rtl:space-x-reverse">
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-creamey hover:text-creamey hover:border hover:border-creamey bg-lovely hover:bg-saga"
                          onClick={() => handleMoveToCart(item)}
                        >
                          <ShoppingCart className="h-4 w-4 me-2" />
                          {t("moveToCart")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-lovely/90 hover:font-semibold"
                          onClick={() =>
                            handleRemoveFromWishlist(
                              item.productId,
                              item.variant,
                              item.attributes
                            )
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                          <span className="sr-only">{t("removeItem")}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "Loyality" && (
          <div className="">
            <h2 className="text-lg font-semibold text-lovely mb-4">
              {t("loyaltyTitle")}
            </h2>
            <div className="w-full justify-center items-center">
              {loadingLoyalty ? (
                <div className="text-center py-8">{t("loadingTransactions")}</div>
              ) : loyaltyTransactions.length === 0 ? (
                <div className="text-center py-8 text-lovely">
                  {t("noTransactions")}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-lovely/20">
                    <thead>
                      <tr>
                        <th className="px-4 py-2 text-start text-xs font-medium text-lovely uppercase">
                          {t("date")}
                        </th>
                        <th className="px-4 py-2 text-start text-xs font-medium text-lovely uppercase">
                          {t("type")}
                        </th>
                        <th className="px-4 py-2 text-start text-xs font-medium text-lovely uppercase">
                          {t("amount")}
                        </th>
                        <th className="px-4 py-2 text-start text-xs font-medium text-lovely uppercase">
                          {t("reason")}
                        </th>
                        <th className="px-4 py-2 text-start text-xs font-medium text-lovely uppercase">
                          {t("bonus")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-lovely/10">
                      {loyaltyTransactions.map((tx, idx) => (
                        <tr className="text-lovely" key={idx}>
                          <td className="px-4 py-2 whitespace-nowrap">
                            {tx.timestamp
                              ? new Date(tx.timestamp).toLocaleDateString()
                              : "-"}
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap">
                            {formatLoyaltyType(tx.type)}
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap">
                            {tx.type === "earn"
                              ? `+${tx.amount}`
                              : `-${tx.amount}`}
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap">
                            {formatLoyaltyReason(tx.reason)}
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap">
                            {tx.bonusID && tx.bonusID?.bonusPoints
                              ? `+${tx.bonusID.bonusPoints}`
                              : `${tx.type === "earn" ? `+${tx.amount}` : "-"}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === "invitations" && (
          <InvitationsTab subscriptionDoc={subscriptionDoc} />
        )}

        {activeTab === "info" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-medium text-lovely">
                {t("profileTitle")}
              </h2>
              <Button
                className="border border-lovely text-lovely bg-creamey hover:bg-creamey hover:text-lovely hover:cursor-pointer"
                variant="outline"
                size="sm"
                onClick={() => setEditingInfo(!editingInfo)}
              >
                <Edit className="h-4 w-4 me-2" />
                {editingInfo ? t("cancel") : t("edit")}
              </Button>
            </div>

            <div className=" rounded-lg border-2 shadow-xl p-6">
              <div className="space-y-6">
                {/* Profile Image */}
                <div className="flex items-center space-x-4 rtl:space-x-reverse">
                  <div className="relative">
                    {userInfo.imageUrl ? (
                      <div className="relative h-20 w-20 rounded-full overflow-hidden group">
                        <Image
                          src={userInfo.imageUrl}
                          alt="Profile"
                          fill
                          className="object-cover"
                          unoptimized
                        />
                        {editingInfo && (
                          <div
                            className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                            onClick={() => setShowUploader(true)}
                          >
                            <Camera className="h-8 w-8 text-creamey" />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="h-20 w-20 rounded-full bg-gray-200 flex items-center justify-center relative group">
                        <UserCircle className="h-12 w-12 text-gray-400" />
                        {editingInfo && (
                          <div
                            className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                            onClick={() => setShowUploader(true)}
                          >
                            <Camera className="h-8 w-8 text-creamey" />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-sm text-lovely/80">{t("profilePic")}</p>
                    {editingInfo && (
                      <div className="flex items-center gap-2">
                        <p className="text-xs text-lovely/80">
                          {t("clickCamera")}
                        </p>
                        <button
                          type="button"
                          className="p-1 rounded-full bg-lovely hover:bg-lovely/80 transition"
                          onClick={() => setShowUploader(true)}
                          aria-label="Change profile picture"
                        >
                          <Camera className="h-4 w-4 text-creamey" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* User Name */}
                <div className="flex gap-2 max-md:flex-col items-center">
                  <Label
                    htmlFor="name"
                    className="text-sm font-medium text-lovely/90 whitespace-nowrap"
                  >
                    {t("usernameLabel")}
                  </Label>
                  {editingInfo ? (
                    <Input
                      id="name"
                      value={userInfo.name}
                      onChange={(e) =>
                        setUserInfo((prev) => ({
                          ...prev,
                          name: e.target.value,
                        }))
                      }
                      className="bg-creamey border-lovely text-lovely"
                    />
                  ) : (
                    <p className=" text-sm text-lovely">{userInfo.name}</p>
                  )}
                </div>

                {/* First Name */}
                <div className="flex max-md:flex-col items-center gap-2">
                  <Label
                    htmlFor="firstName"
                    className="text-sm font-medium text-lovely/90 whitespace-nowrap"
                  >
                    {t("firstNameLabel")}
                  </Label>
                  {editingInfo ? (
                    <Input
                      id="firstName"
                      value={userInfo.firstName}
                      onChange={(e) =>
                        setUserInfo((prev) => ({
                          ...prev,
                          firstName: e.target.value,
                        }))
                      }
                      className="bg-creamey border-lovely text-lovely"
                    />
                  ) : (
                    <p className="text-sm text-lovely">{userInfo.firstName}</p>
                  )}
                </div>

                {/* Last Name */}
                <div className="flex max-md:flex-col items-center gap-2">
                  <Label
                    htmlFor="lastName"
                    className="text-sm font-medium whitespace-nowrap text-lovely/90"
                  >
                    {t("lastNameLabel")}
                  </Label>
                  {editingInfo ? (
                    <Input
                      id="lastName"
                      value={userInfo.lastName}
                      onChange={(e) =>
                        setUserInfo((prev) => ({
                          ...prev,
                          lastName: e.target.value,
                        }))
                      }
                      className="bg-creamey border-lovely text-lovely"
                    />
                  ) : (
                    <p className=" text-sm text-lovely">{userInfo.lastName}</p>
                  )}
                </div>

                {/* Email */}
                <div className="flex max-md:flex-col items-center gap-2">
                  <Label
                    htmlFor="email"
                    className="text-sm font-medium text-lovely/90 whitespace-nowrap"
                  >
                    {t("emailLabel")}
                  </Label>
                  {editingInfo ? (
                    <Input
                      id="email"
                      type="email"
                      value={userInfo.email}
                      onChange={(e) =>
                        setUserInfo((prev) => ({
                          ...prev,
                          email: e.target.value,
                        }))
                      }
                      className="bg-creamey lowercase border-lovely text-lovely"
                    />
                  ) : (
                    <p className=" text-sm text-lovely">{userInfo.email}</p>
                  )}
                </div>

                {/* Birth Date */}
                <div className="flex max-md:flex-col items-center gap-2">
                  <Label
                    htmlFor="birthDate"
                    className="text-sm font-medium text-lovely/90 whitespace-nowrap"
                  >
                    {t("birthDateLabel")}
                  </Label>
                  {editingInfo ? (
                    <Input
                      id="birthDate"
                      type="date"
                      value={userInfo.birthDate}
                      onChange={(e) =>
                        setUserInfo((prev) => ({
                          ...prev,
                          birthDate: e.target.value,
                        }))
                      }
                      className="bg-creamey border-lovely text-lovely"
                    />
                  ) : (
                    <p className="text-sm text-lovely">
                      {userInfo.birthDate
                        ? new Date(userInfo.birthDate).toLocaleDateString()
                        : t("notSet")}
                    </p>
                  )}
                </div>

                {/* Wedding Date */}
                <div className="flex max-md:flex-col items-center gap-2">
                  <Label
                    htmlFor="weddingDate"
                    className="text-sm font-medium text-lovely/90 whitespace-nowrap"
                  >
                    {t("weddingDateLabel")}
                  </Label>
                  {editingInfo ? (
                    <Input
                      id="weddingDate"
                      type="date"
                      value={userInfo.weddingDate}
                      onChange={(e) =>
                        setUserInfo((prev) => ({
                          ...prev,
                          weddingDate: e.target.value,
                        }))
                      }
                      className="bg-creamey border-lovely text-lovely"
                    />
                  ) : (
                    <p className="text-sm text-lovely">
                      {userInfo.weddingDate
                        ? new Date(userInfo.weddingDate).toLocaleDateString()
                        : t("notSet")}
                    </p>
                  )}
                </div>

                {/* Subscription Status */}
                <div className="flex max-md:flex-col items-center gap-2">
                  <Label className="text-sm font-medium text-lovely/90">
                    {t("subscriptionStatusLabel")}
                  </Label>
                  <div className="flex items-center space-x-1 rtl:space-x-reverse">
                    {user.isSubscribed ? (
                      <>
                        <BadgeCheck className="h-4 w-4 text-lovely" />
                        <span className="text-sm text-lovely">
                          {t("activeSubscription")}
                        </span>
                      </>
                    ) : (
                      <>
                        <BadgeAlert className="h-4 w-4 text-lovely/80" />
                        <span className="text-sm text-lovely/80">
                          {t("noActiveSubscription")}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {editingInfo && (
                  <div className="flex space-x-3 rtl:space-x-reverse pt-4">
                    <Button
                      onClick={handleSaveInfo}
                      className="bg-lovely text-creamey hover:bg-lovely/90"
                    >
                      {t("saveChanges")}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        {activeTab === "partners" && (
          <div>
            <PartnersGrid isFree={isPartnersFree} />
          </div>
        )}

        {activeTab === "favorites" && (
          <div>
            {isFavoritesFree || user.isSubscribed || (user.weddingPlanningBestie && user.weddingPlanningBestie.isSubscribed) ? (
              <FavoritesGrid />
            ) : (
              <div className="bg-lovely/10 border border-lovely rounded-lg p-6 text-center text-lovely font-semibold">
                {t("subscribeToFavorites")}
              </div>
            )}
          </div>
        )}

        {activeTab === "inspo" && (
          <div>
            {isInspoFree || user.isSubscribed || (user.weddingPlanningBestie && user.weddingPlanningBestie.isSubscribed) ? (
              <InspoTab isFree={isInspoFree} />
            ) : (
              <div className="bg-lovely/10 border border-lovely rounded-lg p-6 text-center text-lovely font-semibold">
                {t("subscribeToInspo")}
              </div>
            )}
          </div>
        )}

        {activeTab === "shopping-bestie" && (() => {
          const now = Date.now();
          const hasValidMainSub =
            Boolean(user.isSubscribed) &&
            (!user.subscriptionExpiryDate ||
              new Date(user.subscriptionExpiryDate).getTime() > now);
          const hasValidWeddingSub = Boolean(
            user.weddingPlanningBestie && user.weddingPlanningBestie.isSubscribed
          );

          const activeUserPackageIds: string[] = [];
          if (hasValidMainSub && user.subscription?.packageId) {
            activeUserPackageIds.push(String(user.subscription.packageId));
          }
          if (hasValidWeddingSub) {
            activeUserPackageIds.push("6965e63c6df4503dda02c12b");
          }
          if (
            subscriptionDoc?.subscribed &&
            (!subscriptionDoc.expiryDate ||
              new Date(subscriptionDoc.expiryDate).getTime() > now)
          ) {
            const docPkgId = String(
              subscriptionDoc.packageID?._id || subscriptionDoc.packageID || ""
            );
            if (docPkgId) activeUserPackageIds.push(docPkgId);
          }

          const hasRequiredPackage =
            shoppingBestieRequiredPackages.length > 0
              ? shoppingBestieRequiredPackages.some((reqId) =>
                  activeUserPackageIds.includes(reqId)
                )
              : hasValidMainSub || hasValidWeddingSub;

          const canAccessShoppingBestie =
            isShoppingBestieFree || hasRequiredPackage;

          return (
            <div>
              <ShoppingBestieTab isSubscribed={canAccessShoppingBestie} />
            </div>
          );
        })()}

        {activeTab === "wedding-planning-bestie" && (
          <div>
            <WeddingBestieTab />
          </div>
        )}
      </div>

      {/* Orders Section for "See All" button */}
      {showAllOrders && (
        <div id="orders-section" className="mt-12">
          <h2 className="text-2xl font-bold text-lovely mb-6">{t("allOrdersTitle")}</h2>
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="animate-pulse">
                  <div className="h-24 bg-gray-200 rounded-lg"></div>
                </div>
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="text-center py-12">
              <ShoppingBag className="h-16 w-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-lovely mb-2">
                {t("noOrders")}
              </h3>
              <p className="text-gray-500">
                {t("startShoppingMsg")}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {orders.slice(3, orders.length).map((order) => (
                <div
                  key={order._id}
                  className="bg-lovely text-creamey rounded-lg shadow overflow-hidden"
                >
                  <div className="border-b px-4 py-5 text-creamey sm:px-6">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div className="flex items-center text-creamey space-x-3 rtl:space-x-reverse min-w-0">
                        {getStatusIcon(order.status || "pending")}
                        <h3 className="text-lg font-medium leading-6 truncate">
                          {t("orderNumber", { id: order._id })}
                        </h3>
                      </div>
                      <div className="flex items-center space-x-4 rtl:space-x-reverse flex-shrink-0">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusColor(
                            order.status || "pending"
                          )}`}
                        >
                          {order.status
                            ? order.status.charAt(0).toUpperCase() +
                            order.status.slice(1)
                            : "Pending"}
                        </span>
                        <span className="text-sm text-creamey">
                          {new Date(order.createdAt || "").toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="px-4 py-5 sm:px-6">
                    <div className="flex justify-between items-center">
                      <div className="text-sm text-creamey">
                        <span className="font-medium">{t("total")}</span>{" "}
                        {order.total} {t("currency")}
                      </div>
                      <Button
                        className="bg-creamey text-lovely hover:bg-everGreen hover:text-creamey duration-300 transition"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedOrder(order);
                          setModalStatus(order.status || "pending");
                          setModalPayment(order.payment || "pending");
                          setDetailsModal(true);
                        }}
                      >
                        {t("viewDetails")}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {isDetailsModalOpen && selectedOrder && (
        <div
          onClick={() => setDetailsModal(false)}
          className="fixed inset-0 bg-black bg-opacity-50 flex justify-center items-center z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-creamey scrollbar-hide h-[90vh] overflow-y-scroll rounded-2xl p-6 shadow-lg w-[90%] max-w-3xl text-everGreen"
          >
            <div className="flex mb-2 w-full items-center justify-end">
              <span
                className="hover:cursor-pointer"
                onClick={() => setDetailsModal(false)}
              >
                x
              </span>
            </div>
            <h2 className="text-lg font-bold text-everGreen mb-4">
              {t("orderDetails")}
            </h2>
            <div className="text-start space-y-2">
              <p>
                <strong>{t("orderId")}</strong>{" "}
                {selectedOrder.orderID || selectedOrder._id || "N/A"}
              </p>
              <p>
                <strong>{t("emailLabel")}</strong> {selectedOrder.email || "N/A"}
              </p>
              <p>
                <strong>{t("customer")}</strong> {selectedOrder.firstName || ""}{" "}
                {selectedOrder.lastName || ""}
              </p>
              <p>
                <strong>{t("tabWishlist")}</strong>
              </p>
              <div className="flex flex-col gap-2">
                {selectedOrder.cart?.map((item, index) => (
                  <CartItemSmall key={index} item={item} wishListBool={false} />
                ))}
              </div>
              <p>
                <strong>{t("phone")}</strong> {selectedOrder.phone || "N/A"}
              </p>
              <p>
                <strong>{t("address")}</strong> {selectedOrder.address || ""}
                {selectedOrder.address ? "," : ""} {selectedOrder.city || ""}
                {selectedOrder.city ? "," : ""} {selectedOrder.state || ""}
                {selectedOrder.state ? "," : ""} {selectedOrder.country || ""}
              </p>
              <p>
                <strong>{t("postalCode")}</strong> {selectedOrder.postalZip || "N/A"}
              </p>
              {/* Status Dropdown */}
              <label className="block font-semibold mt-4">{t("status")}</label>
              <select
                className="border p-2 bg-creamey w-full"
                value={modalStatus}
                disabled
                onChange={() => { }}
              >
                {[
                  "order_created",
                  "picked_up",
                  "in_progress",
                  "out_for_delivery",
                  "delivered",
                  "cancelled",
                  "returned",
                  "exception",
                  "investigation",
                  "awaiting_action",
                  "on_hold",
                  "pending",
                  "confirmed",
                  "shipped",
                ].map((status) => (
                  <option key={status} value={status}>
                    {status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                  </option>
                ))}
              </select>
              {/* Payment Dropdown */}
              <label className="block font-semibold mt-4">{t("payment")}</label>
              <select
                className="border bg-creamey p-2 w-full"
                value={modalPayment}
                disabled
                onChange={() => { }}
              >
                {["pending", "failed", "confirmed"].map((payment) => (
                  <option key={payment} value={payment}>
                    {payment}
                  </option>
                ))}
              </select>
              <p>
                <strong>{t("subtotal")}</strong>{" "}
                {selectedOrder.subTotal !== undefined
                  ? selectedOrder.subTotal.toFixed(2)
                  : "N/A"}{" "}
                {t("currency")}
              </p>
              <p>
                <strong>{t("total")}</strong>{" "}
                {selectedOrder.total !== undefined
                  ? selectedOrder.total.toFixed(2)
                  : "N/A"}{" "}
                {t("currency")}
              </p>
              <p>
                <strong>{t("createdAt")}</strong>{" "}
                {selectedOrder.createdAt
                  ? new Date(selectedOrder.createdAt).toLocaleString("en-EG", {
                    timeZone: "Africa/Cairo",
                  })
                  : "N/A"}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Modal for UploadDropzone */}
      {showUploader && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50"
          onClick={() => setShowUploader(false)}
        >
          <div
            className="bg-creamey p-6 rounded-lg shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Loading Overlay */}
            {isUploading && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-60 transition-opacity">
                <div className="bg-creamey rounded-2xl shadow-xl flex flex-col items-center px-8 py-8 min-w-[280px] animate-fadeIn">
                  <div className="animate-spin rounded-full h-14 w-14 border-t-4 border-lovely border-b-4 mb-4"></div>
                  <span className="text-lg text-lovely font-bold mb-2">
                    {t("hangTight")}
                  </span>
                  <span className="text-sm text-lovely/80 text-center mb-4">
                    {t("compressingImage")}
                  </span>
                </div>
              </div>
            )}
            <UploadDropzone
              endpoint="mediaUploader"
              onBeforeUploadBegin={handleComperession}
              onClientUploadComplete={(res) => {
                if (res && res[0] && res[0].url) {
                  setUserInfo((prev) => ({ ...prev, imageUrl: res[0].url }));
                  setShowUploader(false);
                }
              }}
              onUploadError={(error) => {
                console.error("Image upload failed:", error);
              }}
              appearance={{
                uploadIcon: "text-lovely",

                allowedContent: "text-lovely/90",
                button:
                  "bg-lovely text-creamey rounded-full px-6 py-2 font-bold hover:bg-lovely/80 transition hover:cursor-pointer",
                container: "flex text-lovely/80 flex-col items-center gap-4",
              }}
              className="w-64"
            />
            <button
              className="mt-4 text-lovely underline text-sm"
              onClick={() => setShowUploader(false)}
            >
              {t("cancel")}
            </button>
          </div>
        </div>
      )}
      <Dialog open={isPlaylistModalOpen} onOpenChange={setIsPlaylistModalOpen}>
        <DialogContent className="bg-creamey text-lovely max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{t("choosePlaylistTitle")}</DialogTitle>
            <p>
              {t("choosePlaylistNote")}
            </p>
          </DialogHeader>
          {loadingPlaylists ? (
            <div className="py-6 text-center">{t("loadingPlaylists")}</div>
          ) : playlistsError ? (
            <div className="py-6 text-center text-red-500">
              {playlistsError}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 ">
              {playlists.map((p) => (
                <div
                  key={p._id as string}
                  onClick={() => setSelectedPlaylistId(p._id as string)}
                  className={`cursor-pointer border rounded-lg overflow-hidden ${selectedPlaylistId === p._id
                      ? "border-pinkey border-8"
                      : "border-lovely"
                    }`}
                >
                  <div className="relative aspect-video">
                    <img
                      src={p.thumbnailUrl}
                      alt={p.title}
                      className="object-cover w-full h-full"
                    />
                  </div>
                  <div className="p-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-medium line-clamp-1">{p.title}</h3>
                      <span className="text-xs">
                        {p.videos?.length || 0}{" "}
                        {(p.videos?.length || 0) === 1 ? "video" : "videos"}
                      </span>
                    </div>
                    <p className="text-sm text-lovely/80 mt-1 line-clamp-2">
                      {Array.isArray(p.description)
                        ? p.description.join(" ")
                        : (p as any).description}
                    </p>
                  </div>
                </div>
              ))}
              {playlists.length === 0 && (
                <div className="col-span-2 text-center py-8">
                  {t("noPlaylists")}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <button
              className="px-6 py-2 border-2 border-lovely text-lovely rounded-2xl font-semibold"
              onClick={() => setIsPlaylistModalOpen(false)}
            >
              {t("cancel")}
            </button>
            <button
              disabled={!selectedPlaylistId || savingSelection}
              className="px-6 py-2 bg-lovely text-creamey rounded-lg font-semibold disabled:opacity-50"
              onClick={async () => {
                if (!selectedPlaylistId || savingSelection) return;
                setSavingSelection(true);
                try {
                  const res = await fetch(
                    "/api/subscriptions/allowed-playlists",
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ playlistId: selectedPlaylistId }),
                    }
                  );
                  if (res.ok) {
                    setIsPlaylistModalOpen(false);
                    router.push(`/playlists/${selectedPlaylistId}`);
                  }
                } finally {
                  setSavingSelection(false);
                }
              }}
            >
              {savingSelection ? t("saving") : t("confirm")}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default function AccountPageWithSuspense(props: any) {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <AccountPage {...props} />
    </Suspense>
  );
}
