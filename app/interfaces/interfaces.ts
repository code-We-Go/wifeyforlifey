import mongoose from "mongoose";

export interface CommentUser {
  _id?: string;
  username: string;
  firstName: string;
  lastName: string;
  imageURL?: string;
}

export interface VideoReply {
  _id: string;
  userId: CommentUser;
  username: string; // Kept for backward compatibility
  text: string;
  firstName?: string;
  lastName?: string;
  userImage?: string;
  likes?: (CommentUser | string)[]; // Array of users or user IDs who liked this reply
  createdAt: Date;
}

export interface VideoComment {
  _id?: string;
  userId: CommentUser;
  username: string; // Kept for backward compatibility
  text: string;
  firstName?: string;
  lastName?: string;
  userImage?: string;
  likes?: (CommentUser | string)[]; // Array of users or user IDs who liked this comment
  replies?: VideoReply[]; // Array of replies to this comment
  createdAt: Date;
}

export interface Video {
  _id?: string;
  title: string;
  description?: string;
  url: string;
  thumbnailUrl: string;
  isPublic: boolean;
  likes?: (CommentUser | string)[]; // Array of users or user IDs who liked the video
  comments?: VideoComment[]; // Array of comments
  playlistFolder?: string;
  createdAt: Date;
  updatedAt: Date;
  tags?: ("groom" | "bridesmaids")[]; // Array of tags (e.g., ["bride", "groom"])
  translations?: {
    ar?: {
      title?: string;
      description?: string;
    };
  };
}

export interface playlistFolder {
  _id?: string;
  name: string;   // e.g. "Behind the Scenes"
  slug: string;   // e.g. "behind-the-scenes"
  translations?: {
    ar?: {
      name?: string;
    };
  };
}
// types/Playlist.ts
export interface Playlist {
  _id?: string;
  title: string;
  description: string[];
  videos: Video[] | string[]; // Can be full Video objects or just IDs
  thumbnailUrl: string;
  isPublic: boolean;
  category?: string;
  tags?: string[];
  folders: playlistFolder[];          // ordered list of folders

  featured: boolean;
  createdAt: Date;
  updatedAt: Date;
  order?: number;
  translations?: {
    ar?: {
      title?: string;
      description?: string[];
      category?: string;
    };
  };
}

// Add VideoPlaylist type alias for compatibility
export type VideoPlaylist = Playlist;

// Add PlaylistFilters interface
export interface PlaylistFilters {
  category?: string;
  isPublic?: boolean;
  search?: string;
  sortBy?: string;
}

// Add video categories
export const videoCategories = [
  { id: "tutorials", name: "Tutorials" },
  { id: "lifestyle", name: "Lifestyle" },
  { id: "fashion", name: "Fashion" },
  { id: "beauty", name: "Beauty" },
  { id: "fitness", name: "Fitness" },
];

export interface Variant {
  price?: number;
  name: string;
  attributeName: string;
  attributes: attribute[]; // e.g., [{ name: "Color", value: "Black" }, { name: "Capacity", value: "2L" }]
  images: media[];
  mobImages?: media[];
  translations?: {
    ar?: {
      name?: string;
      attributeName?: string;
    };
  };
}

export interface Category {
  _id: string;
  categoryName: string;
  description: string;
  __v?: number; // optional if included in response
}

export interface SubCategory {
  _id: string;
  subCategoryName: string;
  description: string;
  categoryID: Category; // now a full object
  createdAt?: string;
  updatedAt?: string;
}

export type attribute = {
  name: string;
  price?: number;
  stock: number;
  sku?: string;
  lowStockThreshold?: number | null;
  lowStockAlertSent?: boolean;
  outOfStockAlertSent?: boolean;
  lastLowStockAlertAt?: string | Date;
  translations?: {
    ar?: {
      name?: string;
    };
  };
};

export type BundleComponent = {
  productId: string;
  variantName?: string;
  attributeName?: string;
  quantity: number;
};

export type PackageInventoryComponent = {
  productId: string;
  variantName?: string;
  attributeName?: string;
  quantity: number;
  edition?: "all" | "ar" | "en";
  onlyWhenGift?: boolean;
  outletMode?: "all" | "outlet_only" | "standard_only";
  onlyOnProcess?: ("new" | "renew" | "upgrade")[];
};
export type media = {
  url: string;
  type: mediaType;
};
export type mediaType = "image" | "video";

export type price = {
  local: number;
  global: number;
};
export interface Category {
  _id: string;
  categoryName: string;
  description: string;
  imageURL: string;
}
export interface Collection {
  _id: string;
  collectionName: string;
  description: string;
  imageURL: string;
  products?: string[];
}
// export interface SubCategory {
//   _id: string;
//   subCategoryName: string;
//   description: string;
//   categoryID: Category; // now a full object
//   createdAt?: string;
//   updatedAt?: string;
// }

