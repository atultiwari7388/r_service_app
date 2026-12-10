"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle, Clock, DollarSign, Wrench, X } from "lucide-react";
import { FirestoreJob, MechanicOffer } from "@/types/job";
import {
  PlanCommissionConfig,
  resolveCommission,
  resolveLabourCommission,
  roundMoney,
} from "@/lib/commission";
import { loadWorkshopCommissionConfig } from "@/lib/services/commissionService";
import { toMillis } from "@/lib/hooks/useMechanicDashboard";

interface CompleteJobSignOffModalProps {
  job: FirestoreJob | null;
  offer?: MechanicOffer;
  currentUId: string;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (params: {
    arrivalCharges: number;
    perHourCharges: number;
    hoursWorked: number;
    fixCharges: number;
    durationMinutes: number;
  }) => Promise<void>;
}

function formatDuration(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h} hr` : `${h} hr ${rem} min`;
}

export default function CompleteJobSignOffModal({
  job,
  offer,
  currentUId,
  isOpen,
  onClose,
  onSubmit,
}: CompleteJobSignOffModalProps) {
  const [hoursStr, setHoursStr] = useState<string>("1.0");
  const [planConfig, setPlanConfig] = useState<PlanCommissionConfig | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const arrival = Number(offer?.arrivalCharges) || 0;
  const perHour = Number(offer?.perHourCharges) || 0;
  const fix = Number(offer?.fixPrice) || 0;
  const isFixJob = Boolean(job?.fixPriceEnabled) || (fix > 0 && arrival <= 0 && perHour <= 0);

  const startMs =
    toMillis(job?.jobStartedAt) ||
    toMillis(job?.activeJobStartedAt) ||
    toMillis(job?.paidAt) ||
    Date.now();
  const elapsedMinutes = Math.max(1, Math.round((Date.now() - startMs) / 60000));

  useEffect(() => {
    if (!isOpen || !job) return;
    const defaultHours =
      perHour > 0 ? Math.max(0.25, Math.round((elapsedMinutes / 60) * 100) / 100) : 0;
    setHoursStr(defaultHours > 0 ? defaultHours.toFixed(2) : "0");

    const ownerUid = offer?.mId || currentUId;
    if (ownerUid) {
      loadWorkshopCommissionConfig(ownerUid).then(setPlanConfig).catch(() => {});
    }
  }, [isOpen, job, offer?.mId, currentUId, perHour, elapsedMinutes]);

  if (!isOpen || !job) return null;

  const parsedHours = Math.max(0, Number.parseFloat(hoursStr) || 0);
  const perHourTotal = isFixJob ? 0 : roundMoney(perHour * parsedHours);
  const totalJobValue = roundMoney(arrival + perHourTotal + fix);
  const upfrontPaid = Number(job.upfrontPaidAmount) || (isFixJob ? fix : arrival);

  const stage1Comm =
    upfrontPaid > 0
      ? resolveCommission(planConfig, job.selectedService, upfrontPaid, { capAtBase: true })
      : null;
  const stage2Comm =
    perHourTotal > 0
      ? resolveLabourCommission(planConfig, job.selectedService, perHourTotal, { capAtBase: true })
      : null;
  const comm1 = stage1Comm?.amount || 0;
  const comm2 = stage2Comm?.amount || 0;
  const totalAdminCharges = roundMoney(comm1 + comm2);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onSubmit({
        arrivalCharges: arrival,
        perHourCharges: perHour,
        hoursWorked: isFixJob ? 0 : parsedHours,
        fixCharges: fix,
        durationMinutes: elapsedMinutes,
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-gray-100 flex flex-col gap-4 my-6">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-[#58BB87] flex items-center justify-center">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {perHour > 0 && !isFixJob
                  ? "Complete Job & Request Labour Payment"
                  : "Complete Job & Request Confirmation"}
              </h3>
              <p className="text-xs text-gray-500">
                Order #{job.orderId} • {job.selectedService}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-700 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-gray-600">
          {perHourTotal > 0
            ? `Customer will review the service, pay $${perHourTotal.toFixed(
                2
              )} (or agreed labour charge), and confirm satisfaction before closing.`
            : "Customer will verify satisfaction before closing the job."}
        </p>

        <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80 text-xs space-y-1">
          <div className="flex justify-between">
            <span className="text-gray-500 font-medium flex items-center gap-1">
              <Clock size={12} /> Started:
            </span>
            <span className="font-semibold text-gray-900">
              {new Date(startMs).toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500 font-medium">Elapsed Duration:</span>
            <span className="font-bold text-gray-900">{formatDuration(elapsedMinutes)}</span>
          </div>
        </div>

        <form onSubmit={handleConfirm} className="space-y-4">
          {!isFixJob && perHour > 0 && (
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">
                Hours Worked (Rate: ${perHour.toFixed(2)}/hr)
              </label>
              <div className="relative">
                <Clock
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={hoursStr}
                  onChange={(e) => setHoursStr(e.target.value)}
                  className="w-full pl-10 pr-12 py-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-900 focus:outline-hidden focus:border-[#58BB87]"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">
                  hrs
                </span>
              </div>
            </div>
          )}

          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/70 space-y-1.5 text-xs">
            {isFixJob ? (
              <div className="flex justify-between">
                <span className="text-gray-600 font-medium">Fix Charges (Upfront Paid)</span>
                <span className="font-bold text-gray-900">${fix.toFixed(2)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-gray-600 font-medium">Arrival Charges (Upfront Paid)</span>
                  <span className="font-bold text-gray-900">${arrival.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600 font-medium">
                    Labour Charge ({parsedHours.toFixed(2)}h × ${perHour.toFixed(2)}/hr)
                  </span>
                  <span className="font-bold text-gray-900">${perHourTotal.toFixed(2)}</span>
                </div>
              </>
            )}

            <div className="border-t border-emerald-200 my-1.5" />

            <div className="flex justify-between font-bold text-sm">
              <span className="text-gray-900">Total Job Value</span>
              <span className="text-[#F96176]">${totalJobValue.toFixed(2)}</span>
            </div>

            {perHourTotal > 0 && (
              <div className="flex justify-between font-extrabold text-sm">
                <span className="text-emerald-900">Due on Completion (Labour)</span>
                <span className="text-[#58BB87]">${perHourTotal.toFixed(2)}</span>
              </div>
            )}

            {planConfig && (
              <div className="pt-2 mt-2 border-t border-emerald-200/80 space-y-1 text-[11px]">
                {comm1 > 0 && (
                  <div className="flex justify-between text-rose-700">
                    <span>Admin Charges #1 (Upfront)</span>
                    <span className="font-bold">-${comm1.toFixed(2)}</span>
                  </div>
                )}
                {comm2 > 0 && (
                  <div className="flex justify-between text-rose-700">
                    <span>
                      Admin Charges #2 (if paid Online ·{" "}
                      {stage2Comm?.type === "percentage"
                        ? `${stage2Comm.rate}%`
                        : `$${stage2Comm?.rate} flat`}
                      )
                    </span>
                    <span className="font-bold">-${comm2.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-gray-800">
                  <span>Estimated Total Admin Charges (if Online)</span>
                  <span className="text-rose-700">-${totalAdminCharges.toFixed(2)}</span>
                </div>
                <p className="text-[10px] text-emerald-800">
                  Note: If customer pays Labour Charge via Cash (COD), Admin Charges #2 is $0.00.
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#58BB87] hover:bg-[#48a674] text-white text-xs font-extrabold shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle size={15} />
              <span>{isSubmitting ? "Sending..." : "Send for Customer Sign-Off"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
