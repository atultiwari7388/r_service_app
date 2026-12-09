/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { calculateDistance } from "@/utils/calculateLatLng";
import { HistoryItem, MechanicsOffer } from "@/types/types";
import Link from "next/link";
import {
  Banknote,
  CheckCircle,
  Clock,
  CreditCard,
  Phone,
  Play,
  ShieldCheck,
  Star,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import { JOB_STATUS, getJobPhase } from "@/lib/jobWorkflow";
import { roundMoney } from "@/lib/commission";

export interface CompletionMetrics {
  arrival: number;
  perHour: number;
  hoursWorked: number;
  perHourTotal: number;
  fix: number;
  upfrontPaid: number;
  balanceDue: number;
}

interface RequestAcceptHistoryCardProps {
  mechanic: MechanicsOffer;
  jobDetails: HistoryItem;
  onAcceptOffer: () => void;
  onUpfrontPayment: () => void;
  onStartJob: () => void;
  onApproveCompletion: (params: {
    finalPayMode: "Online" | "COD";
    agreedFinalAmount: number;
    metrics: CompletionMetrics;
  }) => Promise<void>;
  onRejectCompletion: (note: string) => Promise<void>;
  isAcceptedOffer?: boolean;
  isProcessingPayment?: boolean;
}

function toDateObj(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val === "string") {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === "object") {
    const v = val as { toDate?: () => Date; seconds?: number };
    if (typeof v.toDate === "function") return v.toDate();
    if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  }
  return null;
}

