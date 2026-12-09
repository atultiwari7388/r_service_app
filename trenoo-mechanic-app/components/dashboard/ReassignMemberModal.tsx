"use client";

import React, { useState, useEffect } from "react";
import { UserCheck, X, Check } from "lucide-react";
import { FirestoreJob } from "@/types/job";
import { MechanicProfile } from "@/types/auth";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs } from "firebase/firestore";
import { getAcceptedOffer } from "@/lib/jobWorkflow";

// Note: calculateDistance helper included locally below so this modal has no circular imports
function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface ReassignMemberModalProps {
  job: FirestoreJob | null;
  isOpen: boolean;
  onClose: () => void;
  ownerId: string;
  /** member === null → owner takes/keeps the job ("Self") */
  onReassign: (
    jobId: string,
    member: { id: string; name: string; phone?: string; city?: string } | null,
    reason?: string
  ) => Promise<void>;
}

export default function ReassignMemberModal({
  job,
  isOpen,
  onClose,
  ownerId,
  onReassign,
}: ReassignMemberModalProps) {
  const [members, setMembers] = useState<
    Array<MechanicProfile & { activeCount: number; milesAway: number | null }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [selectedMemberId, setSelectedMemberId] = useState<string>("self");
  const [reason, setReason] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentAssigneeId =
    (job?.assignedMemberId || getAcceptedOffer(job)?.assignedMemberId || "").trim();
  const isReassigning = Boolean(currentAssigneeId && currentAssigneeId !== ownerId);

  useEffect(() => {
    if (!isOpen || !ownerId) return;

    setLoading(true);
    setReason("");
    const fetchTeam = async () => {
      try {
        const [byOwner, byCreator, activeJobsSnap] = await Promise.all([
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
          getDocs(
            query(collection(db, "jobs"), where("status", "in", [3, 4]))
          ),
        ]);

        const activeCountMap = new Map<string, number>();
        activeJobsSnap.forEach((d) => {
          const aid = String(d.data()?.assignedMemberId || "").trim();
          if (aid) activeCountMap.set(aid, (activeCountMap.get(aid) || 0) + 1);
        });

        const byId = new Map<string, MechanicProfile>();
        byOwner.forEach((d) => byId.set(d.id, { ...(d.data() as MechanicProfile), uid: d.id }));
        byCreator.forEach((d) => byId.set(d.id, { ...(d.data() as MechanicProfile), uid: d.id }));

        const jLat = Number(job?.userLat || 0);
        const jLng = Number(job?.userLong || 0);

        const enriched = Array.from(byId.values())
          .filter((m) => (m as any).isEnabled !== false)
          .map((m) => {
            const mLat = Number(m.location?.latitude ?? 0);
            const mLng = Number(m.location?.longitude ?? 0);
            const validCoords =
              Math.abs(mLat) > 0.001 &&
              Math.abs(mLng) > 0.001 &&
              Math.abs(jLat) > 0.001 &&
              Math.abs(jLng) > 0.001;
            const milesAway = validCoords
              ? Math.round(distanceKm(jLat, jLng, mLat, mLng) * 0.621371 * 10) / 10
              : null;
            const activeCount = activeCountMap.get(m.uid) || (m.currentActiveJobId ? 1 : 0);
            return { ...m, activeCount, milesAway };
          });

        enriched.sort((a, b) => {
          const tier = (x: typeof a) => (x.active && x.activeCount === 0 ? 0 : x.active ? 1 : 2);
          const td = tier(a) - tier(b);
          if (td !== 0) return td;
          return (a.milesAway ?? 9999) - (b.milesAway ?? 9999);
        });

        setMembers(enriched);
        setSelectedMemberId(currentAssigneeId || enriched[0]?.uid || "self");
      } catch (err) {
        console.error("Failed to load team for assignment:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchTeam();
  }, [isOpen, ownerId, job?.userLat, job?.userLong, currentAssigneeId]);

  if (!isOpen || !job) return null;

  const handleConfirm = async () => {
    setIsSubmitting(true);
    try {
      if (selectedMemberId === "self") {
        await onReassign(job.id, null, reason.trim() || undefined);
      } else {
        const found = members.find((m) => m.uid === selectedMemberId);
        await onReassign(
          job.id,
          {
            id: selectedMemberId,
            name: (found?.name || found?.userName || "Team Member").trim(),
            phone: (found?.cellPhone || found?.phoneNumber || "").trim(),
            city: (found?.baseCity || found?.city || "").trim(),
          },
          reason.trim() || undefined
        );
      }
      onClose();
    } catch {
      // error toast raised by hook
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl border border-gray-100 p-6 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#58BB87] text-white flex items-center justify-center shadow-xs">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {isReassigning ? "Change Team Member" : "Assign Team Member"}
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

        {job.handoverReason && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 mb-4">
            <span className="font-bold block mb-1">Handover Request Reason:</span>
            <p>{job.handoverReason}</p>
          </div>
        )}

        <div className="space-y-2.5 mb-4 max-h-64 overflow-y-auto pr-1">
          <label className="block text-xs font-bold text-gray-700">
            Select Technician (Sorted by availability &amp; proximity)
          </label>

          {/* Self Option */}
          <div
            onClick={() => setSelectedMemberId("self")}
            className={`p-3 rounded-2xl border transition cursor-pointer flex items-center justify-between ${
              selectedMemberId === "self"
                ? "border-[#58BB87] bg-emerald-50/50 shadow-xs"
                : "border-gray-200 hover:border-gray-300"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gray-900 text-white flex items-center justify-center text-xs font-bold">
                ME
              </div>
              <div>
                <span className="text-xs font-bold text-gray-900 block">
                  Handle Myself (Workshop Owner)
                </span>
                <span className="text-[11px] text-gray-500">
                  Keep / take over execution directly
                </span>
              </div>
            </div>
            {selectedMemberId === "self" && <Check className="w-5 h-5 text-[#58BB87]" />}
          </div>

          {loading ? (
            <p className="text-xs text-gray-400 py-4 text-center">Loading team members...</p>
          ) : members.length === 0 ? (
            <p className="text-xs text-gray-500 py-3 text-center">
              No enabled team members found. Add team members in Team Management.
            </p>
          ) : (
            members.map((m) => {
              const isSelected = selectedMemberId === m.uid;
              const isCurrent = m.uid === currentAssigneeId;
              return (
                <div
                  key={m.uid}
                  onClick={() => setSelectedMemberId(m.uid)}
                  className={`p-3 rounded-2xl border transition cursor-pointer flex items-center justify-between ${
                    isSelected
                      ? "border-[#58BB87] bg-emerald-50/50 shadow-xs"
                      : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F96176] text-white flex items-center justify-center text-xs font-bold shrink-0">
                      {(m.name || m.userName || "T").slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-gray-900">
                          {m.name || m.userName}
                        </span>
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 text-[10px] font-bold">
                            Current
                          </span>
                        )}
                        {m.milesAway !== null && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700">
                            {m.milesAway} mi away
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-gray-500">
                        {m.activeCount > 0
                          ? `Busy (${m.activeCount} active job)`
                          : m.active
                          ? "Available On-Duty"
                          : "Offline"}
                      </span>
                    </div>
                  </div>
                  {isSelected && <Check className="w-5 h-5 text-[#58BB87] shrink-0" />}
                </div>
              );
            })
          )}
        </div>

        {isReassigning && (
          <div className="mb-4">
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Reason for Reassignment (Optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Current member unavailable / closer technician available"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-800 focus:outline-hidden focus:border-[#58BB87]"
            />
          </div>
        )}

        <div className="pt-3 flex items-center justify-end gap-3 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-semibold hover:bg-gray-50 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting}
            className="px-5 py-2.5 rounded-xl bg-[#58BB87] hover:bg-[#48a574] text-white text-xs font-bold shadow-md shadow-[#58BB87]/20 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <UserCheck className="w-4 h-4" />
            <span>
              {isSubmitting
                ? "Saving..."
                : isReassigning
                ? "Confirm Change"
                : "Assign Member"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
