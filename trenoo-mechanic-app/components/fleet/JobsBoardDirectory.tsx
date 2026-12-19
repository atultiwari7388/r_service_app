"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import {
  Briefcase,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  Filter,
  ArrowUpDown,
  RefreshCw,
  MapPin,
  Phone,
  Truck,
  Eye,
  Send,
  AlertCircle,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Star,
  Check,
  X,
  FileText,
  DollarSign,
  User,
  UserCheck,
  Navigation,
  Radio,
  Wallet,
  AlertTriangle,
} from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { JobSettlement } from "@/lib/commission";
import { useMechanicDashboard } from "@/lib/hooks/useMechanicDashboard";
import { FirestoreJob, MechanicOffer } from "@/types/job";
import JobOfferModal from "@/components/dashboard/JobOfferModal";
import CancelReasonModal from "@/components/dashboard/CancelReasonModal";
import DriverRatingModal from "@/components/dashboard/DriverRatingModal";
import EmergencyHandoverModal from "@/components/dashboard/EmergencyHandoverModal";
import CompleteJobSignOffModal from "@/components/dashboard/CompleteJobSignOffModal";
import TrackMemberModal from "@/components/dashboard/TrackMemberModal";
import ReassignMemberModal from "@/components/dashboard/ReassignMemberModal";
import {
  JOB_STATUS,
  getAcceptedOffer,
  getJobPhase,
  getJobRelation,
  getMechanicPhaseLabel,
  resolveAssignedMemberId,
} from "@/lib/jobWorkflow";

type JobTab = "upcoming" | "ongoing" | "completed" | "cancelled";

