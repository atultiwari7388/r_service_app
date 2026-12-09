"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Group,
  Hourglass,
  MapPin,
  Navigation,
  Phone,
  Play,
  Radio,
  UserCheck,
} from "lucide-react";
import { FirestoreJob, MechanicOffer } from "@/types/job";
import { getJobPhase, resolveAssignedMemberId } from "@/lib/jobWorkflow";

/**
 * Phase-driven action toolbars shared by UpcomingJobCard and OngoingJobCard,
 * matching the Flutter `rabbit_shop_app` workflow.
 *
 *  ExecutorActions   → assigned team member, or owner who has not delegated the job
 *  SupervisorActions → workshop owner watching a job delegated to a team member
 */

const btnNeutral =
  "inline-flex items-center gap-1.5 py-2 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold text-xs transition cursor-pointer";
const btnHandover =
  "inline-flex items-center gap-1.5 py-2 px-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs transition cursor-pointer";
const btnPrimary =
  "inline-flex items-center gap-1.5 py-2 px-4 rounded-xl text-white font-extrabold text-xs shadow-md transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

export function openJobDirections(job: FirestoreJob) {
  const lat = job.userLat || 0;
  const lng = job.userLong || 0;
  if (lat && lng) {
    window.open(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
      "_blank"
    );
  } else if (job.userDeliveryAddress) {
    window.open(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        job.userDeliveryAddress
      )}`,
      "_blank"
    );
  }
}

function CallDriverButton({ job }: { job: FirestoreJob }) {
  if (!job.userPhoneNumber) return null;
  return (
    <a href={`tel:${job.userPhoneNumber}`} className={btnNeutral}>
      <Phone size={13} className="text-[#58BB87]" />
      <span>Call Driver</span>
    </a>
  );
}

interface ExecutorActionsProps {
  job: FirestoreJob;
  offer?: MechanicOffer;
  currentUId?: string;
  isMember?: boolean;
  onStartJob?: (job: FirestoreJob) => void | Promise<void>;
  onMarkOnMyWay?: (job: FirestoreJob) => void | Promise<void>;
  onCompleteClick?: (job: FirestoreJob) => void;
  onAssignClick?: (job: FirestoreJob) => void;
  onHandoverClick?: (job: FirestoreJob) => void;
}

export function ExecutorActions({
  job,
  offer,
  currentUId = "",
  isMember = false,
  onStartJob,
  onMarkOnMyWay,
  onCompleteClick,
  onAssignClick,
  onHandoverClick,
}: ExecutorActionsProps) {
  const [busy, setBusy] = useState(false);
  const phase = getJobPhase(job);
  const assignedId = resolveAssignedMemberId(offer, job);
  const isAssignedToMe = Boolean(assignedId && assignedId === currentUId);

  const run = async (fn?: (job: FirestoreJob) => void | Promise<void>) => {
    if (!fn || busy) return;
    setBusy(true);
    try {
      await fn(job);
    } catch {
      // surfaced by the hook's toast
    } finally {
      setBusy(false);
    }
  };

  const handover = onHandoverClick &&
    isMember &&
    !job.handoverRequested &&
    (phase === "en_route" || phase === "repairing") && (
      <button
        type="button"
        onClick={() => onHandoverClick(job)}
        className={btnHandover}
        title="Request Emergency Handover"
      >
        <AlertTriangle size={13} />
        <span>Handover</span>
      </button>
    );

  // Status 2: Accepted by customer — waiting for upfront Stripe payment
  if (phase === "awaiting_upfront_payment") {
    return (
      <div className="flex items-center justify-between w-full gap-2 bg-amber-50/80 border border-amber-200 p-3 rounded-2xl flex-wrap">
        <div className="flex items-center gap-2">
          <Clock size={16} className="text-amber-600 animate-pulse shrink-0" />
          <div className="text-xs">
            <p className="font-bold text-amber-900">
              Offer Accepted • Awaiting Customer Upfront Payment
            </p>
            <p className="text-amber-700">
              Team assignment and dispatch unlock once the driver pays the arrival charges.
            </p>
          </div>
        </div>
        <CallDriverButton job={job} />
      </div>
    );
  }

  // Status 3: Upfront Paid — Assign Member / Mark On My Way / Start Job
  if (phase === "en_route") {
    const canMarkOnWay =
      isAssignedToMe &&
      !job.memberArrivedAtSite &&
      !["en_route", "arrived", "awaiting_signoff"].includes(job.assignmentStatus || "");

    return (
      <div className="flex flex-col gap-2.5 w-full">
        <div className="flex items-center justify-between w-full gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <CallDriverButton job={job} />
            <button
              type="button"
              onClick={() => openJobDirections(job)}
              className={btnNeutral}
              title="Open GPS navigation to the breakdown"
            >
              <Navigation size={13} className="text-[#58BB87]" />
              <span>Map Direction</span>
            </button>
            {handover}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canMarkOnWay && onMarkOnMyWay && (
              <button
                type="button"
                disabled={busy}
                onClick={() => run(onMarkOnMyWay)}
                className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl border border-[#58BB87] text-[#58BB87] hover:bg-emerald-50 font-bold text-xs transition cursor-pointer disabled:opacity-50"
              >
                <MapPin size={13} />
                <span>Mark On My Way</span>
              </button>
            )}

            {!isMember && !assignedId && onAssignClick && (
              <button
                type="button"
                onClick={() => onAssignClick(job)}
                className={`${btnPrimary} bg-[#F96176] hover:bg-[#e0485d] shadow-[#F96176]/20`}
              >
                <Group size={14} />
                <span>Assign Team Member</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => run(onStartJob)}
              className={`${btnPrimary} bg-[#58BB87] hover:bg-[#48a674] shadow-emerald-600/20`}
            >
              <Play size={13} />
              <span>{busy ? "Starting..." : "Start Job"}</span>
            </button>
          </div>
        </div>
        <p className="text-[11px] text-[#58BB87] bg-[#F96176]/10 px-3 py-1.5 rounded-xl font-medium">
          *Driver confirmed &amp; paid arrival charges. Reach the location and tap Start Job.
        </p>
      </div>
    );
  }

  // Status 4 (ongoing): Repair in progress
  if (phase === "repairing") {
    return (
      <div className="flex flex-col gap-2.5 w-full">
        {job.customerSignOffRejected && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
            <span className="font-bold block">Customer Requested Additional Work:</span>
            <span>{job.customerSignOffNote || "Please review vehicle before completing."}</span>
          </div>
        )}
        <div className="flex items-center justify-between w-full gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <CallDriverButton job={job} />
            <button
              type="button"
              onClick={() => openJobDirections(job)}
              className={btnNeutral}
            >
              <Navigation size={13} className="text-[#58BB87]" />
              <span>Map Direction</span>
            </button>
            {handover}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {!isMember && !assignedId && onAssignClick && (
              <button
                type="button"
                onClick={() => onAssignClick(job)}
                className="px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-800 font-bold text-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <UserCheck size={13} className="text-[#F96176]" />
                <span>Assign Team Member</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onCompleteClick?.(job)}
              className={`${btnPrimary} bg-[#F96176] hover:bg-[#e0485d] shadow-[#F96176]/20`}
            >
              <CheckCircle size={15} />
              <span>Complete now</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Status 4 (submitted for confirmation): Awaiting Customer Sign-Off (no spinner!)
  if (phase === "awaiting_signoff") {
    const totalAmt = job.chargeBreakdown?.totalJobAmount ?? job.finalDiagnosedAmount;
    return (
      <div className="flex items-center justify-between w-full gap-3 bg-amber-50/90 border border-amber-300 p-3.5 rounded-2xl flex-wrap">
        <div className="flex items-start gap-2.5">
          <Hourglass size={17} className="text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs space-y-0.5">
            <p className="font-extrabold text-amber-950">Awaiting Customer Confirmation</p>
            <p className="text-amber-800">
              Completion sent. Job closes &amp; settles once the customer confirms satisfaction.
            </p>
            {typeof totalAmt === "number" && totalAmt > 0 && (
              <p className="font-bold text-[#F96176]">
                Total Job Value: ${totalAmt.toFixed(2)}
                {typeof job.jobDurationMinutes === "number"
                  ? ` • Duration: ${job.jobDurationMinutes} min`
                  : ""}
              </p>
            )}
          </div>
        </div>
        <CallDriverButton job={job} />
      </div>
    );
  }

  return null;
}

interface SupervisorActionsProps {
  job: FirestoreJob;
  techName: string;
  techPhone?: string;
  onReassignClick?: (job: FirestoreJob) => void;
  onTrackClick?: (job: FirestoreJob) => void;
}

function assignmentStatusLabel(job: FirestoreJob): string {
  if (job.status >= 5 || job.customerSignOff) return "Completed";
  if (job.repairCompletedByTechnician || job.assignmentStatus === "awaiting_signoff") {
    return "Awaiting Sign-Off";
  }
  if (job.memberArrivedAtSite || job.assignmentStatus === "arrived") return "On Site";
  if (job.assignmentStatus === "en_route") return "En Route";
  if (job.status === 4) return "Ongoing";
  return "Assigned";
}

export function SupervisorActions({
  job,
  techName,
  techPhone,
  onReassignClick,
  onTrackClick,
}: SupervisorActionsProps) {
  const phase = getJobPhase(job);
  const canReassign =
    !job.repairCompletedByTechnician && (phase === "en_route" || phase === "repairing");
  const totalAmt = job.chargeBreakdown?.totalJobAmount ?? job.finalDiagnosedAmount;

  return (
    <div className="flex flex-col w-full gap-2.5">
      <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-xs">
            <UserCheck size={15} className="text-sky-700 shrink-0" />
            <div>
              <span className="font-bold text-gray-900 block">
                Assigned to: {techName}
              </span>
              {techPhone && (
                <a
                  href={`tel:${techPhone}`}
                  className="text-[11px] text-sky-700 font-semibold hover:underline"
                >
                  {techPhone}
                </a>
              )}
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-full bg-white border border-sky-200 text-sky-800 text-[11px] font-bold">
            {assignmentStatusLabel(job)}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onTrackClick && (
            <button
              type="button"
              onClick={() => onTrackClick(job)}
              className="flex-1 min-w-[130px] py-2 px-3 rounded-xl border border-sky-300 bg-white hover:bg-sky-50 text-sky-800 font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Radio size={13} className="text-sky-600" />
              <span>Track Member</span>
            </button>
          )}
          {canReassign && onReassignClick && (
            <button
              type="button"
              onClick={() => onReassignClick(job)}
              className="flex-1 min-w-[150px] py-2 px-3 rounded-xl border border-[#F96176]/40 bg-white hover:bg-rose-50 text-[#F96176] font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <UserCheck size={13} />
              <span>Change Team Member</span>
            </button>
          )}
        </div>
      </div>

      {phase === "awaiting_signoff" && (
        <div className="p-3 rounded-2xl bg-amber-50/90 border border-amber-300 flex items-start gap-2 text-xs">
          <Hourglass size={15} className="text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-amber-950">Awaiting Customer Confirmation</p>
            <p className="text-amber-800">
              {techName} marked repair complete
              {typeof totalAmt === "number" && totalAmt > 0
                ? ` • Total: $${totalAmt.toFixed(2)}`
                : ""}
              .
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
