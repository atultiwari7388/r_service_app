"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Plus, Search, Wrench, X } from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  fetchPlatformCatalogServices,
  normalizeSelectedServicesAgainstCatalog,
} from "@/lib/hooks/useMechanicServices";

interface TechnicianSkillsSelectorProps {
  ownerUid?: string;
  isOpen: boolean;
  selectedServices: string[];
  onChange: (nextServices: string[]) => void;
  onManageServicesClick?: () => void;
}

export default function TechnicianSkillsSelector({
  ownerUid,
  isOpen,
  selectedServices,
  onChange,
  onManageServicesClick,
}: TechnicianSkillsSelectorProps) {
  const [ownerServices, setOwnerServices] = useState<string[]>([]);
  const [catalogTitles, setCatalogTitles] = useState<string[] | undefined>(
    undefined
  );
  const [rawOwnerSelected, setRawOwnerSelected] = useState<unknown[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchPlatformCatalogServices().then((catalog) => {
      if (active) {
        setCatalogTitles(catalog.map((c) => c.title));
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Listen to Mechanics/{ownerUid}.selected_services in real time
  useEffect(() => {
    if (!isOpen || !ownerUid) {
      setOwnerServices([]);
      setRawOwnerSelected([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const ownerRef = doc(db, "Mechanics", ownerUid);
    const unsub = onSnapshot(
      ownerRef,
      (snap) => {
        if (!snap.exists()) {
          setRawOwnerSelected([]);
          setLoading(false);
          return;
        }
        const data = snap.data() || {};
        const raw = Array.isArray(data.selected_services)
          ? data.selected_services
          : [];
        setRawOwnerSelected(raw);
        setLoading(false);
      },
      (err) => {
        console.error("Failed loading owner selected_services:", err);
        setRawOwnerSelected([]);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [isOpen, ownerUid]);

  useEffect(() => {
    setOwnerServices(
      normalizeSelectedServicesAgainstCatalog(rawOwnerSelected, catalogTitles)
    );
  }, [rawOwnerSelected, catalogTitles]);

  // Reset local search when modal closes
  useEffect(() => {
    if (!isOpen) setSearchQuery("");
  }, [isOpen]);

  const ownerKeyMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of ownerServices) {
      map.set(s.toLowerCase(), s);
    }
    return map;
  }, [ownerServices]);

  // Active selections matched case-insensitively against ownerServices
  const selectedKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const s of selectedServices) {
      const key = String(s || "").trim().toLowerCase();
      if (ownerKeyMap.has(key)) {
        set.add(key);
      }
    }
    return set;
  }, [selectedServices, ownerKeyMap]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ownerServices;
    return ownerServices.filter((s) => s.toLowerCase().includes(q));
  }, [ownerServices, searchQuery]);

  const toggleService = (serviceTitle: string) => {
    const targetKey = serviceTitle.toLowerCase();
    const isCurrentlySelected = selectedKeySet.has(targetKey);

    const nextKeys = new Set(selectedKeySet);
    if (isCurrentlySelected) {
      nextKeys.delete(targetKey);
    } else {
      nextKeys.add(targetKey);
    }

    const nextList = ownerServices.filter((s) => nextKeys.has(s.toLowerCase()));
    onChange(nextList);
  };

  const handleToggleSelectAll = () => {
    if (selectedKeySet.size === ownerServices.length) {
      onChange([]);
    } else {
      onChange([...ownerServices]);
    }
  };

  return (
    <div className="space-y-3 pt-4 border-t border-gray-100">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-2">
          <Wrench className="w-4 h-4 text-[#58BB87]" />
          Technician Skills &amp; Specialties
        </label>

        <div className="flex items-center gap-2.5 text-xs">
          {onManageServicesClick && (
            <button
              type="button"
              onClick={onManageServicesClick}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#2e724f] border border-[#58BB87]/35 font-bold transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Manage My Services</span>
            </button>
          )}
          {ownerServices.length > 0 && (
            <>
              <span className="text-gray-500">
                {selectedKeySet.size} of {ownerServices.length} selected
              </span>
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="font-bold text-[#F96176] hover:text-[#e0485d] transition cursor-pointer"
              >
                {selectedKeySet.size === ownerServices.length
                  ? "Deselect All"
                  : "Select All"}
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="p-4 rounded-xl border border-gray-100 bg-gray-50/50 text-center">
          <div className="w-5 h-5 border-2 border-[#58BB87] border-t-transparent rounded-full animate-spin mx-auto mb-1.5" />
          <span className="text-xs text-gray-500">
            Loading workshop selected services...
          </span>
        </div>
      ) : ownerServices.length === 0 ? (
        <div className="p-4 rounded-2xl border border-dashed border-gray-200 bg-slate-50/60 text-xs text-gray-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-gray-100 text-gray-400 flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <span>
              No services are enabled in your workshop profile yet. Select services in{" "}
              <b>My Services</b> to assign them to technicians.
            </span>
          </div>
          {onManageServicesClick && (
            <button
              type="button"
              onClick={onManageServicesClick}
              className="px-3 py-1.5 rounded-xl bg-[#58BB87] hover:bg-[#48a674] text-white font-bold text-xs shrink-0 transition cursor-pointer"
            >
              Go to My Services
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {ownerServices.length > 6 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Filter your selected services..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-8 py-2 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:border-[#58BB87] transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <div className="max-h-56 overflow-y-auto rounded-2xl border border-gray-200 bg-slate-50/40 p-3">
            {filteredServices.length === 0 ? (
              <p className="text-xs text-gray-500 text-center py-4">
                No workshop service matches &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {filteredServices.map((serviceTitle) => {
                  const isSelected = selectedKeySet.has(serviceTitle.toLowerCase());
                  return (
                    <button
                      key={serviceTitle}
                      type="button"
                      onClick={() => toggleService(serviceTitle)}
                      title={serviceTitle}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-medium border transition cursor-pointer flex items-center gap-2 text-left ${
                        isSelected
                          ? "bg-rose-50/80 border-[#F96176] text-[#F96176] font-semibold shadow-2xs"
                          : "bg-white border-gray-200 text-gray-700 hover:border-gray-300"
                      }`}
                    >
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? "text-[#F96176]" : "text-gray-300"
                        }`}
                      />
                      <span className="truncate">{serviceTitle}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
