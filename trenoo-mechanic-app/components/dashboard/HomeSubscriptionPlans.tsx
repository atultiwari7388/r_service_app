"use client";

import React, { useState, useEffect } from "react";
import {
  Sparkles,
  Check,
  CreditCard,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  Building2,
  Navigation,
  Lock,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  SubscriptionPlan,
  SUPPORTED_PLAN_COUNTRIES,
  getCurrencySymbol,
} from "@/types/subscription";
import {
  fetchMechanicSubscriptionPlans,
  purchaseMechanicPlan,
} from "@/lib/services/subscriptionService";
import { recordAndActivateSubscription } from "@/lib/services/subscriptionActivation";
import { Coupon } from "@/types/coupon";
import {
  getAvailableCoupons,
  validateAndApplyCoupon,
  calculateCouponDiscount,
} from "@/lib/services/couponService";
import PromoCouponSelector from "@/components/subscription/PromoCouponSelector";

interface HomeSubscriptionPlansProps {
  mechanicId: string;
  email?: string;
  userCountry?: string;
  mechanicCategory?: "roadside" | "company";
}

export default function HomeSubscriptionPlans({
  mechanicId,
  email,
  userCountry,
  mechanicCategory,
}: HomeSubscriptionPlansProps) {
  // Match userCountry to one of the 5 supported countries, or fallback to USA
  const initialCountryCode = (() => {
    if (!userCountry) return "USA";
    const found = SUPPORTED_PLAN_COUNTRIES.find(
      (c) =>
        c.code.toUpperCase() === userCountry.toUpperCase() ||
        c.name.toLowerCase() === userCountry.toLowerCase()
    );
    return found ? found.code : "USA";
  })();

  const [selectedCountry, setSelectedCountry] = useState<string>(initialCountryCode);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [availableCoupons, setAvailableCoupons] = useState<Coupon[]>([]);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState<boolean>(false);
  const [couponMessage, setCouponMessage] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [purchasingPlanId, setPurchasingPlanId] = useState<string | null>(null);

  // Load plans & active dynamic coupons from Firestore
  const loadPlans = async () => {
    try {
      setLoading(true);
      const [data, couponsData] = await Promise.all([
        fetchMechanicSubscriptionPlans(),
        getAvailableCoupons("mechanic"),
      ]);
      setPlans(data);
      setAvailableCoupons(couponsData);
    } catch (err: any) {
      console.error("Failed to load plans:", err);
      toast.error("Unable to load membership plans. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const activeCountry =
    SUPPORTED_PLAN_COUNTRIES.find((c) => c.code === selectedCountry) ||
    SUPPORTED_PLAN_COUNTRIES[0];

  const resolveCountryBasePrice = (plan: SubscriptionPlan) => {
    const cp = plan.countryPrices?.[activeCountry.code];
    const isCountryEnabled = cp?.enabled && cp?.price > 0;
    const displayPrice = isCountryEnabled ? cp.price : plan.price;
    const displayDiscount = isCountryEnabled
      ? cp.discountPrice
      : plan.discountPrice;
    const hasDiscount =
      displayDiscount !== undefined &&
      displayDiscount !== null &&
      displayDiscount > 0 &&
      displayDiscount < displayPrice;
    const base = hasDiscount ? Number(displayDiscount) : Number(displayPrice || 0);
    const currency = isCountryEnabled
      ? activeCountry.currency
      : plan.currency || "USD";
    const symbol = isCountryEnabled
      ? cp.symbol || activeCountry.symbol
      : getCurrencySymbol(plan.currency);
    return {
      displayPrice,
      displayDiscount,
      hasDiscount,
      base,
      currency,
      symbol,
    };
  };

  const handleApplyCouponCode = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) {
      setCouponMessage({ text: "Please enter a coupon code.", isError: true });
      return;
    }

    setApplyingCoupon(true);
    try {
      const paidAmounts = plans
        .map((p) => resolveCountryBasePrice(p).base)
        .filter((amt) => amt > 0);
      const maxPlanAmt = paidAmounts.length > 0 ? Math.max(...paidAmounts) : 0;

      const result = await validateAndApplyCoupon(clean, maxPlanAmt, "mechanic");
      if (result.isValid && result.coupon) {
        setAppliedCoupon(result.coupon);
        const badge =
          result.coupon.discountType === "percentage"
            ? `${result.coupon.discountValue}% OFF`
            : `${activeCountry.symbol}${result.coupon.discountValue} OFF`;
        setCouponMessage({
          text: `${result.coupon.code} applied! (${badge})`,
          isError: false,
        });
        toast.success(`Coupon ${result.coupon.code} applied: ${badge}!`);
      } else {
        setCouponMessage({
          text: result.message || "Invalid coupon code.",
          isError: true,
        });
        toast.error(result.message || "Invalid coupon code.");
      }
    } catch (err: any) {
      setCouponMessage({
        text: err?.message || "Failed to validate coupon.",
        isError: true,
      });
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponMessage(null);
    toast.success("Coupon removed.");
  };

  const handlePurchase = async (plan: SubscriptionPlan) => {
    if (!mechanicId) {
      toast.error("Account information missing. Please log in again.");
      return;
    }

    const { displayPrice, base, currency } = resolveCountryBasePrice(plan);
    const couponCalc = appliedCoupon
      ? calculateCouponDiscount(appliedCoupon, base)
      : { discountAmount: 0, finalAmount: base, meetsMinAmount: true };
    const effectiveCoupon =
      appliedCoupon && couponCalc.meetsMinAmount && couponCalc.discountAmount > 0
        ? appliedCoupon
        : null;
    const finalPayable = effectiveCoupon ? couponCalc.finalAmount : base;

    // Direct activation for 100% free plans or 100% coupon discount
    if (plan.isFree || finalPayable <= 0) {
      setPurchasingPlanId(plan.id);
      try {
        if (effectiveCoupon) {
          await recordAndActivateSubscription({
            mechanicId,
            userEmail: email || "",
            plan,
            amountPaidOverride: 0,
            autoPay: false,
            couponId: effectiveCoupon.id,
            couponCode: effectiveCoupon.code,
          });
          toast.success(
            `Coupon ${effectiveCoupon.code} activated ${plan.name} for Free!`
          );
          window.location.reload();
          return;
        }
        const result = await purchaseMechanicPlan(mechanicId, plan);
        if (result.success) {
          toast.success(result.message || "Free plan activated successfully!");
          window.location.reload();
          return;
        }
      } catch (err: any) {
        console.error("Free plan activation error:", err);
        toast.error(err?.message || "Failed to activate free plan");
      } finally {
        setPurchasingPlanId(null);
      }
      return;
    }

    setPurchasingPlanId(plan.id);
    try {
      const res = await fetch("/api/stripe/checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mechanicId,
          planId: plan.id,
          email: email || "",
          planName: plan.name,
          duration: plan.duration,
          price: displayPrice,
          discountPrice: finalPayable,
          currency,
          couponId: effectiveCoupon?.id || undefined,
          couponCode: effectiveCoupon?.code || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Failed to initialize payment gateway");
      }

      window.location.href = data.url;
    } catch (err: any) {
      console.error("Purchase error:", err);
      toast.error(err?.message || "Failed to start payment session");
      setPurchasingPlanId(null);
    }
  };

  return (
    <div className="bg-gradient-to-b from-white to-slate-50/70 rounded-3xl border border-gray-200 p-6 sm:p-8 shadow-xs space-y-6">
      {/* Section Header */}
      <div className="text-center max-w-2xl mx-auto space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold border border-amber-200">
          <Lock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
          <span>Membership Plan Required to Unlock Dispatch & Operations</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
          Select Your Mechanic Membership Plan
        </h2>
        <p className="text-xs sm:text-sm text-gray-500">
          Unlock the operations portal, activate live highway breakdown leads, and dispatch mobile technicians.
        </p>
      </div>

      {/* 5-Country Selector Tabs */}
      <div className="flex flex-col items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
          Select Pricing Region & Currency
        </span>
        <div className="flex flex-wrap items-center justify-center gap-2 p-1.5 bg-gray-100/80 rounded-2xl border border-gray-200/80 max-w-full">
          {SUPPORTED_PLAN_COUNTRIES.map((c) => {
            const isSelected = selectedCountry === c.code;
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => setSelectedCountry(c.code)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isSelected
                    ? "bg-white text-gray-900 shadow-xs border border-gray-200"
                    : "text-gray-500 hover:text-gray-800 hover:bg-white/50"
                }`}
              >
                <span className="text-base leading-none">{c.flag}</span>
                <span>{c.code}</span>
                <span className="text-[10px] text-gray-400 font-normal">
                  ({c.currency})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dynamic Coupons Section */}
      {!loading && (
        <div className="max-w-4xl mx-auto">
          <PromoCouponSelector
            availableCoupons={availableCoupons}
            appliedCoupon={appliedCoupon}
            applying={applyingCoupon}
            message={couponMessage}
            currencySymbol={activeCountry.symbol}
            onApplyCode={handleApplyCouponCode}
            onRemove={handleRemoveCoupon}
          />
        </div>
      )}

      {/* Plans List */}
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-3">
          <RefreshCw className="w-7 h-7 text-[#F96176] animate-spin" />
          <p className="text-xs font-semibold text-gray-500">
            Loading membership plans for {activeCountry.name}...
          </p>
        </div>
      ) : (() => {
          const visiblePlans = plans.filter((plan) => {
            if (!plan.isActive) return false;
            if (
              mechanicCategory &&
              plan.mechanicCategory &&
              plan.mechanicCategory !== "both"
            ) {
              if (plan.mechanicCategory !== mechanicCategory) {
                return false;
              }
            }
            return true;
          });

          if (visiblePlans.length === 0) {
            return (
              <div className="p-8 text-center bg-white rounded-2xl border border-gray-200 max-w-md mx-auto space-y-3">
                <CreditCard className="w-10 h-10 text-gray-400 mx-auto" />
                <p className="text-sm font-bold text-gray-700">No active plans found for your category</p>
                <button
                  onClick={loadPlans}
                  className="px-4 py-2 rounded-xl bg-gray-900 text-white text-xs font-bold hover:bg-gray-800 transition"
                >
                  Refresh Plans
                </button>
              </div>
            );
          }

          return (
            <div
              className={`grid gap-6 items-stretch ${
                visiblePlans.length === 1
                  ? "max-w-md mx-auto"
                  : visiblePlans.length === 2
                  ? "max-w-4xl mx-auto grid-cols-1 md:grid-cols-2"
                  : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {visiblePlans.map((plan) => {
                // Resolve price for the selected country + dynamic coupon
                const {
                  displayPrice,
                  displayDiscount,
                  hasDiscount,
                  base,
                  symbol,
                } = resolveCountryBasePrice(plan);

                const couponCalc = appliedCoupon
                  ? calculateCouponDiscount(appliedCoupon, base)
                  : { discountAmount: 0, finalAmount: base, meetsMinAmount: true };
                const hasCouponSavings =
                  Boolean(appliedCoupon) &&
                  couponCalc.meetsMinAmount &&
                  couponCalc.discountAmount > 0;
                const finalPrice = hasCouponSavings ? couponCalc.finalAmount : base;
                const isFreePlan = Boolean(plan.isFree) || finalPrice === 0;

                const savingsPercent = hasDiscount
                  ? Math.round(((displayPrice - Number(displayDiscount || 0)) / displayPrice) * 100)
                  : 0;

                const isPurchasing = purchasingPlanId === plan.id;

                return (
                  <div
                    key={plan.id}
                    className={`bg-white rounded-3xl border-2 shadow-xs transition-all duration-300 flex flex-col overflow-hidden relative ${
                      plan.isPopular
                        ? "border-[#58BB87] shadow-lg shadow-[#58BB87]/10 ring-2 ring-[#58BB87]/20"
                        : "border-gray-200 hover:border-gray-300 hover:shadow-md"
                    }`}
                  >
                    {/* Popular Badge */}
                    {plan.isPopular && (
                      <div className="bg-gradient-to-r from-[#58BB87] to-emerald-600 py-1.5 px-4 text-center text-[11px] font-black uppercase tracking-wider text-white flex items-center justify-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Recommended Plan</span>
                      </div>
                    )}

                    <div className="p-6 flex-1 flex flex-col justify-between space-y-6">
                      <div>
                        {/* Header */}
                        <div className="mb-4">
                          <span className="inline-block text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#58BB87] border border-emerald-200 mb-2">
                            {plan.mechanicCategory === "roadside"
                              ? "Roadside Plan"
                              : plan.mechanicCategory === "company"
                              ? "Registered Company Plan"
                              : "All Mechanics Plan"}
                          </span>
                          <h3 className="text-xl font-black text-gray-900 tracking-tight">
                            {plan.name}
                          </h3>
                          {plan.description && (
                            <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                              {plan.description}
                            </p>
                          )}
                        </div>

                        {/* Price Block */}
                        <div className="bg-gray-50/80 rounded-2xl p-4 border border-gray-200/80 mb-5">
                          {isFreePlan ? (
                            <div>
                              <div className="flex items-baseline gap-2">
                                <span className="text-3xl font-black text-emerald-700 tracking-tight">
                                  FREE
                                </span>
                                <span className="text-xs font-bold text-gray-500">
                                  / {plan.duration}
                                </span>
                                <span className="ml-auto text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 uppercase">
                                  100% Free Plan
                                </span>
                              </div>
                              <div className="text-[11px] text-emerald-800 font-medium mt-1">
                                No credit card required • Instant activation
                              </div>
                            </div>
                          ) : (
                            <div>
                              <div className="flex items-baseline gap-2 flex-wrap">
                                {hasCouponSavings || hasDiscount ? (
                                  <>
                                    <span className="text-3xl font-black text-gray-900 tracking-tight">
                                      {symbol}
                                      {finalPrice.toFixed(2)}
                                    </span>
                                    <span className="text-sm font-semibold text-gray-400 line-through">
                                      {symbol}
                                      {(hasCouponSavings ? base : displayPrice).toFixed(2)}
                                    </span>
                                    {hasCouponSavings ? (
                                      <span className="ml-auto text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                                        -{symbol}
                                        {couponCalc.discountAmount.toFixed(2)} ({appliedCoupon?.code})
                                      </span>
                                    ) : (
                                      <span className="ml-auto text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                                        Save {savingsPercent}%
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-3xl font-black text-gray-900 tracking-tight">
                                    {symbol}
                                    {displayPrice}
                                  </span>
                                )}
                                <span className="text-xs font-bold text-gray-500">
                                  / {plan.duration}
                                </span>
                              </div>
                              {appliedCoupon && !couponCalc.meetsMinAmount && (
                                <div className="text-[11px] font-semibold text-amber-700 mt-1">
                                  Coupon {appliedCoupon.code} requires minimum {symbol}
                                  {appliedCoupon.minAmount}.
                                </div>
                              )}
                              <div className="text-[11px] text-gray-400 font-medium mt-1">
                                Billed in {activeCountry.currency} • Automatic Renewal
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Cancellation Policy Banner */}
                        {plan.cancellationPenalty?.enabled && (
                          <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-900 font-medium flex items-center gap-1.5 mb-4">
                            <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>
                              Free cancellation within {plan.cancellationPenalty.gracePeriodMinutes} mins •{" "}
                              {plan.cancellationPenalty.feeValue}
                              {plan.cancellationPenalty.feeType === "percentage" ? "%" : symbol} penalty after
                            </span>
                          </div>
                        )}

                        {/* Service & Bay Specifications */}
                        <div className="grid grid-cols-2 gap-2 mb-5">
                          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-center">
                            <span className="text-[10px] font-semibold text-gray-400 block uppercase">
                              Shop Bays
                            </span>
                            <span className="text-xs font-extrabold text-gray-800">
                              {plan.maxBays === -1 || plan.maxBays === undefined
                                ? "Unlimited Bays"
                                : `${plan.maxBays} Bays`}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 text-center">
                            <span className="text-[10px] font-semibold text-gray-400 block uppercase">
                              Coverage Radius
                            </span>
                            <span className="text-xs font-extrabold text-gray-800">
                              {plan.serviceRadiusMiles === -1 ||
                              plan.serviceRadiusMiles === undefined
                                ? "Nationwide"
                                : `${plan.serviceRadiusMiles} Miles`}
                            </span>
                          </div>
                        </div>

                        {/* Features List */}
                        {plan.features && plan.features.length > 0 && (
                          <div className="space-y-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">
                              Included Privileges:
                            </span>
                            <ul className="space-y-1.5">
                              {plan.features.slice(0, 5).map((f, i) => (
                                <li
                                  key={i}
                                  className="text-xs text-gray-700 flex items-start gap-2"
                                >
                                  <Check className="w-3.5 h-3.5 text-[#58BB87] shrink-0 mt-0.5" />
                                  <span>{f}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      {/* Purchase / Activation CTA */}
                      <button
                        type="button"
                        onClick={() => handlePurchase(plan)}
                        disabled={isPurchasing}
                        className={`w-full py-3.5 px-4 rounded-2xl font-black text-xs sm:text-sm tracking-wide transition shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                          isFreePlan || plan.isPopular
                            ? "bg-[#58BB87] hover:bg-[#48a674] text-white shadow-emerald-500/20"
                            : "bg-[#F96176] hover:bg-[#e0485d] text-white shadow-rose-500/20"
                        }`}
                      >
                        {isPurchasing ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            <span>
                              {isFreePlan ? "Activating Plan..." : "Redirecting to Checkout..."}
                            </span>
                          </>
                        ) : (
                          <>
                            <span>
                              {isFreePlan
                                ? hasCouponSavings
                                  ? `Activate Free (${appliedCoupon?.code})`
                                  : "Activate Free Plan"
                                : `Choose ${plan.name}`}
                            </span>
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
    </div>
  );
}
