"use client";

import React, { useCallback, useEffect, useState, useRef } from "react";
import {
  FaEdit,
  FaEllipsisV,
  FaPlus,
  FaTrash,
  FaMapMarkerAlt,
  FaTimes,
  FaFileUpload,
  FaFileDownload,
  FaFileExcel,
  FaCheckCircle,
  FaExclamationCircle,
} from "react-icons/fa";
import { read, utils } from "xlsx";
import {
  GoogleMap,
  Marker,
  Autocomplete,
  useJsApiLoader,
} from "@react-google-maps/api";
import { useAuth } from "@/contexts/AuthContexts";
import { db } from "@/lib/firebase";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import toast from "react-hot-toast";
import { GlobalToastError } from "@/utils/globalErrorToast";
import { logActivity } from "@/lib/auditLogger";
import {
  CrudPermissionFlags,
  hasAnyCrudPermission,
  resolveDispatchPermission,
} from "@/lib/teamRoles";

type TabId =
  | "shippers"
  | "carrier"
  | "bookingAuthority"
  | "bookingAgent"
  | "salesAgent"
  | "bookingOffice"
  | "customers";

type FieldType = "text" | "tel" | "time" | "email";

interface FormField {
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
}

interface SettingsEntity {
  id: string;
  name: string;
  email?: string;
  address: string;
  phone?: string;
  primaryContact?: string;
  cellPhone?: string;
  telephone?: string;
  zipCode?: string;
  pinCode?: string;
  startTime?: string;
  endTime?: string;
  yardLocation?: string;
  companyName?: string;
  mcNumber?: string;
  dotNumber?: string;
  currentUserId: string;
  effectiveUserId: string;
}

interface TabConfig {
  id: TabId;
  label: string;
  buttonText: string;
  collectionName: string;
}

const PAGE_SIZE = 5;

const GOOGLE_LIBRARIES: "places"[] = ["places"];

const tabs: TabConfig[] = [
  {
    id: "shippers",
    label: "Shipper/Consignee",
    buttonText: "Add Shipper/Consignee",
    collectionName: "settings_shippers",
  },
  {
    id: "carrier",
    label: "Carrier",
    buttonText: "Add Carrier",
    collectionName: "settings_carriers",
  },
  {
    id: "bookingAuthority",
    label: "Booking Authority",
    buttonText: "Add Company",
    collectionName: "settings_booking_authorities",
  },
  {
    id: "bookingAgent",
    label: "Booking Agent",
    buttonText: "Add Agent",
    collectionName: "settings_booking_agents",
  },
  {
    id: "salesAgent",
    label: "Sales Agent",
    buttonText: "Add Agent",
    collectionName: "settings_sales_agents",
  },
  {
    id: "bookingOffice",
    label: "Booking Office",
    buttonText: "Add Office",
    collectionName: "settings_booking_offices",
  },
  {
    id: "customers",
    label: "Customers",
    buttonText: "Add Customer",
    collectionName: "settings_customers",
  },
];

const isTabId = (value: string): value is TabId =>
  tabs.some((tab) => tab.id === value);

const getFormFields = (tabId: TabId): FormField[] => {
  const baseFields: FormField[] = [
    { name: "name", label: "Name", type: "text", required: true },
    { name: "address", label: "Address", type: "text", required: true },
    { name: "phone", label: "Phone", type: "tel", required: true },
    { name: "zipCode", label: "Zip Code", type: "text", required: true },
  ];

  switch (tabId) {
    case "shippers":
      return [
        { name: "name", label: "Name", type: "text", required: true },
        { name: "address", label: "Address", type: "text", required: true },
        { name: "email", label: "Email", type: "email", required: true },
        { name: "phone", label: "Phone", type: "tel", required: true },
        { name: "zipCode", label: "Zip Code", type: "text", required: true },
        {
          name: "startTime",
          label: "Start Time",
          type: "time",
          required: true,
        },
        { name: "endTime", label: "End Time", type: "time", required: true },
      ];
    case "carrier":
      return [
        { name: "name", label: "Carrier Name", type: "text", required: true },
        { name: "mcNumber", label: "MC Number", type: "text", required: false },
        {
          name: "dotNumber",
          label: "DOT Number",
          type: "text",
          required: false,
        },
        { name: "address", label: "Address", type: "text", required: true },
        {
          name: "primaryContact",
          label: "Primary Contact",
          type: "text",
          required: true,
        },
        { name: "email", label: "Email", type: "email", required: true },
        {
          name: "telephone",
          label: "Telephone",
          type: "tel",
          required: false,
        },
      ];
    case "bookingAuthority":
      return [
        {
          name: "companyName",
          label: "Company Name",
          type: "text",
          required: true,
        },
        { name: "address", label: "Address", type: "text", required: true },
        { name: "phone", label: "Phone", type: "tel", required: true },
        { name: "zipCode", label: "Zip Code", type: "text", required: true },
      ];
    case "customers":
      return [
        { name: "name", label: "Name", type: "text", required: true },
        { name: "email", label: "Email", type: "email", required: true },
        { name: "phone", label: "Phone", type: "tel", required: true },
        { name: "address", label: "Address", type: "text", required: true },
        { name: "zipCode", label: "Zip Code", type: "text", required: true },
      ];
    default:
      return baseFields;
  }
};

const getExtraColumns = (tabId: TabId) => {
  switch (tabId) {
    case "shippers":
      return [
        { key: "email", label: "Email" },
        { key: "zipCode", label: "Zip Code" },
        { key: "timings", label: "Working Hours" },
      ];
    case "carrier":
      return [
        { key: "mcNumber", label: "MC Number" },
        { key: "dotNumber", label: "DOT Number" },
        { key: "primaryContact", label: "Primary Contact" },
        { key: "email", label: "Email" },
        { key: "telephone", label: "Telephone" },
      ];
    case "customers":
      return [
        { key: "email", label: "Email" },
        { key: "zipCode", label: "Zip Code" },
      ];
    default:
      return [{ key: "zipCode", label: "Zip Code" }];
  }
};

const dispatchSampleFiles: Record<
  string,
  {
    single: string;
    bulk: string;
    singleLabel: string;
    //  bulkLabel: string
  }
> = {
  shippers: {
    single: "/sample_excels/dispatch/shipper_single_sample.xlsx",
    bulk: "/sample_excels/dispatch/shipper_bulk_sample.xlsx",
    // singleLabel: "Single Shipper Sample",
    singleLabel: "Shipper Sample",
    // bulkLabel: "Bulk Shippers Sample (6 Facilities)",
  },
  carrier: {
    single: "/sample_excels/dispatch/carrier_single_sample.xlsx",
    bulk: "/sample_excels/dispatch/carrier_bulk_sample.xlsx",
    singleLabel: "Carrier Sample",
    // singleLabel: "Single Carrier Sample",
    // bulkLabel: "Bulk Carriers Sample (6 Carriers)",
  },
  customers: {
    single: "/sample_excels/dispatch/customer_single_sample.xlsx",
    bulk: "/sample_excels/dispatch/customer_bulk_sample.xlsx",
    // singleLabel: "Single Customer Sample",
    singleLabel: "Customer Sample",
    // bulkLabel: "Bulk Customers Sample (6 Customers)",
  },
};

