"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Clock,
  DollarSign,
  AlertCircle,
  Send,
  Users,
} from "lucide-react";
import { FirestoreJob, SubmitOfferParams } from "@/types/job";
import { MechanicProfile } from "@/types/auth";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { calculateDistance } from "@/lib/hooks/useMechanicDashboard";

interface JobOfferModalProps {
  job: FirestoreJob | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (params: SubmitOfferParams) => Promise<void>;
  defaultPerHour?: number;
  ownerId?: string;
  isOwner?: boolean;
}

export default function JobOfferModal({
  job,
  isOpen,
  onClose,
  onSubmit,
  defaultPerHour = 50,
  ownerId,
  isOwner = true,
}: JobOfferModalProps) {
  const [arrivalCharges, setArrivalCharges] = useState<string>("30");
  const [arrivalTime, setArrivalTime] = useState<string>("15");
  const [perHourCharges, setPerHourCharges] = useState<string>(
    defaultPerHour ? defaultPerHour.toString() : "50"
  );
  const [fixPrice, setFixPrice] = useState<string>(
    job?.fixPrice ? job.fixPrice.toString() : "150"
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Informational nearby team preview (assignment happens AFTER customer pays arrival fee)
  const [teamMembers, setTeamMembers] = useState<MechanicProfile[]>([]);

  useEffect(() => {
    if (!isOpen || !ownerId || !isOwner) return;

    const fetchTeam = async () => {
      try {
        const [byOwner, byCreator] = await Promise.all([
          getDocs(
            query(
              collection(db, "Mechanics"),
              where("ownerId", "==", ownerId),
              where("isTeamMember", "==", true)
            )
          ),
          getDocs(
            query(
              collection(db, "Mechanics"),
              where("createdBy", "==", ownerId),
              where("isTeamMember", "==", true)
            )
          ),
        ]);
        const byId = new Map<string, MechanicProfile>();
        byOwner.forEach((d) => byId.set(d.id, { ...(d.data() as MechanicProfile), uid: d.id }));
        byCreator.forEach((d) => byId.set(d.id, { ...(d.data() as MechanicProfile), uid: d.id }));
        setTeamMembers(Array.from(byId.values()).filter((m) => (m as any).isEnabled !== false));
      } catch (err) {
        console.error("Failed to fetch nearby team preview:", err);
      }
    };

    fetchTeam();
  }, [isOpen, ownerId, isOwner]);

  if (!isOpen || !job) return null;

  const isFixedPrice = Boolean(job.fixPriceEnabled);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await onSubmit({
        jobId: job.id,
        userId: job.userId,
        arrivalCharges: isFixedPrice ? 0 : arrivalCharges,
        perHourCharges: isFixedPrice ? 0 : perHourCharges,
        fixPrice: isFixedPrice ? fixPrice : 0,
        arrivalTime: arrivalTime || "15",
      });
      onClose();
    } catch {
      // toast handled in hook
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl border border-gray-100 flex flex-col gap-5 my-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div>
            <h3 className="text-lg font-bold text-gray-900">
              {isFixedPrice ? "Submit Fixed Price Quote" : "Submit Service Offer"}
            </h3>
            <p className="text-xs text-gray-500 font-medium">
              Order #{job.orderId} • {job.selectedService} •{" "}
              {job.userDeliveryAddress || "Location"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Read-only Nearby Team Preview */}
        {isOwner && teamMembers.length > 0 && (
          <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-50 border border-gray-200/80">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                <Users size={14} className="text-[#F96176]" />
                Nearby Team Members (Preview)
              </span>
              <span className="text-[11px] text-gray-500 font-medium">
                {teamMembers.length} member(s)
              </span>
            </div>

            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {teamMembers.map((member) => {
                const isBusy = Boolean(member.currentActiveJobId);
                const city = member.baseCity || member.city || "";
                const milesAway =
                  member.location?.latitude &&
                  member.location?.longitude &&
                  job.userLat &&
                  job.userLong
                    ? Math.round(
                        calculateDistance(
                          job.userLat,
                          job.userLong,
                          member.location.latitude,
                          member.location.longitude
                        ) * 0.621371
                      )
                    : null;

                return (
                  <div
                    key={member.uid}
                    className="p-2.5 rounded-xl bg-white border border-gray-200/80 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[#F96176] text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                        {(member.name || member.userName || "T").slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <span className="font-bold text-gray-900 truncate block">
                          {member.name || member.userName}
                        </span>
                        <span className="text-[11px] text-gray-500">
                          {city ? `${city} · ` : ""}
                          {milesAway !== null ? `${milesAway} mi away` : "Location pending"}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isBusy
                          ? "bg-amber-50 text-amber-700"
                          : member.active
                          ? "bg-emerald-50 text-[#58BB87]"
                          : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {isBusy ? "Busy" : member.active ? "Available" : "Offline"}
                    </span>
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-gray-500">
              You can assign a team member once the customer completes the arrival payment.
            </p>
          </div>
        )}

        <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-50 border border-amber-200/60 text-amber-800 text-xs font-semibold">
          <AlertCircle size={18} className="shrink-0 text-amber-600 mt-0.5" />
          <span>
            Kindly reach within time to get more jobs and avoid negative feedback.
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Estimated Arrival Time (Minutes)
            </label>
            <div className="relative">
              <Clock
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                type="number"
                min="1"
                required
                value={arrivalTime}
                onChange={(e) => setArrivalTime(e.target.value)}
                placeholder="15"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-800 focus:outline-hidden focus:border-[#F96176]"
              />
            </div>
          </div>

          {isFixedPrice ? (
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">
                Fixed Price Quote ($)
              </label>
              <div className="relative">
                <DollarSign
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="number"
                  min="1"
                  required
                  value={fixPrice}
                  onChange={(e) => setFixPrice(e.target.value)}
                  placeholder="150"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-800 focus:outline-hidden focus:border-[#F96176]"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Arrival Charges ($)
                </label>
                <div className="relative">
                  <DollarSign
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="number"
                    min="0"
                    required
                    value={arrivalCharges}
                    onChange={(e) => setArrivalCharges(e.target.value)}
                    placeholder="30"
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-800 focus:outline-hidden focus:border-[#F96176]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Per Hour Charges ($/hr)
                </label>
                <div className="relative">
                  <DollarSign
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="number"
                    min="0"
                    required
                    value={perHourCharges}
                    onChange={(e) => setPerHourCharges(e.target.value)}
                    placeholder="50"
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-800 focus:outline-hidden focus:border-[#F96176]"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-[#F96176] hover:bg-[#e0485d] text-white text-xs font-bold shadow-md shadow-[#F96176]/20 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Send size={14} />
              <span>{isSubmitting ? "Submitting..." : "Submit Offer"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
