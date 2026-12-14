"use client";

import React, { useState } from "react";
import { CheckCircle2, Sparkles, Tag } from "lucide-react";
import { Coupon } from "@/types/coupon";

interface PromoCouponSelectorProps {
  availableCoupons: Coupon[];
  appliedCoupon: Coupon | null;
  applying: boolean;
  message: { text: string; isError: boolean } | null;
  currencySymbol?: string;
  onApplyCode: (code: string) => Promise<void>;
  onRemove: () => void;
}

export default function PromoCouponSelector({
  availableCoupons,
  appliedCoupon,
  applying,
  message,
  currencySymbol = "$",
  onApplyCode,
  onRemove,
}: PromoCouponSelectorProps) {
  const [inputCode, setInputCode] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onApplyCode(inputCode);
  };

  const handleChipClick = async (coupon: Coupon) => {
    setInputCode(coupon.code);
    await onApplyCode(coupon.code);
  };

  const formatBadge = (c: Coupon) =>
    c.discountType === "percentage"
      ? `${c.discountValue}% OFF`
      : `${currencySymbol}${c.discountValue} OFF`;

  return (
    <div className="bg-white rounded-2xl border border-gray-200/90 shadow-xs p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-rose-50 text-[#F96176] flex items-center justify-center">
            <Tag className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-gray-900">
              Promo &amp; Discount Coupons
            </h3>
            <p className="text-[11px] text-gray-500">
              Apply a coupon code below or choose an available promo offer.
            </p>
          </div>
        </div>
        {appliedCoupon && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#58BB87] border border-emerald-200 text-[11px] font-bold">
            <Sparkles className="w-3 h-3" />
            {appliedCoupon.code} Applied
          </span>
        )}
      </div>

      {appliedCoupon ? (
        <div className="flex items-center justify-between bg-emerald-50/60 border border-emerald-200 px-3 py-2.5 rounded-xl">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-[#58BB87]" />
            <span>
              Coupon &quot;{appliedCoupon.code}&quot; Active ({formatBadge(appliedCoupon)})
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setInputCode("");
              onRemove();
            }}
            className="text-xs font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
          >
            Remove
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            placeholder="Enter promo / coupon code"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value)}
            className="flex-1 px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-900 uppercase placeholder:normal-case focus:outline-hidden focus:border-[#F96176] focus:bg-white transition"
          />
          <button
            type="submit"
            disabled={applying}
            className="px-4 py-2 bg-[#F96176] hover:bg-[#e0485d] text-white text-xs font-bold rounded-xl transition cursor-pointer disabled:opacity-60"
          >
            {applying ? "Checking..." : "Apply"}
          </button>
        </form>
      )}

      {message && (
        <p
          className={`text-xs font-semibold ${
            message.isError ? "text-rose-600" : "text-[#58BB87]"
          }`}
        >
          {message.text}
        </p>
      )}

      {availableCoupons.length > 0 && (
        <div className="pt-2 border-t border-gray-100 space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
            Available Offers ({availableCoupons.length})
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {availableCoupons.map((c) => {
              const isApplied = appliedCoupon?.id === c.id;
              return (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs transition ${
                    isApplied
                      ? "bg-emerald-50/50 border-[#58BB87]"
                      : "bg-gray-50/70 border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-extrabold text-gray-900">
                        {c.code}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-50 text-[#F96176] border border-rose-200 text-[10px] font-bold">
                        {formatBadge(c)}
                      </span>
                    </div>
                    {c.description && (
                      <p className="text-[11px] text-gray-500 truncate mt-0.5">
                        {c.description}
                      </p>
                    )}
                    {!c.isNoLimit && c.minAmount ? (
                      <span className="text-[10px] text-gray-400 block">
                        Min spend: {currencySymbol}
                        {c.minAmount}
                      </span>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    disabled={applying || isApplied}
                    onClick={() => handleChipClick(c)}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer disabled:opacity-60 ${
                      isApplied
                        ? "bg-[#58BB87] text-white"
                        : "bg-white hover:bg-[#F96176] text-[#F96176] hover:text-white border border-rose-200"
                    }`}
                  >
                    {isApplied ? "Applied" : "Apply"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
