"use client";

import React from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { OFFICE_ROLE_OPTIONS, resolveOfficeRole } from "@/lib/teamRoles";

interface OfficeRoleSelectorProps {
  value: string;
  onChange: (nextValue: string) => void;
}

export default function OfficeRoleSelector({
  value,
  onChange,
}: OfficeRoleSelectorProps) {
  const trimmed = value.trim();
  const resolved = resolveOfficeRole(value);
  const matchedOption = OFFICE_ROLE_OPTIONS.find((o) => o.dbValue === resolved);
  const query = trimmed.toLowerCase();

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3.5 space-y-2.5">
      <div>
        <label className="block text-xs font-semibold text-gray-700 mb-1">
          Specify Role* (Type any role or choose from suggestions)
        </label>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type Co-Owner, Manager, Accountant, or custom role*"
          className="w-full rounded-md border border-gray-300 bg-white p-2 text-sm text-gray-900 focus:border-[#F96176] focus:outline-none focus:ring-1 focus:ring-[#F96176]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-gray-500">
          Suggestions:
        </span>
        {OFFICE_ROLE_OPTIONS.map((option) => {
          const isSelected = resolved === option.dbValue;
          const isMatchHint =
            !isSelected &&
            query.length > 0 &&
            option.label.toLowerCase().includes(query);

          return (
            <button
              key={option.dbValue}
              type="button"
              onClick={() => onChange(option.label)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                isSelected
                  ? "bg-[#F96176] text-white border-[#F96176] shadow-xs"
                  : isMatchHint
                  ? "bg-rose-50 text-[#F96176] border-[#F96176]/60"
                  : "bg-white text-gray-700 border-gray-300 hover:border-[#F96176] hover:text-[#F96176]"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {trimmed.length === 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-amber-700">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>
            Please type a custom role or tap one of the suggestions above.
          </span>
        </p>
      ) : matchedOption ? (
        <p className="flex items-center gap-1.5 text-xs text-[#58BB87] font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            Selected Role: {matchedOption.label}
            {resolved === "SubOwner" ? " (stored as SubOwner)" : ""}
          </span>
        </p>
      ) : (
        <p className="flex items-center gap-1.5 text-xs text-[#58BB87] font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Custom Role: {resolved}</span>
        </p>
      )}
    </div>
  );
}
