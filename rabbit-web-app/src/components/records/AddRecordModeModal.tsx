"use client";

import React from "react";
import { FiEdit3, FiX, FiZap } from "react-icons/fi";

interface AddRecordModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectManual: () => void;
  onSelectAi: () => void;
}

export default function AddRecordModeModal({
  isOpen,
  onClose,
  onSelectManual,
  onSelectAi,
}: AddRecordModeModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-gray-100">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#F96176] to-[#e14a60] text-white flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">Add Service Record</h3>
            <p className="text-xs text-white/90 mt-0.5">
              Choose how you would like to add your maintenance record
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/20 transition cursor-pointer"
            aria-label="Close"
          >
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {/* Options */}
        <div className="p-6 space-y-3.5">
          <button
            type="button"
            onClick={onSelectManual}
            className="w-full text-left p-4 rounded-xl border-2 border-gray-200 hover:border-[#F96176] hover:bg-rose-50/40 transition-all flex items-start gap-4 group cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-rose-100 text-[#F96176] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <FiEdit3 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-gray-900">
                Manually Add Record
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Enter vehicle, services, mileage, invoice details, and attachments step by step.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onSelectAi}
            className="w-full text-left p-4 rounded-xl border-2 border-[#58BB87]/40 bg-emerald-50/30 hover:border-[#58BB87] hover:bg-emerald-50/70 transition-all flex items-start gap-4 group cursor-pointer relative overflow-hidden"
          >
            <div className="w-11 h-11 rounded-xl bg-[#58BB87] text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
              <FiZap className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-gray-900">
                  Add Record Using AI
                </p>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded-full bg-[#58BB87]/20 text-[#1f5639]">
                  Photo / PDF
                </span>
              </div>
              <p className="text-xs text-gray-600 mt-1">
                Upload single or multiple invoice photos or PDFs — AI detects vehicles, services, and Paid status for 1-click saving.
              </p>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
