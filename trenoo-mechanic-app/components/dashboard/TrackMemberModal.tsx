"use client";

import React, { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { MapPin, Navigation, Phone, Radio, Truck, UserCheck, X } from "lucide-react";
import { db } from "@/lib/firebase";
import { FirestoreJob } from "@/types/job";
import { calculateDistance } from "@/lib/hooks/useMechanicDashboard";

interface TrackMemberModalProps {
  job: FirestoreJob | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function TrackMemberModal({
  job,
  isOpen,
  onClose,
}: TrackMemberModalProps) {
  const [liveJob, setLiveJob] = useState<FirestoreJob | null>(job);
  const [memberProfileLoc, setMemberProfileLoc] = useState<{
    lat: number;
    lng: number;
    active: boolean;
    address?: string;
    updatedAt?: string;
  } | null>(null);

  const memberId = liveJob?.assignedMemberId || job?.assignedMemberId || "";

  useEffect(() => {
    setLiveJob(job);
  }, [job]);

  useEffect(() => {
    if (!isOpen || !job?.id) return;
    const unsub = onSnapshot(doc(db, "jobs", job.id), (snap) => {
      if (snap.exists()) {
        setLiveJob({ ...(snap.data() as FirestoreJob), id: snap.id });
      }
    });
    return () => unsub();
  }, [isOpen, job?.id]);

  useEffect(() => {
    if (!isOpen || !memberId) return;
    const unsub = onSnapshot(doc(db, "Mechanics", memberId), (snap) => {
      if (!snap.exists()) return;
      const d = snap.data() as any;
      const lat = Number(d?.location?.latitude ?? d?.latitude ?? 0);
      const lng = Number(d?.location?.longitude ?? d?.longitude ?? 0);
      setMemberProfileLoc({
        lat,
        lng,
        active: Boolean(d?.active),
        address: d?.address || "",
      });
    });
    return () => unsub();
  }, [isOpen, memberId]);

  if (!isOpen || !job) return null;

  const activeJob = liveJob || job;
  const memLat = Number(
    activeJob.memberLiveLocation?.latitude ?? memberProfileLoc?.lat ?? 0
  );
  const memLng = Number(
    activeJob.memberLiveLocation?.longitude ?? memberProfileLoc?.lng ?? 0
  );
  const hasMemberCoords = Math.abs(memLat) > 0.001 && Math.abs(memLng) > 0.001;

  const destLat = Number(activeJob.userLat ?? 0);
  const destLng = Number(activeJob.userLong ?? 0);
  const hasDestCoords = Math.abs(destLat) > 0.001 && Math.abs(destLng) > 0.001;

  const distanceKm =
    hasMemberCoords && hasDestCoords
      ? calculateDistance(memLat, memLng, destLat, destLng)
      : activeJob.memberLiveLocation?.distanceKm ?? null;
  const distanceMiles =
    typeof distanceKm === "number" ? (distanceKm * 0.621371).toFixed(1) : null;

  const arrived =
    Boolean(activeJob.memberArrivedAtSite) ||
    activeJob.assignmentStatus === "arrived" ||
    activeJob.status >= 4;

  const statusText = arrived
    ? activeJob.status >= 4
      ? "On-Site • Work Started"
      : "Arrived at Customer Location"
    : activeJob.assignmentStatus === "en_route"
    ? "On My Way (Live Tracking Active)"
    : "Assigned • Waiting to Depart";

  const googleMapsUrl =
    hasMemberCoords && hasDestCoords
      ? `https://www.google.com/maps/dir/?api=1&origin=${memLat},${memLng}&destination=${destLat},${destLng}`
      : hasMemberCoords
      ? `https://www.google.com/maps/search/?api=1&query=${memLat},${memLng}`
      : hasDestCoords
      ? `https://www.google.com/maps/search/?api=1&query=${destLat},${destLng}`
      : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl border border-gray-100 p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                Track Team Member
              </h3>
              <p className="text-xs text-gray-500">
                Order #{activeJob.orderId} • {activeJob.selectedService}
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

        {/* Assigned Member Card */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-gray-200 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck size={16} className="text-[#58BB87]" />
              <span className="font-bold text-sm text-gray-900">
                {activeJob.assignedMemberName || "Assigned Technician"}
              </span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                arrived
                  ? "bg-emerald-100 text-emerald-800"
                  : activeJob.assignmentStatus === "en_route"
                  ? "bg-sky-100 text-sky-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {statusText}
            </span>
          </div>

          {activeJob.assignedMemberPhone && (
            <a
              href={`tel:${activeJob.assignedMemberPhone}`}
              className="inline-flex items-center gap-1.5 text-sky-700 font-bold hover:underline"
            >
              <Phone size={13} />
              <span>{activeJob.assignedMemberPhone}</span>
            </a>
          )}
        </div>

        {/* Distance & Coordinates Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-1">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">
              Member Current Position
            </span>
            {hasMemberCoords ? (
              <>
                <div className="font-bold text-gray-900">
                  {memLat.toFixed(5)}, {memLng.toFixed(5)}
                </div>
                {memberProfileLoc?.address && (
                  <p className="text-[11px] text-gray-500 line-clamp-2">
                    {memberProfileLoc.address}
                  </p>
                )}
              </>
            ) : (
              <span className="text-amber-700 font-medium">
                Waiting for GPS ping from technician&apos;s device...
              </span>
            )}
          </div>

          <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-1">
            <span className="text-[10px] font-bold uppercase text-gray-400 block">
              Customer Breakdown Site
            </span>
            <div className="font-bold text-gray-900 flex items-center gap-1">
              <MapPin size={12} className="text-[#F96176] shrink-0" />
              <span className="truncate">
                {activeJob.userDeliveryAddress || "Destination"}
              </span>
            </div>
            {distanceMiles !== null && (
              <span className="text-[#58BB87] font-extrabold block">
                <Truck size={12} className="inline mr-1" />
                {distanceMiles} miles away ({Number(distanceKm).toFixed(1)} km)
              </span>
            )}
          </div>
        </div>

        {/* Embedded Interactive OpenStreetMap Preview */}
        {hasMemberCoords || hasDestCoords ? (
          <div className="rounded-2xl overflow-hidden border border-gray-200 h-52 bg-gray-100">
            <iframe
              title="Member Live Tracking Map"
              className="w-full h-full border-0"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                (hasMemberCoords ? memLng : destLng) - 0.04
              },${(hasMemberCoords ? memLat : destLat) - 0.03},${
                (hasMemberCoords ? memLng : destLng) + 0.04
              },${
                (hasMemberCoords ? memLat : destLat) + 0.03
              }&layer=mapnik&marker=${hasMemberCoords ? memLat : destLat},${
                hasMemberCoords ? memLng : destLng
              }`}
            />
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
          {googleMapsUrl && (
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Navigation size={14} />
              <span>Open Route in Google Maps</span>
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
