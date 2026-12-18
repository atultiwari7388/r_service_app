import { db } from "@/lib/firebase";
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  AppliedCommission,
  JobSettlement,
  PlanCommissionConfig,
  buildSettlement,
  extractCommissionConfig,
  isSubscriptionActive,
  resolveCommission,
  resolveLabourCommission,
  roundMoney,
} from "@/lib/commission";
import { getAcceptedOffer, getExecutingTechnicianId } from "@/lib/jobWorkflow";
import type { HistoryItem } from "@/types/types";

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

/** Customer (fleet owner / driver) plan → service fee config. */
export async function loadCustomerCommissionConfig(
  customerUid?: string | null
): Promise<PlanCommissionConfig | null> {
  if (!customerUid) return null;
  try {
    const snap = await getDoc(doc(db, "Users", customerUid));
    if (!snap.exists()) return null;
    return resolveSubscriptionCommission(snap.data()?.currentSubscription);
  } catch (err) {
    console.warn("Could not load customer subscription:", err);
    return null;
  }
}

/**
 * Resolves the workshop owner UID for `uid` (if `uid` is a team member whose
 * wallet/plan belongs to `createdBy` / `ownerId`).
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

/** Workshop owner plan → mechanic Admin Charges config (team members inherit owner's plan). */
export async function loadWorkshopCommissionConfig(
  workshopOwnerUid?: string | null
): Promise<PlanCommissionConfig | null> {
  const resolvedOwner = await resolveMechanicOwnerId(workshopOwnerUid);
  if (!resolvedOwner) return null;
  try {
    const snap = await getDoc(doc(db, "Mechanics", resolvedOwner));
    if (!snap.exists()) return null;
    return resolveSubscriptionCommission(snap.data()?.currentSubscription);
  } catch (err) {
    console.warn("Could not load workshop subscription:", err);
    return null;
  }
}

function formatRuleLabel(rule: AppliedCommission): string {
  if (!rule || rule.rate <= 0 || rule.source === "none") return "0%";
  return rule.type === "percentage" ? `${rule.rate.toFixed(1)}%` : `$${rule.rate.toFixed(2)} flat`;
}

// ─── Unified Tracking Ledger (`trackjobspayment`) ──────────────────────────

