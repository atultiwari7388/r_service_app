export type CouponDiscountType = "percentage" | "flat";

export type CouponTargetAudience = "mechanic" | "owner_driver" | "both";

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number;
  targetAudience: CouponTargetAudience;

  isNoLimit: boolean;
  minAmount?: number | null;
  maxDiscountAmount?: number | null;

  startDate?: string | null;
  expiryDate?: string | null;
  neverExpires: boolean;

  usageLimit?: number | null;
  perUserLimit?: number | null;
  usedCount: number;

  isActive: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface CouponValidationResult {
  isValid: boolean;
  message?: string;
  coupon?: Coupon;
  discountAmount?: number;
  finalAmount?: number;
}
