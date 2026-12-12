"use client";

import React from "react";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { X, ShoppingBag, ArrowRight, Trash2, Plus, Minus } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { useCart } from "@/providers/CartProvider";
import { getLocalizedPackageName } from "@/utils/subscriptionLocalization";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";

export default function SideCart() {
  const t = useTranslations("sideCart");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const {
    items,
    removeItem,
    updateQuantity,
    totalPrice,
    isCartOpen,
    setIsCartOpen,
    closeCart,
    subscriptionItems,
    removeSubscription,
    updateSubscriptionQuantity,
  } = useCart();

  const handleQuantityChange = (
    productId: string,
    newQuantity: number,
    variant: any,
    attribute: any
  ) => {
    if (newQuantity >= 1 && newQuantity <= attribute.stock) {
      updateQuantity(productId, newQuantity, variant, attribute);
    }
  };

  const hasItems = items.length > 0 || subscriptionItems.length > 0;
  const checkoutLink = subscriptionItems.length > 0 ? "/subscription/checkout" : "/checkout";

  return (
    <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
      <SheetContent className="w-full sm:max-w-md bg-creamey border-s-lovely/10 p-0 flex flex-col h-full">
        <SheetHeader className="p-6 border-b border-lovely/10">
          <div className="flex items-center justify-between">
            <SheetTitle className="text-2xl font-medium text-lovely flex items-center gap-2">
              <ShoppingBag className="w-6 h-6" />
              {t("title")}
            </SheetTitle>
          </div>
        </SheetHeader>

        <ScrollArea className="flex-grow">
          {!hasItems ? (
            <div className="flex flex-col items-center justify-center h-[60vh] px-6 text-center">
              <div className="w-20 h-20 bg-pinkey rounded-full flex items-center justify-center mb-4">
                <ShoppingBag className="w-10 h-10 text-lovely opacity-40" />
              </div>
              <h3 className="text-xl font-medium text-lovely mb-2">
                {t("emptyTitle")}
              </h3>
              <p className="text-lovely/60 mb-8">
                {t("emptySubtitle")}
              </p>
              <Button
                onClick={closeCart}
                className="rounded-full bg-lovely hover:bg-lovely/90 text-creamey px-8"
              >
                {t("continueShopping")}
              </Button>
            </div>
          ) : (
            <div className="p-6 space-y-6">
              {/* Products Section */}
              {items.length > 0 && (
                <div className="space-y-6">
                  {items.map((item, index) => (
                    <div key={`${item.productId}-${index}`} className="flex gap-4">
                      <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-white flex-shrink-0 border border-lovely/5">
                        <Image
                          src={item.imageUrl}
                          alt={item.productName}
                          fill
                          className="object-cover"
                        />
                      </div>
                      <div className="flex flex-col flex-grow min-w-0">
                        <div className="flex justify-between items-start mb-1">
                          <h4 className="font-medium text-lovely truncate pr-2">
                            {item.productName}
                          </h4>
                          <button
                            onClick={() =>
                              removeItem(item.productId, item.variant, item.attributes)
                            }
                            className="text-lovely/40 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        {(() => {
                          const vName =
                            item.variant?.name && item.variant.name !== "Default"
                              ? item.variant.name
                              : "";
                          const aName =
                            item.attributes?.name &&
                            item.attributes.name !== "Standard"
                              ? item.attributes.name
                              : "";
                          const label = [vName, aName].filter(Boolean).join(" • ");
                          return label ? (
                            <p className="text-sm text-lovely/60 mb-2">{label}</p>
                          ) : null;
                        })()}
                        <div className="flex justify-between items-center mt-auto">
                          <div className="flex items-center bg-pinkey rounded-full px-2 py-1">
                            <button
                              onClick={() =>
                                handleQuantityChange(
                                  item.productId,
                                  item.quantity - 1,
                                  item.variant,
                                  item.attributes
                                )
                              }
                              className="p-1 text-lovely hover:bg-lovely/10 rounded-full transition-colors"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-8 text-center text-sm font-medium text-lovely">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() =>
                                handleQuantityChange(
                                  item.productId,
                                  item.quantity + 1,
                                  item.variant,
                                  item.attributes
                                )
                              }
                              className="p-1 text-lovely hover:bg-lovely/10 rounded-full transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="font-medium text-lovely">
                            {(item.price * item.quantity).toFixed(2)} {tCommon("le")}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Subscriptions Section */}
              {subscriptionItems.length > 0 && (
                <div className="space-y-6 pt-4 border-t border-lovely/10">
                  <h4 className="font-medium text-lovely text-sm uppercase tracking-wider mb-2">
                    {t("subscriptions")}
                  </h4>
                  {subscriptionItems.map((item) => (
                    <div key={item.cartItemId} className="flex gap-4">
                      <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-white flex-shrink-0 border border-lovely/5">
                        <Image
                          src={item.imageUrl}
                          alt={getLocalizedPackageName(item, locale)}
                          fill
                          className="object-cover"
                        />
                      </div>
                      <div className="flex flex-col flex-grow min-w-0">
                        <div className="flex justify-between items-start mb-1">
                          <h4 className="font-medium text-lovely truncate pr-2">
                            {getLocalizedPackageName(item, locale)}
                          </h4>
                          <button
                            onClick={() => removeSubscription(item.cartItemId)}
                            className="text-lovely/40 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        {(item.edition || item.isOutlet) && (
                          <div className="mb-1 flex flex-wrap gap-1">
                            {item.edition && (
                              <span className="inline-block text-[11px] font-bold bg-pinkey/80 text-lovely border border-lovely/20 px-2 py-0.5 rounded-full">
                                {item.edition === "ar" ? "النسخة العربية" : "English Edition"}
                              </span>
                            )}
                            {item.isOutlet && (
                              <span className="inline-block text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full">
                                {locale === "ar" ? "أوتلت ⚡" : "Outlet ⚡"}
                              </span>
                            )}
                          </div>
                        )}
                        {item.duration > 0 && (
                          <p className="text-sm text-lovely/60 mb-2">
                            {t("monthsSubscription", { months: item.duration })}
                          </p>
                        )}
                        <div className="flex justify-between items-center mt-auto">
                          <div className="flex items-center bg-pinkey rounded-full px-2 py-1">
                            <button
                              onClick={() =>
                                updateSubscriptionQuantity(item.cartItemId, item.quantity - 1)
                              }
                              className="p-1 text-lovely hover:bg-lovely/10 rounded-full transition-colors"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-8 text-center text-sm font-medium text-lovely">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() =>
                                updateSubscriptionQuantity(item.cartItemId, item.quantity + 1)
                              }
                              className="p-1 text-lovely hover:bg-lovely/10 rounded-full transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="font-medium text-lovely">
                            {(item.price * item.quantity).toFixed(2)} {tCommon("le")}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </ScrollArea>

        {hasItems && (
          <SheetFooter className="p-6 border-t border-lovely/10 bg-white/50 backdrop-blur-sm mt-auto sm:flex-col gap-4">
            <div className="w-full space-y-4">
              <div className="flex justify-between items-center text-lg font-medium text-lovely">
                <span>{t("subtotal")}</span>
                <span>{totalPrice.toFixed(2)} {tCommon("le")}</span>
              </div>
              <p className="text-xs text-lovely/60">
                {t("shippingNote")}
              </p>
              <div className="grid grid-cols-2 gap-4">
                <Button
                  asChild
                  variant="outline"
                  className="rounded-full border-lovely bg-creamey text-lovely hover:bg-everGreen hover:text-creamey transition-all duration-300"
                  onClick={closeCart}
                >
                  <Link href="/cart">{t("viewCart")}</Link>
                </Button>
                <Button
                  asChild
                  className="rounded-full bg-lovely hover:bg-everGreen text-creamey transition-all duration-300"
                  onClick={closeCart}
                >
                  <Link href={checkoutLink} className="flex items-center justify-center gap-2">
                    {t("checkout")} <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </Link>
                </Button>
              </div>
            </div>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
