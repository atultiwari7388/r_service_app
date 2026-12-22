"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LandingNavbar from "@/components/landing/LandingNavbar";
import Footer from "@/components/layout/Footer";

interface LegalPageShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

const POLICY_TABS = [
  { label: "About Us", href: "/about-us" },
  { label: "Privacy Policy", href: "/privacy-policy" },
  { label: "Terms & Conditions", href: "/terms-and-conditions" },
  { label: "Suspension Policy", href: "/suspension-policy" },
];

export default function LegalPageShell({
  title,
  subtitle,
  children,
}: LegalPageShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-white to-gray-100 w-full max-w-full overflow-x-hidden selection:bg-[#F96176] selection:text-white">
      <LandingNavbar />

      <main className="flex-1 w-full">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="text-center mb-8">
            <div className="inline-flex flex-wrap items-center justify-center gap-2 mb-6 bg-white p-1.5 rounded-xl border border-gray-200 shadow-2xs">
              {POLICY_TABS.map((tab) => {
                const isActive =
                  pathname === tab.href ||
                  (tab.href === "/terms-and-conditions" &&
                    pathname === "/terms-condition");
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                      isActive
                        ? "bg-[#F96176] text-white shadow-xs"
                        : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                    }`}
                  >
                    {tab.label}
                  </Link>
                );
              })}
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold text-gray-900 tracking-tight">
              {title}
            </h1>
            <p className="text-sm sm:text-base text-gray-600 mt-3 font-medium">
              {subtitle}
            </p>
          </div>

          <div className="bg-white rounded-2xl shadow-lg border border-gray-200/80 p-6 sm:p-10 md:p-12">
            <div className="text-gray-700 leading-relaxed space-y-6 text-sm sm:text-base">
              {children}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
