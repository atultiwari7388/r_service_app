import { db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import {
  PlanCommissionConfig,
  extractCommissionConfig,
  isSubscriptionActive,
} from "@/lib/commission";

type SubscriptionLike =
  | {
      planId?: string | null;
      planName?: string | null;
      status?: string | null;
      commission?: PlanCommissionConfig | null;
      commissionSnapshot?: PlanCommissionConfig | null;
    }
  | null
  | undefined;

/** Live commission settings of a plan document (`subscriptionPlans/{planId}`). */
export async function loadPlanCommissionConfig(
  planId?: string | null
): Promise<PlanCommissionConfig | null> {
  if (!planId) return null;
  try {
    const snap = await getDoc(doc(db, "subscriptionPlans", planId));
    if (!snap.exists()) return null;
    return extractCommissionConfig({
      ...(snap.data() as PlanCommissionConfig),
      id: snap.id,
      name: snap.data()?.name,
    });
  } catch (err) {
    console.warn(`Could not load commission config for plan ${planId}:`, err);
    return null;
  }
}

/** Snapshot to store on `currentSubscription.commission` when a plan is activated. */
export async function buildCommissionSnapshot(
  plan: (PlanCommissionConfig & { id?: string; name?: string }) | null | undefined
): Promise<PlanCommissionConfig | null> {
  const embedded = extractCommissionConfig(plan);
  if (embedded) {
    if (!embedded.labourCommission && (plan?.id || embedded.planId)) {
      const live = await loadPlanCommissionConfig(plan?.id || embedded.planId);
      if (live?.labourCommission) {
        return { ...embedded, labourCommission: live.labourCommission };
      }
    }
    return embedded;
  }
  return loadPlanCommissionConfig(plan?.id);
}

/**
 * Commission config of an active subscription: the purchase-time snapshot,
 * or (for subscriptions bought before snapshots existed) the live plan.
 * Backfills `labourCommission` from the live plan if absent on older snapshots.
 */
export async function resolveSubscriptionCommission(
  subscription: SubscriptionLike
): Promise<PlanCommissionConfig | null> {
  if (!subscription || !isSubscriptionActive(subscription)) return null;
  const embedded = extractCommissionConfig(subscription);
  if (embedded) {
    if (!embedded.labourCommission && subscription.planId) {
      const live = await loadPlanCommissionConfig(subscription.planId);
      if (live?.labourCommission) {
        return { ...embedded, labourCommission: live.labourCommission };
      }
    }
    return embedded;
  }
  return loadPlanCommissionConfig(subscription.planId);
}

/**
 * Resolves the workshop owner UID for `uid` (team members inherit their owner's
 * wallet and subscription plan via `createdBy` or `ownerId`).
 */
export async function resolveMechanicOwnerId(uid?: string | null): Promise<string> {
  const clean = (uid || "").trim();
  if (!clean) return "";
  try {
    const snap = await getDoc(doc(db, "Mechanics", clean));
    if (!snap.exists()) return clean;
    const data = snap.data();
    const isMember =
      data?.isTeamMember === true ||
      String(data?.role || "")
        .trim()
        .toLowerCase() === "member";
    const ownerRef = String(data?.createdBy || data?.ownerId || "").trim();
    return isMember && ownerRef ? ownerRef : clean;
  } catch {
    return clean;
  }
}

/** Workshop owner plan → Admin Charges config (team members use their owner's plan). */
export async function loadWorkshopCommissionConfig(
  workshopOwnerUid?: string | null
): Promise<PlanCommissionConfig | null> {
  const ownerId = await resolveMechanicOwnerId(workshopOwnerUid);
  if (!ownerId) return null;
  try {
    const snap = await getDoc(doc(db, "Mechanics", ownerId));
    if (!snap.exists()) return null;
    return resolveSubscriptionCommission(snap.data()?.currentSubscription);
  } catch (err) {
    console.warn("Could not load workshop subscription:", err);
    return null;
  }
}
