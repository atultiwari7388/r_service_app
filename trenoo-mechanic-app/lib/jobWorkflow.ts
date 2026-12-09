/**
 * Roadside job state machine: single source of truth for the job lifecycle.
 *
 * Shared contract between `trenoo-mechanic-app` (lib/jobWorkflow.ts) and
 * `rabbit-web-app` (src/lib/jobWorkflow.ts). Aligned 1-for-1 with the mobile
 * Flutter apps (`rabbit_shop_app` and `rabbit_service_d_app`).
 * Keep the two copies identical in everything above the "App-specific helpers" marker.
 *
 *  status 0  Open request                  (customer posted; workshops quote → offer.status 1)
 *  status 2  Offer accepted / pay upfront  (customer accepted offer; awaiting Stripe arrival/fix payment)
 *  status 3  Upcoming / En route           (arrival/fix charges paid via Stripe; owner may assign team member)
 *  status 4  Ongoing / In progress         (Start Job tapped; timer running)
 *              repairCompletedByTechnician && !customerSignOff → awaiting customer sign-off (+ final pay/bargain)
 *  status 5  Completed                     (customer signed off & settled final balance)
 *  status -1 Cancelled
 *
 * Team-member assignment lives in sub-fields (`assignedMemberId`, `assignmentStatus`,
 * `memberArrivedAtSite`) so root `jobs.status` never deviates from `0..5 / -1`.
 */

export const JOB_STATUS = {
  OPEN: 0,
  QUOTED: 1,
  ACCEPTED: 2,
  /** Alias preserved for readability in dispatch checks */
  DISPATCHED: 2,
  ARRIVAL_PAID: 3,
  /** Alias preserved for readability in active checks */
  ON_SITE: 3,
  ONGOING: 4,
  /** Alias preserved for readability in active checks */
  WORK_ORDER: 4,
  COMPLETED: 5,
  CANCELLED: -1,
} as const;

export type JobStatusCode = 0 | 1 | 2 | 3 | 4 | 5 | -1;

export type AssignmentStatus =
  | "assigned"
  | "acknowledged"
  | "pending_member_acceptance"
  | "en_route"
  | "arrived"
  | "working"
  | "repairing"
  | "awaiting_signoff"
  | "completed";

export type JobPhase =
  | "open"
  | "awaiting_upfront_payment"
  | "en_route"
  | "repairing"
  | "awaiting_signoff"
  | "completed"
  | "cancelled";

export interface ChargeBreakdown {
  arrivalCharges?: number;
  perHourCharges?: number;
  hoursWorked?: number;
  perHourTotal?: number;
  agreedPerHourAmount?: number;
  fixCharges?: number;
  upfrontAmount?: number;
  finalAmount?: number;
  totalJobAmount?: number;
}

/** Minimal structural shapes so both apps' richer types satisfy them. */
export interface WorkflowOffer {
  mId: string;
  status: number;
  assignedMemberId?: string;
  assignedMemberName?: string;
  assignedMemberPhone?: string;
  isAssignedByOwner?: boolean;
}

export interface WorkflowJob {
  status: number;
  isPaid?: boolean;
  upfrontPaidAmount?: number;
  fixPriceEnabled?: boolean;
  repairCompletedByTechnician?: boolean;
  customerSignOff?: boolean;
  customerSignOffRejected?: boolean;
  customerSignOffNote?: string;
  finalDiagnosedAmount?: number;
  assignedMemberId?: string;
  assignedMemberName?: string;
  assignedMemberPhone?: string;
  assignmentStatus?: string;
  memberArrivedAtSite?: boolean;
  mechanicsOffer?: WorkflowOffer[];
  chargeBreakdown?: ChargeBreakdown;
}

/** Resolve assigned member UID checking root job first (mobile convention), then offer. */
export function resolveAssignedMemberId(
  offer: WorkflowOffer | undefined | null,
  job?: Pick<WorkflowJob, "assignedMemberId"> | null
): string {
  const rootId = (job?.assignedMemberId || "").trim();
  if (rootId && rootId !== "self") return rootId;
  const offerId = (offer?.assignedMemberId || "").trim();
  if (offerId && offerId !== "self") return offerId;
  return "";
}

/** True when the job/offer is assigned by the workshop owner to another team member. */
export function isDelegatedOffer(
  offer: WorkflowOffer | undefined | null,
  job?: Pick<WorkflowJob, "assignedMemberId"> | null
): boolean {
  const memberId = resolveAssignedMemberId(offer, job);
  return Boolean(memberId && memberId !== offer?.mId);
}

/** UID of the person physically executing the job. */
export function getExecutingTechnicianId(
  offer: WorkflowOffer | undefined | null,
  job?: Pick<WorkflowJob, "assignedMemberId"> | null
): string {
  if (!offer) return (job?.assignedMemberId || "").trim();
  const memberId = resolveAssignedMemberId(offer, job);
  return memberId && memberId !== offer.mId ? memberId : offer.mId;
}

