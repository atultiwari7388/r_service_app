"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Wrench,
  Search,
  Truck,
  DollarSign,
  Settings,
  Bell,
  LogOut,
  User as UserIcon,
  Home,
  FileText,
  Clock,
  Car,
  Users,
  Building,
  CreditCard,
  CheckSquare,
  ShieldAlert,
  History,
  Share2,
  Lock,
  ChevronRight,
  X,
  Star,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContexts";
import { useSidebar } from "@/contexts/SidebarContext";
import { isAllowedAdminEmail } from "@/lib/adminConfig";
import {
  canAccessPayInvoice,
  resolveChequePermission,
  resolveDispatchPermission,
  resolveExpensesPermission,
  hasAnyCrudPermission,
} from "@/lib/teamRoles";
import { cn } from "@/lib/utils";
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  Timestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import toast from "react-hot-toast";

interface UserData {
  profilePicture?: string;
  userName?: string;
  phoneNumber?: string;
  email?: string;
  wallet?: number;
  role?: string;
  createdBy?: string;
  isGuest?: boolean;
  isTeamMember?: boolean;
  active?: boolean;
  isView?: boolean;
  isAdd?: boolean;
  isEdit?: boolean;
  isCheque?: boolean;
  chequePermission?: {
    view?: boolean;
    edit?: boolean;
    add?: boolean;
  };
  isDispatch?: boolean;
  dispatchPermission?: {
    view?: boolean;
    edit?: boolean;
    add?: boolean;
  };
  expensesPermission?: {
    view?: boolean;
    edit?: boolean;
    add?: boolean;
  };
}

interface NotificationDoc {
  id: string;
  isRead: boolean;
  date: Timestamp;
}

interface NavLinkItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  visible?: boolean;
  badge?: number;
  allowWhenUnpaid?: boolean;
}

interface NavSection {
  key: string;
  title: string;
  visible?: boolean;
  items: NavLinkItem[];
}

