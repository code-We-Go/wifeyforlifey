"use client";

import { Link } from "@/i18n/routing";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useContext } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useCart } from "@/providers/CartProvider";
import { INotification } from "@/app/interfaces/interfaces";
import { wishListContext } from "@/app/context/wishListContext";
import { GiAmpleDress } from "react-icons/gi";
import { IoIosBowtie } from "react-icons/io";


// import { Toolbox } from "lucide-react";

import {
  ShoppingBag,
  Heart,
  User,
  Menu,
  X,
  Search,
  ListVideo,
  Store,
  VenetianMask,
  Club,
  PartyPopper,
  TicketPercent,
  UserCircle,
  Music,
  Gift,
  Settings,
  LogOut,
  BookOpenText,
  Bell,
  MessageCircle,
  Reply,
  ChevronDown,
  ChevronUp,
  CalendarDays,
  Wrench,
  Boxes,
  Shirt,
  Gem,
  BookHeart,
  Building2
} from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { thirdFont } from "@/fonts";
import { useAuth } from "@/hooks/useAuth";
import LanguageSwitcher from "@/components/shared/LanguageSwitcher";

const navigation = [
  { name: "Home", href: "/" },
  // { name: "Experience", href: "/club" },
  { name: "Playlists", href: "/playlists" },
  { name: "Shop", href: "/shop" },
  {
    name: "Tools kit",
    href: "#",
    icon: <Wrench />,
    items: [
      { name: "Blogs", href: "/blogs", icon: <BookOpenText /> },
      { name: "Timeline Bestie", href: "/wedding-timeline", icon: <CalendarDays /> },
      { name: "Join as Vendor", href: "/vendors/join", icon: <Building2 /> },
    ]
  },
  { name: "About", href: "/about" },
];
const leftNavigation = [
  // { name: "Home", href: "/",icon:<ShoppingBag/> },
  { name: "Planners", href: "/shop?tab=subscriptions", icon: <BookHeart /> },
  { name: "Playlists", href: "/playlists", icon: <ListVideo /> },
  { name: "Shop", href: "/shop", icon: <Store /> },
  { name: "About", href: "/about", icon: <VenetianMask /> },
];
const rightNavigation = [
  {
    name: "Tools kit",
    href: "#",
    icon: <Wrench />,
    items: [
      { name: "Blogs", href: "/blogs", icon: <BookOpenText /> },
      { name: "Timeline Bestie", href: "/wedding-timeline", icon: <CalendarDays /> },
      { name: "Join as Vendor", href: "/vendors/join", icon: <Building2 /> },
    ]
  },
  { name: "Wishlist", href: "/wishlist", icon: <Heart /> },
  { name: "Cart", href: "/cart", icon: <ShoppingBag /> },
];

const accountItems = [
  { icon: UserCircle, label: "Profile", href: "/account" },
  // { icon: Heart, label: 'Wishlist', href: '/account/wishlist' },
  // { icon: ShoppingBag, label: 'Orders', href: '/account/orders' },
  // { icon: Music, label: 'Playlists', href: '/account/playlists' },
  // { icon: Gift, label: 'Loyalty Points', href: '/account/loyalty' },
  // { icon: Settings, label: 'Settings', href: '/account/settings' },
];

