/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiCamera,
  FiCheck,
  FiCheckCircle,
  FiEdit2,
  FiEye,
  FiFileText,
  FiPlus,
  FiRefreshCw,
  FiTrash2,
  FiUploadCloud,
  FiX,
  FiZap,
} from "react-icons/fi";
import type { ExtractedRecordPayload } from "@/app/api/records/extract-from-document/route";

export interface VehicleHint {
  id: string;
  vehicleNumber: string;
  vehicleType?: string;
  companyName?: string;
  engineName?: string;
  vin?: string;
  currentMiles?: string | number;
  hoursReading?: string | number;
}

export interface ServiceHint {
  sId: string;
  sName: string;
  vType?: string;
  subServices?: string[];
}

export interface AiReviewedRecordDraft {
  id: string;
  file: File;
  fileType: "pdf" | "image";
  previewUrl: string;
  included: boolean;
  confidence: "high" | "medium" | "low";
  warnings: string[];
  reviewReasons: string[];
  vehicleId: string;
  extractedVehicleNumber: string;
  date: string;
  aiHasValidDate: boolean;
  aiExtractedMiles: string;
  aiExtractedHours: string;
  miles: string;
  hours: string;
  workshopName: string;
  invoice: string;
  invoiceAmount: string;
  paymentStatus: "Unpaid" | "Partially Paid" | "Paid";
  paidAmount: string;
  paymentMethod: string;
  matchedServices: Array<{
    sId: string;
    sName: string;
    subServices: string[];
  }>;
  otherServiceName: string;
  description: string;
}

interface AutoSavedSummaryItem {
  id: string;
  fileName: string;
  vehicleLabel: string;
  date: string;
  invoice: string;
  invoiceAmount: string;
  paymentStatus: "Unpaid" | "Partially Paid" | "Paid";
}

interface QueuedFileItem {
  id: string;
  file: File;
  fileType: "pdf" | "image";
  previewUrl: string;
  status: "pending" | "extracting" | "ready" | "error";
  error?: string;
}

interface AiRecordUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  getIdToken: () => Promise<string | null>;
  vehicles: VehicleHint[];
  services: ServiceHint[];
  workshops: string[];
  existingInvoices?: string[];
  isSaving?: boolean;
  saveProgressText?: string;
  onConfirmSaveAll: (
    drafts: AiReviewedRecordDraft[],
    options?: { isAutoSave?: boolean }
  ) => Promise<{ savedIds: string[]; failedNames: string[] }>;
  onOpenInManualForm?: (draft: AiReviewedRecordDraft) => void;
}

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
const EXTRACTION_CONCURRENCY = 2;
const DRY_VAN_EXCLUDED_SERVICES = [
  "Engine Oil Filter",
  "Steer Tires",
  "Drive Tires",
  "Oil Filter",
  "DPF Filter",
  "Engine Oil",
  "Trailer Reefer Oil Filter",
];

function isDryVan(v?: VehicleHint | null): boolean {
  if (!v) return false;
  const c = (v.companyName || "").trim().toUpperCase();
  const e = (v.engineName || "").trim().toUpperCase();
  return c === "DRY VAN" || e === "DRY VAN";
}

function isSupportedFile(file: File): { ok: boolean; type: "pdf" | "image" } {
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    return { ok: true, type: "pdf" };
  }
  if (mime.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(name)) {
    return { ok: true, type: "image" };
  }
  return { ok: false, type: "image" };
}

function isValidPastOrTodayMmDdYyyy(dateStr: string): boolean {
  const m = dateStr.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return false;
  const mm = Number(m[1]);
  const dd = Number(m[2]);
  const yyyy = Number(m[3]);
  const dt = new Date(yyyy, mm - 1, dd);
  if (
    isNaN(dt.getTime()) ||
    dt.getMonth() !== mm - 1 ||
    dt.getDate() !== dd ||
    dt.getFullYear() !== yyyy
  ) {
    return false;
  }
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  return dt <= today;
}

