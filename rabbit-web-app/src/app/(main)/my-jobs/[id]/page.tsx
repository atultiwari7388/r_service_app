/* eslint-disable @next/next/no-img-element */
"use client";

import { useAuth } from "@/contexts/AuthContexts";
import { db } from "@/lib/firebase";
import { HistoryItem, MechanicsOffer } from "@/types/types";
import {
  doc,
  getDoc,
  onSnapshot,
  updateDoc,
  Timestamp,
} from "firebase/firestore";
import { roundMoney } from "@/lib/commission";
import {
  recordFinalJobPaymentTracking,
  recordJobPaymentTracking,
  settleCompletedJob,
  settleUpfrontPayment,
} from "@/lib/services/commissionService";
import {
  JOB_STATUS,
  canCustomerSignOff,
  canPayUpfront,
  canStartJob,
  getAcceptedOffer,
  getCustomerPhaseLabel,
  getJobPhase,
} from "@/lib/jobWorkflow";
import { useEffect, useState, use } from "react";
import { HashLoader } from "react-spinners";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import RequestAcceptHistoryCard, {
  CompletionMetrics,
} from "@/components/RequestAcceptHistoryCard";
import { formatAddress } from "@/utils/formatAddress";

export default function JobIdDetails({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth() || { user: null };
  const [loading, setLoading] = useState(true);
  const [jobDetails, setJobDetails] = useState<HistoryItem | null>(null);
  const [effectiveUserId, setEffectiveUserId] = useState("");
  const [userRole, setUserRole] = useState("");
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);

  const { id } = use(params);
  const jobDocId = id.startsWith("#") ? id : `#${id}`;
  const rawJobId = id.replace(/^#/, "");

  // Handle Stripe return redirect (both Stage 1 upfront and Stage 2 final)
  const paymentSuccess = searchParams.get("payment_success");
  const paymentStageParam = searchParams.get("payment_stage") || "upfront";
  const sessionId = searchParams.get("session_id");
  const queryMechanicId = searchParams.get("mechanicId");
  const agreedAmountParam = searchParams.get("agreed_amount");
  const paymentCancelled = searchParams.get("payment_cancelled");

  useEffect(() => {
    if (!user?.uid) return;
    const fetchUserData = async () => {
      try {
        const userDoc = await getDoc(doc(db, "Users", user.uid));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          setUserRole(userData.role || "");
          if (userData.role === "SubOwner" && userData.createdBy) {
            setEffectiveUserId(userData.createdBy);
          } else {
            setEffectiveUserId(user.uid);
          }
        }
      } catch (error) {
        console.error("Error fetching user data:", error);
      }
    };
    fetchUserData();
  }, [user?.uid]);

  useEffect(() => {
    if (!effectiveUserId) return;
    const jobRef = doc(db, "Users", effectiveUserId, "history", jobDocId);
    const unsubscribe = onSnapshot(jobRef, (jobSnap) => {
      if (jobSnap.exists()) {
        setJobDetails(jobSnap.data() as HistoryItem);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [effectiveUserId, jobDocId]);

  const loadLatestJob = async (): Promise<HistoryItem | null> => {
    for (const candidate of [jobDocId, rawJobId]) {
      try {
        const snap = await getDoc(doc(db, "jobs", candidate));
        if (snap.exists()) return snap.data() as HistoryItem;
      } catch (e) {
        console.warn(`jobs/${candidate} read skipped:`, e);
      }
    }
    if (!effectiveUserId) return null;
    const hSnap = await getDoc(doc(db, "Users", effectiveUserId, "history", jobDocId));
    return hSnap.exists() ? (hSnap.data() as HistoryItem) : null;
  };

  const writeJobEverywhere = async (
    updates: Record<string, any>,
    latestJob?: HistoryItem | null
  ) => {
    const uids = new Set<string>([effectiveUserId]);
    if (latestJob?.userId) uids.add(latestJob.userId);
    if (latestJob?.ownerId) uids.add(latestJob.ownerId);
    if ((latestJob as any)?.createdBy) uids.add((latestJob as any).createdBy);
    if ((latestJob as any)?.creatorId) uids.add((latestJob as any).creatorId);

    for (const u of uids) {
      if (!u) continue;
      try {
        const hRef = doc(db, "Users", u, "history", jobDocId);
        const hSnap = await getDoc(hRef);
        if (hSnap.exists()) {
          await updateDoc(hRef, updates);
        }
      } catch (e) {
        console.warn(`history ${u}/${jobDocId} update skipped:`, e);
      }
    }

    for (const candidate of [jobDocId, rawJobId]) {
      try {
        const ref = doc(db, "jobs", candidate);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, updates);
          break;
        }
      } catch (e) {
        console.warn(`jobs/${candidate} update skipped:`, e);
      }
    }
  };

  const patchAcceptedOffer = (
    job: HistoryItem,
    patch: Partial<MechanicsOffer>
  ): MechanicsOffer[] => {
    const accepted = getAcceptedOffer(job);
    return (job.mechanicsOffer || []).map((o) =>
      o === accepted ? { ...o, ...patch } : o
    );
  };

  // Stripe return verification + settlement
  useEffect(() => {
    if (paymentCancelled) {
      toast.error("Online payment was cancelled.");
      router.replace(`/my-jobs/${rawJobId}`);
      return;
    }

    if (paymentSuccess === "true" && sessionId && effectiveUserId) {
      let isSubscribed = true;

      const verifyAndFinalize = async () => {
        const toastId = toast.loading("Verifying Stripe payment...");
        try {
          const res = await fetch("/api/stripe/verify-job-payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId,
              jobId: rawJobId,
              effectiveUserId,
              mechanicId: queryMechanicId,
            }),
          });
          const data = await res.json();
          toast.dismiss(toastId);

          if (!res.ok || !data.success) {
            toast.error(data.error || "Could not verify payment session.");
            return;
          }

          const latest = await loadLatestJob();
          const stage = data.paymentStage || paymentStageParam;
          const paidAmt = roundMoney(Number(data.amount) || Number(agreedAmountParam) || 0);
          const currency = data.currency || "USD";
          const accepted = latest ? getAcceptedOffer(latest) : undefined;
          const mId = queryMechanicId || data.targetMechanicId || accepted?.mId || "";

          if (latest && stage === "upfront") {
            const arrival = Number(accepted?.arrivalCharges) || 0;
            const fix = Number(accepted?.fixPrice) || 0;
            const perHour = Number(accepted?.perHourCharges) || 0;
            const isFix = Boolean(latest.fixPriceEnabled) || (arrival <= 0 && fix > 0);

            if (latest.status < JOB_STATUS.ARRIVAL_PAID) {
              await writeJobEverywhere(
                {
                  status: JOB_STATUS.ARRIVAL_PAID,
                  payMode: "Online",
                  paymentStatus: "paid",
                  isPaid: true,
                  paidAmount: paidAmt,
                  upfrontPaidAmount: paidAmt,
                  upfrontPayMode: "Online",
                  upfrontPaymentStatus: "paid",
                  paidCurrency: currency,
                  stripeSessionId: sessionId,
                  ...(data.stripePaymentIntentId
                    ? { stripePaymentIntentId: data.stripePaymentIntentId }
                    : {}),
                  paidAt: Timestamp.now(),
                  mechanicsOffer: patchAcceptedOffer(latest, {
                    status: JOB_STATUS.ARRIVAL_PAID,
                    isPaid: true,
                    paidAmount: paidAmt,
                  }),
                },
                latest
              );
            }

            await recordJobPaymentTracking({
              jobId: jobDocId,
              userId: effectiveUserId,
              mechanicId: mId,
              mechanicName: accepted?.workshopName || accepted?.mName || "",
              payMode: "Online",
              amount: paidAmt,
              arrivalCharges: arrival,
              fixCharges: fix,
              perHourCharges: perHour,
              isPriceEnabled: isFix,
              currencyCode: currency,
              paymentIntentId: data.stripePaymentIntentId,
              stripeSessionId: sessionId,
              jobData: latest,
            });

            if (mId && paidAmt > 0) {
              await settleUpfrontPayment({
                jobId: jobDocId,
                mechanicId: mId,
                upfrontAmount: paidAmt,
                payMode: "Online",
                isFixPrice: isFix,
                currencyCode: currency,
                jobData: latest,
              });
            }

            toast.success(
              `Upfront payment of $${paidAmt.toFixed(2)} confirmed! Mechanic is en route.`
            );
          } else if (latest && stage === "final") {
            const meta = data.metadata || {};
            const upfrontPaid = Number(
              latest.upfrontPaidAmount ?? meta.upfrontAmount ?? 0
            );
            const hoursWorked = Number(
              latest.hoursWorked ?? latest.chargeBreakdown?.hoursWorked ?? meta.hoursWorked ?? 0
            );
            const perHourCharges = Number(
              latest.chargeBreakdown?.perHourCharges ?? accepted?.perHourCharges ?? meta.perHourCharges ?? 0
            );
            const perHourTotal = Number(
              latest.chargeBreakdown?.perHourTotal ?? meta.perHourTotal ?? paidAmt
            );
            const calculatedBalance = Number(meta.calculatedAmount ?? perHourTotal);
            const arrival = Number(
              latest.chargeBreakdown?.arrivalCharges ?? accepted?.arrivalCharges ?? meta.arrivalCharges ?? 0
            );
            const fix = Number(
              latest.chargeBreakdown?.fixCharges ?? accepted?.fixPrice ?? meta.fixCharges ?? 0
            );
            const totalPaid = roundMoney(upfrontPaid + paidAmt);
            const isBargained =
              paidAmt > 0 && Math.abs(paidAmt - calculatedBalance) > 0.009;
            const now = new Date();
            const dateStr = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(
              now.getDate()
            ).padStart(2, "0")}-${now.getFullYear()}`;

            const completeFields = {
              status: JOB_STATUS.COMPLETED,
              customerSignOff: true,
              customerSignOffRejected: false,
              customerSignOffAt: Timestamp.now(),
              completedAt: Timestamp.now(),
              jobEndDate: dateStr,
              jobEndTime: now.toISOString(),
              finalPayMode: "Online",
              finalPaymentMethod: "stripe",
              finalPaymentStatus: "paid",
              finalPaidAmount: paidAmt,
              finalCalculatedAmount: calculatedBalance,
              finalBargained: isBargained,
              finalPaymentPaid: true,
              finalPaidAt: Timestamp.now(),
              paidAmount: totalPaid,
              totalPaidAmount: totalPaid,
              finalDiagnosedAmount: totalPaid,
              chargeBreakdown: {
                arrivalCharges: arrival,
                perHourCharges,
                hoursWorked,
                perHourTotal,
                agreedPerHourAmount: paidAmt,
                fixCharges: fix,
                totalJobAmount: totalPaid,
              },
              ...(data.stripePaymentIntentId
                ? { finalStripePaymentIntentId: data.stripePaymentIntentId }
                : {}),
              mechanicsOffer: patchAcceptedOffer(latest, {
                status: JOB_STATUS.COMPLETED,
                customerSignOff: true,
              }),
            };

            if (!latest.customerSignOff || latest.status < JOB_STATUS.COMPLETED) {
              await writeJobEverywhere(completeFields, latest);
            }

            await recordFinalJobPaymentTracking({
              jobId: jobDocId,
              payMode: "Online",
              finalAmount: paidAmt,
              upfrontAmount: upfrontPaid,
              hoursWorked,
              perHourCharges,
              perHourTotal,
              calculatedAmount: calculatedBalance,
              currencyCode: currency,
              paymentIntentId: data.stripePaymentIntentId,
              stripeSessionId: sessionId,
            });

            if (mId) {
              await settleCompletedJob({
                jobId: jobDocId,
                mechanicId: mId,
                fallbackArrivalCharges: arrival,
                fallbackFixCharges: fix,
                fallbackPerHourCharges: perHourCharges,
                finalPayModeOverride: "Online",
                finalPaidAmountOverride: paidAmt,
                jobDataOverride: { ...latest, ...completeFields },
              });
            }

            toast.success(
              `Final payment of $${paidAmt.toFixed(2)} confirmed & job completed!`
            );
          }
        } catch (err: any) {
          toast.dismiss(toastId);
          console.error("Stripe verification error:", err);
          toast.error(err?.message || "Failed to verify Stripe payment.");
        } finally {
          if (isSubscribed) {
            router.replace(`/my-jobs/${rawJobId}`);
          }
        }
      };

      verifyAndFinalize();
      return () => {
        isSubscribed = false;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentSuccess, paymentCancelled, sessionId, effectiveUserId]);

  // Phase 1 → 2: Accept quote (NO payment yet; customer will pay arrival via Stripe)
  const handleAcceptOffer = async (mechanicId: string) => {
    if (!effectiveUserId) return;
    if (!window.confirm("Are you sure you want to accept this offer?")) return;

    try {
      const latest = await loadLatestJob();
      if (!latest) throw new Error("Job not found.");
      if (getJobPhase(latest) !== "open") {
        throw new Error("An offer has already been accepted for this job.");
      }

      const selectedOffer = latest.mechanicsOffer?.find(
        (o) => o.mId === mechanicId && o.status === JOB_STATUS.QUOTED
      );
      if (!selectedOffer) throw new Error("This offer is no longer available.");

      await writeJobEverywhere(
        {
          status: JOB_STATUS.ACCEPTED,
          mechanicsOffer: (latest.mechanicsOffer || []).map((o) =>
            o === selectedOffer ? { ...o, status: JOB_STATUS.ACCEPTED } : o
          ),
        },
        latest
      );
      toast.success("Offer accepted! Please pay arrival charges to dispatch the mechanic.");
    } catch (error: any) {
      toast.error(error?.message || "Failed to accept offer.");
    }
  };

  // Phase 2 → 3: Upfront Arrival/Fix Payment (Online Stripe ONLY — no COD!)
  const handleUpfrontPayment = async (mechanicId: string) => {
    if (!effectiveUserId || isProcessingPayment) return;
    setIsProcessingPayment(true);
    try {
      const latest = await loadLatestJob();
      if (!latest) throw new Error("Job not found.");
      const accepted = getAcceptedOffer(latest);
      if (!accepted || accepted.mId !== mechanicId) {
        throw new Error("Offer mismatch.");
      }
      if (!canPayUpfront(latest)) {
        throw new Error("Upfront payment is already completed or not available.");
      }

      const arrival = Number(accepted.arrivalCharges) || 0;
      const fix = Number(accepted.fixPrice) || 0;
      const isFix = Boolean(latest.fixPriceEnabled) || (arrival <= 0 && fix > 0);
      const amount = roundMoney(isFix ? (fix > 0 ? fix : arrival) : arrival > 0 ? arrival : fix);
      if (amount <= 0) throw new Error("Payable amount must be greater than $0.00.");

      const res = await fetch("/api/stripe/job-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: rawJobId,
          effectiveUserId,
          mechanicId,
          mechanicName: accepted.workshopName || accepted.mName || "Assigned Mechanic",
          serviceName: latest.selectedService || "Roadside Service",
          paymentStage: "upfront",
          amount,
          arrivalCharges: arrival,
          fixCharges: fix,
          perHourCharges: Number(accepted.perHourCharges) || 0,
          currency: latest.currency || "USD",
          userEmail: user?.email || "",
          originUrl: typeof window !== "undefined" ? window.location.origin : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Failed to start Stripe checkout.");
      }
      window.location.href = data.url;
    } catch (err: any) {
      toast.error(err?.message || "Payment error.");
      setIsProcessingPayment(false);
    }
  };

  // Phase 3 → 4: Customer confirms mechanic arrived & starts job
  const handleStartJob = async (mechanicId: string) => {
    if (!effectiveUserId) return;
    if (
      !window.confirm(
        "Are you sure the mechanic has arrived and you want to start this job?"
      )
    ) {
      return;
    }
    try {
      const latest = await loadLatestJob();
      if (!latest) throw new Error("Job not found.");
      if (!canStartJob(latest)) {
        throw new Error("Job is already started or completed.");
      }
      const now = Timestamp.now();
      await writeJobEverywhere(
        {
          status: JOB_STATUS.ONGOING,
          jobStartedAt: now,
          activeJobStartedAt: now,
          repairCompletedByTechnician: false,
          customerSignOff: false,
          customerSignOffRejected: false,
          mechanicsOffer: patchAcceptedOffer(latest, { status: JOB_STATUS.ONGOING }),
        },
        latest
      );
      toast.success("Job started!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to start job.");
    }
  };

  // Phase 4 → 5: Customer approves completion (with optional bargaining & Online/COD)
  const handleApproveCompletion = async (params: {
    mechanicId: string;
    finalPayMode: "Online" | "COD";
    agreedFinalAmount: number;
    metrics: CompletionMetrics;
  }) => {
    if (!effectiveUserId || isProcessingPayment) return;
    const { mechanicId, finalPayMode, agreedFinalAmount, metrics } = params;
    const calculatedBalance = metrics.balanceDue;
    const finalAmount =
      calculatedBalance > 0 ? roundMoney(agreedFinalAmount || calculatedBalance) : 0;
    const isFinalOnline = finalPayMode === "Online";

    setIsProcessingPayment(true);
    try {
      const latest = await loadLatestJob();
      if (!latest) throw new Error("Job not found.");
      const accepted = getAcceptedOffer(latest);
      if (!accepted || accepted.mId !== mechanicId) throw new Error("Offer mismatch.");
      if (!canCustomerSignOff(latest)) {
        throw new Error("Sign-off unlocks after the mechanic marks completion.");
      }

      if (finalAmount > 0 && isFinalOnline) {
        const res = await fetch("/api/stripe/job-checkout-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobId: rawJobId,
            effectiveUserId,
            mechanicId,
            mechanicName: accepted.workshopName || accepted.mName || "Assigned Mechanic",
            serviceName: `${latest.selectedService || "Service"} (Labour Balance)`,
            paymentStage: "final",
            amount: finalAmount,
            calculatedAmount: calculatedBalance,
            upfrontAmount: metrics.upfrontPaid,
            hoursWorked: metrics.hoursWorked,
            perHourCharges: metrics.perHour,
            perHourTotal: metrics.perHourTotal,
            arrivalCharges: metrics.arrival,
            fixCharges: metrics.fix,
            currency: latest.currency || "USD",
            userEmail: user?.email || "",
            originUrl: typeof window !== "undefined" ? window.location.origin : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.url) {
          throw new Error(data.error || "Failed to initialize Stripe checkout.");
        }
        window.location.href = data.url;
        return;
      }

      // Cash (COD) or $0 remaining balance
      const now = new Date();
      const totalPaid = roundMoney(metrics.upfrontPaid + finalAmount);
      const isBargained =
        finalAmount > 0 && Math.abs(finalAmount - calculatedBalance) > 0.009;
      const dateStr = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(
        now.getDate()
      ).padStart(2, "0")}-${now.getFullYear()}`;

      const completeFields: Record<string, any> = {
        status: JOB_STATUS.COMPLETED,
        customerSignOff: true,
        customerSignOffRejected: false,
        customerSignOffAt: Timestamp.now(),
        completedAt: Timestamp.now(),
        jobEndDate: dateStr,
        jobEndTime: now.toISOString(),
        mechanicsOffer: patchAcceptedOffer(latest, {
          status: JOB_STATUS.COMPLETED,
          customerSignOff: true,
        }),
        ...(finalAmount > 0
          ? {
              finalPayMode: "COD",
              finalPaymentMethod: "cod",
              finalPaymentStatus: "cod_pending",
              finalPaidAmount: finalAmount,
              finalCalculatedAmount: calculatedBalance,
              finalBargained: isBargained,
              finalPaymentPaid: true,
              finalPaidAt: Timestamp.now(),
              paidAmount: totalPaid,
              totalPaidAmount: totalPaid,
              finalDiagnosedAmount: totalPaid,
              chargeBreakdown: {
                arrivalCharges: metrics.arrival,
                perHourCharges: metrics.perHour,
                hoursWorked: metrics.hoursWorked,
                perHourTotal: metrics.perHourTotal,
                agreedPerHourAmount: finalAmount,
                fixCharges: metrics.fix,
                totalJobAmount: totalPaid,
              },
            }
          : {}),
      };

      await writeJobEverywhere(completeFields, latest);

      if (finalAmount > 0) {
        await recordFinalJobPaymentTracking({
          jobId: jobDocId,
          payMode: "COD",
          finalAmount,
          upfrontAmount: metrics.upfrontPaid,
          hoursWorked: metrics.hoursWorked,
          perHourCharges: metrics.perHour,
          perHourTotal: metrics.perHourTotal,
          calculatedAmount: calculatedBalance,
          currencyCode: latest.currency || "USD",
        });
      }

      await settleCompletedJob({
        jobId: jobDocId,
        mechanicId,
        fallbackArrivalCharges: metrics.arrival,
        fallbackFixCharges: metrics.fix,
        fallbackPerHourCharges: metrics.perHour,
        finalPayModeOverride: finalAmount > 0 ? "COD" : undefined,
        finalPaidAmountOverride: finalAmount,
        jobDataOverride: { ...latest, ...completeFields },
      });

      toast.success(
        finalAmount > 0
          ? "Cash (COD) recorded & job completed (No Admin Charges on COD)."
          : "Job completed and signed off! You can now rate the mechanic."
      );
      setIsProcessingPayment(false);
    } catch (err: any) {
      toast.error(err?.message || "Failed to complete sign-off.");
      setIsProcessingPayment(false);
    }
  };

  // Send back to mechanic if not satisfied
  const handleRejectCompletion = async (note: string) => {
    if (!effectiveUserId) return;
    try {
      const latest = await loadLatestJob();
      if (!latest) throw new Error("Job not found.");
      await writeJobEverywhere(
        {
          status: JOB_STATUS.ONGOING,
          repairCompletedByTechnician: false,
          customerSignOff: false,
          customerSignOffRejected: true,
          customerSignOffNote: note || "Customer requested additional inspection.",
          rejectedAt: Timestamp.now(),
        },
        latest
      );
      toast.success("Feedback sent to the mechanic to continue work.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to send feedback.");
    }
  };

  if (!user) return <div>Please login to view job details</div>;

  if (!effectiveUserId || loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-100 fixed top-0 left-0 z-50">
        <HashLoader color="#F96176" />
      </div>
    );
  }

  if (!jobDetails) return <div className="p-8 text-center">Job not found</div>;

  const acceptedMechanic = getAcceptedOffer(jobDetails);
  const visibleOffers = (jobDetails.mechanicsOffer || []).filter((mechanic) =>
    acceptedMechanic
      ? mechanic === acceptedMechanic
      : mechanic.status === JOB_STATUS.QUOTED
  );

  return (
    <div className="container mx-auto p-4 bg-gray-50 min-h-screen">
      {userRole === "SubOwner" && (
        <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
          <p className="text-blue-700 text-sm">Viewing job as Co-Owner (Owner&apos;s data)</p>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-lg p-8 mb-8">
        <div className="flex flex-wrap items-center mb-4 gap-3">
          <span className="bg-pink-100 text-pink-600 px-4 py-2 rounded-lg font-semibold">
            {jobDetails.orderId}
          </span>
          {jobDetails.orderDate?.toDate && (
            <span className="bg-blue-100 text-blue-600 px-4 py-2 rounded-lg font-semibold">
              {jobDetails.orderDate.toDate().toLocaleDateString()}
            </span>
          )}
          <span
            className={`px-5 py-2 rounded-lg font-semibold ${
              jobDetails.status === JOB_STATUS.COMPLETED
                ? "bg-green-100 text-green-600"
                : jobDetails.status === JOB_STATUS.CANCELLED
                ? "bg-red-100 text-red-600"
                : "bg-yellow-100 text-yellow-700"
            }`}
          >
            {getCustomerPhaseLabel(jobDetails)}
          </span>
        </div>

        <div className="flex flex-col md:flex-row gap-8">
          <div className="flex-1">
            <p className="text-gray-700 text-lg font-bold mb-2">
              Vehicle: {jobDetails.companyName} ({jobDetails.vehicleNumber})
            </p>
            <div className="bg-gray-50 p-4 rounded-lg space-y-1.5 text-sm">
              <p>
                Service: <span className="font-semibold">{jobDetails.selectedService}</span>
              </p>
              {jobDetails.description && (
                <p>
                  Description: <span className="font-semibold">{jobDetails.description}</span>
                </p>
              )}
              <p>
                Location:{" "}
                <span className="font-semibold">
                  {formatAddress(jobDetails.userDeliveryAddress)}
                </span>
              </p>
            </div>
          </div>

          {jobDetails.images && jobDetails.images.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              {jobDetails.images.map((image, index) => (
                <img
                  key={index}
                  src={image}
                  alt={`Job image ${index + 1}`}
                  className="h-24 w-24 object-cover rounded-xl shadow-md"
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <div>
        <h2 className="text-2xl font-bold mb-6 text-gray-800">
          {acceptedMechanic ? "Your Active Mechanic" : "Mechanic Offers"}
        </h2>
        {visibleOffers.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-xl shadow-md">
            <p className="text-gray-500 text-lg">No Mechanic Offers Found</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {visibleOffers.map((mechanic, index) => (
              <div key={`${mechanic.mId}-${index}`}>
                <RequestAcceptHistoryCard
                  mechanic={mechanic}
                  jobDetails={jobDetails}
                  isAcceptedOffer={mechanic === acceptedMechanic}
                  onAcceptOffer={() => handleAcceptOffer(mechanic.mId)}
                  onUpfrontPayment={() => handleUpfrontPayment(mechanic.mId)}
                  onStartJob={() => handleStartJob(mechanic.mId)}
                  onApproveCompletion={(res) =>
                    handleApproveCompletion({
                      mechanicId: mechanic.mId,
                      ...res,
                    })
                  }
                  onRejectCompletion={handleRejectCompletion}
                  isProcessingPayment={isProcessingPayment}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