const formatExcelTime = (val: unknown): string => {
  if (!val && val !== 0) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "number") {
    // If it is an Excel fractional day time e.g. 0.3333333333333333 for 8 AM
    const totalMinutes = Math.round(val * 24 * 60);
    const hours24 = Math.floor(totalMinutes / 60) % 24;
    const mins = totalMinutes % 60;
    const period = hours24 >= 12 ? "PM" : "AM";
    const hours12 = hours24 % 12 || 12;
    return `${String(hours12).padStart(2, "0")}:${String(mins).padStart(
      2,
      "0"
    )} ${period}`;
  }
  return String(val).trim();
};

const normalizeExcelRow = (
  row: Record<string, unknown>,
  tabId: TabId
): Record<string, string> => {
  const result: Record<string, string> = {};

  const cleanMap: Record<string, unknown> = {};
  Object.entries(row).forEach(([k, v]) => {
    const cleanKey = k.toLowerCase().replace(/[^a-z0-9]/g, "");
    cleanMap[cleanKey] = v;
  });

  const getVal = (possibleKeys: string[]): string => {
    for (const key of possibleKeys) {
      const cleanKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (cleanMap[cleanKey] !== undefined && cleanMap[cleanKey] !== null) {
        return String(cleanMap[cleanKey]).trim();
      }
    }
    return "";
  };

  const getTimeVal = (possibleKeys: string[]): string => {
    for (const key of possibleKeys) {
      const cleanKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (cleanMap[cleanKey] !== undefined && cleanMap[cleanKey] !== null) {
        return formatExcelTime(cleanMap[cleanKey]);
      }
    }
    return "";
  };

  const cleanPhone = (val: string) =>
    val
      .replace(/^\+1\s*/, "")
      .replace(/^\+/, "")
      .trim();

  if (tabId === "shippers") {
    result.name = getVal([
      "name",
      "shipperName",
      "consigneeName",
      "facilityName",
      "companyName",
    ]);
    result.address = getVal(["address", "facilityAddress", "location"]);
    result.email = getVal(["email", "emailAddress", "contactEmail"]);
    result.phone = cleanPhone(
      getVal(["phone", "phoneNumber", "tel", "contact", "contactNumber"])
    );
    result.zipCode = getVal([
      "zipCode",
      "zip",
      "pinCode",
      "pincode",
      "postalCode",
      "postal",
    ]);
    result.startTime = getTimeVal([
      "startTime",
      "openingTime",
      "openTime",
      "start",
    ]);
    result.endTime = getTimeVal(["endTime", "closingTime", "closeTime", "end"]);
  } else if (tabId === "carrier") {
    const cleanNumberOnly = (val: string): string => {
      if (!val) return "";
      const digits = val
        .replace(/^(MC|DOT)[-\s:]*/i, "")
        .replace(/[^\d]/g, "")
        .trim();
      return digits || val.replace(/^(MC|DOT)[-\s:]*/i, "").trim();
    };

    result.name = getVal(["name", "carrierName", "companyName"]);
    result.mcNumber = cleanNumberOnly(
      getVal([
        "mcNumber",
        "mc",
        "mcNum",
        "motorCarrierNumber",
        "mc#",
        "mc_number",
        "mcNo",
      ])
    );
    result.dotNumber = cleanNumberOnly(
      getVal([
        "dotNumber",
        "dot",
        "dotNum",
        "usDot",
        "usdot",
        "dot#",
        "dot_number",
        "dotNo",
      ])
    );
    result.address = getVal([
      "address",
      "carrierAddress",
      "officeAddress",
      "location",
    ]);
    result.primaryContact = getVal([
      "primaryContact",
      "contactPerson",
      "contactName",
      "dispatcher",
    ]);
    result.email = getVal([
      "email",
      "emailAddress",
      "contactEmail",
      "dispatchEmail",
    ]);
    result.cellPhone = cleanPhone(
      getVal(["cellPhone", "cell", "mobile", "mobileNumber", "alternatePhone"])
    );
    result.telephone = cleanPhone(
      getVal([
        "telephone",
        "tel",
        "phone",
        "phoneNumber",
        "officePhone",
        "landline",
      ])
    );
    result.yardLocation = getVal(["yardLocation", "yard", "terminal"]);
  } else if (tabId === "customers") {
    result.name = getVal(["name", "customerName", "clientName", "companyName"]);
    result.email = getVal(["email", "emailAddress", "billingEmail"]);
    result.phone = cleanPhone(
      getVal(["phone", "phoneNumber", "tel", "contactNumber"])
    );
    result.address = getVal([
      "address",
      "billingAddress",
      "officeAddress",
      "location",
    ]);
    result.zipCode = getVal([
      "zipCode",
      "zip",
      "pinCode",
      "pincode",
      "postalCode",
      "postal",
    ]);
  }

  return result;
};

const validateImportRow = (
  row: Record<string, string>,
  tabId: TabId
): string[] => {
  const errors: string[] = [];
  const fields = getFormFields(tabId);
  fields.forEach((f) => {
    if (f.required && (!row[f.name] || row[f.name].trim() === "")) {
      errors.push(`${f.label} is required`);
    }
  });
  return errors;
};

// ─── Manual Time Input Component with AM/PM ───
interface TimePickerProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  required?: boolean;
}

