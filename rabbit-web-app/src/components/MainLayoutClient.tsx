"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContexts";
import { useSidebar } from "@/contexts/SidebarContext";
import TopBar from "@/components/TopBar";
import NavBar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AppSidebar from "@/components/AppSidebar";
import { Lock, ArrowRight, Menu, Bell, User as UserIcon } from "lucide-react";
import { isAllowedAdminEmail } from "@/lib/adminConfig";

export default function MainLayoutClient({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = useAuth();
  const { user, isSubscriptionActive, isOwner } = auth || {
    user: null,
    isSubscriptionActive: false,
    isOwner: false,
  };
  const { isMobileOpen, toggleMobile } = useSidebar();
  const pathname = usePathname();
  const isLoggedIn = Boolean(user);
  const isAdminUser = Boolean(user && isAllowedAdminEmail(user.email));

  const showUnpaidBanner =
    isLoggedIn &&
    !isSubscriptionActive &&
    !isAdminUser &&
    pathname !== "/choose-plan" &&
    pathname !== "/choose-plan/success";

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFC] w-full max-w-full overflow-x-hidden">
      {/* If Logged In, Render White Expanded AppSidebar (Desktop fixed + Mobile Drawer) */}
      {isLoggedIn && <AppSidebar />}

      {/* Main Content Area */}
      <div
        className={`flex-1 min-w-0 flex flex-col transition-all duration-300 ease-in-out ${
          isLoggedIn ? "md:ml-56" : ""
        }`}
      >
        {/* Sticky Unpaid Subscription Banner */}
        {showUnpaidBanner && (
          <div className="bg-[#F96176] text-white px-4 py-2.5 flex flex-wrap items-center justify-between text-xs sm:text-sm font-bold shadow-md z-40 sticky top-0 print:hidden">
            <div className="flex items-center gap-2">
              <Lock size={16} className="text-white shrink-0" />
              <span>
                {isOwner
                  ? "Active Fleet Subscription Required. All operational tools are locked."
                  : "Company Subscription Inactive: Please notify your Company Administrator to renew."}
              </span>
            </div>
            {isOwner && (
              <Link
                href="/choose-plan"
                className="mt-1 sm:mt-0 px-3.5 py-1.5 bg-white text-[#F96176] rounded-lg hover:bg-gray-50 font-bold text-xs transition shadow-sm flex items-center gap-1.5"
              >
                <span>Choose Plan & Unlock</span>
                <ArrowRight size={13} />
              </Link>
            )}
          </div>
        )}

        {/* Mobile Header Bar when Logged In (< md only) */}
        {isLoggedIn && (
          <header className="md:hidden flex items-center justify-between px-3.5 py-2.5 bg-white border-b border-gray-200 sticky top-0 z-30 shadow-2xs print:hidden">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMobile}
                aria-expanded={isMobileOpen}
                aria-controls="rabbit-app-sidebar"
                aria-label="Open navigation menu"
                className="p-2 rounded-xl text-gray-700 hover:bg-gray-100 hover:text-gray-900 transition active:scale-95 cursor-pointer"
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

            <div className="flex items-center gap-2">
              <Link
                href="/account/notifications"
                className="p-2 rounded-xl border border-gray-200 bg-gray-50 text-gray-600 hover:text-[#F96176] transition"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell size={16} />
              </Link>
              <Link
                href="/account/my-profile"
                className="p-2 rounded-xl border border-gray-200 bg-gray-50 text-gray-600 hover:text-[#F96176] transition"
                title="My Profile"
                aria-label="My Profile"
              >
                <UserIcon size={16} />
              </Link>
            </div>
          </header>
        )}

        <TopBar />
        {!isLoggedIn && <NavBar />}
        <main className="flex-1 min-w-0 w-full">{children}</main>
        <Footer />
      </div>
    </div>
  );
}
