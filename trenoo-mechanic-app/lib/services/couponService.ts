import {
  collection,
  doc,
  getDocs,
  updateDoc,
  query,
  where,
  Timestamp,
  increment,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  Coupon,
  CouponTargetAudience,
  CouponValidationResult,
} from "@/types/coupon";

const COUPONS_COLLECTION = "coupons";

function parseBoundaryDate(val: string, endOfDay: boolean): number {
  const trimmed = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    return endOfDay
      ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime()
      : new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  }
  return new Date(trimmed).getTime();
}

export function isCouponCurrentlyValid(
  coupon: Coupon,
  audience?: CouponTargetAudience
): boolean {
  if (!coupon.isActive) return false;
  if (audience && coupon.targetAudience !== "both" && coupon.targetAudience !== audience) {
    return false;
  }
  const now = Date.now();
  if (!coupon.neverExpires && coupon.expiryDate) {
    const exp = parseBoundaryDate(coupon.expiryDate, true);
    if (!Number.isNaN(exp) && now > exp) return false;
  }
  if (coupon.startDate) {
    const start = parseBoundaryDate(coupon.startDate, false);
    if (!Number.isNaN(start) && now < start) return false;
  }
  if (
    typeof coupon.usageLimit === "number" &&
    coupon.usageLimit > 0 &&
    (coupon.usedCount || 0) >= coupon.usageLimit
  ) {
    return false;
  }
  return true;
}

export function calculateCouponDiscount(
  coupon: Coupon | null | undefined,
  amount: number
): {
  discountAmount: number;
  finalAmount: number;
  meetsMinAmount: boolean;
} {
  const safeAmount = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
  if (!coupon) {
    return { discountAmount: 0, finalAmount: safeAmount, meetsMinAmount: true };
  }
  if (
    !coupon.isNoLimit &&
    coupon.minAmount &&
    coupon.minAmount > 0 &&
    safeAmount < coupon.minAmount
  ) {
    return { discountAmount: 0, finalAmount: safeAmount, meetsMinAmount: false };
  }
  let discount = 0;
  if (coupon.discountType === "percentage") {
    discount = (safeAmount * coupon.discountValue) / 100;
    if (!coupon.isNoLimit && coupon.maxDiscountAmount && coupon.maxDiscountAmount > 0) {
      discount = Math.min(discount, coupon.maxDiscountAmount);
    }
  } else {
    discount = Math.min(safeAmount, coupon.discountValue);
  }
  discount = Math.min(safeAmount, Math.max(0, Math.round(discount * 100) / 100));
  const finalAmount = Math.max(0, Math.round((safeAmount - discount) * 100) / 100);
  return { discountAmount: discount, finalAmount, meetsMinAmount: true };
}

/**
 * Fetch active coupons created in Admin backend for the given audience ("mechanic" | "both")
 */
export async function getAvailableCoupons(
  audience: CouponTargetAudience = "mechanic"
): Promise<Coupon[]> {
  try {
    const snap = await getDocs(
      query(collection(db, COUPONS_COLLECTION), where("isActive", "==", true))
    );
    const list: Coupon[] = [];
    snap.forEach((docSnap) => {
      const coupon = { ...(docSnap.data() as Coupon), id: docSnap.id };
      if (isCouponCurrentlyValid(coupon, audience)) {
        list.push(coupon);
      }
    });
    list.sort((a, b) => {
      const aTime = a.createdAt?.seconds || 0;
      const bTime = b.createdAt?.seconds || 0;
      return bTime - aTime;
    });
    return list;
  } catch (err) {
    console.warn("Could not fetch available coupons:", err);
    return [];
  }
}

export async function validateAndApplyCoupon(
  code: string,
  amount: number,
  audience: CouponTargetAudience = "mechanic"
): Promise<CouponValidationResult> {
  const cleanCode = (code || "").trim().toUpperCase();
  if (!cleanCode) {
    return { isValid: false, message: "Please provide a coupon code." };
  }

  const q = query(
    collection(db, COUPONS_COLLECTION),
    where("code", "==", cleanCode)
  );
  const snap = await getDocs(q);

  if (snap.empty) {
    return { isValid: false, message: `Coupon "${cleanCode}" is invalid.` };
  }

  const couponDoc = snap.docs[0];
  const coupon = { ...(couponDoc.data() as Coupon), id: couponDoc.id };

  if (!coupon.isActive) {
    return { isValid: false, message: "This coupon is currently inactive." };
  }

  if (coupon.targetAudience !== "both" && coupon.targetAudience !== audience) {
    const roleName =
      coupon.targetAudience === "mechanic"
        ? "Mechanics & Workshops"
        : "Fleet Owners & Drivers";
    return {
      isValid: false,
      message: `This coupon is exclusively for ${roleName}.`,
    };
  }

  if (!coupon.neverExpires && coupon.expiryDate) {
    const exp = parseBoundaryDate(coupon.expiryDate, true);
    if (!Number.isNaN(exp) && Date.now() > exp) {
      return { isValid: false, message: "This coupon has expired." };
    }
  }

  if (coupon.startDate) {
    const start = parseBoundaryDate(coupon.startDate, false);
    if (!Number.isNaN(start) && Date.now() < start) {
      return { isValid: false, message: "This coupon is not active yet." };
    }
  }

  if (
    typeof coupon.usageLimit === "number" &&
    coupon.usageLimit > 0 &&
    (coupon.usedCount || 0) >= coupon.usageLimit
  ) {
    return {
      isValid: false,
      message: "This coupon has reached its maximum redemption limit.",
    };
  }

  const { discountAmount, finalAmount, meetsMinAmount } =
    calculateCouponDiscount(coupon, amount);

  if (!meetsMinAmount) {
    return {
      isValid: false,
      message: `Minimum order amount of $${coupon.minAmount} required to apply this coupon.`,
    };
  }

  return {
    isValid: true,
    message: `Coupon "${coupon.code}" applied successfully!`,
    coupon,
    discountAmount,
    finalAmount,
  };
}

export async function recordCouponUsage(couponId: string): Promise<void> {
  try {
    const docRef = doc(db, COUPONS_COLLECTION, couponId);
    await updateDoc(docRef, {
      usedCount: increment(1),
      updatedAt: Timestamp.now(),
    });
  } catch (err) {
    console.warn("Could not increment coupon usage count:", err);
  }
}