export default function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const auth = useAuth();
  const { user, logout } = auth || { user: null };
  const isSubscriptionActive = auth?.isSubscriptionActive ?? false;
  const { isMobileOpen, closeMobile } = useSidebar();

  const [userData, setUserData] = useState<UserData | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [effectiveUserId, setEffectiveUserId] = useState("");
  const [avatarFailed, setAvatarFailed] = useState(false);

  const isAdminUser = Boolean(user && isAllowedAdminEmail(user.email));
  const isLockedFeature = !isSubscriptionActive && !isAdminUser;

  useEffect(() => {
    if (!user) {
      setUserData(null);
      setEffectiveUserId("");
      return;
    }

    const fetchUserData = async () => {
      try {
        const docRef = doc(db, "Users", user.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as UserData;
          setUserData(data);
          setAvatarFailed(false);

          if (data.role !== "Owner" && data.createdBy) {
            setEffectiveUserId(data.createdBy);
          } else {
            setEffectiveUserId(user.uid);
          }
        }
      } catch (error) {
        console.error("Error fetching user data in AppSidebar:", error);
      }
    };

    fetchUserData();
  }, [user]);

  useEffect(() => {
    if (!effectiveUserId) {
      setUnreadCount(0);
      return;
    }

    const notificationsRef = collection(
      db,
      "Users",
      effectiveUserId,
      "UserNotifications"
    );
    const q = query(
      notificationsRef,
      where("isRead", "==", false),
      orderBy("date", "desc")
    );

    const unsubscribe = onSnapshot(q, (querySnapshot) => {
      const notificationsData: NotificationDoc[] = [];
      querySnapshot.forEach((snapshotDoc) => {
        notificationsData.push({
          id: snapshotDoc.id,
          ...snapshotDoc.data(),
        } as NotificationDoc);
      });
      setUnreadCount(notificationsData.length);
    });

    return () => unsubscribe();
  }, [effectiveUserId]);

  const handleLogout = async () => {
    if (!logout) return;
    try {
      await logout();
      closeMobile();
      toast.success("Logout Successful");
      router.push("/login");
    } catch (error) {
      console.error("Error during logout:", error);
      toast.error("Failed to log out");
    }
  };

  const isGuest = userData?.role === "Guest" || userData?.isGuest === true;
  const isOwnerOrSubOwner =
    userData?.role === "Owner" || userData?.role === "SubOwner";
  const isOwnerRole =
    userData?.role === "Owner" || userData?.role === "owner";
  const chequePerm = resolveChequePermission(userData);
  const expensesPerm = resolveExpensesPermission(userData);
  const dispatchPerm = resolveDispatchPermission(userData);
  const hasPayInvoiceAccess = canAccessPayInvoice(userData);

  const guestSections: NavSection[] = [
    {
      key: "guest",
      title: "Guest Portal",
      items: [
        {
          label: "Find Mechanic",
          href: "/find-mechanic",
          icon: <Wrench size={17} />,
          allowWhenUnpaid: true,
        },
        {
          label: "My Jobs",
          href: "/my-jobs",
          icon: <FileText size={17} />,
          allowWhenUnpaid: true,
        },
        {
          label: "History",
          href: "/history",
          icon: <Clock size={17} />,
          allowWhenUnpaid: true,
        },
      ],
    },
  ];

  const registeredSections: NavSection[] = [
    {
      key: "maintenance",
      title: "Maintenance",
      items: [
        {
          label: "Records",
          href: "/records",
          icon: <FileText size={17} />,
          visible: isOwnerRole || userData?.isView === true,
        },
        {
          label: "Vehicles",
          href: "/account/my-vehicles",
          icon: <Car size={17} />,
        },
        {
          label: "Carrier Vehicles",
          href: "/account/carriers-vehicles",
          icon: <Truck size={17} />,
          visible: isOwnerOrSubOwner,
        },
        {
          label: "Tripwise Vehicle",
          href: "/account/trip-wise-vehicle",
          icon: <Truck size={17} />,
        },
        {
          label: "Fleet Sharing",
          href: "/fleet-sharing",
          icon: <Share2 size={17} />,
          visible: isOwnerOrSubOwner,
        },
      ],
    },
    {
      key: "mechanic",
      title: "Mechanic",
      items: [
        {
          label: "Find Mechanic",
          href: "/find-mechanic",
          icon: <Search size={17} />,
        },
        {
          label: "My Jobs",
          href: "/my-jobs",
          icon: <Wrench size={17} />,
        },
      ],
    },
    {
      key: "dispatch",
      title: "Dispatch",
      visible: hasAnyCrudPermission(dispatchPerm),
      items: [
        {
          label: "Create Load",
          href: "/create-new-load",
          icon: <Truck size={17} />,
          visible: dispatchPerm.add,
        },
        {
          label: "View Load",
          href: "/truck-dispatch",
          icon: <Truck size={17} />,
          visible: dispatchPerm.view || dispatchPerm.edit,
        },
        {
          label: "Reports",
          href: "/dispatch-reports",
          icon: <Users size={17} />,
          visible: dispatchPerm.view,
        },
      ],
    },
    {
      key: "financial",
      title: "Financial",
      items: [
        {
          label: "Income/Expenses",
          href: "/other-expenses",
          icon: <DollarSign size={17} />,
          visible:
            isOwnerRole ||
            hasAnyCrudPermission(expensesPerm),
        },
        {
          label: "Write Check",
          href: "/account/manage-check",
          icon: <CheckSquare size={17} />,
          visible: hasAnyCrudPermission(chequePerm),
        },
        {
          label: "Pay Invoice",
          href: "/account/pay-invoice",
          icon: <CreditCard size={17} />,
          visible: hasPayInvoiceAccess,
        },
      ],
    },
    {
      key: "settings",
      title: "Settings & Account",
      items: [
        {
          label: "Manage Team",
          href: "/account/manage-team",
          icon: <Users size={17} />,
        },
        {
          label: "Activity Logs",
          href: "/account/activity-logs",
          icon: <History size={17} />,
          visible: isOwnerOrSubOwner,
        },
        {
          label: "My Companies",
          href: "/my-companies",
          icon: <Building size={17} />,
          allowWhenUnpaid: true,
        },
        {
          label: "Dispatch Settings",
          href: "/dispatch-settings",
          icon: <Settings size={17} />,
          visible: hasAnyCrudPermission(dispatchPerm),
        },
        {
          label: "Membership Plan",
          href: "/choose-plan",
          icon: <CreditCard size={17} />,
          visible: isOwnerRole,
          allowWhenUnpaid: true,
        },
        {
          label: "Notifications",
          href: "/account/notifications",
          icon: <Bell size={17} />,
          badge: unreadCount,
          allowWhenUnpaid: true,
        },
        {
          label: "Ratings",
          href: "/account/ratings",
          icon: <Star size={17} />,
          allowWhenUnpaid: true,
        },
        {
          label: "History",
          href: "/history",
          icon: <Clock size={17} />,
          allowWhenUnpaid: true,
        },
        {
          label: "My Profile",
          href: "/account/my-profile",
          icon: <UserIcon size={17} />,
          allowWhenUnpaid: true,
        },
        {
          label: "Admin Console",
          href: "/admin/users",
          icon: <ShieldAlert size={17} />,
          visible: isAdminUser,
          allowWhenUnpaid: true,
        },
      ],
    },
  ];

  const sections = (isGuest ? guestSections : registeredSections).filter(
    (section) => section.visible !== false
  );

  const isRouteActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(href + "/");
  };

  const displayName =
    userData?.userName || user?.displayName || (isGuest ? "Guest User" : "User");
  const displaySub =
    userData?.phoneNumber ||
    user?.phoneNumber ||
    userData?.email ||
    user?.email ||
    "";

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 md:hidden backdrop-blur-2xs transition-opacity duration-300 print:hidden"
          onClick={closeMobile}
          aria-hidden="true"
        />
      )}

      {/* White Expanded Sidebar */}
      <aside
        id="rabbit-app-sidebar"
        aria-label="Sidebar navigation"
        className={cn(
          "fixed top-0 bottom-0 left-0 z-50 w-56 bg-white flex flex-col justify-between border-r border-gray-200 select-none shadow-xs transition-transform duration-300 ease-in-out print:hidden no-print",
          isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        )}
      >
        {/* Top Logo Header */}
        <div className="px-4 py-3.5 border-b border-gray-100 flex items-center justify-between shrink-0">
          <Link
            href="/"
            onClick={closeMobile}
            className="flex items-center group transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F96176] rounded-lg"
          >
            <Image
              src="/logo-new.png"
              alt="TrenoOps"
              width={140}
              height={36}
              priority
              className="h-8 w-auto max-w-[145px] object-contain"
            />
          </Link>

          <button
            type="button"
            onClick={closeMobile}
            className="md:hidden p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F96176]"
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Navigation Links */}
        <nav
          aria-label="Primary"
          className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col gap-0.5"
        >
          {!isGuest && (
            <Link
              href="/"
              onClick={closeMobile}
              aria-current={pathname === "/" ? "page" : undefined}
              className={cn(
                "group flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F96176]",
                pathname === "/"
                  ? "bg-[#F96176] text-white shadow-xs font-semibold"
                  : "text-gray-600 hover:bg-gray-100/90 hover:text-gray-900 font-medium"
              )}
            >
              <span
                className={cn(
                  "shrink-0 transition-transform group-hover:scale-105",
                  pathname === "/"
                    ? "text-white"
                    : "text-gray-500 group-hover:text-gray-900"
                )}
              >
                <Home size={17} />
              </span>
              <span className="truncate flex-1">Home</span>
              {pathname === "/" && (
                <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
              )}
            </Link>
          )}

          {sections.map((section) => {
            const visibleItems = section.items.filter(
              (item) => item.visible !== false
            );
            if (visibleItems.length === 0) return null;

            return (
              <div key={section.key} className="mt-2.5 first:mt-0">
                <div className="px-2.5 pt-1 pb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    {section.title}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  {visibleItems.map((item) => {
                    const isActive = isRouteActive(item.href);
                    const isItemLocked =
                      isLockedFeature &&
                      !item.allowWhenUnpaid &&
                      item.href !== "/" &&
                      item.href !== "/choose-plan";

                    return (
                      <Link
                        key={item.href}
                        href={isItemLocked ? "/choose-plan" : item.href}
                        aria-current={isActive ? "page" : undefined}
                        onClick={(e) => {
                          if (isItemLocked) {
                            e.preventDefault();
                            toast.error(
                              "Active subscription required to access this feature. Please choose a plan."
                            );
                            closeMobile();
                            router.push("/choose-plan");
                            return;
                          }
                          closeMobile();
                        }}
                        className={cn(
                          "group flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-all duration-150 relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F96176]",
                          isItemLocked
                            ? "text-gray-400 hover:bg-amber-50/60 hover:text-amber-700 cursor-not-allowed"
                            : isActive
                            ? "bg-[#F96176] text-white shadow-xs font-semibold"
                            : "text-gray-600 hover:bg-gray-100/90 hover:text-gray-900 font-medium"
                        )}
                      >
                        <span
                          className={cn(
                            "shrink-0 transition-transform group-hover:scale-105",
                            isItemLocked
                              ? "text-gray-400 group-hover:text-amber-600"
                              : isActive
                              ? "text-white"
                              : "text-gray-500 group-hover:text-gray-900"
                          )}
                        >
                          {item.icon}
                        </span>

                        <span className="truncate flex-1">{item.label}</span>

                        {typeof item.badge === "number" && item.badge > 0 ? (
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none shrink-0",
                              isActive
                                ? "bg-white text-[#F96176]"
                                : "bg-[#F96176] text-white"
                            )}
                          >
                            {item.badge > 99 ? "99+" : item.badge}
                          </span>
                        ) : isItemLocked ? (
                          <span
                            className="flex items-center gap-1.5 shrink-0"
                            title="Subscription Locked"
                          >
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                            </span>
                            <Lock className="w-3.5 h-3.5 text-amber-500" />
                          </span>
                        ) : isActive ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Profile Card & Logout / Upgrade */}
        <div className="p-3 border-t border-gray-100 bg-gray-50/70 flex flex-col gap-2 w-full shrink-0">
          {isGuest ? (
            <>
              <div className="p-2.5 rounded-2xl bg-white border border-gray-200/90">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-xs font-bold text-gray-900 truncate">
                    Guest Account
                  </span>
                </div>
                {displaySub && (
                  <p className="text-[10px] text-gray-500 truncate mt-0.5">
                    {displaySub}
                  </p>
                )}
              </div>

              <Link
                href="/sign-up"
                onClick={closeMobile}
                className="flex items-center justify-center gap-2 py-2 px-3 w-full rounded-xl bg-[#58BB87] hover:bg-[#4ca877] text-white font-semibold text-xs shadow-xs transition"
              >
                <span>Upgrade to Owner</span>
              </Link>
            </>
          ) : (
            <Link
              href="/account/my-profile"
              onClick={closeMobile}
              className="flex items-center gap-2.5 p-2 rounded-2xl bg-white border border-gray-200/90 hover:border-gray-300 transition group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F96176]"
              title={displayName}
            >
              <div className="relative shrink-0">
                <div className="h-9 w-9 rounded-xl overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center font-bold text-xs text-gray-700 shadow-2xs">
                  {userData?.profilePicture && !avatarFailed ? (
                    <img
                      src={userData.profilePicture}
                      alt={displayName}
                      className="h-full w-full object-cover"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    <span className="text-[#F96176] font-extrabold text-xs">
                      {displayName.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white",
                    userData?.active !== false ? "bg-[#58BB87]" : "bg-gray-400"
                  )}
                />
              </div>

              <div className="overflow-hidden min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-gray-900 truncate group-hover:text-[#F96176] transition-colors">
                    {displayName}
                  </h4>
                  {userData?.role && (
                    <span className="px-1.5 py-0.5 bg-rose-50 text-[#F96176] border border-rose-200 rounded text-[9px] font-bold shrink-0">
                      {userData.role}
                    </span>
                  )}
                </div>
                {displaySub && (
                  <p className="text-[10px] text-gray-500 truncate">
                    {displaySub}
                  </p>
                )}
                {userData?.wallet !== undefined && (
                  <p className="text-[10px] font-semibold text-[#58BB87] mt-0.5 truncate">
                    Wallet: ${Number(userData.wallet).toLocaleString()}
                  </p>
                )}
              </div>

              <ChevronRight
                size={14}
                className="text-gray-400 group-hover:text-gray-600 shrink-0"
              />
            </Link>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center justify-center gap-2 py-2 px-3 w-full rounded-xl border border-red-200 bg-red-50 text-[#F96176] hover:bg-red-100 font-semibold text-xs transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F96176]"
            title="Log Out"
            aria-label="Log Out"
          >
            <LogOut size={16} />
            <span>Log Out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
