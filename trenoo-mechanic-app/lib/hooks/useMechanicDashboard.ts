"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  collection,
  doc,
  onSnapshot,
  updateDoc,
  setDoc,
  getDoc,
  arrayUnion,
  query,
  orderBy,
  Timestamp,
  deleteField,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContexts";
import {
  FirestoreJob,
  MechanicOffer,
  SubmitOfferParams,
  CancelJobParams,
  SubmitRatingParams,
} from "@/types/job";
import toast from "react-hot-toast";
import { roundMoney } from "@/lib/commission";
import {
  JOB_STATUS,
  JobRelation,
  canMarkRepairFinished,
  canStartJob,
  getAcceptedOffer,
  getExecutingTechnicianId,
  getJobRelation,
  isTeamMemberProfile,
} from "@/lib/jobWorkflow";

/** Statuses in which an accepted job is active for owner vs assigned team member. */
const ACTIVE_EXECUTION_STATUSES: number[] = [
  JOB_STATUS.ACCEPTED,
  JOB_STATUS.ARRIVAL_PAID,
  JOB_STATUS.ONGOING,
];
const MEMBER_EXECUTION_STATUSES: number[] = [
  JOB_STATUS.ARRIVAL_PAID,
  JOB_STATUS.ONGOING,
];

/** Normalise Firestore Timestamp / Date / string / {seconds} into epoch ms (0 if unknown). */
export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") {
    const ms = new Date(value).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value === "object") {
    const v = value as { toMillis?: () => number; seconds?: number };
    if (typeof v.toMillis === "function") return v.toMillis();
    if (typeof v.seconds === "number") return v.seconds * 1000;
  }
  return 0;
}

/**
 * Recursively removes all `undefined` values from an object or array.
 * Firestore throws an error if `undefined` is passed in any field, nested map, or array element.
 */
export function sanitizeFirestoreData<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }
  // Preserve Date, Firestore Timestamp, or FieldValue instances
  if (
    typeof data === "object" &&
    data !== null &&
    (data instanceof Date ||
      data instanceof Timestamp ||
      ("isEqual" in data && typeof (data as any).isEqual === "function") ||
      ("_methodName" in data && typeof (data as any)._methodName === "string"))
  ) {
    return data;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => sanitizeFirestoreData(item)) as unknown as T;
  }
  if (typeof data === "object") {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(data as Record<string, any>)) {
      if (value !== undefined) {
        cleaned[key] = sanitizeFirestoreData(value);
      }
    }
    return cleaned as T;
  }
  return data;
}

/**
 * Exact Haversine formula matching Flutter rabbit_shop_app/lib/services/calculate_distance.dart
 * Radius of Earth = 6371 km
 */
export function calculateDistance(
  userLat: number,
  userLng: number,
  mecLat: number,
  mecLng: number
): number {
  if (!userLat || !userLng || !mecLat || !mecLng) return 1;
  const earthRadius = 6371; // Radius of Earth in km matching Flutter
  const lat1 = (userLat * Math.PI) / 180;
  const lon1 = (userLng * Math.PI) / 180;
  const lat2 = (mecLat * Math.PI) / 180;
  const lon2 = (mecLng * Math.PI) / 180;

  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = earthRadius * c;

  return distance < 1 ? 1 : Math.round(distance);
}

