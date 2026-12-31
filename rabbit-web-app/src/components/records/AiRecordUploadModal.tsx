/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  FiAlertTriangle,
  FiArrowRight,
  FiCamera,
  FiCheckCircle,
  FiFileText,
  FiRefreshCw,
  FiUploadCloud,
  FiX,
  FiZap,
} from "react-icons/fi";
import type { ExtractedRecordPayload } from "@/app/api/records/extract-from-document/route";

interface VehicleHint {
  id: string;
  vehicleNumber: string;
  vehicleType?: string;
  companyName?: string;
  engineName?: string;
}

interface ServiceHint {
  sId: string;
  sName: string;
  vType?: string;
  subServices?: string[];
}

interface AiRecordUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  getIdToken: () => Promise<string | null>;
  vehicles: VehicleHint[];
  services: ServiceHint[];
  workshops: string[];
  onContinueToReview: (
    extracted: ExtractedRecordPayload,
    file: File,
    previewUrl: string
  ) => void;
}

export default function AiRecordUploadModal({
  isOpen,
  onClose,
  getIdToken,
  vehicles,
  services,
  workshops,
  onContinueToReview,
}: AiRecordUploadModalProps) {
  const [selectedMode, setSelectedMode] = useState<"photo" | "pdf" | null>(
    null
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string>("");
  const [extractedData, setExtractedData] =
    useState<ExtractedRecordPayload | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen) return null;

  const resetModalState = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedMode(null);
    setSelectedFile(null);
    setPreviewUrl("");
    setExtractError("");
    setExtractedData(null);
    setIsExtracting(false);
  };

  const handleClose = () => {
    if (isExtracting) return;
    resetModalState();
    onClose();
  };

  const handleFilePicked = (file: File, mode: "photo" | "pdf") => {
    if (file.size > 15 * 1024 * 1024) {
      toast.error("Maximum allowed file size is 15 MB.");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setSelectedMode(mode);
    setSelectedFile(file);
    setPreviewUrl(objectUrl);
    setExtractedData(null);
    setExtractError("");
  };

  const handleExtractWithAi = async () => {
    if (!selectedFile) return;

    setIsExtracting(true);
    setExtractError("");

    try {
      const idToken = await getIdToken();
      if (!idToken) {
        throw new Error("Please sign in again to use AI record extraction.");
      }

      const payload = new FormData();
      payload.append("file", selectedFile);
      payload.append("vehicles", JSON.stringify(vehicles));
      payload.append("services", JSON.stringify(services));
      payload.append("workshops", JSON.stringify(workshops));

      const res = await fetch("/api/records/extract-from-document", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: payload,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          json?.error || "Could not extract details from this file."
        );
      }

      setExtractedData(json.data as ExtractedRecordPayload);
      toast.success("AI extracted invoice details! Review before saving.");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to analyze document.";
      setExtractError(msg);
      toast.error(msg);
    } finally {
      setIsExtracting(false);
    }
  };

  const matchedVehicleObj = extractedData?.matchedVehicleId
    ? vehicles.find((v) => v.id === extractedData.matchedVehicleId)
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#58BB87] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <FiZap className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Add Record Using AI</h3>
              <p className="text-xs text-white/90">
                Upload an invoice photo or PDF — review extracted fields and save
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isExtracting}
            className="p-2 text-white/80 hover:text-white hover:bg-white/20 rounded-xl transition cursor-pointer disabled:opacity-50"
          >
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFilePicked(f, "photo");
            e.target.value = "";
          }}
        />
        <input
          ref={pdfInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFilePicked(f, "pdf");
            e.target.value = "";
          }}
        />

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {!selectedFile ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4">
              {/* Photo Option */}
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="p-6 rounded-2xl border-2 border-dashed border-gray-300 hover:border-[#F96176] bg-gray-50/70 hover:bg-rose-50/40 transition-all flex flex-col items-center text-center gap-3 cursor-pointer group"
              >
                <div className="w-14 h-14 rounded-2xl bg-rose-100 text-[#F96176] flex items-center justify-center group-hover:scale-105 transition-transform">
                  <FiCamera className="w-7 h-7" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-gray-900">
                    Add Record Using Photo
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    Upload a receipt or shop invoice photo (JPG, PNG, WEBP)
                  </p>
                </div>
                <span className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F96176] text-white text-xs font-bold shadow-xs">
                  <FiUploadCloud className="w-4 h-4" />
                  Select Photo
                </span>
              </button>

              {/* PDF Option */}
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="p-6 rounded-2xl border-2 border-dashed border-gray-300 hover:border-[#58BB87] bg-gray-50/70 hover:bg-emerald-50/40 transition-all flex flex-col items-center text-center gap-3 cursor-pointer group"
              >
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-[#20593b] flex items-center justify-center group-hover:scale-105 transition-transform">
                  <FiFileText className="w-7 h-7" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-gray-900">
                    Add Record Using PDF
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    Upload a digital or scanned multi-page invoice PDF
                  </p>
                </div>
                <span className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#58BB87] text-white text-xs font-bold shadow-xs">
                  <FiUploadCloud className="w-4 h-4" />
                  Select PDF
                </span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Left: File Preview */}
              <div className="border border-gray-200 rounded-2xl bg-gray-50 p-3 flex flex-col">
                <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-gray-200">
                  <span className="text-xs font-bold text-gray-700 truncate">
                    {selectedFile.name}
                  </span>
                  <button
                    type="button"
                    onClick={resetModalState}
                    disabled={isExtracting}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-800 inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <FiRefreshCw className="w-3.5 h-3.5" /> Change File
                  </button>
                </div>

                <div className="flex-1 min-h-[280px] max-h-[380px] rounded-xl overflow-hidden bg-white border border-gray-200 flex items-center justify-center">
                  {selectedMode === "pdf" ? (
                    <iframe
                      src={previewUrl}
                      title="Uploaded PDF Preview"
                      className="w-full h-[360px] border-0"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Uploaded invoice preview"
                      className="max-h-[360px] w-auto object-contain"
                    />
                  )}
                </div>
              </div>

              {/* Right: Extraction Action / Preview Summary */}
              <div className="flex flex-col justify-between space-y-4">
                {!extractedData ? (
                  <div className="border border-gray-200 rounded-2xl p-5 bg-white space-y-4">
                    <div>
                      <h4 className="text-base font-bold text-gray-900">
                        Ready to Extract
                      </h4>
                      <p className="text-xs text-gray-500 mt-1">
                        Claude AI will scan your{" "}
                        {selectedMode === "pdf" ? "PDF" : "photo"} to extract
                        vehicle unit, date, workshop, invoice total, mileage/hours,
                        and matching services.
                      </p>
                    </div>

                    {extractError && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                        <FiAlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{extractError}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleExtractWithAi}
                      disabled={isExtracting}
                      className="w-full py-3 px-4 rounded-xl bg-[#58BB87] hover:bg-[#49a976] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition disabled:opacity-60 cursor-pointer"
                    >
                      {isExtracting ? (
                        <>
                          <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Analyzing Document with AI...</span>
                        </>
                      ) : (
                        <>
                          <FiZap className="w-4 h-4" />
                          <span>Extract Record Details</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="border border-emerald-200 rounded-2xl p-4 bg-emerald-50/40 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 text-sm">
                        <FiCheckCircle className="w-4 h-4" />
                        AI Extraction Preview
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white border border-emerald-200 text-emerald-700">
                        {extractedData.confidence} confidence
                      </span>
                    </div>

                    {extractedData.warnings.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                        {extractedData.warnings.map((w, idx) => (
                          <div key={idx} className="flex items-start gap-1.5">
                            <FiAlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5 bg-white p-3 rounded-xl border border-gray-100">
                      <div>
                        <span className="text-gray-400 block">Vehicle</span>
                        <span className="font-bold text-gray-900">
                          {matchedVehicleObj
                            ? `${matchedVehicleObj.vehicleNumber} (${matchedVehicleObj.companyName})`
                            : extractedData.extractedVehicleNumber ||
                              "Not matched"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">Date</span>
                        <span className="font-bold text-gray-900">
                          {extractedData.date || "Today (default)"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">Workshop</span>
                        <span className="font-bold text-gray-900">
                          {extractedData.workshopName || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">
                          Invoice # / Amount
                        </span>
                        <span className="font-bold text-gray-900">
                          {extractedData.invoice || "—"}
                          {extractedData.invoiceAmount
                            ? ` • $${extractedData.invoiceAmount}`
                            : ""}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">
                          Miles / Hours
                        </span>
                        <span className="font-bold text-gray-900">
                          {extractedData.miles
                            ? `${extractedData.miles} mi`
                            : extractedData.hours
                            ? `${extractedData.hours} hrs`
                            : "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">
                          Matched Services
                        </span>
                        <span className="font-bold text-gray-900">
                          {extractedData.matchedServices.length > 0
                            ? extractedData.matchedServices
                                .map((s) => s.sName)
                                .join(", ")
                            : extractedData.otherServiceName || "None"}
                        </span>
                      </div>
                    </div>

                    {extractedData.description && (
                      <div className="bg-white p-2.5 rounded-xl border border-gray-100">
                        <span className="text-gray-400 block mb-0.5">
                          Summary Description
                        </span>
                        <p className="text-gray-700 leading-relaxed">
                          {extractedData.description}
                        </p>
                      </div>
                    )}

                    <p className="text-[11px] text-gray-500">
                      This document will be automatically attached. You can edit any field on the next screen before saving.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            disabled={isExtracting}
            className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200 rounded-xl transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          {extractedData && selectedFile && (
            <button
              type="button"
              onClick={() => {
                // Transfer ownership of previewUrl cleanly to parent
                const urlToPass = URL.createObjectURL(selectedFile);
                const fileToPass = selectedFile;
                const dataToPass = extractedData;
                resetModalState();
                onContinueToReview(dataToPass, fileToPass, urlToPass);
              }}
              className="px-5 py-2.5 text-xs font-bold text-white bg-[#F96176] hover:bg-[#e14a60] rounded-xl shadow-md flex items-center gap-2 transition cursor-pointer"
            >
              <span>Review &amp; Save Record</span>
              <FiArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
