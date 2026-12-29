"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import AppSidebar from "@/components/AppSidebar";
import { useSidebar } from "@/contexts/SidebarContext";
import { Menu } from "lucide-react";

export default function DispatchShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isMobileOpen, toggleMobile } = useSidebar();

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFC] print:bg-white w-full max-w-full overflow-x-hidden">
      <AppSidebar />
      <div className="flex-1 min-w-0 flex flex-col ml-0 md:ml-56 print:ml-0 transition-all duration-300 ease-in-out">
        <header className="md:hidden flex items-center justify-between px-3.5 py-2.5 bg-white border-b border-gray-200 sticky top-0 z-30 shadow-2xs print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMobile}
              aria-expanded={isMobileOpen}
              aria-controls="rabbit-app-sidebar"
              aria-label="Open navigation menu"
              className="p-2 rounded-xl text-gray-700 hover:bg-gray-100 hover:text-gray-900 transition cursor-pointer"
            >
              <Menu size={22} />
            </button>
            <Link href="/" className="flex items-center">
              <Image
                src="/logo-new.png"
                alt="TrenoOps"
                width={130}
                height={34}
                className="h-8 w-auto max-w-[130px] object-contain"
              />
            </Link>
          </div>
        </header>
        <main className="flex-1 min-w-0 w-full print:p-0 print:w-full">
          {children}
        </main>
      </div>
    </div>
  );
}