export async function recordJobPaymentTracking(params: {
  jobId: string;
  userId: string;
  mechanicId: string;
  mechanicName?: string;
  payMode: string;
  amount: number;
  arrivalCharges: number;
  fixCharges: number;
  perHourCharges: number;
  isPriceEnabled?: boolean;
  currencyCode?: string;
  paymentIntentId?: string | null;
  stripeSessionId?: string | null;
  jobData?: Record<string, any> | null;
}): Promise<void> {
  const jobDocId = params.jobId.startsWith("#") ? params.jobId : `#${params.jobId}`;
  const isOnline = params.payMode.trim().toLowerCase() === "online";
  const paymentMethod = isOnline ? "stripe" : "cod";
  const paymentStatus = isOnline ? "paid" : "cod_pending";
  const currency = (params.currencyCode || "USD").toUpperCase();

  try {
    await setDoc(
      doc(db, "trackjobspayment", jobDocId),
      {
        jobId: jobDocId,
        orderId: params.jobData?.orderId || jobDocId,
        jobStatus: 3,
        paymentStage: "upfront",
        userId: params.userId,
        userName: params.jobData?.userName || "",
        mechanicId: params.mechanicId,
        mechanicName: params.mechanicName || "",
        serviceName: params.jobData?.selectedService || "",
        isPriceEnabled: Boolean(params.isPriceEnabled),
        payMode: params.payMode,
        paymentMethod,
        paymentStatus,
        upfrontPayMode: params.payMode,
        upfrontAmount: roundMoney(params.amount),
        amount: roundMoney(params.amount),
        arrivalCharges: roundMoney(params.arrivalCharges),
        fixCharges: roundMoney(params.fixCharges),
        perHourCharges: roundMoney(params.perHourCharges),
        currency,
        ...(params.paymentIntentId
          ? { stripePaymentIntentId: params.paymentIntentId }
          : {}),
        ...(params.stripeSessionId
          ? { stripeSessionId: params.stripeSessionId }
          : {}),
        source: "web_customer_app",
        paidAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("recordJobPaymentTracking warning:", err);
  }
}

export async function recordFinalJobPaymentTracking(params: {
  jobId: string;
  payMode: string;
  finalAmount: number;
  upfrontAmount: number;
  hoursWorked: number;
  perHourCharges: number;
  perHourTotal: number;
  calculatedAmount?: number;
  currencyCode?: string;
  paymentIntentId?: string | null;
  stripeSessionId?: string | null;
}): Promise<void> {
  const jobDocId = params.jobId.startsWith("#") ? params.jobId : `#${params.jobId}`;
  const isOnline = params.payMode.trim().toLowerCase() === "online";
  const finalPaymentStatus = isOnline ? "paid" : "cod_pending";
  const finalPaymentMethod = isOnline ? "stripe" : "cod";
  const totalAmount = roundMoney(params.upfrontAmount + params.finalAmount);

  try {
    await setDoc(
      doc(db, "trackjobspayment", jobDocId),
      {
        jobStatus: 5,
        paymentStage: "completed",
        finalPayMode: params.payMode,
        finalPaymentMethod,
        finalPaymentStatus,
        finalAmount: roundMoney(params.finalAmount),
        ...(typeof params.calculatedAmount === "number"
          ? { finalCalculatedAmount: roundMoney(params.calculatedAmount) }
          : {}),
        upfrontAmount: roundMoney(params.upfrontAmount),
        amount: totalAmount,
        hoursWorked: params.hoursWorked,
        perHourCharges: roundMoney(params.perHourCharges),
        perHourTotal: roundMoney(params.perHourTotal),
        currency: (params.currencyCode || "USD").toUpperCase(),
        ...(params.paymentIntentId
          ? { finalStripePaymentIntentId: params.paymentIntentId }
          : {}),
        ...(params.stripeSessionId
          ? { finalStripeSessionId: params.stripeSessionId }
          : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("recordFinalJobPaymentTracking warning:", err);
  }
}

// ─── Two-Stage Admin Charges & Wallet Settlement ───────────────────────────

/**
 * Stage 1 settlement: credits/logs upfront Arrival (or Fix) payment and
 * deducts Admin Charges #1 on that upfront amount. Idempotent per job.
 */
export async function settleUpfrontPayment(params: {
  jobId: string;
  mechanicId: string;
  upfrontAmount: number;
  payMode: string;
  isFixPrice: boolean;
  currencyCode?: string;
  jobData?: Record<string, any> | null;
}): Promise<void> {
  const jobDocId = params.jobId.startsWith("#") ? params.jobId : `#${params.jobId}`;
  const cleanJobId = jobDocId.replace(/^#/, "").trim();
  const roundedAmount = roundMoney(params.upfrontAmount);
  if (!cleanJobId || !params.mechanicId.trim() || roundedAmount <= 0) return;

  try {
    const resolvedJobData =
      params.jobData ||
      (await getDoc(doc(db, "jobs", jobDocId))).data() ||
      (await getDoc(doc(db, "jobs", cleanJobId))).data() ||
      {};

    const ownerId = await resolveMechanicOwnerId(params.mechanicId);
    if (!ownerId) return;

    const selectedService = String(resolvedJobData.selectedService || "");
    const currency = (params.currencyCode || resolvedJobData.currency || "USD").toUpperCase();
    const isOnline = params.payMode.trim().toLowerCase() === "online";
    const stageKey = params.isFixPrice ? "fix_upfront" : "arrival_upfront";
    const stageTitle = params.isFixPrice ? "Fix Charges" : "Arrival Charges";

    const config = await loadWorkshopCommissionConfig(ownerId);
    const rule = resolveCommission(config, selectedService, roundedAmount, { capAtBase: true });
    const commissionAmount = rule.amount;

    const mechanicRef = doc(db, "Mechanics", ownerId);
    const incTxId = `inc_arr_${cleanJobId}`;
    const commTxId = `comm_arr_${cleanJobId}`;
    const incWalletRef = doc(db, "Mechanics", ownerId, "wallets", incTxId);
    const commWalletRef = doc(db, "Mechanics", ownerId, "wallets", commTxId);
    const legacyCommRef = doc(db, "Mechanics", ownerId, "wallets", `comm_${cleanJobId}`);
    const globalIncRef = doc(db, "mechanicTransactions", incTxId);
    const globalCommRef = doc(db, "mechanicTransactions", commTxId);
    const settlementRef = doc(db, "jobSettlements", cleanJobId);

    await runTransaction(db, async (tx) => {
      const existingComm = await tx.get(commWalletRef);
      const existingLegacy = await tx.get(legacyCommRef);
      if (existingComm.exists() || existingLegacy.exists()) return;

      const mecSnap = await tx.get(mechanicRef);
      const mecData = mecSnap.data() || {};
      const mechanicName = String(
        mecData.workshopName || mecData.userName || mecData.name || ""
      );
      const assignedMemberName = String(
        resolvedJobData.assignedMemberName || ""
      ).trim();
      const technicianPersonalName =
        assignedMemberName ||
        String(mecData.name || mecData.userName || mechanicName);

      const currentWallet = roundMoney(Number(mecData.wallet) || 0);
      const currentTotalEarned = roundMoney(Number(mecData.totalEarned) || 0);
      const currentTotalCommission = roundMoney(Number(mecData.totalCommissionPaid) || 0);

      const afterIncomeWallet = isOnline ? roundMoney(currentWallet + roundedAmount) : currentWallet;
      const finalWallet = roundMoney(afterIncomeWallet - commissionAmount);

      const chargeDetails = {
        ...(params.isFixPrice
          ? { fixCharges: roundedAmount }
          : { arrivalCharges: roundedAmount }),
        upfrontAmount: roundedAmount,
        commissionBase: roundedAmount,
        onlineCollectedAmount: isOnline ? roundedAmount : 0,
      };

      const ruleSnapshot = {
        planId: rule.planId || "",
        planName: rule.planName || "",
        feeType: rule.type,
        feeValue: rule.rate,
        source: rule.source,
        baseAmount: roundedAmount,
      };

      const orderId = String(resolvedJobData.orderId || jobDocId);
      const userId = String(resolvedJobData.userId || "");
      const userName = String(resolvedJobData.userName || "");

      const incPayload = {
        txId: incTxId,
        mechanicOwnerId: ownerId,
        mechanicName,
        performedById: params.mechanicId,
        userId,
        userName,
        type: "income",
        paymentStage: stageKey,
        direction: isOnline ? "credit" : "cash_collected",
        amount: roundedAmount,
        balanceBefore: currentWallet,
        balanceAfter: afterIncomeWallet,
        jobId: jobDocId,
        orderId,
        serviceName: selectedService,
        payMode: params.payMode,
        currency,
        status: isOnline ? "completed" : "collected_cash",
        chargeBreakdown: chargeDetails,
        note: isOnline
          ? `Online ${stageTitle} received for Job #${cleanJobId}`
          : `Cash ${stageTitle} collected for Job #${cleanJobId}`,
        createdAt: serverTimestamp(),
      };

      const commPayload = {
        txId: commTxId,
        mechanicOwnerId: ownerId,
        mechanicName,
        performedById: params.mechanicId,
        userId,
        userName,
        type: "commission",
        paymentStage: stageKey,
        direction: "debit",
        amount: commissionAmount,
        balanceBefore: afterIncomeWallet,
        balanceAfter: finalWallet,
        jobId: jobDocId,
        orderId,
        serviceName: selectedService,
        payMode: params.payMode,
        currency,
        status: "completed",
        ruleSnapshot,
        chargeBreakdown: chargeDetails,
        note:
          rule.rate > 0
            ? `Admin Charges (${formatRuleLabel(rule)}) on ${stageTitle} ($${roundedAmount.toFixed(
                2
              )}) for Job #${cleanJobId}`
            : `0% admin charges on ${stageTitle} for Job #${cleanJobId}`,
        createdAt: serverTimestamp(),
      };

      tx.set(incWalletRef, incPayload);
      tx.set(globalIncRef, incPayload);
      tx.set(commWalletRef, commPayload);
      tx.set(globalCommRef, commPayload);

      tx.set(
        mechanicRef,
        {
          wallet: finalWallet,
          totalEarned: roundMoney(currentTotalEarned + roundedAmount),
          totalCommissionPaid: roundMoney(currentTotalCommission + commissionAmount),
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );

      const onlineCollected = isOnline ? roundedAmount : 0;
      const netOnlineVsComm = roundMoney(onlineCollected - commissionAmount);
      const direction =
        netOnlineVsComm >= 0 ? "platform_owes_mechanic" : "mechanic_owes_platform";
      const balanceDue = Math.abs(netOnlineVsComm);

      tx.set(
        settlementRef,
        {
          id: cleanJobId,
          jobId: jobDocId,
          orderId,
          selectedService,
          currency,
          customerId: userId,
          customerName: userName,
          workshopOwnerId: ownerId,
          workshopName: mechanicName,
          technicianId: params.mechanicId,
          technicianName: technicianPersonalName,
          upfrontSettled: true,
          upfrontType: params.isFixPrice ? "fix" : "arrival",
          upfrontAmount: roundedAmount,
          upfrontPayMode: isOnline ? "online" : "cash",
          upfrontCommission: commissionAmount,
          upfrontCommissionRule: {
            amount: commissionAmount,
            type: rule.type,
            rate: rule.rate,
            source: rule.source,
            planId: rule.planId || "",
            planName: rule.planName || "",
          },
          workOrderAmount: roundedAmount,
          customerServiceFee: 0,
          totalCharged: roundedAmount,
          mechanicCommission: commissionAmount,
          mechanicNetEarning: roundMoney(roundedAmount - commissionAmount),
          platformRevenue: commissionAmount,
          payMode: isOnline ? "online" : "cash",
          collectedBy: isOnline ? "platform" : "mechanic",
          onlineCollectedAmount: onlineCollected,
          cashCollectedAmount: isOnline ? 0 : roundedAmount,
          direction,
          balanceDue,
          status: params.isFixPrice
            ? balanceDue > 0
              ? "pending"
              : "settled"
            : "upfront_settled",
          chargeBreakdown: chargeDetails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    await setDoc(
      doc(db, "jobs", jobDocId),
      { upfrontCommissionSettled: true, settlementId: cleanJobId },
      { merge: true }
    );
  } catch (err) {
    console.warn("settleUpfrontPayment warning:", err);
  }
}

/**
 * Stage 2 settlement: settles remaining Labour / Per-Hour charges on customer
 * satisfaction sign-off (`status == 5`) and deducts Admin Charges #2 ONLY for
 * Online payments (`codNoAdminCharges: true` -> 0 Admin Charges on Cash/COD).
 */
export async function settleCompletedJob(params: {
  jobId: string;
  mechanicId: string;
  fallbackArrivalCharges: number;
  fallbackFixCharges: number;
  fallbackPerHourCharges: number;
  finalPayModeOverride?: string;
  finalPaidAmountOverride?: number;
  jobDataOverride?: Record<string, any> | null;
}): Promise<void> {
  const jobDocId = params.jobId.startsWith("#") ? params.jobId : `#${params.jobId}`;
  const cleanJobId = jobDocId.replace(/^#/, "").trim();
  if (!cleanJobId || !params.mechanicId.trim()) return;

  try {
    const jobData =
      params.jobDataOverride ||
      (await getDoc(doc(db, "jobs", jobDocId))).data() ||
      (await getDoc(doc(db, "jobs", cleanJobId))).data() ||
      {};

    const ownerId = await resolveMechanicOwnerId(params.mechanicId);
    if (!ownerId) return;

    const selectedService = String(jobData.selectedService || "");
    const currency = String(jobData.currency || jobData.paidCurrency || "USD").toUpperCase();
    const breakdown = (jobData.chargeBreakdown || {}) as Record<string, any>;

    const arrival = Number(
      breakdown.arrivalCharges ?? params.fallbackArrivalCharges ?? 0
    );
    const fix = Number(breakdown.fixCharges ?? params.fallbackFixCharges ?? 0);
    const perHour = Number(breakdown.perHourCharges ?? params.fallbackPerHourCharges ?? 0);
    const hoursWorked = Number(breakdown.hoursWorked ?? (perHour > 0 ? 1 : 0));
    const perHourTotal = roundMoney(
      Number(breakdown.perHourTotal ?? perHour * hoursWorked)
    );
    const totalJobAmount =
      Number(breakdown.totalJobAmount) > 0
        ? roundMoney(Number(breakdown.totalJobAmount))
        : roundMoney(arrival + perHourTotal + fix);

    const isFixJob =
      jobData.fixPriceEnabled === true || (fix > 0 && arrival <= 0 && perHourTotal <= 0);

    const upfrontPayMode = String(jobData.upfrontPayMode || jobData.payMode || "Online");
    const recordedUpfront = Number(jobData.upfrontPaidAmount) || 0;
    const upfrontAmount =
      recordedUpfront > 0 ? roundMoney(recordedUpfront) : roundMoney(isFixJob ? fix : arrival);

    if (upfrontAmount > 0) {
      await settleUpfrontPayment({
        jobId: jobDocId,
        mechanicId: params.mechanicId,
        upfrontAmount,
        payMode: upfrontPayMode,
        isFixPrice: isFixJob,
        currencyCode: currency,
        jobData,
      });
    }

    const recordedFinal = Number(jobData.finalPaidAmount) || 0;
    const finalAmount =
      typeof params.finalPaidAmountOverride === "number"
        ? roundMoney(params.finalPaidAmountOverride)
        : recordedFinal > 0
        ? roundMoney(recordedFinal)
        : isFixJob
        ? 0
        : roundMoney(Math.max(0, totalJobAmount - upfrontAmount));

    if (finalAmount <= 0) {
      const settlementRef = doc(db, "jobSettlements", cleanJobId);
      try {
        const snap = await getDoc(settlementRef);
        if (snap.exists()) {
          const s = snap.data() || {};
          const balanceDue = roundMoney(Number(s.balanceDue) || 0);
          await setDoc(
            settlementRef,
            {
              finalSettled: true,
              finalAmount: 0,
              finalCommission: 0,
              status: balanceDue > 0 ? "pending" : "settled",
              completedAt: s.completedAt || new Date().toISOString(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      } catch (finalizeErr) {
        console.warn("settleCompletedJob finalize zero-final warning:", finalizeErr);
      }
      await setDoc(
        doc(db, "jobs", jobDocId),
        { commissionSettled: true, finalCommissionSettled: true, settlementId: cleanJobId },
        { merge: true }
      );
      return;
    }

    const finalPayMode = String(
      params.finalPayModeOverride || jobData.finalPayMode || jobData.payMode || "COD"
    );
    const isFinalOnline = finalPayMode.trim().toLowerCase() === "online";

    const config = await loadWorkshopCommissionConfig(ownerId);
    const rule = resolveLabourCommission(config, selectedService, finalAmount, { capAtBase: true });
    // Stage 2 policy: Charge Labour Admin Charges ONLY on Online payments; COD is exempt ($0).
    const finalCommission = isFinalOnline ? rule.amount : 0;

    const mechanicRef = doc(db, "Mechanics", ownerId);
    const incHrTxId = `inc_hr_${cleanJobId}`;
    const commHrTxId = `comm_hr_${cleanJobId}`;
    const incHrWalletRef = doc(db, "Mechanics", ownerId, "wallets", incHrTxId);
    const commHrWalletRef = doc(db, "Mechanics", ownerId, "wallets", commHrTxId);
    const legacyCommRef = doc(db, "Mechanics", ownerId, "wallets", `comm_${cleanJobId}`);
    const commArrWalletRef = doc(db, "Mechanics", ownerId, "wallets", `comm_arr_${cleanJobId}`);
    const globalIncHrRef = doc(db, "mechanicTransactions", incHrTxId);
    const globalCommHrRef = doc(db, "mechanicTransactions", commHrTxId);
    const settlementRef = doc(db, "jobSettlements", cleanJobId);

    await runTransaction(db, async (tx) => {
      const existingHrInc = await tx.get(incHrWalletRef);
      const existingHrComm = await tx.get(commHrWalletRef);
      const existingLegacy = await tx.get(legacyCommRef);
      if (existingHrInc.exists() || existingHrComm.exists() || existingLegacy.exists()) return;

      const existingArrComm = await tx.get(commArrWalletRef);
      const settlementSnap = await tx.get(settlementRef);
      const settlementData = settlementSnap.data() || {};

      const mecSnap = await tx.get(mechanicRef);
      const mecData = mecSnap.data() || {};
      const mechanicName = String(
        mecData.workshopName || mecData.userName || mecData.name || ""
      );
      const assignedMemberName = String(
        jobData.assignedMemberName || ""
      ).trim();
      const technicianPersonalName =
        assignedMemberName ||
        String(mecData.name || mecData.userName || mechanicName);

      const currentWallet = roundMoney(Number(mecData.wallet) || 0);
      const currentTotalEarned = roundMoney(Number(mecData.totalEarned) || 0);
      const currentTotalCommission = roundMoney(Number(mecData.totalCommissionPaid) || 0);

      const afterIncomeWallet = isFinalOnline
        ? roundMoney(currentWallet + finalAmount)
        : currentWallet;
      const finalWallet = roundMoney(afterIncomeWallet - finalCommission);

      const chargeDetails = {
        arrivalCharges: roundMoney(arrival),
        perHourCharges: roundMoney(perHour),
        hoursWorked,
        perHourTotal,
        fixCharges: roundMoney(fix),
        upfrontAmount,
        finalAmount,
        agreedPerHourAmount: finalAmount,
        commissionBase: isFinalOnline ? finalAmount : 0,
        totalJobAmount: roundMoney(upfrontAmount + finalAmount),
      };

      const ruleSnapshot = {
        planId: rule.planId || "",
        planName: rule.planName || "",
        feeType: rule.type,
        feeValue: isFinalOnline ? rule.rate : 0,
        source: isFinalOnline ? rule.source : "cod_exempt",
        baseAmount: isFinalOnline ? finalAmount : 0,
        codNoAdminCharges: !isFinalOnline,
      };

      const orderId = String(jobData.orderId || jobDocId);
      const userId = String(jobData.userId || "");
      const userName = String(jobData.userName || "");

      const incPayload = {
        txId: incHrTxId,
        mechanicOwnerId: ownerId,
        mechanicName,
        performedById: params.mechanicId,
        userId,
        userName,
        type: "income",
        paymentStage: "per_hour_final",
        direction: isFinalOnline ? "credit" : "cash_collected",
        amount: finalAmount,
        balanceBefore: currentWallet,
        balanceAfter: afterIncomeWallet,
        jobId: jobDocId,
        orderId,
        serviceName: selectedService,
        payMode: finalPayMode,
        currency,
        status: isFinalOnline ? "completed" : "collected_cash",
        chargeBreakdown: chargeDetails,
        note: isFinalOnline
          ? `Online Labour Charge (${hoursWorked.toFixed(1)}h) received for Job #${cleanJobId}`
          : `Cash Labour Charge (${hoursWorked.toFixed(1)}h) collected for Job #${cleanJobId} (No Admin Charges on COD)`,
        createdAt: serverTimestamp(),
      };

      tx.set(incHrWalletRef, incPayload);
      tx.set(globalIncHrRef, incPayload);

      if (isFinalOnline) {
        const commPayload = {
          txId: commHrTxId,
          mechanicOwnerId: ownerId,
          mechanicName,
          performedById: params.mechanicId,
          userId,
          userName,
          type: "commission",
          paymentStage: "per_hour_final",
          direction: "debit",
          amount: finalCommission,
          balanceBefore: afterIncomeWallet,
          balanceAfter: finalWallet,
          jobId: jobDocId,
          orderId,
          serviceName: selectedService,
          payMode: finalPayMode,
          currency,
          status: "completed",
          ruleSnapshot,
          chargeBreakdown: chargeDetails,
          note:
            rule.rate > 0
              ? `Admin Charges (${formatRuleLabel(rule)}) on Labour Charges ($${finalAmount.toFixed(
                  2
                )}) for Job #${cleanJobId}`
              : `0% admin charges on Labour Charges for Job #${cleanJobId}`,
          createdAt: serverTimestamp(),
        };
        tx.set(commHrWalletRef, commPayload);
        tx.set(globalCommHrRef, commPayload);
      }

      tx.set(
        mechanicRef,
        {
          wallet: finalWallet,
          totalEarned: roundMoney(currentTotalEarned + finalAmount),
          totalCommissionPaid: roundMoney(currentTotalCommission + finalCommission),
          updated_at: serverTimestamp(),
        },
        { merge: true }
      );

      const settledUpfrontAmt = settlementSnap.exists()
        ? roundMoney(Number(settlementData.upfrontAmount ?? upfrontAmount))
        : upfrontAmount;
      const settledUpfrontComm = existingArrComm.exists()
        ? roundMoney(Number(settlementData.upfrontCommission || 0))
        : 0;
      const isUpfrontOnline = upfrontPayMode.trim().toLowerCase() === "online";
      const upfrontOnlineAmt = settlementSnap.exists()
        ? roundMoney(
            Number(
              settlementData.onlineCollectedAmount ??
                (isUpfrontOnline ? settledUpfrontAmt : 0)
            )
          )
        : isUpfrontOnline
        ? settledUpfrontAmt
        : 0;

      const totalWorkOrder = roundMoney(settledUpfrontAmt + finalAmount);
      const totalCommission = roundMoney(settledUpfrontComm + finalCommission);
      const netEarning = roundMoney(totalWorkOrder - totalCommission);
      const totalOnlineCollected = roundMoney(
        upfrontOnlineAmt + (isFinalOnline ? finalAmount : 0)
      );
      const totalCashCollected = roundMoney(totalWorkOrder - totalOnlineCollected);
      const netOnlineVsComm = roundMoney(totalOnlineCollected - totalCommission);
      const direction =
        netOnlineVsComm >= 0 ? "platform_owes_mechanic" : "mechanic_owes_platform";
      const balanceDue = Math.abs(netOnlineVsComm);

      const combinedPayMode =
        isUpfrontOnline && isFinalOnline
          ? "online"
          : !isUpfrontOnline && !isFinalOnline
          ? "cash"
          : "mixed";

      tx.set(
        settlementRef,
        {
          id: cleanJobId,
          jobId: jobDocId,
          orderId,
          selectedService,
          currency,
          customerId: userId,
          customerName: userName,
          workshopOwnerId: ownerId,
          workshopName: mechanicName,
          technicianId: params.mechanicId,
          technicianName: technicianPersonalName,
          finalSettled: true,
          finalAmount,
          finalPayMode: isFinalOnline ? "online" : "cash",
          finalCommission,
          finalCommissionRule: {
            amount: finalCommission,
            type: rule.type,
            rate: isFinalOnline ? rule.rate : 0,
            source: isFinalOnline ? rule.source : "cod_exempt",
            codNoAdminCharges: !isFinalOnline,
            planId: rule.planId || "",
            planName: rule.planName || "",
          },
          workOrderAmount: totalWorkOrder,
          customerServiceFee: 0,
          totalCharged: totalWorkOrder,
          mechanicCommission: totalCommission,
          mechanicCommissionRule: {
            amount: totalCommission,
            type: rule.type,
            rate: rule.rate,
            source: rule.source,
            planId: rule.planId || "",
            planName: rule.planName || "",
            twoStageCommission: true,
          },
          mechanicNetEarning: netEarning,
          platformRevenue: totalCommission,
          payMode: combinedPayMode,
          collectedBy:
            combinedPayMode === "online"
              ? "platform"
              : combinedPayMode === "cash"
              ? "mechanic"
              : "mixed",
          onlineCollectedAmount: totalOnlineCollected,
          cashCollectedAmount: totalCashCollected,
          direction,
          balanceDue,
          status: balanceDue > 0 ? "pending" : "settled",
          chargeBreakdown: chargeDetails,
          completedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });

    await setDoc(
      doc(db, "jobs", jobDocId),
      {
        commissionSettled: true,
        finalCommissionSettled: true,
        settlementId: cleanJobId,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("settleCompletedJob warning:", err);
  }
}

// ─── Legacy Backfill Compatibility (`CommissionsManager`) ────────────────────

export async function recordJobSettlement(params: {
  jobId?: string;
  job: HistoryItem;
  customerId: string;
  completedAt?: string;
}): Promise<JobSettlement | null> {
  const { job, customerId } = params;
  const accepted = getAcceptedOffer(job);
  const workOrderAmount = Number(job.finalDiagnosedAmount) || 0;
  if (!accepted || workOrderAmount <= 0) return null;

  const rawId = String(params.jobId || job.id || job.orderId || "").replace(/^#/, "");
  if (!rawId) return null;
  const settlementRef = doc(db, "jobSettlements", rawId);

  const existing = await getDoc(settlementRef);
  if (existing.exists()) return existing.data() as JobSettlement;

  const mechanicRule: AppliedCommission =
    job.mechanicCommissionRule ??
    resolveCommission(
      await loadWorkshopCommissionConfig(accepted.mId),
      job.selectedService,
      workOrderAmount,
      { capAtBase: true }
    );

  const settlement = buildSettlement({
    jobId: rawId,
    orderId: job.orderId,
    selectedService: job.selectedService,
    currency: job.paidCurrency || "USD",
    customerId,
    customerName: job.userName,
    workshopOwnerId: accepted.mId,
    workshopName: accepted.workshopName || accepted.mName,
    technicianId: getExecutingTechnicianId(accepted, job),
    technicianName: job.assignedMemberName || accepted.assignedMemberName || accepted.mName,
    workOrderAmount,
    customerServiceFeeRule: job.customerServiceFeeRule ?? null,
    mechanicCommissionRule: mechanicRule,
    payMode: job.payMode,
    completedAt: params.completedAt,
  });

  await setDoc(settlementRef, { ...settlement, createdAt: serverTimestamp() });

  const link = { settlementId: rawId };
  for (const ref of [
    doc(db, "jobs", `#${rawId}`),
    doc(db, "jobs", rawId),
    doc(db, "Users", customerId, "history", `#${rawId}`),
  ]) {
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) await updateDoc(ref, link);
    } catch (err) {
      console.warn("Could not link settlement on", ref.path, err);
    }
  }

  return settlement;
}
