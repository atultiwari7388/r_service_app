"use client";

import React, { Suspense } from "react";
import MainLayout from "@/components/layout/MainLayout";
import JobsBoardDirectory from "@/components/fleet/JobsBoardDirectory";
import { Briefcase, RefreshCw } from "lucide-react";

export default function JobsPage() {
  return (
    <MainLayout>
      <div className="py-6 px-3 sm:px-5 lg:px-6 w-full max-w-[1680px] mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-gray-200">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F96176]">
              <Briefcase size={14} />
              <span>Fleet Operations</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mt-1">
              Jobs & Work Orders Board
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-1">
              Manage new service requests, ongoing repairs, completed jobs, and cancellations.
            </p>
          </div>
        </div>

        {/* Live 4-Tab Jobs Board Directory with Pagination & Filters */}
        <Suspense
          fallback={
            <div className="py-20 text-center text-gray-400 flex flex-col items-center justify-center gap-2">
              <RefreshCw size={24} className="animate-spin text-[#F96176]" />
              <span className="text-xs font-semibold">Loading Jobs Board...</span>
            </div>
          }
        >
          <JobsBoardDirectory />
        </Suspense>
      </div>
    </MainLayout>
  );
}