export default function JobsBoardDirectory() {
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("tab") as JobTab) || "upcoming";

  const {
    currentUId,
    isMember,
    isOwner,
    isLoadingJobs,
    upcomingJobs,
    ongoingJobs,
    completedJobs,
    cancelledJobs,
    submitOffer,
    cancelJob,
    submitRating,
    markOnMyWay,
    startJob,
    submitCompletionForSignOff,
    requestEmergencyHandover,
    reassignJobMember,
    cancelReasons,
  } = useMechanicDashboard();

  // Tab state
  const [activeTab, setActiveTab] = useState<JobTab>(
    ["upcoming", "ongoing", "completed", "cancelled"].includes(initialTab)
      ? initialTab
      : "upcoming"
  );

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedService, setSelectedService] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "distance">("newest");

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Modals state
  const [selectedJobForDetails, setSelectedJobForDetails] = useState<FirestoreJob | null>(null);
  const [offerModalJob, setOfferModalJob] = useState<FirestoreJob | null>(null);
  const [cancelModalJob, setCancelModalJob] = useState<FirestoreJob | null>(null);
  const [rateModalJob, setRateModalJob] = useState<FirestoreJob | null>(null);
  const [completeModalJob, setCompleteModalJob] = useState<FirestoreJob | null>(null);
  const [trackModalJob, setTrackModalJob] = useState<FirestoreJob | null>(null);
  const [reassignModalJob, setReassignModalJob] = useState<FirestoreJob | null>(null);
  const [handoverModalJob, setHandoverModalJob] = useState<FirestoreJob | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);

  // Selected Job Details live enrichment: settlement breakdown + assigned team live location
  const [detailSettlement, setDetailSettlement] = useState<JobSettlement | null>(null);
  const [loadingSettlement, setLoadingSettlement] = useState(false);
  const [assignedMemberLive, setAssignedMemberLive] = useState<{
    id: string;
    name: string;
    phone: string;
    active: boolean;
    lat: number;
    lng: number;
    address: string;
    city: string;
    state: string;
  } | null>(null);

  const selectedDetailAcceptedOffer = useMemo(
    () => (selectedJobForDetails ? getAcceptedOffer(selectedJobForDetails) : undefined),
    [selectedJobForDetails]
  );

  const selectedDetailAssignedMemberId = useMemo(
    () =>
      selectedJobForDetails
        ? resolveAssignedMemberId(selectedDetailAcceptedOffer, selectedJobForDetails)
        : "",
    [selectedJobForDetails, selectedDetailAcceptedOffer]
  );

  useEffect(() => {
    if (!selectedJobForDetails) {
      setDetailSettlement(null);
      setLoadingSettlement(false);
      return;
    }

    const cleanId = (
      selectedJobForDetails.settlementId ||
      selectedJobForDetails.id ||
      selectedJobForDetails.orderId ||
      ""
    ).replace(/^#/, "");

    if (!cleanId) {
      setDetailSettlement(null);
      setLoadingSettlement(false);
      return;
    }

    setLoadingSettlement(true);
    const unsub = onSnapshot(
      doc(db, "jobSettlements", cleanId),
      (snap) => {
        if (snap.exists()) {
          setDetailSettlement({ ...(snap.data() as JobSettlement), id: snap.id });
        } else {
          setDetailSettlement(null);
        }
        setLoadingSettlement(false);
      },
      () => {
        setDetailSettlement(null);
        setLoadingSettlement(false);
      }
    );
    return () => unsub();
  }, [selectedJobForDetails?.id, selectedJobForDetails?.settlementId]);

  useEffect(() => {
    if (!selectedJobForDetails || !selectedDetailAssignedMemberId) {
      setAssignedMemberLive(null);
      return;
    }

    const unsub = onSnapshot(
      doc(db, "Mechanics", selectedDetailAssignedMemberId),
      (snap) => {
        if (!snap.exists()) {
          setAssignedMemberLive(null);
          return;
        }
        const d = snap.data() as any;
        const lat = Number(d?.location?.latitude ?? d?.latitude ?? 0);
        const lng = Number(d?.location?.longitude ?? d?.longitude ?? 0);
        setAssignedMemberLive({
          id: snap.id,
          name: String(d?.name || d?.userName || "").trim(),
          phone: String(d?.cellPhone || d?.phoneNumber || "").trim(),
          active: d?.active !== false,
          lat,
          lng,
          address: String(d?.address || "").trim(),
          city: String(d?.baseCity || d?.city || "").trim(),
          state: String(d?.baseState || d?.state || "").trim(),
        });
      },
      () => {
        setAssignedMemberLive(null);
      }
    );
    return () => unsub();
  }, [selectedJobForDetails?.id, selectedDetailAssignedMemberId]);

  const runRowAction = async (job: FirestoreJob, action: () => Promise<unknown>) => {
    if (busyJobId) return;
    setBusyJobId(job.id);
    try {
      await action();
    } catch {
      // toast raised by the hook
    } finally {
      setBusyJobId(null);
    }
  };

  // Sync tab from URL if changed
  useEffect(() => {
    const tabParam = searchParams.get("tab") as JobTab;
    if (tabParam && ["upcoming", "ongoing", "completed", "cancelled"].includes(tabParam)) {
      setActiveTab(tabParam);
      setCurrentPage(1);
    }
  }, [searchParams]);

  // Reset page when tab, search or filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, selectedService, sortBy]);

  // Current list based on active tab
  const currentTabList = useMemo(() => {
    switch (activeTab) {
      case "upcoming":
        return upcomingJobs;
      case "ongoing":
        return ongoingJobs;
      case "completed":
        return completedJobs;
      case "cancelled":
        return cancelledJobs;
      default:
        return [];
    }
  }, [activeTab, upcomingJobs, ongoingJobs, completedJobs, cancelledJobs]);

  // Unique services in the current tab for filter dropdown
  const uniqueServices = useMemo(() => {
    const set = new Set<string>();
    currentTabList.forEach((j) => {
      if (j.selectedService) set.add(j.selectedService);
    });
    return Array.from(set).sort();
  }, [currentTabList]);

  // Filtered and sorted list
  const filteredJobs = useMemo(() => {
    let list = [...currentTabList];

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((j) => {
        return (
          j.orderId?.toLowerCase().includes(q) ||
          j.selectedService?.toLowerCase().includes(q) ||
          j.userName?.toLowerCase().includes(q) ||
          j.companyName?.toLowerCase().includes(q) ||
          j.vehicleNumber?.toLowerCase().includes(q) ||
          j.vehicleModel?.toLowerCase().includes(q) ||
          j.userDeliveryAddress?.toLowerCase().includes(q)
        );
      });
    }

    // Service category filter
    if (selectedService !== "all") {
      list = list.filter((j) => j.selectedService === selectedService);
    }

    // Sorting
    list.sort((a, b) => {
      const timeA = a.orderDate?.seconds || 0;
      const timeB = b.orderDate?.seconds || 0;

      if (sortBy === "oldest") {
        return timeA - timeB;
      }
      if (sortBy === "distance") {
        return (a.calculatedDistance || 9999) - (b.calculatedDistance || 9999);
      }
      // default: newest
      return timeB - timeA;
    });

    return list;
  }, [currentTabList, searchQuery, selectedService, sortBy]);

  // Pagination calculations
  const totalItems = filteredJobs.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const paginatedJobs = filteredJobs.slice(startIndex, endIndex);

  // Format date helper
  const formatDate = (orderDate: any) => {
    try {
      let d: Date;
      if (orderDate?.toDate) {
        d = orderDate.toDate();
      } else if (orderDate?.seconds) {
        d = new Date(orderDate.seconds * 1000);
      } else if (orderDate instanceof Date) {
        d = orderDate;
      } else {
        return "N/A";
      }
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "N/A";
    }
  };

  const formatJobId = (job: FirestoreJob): string =>
    String(job.orderId || job.id || "").trim().replace(/^#+/, "");

  // Status Badge Component
  const renderStatusBadge = (job: FirestoreJob) => {
    const phase = getJobPhase(job);
    const { offer } = getJobRelation(job, currentUId);
    const withdrawn = phase === "open" && offer?.status === JOB_STATUS.CANCELLED;

    if (phase === "completed") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EAF8F1] text-[#58BB87] text-xs font-semibold border border-[#58BB87]/30">
          <CheckCircle2 size={12} />
          Completed
        </span>
      );
    }
    if (phase === "cancelled" || withdrawn) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-xs font-semibold border border-red-200">
          <XCircle size={12} />
          {withdrawn ? "Quote Withdrawn" : "Cancelled"}
        </span>
      );
    }
    if (phase === "open" && !offer) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold border border-amber-200">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
          New Request
        </span>
      );
    }
    const tone =
      phase === "awaiting_upfront_payment" || phase === "awaiting_signoff" || phase === "open"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : phase === "repairing"
        ? "bg-orange-50 text-orange-800 border-orange-200"
        : "bg-sky-50 text-sky-800 border-sky-200";
    return (
      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${tone}`}>
        {getMechanicPhaseLabel(job)}
      </span>
    );
  };

  // Phase/role driven quick actions (same rules as the dashboard cards)
  const renderRowActions = (job: FirestoreJob) => {
    const phase = getJobPhase(job);
    const { relation, offer } = getJobRelation(job, currentUId);
    const busy = busyJobId === job.id;
    const assignedId = resolveAssignedMemberId(offer, job);
    const btn =
      "px-3 py-1.5 rounded-lg text-white text-xs font-semibold transition shadow-xs flex items-center gap-1.5 disabled:opacity-50";

    if (relation === "executor") {
      const handover =
        isMember &&
        !job.handoverRequested &&
        (phase === "en_route" || phase === "repairing") ? (
          <button
            onClick={() => setHandoverModalJob(job)}
            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition"
            title="Emergency Handover"
          >
            <AlertTriangle size={13} />
          </button>
        ) : null;
      return (
        <>
          {phase === "awaiting_upfront_payment" && (
            <span className="text-[11px] font-semibold text-amber-700">Awaiting arrival pay</span>
          )}
          {phase === "en_route" && (
            <>
              {isMember &&
                !job.memberArrivedAtSite &&
                !["en_route", "arrived", "awaiting_signoff"].includes(job.assignmentStatus || "") && (
                  <button
                    onClick={() => runRowAction(job, () => markOnMyWay(job.id))}
                    disabled={busy}
                    className="px-2.5 py-1.5 rounded-lg border border-[#58BB87] text-[#58BB87] text-xs font-semibold"
                  >
                    On My Way
                  </button>
                )}
              {!isMember && !assignedId && (
                <button
                  onClick={() => setReassignModalJob(job)}
                  className={`${btn} bg-[#F96176] hover:bg-[#e0485d]`}
                >
                  <User size={12} />
                  <span>Assign</span>
                </button>
              )}
              <button
                onClick={() => runRowAction(job, () => startJob(job.id))}
                disabled={busy}
                className={`${btn} bg-[#58BB87] hover:bg-[#48a674]`}
              >
                <Check size={12} />
                <span>Start Job</span>
              </button>
            </>
          )}
          {phase === "repairing" && (
            <button
              onClick={() => setCompleteModalJob(job)}
              disabled={busy}
              className={`${btn} bg-[#F96176] hover:bg-[#e0485d]`}
            >
              <Check size={12} />
              <span>Complete now</span>
            </button>
          )}
          {phase === "awaiting_signoff" && (
            <span className="text-[11px] font-semibold text-amber-700">Awaiting confirmation</span>
          )}
          {handover}
        </>
      );
    }

    if (relation === "supervisor" && !job.repairCompletedByTechnician && (phase === "en_route" || phase === "repairing")) {
      return (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setTrackModalJob(job)}
            className="px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition"
          >
            Track
          </button>
          <button
            onClick={() => setReassignModalJob(job)}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-800 text-xs font-semibold transition flex items-center gap-1"
          >
            <User size={12} className="text-[#F96176]" />
            <span>Change Member</span>
          </button>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="space-y-6">
      {/* 4 MAIN TABS WITH COUNTERS */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar p-1.5 bg-gray-100/80 rounded-2xl border border-gray-200">
        {/* Tab 1: Upcoming */}
        <button
          onClick={() => setActiveTab("upcoming")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === "upcoming"
              ? "bg-[#F96176] text-white shadow-xs"
              : "text-gray-600 hover:text-gray-900 hover:bg-white/60"
          }`}
        >
          <Briefcase size={15} />
          <span>Upcoming</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === "upcoming"
                ? "bg-white text-[#F96176]"
                : "bg-gray-200 text-gray-700"
            }`}
          >
            {upcomingJobs.length}
          </span>
        </button>

        {/* Tab 2: Ongoing */}
        <button
          onClick={() => setActiveTab("ongoing")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === "ongoing"
              ? "bg-[#F96176] text-white shadow-xs"
              : "text-gray-600 hover:text-gray-900 hover:bg-white/60"
          }`}
        >
          <Clock size={15} />
          <span>Ongoing</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === "ongoing"
                ? "bg-white text-[#F96176]"
                : "bg-gray-200 text-gray-700"
            }`}
          >
            {ongoingJobs.length}
          </span>
        </button>

        {/* Tab 3: Completed */}
        <button
          onClick={() => setActiveTab("completed")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === "completed"
              ? "bg-[#F96176] text-white shadow-xs"
              : "text-gray-600 hover:text-gray-900 hover:bg-white/60"
          }`}
        >
          <CheckCircle2 size={15} />
          <span>Completed</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === "completed"
                ? "bg-white text-[#F96176]"
                : "bg-gray-200 text-gray-700"
            }`}
          >
            {completedJobs.length}
          </span>
        </button>

        {/* Tab 4: Cancelled */}
        <button
          onClick={() => setActiveTab("cancelled")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === "cancelled"
              ? "bg-[#F96176] text-white shadow-xs"
              : "text-gray-600 hover:text-gray-900 hover:bg-white/60"
          }`}
        >
          <XCircle size={15} />
          <span>Cancelled</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === "cancelled"
                ? "bg-white text-[#F96176]"
                : "bg-gray-200 text-gray-700"
            }`}
          >
            {cancelledJobs.length}
          </span>
        </button>
      </div>

      {/* FILTER & SEARCH TOOLBAR */}
      {/* MAIN WORKSHEET / TABLE CONTAINER */}
      <div className="bg-white rounded-3xl border border-gray-200/90 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search by Job ID, customer, vehicle, service, address..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-9 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-[#F96176] focus:bg-white transition"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Service Filter */}
            <div className="relative">
              <select
                value={selectedService}
                onChange={(e) => setSelectedService(e.target.value)}
                className="appearance-none pl-3 pr-8 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none focus:border-[#F96176] cursor-pointer"
              >
                <option value="all">All Services ({currentTabList.length})</option>
                {uniqueServices.map((service) => (
                  <option key={service} value={service}>
                    {service}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
            </div>

            {/* Sort Filter */}
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="appearance-none pl-3 pr-8 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-700 focus:outline-none focus:border-[#F96176] cursor-pointer"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="distance">Closest Distance</option>
              </select>
              <ArrowUpDown
                size={13}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              />
            </div>

            {/* Clear filters button if active */}
            {(searchQuery || selectedService !== "all" || sortBy !== "newest") && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSelectedService("all");
                  setSortBy("newest");
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-[#F96176] hover:bg-rose-50 border border-rose-100 transition"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* TABLE CONTENT */}
        {isLoadingJobs ? (
          <div className="py-20 text-center text-gray-400 flex flex-col items-center justify-center gap-2">
            <RefreshCw size={24} className="animate-spin text-[#F96176]" />
            <span className="text-xs font-semibold text-gray-500">
              Loading live jobs data...
            </span>
          </div>
        ) : paginatedJobs.length === 0 ? (
          <div className="py-16 text-center flex flex-col items-center justify-center gap-3">
            <div className="h-16 w-16 rounded-2xl bg-gray-100 flex items-center justify-center text-gray-400">
              {activeTab === "upcoming" && <Briefcase size={28} />}
              {activeTab === "ongoing" && <Clock size={28} />}
              {activeTab === "completed" && <CheckCircle2 size={28} />}
              {activeTab === "cancelled" && <XCircle size={28} />}
            </div>
            <h4 className="text-base font-bold text-gray-800">
              No {activeTab} jobs found
            </h4>
            <p className="text-xs text-gray-500 max-w-sm">
              {searchQuery || selectedService !== "all"
                ? "No jobs match your search or filter criteria. Try adjusting your filters."
                : `There are currently no ${activeTab} jobs in this category.`}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile / Small Screen Card Layout (no horizontal table scroll) */}
            <div className="md:hidden space-y-3">
              {paginatedJobs.map((job) => (
                <div
                  key={job.id}
                  onClick={() => setSelectedJobForDetails(job)}
                  className="p-3.5 rounded-2xl border border-gray-200 bg-gray-50/40 hover:bg-gray-50 transition space-y-2.5 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-gray-900 flex items-center gap-1.5 text-sm">
                        <Truck size={14} className="text-[#F96176] shrink-0" />
                        <span className="font-mono truncate">{formatJobId(job)}</span>
                      </div>
                      <div className="text-[11px] text-gray-500 truncate mt-0.5">
                        {job.vehicleNumber || job.vehicleModel || "Vehicle N/A"}
                      </div>
                    </div>
                    <div className="shrink-0">{renderStatusBadge(job)}</div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-gray-800 truncate">{job.userName}</div>
                      {job.companyName && (
                        <div className="text-[11px] text-gray-500 truncate">{job.companyName}</div>
                      )}
                      {job.userPhoneNumber && (
                        <a
                          href={`tel:${job.userPhoneNumber}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[11px] text-[#58BB87] hover:underline mt-0.5"
                        >
                          <Phone size={10} />
                          <span>{job.userPhoneNumber}</span>
                        </a>
                      )}
                    </div>
                    <div className="min-w-0 text-right">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-gray-100 text-gray-800 text-[11px] font-semibold truncate max-w-full">
                        {job.selectedService}
                      </span>
                      <div className="text-[11px] text-gray-500 mt-1">{formatDate(job.orderDate)}</div>
                    </div>
                  </div>

                  <div className="flex items-start gap-1 text-xs text-gray-600">
                    <MapPin size={12} className="text-gray-400 mt-0.5 shrink-0" />
                    <span className="line-clamp-1">{job.userDeliveryAddress || "N/A"}</span>
                    {typeof job.calculatedDistance === "number" && (
                      <span className="text-[10px] font-semibold text-[#F96176] shrink-0 ml-auto">
                        ~{job.calculatedDistance} km
                      </span>
                    )}
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-gray-200/70"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => setSelectedJobForDetails(job)}
                      className="p-1.5 rounded-lg bg-white border border-gray-200 hover:bg-[#F96176] hover:text-white text-gray-600 transition"
                      title="View Full Details"
                    >
                      <Eye size={14} />
                    </button>
                    {activeTab === "upcoming" && !isMember && job.status === JOB_STATUS.OPEN && (
                      <button
                        onClick={() => setOfferModalJob(job)}
                        className="px-3 py-1.5 rounded-lg bg-[#F96176] hover:bg-[#e0485d] text-white text-xs font-semibold transition shadow-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Send size={12} />
                        <span>Offer</span>
                      </button>
                    )}
                    {(activeTab === "ongoing" || activeTab === "upcoming") &&
                      job.status !== JOB_STATUS.OPEN &&
                      renderRowActions(job)}
                    {activeTab === "completed" && !job.mReviewSubmitted && (
                      <button
                        onClick={() => setRateModalJob(job)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold transition border border-amber-200 flex items-center gap-1"
                      >
                        <Star size={12} />
                        <span>Review</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Wide Desktop Table (fits without horizontal scroll on desktop resolutions) */}
            <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-gray-100">
              <table className="w-full table-auto text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50/80 text-gray-500 font-semibold uppercase text-[10.5px] tracking-wider">
                    <th className="py-3 px-3">Job ID &amp; Unit</th>
                    <th className="py-3 px-3">Customer &amp; Fleet</th>
                    <th className="py-3 px-3">Service Required</th>
                    <th className="py-3 px-3">Location</th>
                    <th className="py-3 px-3">Date &amp; Time</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {paginatedJobs.map((job) => {
                    return (
                      <tr
                        key={job.id}
                        className="hover:bg-gray-50/80 transition-colors group cursor-pointer"
                        onClick={() => setSelectedJobForDetails(job)}
                      >
                        {/* Job ID & Unit */}
                        <td className="py-3 px-3 align-top">
                          <div className="font-semibold text-gray-900 flex items-center gap-1.5">
                            <Truck size={14} className="text-[#F96176] shrink-0" />
                            <span className="font-mono whitespace-nowrap">
                              {formatJobId(job)}
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-500 truncate max-w-[130px] mt-0.5">
                            {job.vehicleNumber || job.vehicleModel || "Vehicle N/A"}
                          </div>
                        </td>

                        {/* Customer & Fleet */}
                        <td className="py-3 px-3 align-top">
                          <div className="font-medium text-gray-800 truncate max-w-[140px]">
                            {job.userName}
                          </div>
                          {job.companyName && (
                            <div className="text-[11px] text-gray-500 truncate max-w-[140px]">
                              {job.companyName}
                            </div>
                          )}
                          {job.userPhoneNumber && (
                            <a
                              href={`tel:${job.userPhoneNumber}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-[11px] text-[#58BB87] hover:underline whitespace-nowrap"
                            >
                              <Phone size={10} />
                              <span>{job.userPhoneNumber}</span>
                            </a>
                          )}
                        </td>

                        {/* Service Required */}
                        <td className="py-3 px-3 align-top max-w-[170px]">
                          <span className="inline-block px-2 py-0.5 rounded-md bg-gray-100 text-gray-800 text-[11px] font-semibold truncate max-w-full">
                            {job.selectedService}
                          </span>
                          {job.description && (
                            <p className="text-[11px] text-gray-500 truncate mt-0.5" title={job.description}>
                              {job.description}
                            </p>
                          )}
                        </td>

                        {/* Location */}
                        <td className="py-3 px-3 align-top max-w-[170px]">
                          <div className="flex items-start gap-1">
                            <MapPin size={12} className="text-gray-400 mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-[11.5px] text-gray-700 truncate" title={job.userDeliveryAddress}>
                                {job.userDeliveryAddress || "N/A"}
                              </p>
                              {typeof job.calculatedDistance === "number" && (
                                <span className="text-[10px] font-semibold text-[#F96176]">
                                  ~{job.calculatedDistance} km away
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Date & Time */}
                        <td className="py-3 px-3 align-top text-[11px] text-gray-500 max-w-[125px]">
                          {formatDate(job.orderDate)}
                        </td>

                        {/* Status */}
                        <td className="py-3 px-3 align-top">
                          {renderStatusBadge(job)}
                        </td>

                        {/* Actions */}
                        <td
                          className="py-3 px-3 align-top text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              onClick={() => setSelectedJobForDetails(job)}
                              className="p-1.5 rounded-lg bg-gray-100 hover:bg-[#F96176] hover:text-white text-gray-600 transition"
                              title="View Full Details"
                            >
                              <Eye size={14} />
                            </button>

                            {/* Quick action button depending on tab */}
                            {activeTab === "upcoming" && !isMember && job.status === JOB_STATUS.OPEN && (
                              <button
                                onClick={() => setOfferModalJob(job)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#F96176] hover:bg-[#e0485d] text-white text-xs font-semibold transition shadow-xs flex items-center gap-1 cursor-pointer"
                              >
                                <Send size={12} />
                                <span>Offer</span>
                              </button>
                            )}

                            {(activeTab === "ongoing" || activeTab === "upcoming") &&
                              job.status !== JOB_STATUS.OPEN &&
                              renderRowActions(job)}

                            {activeTab === "completed" && !job.mReviewSubmitted && (
                              <button
                                onClick={() => setRateModalJob(job)}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold transition border border-amber-200 flex items-center gap-1"
                              >
                                <Star size={12} />
                                <span>Review</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* PROPER PAGINATION CONTROLS */}
        {totalItems > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-gray-100 text-xs">
            <span className="text-gray-500 font-medium">
              Showing <strong className="text-gray-900">{startIndex + 1}</strong> to{" "}
              <strong className="text-gray-900">{endIndex}</strong> of{" "}
              <strong className="text-gray-900">{totalItems}</strong> jobs
            </span>

            <div className="flex items-center gap-1.5">
              {/* Prev Button */}
              <button
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="p-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
                title="Previous Page"
              >
                <ChevronLeft size={15} />
              </button>

              {/* Numbered Page Buttons */}
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                // Show pages around current
                if (
                  pageNum === 1 ||
                  pageNum === totalPages ||
                  (pageNum >= currentPage - 1 && pageNum <= currentPage + 1)
                ) {
                  return (
                    <button
                      key={pageNum}
                      onClick={() => setCurrentPage(pageNum)}
                      className={`min-w-[32px] h-8 px-2 rounded-xl text-xs font-semibold transition ${
                        currentPage === pageNum
                          ? "bg-[#F96176] text-white shadow-xs"
                          : "border border-gray-200 text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                }
                if (pageNum === currentPage - 2 || pageNum === currentPage + 2) {
                  return (
                    <span key={pageNum} className="text-gray-400 px-1">
                      ...
                    </span>
                  );
                }
                return null;
              })}

              {/* Next Button */}
              <button
                onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="p-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition"
                title="Next Page"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* JOB DETAILS MODAL */}
      {selectedJobForDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl border border-gray-100 flex flex-col gap-6">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-gray-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#F96176] uppercase">
                    Job {formatJobId(selectedJobForDetails)}
                  </span>
                  {renderStatusBadge(selectedJobForDetails)}
                </div>
                <h3 className="text-xl font-bold text-gray-900 mt-1">
                  {selectedJobForDetails.selectedService}
                </h3>
                <span className="text-xs text-gray-400">
                  Created {formatDate(selectedJobForDetails.orderDate)}
                </span>
              </div>
              <button
                onClick={() => setSelectedJobForDetails(null)}
                className="p-1.5 rounded-full hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* Customer Card */}
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-2">
                <span className="font-semibold text-gray-500 uppercase text-[10px]">
                  Customer & Fleet
                </span>
                <div className="font-bold text-gray-900 text-sm">
                  {selectedJobForDetails.userName}
                </div>
                {selectedJobForDetails.companyName && (
                  <div className="text-gray-600">
                    Company: <strong className="text-gray-800">{selectedJobForDetails.companyName}</strong>
                  </div>
                )}
                {selectedJobForDetails.userPhoneNumber && (
                  <a
                    href={`tel:${selectedJobForDetails.userPhoneNumber}`}
                    className="inline-flex items-center gap-1.5 text-[#58BB87] font-semibold hover:underline mt-1"
                  >
                    <Phone size={12} />
                    <span>{selectedJobForDetails.userPhoneNumber}</span>
                  </a>
                )}
              </div>

              {/* Vehicle Card */}
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-2">
                <span className="font-semibold text-gray-500 uppercase text-[10px]">
                  Vehicle Information
                </span>
                <div className="font-bold text-gray-900 text-sm">
                  {selectedJobForDetails.vehicleNumber || "No plate provided"}
                </div>
                <div className="text-gray-600">
                  Model: <strong className="text-gray-800">{selectedJobForDetails.vehicleModel || "Standard Commercial"}</strong>
                </div>
              </div>

              {/* Location Card */}
              <div className="sm:col-span-2 p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-gray-500 uppercase text-[10px]">
                    Breakdown / Service Location
                  </span>
                  {selectedJobForDetails.userLat && selectedJobForDetails.userLong && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${selectedJobForDetails.userLat},${selectedJobForDetails.userLong}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#F96176] font-semibold hover:underline"
                    >
                      <span>Open in Maps</span>
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
                <p className="font-medium text-gray-800">
                  {selectedJobForDetails.userDeliveryAddress || "N/A"}
                </p>
                {typeof selectedJobForDetails.calculatedDistance === "number" && (
                  <span className="text-[#F96176] font-semibold block text-[11px]">
                    Distance from your current depot: ~{selectedJobForDetails.calculatedDistance} km
                  </span>
                )}
              </div>

              {/* Problem Description */}
              {selectedJobForDetails.description && (
                <div className="sm:col-span-2 p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-1">
                  <span className="font-semibold text-gray-500 uppercase text-[10px]">
                    Problem Notes / Driver Issue
                  </span>
                  <p className="text-gray-800 leading-relaxed font-normal">
                    {selectedJobForDetails.description}
                  </p>
                </div>
              )}

              {/* Uploaded Damage Photos */}
              {selectedJobForDetails.images && selectedJobForDetails.images.length > 0 && (
                <div className="sm:col-span-2 p-4 rounded-2xl bg-gray-50 border border-gray-100 space-y-2">
                  <span className="font-semibold text-gray-500 uppercase text-[10px]">
                    Customer Attached Photos ({selectedJobForDetails.images.length})
                  </span>
                  <div className="flex gap-2 overflow-x-auto py-1">
                    {selectedJobForDetails.images.map((img, idx) => (
                      <a
                        key={idx}
                        href={img}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-20 w-20 rounded-xl overflow-hidden border border-gray-200 shrink-0 block"
                      >
                        <img src={img} alt="Vehicle issue" className="h-full w-full object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Offer Details if already submitted */}
              {selectedJobForDetails.mechanicsOffer && (
                <div className="sm:col-span-2 p-4 rounded-2xl bg-rose-50/50 border border-rose-100 space-y-2">
                  <span className="font-semibold text-[#F96176] uppercase text-[10px]">
                    Mechanic Offer History
                  </span>
                  {selectedJobForDetails.mechanicsOffer.map((offer, idx) => (
                    <div key={idx} className="flex justify-between items-center text-xs">
                      <span className="font-medium text-gray-700">
                        {offer.mName} ({offer.mNumber || "Mechanic"})
                      </span>
                      <span className="font-bold text-[#F96176]">
                        {offer.fixPrice
                          ? `$${offer.fixPrice} Flat Rate`
                          : `$${offer.arrivalCharges} Arrival + $${offer.perHourCharges}/hr`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Assigned Team Member + Live Location & Navigation */}
              {selectedDetailAssignedMemberId && (() => {
                const memName =
                  assignedMemberLive?.name ||
                  selectedJobForDetails.assignedMemberName ||
                  selectedDetailAcceptedOffer?.assignedMemberName ||
                  "Assigned Team Member";
                const memPhone =
                  assignedMemberLive?.phone ||
                  selectedJobForDetails.assignedMemberPhone ||
                  "";
                const memActive = assignedMemberLive ? assignedMemberLive.active : true;
                const liveLat = Number(
                  (assignedMemberLive && Math.abs(assignedMemberLive.lat) > 0.001
                    ? assignedMemberLive.lat
                    : selectedJobForDetails.memberLiveLocation?.latitude) ?? 0
                );
                const liveLng = Number(
                  (assignedMemberLive && Math.abs(assignedMemberLive.lng) > 0.001
                    ? assignedMemberLive.lng
                    : selectedJobForDetails.memberLiveLocation?.longitude) ?? 0
                );
                const hasLiveCoords =
                  Math.abs(liveLat) > 0.001 && Math.abs(liveLng) > 0.001;
                const cityLabel = [
                  assignedMemberLive?.city,
                  assignedMemberLive?.state,
                ]
                  .filter(Boolean)
                  .join(", ");
                const memNavUrl = hasLiveCoords
                  ? `https://www.google.com/maps/dir/?api=1&destination=${liveLat},${liveLng}`
                  : assignedMemberLive?.address || cityLabel
                  ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      assignedMemberLive?.address || cityLabel
                    )}`
                  : "";

                return (
                  <div className="sm:col-span-2 p-4 rounded-2xl bg-sky-50/60 border border-sky-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <UserCheck size={15} className="text-[#58BB87]" />
                        <span className="font-semibold text-gray-500 uppercase text-[10px]">
                          Assigned Team Member
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          memActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-gray-200 text-gray-600"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            memActive ? "bg-emerald-500 animate-pulse" : "bg-gray-400"
                          }`}
                        />
                        {memActive ? "Active On-Duty" : "Inactive / Duty Off"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <div className="font-bold text-gray-900 text-sm">
                          {memName}
                        </div>
                        {memPhone && (
                          <a
                            href={`tel:${memPhone}`}
                            className="inline-flex items-center gap-1 text-[#58BB87] font-semibold hover:underline mt-0.5"
                          >
                            <Phone size={11} />
                            <span>{memPhone}</span>
                          </a>
                        )}
                      </div>

                      {memActive && memNavUrl && (
                        <div className="flex items-center gap-2">
                          <a
                            href={memNavUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition shadow-xs"
                          >
                            <Navigation size={12} />
                            <span>Navigate</span>
                          </a>
                          {hasLiveCoords && (
                            <button
                              type="button"
                              onClick={() => {
                                const j = selectedJobForDetails;
                                setSelectedJobForDetails(null);
                                setTrackModalJob(j);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-bold transition cursor-pointer"
                            >
                              <Radio size={12} />
                              <span>Live Map</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {memActive && (
                      <div className="p-2.5 rounded-xl bg-white/80 border border-sky-100 flex items-start gap-2 text-[11px]">
                        <MapPin size={13} className="text-sky-600 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <span className="font-semibold text-gray-700 block">
                            Team Member Live Location
                          </span>
                          {hasLiveCoords ? (
                            <span className="text-gray-600 font-mono">
                              {liveLat.toFixed(5)}, {liveLng.toFixed(5)}
                              {assignedMemberLive?.address
                                ? ` · ${assignedMemberLive.address}`
                                : cityLabel
                                ? ` · ${cityLabel}`
                                : ""}
                            </span>
                          ) : (
                            <span className="text-gray-500">
                              {assignedMemberLive?.address || cityLabel || "Waiting for live GPS coordinates..."}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Completed Job Financial Breakdown: Platform Charges & Total Earning */}
              {(selectedJobForDetails.status === JOB_STATUS.COMPLETED || detailSettlement) &&
                !isMember && (() => {
                  const fmtMoney = (n: number) =>
                    new Intl.NumberFormat("en-US", {
                      style: "currency",
                      currency: detailSettlement?.currency || "USD",
                    }).format(n || 0);

                  const fallbackWorkOrder = Number(
                    selectedJobForDetails.chargeBreakdown?.totalJobAmount ??
                      selectedJobForDetails.finalDiagnosedAmount ??
                      (selectedDetailAcceptedOffer?.fixPrice ||
                        (Number(selectedDetailAcceptedOffer?.arrivalCharges || 0) +
                          Number(selectedJobForDetails.chargeBreakdown?.perHourTotal || 0)))
                  );
                  const totalJobVal = detailSettlement
                    ? Number(detailSettlement.workOrderAmount || 0)
                    : fallbackWorkOrder;
                  const platformCharges = detailSettlement
                    ? Number(detailSettlement.mechanicCommission || 0)
                    : 0;
                  const totalEarning = detailSettlement
                    ? Number(detailSettlement.mechanicNetEarning ?? totalJobVal - platformCharges)
                    : totalJobVal - platformCharges;

                  const upfrontAmt = Number(
                    detailSettlement?.upfrontAmount ??
                      selectedJobForDetails.upfrontPaidAmount ??
                      selectedJobForDetails.chargeBreakdown?.upfrontAmount ??
                      0
                  );
                  const upfrontComm = Number(detailSettlement?.upfrontCommission ?? 0);
                  const finalAmt = Number(
                    detailSettlement?.finalAmount ??
                      selectedJobForDetails.finalPaidAmount ??
                      selectedJobForDetails.chargeBreakdown?.finalAmount ??
                      0
                  );
                  const finalComm = Number(detailSettlement?.finalCommission ?? 0);
                  const isFinalCod =
                    (detailSettlement?.finalPayMode || selectedJobForDetails.finalPayMode || "")
                      .toString()
                      .toLowerCase() === "cash" ||
                    (detailSettlement?.finalPayMode || selectedJobForDetails.finalPayMode || "")
                      .toString()
                      .toLowerCase() === "cod";

                  return (
                    <div className="sm:col-span-2 p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Wallet size={15} className="text-[#58BB87]" />
                          <span className="font-semibold text-emerald-900 uppercase text-[10px] tracking-wider">
                            Earnings &amp; Platform Charges Summary
                          </span>
                        </div>
                        {detailSettlement && (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[10px] font-bold uppercase text-emerald-700">
                            {detailSettlement.payMode} · {detailSettlement.status}
                          </span>
                        )}
                      </div>

                      {loadingSettlement ? (
                        <div className="text-xs text-gray-500 flex items-center gap-2">
                          <RefreshCw size={12} className="animate-spin text-[#58BB87]" />
                          <span>Loading settlement details...</span>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div className="p-3 rounded-xl bg-white border border-gray-200">
                              <span className="text-[10px] font-semibold uppercase text-gray-400 block">
                                Total Job Amount
                              </span>
                              <span className="text-base font-extrabold text-gray-900">
                                {fmtMoney(totalJobVal)}
                              </span>
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-rose-200">
                              <span className="text-[10px] font-semibold uppercase text-rose-500 block">
                                Platform Charges
                              </span>
                              <span className="text-base font-extrabold text-[#F96176]">
                                {detailSettlement ? `-${fmtMoney(platformCharges)}` : fmtMoney(0)}
                              </span>
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-emerald-300">
                              <span className="text-[10px] font-semibold uppercase text-emerald-700 block">
                                Total Earning (Net)
                              </span>
                              <span className="text-base font-black text-[#58BB87]">
                                {fmtMoney(totalEarning)}
                              </span>
                            </div>
                          </div>

                          {(upfrontAmt > 0 || finalAmt > 0) && (
                            <div className="text-[11px] text-gray-600 bg-white/80 rounded-xl px-3 py-2 border border-emerald-100 flex flex-wrap items-center justify-between gap-2">
                              {upfrontAmt > 0 && (
                                <span>
                                  Upfront: <strong>{fmtMoney(upfrontAmt)}</strong>
                                  {upfrontComm > 0 ? ` (Platform Fee: ${fmtMoney(upfrontComm)})` : ""}
                                </span>
                              )}
                              {finalAmt > 0 && (
                                <span>
                                  Labour: <strong>{fmtMoney(finalAmt)}</strong>{" "}
                                  {isFinalCod
                                    ? "(Cash/COD · $0 Fee)"
                                    : finalComm > 0
                                    ? `(Platform Fee: ${fmtMoney(finalComm)})`
                                    : ""}
                                </span>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })()}

              {/* Cancellation Reason if cancelled */}
              {selectedJobForDetails.status === -1 && (
                <div className="sm:col-span-2 p-4 rounded-2xl bg-red-50 border border-red-100 space-y-1">
                  <span className="font-semibold text-red-700 uppercase text-[10px]">
                    Cancellation Details
                  </span>
                  <p className="text-red-900 font-medium">
                    Reason: {selectedJobForDetails.cancelReason || "Cancelled by user/driver"}
                  </p>
                </div>
              )}

              {/* Rating & Review if completed */}
              {selectedJobForDetails.mReviewSubmitted && (
                <div className="sm:col-span-2 p-4 rounded-2xl bg-emerald-50 border border-emerald-100 space-y-1">
                  <div className="flex items-center gap-1 text-amber-500 font-bold">
                    <Star size={14} className="fill-amber-400" />
                    <span>{selectedJobForDetails.mRating || 5}.0 Rating</span>
                  </div>
                  {selectedJobForDetails.mReview && (
                    <p className="text-emerald-900 font-medium">
                      "{selectedJobForDetails.mReview}"
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Modal Bottom Actions */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                onClick={() => setSelectedJobForDetails(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-100 text-xs font-semibold transition"
              >
                Close
              </button>

              {/* Action buttons inside details modal */}
              {selectedJobForDetails.status === JOB_STATUS.OPEN &&
                !isMember &&
                !selectedJobForDetails.mechanicsOffer?.some((o) => o.mId === currentUId) && (
                <button
                  onClick={() => {
                    const j = selectedJobForDetails;
                    setSelectedJobForDetails(null);
                    setOfferModalJob(j);
                  }}
                  className="px-5 py-2 rounded-xl bg-[#F96176] hover:bg-[#e0485d] text-white text-xs font-semibold transition shadow-xs flex items-center gap-1.5"
                >
                  <Send size={13} />
                  <span>Submit Offer Quote</span>
                </button>
              )}

              {isOwner &&
                !selectedJobForDetails.upfrontPaidAmount &&
                [JOB_STATUS.OPEN, JOB_STATUS.ACCEPTED].includes(
                  selectedJobForDetails.status as 0 | 2
                ) &&
                getJobRelation(selectedJobForDetails, currentUId).relation !== null &&
                getJobRelation(selectedJobForDetails, currentUId).offer?.status !== JOB_STATUS.CANCELLED && (
                <button
                  onClick={() => {
                    const j = selectedJobForDetails;
                    setSelectedJobForDetails(null);
                    setCancelModalJob(j);
                  }}
                  className="px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold transition"
                >
                  {selectedJobForDetails.status === JOB_STATUS.OPEN ? "Withdraw Quote" : "Cancel Work Order"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Offer Modal */}
      {offerModalJob && (
        <JobOfferModal
          job={offerModalJob}
          isOpen={Boolean(offerModalJob)}
          onClose={() => setOfferModalJob(null)}
          onSubmit={submitOffer}
          ownerId={currentUId}
          isOwner={isOwner}
        />
      )}

      {/* Cancel Reason Modal */}
      <CancelReasonModal
        isOpen={Boolean(cancelModalJob)}
        orderId={cancelModalJob?.orderId || ""}
        reasons={cancelReasons}
        onClose={() => setCancelModalJob(null)}
        onConfirm={(reason) =>
          cancelJob({
            jobId: cancelModalJob?.id || "",
            userId: cancelModalJob?.userId || "",
            reason,
          })
        }
      />

      {/* Driver Rating Modal */}
      <DriverRatingModal
        isOpen={Boolean(rateModalJob)}
        jobId={rateModalJob?.id || ""}
        userId={rateModalJob?.userId || ""}
        orderId={rateModalJob?.orderId || ""}
        existingRating={rateModalJob?.mRating}
        existingReview={rateModalJob?.mReview}
        onClose={() => setRateModalJob(null)}
        onSubmit={submitRating}
      />

      {/* Complete Job & Request Customer Sign-Off */}
      <CompleteJobSignOffModal
        job={completeModalJob}
        offer={completeModalJob ? getAcceptedOffer(completeModalJob) : undefined}
        currentUId={currentUId}
        isOpen={Boolean(completeModalJob)}
        onClose={() => setCompleteModalJob(null)}
        onSubmit={async (params) => {
          if (!completeModalJob) return;
          await submitCompletionForSignOff(completeModalJob.id, params);
        }}
      />

      {/* Track Member Live Location */}
      <TrackMemberModal
        job={trackModalJob}
        isOpen={Boolean(trackModalJob)}
        onClose={() => setTrackModalJob(null)}
      />

      {/* Reassign Technician (workshop owner) */}
      <ReassignMemberModal
        job={reassignModalJob}
        isOpen={Boolean(reassignModalJob)}
        onClose={() => setReassignModalJob(null)}
        ownerId={currentUId}
        onReassign={reassignJobMember}
      />

      {/* Emergency Handover Modal */}
      {handoverModalJob && (
        <EmergencyHandoverModal
          job={handoverModalJob}
          isOpen={Boolean(handoverModalJob)}
          onClose={() => setHandoverModalJob(null)}
          onSubmit={async (jobId: string, reason: string) => {
            await requestEmergencyHandover(jobId, reason);
            setHandoverModalJob(null);
          }}
        />
      )}
    </div>
  );
}
