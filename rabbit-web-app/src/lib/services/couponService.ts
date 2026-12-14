import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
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
  if (!coupon.isNoLimit && coupon.minAmount && coupon.minAmount > 0 && safeAmount < coupon.minAmount) {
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
 * Fetch active coupons applicable to the requested audience
 */
export async function getAvailableCoupons(
  audience: CouponTargetAudience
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

/**
 * Fetch all coupons sorted by creation date (newest first)
 */
export async function getCoupons(): Promise<Coupon[]> {
  try {
    const colRef = collection(db, COUPONS_COLLECTION);
    const q = query(colRef, orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    const list: Coupon[] = [];
    snap.forEach((docSnap) => {
      list.push({ ...(docSnap.data() as Coupon), id: docSnap.id });
    });
    return list;
  } catch {
    // Fallback if index isn't created yet
    const colRef = collection(db, COUPONS_COLLECTION);
    const snap = await getDocs(colRef);
    const list: Coupon[] = [];
    snap.forEach((docSnap) => {
      list.push({ ...(docSnap.data() as Coupon), id: docSnap.id });
    });
    list.sort((a, b) => {
      const aTime = a.createdAt?.seconds || 0;
      const bTime = b.createdAt?.seconds || 0;
      return bTime - aTime;
    });
    return list;
  }
}

/**
 * Create a new coupon
 */
export async function createCoupon(
  couponData: Omit<Coupon, "id" | "usedCount" | "createdAt" | "updatedAt">
): Promise<string> {
  const cleanCode = couponData.code.trim().toUpperCase();

  // Check if coupon code already exists
  const existingQ = query(
    collection(db, COUPONS_COLLECTION),
    where("code", "==", cleanCode)
  );
  const existingSnap = await getDocs(existingQ);
  if (!existingSnap.empty) {
    throw new Error(`Coupon with code "${cleanCode}" already exists.`);
  }

  const now = Timestamp.now();
  const payload: Omit<Coupon, "id"> = {
    ...couponData,
    code: cleanCode,
    description: couponData.description.trim(),
    discountType: couponData.discountType,
    discountValue: Number(couponData.discountValue) || 0,
    targetAudience: couponData.targetAudience,
    isNoLimit: Boolean(couponData.isNoLimit),
    minAmount: couponData.isNoLimit ? null : Number(couponData.minAmount) || null,
    maxDiscountAmount: couponData.isNoLimit
      ? null
      : Number(couponData.maxDiscountAmount) || null,
    neverExpires: Boolean(couponData.neverExpires),
    startDate: couponData.startDate || null,
    expiryDate: couponData.neverExpires ? null : couponData.expiryDate || null,
    usageLimit: couponData.usageLimit ? Number(couponData.usageLimit) : null,
    perUserLimit: couponData.perUserLimit ? Number(couponData.perUserLimit) : 1,
    usedCount: 0,
    isActive: couponData.isActive !== false,
    createdAt: now,
    updatedAt: now,
  };

  const docRef = await addDoc(collection(db, COUPONS_COLLECTION), payload);
  return docRef.id;
}

/**
 * Update an existing coupon
 */
export async function updateCoupon(
  id: string,
  couponData: Partial<Coupon>
): Promise<void> {
  const docRef = doc(db, COUPONS_COLLECTION, id);

  const updates: Record<string, any> = {
    ...couponData,
    updatedAt: Timestamp.now(),
  };

  if (couponData.code) {
    updates.code = couponData.code.trim().toUpperCase();
  }
  if (couponData.isNoLimit !== undefined) {
    updates.isNoLimit = Boolean(couponData.isNoLimit);
    if (couponData.isNoLimit) {
      updates.minAmount = null;
      updates.maxDiscountAmount = null;
    }
  }

  await updateDoc(docRef, updates);
}

/**
 * Toggle active status
 */
export async function toggleCouponStatus(
  id: string,
  isActive: boolean
): Promise<void> {
  const docRef = doc(db, COUPONS_COLLECTION, id);
  await updateDoc(docRef, {
    isActive,
    updatedAt: Timestamp.now(),
  });
}

/**
 * Delete a coupon
 */
export async function deleteCoupon(id: string): Promise<void> {
  const docRef = doc(db, COUPONS_COLLECTION, id);
  await deleteDoc(docRef);
}

/**
 * Validate a coupon and calculate discount
 */
export async function validateAndApplyCoupon(
  code: string,
  amount: number,
  audience: CouponTargetAudience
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

  // 1. Active check
  if (!coupon.isActive) {
    return { isValid: false, message: "This coupon is currently inactive." };
  }

  // 2. Audience target check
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

  // 3. Expiry date check
  if (!coupon.neverExpires && coupon.expiryDate) {
    const exp = parseBoundaryDate(coupon.expiryDate, true);
    if (!Number.isNaN(exp) && Date.now() > exp) {
      return { isValid: false, message: "This coupon has expired." };
    }
  }

  // 4. Start date check
  if (coupon.startDate) {
    const start = parseBoundaryDate(coupon.startDate, false);
    if (!Number.isNaN(start) && Date.now() < start) {
      return { isValid: false, message: "This coupon is not active yet." };
    }
  }

  // 5. Total usage limit check
  if (
    typeof coupon.usageLimit === "number" &&
    coupon.usageLimit > 0 &&
    coupon.usedCount >= coupon.usageLimit
  ) {
    return {
      isValid: false,
      message: "This coupon has reached its maximum redemption limit.",
    };
  }

  // 6 & 7. Minimum spend + dynamic discount calculation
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

/**
 * Increment coupon redemption counter
 */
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