const ManualTimePicker: React.FC<TimePickerProps> = ({
  value,
  onChange,
  label,
  required,
}) => {
  const parseTime = (val: string) => {
    if (!val) return { hour: "", minute: "", period: "AM" };

    const amPmMatch = val.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (amPmMatch) {
      return {
        hour: amPmMatch[1],
        minute: amPmMatch[2],
        period: amPmMatch[3].toUpperCase(),
      };
    }

    const match24 = val.match(/^(\d{1,2}):(\d{2})$/);
    if (match24) {
      let h = parseInt(match24[1], 10);
      const m = match24[2];
      const period = h >= 12 ? "PM" : "AM";
      if (h === 0) h = 12;
      else if (h > 12) h -= 12;
      return {
        hour: String(h),
        minute: m,
        period,
      };
    }

    return { hour: "", minute: "", period: "AM" };
  };

  const { hour, minute, period } = parseTime(value);
  const [localHour, setLocalHour] = useState(hour);
  const [localMinute, setLocalMinute] = useState(minute);
  const [localPeriod, setLocalPeriod] = useState(period);

  useEffect(() => {
    setLocalHour(hour);
    setLocalMinute(minute);
    setLocalPeriod(period);
  }, [value, hour, minute, period]);

  const handleHourChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "").slice(0, 2);

    if (raw === "") {
      setLocalHour("");
      return;
    }

    // Always allow typing up to 2 digits for smooth experience
    const num = parseInt(raw, 10);
    if (raw.length <= 2 && (raw.length === 1 || (num >= 1 && num <= 12))) {
      setLocalHour(raw);

      // Auto-format if complete valid time
      if (raw.length === 2 && localMinute && num >= 1 && num <= 12) {
        const hNum = parseInt(raw, 10);
        const mNum = parseInt(localMinute, 10);
        if (!isNaN(mNum) && mNum >= 0 && mNum <= 59) {
          onChange(
            `${String(hNum).padStart(2, "0")}:${String(mNum).padStart(
              2,
              "0"
            )} ${localPeriod}`
          );
        }
      }
    }
  };

  const handleMinuteChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "").slice(0, 2);

    if (raw === "") {
      setLocalMinute("");
      return;
    }

    const num = parseInt(raw, 10);
    if (raw.length <= 2 && (raw.length === 1 || (num >= 0 && num <= 59))) {
      setLocalMinute(raw);

      // Auto-format if complete valid time
      if (raw.length === 2 && localHour && num >= 0 && num <= 59) {
        const hNum = parseInt(localHour, 10);
        const mNum = parseInt(raw, 10);
        if (!isNaN(hNum) && hNum >= 1 && hNum <= 12) {
          onChange(
            `${String(hNum).padStart(2, "0")}:${String(mNum).padStart(
              2,
              "0"
            )} ${localPeriod}`
          );
        }
      }
    }
  };

  const togglePeriod = (p: string) => {
    setLocalPeriod(p);
    if (localHour && localMinute) {
      const hNum = parseInt(localHour, 10);
      const mNum = parseInt(localMinute, 10);
      if (
        !isNaN(hNum) &&
        hNum >= 1 &&
        hNum <= 12 &&
        !isNaN(mNum) &&
        mNum >= 0 &&
        mNum <= 59
      ) {
        onChange(
          `${String(hNum).padStart(2, "0")}:${String(mNum).padStart(
            2,
            "0"
          )} ${p}`
        );
      }
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-gray-700">
        {label}
        {required && <span className="text-red-500 ml-1">*</span>}
      </label>
      <div className="flex items-center gap-3">
        {/* Hour Input */}
        <div className="relative flex-1">
          <input
            type="text"
            inputMode="numeric"
            placeholder="HH"
            maxLength={2}
            value={localHour}
            onChange={handleHourChange}
            className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#F96176] focus:border-[#F96176] transition-colors shadow-sm bg-white text-center text-lg font-semibold text-gray-700 tracking-widest"
            required={required}
          />
          <span className="absolute -bottom-5 left-0 right-0 text-center text-[10px] text-gray-400">
            Hour (1-12)
          </span>
        </div>

        <span className="text-2xl font-bold text-gray-400 pb-4">:</span>

        {/* Minute Input */}
        <div className="relative flex-1">
          <input
            type="text"
            inputMode="numeric"
            placeholder="MM"
            maxLength={2}
            value={localMinute}
            onChange={handleMinuteChange}
            className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#F96176] focus:border-[#F96176] transition-colors shadow-sm bg-white text-center text-lg font-semibold text-gray-700 tracking-widest"
            required={required}
          />
          <span className="absolute -bottom-5 left-0 right-0 text-center text-[10px] text-gray-400">
            Minute (0-59)
          </span>
        </div>

        {/* AM/PM Toggle */}
        <div className="flex flex-col gap-1 pb-4">
          <button
            type="button"
            onClick={() => togglePeriod("AM")}
            className={`px-4 py-2 text-xs font-bold tracking-wider rounded-lg transition-all duration-200 ${
              localPeriod === "AM"
                ? "bg-[#F96176] text-white shadow-md scale-105"
                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
            }`}
          >
            AM
          </button>
          <button
            type="button"
            onClick={() => togglePeriod("PM")}
            className={`px-4 py-2 text-xs font-bold tracking-wider rounded-lg transition-all duration-200 ${
              localPeriod === "PM"
                ? "bg-[#F96176] text-white shadow-md scale-105"
                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
            }`}
          >
            PM
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Address Autocomplete Input Component ───
interface AddressAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onOpenMap?: () => void;
  showMapButton?: boolean;
  required?: boolean;
  label: string;
}

const AddressAutocompleteInput: React.FC<AddressAutocompleteProps> = ({
  value,
  onChange,
  onOpenMap,
  showMapButton = false,
  required,
  label,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  /*
  // Google Places Autocomplete disabled here (active only on Registration and Find Mechanic)
  const autocompleteInstanceRef =
    useRef<google.maps.places.Autocomplete | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (
      !inputRef.current ||
      !window.google?.maps?.places ||
      autocompleteInstanceRef.current
    )
      return;

    try {
      const autocomplete = new window.google.maps.places.Autocomplete(
        inputRef.current,
        {
          types: ["geocode", "establishment"],
          fields: ["formatted_address", "geometry", "name"],
        }
      );

      autocomplete.addListener("place_changed", () => {
        const place = autocomplete.getPlace();
        if (place.formatted_address) {
          onChangeRef.current(place.formatted_address);
        } else if (place.name) {
          onChangeRef.current(place.name);
        }
      });

      autocompleteInstanceRef.current = autocomplete;
    } catch (err) {
      console.warn("Google Places Autocomplete init failed:", err);
    }

    return () => {
      if (autocompleteInstanceRef.current) {
        google.maps.event.clearInstanceListeners(
          autocompleteInstanceRef.current
        );
        autocompleteInstanceRef.current = null;
      }
    };
  }, []);
  */

  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-gray-700">
        {label}
        {required && <span className="text-red-500 ml-1">*</span>}
      </label>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#F96176] focus:border-[#F96176] transition-colors shadow-sm"
          placeholder="Enter address manually..."
          required={required}
          autoComplete="off"
        />
        {showMapButton && onOpenMap && (
          <button
            type="button"
            onClick={onOpenMap}
            className="px-4 py-3 bg-[#F96176] text-white rounded-xl hover:bg-[#F96176]/90 transition-all flex items-center shadow-sm flex-shrink-0"
            title="Select on Map"
          >
            <FaMapMarkerAlt className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
};

export default function SettingPage() {
  const { user, isLoading } = useAuth() || { user: null, isLoading: false };
  const { isLoaded: isGoogleLoaded, loadError: googleLoadError } =
    useJsApiLoader({
      googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_API_KEY || "",
      libraries: GOOGLE_LIBRARIES,
    });
  const [activeTab, setActiveTab] = useState<TabId>("shippers");
  const [entities, setEntities] = useState<SettingsEntity[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SettingsEntity | null>(null);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [effectiveUserId, setEffectiveUserId] = useState("");
  const [userRole, setUserRole] = useState("");
  const [dispatchPermission, setDispatchPermission] =
    useState<CrudPermissionFlags>({
      view: false,
      edit: false,
      add: false,
    });
  const [isResolvingUser, setIsResolvingUser] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const lastAppliedQueryTabRef = useRef<string | null>(null);

  // Map related states
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [mapCenter, setMapCenter] = useState({ lat: 41.8781, lng: -87.6298 });
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);

  // Import related states
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreviewRows, setImportPreviewRows] = useState<
    Array<Record<string, string>>
  >([]);
  const [importRowErrors, setImportRowErrors] = useState<
    Record<number, string[]>
  >({});
  const [isImporting, setIsImporting] = useState(false);

  const currentTab = tabs.find((tab) => tab.id === activeTab) || tabs[0];
  const formFields = getFormFields(activeTab);
  const extraColumns = getExtraColumns(activeTab);

  const buildFormData = (item: SettingsEntity | null) =>
    formFields.reduce<Record<string, string>>((acc, field) => {
      if (!item) {
        acc[field.name] = "";
        return acc;
      }

      if (field.name === "companyName") {
        acc[field.name] = item.companyName || item.name || "";
        return acc;
      }

      if (field.name === "zipCode") {
        acc[field.name] = item.zipCode || item.pinCode || "";
        return acc;
      }

      const rawVal = (item[field.name as keyof SettingsEntity] as string) || "";
      if (["phone", "cellPhone", "telephone"].includes(field.name)) {
        acc[field.name] = rawVal
          .replace(/^\+1\s*/, "")
          .replace(/^\+/, "")
          .trim();
      } else {
        acc[field.name] = rawVal;
      }
      return acc;
    }, {});

  const resolveEffectiveUserId = async (userId: string) => {
    setIsResolvingUser(true);
    try {
      const userDoc = await getDoc(doc(db, "Users", userId));

      if (userDoc.exists()) {
        const userData = userDoc.data() as {
          role?: string;
          createdBy?: string;
          isOwner?: boolean;
          isDispatch?: boolean;
          dispatchPermission?: Partial<CrudPermissionFlags>;
        };

        const role = userData.role || "";
        setUserRole(role);
        setDispatchPermission(resolveDispatchPermission(userData));

        if (role !== "Owner" && userData.createdBy) {
          setEffectiveUserId(userData.createdBy);
        } else {
          setEffectiveUserId(userId);
        }
      } else {
        setDispatchPermission({ view: false, edit: false, add: false });
        setEffectiveUserId(userId);
      }
    } catch (error) {
      GlobalToastError(error);
      setDispatchPermission({ view: false, edit: false, add: false });
      setEffectiveUserId(userId);
    } finally {
      setIsResolvingUser(false);
    }
  };

  const hasDispatchSettingsAccess = hasAnyCrudPermission(dispatchPermission);

  const fetchEntities = useCallback(
    async (targetPage = 1) => {
      if (!effectiveUserId) {
        return;
      }

      setIsFetching(true);

      try {
        const currentCollectionRef = collection(db, currentTab.collectionName);
        const snapshot = await getDocs(
          query(
            currentCollectionRef,
            where("effectiveUserId", "==", effectiveUserId)
          )
        );

        const allEntities = snapshot.docs
          .map((entityDoc) => ({
            id: entityDoc.id,
            ...(entityDoc.data() as Omit<SettingsEntity, "id">),
          }))
          .sort((a, b) => {
            const aSeconds =
              (a as SettingsEntity & { updatedAt?: { seconds?: number } })
                .updatedAt?.seconds || 0;
            const bSeconds =
              (b as SettingsEntity & { updatedAt?: { seconds?: number } })
                .updatedAt?.seconds || 0;

            return bSeconds - aSeconds;
          });

        const startIndex = (targetPage - 1) * PAGE_SIZE;
        const pageDocs = allEntities.slice(startIndex, startIndex + PAGE_SIZE);

        setEntities(pageDocs);
        setHasNextPage(startIndex + PAGE_SIZE < allEntities.length);
        setCurrentPage(targetPage);
      } catch (error) {
        GlobalToastError(error);
        setEntities([]);
        setHasNextPage(false);
      } finally {
        setIsFetching(false);
      }
    },
    [currentTab.collectionName, effectiveUserId]
  );

  const goToPage = async (targetPage: number) => {
    if (targetPage < 1) {
      return;
    }

    await fetchEntities(targetPage);
  };

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const requestedTab = new URLSearchParams(window.location.search).get("tab");
    if (!requestedTab || !isTabId(requestedTab)) {
      return;
    }

    // Apply deep-link tab only when query param changes,
    // so manual tab switching in UI is not overridden.
    if (lastAppliedQueryTabRef.current !== requestedTab) {
      lastAppliedQueryTabRef.current = requestedTab;
      setActiveTab(requestedTab);
    }
  }, []);

  useEffect(() => {
    if (!user?.uid) {
      setEffectiveUserId("");
      setIsResolvingUser(false);
      return;
    }

    resolveEffectiveUserId(user.uid);
  }, [user?.uid]);

  useEffect(() => {
    setEntities([]);
    setCurrentPage(1);
    setHasNextPage(false);
    setIsModalOpen(false);
    setEditingItem(null);
    setFormData({});
  }, [activeTab]);

  useEffect(() => {
    if (effectiveUserId && hasDispatchSettingsAccess) {
      fetchEntities(1);
    } else if (!hasDispatchSettingsAccess) {
      setEntities([]);
    }
  }, [effectiveUserId, activeTab, fetchEntities, hasDispatchSettingsAccess]);

  const openModal = (item: SettingsEntity | null = null) => {
    if (item && !dispatchPermission.edit) {
      toast.error("You do not have Dispatch Edit permission.");
      return;
    }
    if (!item && !dispatchPermission.add) {
      toast.error("You do not have Dispatch Add permission.");
      return;
    }
    setEditingItem(item);
    setFormData(buildFormData(item));
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingItem(null);
    setFormData({});
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const openMapModal = () => {
    setIsMapModalOpen(true);
  };

  const closeMapModal = () => {
    setIsMapModalOpen(false);
  };

  const onPlaceChanged = () => {
    if (autocompleteRef.current) {
      const place = autocompleteRef.current.getPlace();
      if (place.geometry?.location) {
        setMapCenter({
          lat: place.geometry.location.lat(),
          lng: place.geometry.location.lng(),
        });
      }
      if (place.formatted_address) {
        setFormData((prev) => ({
          ...prev,
          address: place.formatted_address!,
        }));
        toast.success("Address selected!");
        closeMapModal();
      }
    }
  };

  const onMapClick = (e: google.maps.MapMouseEvent) => {
    if (e.latLng) {
      setMapCenter({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      const geocoder = new google.maps.Geocoder();
      geocoder.geocode({ location: e.latLng }, (results, status) => {
        if (status === "OK" && results && results[0]) {
          setFormData((prev) => ({
            ...prev,
            address: results[0].formatted_address!,
          }));
          toast.success("Address selected!");
          closeMapModal();
        }
      });
    }
  };

  const openImportModal = () => {
    if (!dispatchPermission.add) {
      toast.error("You do not have Dispatch Add permission to import records.");
      return;
    }
    setIsImportModalOpen(true);
    setImportFile(null);
    setImportPreviewRows([]);
    setImportRowErrors({});
  };

  const closeImportModal = () => {
    setIsImportModalOpen(false);
    setImportFile(null);
    setImportPreviewRows([]);
    setImportRowErrors({});
  };

  const handleImportFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportFile(file);
    try {
      const data = await file.arrayBuffer();
      const workbook = read(data, { cellDates: false });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const rawRows = utils.sheet_to_json<Record<string, unknown>>(worksheet);

      if (rawRows.length === 0) {
        toast.error("The uploaded Excel file contains no data rows.");
        setImportPreviewRows([]);
        setImportRowErrors({});
        return;
      }

      const normalizedRows: Record<string, string>[] = [];
      const errorsMap: Record<number, string[]> = {};

      rawRows.forEach((rawRow, idx) => {
        const normalized = normalizeExcelRow(rawRow, activeTab);
        normalizedRows.push(normalized);
        const rowErrors = validateImportRow(normalized, activeTab);
        if (rowErrors.length > 0) {
          errorsMap[idx] = rowErrors;
        }
      });

      setImportPreviewRows(normalizedRows);
      setImportRowErrors(errorsMap);
      toast.success(`Loaded ${normalizedRows.length} rows from Excel!`);
    } catch (err) {
      console.error("Excel parse error:", err);
      toast.error(
        "Failed to parse Excel file. Please ensure it is a valid .xlsx or .xls file."
      );
    }
  };

  const handleBatchImportSubmit = async () => {
    if (!user?.uid || !effectiveUserId) {
      toast.error("Please log in to import data.");
      return;
    }

    if (!dispatchPermission.add) {
      toast.error("Permission denied: Dispatch Add permission is required.");
      return;
    }

    try {
      const uSnap = await getDoc(doc(db, "Users", user.uid));
      if (!uSnap.exists() || !resolveDispatchPermission(uSnap.data()).add) {
        toast.error("Permission denied: Dispatch Add permission is required.");
        return;
      }
    } catch {
      toast.error("Failed to verify permissions.");
      return;
    }

    if (importPreviewRows.length === 0) {
      toast.error("No records to import.");
      return;
    }

    const validRows = importPreviewRows.filter(
      (_, idx) => !importRowErrors[idx] || importRowErrors[idx].length === 0
    );

    if (validRows.length === 0) {
      toast.error(
        "No valid records found to import. Please fix the errors in your Excel file."
      );
      return;
    }

    setIsImporting(true);
    try {
      const targetCollectionRef = collection(db, currentTab.collectionName);
      const BATCH_SIZE = 400;
      let savedCount = 0;

      for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
        const chunk = validRows.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);

        chunk.forEach((row) => {
          const newDocRef = doc(targetCollectionRef);
          batch.set(newDocRef, {
            ...row,
            currentUserId: user.uid,
            effectiveUserId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });

        await batch.commit();
        savedCount += chunk.length;
      }

      toast.success(
        `Successfully imported ${savedCount} ${currentTab.label} records!`
      );
      closeImportModal();
      await fetchEntities(1);
    } catch (error) {
      GlobalToastError(error);
    } finally {
      setIsImporting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user?.uid || !effectiveUserId) {
      toast.error("Please login to manage settings.");
      return;
    }

    const requiresEdit = Boolean(editingItem);
    if (requiresEdit ? !dispatchPermission.edit : !dispatchPermission.add) {
      toast.error(
        `Permission denied: Dispatch ${requiresEdit ? "Edit" : "Add"} permission is required.`
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const uSnap = await getDoc(doc(db, "Users", user.uid));
      const freshPerm = resolveDispatchPermission(
        uSnap.exists() ? uSnap.data() : null
      );
      if (requiresEdit ? !freshPerm.edit : !freshPerm.add) {
        toast.error(
          `Permission denied: Dispatch ${requiresEdit ? "Edit" : "Add"} permission is required.`
        );
        setIsSubmitting(false);
        return;
      }
      const currentCollectionRef = collection(db, currentTab.collectionName);
      const trimmedValues = formFields.reduce<Record<string, string>>(
        (acc, field) => {
          acc[field.name] = (formData[field.name] || "").trim();
          return acc;
        },
        {}
      );

      const normalizedName =
        activeTab === "bookingAuthority"
          ? trimmedValues.companyName || ""
          : trimmedValues.name || "";

      const payload = {
        ...trimmedValues,
        name: normalizedName,
        currentUserId: user.uid,
        effectiveUserId,
        updatedAt: serverTimestamp(),
      };

      if (editingItem) {
        await updateDoc(doc(currentCollectionRef, editingItem.id), payload);
        toast.success(`${currentTab.label} updated successfully.`);
      } else {
        const newDocRef = doc(currentCollectionRef);
        await setDoc(newDocRef, {
          ...payload,
          createdAt: serverTimestamp(),
        });
        toast.success(`${currentTab.label} created successfully.`);
      }

      // Audit Log
      if (user?.uid) {
        logActivity({
          ownerId: effectiveUserId || user.uid,
          userId: user.uid,
          action: editingItem ? "DISPATCH_SETTINGS_UPDATE" : "DISPATCH_SETTINGS_CREATE",
          category: "Dispatch",
          title: editingItem
            ? `Updated ${currentTab.label} in Dispatch Settings`
            : `Added ${currentTab.label} in Dispatch Settings`,
          description: `Name: ${payload.name || (payload as any).companyName || "N/A"}`,
          targetId: editingItem?.id || "",
          targetName: payload.name || (payload as any).companyName || currentTab.label,
          metadata: {
            tab: currentTab.label,
            collection: currentTab.collectionName,
          },
          path: "/dispatch-settings",
        });
      }

      closeModal();
      await fetchEntities(1);
    } catch (error) {
      GlobalToastError(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const deleteItem = async (item: SettingsEntity) => {
    if (!user?.uid || !effectiveUserId) {
      return;
    }

    if (!dispatchPermission.edit) {
      toast.error("Permission denied: Dispatch Edit permission is required.");
      return;
    }

    const confirmed = window.confirm(
      `Delete "${item.companyName || item.name}" from ${currentTab.label}?`
    );

    if (!confirmed) {
      return;
    }

    try {
      const uSnap = await getDoc(doc(db, "Users", user.uid));
      if (!uSnap.exists() || !resolveDispatchPermission(uSnap.data()).edit) {
        toast.error("Permission denied: Dispatch Edit permission is required.");
        return;
      }
      const currentCollectionRef = collection(db, currentTab.collectionName);
      await deleteDoc(doc(currentCollectionRef, item.id));

      // Audit Log
      if (user?.uid) {
        logActivity({
          ownerId: effectiveUserId || user.uid,
          userId: user.uid,
          action: "LOAD_DELETE",
          category: "Dispatch",
          title: `Deleted ${currentTab.label} from Dispatch Settings`,
          description: `Deleted item "${item.companyName || item.name}"`,
          targetId: item.id,
          targetName: item.companyName || item.name,
          metadata: {
            tab: currentTab.label,
          },
          path: "/dispatch-settings",
        });
      }

      toast.success(`${currentTab.label} deleted successfully.`);
      await fetchEntities(1);
    } catch (error) {
      GlobalToastError(error);
    }
  };

  const renderExtraColumnValue = (item: SettingsEntity, key: string) => {
    if (key === "timings") {
      if (!item.startTime && !item.endTime) {
        return "-";
      }
      return `${item.startTime || "-"} — ${item.endTime || "-"}`;
    }

    if (key === "zipCode") {
      return item.zipCode || item.pinCode || "-";
    }

    if (["phone", "cellPhone", "telephone"].includes(key)) {
      const val = (item[key as keyof SettingsEntity] as string) || "";
      return val
        ? val
            .replace(/^\+1\s*/, "")
            .replace(/^\+/, "")
            .trim()
        : "-";
    }

    return (item[key as keyof SettingsEntity] as string) || "-";
  };

  const EmptyState = () => (
    <div className="text-center py-16 px-6">
      <div className="w-24 h-24 mx-auto bg-gray-100 rounded-full flex items-center justify-center mb-6">
        <FaPlus className="w-12 h-12 text-gray-400" />
      </div>
      <h3 className="text-xl font-semibold text-gray-900 mb-2">
        No {currentTab.label.toLowerCase()} yet
      </h3>
      <p className="text-gray-500 mb-8 max-w-md mx-auto">
        Create your first {currentTab.label.toLowerCase()} record and it will be
        stored in Firebase for this user.
      </p>
      {dispatchPermission.add && (
        <button
          type="button"
          onClick={() => openModal()}
          className="inline-flex items-center px-6 py-3 bg-gradient-to-r from-[#F96176] to-[#e8506a] text-white rounded-2xl shadow-lg hover:shadow-xl hover:from-[#F96176]/90 transition-all font-medium"
        >
          <FaPlus className="mr-2 w-5 h-5" />
          {currentTab.buttonText}
        </button>
      )}
    </div>
  );

  const ActionMenu = ({ item }: { item: SettingsEntity }) => {
    const [isOpen, setIsOpen] = useState(false);
    if (!dispatchPermission.edit) {
      return null;
    }

    return (
      <div className="relative inline-block text-left">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen((prev) => !prev);
          }}
          className="p-2 text-gray-500 rounded-full hover:bg-gray-100 hover:text-gray-700 transition-all"
        >
          <FaEllipsisV className="w-4 h-4" />
        </button>
        {isOpen && (
          <>
            {/* Backdrop to close menu */}
            <div
              className="fixed inset-0 z-[49]"
              onClick={() => setIsOpen(false)}
            />
            <div className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-2xl ring-1 ring-black/10 py-2 z-[60] border border-gray-100 max-w-xs origin-top-right">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  openModal(item);
                }}
                className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center transition-colors"
              >
                <FaEdit className="mr-3 w-4 h-4" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  deleteItem(item);
                }}
                className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 flex items-center transition-colors"
              >
                <FaTrash className="mr-3 w-4 h-4" />
                Delete
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  if (isLoading || isResolvingUser) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
        Loading settings...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
        Please log in to manage your settings.
      </div>
    );
  }

  if (!hasDispatchSettingsAccess) {
    return (
      <div className="min-h-[70vh] bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <FaExclamationCircle className="text-2xl" />
          </div>
          <h2 className="text-xl font-bold text-gray-900">Access Denied</h2>
          <p className="text-sm text-gray-600">
            You do not have Dispatch permission to access Dispatch Settings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ─── FULL WIDTH CONTAINER ─── */}
      <div className="w-full py-4 sm:py-8 px-3 sm:px-6 lg:px-10 xl:px-16 max-w-full overflow-hidden">
        {/* Header */}
        <div className="mb-6 sm:mb-10">
          <p className="mt-2 sm:mt-4 text-base sm:text-xl text-gray-500 max-w-3xl">
            Manage shippers, carriers, agents and all your master data in one
            place
          </p>
          {userRole === "SubOwner" && (
            <div className="mt-4 inline-flex rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
              You are managing the owner&apos;s shared master data.
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="mb-6 sm:mb-10">
          <nav className="-mb-px flex flex-nowrap space-x-4 sm:space-x-6 lg:space-x-10 overflow-x-auto overflow-y-hidden border-b border-gray-200 scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100 snap-x snap-mandatory pb-px">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={
                  activeTab === tab.id
                    ? "whitespace-nowrap py-3 sm:py-4 px-1 border-b-2 border-[#F96176] text-[#F96176] font-semibold text-sm flex-shrink-0 snap-center transition-all"
                    : "whitespace-nowrap py-3 sm:py-4 px-1 border-b-2 border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 font-medium text-sm transition-colors flex-shrink-0 snap-center"
                }
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        {/* ─── FULL WIDTH CARD ─── */}
        <div className="bg-white shadow-xl border border-gray-200 rounded-2xl sm:rounded-3xl overflow-hidden w-full">
          <div className="p-4 sm:p-6 lg:p-10">
            {/* Section Header */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-8 gap-4">
              <div>
                <h2 className="text-2xl lg:text-3xl font-bold text-gray-900">
                  {currentTab.label}
                </h2>
                <p className="mt-1.5 text-base text-gray-500">
                  {isFetching
                    ? "Loading..."
                    : `${entities.length} entries on this page`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {dispatchPermission.add &&
                  ["shippers", "carrier", "customers"].includes(activeTab) && (
                    <button
                      type="button"
                      onClick={openImportModal}
                      className="self-start lg:self-center w-full sm:w-auto inline-flex items-center justify-center px-6 py-3.5 bg-[#58BB87] hover:bg-[#4aa975] text-white font-medium rounded-2xl shadow-lg transition-all"
                    >
                      <FaFileUpload className="mr-2.5 w-4 h-4" />
                      Import {currentTab.label}
                    </button>
                  )}
                {dispatchPermission.add && (
                  <button
                    type="button"
                    onClick={() => openModal()}
                    className="self-start lg:self-center w-full sm:w-auto inline-flex items-center justify-center px-8 py-3.5 bg-[#F96176] hover:bg-[#F96176]/90 text-white font-medium rounded-2xl shadow-lg transition-all"
                  >
                    <FaPlus className="mr-3 w-5 h-5" />
                    {currentTab.buttonText}
                  </button>
                )}
              </div>
            </div>

            {/* ─── FULL WIDTH TABLE ─── */}
            <div className="rounded-2xl border border-gray-200 overflow-hidden bg-gray-50 w-full">
              {isFetching ? (
                <div className="py-16 text-center text-gray-500">
                  Fetching {currentTab.label.toLowerCase()}...
                </div>
              ) : entities.length > 0 ? (
                <div>
                  <div className="overflow-x-auto w-full">
                    <table className="w-full divide-y divide-gray-200">
                      <thead className="bg-white">
                        <tr>
                          <th className="px-5 py-4 text-left text-xs font-bold text-gray-700 uppercase tracking-wider w-16">
                            Sr
                          </th>
                          <th className="px-5 py-4 text-left text-xs font-bold text-gray-700 uppercase tracking-wider">
                            Name
                          </th>
                          <th className="px-5 py-4 text-left text-xs font-bold text-gray-700 uppercase tracking-wider">
                            Address
                          </th>
                          {activeTab !== "carrier" && (
                            <th className="px-5 py-4 text-left text-xs font-bold text-gray-700 uppercase tracking-wider">
                              Phone
                            </th>
                          )}
                          {extraColumns.map((column) => (
                            <th
                              key={column.key}
                              className="px-5 py-4 text-left text-xs font-bold text-gray-700 uppercase tracking-wider"
                            >
                              {column.label}
                            </th>
                          ))}
                          <th className="px-5 py-4 text-right text-xs font-bold text-gray-700 uppercase tracking-wider w-24">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 bg-white">
                        {entities.map((item, index) => (
                          <tr
                            key={item.id}
                            className="hover:bg-gray-50/80 transition-colors"
                          >
                            <td className="px-5 py-4 whitespace-nowrap">
                              <div className="text-sm font-semibold text-gray-500">
                                {(currentPage - 1) * PAGE_SIZE + index + 1}
                              </div>
                            </td>
                            <td className="px-5 py-4 whitespace-nowrap">
                              <div className="text-sm font-semibold text-gray-900">
                                {item.companyName || item.name}
                              </div>
                            </td>
                            <td className="px-5 py-4">
                              <div
                                className="text-sm text-gray-700 max-w-sm truncate"
                                title={item.address}
                              >
                                {item.address || "-"}
                              </div>
                            </td>
                            {activeTab !== "carrier" && (
                              <td className="px-5 py-4 whitespace-nowrap">
                                <div className="text-sm text-gray-700">
                                  {(item.phone || "")
                                    .replace(/^\+1\s*/, "")
                                    .replace(/^\+/, "")
                                    .trim() || "-"}
                                </div>
                              </td>
                            )}
                            {extraColumns.map((column) => (
                              <td
                                key={column.key}
                                className="px-5 py-4 whitespace-nowrap"
                              >
                                <div className="text-sm text-gray-700">
                                  {renderExtraColumnValue(item, column.key)}
                                </div>
                              </td>
                            ))}
                            <td className="px-5 py-4 whitespace-nowrap text-right">
                              <ActionMenu item={item} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-gray-200 bg-white px-6 py-4">
                    <p className="text-sm text-gray-500">Page {currentPage}</p>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => goToPage(currentPage - 1)}
                        disabled={currentPage === 1}
                        className="px-5 py-2.5 rounded-xl border border-gray-300 text-sm font-medium text-gray-700 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 transition-colors"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        onClick={() => goToPage(currentPage + 1)}
                        disabled={!hasNextPage}
                        className="px-5 py-2.5 rounded-xl bg-[#F96176] text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#F96176]/90 transition-colors"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ─── FORM MODAL (Scrollable) ─── */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-6xl rounded-3xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden mx-4">
            {/* Modal Header — fixed at top */}
            <div className="px-6 pt-6 pb-4 border-b border-gray-200 flex-shrink-0 flex items-center justify-between">
              <h3 className="text-2xl font-bold text-gray-900">
                {editingItem ? "Edit" : "New"} {currentTab.label}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="p-2 -m-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
              >
                <FaTimes className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body — scrollable */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <form onSubmit={handleSubmit} className="p-6 space-y-7">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                  {formFields.map((field) => {
                    // ─── Time fields: Manual type input with AM/PM ───
                    if (field.type === "time") {
                      return (
                        <div key={field.name} className="xl:col-span-1">
                          <ManualTimePicker
                            label={field.label}
                            required={field.required}
                            value={formData[field.name] || ""}
                            onChange={(val) =>
                              setFormData((prev) => ({
                                ...prev,
                                [field.name]: val,
                              }))
                            }
                          />
                        </div>
                      );
                    }

                    // ─── Address fields: Autocomplete with suggestions ───
                    if (field.name === "address") {
                      return (
                        <div
                          key={field.name}
                          className="md:col-span-2 xl:col-span-2"
                        >
                          <AddressAutocompleteInput
                            label={field.label}
                            required={field.required}
                            value={formData[field.name] || ""}
                            onChange={(val) =>
                              setFormData((prev) => ({
                                ...prev,
                                address: val,
                              }))
                            }
                            showMapButton={
                              activeTab === "shippers" ||
                              activeTab === "customers"
                            }
                            onOpenMap={openMapModal}
                          />
                        </div>
                      );
                    }

                    // ─── Default text/tel fields ───
                    return (
                      <div key={field.name} className="space-y-2">
                        <label
                          htmlFor={field.name}
                          className="block text-sm font-semibold text-gray-700"
                        >
                          {field.label}
                          {field.required && (
                            <span className="text-red-500 ml-1">*</span>
                          )}
                        </label>
                        <input
                          id={field.name}
                          name={field.name}
                          type={field.type}
                          value={formData[field.name] || ""}
                          onChange={handleInputChange}
                          className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-[#F96176] focus:border-[#F96176] transition-colors shadow-sm"
                          placeholder={`Enter ${field.label}`}
                          required={field.required}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Action Buttons */}
                <div className="flex space-x-3 pt-4 pb-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="flex-1 px-6 py-3 border border-gray-300 rounded-xl text-gray-700 font-medium hover:bg-gray-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 px-6 py-3 bg-[#F96176] text-white font-medium rounded-xl shadow-lg hover:bg-[#F96176]/90 transition-all disabled:opacity-60"
                  >
                    {isSubmitting
                      ? "Saving..."
                      : editingItem
                      ? "Update"
                      : "Create"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ─── MAP MODAL ─── */}
      {isMapModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-5xl h-[85vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden">
            <div className="p-6 border-b border-gray-200 flex items-center justify-between flex-shrink-0">
              <h3 className="text-2xl font-bold text-gray-900">
                Select Location on Map
              </h3>
              <button
                type="button"
                onClick={closeMapModal}
                className="p-2 -m-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
              >
                <FaTimes className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 relative overflow-hidden rounded-b-3xl">
              {googleLoadError ? (
                <div className="h-full w-full flex items-center justify-center text-red-600">
                  Failed to load Google Maps.
                </div>
              ) : !isGoogleLoaded ? (
                <div className="h-full w-full flex items-center justify-center text-gray-500">
                  Loading map...
                </div>
              ) : (
                <GoogleMap
                  mapContainerStyle={{ width: "100%", height: "100%" }}
                  center={mapCenter}
                  zoom={4}
                  onClick={onMapClick}
                  options={{
                    zoomControl: true,
                    streetViewControl: false,
                    mapTypeControl: false,
                    fullscreenControl: true,
                  }}
                >
                  {/* Autocomplete disabled here - active only on Registration and Find Mechanic */}
                  {/*
                  <Autocomplete
                    fields={["formatted_address", "geometry"]}
                    options={{
                      fields: ["formatted_address", "geometry"],
                      componentRestrictions: {
                        country: ["us", "ca", "gb", "au", "mx"],
                      },
                    }}
                    onLoad={(autocomplete) => {
                      autocomplete.setFields(["formatted_address", "geometry"]);
                      autocompleteRef.current = autocomplete;
                    }}
                    onPlaceChanged={onPlaceChanged}
                  >
                    <input
                      type="text"
                      placeholder="Search for location..."
                      className="absolute top-4 left-1/2 transform -translate-x-1/2 w-4/5 z-10 p-3 rounded-2xl shadow-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-[#F96176] bg-white text-lg"
                    />
                  </Autocomplete>
                  */}
                  <Marker position={mapCenter} />
                </GoogleMap>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── BULK IMPORT EXCEL MODAL ─── */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-5xl max-h-[90vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
            {/* Header */}
            <div className="p-6 bg-[#58BB87] text-white flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
                  <FaFileExcel className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">
                    Import {currentTab.label} (Bulk Excel)
                  </h3>
                  <p className="text-xs text-white/90">
                    Upload an Excel (.xlsx / .xls) file to bulk create{" "}
                    {currentTab.label.toLowerCase()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeImportModal}
                className="p-2 text-white/80 hover:text-white hover:bg-white/20 rounded-xl transition-colors"
              >
                <FaTimes className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              {/* 1. Sample Templates */}
              {dispatchSampleFiles[activeTab] && (
                <div className="bg-gradient-to-br from-[#58BB87]/15 via-[#58BB87]/10 to-emerald-50 border border-[#58BB87]/35 rounded-2xl p-6 text-center">
                  <h4 className="text-base font-bold text-[#1f5639]">
                    Download Sample Excel Template
                  </h4>
                  <p className="text-xs text-[#2e724f] mt-1 mb-4">
                    Use this pre-formatted sample file with US entity examples.
                  </p>
                  <div className="flex justify-center">
                    <a
                      href={dispatchSampleFiles[activeTab].single}
                      download
                      className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 text-sm font-bold bg-[#58BB87] text-white hover:bg-[#49a976] rounded-2xl transition-all shadow-lg hover:shadow-xl ring-4 ring-[#58BB87]/25"
                    >
                      <FaFileDownload className="w-4 h-4 text-white animate-bounce" />
                      <span>{dispatchSampleFiles[activeTab].singleLabel}</span>
                    </a>
                  </div>
                </div>
              )}

              {/* 2. File Upload Box */}
              <div className="border-2 border-dashed border-gray-300 hover:border-[#58BB87] rounded-2xl p-6 text-center transition-all bg-gray-50/50 hover:bg-[#58BB87]/5">
                <input
                  type="file"
                  id="excel-import-file-input"
                  accept=".xlsx, .xls, .csv"
                  onChange={handleImportFileChange}
                  className="hidden"
                />
                <label
                  htmlFor="excel-import-file-input"
                  className="cursor-pointer flex flex-col items-center justify-center space-y-2"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#58BB87]/15 text-[#58BB87] flex items-center justify-center shadow-inner">
                    <FaFileUpload className="w-6 h-6" />
                  </div>
                  <span className="text-sm font-bold text-gray-700">
                    {importFile
                      ? importFile.name
                      : "Click to select or drag & drop Excel file"}
                  </span>
                  <span className="text-xs text-gray-400">
                    Supports .xlsx, .xls, .csv files
                  </span>
                </label>
              </div>

              {/* 3. Preview Table */}
              {importPreviewRows.length > 0 && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
                    <div>
                      <h4 className="text-base font-bold text-gray-900">
                        Preview Data ({importPreviewRows.length} Rows)
                      </h4>
                      <p className="text-xs text-gray-500">
                        Review parsed records before importing to Firestore
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="px-3 py-1 bg-[#58BB87]/20 text-[#20593b] rounded-full font-semibold flex items-center gap-1">
                        <FaCheckCircle className="w-3.5 h-3.5 text-[#58BB87]" />
                        Valid:{" "}
                        {importPreviewRows.length -
                          Object.keys(importRowErrors).length}
                      </span>
                      {Object.keys(importRowErrors).length > 0 && (
                        <span className="px-3 py-1 bg-red-100 text-red-800 rounded-full font-semibold flex items-center gap-1">
                          <FaExclamationCircle className="w-3.5 h-3.5 text-red-600" />
                          Errors: {Object.keys(importRowErrors).length}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="border border-gray-200 rounded-2xl overflow-x-auto max-h-[340px]">
                    <table className="w-full text-xs divide-y divide-gray-200">
                      <thead className="bg-gray-100 sticky top-0 z-10">
                        <tr>
                          <th className="px-3 py-2.5 text-left font-bold text-gray-700 w-12">
                            #
                          </th>
                          <th className="px-3 py-2.5 text-left font-bold text-gray-700 w-24">
                            Status
                          </th>
                          {formFields.map((field) => (
                            <th
                              key={field.name}
                              className="px-3 py-2.5 text-left font-bold text-gray-700 whitespace-nowrap"
                            >
                              {field.label}
                              {field.required && (
                                <span className="text-red-500 ml-0.5">*</span>
                              )}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {importPreviewRows.map((row, idx) => {
                          const errors = importRowErrors[idx] || [];
                          const isValid = errors.length === 0;

                          return (
                            <tr
                              key={idx}
                              className={
                                isValid
                                  ? "hover:bg-gray-50"
                                  : "bg-red-50/50 hover:bg-red-50"
                              }
                            >
                              <td className="px-3 py-2.5 font-medium text-gray-500">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2.5">
                                {isValid ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-[#58BB87]/20 text-[#20593b]">
                                    Valid
                                  </span>
                                ) : (
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-red-100 text-red-800"
                                    title={errors.join(", ")}
                                  >
                                    Invalid
                                  </span>
                                )}
                              </td>
                              {formFields.map((field) => (
                                <td
                                  key={field.name}
                                  className={`px-3 py-2.5 whitespace-nowrap max-w-[220px] truncate ${
                                    !row[field.name] && field.required
                                      ? "text-red-500 italic font-semibold"
                                      : "text-gray-700"
                                  }`}
                                  title={
                                    row[field.name] ||
                                    (field.required
                                      ? "Missing required value"
                                      : "")
                                  }
                                >
                                  {row[field.name] ||
                                    (field.required ? "Missing" : "—")}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-5 bg-gray-50 border-t border-gray-200 flex items-center justify-between flex-shrink-0">
              <button
                type="button"
                onClick={closeImportModal}
                className="px-6 py-2.5 border border-gray-300 rounded-xl text-gray-700 font-medium hover:bg-gray-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBatchImportSubmit}
                disabled={
                  isImporting ||
                  importPreviewRows.length === 0 ||
                  importPreviewRows.length ===
                    Object.keys(importRowErrors).length
                }
                className="px-8 py-2.5 bg-[#58BB87] hover:bg-[#4aa975] text-white font-medium rounded-xl shadow-lg transition-all disabled:opacity-50 flex items-center gap-2"
              >
                {isImporting ? (
                  "Importing..."
                ) : (
                  <>
                    <FaFileUpload className="w-4 h-4" />
                    Import{" "}
                    {importPreviewRows.length -
                      Object.keys(importRowErrors).length}{" "}
                    Valid Records
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
