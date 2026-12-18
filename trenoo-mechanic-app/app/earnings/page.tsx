"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  RefreshCw,
  Wallet,
} from "lucide-react";
import MainLayout from "@/components/layout/MainLayout";
import { useAuth } from "@/contexts/AuthContexts";
import { db } from "@/lib/firebase";
import {
  JobSettlement,
  describeCommission,
  roundMoney,
  summarizeSettlements,
} from "@/lib/commission";
import {
  JOB_STATUS,
  getAcceptedOffer,
  getJobRelation,
  isTeamMemberProfile,
} from "@/lib/jobWorkflow";
import { FirestoreJob } from "@/types/job";

const money = (n: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n || 0);

const toIsoDateString = (val: any): string => {
  if (!val) return "";
  if (typeof val === "string") return val;
  if (typeof val?.toDate === "function") return val.toDate().toISOString();
  if (typeof val?.seconds === "number") return new Date(val.seconds * 1000).toISOString();
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString();
  return "";
};

type StatusFilter = "all" | "pending" | "settled" | "upfront_settled";

interface LedgerEntry extends JobSettlement {
  isLegacyJobFallback?: boolean;
  displayDate?: string;
}

export default function EarningsPage() {
  const auth = useAuth();
  const uid = auth?.user?.uid || "";
  const isMember = isTeamMemberProfile(auth?.mechanicProfile);

  const [rows, setRows] = useState<JobSettlement[]>([]);
  const [completedJobsList, setCompletedJobsList] = useState<FirestoreJob[]>([]);
  const [liveWallet, setLiveWallet] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingCompletedJobs, setLoadingCompletedJobs] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [mechanicNamesById, setMechanicNamesById] = useState<Record<string, string>>({});
  const [jobMechanicNamesByJobId, setJobMechanicNamesByJobId] = useState<
    Record<string, { name: string; techId?: string }>
  >({});

  // Load owner + team members' personal names (never company/workshop name)
  useEffect(() => {
    if (!uid || isMember) return;
    let active = true;

    const loadMechanics = async () => {
      const map: Record<string, string> = {};
      try {
        const ownerSnap = await getDoc(doc(db, "Mechanics", uid));
        if (ownerSnap.exists()) {
          const d = ownerSnap.data() || {};
          const ownerPersonal = String(d.name || d.userName || "").trim();
          if (ownerPersonal) map[uid] = ownerPersonal;
        }
        const teamSnap = await getDocs(
          query(collection(db, "Mechanics"), where("ownerId", "==", uid))
        );
        teamSnap.forEach((docSnap) => {
          const d = docSnap.data() || {};
          const personal = String(d.name || d.userName || "").trim();
          if (personal) map[docSnap.id] = personal;
        });
      } catch (err) {
        console.error("Failed loading mechanic personal names:", err);
      }
      if (active) setMechanicNamesById(map);
    };

    loadMechanics();
    return () => {
      active = false;
    };
  }, [uid, isMember]);

  // Resolve assigned mechanic's personal name from the job document if settlements stored workshopName
  useEffect(() => {
    if (!rows.length) return;
    let active = true;

    const missingKeys = rows.filter((r) => {
      const key = (r.jobId || r.id || "").replace(/^#/, "");
      return key && !jobMechanicNamesByJobId[key];
    });
    if (!missingKeys.length) return;

    const loadJobsForSettlements = async () => {
      const next: Record<string, { name: string; techId?: string }> = {};
      await Promise.all(
        missingKeys.map(async (r) => {
          const cleanId = (r.jobId || r.id || "").replace(/^#/, "");
          if (!cleanId) return;
          const candidates = Array.from(
            new Set([r.jobId, `#${cleanId}`, cleanId].filter(Boolean) as string[])
          );
          for (const candidate of candidates) {
            try {
              const snap = await getDoc(doc(db, "jobs", candidate));
              if (snap.exists()) {
                const data = snap.data() || {};
                const techId = String(
                  data.assignedTo || r.technicianId || ""
                ).trim();
                const assignedName = String(
                  data.assignedMemberName || ""
                ).trim();
                const bidName = Array.isArray(data.mechanicsOffer)
                  ? String(
                      data.mechanicsOffer.find(
                        (o: any) =>
                          o?.status >= 1 &&
                          (o?.mId === techId || o?.ownerId === uid)
                      )?.assignedMemberName || ""
                    ).trim()
                  : "";
                next[cleanId] = {
                  name: assignedName || bidName || "",
                  techId: techId || undefined,
                };
                break;
              }
            } catch {}
          }
        })
      );
      if (active && Object.keys(next).length > 0) {
        setJobMechanicNamesByJobId((prev) => ({ ...prev, ...next }));
      }
    };

    loadJobsForSettlements();
    return () => {
      active = false;
    };
  }, [rows, uid, jobMechanicNamesByJobId]);

  const resolveMechanicDisplayName = (r: JobSettlement): string => {
    const cleanId = (r.jobId || r.id || "").replace(/^#/, "");
    const jobInfo = cleanId ? jobMechanicNamesByJobId[cleanId] : undefined;
    const workshop = (r.workshopName || "").trim().toLowerCase();

    if (jobInfo?.name && jobInfo.name.toLowerCase() !== workshop) {
      return jobInfo.name;
    }
    if (jobInfo?.techId && mechanicNamesById[jobInfo.techId]) {
      return mechanicNamesById[jobInfo.techId];
    }
    if (r.technicianId && mechanicNamesById[r.technicianId]) {
      return mechanicNamesById[r.technicianId];
    }
    const storedTech = (r.technicianName || "").trim();
    if (storedTech && storedTech.toLowerCase() !== workshop) {
      return storedTech;
    }
    const ownerProfileName = String(
      auth?.mechanicProfile?.name || auth?.mechanicProfile?.userName || ""
    ).trim();
    if (ownerProfileName) return ownerProfileName;
    if (uid && mechanicNamesById[uid]) return mechanicNamesById[uid];
    return storedTech || "—";
  };

  // Settlements are filed under the workshop owner (team members are paid by their owner)
  useEffect(() => {
    if (!uid || isMember) return;
    const q = query(collection(db, "jobSettlements"), where("workshopOwnerId", "==", uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as JobSettlement), id: d.id }));
        setRows(list);
        setLoading(false);
      },
      (err) => {
        console.error("jobSettlements listener error:", err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [uid, isMember]);

  // Also listen to live owner wallet balance & completed jobs (so jobs without jobSettlements doc like legacy/cash completions still appear in Earnings -> All)
  useEffect(() => {
    if (!uid || isMember) return;

    const unsubProfile = onSnapshot(
      doc(db, "Mechanics", uid),
      (snap) => {
        if (snap.exists()) {
          setLiveWallet(roundMoney(Number(snap.data()?.wallet || 0)));
        }
      },
      (err) => console.error("mechanic wallet listener error:", err)
    );

    const qCompleted = query(
      collection(db, "jobs"),
      where("status", "==", JOB_STATUS.COMPLETED)
    );
    const unsubCompleted = onSnapshot(
      qCompleted,
      (snap) => {
        const mine: FirestoreJob[] = [];
        snap.forEach((docSnap) => {
          const data = { ...(docSnap.data() as FirestoreJob), id: docSnap.id };
          const { relation } = getJobRelation(data, uid);
          if (relation === "executor" || relation === "supervisor") {
            mine.push(data);
          }
        });
        setCompletedJobsList(mine);
        setLoadingCompletedJobs(false);
      },
      (err) => {
        console.error("completed jobs listener error:", err);
        setLoadingCompletedJobs(false);
      }
    );

    return () => {
      unsubProfile();
      unsubCompleted();
    };
  }, [uid, isMember]);

  const ledgerEntries = useMemo<LedgerEntry[]>(() => {
    const completedByCleanId = new Map<string, FirestoreJob>();
    for (const job of completedJobsList) {
      const cleanId = (job.id || job.orderId || "").replace(/^#/, "").trim();
      if (cleanId) completedByCleanId.set(cleanId, job);
    }

    const seenSettlementIds = new Set<string>();
    const combined: LedgerEntry[] = rows.map((r) => {
      const cleanId = (r.jobId || r.orderId || r.id || "").replace(/^#/, "").trim();
      if (cleanId) seenSettlementIds.add(cleanId);
      const completedJob = cleanId ? completedByCleanId.get(cleanId) : undefined;
      const completedAtIso =
        r.completedAt ||
        (completedJob
          ? toIsoDateString(
              completedJob.customerSignOffAt ||
                completedJob.mechanicCompletedAt ||
                completedJob.paidAt ||
                completedJob.orderDate ||
                completedJob.date
            )
          : "");

      // If the underlying job is already Completed (status 5) but settlement remained at upfront_settled, treat it as completed in ledger metrics
      const resolvedStatus =
        r.status === "upfront_settled" && completedJob
          ? Number(r.balanceDue || 0) > 0
            ? "pending"
            : "settled"
          : r.status;

      return {
        ...r,
        status: resolvedStatus,
        completedAt: completedAtIso,
        displayDate:
          completedAtIso ||
          toIsoDateString(r.settledAt || r.createdAt),
      };
    });

    // Include any completed jobs that are missing from jobSettlements (e.g. legacy / direct cash completions)
    for (const [cleanId, job] of completedByCleanId.entries()) {
      if (seenSettlementIds.has(cleanId)) continue;
      const acceptedOffer = getAcceptedOffer(job);
      const fallbackWorkOrder = roundMoney(
        Number(
          job.chargeBreakdown?.totalJobAmount ??
            job.finalDiagnosedAmount ??
            (acceptedOffer?.fixPrice ||
              Number(acceptedOffer?.arrivalCharges || 0) +
                Number(job.chargeBreakdown?.perHourTotal || 0)) ??
            job.paidAmount ??
            job.totalPaidAmount ??
            0
        )
      );
      const commission = roundMoney(Number(job.mechanicCommission || 0));
      const netEarning = roundMoney(
        Number(job.mechanicNetEarning ?? fallbackWorkOrder - commission)
      );
      const rawPayMode = String(
        job.finalPayMode || job.upfrontPayMode || job.payMode || "cash"
      )
        .trim()
        .toLowerCase();
      const payMode: "cash" | "online" = rawPayMode === "online" ? "online" : "cash";
      const completedAtIso = toIsoDateString(
        job.customerSignOffAt ||
          job.mechanicCompletedAt ||
          job.paidAt ||
          job.orderDate ||
          job.date
      );
      const orderId = String(job.orderId || job.id || cleanId).replace(/^#/, "");

      combined.push({
        id: `legacy_${cleanId}`,
        jobId: job.id || `#${cleanId}`,
        orderId,
        selectedService: String(job.selectedService || ""),
        currency: String(job.currency || job.paidCurrency || "USD").toUpperCase(),
        customerId: String(job.userId || ""),
        customerName: String(job.userName || ""),
        workshopOwnerId: uid,
        workshopName: String(auth?.mechanicProfile?.workshopName || ""),
        technicianId: String(job.assignedMemberId || acceptedOffer?.assignedMemberId || uid),
        technicianName: String(
          job.assignedMemberName || acceptedOffer?.assignedMemberName || ""
        ),
        workOrderAmount: fallbackWorkOrder,
        customerServiceFee: Number(job.customerServiceFee || 0),
        customerServiceFeeRule: job.customerServiceFeeRule || {
          amount: 0,
          type: "percentage",
          rate: 0,
          source: "none",
        },
        totalCharged: fallbackWorkOrder,
        mechanicCommission: commission,
        mechanicCommissionRule: job.mechanicCommissionRule || {
          amount: commission,
          type: "percentage",
          rate: 0,
          source: "none",
        },
        mechanicNetEarning: netEarning,
        platformRevenue: commission,
        payMode,
        collectedBy: payMode === "online" ? "platform" : "mechanic",
        direction:
          payMode === "online" ? "platform_owes_mechanic" : "mechanic_owes_platform",
        balanceDue: 0,
        status: "settled",
        completedAt: completedAtIso,
        displayDate: completedAtIso,
        isLegacyJobFallback: true,
      });
    }

    combined.sort((a, b) =>
      (b.displayDate || b.completedAt || "").localeCompare(
        a.displayDate || a.completedAt || ""
      )
    );
    return combined;
  }, [rows, completedJobsList, uid, auth?.mechanicProfile?.workshopName]);

  const summary = useMemo(
    () => summarizeSettlements(ledgerEntries),
    [ledgerEntries]
  );

  const availablePayout = summary.netPosition;
  const pendingJobCompletion = summary.pendingJobCompletion;
  const totalWalletBalance =
    liveWallet !== null
      ? liveWallet
      : roundMoney(availablePayout + pendingJobCompletion);

  const visible = useMemo(
    () =>
      statusFilter === "all"
        ? ledgerEntries
        : ledgerEntries.filter((r) => r.status === statusFilter),
    [ledgerEntries, statusFilter]
  );

  return (
    <MainLayout>
      <div className="py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-6">
        <div className="pb-5 border-b border-gray-200">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F96176]">
            <Wallet size={14} />
            <span>Earnings & Settlements</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mt-1">
            Job Earnings &amp; Platform Fee
          </h1>
          <p className="text-sm text-gray-500 mt-1 max-w-3xl">
            View your job earnings and platform fees based on your subscription plan. Fees apply to arrival charges and labor payments collected online. No labor platform fee applies to cash/COD payments
          </p>
        </div>

        {isMember ? (
          <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
            Earnings and settlements are managed by your workshop owner.
          </div>
        ) : (
          <>
            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
              <Kpi
                label="Completed jobs"
                value={String(summary.jobs)}
                hint={
                  summary.ongoingArrivalJobs > 0
                    ? `+ ${summary.ongoingArrivalJobs} ongoing arrival in ledger`
                    : undefined
                }
              />
              <Kpi label="Work order volume" value={money(summary.workOrderVolume)} />
              <Kpi label="Your net earnings" value={money(summary.mechanicNet)} tone="green" />
              <Kpi
                label={availablePayout >= 0 ? "Available Payout" : "Net amount you owe"}
                value={money(Math.abs(availablePayout))}
                tone={availablePayout >= 0 ? "green" : "rose"}
                hint={`Platform owes ${money(summary.pendingPlatformOwes)} · You owe ${money(
                  summary.pendingMechanicOwes
                )}`}
              />
              <Kpi
                label="Pending Job Completion"
                value={money(pendingJobCompletion)}
                tone={pendingJobCompletion > 0 ? "amber" : undefined}
                hint="Ongoing arrival charges held until completion"
              />
              <Kpi
                label="Total Wallet Balance"
                value={money(totalWalletBalance)}
                tone={totalWalletBalance >= 0 ? "green" : "rose"}
                hint="Available Payout + Pending Completion"
              />
            </div>

            {/* Filter */}
            <div className="flex flex-wrap items-center gap-2">
              {(["all", "pending", "settled", "upfront_settled"] as StatusFilter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setStatusFilter(f)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                    statusFilter === f
                      ? "bg-[#F96176] text-white border-[#F96176]"
                      : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  {f === "all"
                    ? "All"
                    : f === "pending"
                    ? "Pending settlement"
                    : f === "settled"
                    ? "Settled"
                    : "Ongoing (Arrival)"}
                </button>
              ))}
            </div>

            {/* Ledger */}
            <div className="bg-white rounded-2xl border border-gray-200 overflow-x-auto">
              {loading && loadingCompletedJobs ? (
                <div className="py-14 flex flex-col items-center gap-2 text-gray-400 text-xs font-semibold">
                  <RefreshCw size={20} className="animate-spin text-[#F96176]" />
                  Loading settlements...
                </div>
              ) : visible.length === 0 ? (
                <div className="py-14 text-center text-sm text-gray-500">
                  No settlements yet. They appear when customers sign off completed jobs.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 text-gray-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="text-left py-3 px-4">Job</th>
                      <th className="text-left py-3 px-4">Mechanic</th>
                      <th className="text-right py-3 px-4">Work order</th>
                      <th className="text-right py-3 px-4">Platform Charges</th>
                      <th className="text-right py-3 px-4">Net earning</th>
                      <th className="text-left py-3 px-4">Paid via</th>
                      <th className="text-left py-3 px-4">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {visible.map((r) => (
                      <tr key={r.id} className="hover:bg-gray-50/70">
                        <td className="py-3 px-4">
                          <div className="font-bold text-gray-900">#{r.orderId}</div>
                          <div className="text-gray-500">{r.selectedService}</div>
                          <div className="text-gray-400 text-[10px]">
                            {(r.displayDate || r.completedAt)
                              ? new Date(r.displayDate || r.completedAt).toLocaleString()
                              : ""}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-gray-700 font-medium">
                          {resolveMechanicDisplayName(r)}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold">
                          {money(r.workOrderAmount, r.currency)}
                        </td>
                        <td className="py-3 px-4 text-right text-rose-600 font-semibold">
                          −{money(r.mechanicCommission, r.currency)}
                          <div className="text-[10px] text-gray-400 font-medium">
                            {describeCommission(r.mechanicCommissionRule)}
                            {r.mechanicCommissionRule?.planName
                              ? ` · ${r.mechanicCommissionRule.planName}`
                              : ""}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-black text-[#58BB87]">
                          {money(r.mechanicNetEarning, r.currency)}
                        </td>
                        <td className="py-3 px-4 uppercase font-semibold text-gray-700">
                          {r.payMode}
                        </td>
                        <td className="py-3 px-4">
                          <BalanceBadge row={r} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </MainLayout>
  );
}

function Kpi({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone?: "green" | "rose" | "amber";
  hint?: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{label}</div>
      <div
        className={`text-xl font-black mt-1 ${
          tone === "green"
            ? "text-[#58BB87]"
            : tone === "rose"
            ? "text-rose-600"
            : tone === "amber"
            ? "text-amber-600"
            : "text-gray-900"
        }`}
      >
        {value}
      </div>
      {hint && <div className="text-[10px] text-gray-400 mt-1">{hint}</div>}
    </div>
  );
}

function BalanceBadge({ row }: { row: LedgerEntry }) {
  if (row.status === "upfront_settled") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
        <Clock size={11} /> Pending Completion ({money(row.balanceDue, row.currency)})
      </span>
    );
  }
  if (row.status === "settled") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
        <CheckCircle2 size={11} /> {row.isLegacyJobFallback ? "Completed" : "Settled"}
      </span>
    );
  }
  const owedToYou = row.direction === "platform_owes_mechanic";
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border font-semibold ${
        owedToYou
          ? "bg-sky-50 text-sky-800 border-sky-200"
          : "bg-amber-50 text-amber-800 border-amber-200"
      }`}
    >
      {owedToYou ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
      {owedToYou ? "Payout due" : "You owe"} {money(row.balanceDue, row.currency)}
      <Clock size={10} className="opacity-60" />
    </span>
  );
}