export default function RequestAcceptHistoryCard({
  mechanic,
  jobDetails,
  onAcceptOffer,
  onUpfrontPayment,
  onStartJob,
  onApproveCompletion,
  onRejectCompletion,
  isAcceptedOffer = false,
  isProcessingPayment = false,
}: RequestAcceptHistoryCardProps) {
  const [workshopName, setWorkshopName] = useState<string>(mechanic.workshopName || "");
  const [signOffModalOpen, setSignOffModalOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  const [finalPayMode, setFinalPayMode] = useState<"Online" | "COD">("Online");
  const [agreedAmountStr, setAgreedAmountStr] = useState<string>("");
  const [submittingAction, setSubmittingAction] = useState(false);

  const phase = isAcceptedOffer ? getJobPhase(jobDetails) : "open";
  const arrival = Number(mechanic.arrivalCharges) || 0;
  const perHour = Number(mechanic.perHourCharges) || 0;
  const fix = Number(mechanic.fixPrice) || 0;
  const isFixPriceJob = Boolean(jobDetails.fixPriceEnabled) || (arrival <= 0 && fix > 0);
  const upfrontPayable = roundMoney(
    isFixPriceJob ? (fix > 0 ? fix : arrival) : arrival > 0 ? arrival : fix
  );

  // Resolve completion breakdown from mechanic-submitted chargeBreakdown or live timer
  const bd = jobDetails.chargeBreakdown || {};
  const startDt = toDateObj(jobDetails.jobStartedAt || jobDetails.activeJobStartedAt);
  const endDt = toDateObj(
    jobDetails.mechanicCompletedAt || jobDetails.mechanicCompleteTime || jobDetails.repairFinishedAt
  );
  const durationMinutes =
    typeof jobDetails.jobDurationMinutes === "number"
      ? jobDetails.jobDurationMinutes
      : startDt && endDt
      ? Math.max(1, Math.round((endDt.getTime() - startDt.getTime()) / 60000))
      : 0;
  const hoursWorked = Number(
    bd.hoursWorked ?? jobDetails.hoursWorked ?? (durationMinutes > 0 ? durationMinutes / 60 : perHour > 0 ? 1 : 0)
  );
  const resolvedArrival = Number(bd.arrivalCharges ?? arrival);
  const resolvedPerHour = Number(bd.perHourCharges ?? perHour);
  const resolvedFix = Number(bd.fixCharges ?? fix);
  const perHourTotal = isFixPriceJob
    ? 0
    : roundMoney(Number(bd.perHourTotal ?? resolvedPerHour * hoursWorked));
  const upfrontPaid = roundMoney(
    Number(jobDetails.upfrontPaidAmount ?? (jobDetails.status >= 3 ? upfrontPayable : 0))
  );
  const balanceDue =
    jobDetails.finalPaymentPaid || isFixPriceJob ? 0 : roundMoney(perHourTotal);

  const metrics: CompletionMetrics = {
    arrival: resolvedArrival,
    perHour: resolvedPerHour,
    hoursWorked,
    perHourTotal,
    fix: resolvedFix,
    upfrontPaid,
    balanceDue,
  };

  useEffect(() => {
    if (signOffModalOpen && balanceDue > 0) {
      setAgreedAmountStr(balanceDue.toFixed(2));
      setFinalPayMode("Online");
    }
  }, [signOffModalOpen, balanceDue]);

  useEffect(() => {
    if (!mechanic.mId) return;
    getDoc(doc(db, "Mechanics", mechanic.mId))
      .then((snap) => {
        if (snap.exists()) {
          const wName = String(snap.data()?.workshopName || "").trim();
          if (wName) setWorkshopName(wName);
        }
      })
      .catch(() => {});
  }, [mechanic.mId]);

  const distance = calculateDistance(
    jobDetails.userLat,
    jobDetails.userLong,
    mechanic.latitude,
    mechanic.longitude
  );

  const displayName =
    workshopName && workshopName.trim().length > 0 ? workshopName : mechanic.mName;
  const technicianName =
    (jobDetails.assignedMemberName || mechanic.assignedMemberName || "").trim();
  const technicianPhone =
    (jobDetails.assignedMemberPhone || mechanic.assignedMemberPhone || mechanic.mNumber || "").trim();

  const parsedAgreed = Number.parseFloat(agreedAmountStr);
  const isAgreedValid =
    balanceDue <= 0 || (Number.isFinite(parsedAgreed) && parsedAgreed > 0);
  const resolvedAgreed = balanceDue > 0 && isAgreedValid ? roundMoney(parsedAgreed) : 0;
  const liveTotalJobValue = roundMoney(upfrontPaid + resolvedAgreed);

  const isCompletedCodOrBargained =
    Boolean(jobDetails.finalBargained) ||
    (jobDetails.finalPayMode || "").toLowerCase() === "cod" ||
    (jobDetails.finalPayMode || "").toLowerCase() === "cash";

  return (
    <div className="bg-white rounded-xl shadow-lg p-6 hover:shadow-xl transition-shadow duration-300">
      {/* Header */}
      <div className="flex items-center gap-5">
        <img
          src={mechanic.mDp || "/profile.png"}
          alt={displayName}
          className="w-20 h-20 rounded-full object-cover border-4 border-pink-100 shrink-0"
        />

        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-xl text-gray-800 truncate">{displayName}</h3>

          {isAcceptedOffer && jobDetails.status >= JOB_STATUS.ARRIVAL_PAID && technicianName && (
            <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-xs font-bold text-sky-800">
              <UserCheck size={13} />
              <span>
                Technician: {technicianName}
                {jobDetails.assignmentStatus === "en_route"
                  ? " · En Route"
                  : jobDetails.memberArrivedAtSite
                  ? " · On Site"
                  : ""}
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2 mt-2">
            <span className="bg-red-50 text-red-600 px-3 py-1 rounded-full text-xs font-semibold">
              {mechanic.time} mins
            </span>
            <span className="bg-blue-50 text-blue-600 px-3 py-1 rounded-full text-xs font-semibold">
              {distance} miles
            </span>
            <span className="bg-yellow-50 text-yellow-700 px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1">
              <Star size={12} className="fill-yellow-500 text-yellow-500" />
              {mechanic.rating || "4.8"}
            </span>
            {(mechanic.languages || []).map((lang, i) => (
              <span
                key={i}
                className="bg-indigo-50 text-indigo-600 px-3 py-1 rounded-full text-xs font-semibold"
              >
                {lang}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Pricing Summary */}
      <div className="mt-4 bg-gradient-to-r from-gray-50 to-gray-100 rounded-2xl p-4 border border-gray-200/80 space-y-2 text-sm">
        {isFixPriceJob ? (
          <div className="flex justify-between items-center">
            <span className="font-semibold text-gray-700">Fix Price</span>
            <span className="text-lg font-bold text-green-600">${fix.toFixed(2)}</span>
          </div>
        ) : (
          <>
            <div className="flex justify-between items-center">
              <span className="font-semibold text-gray-700">Arrival Charges</span>
              <span className="font-bold text-green-600">${arrival.toFixed(2)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="font-semibold text-gray-700">
                {phase === "completed" && isCompletedCodOrBargained
                  ? "Labour Charge"
                  : "Per Hour Charges"}
              </span>
              <span className="font-bold text-green-600">
                {phase === "completed" && (jobDetails.finalPaidAmount || 0) > 0
                  ? `$${Number(jobDetails.finalPaidAmount).toFixed(2)}`
                  : `$${perHour.toFixed(2)}/hr`}
              </span>
            </div>
          </>
        )}

        {isAcceptedOffer && jobDetails.status >= JOB_STATUS.ARRIVAL_PAID && upfrontPaid > 0 && (
          <div className="flex justify-between items-center text-xs pt-1 border-t border-gray-200 text-emerald-700 font-bold">
            <span>Upfront Arrival Paid ({jobDetails.upfrontPayMode || "Online"})</span>
            <span>${upfrontPaid.toFixed(2)}</span>
          </div>
        )}
      </div>

      {/* Phase-driven Action Panel */}
      <div className="mt-4 flex flex-col gap-3">
        {/* Phase 0: Open quote → Accept Offer */}
        {!isAcceptedOffer &&
          jobDetails.status === JOB_STATUS.OPEN &&
          mechanic.status === JOB_STATUS.QUOTED && (
            <button
              type="button"
              onClick={onAcceptOffer}
              className="w-full py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-sm shadow-md transition cursor-pointer"
            >
              Accept Offer
            </button>
          )}

        {/* Phase 2: Accepted → Upfront Stripe Payment ONLY (No COD!) */}
        {phase === "awaiting_upfront_payment" && (
          <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-amber-900">
              <span>Arrival Payment Required</span>
              <span className="text-base text-[#F96176]">${upfrontPayable.toFixed(2)}</span>
            </div>
            <p className="text-xs text-amber-800">
              Pay arrival charges via Stripe so the mechanic / team member can dispatch to your location.
            </p>
            <button
              type="button"
              disabled={isProcessingPayment}
              onClick={onUpfrontPayment}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F96176] hover:bg-[#e0485d] text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CreditCard size={16} />
              <span>
                {isProcessingPayment
                  ? "Redirecting to Stripe..."
                  : `Pay Online $${upfrontPayable.toFixed(2)} (Stripe)`}
              </span>
            </button>
          </div>
        )}

        {/* Phase 3: En route (upfront paid) */}
        {phase === "en_route" && (
          <div className="p-4 rounded-2xl bg-blue-50/80 border border-blue-200 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                {technicianName
                  ? `Technician: ${technicianName}`
                  : "Mechanic En Route"}
              </span>
              {technicianPhone && (
                <a
                  href={`tel:${technicianPhone}`}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#58BB87] hover:underline"
                >
                  <Phone size={13} />
                  <span>Call Mechanic</span>
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={onStartJob}
              className="w-full py-2.5 px-4 rounded-xl bg-[#58BB87] hover:bg-[#48a674] text-white font-bold text-xs shadow-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play size={14} />
              <span>Mechanic Arrived • Start Job</span>
            </button>
          </div>
        )}

        {/* Phase 4 (Ongoing): Repair in Progress */}
        {phase === "repairing" && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-emerald-900 inline-flex items-center gap-1.5">
                <Clock size={14} className="text-emerald-600" />
                Ongoing • Repair in Progress
              </span>
              {technicianPhone && (
                <a
                  href={`tel:${technicianPhone}`}
                  className="inline-flex items-center gap-1 font-bold text-[#58BB87] hover:underline"
                >
                  <Phone size={12} />
                  <span>Call</span>
                </a>
              )}
            </div>
            <p className="text-emerald-800">
              {technicianName || displayName} is actively servicing your vehicle. Once finished, you will confirm completion and settle any remaining labour balance here.
            </p>
          </div>
        )}

        {/* Phase 4 (Awaiting Customer Confirmation & Sign-Off / Bargaining) */}
        {phase === "awaiting_signoff" && (
          <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-amber-50 border-2 border-emerald-400 space-y-3 shadow-md">
            <div className="flex items-center gap-2 text-emerald-950 font-black text-sm">
              <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
              <span>Mechanic Marked Job Complete</span>
            </div>
            <p className="text-xs text-gray-700">
              Review the time &amp; charges, adjust/agree on the labour amount if applicable, choose Online or Cash (COD), and confirm completion.
            </p>
            <div className="bg-white/80 rounded-xl p-2.5 text-xs space-y-1 border border-emerald-100">
              {durationMinutes > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Duration:</span>
                  <span className="font-bold text-gray-900">{durationMinutes} min</span>
                </div>
              )}
              {balanceDue > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Calculated Labour Balance:</span>
                  <span className="font-black text-[#F96176]">${balanceDue.toFixed(2)}</span>
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRejectModalOpen(true)}
                className="flex-1 py-2.5 px-3 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold text-xs cursor-pointer"
              >
                Not Completed
              </button>
              <button
                type="button"
                onClick={() => setSignOffModalOpen(true)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[#58BB87] hover:bg-[#48a674] text-white font-bold text-xs shadow-sm cursor-pointer"
              >
                {balanceDue > 0
                  ? `Pay $${balanceDue.toFixed(2)} & Close`
                  : "Confirm & Close"}
              </button>
            </div>
          </div>
        )}

        {/* Phase 5: Completed */}
        {phase === "completed" && (
          <div className="flex items-center justify-between flex-wrap gap-2 bg-emerald-50 border border-emerald-200 p-3.5 rounded-2xl">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
              <CheckCircle size={16} className="text-emerald-600" />
              <span>
                Completed • Total Paid ${Number(jobDetails.totalPaidAmount ?? jobDetails.paidAmount ?? 0).toFixed(2)}
              </span>
            </div>
            <Link
              href="/history"
              className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl hover:bg-amber-100"
            >
              <Star size={12} />
              <span>{jobDetails.reviewSubmitted ? "Edit Review" : "Rate Mechanic"}</span>
            </Link>
          </div>
        )}

        {phase === "cancelled" && (
          <div className="flex items-center gap-2 text-rose-700 font-bold text-xs bg-rose-50 border border-rose-200 px-4 py-2.5 rounded-2xl">
            <XCircle size={16} />
            <span>
              Cancelled{jobDetails.cancelReason ? `: ${jobDetails.cancelReason}` : ""}
            </span>
          </div>
        )}
      </div>

      {/* Customer Completion, Bargaining & Final Pay Modal */}
      {signOffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                Confirm Service Completion
              </h3>
              <button
                type="button"
                onClick={() => setSignOffModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-gray-100 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-1.5 text-xs">
              {startDt && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Start:</span>
                  <span className="font-semibold">{startDt.toLocaleString()}</span>
                </div>
              )}
              {endDt && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Completed:</span>
                  <span className="font-semibold">{endDt.toLocaleString()}</span>
                </div>
              )}
              {durationMinutes > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Duration:</span>
                  <span className="font-bold">{durationMinutes} min</span>
                </div>
              )}
              <div className="border-t border-gray-200 my-1.5" />
              {isFixPriceJob ? (
                <div className="flex justify-between">
                  <span className="text-gray-600">Fix Charges (Paid)</span>
                  <span className="font-bold">${resolvedFix.toFixed(2)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Arrival Charges (Paid)</span>
                    <span className="font-bold">${resolvedArrival.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">
                      Labour ({hoursWorked.toFixed(2)}h × ${resolvedPerHour.toFixed(2)}/hr)
                    </span>
                    <span className="font-bold">${perHourTotal.toFixed(2)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-[#58BB87] font-semibold">
                <span>Already Paid (Upfront)</span>
                <span>-${upfrontPaid.toFixed(2)}</span>
              </div>
              <div className="border-t border-gray-200 my-1.5" />
              <div className="flex justify-between font-bold text-sm">
                <span>Total Job Value</span>
                <span className="text-[#F96176]">${liveTotalJobValue.toFixed(2)}</span>
              </div>
            </div>

            {balanceDue > 0 && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Agreed Labour Charge ($) — Editable if Bargained
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={agreedAmountStr}
                    onChange={(e) => setAgreedAmountStr(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-bold text-gray-900 focus:outline-hidden focus:border-[#58BB87]"
                  />
                  {!isAgreedValid && (
                    <p className="text-[11px] text-rose-600 font-semibold mt-1">
                      Enter a valid amount greater than $0.00.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    Final Payment Method
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFinalPayMode("Online")}
                      className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
                        finalPayMode === "Online"
                          ? "bg-[#F96176] text-white border-[#F96176]"
                          : "bg-gray-50 text-gray-700 border-gray-200"
                      }`}
                    >
                      <CreditCard size={14} />
                      <span>Online (Stripe)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFinalPayMode("COD")}
                      className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
                        finalPayMode === "COD"
                          ? "bg-[#58BB87] text-white border-[#58BB87]"
                          : "bg-gray-50 text-gray-700 border-gray-200"
                      }`}
                    >
                      <Banknote size={14} />
                      <span>Cash / COD</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-gray-500 mt-1.5">
                    {finalPayMode === "COD"
                      ? "Cash (COD) selected: $0 Admin Charges applied."
                      : "Online (Stripe) selected: Admin Charges apply to the mechanic settlement."}
                  </p>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setSignOffModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!isAgreedValid || submittingAction || isProcessingPayment}
                onClick={async () => {
                  setSubmittingAction(true);
                  try {
                    await onApproveCompletion({
                      finalPayMode,
                      agreedFinalAmount: resolvedAgreed,
                      metrics,
                    });
                    setSignOffModalOpen(false);
                  } finally {
                    setSubmittingAction(false);
                  }
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#58BB87] hover:bg-[#48a674] text-white text-xs font-bold shadow-md disabled:opacity-50 cursor-pointer"
              >
                {submittingAction || isProcessingPayment
                  ? "Processing..."
                  : balanceDue > 0
                  ? finalPayMode === "Online"
                    ? `Pay $${resolvedAgreed.toFixed(2)} Online & Complete`
                    : `Confirm $${resolvedAgreed.toFixed(2)} Cash (COD) & Complete`
                  : "Confirm & Complete Job"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Completion Modal */}
      {rejectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 space-y-4">
            <h3 className="text-base font-bold text-gray-900">Report Incomplete Service</h3>
            <p className="text-xs text-gray-600">
              Let the mechanic know what still needs attention before closing the job.
            </p>
            <textarea
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="e.g., Check engine light still on / leak remains"
              className="w-full p-3 rounded-xl border border-gray-300 text-xs text-gray-900 focus:outline-hidden focus:border-rose-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingAction}
                onClick={async () => {
                  setSubmittingAction(true);
                  try {
                    await onRejectCompletion(
                      rejectNote.trim() || "Customer requested additional inspection."
                    );
                    setRejectModalOpen(false);
                    setRejectNote("");
                  } finally {
                    setSubmittingAction(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Send Back to Mechanic
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