export default function Header() {
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const tTheme = useTranslations("theme");
  const tHeader = useTranslations("header");
  const locale = useLocale();
  const isArabic = locale === "ar";

  const getNavLabel = (name: string) => {
    switch (name) {
      case "Home": return tNav("home");
      case "Shop": return tNav("shop");
      case "Planners": return tNav("planners");
      case "Playlists": return tNav("playlists");
      case "About": return tNav("about");
      case "Tools kit": return tNav("toolskit");
      case "Blogs": return tNav("blogs");
      case "Timeline Bestie": return tNav("timelineBestie");
      case "Join as Vendor": return tNav("joinVendor");
      case "Wishlist": return tCommon("wishlist");
      case "Cart": return tCommon("cart");
      case "Profile": return tCommon("profile");
      default: return name;
    }
  };

  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isGroomTheme = theme === "groom";

  const { isAuthenticated, user, loading, logout } = useAuth();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isMobileAccountOpen, setIsMobileAccountOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  // Toolkits State
  const [isToolkitsOpen, setIsToolkitsOpen] = useState(false);
  const [isToolkitsHovering, setIsToolkitsHovering] = useState(false);
  const [isMobileToolkitsExpanded, setIsMobileToolkitsExpanded] = useState(false);

  const pathname = usePathname();
  const router = useRouter();
  const { totalItems, openCart } = useCart();
  const { wishList } = useContext(wishListContext);
  const [isVisible, setIsVisible] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);
  const [notifications, setNotifications] = useState<INotification[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotifications = async () => {
    if (!isAuthenticated) return;
    setLoadingNotifications(true);
    try {
      const response = await fetch("/api/notifications");
      if (response.ok) {
        const data = await response.json();
        setNotifications(data.notifications || []);

        // Check if there are any unread notifications
        const hasUnread = data.notifications.some(
          (notification: { read: boolean }) => !notification.read
        );
        setHasUnreadNotifications(hasUnread);

        // Count unread notifications
        const count = data.notifications.filter(
          (notification: { read: boolean }) => !notification.read
        ).length;
        setUnreadCount(count);
      }
    } catch (error) {
      console.error("Error fetching notifications:", error);
    } finally {
      setLoadingNotifications(false);
    }
  };

  // Function to mark all notifications as read
  const markAllNotificationsAsRead = async () => {
    try {
      const response = await fetch("/api/notifications", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ markAll: true }),
      });

      if (response.ok) {
        // Update local state
        setNotifications((prevNotifications) =>
          prevNotifications.map((notification: any) => ({
            ...notification,
            read: true,
          }))
        );
        setHasUnreadNotifications(false);
        setUnreadCount(0);
      }
    } catch (error) {
      console.error("Error marking all notifications as read:", error);
    }
  };

  // Fetch notifications on component mount
  useEffect(() => {
    if (isAuthenticated) {
      fetchNotifications();
    }
  }, [isAuthenticated]);

  // Fetch notifications when modal opens
  useEffect(() => {
    if (isNotificationsOpen && isAuthenticated) {
      fetchNotifications();
    }
  }, [isNotificationsOpen, isAuthenticated]);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 128);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (pathname === "/club" || pathname === "/shop") {
        if (currentScrollY > 128) {
          // Scrolling down, hide header
          setIsVisible(false);
        } else {
          // Scrolling up, show header
          setIsVisible(true);
        }
      } else if (currentScrollY > lastScrollY && currentScrollY > 128) {
        // Scrolling down, hide header
        setIsVisible(false);
      } else {
        // Scrolling up, show header
        setIsVisible(true);
      }
      setLastScrollY(currentScrollY);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, [lastScrollY, pathname]);

  // Add effect to close account dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Element;
      if (!target.closest(".account-dropdown")) {
        setIsAccountOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Add timeout for hover behavior
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;

    if (!isHovering && window.innerWidth >= 768) {
      timeoutId = setTimeout(() => {
        setIsAccountOpen(false);
      }, 150); // Small delay to allow moving mouse to dropdown
    }

    return () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [isHovering]);

  // Add timeout for Toolkits hover behavior
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;

    if (!isToolkitsHovering && window.innerWidth >= 768) {
      timeoutId = setTimeout(() => {
        setIsToolkitsOpen(false);
      }, 150); // Small delay to allow moving mouse to dropdown
    }

    return () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    };
  }, [isToolkitsHovering]);

  const handleLinkClick = () => {
    setIsMobileMenuOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    setIsMobileMenuOpen(false);
  };

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full transition-all duration-300 ease-in-out",
        isVisible
          ? "translate-y-0"
          : "-translate-y-32 md:-translate-y-72 2xl:-translate-y-80"
        // isScrolled ? "bg-lovely/50 backdrop-blur-md shadow-sm" : "bg-lovely",
        // isVisible ? "translate-y-0" : "-translate-y-16 md:-translate-y-32"
      )}
    >
      {/* Upper small line above the header */}
      {/* <div className="w-full bg-lovely border-b border-creamey/20 text-creamey relative z-50">

      </div> */}

      <div
        className={`
              ${isScrolled
            ? "bg-lovely/50 backdrop-blur-md shadow-sm"
            : "bg-lovely"
          }

        mx-auto ${thirdFont.className} text-6xl font-semibold relative z-50`}
      >
        <div className="container-custom hidden  mx-auto border-b border-white/40 md:flex items-center justify-end gap-3 py-1.5 px-4 md:px-8">
          {/* Theme Toggle */}
          {mounted && (
            <div
              className="flex items-center border border-creamey/30 bg-creamey/10 rounded-full p-0.5"
              style={{ fontFamily: 'var(--font-inter)' }}
            >
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer",
                  !isGroomTheme
                    ? "bg-creamey text-lovely shadow-sm font-semibold"
                    : "text-creamey hover:bg-creamey/20"
                )}
                title="Bride Theme"
              >
                <GiAmpleDress className="w-3.5 h-3.5" />
                <span>{tTheme("bride")}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme("groom")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer",
                  isGroomTheme
                    ? "bg-creamey text-lovely shadow-sm font-semibold"
                    : "text-creamey hover:bg-creamey/20"
                )}
                title="Groom Theme"
              >
                <IoIosBowtie className="w-3.5 h-3.5" />
                <span>{tTheme("groom")}</span>
              </button>
            </div>
          )}

          {/* Language Switcher */}
          {mounted && <LanguageSwitcher />}
        </div>
        <div className="flex h-16 md:h-20 py-4 items-center justify-center gap-8 xl:gap-16">
          {/* Desktop Navigation */}
          <nav className="hidden  text-lovely justify-center items-center md:flex px-2 ">
            {leftNavigation.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className={cn(
                  " text-base font-medium  transition-colors hover:text-red-900",
                  pathname === item.href ? "text-red-900 " : "text-creamey"
                )}
              >
                <div className={cn("flex border-s-2 border-creamey flex-col gap-2 items-center justify-center", isArabic ? "md:px-1 lg:px-2 xl:px-4" : "md:px-2 lg:px-4 xl:px-8")}>
                  {item.icon}
                  {getNavLabel(item.name)}
                </div>
              </Link>
            ))}
            {/* Logo */}

            <div className="flex flex-col items-center justify-center border-x-2 lg:flex-shrink-0 border-creamey px-8 lg:px-16 gap-1">
              <Link
                href="/"
                className="flex items-center justify-center"
              >
                <Image
                  className="aspect-auto"
                  alt="logo"
                  width={200}
                  height={150}
                  src={"/cristmas/logo.png"}
                  // src={"/logo/WifeyforLifeyPrimaryLogoCream.png"}
                // src={"/birthday/birthdayLogo.png"}
                />
              </Link>
            </div>
            {rightNavigation.map((item) => (
              item.items ? (
                <div key={item.name} className="relative z-50">
                  <button
                    className={cn(
                      "flex border-e-2 border-creamey flex-col gap-2 items-center justify-center text-base font-medium transition-colors hover:text-red-900 bg-transparent cursor-pointer",
                      isArabic ? "md:px-1 lg:px-2 xl:px-4" : "md:px-2 lg:px-4 xl:px-8",
                      isToolkitsOpen ? "text-red-900" : "text-creamey"
                    )}
                    onClick={() => setIsToolkitsOpen(!isToolkitsOpen)}
                    onMouseEnter={() => {
                      if (window.innerWidth >= 768) {
                        setIsToolkitsHovering(true);
                        setIsToolkitsOpen(true);
                      }
                    }}
                    onMouseLeave={() => {
                      if (window.innerWidth >= 768) {
                        setIsToolkitsHovering(false);
                      }
                    }}
                  >
                    {item.icon}
                    {getNavLabel(item.name)}
                  </button>

                  {/* Toolkits Dropdown */}
                  {isToolkitsOpen && (
                    <div
                      className="absolute end-0 top-full mt-2 w-56 p-2 bg-creamey border text-lovely border-lovely/80 rounded-lg shadow-lg"
                      onMouseEnter={() => {
                        if (window.innerWidth >= 768) setIsToolkitsHovering(true);
                      }}
                      onMouseLeave={() => {
                        if (window.innerWidth >= 768) setIsToolkitsHovering(false);
                      }}
                    >
                      {item.items.map((subItem) => (
                        <Link
                          key={subItem.name}
                          href={subItem.href}
                          className={cn(
                            "flex items-center px-4 py-3 text-sm font-medium hover:bg-lovely/10 rounded-md transition-colors",
                            pathname === subItem.href ? "text-red-900 bg-lovely/5" : "text-lovely"
                          )}
                          onClick={() => setIsToolkitsOpen(false)}
                        >
                          {subItem.icon && (
                            <span className="me-3 [&>svg]:h-4 [&>svg]:w-4">{subItem.icon}</span>
                          )}
                          {getNavLabel(subItem.name)}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                item.name === "Cart" ? (
                  <button
                    key={item.name}
                    onClick={openCart}
                    className={cn(
                      "text-base font-medium transition-colors hover:text-red-900 bg-transparent border-0 cursor-pointer",
                      "text-creamey"
                    )}
                  >
                    <div className={cn("flex border-e-2 border-creamey flex-col gap-2 items-center justify-center relative", isArabic ? "md:px-1 lg:px-2 xl:px-4" : "md:px-2 lg:px-4 xl:px-8")}>
                      {item.icon}
                      {getNavLabel(item.name)}
                      {totalItems > 0 && (
                        <span className="absolute top-2 right-2 md:right-4 lg:right-6 bg-red-500 text-creamey text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                          {totalItems}
                        </span>
                      )}
                    </div>
                  </button>
                ) : (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={cn(
                      "text-base font-medium transition-colors hover:text-red-900",
                      pathname === item.href ? "text-red-900 " : "text-creamey"
                    )}
                  >
                    <div className={cn("flex border-e-2 border-creamey flex-col gap-2 items-center justify-center", isArabic ? "md:px-1 lg:px-2 xl:px-4" : "md:px-2 lg:px-4 xl:px-8")}>
                      {item.icon}
                      {getNavLabel(item.name)}
                    </div>
                  </Link>
                )
              )
            ))}

            {/* Account with custom dropdown that works on both desktop and touch devices */}
            <div className="relative account-dropdown">
              <button
                type="button"
                className="flex md:px-2 text-creamey hover:text-red-900 lg:px-4 xl:px-8 border-e-2 border-creamey flex-col gap-2 items-center justify-center cursor-pointer bg-transparent border-0"
                aria-label="Account"
                onClick={() => setIsAccountOpen(!isAccountOpen)}
                onMouseEnter={() => {
                  // On desktop, show on hover
                  if (window.innerWidth >= 768) {
                    setIsHovering(true);
                    setIsAccountOpen(true);
                  }
                }}
                onMouseLeave={() => {
                  // On desktop, set hovering to false (dropdown will close after delay)
                  if (window.innerWidth >= 768) {
                    setIsHovering(false);
                  }
                }}
              >
                <User />
                <span className="text-base font-medium">{tCommon("profile")}</span>
              </button>

              {/* Dropdown Content */}
              {isAccountOpen && (
                <div
                  className="absolute end-0 top-full mt-2 w-64 p-0 bg-creamey border text-lovely border-lovely/80 rounded-lg shadow-lg z-50"
                  onMouseEnter={() => {
                    // Keep dropdown open when hovering over content
                    if (window.innerWidth >= 768) {
                      setIsHovering(true);
                    }
                  }}
                  onMouseLeave={() => {
                    // Close dropdown when leaving content
                    if (window.innerWidth >= 768) {
                      setIsHovering(false);
                    }
                  }}
                >
                  <div className="p-4">
                    <nav className="space-y-1">
                      {isAuthenticated ? (
                        accountItems.map((item) => (
                          <Link
                            key={item.href}
                            href={item.href}
                            className="flex items-center px-3 py-2 text-sm font-medium text-lovely hover:underline rounded-md group transition-colors"
                            onClick={() => setIsAccountOpen(false)}
                          >
                            <item.icon className="me-3 h-4 w-4 text-lovely " />
                            {getNavLabel(item.label)}
                          </Link>
                        ))
                      ) : (
                        <div></div>
                      )}

                      {isAuthenticated ? (
                        <div className="border-t border-gray-200 mt-2 pt-2">
                          <button
                            className="w-full flex items-center px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-md group transition-colors"
                            onClick={() => {
                              handleLogout();
                              setIsAccountOpen(false);
                            }}
                          >
                            <LogOut className="me-3 h-4 w-4 text-red-400 group-hover:text-red-500" />
                            {tCommon("logout")}
                          </button>
                        </div>
                      ) : (
                        <div className="">
                          <Link
                            href={"/login"}
                            className="w-full flex items-center px-3 py-2 text-sm font-medium text-lovely hover:underline rounded-md group transition-colors"
                            onClick={() => setIsAccountOpen(false)}
                          >
                            {tCommon("signIn")}
                          </Link>
                          <Link
                            href={"/register"}
                            className="w-full flex items-center px-3 py-2 text-sm font-medium text-lovely hover:underline rounded-md group transition-colors"
                            onClick={() => setIsAccountOpen(false)}
                          >
                            {tCommon("signUp")}
                          </Link>
                        </div>
                      )}
                    </nav>
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Desktop Action Buttons */}
          {/* <div className="hidden md:flex items-center space-x-4">
            <Button variant="ghost" size="icon" aria-label="Search">
              <Search className="h-5 w-5" />
            </Button>
            <Link href="/wishlist">
              <Button variant="ghost" size="icon" aria-label="Wishlist">
                <Heart className="h-5 w-5" />
              </Button>
            </Link>
            <Link href="/cart">
              <Button variant="ghost" size="icon" aria-label="Cart" className="relative">
                <ShoppingBag className="h-5 w-5" />
                {totalItems > 0 && (
                  <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-xs w-5 h-5 rounded-full flex items-center justify-center">
                    {totalItems}
                  </span>
                )}
              </Button>
            </Link>
            <Link href="/account">
              <Button variant="ghost" size="icon" aria-label="Account">
                <User className="h-5 w-5" />
              </Button>
            </Link>
          </div> */}

          {/* Mobile Menu Toggle */}
          <div className="flex w-full justify-between md:hidden items-center text-creamey px-4">
            <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
              <SheetTrigger asChild className="">
                <Button variant="ghost" size="icon">
                  <Menu className="h-6 w-6" />
                </Button>
              </SheetTrigger>
              <SheetTitle className="hidden">test</SheetTitle>
              <SheetContent
                side={isArabic ? "right" : "left"}
                className="w-[300px] bg-lovely text-creamey sm:w-[400px]"
              >
                <div
                  className={`${thirdFont.className} flex flex-col h-full py-6 `}
                >
                  <div className="flex items-center justify-between mb-8">
                    <Link
                      href="/"
                      className="font-display text-xl font-bold"
                      onClick={handleLinkClick}
                    >
                      <Image
                        className="aspect-auto h-14 w-auto object-contain"
                        alt="logo"
                        width={200}
                        height={150}
                        src={"/cristmas/logo.png"}
                        // src={
                        //   "/logo/WifeyforLifeyPrimaryLogowithSloganCream.png"
                        // }
                      // src={"/birthday/birthdayLogo.png"}
                      />
                    </Link>
                  </div>
                  <nav className="flex flex-col space-y-6">
                    {/* Mobile Theme Toggle */}
                    {mounted && (
                      <div className="flex items-center w-full max-w-[200px] border border-creamey/30 bg-creamey/10 rounded-full p-1 " style={{ fontFamily: 'var(--font-inter)' }}>
                        <button
                          onClick={() => setTheme("light")}
                          className={cn(
                            "flex flex-1 items-center justify-center gap-1 px-3 py-2 rounded-full text-sm font-medium transition-all",
                            !isGroomTheme ? "bg-creamey text-lovely shadow-md" : "text-creamey hover:bg-creamey/20"
                          )}
                        >
                          <GiAmpleDress className="w-4 h-4" />
                          <span>{tTheme("bride")}</span>
                        </button>
                        <button
                          onClick={() => setTheme("groom")}
                          className={cn(
                            "flex flex-1 items-center justify-center gap-1 px-3 py-2 rounded-full text-sm font-medium transition-all",
                            isGroomTheme ? "bg-creamey text-lovely shadow-md" : "text-creamey hover:bg-creamey/20"
                          )}
                        >
                          <IoIosBowtie className="w-4 h-4" />

                          <span>{tTheme("groom")}</span>
                        </button>
                      </div>
                    )}
                    {/* Mobile Language Switcher */}
                    {mounted && (
                      <div className="pt-0">
                        <LanguageSwitcher variant="mobile" />
                      </div>
                    )}

                    {navigation.map((item) => (
                      item.items ? (
                        <div key={item.name} className="flex flex-col space-y-2">
                          <button
                            className="text-xl font-medium hover:underline transition duration-300 text-creamey text-start flex items-center justify-between w-full"
                            onClick={() => setIsMobileToolkitsExpanded(!isMobileToolkitsExpanded)}
                          >
                            {getNavLabel(item.name)}
                            {isMobileToolkitsExpanded ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                          </button>

                          {/* Sub-items */}
                          {isMobileToolkitsExpanded && (
                            <div className="flex flex-col space-y-3 ps-4 ms-2">
                              {item.items.map(subItem => (
                                <Link
                                  key={subItem.name}
                                  href={subItem.href}
                                  className={cn(
                                    "text-lg hover:underline transition duration-300",
                                    pathname === subItem.href ? "underline" : "text-creamey"
                                  )}
                                  onClick={handleLinkClick}
                                >
                                  {getNavLabel(subItem.name)}
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <Link
                          key={item.name}
                          href={item.href}
                          className={cn(
                            "text-xl font-medium  hover:underline transition duration-300",
                            pathname === item.href ? "underline" : "text-creamey"
                          )}
                          onClick={handleLinkClick}
                        >
                          {getNavLabel(item.name)}
                        </Link>
                      )
                    ))}

                  </nav>
                  <div className="mt-auto text-lg space-y-4">
                    <Link
                      href="/cart"
                      className="flex items-center gap-2"
                      onClick={handleLinkClick}
                    >
                      <ShoppingBag className="h-5 w-5" />
                      <span>{tCommon("cart")}</span>
                      {totalItems > 0 && (
                        <span className="bg-red-500 text-creamey text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                          {totalItems}
                        </span>
                      )}
                    </Link>

                    <Link
                      href="/wishlist"
                      className="flex items-center gap-2"
                      onClick={handleLinkClick}
                    >
                      <Heart className={cn("h-5 w-5")} />
                      <span>{tCommon("wishlist")}</span>
                    </Link>

                    <Link
                      href="/account"
                      className="flex items-center gap-2"
                      onClick={handleLinkClick}
                    >
                      <User className="h-5 w-5" />
                      <span>{tCommon("profile")}</span>
                    </Link>
                    {isAuthenticated && (
                      <button
                        className="w-full flex items-center gap-2 py-2 text-creamey hover:underline rounded-md group transition-colors"
                        onClick={handleLogout}
                      >
                        <LogOut className=" h-5 w-5 " />
                        {tCommon("logout")}
                      </button>
                    )}
                  </div>
                </div>
              </SheetContent>
            </Sheet>
            <Link
              href="/"
              className="flex items-center justify-center py-1 px-2 max-h-full"
            >
              <Image
                className="aspect-auto h-12 max-h-12 w-auto object-contain"
                alt="logo"
                width={160}
                height={120}
                src={"/cristmas/mobile.png"}
                // src={"/logo/WifeyforLifeyPrimaryLogoCream.png"}
              // src={"/birthday/birthdayLogo.png"}
              />
            </Link>
            <div className="me-2 gap-4 flex">
              {isAuthenticated ? (
                <div
                  className="relative cursor-pointer"
                  onClick={() => {
                    // Mark all notifications as read
                    if (unreadCount > 0) {
                      markAllNotificationsAsRead();
                    }
                    // Open the notifications modal
                    setIsNotificationsOpen(true);
                  }}
                >
                  <Bell className="text-creamey" />
                  {unreadCount > 0 && (
                    <div className="absolute -top-1 -left-2 bg-creamey rounded-full w-5 h-5 border text-lovely border-lovely flex items-center justify-center text-xs font-bold">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="cursor-pointer"
                  onClick={() => setIsMobileAccountOpen(true)}
                >
                  <User className="text-creamey" />
                </div>
              )}
              <button onClick={openCart} className="bg-transparent border-0 cursor-pointer relative">
                <ShoppingBag />
                {totalItems > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-creamey text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                    {totalItems}
                  </span>
                )}
              </button>
            </div>
            {/* <Link href="/cart" className="relative mr-4">
              <Button variant="ghost" size="icon" aria-label="Cart">
                <ShoppingBag className="h-5 w-5" />
                {totalItems > 0 && (
                  <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-xs w-5 h-5 rounded-full flex items-center justify-center">
                    {totalItems}
                  </span>
                )}
              </Button>
            </Link> */}
          </div>
        </div>
      </div>
      {/* Birthday Decoration */}
      {/* <div className="w-full max-md:hidden absolute top-full left-0 z-40 pointer-events-none">
        <Image
          src="/birthday/header.png"
          alt="Birthday Decoration"
          width={1925}
          height={192}
          className="w-full h-auto object-contain"
          priority
        />
      </div> */}

      {/* <div className="block md:hidden w-full absolute top-full left-0 -mt-0 z-40 pointer-events-none">
        <Image
          src="/birthday/headermob.png"
          alt="Christmas Decoration"
          width={1920}
          height={100}
          className="w-full h-auto"
        />
      </div> */}
      {/* Christmas Decoration - Desktop */}
      <div className="hidden bg-transparent md:flex w-full absolute top-full left-0 -mt-14 z-40 pointer-events-none">
        <Image
          src="/cristmas/kharb2FullDesktop.png"
          alt="Christmas Decoration"
          width={1920}
          height={100}
          className="w-full h-auto object-contain"
        />
      </div>
      {/* Christmas Decoration - Mobile */}
      <div className="block md:hidden w-full absolute top-full left-0 -mt-10 z-40 pointer-events-none">
        <Image
          src="/cristmas/kharb2Long.png"
          alt="Christmas Decoration"
          width={1920}
          height={100}
          className="w-full h-auto"
        />
      </div>
      {/* Notifications Modal */}
      <Dialog open={isNotificationsOpen} onOpenChange={setIsNotificationsOpen}>
        <DialogContent className="sm:max-w-md bg-creamey">
          <DialogHeader>
            <DialogTitle className="text-lovely">{tHeader("notifications")}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[70vh] overflow-y-auto">
            {loadingNotifications ? (
              <div className="space-y-4">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="flex items-start space-x-3 p-3 rounded-lg bg-gray-50 animate-pulse"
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
                <p className="text-gray-500">{tHeader("noNotifications")}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {notifications.map((notification) => (
                  <div
                    key={notification._id}
                    className={`border rounded-lg overflow-hidden ${notification.read ? "border-gray-200" : "border-lovely"
                      } cursor-pointer hover:bg-gray-100 transition-colors`}
                    onClick={async () => {
                      // Mark notification as read if it's not already
                      if (!notification.read) {
                        try {
                          const response = await fetch(
                            `/api/notifications/${notification._id}/read`,
                            {
                              method: "PUT",
                              headers: {
                                "Content-Type": "application/json",
                              },
                            }
                          );

                          if (response.ok) {
                            // Update local state to mark as read
                            setNotifications(
                              notifications.map((n) =>
                                n._id === notification._id
                                  ? { ...n, read: true }
                                  : n
                              )
                            );

                            // Update unread status if needed
                            const stillHasUnread = notifications.some(
                              (n) => n._id !== notification._id && !n.read
                            );
                            setHasUnreadNotifications(stillHasUnread);
                          }
                        } catch (error) {
                          console.error(
                            "Error marking notification as read:",
                            error
                          );
                        }
                      }

                      // Close the modal
                      setIsNotificationsOpen(false);

                      // Navigate to the link
                      if (notification.link) {
                        // Simple navigation without hash
                        router.push(notification.link);
                      }
                    }}
                  >
                    <div className="p-4">
                      <div className="flex items-start justify-between">
                        <div className="flex items-start space-x-3">
                          <div className="relative">
                            {notification.userId?.imageURL ? (
                              <div className="relative">
                                <div className="rounded-full w-10 h-10 overflow-hidden">
                                  <Image
                                    src={notification.userId.imageURL}
                                    alt={
                                      notification.userId?.firstName || "User"
                                    }
                                    width={40}
                                    height={40}
                                  />
                                </div>
                                <div className="absolute -bottom-1 -right-1 bg-lovely rounded-full p-1">
                                  {notification.actionType === "like" && (
                                    <Heart className="h-3 w-3 text-white" />
                                  )}
                                  {notification.actionType === "comment" && (
                                    <MessageCircle className="h-3 w-3 text-white" />
                                  )}
                                  {notification.actionType === "reply" && (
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
                                  {notification.actionType === "comment" && (
                                    <MessageCircle className="h-3 w-3 text-white" />
                                  )}
                                  {notification.actionType === "reply" && (
                                    <Reply className="h-3 w-3 text-white" />
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="text-lovely font-medium">
                              {notification.userId?.firstName}{" "}
                              {notification.userId?.lastName}{" "}
                              {notification.actionType === "like" &&
                                tHeader("likedComment")}
                              {notification.actionType === "comment" &&
                                tHeader("commentedVideo")}
                              {notification.actionType === "reply" &&
                                tHeader("repliedComment")}
                            </p>
                            {notification.content && (
                              <p className="text-sm text-lovely/70 mt-1">
                                &quot;
                                {notification.content.length > 100
                                  ? notification.content.substring(0, 100) +
                                  "..."
                                  : notification.content}
                                &quot;
                              </p>
                            )}
                            <p className="text-xs text-lovely/60 mt-2">
                              {new Date(
                                notification.createdAt
                              ).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        {!notification.read && (
                          <div className="h-2 w-2 rounded-full bg-lovely flex-shrink-0"></div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Mobile Account Modal */}
      <Dialog open={isMobileAccountOpen} onOpenChange={setIsMobileAccountOpen}>
        <DialogContent className="sm:max-w-md w-[80%] bg-creamey">
          <DialogHeader>
            <DialogTitle className="text-lovely">{tHeader("account")}</DialogTitle>
          </DialogHeader>
          <div className="p-2">
            <nav className="space-y-1">
              {isAuthenticated ? (
                accountItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center px-3 py-2 text-sm font-medium text-lovely hover:underline rounded-md group transition-colors"
                    onClick={() => setIsMobileAccountOpen(false)}
                  >
                    <item.icon className="me-3 h-4 w-4 text-lovely" />
                    {getNavLabel(item.label)}
                  </Link>
                ))
              ) : (
                <div></div>
              )}

              {isAuthenticated ? (
                <div className="border-t border-gray-200 mt-2 pt-2">
                  <button
                    className="w-full flex items-center px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-md group transition-colors"
                    onClick={() => {
                      handleLogout();
                      setIsMobileAccountOpen(false);
                    }}
                  >
                    <LogOut className="me-3 h-4 w-4 text-red-400 group-hover:text-red-500" />
                    {tCommon("logout")}
                  </button>
                </div>
              ) : (
                <div className="">
                  <Link
                    href={"/login"}
                    className="w-full flex items-center px-3 py-2 text-sm font-medium text-lovely hover:underline rounded-md group transition-colors"
                    onClick={() => setIsMobileAccountOpen(false)}
                  >
                    {tCommon("signIn")}
                  </Link>
                  <Link
                    href={"/register"}
                    className="w-full flex items-center px-3 py-2 text-sm font-medium text-lovely hover:underline rounded-md group transition-colors"
                    onClick={() => setIsMobileAccountOpen(false)}
                  >
                    {tCommon("signUp")}
                  </Link>
                </div>
              )}
            </nav>
          </div>
        </DialogContent>
      </Dialog>
    </header>
  );
}
