"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Truck, Wrench } from "lucide-react";

export default function ServicesDataModeTabs() {
  const pathname = usePathname();
  const isFindMechanic = pathname?.startsWith("/admin/services-data/find-mechanic");

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-xs p-1.5 inline-flex flex-wrap items-center gap-1.5">
      <Link
        href="/admin/services-data"
        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
          !isFindMechanic
            ? "bg-[#F96176] text-white shadow-xs"
            : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
        }`}
      >
        <Truck className="w-4 h-4" />
        <span>For Records</span>
      </Link>
      <Link
        href="/admin/services-data/find-mechanic"
        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
          isFindMechanic
            ? "bg-[#F96176] text-white shadow-xs"
            : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
        }`}
      >
        <Wrench className="w-4 h-4" />
        <span>For Find Mechanic</span>
      </Link>
    </div>
  );
}