export function useMechanicDashboard() {
  const authContext = useAuth();
  const user = authContext?.user;
  const mechanicProfile = authContext?.mechanicProfile;
  const currentUId = user?.uid || "";

  // State
  const [isOnline, setIsOnline] = useState<boolean>(false);
  const [currentAddress, setCurrentAddress] = useState<string>("");
  const [currentLat, setCurrentLat] = useState<number>(0);
  const [currentLng, setCurrentLng] = useState<number>(0);
  const [isUpdatingLocation, setIsUpdatingLocation] = useState<boolean>(false);

  // Active Plan Check (Owner must have isSubscriptionPurchase, Member can inherit)
  const isMember = isTeamMemberProfile(mechanicProfile);
  const isOwner = !isMember;

  const hasActivePlan = Boolean(
    mechanicProfile?.isSubscriptionPurchase === true ||
    (isMember && mechanicProfile?.inheritedSubscriptionOwnerId)
  );

  // Sorting & Nearby Filtering state (matching Flutter DashboardController)
  const [selectedSortOption, setSelectedSortOption] = useState<
    "Near by" | "Rating" | "Newest"
  >("Near by");
  const [filterOnlyNearby, setFilterOnlyNearby] = useState<boolean>(true);

  const [allJobs, setAllJobs] = useState<FirestoreJob[]>([]);
  const [isLoadingJobs, setIsLoadingJobs] = useState<boolean>(true);
  const [cancelReasons, setCancelReasons] = useState<string[]>([]);

  // Real-time 1-second ticker to invalidate & auto-hide jobs after 5 minutes (300s) matching Flutter
  const [currentTime, setCurrentTime] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Synchronize mechanic online status & saved location from Firestore profile
  useEffect(() => {
    if (mechanicProfile) {
      if (typeof mechanicProfile.active === "boolean") {
        setIsOnline(mechanicProfile.active);
        // Only show address if currently online
        if (mechanicProfile.active && mechanicProfile.address) {
          setCurrentAddress(mechanicProfile.address);
        } else if (!mechanicProfile.active) {
          setCurrentAddress("");
        }
      }
      if (
        mechanicProfile.location?.latitude &&
        mechanicProfile.location?.longitude
      ) {
        setCurrentLat(mechanicProfile.location.latitude);
        setCurrentLng(mechanicProfile.location.longitude);
      }
    }
  }, [mechanicProfile]);

  // Request browser geolocation ONLY when explicitly triggered or on active switch toggle ON
  const refreshLocation = useCallback(async () => {
    if (typeof window === "undefined" || !navigator.geolocation) return;
    setIsUpdatingLocation(true);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCurrentLat(lat);
        setCurrentLng(lng);

        // Reverse geocoding via OpenStreetMap Nominatim for human readable street/city
        let resolvedAddress = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
          );
          if (res.ok) {
            const data = await res.json();
            if (data?.display_name) {
              resolvedAddress = data.display_name;
            }
          }
        } catch {
          // fallback to lat/lng
        }

        setCurrentAddress(resolvedAddress);

        // Persist to Firestore if mechanic is logged in
        if (currentUId) {
          try {
            await updateDoc(doc(db, "Mechanics", currentUId), {
              address: resolvedAddress,
              location: {
                latitude: lat,
                longitude: lng,
              },
            });
            toast.success("Location synchronized with GPS coordinates");
          } catch (e) {
            console.warn("Could not save location to Firestore:", e);
          }
        }
        setIsUpdatingLocation(false);
      },
      (err) => {
        console.warn("Geolocation warning:", err.message);
        toast.error("Could not obtain GPS location: " + err.message);
        setIsUpdatingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, [currentUId]);

  // Fetch cancel reasons from metadata
  useEffect(() => {
    async function loadCancelReasons() {
      try {
        const docSnap = await getDoc(
          doc(db, "metadata", "mechanicJobCancelReasons")
        );
        if (docSnap.exists() && docSnap.data()?.list) {
          setCancelReasons(docSnap.data().list);
        } else {
          setCancelReasons([
            "Driver Late",
            "Mis-Communication",
            "Language Problem",
            "Customer Vehicle Moved",
            "Parts Unavailable",
            "Other",
          ]);
        }
      } catch {
        setCancelReasons([
          "Driver Late",
          "Mis-Communication",
          "Language Problem",
          "Customer Vehicle Moved",
          "Parts Unavailable",
          "Other",
        ]);
      }
    }
    loadCancelReasons();
  }, []);

  // Real-time listener for Firestore `jobs`
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoadingJobs(true);
    const jobsCol = collection(db, "jobs");
    const q = query(jobsCol, orderBy("orderDate", "desc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const jobsList: FirestoreJob[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          jobsList.push({
            id: docSnap.id,
            orderId: data.orderId || docSnap.id,
            userId: data.userId || "",
            userName: data.userName || "Customer",
            userPhoneNumber: data.userPhoneNumber || "",
            userPhoto: data.userPhoto || "",
            userDeliveryAddress:
              data.userDeliveryAddress || data.address || "N/A",
            selectedService:
              data.selectedService || "General Roadside Assistance",
            companyName: data.companyName || "",
            vehicleNumber: data.vehicleNumber || "",
            vehicleModel: data.vehicleModel || "",
            userLat: typeof data.userLat === "number" ? data.userLat : 0,
            userLong: typeof data.userLong === "number" ? data.userLong : 0,
            status: typeof data.status === "number" ? data.status : 0,
            orderDate: data.orderDate || data.date || Timestamp.now(),
            date: data.date,
            nearByDistance:
              typeof data.nearByDistance === "number"
                ? data.nearByDistance
                : 50,
            isImageSelected: Boolean(data.isImageSelected),
            images: data.images || [],
            fixPriceEnabled: Boolean(data.fixPriceEnabled),
            fixPrice: data.fixPrice ?? 0,
            myCompany: data.myCompany || "",
            payMode: data.payMode || "",
            cancelReason: data.cancelReason || "",
            cancelBy: data.cancelBy || "",
            description: data.description || "",
            mechanicsOffer: data.mechanicsOffer || [],
            mRating: data.mRating,
            mReview: data.mReview,
            mReviewSubmitted: data.mReviewSubmitted,
            // Team dispatch & workflow state
            assignedMemberId: data.assignedMemberId,
            assignedMemberName: data.assignedMemberName,
            assignedMemberPhone: data.assignedMemberPhone,
            assignedMemberCity: data.assignedMemberCity,
            assignedByOwnerId: data.assignedByOwnerId,
            assignmentHistory: data.assignmentHistory,
            memberLiveLocation: data.memberLiveLocation,
            memberArrivedAtSite: data.memberArrivedAtSite,
            ownerId: data.ownerId,
            mechanicId: data.mechanicId,
            estimatedRepairMinutes: data.estimatedRepairMinutes,
            activeJobStartedAt: data.activeJobStartedAt,
            jobStartedAt: data.jobStartedAt,
            handoverRequested: data.handoverRequested,
            handoverReason: data.handoverReason,
            handoverRequestedAt: data.handoverRequestedAt,
            reassignedFromMemberId: data.reassignedFromMemberId,
            finalDiagnosedAmount: data.finalDiagnosedAmount,
            inspectionNotes: data.inspectionNotes,
            inspectionCompletedAt: data.inspectionCompletedAt,
            repairCompletedByTechnician: data.repairCompletedByTechnician,
            repairFinishedAt: data.repairFinishedAt,
            mechanicCompletedAt: data.mechanicCompletedAt,
            mechanicCompleteTime: data.mechanicCompleteTime,
            jobDurationMinutes: data.jobDurationMinutes,
            hoursWorked: data.hoursWorked,
            chargeBreakdown: data.chargeBreakdown,
            customerSignOff: data.customerSignOff,
            customerSignOffAt: data.customerSignOffAt,
            customerSignOffRejected: data.customerSignOffRejected,
            customerSignOffNote: data.customerSignOffNote,
            isPaid: data.isPaid,
            paidAmount: data.paidAmount,
            upfrontPaidAmount: data.upfrontPaidAmount,
            upfrontPayMode: data.upfrontPayMode,
            finalPayMode: data.finalPayMode,
            finalPaidAmount: data.finalPaidAmount,
            finalPaymentPaid: data.finalPaymentPaid,
            paidAt: data.paidAt,
            assignmentStatus: data.assignmentStatus,
            memberAcceptedAt: data.memberAcceptedAt,
            memberDeclinedAt: data.memberDeclinedAt,
            arrivedAtLocation: data.arrivedAtLocation,
            arrivedAt: data.arrivedAt,
            mechanicCommission: data.mechanicCommission,
            mechanicCommissionRule: data.mechanicCommissionRule,
            mechanicNetEarning: data.mechanicNetEarning,
            customerServiceFee: data.customerServiceFee,
            customerServiceFeeRule: data.customerServiceFeeRule,
            totalAmountDue: data.totalAmountDue,
            settlementId: data.settlementId,
          });
        });
        setAllJobs(jobsList);
        setIsLoadingJobs(false);
      },
      (err) => {
        console.error("Firestore jobs listener error:", err);
        setIsLoadingJobs(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // Toggle active/inactive in Firestore
  const toggleActive = async (newVal: boolean) => {
    if (newVal) {
      // Must have an active plan to go online
      if (!hasActivePlan) {
        toast.error("Active membership required to go online. Please purchase a plan.");
        return;
      }

      setIsOnline(true);
      // Fetch GPS position & address on active toggle ON
      if (typeof window !== "undefined" && navigator.geolocation) {
        setIsUpdatingLocation(true);
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            setCurrentLat(lat);
            setCurrentLng(lng);

            let resolvedAddress = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
            try {
              const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
              );
              if (res.ok) {
                const data = await res.json();
                if (data?.display_name) {
                  resolvedAddress = data.display_name;
                }
              }
            } catch {
              // fallback
            }

            setCurrentAddress(resolvedAddress);

            if (currentUId) {
              try {
                await updateDoc(doc(db, "Mechanics", currentUId), {
                  active: true,
                  address: resolvedAddress,
                  location: {
                    latitude: lat,
                    longitude: lng,
                  },
                });
                toast.success("You are now ONLINE & accepting jobs");
              } catch (err: any) {
                console.error("Firestore active error:", err);
              }
            }
            setIsUpdatingLocation(false);
          },
          (err) => {
            console.warn("Geolocation warning on toggle online:", err.message);
            toast.error("Location permission required to go online: " + err.message);
            setIsUpdatingLocation(false);
            setIsOnline(false);
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
        );
        return;
      }
    } else {
      // Toggle OFF: clear current address & set active: false
      setIsOnline(false);
      setCurrentAddress("");
      if (!currentUId) return;
      try {
        await updateDoc(doc(db, "Mechanics", currentUId), {
          active: false,
        });
        toast.success("You are now OFFLINE");
      } catch (err: any) {
        toast.error(err.message || "Failed to update offline status");
        setIsOnline(true); // revert
      }
    }
  };

  // Mechanic's registered services
  const mechanicServices = useMemo(() => {
    return mechanicProfile?.selected_services || [];
  }, [mechanicProfile?.selected_services]);

  // Attach live distance from the mechanic's current GPS position
  const withDistance = useCallback(
    (job: FirestoreJob): FirestoreJob => ({
      ...job,
      calculatedDistance: calculateDistance(
        job.userLat || 0,
        job.userLong || 0,
        currentLat,
        currentLng
      ),
    }),
    [currentLat, currentLng]
  );

  // Upcoming Jobs
  //  - Team members: ONLY jobs dispatched to them (status 2-4). Never open requests,
  //    never pending quotes. Members do not bid.
  //  - Owners: open status-0 requests they have not quoted yet (Flutter dashboard rules).
  const upcomingJobs = useMemo(() => {
    if (!currentUId) return [];

    if (isMember) {
      return allJobs
        .filter(
          (job) =>
            MEMBER_EXECUTION_STATUSES.includes(job.status) &&
            getJobRelation(job, currentUId).relation === "executor"
        )
        .map(withDistance);
    }

    // Open roadside requests are only offered while online with registered services
    if (!isOnline || mechanicServices.length === 0) return [];

    const openJobs = allJobs
      .filter((job) => {
        if (job.status !== JOB_STATUS.OPEN) return false;

        // Already quoted (or withdrawn) by this workshop: never quote twice
        if (job.mechanicsOffer?.some((o) => o.mId === currentUId)) return false;

        // Service match (Flutter dashboard_screen.dart lines 278-286)
        if (!mechanicServices.includes(job.selectedService)) return false;

        // 5-minute auto-hide (Flutter dashboard_screen.dart lines 288-305)
        const jobTimeMs = toMillis(job.orderDate);
        if (jobTimeMs > 0 && Math.floor((currentTime - jobTimeMs) / 1000) >= 300) {
          return false;
        }

        // Nearby distance filtering (Flutter dashboard_screen.dart lines 369-371)
        if (filterOnlyNearby && currentLat !== 0 && currentLng !== 0) {
          const dist = calculateDistance(
            job.userLat || 0,
            job.userLong || 0,
            currentLat,
            currentLng
          );
          const maxAllowedDistance =
            typeof job.nearByDistance === "number" && job.nearByDistance > 0
              ? job.nearByDistance
              : 50;
          if (dist > maxAllowedDistance) return false;
        }

        return true;
      })
      .map(withDistance);

    // Sorting (Flutter dashboard_screen.dart lines 170-204)
    if (selectedSortOption === "Near by") {
      openJobs.sort(
        (a, b) => (a.calculatedDistance || 0) - (b.calculatedDistance || 0)
      );
    } else if (selectedSortOption === "Rating") {
      openJobs.sort((a, b) => (b.mRating || 4.5) - (a.mRating || 4.5));
    } else if (selectedSortOption === "Newest") {
      openJobs.sort((a, b) => toMillis(b.orderDate) - toMillis(a.orderDate));
    }

    return openJobs;
  }, [
    allJobs,
    isMember,
    isOnline,
    currentUId,
    mechanicServices,
    currentTime,
    currentLat,
    currentLng,
    filterOnlyNearby,
    selectedSortOption,
    withDistance,
  ]);

  // Ongoing Jobs
  //  - Executor (member or self-assigned owner) and supervising owner: status 2-4
  //  - Owner's pending quotes while the request is still open (offer status 1)
  //  - Losing bids disappear as soon as the customer accepts another offer
  const ongoingJobs = useMemo(() => {
    if (!currentUId) return [];

    return allJobs
      .filter((job) => {
        const { relation, offer } = getJobRelation(job, currentUId);
        if (relation === "executor" || relation === "supervisor") {
          const allowed = isMember
            ? MEMBER_EXECUTION_STATUSES
            : ACTIVE_EXECUTION_STATUSES;
          return allowed.includes(job.status);
        }
        if (relation === "bidder") {
          return (
            !isMember &&
            job.status === JOB_STATUS.OPEN &&
            offer?.status === JOB_STATUS.QUOTED
          );
        }
        return false;
      })
      .map(withDistance);
  }, [allJobs, currentUId, isMember, withDistance]);

  // Completed jobs: this mechanic executed or supervised the signed-off work order
  const completedJobs = useMemo(() => {
    if (!currentUId) return [];
    return allJobs.filter((job) => {
      if (job.status !== JOB_STATUS.COMPLETED) return false;
      const { relation } = getJobRelation(job, currentUId);
      return relation === "executor" || relation === "supervisor";
    });
  }, [allJobs, currentUId]);

  // Cancelled jobs: engaged work orders that were cancelled, or this workshop's withdrawn quotes
  const cancelledJobs = useMemo(() => {
    if (!currentUId) return [];
    return allJobs.filter((job) => {
      const { relation, offer } = getJobRelation(job, currentUId);
      if (relation === "executor" || relation === "supervisor") {
        return job.status === JOB_STATUS.CANCELLED;
      }
      if (relation === "bidder") {
        return (
          job.status === JOB_STATUS.CANCELLED ||
          offer?.status === JOB_STATUS.CANCELLED
        );
      }
      return false;
    });
  }, [allJobs, currentUId]);

  // History tab: completed + cancelled, newest first (allJobs is ordered by orderDate desc)
  const historyJobs = useMemo(() => {
    const ids = new Set([...completedJobs, ...cancelledJobs].map((j) => j.id));
    return allJobs.filter((j) => ids.has(j.id));
  }, [allJobs, completedJobs, cancelledJobs]);

  // Counters matching Flutter DashboardController (dashboard_controller.dart lines 92-97)
  const totalCompletedJobsCount = useMemo(() => {
    return completedJobs.length;
  }, [completedJobs]);

  const ongoingJobsCount = useMemo(() => {
    return ongoingJobs.length;
  }, [ongoingJobs]);

  // Total count of all new jobs in system vs nearby (within 5-minute active window)
  const totalNewJobsCount = useMemo(() => {
    if (isMember) return 0;
    return allJobs.filter((j) => {
      if (j.status !== JOB_STATUS.OPEN) return false;
      const jobTimeMs = toMillis(j.orderDate);
      return !(jobTimeMs > 0 && Math.floor((currentTime - jobTimeMs) / 1000) >= 300);
    }).length;
  }, [allJobs, currentTime, isMember]);

  // ─── Firestore helpers ──────────────────────────────────────────────────────

  // Jobs may be stored under "#id" or the bare id; resolve whichever exists.
  const loadJob = async (jobId: string) => {
    const rawId = jobId.replace(/^#/, "");
    for (const candidate of [jobId, `#${rawId}`, rawId]) {
      const snap = await getDoc(doc(db, "jobs", candidate));
      if (snap.exists()) {
        const data = snap.data();
        const job = {
          ...data,
          id: snap.id,
          status: typeof data.status === "number" ? data.status : 0,
          mechanicsOffer: (data.mechanicsOffer || []) as MechanicOffer[],
        } as FirestoreJob & { mechanicsOffer: MechanicOffer[] };
        return { job, data };
      }
    }
    throw new Error("Job not found. It may have been removed by the customer.");
  };

  // Reliably sync updates across the jobs doc and every related user history doc
  const syncJobAndHistories = async (
    jobId: string,
    userId: string,
    jobData: Record<string, unknown> | null | undefined,
    updates: Record<string, unknown>
  ) => {
    const rawId = jobId.replace(/^#/, "");
    const hashId = `#${rawId}`;
    const cleanUpdates = sanitizeFirestoreData(updates);

    let jobDocUpdated = false;
    for (const jId of [jobId, rawId, hashId]) {
      try {
        const jRef = doc(db, "jobs", jId);
        const jSnap = await getDoc(jRef);
        if (jSnap.exists()) {
          await updateDoc(jRef, cleanUpdates);
          jobDocUpdated = true;
          break;
        }
      } catch (e) {
        console.warn(`jobs/${jId} update skipped:`, e);
      }
    }
    if (!jobDocUpdated) {
      throw new Error("Could not update the job. Please retry.");
    }

    // Customer-side history copies (driver, fleet owner, creator)
    const targetUids = new Set<string>();
    if (userId) targetUids.add(userId);
    for (const key of ["userId", "ownerId", "createdBy", "creatorId"] as const) {
      const uid = jobData?.[key];
      if (typeof uid === "string" && uid) targetUids.add(uid);
    }

    for (const targetUid of targetUids) {
      if (!targetUid) continue;
      for (const hId of [rawId, hashId]) {
        try {
          const hRef = doc(db, "Users", targetUid, "history", hId);
          const hSnap = await getDoc(hRef);
          if (hSnap.exists()) {
            await updateDoc(hRef, cleanUpdates);
          }
        } catch (e) {
          console.warn(`history ${targetUid}/${hId} update skipped:`, e);
        }
      }
    }
  };

  // Clear / set the technician's active-job pointer used by the 70% queueing rule
  const setTechnicianActiveJob = async (
    techUid: string,
    jobId: string | null,
    estimatedMinutes?: number
  ) => {
    if (!techUid) return;
    try {
      await updateDoc(doc(db, "Mechanics", techUid), {
        currentActiveJobId: jobId,
        activeJobStartedAt: jobId ? Timestamp.now() : null,
        activeJobEstimatedMinutes: jobId ? estimatedMinutes || 45 : null,
      });
    } catch (e) {
      console.warn("Could not update technician active job:", e);
    }
  };

  /**
   * Run a guarded field transition on the ACCEPTED offer only.
   * Re-reads the job first so stale UI can never move the state machine backwards.
   */
  const runFieldTransition = async (
    jobId: string,
    opts: {
      allowed: JobRelation[];
      guard: (job: FirestoreJob) => boolean;
      guardMessage: string;
      build: (
        job: FirestoreJob,
        now: Timestamp
      ) => { job: Record<string, any>; offer: Partial<MechanicOffer> };
    }
  ) => {
    const { job, data } = await loadJob(jobId);
    const { relation } = getJobRelation(job, currentUId);
    if (!opts.allowed.includes(relation)) {
      throw new Error("Only the technician assigned to this job can do that.");
    }
    if (!opts.guard(job)) {
      throw new Error(opts.guardMessage);
    }

    const now = Timestamp.now();
    const patch = opts.build(job, now);
    const accepted = getAcceptedOffer(job);
    const mechanicsOffer = job.mechanicsOffer.map((o) =>
      o === accepted ? { ...o, ...patch.offer } : o
    );

    await syncJobAndHistories(job.id, job.userId || data.userId, data, {
      ...patch.job,
      mechanicsOffer,
    });
    return { job, accepted, now };
  };

  const withToast = async <T,>(
    action: () => Promise<T>,
    success: string,
    failure: string
  ): Promise<T> => {
    try {
      const result = await action();
      toast.success(success);
      return result;
    } catch (err: unknown) {
      console.error(failure, err);
      toast.error(err instanceof Error && err.message ? err.message : failure);
      throw err;
    }
  };

  // ─── Phase 1: Workshop owner submits a quote (assignment unlocks after arrival payment) ─
  const submitOffer = async (params: SubmitOfferParams) => {
    if (!currentUId) {
      toast.error("Please sign in as a mechanic first");
      return;
    }
    if (isMember) {
      toast.error(
        "Team members cannot quote on jobs. Your workshop owner dispatches jobs to you."
      );
      return;
    }

    const {
      jobId,
      userId,
      arrivalCharges,
      perHourCharges,
      fixPrice,
      arrivalTime,
    } = params;

    const offerPayload: Record<string, any> = {
      mId: currentUId,
      mName:
        mechanicProfile?.workshopName ||
        mechanicProfile?.userName ||
        "Mechanic",
      mNumber: mechanicProfile?.cellPhone || mechanicProfile?.telephone || "",
      mDp: mechanicProfile?.profilePicture || mechanicProfile?.mDp || "",
      arrivalCharges: arrivalCharges || 0,
      perHourCharges: perHourCharges || mechanicProfile?.perHourCharge || 0,
      fixPrice: fixPrice || 0,
      time: String(arrivalTime || "15"),
      latitude: currentLat || 0,
      longitude: currentLng || 0,
      status: JOB_STATUS.QUOTED,
      rating: "4.8",
      reviewSubmitted: false,
      languages: mechanicProfile?.languages
        ? Object.entries(mechanicProfile.languages)
            .filter(([, v]) => v)
            .map(([k]) => k)
        : ["English"],
      mechanicAddress: currentAddress || "",
      offerAcceptedDate: Timestamp.now(),
      isAssignedByOwner: false,
    };

    const cleanOffer = sanitizeFirestoreData(offerPayload) as MechanicOffer;

    await withToast(
      async () => {
        const { job, data: jobData } = await loadJob(jobId);
        if (job.status !== JOB_STATUS.OPEN) {
          throw new Error("This request is no longer open for quotes.");
        }
        if (job.mechanicsOffer.some((o) => o.mId === currentUId)) {
          throw new Error("Your workshop has already quoted on this request.");
        }

        await updateDoc(doc(db, "jobs", job.id), {
          mechanicsOffer: arrayUnion(cleanOffer),
        });

        const targetUids = new Set<string>();
        if (userId) targetUids.add(userId);
        if (jobData?.userId) targetUids.add(jobData.userId);
        if (jobData?.ownerId) targetUids.add(jobData.ownerId);
        if (jobData?.createdBy) targetUids.add(jobData.createdBy);
        if (jobData?.creatorId) targetUids.add(jobData.creatorId);

        for (const targetUid of targetUids) {
          if (!targetUid) continue;
          const historyRef = doc(db, "Users", targetUid, "history", job.id);
          const historySnap = await getDoc(historyRef);
          if (historySnap.exists()) {
            await updateDoc(historyRef, {
              mechanicsOffer: arrayUnion(cleanOffer),
            });
          } else {
            await setDoc(
              historyRef,
              sanitizeFirestoreData({
                ...(jobData || {}),
                mechanicsOffer: [cleanOffer],
                orderId: job.id,
                status: JOB_STATUS.OPEN,
              })
            );
          }
        }
      },
      "Offer submitted to driver successfully!",
      "Failed to submit offer"
    );
  };

  // ─── Team Member: Mark On My Way + share live coordinates (without touching status) ─
  const markOnMyWay = async (jobId: string) =>
    withToast(
      async () => {
        const { job, data } = await loadJob(jobId);
        const { relation } = getJobRelation(job, currentUId);
        if (relation !== "executor") {
          throw new Error("Only the assigned technician can mark On My Way.");
        }

        const updates: Record<string, any> = {
          assignmentStatus: "en_route",
          assignmentUpdatedAt: Timestamp.now(),
        };

        // Best-effort live GPS coordinate capture for Track Member modal
        if (typeof navigator !== "undefined" && navigator.geolocation) {
          await new Promise<void>((resolve) => {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                const dKm =
                  job.userLat && job.userLong
                    ? calculateDistance(lat, lng, job.userLat, job.userLong)
                    : 0;
                updates.memberLiveLocation = {
                  latitude: lat,
                  longitude: lng,
                  speed: pos.coords.speed || 0,
                  heading: pos.coords.heading || 0,
                  distanceKm: Math.round(dKm * 100) / 100,
                  updatedAt: new Date().toISOString(),
                };
                if (currentUId) {
                  updateDoc(doc(db, "Mechanics", currentUId), {
                    location: { latitude: lat, longitude: lng },
                  }).catch(() => {});
                }
                resolve();
              },
              () => resolve(),
              { enableHighAccuracy: true, timeout: 4000, maximumAge: 10000 }
            );
          });
        }

        await syncJobAndHistories(job.id, job.userId || data.userId, data, updates);
      },
      "Marked as On My Way. Owner can now track your status.",
      "Failed to mark On My Way"
    );

  // ─── Phase 3 → 4: Start Job (upfront arrival payment confirmed → active work) ─
  const startJob = async (jobId: string) => {
    const { job, accepted } = await withToast(
      () =>
        runFieldTransition(jobId, {
          allowed: ["executor"],
          guard: canStartJob,
          guardMessage: "Job can only be started after the customer pays arrival charges.",
          build: (_job, now) => ({
            job: {
              status: JOB_STATUS.ONGOING,
              assignmentStatus: "working",
              memberArrivedAtSite: true,
              memberArrivedAt: now,
              arrivedAtLocation: true,
              arrivedAt: now,
              jobStartedAt: now,
              activeJobStartedAt: now,
              repairCompletedByTechnician: false,
              customerSignOff: false,
              customerSignOffRejected: false,
            },
            offer: {
              status: JOB_STATUS.ONGOING,
              assignmentStatus: "working",
            },
          }),
        }),
      "Job started! Timer is running.",
      "Failed to start job"
    );

    await setTechnicianActiveJob(getExecutingTechnicianId(accepted, job), job.id);
  };

  // ─── Phase 4: Submit Completion for Customer Sign-Off (status stays 4) ──────
  const submitCompletionForSignOff = async (
    jobId: string,
    params: {
      arrivalCharges: number;
      perHourCharges: number;
      hoursWorked: number;
      fixCharges: number;
      durationMinutes: number;
    }
  ) => {
    const perHourTotal = roundMoney(params.perHourCharges * params.hoursWorked);
    const totalJobAmount = roundMoney(
      params.arrivalCharges + perHourTotal + params.fixCharges
    );
    const nowIso = new Date().toISOString();
    const d = new Date();
    const dateStr = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}-${d.getFullYear()}`;

    const { job, accepted } = await withToast(
      () =>
        runFieldTransition(jobId, {
          allowed: ["executor"],
          guard: canMarkRepairFinished,
          guardMessage: "Job must be active (status 4) before requesting customer sign-off.",
          build: (_job, now) => ({
            job: {
              status: JOB_STATUS.ONGOING,
              assignmentStatus: "awaiting_signoff",
              repairCompletedByTechnician: true,
              customerSignOff: false,
              customerSignOffRejected: false,
              mechanicCompletedAt: now,
              mechanicCompleteDate: dateStr,
              mechanicCompleteTime: nowIso,
              repairFinishedAt: now,
              jobDurationMinutes: params.durationMinutes,
              hoursWorked: params.hoursWorked,
              finalDiagnosedAmount: totalJobAmount,
              chargeBreakdown: {
                arrivalCharges: roundMoney(params.arrivalCharges),
                perHourCharges: roundMoney(params.perHourCharges),
                hoursWorked: params.hoursWorked,
                perHourTotal,
                fixCharges: roundMoney(params.fixCharges),
                totalJobAmount,
              },
            },
            offer: {
              status: JOB_STATUS.ONGOING,
              assignmentStatus: "awaiting_signoff",
              repairCompletedByTechnician: true,
              repairFinishedAt: now,
              finalDiagnosedAmount: totalJobAmount,
            },
          }),
        }),
      "Sent for customer confirmation. Job closes once customer signs off.",
      "Failed to submit job completion"
    );

    await setTechnicianActiveJob(getExecutingTechnicianId(accepted, job), null);
  };

  // ─── Emergency handover (executing technician) ──────────────────────────────
  const requestEmergencyHandover = async (jobId: string, reason: string): Promise<void> => {
    await withToast(
      () =>
        runFieldTransition(jobId, {
          allowed: ["executor"],
          guard: (job) => MEMBER_EXECUTION_STATUSES.includes(job.status),
          guardMessage: "Handover is only possible on an active job.",
          build: (_job, now) => ({
            job: {
              handoverRequested: true,
              handoverReason: reason,
              handoverRequestedAt: now,
            },
            offer: {},
          }),
        }),
      "Emergency handover requested. Workshop owner notified.",
      "Failed to request handover"
    );
  };

  // ─── Assign / Reassign technician (workshop owner, status 3 or 4) ───────────
  // Writes top-level assignment fields + history without mutating root `jobs.status`.
  const reassignJobMember = async (
    jobId: string,
    member: { id: string; name: string; phone?: string; city?: string } | null,
    reason?: string
  ) =>
    withToast(
      async () => {
        const { job, data } = await loadJob(jobId);
        const { offer } = getJobRelation(job, currentUId);
        if (!offer || offer.mId !== currentUId) {
          throw new Error("Only the workshop owner can assign or change team members.");
        }
        if (!MEMBER_EXECUTION_STATUSES.includes(job.status)) {
          throw new Error("Team member assignment unlocks once the customer pays arrival charges.");
        }
        if (job.repairCompletedByTechnician) {
          throw new Error("Completion already submitted; team member cannot be changed.");
        }

        const target = offer as MechanicOffer;
        const previousTechId = getExecutingTechnicianId(target, job);
        const prevName = job.assignedMemberName || target.assignedMemberName || "";
        const delegate = member && member.id !== currentUId ? member : null;
        const isReassign = Boolean(
          previousTechId &&
            previousTechId !== currentUId &&
            delegate?.id !== previousTechId
        );

        const {
          assignedMemberId: _oldId,
          assignedMemberName: _oldName,
          assignedMemberPhone: _oldPhone,
          assignedMemberCity: _oldCity,
          ...offerBase
        } = target;
        const nextOffer: MechanicOffer = delegate
          ? {
              ...offerBase,
              assignedMemberId: delegate.id,
              assignedMemberName: delegate.name,
              assignedMemberPhone: delegate.phone || "",
              assignedMemberCity: delegate.city || "",
              isAssignedByOwner: true,
              assignmentStatus: "assigned",
            }
          : { ...offerBase, isAssignedByOwner: false };

        const mechanicsOffer = job.mechanicsOffer.map((o) =>
          o === target ? nextOffer : o
        );

        const existingHistory = Array.isArray(data?.assignmentHistory)
          ? [...data.assignmentHistory]
          : [];
        if (delegate) {
          existingHistory.push({
            fromMemberId: previousTechId === currentUId ? "" : previousTechId,
            fromMemberName: prevName,
            toMemberId: delegate.id,
            toMemberName: delegate.name,
            assignedByOwnerId: currentUId,
            changedAt: new Date().toISOString(),
            ...(reason ? { reason } : {}),
          });
        }

        const updates: Record<string, unknown> = {
          mechanicsOffer,
          assignedMemberId: delegate ? delegate.id : deleteField(),
          assignedMemberName: delegate ? delegate.name : deleteField(),
          assignedMemberPhone: delegate ? delegate.phone || "" : deleteField(),
          assignedMemberCity: delegate ? delegate.city || "" : deleteField(),
          assignedByOwnerId: delegate ? currentUId : deleteField(),
          assignedAt: delegate ? Timestamp.now() : deleteField(),
          assignmentStatus: delegate ? "assigned" : deleteField(),
          memberArrivedAtSite: false,
          memberArrivedAt: null,
          memberLiveLocation: null,
          isAssignedByOwner: Boolean(delegate),
          handoverRequested: false,
          assignmentHistory: existingHistory,
          reassignedFromMemberId: previousTechId || null,
          reassignedAt: Timestamp.now(),
          ...(isReassign
            ? { reassignmentReason: reason || "Reassigned by workshop owner" }
            : {}),
        };

        await syncJobAndHistories(job.id, job.userId || data.userId, data, updates);

        const nextTechId = delegate ? delegate.id : currentUId;
        if (previousTechId && previousTechId !== nextTechId) {
          await setTechnicianActiveJob(previousTechId, null);
        }
        if (job.status === JOB_STATUS.ONGOING) {
          await setTechnicianActiveJob(nextTechId, job.id);
        }
      },
      member ? `Job assigned to ${member.name}.` : "Job reassigned to you (Self).",
      "Failed to update team assignment"
    );

  // ─── Cancel ─────────────────────────────────────────────────────────────────
  // Open request: withdraw ONLY this workshop's quote (the customer's request stays open).
  // Accepted job: the workshop owner can cancel before payment is captured.
  const cancelJob = async (params: CancelJobParams) => {
    const { jobId, reason } = params;
    await withToast(
      async () => {
        const { job, data } = await loadJob(jobId);
        const { relation, offer } = getJobRelation(job, currentUId);

        if (relation === "bidder" && job.status === JOB_STATUS.OPEN && offer) {
          const mechanicsOffer = job.mechanicsOffer.map((o) =>
            o === offer ? { ...o, status: JOB_STATUS.CANCELLED, cancelReason: reason } : o
          );
          await syncJobAndHistories(job.id, job.userId || data.userId, data, {
            mechanicsOffer,
          });
          return;
        }

        if (!offer || offer.mId !== currentUId) {
          throw new Error(
            "Only the workshop owner can cancel an accepted job. Use Handover instead."
          );
        }
        if (!ACTIVE_EXECUTION_STATUSES.includes(job.status)) {
          throw new Error("This job can no longer be cancelled.");
        }
        if (job.upfrontPaidAmount || job.status >= JOB_STATUS.ARRIVAL_PAID) {
          throw new Error(
            "The customer has already paid arrival charges. Contact support to cancel and refund."
          );
        }

        const mechanicsOffer = job.mechanicsOffer.map((o) =>
          o === offer ? { ...o, status: JOB_STATUS.CANCELLED } : o
        );
        await syncJobAndHistories(job.id, job.userId || data.userId, data, {
          status: JOB_STATUS.CANCELLED,
          cancelReason: reason,
          cancelBy: "Mechanic",
          mechanicsOffer,
        });
        await setTechnicianActiveJob(getExecutingTechnicianId(offer), null);
      },
      "Cancelled successfully",
      "Failed to cancel job"
    );
  };

  // Submit Rating
  const submitRating = async (params: SubmitRatingParams) => {
    const { jobId, userId, orderId, rating, review } = params;
    if (!currentUId) return;

    try {
      const ratingData = {
        rating,
        review,
        mId: currentUId,
        reviewSubmitted: true,
        orderId: orderId || jobId,
        timestamp: Timestamp.now(),
      };

      if (userId) {
        await setDoc(
          doc(db, "Users", userId, "ratings", orderId || jobId),
          ratingData
        );
        await updateDoc(doc(db, "Users", userId, "history", jobId), {
          mRating: rating,
          mReview: review,
          mId: currentUId,
          mReviewSubmitted: true,
          timestamp: Timestamp.now(),
        }).catch(() => {});
      }

      await updateDoc(doc(db, "jobs", jobId), {
        mRating: rating,
        mReview: review,
        mId: currentUId,
        mReviewSubmitted: true,
        timestamp: Timestamp.now(),
      });

      toast.success("Driver review submitted successfully!");
    } catch (err: any) {
      console.error("Error submitting rating:", err);
      toast.error(err.message || "Failed to submit review");
      throw err;
    }
  };

  return {
    user,
    mechanicProfile,
    currentUId,
    isMember,
    isOwner,
    hasActivePlan,
    isOnline,
    currentAddress,
    currentLat,
    currentLng,
    isUpdatingLocation,
    refreshLocation,
    toggleActive,
    allJobs,
    isLoadingJobs,
    upcomingJobs,
    ongoingJobs,
    historyJobs,
    completedJobs,
    cancelledJobs,
    totalCompletedJobsCount,
    ongoingJobsCount,
    totalNewJobsCount,
    selectedSortOption,
    setSelectedSortOption,
    filterOnlyNearby,
    setFilterOnlyNearby,
    cancelReasons,
    submitOffer,
    cancelJob,
    submitRating,
    markOnMyWay,
    startJob,
    submitCompletionForSignOff,
    requestEmergencyHandover,
    reassignJobMember,
  };
}