/**
 * The offer the customer accepted. Only exists once the job left the open
 * phase; losing bids keep `status: 1` and are never returned here.
 */
export function getAcceptedOffer<O extends WorkflowOffer>(
  job: { status: number; mechanicsOffer?: O[] } | null | undefined
): O | undefined {
  if (!job || !Array.isArray(job.mechanicsOffer)) return undefined;
  if (job.status === JOB_STATUS.OPEN) return undefined;
  return (
    job.mechanicsOffer.find((o) => o.status >= JOB_STATUS.ACCEPTED) ||
    (job.status === JOB_STATUS.CANCELLED
      ? job.mechanicsOffer.find((o) => o.status === JOB_STATUS.CANCELLED)
      : undefined)
  );
}

/** Derive the lifecycle phase purely from persisted mobile-compatible fields. */
export function getJobPhase(job: WorkflowJob): JobPhase {
  switch (job.status) {
    case JOB_STATUS.CANCELLED:
      return "cancelled";
    case JOB_STATUS.COMPLETED:
      return "completed";
    case JOB_STATUS.ACCEPTED:
      return "awaiting_upfront_payment";
    case JOB_STATUS.ARRIVAL_PAID:
      return "en_route";
    case JOB_STATUS.ONGOING:
      if (job.customerSignOff) return "completed";
      return job.repairCompletedByTechnician ? "awaiting_signoff" : "repairing";
    default:
      return "open";
  }
}

/** Phase-level guards shared across both web apps. */
export const canPayUpfront = (job: WorkflowJob) =>
  getJobPhase(job) === "awaiting_upfront_payment";
export const canPay = canPayUpfront;
export const canStartJob = (job: WorkflowJob) => getJobPhase(job) === "en_route";
export const canMarkRepairFinished = (job: WorkflowJob) =>
  getJobPhase(job) === "repairing" && !job.repairCompletedByTechnician;
export const canCustomerSignOff = (job: WorkflowJob) =>
  getJobPhase(job) === "awaiting_signoff";

// ─── App-specific helpers (mechanic app) ─────────────────────────────────────

/**
 * Normalised team-member detection. Firestore records use "member"/"Member",
 * or only carry `ownerId` / `isTeamMember: true`.
 */
export function isTeamMemberProfile(
  profile:
    | { role?: string | null; ownerId?: string | null; isTeamMember?: boolean | null }
    | null
    | undefined
): boolean {
  return Boolean(
    profile?.role?.toString().trim().toLowerCase() === "member" ||
      profile?.ownerId ||
      profile?.isTeamMember === true
  );
}

/**
 * How the signed-in mechanic relates to a job:
 *  - "executor":   physically does the job (assigned member, or owner who kept it)
 *  - "supervisor": workshop owner watching a job delegated to a team member
 *  - "bidder":     owner whose quote is still pending (job still open)
 *  - null:         unrelated (includes losing bids once another offer was accepted)
 */
export type JobRelation = "executor" | "supervisor" | "bidder" | null;

export function getJobRelation<O extends WorkflowOffer>(
  job: { status: number; assignedMemberId?: string; mechanicsOffer?: O[] },
  uid: string
): { relation: JobRelation; offer?: O } {
  if (!uid) return { relation: null };
  const accepted = getAcceptedOffer(job);
  if (accepted) {
    if (getExecutingTechnicianId(accepted, job) === uid) {
      return { relation: "executor", offer: accepted };
    }
    if (accepted.mId === uid) {
      return { relation: "supervisor", offer: accepted };
    }
    return { relation: null };
  }
  // Fallback: mobile member assignment directly via top-level assignedMemberId
  if (job.status >= JOB_STATUS.ARRIVAL_PAID && (job.assignedMemberId || "").trim() === uid) {
    const anyOffer = job.mechanicsOffer?.[0];
    return { relation: "executor", offer: anyOffer };
  }
  const myBid = job.mechanicsOffer?.find((o) => o.mId === uid);
  if (myBid && (job.status === JOB_STATUS.OPEN || job.status === JOB_STATUS.CANCELLED)) {
    return { relation: "bidder", offer: myBid };
  }
  return { relation: null };
}

/** Human label for the mechanic-side status badge. */
export function getMechanicPhaseLabel(job: WorkflowJob): string {
  switch (getJobPhase(job)) {
    case "open":
      return "Quote Submitted • Waiting for Driver";
    case "awaiting_upfront_payment":
      return "Offer Accepted • Awaiting Customer Payment";
    case "en_route":
      if (job.assignmentStatus === "en_route") return "Member En Route";
      if (job.assignmentStatus === "arrived" || job.memberArrivedAtSite) return "On Site • Ready to Start";
      return "Upfront Paid • Ready to Dispatch";
    case "repairing":
      return job.customerSignOffRejected
        ? "Rework Requested by Customer"
        : "Ongoing • Repair in Progress";
    case "awaiting_signoff":
      return "Awaiting Customer Confirmation";
    case "completed":
      return "Completed & Signed Off";
    case "cancelled":
      return "Cancelled";
  }
}