export interface Product {
  _id: string;
  title: string;
  description: string;
  showInShop?: boolean;
  itemType?: "product" | "packaging" | "planner" | "gift_card" | "addon";
  bundleComponents?: BundleComponent[];
  price: price;
  comparedPrice: number;
  order?: number;
  // subCategoryID: mongoose.Types.ObjectId;
  subCategoryID: SubCategory; // now a full object
  variations: Variant[];
  productDimensions: string[];
  productDetails: string[];
  productCare: string[];
  season: string;
  featured: boolean;
  ratings: number;
  translations?: {
    ar?: {
      title?: string;
      description?: string;
      productDimensions?: string[];
      productDetails?: string[];
      productCare?: string[];
      season?: string;
    };
  };
}

export type AddProductType = Omit<Product, "_id">;

export interface Newsletters {
  name: string;
  number: string;
  _id: string;
}

export interface ImageVariant {
  image: string;
  color: string;
}
export interface Size {
  //   type:string;
  name: string;
  stock: number;
}
export interface CartItem {
  productId: string;
  productName: string;
  price: number;
  attributes: attribute;
  variant: Variant;
  quantity: number;
  imageUrl: string;
  collections?: string[];
}

export interface SubscriptionCartItem {
  cartItemId: string;
  packageId: string;
  packageName: string;
  packageNameAr?: string;
  categoryName: string;
  tier: "full" | "mini";
  price: number;
  discountedFrom?: number;
  duration: number;
  saving?: string;
  imageUrl: string;
  quantity: number;
  edition?: "ar" | "en";
  editionName?: string;
  isOutlet?: boolean;
}


export type FeaturedProduct = Omit<CartItem, "id" | "quantity">;