function evaluateAutoSaveEligibility(
  draft: AiReviewedRecordDraft,
  ctx: {
    vehicles: VehicleHint[];
    services: ServiceHint[];
    existingInvoiceSet: Set<string>;
    batchInvoiceSet: Set<string>;
  }
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];

  if (draft.confidence !== "high") {
    reasons.push(`AI confidence is ${draft.confidence} (requires high)`);
  }
  if (draft.warnings.length > 0) {
    reasons.push("Has extraction warnings to verify");
  }

  const matchedVeh = draft.vehicleId
    ? ctx.vehicles.find((v) => v.id === draft.vehicleId)
    : undefined;
  if (!matchedVeh) {
    reasons.push("Fleet vehicle could not be auto-matched");
  }

  if (!draft.aiHasValidDate || !isValidPastOrTodayMmDdYyyy(draft.date)) {
    reasons.push("Valid service date (MM-DD-YYYY) missing in document");
  }

  if (!draft.workshopName.trim()) {
    reasons.push("Workshop / shop name is missing");
  }

  const invClean = draft.invoice.trim();
  if (!invClean) {
    reasons.push("Invoice number is missing");
  } else {
    const invLower = invClean.toLowerCase();
    if (
      ctx.existingInvoiceSet.has(invLower) ||
      ctx.batchInvoiceSet.has(invLower)
    ) {
      reasons.push(`Duplicate invoice #${invClean}`);
    }
  }

  const amtNum = parseFloat(
    String(draft.invoiceAmount || "").replace(/[^0-9.-]+/g, "")
  );
  if (!Number.isFinite(amtNum) || amtNum <= 0) {
    reasons.push("Invoice amount is missing or $0");
  }

  const hasCatalogService = draft.matchedServices.length > 0;
  const hasOtherService = draft.otherServiceName.trim().length > 0;
  if (!hasCatalogService && !hasOtherService) {
    reasons.push("No service matched from catalog");
  }

  // Sub-service completeness check
  draft.matchedServices.forEach((ms) => {
    const cat = ctx.services.find((s) => s.sId === ms.sId);
    if ((cat?.subServices?.length || 0) > 0 && ms.subServices.length === 0) {
      reasons.push(`Sub-service missing for "${ms.sName}"`);
    }
  });

  // Lower reading check on non-Dry Van vehicles
  if (matchedVeh && !isDryVan(matchedVeh)) {
    const vehTypeLower = (matchedVeh.vehicleType || "").toLowerCase();
    if (vehTypeLower === "truck" && draft.aiExtractedMiles) {
      const prevMiles = Number(matchedVeh.currentMiles || 0);
      const nextMiles = Number(draft.miles || 0);
      if (prevMiles > 0 && nextMiles > 0 && nextMiles < prevMiles) {
        reasons.push(
          `Detected miles (${nextMiles}) is lower than current vehicle miles (${prevMiles})`
        );
      }
    } else if (vehTypeLower === "trailer" && draft.aiExtractedHours) {
      const prevHours = Number(matchedVeh.hoursReading || 0);
      const nextHours = Number(draft.hours || 0);
      if (prevHours > 0 && nextHours > 0 && nextHours < prevHours) {
        reasons.push(
          `Detected hours (${nextHours}) is lower than current vehicle hours (${prevHours})`
        );
      }
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}

export default function AiRecordUploadModal({
  isOpen,
  onClose,
  getIdToken,
  vehicles,
  services,
  workshops,
  existingInvoices = [],
  isSaving = false,
  saveProgressText = "",
  onConfirmSaveAll,
  onOpenInManualForm,
}: AiRecordUploadModalProps) {
  const [step, setStep] = useState<"upload" | "review" | "done">("upload");
  const [autoSaveComplete, setAutoSaveComplete] = useState(true);
  const [queue, setQueue] = useState<QueuedFileItem[]>([]);
  const [drafts, setDrafts] = useState<AiReviewedRecordDraft[]>([]);
  const [autoSavedItems, setAutoSavedItems] = useState<AutoSavedSummaryItem[]>(
    []
  );
  const [isExtracting, setIsExtracting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    url: string;
    fileType: "pdf" | "image";
  } | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const urlsRef = useRef<Set<string>>(new Set());

  const existingInvoiceSet = useMemo(
    () =>
      new Set(
        existingInvoices
          .map((inv) => inv.trim().toLowerCase())
          .filter(Boolean)
      ),
    [existingInvoices]
  );

  useEffect(() => {
    const trackedUrls = urlsRef.current;
    return () => {
      trackedUrls.forEach((u) => URL.revokeObjectURL(u));
      trackedUrls.clear();
    };
  }, []);

  if (!isOpen) return null;

  const createTrackedUrl = (file: File) => {
    const u = URL.createObjectURL(file);
    urlsRef.current.add(u);
    return u;
  };

  const revokeTrackedUrl = (url: string) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    urlsRef.current.delete(url);
  };

  const resetAll = () => {
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current.clear();
    setStep("upload");
    setQueue([]);
    setDrafts([]);
    setAutoSavedItems([]);
    setIsExtracting(false);
    setPreviewDoc(null);
  };

  const handleClose = () => {
    if (isExtracting || isSaving) return;
    resetAll();
    onClose();
  };

  const addFilesToQueue = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;

    const accepted: QueuedFileItem[] = [];
    for (const file of incoming) {
      const check = isSupportedFile(file);
      if (!check.ok) {
        toast.error(`Unsupported file skipped: ${file.name}`);
        continue;
      }
      if (file.size === 0) {
        toast.error(`Empty file skipped: ${file.name}`);
        continue;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        toast.error(`${file.name} exceeds the 15 MB limit.`);
        continue;
      }
      const duplicate = queue.some(
        (q) =>
          q.file.name === file.name &&
          q.file.size === file.size &&
          q.file.lastModified === file.lastModified
      );
      if (duplicate) continue;

      accepted.push({
        id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        fileType: check.type,
        previewUrl: createTrackedUrl(file),
        status: "pending",
      });
    }

    if (accepted.length > 0) {
      setQueue((prev) => [...prev, ...accepted]);
    }
  };

  const removeQueueItem = (itemId: string) => {
    if (isExtracting || isSaving) return;
    const target = queue.find((q) => q.id === itemId);
    if (target) revokeTrackedUrl(target.previewUrl);
    setQueue((prev) => prev.filter((q) => q.id !== itemId));
    setDrafts((prev) => prev.filter((d) => d.id !== itemId));
  };

  const buildDraftFromExtracted = (
    item: QueuedFileItem,
    extracted: ExtractedRecordPayload
  ): AiReviewedRecordDraft => {
    const matchedVeh = extracted.matchedVehicleId
      ? vehicles.find((v) => v.id === extracted.matchedVehicleId) || null
      : null;

    const vehicleIsDryVan = isDryVan(matchedVeh);
    const vehTypeLower = (matchedVeh?.vehicleType || "").toLowerCase();

    const filteredServices = extracted.matchedServices
      .map((m) => {
        const cat = services.find((s) => s.sId === m.sId);
        if (!cat) return null;
        if (
          matchedVeh &&
          cat.vType &&
          cat.vType.toLowerCase() !== vehTypeLower
        ) {
          return null;
        }
        if (vehicleIsDryVan && DRY_VAN_EXCLUDED_SERVICES.includes(cat.sName)) {
          return null;
        }
        return {
          sId: cat.sId,
          sName: cat.sName,
          subServices: Array.isArray(m.subServices) ? m.subServices : [],
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    let resolvedMiles = extracted.miles || "";
    let resolvedHours = extracted.hours || "";
    if (vehicleIsDryVan) {
      resolvedMiles = "";
      resolvedHours = "";
    } else if (
      vehTypeLower === "truck" &&
      !resolvedMiles &&
      matchedVeh?.currentMiles
    ) {
      const val = String(matchedVeh.currentMiles);
      if (val !== "0") resolvedMiles = val;
    } else if (
      vehTypeLower === "trailer" &&
      !resolvedHours &&
      matchedVeh?.hoursReading
    ) {
      const val = String(matchedVeh.hoursReading);
      if (val !== "0") resolvedHours = val;
    }

    const payStatus =
      extracted.paymentStatus === "Paid" ||
      extracted.paymentStatus === "Partially Paid"
        ? extracted.paymentStatus
        : "Unpaid";

    return {
      id: item.id,
      file: item.file,
      fileType: item.fileType,
      previewUrl: item.previewUrl,
      included: true,
      confidence: extracted.confidence || "medium",
      warnings: Array.isArray(extracted.warnings) ? extracted.warnings : [],
      reviewReasons: [],
      vehicleId: matchedVeh?.id || "",
      extractedVehicleNumber: extracted.extractedVehicleNumber || "",
      date: extracted.date || "",
      aiHasValidDate: Boolean(extracted.date),
      aiExtractedMiles: extracted.miles || "",
      aiExtractedHours: extracted.hours || "",
      miles: resolvedMiles,
      hours: resolvedHours,
      workshopName: extracted.workshopName || "",
      invoice: (extracted.invoice || "").slice(0, 15),
      invoiceAmount: extracted.invoiceAmount || "",
      paymentStatus: payStatus,
      paidAmount:
        payStatus === "Paid"
          ? extracted.paidAmount || extracted.invoiceAmount || ""
          : payStatus === "Partially Paid"
          ? extracted.paidAmount || ""
          : "",
      paymentMethod: extracted.paymentMethod || "",
      matchedServices: filteredServices,
      otherServiceName: extracted.otherServiceName || "",
      description: extracted.description || "",
    };
  };

  const extractSingleItem = async (
    item: QueuedFileItem,
    idToken: string
  ): Promise<{ ok: boolean; draft?: AiReviewedRecordDraft; error?: string }> => {
    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id ? { ...q, status: "extracting", error: undefined } : q
      )
    );

    try {
      const payload = new FormData();
      payload.append("file", item.file);
      payload.append("vehicles", JSON.stringify(vehicles));
      payload.append("services", JSON.stringify(services));
      payload.append("workshops", JSON.stringify(workshops));

      const res = await fetch("/api/records/extract-from-document", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        body: payload,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          json?.error || `Failed to extract details from ${item.file.name}.`
        );
      }

      const draft = buildDraftFromExtracted(
        item,
        json.data as ExtractedRecordPayload
      );

      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: "ready" } : q))
      );

      return { ok: true, draft };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to analyze document.";
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: "error", error: msg } : q
        )
      );
      return { ok: false, error: msg };
    }
  };

  const handleExtractQueue = async () => {
    const itemsToProcess = queue.filter(
      (q) => q.status === "pending" || q.status === "error"
    );
    if (itemsToProcess.length === 0) {
      if (drafts.length > 0) setStep("review");
      return;
    }

    setIsExtracting(true);
    let newlyExtracted: AiReviewedRecordDraft[] = [];
    let failCount = 0;

    try {
      const idToken = await getIdToken();
      if (!idToken) {
        throw new Error("Please sign in again to use AI record extraction.");
      }

      const collected: AiReviewedRecordDraft[] = [];
      let cursor = 0;

      const worker = async () => {
        while (cursor < itemsToProcess.length) {
          const nextIdx = cursor++;
          const result = await extractSingleItem(
            itemsToProcess[nextIdx],
            idToken
          );
          if (result.ok && result.draft) {
            collected.push(result.draft);
          } else {
            failCount++;
          }
        }
      };

      const workerCount = Math.min(EXTRACTION_CONCURRENCY, itemsToProcess.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      // Preserve queue ordering
      const byId = new Map(collected.map((d) => [d.id, d]));
      newlyExtracted = itemsToProcess
        .map((item) => byId.get(item.id))
        .filter((d): d is AiReviewedRecordDraft => Boolean(d));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to run AI extraction.";
      toast.error(msg);
      setIsExtracting(false);
      return;
    }

    setIsExtracting(false);

    const combinedDrafts = [...drafts, ...newlyExtracted];
    if (combinedDrafts.length === 0) {
      toast.error("Could not extract any uploaded documents. Check errors above.");
      return;
    }

    if (!autoSaveComplete) {
      setDrafts(combinedDrafts);
      if (failCount > 0) {
        toast.success(
          `Extracted ${newlyExtracted.length} document(s). ${failCount} failed.`
        );
      } else {
        toast.success(
          `Extracted ${newlyExtracted.length} document(s)! Review and confirm.`
        );
      }
      setStep("review");
      return;
    }

    // Confidence-Gated Auto-Save Partitioning
    const batchInvoiceSet = new Set<string>(
      autoSavedItems
        .map((item) => item.invoice.trim().toLowerCase())
        .filter(Boolean)
    );
    const autoSaveCandidates: AiReviewedRecordDraft[] = [];
    const heldForReview: AiReviewedRecordDraft[] = [];

    for (const draft of combinedDrafts) {
      const check = evaluateAutoSaveEligibility(draft, {
        vehicles,
        services,
        existingInvoiceSet,
        batchInvoiceSet,
      });

      if (check.eligible) {
        const invKey = draft.invoice.trim().toLowerCase();
        if (invKey) batchInvoiceSet.add(invKey);
        autoSaveCandidates.push(draft);
      } else {
        heldForReview.push({
          ...draft,
          reviewReasons: check.reasons,
        });
      }
    }

    let newlySavedSummaries: AutoSavedSummaryItem[] = [];
    const failedAutoSaveDrafts: AiReviewedRecordDraft[] = [];

    if (autoSaveCandidates.length > 0) {
      const res = await onConfirmSaveAll(autoSaveCandidates, {
        isAutoSave: true,
      });
      const savedSet = new Set(res.savedIds);

      for (const candidate of autoSaveCandidates) {
        if (savedSet.has(candidate.id)) {
          const matchedVeh = vehicles.find((v) => v.id === candidate.vehicleId);
          newlySavedSummaries.push({
            id: candidate.id,
            fileName: candidate.file.name,
            vehicleLabel: matchedVeh
              ? `${matchedVeh.vehicleNumber}${
                  matchedVeh.companyName ? ` (${matchedVeh.companyName})` : ""
                }`
              : candidate.extractedVehicleNumber || "Vehicle",
            date: candidate.date,
            invoice: candidate.invoice,
            invoiceAmount: candidate.invoiceAmount,
            paymentStatus: candidate.paymentStatus,
          });
          revokeTrackedUrl(candidate.previewUrl);
        } else {
          failedAutoSaveDrafts.push({
            ...candidate,
            reviewReasons: ["Auto-save failed — please review and retry"],
          });
        }
      }

      if (savedSet.size > 0) {
        setQueue((prev) => prev.filter((q) => !savedSet.has(q.id)));
        setAutoSavedItems((prev) => [...prev, ...newlySavedSummaries]);
      }
    }

    const remainingDrafts = [...failedAutoSaveDrafts, ...heldForReview];
    setDrafts(remainingDrafts);

    if (remainingDrafts.length === 0 && failCount === 0) {
      setStep("done");
    } else if (remainingDrafts.length > 0) {
      setStep("review");
    }
  };

  // Draft editing helpers
  const updateDraft = (
    draftId: string,
    updater: (prev: AiReviewedRecordDraft) => AiReviewedRecordDraft
  ) => {
    setDrafts((prev) => prev.map((d) => (d.id === draftId ? updater(d) : d)));
  };

  const handleDraftVehicleChange = (draftId: string, nextVehicleId: string) => {
    const nextVeh = vehicles.find((v) => v.id === nextVehicleId) || null;
    const nextDryVan = isDryVan(nextVeh);
    const nextTypeLower = (nextVeh?.vehicleType || "").toLowerCase();

    updateDraft(draftId, (d) => ({
      ...d,
      vehicleId: nextVehicleId,
      miles: nextDryVan ? "" : d.miles,
      hours: nextDryVan ? "" : d.hours,
      matchedServices: d.matchedServices.filter((ms) => {
        const cat = services.find((s) => s.sId === ms.sId);
        if (!cat) return false;
        if (nextVeh && cat.vType && cat.vType.toLowerCase() !== nextTypeLower) {
          return false;
        }
        if (nextDryVan && DRY_VAN_EXCLUDED_SERVICES.includes(cat.sName)) {
          return false;
        }
        return true;
      }),
    }));
  };

  const handleToggleSubService = (
    draftId: string,
    serviceId: string,
    subName: string
  ) => {
    updateDraft(draftId, (d) => ({
      ...d,
      matchedServices: d.matchedServices.map((ms) => {
        if (ms.sId !== serviceId) return ms;
        const exists = ms.subServices.includes(subName);
        return {
          ...ms,
          subServices: exists
            ? ms.subServices.filter((x) => x !== subName)
            : [...ms.subServices, subName],
        };
      }),
    }));
  };

  const handleAddServiceToDraft = (draftId: string, serviceId: string) => {
    if (!serviceId) return;
    const cat = services.find((s) => s.sId === serviceId);
    if (!cat) return;

    updateDraft(draftId, (d) => {
      if (d.matchedServices.some((m) => m.sId === serviceId)) return d;
      return {
        ...d,
        matchedServices: [
          ...d.matchedServices,
          { sId: cat.sId, sName: cat.sName, subServices: [] },
        ],
      };
    });
  };

  const handleRemoveServiceFromDraft = (draftId: string, serviceId: string) => {
    updateDraft(draftId, (d) => ({
      ...d,
      matchedServices: d.matchedServices.filter((m) => m.sId !== serviceId),
    }));
  };

  const includedDrafts = drafts.filter((d) => d.included);

  const handleConfirmSaveClick = async () => {
    if (includedDrafts.length === 0) {
      toast.error("Select at least one extracted record to save.");
      return;
    }

    for (let i = 0; i < includedDrafts.length; i++) {
      const d = includedDrafts[i];
      const label = d.file.name;
      if (!d.vehicleId) {
        toast.error(`Please select a vehicle for "${label}".`);
        return;
      }
      if (!d.date.trim()) {
        toast.error(`Please enter a valid MM-DD-YYYY date for "${label}".`);
        return;
      }
      if (d.matchedServices.length === 0 && !d.otherServiceName.trim()) {
        toast.error(
          `Please select at least one service (or enter Other Service) for "${label}".`
        );
        return;
      }
    }

    const res = await onConfirmSaveAll(includedDrafts, { isAutoSave: false });
    const savedSet = new Set(res.savedIds);
    if (savedSet.size > 0) {
      setQueue((prev) => prev.filter((q) => !savedSet.has(q.id)));
      setDrafts((prev) => prev.filter((d) => !savedSet.has(d.id)));
    }
    if (res.failedNames.length === 0 && savedSet.size === includedDrafts.length) {
      resetAll();
      onClose();
    }
  };

  const pendingOrErrorCount = queue.filter(
    (q) => q.status === "pending" || q.status === "error"
  ).length;
  const totalReviewAmount = includedDrafts.reduce(
    (sum, d) => sum + (parseFloat(d.invoiceAmount) || 0),
    0
  );
  const paidReviewCount = includedDrafts.filter(
    (d) => d.paymentStatus === "Paid"
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white w-full max-w-5xl max-h-[94vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#58BB87] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <FiZap className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold">
                {step === "upload"
                  ? "Add Records Using AI (Single or Multiple PDFs / Photos)"
                  : step === "done"
                  ? `Auto-Saved ${autoSavedItems.length} Record${
                      autoSavedItems.length === 1 ? "" : "s"
                    }`
                  : `Quick Review & Save (${includedDrafts.length} Pending)`}
              </h3>
              <p className="text-xs text-white/90">
                {step === "upload"
                  ? "Complete & non-duplicate invoices auto-save directly; only incomplete or duplicate items stop for review"
                  : step === "done"
                  ? "All mandatory fields matched with high confidence and zero duplicates — saved directly to your records"
                  : "Review any missing fields, sub-services, or duplicate warnings below and confirm to save"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isExtracting || isSaving}
            className="p-2 text-white/80 hover:text-white hover:bg-white/20 rounded-xl transition cursor-pointer disabled:opacity-50"
          >
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden multi-file inputs */}
        <input
          ref={photoInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFilesToQueue(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={pdfInputRef}
          type="file"
          multiple
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFilesToQueue(e.target.files);
            e.target.value = "";
          }}
        />

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 bg-gray-50/40">
          {step === "upload" ? (
            <>
              {/* Auto-Save Toggle Banner */}
              <div className="bg-white border border-emerald-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-gray-900">
                    Auto-save complete records (skip preview)
                  </p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    When enabled, PDFs with all valid fields, matched services/sub-services, and no duplicate invoice save directly without showing preview.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={autoSaveComplete}
                    disabled={isExtracting || isSaving}
                    onChange={(e) => setAutoSaveComplete(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#58BB87]" />
                </label>
              </div>

              {/* Dropzone & Dual Picker Buttons */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files) {
                    addFilesToQueue(e.dataTransfer.files);
                  }
                }}
                className={`p-5 rounded-2xl border-2 border-dashed transition-all ${
                  isDragging
                    ? "border-[#58BB87] bg-emerald-50/60"
                    : "border-gray-300 bg-white"
                }`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    disabled={isExtracting || isSaving}
                    onClick={() => photoInputRef.current?.click()}
                    className="p-5 rounded-2xl border border-gray-200 hover:border-[#F96176] bg-gray-50/70 hover:bg-rose-50/40 transition-all flex flex-col items-center text-center gap-2.5 cursor-pointer group disabled:opacity-50"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-rose-100 text-[#F96176] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <FiCamera className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">
                        Select Invoice Photos
                      </h4>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Pick single or multiple photos (JPG, PNG, WEBP)
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#F96176] text-white text-xs font-bold shadow-xs">
                      <FiUploadCloud className="w-3.5 h-3.5" />
                      Browse Photos
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isExtracting || isSaving}
                    onClick={() => pdfInputRef.current?.click()}
                    className="p-5 rounded-2xl border border-gray-200 hover:border-[#58BB87] bg-gray-50/70 hover:bg-emerald-50/40 transition-all flex flex-col items-center text-center gap-2.5 cursor-pointer group disabled:opacity-50"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-[#20593b] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <FiFileText className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">
                        Select Invoice PDFs
                      </h4>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Pick single or multiple multi-page PDFs (up to 15 MB each)
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#58BB87] text-white text-xs font-bold shadow-xs">
                      <FiUploadCloud className="w-3.5 h-3.5" />
                      Browse PDFs
                    </span>
                  </button>
                </div>

                <p className="text-[11px] text-center text-gray-400 mt-3">
                  Tip: You can also drag and drop multiple PDFs or invoice images directly here.
                </p>
              </div>

              {/* Queued Files List */}
              {queue.length > 0 && (
                <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
                    <span className="text-xs font-bold text-gray-700">
                      Selected Files ({queue.length})
                    </span>
                    <button
                      type="button"
                      disabled={isExtracting || isSaving}
                      onClick={() => {
                        queue.forEach((q) => revokeTrackedUrl(q.previewUrl));
                        setQueue([]);
                        setDrafts([]);
                      }}
                      className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
                    >
                      Clear Queue
                    </button>
                  </div>

                  <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
                    {queue.map((item) => (
                      <div
                        key={item.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                              item.fileType === "pdf"
                                ? "bg-rose-50 text-[#F96176]"
                                : "bg-blue-50 text-blue-600"
                            }`}
                          >
                            {item.fileType === "pdf" ? (
                              <FiFileText className="w-4 h-4" />
                            ) : (
                              <FiCamera className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-900 truncate">
                              {item.file.name}
                            </p>
                            <p className="text-[11px] text-gray-400">
                              {(item.file.size / 1024 / 1024).toFixed(2)} MB •{" "}
                              {item.fileType.toUpperCase()}
                            </p>
                            {item.error && (
                              <p className="text-[11px] text-rose-600 mt-0.5">
                                {item.error}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.status === "pending" && (
                            <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-semibold text-[11px]">
                              Ready
                            </span>
                          )}
                          {item.status === "extracting" && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                              <span className="w-3 h-3 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                              Extracting...
                            </span>
                          )}
                          {item.status === "ready" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold text-[11px]">
                              <FiCheckCircle className="w-3 h-3" />
                              Extracted
                            </span>
                          )}
                          {item.status === "error" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold text-[11px]">
                              <FiAlertTriangle className="w-3 h-3" />
                              Failed
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                name: item.file.name,
                                url: item.previewUrl,
                                fileType: item.fileType,
                              })
                            }
                            className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition cursor-pointer"
                            title="Preview document"
                          >
                            <FiEye className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            disabled={isExtracting || isSaving}
                            onClick={() => removeQueueItem(item.id)}
                            className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer disabled:opacity-40"
                            title="Remove file"
                          >
                            <FiTrash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : step === "done" ? (
            /* Step 3: Auto-Save Complete Summary */
            <div className="bg-white border border-emerald-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <FiCheckCircle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-gray-900">
                    {autoSavedItems.length}{" "}
                    {autoSavedItems.length === 1 ? "Record" : "Records"} Saved
                    Automatically
                  </h4>
                  <p className="text-xs text-gray-500">
                    All required fields, services/sub-services, and invoice numbers were verified with zero duplicates.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                {autoSavedItems.map((saved) => (
                  <div
                    key={saved.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs bg-emerald-50/20"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900">
                        {saved.vehicleLabel} • #{saved.invoice}
                      </p>
                      <p className="text-[11px] text-gray-500 truncate">
                        {saved.fileName} • {saved.date}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-gray-900">
                        ${saved.invoiceAmount}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          saved.paymentStatus === "Paid"
                            ? "bg-green-100 text-green-800"
                            : saved.paymentStatus === "Partially Paid"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {saved.paymentStatus}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Step 2: Quick Review for Incomplete / Duplicate / Manual-Review Drafts */
            <div className="space-y-4">
              {autoSavedItems.length > 0 && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 font-bold text-emerald-900">
                    <FiCheckCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      {autoSavedItems.length} complete record
                      {autoSavedItems.length === 1 ? "" : "s"} already saved
                      automatically:
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pl-6">
                    {autoSavedItems.map((saved) => (
                      <span
                        key={saved.id}
                        className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[11px] font-semibold text-emerald-800"
                      >
                        {saved.vehicleLabel} (#{saved.invoice} • $
                        {saved.invoiceAmount})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Top Summary Bar */}
              <div className="bg-white border border-gray-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                    {includedDrafts.length} of {drafts.length} Selected
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 font-bold border border-blue-200">
                    Total: ${totalReviewAmount.toFixed(2)}
                  </span>
                  {paidReviewCount > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-green-100 text-green-800 font-bold border border-green-200">
                      {paidReviewCount} Marked Paid
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      const allSelected = drafts.every((d) => d.included);
                      setDrafts((prev) =>
                        prev.map((d) => ({ ...d, included: !allSelected }))
                      );
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition cursor-pointer disabled:opacity-50"
                  >
                    {drafts.every((d) => d.included)
                      ? "Deselect All"
                      : "Select All"}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setStep("upload")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#20593b] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition cursor-pointer disabled:opacity-50"
                  >
                    <FiPlus className="w-3.5 h-3.5" /> Add More Files
                  </button>
                </div>
              </div>

              {/* Extracted Draft Cards */}
              {drafts.map((draft, idx) => {
                const selectedVeh = vehicles.find(
                  (v) => v.id === draft.vehicleId
                );
                const vehIsDryVan = isDryVan(selectedVeh);
                const vehTypeLower = (
                  selectedVeh?.vehicleType || ""
                ).toLowerCase();

                const availableServicesForVeh = services.filter((s) => {
                  if (
                    selectedVeh &&
                    s.vType &&
                    s.vType.toLowerCase() !== vehTypeLower
                  ) {
                    return false;
                  }
                  if (
                    vehIsDryVan &&
                    DRY_VAN_EXCLUDED_SERVICES.includes(s.sName)
                  ) {
                    return false;
                  }
                  return !draft.matchedServices.some((m) => m.sId === s.sId);
                });

                const isDuplicateInvoice =
                  Boolean(draft.invoice.trim()) &&
                  existingInvoiceSet.has(draft.invoice.trim().toLowerCase());

                const missingVehicle = !draft.vehicleId;
                const missingService =
                  draft.matchedServices.length === 0 &&
                  !draft.otherServiceName.trim();

                return (
                  <div
                    key={draft.id}
                    className={`bg-white rounded-2xl border p-4 space-y-3 transition ${
                      !draft.included
                        ? "border-gray-200 opacity-60"
                        : missingVehicle ||
                          missingService ||
                          isDuplicateInvoice ||
                          draft.reviewReasons.length > 0
                        ? "border-amber-400 shadow-xs"
                        : "border-gray-200 shadow-xs"
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={draft.included}
                          disabled={isSaving}
                          onChange={(e) =>
                            updateDraft(draft.id, (d) => ({
                              ...d,
                              included: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 accent-[#58BB87] rounded cursor-pointer"
                        />
                        <span className="text-xs font-bold text-gray-500">
                          #{idx + 1}
                        </span>
                        <span className="text-xs font-bold text-gray-900 truncate max-w-[220px] sm:max-w-[300px]">
                          {draft.file.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-gray-100 text-gray-700">
                          {draft.confidence}
                        </span>
                        {draft.paymentStatus === "Paid" && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-green-100 text-green-800 border border-green-200">
                            Paid
                          </span>
                        )}
                        {isDuplicateInvoice && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            Duplicate Invoice #{draft.invoice}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewDoc({
                              name: draft.file.name,
                              url: draft.previewUrl,
                              fileType: draft.fileType,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition cursor-pointer"
                        >
                          <FiEye className="w-3.5 h-3.5" /> View{" "}
                          {draft.fileType === "pdf" ? "PDF" : "Photo"}
                        </button>
                        {onOpenInManualForm && (
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => {
                              onOpenInManualForm(draft);
                              resetAll();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition cursor-pointer disabled:opacity-50"
                            title="Open this item in the full manual form"
                          >
                            <FiEdit2 className="w-3 h-3" /> Full Form
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => removeQueueItem(draft.id)}
                          className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer disabled:opacity-40"
                          title="Remove record"
                        >
                          <FiTrash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Auto-Save Hold Reasons + Warnings */}
                    {(draft.reviewReasons.length > 0 ||
                      draft.warnings.length > 0) && (
                      <div className="p-2.5 rounded-xl bg-amber-50/90 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                        {draft.reviewReasons.length > 0 && (
                          <div className="font-semibold flex items-start gap-1.5">
                            <FiAlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <span>
                              Needs review: {draft.reviewReasons.join(" • ")}
                            </span>
                          </div>
                        )}
                        {draft.warnings.map((w, wIdx) => (
                          <div key={wIdx} className="flex items-start gap-1.5">
                            <FiAlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Compact Editable Fields Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                      {/* Vehicle */}
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Vehicle *{" "}
                          {draft.extractedVehicleNumber && !draft.vehicleId && (
                            <span className="text-amber-600">
                              (Detected: {draft.extractedVehicleNumber})
                            </span>
                          )}
                        </label>
                        <select
                          value={draft.vehicleId}
                          disabled={isSaving}
                          onChange={(e) =>
                            handleDraftVehicleChange(draft.id, e.target.value)
                          }
                          className={`w-full px-2.5 py-1.5 border rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87] ${
                            missingVehicle
                              ? "border-rose-400 bg-rose-50/40"
                              : "border-gray-300"
                          }`}
                        >
                          <option value="">-- Select Vehicle --</option>
                          {vehicles.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.vehicleNumber}
                              {v.companyName ? ` (${v.companyName})` : ""}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Date */}
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Date (MM-DD-YYYY) *
                        </label>
                        <input
                          type="text"
                          value={draft.date}
                          disabled={isSaving}
                          placeholder="MM-DD-YYYY"
                          onChange={(e) =>
                            updateDraft(draft.id, (d) => ({
                              ...d,
                              date: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                        />
                      </div>

                      {/* Miles or Hours (hidden for Dry Van) */}
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          {vehIsDryVan
                            ? "Miles / Hours (Dry Van)"
                            : vehTypeLower === "trailer"
                            ? "Hours"
                            : "Miles"}
                        </label>
                        {vehIsDryVan ? (
                          <div className="px-2.5 py-1.5 border border-gray-200 rounded-lg bg-gray-100 text-gray-400">
                            N/A for Dry Van
                          </div>
                        ) : vehTypeLower === "trailer" ? (
                          <input
                            type="number"
                            value={draft.hours}
                            disabled={isSaving}
                            placeholder="0"
                            onChange={(e) =>
                              updateDraft(draft.id, (d) => ({
                                ...d,
                                hours: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                          />
                        ) : (
                          <input
                            type="number"
                            value={draft.miles}
                            disabled={isSaving}
                            placeholder="0"
                            onChange={(e) =>
                              updateDraft(draft.id, (d) => ({
                                ...d,
                                miles: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                          />
                        )}
                      </div>

                      {/* Workshop */}
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Workshop
                        </label>
                        <input
                          type="text"
                          list={`ai-workshops-${draft.id}`}
                          value={draft.workshopName}
                          disabled={isSaving}
                          placeholder="Workshop name"
                          onChange={(e) =>
                            updateDraft(draft.id, (d) => ({
                              ...d,
                              workshopName: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                        />
                        <datalist id={`ai-workshops-${draft.id}`}>
                          {workshops.map((w) => (
                            <option key={w} value={w} />
                          ))}
                        </datalist>
                      </div>

                      {/* Invoice # */}
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Invoice #
                        </label>
                        <input
                          type="text"
                          value={draft.invoice}
                          disabled={isSaving}
                          maxLength={15}
                          placeholder="Invoice #"
                          onChange={(e) =>
                            updateDraft(draft.id, (d) => ({
                              ...d,
                              invoice: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                        />
                      </div>

                      {/* Invoice Amount */}
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Invoice Amount ($)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={draft.invoiceAmount}
                          disabled={isSaving}
                          placeholder="0.00"
                          onChange={(e) => {
                            const nextAmt = e.target.value;
                            updateDraft(draft.id, (d) => ({
                              ...d,
                              invoiceAmount: nextAmt,
                              paidAmount:
                                d.paymentStatus === "Paid"
                                  ? nextAmt
                                  : d.paidAmount,
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                        />
                      </div>

                      {/* Payment Status */}
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Payment Status{" "}
                          {draft.paymentMethod && (
                            <span className="text-gray-400">
                              ({draft.paymentMethod})
                            </span>
                          )}
                        </label>
                        <select
                          value={draft.paymentStatus}
                          disabled={isSaving}
                          onChange={(e) => {
                            const nextStatus = e.target.value as
                              | "Unpaid"
                              | "Partially Paid"
                              | "Paid";
                            updateDraft(draft.id, (d) => ({
                              ...d,
                              paymentStatus: nextStatus,
                              paidAmount:
                                nextStatus === "Paid"
                                  ? d.invoiceAmount
                                  : nextStatus === "Unpaid"
                                  ? ""
                                  : d.paidAmount,
                            }));
                          }}
                          className={`w-full px-2.5 py-1.5 border rounded-lg font-semibold focus:outline-none focus:ring-2 focus:ring-[#58BB87] ${
                            draft.paymentStatus === "Paid"
                              ? "border-green-300 bg-green-50 text-green-800"
                              : draft.paymentStatus === "Partially Paid"
                              ? "border-amber-300 bg-amber-50 text-amber-800"
                              : "border-gray-300 bg-white text-gray-800"
                          }`}
                        >
                          <option value="Unpaid">Unpaid</option>
                          <option value="Paid">Paid</option>
                          <option value="Partially Paid">Partially Paid</option>
                        </select>
                      </div>

                      {/* Paid Amount or Other Service */}
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          {draft.paymentStatus === "Unpaid"
                            ? "Other Service (Optional)"
                            : "Paid Amount ($)"}
                        </label>
                        {draft.paymentStatus === "Unpaid" ? (
                          <input
                            type="text"
                            value={draft.otherServiceName}
                            disabled={isSaving}
                            placeholder="Custom service name"
                            onChange={(e) =>
                              updateDraft(draft.id, (d) => ({
                                ...d,
                                otherServiceName: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                          />
                        ) : (
                          <input
                            type="number"
                            step="0.01"
                            value={draft.paidAmount}
                            disabled={isSaving}
                            placeholder="0.00"
                            onChange={(e) =>
                              updateDraft(draft.id, (d) => ({
                                ...d,
                                paidAmount: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 border border-green-300 rounded-lg bg-green-50/40 text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                          />
                        )}
                      </div>
                    </div>

                    {/* Services & Sub-Services Inline Selector */}
                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-gray-700">
                          Services *{" "}
                          {missingService && (
                            <span className="text-rose-600 font-semibold">
                              (Select at least 1 service)
                            </span>
                          )}
                        </span>

                        <div className="flex items-center gap-2">
                          <select
                            value=""
                            disabled={isSaving}
                            onChange={(e) =>
                              handleAddServiceToDraft(draft.id, e.target.value)
                            }
                            className="px-2.5 py-1 border border-gray-300 rounded-lg bg-white text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                          >
                            <option value="">+ Add Catalog Service</option>
                            {availableServicesForVeh.map((s) => (
                              <option key={s.sId} value={s.sId}>
                                {s.sName}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {draft.matchedServices.length > 0 && (
                        <div className="space-y-2">
                          {draft.matchedServices.map((ms) => {
                            const cat = services.find((s) => s.sId === ms.sId);
                            const catalogSubs = cat?.subServices || [];
                            const noSubInPdf =
                              catalogSubs.length > 0 &&
                              ms.subServices.length === 0;

                            return (
                              <div
                                key={ms.sId}
                                className="bg-white border border-gray-200 rounded-lg p-2.5 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-gray-900">
                                      {ms.sName}
                                    </span>
                                    {noSubInPdf && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                        Sub-service not listed in PDF — tap below if needed
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      handleRemoveServiceFromDraft(
                                        draft.id,
                                        ms.sId
                                      )
                                    }
                                    className="text-gray-400 hover:text-rose-600 cursor-pointer"
                                    title="Remove service"
                                  >
                                    <FiX className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {catalogSubs.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {catalogSubs.map((sub) => {
                                      const active =
                                        ms.subServices.includes(sub);
                                      return (
                                        <button
                                          key={sub}
                                          type="button"
                                          disabled={isSaving}
                                          onClick={() =>
                                            handleToggleSubService(
                                              draft.id,
                                              ms.sId,
                                              sub
                                            )
                                          }
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                                            active
                                              ? "bg-[#58BB87] text-white border-[#58BB87]"
                                              : "bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-100"
                                          }`}
                                        >
                                          {active && (
                                            <FiCheck className="w-3 h-3" />
                                          )}
                                          {sub}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {draft.paymentStatus !== "Unpaid" && (
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                            Other Service (Optional)
                          </label>
                          <input
                            type="text"
                            value={draft.otherServiceName}
                            disabled={isSaving}
                            placeholder="Custom service if not in catalog"
                            onChange={(e) =>
                              updateDraft(draft.id, (d) => ({
                                ...d,
                                otherServiceName: e.target.value,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                          />
                        </div>
                      )}
                    </div>

                    {/* Description */}
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                        Description / Notes
                      </label>
                      <textarea
                        rows={2}
                        value={draft.description}
                        disabled={isSaving}
                        onChange={(e) =>
                          updateDraft(draft.id, (d) => ({
                            ...d,
                            description: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#58BB87]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-gray-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            {step === "review" && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setStep("upload")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition cursor-pointer disabled:opacity-50"
              >
                <FiArrowLeft className="w-3.5 h-3.5" />
                Back to Files
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {step === "done" ? (
              <>
                <button
                  type="button"
                  onClick={resetAll}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
                >
                  Upload More
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-[#58BB87] hover:bg-[#48a374] rounded-xl shadow-md transition cursor-pointer"
                >
                  Done
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isExtracting || isSaving}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>

                {step === "upload" ? (
                  <>
                    {drafts.length > 0 && pendingOrErrorCount === 0 && (
                      <button
                        type="button"
                        onClick={() => setStep("review")}
                        className="px-5 py-2.5 text-xs font-bold text-white bg-[#F96176] hover:bg-[#e14a60] rounded-xl shadow-md transition cursor-pointer"
                      >
                        Go to Quick Review ({drafts.length})
                      </button>
                    )}

                    {queue.length > 0 && pendingOrErrorCount > 0 && (
                      <button
                        type="button"
                        disabled={isExtracting || isSaving}
                        onClick={handleExtractQueue}
                        className="px-5 py-2.5 text-xs font-bold text-white bg-[#58BB87] hover:bg-[#48a374] rounded-xl shadow-md inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
                      >
                        {isExtracting || isSaving ? (
                          <>
                            <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            <span>
                              {isSaving
                                ? saveProgressText || "Auto-saving records..."
                                : "Extracting with AI..."}
                            </span>
                          </>
                        ) : drafts.length > 0 ? (
                          <>
                            <FiRefreshCw className="w-3.5 h-3.5" />
                            <span>
                              Extract Remaining ({pendingOrErrorCount})
                            </span>
                          </>
                        ) : (
                          <>
                            <FiZap className="w-3.5 h-3.5" />
                            <span>
                              Extract {pendingOrErrorCount}{" "}
                              {pendingOrErrorCount === 1 ? "File" : "Files"} with AI
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isSaving || includedDrafts.length === 0}
                    onClick={handleConfirmSaveClick}
                    className="px-5 py-2.5 text-xs font-bold text-white bg-[#F96176] hover:bg-[#e14a60] rounded-xl shadow-md inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
                  >
                    {isSaving ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>
                          {saveProgressText ||
                            `Saving ${includedDrafts.length} record(s)...`}
                        </span>
                      </>
                    ) : (
                      <>
                        <FiCheckCircle className="w-4 h-4" />
                        <span>
                          Confirm &amp; Save{" "}
                          {includedDrafts.length === 1
                            ? "Record"
                            : `All (${includedDrafts.length})`}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Document Lightbox Preview */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
              <span className="text-xs font-bold text-gray-800 truncate">
                {previewDoc.name}
              </span>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 text-gray-500 hover:text-gray-900 rounded-lg hover:bg-gray-100 cursor-pointer"
              >
                <FiX className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 bg-gray-100 flex items-center justify-center overflow-auto p-3">
              {previewDoc.fileType === "pdf" ? (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.name}
                  className="w-full h-[72vh] border-0 rounded-lg bg-white"
                />
              ) : (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.name}
                  className="max-h-[72vh] w-auto object-contain rounded-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
