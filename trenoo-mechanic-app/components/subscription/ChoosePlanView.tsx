"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Wrench,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  Building2,
  Navigation,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  LogOut,
} from "lucide-react";
import toast from "react-hot-toast";
import { auth } from "@/lib/firebase";
import {
  signOut,
  sendEmailVerification,
  onAuthStateChanged,
  User,
} from "firebase/auth";
import { SubscriptionPlan } from "@/types/subscription";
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

export default function ChoosePlanView() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const queryMechanicId = searchParams.get("mechanicId");
  const queryEmail = searchParams.get("email");

  const [effectiveMechanicId, setEffectiveMechanicId] = useState<string | null>(
    queryMechanicId || null
  );
  const [effectiveEmail, setEffectiveEmail] = useState<string | null>(
    queryEmail || null
  );
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [availableCoupons, setAvailableCoupons] = useState<Coupon[]>([]);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [couponMessage, setCouponMessage] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [purchasingPlanId, setPurchasingPlanId] = useState<string | null>(null);
  const [expandedTerms, setExpandedTerms] = useState<Record<string, boolean>>(
    {}
  );

  // Sync auth state and resolve mechanicId/email
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setCurrentUser(firebaseUser);
      if (firebaseUser) {
        if (!queryMechanicId) setEffectiveMechanicId(firebaseUser.uid);
        if (!queryEmail) setEffectiveEmail(firebaseUser.email);
      }
      // Re-fetch plans once auth state is settled to avoid unauthenticated permission denials
      loadPlans();
    });

    return () => unsub();
  }, [queryMechanicId, queryEmail]);

  // Load plans and active mechanic coupons from Firestore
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
      toast.error("Unable to load plans. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Check for cancellation from Stripe
  useEffect(() => {
    if (searchParams.get("cancelled")) {
      toast.error(
        "Payment session was cancelled. You can select a plan whenever you are ready.",
        {
          duration: 4000,
        }
      );
    }
  }, [searchParams]);

  const toggleTerms = (planId: string) => {
    setExpandedTerms((prev) => ({
      ...prev,
      [planId]: !prev[planId],
    }));
  };

  const getPlanBasePrice = (plan: SubscriptionPlan) => {
    const hasDisc =
      plan.discountPrice !== undefined &&
      plan.discountPrice !== null &&
      plan.discountPrice > 0 &&
      plan.discountPrice < plan.price;
    return hasDisc ? Number(plan.discountPrice) : Number(plan.price || 0);
  };

  const handleApplyCouponCode = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) {
      setCouponMessage({ text: "Please enter a coupon code.", isError: true });
      return;
    }

    setApplyingCoupon(true);
    try {
      const paidPlanPrices = plans
        .map(getPlanBasePrice)
        .filter((p) => p > 0);
      const maxPlanPrice =
        paidPlanPrices.length > 0 ? Math.max(...paidPlanPrices) : 0;

      const result = await validateAndApplyCoupon(
        clean,
        maxPlanPrice,
        "mechanic"
      );

      if (result.isValid && result.coupon) {
        setAppliedCoupon(result.coupon);
        const badge =
          result.coupon.discountType === "percentage"
            ? `${result.coupon.discountValue}% OFF`
            : `$${result.coupon.discountValue} OFF`;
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
    if (!effectiveMechanicId) {
      toast.error(
        "Account information missing. Please log in or register again."
      );
      router.push("/login");
      return;
    }

    const basePrice = getPlanBasePrice(plan);
    const couponCalc = appliedCoupon
      ? calculateCouponDiscount(appliedCoupon, basePrice)
      : { discountAmount: 0, finalAmount: basePrice, meetsMinAmount: true };
    const effectiveCoupon =
      appliedCoupon && couponCalc.meetsMinAmount && couponCalc.discountAmount > 0
        ? appliedCoupon
        : null;
    const finalPayable = effectiveCoupon ? couponCalc.finalAmount : basePrice;

    setPurchasingPlanId(plan.id);
    try {
      // Direct activation if plan is free or 100% covered by coupon
      if (plan.isFree || finalPayable <= 0) {
        await recordAndActivateSubscription({
          mechanicId: effectiveMechanicId,
          userEmail: effectiveEmail || "",
          plan,
          amountPaidOverride: 0,
          autoPay: false,
          couponId: effectiveCoupon?.id,
          couponCode: effectiveCoupon?.code,
        });
        toast.success(
          effectiveCoupon
            ? `Coupon ${effectiveCoupon.code} activated ${plan.name} for Free!`
            : `${plan.name} activated successfully!`
        );
        router.push(
          `/choose-plan/success?free=true&planName=${encodeURIComponent(
            plan.name
          )}&mechanicId=${encodeURIComponent(effectiveMechanicId)}`
        );
        return;
      }

      // 1. Create secure Stripe Checkout session on server
      const res = await fetch("/api/stripe/checkout-session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          mechanicId: effectiveMechanicId,
          planId: plan.id,
          email: effectiveEmail || "",
          planName: plan.name,
          duration: plan.duration,
          price: plan.price,
          discountPrice: effectiveCoupon ? finalPayable : plan.discountPrice,
          currency: plan.currency || "USD",
          couponId: effectiveCoupon?.id || undefined,
          couponCode: effectiveCoupon?.code || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.url) {
        throw new Error(data.error || "Failed to initialize payment gateway");
      }

      // 2. Redirect to Stripe Checkout with Auto-Pay
      window.location.href = data.url;
    } catch (err: any) {
      console.error("Purchase error:", err);
      toast.error(err?.message || "Failed to start payment session");
      setPurchasingPlanId(null);
    }
  };

  return (
    <div className="relative min-h-screen w-full bg-slate-50/70 overflow-x-hidden flex flex-col justify-between">
      {/* Decorative Brand Ambient Background */}
      <div
        className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full"
        style={{
          backgroundColor: "rgba(249, 97, 118, 0.15)", // Pink
          filter: "blur(60px)",
        }}
      />
      <div
        className="pointer-events-none absolute top-1/3 -right-24 w-96 h-96 rounded-full"
        style={{
          backgroundColor: "rgba(88, 187, 135, 0.15)", // Green
          filter: "blur(60px)",
        }}
      />

      {/* Top Navigation Bar */}
      <header className="relative z-10 w-full bg-white/90 backdrop-blur-md border-b border-gray-200/80 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 group">
            <Image
              src="/assets/treno_mechanic_logo.png"
              alt="Treno Mechanic Logo"
              width={140}
              height={42}
              priority
              className="object-contain h-9 w-auto"
            />
          </Link>

          <div className="flex items-center gap-4 text-xs font-semibold">
            {currentUser ? (
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline-block text-gray-500 font-medium">
                  Signed in:{" "}
                  <b className="text-gray-800">
                    {currentUser.email || effectiveEmail}
                  </b>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut(auth);
                    router.push("/login");
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition cursor-pointer flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            ) : (
              <>
                {effectiveEmail && (
                  <span className="hidden sm:inline-block text-gray-500 font-medium">
                    Registered:{" "}
                    <b className="text-gray-800">{effectiveEmail}</b>
                  </span>
                )}
                <Link
                  href="/login"
                  className="px-3.5 py-1.5 rounded-lg border border-gray-200 text-gray-700 hover:text-gray-900 hover:bg-gray-100 transition"
                >
                  Sign In
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10">
        {/* Title & Subtitle */}
        <div className="text-center max-w-2xl mx-auto mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#58BB87] text-xs font-extrabold uppercase tracking-wider mb-3">
            <Wrench className="w-3.5 h-3.5" />
            <span>Official Treno Mechanic Membership</span>
          </div>

          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-gray-900 tracking-tight">
            Choose Your Subscription Plan
          </h1>

          <p className="mt-3 text-sm text-gray-600 leading-relaxed">
            Select a tailored membership plan to activate your mechanic station,
            access roadside job broadcasts, and enable direct fleet customer
            billing.
          </p>

          {!effectiveMechanicId && (
            <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center justify-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                Please register or sign in first to attach a subscription plan
                to your mechanic profile.
              </span>
            </div>
          )}
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="bg-white rounded-3xl p-16 border border-gray-200/80 shadow-xs text-center max-w-md mx-auto">
            <div className="w-10 h-10 border-3 border-[#F96176] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-sm font-semibold text-gray-700">
              Loading available membership plans...
            </p>
          </div>
        ) : plans.length === 0 ? (
          /* Empty State */
          <div className="bg-white rounded-3xl p-12 border border-gray-200 text-center max-w-md mx-auto space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center mx-auto text-[#F96176]">
              <CreditCard className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                No Plans Available At This Time
              </h3>
              <p className="text-xs text-gray-500 mt-1">
                Please contact support or try again shortly. Administrators are
                currently setting up the pricing catalog.
              </p>
            </div>
            <button
              onClick={loadPlans}
              className="px-4 py-2 rounded-xl bg-[#58BB87] text-white text-xs font-bold hover:bg-[#48a776] transition inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        ) : (
          /* Dynamic Responsive Plans Grid */
          <div className="space-y-8">
            <div className="max-w-4xl mx-auto">
              <PromoCouponSelector
                availableCoupons={availableCoupons}
                appliedCoupon={appliedCoupon}
                applying={applyingCoupon}
                message={couponMessage}
                onApplyCode={handleApplyCouponCode}
                onRemove={handleRemoveCoupon}
              />
            </div>

            <div
              className={`mx-auto w-full transition-all duration-300 ${
                plans.length === 1
                  ? "max-w-md flex justify-center"
                  : plans.length === 2
                  ? "max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 justify-center items-stretch"
                  : "max-w-6xl grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch"
              }`}
            >
              {plans.map((plan) => {
                const hasDiscount =
                  plan.discountPrice !== undefined &&
                  plan.discountPrice !== null &&
                  plan.discountPrice < plan.price;

                const basePrice = getPlanBasePrice(plan);
                const couponCalc = appliedCoupon
                  ? calculateCouponDiscount(appliedCoupon, basePrice)
                  : { discountAmount: 0, finalAmount: basePrice, meetsMinAmount: true };
                const hasCouponSavings =
                  Boolean(appliedCoupon) &&
                  couponCalc.meetsMinAmount &&
                  couponCalc.discountAmount > 0;
                const displayFinal = hasCouponSavings
                  ? couponCalc.finalAmount
                  : basePrice;

                const savingsPercent = hasDiscount
                  ? Math.round(
                      ((plan.price - (plan.discountPrice || 0)) / plan.price) *
                        100
                    )
                  : 0;

                const isPurchasing = purchasingPlanId === plan.id;
                const termsOpen = expandedTerms[plan.id] || false;

              return (
                <div
                  key={plan.id}
                  className={`w-full bg-white rounded-3xl border-2 shadow-xs transition-all duration-300 flex flex-col overflow-hidden relative ${
                    plan.isPopular
                      ? "border-[#58BB87] shadow-lg shadow-[#58BB87]/15 ring-2 ring-[#58BB87]/30"
                      : "border-gray-200 hover:border-gray-300 hover:shadow-md"
                  }`}
                >
                  {/* Popular Highlight Ribbon */}
                  {plan.isPopular && (
                    <div className="bg-gradient-to-r from-[#58BB87] to-emerald-600 py-1.5 px-4 text-center text-xs font-black uppercase tracking-wider text-white flex items-center justify-center gap-1.5 shadow-xs">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Recommended Choice</span>
                    </div>
                  )}

                  {/* Card Main Header & Body */}
                  <div className="p-6 sm:p-7 flex-1 flex flex-col">
                    {/* Header */}
                    <div className="mb-4">
                      <span className="inline-block text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#58BB87] border border-emerald-200 mb-2">
                        Mechanic & Shop
                      </span>
                      <h2 className="text-xl font-black text-gray-900 tracking-tight">
                        {plan.name}
                      </h2>
                      {plan.description && (
                        <p className="text-xs text-gray-500 mt-1 line-clamp-2">
                          {plan.description}
                        </p>
                      )}
                    </div>

                    {/* Price Section */}
                    <div className="bg-gray-50/90 rounded-2xl p-4 border border-gray-200/80 mb-6">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        {hasCouponSavings || hasDiscount ? (
                          <>
                            <span className="text-3xl font-black text-gray-900 tracking-tight">
                              ${displayFinal.toFixed(2)}
                            </span>
                            <span className="text-sm font-semibold text-gray-400 line-through">
                              ${(hasCouponSavings ? basePrice : plan.price).toFixed(2)}
                            </span>
                            {hasCouponSavings ? (
                              <span className="ml-auto text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                                -${couponCalc.discountAmount.toFixed(2)} ({appliedCoupon?.code})
                              </span>
                            ) : (
                              <span className="ml-auto text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                                Save {savingsPercent}%
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-3xl font-black text-gray-900 tracking-tight">
                            ${plan.price.toFixed(2)}
                          </span>
                        )}
                        <span className="text-xs font-semibold text-gray-500">
                          / {plan.duration}
                        </span>
                      </div>
                      {appliedCoupon && !couponCalc.meetsMinAmount && (
                        <p className="text-[11px] font-semibold text-amber-700 mt-1.5">
                          Coupon {appliedCoupon.code} requires minimum ${appliedCoupon.minAmount}.
                        </p>
                      )}
                    </div>

                    {/* Scope & Capability Highlights */}
                    <div className="space-y-2 text-xs text-gray-700 bg-emerald-50/50 p-3.5 rounded-2xl border border-emerald-100/80 mb-6">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-gray-600 flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-[#58BB87]" />
                          Workstation Bays:
                        </span>
                        <span className="font-extrabold text-gray-900">
                          {plan.maxBays === -1 || plan.maxBays === undefined
                            ? "Unlimited Bays"
                            : `${plan.maxBays} Service Bays`}
                        </span>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-gray-600 flex items-center gap-1.5">
                          <Navigation className="w-3.5 h-3.5 text-[#58BB87]" />
                          Coverage Radius:
                        </span>
                        <span className="font-extrabold text-[#58BB87]">
                          {plan.serviceRadiusMiles === -1 ||
                          plan.serviceRadiusMiles === undefined
                            ? "Nationwide / Unlimited"
                            : `${plan.serviceRadiusMiles} Miles`}
                        </span>
                      </div>

                      <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between text-[11px]">
                        <span
                          className={`font-semibold flex items-center gap-1 ${
                            plan.priorityJobLeads
                              ? "text-emerald-800"
                              : "text-gray-400"
                          }`}
                        >
                          ✓ Priority Job Leads
                        </span>
                        <span
                          className={`font-semibold flex items-center gap-1 ${
                            plan.directCarrierInvoicing
                              ? "text-emerald-800"
                              : "text-gray-400"
                          }`}
                        >
                          ✓ Carrier Invoicing
                        </span>
                      </div>
                    </div>

                    {/* Features Bullet List */}
                    {plan.features && plan.features.length > 0 && (
                      <div className="space-y-2.5 mb-6 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                          Included In This Plan
                        </p>
                        <ul className="space-y-2">
                          {plan.features.map((feat, idx) => (
                            <li
                              key={idx}
                              className="text-xs text-gray-700 flex items-start gap-2.5"
                            >
                              <div className="w-4 h-4 rounded-full bg-emerald-100 flex items-center justify-center shrink-0 mt-0.5 text-emerald-700">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </div>
                              <span className="leading-tight">{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Terms and Conditions Accordion */}
                    {plan.termsAndConditions &&
                      plan.termsAndConditions.length > 0 && (
                        <div className="border-t border-gray-100 pt-3 mb-6">
                          <button
                            type="button"
                            onClick={() => toggleTerms(plan.id)}
                            className="w-full flex items-center justify-between text-[11px] font-bold text-gray-500 hover:text-gray-800 transition py-1"
                          >
                            <span className="flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-gray-400" />
                              Terms & Conditions (
                              {plan.termsAndConditions.length})
                            </span>
                            {termsOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {termsOpen && (
                            <ul className="mt-2 space-y-1 pl-4 border-l-2 border-emerald-200 text-[11px] text-gray-600">
                              {plan.termsAndConditions.map((term, tIdx) => (
                                <li key={tIdx} className="list-disc">
                                  {term}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                    {/* Action Button */}
                    <div className="mt-auto">
                      <button
                        type="button"
                        onClick={() => handlePurchase(plan)}
                        disabled={isPurchasing || !!purchasingPlanId}
                        className={`w-full py-3.5 rounded-2xl font-bold text-sm text-white shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          plan.isPopular
                            ? "bg-[#58BB87] hover:bg-[#48a875] shadow-[#58BB87]/25"
                            : "bg-[#F96176] hover:bg-[#e04f63] shadow-[#F96176]/20"
                        }`}
                      >
                        {isPurchasing ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            <span>Activating Plan...</span>
                          </>
                        ) : (
                          <>
                            <span>
                              {displayFinal <= 0
                                ? `Activate Free (${appliedCoupon?.code || "FREE"})`
                                : plan.btnName ||
                                  plan.buttonName ||
                                  "Purchase Plan"}
                            </span>
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        )}

        {/* Security & Guarantee Note */}
        <div className="mt-12 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>
            Secure setup. Subscriptions renew per selected duration. You can
            manage or upgrade your plan anytime from your account settings.
          </span>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full bg-white border-t border-gray-200/80 px-6 py-4 text-center text-xs text-gray-500">
        © {new Date().getFullYear()} Treno Mechanic. All rights reserved.
      </footer>
    </div>
  );
}
