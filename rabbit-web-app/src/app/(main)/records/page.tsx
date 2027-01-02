"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  MaterialReactTable,
  useMaterialReactTable,
  type MRT_ColumnDef,
  type MRT_Row,
} from "material-react-table";
import { db, functions, storage } from "@/lib/firebase";
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  onSnapshot,
  query,
  where,
  writeBatch,
  addDoc,
  serverTimestamp,
} from "firebase/firestore";
import {
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Chip,
  Card,
  CardContent,
  InputAdornment,
  Checkbox,
  IconButton,
  Collapse,
  Box,
  LinearProgress,
  Typography,
  CircularProgress,
  Autocomplete,
} from "@mui/material";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";
import toast from "react-hot-toast";
import { ProfileValues, VehicleTypes, CompanyType } from "@/types/types";
import { useAuth } from "@/contexts/AuthContexts";
import VehicleScopeSelector, { VehicleScope } from "@/components/VehicleScopeSelector";
import { CarrierVehicleDoc } from "@/types/carrierFleet";
// import { GlobalToastError } from "@/utils/globalErrorToast";
import { CiSearch, CiTurnL1 } from "react-icons/ci";
import { IoMdAdd } from "react-icons/io";
import Link from "next/link";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { BiFilter, BiSearch } from "react-icons/bi";
import {
  FaPrint,
  FaDownload,
  FaFileImport,
  FaFilePdf,
  FaFileImage,
  FaFileExport,
  FaTrash,
  FaCopy,
  FaExclamationTriangle,
  FaLock,
  FaEye,
  FaHistory,
} from "react-icons/fa";
import { Gauge, X } from "lucide-react";
import ExportDataDialog from "@/components/records/ExportDataDialog";
import AddOtherExpenseModal, {
  OtherExpenseRecord,
} from "@/components/records/AddOtherExpenseModal";
import AddRecordModeModal from "@/components/records/AddRecordModeModal";
import AiRecordUploadModal, {
  type AiReviewedRecordDraft,
} from "@/components/records/AiRecordUploadModal";
import { logActivity } from "@/lib/auditLogger";
import { canAccessPayInvoice, resolveRecordsPermission } from "@/lib/teamRoles";
import { utils, writeFile } from "xlsx";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { httpsCallable } from "firebase/functions";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { parseISO, format } from "date-fns";

const formatDateSafe = (dateStr?: string | null): string => {
  if (!dateStr) return "";
  try {
    const trimmed = String(dateStr).trim();
    if (!trimmed) return "";

    if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(trimmed)) {
      const parts = trimmed.includes("-")
        ? trimmed.split("-")
        : trimmed.split("/");
      const p0 = Number(parts[0]);
      const p1 = Number(parts[1]);
      const yyyy = parts[2];
      if (p0 > 12) {
        return `${String(p1).padStart(2, "0")}-${String(p0).padStart(
          2,
          "0"
        )}-${yyyy}`;
      }
      return `${String(p0).padStart(2, "0")}-${String(p1).padStart(
        2,
        "0"
      )}-${yyyy}`;
    }

    // Try parseISO
    const isoParsed = parseISO(trimmed);
    if (!isNaN(isoParsed.getTime())) {
      return format(isoParsed, "MM-dd-yyyy");
    }

    // Try new Date
    const fallback = new Date(trimmed);
    if (!isNaN(fallback.getTime())) {
      return format(fallback, "MM-dd-yyyy");
    }

    return trimmed;
  } catch {
    return dateStr ? String(dateStr) : "";
  }
};

const parseCustomDate = (dateStr?: string | null): Date | null => {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();
  if (!trimmed) return null;

  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(trimmed)) {
    const parts = trimmed.includes("-")
      ? trimmed.split("-")
      : trimmed.split("/");
    const mm = Number(parts[0]);
    const dd = Number(parts[1]);
    const yyyy = Number(parts[2]);
    const d = new Date(yyyy, mm - 1, dd);
    return isNaN(d.getTime()) ? null : d;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [yyyy, mm, dd] = trimmed.split("-").map(Number);
    const d = new Date(yyyy, mm - 1, dd);
    return isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(trimmed);
  return isNaN(d.getTime()) ? null : d;
};

const alphanumericSort = (
  aStr?: string | null,
  bStr?: string | null
): number => {
  const a = (aStr || "").trim();
  const b = (bStr || "").trim();
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;

  const aIsAlpha = /^[a-zA-Z]/.test(a);
  const bIsAlpha = /^[a-zA-Z]/.test(b);

  // If one starts with a letter and the other starts with a number, letter comes first
  if (aIsAlpha && !bIsAlpha) return -1;
  if (!aIsAlpha && bIsAlpha) return 1;

  // Natural alphanumeric comparison (e.g. AB001 vs AB002, 11 vs 112)
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
};

interface Vehicle {
  brand: string;
  type: string;
  value: string;
}

interface ServicePackage {
  name: string;
  type: string[];
}

interface ServiceData {
  sId: string;
  sName: string;
  vType: string;
  dValues: Vehicle[];
  subServices?: Array<{ sName: string[] }>;
  pName?: string[];
}

interface ServiceRecord {
  id: string;
  vehicleId: string;
  myCompany?: string;
  mycomId?: string;
  vehicleDetails: {
    vehicleNumber: string;
    vehicleType: string;
    companyName: string;
    myCompany?: string;
    mycomId?: string;
    engineNumber: string;
    currentMiles?: string;
    nextNotificationMiles?: Array<{
      serviceName: string;
      nextNotificationValue: number;
      subServices: string[];
    }>;
  };
  services: Array<{
    serviceId: string;
    serviceName: string;
    defaultNotificationValue: number;
    nextNotificationValue: number;
    subServices: Array<{ name: string; id: string }>;
  }>;
  date: string;
  hours: number;
  miles: number;
  totalMiles: number;
  createdAt: string;
  workshopName: string;
  invoice?: string;
  description?: string;
  invoiceAmount: string;
  paidAmount?: number;
  balanceAmount?: number;
  paymentStatus?: "Unpaid" | "Partially Paid" | "Paid";
  paymentHistory?: Array<{
    paymentId: string;
    paymentMethod: string;
    amountPaid: number;
    transactionId?: string;
    description?: string;
    checkNumber?: string;
    checkId?: string;
    paidAt: string;
    paidBy: string;
  }>;
  imageUrl: string;
  documentName?: string;
  fileType?: string;
  uploadedDocuments?: Array<{
    imageUrl: string;
    text: string;
    fileType?: string;
  }>;
}

interface RecordData extends ServiceRecord {
  id: string;
  vehicle: string;
}

interface RedirectProps {
  path: string;
}

interface ServiceDisplayItem {
  serviceId?: string;
  serviceName?: string;
  sName?: string;
  title?: string;
  subServices?: Array<
    | {
        name?: string;
        sName?: string | string[];
        id?: string;
        subserviceName?: string;
        title?: string;
      }
    | string
  >;
  subservices?: Array<
    | {
        name?: string;
        sName?: string | string[];
        id?: string;
        subserviceName?: string;
        title?: string;
      }
    | string
  >;
  subServiceList?: Array<
    | {
        name?: string;
        sName?: string | string[];
        id?: string;
        subserviceName?: string;
        title?: string;
      }
    | string
  >;
}

interface PermissionModalState {
  open: boolean;
  title: string;
  actionName: string;
  message: string;
}

const formatServiceWithSubservices = (
  service?: ServiceDisplayItem | null
): string => {
  if (!service) return "";
  const name = (
    service.serviceName ||
    service.sName ||
    service.title ||
    ""
  ).trim();
  if (!name) return "";

  const rawSubs =
    service.subServices || service.subservices || service.subServiceList;
  if (!rawSubs || !Array.isArray(rawSubs) || rawSubs.length === 0) {
    return name;
  }

  const subs: string[] = [];
  rawSubs.forEach((item) => {
    if (typeof item === "string") {
      if (item.trim()) subs.push(item.trim());
    } else if (item && typeof item === "object") {
      if (Array.isArray(item.sName)) {
        item.sName.forEach((n) => {
          if (typeof n === "string" && n.trim()) subs.push(n.trim());
        });
      } else if (typeof item.sName === "string" && item.sName.trim()) {
        subs.push(item.sName.trim());
      } else if (typeof item.name === "string" && item.name.trim()) {
        subs.push(item.name.trim());
      } else if (
        typeof item.subserviceName === "string" &&
        item.subserviceName.trim()
      ) {
        subs.push(item.subserviceName.trim());
      } else if (typeof item.title === "string" && item.title.trim()) {
        subs.push(item.title.trim());
      }
    }
  });

  return subs.length > 0 ? `${name} (${subs.join(", ")})` : name;
};

const parseServiceDetails = (
  service?: ServiceDisplayItem | null
): { name: string; subs: string[] } => {
  if (!service) return { name: "", subs: [] };
  const name = (
    service.serviceName ||
    service.sName ||
    service.title ||
    ""
  ).trim();
  if (!name) return { name: "", subs: [] };

  const rawSubs =
    service.subServices || service.subservices || service.subServiceList;
  if (!rawSubs || !Array.isArray(rawSubs) || rawSubs.length === 0) {
    return { name, subs: [] };
  }

  const subs: string[] = [];
  rawSubs.forEach((item: any) => {
    if (typeof item === "string") {
      if (item.trim()) subs.push(item.trim());
    } else if (item && typeof item === "object") {
      if (Array.isArray(item.sName)) {
        item.sName.forEach((n: any) => {
          if (typeof n === "string" && n.trim()) subs.push(n.trim());
        });
      } else if (typeof item.sName === "string" && item.sName.trim()) {
        subs.push(item.sName.trim());
      } else if (typeof item.name === "string" && item.name.trim()) {
        subs.push(item.name.trim());
      } else if (
        typeof item.subserviceName === "string" &&
        item.subserviceName.trim()
      ) {
        subs.push(item.subserviceName.trim());
      } else if (typeof item.title === "string" && item.title.trim()) {
        subs.push(item.title.trim());
      }
    }
  });

  return { name, subs };
};

const formatServiceForTable = (service?: ServiceDisplayItem | null): string => {
  if (!service) return "";
  const name = (
    service.serviceName ||
    service.sName ||
    service.title ||
    ""
  ).trim();
  if (!name) return "";

  const isDpfOrSteer =
    name.toLowerCase() === "steer tires" ||
    name.toLowerCase() === "dpf percentage" ||
    name.toLowerCase() === "dpf clean" ||
    name.toLowerCase().includes("steer tire") ||
    name.toLowerCase().includes("dpf");

  if (!isDpfOrSteer) {
    return name;
  }

  const { subs } = parseServiceDetails(service);
  return subs.length > 0 ? `${name} (${subs.join(", ")})` : name;
};

// ─── Module-level constants (never recreated) ────────────────────────────────
const DRY_VAN_EXCLUDED_SERVICES = [
  "Alternator",
  "Battery Change",
  "EGR Cooler Clean",
  "Oil Change/Service",
  "Starter",
  "Water /Coolant Pump",
];

type MilesSortOption =
  | "vehicle_asc"
  | "vehicle_desc"
  | "company_asc"
  | "company_desc"
  | "date_desc"
  | "date_asc"
  | "unit_desc"
  | "unit_asc";

const isDryVanVehicle = (v: any): boolean => {
  if (!v) return false;
  const vType = (v.vehicleType || "").toString().trim().toLowerCase();
  const cName = (v.companyName || "").toString().trim().toUpperCase();
  const eName = (v.engineName || v.engineNumber || "")
    .toString()
    .trim()
    .toUpperCase();
  return (
    cName === "DRY VAN" ||
    eName === "DRY VAN" ||
    (vType === "trailer" && (cName === "DRY VAN" || eName === "DRY VAN"))
  );
};

interface MilesTabProps {
  filteredVehicles: VehicleTypes[];
  records: ServiceRecord[];
  sortOption: MilesSortOption;
  onSortChange: (option: MilesSortOption) => void;
}

const parseAnyDateTimestamp = (dateVal: any): number => {
  if (!dateVal) return 0;
  try {
    if (typeof dateVal?.toDate === "function") {
      return dateVal.toDate().getTime();
    }
    if (dateVal?.seconds) {
      return dateVal.seconds * 1000;
    }
    if (typeof dateVal === "string") {
      const trimmed = dateVal.trim();
      const isoDateOnly = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
      if (isoDateOnly) {
        return new Date(
          Number(isoDateOnly[1]),
          Number(isoDateOnly[2]) - 1,
          Number(isoDateOnly[3])
        ).getTime();
      }
      const usDateOnly = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
      if (usDateOnly) {
        let p1 = Number(usDateOnly[1]);
        let p2 = Number(usDateOnly[2]);
        let p3 = Number(usDateOnly[3]);
        if (p3 < 100) p3 += 2000;
        if (p1 > 12 && p2 <= 12) {
          const tmp = p1;
          p1 = p2;
          p2 = tmp;
        }
        return new Date(p3, p1 - 1, p2).getTime();
      }
    }
    const parsed = new Date(dateVal).getTime();
    return isNaN(parsed) ? 0 : parsed;
  } catch {
    return 0;
  }
};

const getVehicleLatestHistoryEntry = (
  vehicle: VehicleTypes,
  adjoiningRecordEntries: Array<{ dateVal: any; value: number }> = []
): { dateVal: any; value: number } => {
  if (isDryVanVehicle(vehicle)) {
    return { dateVal: null, value: 0 };
  }
  const isTruck = vehicle.vehicleType === "Truck";
  const rawArr: any[] = isTruck
    ? Array.isArray(vehicle.currentMilesArray)
      ? vehicle.currentMilesArray
      : []
    : Array.isArray(vehicle.hoursReadingArray)
    ? vehicle.hoursReadingArray
    : [];

  const historyEntries = rawArr.map((item, idx) => {
    const val = Number(
      (isTruck ? item?.miles : item?.hours) ?? item?.value ?? item?.reading ?? 0
    );
    const dVal = item?.date || item?.createdAt || item?.dateTime || null;
    const ts = parseAnyDateTimestamp(dVal);
    return {
      idx,
      val: isNaN(val) ? 0 : val,
      dVal,
      ts,
    };
  });

  const recordEntries = adjoiningRecordEntries.map((r, idx) => ({
    idx: historyEntries.length + idx,
    val: isNaN(r.value) ? 0 : r.value,
    dVal: r.dateVal,
    ts: parseAnyDateTimestamp(r.dateVal),
  }));

  const parsedEntries = [...historyEntries, ...recordEntries];
  const nonZeroEntries = parsedEntries.filter((e) => e.val > 0);
  const candidates = nonZeroEntries.length > 0 ? nonZeroEntries : parsedEntries;

  if (candidates.length > 0) {
    const sorted = [...candidates].sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      if (b.val !== a.val) return b.val - a.val;
      return b.idx - a.idx;
    });
    return {
      dateVal:
        sorted[0].dVal ||
        (vehicle as any).updatedAt ||
        vehicle.createdAt ||
        null,
      value: sorted[0].val,
    };
  }

  const fallbackVal = Number(
    isTruck ? vehicle.currentMiles || 0 : vehicle.hoursReading || 0
  );
  return {
    dateVal: (vehicle as any).updatedAt || vehicle.createdAt || null,
    value: isNaN(fallbackVal) ? 0 : fallbackVal,
  };
};

const formatToMMDDYYYY = (dateVal: any): string => {
  if (!dateVal) return "N/A";
  try {
    let d: Date | null = null;
    if (typeof dateVal?.toDate === "function") {
      d = dateVal.toDate();
    } else if (dateVal?.seconds) {
      d = new Date(dateVal.seconds * 1000);
    } else if (typeof dateVal === "string" || typeof dateVal === "number") {
      if (typeof dateVal === "string") {
        const trimmed = dateVal.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
          const [y, m, day] = trimmed.split("-");
          return `${m}/${day}/${y}`;
        }
        if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(trimmed)) {
          const [m, day, y] = trimmed.split(/[-/]/);
          return `${m}/${day}/${y}`;
        }
      }
      const parsed = new Date(dateVal);
      if (!isNaN(parsed.getTime())) {
        d = parsed;
      }
    }
    if (d && !isNaN(d.getTime())) {
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      const yyyy = d.getFullYear();
      return `${mm}/${dd}/${yyyy}`;
    }
    return "N/A";
  } catch {
    return "N/A";
  }
};

const getVehicleLatestDateVal = (
  vehicle: VehicleTypes,
  adjoiningRecordEntries: Array<{ dateVal: any; value: number }> = []
): any => {
  return getVehicleLatestHistoryEntry(vehicle, adjoiningRecordEntries).dateVal;
};

const getVehicleLatestTimestamp = (
  vehicle: VehicleTypes,
  adjoiningRecordEntries: Array<{ dateVal: any; value: number }> = []
): number => {
  const dateVal = getVehicleLatestDateVal(vehicle, adjoiningRecordEntries);
  return parseAnyDateTimestamp(dateVal);
};

const getVehicleLatestDate = (
  vehicle: VehicleTypes,
  adjoiningRecordEntries: Array<{ dateVal: any; value: number }> = []
): string => {
  if (isDryVanVehicle(vehicle)) return "";
  const dateVal = getVehicleLatestDateVal(vehicle, adjoiningRecordEntries);
  return formatToMMDDYYYY(dateVal);
};

const getVehicleReadingNumericValue = (
  vehicle: VehicleTypes,
  adjoiningRecordEntries: Array<{ dateVal: any; value: number }> = []
): number => {
  if (isDryVanVehicle(vehicle)) return 0;
  const isTruck = vehicle.vehicleType === "Truck";
  const latestFromHistory = getVehicleLatestHistoryEntry(
    vehicle,
    adjoiningRecordEntries
  ).value;
  if (latestFromHistory > 0) return latestFromHistory;
  const directNum = Number(
    isTruck ? vehicle.currentMiles || 0 : vehicle.hoursReading || 0
  );
  return !isNaN(directNum) && directNum > 0 ? directNum : 0;
};

const getVehicleLastReadingDate = (
  vehicle: VehicleTypes | null | undefined,
  adjoiningRecordEntries: Array<{ dateVal: any; value: number }> = []
): string | null => {
  if (!vehicle || isDryVanVehicle(vehicle)) return null;
  let dateVal = getVehicleLatestHistoryEntry(
    vehicle,
    adjoiningRecordEntries
  ).dateVal;

  if (!dateVal) {
    dateVal =
      (vehicle as any).currentMilesDate ||
      (vehicle as any).milesUpdatedAt ||
      vehicle.updatedAt ||
      vehicle.createdAt;
  }

  if (!dateVal) return null;

  if (dateVal && typeof dateVal.toDate === "function") {
    try {
      return format(dateVal.toDate(), "MM-dd-yyyy");
    } catch {
      // fallback
    }
  }

  const formatted = formatDateSafe(String(dateVal));
  return formatted && formatted.trim() !== "" ? formatted : null;
};

const getVehiclePreviousReading = (
  vehicle: VehicleTypes | null | undefined,
  vehicleType?: string,
  adjoiningRecordEntries: Array<{ dateVal: any; value: number }> = []
): number => {
  if (!vehicle || isDryVanVehicle(vehicle)) return 0;
  const resolvedType = (vehicleType || vehicle.vehicleType || "").toLowerCase();
  const isTruck = resolvedType === "truck" || resolvedType.includes("truck");

  const latest = getVehicleLatestHistoryEntry(
    {
      ...vehicle,
      vehicleType: isTruck ? "Truck" : "Trailer",
    } as VehicleTypes,
    adjoiningRecordEntries
  ).value;
  if (!isNaN(latest) && latest > 0) return latest;

  const directVal = Number(
    isTruck ? vehicle.currentMiles || 0 : vehicle.hoursReading || vehicle.currentMiles || 0
  );
  return !isNaN(directVal) && directVal > 0 ? directVal : 0;
};

const buildAdjoiningEntriesMap = (
  recordsList: ServiceRecord[],
  excludeRecordId?: string | null
): Map<string, Array<{ dateVal: any; value: number }>> => {
  const map = new Map<string, Array<{ dateVal: any; value: number }>>();
  recordsList.forEach((rec) => {
    if (!rec || (excludeRecordId && rec.id === excludeRecordId)) return;
    const vDetails = rec.vehicleDetails as any;
    if (isDryVanVehicle(vDetails)) return;
    const isTruck =
      (vDetails?.vehicleType || "").toString().toLowerCase() === "truck";
    const val = Number(
      isTruck ? rec.miles ?? rec.totalMiles ?? 0 : rec.hours ?? 0
    );
    if (isNaN(val) || val <= 0) return;

    const dateVal = rec.date || rec.createdAt || null;
    const keys = [
      (rec.vehicleId || "").trim(),
      (vDetails?.vehicleNumber || "").toString().trim().toLowerCase(),
    ].filter(Boolean);

    keys.forEach((k) => {
      const list = map.get(k) || [];
      list.push({ dateVal, value: val });
      map.set(k, list);
    });
  });
  return map;
};

const getAdjoiningEntriesFromMap = (
  map: Map<string, Array<{ dateVal: any; value: number }>>,
  vehicle: VehicleTypes | null | undefined
): Array<{ dateVal: any; value: number }> => {
  if (!vehicle) return [];
  const idKey = (vehicle.id || "").trim();
  const numKey = (vehicle.vehicleNumber || "").trim().toLowerCase();
  return (idKey ? map.get(idKey) : undefined) || (numKey ? map.get(numKey) : undefined) || [];
};

const getVehicleDisplayReading = (
  vehicle: VehicleTypes,
  adjoiningRecordEntries: Array<{ dateVal: any; value: number }> = []
): string => {
  if (isDryVanVehicle(vehicle)) return "";
  const isTruck = vehicle.vehicleType === "Truck";
  const num = getVehicleReadingNumericValue(vehicle, adjoiningRecordEntries);
  if (!num || num <= 0) {
    return "";
  }
  return isTruck ? `${num.toLocaleString()} mi` : `${num.toLocaleString()} hrs`;
};

const usdCurrencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatCurrency = (
  value: number | string | null | undefined
): string => {
  if (value === null || value === undefined || value === "") {
    return usdCurrencyFormatter.format(0);
  }
  const numeric =
    typeof value === "number"
      ? value
      : parseFloat(String(value).replace(/[^0-9.-]+/g, ""));
  if (isNaN(numeric)) return usdCurrencyFormatter.format(0);
  return usdCurrencyFormatter.format(numeric);
};