//   export interface FeaturedProduct
//   {
//    productId: string,
//    productName: string,
//    price: number,
//    imageUrl: string,
//    color:string
//   }
export interface User {
  email: string;
  userId: string;
  userCountry: string;
  firstName: string;
  lastName: string;
  title: string;
  phoneNumber: string;
  address: string;
  deviceType: string;
  deviceBrand?: string;
  deviceModel?: string;
  browserName?: string;
  browserVersion?: string;
  osName?: string;
  osVersion?: string;
  // phoneCode:string;
  dob: string;
}
export interface IOrder {
  _id: string;
  email: string;
  orderID?: string;
  country?: string;
  firstName?: string;
  lastName?: string;
  address?: string;
  apartment?: string;
  postalZip?: string;
  city?: string;
  state?: string;
  phone?: string;
  cash?: "card" | "cash" | "instapay";
  cart?: CartItem[]; // Assuming CartItem interface exists
  subTotal?: number;
  total?: number;
  currency?: string;
  status?: "order_created" | "picked_up" | "in_progress" | "out_for_delivery" | "delivered" | "cancelled" | "returned" | "exception" | "investigation" | "awaiting_action" | "on_hold" | "pending" | "confirmed" | "shipped";
  payment?: "pending" | "failed" | "confirmed";
  shipmentID?: string; // Bosta shipment ID
  deliveryPromiseDate?: string; // Bosta estimated delivery date
  isPreOrder?: boolean;
  isOutlet?: boolean;
  edition?: "ar" | "en";
  editionName?: string;
  billingCountry?: string;
  billingFirstName?: string;
  billingState?: string;
  billingLastName?: string;
  billingAddress?: string;
  billingApartment?: string;
  billingPostalZip?: string;
  billingCity?: string;
  billingPhone?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
export interface ShippingZone {
  _id: string;
  zone_name: string;
  zone_rate: price;
  localGlobal: "local" | "global";
  states: string[];
  countries: string[];
}

export interface PackageCard {
  image: string;
  points: string[];
  translations?: {
    ar?: {
      points?: string[];
    };
  };
}

export interface PackageItem {
  value: string;
  included: boolean;
  translations?: {
    ar?: {
      value?: string;
    };
  };
}

export interface SupportCard {
  id: number;
  title: string;
  description: string[];
  imagePath: string;
  enable?: boolean;
  translations?: {
    ar?: {
      title?: string;
      description?: string[];
    };
  };
}

export interface PackageVariant {
  price: number;
  discountedFrom?: number;
  duration: number;
  saving?: string;
  translations?: {
    ar?: {
      price?: number;
      discountedFrom?: number;
      saving?: string;
    };
  };
}

export interface ComparisonFeature {
  feature: string;
  fullValue: string;
  miniValue: string;
  translations?: {
    ar?: {
      feature?: string;
      fullValue?: string;
      miniValue?: string;
    };
  };
}

export interface Ipackage {
  _id?: string;
  slug?: string;
  name: string;
  imgUrl: string; // Main image (keeping for backward compatibility)
  images: string[]; // Array of image URLs
  arabicImgUrl?: string;
  arabicImages?: string[];
  enableArabicEdition?: boolean;
  enableOutlet?: boolean;
  outletDiscountPercent?: number;
  outletImages?: string[];
  mobMainImage?: string;
  mobImages?: string[];
  price: number;
  discountedFrom?: number;
  duration: number;
  saving?: string;
  cost?: number;
  variants?: PackageVariant[];
  renewals?: { price: number, duration: number }[];
  items: PackageItem[];
  notes: string[];
  cards: PackageCard[]; // Array of cards with image and points
  active: boolean;
  partOf?: string;
  tier?: "mini" | "full";
  supportCards?: SupportCard[]; // Support/feature cards shown on the package page
  packagePlaylists?: string[]; // Playlist IDs included in this package
  accessAllPlaylists?: boolean; // If true, package grants access to all packagePlaylists
  packageInspos?: string[]; // Inspo IDs included in this package
  accessAllInspos?: boolean; // If true, package grants access to all packageInspos
  packagePartners?: string[]; // Partner IDs included in this package
  accessAllPartners?: boolean; // If true, package grants access to all packagePartners
  packageProducts?: any[]; // Products associated with this package
  inventoryComponents?: PackageInventoryComponent[]; // Inventory BOM consumed on package purchase
  subSubscriptionSlots?: { role: "groom" | "bridesmaids"; maxCount: number }[];
  comparisonFeatures?: ComparisonFeature[];
  heroTitle?: string;
  heroSubtitle?: string;
  badgeLabel?: string;
  calloutBadge?: string;
  calloutTitle?: string;
  calloutDescription?: string;
  translations?: {
    ar?: {
      name?: string;
      price?: number;
      discountedFrom?: number;
      partOf?: string;
      saving?: string;
      notes?: string[];
      badgeLabel?: string;
      calloutBadge?: string;
      calloutTitle?: string;
      calloutDescription?: string;
      heroTitle?: string;
      heroSubtitle?: string;
      imgUrl?: string;
      images?: string[];
    };
  };
}

export interface ISubscription {
  _id?: string;
  paymentID: string;
  packageID?: any;
  email?: string;
  process?: "upgrade" | "renew" | "new";
  isPreOrder?: boolean;
  isOutlet?: boolean;
  edition?: "ar" | "en";
  editionName?: string;
  deliveryPromiseDate?: string; // Bosta estimated delivery date
  subscribed?: boolean;
  selectedDuration?: number;
  redeemedLoyaltyPoints?: number;
  appliedDiscount?: string;
  appliedDiscountAmount?: number;
  // User information
  firstName?: string;
  lastName?: string;
  phone?: string;
  whatsAppNumber?: string;
  // Gift information
  isGift?: boolean;
  giftRecipientEmail?: string;
  specialMessage?: string;
  // Lovely Bride's address information
  country?: string;
  address?: string;
  apartment?: string;
  city?: string;
  state?: string;
  postalZip?: string;
  // Billing information
  billingCountry?: string;
  billingFirstName?: string;
  billingLastName?: string;
  billingState?: string;
  billingAddress?: string;
  billingApartment?: string;
  billingPostalZip?: string;
  billingCity?: string;
  billingPhone?: string;
  // Payment information
  total?: number;
  subTotal?: number;
  shipping?: number;
  currency?: string;
  expiryDate?: Date;
  // Bosta shipping information
  bostaCity?: string;
  bostaCityName?: string;
  bostaZone?: string;
  bostaZoneName?: string;
  bostaDistrict?: string;
  bostaDistrictName?: string;
  shipmentID?: string;
  status?:
  | "order_created"
  | "picked_up"
  | "in_progress"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "returned"
  | "exception"
  | "investigation"
  | "awaiting_action"
  | "on_hold"
  | "pending"
  | "confirmed"
  | "shipped";
  cart?: CartItem[];
  createdAt?: Date;
  updatedAt: Date;
}

export interface ILoyaltyTransaction {
  _id?: string;
  userId: string; // or mongoose.Types.ObjectId
  type: "earn" | "spend";
  reason: string;
  amount: number;
  timestamp: Date;
  bonusID?: ILoyaltyBonus;
  createdAt: Date; // optional, if related to a reward redemption
}

export interface ILoyaltyBonus {
  _id?: string;
  title: string;
  description: string;
  bonusPoints: number;
  active: boolean;
}
export interface INotification {
  _id: string;
  userId: {
    _id: string;
    firstName: string;
    lastName: string;
    imageURL?: string;
  };
  link: string;
  actionType: "like" | "comment" | "reply" | string;
  targetType: string;
  read: boolean;
  createdAt: string;
  content?: string;
}

export interface IAccountFeature extends mongoose.Document {
  featureKey: string;
  label: string;
  accessType: "free" | "subscription";
  requiredPackages: mongoose.Types.ObjectId[];
  // enabled: boolean;
  // order: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface Blog {
  _id: string;
  title: string;
  slug: string;
  content: string;
  excerpt: string;
  featuredImage?: string;
  status: "draft" | "published" | "archived";
  tags: string[];
  categories: string[];
  publishedAt?: string;
  viewCount: number;
  mobileViewCount?: number;
  webViewCount?: number;
  featured: boolean;
  createdAt: string;
  readingTime: number;
  formattedPublishDate?: string;
}
