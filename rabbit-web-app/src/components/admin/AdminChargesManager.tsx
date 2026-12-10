"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  writeBatch,
} from "firebase/firestore";
import toast from "react-hot-toast";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgeDollarSign,
  CheckCircle2,
  Clock,
  Receipt,
  RefreshCw,
  Search,
  Tag,
} from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContexts";
import { roundMoney } from "@/lib/commission";

const money = (n: number, currency = "USD") => {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
    }).format(n || 0);
  } catch {
    return `$${(n || 0).toFixed(2)}`;
  }
};

interface RuleInfo {
  amount?: number;
  type?: string;
  rate?: number;
  source?: string;
  planId?: string;
  planName?: string;
  codNoAdminCharges?: boolean;
  twoStageCommission?: boolean;
}

interface ChargeBreakdownDoc {
  arrivalCharges?: number;
  perHourCharges?: number;
  hoursWorked?: number;
  perHourTotal?: number;
  agreedPerHourAmount?: number;
  fixCharges?: number;
  upfrontAmount?: number;
  finalAmount?: number;
  totalJobAmount?: number;
}

interface JobSettlementRecord {
  id: string;
  jobId: string;
  orderId?: string;
  selectedService?: string;
  currency?: string;
  customerId?: string;
  customerName?: string;
  workshopOwnerId: string;
  workshopName?: string;
  technicianId?: string;
  technicianName?: string;
  upfrontSettled?: boolean;
  upfrontType?: "arrival" | "fix" | string;
  upfrontAmount?: number;
  upfrontPayMode?: string;
  upfrontCommission?: number;
  upfrontCommissionRule?: RuleInfo;
  finalSettled?: boolean;
  finalAmount?: number;
  finalPayMode?: string;
  finalCommission?: number;
  finalCommissionRule?: RuleInfo;
  workOrderAmount?: number;
  customerServiceFee?: number;
  totalCharged?: number;
  mechanicCommission?: number;
  mechanicCommissionRule?: RuleInfo;
  mechanicNetEarning?: number;
  platformRevenue?: number;
  payMode?: string;
  collectedBy?: string;
  onlineCollectedAmount?: number;
  cashCollectedAmount?: number;
  direction?: "platform_owes_mechanic" | "mechanic_owes_platform" | string;
  balanceDue?: number;
  status?: "upfront_settled" | "pending" | "settled" | string;
  chargeBreakdown?: ChargeBreakdownDoc;
  completedAt?: string;
  settledAt?: string | null;
  settlementNote?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface TrackJobPaymentRecord {
  id: string;
  jobId?: string;
  orderId?: string;
  serviceName?: string;
  userName?: string;
  mechanicName?: string;
  payMode?: string;
  upfrontAmount?: number;
  upfrontPayMode?: string;
  finalAmount?: number;
  finalCalculatedAmount?: number;
  finalPayMode?: string;
  amount?: number;
  arrivalCharges?: number;
  fixCharges?: number;
  perHourCharges?: number;
  hoursWorked?: number;
  perHourTotal?: number;
  currency?: string;
  paymentStage?: string;
  stripePaymentIntentId?: string;
  finalStripePaymentIntentId?: string;
}

interface MechanicTransactionRecord {
  txId: string;
  mechanicOwnerId: string;
  mechanicName?: string;
  performedById?: string;
  userId?: string;
  userName?: string;
  type: string;
  paymentStage?: string;
  direction: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  jobId?: string;
  orderId?: string;
  serviceName?: string;
  payMode?: string;
  currency?: string;
  status?: string;
  note?: string;
  ruleSnapshot?: RuleInfo;
  chargeBreakdown?: ChargeBreakdownDoc;
  createdAt?: unknown;
}

type ActiveTab = "jobs" | "ledger";
type JobStatusFilter = "all" | "upfront_settled" | "pending" | "settled";
type LabourModeFilter = "all" | "online" | "cash" | "bargained";
type LedgerTypeFilter =
  | "all"
  | "commission"
  | "income"
  | "penalty"
  | "withdrawal"
  | "dues_payment";

function formatRule(rule?: RuleInfo | null): string {
  if (!rule) return "—";
  if (rule.codNoAdminCharges || rule.source === "cod_exempt") {
    return "0% (COD Exempt)";
  }
  const rate = Number(rule.rate || 0);
  if (rule.source === "none" || rate <= 0) return "0%";
  return rule.type === "flat" ? `$${rate.toFixed(2)} flat` : `${rate}%`;
}

function formatFirestoreDate(val: unknown): string {
  if (!val) return "";
  if (typeof val === "string") {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? val : d.toLocaleString();
  }
  if (
    typeof val === "object" &&
    val !== null &&
    "toDate" in val &&
    typeof (val as { toDate: () => Date }).toDate === "function"
  ) {
    return (val as { toDate: () => Date }).toDate().toLocaleString();
  }
  return "";
}

function normalizeAdminNote(note?: string): string {
  if (!note) return "";
  return note
    .replace(/Platform commission/gi, "Platform Charges")
    .replace(/Admin Charges/gi, "Platform Charges")
    .replace(/Commission/gi, "Platform Charges")
    .replace(/Per-Hour charges/gi, "Labour Charge")
    .replace(/Per-Hour Charges/gi, "Labour Charge");
}

function getLedgerTypeLabel(type: string): string {
  if (type === "commission") return "PLATFORM CHARGES";
  return type.replace(/_/g, " ").toUpperCase();
}

function getStageLabel(stage?: string): string {
  switch (stage) {
    case "arrival_upfront":
      return "Arrival (Upfront)";
    case "fix_upfront":
      return "Fix Charges (Upfront)";
    case "per_hour_final":
      return "Labour Charge (Final)";
    default:
      return stage ? stage.replace(/_/g, " ") : "—";
  }
}

export default function AdminChargesManager() {
  const auth = useAuth();
  const adminLabel = auth?.user?.email || auth?.user?.uid || "admin";

  const [settlements, setSettlements] = useState<JobSettlementRecord[]>([]);
  const [trackingMap, setTrackingMap] = useState<
    Record<string, TrackJobPaymentRecord>
  >({});
  const [transactions, setTransactions] = useState<MechanicTransactionRecord[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>("jobs");
  const [statusFilter, setStatusFilter] = useState<JobStatusFilter>("all");
  const [labourModeFilter, setLabourModeFilter] =
    useState<LabourModeFilter>("all");
  const [ledgerTypeFilter, setLedgerTypeFilter] =
    useState<LedgerTypeFilter>("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let loadedSettlements = false;
    let loadedTracking = false;
    let loadedTx = false;
    const maybeDone = () => {
      if (loadedSettlements && loadedTracking && loadedTx) {
        setLoading(false);
      }
    };

    const unsubSettlements = onSnapshot(
      collection(db, "jobSettlements"),
      (snap) => {
        const list = snap.docs.map(
          (d) => ({ ...(d.data() as JobSettlementRecord), id: d.id })
        );
        list.sort((a, b) => {
          const aTime =
            a.completedAt || formatFirestoreDate(a.updatedAt) || "";
          const bTime =
            b.completedAt || formatFirestoreDate(b.updatedAt) || "";
          return bTime.localeCompare(aTime);
        });
        setSettlements(list);
        loadedSettlements = true;
        maybeDone();
      },
      (err) => {
        console.error("jobSettlements listener error:", err);
        toast.error("Could not load jobSettlements.");
        loadedSettlements = true;
        maybeDone();
      }
    );

    const unsubTracking = onSnapshot(
      collection(db, "trackjobspayment"),
      (snap) => {
        const map: Record<string, TrackJobPaymentRecord> = {};
        snap.docs.forEach((d) => {
          const cleanId = d.id.replace(/^#/, "");
          map[cleanId] = { ...(d.data() as TrackJobPaymentRecord), id: d.id };
        });
        setTrackingMap(map);
        loadedTracking = true;
        maybeDone();
      },
      (err) => {
        console.error("trackjobspayment listener error:", err);
        loadedTracking = true;
        maybeDone();
      }
    );

    const unsubTx = onSnapshot(
      query(
        collection(db, "mechanicTransactions"),
        orderBy("createdAt", "desc")
      ),
      (snap) => {
        const list = snap.docs.map(
          (d) =>
            ({
              ...(d.data() as MechanicTransactionRecord),
              txId: d.id,
            }) as MechanicTransactionRecord
        );
        setTransactions(list);
        loadedTx = true;
        maybeDone();
      },
      (err) => {
        console.error("mechanicTransactions listener error:", err);
        loadedTx = true;
        maybeDone();
      }
    );

    return () => {
      unsubSettlements();
      unsubTracking();
      unsubTx();
    };
  }, []);

  const enrichedRows = useMemo(() => {
    return settlements.map((r) => {
      const cleanId = r.id.replace(/^#/, "");
      const track = trackingMap[cleanId];
      const bd = r.chargeBreakdown || {};

      const upfrontAmount = roundMoney(
        Number(
          r.upfrontAmount ??
            track?.upfrontAmount ??
            bd.upfrontAmount ??
            bd.arrivalCharges ??
            0
        )
      );
      const upfrontPayMode = (
        r.upfrontPayMode ||
        track?.upfrontPayMode ||
        r.payMode ||
        track?.payMode ||
        "online"
      ).toLowerCase();
      const upfrontAdminCharges = roundMoney(
        Number(r.upfrontCommission ?? 0)
      );

      const labourAmount = roundMoney(
        Number(
          r.finalAmount ??
            track?.finalAmount ??
            bd.agreedPerHourAmount ??
            bd.finalAmount ??
            0
        )
      );
      const calculatedLabourAmount = roundMoney(
        Number(
          track?.finalCalculatedAmount ??
            bd.perHourTotal ??
            track?.perHourTotal ??
            labourAmount
        )
      );
      const hoursWorked = Number(bd.hoursWorked ?? track?.hoursWorked ?? 0);
      const hourlyRate = Number(
        bd.perHourCharges ?? track?.perHourCharges ?? 0
      );
      const isBargained =
        labourAmount > 0 &&
        calculatedLabourAmount > 0 &&
        Math.abs(labourAmount - calculatedLabourAmount) > 0.009;

      const labourPayMode = (
        r.finalPayMode ||
        track?.finalPayMode ||
        (r.payMode === "cash" ? "cash" : "")
      ).toLowerCase();
      const isLabourCod =
        labourPayMode === "cash" ||
        labourPayMode === "cod" ||
        r.finalCommissionRule?.codNoAdminCharges === true;
      const labourAdminCharges = isLabourCod
        ? 0
        : roundMoney(Number(r.finalCommission ?? 0));

      const totalAdminCharges = roundMoney(
        Number(
          r.mechanicCommission ?? upfrontAdminCharges + labourAdminCharges
        )
      );
      const totalJobValue = roundMoney(
        Number(r.workOrderAmount ?? upfrontAmount + labourAmount)
      );
      const onlineCollected = roundMoney(
        Number(
          r.onlineCollectedAmount ??
            (upfrontPayMode === "online" ? upfrontAmount : 0) +
              (!isLabourCod && labourPayMode === "online" ? labourAmount : 0)
        )
      );
      const cashCollected = roundMoney(
        Number(r.cashCollectedAmount ?? Math.max(0, totalJobValue - onlineCollected))
      );

      return {
        raw: r,
        cleanId,
        track,
        upfrontAmount,
        upfrontPayMode,
        upfrontAdminCharges,
        labourAmount,
        calculatedLabourAmount,
        hoursWorked,
        hourlyRate,
        isBargained,
        labourPayMode,
        isLabourCod,
        labourAdminCharges,
        totalAdminCharges,
        totalJobValue,
        onlineCollected,
        cashCollected,
      };
    });
  }, [settlements, trackingMap]);

  const summary = useMemo(() => {
    let totalAdminCharges = 0;
    let totalUpfrontAdmin = 0;
    let totalLabourAdmin = 0;
    let totalJobVolume = 0;
    let totalOnline = 0;
    let totalCash = 0;
    let bargainedCount = 0;
    let codExemptCount = 0;

    for (const row of enrichedRows) {
      totalAdminCharges += row.totalAdminCharges;
      totalUpfrontAdmin += row.upfrontAdminCharges;
      totalLabourAdmin += row.labourAdminCharges;
      totalJobVolume += row.totalJobValue;
      totalOnline += row.onlineCollected;
      totalCash += row.cashCollected;
      if (row.isBargained) bargainedCount += 1;
      if (row.labourAmount > 0 && row.isLabourCod) codExemptCount += 1;
    }

    return {
      jobs: enrichedRows.length,
      totalAdminCharges: roundMoney(totalAdminCharges),
      totalUpfrontAdmin: roundMoney(totalUpfrontAdmin),
      totalLabourAdmin: roundMoney(totalLabourAdmin),
      totalJobVolume: roundMoney(totalJobVolume),
      totalOnline: roundMoney(totalOnline),
      totalCash: roundMoney(totalCash),
      bargainedCount,
      codExemptCount,
    };
  }, [enrichedRows]);

  const visibleJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRows.filter((item) => {
      const r = item.raw;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (labourModeFilter === "online" && (item.labourAmount <= 0 || item.isLabourCod)) {
        return false;
      }
      if (labourModeFilter === "cash" && (item.labourAmount <= 0 || !item.isLabourCod)) {
        return false;
      }
      if (labourModeFilter === "bargained" && !item.isBargained) {
        return false;
      }
      if (!q) return true;
      return [
        r.orderId,
        r.jobId,
        r.workshopName,
        r.technicianName,
        r.customerName,
        r.selectedService,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [enrichedRows, statusFilter, labourModeFilter, search]);

  const visibleTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (ledgerTypeFilter !== "all" && tx.type !== ledgerTypeFilter) {
        return false;
      }
      if (!q) return true;
      return [
        tx.orderId,
        tx.jobId,
        tx.mechanicName,
        tx.userName,
        tx.serviceName,
        tx.note,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [transactions, ledgerTypeFilter, search]);

  const markSettled = async (ids: string[], label: string) => {
    if (ids.length === 0 || busy) return;
    const note = window.prompt(
      `Mark ${ids.length} job settlement(s) as settled for ${label}?\nOptional payout/reference note:`,
      ""
    );
    if (note === null) return;
    setBusy(true);
    try {
      const settledAt = new Date().toISOString();
      const batch = writeBatch(db);
      ids.forEach((id) => {
        batch.update(doc(db, "jobSettlements", id), {
          status: "settled",
          settledAt,
          settledBy: adminLabel,
          settlementNote: note.trim() || null,
        });
      });
      await batch.commit();
      toast.success("Settlement marked as settled.");
    } catch (err: unknown) {
      console.error(err);
      toast.error(
        err instanceof Error ? err.message : "Failed to mark settlement."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F96176]">
            <BadgeDollarSign size={14} />
            <span>Platform Revenue &amp; Charges</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mt-1">
            Platform Charges &amp; Job Breakdown
          </h1>
          <p className="text-sm text-gray-500 mt-1 max-w-3xl">
            Live breakdown of upfront Arrival/Fix payments (Stripe + Stage 1
            Platform Charges) and completion Labour Charge settlements (Online vs
            COD exempt, plus driver-mechanic bargained amounts).
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white border border-gray-200 p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab("jobs")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === "jobs"
                ? "bg-[#F96176] text-white shadow-sm"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Job Breakdown ({enrichedRows.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("ledger")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === "ledger"
                ? "bg-[#F96176] text-white shadow-sm"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Wallet Ledger ({transactions.length})
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <KpiCard
          label="Total Platform Charges"
          value={money(summary.totalAdminCharges)}
          sub={`${summary.jobs} jobs tracked`}
          tone="green"
        />
        <KpiCard
          label="Upfront Platform Charges"
          value={money(summary.totalUpfrontAdmin)}
          sub="Arrival / Fix (Stripe)"
          tone="rose"
        />
        <KpiCard
          label="Labour Platform Charges"
          value={money(summary.totalLabourAdmin)}
          sub={`${summary.codExemptCount} COD job(s) $0`}
          tone="sky"
        />
        <KpiCard
          label="Total Job Volume"
          value={money(summary.totalJobVolume)}
          sub={`${summary.bargainedCount} bargained`}
        />
        <KpiCard
          label="Online Collected"
          value={money(summary.totalOnline)}
          sub="Held via Stripe"
        />
        <KpiCard
          label="COD Cash Collected"
          value={money(summary.totalCash)}
          sub="Direct cash to mechanic"
          tone="amber"
        />
      </div>

      {/* Main Panel */}
      <section className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 mr-auto">
            {activeTab === "jobs" ? (
              <Receipt size={16} className="text-[#F96176]" />
            ) : (
              <Tag size={16} className="text-[#58BB87]" />
            )}
            <h2 className="text-sm font-bold text-gray-900">
              {activeTab === "jobs"
                ? "Two-Stage Job Charges & Platform Charges"
                : "Mechanic Wallet & Platform Charges Ledger"}
            </h2>
          </div>

          <div className="relative">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order #, workshop, service..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-gray-200 text-xs w-56 focus:outline-none focus:ring-2 focus:ring-[#F96176]/25"
            />
          </div>

          {activeTab === "jobs" ? (
            <>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as JobStatusFilter)
                }
                className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white"
              >
                <option value="all">All statuses</option>
                <option value="upfront_settled">Upfront Paid</option>
                <option value="pending">Pending Settlement</option>
                <option value="settled">Settled</option>
              </select>

              <select
                value={labourModeFilter}
                onChange={(e) =>
                  setLabourModeFilter(e.target.value as LabourModeFilter)
                }
                className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white"
              >
                <option value="all">All Labour modes</option>
                <option value="online">Labour: Online</option>
                <option value="cash">Labour: COD (Cash)</option>
                <option value="bargained">Labour: Bargained Only</option>
              </select>
            </>
          ) : (
            <select
              value={ledgerTypeFilter}
              onChange={(e) =>
                setLedgerTypeFilter(e.target.value as LedgerTypeFilter)
              }
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs bg-white"
            >
              <option value="all">All transaction types</option>
              <option value="commission">Platform Charges</option>
              <option value="income">Job Income</option>
              <option value="penalty">Penalties</option>
              <option value="withdrawal">Withdrawals</option>
              <option value="dues_payment">Dues Payments</option>
            </select>
          )}
        </div>

        {loading ? (
          <div className="py-14 flex justify-center text-gray-400">
            <RefreshCw size={20} className="animate-spin" />
          </div>
        ) : activeTab === "jobs" ? (
          visibleJobs.length === 0 ? (
            <p className="px-4 py-10 text-sm text-gray-500 text-center">
              No job charge records match the selected filters.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 text-gray-500 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="text-left py-2.5 px-4">Job & Customer</th>
                    <th className="text-left py-2.5 px-4">Workshop / Tech</th>
                    <th className="text-left py-2.5 px-4">
                      Stage 1 · Upfront
                    </th>
                    <th className="text-left py-2.5 px-4">
                      Stage 2 · Labour Charge
                    </th>
                    <th className="text-right py-2.5 px-4">Total Value</th>
                    <th className="text-right py-2.5 px-4">
                      Platform Charges
                    </th>
                    <th className="text-left py-2.5 px-4">Balance / Status</th>
                    <th className="py-2.5 px-4" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {visibleJobs.map((item) => {
                    const r = item.raw;
                    const currency = r.currency || "USD";
                    const stageLabel =
                      r.upfrontType === "fix" ? "Fix Charges" : "Arrival Charges";

                    return (
                      <tr
                        key={r.id}
                        className="hover:bg-gray-50/70 align-top"
                      >
                        <td className="py-3 px-4">
                          <div className="font-bold text-gray-900">
                            #{r.orderId || item.cleanId}
                          </div>
                          <div className="text-gray-700 font-medium">
                            {r.selectedService || "—"}
                          </div>
                          {r.customerName ? (
                            <div className="text-[11px] text-gray-500">
                              Driver: {r.customerName}
                            </div>
                          ) : null}
                          <div className="text-[10px] text-gray-400 mt-0.5">
                            {r.completedAt
                              ? new Date(r.completedAt).toLocaleString()
                              : formatFirestoreDate(r.updatedAt)}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-semibold text-gray-900">
                            {r.workshopName || r.workshopOwnerId}
                          </div>
                          {r.technicianName &&
                          r.technicianName !== r.workshopName ? (
                            <div className="text-[11px] text-gray-500">
                              Tech: {r.technicianName}
                            </div>
                          ) : null}
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-semibold text-gray-900">
                            {money(item.upfrontAmount, currency)}{" "}
                            <span className="inline-block px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 text-[10px] font-medium">
                              {stageLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-500 mt-0.5">
                            Mode:{" "}
                            <span className="font-semibold uppercase text-gray-700">
                              {item.upfrontPayMode}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#F96176] font-semibold mt-0.5">
                            Platform Charges #1:{" "}
                            {money(item.upfrontAdminCharges, currency)} (
                            {formatRule(r.upfrontCommissionRule)})
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          {item.labourAmount > 0 ? (
                            <>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-gray-900">
                                  Labour Charge:{" "}
                                  {money(item.labourAmount, currency)}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    item.isLabourCod
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-sky-100 text-sky-800"
                                  }`}
                                >
                                  {item.isLabourCod ? "COD (Cash)" : "Online"}
                                </span>
                                {item.isBargained ? (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                                    Bargained
                                  </span>
                                ) : null}
                              </div>

                              {item.isBargained ? (
                                <div className="text-[11px] text-purple-700 mt-0.5">
                                  Calculated:{" "}
                                  <span className="line-through">
                                    {money(
                                      item.calculatedLabourAmount,
                                      currency
                                    )}
                                  </span>{" "}
                                  → Agreed Labour Charge:{" "}
                                  <span className="font-semibold">
                                    {money(item.labourAmount, currency)}
                                  </span>
                                </div>
                              ) : item.hoursWorked > 0 ? (
                                <div className="text-[11px] text-gray-500 mt-0.5">
                                  {item.hoursWorked.toFixed(1)}h ×{" "}
                                  {money(item.hourlyRate, currency)}/hr
                                </div>
                              ) : null}

                              <div
                                className={`text-[11px] font-semibold mt-0.5 ${
                                  item.isLabourCod
                                    ? "text-emerald-700"
                                    : "text-[#F96176]"
                                }`}
                              >
                                {item.isLabourCod
                                  ? "Platform Charges #2: $0.00 (COD Exempt)"
                                  : `Platform Charges #2: ${money(
                                      item.labourAdminCharges,
                                      currency
                                    )} (${formatRule(
                                      r.finalCommissionRule
                                    )})`}
                              </div>
                            </>
                          ) : (
                            <span className="text-gray-400">
                              {r.status === "upfront_settled"
                                ? "Awaiting completion"
                                : "No Labour Charge ($0)"}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-semibold text-gray-900">
                          {money(item.totalJobValue, currency)}
                          <div className="text-[10px] font-normal text-gray-400">
                            Net:{" "}
                            {money(
                              Number(
                                r.mechanicNetEarning ??
                                  item.totalJobValue - item.totalAdminCharges
                              ),
                              currency
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="font-bold text-[#58BB87]">
                            {money(item.totalAdminCharges, currency)}
                          </div>
                          <div className="text-[10px] text-gray-400">
                            {formatRule(r.mechanicCommissionRule)}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          {r.status === "settled" ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 size={12} /> Settled
                            </span>
                          ) : r.status === "upfront_settled" ? (
                            <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                              <Clock size={12} /> Upfront Settled
                            </span>
                          ) : r.direction === "platform_owes_mechanic" ? (
                            <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                              <ArrowUpRight size={12} /> Pay{" "}
                              {money(Number(r.balanceDue || 0), currency)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                              <ArrowDownLeft size={12} /> Collect{" "}
                              {money(Number(r.balanceDue || 0), currency)}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right max-w-[180px]">
                          {r.status === "pending" ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                markSettled(
                                  [r.id],
                                  `#${r.orderId || item.cleanId}`
                                )
                              }
                              className="px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50 font-semibold disabled:opacity-50"
                            >
                              Mark settled
                            </button>
                          ) : r.status === "settled" && r.settlementNote ? (
                            <p
                              title={r.settlementNote}
                              className="text-[11px] text-gray-500 line-clamp-2 text-right break-words"
                            >
                              {r.settlementNote}
                            </p>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : visibleTransactions.length === 0 ? (
          <p className="px-4 py-10 text-sm text-gray-500 text-center">
            No mechanic wallet transactions match the selected filters.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-gray-500 uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="text-left py-2.5 px-4">Type & Stage</th>
                  <th className="text-left py-2.5 px-4">Workshop / Job</th>
                  <th className="text-left py-2.5 px-4">Note</th>
                  <th className="text-left py-2.5 px-4">Pay Mode</th>
                  <th className="text-right py-2.5 px-4">Amount</th>
                  <th className="text-right py-2.5 px-4">Wallet After</th>
                  <th className="text-left py-2.5 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleTransactions.map((tx) => {
                  const isCredit = tx.direction === "credit";
                  const isCash = tx.direction === "cash_collected";
                  const currency = tx.currency || "USD";

                  return (
                    <tr
                      key={tx.txId}
                      className="hover:bg-gray-50/70 align-top"
                    >
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            tx.type === "commission"
                              ? "bg-rose-100 text-[#F96176]"
                              : tx.type === "income"
                              ? "bg-emerald-100 text-emerald-700"
                              : tx.type === "penalty"
                              ? "bg-red-100 text-red-700"
                              : "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {getLedgerTypeLabel(tx.type)}
                        </span>
                        <div className="text-[11px] text-gray-500 mt-1">
                          {getStageLabel(tx.paymentStage)}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-gray-900">
                          {tx.mechanicName || tx.mechanicOwnerId}
                        </div>
                        <div className="text-[11px] text-gray-500">
                          {tx.orderId ? `#${tx.orderId}` : tx.jobId || "—"}{" "}
                          {tx.serviceName ? `· ${tx.serviceName}` : ""}
                        </div>
                      </td>

                      <td className="py-3 px-4 max-w-xs text-gray-600">
                        {normalizeAdminNote(tx.note) || "—"}
                      </td>

                      <td className="py-3 px-4">
                        <span className="uppercase font-semibold text-gray-700">
                          {tx.payMode || "—"}
                        </span>
                      </td>

                      <td
                        className={`py-3 px-4 text-right font-bold ${
                          isCash
                            ? "text-amber-700"
                            : isCredit
                            ? "text-emerald-600"
                            : "text-[#F96176]"
                        }`}
                      >
                        {isCash ? "" : isCredit ? "+" : "-"}
                        {money(tx.amount, currency)}
                      </td>

                      <td className="py-3 px-4 text-right text-gray-700">
                        {money(tx.balanceAfter, currency)}
                      </td>

                      <td className="py-3 px-4 text-[11px] text-gray-500 whitespace-nowrap">
                        {formatFirestoreDate(tx.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "green" | "rose" | "sky" | "amber";
}) {
  const accent =
    tone === "green"
      ? "text-[#58BB87]"
      : tone === "rose"
      ? "text-[#F96176]"
      : tone === "sky"
      ? "text-sky-700"
      : tone === "amber"
      ? "text-amber-700"
      : "text-gray-900";

  return (
    <div className="bg-white rounded-2xl border border-gray-200 px-4 py-3.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
        {label}
      </div>
      <div className={`text-xl font-black mt-1 ${accent}`}>{value}</div>
      {sub ? <div className="text-[11px] text-gray-500 mt-0.5">{sub}</div> : null}
    </div>
  );
}