const MilesTab = ({
  filteredVehicles,
  records,
  sortOption,
  onSortChange,
}: MilesTabProps) => {
  const recordsByVehicleId = useMemo(
    () => buildAdjoiningEntriesMap(records),
    [records]
  );

  const getAdjoiningEntries = useCallback(
    (vehicle: VehicleTypes) =>
      getAdjoiningEntriesFromMap(recordsByVehicleId, vehicle),
    [recordsByVehicleId]
  );

  const sortedVehicles = useMemo(() => {
    return [...filteredVehicles]
      .filter((v) => !isDryVanVehicle(v))
      .sort((a, b) => {
        const aRecs = getAdjoiningEntries(a);
        const bRecs = getAdjoiningEntries(b);
        if (sortOption === "date_desc") {
          const diff =
            getVehicleLatestTimestamp(b, bRecs) -
            getVehicleLatestTimestamp(a, aRecs);
          return diff !== 0
            ? diff
            : alphanumericSort(a.vehicleNumber, b.vehicleNumber);
        }
        if (sortOption === "date_asc") {
          const diff =
            getVehicleLatestTimestamp(a, aRecs) -
            getVehicleLatestTimestamp(b, bRecs);
          return diff !== 0
            ? diff
            : alphanumericSort(a.vehicleNumber, b.vehicleNumber);
        }
        if (sortOption === "unit_desc") {
          const diff =
            getVehicleReadingNumericValue(b, bRecs) -
            getVehicleReadingNumericValue(a, aRecs);
          return diff !== 0
            ? diff
            : alphanumericSort(a.vehicleNumber, b.vehicleNumber);
        }
        if (sortOption === "unit_asc") {
          const diff =
            getVehicleReadingNumericValue(a, aRecs) -
            getVehicleReadingNumericValue(b, bRecs);
          return diff !== 0
            ? diff
            : alphanumericSort(a.vehicleNumber, b.vehicleNumber);
        }
        if (sortOption === "company_asc") {
          const diff = alphanumericSort(a.companyName, b.companyName);
          return diff !== 0
            ? diff
            : alphanumericSort(a.vehicleNumber, b.vehicleNumber);
        }
        if (sortOption === "company_desc") {
          const diff = alphanumericSort(b.companyName, a.companyName);
          return diff !== 0
            ? diff
            : alphanumericSort(a.vehicleNumber, b.vehicleNumber);
        }
        if (sortOption === "vehicle_desc") {
          return alphanumericSort(b.vehicleNumber, a.vehicleNumber);
        }
        return alphanumericSort(a.vehicleNumber, b.vehicleNumber);
      });
  }, [filteredVehicles, sortOption, getAdjoiningEntries]);

  const toggleColumnSort = (
    ascOpt: MilesSortOption,
    descOpt: MilesSortOption,
    defaultFirst: "asc" | "desc" = "asc"
  ) => {
    if (sortOption === ascOpt) {
      onSortChange(descOpt);
    } else if (sortOption === descOpt) {
      onSortChange(ascOpt);
    } else {
      onSortChange(defaultFirst === "asc" ? ascOpt : descOpt);
    }
  };

  const renderSortArrow = (ascOpt: MilesSortOption, descOpt: MilesSortOption) => {
    if (sortOption === ascOpt) {
      return <span className="ml-1 text-[#F96176]">↑</span>;
    }
    if (sortOption === descOpt) {
      return <span className="ml-1 text-[#F96176]">↓</span>;
    }
    return <span className="ml-1 text-gray-300">↕</span>;
  };

  return (
    <div className="w-full bg-white p-3 sm:p-4 rounded-xl shadow-xs border border-gray-200">
      <div className="overflow-x-auto">
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow className="bg-gray-50/80">
                <TableCell
                  onClick={() => toggleColumnSort("vehicle_asc", "vehicle_desc", "asc")}
                  className="!font-bold !text-gray-700 !text-xs sm:!text-sm !py-2.5 cursor-pointer select-none hover:text-[#F96176]"
                >
                  Vehicle {renderSortArrow("vehicle_asc", "vehicle_desc")}
                </TableCell>
                <TableCell
                  onClick={() => toggleColumnSort("company_asc", "company_desc", "asc")}
                  className="!font-bold !text-gray-700 !text-xs sm:!text-sm !py-2.5 cursor-pointer select-none hover:text-[#F96176]"
                >
                  Company {renderSortArrow("company_asc", "company_desc")}
                </TableCell>
                <TableCell className="!font-bold !text-gray-700 !text-xs sm:!text-sm !py-2.5">
                  Type
                </TableCell>
                <TableCell
                  onClick={() => toggleColumnSort("unit_asc", "unit_desc", "desc")}
                  className="!font-bold !text-gray-700 !text-xs sm:!text-sm !py-2.5 cursor-pointer select-none hover:text-[#F96176]"
                >
                  Current Miles/Hours {renderSortArrow("unit_asc", "unit_desc")}
                </TableCell>
                <TableCell
                  onClick={() => toggleColumnSort("date_asc", "date_desc", "desc")}
                  className="!font-bold !text-gray-700 !text-xs sm:!text-sm !py-2.5 cursor-pointer select-none hover:text-[#F96176]"
                >
                  Date {renderSortArrow("date_asc", "date_desc")}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sortedVehicles.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    align="center"
                    className="py-10 text-gray-500 text-sm"
                  >
                    No vehicles found matching current filter.
                  </TableCell>
                </TableRow>
              ) : (
                sortedVehicles.map((vehicle) => {
                  const adjoiningEntries = getAdjoiningEntries(vehicle);
                  const reading = getVehicleDisplayReading(
                    vehicle,
                    adjoiningEntries
                  );
                  return (
                    <TableRow
                      key={vehicle.id}
                      className="hover:bg-gray-50/60 transition"
                    >
                      <TableCell className="!text-xs sm:!text-sm !font-semibold !text-gray-900 !py-2.5">
                        {vehicle.vehicleNumber}
                      </TableCell>
                      <TableCell className="!text-xs sm:!text-sm !text-gray-700 !py-2.5">
                        {vehicle.companyName}
                      </TableCell>
                      <TableCell className="!py-2.5">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-semibold rounded-md ${
                            vehicle.vehicleType === "Truck"
                              ? "bg-rose-50 text-[#F96176] border border-rose-200"
                              : "bg-purple-50 text-purple-700 border border-purple-200"
                          }`}
                        >
                          {vehicle.vehicleType}
                        </span>
                      </TableCell>
                      <TableCell className="!text-xs sm:!text-sm !font-medium !text-gray-800 !py-2.5">
                        {reading ? (
                          <Link
                            href={`/account/my-vehicles/${vehicle.id}#miles-hours-history`}
                            className="hover:text-[#F96176] hover:underline cursor-pointer"
                            title="Click to view history"
                          >
                            {reading}
                          </Link>
                        ) : (
                          ""
                        )}
                      </TableCell>
                      <TableCell className="!text-xs sm:!text-sm !text-gray-700 !py-2.5">
                        {getVehicleLatestDate(vehicle, adjoiningEntries)}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </div>
    </div>
  );
};
// ─────────────────────────────────────────────────────────────────────────────

export default function RecordsPage() {
  const [companies, setCompanies] = useState<CompanyType[]>([]);
  const [vehicles, setVehicles] = useState<VehicleTypes[]>([]);
  const [assignedVehicles, setAssignedVehicles] = useState<VehicleTypes[]>([]);
  const [services, setServices] = useState<ServiceData[]>([]);
  const [records, setRecords] = useState<ServiceRecord[]>([]);
  const recordsAdjoiningMap = useMemo(
    () => buildAdjoiningEntriesMap(records),
    [records]
  );
  const getVehicleAdjoining = useCallback(
    (vehicle: VehicleTypes | null | undefined) =>
      getAdjoiningEntriesFromMap(recordsAdjoiningMap, vehicle),
    [recordsAdjoiningMap]
  );
  const [highlightedRecordId, setHighlightedRecordId] = useState<string | null>(
    null
  );
  const {
    user,
    userData: authUserData,
    effectiveOwnerId: authEffectiveOwnerId,
  } = useAuth() || { user: null };
  const [effectiveUserId, setEffectiveUserId] = useState("");
  const [userRole, setUserRole] = useState("");

  // Search & Filter State
  const [filterVehicle, setFilterVehicle] = useState("");
  const [filterService, setFilterService] = useState("");
  const [filterOtherService, setFilterOtherService] = useState("");
  const [filterInvoice, setFilterInvoice] = useState("");
  const [filterDescription, setFilterDescription] = useState("");
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [searchType, setSearchType] = useState<
    | "vehicle"
    | "service"
    | "other_service"
    | "date"
    | "invoice"
    | "description"
    | "all"
  >("all");

  // Export Data Modal State
  const [showExportModal, setShowExportModal] = useState(false);

  // Duplicate Invoice Alert State
  const [showDuplicateInvoiceModal, setShowDuplicateInvoiceModal] =
    useState(false);
  const [duplicateInvoiceRecord, setDuplicateInvoiceRecord] =
    useState<ServiceRecord | null>(null);

  // Carrier Fleet Mode State
  const [vehicleScope, setVehicleScope] = useState<VehicleScope>("my");
  const [carrierVehicles, setCarrierVehicles] = useState<CarrierVehicleDoc[]>([]);
  const [carrierRecords, setCarrierRecords] = useState<RecordData[]>([]);

  // Add Records Form State
  const [selectedVehicle, setSelectedVehicle] = useState("");
  const [selectedServices, setSelectedServices] = useState<Set<string>>(
    new Set()
  );
  const [servicePackages, setServicePackages] = useState<ServicePackage[]>([]);
  const [selectedPackages, setSelectedPackages] = useState<Set<string>>(
    new Set()
  );

  const [selectedSubServices, setSelectedSubServices] = useState<{
    [key: string]: string[];
  }>({});
  const [serviceDefaultValues, setServiceDefaultValues] = useState<{
    [key: string]: number;
  }>({});
  const [expandedService, setExpandedService] = useState<string | null>(null);
  const [miles, setMiles] = useState("");
  const [hours, setHours] = useState("");
  const [date, setDate] = useState("");
  const [workshopName, setWorkshopName] = useState("");
  const [workshopList, setWorkshopList] = useState<string[]>([]);
  const [isOtherServiceSelected, setIsOtherServiceSelected] =
    useState<boolean>(false);
  const [otherServiceName, setOtherServiceName] = useState<string>("");
  const [invoice, setInvoice] = useState("");
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [description, setDescription] = useState("");
  const [showAddRecords, setShowAddRecords] = useState(false);
  const [showSearchFilter, setShowSearchFilter] = useState(false);
  const [serviceSearchText, setServiceSearchText] = useState("");

  const [activeTab, setActiveTab] = useState<"records" | "miles">("records");

  // Quick / Short Filter States
  const [quickCompanyFilter, setQuickCompanyFilter] = useState<string>("all");
  const [quickVehicleMakeFilter, setQuickVehicleMakeFilter] =
    useState<string>("all");
  const [quickVehicleFilter, setQuickVehicleFilter] = useState<string>("all");
  const [quickPaymentFilter, setQuickPaymentFilter] = useState<
    "all" | "paid" | "unpaid" | "partial"
  >("all");
  const [quickWorkshopFilter, setQuickWorkshopFilter] = useState<string>("all");
  const [quickTypeFilter, setQuickTypeFilter] = useState<
    "all" | "truck" | "trailer"
  >("all");
  const [quickSortOption, setQuickSortOption] = useState<
    | "date_desc"
    | "date_asc"
    | "amount_desc"
    | "amount_asc"
    | "unit_desc"
    | "vehicle_asc"
    | "vehicle_desc"
  >("date_desc");
  const [milesSortOption, setMilesSortOption] =
    useState<MilesSortOption>("date_desc");
  const [quickSearchText, setQuickSearchText] = useState<string>("");

  const isQuickFilterActive =
    quickCompanyFilter !== "all" ||
    quickVehicleMakeFilter !== "all" ||
    quickVehicleFilter !== "all" ||
    quickPaymentFilter !== "all" ||
    quickWorkshopFilter !== "all" ||
    quickTypeFilter !== "all" ||
    quickSortOption !== "date_desc" ||
    milesSortOption !== "date_desc" ||
    quickSearchText.trim() !== "";

  const clearQuickFilters = () => {
    setQuickCompanyFilter("all");
    setQuickVehicleMakeFilter("all");
    setQuickVehicleFilter("all");
    setQuickPaymentFilter("all");
    setQuickWorkshopFilter("all");
    setQuickTypeFilter("all");
    setQuickSortOption("date_desc");
    setMilesSortOption("date_desc");
    setQuickSearchText("");
  };

  // Persist & restore search/filter state when navigating View (/records/[id]) -> Back
  const searchStateRef = useRef({
    quickSearchText,
    quickCompanyFilter,
    quickVehicleMakeFilter,
    quickVehicleFilter,
    quickPaymentFilter,
    quickWorkshopFilter,
    quickTypeFilter,
    quickSortOption,
    milesSortOption,
    activeTab,
    vehicleScope,
    filterVehicle,
    filterService,
    filterOtherService,
    filterInvoice,
    filterDescription,
    startDate: startDate ? startDate.toISOString() : null,
    endDate: endDate ? endDate.toISOString() : null,
    searchType,
  });

  useEffect(() => {
    searchStateRef.current = {
      quickSearchText,
      quickCompanyFilter,
      quickVehicleMakeFilter,
      quickVehicleFilter,
      quickPaymentFilter,
      quickWorkshopFilter,
      quickTypeFilter,
      quickSortOption,
      milesSortOption,
      activeTab,
      vehicleScope,
      filterVehicle,
      filterService,
      filterOtherService,
      filterInvoice,
      filterDescription,
      startDate: startDate ? startDate.toISOString() : null,
      endDate: endDate ? endDate.toISOString() : null,
      searchType,
    };
  }, [
    quickSearchText,
    quickCompanyFilter,
    quickVehicleMakeFilter,
    quickVehicleFilter,
    quickPaymentFilter,
    quickWorkshopFilter,
    quickTypeFilter,
    quickSortOption,
    milesSortOption,
    activeTab,
    vehicleScope,
    filterVehicle,
    filterService,
    filterOtherService,
    filterInvoice,
    filterDescription,
    startDate,
    endDate,
    searchType,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem("recordsReturningFromView") !== "1") return;

    try {
      const savedRaw = sessionStorage.getItem("recordsSearchState_v1");
      if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        if (typeof saved.quickSearchText === "string") {
          setQuickSearchText(saved.quickSearchText);
        }
        if (typeof saved.quickCompanyFilter === "string") {
          setQuickCompanyFilter(saved.quickCompanyFilter);
        }
        if (typeof saved.quickVehicleMakeFilter === "string") {
          setQuickVehicleMakeFilter(saved.quickVehicleMakeFilter);
        }
        if (typeof saved.quickVehicleFilter === "string") {
          setQuickVehicleFilter(saved.quickVehicleFilter);
        }
        if (saved.quickPaymentFilter) {
          setQuickPaymentFilter(saved.quickPaymentFilter);
        }
        if (typeof saved.quickWorkshopFilter === "string") {
          setQuickWorkshopFilter(saved.quickWorkshopFilter);
        }
        if (saved.quickTypeFilter) {
          setQuickTypeFilter(saved.quickTypeFilter);
        }
        if (saved.quickSortOption) {
          setQuickSortOption(saved.quickSortOption);
        }
        if (saved.milesSortOption) {
          setMilesSortOption(saved.milesSortOption);
        }
        if (saved.activeTab === "records" || saved.activeTab === "miles") {
          setActiveTab(saved.activeTab);
        }
        if (saved.vehicleScope === "my" || saved.vehicleScope === "carrier") {
          setVehicleScope(saved.vehicleScope);
        }
        if (typeof saved.filterVehicle === "string") {
          setFilterVehicle(saved.filterVehicle);
        }
        if (typeof saved.filterService === "string") {
          setFilterService(saved.filterService);
        }
        if (typeof saved.filterOtherService === "string") {
          setFilterOtherService(saved.filterOtherService);
        }
        if (typeof saved.filterInvoice === "string") {
          setFilterInvoice(saved.filterInvoice);
        }
        if (typeof saved.filterDescription === "string") {
          setFilterDescription(saved.filterDescription);
        }
        if (saved.startDate) {
          const parsedStart = new Date(saved.startDate);
          if (!isNaN(parsedStart.getTime())) setStartDate(parsedStart);
        }
        if (saved.endDate) {
          const parsedEnd = new Date(saved.endDate);
          if (!isNaN(parsedEnd.getTime())) setEndDate(parsedEnd);
        }
        if (saved.searchType) {
          setSearchType(saved.searchType);
        }
      }
    } catch (err) {
      console.warn("Could not restore /records search state:", err);
    }

    const clearTimer = setTimeout(() => {
      sessionStorage.removeItem("recordsReturningFromView");
    }, 600);
    return () => clearTimeout(clearTimer);
  }, []);

  //for editing
  const [isEditing, setIsEditing] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  const [selectedVehicleData, setSelectedVehicleData] =
    useState<VehicleTypes | null>(null);

  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);

  // Multiple Documents Upload State
  const [recordDocuments, setRecordDocuments] = useState<
    Array<{
      id: string;
      file?: File;
      previewUrl?: string;
      imageUrl?: string;
      customText: string;
      fileType?: string;
      isExisting?: boolean;
    }>
  >([]);

  // Add Miles Form State
  const [showAddMiles, setShowAddMiles] = useState(false);
  const [showPopup, setShowPopup] = useState(false);
  const [showLowerMileageConfirm, setShowLowerMileageConfirm] = useState(false);
  const [lowerMileageInfo, setLowerMileageInfo] = useState<{
    currentReading: number;
    enteredValue: number;
    unit: string;
    vehicleNumber: string;
  } | null>(null);

  const [todayMiles, setTodayMiles] = useState("");
  const [selectedVehicleType, setSelectedVehicleType] = useState("");
  const printRef = useRef<HTMLDivElement>(null);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isRecordSaving, setIsRecordSaving] = useState(false);
  const [isMilesSaving, setIsMilesSaving] = useState(false);
  const [summaryStartDate, setSummaryStartDate] = useState<Date | null>(null);
  const [summaryEndDate, setSummaryEndDate] = useState<Date | null>(null);
  const [userData, setUserData] = useState<ProfileValues | null>(null);
  const [role, setRole] = useState("");
  const [selectedVehicleTypeFilter, setSelectedVehicleTypeFilter] = useState<
    "all" | "truck" | "trailer"
  >("all");
  const [selectedVehiclesForFilter, setSelectedVehiclesForFilter] = useState<
    Set<string>
  >(new Set());
  const [showVehicleFilter, setShowVehicleFilter] = useState(false);
  const [otherExpensesRecords, setOtherExpensesRecords] = useState<
    OtherExpenseRecord[]
  >([]);
  const [isOtherExpenseModalOpen, setIsOtherExpenseModalOpen] = useState(false);
  const [showAddModeChooser, setShowAddModeChooser] = useState(false);
  const [showAiUploadModal, setShowAiUploadModal] = useState(false);
  const [isAiBulkSaving, setIsAiBulkSaving] = useState(false);
  const [aiBulkSaveProgress, setAiBulkSaveProgress] = useState("");
  const [aiExtractedPreview, setAiExtractedPreview] = useState<{
    warnings: string[];
    confidence: "high" | "medium" | "low";
    extractedVehicleNumber?: string;
    fileName: string;
    fileType: "pdf" | "image";
    previewUrl: string;
    showSourceDoc: boolean;
  } | null>(null);

  const isOwnerAccount =
    role === "Owner" ||
    userRole === "Owner" ||
    userData?.role === "Owner";

  const isSubOwnerUser =
    !isOwnerAccount &&
    ((userData as any)?.isTeamMember === true ||
      Boolean(userData?.createdBy && userData.createdBy.trim().length > 0));

  const expensesEffectiveUserId =
    isSubOwnerUser && userData?.createdBy && userData.createdBy.trim().length > 0
      ? userData.createdBy.trim()
      : effectiveUserId || user?.uid || "";

  const canViewRecords = isOwnerAccount || userData?.isView === true;
  const canAddRecords = isOwnerAccount || userData?.isAdd === true;
  const canEditRecords = isOwnerAccount || userData?.isEdit === true;
  const canPayInvoice = canAccessPayInvoice(userData as any);

  const canViewOtherExpenses =
    isOwnerAccount || (userData as any)?.expensesPermission?.view === true;

  const canAddOtherExpenses =
    isOwnerAccount || (userData as any)?.expensesPermission?.add === true;

  const [validationErrors, setValidationErrors] = useState<{
    [key: string]: string;
  }>({});

  const [permissionModal, setPermissionModal] = useState<PermissionModalState>({
    open: false,
    title: "Access Restricted",
    actionName: "",
    message: "",
  });

  const openPermissionModal = useCallback(
    (actionName: string, customMsg?: string) => {
      setPermissionModal({
        open: true,
        title: "Permission Denied",
        actionName,
        message:
          customMsg ||
          `You do not have permission to ${actionName}. Please contact your administrator or company owner to request edit access.`,
      });
    },
    []
  );

  const closePermissionModal = useCallback(() => {
    setPermissionModal((prev) => ({ ...prev, open: false }));
  }, []);

  const handleRedirect = ({ path }: RedirectProps): void => {
    setShowPopup(false);
    window.location.href = path;
  };

  useEffect(() => {
    if (!user?.uid) return;

    if (authUserData) {
      const typedData = authUserData as unknown as ProfileValues;
      setUserData(typedData);
      setUserRole(typedData.role || "");
      setRole(typedData.role || "");
      setEffectiveUserId(authEffectiveOwnerId || user.uid);
      return;
    }

    const fetchEffectiveUserData = async () => {
      try {
        const userDoc = await getDoc(doc(db, "Users", user.uid));
        if (userDoc.exists()) {
          const userData = userDoc.data() as ProfileValues;
          setUserData(userData);
          setUserRole(userData.role || "");
          setRole(userData.role || "");

          if (userData.role !== "Owner" && userData.createdBy) {
            setEffectiveUserId(userData.createdBy);
          } else {
            setEffectiveUserId(user.uid);
          }
        }
      } catch (error) {
        console.error("Error fetching user data:", error);
      }
    };

    fetchEffectiveUserData();
  }, [user?.uid, authUserData, authEffectiveOwnerId]);

  // const fetchVehicles = async () => {
  //   if (!effectiveUserId) return;

  //   try {
  //     const vehiclesRef = collection(db, "Users", effectiveUserId, "Vehicles");
  //     const q = query(vehiclesRef, where("active", "==", true));

  //     // Replace getDocs with onSnapshot for real-time updates
  //     const unsubscribe = onSnapshot(q, (snapshot) => {
  //       const vehiclesList = snapshot.docs.map(
  //         (doc) =>
  //           ({
  //             id: doc.id,
  //             ...doc.data(),
  //           } as VehicleTypes)
  //       );
  //       setVehicles(vehiclesList);
  //     });

  //     // Return the unsubscribe function to clean up later
  //     return unsubscribe;
  //   } catch (error) {
  //     console.error("Error fetching vehicles:", error);
  //   }
  // };

  const fetchServices = async () => {
    try {
      const servicesDoc = await getDoc(doc(db, "metadata", "serviceData"));
      if (servicesDoc.exists()) {
        const servicesData = servicesDoc.data().data || [];
        setServices(servicesData);

        // Extract unique package names
        const uniquePackages = new Set<string>();
        servicesData.forEach((service: ServiceData) => {
          if (service.pName) {
            service.pName.forEach((pkg) => uniquePackages.add(pkg));
          }
        });
      }
    } catch (error) {
      console.error("Error fetching services:", error);
      // toast.error("Failed to fetch services");
    }
  };

  const fetchServicePackages = async () => {
    try {
      const packagesDoc = await getDoc(
        doc(db, "metadata", "nServicesPackages")
      );
      if (packagesDoc.exists()) {
        const packagesData = packagesDoc.data().data || [];
        console.log("Fetched packages:", packagesData); // Debug log
        setServicePackages(packagesData);
      } else {
        console.log("No packages document found");
      }
    } catch (error) {
      console.error("Error fetching service packages:", error);
      // toast.error("Failed to fetch service packages");
    }
  };

  const updateServiceDefaultValues = async () => {
    if (!selectedVehicle || !effectiveUserId) return;

    try {
      const vehicleRef = doc(
        db,
        "Users",
        effectiveUserId,
        "Vehicles",
        selectedVehicle
      );
      const vehicleDoc = await getDoc(vehicleRef);

      if (!vehicleDoc.exists()) return;

      const vehicleServices = vehicleDoc.data()?.services || [];
      const newDefaults: { [key: string]: number } = {};

      for (const serviceId of selectedServices) {
        // First check if vehicle has a default for this service
        const vehicleService = vehicleServices.find(
          (s: { serviceId: string }) => s.serviceId === serviceId
        );

        if (vehicleService?.defaultNotificationValue !== undefined) {
          // Use vehicle-specific default value directly (don't multiply by 1000)
          newDefaults[serviceId] = Number(
            vehicleService.defaultNotificationValue
          );
          continue;
        }

        // Fall back to metadata defaults if no vehicle-specific default
        const service = services.find((s) => s.sId === serviceId);
        const engineName =
          selectedVehicleData?.engineNumber?.toUpperCase() ||
          selectedVehicleData?.engineName?.toUpperCase() ||
          "";
        const vehType = (selectedVehicleData?.vehicleType || "").toUpperCase();
        const dValues = service?.dValues || [];

        let matchingDValue = dValues.find(
          (dv) =>
            dv.brand &&
            engineName &&
            dv.brand.toString().toUpperCase() === engineName
        );

        if (!matchingDValue) {
          matchingDValue =
            dValues.find(
              (dv) =>
                dv.brand &&
                (dv.brand.toString().toUpperCase() === "ALL" ||
                  dv.brand.toString().toUpperCase() === "TRAILER" ||
                  (vehType && dv.brand.toString().toUpperCase() === vehType))
            ) || dValues[0];
        }

        if (matchingDValue) {
          const [baseValue] = matchingDValue.value
            .toString()
            .split(",")
            .map(Number);
          let value = baseValue;

          const rawType = (matchingDValue.type || "").toLowerCase();
          if (
            rawType === "reading" ||
            (!rawType && (service?.vType || "").toLowerCase() === "truck")
          ) {
            value = baseValue * 1000;
          }

          newDefaults[serviceId] = value;
        }
      }

      setServiceDefaultValues(newDefaults);
    } catch (error) {
      console.error("Error updating service defaults:", error);
    }
  };

  const extractSubServices = (subServices: unknown): string[] => {
    if (!subServices || !Array.isArray(subServices)) return [];
    const result: string[] = [];
    subServices.forEach((item) => {
      if (typeof item === "string") {
        result.push(item);
      } else if (item && typeof item === "object") {
        const itemObj = item as Record<string, unknown>;
        if (Array.isArray(itemObj.sName)) {
          itemObj.sName.forEach((n) => result.push(String(n)));
        } else if (typeof itemObj.sName === "string") {
          result.push(itemObj.sName);
        } else if (typeof itemObj.name === "string") {
          result.push(itemObj.name);
        }
      }
    });
    return result;
  };

  const handleAddRecordVehicleSelect = (value: string) => {
    const previousVehicleType = (
      selectedVehicleData?.vehicleType ||
      selectedVehicleType ||
      ""
    ).toLowerCase();

    // Look up vehicle in selectableVehicles, carrierVehicles, or vehicles
    let vehicleData: VehicleTypes | null =
      selectableVehicles.find((v) => v.id === value) ||
      vehicles.find((v) => v.id === value) ||
      null;

    if (!vehicleData && vehicleScope === "carrier") {
      const cv = carrierVehicles.find(
        (c) => c.vehicleId === value || c.id === value
      );
      if (cv) {
        vehicleData = {
          id: cv.vehicleId,
          vehicleNumber: cv.vehicleNumber,
          vehicleType: cv.vehicleType,
          companyName: cv.companyName,
          vin: cv.vin,
          currentMiles: cv.currentMiles,
          isAssignedToOther: false,
          active: cv.status === "active",
        } as unknown as VehicleTypes;
      }
    }

    const newVehicleType = (vehicleData?.vehicleType || "").toLowerCase();

    setSelectedVehicle(value);
    setSelectedVehicleData(vehicleData);
    if (vehicleData?.vehicleType) {
      setSelectedVehicleType(vehicleData.vehicleType);
    }

    // If switching between different vehicle types (e.g. Truck -> Trailer or Trailer -> Truck),
    // reset services and packages to prevent incompatibility.
    // BUT if switching within the same vehicle type (e.g. Truck -> Truck),
    // preserve the user's selected services!
    if (
      previousVehicleType &&
      newVehicleType &&
      previousVehicleType !== newVehicleType
    ) {
      setSelectedServices(new Set());
      setSelectedSubServices({});
      setSelectedPackages(new Set());
      setIsOtherServiceSelected(false);
      setOtherServiceName("");
    }

    if (vehicleData && !isEditing) {
      if (isDryVanVehicle(vehicleData)) {
        setMiles("");
        setHours("");
        setTodayMiles("");
      } else {
        const adjoining = getVehicleAdjoining(vehicleData);
        if (vehicleData.vehicleType === "Truck") {
          const latestMiles = getVehiclePreviousReading(
            vehicleData,
            "Truck",
            adjoining
          );
          setMiles(latestMiles > 0 ? String(latestMiles) : "25000");
        } else if (vehicleData.vehicleType === "Trailer") {
          const latestHours = getVehiclePreviousReading(
            vehicleData,
            "Trailer",
            adjoining
          );
          setHours(latestHours > 0 ? String(latestHours) : "2500");
        }
      }
    }

    if (vehicleData) {
      const isDryVan = isDryVanVehicle(vehicleData);
      const availableServices = services
        .filter((service) => {
          const matchesVehicleType =
            !vehicleData ||
            (service.vType || "").toLowerCase() ===
              (vehicleData.vehicleType || "").toLowerCase();
          const isExcludedService = DRY_VAN_EXCLUDED_SERVICES.includes(
            service.sName
          );
          return matchesVehicleType && !(isDryVan && isExcludedService);
        })
        .sort((a, b) => a.sName.localeCompare(b.sName));

      const formattedServices = availableServices.map((s, idx) => {
        const subs = extractSubServices(s.subServices);
        return {
          "#": idx + 1,
          "Service Name": s.sName,
          "Sub-Services": subs.length > 0 ? subs.join(", ") : "—",
          Type: s.vType,
        };
      });

      console.group(
        `%c🚗 SELECTED VEHICLE: ${vehicleData.vehicleNumber} | ${vehicleData.companyName} (${vehicleData.vehicleType})`,
        "color: #F96176; font-weight: bold; font-size: 14px;"
      );
      console.log(
        `📌 Total Available Services for this vehicle: ${availableServices.length}`
      );

      console.log(
        "%c📊 TABLE OF SERVICES & SUBSERVICES:",
        "color: #3B82F6; font-weight: bold;"
      );
      console.table(formattedServices);

      console.log(
        "%c📋 COMMA-SEPARATED SERVICES LIST (Copy for Excel):",
        "color: #10B981; font-weight: bold;"
      );
      console.log(availableServices.map((s) => s.sName).join(", "));

      console.log(
        "%c📦 COMPLETE SERVICES & SUBSERVICES JSON OBJECT (Copy as JSON):",
        "color: #8B5CF6; font-weight: bold;"
      );
      console.log(
        JSON.stringify(
          availableServices.map((s) => ({
            serviceName: s.sName,
            serviceId: s.sId,
            vehicleType: s.vType,
            subServices: extractSubServices(s.subServices),
          })),
          null,
          2
        )
      );
      console.groupEnd();
    }
  };

  const handleServiceSelect = (serviceId: string) => {
    const newSelectedServices = new Set(selectedServices);
    const isServiceSelected = newSelectedServices.has(serviceId);
    const service = services.find((s) => s.sId === serviceId);

    if (isServiceSelected) {
      // Deselect the service
      newSelectedServices.delete(serviceId);

      // Remove any subservices for this service
      setSelectedSubServices((prev) => {
        const newSubServices = { ...prev };
        delete newSubServices[serviceId];
        return newSubServices;
      });

      // Clear validation error for this service
      setValidationErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors[serviceId];
        return newErrors;
      });
    } else {
      // Select the service
      newSelectedServices.add(serviceId);

      // Initialize subservices if they exist
      if (service?.subServices) {
        const subServiceNames = service.subServices
          .flatMap((sub) => sub.sName)
          .filter((name) => name.trim().length > 0);

        if (subServiceNames.length > 0) {
          setSelectedSubServices((prev) => ({
            ...prev,
            [serviceId]: [],
          }));

          // Set validation error if service requires subservices
          setValidationErrors((prev) => ({
            ...prev,
            [serviceId]: "Select at least one sub-service",
          }));
        }
      }
    }

    setSelectedServices(newSelectedServices);
    updateServiceDefaultValues();

    // Only expand if the service has subservices and we're selecting it
    if (
      service?.subServices &&
      service.subServices.length > 0 &&
      !isServiceSelected
    ) {
      setExpandedService(serviceId);
      console.log("Expanded service:", expandedService);
    }
  };

  const handleAddMiles = async (confirmLowerBypass = false) => {
    setIsMilesSaving(true);
    if (!selectedVehicle || !todayMiles || !effectiveUserId) {
      toast.error("Please select a vehicle and enter miles/hours.");
      setIsMilesSaving(false);
      return;
    }

    // Carrier Fleet Mode: Update carriersVehicles
    if (vehicleScope === "carrier") {
      try {
        const cv = carrierVehicles.find(
          (c) => c.vehicleId === selectedVehicle || c.id === selectedVehicle
        );
        if (!cv) {
          toast.error("Carrier vehicle not found.");
          setIsMilesSaving(false);
          return;
        }
        const enteredValue = parseInt(todayMiles, 10);
        if (isNaN(enteredValue) || enteredValue < 0) {
          toast.error("Please enter a valid mileage number.");
          setIsMilesSaving(false);
          return;
        }

        const currentCarrierReading = Number(cv.currentMiles || 0);
        if (
          !confirmLowerBypass &&
          currentCarrierReading > 0 &&
          enteredValue < currentCarrierReading
        ) {
          setLowerMileageInfo({
            currentReading: currentCarrierReading,
            enteredValue,
            unit: cv.vehicleType === "Truck" ? "mi" : "hrs",
            vehicleNumber: cv.vehicleNumber || "",
          });
          setShowLowerMileageConfirm(true);
          setIsMilesSaving(false);
          return;
        }

        await updateDoc(doc(db, "carriersVehicles", cv.id), {
          currentMiles: enteredValue,
          updatedAt: serverTimestamp(),
        });

        // Condition requested by user:
        // If Owner A (Lender): Skip calling Cloud Function!
        if (cv.fromId === effectiveUserId) {
          toast.success(
            `Miles updated for ${cv.vehicleNumber} (internal record). Push notification skipped as unit is assigned out.`
          );
        } else {
          // If Owner B (Carrier): Trigger notifications automatically
          toast.success(
            `Miles updated for ${cv.vehicleNumber}! Owner notified.`
          );
        }

        setShowLowerMileageConfirm(false);
        setLowerMileageInfo(null);
        setShowAddMiles(false);
        setTodayMiles("");
        setSelectedVehicle("");
        setSelectedVehicleData(null);
      } catch (err: any) {
        console.error("Error saving carrier miles:", err);
        toast.error("Failed to save carrier miles: " + err.message);
      } finally {
        setIsMilesSaving(false);
      }
      return;
    }

    const vehicleData = vehicles.find((v) => v.id === selectedVehicle);
    if (!vehicleData) {
      toast.error("Vehicle data not found.");
      setIsMilesSaving(false);
      return;
    }

    if (isDryVanVehicle(vehicleData)) {
      toast.error(
        "Dry Van trailers do not require miles or hours readings."
      );
      setIsMilesSaving(false);
      return;
    }

    try {
      // Check if current user is team member and get owner ID
      const currentUserDoc = await getDoc(doc(db, "Users", effectiveUserId));
      const isTeamMember = currentUserDoc.data()?.isTeamMember || false;
      const ownerId = isTeamMember
        ? currentUserDoc.data()?.createdBy || effectiveUserId
        : effectiveUserId;

      const vehicleRef = doc(
        db,
        "Users",
        effectiveUserId,
        "Vehicles",
        selectedVehicle
      );
      const vehicleDoc = await getDoc(vehicleRef);

      if (!vehicleDoc.exists()) {
        toast.error("Vehicle data not found.");
        return;
      }

      const currentReadingField =
        selectedVehicleType === "Truck" ? "currentMiles" : "hoursReading";
      const prevReadingField =
        selectedVehicleType === "Truck"
          ? "prevMilesValue"
          : "prevHoursReadingValue";
      const readingArrayField =
        selectedVehicleType === "Truck"
          ? "currentMilesArray"
          : "hoursReadingArray";
      const readingValueField =
        selectedVehicleType === "Truck" ? "miles" : "hours";

      const latestKnownReading = getVehiclePreviousReading(
        vehicleData,
        selectedVehicleType,
        getVehicleAdjoining(vehicleData)
      );
      const rawDocReading = parseInt(
        vehicleDoc.data()[currentReadingField] || "0",
        10
      );
      const currentReading =
        latestKnownReading > 0 ? latestKnownReading : rawDocReading;
      const enteredValue = parseInt(todayMiles, 10);

      if (isNaN(enteredValue) || enteredValue < 0) {
        toast.error(
          `Please enter a valid ${
            selectedVehicleType === "Truck" ? "miles" : "hours"
          } reading.`
        );
        setIsMilesSaving(false);
        return;
      }

      if (
        !confirmLowerBypass &&
        currentReading > 0 &&
        enteredValue < currentReading
      ) {
        setLowerMileageInfo({
          currentReading,
          enteredValue,
          unit: selectedVehicleType === "Truck" ? "mi" : "hrs",
          vehicleNumber: vehicleData.vehicleNumber || "",
        });
        setShowLowerMileageConfirm(true);
        setIsMilesSaving(false);
        return;
      }

      const data = {
        updatedAt: new Date().toISOString().split("T")[0],
        [prevReadingField]: currentReading.toString(),
        [currentReadingField]: enteredValue.toString(),
        [readingValueField]: enteredValue.toString(),
        [readingArrayField]: arrayUnion({
          [readingValueField]: enteredValue,
          date: new Date().toISOString(),
        }),
      };

      // Update owner's vehicle first
      const ownerVehicleRef = doc(
        db,
        "Users",
        ownerId,
        "Vehicles",
        selectedVehicle
      );
      await updateDoc(ownerVehicleRef, data);

      // Query all team members under this owner
      const teamMembersQuery = query(
        collection(db, "Users"),
        where("createdBy", "==", ownerId),
        where("isTeamMember", "==", true)
      );

      const teamMembersSnapshot = await getDocs(teamMembersQuery);

      // Save to all team members who have this vehicle
      for (const memberDoc of teamMembersSnapshot.docs) {
        const teamMemberUid = memberDoc.id;

        // Skip current user if they're a team member (we'll update them separately)
        if (isTeamMember && teamMemberUid === effectiveUserId) continue;

        const teamMemberVehicleRef = doc(
          db,
          "Users",
          teamMemberUid,
          "Vehicles",
          selectedVehicle
        );
        const teamMemberVehicleDoc = await getDoc(teamMemberVehicleRef);

        if (teamMemberVehicleDoc.exists()) {
          await updateDoc(teamMemberVehicleRef, data);
        }
      }

      // If current user is team member, also update their own vehicle
      if (isTeamMember && effectiveUserId !== ownerId) {
        const currentUserVehicleRef = doc(
          db,
          "Users",
          effectiveUserId,
          "Vehicles",
          selectedVehicle
        );
        const currentUserVehicleDoc = await getDoc(currentUserVehicleRef);

        if (currentUserVehicleDoc.exists()) {
          await updateDoc(currentUserVehicleRef, data);
        }
      }

      // Check DataServices for the owner and trigger service reminder notifications
      try {
        const dataServicesQuery = query(
          collection(db, "Users", ownerId, "DataServices"),
          where("vehicleId", "==", selectedVehicle)
        );
        const dataServicesSnapshot = await getDocs(dataServicesQuery);

        const isTruck = selectedVehicleType === "Truck";
        const milesCallPayload = {
          userId: effectiveUserId,
          ownerId: ownerId,
          vehicleId: selectedVehicle,
          actionType: "miles",
          source: "Web",
          enteredMiles: isTruck ? enteredValue : null,
          previousMiles: isTruck ? currentReading : null,
          enteredHours: !isTruck ? enteredValue : null,
          previousHours: !isTruck ? currentReading : null,
        };

        if (dataServicesSnapshot.empty) {
          // Call cloud function to notify about missing services
          const checkAndNotify = httpsCallable(
            functions,
            "checkAndNotifyUserForVehicleService"
          );
          const result: any = await checkAndNotify(milesCallPayload);
          console.log(
            "Called checkAndNotifyUserForVehicleService for",
            selectedVehicle,
            result?.data
          );
          if (result?.data?.hasNotifications && result?.data?.message) {
            toast(result.data.message);
          }
        } else {
          // Call the cloud function to check for notifications
          const checkDataServices = httpsCallable(
            functions,
            "checkDataServicesAndNotify"
          );
          const result: any = await checkDataServices(milesCallPayload);
          console.log(
            "Check Data Services Cloud function result:",
            result.data,
            "vehicle Id",
            selectedVehicle
          );
          if (result?.data?.hasNotifications && result?.data?.message) {
            toast(result.data.message);
          }
        }
      } catch (cfErr) {
        console.error("Error triggering miles notification check:", cfErr);
      }

      // Log activity in audit_logs
      if (user) {
        const vehicleNum =
          vehicleDoc.data()?.vehicleNumber ||
          vehicleDoc.data()?.number ||
          selectedVehicle;
        const readingType = selectedVehicleType === "Truck" ? "Miles" : "Hours";

        logActivity({
          userId: user.uid,
          ownerId: ownerId,
          userName: user.displayName || user.email || "User",
          userEmail: user.email || "",
          action: "RECORD_UPDATE",
          category: "Records",
          title: `Updated ${readingType} for Vehicle #${vehicleNum}`,
          description: `Set ${readingType} to ${enteredValue} (Previous: ${currentReading}) for Vehicle #${vehicleNum}`,
          targetId: selectedVehicle,
          targetName: `Vehicle #${vehicleNum}`,
          metadata: {
            vehicleId: selectedVehicle,
            vehicleNumber: vehicleNum,
            vehicleType: selectedVehicleType,
            previousReading: currentReading,
            newReading: enteredValue,
            readingType,
          },
        });
      }

      toast.success(
        `${
          selectedVehicleType === "Truck" ? "Miles" : "Hours"
        } updated successfully!`
      );
      setShowLowerMileageConfirm(false);
      setLowerMileageInfo(null);
      setTodayMiles("");
      setShowAddMiles(false);
      setSelectedVehicle("");
      setSelectedVehicleType("");
    } catch (error) {
      console.error("Error updating miles/hours:", error);
      // toast.error(
      //   `Failed to save ${
      //     selectedVehicleType === "Truck" ? "miles" : "hours"
      //   }: ${error instanceof Error ? error.message : "Unknown error occurred"}`
      // );
    } finally {
      setIsMilesSaving(false);
    }
  };

  const handleVehicleSelect = async (value: string) => {
    setSelectedVehicle(value);
    setSelectedVehicleData(null);
    setSelectedPackages(new Set());

    if (!effectiveUserId || !value) {
      setSelectedVehicleType("");
      return;
    }

    // Populate immediately from local state so previous mileage/hours displays without flicker
    const immediateMatch = selectableVehicles.find((v) => v.id === value);
    if (immediateMatch) {
      setSelectedVehicleData(immediateMatch);
      setSelectedVehicleType(immediateMatch.vehicleType);
    }

    // Carrier Fleet Mode lookup
    if (vehicleScope === "carrier") {
      const cv = carrierVehicles.find(
        (c) => c.vehicleId === value || c.id === value
      );
      if (cv) {
        const vData = {
          id: cv.vehicleId,
          vehicleNumber: cv.vehicleNumber,
          vehicleType: cv.vehicleType,
          companyName: cv.companyName,
          vin: cv.vin,
          currentMiles: cv.currentMiles,
          isAssignedToOther: false,
          active: cv.status === "active",
        } as unknown as VehicleTypes;
        setSelectedVehicleData(vData);
        setSelectedVehicleType(cv.vehicleType);
        return;
      }
    }

    try {
      const vehicleRef = doc(db, "Users", effectiveUserId, "Vehicles", value);
      const vehicleDoc = await getDoc(vehicleRef);

      if (vehicleDoc.exists()) {
        const vehicleData = {
          id: vehicleDoc.id,
          ...vehicleDoc.data(),
        } as VehicleTypes;
        setSelectedVehicleData(vehicleData);
        setSelectedVehicleType(vehicleData.vehicleType);
      } else if (!immediateMatch) {
        toast.error("Vehicle data not found.");
      }
    } catch (error) {
      console.error("Error fetching vehicle data:", error);
      if (!immediateMatch) {
        toast.error("Failed to fetch vehicle data.");
      }
    }
  };

  const normalizePackageName = (name: string) => {
    return name.toLowerCase().replace(/\s+/g, "");
  };

  const handlePackageSelect = (selectedPackageNames: string[]) => {
    const newSelectedPackages = new Set(selectedPackageNames);

    // First, create a set of all services that should be selected based on packages
    const packageServices = new Set<string>();
    selectedPackageNames.forEach((pkg) => {
      services.forEach((service) => {
        if (
          service.pName &&
          service.pName.some(
            (p) => normalizePackageName(p) === normalizePackageName(pkg)
          )
        ) {
          packageServices.add(service.sId);
        }
      });
    });

    // Now determine which services to keep selected:
    // 1. All services from selected packages
    // 2. Any manually selected services that aren't part of any package
    const newSelectedServices = new Set<string>();

    // Add all services from selected packages
    packageServices.forEach((serviceId) => {
      newSelectedServices.add(serviceId);
    });

    // Add manually selected services that aren't in any package
    selectedServices.forEach((serviceId) => {
      const service = services.find((s) => s.sId === serviceId);
      // Only keep if service has no packages or isn't in any selected package
      if (!service?.pName || service.pName.length === 0) {
        newSelectedServices.add(serviceId);
      }
    });

    setSelectedServices(newSelectedServices);
    setSelectedPackages(newSelectedPackages);

    // Also clear subservices for any deselected services
    setSelectedSubServices((prev) => {
      const newSubServices = { ...prev };
      Object.keys(newSubServices).forEach((serviceId) => {
        if (!newSelectedServices.has(serviceId)) {
          delete newSubServices[serviceId];
        }
      });
      return newSubServices;
    });
  };

  const handleRecordFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files);
      const newItems = filesArray.map((file) => {
        const isPdf =
          file.type.toLowerCase().includes("pdf") ||
          file.name.toLowerCase().endsWith(".pdf");
        const cleanName = file.name.replace(/\.[^/.]+$/, "");
        return {
          id: Math.random().toString(36).substring(2, 9),
          file,
          previewUrl: isPdf ? undefined : URL.createObjectURL(file),
          customText: cleanName,
          fileType: isPdf ? "pdf" : "image",
          isExisting: false,
        };
      });
      setRecordDocuments((prev) => [...prev, ...newItems]);
      e.target.value = "";
    }
  };

  const handleRecordDocTextChange = (id: string, text: string) => {
    setRecordDocuments((prev) =>
      prev.map((doc) => (doc.id === id ? { ...doc, customText: text } : doc))
    );
  };

  const handleRemoveRecordDoc = (id: string) => {
    setRecordDocuments((prev) => prev.filter((doc) => doc.id !== id));
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleRecordFilesChange(e);
  };

  const uploadSingleRecordFile = async (
    file: File,
    customText: string,
    onProgressPercent?: (pct: number) => void
  ): Promise<{ imageUrl: string; text: string; fileType: string }> => {
    const isPdf =
      file.type.toLowerCase().includes("pdf") ||
      file.name.toLowerCase().endsWith(".pdf");
    const storageRef = ref(
      storage,
      `service-records/${effectiveUserId}/${Date.now()}_${file.name}`
    );
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: file.type || (isPdf ? "application/pdf" : "image/jpeg"),
    });

    const downloadURL = await new Promise<string>((resolve, reject) => {
      uploadTask.on(
        "state_changed",
        (snapshot) => {
          if (onProgressPercent && snapshot.totalBytes > 0) {
            onProgressPercent(
              (snapshot.bytesTransferred / snapshot.totalBytes) * 100
            );
          }
        },
        (err) => reject(err),
        async () => {
          try {
            const url = await getDownloadURL(uploadTask.snapshot.ref);
            resolve(url);
          } catch (urlErr) {
            reject(urlErr);
          }
        }
      );
    });

    return {
      imageUrl: downloadURL,
      text: customText.trim() || file.name.replace(/\.[^/.]+$/, ""),
      fileType: isPdf ? "pdf" : "image",
    };
  };

  const uploadAllRecordDocuments = async (): Promise<
    Array<{ imageUrl: string; text: string; fileType: string }>
  > => {
    if (!effectiveUserId || recordDocuments.length === 0) return [];

    try {
      setIsUploading(true);
      setUploadProgress(0);
      const results: Array<{
        imageUrl: string;
        text: string;
        fileType: string;
      }> = [];

      const totalDocs = recordDocuments.length;
      let completed = 0;

      for (const docItem of recordDocuments) {
        if (docItem.isExisting && docItem.imageUrl) {
          results.push({
            imageUrl: docItem.imageUrl,
            text: docItem.customText || "Service Document",
            fileType:
              docItem.fileType ||
              (docItem.imageUrl.toLowerCase().includes(".pdf")
                ? "pdf"
                : "image"),
          });
          completed++;
          setUploadProgress((completed / totalDocs) * 100);
          continue;
        }

        if (docItem.file) {
          const uploaded = await uploadSingleRecordFile(
            docItem.file,
            docItem.customText,
            (pct) => {
              setUploadProgress(
                (completed / totalDocs) * 100 + pct / totalDocs
              );
            }
          );
          results.push(uploaded);
          completed++;
          setUploadProgress((completed / totalDocs) * 100);
        }
      }

      setIsUploading(false);
      return results;
    } catch (error) {
      console.error("Error uploading record documents:", error);
      setIsUploading(false);
      throw error;
    }
  };

  const uploadImage = async (): Promise<string | null> => {
    if (recordDocuments.length === 0) return null;
    const docs = await uploadAllRecordDocuments();
    return docs.length > 0 ? docs[0].imageUrl : null;
  };

  // Derived unique workshop list from both workshopList state and records data
  const dynamicWorkshopList = Array.from(
    new Set([
      ...workshopList,
      ...records.map((r) => (r?.workshopName || "").trim()).filter(Boolean),
    ])
  ).sort(alphanumericSort);

  // Vehicles for display & selection for current user role
  const isSubOwner =
    !isOwnerAccount &&
    ((userData as any)?.isTeamMember === true ||
      Boolean(userData?.createdBy && userData.createdBy.trim().length > 0));

  const displayVehicles = useMemo(() => {
    if (isSubOwner) {
      const assignedIds = new Set(assignedVehicles.map((v) => v.id));
      const assignedNumbers = new Set(
        assignedVehicles
          .map((v) => (v.vehicleNumber || "").toLowerCase().trim())
          .filter(Boolean)
      );

      // Prefer matching against master vehicles (which contain up-to-date miles/hours arrays and master fields)
      const matched = vehicles.filter(
        (v) =>
          assignedIds.has(v.id) ||
          assignedNumbers.has((v.vehicleNumber || "").toLowerCase().trim())
      );

      if (matched.length > 0) {
        return [...matched].sort((a, b) =>
          alphanumericSort(a.vehicleNumber, b.vehicleNumber)
        );
      }
      return [...assignedVehicles].sort((a, b) =>
        alphanumericSort(a.vehicleNumber, b.vehicleNumber)
      );
    }
    return [...vehicles].sort((a, b) =>
      alphanumericSort(a.vehicleNumber, b.vehicleNumber)
    );
  }, [isSubOwner, assignedVehicles, vehicles]);

  const { assignedVehicleIds, assignedVehicleNumbers } = useMemo(() => {
    const ids = new Set<string>();
    const nums = new Set<string>();

    const vehiclesSource = [
      ...assignedVehicles,
      ...(isSubOwner ? displayVehicles : []),
    ];

    vehiclesSource.forEach((v) => {
      if (v.id) {
        ids.add(v.id.trim());
        ids.add(v.id.toLowerCase().trim());
      }
      const num = (v.vehicleNumber || (v as any).name || v.id || "")
        .toString()
        .trim();
      if (num) {
        const lower = num.toLowerCase();
        nums.add(lower);
        const clean = lower.replace(/[^a-z0-9]/g, "");
        if (clean) nums.add(clean);
      }
    });

    if (userData) {
      const directList = [
        ...(Array.isArray((userData as any).assignVehicle)
          ? (userData as any).assignVehicle
          : []),
        ...(Array.isArray((userData as any).selectedVehicles)
          ? (userData as any).selectedVehicles
          : []),
        ...(Array.isArray((userData as any).assignedVehicles)
          ? (userData as any).assignedVehicles
          : []),
      ];
      directList.forEach((item) => {
        const str = (item || "").toString().trim();
        if (str) {
          ids.add(str);
          ids.add(str.toLowerCase());
          const lower = str.toLowerCase();
          nums.add(lower);
          const clean = lower.replace(/[^a-z0-9]/g, "");
          if (clean) nums.add(clean);
        }
      });
    }

    return { assignedVehicleIds: ids, assignedVehicleNumbers: nums };
  }, [assignedVehicles, displayVehicles, isSubOwner, userData]);

  // Match a vehicle strictly by its Fleet Company (myCompany / mycomId),
  // separate from Vehicle Make (companyName: Freightliner, Volvo, Kenworth, etc.)
  const matchesFleetCompany = useCallback(
    (
      vehicle: Partial<VehicleTypes> | null | undefined,
      selectedCompany: string
    ) => {
      if (!vehicle) return false;
      const target = selectedCompany.toLowerCase().trim();
      const matchedCompany = companies.find(
        (c) =>
          c.companyName?.trim().toLowerCase() === target ||
          c.id === selectedCompany
      );
      const vMyComp = (vehicle.myCompany || "").toLowerCase().trim();
      if (vMyComp && vMyComp === target) return true;
      if (
        matchedCompany &&
        vehicle.mycomId &&
        vehicle.mycomId === matchedCompany.id
      ) {
        return true;
      }
      return false;
    },
    [companies]
  );

  // Derived unique fleet company list for quick filter (strictly Fleet Companies, not Vehicle Makes)
  const availableCompanies = useMemo(() => {
    const map = new Map<string, string>();
    if (isSubOwner) {
      displayVehicles.forEach((v) => {
        const linkedCompany = v.mycomId
          ? companies.find((c) => c.id === v.mycomId)?.companyName
          : "";
        const cName = (v.myCompany || linkedCompany || "").trim();
        if (cName) {
          map.set(cName.toLowerCase(), cName);
        }
      });
    } else {
      companies.forEach((c) => {
        if (c.companyName?.trim()) {
          map.set(c.companyName.trim().toLowerCase(), c.companyName.trim());
        }
      });
      vehicles.forEach((v) => {
        const cName = (v.myCompany || "").trim();
        if (cName) {
          map.set(cName.toLowerCase(), cName);
        }
      });
      records.forEach((r) => {
        const cName = (
          r?.myCompany ||
          r?.vehicleDetails?.myCompany ||
          ""
        ).trim();
        if (cName) {
          map.set(cName.toLowerCase(), cName);
        }
      });
    }
    return Array.from(map.values()).sort(alphanumericSort);
  }, [isSubOwner, displayVehicles, companies, vehicles, records]);

  // Derived available Vehicle Makes (same `companyName` field shown in Add Vehicle)
  const availableVehicleMakes = useMemo(() => {
    const map = new Map<string, string>();
    displayVehicles.forEach((v) => {
      const make = (v.companyName || "").trim();
      if (make) {
        const key = make.toLowerCase();
        if (!map.has(key)) map.set(key, make);
      }
    });
    records.forEach((r) => {
      const make = (r?.vehicleDetails?.companyName || "").trim();
      if (make) {
        const key = make.toLowerCase();
        if (!map.has(key)) map.set(key, make);
      }
    });
    return Array.from(map.values()).sort(alphanumericSort);
  }, [displayVehicles, records]);

  // Derived available vehicles based on quickCompanyFilter, quickVehicleMakeFilter & quickTypeFilter
  const availableVehiclesForQuickFilter = useMemo(() => {
    let list = displayVehicles;

    if (quickVehicleMakeFilter !== "all") {
      const targetMake = quickVehicleMakeFilter.toLowerCase().trim();
      list = list.filter(
        (v) => (v.companyName || "").toLowerCase().trim() === targetMake
      );
    }

    if (quickTypeFilter === "truck") {
      list = list.filter((v) => v.vehicleType === "Truck");
    } else if (quickTypeFilter === "trailer") {
      list = list.filter((v) => v.vehicleType === "Trailer");
    }

    if (quickCompanyFilter === "all") {
      return [...list].sort((a, b) =>
        alphanumericSort(a.vehicleNumber, b.vehicleNumber)
      );
    }

    const filtered = list.filter((v) =>
      matchesFleetCompany(v, quickCompanyFilter)
    );

    return [...filtered].sort((a, b) =>
      alphanumericSort(a.vehicleNumber, b.vehicleNumber)
    );
  }, [
    displayVehicles,
    quickCompanyFilter,
    quickVehicleMakeFilter,
    quickTypeFilter,
    matchesFleetCompany,
  ]);

  const handleQuickVehicleMakeFilterChange = (selectedMake: string) => {
    setQuickVehicleMakeFilter(selectedMake);
    if (selectedMake !== "all" && quickVehicleFilter !== "all") {
      const targetMake = selectedMake.toLowerCase().trim();
      const matched = displayVehicles.find(
        (v) =>
          v.vehicleNumber === quickVehicleFilter || v.id === quickVehicleFilter
      );
      if (
        !matched ||
        (matched.companyName || "").toLowerCase().trim() !== targetMake
      ) {
        setQuickVehicleFilter("all");
      }
    }
  };

  // Handle Quick Company filter change with smart vehicle reset
  const handleQuickCompanyFilterChange = (selectedCompany: string) => {
    setQuickCompanyFilter(selectedCompany);
    if (selectedCompany !== "all" && quickVehicleFilter !== "all") {
      const vehicleExistsInCompany = displayVehicles.some((v) => {
        const isThisVehicle =
          v.vehicleNumber === quickVehicleFilter || v.id === quickVehicleFilter;
        if (!isThisVehicle) return false;
        return matchesFleetCompany(v, selectedCompany);
      });

      if (!vehicleExistsInCompany) {
        setQuickVehicleFilter("all");
      }
    }
  };

  // Handle Quick Type filter change with smart vehicle reset
  const handleQuickTypeFilterChange = (
    selectedType: "all" | "truck" | "trailer"
  ) => {
    setQuickTypeFilter(selectedType);
    if (selectedType !== "all" && quickVehicleFilter !== "all") {
      const selectedVeh = displayVehicles.find(
        (v) =>
          v.vehicleNumber === quickVehicleFilter || v.id === quickVehicleFilter
      );
      if (selectedVeh) {
        if (selectedType === "truck" && selectedVeh.vehicleType !== "Truck") {
          setQuickVehicleFilter("all");
        } else if (
          selectedType === "trailer" &&
          selectedVeh.vehicleType !== "Trailer"
        ) {
          setQuickVehicleFilter("all");
        }
      }
    }
  };

  const filteredVehicles = useMemo(
    () =>
      displayVehicles
        .filter((v) => {
          if (isDryVanVehicle(v)) return false;

          // Include vehicles where a non-zero miles or hours entry exists on vehicle or adjoining records
          const isTruck = v.vehicleType === "Truck";
          const hasVehicleReading = isTruck
            ? (Array.isArray(v.currentMilesArray) &&
                v.currentMilesArray.some(
                  (e: any) => Number(e?.miles ?? e?.value ?? 0) > 0
                )) ||
              (v.currentMiles !== undefined &&
                v.currentMiles !== null &&
                Number(v.currentMiles) > 0)
            : (Array.isArray(v.hoursReadingArray) &&
                v.hoursReadingArray.some(
                  (e: any) => Number(e?.hours ?? e?.value ?? 0) > 0
                )) ||
              (v.hoursReading !== undefined &&
                v.hoursReading !== null &&
                Number(v.hoursReading) > 0);

          const hasRecordReading =
            hasVehicleReading ||
            records.some((r) => {
              if (!r) return false;
              const matchesId =
                (r.vehicleId || "").trim() === (v.id || "").trim();
              const matchesNum =
                (r.vehicleDetails?.vehicleNumber || "")
                  .toString()
                  .trim()
                  .toLowerCase() ===
                (v.vehicleNumber || "").toString().trim().toLowerCase();
              if (!matchesId && !matchesNum) return false;
              const val = isTruck
                ? Number(r.miles ?? r.totalMiles ?? 0)
                : Number(r.hours ?? 0);
              return !isNaN(val) && val > 0;
            });

          if (!hasRecordReading) return false;

          if (quickTypeFilter === "truck" && v.vehicleType !== "Truck")
            return false;
          if (quickTypeFilter === "trailer" && v.vehicleType !== "Trailer")
            return false;

          // Quick Company filter
          if (quickCompanyFilter !== "all") {
            if (!matchesFleetCompany(v, quickCompanyFilter)) return false;
          }

          // Quick Vehicle Make filter
          if (quickVehicleMakeFilter !== "all") {
            const targetMake = quickVehicleMakeFilter.toLowerCase().trim();
            if ((v.companyName || "").toLowerCase().trim() !== targetMake) {
              return false;
            }
          }

          // Quick Vehicle filter
          if (quickVehicleFilter !== "all") {
            const target = quickVehicleFilter.toLowerCase().trim();
            if (
              (v.vehicleNumber || "").toLowerCase().trim() !== target &&
              v.id !== quickVehicleFilter
            ) {
              return false;
            }
          }

          if (quickSearchText.trim()) {
            const q = quickSearchText.trim().toLowerCase();
            const matchNum = (v.vehicleNumber || "").toLowerCase().includes(q);
            const matchComp = (v.companyName || "").toLowerCase().includes(q);
            if (!matchNum && !matchComp) return false;
          }
          return true;
        })
        .sort((a, b) => {
          return alphanumericSort(a.vehicleNumber, b.vehicleNumber);
        }),
    [
      displayVehicles,
      records,
      quickTypeFilter,
      quickCompanyFilter,
      quickVehicleMakeFilter,
      quickVehicleFilter,
      quickSearchText,
      matchesFleetCompany,
    ]
  );

  // Filtered & deduplicated services for Add/Edit Record modal (vehicleType-scoped)
  const availableServicesForAddRecord = useMemo(() => {
    const seenServiceNames = new Set<string>();
    const activeType = (
      selectedVehicleData?.vehicleType ||
      selectedVehicleType ||
      ""
    ).toLowerCase();

    const isDryVan = isDryVanVehicle(selectedVehicleData);

    return services
      .filter((service) => {
        const matchesSearch = service.sName
          .toLowerCase()
          .includes(serviceSearchText.toLowerCase());

        const matchesVehicleType =
          !activeType ||
          (service.vType || "").toLowerCase() === activeType;

        const isExcludedService =
          DRY_VAN_EXCLUDED_SERVICES.includes(service.sName);

        const cleanName = (service.sName || "").toLowerCase().trim();
        const isDuplicate = seenServiceNames.has(cleanName);

        if (
          matchesSearch &&
          matchesVehicleType &&
          !(isDryVan && isExcludedService) &&
          !isDuplicate
        ) {
          seenServiceNames.add(cleanName);
          return true;
        }
        return false;
      })
      .sort((a, b) => a.sName.localeCompare(b.sName));
  }, [services, serviceSearchText, selectedVehicleData, selectedVehicleType]);

  // Carrier vehicles transformed for display in records & dropdowns
  const carrierVehicleTypesList: VehicleTypes[] = useMemo(() => {
    return carrierVehicles.map((cv) => {
      const isLent = cv.fromId === effectiveUserId;
      const counterparty = isLent
        ? cv.toCompanyName || cv.toName || "Carrier"
        : cv.fromCompanyName || cv.fromName || "Lender";
      return {
        id: cv.vehicleId,
        vehicleNumber: cv.vehicleNumber,
        vehicleType: cv.vehicleType,
        companyName: `${cv.companyName || "Carrier Unit"} [${isLent ? `Lent: ${counterparty}` : `From: ${counterparty}`}]`,
        vin: cv.vin,
        currentMiles: cv.currentMiles,
        isAssignedToOther: false, // In carrier mode, active and selectable!
        active: cv.status === "active",
      } as unknown as VehicleTypes;
    });
  }, [carrierVehicles, effectiveUserId]);

  // Vehicles selectable for adding records / adding miles (filtered for SubOwners / team members)
  const selectableVehicles = useMemo(() => {
    if (vehicleScope === "carrier") {
      return carrierVehicleTypesList;
    }
    return displayVehicles;
  }, [vehicleScope, carrierVehicleTypesList, displayVehicles]);

  // Records scoped to current user (for team members: restricted to assigned vehicles; for Owner: all records; for Carrier: carrierRecords)
  const scopedRecords = useMemo(() => {
    if (vehicleScope === "carrier") {
      return carrierRecords;
    }
    if (isSubOwner) {
      const assignedIds = new Set(displayVehicles.map((v) => v.id));
      const assignedNumbers = new Set(
        displayVehicles
          .map((v) => (v.vehicleNumber || "").toLowerCase().trim())
          .filter(Boolean)
      );
      return records.filter((r) => {
        if (!r) return false;
        const recVehId = r.vehicleId;
        const recVehNum = (r.vehicleDetails?.vehicleNumber || "")
          .toLowerCase()
          .trim();
        return (
          (recVehId && assignedIds.has(recVehId)) ||
          (recVehNum && assignedNumbers.has(recVehNum))
        );
      });
    }
    return records;
  }, [vehicleScope, carrierRecords, isSubOwner, displayVehicles, records]);

  const filteredRecords = useMemo(
    () =>
      scopedRecords
        .filter((record) => {
          if (!record) return false;
          const recordDate = record.date ? new Date(record.date) : null;
          const vehNum = record.vehicleDetails?.vehicleNumber || "";
          const matchesVehicle =
            !filterVehicle ||
            vehNum.toLowerCase().includes(filterVehicle.toLowerCase());

          const matchesService =
            !filterService ||
            (record.services || []).some((s) =>
              formatServiceWithSubservices(s)
                .toLowerCase()
                .includes(filterService.toLowerCase())
            );

          const matchesOtherService =
            !filterOtherService ||
            (record.services || []).some((s) =>
              formatServiceWithSubservices(s)
                .toLowerCase()
                .includes(filterOtherService.toLowerCase())
            );

          const matchesInvoice =
            !filterInvoice ||
            (record.invoice || "")
              .toLowerCase()
              .includes(filterInvoice.toLowerCase());

          const matchesDescription =
            !filterDescription ||
            (record.description || "")
              .toLowerCase()
              .includes(filterDescription.toLowerCase());

          const matchesDate =
            !startDate ||
            !endDate ||
            (recordDate !== null &&
              !isNaN(recordDate.getTime()) &&
              recordDate >= startDate &&
              recordDate <= endDate);

          let matchesSearchDialog = true;
          switch (searchType) {
            case "vehicle":
              matchesSearchDialog = matchesVehicle;
              break;
            case "service":
              matchesSearchDialog = matchesService;
              break;
            case "other_service":
              matchesSearchDialog = matchesOtherService;
              break;
            case "date":
              matchesSearchDialog = matchesDate;
              break;
            case "invoice":
              matchesSearchDialog = matchesInvoice;
              break;
            case "description":
              matchesSearchDialog = matchesDescription;
              break;
            case "all":
              matchesSearchDialog =
                matchesVehicle &&
                matchesService &&
                matchesOtherService &&
                matchesDate &&
                matchesInvoice &&
                matchesDescription;
              break;
            default:
              matchesSearchDialog = true;
          }

          if (!matchesSearchDialog) return false;

          // Quick Company Filter (matches Fleet Company via myCompany / mycomId)
          if (quickCompanyFilter !== "all") {
            const target = quickCompanyFilter.toLowerCase().trim();
            const matchedCompany = companies.find(
              (c) =>
                c.companyName?.trim().toLowerCase() === target ||
                c.id === quickCompanyFilter
            );
            const recMyComp = (
              record.myCompany ||
              record.vehicleDetails?.myCompany ||
              ""
            )
              .toLowerCase()
              .trim();
            const recMyComId =
              record.mycomId || record.vehicleDetails?.mycomId || "";
            const recVehNum = (record.vehicleDetails?.vehicleNumber || "")
              .toLowerCase()
              .trim();
            const matchedVeh =
              displayVehicles.find(
                (v) =>
                  v.id === record.vehicleId ||
                  (v.vehicleNumber || "").toLowerCase().trim() === recVehNum
              ) ||
              vehicles.find(
                (v) =>
                  v.id === record.vehicleId ||
                  (v.vehicleNumber || "").toLowerCase().trim() === recVehNum
              );

            const recMatches =
              (recMyComp && recMyComp === target) ||
              (Boolean(matchedCompany) && recMyComId === matchedCompany?.id);
            const vehMatches = matchedVeh
              ? matchesFleetCompany(matchedVeh, quickCompanyFilter)
              : false;

            if (!recMatches && !vehMatches) {
              return false;
            }
          }

          // Quick Vehicle Make Filter
          if (quickVehicleMakeFilter !== "all") {
            const targetMake = quickVehicleMakeFilter.toLowerCase().trim();
            const recMake = (record.vehicleDetails?.companyName || "")
              .toLowerCase()
              .trim();
            if (recMake !== targetMake) {
              return false;
            }
          }

          // Quick Vehicle Filter
          if (quickVehicleFilter !== "all") {
            const target = quickVehicleFilter.toLowerCase().trim();
            const recVehNum = (record.vehicleDetails?.vehicleNumber || "")
              .toLowerCase()
              .trim();
            const recVehId = record.vehicleId;
            if (recVehNum !== target && recVehId !== quickVehicleFilter) {
              return false;
            }
          }

          // Quick Payment Filter
          if (quickPaymentFilter === "paid") {
            if (record.paymentStatus !== "Paid") return false;
          } else if (quickPaymentFilter === "unpaid") {
            if (record.paymentStatus && record.paymentStatus !== "Unpaid")
              return false;
          } else if (quickPaymentFilter === "partial") {
            if (record.paymentStatus !== "Partially Paid") return false;
          }

          // Quick Workshop Filter
          if (quickWorkshopFilter !== "all") {
            const recordWorkshop = (record.workshopName || "")
              .trim()
              .toLowerCase();
            if (recordWorkshop !== quickWorkshopFilter.trim().toLowerCase()) {
              return false;
            }
          }

          // Quick Vehicle Type / Unit Filter (Truck / Trailer / Miles / Hours)
          if (quickTypeFilter === "truck") {
            const vType = (
              record.vehicleDetails?.vehicleType || ""
            ).toLowerCase();
            const hasMiles = (Number(record.miles) || 0) > 0;
            if (vType !== "truck" && !hasMiles) return false;
          } else if (quickTypeFilter === "trailer") {
            const vType = (
              record.vehicleDetails?.vehicleType || ""
            ).toLowerCase();
            const hasHours = (Number(record.hours) || 0) > 0;
            if (vType !== "trailer" && !hasHours) return false;
          }

          // Quick Search Text (searches vehicle #, invoice #, workshop, description, services)
          if (quickSearchText.trim()) {
            const query = quickSearchText.trim().toLowerCase();
            const matchesVeh = vehNum.toLowerCase().includes(query);
            const matchesInv = (record.invoice || "")
              .toLowerCase()
              .includes(query);
            const matchesWork = (record.workshopName || "")
              .toLowerCase()
              .includes(query);
            const matchesDesc = (record.description || "")
              .toLowerCase()
              .includes(query);
            const matchesServ = (record.services || []).some((s) =>
              formatServiceWithSubservices(s).toLowerCase().includes(query)
            );
            if (
              !matchesVeh &&
              !matchesInv &&
              !matchesWork &&
              !matchesDesc &&
              !matchesServ
            ) {
              return false;
            }
          }

          return true;
        })
        .sort((a, b) => {
          if (quickSortOption === "date_asc") {
            const dateA = a?.date ? new Date(a.date).getTime() : 0;
            const dateB = b?.date ? new Date(b.date).getTime() : 0;
            return (isNaN(dateA) ? 0 : dateA) - (isNaN(dateB) ? 0 : dateB);
          }

          if (quickSortOption === "amount_desc") {
            const amtA = parseFloat(a?.invoiceAmount || "0") || 0;
            const amtB = parseFloat(b?.invoiceAmount || "0") || 0;
            return amtB - amtA;
          }

          if (quickSortOption === "amount_asc") {
            const amtA = parseFloat(a?.invoiceAmount || "0") || 0;
            const amtB = parseFloat(b?.invoiceAmount || "0") || 0;
            return amtA - amtB;
          }

          if (quickSortOption === "unit_desc") {
            const valA = (Number(a?.miles) || 0) + (Number(a?.hours) || 0);
            const valB = (Number(b?.miles) || 0) + (Number(b?.hours) || 0);
            return valB - valA;
          }

          if (quickSortOption === "vehicle_asc") {
            const vehA = a?.vehicleDetails?.vehicleNumber || "";
            const vehB = b?.vehicleDetails?.vehicleNumber || "";
            return alphanumericSort(vehA, vehB);
          }

          if (quickSortOption === "vehicle_desc") {
            const vehA = a?.vehicleDetails?.vehicleNumber || "";
            const vehB = b?.vehicleDetails?.vehicleNumber || "";
            return alphanumericSort(vehB, vehA);
          }

          // Default: date_desc
          const dateA = a?.date ? new Date(a.date).getTime() : 0;
          const dateB = b?.date ? new Date(b.date).getTime() : 0;
          if (dateB !== dateA) {
            return (isNaN(dateB) ? 0 : dateB) - (isNaN(dateA) ? 0 : dateA);
          }
          const createdA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
          const createdB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
          return (
            (isNaN(createdB) ? 0 : createdB) - (isNaN(createdA) ? 0 : createdA)
          );
        }),
    [
      scopedRecords,
      filterVehicle,
      filterService,
      filterOtherService,
      filterInvoice,
      filterDescription,
      startDate,
      endDate,
      searchType,
      quickPaymentFilter,
      quickWorkshopFilter,
      quickCompanyFilter,
      quickVehicleMakeFilter,
      quickVehicleFilter,
      quickTypeFilter,
      quickSearchText,
      quickSortOption,
      displayVehicles,
      vehicles,
      companies,
      matchesFleetCompany,
    ]
  );

  const handleSearchFilterOpen = () => setShowSearchFilter(true);
  const handleSearchFilterClose = () => setShowSearchFilter(false);

  useEffect(() => {
    if (!effectiveUserId) return; // Wait until effectiveUserId is set

    const recordsQuery = query(
      collection(db, "Users", effectiveUserId, "DataServices"),
      where("active", "==", true)
    );

    const unsubscribe = onSnapshot(recordsQuery, (snapshot) => {
      const recordsData: RecordData[] = snapshot.docs.map((doc) => {
        const data = doc.data();
        const vehDetails = data.vehicleDetails || {
          vehicleNumber: "",
          vehicleType: "Truck",
          companyName: "",
          engineNumber: "",
        };

        let createdAtStr = "";
        if (data.createdAt) {
          if (typeof data.createdAt === "string") {
            createdAtStr = data.createdAt;
          } else if (
            typeof data.createdAt === "object" &&
            data.createdAt !== null &&
            "toDate" in data.createdAt &&
            typeof (data.createdAt as { toDate: () => Date }).toDate ===
              "function"
          ) {
            createdAtStr = (data.createdAt as { toDate: () => Date })
              .toDate()
              .toISOString();
          }
        }

        return {
          id: doc.id,
          vehicleId: data.vehicleId || "",
          myCompany: data.myCompany || vehDetails.myCompany || "",
          mycomId: data.mycomId || vehDetails.mycomId || "",
          vehicleDetails: vehDetails,
          services: Array.isArray(data.services) ? data.services : [],
          date: data.date || "",
          hours: Number(data.hours) || 0,
          miles: Number(data.miles) || 0,
          totalMiles: Number(data.totalMiles) || 0,
          createdAt: createdAtStr,
          workshopName: data.workshopName || "",
          invoice: data.invoice || "",
          description: data.description || "",
          invoiceAmount: data.invoiceAmount ? String(data.invoiceAmount) : "",
          paidAmount: typeof data.paidAmount === "number" ? data.paidAmount : 0,
          balanceAmount:
            typeof data.balanceAmount === "number"
              ? data.balanceAmount
              : Math.max(
                  0,
                  (parseFloat(
                    String(data.invoiceAmount || "0").replace(/[^0-9.-]+/g, "")
                  ) || 0) -
                    (typeof data.paidAmount === "number" ? data.paidAmount : 0)
                ),
          paymentStatus:
            data.paymentStatus ||
            (typeof data.paidAmount === "number" && data.paidAmount > 0
              ? data.paidAmount >=
                (parseFloat(
                  String(data.invoiceAmount || "0").replace(/[^0-9.-]+/g, "")
                ) || 0)
                ? "Paid"
                : "Partially Paid"
              : "Unpaid"),
          paymentHistory: Array.isArray(data.paymentHistory)
            ? data.paymentHistory
            : [],
          imageUrl: data.imageUrl || "",
          vehicle: vehDetails.companyName || vehDetails.vehicleNumber || "",
        } as RecordData;
      });

      recordsData.sort((a, b) => {
        const dateA = a?.date ? new Date(a.date).getTime() : 0;
        const dateB = b?.date ? new Date(b.date).getTime() : 0;
        if (dateB !== dateA) {
          return (isNaN(dateB) ? 0 : dateB) - (isNaN(dateA) ? 0 : dateA);
        }
        const createdA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
        const createdB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
        return (
          (isNaN(createdB) ? 0 : createdB) - (isNaN(createdA) ? 0 : createdA)
        );
      });

      setRecords(recordsData);
      console.log(
        `Fetched ${recordsData.length} records for user: ${effectiveUserId}`
      );
    });

    // Fetch vehicles using effectiveUserId
    let unsubscribeVehicles: (() => void) | undefined;
    let unsubscribeAssignedVehicles: (() => void) | undefined;

    const fetchData = () => {
      try {
        const vehiclesRef = collection(
          db,
          "Users",
          effectiveUserId,
          "Vehicles"
        );
        const q = query(vehiclesRef, where("active", "==", true));

        unsubscribeVehicles = onSnapshot(q, (snapshot) => {
          const vehiclesList = snapshot.docs.map(
            (doc) =>
              ({
                id: doc.id,
                ...doc.data(),
              } as VehicleTypes)
          );
          setVehicles(vehiclesList);
          console.log(
            `Fetched ${vehiclesList.length} vehicles for user: ${effectiveUserId}`
          );
        });

        // If user is a SubOwner or Team Member with their own assigned vehicles collection
        if (user?.uid && user.uid !== effectiveUserId) {
          const assignedVehiclesRef = collection(
            db,
            "Users",
            user.uid,
            "Vehicles"
          );
          unsubscribeAssignedVehicles = onSnapshot(
            assignedVehiclesRef,
            (snapshot) => {
              const list = snapshot.docs
                .map(
                  (doc) =>
                    ({
                      id: doc.id,
                      ...doc.data(),
                    } as VehicleTypes)
                )
                .filter((v) => (v as any).active !== false);
              setAssignedVehicles(list);
            }
          );
        } else {
          setAssignedVehicles([]);
        }
      } catch (error) {
        console.error("Error fetching vehicles:", error);
      }
    };

    const fetchWorkshopNames = async () => {
      try {
        const snap = await getDocs(
          collection(db, "Users", effectiveUserId, "recordWorkshopName")
        );
        const list: string[] = [];
        snap.forEach((d) => {
          const data = d.data();
          const name = (data.workshopName || data.name || "").toString().trim();
          if (
            name &&
            !list.some((item) => item.toLowerCase() === name.toLowerCase())
          ) {
            list.push(name);
          }
        });
        list.sort((a, b) => a.localeCompare(b));
        setWorkshopList(list);
      } catch (err) {
        console.error("Error fetching workshop names:", err);
      }
    };

    // Fetch companies using effectiveUserId
    const companiesRef = collection(
      db,
      "Users",
      effectiveUserId,
      "myCompanies"
    );
    const unsubscribeCompanies = onSnapshot(
      companiesRef,
      (snapshot) => {
        const loaded: CompanyType[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          loaded.push({
            id: docSnap.id,
            companyName: data.companyName || data.name || "Unnamed Company",
            dot: data.dot || "",
            mc: data.mc || "",
            address: data.address || "",
            city: data.city || "",
            state: data.state || "",
            country: data.country || "",
            isDefault: Boolean(data.isDefault),
            isActive: data.isActive !== false,
            created_at: data.created_at,
            updated_at: data.updated_at,
          });
        });
        setCompanies(loaded);
      },
      (error) => {
        console.error("Error fetching companies in records:", error);
      }
    );

    fetchData();
    fetchServices();
    fetchServicePackages();
    fetchWorkshopNames();

    // Fetch carriersVehicles (where effectiveUserId is fromId or toId)
    let unsubCarrierLender: (() => void) | undefined;
    let unsubCarrierBorrower: (() => void) | undefined;

    const qCarrierL = query(
      collection(db, "carriersVehicles"),
      where("fromId", "==", effectiveUserId)
    );
    const qCarrierB = query(
      collection(db, "carriersVehicles"),
      where("toId", "==", effectiveUserId)
    );

    let lList: CarrierVehicleDoc[] = [];
    let bList: CarrierVehicleDoc[] = [];

    const syncCarrierVehicles = () => {
      const map = new Map<string, CarrierVehicleDoc>();
      lList.forEach((v) => map.set(v.id, v));
      bList.forEach((v) => map.set(v.id, v));
      setCarrierVehicles(Array.from(map.values()));
    };

    unsubCarrierLender = onSnapshot(qCarrierL, (snap) => {
      lList = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as CarrierVehicleDoc[];
      syncCarrierVehicles();
    });

    unsubCarrierBorrower = onSnapshot(qCarrierB, (snap) => {
      bList = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as CarrierVehicleDoc[];
      syncCarrierVehicles();
    });

    // Fetch carriersRecords
    let unsubRecLender: (() => void) | undefined;
    let unsubRecBorrower: (() => void) | undefined;

    const qRecL = query(
      collection(db, "carriersRecords"),
      where("fromId", "==", effectiveUserId)
    );
    const qRecB = query(
      collection(db, "carriersRecords"),
      where("toId", "==", effectiveUserId)
    );

    let rLList: any[] = [];
    let rBList: any[] = [];

    const syncCarrierRecords = () => {
      const map = new Map<string, any>();
      [...rLList, ...rBList].forEach((item) => map.set(item.id, item));
      const formatted: RecordData[] = Array.from(map.values()).map((data) => {
        let createdAtStr = "";
        if (data.createdAt?.toDate) {
          createdAtStr = data.createdAt.toDate().toISOString();
        } else if (typeof data.createdAt === "string") {
          createdAtStr = data.createdAt;
        }

        const sList = Array.isArray(data.services)
          ? data.services
          : data.serviceName
          ? [data.serviceName]
          : [];

        const invAmt = data.invoiceAmount ? String(data.invoiceAmount) : data.cost ? String(data.cost) : "";
        const costNum = parseFloat(invAmt.replace(/[^0-9.-]+/g, "")) || 0;

        return {
          id: data.id,
          vehicleId: data.vehicleId || "",
          vehicleDetails: {
            vehicleNumber: data.vehicleNumber || "",
            vehicleType: data.vehicleType || "Truck",
            companyName: data.companyName || "",
            engineNumber: "",
          },
          services: sList,
          date: data.date || "",
          hours: Number(data.hours) || 0,
          miles: Number(data.miles) || 0,
          totalMiles: Number(data.totalMiles || data.miles) || 0,
          createdAt: createdAtStr,
          workshopName: data.workshopName || "",
          invoice: data.invoice || "",
          description: data.description || "",
          invoiceAmount: invAmt,
          paidAmount: typeof data.paidAmount === "number" ? data.paidAmount : costNum,
          balanceAmount: 0,
          paymentStatus: data.paymentStatus || "Paid",
          paymentHistory: [],
          imageUrl: data.imageUrl || (Array.isArray(data.receiptUrls) && data.receiptUrls[0]) || "",
          vehicle: data.companyName || data.vehicleNumber || "",
        } as RecordData;
      });

      formatted.sort((a, b) => {
        const dateA = a?.date ? new Date(a.date).getTime() : 0;
        const dateB = b?.date ? new Date(b.date).getTime() : 0;
        if (dateB !== dateA) return (isNaN(dateB) ? 0 : dateB) - (isNaN(dateA) ? 0 : dateA);
        const cA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
        const cB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
        return (isNaN(cB) ? 0 : cB) - (isNaN(cA) ? 0 : cA);
      });

      setCarrierRecords(formatted);
    };

    unsubRecLender = onSnapshot(qRecL, (snap) => {
      rLList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      syncCarrierRecords();
    });

    unsubRecBorrower = onSnapshot(qRecB, (snap) => {
      rBList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      syncCarrierRecords();
    });

    return () => {
      unsubscribe();
      unsubscribeCompanies();
      if (unsubscribeVehicles) unsubscribeVehicles();
      if (unsubscribeAssignedVehicles) unsubscribeAssignedVehicles();
      if (unsubCarrierLender) unsubCarrierLender();
      if (unsubCarrierBorrower) unsubCarrierBorrower();
      if (unsubRecLender) unsubRecLender();
      if (unsubRecBorrower) unsubRecBorrower();
    };
  }, [effectiveUserId, user?.uid]);

  useEffect(() => {
    updateServiceDefaultValues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVehicle, selectedServices]);

  // Restore scroll position & highlight record when returning from details page
  useEffect(() => {
    if (records.length === 0) return;
    const targetId =
      typeof window !== "undefined"
        ? sessionStorage.getItem("lastViewedRecordId")
        : null;
    if (!targetId) return;

    const timer = setTimeout(() => {
      const rowElement = document.getElementById(`record-row-${targetId}`);
      if (rowElement) {
        rowElement.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightedRecordId(targetId);

        const highlightTimer = setTimeout(() => {
          setHighlightedRecordId(null);
          sessionStorage.removeItem("lastViewedRecordId");
        }, 2500);

        return () => clearTimeout(highlightTimer);
      } else {
        sessionStorage.removeItem("lastViewedRecordId");
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [records]);

  // Real-time listener for user's Other Expenses (record_otherExpenses)
  useEffect(() => {
    if (!expensesEffectiveUserId) return;

    const expensesRef = collection(
      db,
      "Users",
      expensesEffectiveUserId,
      "record_otherExpenses"
    );

    const unsubscribe = onSnapshot(
      expensesRef,
      (snapshot) => {
        const loaded: OtherExpenseRecord[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          if (data.active !== false) {
            loaded.push({
              id: d.id,
              userId: data.userId || expensesEffectiveUserId,
              serviceId: data.serviceId || "",
              serviceName: data.serviceName || "Other Expense",
              isCustomService: !!data.isCustomService,
              companyId: data.companyId || "",
              companyName: data.companyName || "",
              vehicleId: (data.vehicleId || "").toString().trim(),
              vehicleNumber: (data.vehicleNumber || "").toString().trim(),
              vehicleType: (data.vehicleType || "").toString().trim(),
              teamMemberId: data.teamMemberId || "",
              teamMemberName: data.teamMemberName || "",
              teamMemberRole: data.teamMemberRole || "",
              teamMemberEmail: data.teamMemberEmail || "",
              teamMemberPhone: data.teamMemberPhone || "",
              date: data.date || "",
              amount: Number(data.amount) || 0,
              type: data.type === "Credit" ? "Credit" : "Debit",
              description: data.description || "",
              createdAt: data.createdAt || "",
              updatedAt: data.updatedAt || "",
              active: data.active !== false,
              addedFrom: data.addedFrom || "Web",
            });
          }
        });
        setOtherExpensesRecords(loaded);
      },
      (error) => {
        console.error("Error listening to record_otherExpenses:", error);
      }
    );

    return () => unsubscribe();
  }, [expensesEffectiveUserId]);

  //print record lists
  const handlePrint = async () => {
    if (!printRef.current) return;

    const root = document.documentElement;
    const originalStyles = {
      background: root.style.getPropertyValue("--background"),
      foreground: root.style.getPropertyValue("--foreground"),
      primary: root.style.getPropertyValue("--primary"),
      card: root.style.getPropertyValue("--card"),
    };

    // Step 1: Use compatible color formats (hsl or rgb)
    root.style.setProperty("--background", "rgb(255, 255, 255)"); // white
    root.style.setProperty("--foreground", "rgb(26, 26, 26)"); // dark gray
    root.style.setProperty("--primary", "rgb(0, 123, 255)"); // blue
    root.style.setProperty("--card", "rgb(245, 245, 245)"); // light gray

    window.scrollTo(0, 0); // scroll to top

    // Helper function to convert color to RGB
    const convertColorToRGB = (color: string): string => {
      const tempElement: HTMLDivElement = document.createElement("div");
      tempElement.style.color = color;
      document.body.appendChild(tempElement);
      const computedColor: string = getComputedStyle(tempElement).color;
      document.body.removeChild(tempElement);
      return computedColor; // Returns the color in RGB format
    };

    // Step 2: Force computed styles into inline style to avoid oklch leak
    const elements = printRef.current.querySelectorAll<HTMLElement>("*");
    elements.forEach((el) => {
      const style = getComputedStyle(el);

      // Convert colors if they are in unsupported formats
      el.style.color = style.color.includes("oklch")
        ? convertColorToRGB(style.color)
        : style.color;
      el.style.backgroundColor = style.backgroundColor.includes("oklch")
        ? convertColorToRGB(style.backgroundColor)
        : style.backgroundColor;
      el.style.borderColor = style.borderColor.includes("oklch")
        ? convertColorToRGB(style.borderColor)
        : style.borderColor;

      // Check for other unsupported formats and replace them
      const unsupportedColorRegex = /oklch\(([^)]+)\)/g;
      if (unsupportedColorRegex.test(style.color)) {
        el.style.color = "rgb(0, 0, 0)"; // Fallback color
      }
      if (unsupportedColorRegex.test(style.backgroundColor)) {
        el.style.backgroundColor = "rgb(255, 255, 255)"; // Fallback color
      }
      if (unsupportedColorRegex.test(style.borderColor)) {
        el.style.borderColor = "rgb(0, 0, 0)"; // Fallback color
      }
    });

    try {
      const canvas = await html2canvas(printRef.current, {
        scale: 2,
        useCORS: true,
        scrollY: -window.scrollY,
        backgroundColor: null,
        ignoreElements: (el) => el.classList.contains("no-print"),
      });

      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const imgProps = pdf.getImageProperties(imgData);
      const imgHeight = (imgProps.height * pdfWidth) / imgProps.width;

      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);
      heightLeft -= pdfHeight;

      while (heightLeft > 0) {
        position -= pdfHeight;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, pdfWidth, imgHeight);
        heightLeft -= pdfHeight;
      }

      pdf.save("record_details.pdf");

      if (user) {
        logActivity({
          userId: user.uid,
          ownerId: effectiveUserId,
          userName: user.displayName || user.email || "User",
          userEmail: user.email || "",
          action: "RECORD_PRINT",
          category: "Records",
          title: "Printed / Exported PDF for Service Records",
          description: `Generated printable PDF for current records view`,
          metadata: {
            page: "records",
            type: "PDF_PRINT",
          },
        });
      }
    } catch (error) {
      console.error("Error generating PDF:", error);
    } finally {
      // Step 3: Restore Tailwind CSS variable values
      root.style.setProperty("--background", originalStyles.background);
      root.style.setProperty("--foreground", originalStyles.foreground);
      root.style.setProperty("--primary", originalStyles.primary);
      root.style.setProperty("--card", originalStyles.card);
    }
  };

  const downloadSingleRecord = useCallback((record: ServiceRecord) => {
    try {
      const isTrailer = record.vehicleDetails?.vehicleType === "Trailer";
      const recordRow = {
        vehicleNumber: record.vehicleDetails?.vehicleNumber || "",
        companyName: record.vehicleDetails?.companyName || "",
        vehicleType:
          record.vehicleDetails?.vehicleType ||
          (isTrailer ? "Trailer" : "Truck"),
        date: record.date || "",
        ...(isTrailer
          ? { hours: record.hours || 0 }
          : { miles: record.miles || 0 }),
        services:
          record.services
            ?.map((s) => formatServiceWithSubservices(s))
            .join(", ") || "",
        subServices:
          record.services
            ?.flatMap((s) => (s.subServices || []).map((sub) => sub.name))
            .join(", ") || "",
        workshopName: record.workshopName || "",
        invoice: record.invoice || "",
        invoiceAmount: record.invoiceAmount || "",
        description: record.description || "",
      };

      const wb = utils.book_new();
      const ws = utils.json_to_sheet([recordRow]);
      ws["!cols"] = [
        { wch: 16 },
        { wch: 16 },
        { wch: 14 },
        { wch: 14 },
        { wch: 12 },
        { wch: 40 },
        { wch: 35 },
        { wch: 25 },
        { wch: 16 },
        { wch: 16 },
        { wch: 50 },
      ];
      utils.book_append_sheet(wb, ws, "Service Record");
      writeFile(
        wb,
        `${record.vehicleDetails?.vehicleNumber || "vehicle"}_record_${
          record.date || "service"
        }.xlsx`
      );
      if (user) {
        logActivity({
          userId: user.uid,
          ownerId: effectiveUserId,
          userName: user.displayName || user.email || "User",
          userEmail: user.email || "",
          action: "EXPORT_DATA",
          category: "Records",
          title: `Exported Single Record to Excel (${
            record.vehicleDetails?.vehicleNumber || "Vehicle"
          })`,
          description: `Downloaded Excel for vehicle ${record.vehicleDetails?.vehicleNumber} on date ${record.date}`,
          targetId: record.id,
          targetName: record.vehicleDetails?.vehicleNumber || "Service Record",
          metadata: {
            vehicleNumber: record.vehicleDetails?.vehicleNumber,
            date: record.date,
            format: "xlsx",
          },
        });
      }
      toast.success("Record downloaded successfully!");
    } catch (error) {
      console.error("Error downloading record:", error);
      toast.error("Failed to download record");
    }
  }, []);

  const downloadAllRecords = () => {
    try {
      if (!filteredRecords || filteredRecords.length === 0) {
        toast.error("No records available to download");
        return;
      }

      const rows = filteredRecords.map((record) => {
        const isTrailer = record.vehicleDetails?.vehicleType === "Trailer";
        return {
          vehicleNumber: record.vehicleDetails?.vehicleNumber || "",
          companyName: record.vehicleDetails?.companyName || "",
          vehicleType:
            record.vehicleDetails?.vehicleType ||
            (isTrailer ? "Trailer" : "Truck"),
          date: record.date || "",
          miles: isTrailer ? "" : record.miles || 0,
          hours: isTrailer ? record.hours || 0 : "",
          services:
            record.services
              ?.map((s) => formatServiceWithSubservices(s))
              .join(", ") || "",
          subServices:
            record.services
              ?.flatMap((s) => (s.subServices || []).map((sub) => sub.name))
              .join(", ") || "",
          workshopName: record.workshopName || "",
          invoice: record.invoice || "",
          invoiceAmount: record.invoiceAmount || "",
          description: record.description || "",
        };
      });

      const wb = utils.book_new();
      const ws = utils.json_to_sheet(rows);
      ws["!cols"] = [
        { wch: 16 },
        { wch: 16 },
        { wch: 14 },
        { wch: 14 },
        { wch: 12 },
        { wch: 12 },
        { wch: 40 },
        { wch: 35 },
        { wch: 25 },
        { wch: 16 },
        { wch: 16 },
        { wch: 50 },
      ];
      utils.book_append_sheet(wb, ws, "All Records");
      writeFile(
        wb,
        `all_service_records_${format(new Date(), "yyyy-MM-dd")}.xlsx`
      );
      if (user) {
        logActivity({
          userId: user.uid,
          ownerId: effectiveUserId,
          userName: user.displayName || user.email || "User",
          userEmail: user.email || "",
          action: "EXPORT_DATA",
          category: "Records",
          title: `Exported All Records to Excel (${rows.length} records)`,
          description: `Downloaded batch Excel report containing ${rows.length} service records`,
          metadata: {
            recordCount: rows.length,
            format: "xlsx",
          },
        });
      }
      toast.success(
        `Downloaded ${filteredRecords.length} record(s) successfully!`
      );
    } catch (error) {
      console.error("Error downloading records:", error);
      toast.error("Failed to download records");
    }
  };

  const validateForm = () => {
    const errors: { [key: string]: string } = {};

    const hasPredefinedServices = selectedServices.size > 0;
    const hasOtherService =
      isOtherServiceSelected && otherServiceName.trim() !== "";

    // Check if at least one service is selected
    if (!hasPredefinedServices && !hasOtherService) {
      errors.general = "Please select at least one service";
    }

    if (isOtherServiceSelected && !otherServiceName.trim()) {
      errors.otherService = "Please specify the other service name";
    }

    if (!date || date.trim() === "") {
      errors.date = "Please enter or select a date";
    } else {
      const parsed = parseCustomDate(date);
      if (!parsed || isNaN(parsed.getTime())) {
        errors.date = "Invalid date format. Please use MM-DD-YYYY";
      } else {
        const today = new Date();
        today.setHours(23, 59, 59, 999);
        if (parsed > today) {
          errors.date =
            "Future dates are not allowed. Please select today or a previous date.";
        }
      }
    }

    // Check if services with subservices have at least one subservice selected
    selectedServices.forEach((serviceId) => {
      const service = services.find((s) => s.sId === serviceId);
      if (service?.subServices && service.subServices.length > 0) {
        const subServices = selectedSubServices[serviceId] || [];
        if (subServices.length === 0) {
          errors[serviceId] = "Please select at least one sub-service";
        }
      }
    });

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  interface PersistRecordParams {
    targetVehicleId: string;
    selectedServiceIds: Set<string>;
    subServicesMap: Record<string, string[]>;
    defaultValuesMap: Record<string, number>;
    customServiceName: string;
    milesValue: string;
    hoursValue: string;
    dateValue: string;
    workshopValue: string;
    invoiceValue: string;
    invoiceAmountValue: string;
    descriptionValue: string;
    uploadedDocsList: Array<{ imageUrl: string; text: string; fileType: string }>;
    fallbackImageUrl?: string;
    editRecordId?: string | null;
    paymentOverride?: {
      paymentStatus: "Unpaid" | "Partially Paid" | "Paid";
      paidAmount: number;
      paymentMethod?: string;
    };
    teamContext?: {
      ownerId: string;
      isTeamMemberUser: boolean;
      memberIds: string[];
    };
    knownWorkshops?: Set<string>;
  }

  const persistServiceRecordEntry = async ({
    targetVehicleId,
    selectedServiceIds,
    subServicesMap,
    defaultValuesMap,
    customServiceName,
    milesValue,
    hoursValue,
    dateValue,
    workshopValue,
    invoiceValue,
    invoiceAmountValue,
    descriptionValue,
    uploadedDocsList,
    fallbackImageUrl = "",
    editRecordId = null,
    paymentOverride,
    teamContext,
    knownWorkshops,
  }: PersistRecordParams): Promise<{ isCarrierLender?: boolean }> => {
    const trimmedCustomService = customServiceName.trim();
    const hasCustomService = trimmedCustomService.length > 0;
    const isEditMode = Boolean(editRecordId);

    if (isEditMode ? !canEditRecords : !canAddRecords) {
      throw new Error(
        `Permission denied: Record ${isEditMode ? "Edit" : "Add"} permission is required.`
      );
    }

    if (user?.uid) {
      const freshUserSnap = await getDoc(doc(db, "Users", user.uid));
      const freshPerm = resolveRecordsPermission(
        freshUserSnap.exists() ? freshUserSnap.data() : null
      );
      if (isEditMode ? !freshPerm.edit : !freshPerm.add) {
        throw new Error(
          `Permission denied: Record ${isEditMode ? "Edit" : "Add"} permission is required.`
        );
      }
    }

    const primaryImageUrl =
      uploadedDocsList.length > 0
        ? uploadedDocsList[0].imageUrl
        : fallbackImageUrl || "";
    const primaryDocName =
      uploadedDocsList.length > 0 ? uploadedDocsList[0].text : "";
    const primaryFileType =
      uploadedDocsList.length > 0 ? uploadedDocsList[0].fileType : "";

    // Carrier Fleet Mode Submission
    if (vehicleScope === "carrier") {
      const cv = carrierVehicles.find(
        (c) => c.vehicleId === targetVehicleId || c.id === targetVehicleId
      );
      if (!cv) {
        throw new Error("Carrier vehicle data not found");
      }

      const isLender = cv.fromId === effectiveUserId;
      const parsedCost = invoiceAmountValue
        ? parseFloat(invoiceAmountValue.replace(/[^0-9.-]+/g, "")) || 0
        : 0;

      const allSelectedServiceNames = Array.from(selectedServiceIds);
      if (hasCustomService) {
        allSelectedServiceNames.push(trimmedCustomService);
      }

      const carrierMilesNum = Number(milesValue) || 0;
      const carrierHoursNum = Number(hoursValue) || 0;
      const parsedCarrierDate =
        parseCustomDate(dateValue) || (dateValue ? new Date(dateValue) : new Date());
      const safeCarrierDate = isNaN(parsedCarrierDate.getTime())
        ? new Date()
        : parsedCarrierDate;

      const carrierRecordData: Record<string, unknown> = {
        carrierVehicleDocId: cv.id,
        vehicleId: cv.vehicleId,
        vehicleNumber: cv.vehicleNumber,
        vehicleType: cv.vehicleType,
        companyName: cv.companyName,
        vin: cv.vin || "",
        fromId: cv.fromId,
        toId: cv.toId,
        createdById: effectiveUserId,
        createdByEmail: user?.email || "",
        createdByRole: isLender ? "Lender" : "Carrier",
        serviceName:
          allSelectedServiceNames.join(", ") || "Maintenance Service",
        services: allSelectedServiceNames,
        workshopName: workshopValue.trim(),
        cost: parsedCost,
        invoiceAmount: invoiceAmountValue || "0",
        invoice: invoiceValue || "",
        miles: carrierMilesNum,
        hours: carrierHoursNum,
        description: descriptionValue.trim(),
        date: format(safeCarrierDate, "MM-dd-yyyy"),
        formattedDate: format(safeCarrierDate, "MM-dd-yyyy"),
        paymentStatus: paymentOverride?.paymentStatus || "Paid",
        imageUrl: primaryImageUrl || "",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await addDoc(collection(db, "carriersRecords"), carrierRecordData);

      if (carrierMilesNum && carrierMilesNum > (cv.currentMiles || 0)) {
        await updateDoc(doc(db, "carriersVehicles", cv.id), {
          currentMiles: carrierMilesNum,
          updatedAt: serverTimestamp(),
        });
      }

      return { isCarrierLender: isLender };
    }

    const vehicleData = vehicles.find((v) => v.id === targetVehicleId);
    if (!vehicleData) {
      throw new Error("Vehicle data not found");
    }

    const isDryVan = isDryVanVehicle(vehicleData);
    const currentMiles =
      !isDryVan && vehicleData.vehicleType === "Truck"
        ? Number(milesValue) || 0
        : 0;
    const currentHours =
      !isDryVan && vehicleData.vehicleType === "Trailer"
        ? Number(hoursValue) || 0
        : 0;

    // Fetch vehicle doc + team context concurrently
    const vehicleRef = doc(
      db,
      "Users",
      effectiveUserId,
      "Vehicles",
      targetVehicleId
    );

    let ownerId = teamContext?.ownerId || "";
    let isTeamMemberUser = teamContext?.isTeamMemberUser || false;
    let memberIds = teamContext?.memberIds || [];

    const vehicleDoc = await (async () => {
      if (teamContext) {
        return getDoc(vehicleRef);
      }
      const [vDoc, cUserDoc] = await Promise.all([
        getDoc(vehicleRef),
        getDoc(doc(db, "Users", effectiveUserId)),
      ]);
      isTeamMemberUser = Boolean(cUserDoc.data()?.isTeamMember);
      ownerId = isTeamMemberUser
        ? cUserDoc.data()?.createdBy
        : effectiveUserId;
      const teamSnap = await getDocs(
        query(
          collection(db, "Users"),
          where("createdBy", "==", ownerId),
          where("isTeamMember", "==", true)
        )
      );
      memberIds = teamSnap.docs
        .map((d) => d.id)
        .filter((memberId) => memberId !== ownerId);
      return vDoc;
    })();

    const currentVehicleServices = vehicleDoc.exists()
      ? vehicleDoc.data()?.services || []
      : [];

    const servicesData = [];
    const notificationData = [];
    const updatedVehicleServices = [...currentVehicleServices];

    for (const serviceId of selectedServiceIds) {
      const service = services.find((s) => s.sId === serviceId);
      if (!service) continue;

      const existingServiceIndex = updatedVehicleServices.findIndex(
        (s) => s.serviceId === serviceId
      );

      const engineName = (
        vehicleData.engineNumber ||
        vehicleData.engineName ||
        ""
      )
        ?.toString()
        .toUpperCase();
      const vehType = (vehicleData.vehicleType || "").toUpperCase();
      const dValues = service.dValues || [];

      let matchingDValue = dValues.find(
        (dv) =>
          dv.brand &&
          engineName &&
          dv.brand.toString().toUpperCase() === engineName
      );

      if (!matchingDValue) {
        matchingDValue =
          dValues.find(
            (dv) =>
              dv.brand &&
              (dv.brand.toString().toUpperCase() === "ALL" ||
                dv.brand.toString().toUpperCase() === "TRAILER" ||
                (vehType && dv.brand.toString().toUpperCase() === vehType))
          ) || dValues[0];
      }

      let metaType = (matchingDValue?.type || "").toLowerCase();
      if (metaType === "day" || metaType === "date" || metaType === "time") {
        metaType = "day";
      } else if (metaType === "hours" || metaType === "hour") {
        metaType = "hours";
      } else if (
        metaType === "reading" ||
        metaType === "miles" ||
        metaType === "mile"
      ) {
        metaType = "reading";
      } else if ((service.vType || "").toLowerCase() === "trailer") {
        metaType = "day";
      } else {
        metaType = "reading";
      }

      let defaultValue = defaultValuesMap[serviceId] || 0;
      let type = metaType;

      if (existingServiceIndex >= 0) {
        const existingType =
          updatedVehicleServices[existingServiceIndex].type;
        type =
          existingType && existingType !== "reading"
            ? existingType
            : metaType;
        defaultValue =
          updatedVehicleServices[existingServiceIndex]
            .defaultNotificationValue || defaultValue;
      }

      let nextNotificationValue = 0;
      let formattedNextDate = "";
      let numericValue = 0;

      if (defaultValue > 0) {
        if (type === "reading") {
          nextNotificationValue = currentMiles + defaultValue;
          numericValue = nextNotificationValue;
        } else if (type === "day") {
          const baseDt = parseCustomDate(dateValue) || new Date();
          const nextDate = new Date(baseDt);
          nextDate.setDate(baseDt.getDate() + Number(defaultValue));
          formattedNextDate = format(nextDate, "yyyy-MM-dd");
          numericValue = nextDate.getTime();
          nextNotificationValue = numericValue;
        } else if (type === "hours") {
          nextNotificationValue = currentHours + defaultValue;
          numericValue = nextNotificationValue;
        }
      }

      const serviceData = {
        serviceId,
        serviceName: service.sName || "",
        type,
        defaultNotificationValue: defaultValue,
        nextNotificationValue:
          type === "day" ? formattedNextDate : nextNotificationValue,
        subServices: (subServicesMap[serviceId] || []).map(
          (subService, index) => ({
            name: subService,
            id: `${serviceId}_${subService.replace(/\s+/g, "_")}_${index}`,
          })
        ),
      };
      servicesData.push(serviceData);

      notificationData.push({
        serviceName: service.sName || "",
        type,
        nextNotificationValue:
          type === "day" ? formattedNextDate : nextNotificationValue,
        subServices: subServicesMap[serviceId] || [],
      });

      if (existingServiceIndex >= 0) {
        updatedVehicleServices[existingServiceIndex] = {
          ...updatedVehicleServices[existingServiceIndex],
          nextNotificationValue:
            type === "day" ? formattedNextDate : nextNotificationValue,
        };
      } else {
        updatedVehicleServices.push({
          ...serviceData,
          nextNotificationValue:
            type === "day" ? formattedNextDate : nextNotificationValue,
        });
      }
    }

    if (hasCustomService) {
      const customId = `custom_${trimmedCustomService
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "_")}`;
      const otherServiceData = {
        serviceId: customId,
        serviceName: trimmedCustomService,
        type: "reading",
        defaultNotificationValue: 0,
        nextNotificationValue: 0,
        subServices: [],
      };
      servicesData.push(otherServiceData);
      notificationData.push({
        serviceName: trimmedCustomService,
        type: "reading",
        nextNotificationValue: 0,
        subServices: [],
      });
    }

    const baseDate = parseCustomDate(dateValue) || new Date();
    const formattedDate = format(baseDate, "yyyy-MM-dd");

    const selectedVehicleObj = vehicles.find((v) => v.id === targetVehicleId);
    const myCompany =
      selectedVehicleObj?.myCompany || vehicleData?.myCompany || "";
    const mycomId = selectedVehicleObj?.mycomId || vehicleData?.mycomId || "";

    const totalNum =
      parseFloat(String(invoiceAmountValue || "0").replace(/[^0-9.-]+/g, "")) ||
      0;

    const paidAmtNum = paymentOverride
      ? paymentOverride.paymentStatus === "Paid"
        ? paymentOverride.paidAmount > 0
          ? paymentOverride.paidAmount
          : totalNum
        : paymentOverride.paymentStatus === "Partially Paid"
        ? Math.max(0, paymentOverride.paidAmount)
        : 0
      : 0;
    const balanceAmt = Math.max(0, totalNum - paidAmtNum);

    const recordData = {
      userId: effectiveUserId,
      vehicleId: targetVehicleId,
      imageUrl: primaryImageUrl,
      documentName: primaryDocName,
      fileType: primaryFileType,
      uploadedDocuments: uploadedDocsList,
      myCompany,
      mycomId,
      vehicleDetails: {
        ...vehicleData,
        myCompany,
        mycomId,
        currentMiles: currentMiles.toString(),
        nextNotificationMiles: notificationData,
      },
      services: servicesData,
      currentMilesArray:
        vehicleData.vehicleType === "Truck" && currentMiles > 0
          ? [{ miles: currentMiles, date: formattedDate }]
          : [],
      miles: vehicleData.vehicleType === "Truck" ? currentMiles : 0,
      hours: vehicleData.vehicleType === "Trailer" ? currentHours : 0,
      totalMiles: currentMiles,
      date: formattedDate,
      workshopName: workshopValue,
      invoice: invoiceValue,
      invoiceAmount: invoiceAmountValue,
      description: descriptionValue,
      createdAt:
        isEditMode && editRecordId
          ? records.find((r) => r.id === editRecordId)?.createdAt ||
            new Date().toISOString()
          : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      active: true,
      addedFrom: "Web",
      ...(paymentOverride
        ? {
            paymentStatus: paymentOverride.paymentStatus,
            paidAmount: paidAmtNum,
            balanceAmount: balanceAmt,
            ...(paidAmtNum > 0
              ? {
                  paymentHistory: [
                    {
                      paymentId: `ai_pay_${Date.now()}_${Math.random()
                        .toString(36)
                        .slice(2, 7)}`,
                      paymentMethod:
                        paymentOverride.paymentMethod || "Invoice Payment",
                      amountPaid: paidAmtNum,
                      description: "Auto-recorded from uploaded invoice via AI",
                      paidAt: new Date().toISOString(),
                      paidBy: user?.email || user?.uid || "AI Import",
                    },
                  ],
                }
              : {}),
          }
        : {}),
    };

    const batch = writeBatch(db);
    const recordId =
      isEditMode && editRecordId
        ? editRecordId
        : doc(collection(db, "temp")).id;

    const ownerRecordRef = doc(db, "Users", ownerId, "DataServices", recordId);
    if (isEditMode && editRecordId) {
      batch.update(ownerRecordRef, recordData);
    } else {
      batch.set(ownerRecordRef, recordData);
    }

    // Save Workshop Name non-blocking if new
    const trimmedWorkshop = (workshopValue || "").trim();
    if (trimmedWorkshop) {
      const wsSet = knownWorkshops;
      const alreadyExists = wsSet
        ? wsSet.has(trimmedWorkshop.toLowerCase())
        : workshopList.some(
            (w) => w.toLowerCase() === trimmedWorkshop.toLowerCase()
          );
      if (!alreadyExists) {
        if (wsSet) wsSet.add(trimmedWorkshop.toLowerCase());
        const wsColRef = collection(
          db,
          "Users",
          effectiveUserId,
          "recordWorkshopName"
        );
        addDoc(wsColRef, {
          workshopName: trimmedWorkshop,
          createdAt: serverTimestamp(),
        }).catch((wsError) => {
          console.error("Error adding workshop name:", wsError);
        });
        setWorkshopList((prev) => {
          if (
            prev.some((w) => w.toLowerCase() === trimmedWorkshop.toLowerCase())
          ) {
            return prev;
          }
          const updated = [...prev, trimmedWorkshop];
          updated.sort((a, b) => a.localeCompare(b));
          return updated;
        });
      }
    }

    const globalRecordRef = doc(db, "DataServicesRecords", recordId);
    batch.set(globalRecordRef, { ...recordData, id: recordId });

    const ownerVehicleRef = doc(
      db,
      "Users",
      ownerId,
      "Vehicles",
      targetVehicleId
    );
    const otherRecordsMap = buildAdjoiningEntriesMap(
      records,
      isEditMode && editRecordId ? editRecordId : null
    );
    const otherAdjoining = getAdjoiningEntriesFromMap(
      otherRecordsMap,
      vehicleData
    );
    const prevEditedRecord =
      isEditMode && editRecordId
        ? records.find((r) => r.id === editRecordId)
        : undefined;

    let nextMilesUpdate: Record<string, unknown> = {};
    if (!isDryVan && vehicleData.vehicleType === "Truck" && currentMiles > 0) {
      const existingArr = Array.isArray(vehicleData.currentMilesArray)
        ? [...vehicleData.currentMilesArray]
        : [];
      const prevRecMiles = Number(
        prevEditedRecord?.miles ?? prevEditedRecord?.totalMiles ?? 0
      );
      const prevRecDateTs = parseAnyDateTimestamp(prevEditedRecord?.date);
      let filteredArr = existingArr;
      if (isEditMode && prevEditedRecord) {
        let removedOne = false;
        filteredArr = existingArr.filter((entry: any) => {
          if (removedOne) return true;
          const entryVal = Number(entry?.miles ?? entry?.value ?? 0);
          const entryTs = parseAnyDateTimestamp(entry?.date);
          if (entryVal === prevRecMiles && entryTs === prevRecDateTs) {
            removedOne = true;
            return false;
          }
          return true;
        });
      }
      const nextArr = [...filteredArr, { miles: currentMiles, date: formattedDate }];
      const latestEntry = getVehicleLatestHistoryEntry(
        { ...vehicleData, currentMilesArray: nextArr } as VehicleTypes,
        [...otherAdjoining, { dateVal: formattedDate, value: currentMiles }]
      );
      const latestMilesValue =
        latestEntry.value > 0 ? latestEntry.value : currentMiles;
      nextMilesUpdate = {
        currentMiles: latestMilesValue.toString(),
        ...(isEditMode
          ? { currentMilesArray: nextArr }
          : {
              currentMilesArray: arrayUnion({
                miles: currentMiles,
                date: formattedDate,
              }),
            }),
      };
    }

    let nextHoursUpdate: Record<string, unknown> = {};
    if (!isDryVan && vehicleData.vehicleType === "Trailer" && currentHours > 0) {
      const existingArr = Array.isArray(vehicleData.hoursReadingArray)
        ? [...vehicleData.hoursReadingArray]
        : [];
      const prevRecHours = Number(prevEditedRecord?.hours ?? 0);
      const prevRecDateTs = parseAnyDateTimestamp(prevEditedRecord?.date);
      let filteredArr = existingArr;
      if (isEditMode && prevEditedRecord) {
        let removedOne = false;
        filteredArr = existingArr.filter((entry: any) => {
          if (removedOne) return true;
          const entryVal = Number(entry?.hours ?? entry?.value ?? 0);
          const entryTs = parseAnyDateTimestamp(entry?.date);
          if (entryVal === prevRecHours && entryTs === prevRecDateTs) {
            removedOne = true;
            return false;
          }
          return true;
        });
      }
      const nextArr = [...filteredArr, { hours: currentHours, date: formattedDate }];
      const latestEntry = getVehicleLatestHistoryEntry(
        { ...vehicleData, hoursReadingArray: nextArr } as VehicleTypes,
        [...otherAdjoining, { dateVal: formattedDate, value: currentHours }]
      );
      const latestHoursValue =
        latestEntry.value > 0 ? latestEntry.value : currentHours;
      nextHoursUpdate = {
        hoursReading: latestHoursValue.toString(),
        ...(isEditMode
          ? { hoursReadingArray: nextArr }
          : {
              hoursReadingArray: arrayUnion({
                hours: currentHours,
                date: formattedDate,
              }),
            }),
      };
    }

    const vehicleHistoryUpdate = {
      services: updatedVehicleServices,
      nextNotificationMiles: notificationData,
      ...nextMilesUpdate,
      ...nextHoursUpdate,
    };
    batch.update(ownerVehicleRef, vehicleHistoryUpdate);

    // Sync to team members that have this vehicle
    const memberVehicleSnaps = await Promise.all(
      memberIds.map((memberId) =>
        getDoc(doc(db, "Users", memberId, "Vehicles", targetVehicleId))
      )
    );

    memberIds.forEach((memberId, idx) => {
      if (memberVehicleSnaps[idx]?.exists()) {
        batch.update(
          doc(db, "Users", memberId, "Vehicles", targetVehicleId),
          vehicleHistoryUpdate
        );
        batch.set(
          doc(db, "Users", memberId, "DataServices", recordId),
          recordData
        );
      }
    });

    if (isTeamMemberUser && effectiveUserId !== ownerId) {
      batch.set(
        doc(db, "Users", effectiveUserId, "DataServices", recordId),
        recordData
      );
    }

    await batch.commit();

    if (user?.uid) {
      const vNum =
        vehicleData.vehicleNumber ||
        selectedVehicleObj?.vehicleNumber ||
        "Vehicle";
      logActivity({
        ownerId: ownerId || effectiveUserId,
        userId: user.uid,
        action: isEditMode ? "RECORD_UPDATE" : "RECORD_CREATE",
        category: "Records",
        title: isEditMode ? "Updated Service Record" : "Created Service Record",
        description: `${vNum} - ${
          workshopValue || "Service"
        } ($${invoiceAmountValue})`,
        targetId: recordId,
        targetName: `${vNum} (${workshopValue || "Service"})`,
        metadata: {
          vehicleNumber: vNum,
          workshopName: workshopValue,
          invoiceAmount: invoiceAmountValue,
          date: formattedDate,
          ...(paymentOverride
            ? { paymentStatus: paymentOverride.paymentStatus }
            : {}),
        },
        path: "/records",
      });
    }

    return {};
  };

  const handleSaveRecords = async (bypassDuplicateCheck = false) => {
    if (isRecordSaving) return;
    try {
      if (!validateForm()) {
        toast.error(`Please complete required fields and select services`);
        return;
      }

      const trimmedInvoice = invoice.trim();
      if (trimmedInvoice && !bypassDuplicateCheck) {
        const existingMatch = records.find(
          (r) =>
            (!isEditing || r.id !== editingRecordId) &&
            (r.invoice || "").trim().toLowerCase() ===
              trimmedInvoice.toLowerCase()
        );
        if (existingMatch) {
          setDuplicateInvoiceRecord(existingMatch);
          setShowDuplicateInvoiceModal(true);
          return;
        }
      }

      setIsRecordSaving(true);

      const hasPredefinedServices = selectedServices.size > 0;
      const hasOtherService =
        isOtherServiceSelected && otherServiceName.trim() !== "";

      if (
        !effectiveUserId ||
        !selectedVehicle ||
        (!hasPredefinedServices && !hasOtherService)
      ) {
        toast.error("Please select vehicle and at least one service");
        setIsRecordSaving(false);
        return;
      }

      let uploadedDocsList: Array<{
        imageUrl: string;
        text: string;
        fileType: string;
      }> = [];

      if (recordDocuments.length > 0) {
        try {
          uploadedDocsList = await uploadAllRecordDocuments();
        } catch {
          toast.error("Failed to upload service documents");
          setIsRecordSaving(false);
          return;
        }
      }

      const outcome = await persistServiceRecordEntry({
        targetVehicleId: selectedVehicle,
        selectedServiceIds: selectedServices,
        subServicesMap: selectedSubServices,
        defaultValuesMap: serviceDefaultValues,
        customServiceName: hasOtherService ? otherServiceName.trim() : "",
        milesValue: miles,
        hoursValue: hours,
        dateValue: date,
        workshopValue: workshopName,
        invoiceValue: invoice,
        invoiceAmountValue: invoiceAmount,
        descriptionValue: description,
        uploadedDocsList,
        fallbackImageUrl: existingImageUrl || "",
        editRecordId: isEditing ? editingRecordId : null,
      });

      if (vehicleScope === "carrier") {
        toast.success(
          outcome.isCarrierLender
            ? "Carrier service record logged! Notification skipped as vehicle is currently assigned out."
            : "Carrier service record logged! Owner notified."
        );
      } else {
        toast.success(
          isEditing
            ? "Record updated successfully!"
            : "Record added successfully!"
        );
      }
      resetForm();
    } catch (error) {
      console.error("Error saving record:", error);
      toast.error(
        `Failed to save record: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    } finally {
      setIsRecordSaving(false);
    }
  };

  const handleEditRecord = useCallback(
    (record: ServiceRecord) => {
      if (!record) return;

      if (!canEditRecords) {
        openPermissionModal(
          "edit records",
          "You do not have permission to edit records. Please contact your company administrator or owner to request edit access."
        );
        return;
      }

      setIsEditing(true);
      setEditingRecordId(record.id);

      // Set form values from record
      setSelectedVehicle(record.vehicleId || "");
      const matchingVeh =
        vehicles.find((v) => v.id === record.vehicleId) ||
        (record.vehicleDetails
          ? (record.vehicleDetails as unknown as VehicleTypes)
          : null);
      setSelectedVehicleData(matchingVeh);

      const targetVehType = (
        matchingVeh?.vehicleType ||
        (record.vehicleDetails as unknown as { vehicleType?: string })
          ?.vehicleType ||
        ""
      ).toLowerCase();

      const recordServices = Array.isArray(record.services)
        ? record.services
        : [];

      // Helper to find matching service with vehicle awareness
      const findMatchingService = (sId?: string, sName?: string) => {
        if (!sId && !sName) return null;
        return (
          services.find((serv) => {
            const matchesVeh =
              !targetVehType ||
              (serv.vType || "").toLowerCase() === targetVehType;
            return (
              matchesVeh &&
              ((sId && serv.sId === sId) ||
                (sName && serv.sName.toLowerCase() === sName.toLowerCase()))
            );
          }) ||
          services.find(
            (serv) =>
              (sId && serv.sId === sId) ||
              (sName && serv.sName.toLowerCase() === sName.toLowerCase())
          ) ||
          null
        );
      };

      // Initialize service defaults
      const newServiceDefaultValues: Record<string, number> = {};
      recordServices.forEach((service) => {
        if (service && (service.serviceId || service.serviceName)) {
          const matchingService = findMatchingService(
            service.serviceId,
            service.serviceName
          );
          const targetId = matchingService
            ? matchingService.sId
            : service.serviceId;
          if (targetId) {
            newServiceDefaultValues[targetId] =
              service.defaultNotificationValue || 0;
          }
        }
      });
      setServiceDefaultValues(newServiceDefaultValues);

      // Set selected services and subservices
      const predefinedIds = new Set<string>();
      let customServiceFound = false;
      let customServiceName = "";

      recordServices.forEach((s) => {
        if (!s) return;
        if (s.serviceId && s.serviceId.startsWith("custom_")) {
          customServiceFound = true;
          customServiceName = s.serviceName || "";
        } else if (s.serviceId || s.serviceName) {
          const matchingService = findMatchingService(
            s.serviceId,
            s.serviceName
          );
          predefinedIds.add(
            matchingService ? matchingService.sId : s.serviceId
          );
        }
      });

      setSelectedServices(predefinedIds);
      setIsOtherServiceSelected(customServiceFound);
      setOtherServiceName(customServiceName);

      const subServices: Record<string, string[]> = {};
      recordServices.forEach((service) => {
        if (service && (service.serviceId || service.serviceName)) {
          const matchingService = findMatchingService(
            service.serviceId,
            service.serviceName
          );
          const targetId = matchingService
            ? matchingService.sId
            : service.serviceId;
          if (targetId) {
            subServices[targetId] = Array.isArray(service.subServices)
              ? service.subServices.map((ss) =>
                  typeof ss === "string"
                    ? ss
                    : (ss as unknown as { name?: string })?.name || ""
                )
              : [];
          }
        }
      });
      setSelectedSubServices(subServices);

      // Set other fields
      if (isDryVanVehicle(matchingVeh || record.vehicleDetails)) {
        setMiles("");
        setHours("");
      } else {
        setMiles((record.miles || 0).toString());
        setHours((record.hours || 0).toString());
      }
      setDate(formatDateSafe(record.date));
      setWorkshopName(record.workshopName || "");
      setInvoice(record.invoice || "");
      setDescription(record.description || "");
      setInvoiceAmount(record.invoiceAmount || "");
      setExistingImageUrl(record.imageUrl || null);
      setImagePreview(record.imageUrl || null);

      // Populate multiple documents
      if (record.uploadedDocuments && record.uploadedDocuments.length > 0) {
        setRecordDocuments(
          record.uploadedDocuments.map((doc, idx) => ({
            id: `existing_${idx}_${Date.now()}`,
            imageUrl: doc.imageUrl,
            customText: doc.text || `Document ${idx + 1}`,
            fileType:
              doc.fileType ||
              (doc.imageUrl.toLowerCase().includes(".pdf") ? "pdf" : "image"),
            isExisting: true,
          }))
        );
      } else if (record.imageUrl) {
        setRecordDocuments([
          {
            id: `existing_0_${Date.now()}`,
            imageUrl: record.imageUrl,
            customText:
              record.documentName ||
              (record.invoice
                ? `Invoice #${record.invoice}`
                : "Service Document"),
            fileType:
              record.fileType ||
              (record.imageUrl.toLowerCase().includes(".pdf")
                ? "pdf"
                : "image"),
            isExisting: true,
          },
        ]);
      } else {
        setRecordDocuments([]);
      }

      setShowAddRecords(true);
    },
    [vehicles, services, canAddRecords, openPermissionModal]
  );

  const handleDuplicateRecord = useCallback(
    (record: ServiceRecord) => {
      if (!record) return;

      if (!canAddRecords) {
        openPermissionModal(
          "duplicate records",
          "You do not have permission to duplicate records. Duplicating records requires add permission. Please contact your administrator or company owner to request add access."
        );
        return;
      }

      // Set isEditing to false so that saving creates a new record
      setIsEditing(false);
      setEditingRecordId(null);

      // Set form values from record to duplicate
      setSelectedVehicle(record.vehicleId || "");
      const matchingVeh =
        vehicles.find((v) => v.id === record.vehicleId) ||
        (record.vehicleDetails
          ? (record.vehicleDetails as unknown as VehicleTypes)
          : null);
      setSelectedVehicleData(matchingVeh);

      const targetVehType = (
        matchingVeh?.vehicleType ||
        (record.vehicleDetails as unknown as { vehicleType?: string })
          ?.vehicleType ||
        ""
      ).toLowerCase();

      const recordServices = Array.isArray(record.services)
        ? record.services
        : [];

      // Helper to find matching service with vehicle awareness
      const findMatchingService = (sId?: string, sName?: string) => {
        if (!sId && !sName) return null;
        return (
          services.find((serv) => {
            const matchesVeh =
              !targetVehType ||
              (serv.vType || "").toLowerCase() === targetVehType;
            return (
              matchesVeh &&
              ((sId && serv.sId === sId) ||
                (sName && serv.sName.toLowerCase() === sName.toLowerCase()))
            );
          }) ||
          services.find(
            (serv) =>
              (sId && serv.sId === sId) ||
              (sName && serv.sName.toLowerCase() === sName.toLowerCase())
          ) ||
          null
        );
      };

      // Initialize service defaults
      const newServiceDefaultValues: Record<string, number> = {};
      recordServices.forEach((service) => {
        if (service && (service.serviceId || service.serviceName)) {
          const matchingService = findMatchingService(
            service.serviceId,
            service.serviceName
          );
          const targetId = matchingService
            ? matchingService.sId
            : service.serviceId;
          if (targetId) {
            newServiceDefaultValues[targetId] =
              service.defaultNotificationValue || 0;
          }
        }
      });
      setServiceDefaultValues(newServiceDefaultValues);

      // Set selected services and subservices
      const predefinedIds = new Set<string>();
      let customServiceFound = false;
      let customServiceName = "";

      recordServices.forEach((s) => {
        if (!s) return;
        if (s.serviceId && s.serviceId.startsWith("custom_")) {
          customServiceFound = true;
          customServiceName = s.serviceName || "";
        } else if (s.serviceId || s.serviceName) {
          const matchingService = findMatchingService(
            s.serviceId,
            s.serviceName
          );
          predefinedIds.add(
            matchingService ? matchingService.sId : s.serviceId
          );
        }
      });

      setSelectedServices(predefinedIds);
      setIsOtherServiceSelected(customServiceFound);
      setOtherServiceName(customServiceName);

      const subServices: Record<string, string[]> = {};
      recordServices.forEach((service) => {
        if (service && (service.serviceId || service.serviceName)) {
          const matchingService = findMatchingService(
            service.serviceId,
            service.serviceName
          );
          const targetId = matchingService
            ? matchingService.sId
            : service.serviceId;
          if (targetId) {
            subServices[targetId] = Array.isArray(service.subServices)
              ? service.subServices.map((ss) =>
                  typeof ss === "string"
                    ? ss
                    : (ss as unknown as { name?: string })?.name || ""
                )
              : [];
          }
        }
      });
      setSelectedSubServices(subServices);

      // Set other fields - prefill latest vehicle reading if available, else fallback to previous record values
      if (isDryVanVehicle(matchingVeh || record.vehicleDetails)) {
        setMiles("");
        setHours("");
      } else if (matchingVeh) {
        if (matchingVeh.vehicleType === "Truck") {
          const vMiles = String(matchingVeh.currentMiles ?? "").trim();
          setMiles(vMiles && vMiles !== "0" ? vMiles : (record.miles || 0).toString());
          setHours("0");
        } else if (matchingVeh.vehicleType === "Trailer") {
          const vHours = String(matchingVeh.hoursReading ?? "").trim();
          setHours(vHours && vHours !== "0" ? vHours : (record.hours || 0).toString());
          setMiles("0");
        } else {
          setMiles((record.miles || 0).toString());
          setHours((record.hours || 0).toString());
        }
      } else {
        setMiles((record.miles || 0).toString());
        setHours((record.hours || 0).toString());
      }
      // Set current date instead of stored record date when duplicating
      const todayFormatted = format(new Date(), "MM-dd-yyyy");
      setDate(todayFormatted);
      setWorkshopName(record.workshopName || "");
      setInvoice(record.invoice || "");
      setDescription(record.description || "");
      setInvoiceAmount(record.invoiceAmount || "");
      setExistingImageUrl(record.imageUrl || null);
      setImagePreview(record.imageUrl || null);
      setImageFile(null);

      // Populate multiple documents for duplicate
      if (record.uploadedDocuments && record.uploadedDocuments.length > 0) {
        setRecordDocuments(
          record.uploadedDocuments.map((doc, idx) => ({
            id: `dup_${idx}_${Date.now()}`,
            imageUrl: doc.imageUrl,
            customText: doc.text || `Document ${idx + 1}`,
            fileType:
              doc.fileType ||
              (doc.imageUrl.toLowerCase().includes(".pdf") ? "pdf" : "image"),
            isExisting: true,
          }))
        );
      } else if (record.imageUrl) {
        setRecordDocuments([
          {
            id: `dup_0_${Date.now()}`,
            imageUrl: record.imageUrl,
            customText:
              record.documentName ||
              (record.invoice
                ? `Invoice #${record.invoice}`
                : "Service Document"),
            fileType:
              record.fileType ||
              (record.imageUrl.toLowerCase().includes(".pdf")
                ? "pdf"
                : "image"),
            isExisting: true,
          },
        ]);
      } else {
        setRecordDocuments([]);
      }

      setShowAddRecords(true);
      toast.success(
        "Record details loaded! Modify fields and save as new record."
      );
    },
    [vehicles, services, canAddRecords, openPermissionModal]
  );

  const formatDateToMMDDYYYY = (date: Date | string): string => {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${month}-${day}-${year}`;
  };

  const handleSubserviceToggle = (serviceId: string, subName: string) => {
    setSelectedSubServices((prev) => {
      const currentSubs = prev[serviceId] || [];
      const service = services.find((s) => s.sId === serviceId);

      // For "Steer Tires" and "DPF Clean", allow only one selection
      if (
        service?.sName === "Steer Tires" ||
        service?.sName === "DPF Percentage"
      ) {
        // If already selected, deselect it, otherwise select only this one
        const newSubs = currentSubs.includes(subName) ? [] : [subName];

        // Clear validation error if subservice is selected
        if (newSubs.length > 0) {
          setValidationErrors((prev) => {
            const newErrors = { ...prev };
            delete newErrors[serviceId];
            return newErrors;
          });
        } else {
          setValidationErrors((prev) => ({
            ...prev,
            [serviceId]: "Please select at least one sub-service",
          }));
        }

        return {
          ...prev,
          [serviceId]: newSubs,
        };
      } else {
        // For other services, allow multiple selections
        const newSubs = currentSubs.includes(subName)
          ? currentSubs.filter((name) => name !== subName)
          : [...currentSubs, subName];

        // Clear validation error if at least one subservice is selected
        if (newSubs.length > 0) {
          setValidationErrors((prev) => {
            const newErrors = { ...prev };
            delete newErrors[serviceId];
            return newErrors;
          });
        } else {
          setValidationErrors((prev) => ({
            ...prev,
            [serviceId]: "Please select at least one sub-service",
          }));
        }

        return { ...prev, [serviceId]: newSubs };
      }
    });

    // Show toast notification for selection
    const service = services.find((s) => s.sId === serviceId);
    const isSelected =
      selectedSubServices[serviceId]?.includes(subName) ?? false;

    if (!isSelected) {
      toast.success(`${subName} selected for ${service?.sName}`, {
        position: "top-right",
        duration: 2000,
      });
    }
  };

  const calculateTotals = () => {
    let totalInvoiceAmount = 0;
    let truckTotal = 0;
    let trailerTotal = 0;
    let otherTotal = 0;

    filteredRecords.forEach((record) => {
      // Get the record date (already in YYYY-MM-DD format)
      const recordDateStr = record.date;

      // Convert filter dates to YYYY-MM-DD strings
      const startDateStr = summaryStartDate
        ? formatDateToYYYYMMDD(summaryStartDate)
        : null;

      const endDateStr = summaryEndDate
        ? formatDateToYYYYMMDD(summaryEndDate)
        : null;

      // Check if record is within date range using string comparison
      const isWithinDateRange =
        (!startDateStr || recordDateStr >= startDateStr) &&
        (!endDateStr || recordDateStr <= endDateStr);

      // Check vehicle filters
      const vehicleType = record.vehicleDetails.vehicleType;
      const vehicleId = record.vehicleId;

      const passesVehicleFilter =
        selectedVehicleTypeFilter === "all" ||
        (selectedVehicleTypeFilter === "truck" && vehicleType === "Truck") ||
        (selectedVehicleTypeFilter === "trailer" && vehicleType === "Trailer");

      const passesSpecificVehicleFilter =
        selectedVehiclesForFilter.size === 0 ||
        selectedVehiclesForFilter.has(vehicleId);

      if (
        isWithinDateRange &&
        passesVehicleFilter &&
        passesSpecificVehicleFilter
      ) {
        const amount = parseFloat(record.invoiceAmount) || 0;
        totalInvoiceAmount += amount;

        if (vehicleType === "Truck") {
          truckTotal += amount;
        } else if (vehicleType === "Trailer") {
          trailerTotal += amount;
        } else {
          otherTotal += amount;
        }
      }
    });

    return {
      totalInvoiceAmount,
      truckTotal,
      trailerTotal,
      otherTotal,
    };
  };

  const formatDateToYYYYMMDD = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const { totalInvoiceAmount, truckTotal, trailerTotal, otherTotal } =
    calculateTotals();

  const otherExpensesNetBalance = useMemo(() => {
    let credit = 0;
    let debit = 0;

    // Vehicle lookup for resolving vehicleType if not directly on exp
    const vehicleTypeMap = new Map<string, string>();
    displayVehicles.forEach((v) => {
      const vType = v.vehicleType || "Truck";
      if (v.id) vehicleTypeMap.set(v.id.toLowerCase(), vType);
      const vNum = (v.vehicleNumber || "").toString().trim().toLowerCase();
      if (vNum) vehicleTypeMap.set(vNum, vType);
      const clean = vNum.replace(/[^a-z0-9]/g, "");
      if (clean) vehicleTypeMap.set(clean, vType);
    });

    otherExpensesRecords.forEach((exp) => {
      const vId = (exp.vehicleId || "").trim();
      const vNum = (exp.vehicleNumber || "").trim().toLowerCase();
      const cleanNum = vNum.replace(/[^a-z0-9]/g, "");

      // 1. Assigned Vehicles Filter for SubOwner / TeamMember
      if (isSubOwner) {
        const isAssigned =
          (vId &&
            (assignedVehicleIds.has(vId) ||
              assignedVehicleNumbers.has(vId.toLowerCase()))) ||
          (vNum && assignedVehicleNumbers.has(vNum)) ||
          (cleanNum && assignedVehicleNumbers.has(cleanNum));

        if (!isAssigned) {
          return;
        }
      }

      // 2. Date Range Filter
      if (summaryStartDate || summaryEndDate) {
        const expD = parseCustomDate(exp.date);
        if (!expD) return;

        if (summaryStartDate) {
          const s = new Date(summaryStartDate);
          s.setHours(0, 0, 0, 0);
          if (expD < s) return;
        }

        if (summaryEndDate) {
          const e = new Date(summaryEndDate);
          e.setHours(23, 59, 59, 999);
          if (expD > e) return;
        }
      }

      // 3. Vehicle Type Filter (All / Truck / Trailer)
      if (selectedVehicleTypeFilter !== "all") {
        const rawType =
          exp.vehicleType ||
          (vId && vehicleTypeMap.get(vId.toLowerCase())) ||
          (vNum && vehicleTypeMap.get(vNum)) ||
          "";
        const isTruck = rawType.toLowerCase() === "truck";
        const isTrailer = rawType.toLowerCase() === "trailer";

        if (selectedVehicleTypeFilter === "truck" && !isTruck) {
          return;
        }
        if (selectedVehicleTypeFilter === "trailer" && !isTrailer) {
          return;
        }
      }

      // 4. Specific Vehicle Selection Filter
      if (selectedVehiclesForFilter.size > 0) {
        const matchesSpecificVehicle =
          (vId && selectedVehiclesForFilter.has(vId)) ||
          (vNum &&
            Array.from(selectedVehiclesForFilter).some((selId) => {
              const selVeh = displayVehicles.find((v) => v.id === selId);
              return (
                selVeh &&
                (selVeh.vehicleNumber || "").toLowerCase().trim() === vNum
              );
            }));

        if (!matchesSpecificVehicle) {
          return;
        }
      }

      if (exp.type === "Credit") {
        credit += Number(exp.amount) || 0;
      } else {
        debit += Number(exp.amount) || 0;
      }
    });

    const rawNet = Math.round((credit - debit) * 100) / 100;
    return Math.abs(rawNet) < 0.005 ? 0 : rawNet;
  }, [
    otherExpensesRecords,
    summaryStartDate,
    summaryEndDate,
    isSubOwner,
    assignedVehicleIds,
    assignedVehicleNumbers,
    displayVehicles,
    selectedVehicleTypeFilter,
    selectedVehiclesForFilter,
  ]);

  const resetForm = () => {
    setSelectedVehicle("");
    setSelectedVehicleData(null);
    setSelectedServices(new Set());
    setSelectedPackages(new Set());
    setSelectedSubServices({});
    setServiceDefaultValues({});
    setMiles("");
    setHours("");
    setDate("");
    setWorkshopName("");
    setInvoice("");
    setInvoiceAmount("");
    setDescription("");
    setImageFile(null);
    setImagePreview(null);
    setExistingImageUrl(null);
    setRecordDocuments([]);
    setIsOtherServiceSelected(false);
    setOtherServiceName("");
    setValidationErrors({});
    setServiceSearchText("");
    setIsEditing(false);
    setEditingRecordId(null);
    setAiExtractedPreview(null);
    setShowAddRecords(false);
  };

  const handleOpenAddRecord = () => {
    if (!canAddRecords) {
      toast.error("You don't have permission to add records.");
      return;
    }
    setShowAddModeChooser(true);
  };

  const handleOpenManualAddRecord = () => {
    setShowAddModeChooser(false);
    resetForm();
    // Auto-fill current date (editable)
    const todayFormatted = format(new Date(), "MM-dd-yyyy");
    setDate(todayFormatted);

    // Default editable miles/hours (cleared until a non-Dry Van vehicle is chosen)
    setMiles("");
    setHours("");

    setShowAddRecords(true);
  };

  const handleBulkSaveAiRecords = async (
    selectedDrafts: AiReviewedRecordDraft[],
    options?: { isAutoSave?: boolean }
  ): Promise<{ savedIds: string[]; failedNames: string[] }> => {
    if (!effectiveUserId || isAiBulkSaving || selectedDrafts.length === 0) {
      return { savedIds: [], failedNames: [] };
    }

    if (!canAddRecords) {
      toast.error("You don't have permission to add records.");
      return {
        savedIds: [],
        failedNames: selectedDrafts.map((d) => d.file.name),
      };
    }

    const isAutoSave = options?.isAutoSave === true;
    setIsAiBulkSaving(true);
    setAiBulkSaveProgress(
      isAutoSave
        ? `Auto-saving ${selectedDrafts.length} complete record(s)...`
        : `Preparing ${selectedDrafts.length} record(s)...`
    );

    const savedIds: string[] = [];
    const failedNames: string[] = [];

    try {
      // Pre-fetch team context & workshop deduplication set once per batch
      let sharedTeamContext:
        | { ownerId: string; isTeamMemberUser: boolean; memberIds: string[] }
        | undefined;
      if (vehicleScope !== "carrier") {
        const cUserDoc = await getDoc(doc(db, "Users", effectiveUserId));
        const isTeamMemberUser = Boolean(cUserDoc.data()?.isTeamMember);
        const ownerId = isTeamMemberUser
          ? cUserDoc.data()?.createdBy
          : effectiveUserId;
        const teamSnap = await getDocs(
          query(
            collection(db, "Users"),
            where("createdBy", "==", ownerId),
            where("isTeamMember", "==", true)
          )
        );
        sharedTeamContext = {
          ownerId,
          isTeamMemberUser,
          memberIds: teamSnap.docs
            .map((d) => d.id)
            .filter((memberId) => memberId !== ownerId),
        };
      }

      const knownWorkshops = new Set(
        workshopList.map((w) => w.toLowerCase().trim()).filter(Boolean)
      );

      for (let i = 0; i < selectedDrafts.length; i++) {
        const draft = selectedDrafts[i];
        setAiBulkSaveProgress(
          isAutoSave
            ? `Auto-saving ${i + 1} of ${selectedDrafts.length}...`
            : `Uploading & saving ${i + 1} of ${selectedDrafts.length}...`
        );

        try {
          const docLabel = draft.invoice
            ? `Invoice #${draft.invoice}`
            : draft.file.name.replace(/\.[^/.]+$/, "") || "AI Invoice";
          const uploadedDoc = await uploadSingleRecordFile(draft.file, docLabel);

          const serviceIdsSet = new Set(
            draft.matchedServices.map((s) => s.sId)
          );
          const subServicesMap: Record<string, string[]> = {};
          draft.matchedServices.forEach((s) => {
            if (Array.isArray(s.subServices) && s.subServices.length > 0) {
              subServicesMap[s.sId] = s.subServices;
            }
          });

          const parsedInvoiceNum =
            parseFloat(
              String(draft.invoiceAmount || "0").replace(/[^0-9.-]+/g, "")
            ) || 0;
          const parsedPaidNum =
            draft.paymentStatus === "Paid"
              ? parseFloat(
                  String(draft.paidAmount || "").replace(/[^0-9.-]+/g, "")
                ) || parsedInvoiceNum
              : draft.paymentStatus === "Partially Paid"
              ? parseFloat(
                  String(draft.paidAmount || "0").replace(/[^0-9.-]+/g, "")
                ) || 0
              : 0;

          await persistServiceRecordEntry({
            targetVehicleId: draft.vehicleId,
            selectedServiceIds: serviceIdsSet,
            subServicesMap,
            defaultValuesMap: {},
            customServiceName: draft.otherServiceName.trim(),
            milesValue: draft.miles,
            hoursValue: draft.hours,
            dateValue: draft.date || format(new Date(), "MM-dd-yyyy"),
            workshopValue: draft.workshopName.trim(),
            invoiceValue: draft.invoice.trim(),
            invoiceAmountValue: draft.invoiceAmount.trim(),
            descriptionValue: draft.description.trim(),
            uploadedDocsList: [uploadedDoc],
            paymentOverride: {
              paymentStatus: draft.paymentStatus,
              paidAmount: parsedPaidNum,
              paymentMethod: draft.paymentMethod,
            },
            teamContext: sharedTeamContext,
            knownWorkshops,
          });

          savedIds.push(draft.id);
        } catch (itemErr) {
          console.error(`Failed saving AI draft (${draft.file.name}):`, itemErr);
          failedNames.push(draft.file.name);
        }
      }

      if (savedIds.length > 0 && failedNames.length === 0) {
        toast.success(
          isAutoSave
            ? `${savedIds.length} complete ${
                savedIds.length === 1 ? "record" : "records"
              } auto-saved!`
            : savedIds.length === 1
            ? "Record saved successfully!"
            : `${savedIds.length} records saved successfully!`
        );
      } else if (savedIds.length > 0) {
        toast.success(
          `${savedIds.length} record(s) ${
            isAutoSave ? "auto-saved" : "saved"
          }.`
        );
        toast.error(`Failed to save: ${failedNames.join(", ")}`);
      } else {
        toast.error("Failed to save uploaded records. Please try again.");
      }

      return { savedIds, failedNames };
    } catch (error) {
      console.error("Error bulk saving AI records:", error);
      toast.error(
        `Failed to save AI records: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
      return {
        savedIds,
        failedNames: selectedDrafts
          .filter((d) => !savedIds.includes(d.id))
          .map((d) => d.file.name),
      };
    } finally {
      setIsAiBulkSaving(false);
      setAiBulkSaveProgress("");
    }
  };

  const handleOpenAiDraftInManualForm = (draft: AiReviewedRecordDraft) => {
    setShowAiUploadModal(false);
    resetForm();

    const matchedVehicleObj = draft.vehicleId
      ? selectableVehicles.find((v) => v.id === draft.vehicleId) ||
        vehicles.find((v) => v.id === draft.vehicleId) ||
        null
      : null;

    if (matchedVehicleObj) {
      setSelectedVehicle(matchedVehicleObj.id);
      setSelectedVehicleData(matchedVehicleObj);
      if (matchedVehicleObj.vehicleType) {
        setSelectedVehicleType(matchedVehicleObj.vehicleType);
      }
    }

    if (matchedVehicleObj && isDryVanVehicle(matchedVehicleObj)) {
      setMiles("");
      setHours("");
    } else {
      setMiles(draft.miles);
      setHours(draft.hours);
    }

    const nextServiceIds = new Set<string>();
    const nextSubServices: { [key: string]: string[] } = {};
    draft.matchedServices.forEach((m) => {
      nextServiceIds.add(m.sId);
      if (m.subServices.length > 0) {
        nextSubServices[m.sId] = m.subServices;
      }
    });

    setSelectedServices(nextServiceIds);
    setSelectedSubServices(nextSubServices);

    if (draft.otherServiceName.trim()) {
      setIsOtherServiceSelected(true);
      setOtherServiceName(draft.otherServiceName.trim());
    }

    setDate(draft.date || format(new Date(), "MM-dd-yyyy"));
    setWorkshopName(draft.workshopName || "");
    setInvoice((draft.invoice || "").slice(0, 15));
    setInvoiceAmount(draft.invoiceAmount || "");
    setDescription(draft.description || "");

    const freshPreviewUrl = URL.createObjectURL(draft.file);
    setRecordDocuments([
      {
        id: `ai_doc_${Date.now()}`,
        file: draft.file,
        previewUrl: freshPreviewUrl,
        customText: draft.invoice
          ? `Invoice #${draft.invoice}`
          : draft.file.name.replace(/\.[^/.]+$/, "") || "AI Invoice",
        fileType: draft.fileType,
        isExisting: false,
      },
    ]);

    setAiExtractedPreview({
      warnings: draft.warnings || [],
      confidence: draft.confidence || "medium",
      extractedVehicleNumber: draft.extractedVehicleNumber,
      fileName: draft.file.name,
      fileType: draft.fileType,
      previewUrl: freshPreviewUrl,
      showSourceDoc: true,
    });

    setShowAddRecords(true);
  };

  const columns = useMemo<MRT_ColumnDef<ServiceRecord>[]>(
    () => [
      {
        accessorFn: (row) => {
          if (!row.date) return 0;
          try {
            const trimmed = String(row.date).trim();
            const parsed = new Date(trimmed);
            return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
          } catch {
            return 0;
          }
        },
        id: "date",
        header: "Date",
        size: 120,
        Cell: ({ row }) => (
          <span className="whitespace-nowrap font-medium text-gray-800">
            {formatDateSafe(row.original.date)}
          </span>
        ),
      },
      {
        accessorKey: "invoice",
        header: "Invoice",
        size: 130,
        Cell: ({ cell }) => {
          const val = cell.getValue<string>();
          return (
            <span className="whitespace-nowrap font-medium text-gray-800">
              {val && val.trim() !== "" ? val : "-"}
            </span>
          );
        },
      },
      {
        accessorFn: (row) => row.vehicleDetails?.vehicleNumber || "",
        id: "vehicleNumber",
        header: "Vehicle",
        size: 110,
        Cell: ({ row }) => (
          <span className="font-semibold text-gray-900">
            {row.original.vehicleDetails?.vehicleNumber || "-"}
          </span>
        ),
      },
      {
        accessorFn: (row) => row.vehicleDetails?.companyName || "",
        id: "companyName",
        header: "Vehicle Make",
        size: 130,
        Cell: ({ row }) => (
          <span>{row.original.vehicleDetails?.companyName || "-"}</span>
        ),
      },
      {
        accessorFn: (row) => {
          const amt = row.invoiceAmount ? Number(row.invoiceAmount) : 0;
          return isNaN(amt) ? 0 : amt;
        },
        id: "invoiceAmount",
        header: "Inv. Amount",
        size: 115,
        Cell: ({ row }) => {
          const rawAmt = row.original.invoiceAmount;
          const num = Number(String(rawAmt || "").replace(/[^0-9.-]+/g, ""));
          return (
            <span className="font-semibold text-gray-900 whitespace-nowrap">
              {rawAmt &&
              String(rawAmt).trim() !== "" &&
              !isNaN(num) &&
              num !== 0
                ? formatCurrency(num)
                : "-"}
            </span>
          );
        },
      },
      {
        accessorFn: (row) => row.paymentStatus || "Unpaid",
        id: "paymentStatus",
        header: "Payment",
        size: 90,
        Cell: ({ row }) => {
          const record = row.original;
          const numAmt = Number(record.invoiceAmount);
          if (!record.invoiceAmount || isNaN(numAmt) || numAmt <= 0) {
            return <span>-</span>;
          }
          return (
            <div className="flex items-center gap-2 whitespace-nowrap">
              {record.paymentStatus === "Paid" ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                  Paid
                </span>
              ) : record.paymentStatus === "Partially Paid" ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">
                  Partial ({formatCurrency(record.paidAmount || 0)})
                </span>
              ) : /* Unpaid badge commented out as requested */
              /* <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                  Unpaid
                </span> */
              null}
              {record.paymentStatus !== "Paid" && canPayInvoice && (
                <Link
                  href={`/account/pay-invoice?recordId=${record.id}`}
                  className="relative inline-flex items-center justify-center px-3.5 py-1 rounded-full text-xs font-bold text-white bg-gradient-to-r from-[#F96176] to-[#e03b52] shadow-[0_0_10px_rgba(249,97,118,0.5)] hover:shadow-[0_0_16px_rgba(249,97,118,0.85)] hover:scale-105 active:scale-95 transition-all duration-200 font-sans tracking-wide"
                >
                  Pay
                </Link>
              )}
            </div>
          );
        },
      },
      {
        accessorFn: (row) => {
          if (isDryVanVehicle(row.vehicleDetails)) return 0;
          return row.vehicleDetails?.vehicleType === "Trailer"
            ? Number(row.hours) || 0
            : Number(row.miles) || 0;
        },
        id: "milesHours",
        header: "Miles/Hours",
        size: 95,
        Cell: ({ row }) => {
          const record = row.original;
          if (isDryVanVehicle(record.vehicleDetails)) {
            return null;
          }
          if (record.vehicleDetails?.vehicleType === "Trailer") {
            return (
              <span>
                {record.hours && Number(record.hours) !== 0
                  ? `${record.hours}`
                  : "-"}
              </span>
            );
          }
          return (
            <span>
              {record.miles && Number(record.miles) !== 0
                ? `${record.miles}`
                : "-"}
            </span>
          );
        },
      },
      {
        accessorFn: (row) =>
          row.services && row.services.length > 0
            ? [...row.services]
                .filter((s) => s && (s.serviceName || (s as any).sName))
                .sort((a, b) =>
                  (a.serviceName || (a as any).sName || "").localeCompare(
                    b.serviceName || (b as any).sName || ""
                  )
                )
                .map((service) => formatServiceForTable(service))
                .join(", ")
            : "",
        id: "services",
        header: "Services",
        size: 200,
        Cell: ({ row }) => {
          const record = row.original;
          if (!record.services || record.services.length === 0)
            return <span>-</span>;
          const serviceText = [...record.services]
            .filter((s) => s && (s.serviceName || (s as any).sName))
            .sort((a, b) =>
              (a.serviceName || (a as any).sName || "").localeCompare(
                b.serviceName || (b as any).sName || ""
              )
            )
            .map((service) => formatServiceForTable(service))
            .join(", ");
          return <span>{serviceText || "-"}</span>;
        },
      },
      {
        accessorKey: "description",
        header: "Description",
        size: 160,
        Cell: ({ cell }) => {
          const desc = cell.getValue<string>();
          if (!desc || desc.trim() === "") return <span>-</span>;
          const trimmed = desc.trim();
          const words = trimmed.split(/\s+/);
          const displayText =
            words.length > 10 ? words.slice(0, 10).join(" ") + "..." : trimmed;
          return (
            <span
              title={trimmed}
              className="text-gray-700 block truncate max-w-[160px] text-xs"
            >
              {displayText}
            </span>
          );
        },
      },
      {
        accessorKey: "workshopName",
        header: "Workshop Name",
        size: 130,
        Cell: ({ cell }) => {
          const shop = cell.getValue<string>();
          return <span>{shop && shop.trim() !== "" ? shop : "-"}</span>;
        },
      },
      {
        id: "actions",
        header: "Action",
        size: 260,
        enableSorting: false,
        enableColumnFilter: false,
        Cell: ({ row }) => {
          const record = row.original;
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              {canEditRecords && (
                <button
                  onClick={() => handleEditRecord(record)}
                  className="bg-[#58BB87] text-white px-2.5 py-1 text-xs rounded flex items-center gap-1 hover:bg-[#48a374] transition cursor-pointer"
                >
                  Edit
                </button>
              )}

              {canAddRecords && (
                <button
                  onClick={() => handleDuplicateRecord(record)}
                  className="bg-[#8B5CF6] text-white px-2.5 py-1 text-xs rounded flex items-center gap-1 hover:bg-[#7C3AED] transition shadow-xs cursor-pointer"
                  title="Duplicate record to create a new one"
                >
                  <FaCopy className="text-[11px]" /> Duplicate
                </button>
              )}

              <Link
                href={`/records/${record.id}`}
                passHref
                onClick={() => {
                  if (typeof window !== "undefined") {
                    sessionStorage.setItem("lastViewedRecordId", record.id);
                    sessionStorage.setItem("recordsReturningFromView", "1");
                    sessionStorage.setItem(
                      "recordsSearchState_v1",
                      JSON.stringify(searchStateRef.current)
                    );
                  }
                }}
              >
                <button className="bg-[#F96176] text-white px-2.5 py-1 text-xs rounded flex items-center gap-1 hover:bg-[#e14a60] transition cursor-pointer">
                  View
                </button>
              </Link>

              {/* <button
                onClick={() => downloadSingleRecord(record)}
                className="bg-[#10B981] text-white px-2.5 py-1 text-xs rounded flex items-center gap-1 hover:bg-[#059669] transition cursor-pointer"
                title="Download Excel"
              >
                <FaDownload className="text-[11px]" /> Download
              </button> */}
            </div>
          );
        },
      },
    ],
    [
      canAddRecords,
      canEditRecords,
      canPayInvoice,
      handleDuplicateRecord,
      handleEditRecord,
      downloadSingleRecord,
      openPermissionModal,
    ]
  );

  const table = useMaterialReactTable({
    columns,
    data: filteredRecords,
    enableColumnActions: false,
    enableColumnFilters: false,
    enablePagination: true,
    enableSorting: true,
    enableBottomToolbar: true,
    enableTopToolbar: false,
    enableDensityToggle: false,
    enableFullScreenToggle: false,
    enableHiding: false,
    initialState: {
      density: "comfortable",
      pagination: { pageSize: 25, pageIndex: 0 },
      sorting: [{ id: "date", desc: true }],
    },
    muiTablePaperProps: {
      elevation: 0,
      sx: {
        borderRadius: "12px",
        border: "1px solid #E5E7EB",
        overflow: "hidden",
        backgroundColor: "#FFFFFF",
        boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.05)",
        width: "100%",
      },
    },
    muiTableContainerProps: {
      sx: {
        maxHeight: "none",
        backgroundColor: "#FFFFFF",
        overflowX: "auto",
        maxWidth: "100%",
      },
    },
    muiTableHeadCellProps: {
      sx: {
        backgroundColor: "#FFFFFF",
        color: "#111827",
        fontWeight: 600,
        fontSize: "0.8125rem",
        borderBottom: "2px solid #E5E7EB",
        py: 1,
        px: 1.25,
        "& .MuiTableSortLabel-root": {
          color: "#4B5563",
          "&:hover": {
            color: "#111827",
          },
          "&.Mui-active": {
            color: "#F96176",
            "& .MuiTableSortLabel-icon": {
              color: "#F96176 !important",
            },
          },
        },
      },
    },
    muiTableBodyCellProps: {
      sx: {
        backgroundColor: "#FFFFFF",
        color: "#374151",
        fontSize: "0.8125rem",
        borderBottom: "1px solid #F3F4F6",
        py: 0.85,
        px: 1.25,
      },
    },
    muiTableBodyRowProps: ({ row }: { row: MRT_Row<ServiceRecord> }) => ({
      id: `record-row-${row.original.id}`,
      sx: {
        backgroundColor:
          highlightedRecordId === row.original.id
            ? "rgba(254, 240, 138, 0.55) !important"
            : "#FFFFFF",
        transition: "background-color 0.4s ease",
        "&:hover": {
          backgroundColor:
            highlightedRecordId === row.original.id
              ? "rgba(254, 240, 138, 0.7) !important"
              : "#F9FAFB !important",
        },
        ...(highlightedRecordId === row.original.id && {
          boxShadow: "0 0 0 2px #f59e0b inset",
        }),
      },
    }),
    renderEmptyRowsFallback: () => (
      <div className="flex flex-col items-center justify-center text-gray-500 py-12">
        <p className="text-base font-semibold text-gray-700 mb-1">
          No records found matching current filters
        </p>
        <p className="text-sm text-gray-400 mb-4">
          Try adjusting or resetting your short filters
        </p>
        {isQuickFilterActive && (
          <button
            onClick={clearQuickFilters}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#F96176] hover:bg-[#e14a60] rounded-lg transition shadow-xs"
          >
            Clear all short filters
          </button>
        )}
      </div>
    ),
  });

  if (!user) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <h1 className="text-xl font-semibold text-gray-700">
          Please Login to access the page..
        </h1>
      </div>
    );
  }

  return canViewRecords ? (
    <div className="flex flex-col justify-center items-center p-3 sm:p-4 md:p-6 bg-gray-100 gap-4 sm:gap-6 w-full max-w-full overflow-hidden">
      {/* Unified Toolbar: Vehicle Scope Selector + Action Buttons in One Line */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full bg-white p-3 sm:p-3.5 rounded-2xl shadow-xs border border-gray-200">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Vehicle Scope Toggle: My Vehicles vs Carrier Vehicles */}
          <VehicleScopeSelector
            value={vehicleScope}
            onChange={(newScope) => {
              setVehicleScope(newScope);
              setSelectedVehicle("");
              setSelectedVehicleData(null);
              setFilterVehicle("");
            }}
            carrierCount={carrierVehicles.length}
            size="sm"
          />

          <div className="h-6 w-px bg-gray-200 hidden sm:block mx-1" />

          {/** Add Record */}
          {canAddRecords && (
            <button
              onClick={handleOpenAddRecord}
              className="bg-[#F96176] text-white px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#e14a60] transition shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
            >
              <IoMdAdd className="text-base" /> Add Record
            </button>
          )}

          {/** Add mile */}
          {(canAddRecords || canEditRecords) && (
            <button
              onClick={() => {
                if (!(canAddRecords || canEditRecords)) {
                  toast.error("You don't have permission to add miles/hours.");
                  return;
                }
                setTodayMiles("");
                setShowLowerMileageConfirm(false);
                setLowerMileageInfo(null);
                if (quickVehicleFilter !== "all") {
                  const matched = selectableVehicles.find(
                    (v) =>
                      v.id === quickVehicleFilter ||
                      (v.vehicleNumber || "").toLowerCase().trim() ===
                        quickVehicleFilter.toLowerCase().trim()
                  );
                  if (matched) {
                    handleVehicleSelect(matched.id);
                  }
                }
                setShowAddMiles(true);
              }}
              className="bg-[#8B5CF6] text-white px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#7C3AED] transition shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
            >
              <IoMdAdd className="text-base" /> Update Miles/Hours
            </button>
          )}

          {/** Search Functionality */}
          <button
            onClick={() => handleSearchFilterOpen()}
            className="bg-[#58BB87] text-white px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#48a374] transition shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
          >
            Advanced Search <BiFilter className="text-base" />
          </button>

          {/** Print pdf - temporarily commented out
          <button
            onClick={handlePrint}
            className="bg-[#F96176] text-white px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#e14a60] transition shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
          >
            <FaPrint className="text-xs" /> Print
          </button>
          */}

          {/** Import Record Excel */}
          {canAddRecords && (
            <Link href="/import-record" passHref>
              <button className="bg-[#10B981] text-white px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#059669] transition shadow-xs cursor-pointer active:scale-95 whitespace-nowrap">
                <FaFileImport className="text-xs" /> Import Excel
              </button>
            </Link>
          )}

          {/** Download All Records */}
          <button
            onClick={downloadAllRecords}
            className="bg-[#10B981] text-white px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#059669] transition shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
          >
            <FaDownload className="text-xs" /> Download All
          </button>

          {/** Export Data (Vehicle-Wise & Service-Wise) */}
          <button
            onClick={() => setShowExportModal(true)}
            className="bg-[#F96176] text-white px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#e14a60] transition shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
          >
            <FaFileExport className="text-xs" /> Export Data
          </button>
        </div>

        {vehicleScope === "carrier" && (
          <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 rounded-full flex items-center gap-2 shadow-xs shrink-0 self-start sm:self-auto">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Carrier Records ({carrierRecords.length})
          </div>
        )}
      </div>

      {userRole === "SubOwner" && (
        <div className="mb-4 p-3 bg-gray-50 border border-gray-200 rounded-lg w-full">
          <p className="text-gray-700 text-sm">
            Viewing records as Co-Owner (Owner&apos;s data)
          </p>
        </div>
      )}

      {/* Summary Box */}
      {(isOwnerAccount || canViewRecords || canViewOtherExpenses) && (
        <div className="w-full bg-white p-3 sm:p-3.5 rounded-xl shadow-xs border border-gray-200 mb-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-2.5">
            <h2 className="text-sm sm:text-base font-bold text-gray-800">
              Invoice Summary
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 w-full md:w-auto">
              <button
                onClick={() => setShowVehicleFilter(!showVehicleFilter)}
                className="bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium px-2.5 py-1 rounded-lg border border-gray-200 transition"
              >
                {selectedVehicleTypeFilter === "all"
                  ? "All Vehicles"
                  : selectedVehicleTypeFilter === "truck"
                  ? "Trucks"
                  : "Trailers"}
              </button>

              <div className="flex-1 sm:flex-none">
                <DatePicker
                  selected={summaryStartDate}
                  onChange={(date) => setSummaryStartDate(date)}
                  selectsStart
                  startDate={summaryStartDate}
                  endDate={summaryEndDate}
                  placeholderText="Start Date"
                  className="w-full sm:w-28 md:w-32 px-2 py-1 text-xs border border-gray-300 rounded-lg bg-gray-50 focus:bg-white focus:ring-2 focus:ring-[#F96176] focus:outline-none"
                  popperPlacement="bottom-start"
                  popperClassName="!z-[9999]"
                />
              </div>

              <div className="flex-1 sm:flex-none">
                <DatePicker
                  selected={summaryEndDate}
                  onChange={(date) => setSummaryEndDate(date)}
                  selectsEnd
                  startDate={summaryStartDate}
                  endDate={summaryEndDate}
                  minDate={summaryStartDate ?? undefined}
                  placeholderText="End Date"
                  className="w-full sm:w-28 md:w-32 px-2 py-1 text-xs border border-gray-300 rounded-lg bg-gray-50 focus:bg-white focus:ring-2 focus:ring-[#F96176] focus:outline-none"
                  popperPlacement="bottom-start"
                  popperClassName="!z-[9999]"
                />
              </div>

              <button
                onClick={() => {
                  setSummaryStartDate(null);
                  setSummaryEndDate(null);
                  setSelectedVehicleTypeFilter("all");
                  setSelectedVehiclesForFilter(new Set());
                }}
                className="bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs font-medium px-2.5 py-1 rounded-lg border border-gray-200 transition"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Vehicle Filter Dropdown */}
          {showVehicleFilter && (
            <div className="mb-3 p-2.5 sm:p-3 border border-gray-200 rounded-xl bg-gray-50/70">
              <div className="flex flex-wrap gap-2 mb-2.5">
                <button
                  onClick={() => setSelectedVehicleTypeFilter("all")}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition ${
                    selectedVehicleTypeFilter === "all"
                      ? "bg-[#F96176] text-white shadow-xs"
                      : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setSelectedVehicleTypeFilter("truck")}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition ${
                    selectedVehicleTypeFilter === "truck"
                      ? "bg-[#F96176] text-white shadow-xs"
                      : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  Trucks
                </button>
                <button
                  onClick={() => setSelectedVehicleTypeFilter("trailer")}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition ${
                    selectedVehicleTypeFilter === "trailer"
                      ? "bg-[#F96176] text-white shadow-xs"
                      : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  Trailers
                </button>
              </div>

              {selectedVehicleTypeFilter !== "all" && (
                <div className="max-h-60 overflow-y-auto">
                  <p className="text-xs sm:text-sm font-semibold text-gray-700 mb-2">
                    Select specific vehicles:
                  </p>
                  {/* Fixed height scrollable container */}
                  <div className="max-h-[220px] overflow-y-auto border border-gray-200 bg-white rounded-lg p-2 space-y-1">
                    {displayVehicles
                      .filter((v) =>
                        selectedVehicleTypeFilter === "truck"
                          ? v.vehicleType === "Truck"
                          : v.vehicleType === "Trailer"
                      )
                      .map((vehicle) => (
                        <label
                          key={vehicle.id}
                          className="flex items-center gap-2 p-1 hover:bg-gray-50 rounded cursor-pointer text-xs sm:text-sm text-gray-800"
                        >
                          <Checkbox
                            size="small"
                            checked={selectedVehiclesForFilter.has(vehicle.id)}
                            onChange={() => {
                              const newSelected = new Set(
                                selectedVehiclesForFilter
                              );
                              if (newSelected.has(vehicle.id)) {
                                newSelected.delete(vehicle.id);
                              } else {
                                newSelected.add(vehicle.id);
                              }
                              setSelectedVehiclesForFilter(newSelected);
                            }}
                          />
                          <span className="font-medium">
                            {vehicle.vehicleNumber} ({vehicle.companyName})
                          </span>
                        </label>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
            <div className="bg-blue-50/70 border border-blue-100 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg flex flex-col justify-center">
              <h3 className="text-[11px] sm:text-xs font-medium text-blue-700 leading-tight">
                Total Invoice Amount
              </h3>
              <p className="text-base sm:text-lg font-bold text-gray-900 mt-0.5 tabular-nums truncate">
                {formatCurrency(totalInvoiceAmount)}
              </p>
            </div>

            <div className="bg-green-50/70 border border-green-100 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg flex flex-col justify-center">
              <h3 className="text-[11px] sm:text-xs font-medium text-green-700 leading-tight">
                Truck Services
              </h3>
              <p className="text-base sm:text-lg font-bold text-gray-900 mt-0.5 tabular-nums truncate">
                {formatCurrency(truckTotal)}
              </p>
            </div>

            <div className="bg-amber-50/70 border border-amber-100 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg flex flex-col justify-center">
              <h3 className="text-[11px] sm:text-xs font-medium text-amber-700 leading-tight">
                Trailer Services
              </h3>
              <p className="text-base sm:text-lg font-bold text-gray-900 mt-0.5 tabular-nums truncate">
                {formatCurrency(trailerTotal)}
              </p>
            </div>

            {canViewOtherExpenses && (
              <div className="bg-rose-50/70 border border-rose-100 px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-lg flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[11px] sm:text-xs font-medium text-rose-700 leading-tight">
                    Income/Expenses
                  </h3>
                  <p className="text-base sm:text-lg font-bold text-gray-900 mt-0.5 tabular-nums truncate">
                    {formatCurrency(otherExpensesNetBalance)}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {canAddOtherExpenses && (
                    <button
                      type="button"
                      onClick={() => setIsOtherExpenseModalOpen(true)}
                      className="px-2 py-1 bg-[#F96176] hover:bg-[#e04f63] text-white text-[11px] font-semibold rounded-md shadow-2xs transition flex items-center gap-0.5 cursor-pointer active:scale-95"
                      title="Add Income/Expense"
                    >
                      <IoMdAdd className="text-xs" /> Add
                    </button>
                  )}
                  <Link
                    href="/other-expenses"
                    className="px-2 py-1 bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 text-[11px] font-semibold rounded-md shadow-2xs transition flex items-center gap-1"
                    title="View Income/Expenses"
                  >
                    <FaEye className="text-[10px] text-gray-500" /> View
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tabs & Quick / Short Filter Bar */}
      <div className="w-full flex flex-col gap-3 mb-6 bg-white p-3.5 md:p-4 rounded-xl shadow-xs border border-gray-200">
        {/* Top Row: Tabs Switcher + Reset Button */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex p-1 bg-gray-100 rounded-lg w-full sm:w-auto shrink-0">
            <button
              onClick={() => setActiveTab("records")}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-all whitespace-nowrap ${
                activeTab === "records"
                  ? "bg-[#F96176] text-white shadow-xs"
                  : "text-gray-600 hover:text-gray-900 hover:bg-gray-200/60"
              }`}
            >
              <span>Records</span>
              <span
                className={`text-2xs sm:text-xs px-2 py-0.5 rounded-full font-bold ${
                  activeTab === "records"
                    ? "bg-white/25 text-white"
                    : "bg-gray-200 text-gray-700"
                }`}
              >
                {filteredRecords.length}
              </span>
            </button>
            <button
              onClick={() => setActiveTab("miles")}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-md transition-all whitespace-nowrap ${
                activeTab === "miles"
                  ? "bg-[#F96176] text-white shadow-xs"
                  : "text-gray-600 hover:text-gray-900 hover:bg-gray-200/60"
              }`}
            >
              <span>Miles / Hours</span>
              <span
                className={`text-2xs sm:text-xs px-2 py-0.5 rounded-full font-bold ${
                  activeTab === "miles"
                    ? "bg-white/25 text-white"
                    : "bg-gray-200 text-gray-700"
                }`}
              >
                {filteredVehicles.length}
              </span>
            </button>
          </div>

          {isQuickFilterActive && (
            <button
              onClick={clearQuickFilters}
              className="px-3.5 py-1.5 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition shadow-2xs cursor-pointer whitespace-nowrap"
              title="Reset all short filters"
            >
              Clear Filters
            </button>
          )}
        </div>

        {/* Filter Rows: 4 filters per row on Records (4 + 4), clean grid on Miles/Hours */}
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            activeTab === "records" ? "lg:grid-cols-4" : "lg:grid-cols-3"
          } gap-2.5 w-full`}
        >
          {/* 1. Quick Search */}
          <div className="relative w-full min-w-0">
            <input
              type="text"
              value={quickSearchText}
              onChange={(e: any) => setQuickSearchText(e.target.value)}
              placeholder="Quick search..."
              className="w-full px-3 py-2 text-xs sm:text-sm bg-gray-50 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F96176] focus:bg-white text-gray-800 transition"
            />
            {quickSearchText && (
              <button
                onClick={() => setQuickSearchText("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs w-4 h-4 flex items-center justify-center rounded-full hover:bg-gray-200"
              >
                ×
              </button>
            )}
          </div>

          {/* 2. Company Filter Dropdown */}
          <select
            value={quickCompanyFilter}
            onChange={(e: any) =>
              handleQuickCompanyFilterChange(e.target.value)
            }
            className={`w-full min-w-0 truncate px-3 py-2 text-xs sm:text-sm border rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-[#F96176] transition cursor-pointer ${
              quickCompanyFilter !== "all"
                ? "bg-rose-50 border-[#F96176] text-[#F96176]"
                : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
            }`}
          >
            <option value="all">All Companies</option>
            {availableCompanies.map((compName) => (
              <option key={compName} value={compName}>
                🏢 {compName}
              </option>
            ))}
          </select>

          {/* 3. Vehicle Make Filter Dropdown */}
          <select
            value={quickVehicleMakeFilter}
            onChange={(e: any) =>
              handleQuickVehicleMakeFilterChange(e.target.value)
            }
            className={`w-full min-w-0 truncate px-3 py-2 text-xs sm:text-sm border rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-[#F96176] transition cursor-pointer ${
              quickVehicleMakeFilter !== "all"
                ? "bg-rose-50 border-[#F96176] text-[#F96176]"
                : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
            }`}
          >
            <option value="all">All Vehicle Makes</option>
            {availableVehicleMakes.map((make) => (
              <option key={make} value={make}>
                {make}
              </option>
            ))}
          </select>

          {/* 4. Vehicle Filter Dropdown */}
          <select
            value={quickVehicleFilter}
            onChange={(e: any) => setQuickVehicleFilter(e.target.value)}
            className={`w-full min-w-0 truncate px-3 py-2 text-xs sm:text-sm border rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-[#F96176] transition cursor-pointer ${
              quickVehicleFilter !== "all"
                ? "bg-rose-50 border-[#F96176] text-[#F96176]"
                : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
            }`}
          >
            <option value="all">All Vehicles</option>
            {availableVehiclesForQuickFilter.map((v) => (
              <option key={v.id} value={v.vehicleNumber}>
                🚗 {v.vehicleNumber}
              </option>
            ))}
          </select>

          {/* 5. Vehicle Type Filter Dropdown (Truck or Trailer) */}
          <select
            value={quickTypeFilter}
            onChange={(e: any) =>
              handleQuickTypeFilterChange(
                e.target.value as "all" | "truck" | "trailer"
              )
            }
            className={`w-full min-w-0 truncate px-3 py-2 text-xs sm:text-sm border rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-[#F96176] transition cursor-pointer ${
              quickTypeFilter !== "all"
                ? "bg-rose-50 border-[#F96176] text-[#F96176]"
                : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
            }`}
          >
            <option value="all">Vehicle Type: All</option>
            <option value="truck">🚛 Truck</option>
            <option value="trailer">🚚 Trailer</option>
          </select>

          {/* 6. Payment Status Dropdown Filter */}
          {activeTab === "records" && (
            <select
              value={quickPaymentFilter}
              onChange={(e: any) =>
                setQuickPaymentFilter(
                  e.target.value as "all" | "paid" | "unpaid" | "partial"
                )
              }
              className={`w-full min-w-0 truncate px-3 py-2 text-xs sm:text-sm border rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-[#F96176] transition cursor-pointer ${
                quickPaymentFilter !== "all"
                  ? "bg-rose-50 border-[#F96176] text-[#F96176]"
                  : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
              }`}
            >
              <option value="all">Payment: All</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partially Paid</option>
            </select>
          )}

          {/* 7. Workshop Dropdown Filter */}
          {activeTab === "records" && (
            <select
              value={quickWorkshopFilter}
              onChange={(e: any) => setQuickWorkshopFilter(e.target.value)}
              className={`w-full min-w-0 truncate px-3 py-2 text-xs sm:text-sm border rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-[#F96176] transition cursor-pointer ${
                quickWorkshopFilter !== "all"
                  ? "bg-rose-50 border-[#F96176] text-[#F96176]"
                  : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
              }`}
            >
              <option value="all">All Workshops</option>
              {dynamicWorkshopList.map((ws) => (
                <option key={ws} value={ws}>
                  {ws}
                </option>
              ))}
            </select>
          )}

          {/* 8. Sort By Dropdown (Records Tab & Miles/Hours Tab) */}
          {activeTab === "records" ? (
            <select
              value={quickSortOption}
              onChange={(e: any) =>
                setQuickSortOption(
                  e.target.value as
                    | "date_desc"
                    | "date_asc"
                    | "amount_desc"
                    | "amount_asc"
                    | "unit_desc"
                    | "vehicle_asc"
                    | "vehicle_desc"
                )
              }
              className={`w-full min-w-0 truncate px-3 py-2 text-xs sm:text-sm border rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-[#F96176] transition cursor-pointer ${
                quickSortOption !== "date_desc"
                  ? "bg-rose-50 border-[#F96176] text-[#F96176]"
                  : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
              }`}
            >
              <option value="date_desc">Date: Newest</option>
              <option value="date_asc">Date: Oldest</option>
              <option value="amount_desc">Amount: High to Low</option>
              <option value="amount_asc">Amount: Low to High</option>
              <option value="unit_desc">Miles/Hours: Highest</option>
              <option value="vehicle_asc">Vehicle: A-Z / 0-9</option>
              <option value="vehicle_desc">Vehicle: 9-0 / Z-A</option>
            </select>
          ) : (
            <select
              value={milesSortOption}
              onChange={(e: any) =>
                setMilesSortOption(e.target.value as MilesSortOption)
              }
              className={`w-full min-w-0 truncate px-3 py-2 text-xs sm:text-sm border rounded-lg font-medium focus:outline-none focus:ring-2 focus:ring-[#F96176] transition cursor-pointer ${
                milesSortOption !== "date_desc"
                  ? "bg-rose-50 border-[#F96176] text-[#F96176]"
                  : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
              }`}
            >
              <option value="date_desc">Date: Newest</option>
              <option value="date_asc">Date: Oldest</option>
              <option value="vehicle_asc">Vehicle: A-Z / 0-9</option>
              <option value="vehicle_desc">Vehicle: Z-A / 9-0</option>
              <option value="company_asc">Company: A-Z</option>
              <option value="company_desc">Company: Z-A</option>
              <option value="unit_desc">Miles/Hours: Highest</option>
              <option value="unit_asc">Miles/Hours: Lowest</option>
            </select>
          )}
        </div>
      </div>

      {/* Search & Filter Dialog */}
      <Dialog
        fullWidth
        maxWidth="sm"
        open={showSearchFilter}
        onClose={handleSearchFilterClose}
      >
        <DialogTitle>
          <div className="flex justify-between items-center">
            <span>Advanced Search</span>
            <IconButton onClick={handleSearchFilterClose}>
              <CiTurnL1 />
            </IconButton>
          </div>
        </DialogTitle>

        <DialogContent>
          <div className="grid gap-4 mt-4">
            <FormControl fullWidth>
              <InputLabel>Search Type</InputLabel>
              <Select
                value={searchType}
                onChange={(e: any) =>
                  setSearchType(
                    e.target.value as
                      | "vehicle"
                      | "service"
                      | "other_service"
                      | "date"
                      | "invoice"
                      | "description"
                      | "all"
                  )
                }
                label="Search Type"
              >
                <MenuItem value="all">Search All</MenuItem>
                <MenuItem value="vehicle">Search by Vehicle</MenuItem>
                <MenuItem value="service">Search by Service</MenuItem>
                <MenuItem value="other_service">
                  Search by Other Service
                </MenuItem>
                <MenuItem value="date">Search by Date</MenuItem>
                <MenuItem value="invoice">Search by Invoice</MenuItem>
                <MenuItem value="description">Search by Description</MenuItem>
              </Select>
            </FormControl>

            {(searchType === "vehicle" || searchType === "all") &&
              (() => {
                const SearchAutocomplete: any = Autocomplete;
                return (
                  <SearchAutocomplete
                    sx={{ width: "100%" }}
                    options={displayVehicles}
                    value={
                      displayVehicles.find(
                        (v) => v.vehicleNumber === filterVehicle
                      ) || null
                    }
                    onChange={(_event: any, newValue: VehicleTypes | null) =>
                      setFilterVehicle(newValue ? newValue.vehicleNumber : "")
                    }
                    getOptionLabel={(vehicle: VehicleTypes) =>
                      `${vehicle.vehicleNumber} (${vehicle.companyName})`
                    }
                    isOptionEqualToValue={(
                      option: VehicleTypes,
                      value: VehicleTypes
                    ) => option.id === value.id}
                    renderInput={(params: any) => (
                      <TextField
                        {...params}
                        fullWidth
                        label="Search by Vehicle"
                        placeholder="Type vehicle number or make..."
                      />
                    )}
                  />
                );
              })()}

            {(searchType === "service" || searchType === "all") &&
              (() => {
                const SearchAutocomplete: any = Autocomplete;
                return (
                  <SearchAutocomplete
                    sx={{ width: "100%" }}
                    options={services}
                    value={
                      services.find((s) => s.sName === filterService) || null
                    }
                    onChange={(_event: any, newValue: ServiceData | null) =>
                      setFilterService(newValue ? newValue.sName : "")
                    }
                    getOptionLabel={(service: ServiceData) =>
                      service.sName || ""
                    }
                    isOptionEqualToValue={(
                      option: ServiceData,
                      value: ServiceData
                    ) => option.sId === value.sId}
                    renderInput={(params: any) => (
                      <TextField
                        {...params}
                        fullWidth
                        label="Search by Service"
                        placeholder="Type service name..."
                      />
                    )}
                  />
                );
              })()}

            {(searchType === "other_service" || searchType === "all") && (
              <TextField
                fullWidth
                label="Other Service (Custom Service)"
                value={filterOtherService}
                onChange={(e: any) => setFilterOtherService(e.target.value)}
                placeholder="Search by other / custom service name..."
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <BiSearch />
                    </InputAdornment>
                  ),
                }}
              />
            )}

            {(searchType === "date" || searchType === "all") && (
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col">
                  <label className="mb-2">Start Date</label>
                  <DatePicker
                    selected={startDate}
                    onChange={(date) => setStartDate(date)}
                    dateFormat="yyyy-MM-dd"
                    className="w-full p-2 border rounded"
                    popperPlacement="bottom-start"
                    popperClassName="!z-[9999]"
                  />
                </div>
                <div className="flex flex-col">
                  <label className="mb-2">End Date</label>
                  <DatePicker
                    selected={endDate}
                    onChange={(date) => setEndDate(date)}
                    dateFormat="yyyy-MM-dd"
                    className="w-full p-2 border rounded"
                    popperPlacement="bottom-start"
                    popperClassName="!z-[9999]"
                  />
                </div>
              </div>
            )}

            {(searchType === "invoice" || searchType === "all") && (
              <TextField
                fullWidth
                label="Invoice Number"
                value={filterInvoice}
                onChange={(e: any) => setFilterInvoice(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <BiSearch />
                    </InputAdornment>
                  ),
                }}
              />
            )}

            {(searchType === "description" || searchType === "all") && (
              <TextField
                fullWidth
                label="Description"
                value={filterDescription}
                onChange={(e: any) => setFilterDescription(e.target.value)}
                placeholder="Search by record description..."
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <BiSearch />
                    </InputAdornment>
                  ),
                }}
              />
            )}
          </div>
        </DialogContent>

        <DialogActions>
          <Button
            onClick={() => {
              setFilterVehicle("");
              setFilterService("");
              setFilterOtherService("");
              setFilterInvoice("");
              setFilterDescription("");
              setStartDate(null);
              setEndDate(null);
              setSearchType("all");
            }}
          >
            Reset
          </Button>
          <Button onClick={handleSearchFilterClose}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Update Miles / Hours Popup (matching mobile rabbit_service_d_app modal) */}
      <Dialog
        open={showAddMiles}
        onClose={() => {
          setShowAddMiles(false);
          setShowLowerMileageConfirm(false);
          setLowerMileageInfo(null);
        }}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: "24px",
            maxWidth: "420px",
            width: "100%",
            p: 0,
            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.18)",
          },
        }}
      >
        <div className="relative bg-white p-6 sm:p-7 space-y-5">
          {/* Close Button */}
          <button
            type="button"
            onClick={() => {
              setShowAddMiles(false);
              setShowLowerMileageConfirm(false);
              setLowerMileageInfo(null);
            }}
            aria-label="Close"
            className="absolute right-4 top-4 p-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="text-center pt-1">
            <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight">
              Update Miles / Hours
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              Keep your maintenance reminders accurate.
            </p>
          </div>

          {carrierVehicles.length > 0 && (
            <div className="flex justify-center">
              <VehicleScopeSelector
                value={vehicleScope}
                onChange={(s) => {
                  setVehicleScope(s);
                  setSelectedVehicle("");
                  setSelectedVehicleData(null);
                  setSelectedVehicleType("");
                  setTodayMiles("");
                }}
                size="sm"
                carrierCount={carrierVehicles.length}
              />
            </div>
          )}

          {/* Vehicle Select */}
          <div>
            <label className="block text-sm font-bold text-gray-900 mb-1.5">
              Vehicle
            </label>
            <FormControl fullWidth size="small">
              <Select
                displayEmpty
                value={selectedVehicle}
                onChange={(e: any) => handleVehicleSelect(e.target.value)}
                sx={{
                  borderRadius: "12px",
                  minHeight: "48px",
                  backgroundColor: "#fff",
                  fontWeight: 600,
                  fontSize: "0.925rem",
                }}
                renderValue={(val: unknown) => {
                  const id = String(val || "");
                  if (!id) {
                    return (
                      <span className="text-gray-400 font-normal">
                        Select Vehicle
                      </span>
                    );
                  }
                  const v = selectableVehicles.find((item) => item.id === id);
                  if (!v) return "Select Vehicle";
                  return `${v.vehicleNumber} (${v.companyName})`;
                }}
              >
                <MenuItem value="" disabled>
                  Select Vehicle
                </MenuItem>
                {[...selectableVehicles]
                  .filter((vehicle) => !isDryVanVehicle(vehicle))
                  .sort((a, b) =>
                    alphanumericSort(a.vehicleNumber, b.vehicleNumber)
                  )
                  .map((vehicle) => {
                    const isAssigned = !!vehicle.isAssignedToOther;
                    const borrower =
                      vehicle.sharedWith?.borrowerCompanyName ||
                      vehicle.sharedWith?.borrowerName ||
                      "Other";
                    return (
                      <MenuItem key={vehicle.id} value={vehicle.id}>
                        {vehicle.vehicleNumber} ({vehicle.companyName})
                        {isAssigned ? ` [Lent to ${borrower}]` : ""}
                      </MenuItem>
                    );
                  })}
              </Select>
            </FormControl>
          </div>

          {/* Last Recorded Pill + Current Reading Input */}
          {selectedVehicle && selectedVehicleType && (
            <>
              {isDryVanVehicle(selectedVehicleData) ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-center text-xs font-medium text-amber-800">
                  Dry Van trailers do not require miles or hours readings. Please select another vehicle.
                </div>
              ) : (() => {
                const isTruck =
                  selectedVehicleType.toLowerCase() === "truck" ||
                  selectedVehicleType.toLowerCase().includes("truck");
                const unit = isTruck ? "mi" : "hrs";
                const adjoining = getVehicleAdjoining(selectedVehicleData);
                const prevVal = getVehiclePreviousReading(
                  selectedVehicleData,
                  selectedVehicleType,
                  adjoining
                );
                const lastDate = getVehicleLastReadingDate(
                  selectedVehicleData,
                  adjoining
                );
                const enteredVal = Number(todayMiles);
                const isLowerReading =
                  todayMiles.trim() !== "" &&
                  !isNaN(enteredVal) &&
                  prevVal > 0 &&
                  enteredVal < prevVal;

                return (
                  <div className="space-y-4">
                    {/* Mint Green Last Recorded Pill */}
                    <div className="rounded-xl bg-[#E7F6EC] border border-[#C6ECD5] px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-2 text-[#166534] font-bold text-sm">
                        <Gauge className="w-5 h-5 text-[#22A45D] flex-shrink-0" />
                        <span>
                          Last recorded:{" "}
                          {prevVal > 0
                            ? `${prevVal.toLocaleString()} ${unit}`
                            : `0 ${unit}`}
                        </span>
                      </div>
                      {lastDate && (
                        <div className="text-[11px] font-medium text-[#15803D]/80 mt-0.5">
                          {isTruck
                            ? `Last Mileage on ${lastDate}`
                            : `Last Hours on ${lastDate}`}
                        </div>
                      )}
                    </div>

                    {/* Odometer / Hours Input */}
                    <div>
                      <label className="block text-sm font-bold text-gray-900 mb-1.5">
                        {isTruck
                          ? "Current Odometer (mi)"
                          : "Current Hours (hrs)"}
                      </label>
                      <input
                        type="number"
                        value={todayMiles}
                        onChange={(e) => setTodayMiles(e.target.value)}
                        placeholder="Enter current reading"
                        className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#2FB45A] focus:border-[#2FB45A] transition"
                      />
                      <p className="text-xs text-gray-500 mt-1.5">
                        Enter the total reading, not today&apos;s usage.
                      </p>
                    </div>

                    {/* Live Lower-Reading Warning */}
                    {isLowerReading && (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 font-medium">
                        Warning: Entered reading ({enteredVal.toLocaleString()}{" "}
                        {unit}) is lower than the previous reading (
                        {prevVal.toLocaleString()} {unit}). You will be asked to
                        confirm this correction before saving.
                      </div>
                    )}
                  </div>
                );
              })()}
            </>
          )}

          {/* Save Reading CTA */}
          <div className="pt-1 space-y-3">
            <button
              type="button"
              onClick={() => handleAddMiles(false)}
              disabled={
                isMilesSaving ||
                !selectedVehicle ||
                !todayMiles.trim() ||
                isDryVanVehicle(selectedVehicleData)
              }
              className="w-full py-3.5 rounded-xl bg-[#2FB45A] hover:bg-[#279b4d] disabled:bg-emerald-300 disabled:cursor-not-allowed text-white font-bold text-base shadow-sm transition cursor-pointer flex items-center justify-center gap-2"
            >
              {isMilesSaving ? (
                <>
                  <CircularProgress size={18} color="inherit" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save Reading</span>
              )}
            </button>

            <div className="text-center space-y-1">
              <button
                type="button"
                onClick={() => {
                  setShowAddMiles(false);
                  setShowLowerMileageConfirm(false);
                  setLowerMileageInfo(null);
                }}
                className="text-sm font-semibold text-gray-500 hover:text-gray-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <p className="text-xs text-gray-500">
                You can update miles / hours anytime.
              </p>
            </div>
          </div>
        </div>
      </Dialog>

      {/* Lower Mileage / Hours Confirmation Dialog */}
      <Dialog
        open={showLowerMileageConfirm}
        onClose={() => {
          setShowLowerMileageConfirm(false);
          setLowerMileageInfo(null);
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle className="bg-amber-500 text-white font-semibold">
          Confirm Lower Reading
        </DialogTitle>
        <DialogContent className="pt-4">
          <div className="space-y-3 pt-2 text-sm text-gray-700">
            <p>
              The reading you entered for{" "}
              <span className="font-semibold text-gray-900">
                {lowerMileageInfo?.vehicleNumber || "this vehicle"}
              </span>{" "}
              is lower than the previous recorded reading.
            </p>
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-600">Previous Reading:</span>
                <span className="font-bold text-gray-900">
                  {lowerMileageInfo?.currentReading.toLocaleString()}{" "}
                  {lowerMileageInfo?.unit}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Entered Reading:</span>
                <span className="font-bold text-amber-800">
                  {lowerMileageInfo?.enteredValue.toLocaleString()}{" "}
                  {lowerMileageInfo?.unit}
                </span>
              </div>
            </div>
            <p className="text-xs text-gray-500">
              Please double-check for typos, or confirm if this is an intentional
              odometer/hour-meter correction.
            </p>
          </div>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setShowLowerMileageConfirm(false);
              setLowerMileageInfo(null);
            }}
            className="text-gray-600"
          >
            Edit Reading
          </Button>
          <Button
            onClick={() => handleAddMiles(true)}
            variant="contained"
            color="warning"
            disabled={isMilesSaving}
          >
            Confirm Correction
          </Button>
        </DialogActions>
      </Dialog>

      {/* Add Record Dialog */}
      <Dialog
        open={showAddRecords}
        // onClose={() => setShowAddRecords(false)}
        onClose={() => {
          resetForm();
        }}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle className="bg-[#F96176] text-white">
          {/* Add Service Record */}
          {isEditing ? "Edit Service Record" : "Add Service Record"}
        </DialogTitle>
        <DialogContent>
          {aiExtractedPreview && (
            <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] uppercase">
                    AI Preview
                  </span>
                  <span>
                    Auto-filled from {aiExtractedPreview.fileName} — please verify fields before saving
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAiExtractedPreview((prev) =>
                      prev
                        ? { ...prev, showSourceDoc: !prev.showSourceDoc }
                        : null
                    )
                  }
                  className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                >
                  {aiExtractedPreview.showSourceDoc
                    ? "Hide Document Preview"
                    : "Show Document Preview"}
                </button>
              </div>

              {aiExtractedPreview.warnings.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-0.5">
                  {aiExtractedPreview.warnings.map((w, idx) => (
                    <div key={idx}>• {w}</div>
                  ))}
                </div>
              )}

              {aiExtractedPreview.showSourceDoc && (
                <div className="rounded-lg overflow-hidden border border-emerald-200 bg-white">
                  {aiExtractedPreview.fileType === "pdf" ? (
                    <iframe
                      src={aiExtractedPreview.previewUrl}
                      title="AI Extracted PDF Preview"
                      className="w-full h-64 border-0"
                    />
                  ) : (
                    <img
                      src={aiExtractedPreview.previewUrl}
                      alt="AI Extracted Invoice Preview"
                      className="max-h-64 w-auto mx-auto object-contain"
                    />
                  )}
                </div>
              )}
            </div>
          )}
          <Card className="mt-4 shadow-lg rounded-lg">
            <CardContent>
              <div className="mb-4 flex justify-center">
                <VehicleScopeSelector
                  value={vehicleScope}
                  onChange={(s) => {
                    setVehicleScope(s);
                    setSelectedVehicle("");
                    setSelectedVehicleData(null);
                  }}
                  size="sm"
                  carrierCount={carrierVehicles.length}
                />
              </div>
              <div className="mb-4">
                <FormControl fullWidth variant="outlined">
                  <InputLabel id="select-vehicle-label">
                    Select Vehicle
                  </InputLabel>
                  <Box sx={{ display: "flex", alignItems: "center" }}>
                    <Select
                      labelId="select-vehicle-label"
                      value={selectedVehicle}
                      onChange={(e: any) => {
                        handleAddRecordVehicleSelect(e.target.value);
                      }}
                      className="rounded-lg"
                      sx={{ minHeight: "56px", flex: 1, marginRight: "8px" }}
                      label="Select Vehicle"
                    >
                      {/* Sort vehicles alphabetically and numerically before mapping */}
                      {selectableVehicles
                        .slice()
                        .sort((a, b) =>
                          alphanumericSort(a.vehicleNumber, b.vehicleNumber)
                        )
                        .map((vehicle) => {
                          const isAssigned = !!vehicle.isAssignedToOther;
                          const borrower =
                            vehicle.sharedWith?.borrowerCompanyName ||
                            vehicle.sharedWith?.borrowerName ||
                            "Other";
                          return (
                            <MenuItem
                              key={vehicle.id}
                              value={vehicle.id}
                            >
                              {vehicle.vehicleNumber} ({vehicle.companyName})
                              {isAssigned ? ` [Lent to ${borrower}]` : ""}
                            </MenuItem>
                          );
                        })}
                    </Select>

                    {/* Circular + Add Button */}
                    <button
                      className="btn bg-[#F96176] text-white text-2xl text-center rounded-md hover:bg-[#eb929e] tooltip mt-1"
                      title="Add Vehicle"
                      onClick={(e: any) => {
                        e.preventDefault();
                        setShowPopup(true);
                      }}
                    >
                      +
                    </button>

                    {/* Popup Dialog for Add/Import Vehicle */}
                    <Dialog
                      open={showPopup}
                      onClose={() => setShowPopup(false)}
                      maxWidth="xs"
                      PaperProps={{
                        sx: {
                          borderRadius: 3,
                          p: 2,
                          backgroundColor: "#fefefe",
                          boxShadow: 24,
                        },
                      }}
                    >
                      <DialogTitle
                        sx={{
                          textAlign: "center",
                          fontWeight: "bold",
                          fontSize: 20,
                          mb: 1,
                        }}
                      >
                        Select Option
                      </DialogTitle>

                      <DialogContent
                        sx={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                        }}
                      >
                        <Box
                          onClick={() =>
                            handleRedirect({ path: "/add-vehicle" })
                          }
                          sx={{
                            backgroundColor: "#F96176",
                            color: "#fff",
                            borderRadius: 2,
                            textAlign: "center",
                            py: 1.5,
                            cursor: "pointer",
                            fontWeight: "bold",
                            fontSize: "16px",
                            transition: "all 0.3s",
                            "&:hover": {
                              backgroundColor: "#e14a60",
                            },
                          }}
                        >
                          Add Vehicle
                        </Box>

                        <Box
                          onClick={() =>
                            handleRedirect({ path: "/import-vehicle" })
                          }
                          sx={{
                            backgroundColor: "#58BB87",
                            color: "#fff",
                            borderRadius: 2,
                            textAlign: "center",
                            py: 1.5,
                            cursor: "pointer",
                            fontWeight: "bold",
                            fontSize: "16px",
                            transition: "all 0.3s",
                            "&:hover": {
                              backgroundColor: "#4aa975",
                            },
                          }}
                        >
                          Import Vehicle
                        </Box>
                      </DialogContent>
                    </Dialog>
                  </Box>
                </FormControl>
              </div>
              {/** Select packages */}

              {selectedVehicleData?.vehicleType == "Truck" && (
                <div className="mb-4">
                  <FormControl fullWidth variant="outlined">
                    <InputLabel id="select-packages-label">
                      Select Packages
                    </InputLabel>
                    <Select
                      labelId="select-packages-label"
                      multiple
                      value={Array.from(selectedPackages)}
                      onChange={(e: any) => {
                        const newPackages = e.target.value as string[];
                        handlePackageSelect(newPackages);
                      }}
                      renderValue={(selected: any) => selected.join(", ")}
                      label="Select Packages"
                      sx={{ minHeight: "56px" }}
                    >
                      {servicePackages
                        .filter((pkg) =>
                          pkg.type.some(
                            (t) =>
                              t.toLowerCase() ===
                              selectedVehicleData?.vehicleType?.toLowerCase()
                          )
                        )
                        .map((pkg) => (
                          <MenuItem key={pkg.name} value={pkg.name}>
                            <Checkbox
                              checked={selectedPackages.has(pkg.name)}
                            />
                            {pkg.name}
                          </MenuItem>
                        ))}
                    </Select>
                  </FormControl>
                </div>
              )}
              <div className="mb-4">
                <TextField
                  fullWidth
                  label="Search Services"
                  value={serviceSearchText}
                  onChange={(e: any) => setServiceSearchText(e.target.value)}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <CiSearch />
                      </InputAdornment>
                    ),
                  }}
                  className="rounded-lg"
                />
              </div>
              {/** Select Services */}
              <div className="grid grid-cols-4 gap-3 mb-4">
                {availableServicesForAddRecord.map((service) => (
                  <div key={service.sId} className="w-full">
                      <Chip
                        label={service.sName}
                        onClick={(e: any) => {
                          e.preventDefault();
                          handleServiceSelect(service.sId);
                        }}
                        sx={{
                          backgroundColor: selectedServices.has(service.sId)
                            ? "#F96176"
                            : "default",
                          color: selectedServices.has(service.sId)
                            ? "white"
                            : "inherit",
                          "&:hover": {
                            backgroundColor: selectedServices.has(service.sId)
                              ? "#F96176"
                              : "#FFCDD2",
                          },
                          border: validationErrors[service.sId]
                            ? "2px solid red"
                            : "none",
                        }}
                        variant={
                          selectedServices.has(service.sId)
                            ? "filled"
                            : "outlined"
                        }
                        className="w-full transition duration-300 hover:shadow-lg"
                      />

                      {/* Show validation error if exists */}
                      {validationErrors[service.sId] && (
                        <div className="text-red-500 text-xs mt-1 ml-2">
                          {validationErrors[service.sId]}
                        </div>
                      )}

                      <Collapse
                        in={
                          selectedServices.has(service.sId) &&
                          service.subServices &&
                          service.subServices.length > 0
                        }
                        timeout="auto"
                        unmountOnExit
                      >
                        {service.subServices && (
                          <div className="ml-1 mt-2 w-3/4">
                            {service.subServices.map((subService) =>
                              subService.sName.map((name, idx) => {
                                const isSelected =
                                  selectedSubServices[service.sId]?.includes(
                                    name
                                  );
                                return (
                                  <div
                                    key={`${service.sId}-${name}-${idx}`}
                                    className={`flex items-center rounded-full px-1 py-1 m-1 transition duration-300 
                ${
                  isSelected
                    ? "bg-[#58BB87] text-gray-800"
                    : "bg-gray-200 text-gray-800"
                }`}
                                    onClick={(e: any) => {
                                      e.stopPropagation();
                                      handleSubserviceToggle(service.sId, name);
                                    }}
                                  >
                                    <span className="flex items-center text-sm ml-1 space-x-1">
                                      <span>{name}</span>
                                      {isSelected && (
                                        <span className="text-[#F96176] bg-white rounded-full px-2">
                                          ✓
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </Collapse>
                    </div>
                  ))}

                {/* Other Service Option */}
                <div className="w-full">
                  <Chip
                    label="Other Service"
                    onClick={(e: any) => {
                      e.preventDefault();
                      setIsOtherServiceSelected(!isOtherServiceSelected);
                    }}
                    sx={{
                      backgroundColor: isOtherServiceSelected
                        ? "#F96176"
                        : "default",
                      color: isOtherServiceSelected ? "white" : "inherit",
                      "&:hover": {
                        backgroundColor: isOtherServiceSelected
                          ? "#F96176"
                          : "#FFCDD2",
                      },
                      border: validationErrors.otherService
                        ? "2px solid red"
                        : "none",
                    }}
                    variant={isOtherServiceSelected ? "filled" : "outlined"}
                    className="w-full transition duration-300 hover:shadow-lg font-medium"
                  />

                  {validationErrors.otherService && (
                    <div className="text-red-500 text-xs mt-1 ml-2">
                      {validationErrors.otherService}
                    </div>
                  )}

                  {isOtherServiceSelected && (
                    <div className="mt-2 w-full">
                      <TextField
                        fullWidth
                        size="small"
                        label="Enter Custom Service Name *"
                        placeholder="e.g. Battery Replacement, AC Repair, Body Work"
                        value={otherServiceName}
                        onChange={(e: any) =>
                          setOtherServiceName(e.target.value)
                        }
                        className="bg-white rounded"
                      />
                    </div>
                  )}
                </div>
              </div>
              <div className="mb-4 flex flex-col gap-4">
                {selectedVehicleData?.vehicleType === "Truck" && (
                  <div>
                    <TextField
                      fullWidth
                      label="Miles"
                      type="number"
                      value={miles}
                      onChange={(e: any) => setMiles(e.target.value)}
                      className="rounded-lg"
                    />
                    {(() => {
                      const adjoining = getVehicleAdjoining(selectedVehicleData);
                      const lastDate = getVehicleLastReadingDate(
                        selectedVehicleData,
                        adjoining
                      );
                      const prevMilesVal = getVehiclePreviousReading(
                        selectedVehicleData,
                        "Truck",
                        adjoining
                      );
                      if (prevMilesVal <= 0 && !lastDate) return null;
                      return (
                        <div className="flex items-center justify-between gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5 mt-1.5">
                          <div className="flex items-center gap-1.5">
                            <FaHistory className="text-emerald-600 flex-shrink-0" />
                            <span>
                              {lastDate ? `Last Mileage on ${lastDate}` : "Last recorded mileage"}
                            </span>
                          </div>
                          {prevMilesVal > 0 && (
                            <span className="font-semibold text-emerald-800">
                              Previous: {prevMilesVal.toLocaleString()} mi
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {selectedVehicleData?.vehicleType === "Trailer" && (
                  <>
                    {isDryVanVehicle(selectedVehicleData) ? (
                      <div></div>
                    ) : (
                      <div>
                        <TextField
                          fullWidth
                          label="Hours"
                          type="number"
                          value={hours}
                          onChange={(e: any) => setHours(e.target.value)}
                          className="rounded-lg"
                        />
                        {(() => {
                          const adjoining = getVehicleAdjoining(selectedVehicleData);
                          const lastDate = getVehicleLastReadingDate(
                            selectedVehicleData,
                            adjoining
                          );
                          const prevHoursVal = getVehiclePreviousReading(
                            selectedVehicleData,
                            "Trailer",
                            adjoining
                          );
                          if (prevHoursVal <= 0 && !lastDate) return null;
                          return (
                            <div className="flex items-center justify-between gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5 mt-1.5">
                              <div className="flex items-center gap-1.5">
                                <FaHistory className="text-emerald-600 flex-shrink-0" />
                                <span>
                                  {lastDate ? `Last Hours on ${lastDate}` : "Last recorded hours"}
                                </span>
                              </div>
                              {prevHoursVal > 0 && (
                                <span className="font-semibold text-emerald-800">
                                  Previous: {prevHoursVal.toLocaleString()} hrs
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </>
                )}

                <div className="mb-4 mt-4">
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Date <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <DatePicker
                      selected={parseCustomDate(date)}
                      onChange={(selectedDate: Date | null) => {
                        if (!selectedDate) {
                          setDate("");
                          return;
                        }
                        const today = new Date();
                        today.setHours(23, 59, 59, 999);
                        if (selectedDate > today) {
                          toast.error(
                            "Future dates cannot be selected. Please select today or a past date."
                          );
                          return;
                        }
                        const formatted = format(selectedDate, "MM-dd-yyyy");
                        setDate(formatted);
                        if (validationErrors.date) {
                          setValidationErrors((prev) => {
                            const copy = { ...prev };
                            delete copy.date;
                            return copy;
                          });
                        }
                      }}
                      onChangeRaw={(e: any) => {
                        const val = e?.target
                          ? (e.target as HTMLInputElement).value
                          : "";
                        if (val) {
                          const parsed = parseCustomDate(val);
                          if (parsed) {
                            const today = new Date();
                            today.setHours(23, 59, 59, 999);
                            if (parsed > today) {
                              toast.error(
                                "Future dates cannot be selected. Please select today or a past date."
                              );
                              return;
                            }
                          }
                          setDate(val);
                        }
                      }}
                      maxDate={new Date()}
                      dateFormat="MM-dd-yyyy"
                      placeholderText="MM-DD-YYYY (e.g. 04-12-2025)"
                      className={`w-full p-3 border rounded-lg text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#F96176] ${
                        validationErrors.date
                          ? "border-red-500"
                          : "border-gray-300"
                      }`}
                      wrapperClassName="w-full"
                      showMonthDropdown
                      showYearDropdown
                      dropdownMode="select"
                      popperPlacement="bottom-start"
                      popperClassName="!z-[9999]"
                    />
                  </div>
                  <p className="text-[11px] text-gray-500 mt-1">
                    Format: MM-DD-YYYY (You can type directly or pick from
                    calendar)
                  </p>
                  {validationErrors.date && (
                    <p className="text-xs text-red-500 mt-1">
                      {validationErrors.date}
                    </p>
                  )}
                </div>

                {(() => {
                  const AutocompleteAny: any = Autocomplete;
                  return (
                    <AutocompleteAny
                      freeSolo
                      options={workshopList}
                      value={workshopName}
                      onInputChange={(event: any, newInputValue: string) => {
                        setWorkshopName(newInputValue);
                      }}
                      onChange={(event: any, newValue: string | null) => {
                        setWorkshopName(newValue || "");
                      }}
                      renderInput={(params: any) => (
                        <TextField
                          {...params}
                          fullWidth
                          label="Workshop Name"
                          placeholder="Select existing workshop or type new workshop"
                          className="mb-4 rounded-lg"
                        />
                      )}
                    />
                  );
                })()}

                <TextField
                  fullWidth
                  label="Invoice Number (Optional)"
                  value={invoice}
                  onChange={(e: any) => {
                    // Limit to 10 characters
                    if (e.target.value.length <= 10) {
                      setInvoice(e.target.value);
                    }
                  }}
                  inputProps={{
                    maxLength: 10,
                  }}
                  className="mb-4 rounded-lg"
                />
                <TextField
                  fullWidth
                  label="Invoice Amount (Optional)"
                  value={invoiceAmount}
                  onChange={(e: any) => setInvoiceAmount(e.target.value)}
                  className="mb-4 rounded-lg"
                />
                <TextField
                  fullWidth
                  label="Description (Optional)"
                  multiline
                  rows={4}
                  value={description}
                  onChange={(e: any) => setDescription(e.target.value)}
                  className="rounded-lg"
                />

                <div className="mb-4 pt-2 border-t border-gray-100">
                  <div className="flex justify-between items-center mb-2 flex-wrap gap-2">
                    <div>
                      <label className="block text-sm font-bold text-gray-800">
                        Upload Service Documents / Invoices
                      </label>
                      <p className="text-xs text-gray-500">
                        Attach multiple invoices, parts receipts, work orders,
                        or inspection reports (Images &amp; PDFs supported).
                      </p>
                    </div>
                    {recordDocuments.length > 0 && (
                      <span className="text-xs font-semibold bg-rose-50 text-[#F96176] px-2.5 py-0.5 rounded-full border border-rose-200">
                        {recordDocuments.length} document
                        {recordDocuments.length > 1 ? "s" : ""} attached
                      </span>
                    )}
                  </div>

                  {/* File Selector */}
                  <div className="flex gap-3 mb-3 items-center">
                    <label className="cursor-pointer bg-gray-50 hover:bg-gray-100 border-2 border-dashed border-gray-300 hover:border-[#F96176] rounded-xl px-4 py-2.5 flex items-center gap-3 transition">
                      <input
                        type="file"
                        multiple
                        accept="image/*,application/pdf,.pdf"
                        onChange={handleRecordFilesChange}
                        className="hidden"
                      />
                      <span className="bg-[#F96176] text-white px-3 py-1 rounded-md text-xs font-semibold shadow-xs">
                        + Choose Files
                      </span>
                      <span className="text-xs text-gray-600 font-medium">
                        Select multiple images or PDF files
                      </span>
                    </label>
                  </div>

                  {/* Selected / Existing Documents List with Name Inputs */}
                  {recordDocuments.length > 0 && (
                    <div className="space-y-3 mt-3">
                      <p className="text-xs font-semibold text-gray-700">
                        Attached Documents — Enter custom name for each:
                      </p>
                      <div className="grid grid-cols-1 gap-3">
                        {recordDocuments.map((docItem) => {
                          const isPdf =
                            docItem.fileType === "pdf" ||
                            (docItem.file &&
                              (docItem.file.type
                                .toLowerCase()
                                .includes("pdf") ||
                                docItem.file.name
                                  .toLowerCase()
                                  .endsWith(".pdf"))) ||
                            (docItem.imageUrl &&
                              (docItem.imageUrl
                                .toLowerCase()
                                .includes(".pdf") ||
                                docItem.imageUrl
                                  .toLowerCase()
                                  .includes("application%2fpdf")));

                          const displayName =
                            docItem.file?.name ||
                            docItem.customText ||
                            "Attached Document";

                          return (
                            <div
                              key={docItem.id}
                              className="p-3 border border-gray-200 rounded-xl bg-gray-50/80 hover:bg-gray-50 transition flex items-start gap-3"
                            >
                              {/* Preview Thumbnail */}
                              <div className="shrink-0 w-14 h-14 rounded-lg overflow-hidden border bg-white flex items-center justify-center">
                                {isPdf ? (
                                  <FaFilePdf className="text-red-500 text-3xl" />
                                ) : docItem.previewUrl || docItem.imageUrl ? (
                                  <img
                                    src={docItem.previewUrl || docItem.imageUrl}
                                    alt="Preview"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <FaFileImage className="text-blue-500 text-2xl" />
                                )}
                              </div>

                              {/* Document Name and Quick Presets */}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <span
                                    className="text-xs font-semibold text-gray-800 truncate"
                                    title={displayName}
                                  >
                                    {displayName}
                                  </span>
                                  <span
                                    className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase shrink-0 ${
                                      isPdf
                                        ? "bg-red-100 text-red-700"
                                        : "bg-blue-100 text-blue-700"
                                    }`}
                                  >
                                    {isPdf ? "PDF" : "Image"}
                                    {docItem.isExisting ? " • Saved" : " • New"}
                                  </span>
                                </div>

                                <div>
                                  <input
                                    type="text"
                                    value={docItem.customText}
                                    onChange={(e) =>
                                      handleRecordDocTextChange(
                                        docItem.id,
                                        e.target.value
                                      )
                                    }
                                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-[#F96176] font-medium"
                                    placeholder="Enter document name (e.g. Invoice #1024, Parts Receipt)"
                                  />
                                </div>

                                {/* Quick Presets */}
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {[
                                    "Invoice",
                                    "Receipt",
                                    "Parts Breakdown",
                                    "Work Order",
                                    "Inspection Report",
                                    "Diagnostic Scan",
                                  ].map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() =>
                                        handleRecordDocTextChange(
                                          docItem.id,
                                          preset
                                        )
                                      }
                                      className="text-[10px] px-2 py-0.5 rounded bg-white hover:bg-[#F96176] hover:text-white text-gray-600 border border-gray-200 transition font-medium"
                                    >
                                      {preset}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Remove Button */}
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveRecordDoc(docItem.id)
                                }
                                className="text-red-500 hover:text-red-700 p-1.5 rounded-lg hover:bg-red-50 transition shrink-0"
                                title="Remove document"
                              >
                                <FaTrash size={13} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isUploading && (
                    <div className="mt-3">
                      <LinearProgress
                        variant="determinate"
                        value={uploadProgress}
                      />
                      <Typography
                        variant="caption"
                        display="block"
                        gutterBottom
                        className="mt-1"
                      >
                        Uploading documents: {Math.round(uploadProgress)}%
                      </Typography>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => resetForm()}
            disabled={isRecordSaving}
            className="text-gray-600 hover:text-gray-800 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </Button>
          <Button
            onClick={() => handleSaveRecords(false)}
            disabled={isRecordSaving}
            variant="contained"
            color="primary"
            className="bg-[#F96176] hover:bg-[#e05064] text-white transition duration-300 disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-gray-400"
          >
            {isEditing
              ? isRecordSaving
                ? "Updating..."
                : "Update Record"
              : isRecordSaving
              ? "Saving..."
              : "Save Record"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Duplicate Invoice Number Alert Dialog */}
      <Dialog
        open={showDuplicateInvoiceModal}
        onClose={() => setShowDuplicateInvoiceModal(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle className="flex items-center gap-2 text-amber-700 bg-amber-50 py-3 border-b border-amber-100">
          <FaExclamationTriangle className="text-xl text-amber-600" />
          <span className="font-bold text-base">
            Duplicate Invoice Number Found
          </span>
        </DialogTitle>
        <DialogContent className="pt-4 mt-2">
          <p className="text-sm text-gray-700 mb-3">
            A record with invoice number{" "}
            <span className="font-bold text-gray-900 bg-amber-100 px-2 py-0.5 rounded">
              &quot;{invoice.trim()}&quot;
            </span>{" "}
            already exists in your account:
          </p>
          {duplicateInvoiceRecord && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 mb-4 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-gray-600">Vehicle:</span>
                <span className="font-semibold text-gray-900">
                  {duplicateInvoiceRecord.vehicleDetails?.vehicleNumber || "—"}{" "}
                  ({duplicateInvoiceRecord.vehicleDetails?.companyName || "—"})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Date:</span>
                <span className="font-semibold text-gray-900">
                  {duplicateInvoiceRecord.date || "—"}
                </span>
              </div>
              {duplicateInvoiceRecord.workshopName && (
                <div className="flex justify-between">
                  <span className="text-gray-600">Workshop:</span>
                  <span className="font-semibold text-gray-900">
                    {duplicateInvoiceRecord.workshopName}
                  </span>
                </div>
              )}
              {duplicateInvoiceRecord.invoiceAmount && (
                <div className="flex justify-between">
                  <span className="text-gray-600">Invoice Amount:</span>
                  <span className="font-semibold text-gray-900">
                    ${duplicateInvoiceRecord.invoiceAmount}
                  </span>
                </div>
              )}
            </div>
          )}
          <p className="text-sm text-gray-800 font-medium">
            Do you want to proceed and save this record with the same invoice
            number?
          </p>
        </DialogContent>
        <DialogActions className="p-4 bg-gray-50 border-t border-gray-100">
          <Button
            onClick={() => setShowDuplicateInvoiceModal(false)}
            className="text-gray-600 hover:text-gray-800 cursor-pointer"
          >
            Cancel / Edit Invoice
          </Button>
          <Button
            onClick={() => {
              setShowDuplicateInvoiceModal(false);
              handleSaveRecords(true);
            }}
            variant="contained"
            className="bg-[#F96176] hover:bg-[#e05064] text-white font-semibold cursor-pointer shadow-sm"
          >
            Yes, Save Anyway
          </Button>
        </DialogActions>
      </Dialog>

      {/* Records Table */}

      {activeTab === "records" ? (
        records.length === 0 ? (
          <div className="flex justify-center items-center min-h-[60vh]">
            <h1 className="text-xl font-semibold text-gray-700">
              No records found.
            </h1>
          </div>
        ) : (
          <div
            ref={printRef}
            className="w-full bg-white rounded-xl shadow-xs border border-gray-200 overflow-hidden"
            style={{ maxHeight: "none" }}
          >
            <div className="w-full overflow-x-auto">
              <MaterialReactTable table={table} />
            </div>
          </div>
        )
      ) : (
        <MilesTab
          filteredVehicles={filteredVehicles}
          records={scopedRecords}
          sortOption={milesSortOption}
          onSortChange={setMilesSortOption}
        />
      )}

      {/* Export Data Dialog */}
      <ExportDataDialog
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        records={scopedRecords}
        vehicles={displayVehicles}
        services={services}
      />

      {/* Permission Restriction Dialog */}
      <Dialog
        open={permissionModal.open}
        onClose={closePermissionModal}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          style: {
            borderRadius: "16px",
            overflow: "hidden",
          },
        }}
      >
        <div className="bg-gradient-to-r from-red-500 to-rose-600 p-5 text-white flex items-center gap-3">
          <div className="p-2.5 bg-white/20 backdrop-blur-xs rounded-full flex items-center justify-center">
            <FaLock className="text-xl text-white" />
          </div>
          <div>
            <h3 className="text-lg font-bold tracking-tight">
              {permissionModal.title}
            </h3>
            <p className="text-xs text-red-100 font-medium">
              Action Restricted
            </p>
          </div>
        </div>
        <DialogContent className="pt-5 pb-4 px-6">
          <div className="flex flex-col gap-3">
            <div className="p-3.5 bg-red-50 border border-red-100 rounded-xl text-xs text-red-900 leading-relaxed font-medium">
              {permissionModal.message}
            </div>
            <p className="text-xs text-gray-500">
              Only authorized team members with edit privileges can modify or
              duplicate records. If you require access, please reach out to your
              account administrator.
            </p>
          </div>
        </DialogContent>
        <DialogActions className="px-6 py-3.5 bg-gray-50 border-t border-gray-100 flex justify-end">
          <Button
            onClick={closePermissionModal}
            variant="contained"
            className="bg-gray-800 hover:bg-gray-900 text-white font-semibold text-xs px-5 py-2 rounded-lg cursor-pointer shadow-sm capitalize"
          >
            I Understand
          </Button>
        </DialogActions>
      </Dialog>

      {/* Choose Manual vs AI Record Creation */}
      <AddRecordModeModal
        isOpen={showAddModeChooser}
        onClose={() => setShowAddModeChooser(false)}
        onSelectManual={handleOpenManualAddRecord}
        onSelectAi={() => {
          setShowAddModeChooser(false);
          setShowAiUploadModal(true);
        }}
      />

      {/* AI Photo / PDF Upload & Quick Review Modal */}
      <AiRecordUploadModal
        isOpen={showAiUploadModal}
        onClose={() => setShowAiUploadModal(false)}
        getIdToken={async () => (user ? await user.getIdToken() : null)}
        vehicles={selectableVehicles.map((v) => ({
          id: v.id,
          vehicleNumber: v.vehicleNumber || "",
          vehicleType: v.vehicleType || "",
          companyName: v.companyName || "",
          engineName: v.engineName || "",
          vin: (v as unknown as { vin?: string }).vin || "",
          currentMiles: v.currentMiles,
          hoursReading: v.hoursReading,
        }))}
        services={services.map((s) => ({
          sId: s.sId,
          sName: s.sName,
          vType: s.vType,
          subServices: extractSubServices(s.subServices),
        }))}
        workshops={workshopList}
        existingInvoices={records
          .map((r) => (r.invoice || "").trim())
          .filter(Boolean)}
        isSaving={isAiBulkSaving}
        saveProgressText={aiBulkSaveProgress}
        onConfirmSaveAll={handleBulkSaveAiRecords}
        onOpenInManualForm={handleOpenAiDraftInManualForm}
      />

      {/* Add Other Expense Modal */}
      <AddOtherExpenseModal
        isOpen={isOtherExpenseModalOpen}
        onClose={() => setIsOtherExpenseModalOpen(false)}
        effectiveUserId={expensesEffectiveUserId}
      />
    </div>
  ) : (
    <div>You don&apos;t have permission to see this page.</div>
  );
}
