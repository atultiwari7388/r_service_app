"use client";

import { useEffect, useMemo, useState } from "react";
import { db } from "@/lib/firebase";
import { useRouter } from "next/navigation";

import { read, utils } from "xlsx";
import {
  collection,
  doc,
  getDoc,
  addDoc,
  serverTimestamp,
  FieldValue,
  Timestamp,
  updateDoc,
  query,
  where,
  getDocs,
} from "firebase/firestore";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import Link from "next/link";
import { Modal } from "@/components/Modal";
import { useAuth } from "@/contexts/AuthContexts";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { HashLoader } from "react-spinners";
import { format } from "date-fns";
import {
  FaExclamationTriangle,
  FaCheck,
  FaFileDownload,
  FaCheckCircle,
  FaTimesCircle,
  FaTrash,
} from "react-icons/fa";
import { logActivity } from "@/lib/auditLogger";

export interface ExistingVehicleMatch {
  rowNumber: number;
  vehicleNumber: string;
  vehicleType: string;
  companyName: string;
  engineName: string;
  existingDocId: string;
  existingCompany?: string;
  newMiles?: string;
  newMyCompany?: string;
  newData: Partial<Vehicle>;
}

export interface Vehicle {
  firstTimeVehicle: boolean;
  id?: string;
  active: boolean;
  tripAssign: boolean;
  vehicleType: "Truck" | "Trailer";
  companyName: string;
  engineName: string;
  vehicleNumber: string;
  vin: string;
  dot?: string | null;
  iccms?: string | null;
  licensePlate: string;
  year?: string | null;
  isSet: boolean;
  uploadedDocuments: string[];
  createdAt: Timestamp | FieldValue | Date;
  currentMilesArray: Array<{
    miles: number;
    date: string;
  }>;
  services: Service[];
  currentMiles?: string;
  prevMilesValue?: string;
  firstTimeMiles?: string;
  oilChangeDate?: string;
  hoursReading?: string;
  prevHoursReadingValue?: string;
  nextNotificationMiles?: NextNotificationMile[];
  vehicleId?: string;
  myCompany?: string;
  mycomId?: string;
}

export interface Service {
  serviceId: string;
  serviceName: string;
  defaultNotificationValue: number;
  nextNotificationValue: number;
  type: string;
  subServices: string[];
  isNotification?: boolean;
}

export interface NextNotificationMile {
  serviceId: string;
  serviceName: string;
  defaultNotificationValue: number;
  nextNotificationValue: number;
  type: string;
  subServices: string[];
  isNotification?: boolean;
}

export interface ServiceData {
  sId: string;
  sName: string;
  vType: string;
  subServices: Array<{
    sName: string;
    [key: string]: string | number | boolean | undefined;
  }>;
  dValues: Array<{
    brand: string;
    value: number;
    type: string;
    [key: string]: string | number | boolean | undefined;
  }>;
  [key: string]:
    | string
    | number
    | boolean
    | undefined
    | Array<{
        sName: string;
        [key: string]: string | number | boolean | undefined;
      }>
    | Array<{
        brand: string;
        value: number;
        type: string;
        [key: string]: string | number | boolean | undefined;
      }>;
}

interface ExistingFleetVehicle {
  id: string;
  vehicleNumber: string;
  vin: string;
  vehicleType: string;
  myCompany: string;
  companyName: string;
}

interface ValidatedVehicleRow {
  index: number;
  row: Partial<Vehicle>;
  errors: string[];
  isValid: boolean;
  existingFleetMatch?: ExistingFleetVehicle;
}

export default function ImportVehicle() {
  const {
    user,
    userData: authUserData,
    effectiveOwnerId: authEffectiveOwnerId,
  } = useAuth() || { user: null };
  const [isLoading, setIsLoading] = useState(true);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [excelData, setExcelData] = useState<Partial<Vehicle>[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [servicesData, setServicesData] = useState<ServiceData[]>([]);
  const [allowedVehicleTypes, setAllowedVehicleTypes] = useState<string[]>([
    "Truck",
    "Trailer",
  ]);
  const [companyMetadata, setCompanyMetadata] = useState<
    Array<{ type: string; cName: string }>
  >([]);
  const [engineMetadata, setEngineMetadata] = useState<
    Array<{ type: string; cName: string; eName: string }>
  >([]);
  const [existingFleetVehicles, setExistingFleetVehicles] = useState<
    ExistingFleetVehicle[]
  >([]);
  const [showInstructions, setShowInstructions] = useState(false);
  const [effectiveUserId, setEffectiveUserId] = useState<string>("");
  const [userRole, setUserRole] = useState<string>("");

  // Overwrite Confirmation State
  const [showOverwriteModal, setShowOverwriteModal] = useState(false);
  const [existingMatches, setExistingMatches] = useState<
    ExistingVehicleMatch[]
  >([]);
  const [isPreChecking, setIsPreChecking] = useState(false);

  // My Companies state
  const [myCompaniesList, setMyCompaniesList] = useState<
    { id: string; companyName: string }[]
  >([]);
  const [selectedMyCompanyId, setSelectedMyCompanyId] = useState<string>("");
  const [selectedMyCompanyName, setSelectedMyCompanyName] =
    useState<string>("");

  const router = useRouter();

  const sampleFiles = {
    truck: "/sample_excels/trenoops_truck_sample_file.xlsx",
    bulkTrucks: "/sample_excels/bulk_trucks_sample_file.xlsx",
    trailer: "/sample_excels/trenoops_trailer_sample_file.xlsx",
    bulkTrailers: "/sample_excels/bulk_trailers_sample_file.xlsx",
    truckCompanies: "/sample_excels/truck_company_nd_engine_name.xlsx",
    trailerCompanies: "/sample_excels/trailer_companies.xlsx",
  };

  // Fetch myCompanies
  const fetchMyCompanies = async (userId: string) => {
    try {
      const companiesSnapshot = await getDocs(
        collection(db, "Users", userId, "myCompanies")
      );
      const loaded: { id: string; companyName: string }[] = [];

      companiesSnapshot.forEach((docSnap) => {
        const cData = docSnap.data();
        const cName = (cData.companyName || cData.name || "").toString().trim();
        const isActive = cData.isActive !== false;
        if (cName && isActive) {
          loaded.push({ id: docSnap.id, companyName: cName });
        }
      });

      if (loaded.length === 0) {
        const userDoc = await getDoc(doc(db, "Users", userId));
        if (userDoc.exists()) {
          const rootComp = (userDoc.data().companyName || "").toString().trim();
          if (rootComp) {
            loaded.push({ id: "default", companyName: rootComp });
          }
        }
      }

      loaded.sort((a, b) => a.companyName.localeCompare(b.companyName));
      setMyCompaniesList(loaded);
      if (loaded.length > 0) {
        setSelectedMyCompanyId(loaded[0].id);
        setSelectedMyCompanyName(loaded[0].companyName);
      }
    } catch (error) {
      console.error("Error fetching myCompanies:", error);
    }
  };

  // Fetch user data and determine effectiveUserId (reuse AuthContext first)
  useEffect(() => {
    if (!user?.uid) return;

    const loadOwnerResources = async (effId: string) => {
      try {
        const [, vehiclesSnap] = await Promise.all([
          fetchMyCompanies(effId),
          getDocs(collection(db, "Users", effId, "Vehicles")),
        ]);
        const existingList: ExistingFleetVehicle[] = vehiclesSnap.docs.map(
          (d) => {
            const v = d.data();
            return {
              id: d.id,
              vehicleNumber: (v.vehicleNumber || "").toString().trim(),
              vin: (v.vin || "").toString().trim(),
              vehicleType: (v.vehicleType || "").toString().trim(),
              myCompany: (v.myCompany || "").toString().trim(),
              companyName: (v.companyName || "").toString().trim(),
            };
          }
        );
        setExistingFleetVehicles(existingList);
      } catch (err) {
        console.error("Error fetching existing fleet vehicles:", err);
      }
    };

    if (authUserData) {
      setUserRole(authUserData.role || "");
      const effId = authEffectiveOwnerId || user.uid;
      setEffectiveUserId(effId);
      loadOwnerResources(effId);
      return;
    }

    const fetchUserData = async () => {
      try {
        const userDoc = await getDoc(doc(db, "Users", user.uid));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          setUserRole(userData.role || "");

          let effId = user.uid;
          if (userData.role !== "Owner" && userData.createdBy) {
            effId = userData.createdBy;
          }

          setEffectiveUserId(effId);
          await loadOwnerResources(effId);
        }
      } catch (error) {
        console.error("Error fetching user data:", error);
      }
    };

    fetchUserData();
  }, [user?.uid, authUserData, authEffectiveOwnerId]);

  useEffect(() => {
    const fetchImportMetadata = async () => {
      try {
        const [servicesSnap, typeSnap, companySnap, engineSnap] =
          await Promise.all([
            getDoc(doc(db, "metadata", "serviceData")),
            getDoc(doc(db, "metadata", "vehicleType")),
            getDoc(doc(db, "metadata", "companyNameL")),
            getDoc(doc(db, "metadata", "engineNameList")),
          ]);

        if (servicesSnap.exists()) {
          setServicesData(servicesSnap.data().data || []);
        }
        if (typeSnap.exists()) {
          const types = typeSnap.data()?.type;
          if (Array.isArray(types) && types.length > 0) {
            setAllowedVehicleTypes(
              types.map((t: unknown) => String(t || "").trim()).filter(Boolean)
            );
          }
        }
        if (companySnap.exists()) {
          const cData = companySnap.data()?.data;
          if (Array.isArray(cData)) {
            setCompanyMetadata(cData);
          }
        }
        if (engineSnap.exists()) {
          const eData = engineSnap.data()?.data;
          if (Array.isArray(eData)) {
            setEngineMetadata(eData);
          }
        }
      } catch (error) {
        toast.error("Error fetching vehicle metadata: " + error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchImportMetadata();
  }, [user]);

  const calculateNextNotificationMiles = (
    currentMiles: number,
    vehicleType: string,
    engineName: string,
    companyName?: string
  ): NextNotificationMile[] => {
    const nextNotificationMiles: NextNotificationMile[] = [];
    const isDryVan =
      (companyName || "").toUpperCase().trim() === "DRY VAN" ||
      engineName.toUpperCase().trim() === "DRY VAN";

    servicesData.forEach((service) => {
      if (service.vType === vehicleType) {
        const serviceName = service.sName;
        if (isDryVan && (serviceName || "").toLowerCase().includes("battery")) {
          return;
        }
        const serviceId = service.sId || "";
        const subServices = service.subServices || [];
        const defaultValues = service.dValues || [];

        let foundMatch = false;

        defaultValues.forEach((defaultValue) => {
          if (
            defaultValue.brand.toString().toLowerCase() ===
            engineName.toLowerCase()
          ) {
            foundMatch = true;

            const type = defaultValue.type.toString().toLowerCase();
            const value = parseInt(defaultValue.value.toString()) || 0;
            let notificationValue;

            if (type === "reading") {
              notificationValue = value * 1000;
            } else if (type === "day") {
              notificationValue = value;
            } else if (type === "hours") {
              notificationValue = value;
            } else {
              notificationValue = value;
            }

            nextNotificationMiles.push({
              serviceId: serviceId,
              serviceName: serviceName,
              defaultNotificationValue: notificationValue,
              nextNotificationValue: notificationValue,
              type: type,
              subServices: subServices.map((s) => s.sName.toString()),
              isNotification: true,
            });
          }
        });

        if (!foundMatch) {
          console.log(`No brand match found for service: ${serviceName}`);
        }
      } else {
        console.log(
          `Skipping service: ${service.sName} due to unmatched vehicle type.`
        );
      }
    });

    return nextNotificationMiles;
  };

  const convertExcelDate = (excelDate: number): string => {
    // Excel dates are based on 1900-01-01 (with 1900 incorrectly treated as a leap year)
    const utcDays = Math.floor(excelDate - 25569);
    const utcValue = utcDays * 86400 * 1000;
    const dateInfo = new Date(utcValue);

    // Adjust for timezone offset
    const timezoneOffset = dateInfo.getTimezoneOffset() * 60000;
    const localDate = new Date(utcValue + timezoneOffset);

    return format(localDate, "yyyy-MM-dd");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;

    setIsParsing(true);
    const file = e.target.files[0];
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = read(data, { type: "array", cellDates: true });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];

        const rawJsonData = utils.sheet_to_json(worksheet, {
          raw: false,
          dateNF: "yyyy-mm-dd",
        }) as Array<Record<string, unknown>>;

        // Process & normalize fields cleanly
        const processedData = rawJsonData.map((rawRow) => {
          const item: Record<string, unknown> = {};
          Object.keys(rawRow).forEach((k) => {
            item[k.trim()] = rawRow[k];
          });

          const rawType = String(item.vehicleType || "").trim();
          const matchedType = allowedVehicleTypes.find(
            (t) => t.toLowerCase() === rawType.toLowerCase()
          );

          // Handle year field - extract only the year (e.g. "2026"), not a full date
          let yearVal = "";
          if (item.year) {
            const yearStr = item.year.toString().trim();
            const plainYearMatch = yearStr.match(/^(\d{4})$/);
            if (plainYearMatch) {
              yearVal = plainYearMatch[1];
            } else {
              try {
                const parsedDate = new Date(yearStr);
                if (!isNaN(parsedDate.getTime())) {
                  yearVal = parsedDate.getFullYear().toString();
                } else {
                  yearVal = yearStr;
                }
              } catch {
                yearVal = yearStr;
              }
            }
          }

          // Handle oilChangeDate field
          let oilDateVal = "";
          if (item.oilChangeDate) {
            if (typeof item.oilChangeDate === "number") {
              oilDateVal = convertExcelDate(item.oilChangeDate);
            } else if (typeof item.oilChangeDate === "string") {
              try {
                const parsedDate = new Date(item.oilChangeDate);
                oilDateVal = !isNaN(parsedDate.getTime())
                  ? format(parsedDate, "yyyy-MM-dd")
                  : item.oilChangeDate.trim();
              } catch {
                oilDateVal = String(item.oilChangeDate).trim();
              }
            }
          }

          // Match My Company if supplied in Excel, else use selected default company
          const excelCompanyName = String(item.myCompany || "").trim();
          const matchedComp = excelCompanyName
            ? myCompaniesList.find(
                (c) =>
                  c.companyName.toLowerCase() ===
                  excelCompanyName.toLowerCase()
              )
            : myCompaniesList.find((c) => c.id === selectedMyCompanyId);

          return {
            ...(item as Partial<Vehicle>),
            vehicleType: (matchedType || rawType) as Vehicle["vehicleType"],
            companyName: String(item.companyName || "").trim(),
            engineName: String(item.engineName || "").trim(),
            vehicleNumber: String(item.vehicleNumber || "").trim(),
            vin: String(item.vin || "").trim(),
            licensePlate: String(item.licensePlate || "").trim(),
            year: yearVal,
            oilChangeDate: oilDateVal || (item.oilChangeDate as string) || "",
            myCompany: matchedComp?.companyName || selectedMyCompanyName || "",
            mycomId: matchedComp?.id || selectedMyCompanyId || "",
          };
        });

        setExcelData(processedData);
        setUploadErrors([]);
      } catch (error) {
        toast.error("Failed to parse Excel file: " + error);
      } finally {
        setIsParsing(false);
      }
    };

    reader.readAsArrayBuffer(file);
  };

  const handleApplyCompanyToAll = (compId: string) => {
    const matched = myCompaniesList.find((c) => c.id === compId);
    const cName = matched?.companyName || "";
    setSelectedMyCompanyId(compId);
    setSelectedMyCompanyName(cName);
    setExcelData((prev) =>
      prev.map((row) => ({
        ...row,
        mycomId: compId,
        myCompany: cName,
      }))
    );
    if (cName && excelData.length > 0) {
      toast.info(`Assigned "${cName}" to all ${excelData.length} vehicles`);
    }
  };

  const saveOrUpdateVehicle = async (
    data: Partial<Vehicle>,
    existingDocId?: string
  ): Promise<{ action: "added" | "updated"; vehicleNumber: string }> => {
    if (!effectiveUserId) throw new Error("User not authenticated");

    // 1. Validate required fields
    const vehicleType = data.vehicleType;
    const companyName = data.companyName?.toString().trim().toUpperCase();
    const engineName = data.engineName?.toString().trim().toUpperCase();
    const vehicleNumber = data.vehicleNumber?.toString().trim() || "";
    const assignedCompany = (
      data.myCompany ||
      selectedMyCompanyName ||
      ""
    ).trim();
    const assignedCompanyId = (
      data.mycomId ||
      selectedMyCompanyId ||
      ""
    ).trim();

    if (!vehicleType || !companyName || !engineName || !vehicleNumber) {
      throw new Error("Missing required vehicle properties");
    }

    if (!assignedCompany) {
      throw new Error(
        `Please select My Company for vehicle ${vehicleNumber || "entry"}`
      );
    }

    // 2. Vehicle type specific validation and default values
    if (vehicleType === "Truck") {
      // Current miles is optional for Truck
    } else if (vehicleType === "Trailer") {
      if (!data.hoursReading || data.hoursReading.toString().trim() === "") {
        data.hoursReading = "0";
      } else {
        data.hoursReading = data.hoursReading.toString();
      }

      const currentDate = format(new Date(), "yyyy-MM-dd");
      data.oilChangeDate = data.oilChangeDate?.toString() || currentDate;
    }

    // 3. Calculate next notification miles
    const nextNotificationMiles = calculateNextNotificationMiles(
      vehicleType === "Truck"
        ? parseInt(data.currentMiles || "0")
        : parseInt(data.hoursReading || "0"),
      vehicleType,
      engineName,
      companyName
    );

    const vehiclesRef = collection(db, "Users", effectiveUserId, "Vehicles");

    if (existingDocId) {
      // OVERWRITE / UPDATE existing vehicle
      const existingDocRef = doc(
        db,
        "Users",
        effectiveUserId,
        "Vehicles",
        existingDocId
      );
      const existingDocSnap = await getDoc(existingDocRef);
      const existingData = existingDocSnap.exists()
        ? existingDocSnap.data()
        : {};

      const currentMilesNum =
        vehicleType === "Truck" ? parseInt(data.currentMiles || "0") : 0;

      const updatedMilesArray =
        vehicleType === "Truck" && currentMilesNum > 0
          ? [
              ...(existingData.currentMilesArray || []),
              {
                miles: currentMilesNum,
                date: new Date().toISOString(),
              },
            ]
          : existingData.currentMilesArray || [];

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const updatedVehicleData: { [x: string]: any } = {
        active: true,
        vehicleType,
        companyName,
        engineName,
        vehicleNumber,
        myCompany: assignedCompany,
        mycomId: assignedCompanyId,
        vin: data.vin?.toString().trim() || existingData.vin || "",
        licensePlate:
          data.licensePlate?.toString().trim() ||
          existingData.licensePlate ||
          "",
        year: data.year?.toString().trim() || existingData.year || "",
        isSet: true,
        updatedAt: serverTimestamp(),
        nextNotificationMiles,
        services: nextNotificationMiles.map((service) => ({
          defaultNotificationValue: service.defaultNotificationValue,
          nextNotificationValue: service.nextNotificationValue,
          serviceId: service.serviceId,
          serviceName: service.serviceName,
          type: service.type,
          subServices: service.subServices,
          isNotification: service.isNotification ?? true,
        })),
        ...(vehicleType === "Truck"
          ? {
              currentMiles:
                data.currentMiles?.toString() ||
                existingData.currentMiles ||
                "",
              prevMilesValue:
                data.currentMiles?.toString() ||
                existingData.prevMilesValue ||
                "",
              firstTimeMiles:
                existingData.firstTimeMiles ||
                data.currentMiles?.toString() ||
                "",
              currentMilesArray: updatedMilesArray,
            }
          : {
              oilChangeDate:
                data.oilChangeDate ||
                existingData.oilChangeDate ||
                format(new Date(), "yyyy-MM-dd"),
              hoursReading:
                data.hoursReading?.toString() ||
                existingData.hoursReading ||
                "0",
              prevHoursReadingValue:
                data.hoursReading?.toString() ||
                existingData.prevHoursReadingValue ||
                "0",
              hoursReadingArray:
                parseInt(data.hoursReading?.toString() || "0") > 0
                  ? [
                      ...(existingData.hoursReadingArray || []),
                      {
                        hours: parseInt(data.hoursReading?.toString() || "0"),
                        date: new Date().toISOString(),
                      },
                    ]
                  : existingData.hoursReadingArray || [],
            }),
      };

      await updateDoc(existingDocRef, updatedVehicleData);
      return { action: "updated", vehicleNumber };
    } else {
      // Create NEW vehicle
      const vehicleData: Vehicle = {
        firstTimeVehicle: true,
        active: true,
        tripAssign: false,
        vehicleType,
        companyName,
        engineName,
        vehicleNumber,
        myCompany: assignedCompany,
        mycomId: assignedCompanyId,
        vin: data.vin?.toString().trim() || "",
        dot: "",
        iccms: "",
        licensePlate: data.licensePlate?.toString().trim() || "",
        year: data.year?.toString().trim() || "",
        isSet: true,
        uploadedDocuments: [],
        createdAt: serverTimestamp() as FieldValue,
        currentMilesArray:
          vehicleType === "Truck" && parseInt(data.currentMiles || "0") > 0
            ? [
                {
                  miles: parseInt(data.currentMiles || "0"),
                  date: new Date().toISOString(),
                },
              ]
            : [],
        nextNotificationMiles,
        services: nextNotificationMiles.map((service) => ({
          defaultNotificationValue: service.defaultNotificationValue,
          nextNotificationValue: service.nextNotificationValue,
          serviceId: service.serviceId,
          serviceName: service.serviceName,
          type: service.type,
          subServices: service.subServices,
          isNotification: service.isNotification ?? true,
        })),
        ...(vehicleType === "Truck"
          ? {
              currentMiles: data.currentMiles?.toString() || "",
              prevMilesValue: data.currentMiles?.toString() || "",
              firstTimeMiles: data.currentMiles?.toString() || "",
              oilChangeDate: "2025-04-12",
              hoursReading: "",
              prevHoursReadingValue: "",
              hoursReadingArray: [],
            }
          : {
              currentMiles: "",
              prevMilesValue: "",
              firstTimeMiles: "",
              oilChangeDate:
                data.oilChangeDate || format(new Date(), "yyyy-MM-dd"),
              hoursReading: data.hoursReading?.toString() || "0",
              prevHoursReadingValue: data.hoursReading?.toString() || "0",
              hoursReadingArray:
                parseInt(data.hoursReading?.toString() || "0") > 0
                  ? [
                      {
                        hours: parseInt(data.hoursReading?.toString() || "0"),
                        date: new Date().toISOString(),
                      },
                    ]
                  : [],
            }),
      };

      const docRef = await addDoc(vehiclesRef, vehicleData);
      await updateDoc(docRef, { vehicleId: docRef.id });
      return { action: "added", vehicleNumber };
    }
  };

  const handleRemoveRow = (rowIndex: number) => {
    setExcelData((prev) => prev.filter((_, idx) => idx !== rowIndex));
  };

  // Real-time row validation (Mandatory fields, Metadata checks, Duplicate Vehicle # & VIN)
  const validatedRows = useMemo<ValidatedVehicleRow[]>(() => {
    if (excelData.length === 0) return [];

    // 1. Index duplicates inside the uploaded Excel file
    const fileVehNumMap = new Map<string, number[]>();
    const fileVinMap = new Map<string, number[]>();

    excelData.forEach((row, idx) => {
      const vNum = (row.vehicleNumber || "").toString().trim().toUpperCase();
      if (vNum) {
        const list = fileVehNumMap.get(vNum) || [];
        list.push(idx + 1);
        fileVehNumMap.set(vNum, list);
      }

      const vin = (row.vin || "").toString().trim().toUpperCase();
      if (vin) {
        const list = fileVinMap.get(vin) || [];
        list.push(idx + 1);
        fileVinMap.set(vin, list);
      }
    });

    // 2. Validate every row
    return excelData.map((row, idx) => {
      const errors: string[] = [];
      const rowNum = idx + 1;

      const rawVehNum = (row.vehicleNumber || "").toString().trim();
      const vehNumUpper = rawVehNum.toUpperCase();
      const rawType = (row.vehicleType || "").toString().trim();
      const rawMake = (row.companyName || "").toString().trim();
      const rawEngine = (row.engineName || "").toString().trim();
      const rawVin = (row.vin || "").toString().trim();
      const vinUpper = rawVin.toUpperCase();
      const assignedCompany = (row.myCompany || "").toString().trim();
      const assignedCompanyId = (row.mycomId || "").toString().trim();

      // Mandatory: Vehicle Type *
      const matchedType = allowedVehicleTypes.find(
        (t) => t.toLowerCase() === rawType.toLowerCase()
      );
      if (!rawType) {
        errors.push("Vehicle Type is required");
      } else if (!matchedType) {
        errors.push(
          `Unsupported Vehicle Type "${rawType}" (Allowed: ${allowedVehicleTypes.join(
            ", "
          )})`
        );
      }

      // Mandatory: Vehicle Make *
      if (!rawMake) {
        errors.push("Vehicle Make is required");
      } else if (matchedType && companyMetadata.length > 0) {
        const allowedMakes = companyMetadata
          .filter((c) => c.type?.toLowerCase() === matchedType.toLowerCase())
          .map((c) => c.cName?.toString().trim().toUpperCase())
          .filter(Boolean);

        if (
          allowedMakes.length > 0 &&
          !allowedMakes.includes(rawMake.toUpperCase())
        ) {
          errors.push(
            `Unsupported Vehicle Make "${rawMake}" for ${matchedType}`
          );
        }
      }

      // Mandatory: Engine Name *
      if (!rawEngine) {
        errors.push("Engine Name is required");
      } else if (matchedType && engineMetadata.length > 0) {
        const enginesForTypeAndMake = rawMake
          ? engineMetadata
              .filter(
                (e) =>
                  e.type?.toLowerCase() === matchedType.toLowerCase() &&
                  e.cName?.toString().trim().toUpperCase() ===
                    rawMake.toUpperCase()
              )
              .map((e) => e.eName?.toString().trim().toUpperCase())
              .filter(Boolean)
          : [];

        const enginesForType = engineMetadata
          .filter((e) => e.type?.toLowerCase() === matchedType.toLowerCase())
          .map((e) => e.eName?.toString().trim().toUpperCase())
          .filter(Boolean);

        const allowedEngines =
          enginesForTypeAndMake.length > 0
            ? enginesForTypeAndMake
            : enginesForType;

        if (
          allowedEngines.length > 0 &&
          !allowedEngines.includes(rawEngine.toUpperCase())
        ) {
          errors.push(
            `Unsupported Engine "${rawEngine}" for ${rawMake || matchedType}`
          );
        }
      }

      // Mandatory: Vehicle Number *
      if (!rawVehNum) {
        errors.push("Vehicle Number is required");
      } else {
        const sameFileVehRows = fileVehNumMap.get(vehNumUpper) || [];
        if (sameFileVehRows.length > 1) {
          const otherRows = sameFileVehRows.filter((r) => r !== rowNum);
          errors.push(
            `Duplicate Vehicle Number "${rawVehNum}" in Excel (Row ${otherRows.join(
              ", "
            )})`
          );
        }
      }

      // Mandatory: My Company *
      if (!assignedCompany || !assignedCompanyId) {
        errors.push("My Company assignment is required");
      }

      // Duplicate VIN within uploaded Excel
      if (vinUpper) {
        const sameFileVinRows = fileVinMap.get(vinUpper) || [];
        if (sameFileVinRows.length > 1) {
          const otherRows = sameFileVinRows.filter((r) => r !== rowNum);
          errors.push(
            `Duplicate VIN "${rawVin}" in Excel (Row ${otherRows.join(", ")})`
          );
        }
      }

      // Check existing fleet matches in Firestore
      const existingFleetMatch = vehNumUpper
        ? existingFleetVehicles.find(
            (ex) =>
              ex.vehicleNumber.toUpperCase() === vehNumUpper &&
              (!matchedType ||
                ex.vehicleType.toUpperCase() === matchedType.toUpperCase())
          ) ||
          existingFleetVehicles.find(
            (ex) => ex.vehicleNumber.toUpperCase() === vehNumUpper
          )
        : undefined;

      // Conflict if non-empty VIN already belongs to a DIFFERENT vehicle in fleet
      if (vinUpper) {
        const vinConflict = existingFleetVehicles.find(
          (ex) =>
            ex.vin.toUpperCase() === vinUpper &&
            ex.vehicleNumber.toUpperCase() !== vehNumUpper
        );
        if (vinConflict) {
          errors.push(
            `Duplicate VIN "${rawVin}": already exists on vehicle ${vinConflict.vehicleNumber}`
          );
        }
      }

      return {
        index: idx,
        row,
        errors,
        isValid: errors.length === 0,
        existingFleetMatch,
      };
    });
  }, [
    excelData,
    allowedVehicleTypes,
    companyMetadata,
    engineMetadata,
    existingFleetVehicles,
  ]);

  const invalidRowCount = useMemo(
    () => validatedRows.filter((v) => !v.isValid).length,
    [validatedRows]
  );

  const fleetDuplicateCount = useMemo(
    () =>
      validatedRows.filter((v) => v.isValid && Boolean(v.existingFleetMatch))
        .length,
    [validatedRows]
  );

  const handleUpload = async () => {
    if (!excelData.length) return;

    if (invalidRowCount > 0) {
      toast.error(
        `Please fix ${invalidRowCount} validation error(s) before uploading.`,
        { autoClose: 5000 }
      );
      return;
    }

    // Strict check: ensure every vehicle has an explicit My Company assigned
    const missingIndex = excelData.findIndex(
      (r) => !r.myCompany?.trim() || !r.mycomId?.trim()
    );
    if (missingIndex !== -1) {
      toast.error(
        `Row ${
          missingIndex + 1
        }: Please select 'My Company' for this vehicle before uploading.`,
        { autoClose: 5000 }
      );
      return;
    }

    if (!effectiveUserId) {
      toast.error("User not authenticated");
      return;
    }

    try {
      setIsPreChecking(true);

      // Refresh existing fleet vehicles from Firestore to catch duplicates & VIN conflicts
      const vehiclesRef = collection(db, "Users", effectiveUserId, "Vehicles");
      const existingSnapshot = await getDocs(vehiclesRef);
      const existingDocs = existingSnapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      })) as (Vehicle & { id: string })[];

      setExistingFleetVehicles(
        existingDocs.map((d) => ({
          id: d.id,
          vehicleNumber: (d.vehicleNumber || "").toString().trim(),
          vin: (d.vin || "").toString().trim(),
          vehicleType: (d.vehicleType || "").toString().trim(),
          myCompany: (d.myCompany || "").toString().trim(),
          companyName: (d.companyName || "").toString().trim(),
        }))
      );

      // Re-check VIN conflicts against fresh snapshot
      for (let i = 0; i < excelData.length; i++) {
        const row = excelData[i];
        const rowVin = (row.vin || "").toString().trim().toUpperCase();
        const rowVehNum = (row.vehicleNumber || "")
          .toString()
          .trim()
          .toUpperCase();
        if (rowVin) {
          const vinConflict = existingDocs.find(
            (ex) =>
              (ex.vin || "").toString().trim().toUpperCase() === rowVin &&
              (ex.vehicleNumber || "").toString().trim().toUpperCase() !==
                rowVehNum
          );
          if (vinConflict) {
            setIsPreChecking(false);
            toast.error(
              `Row ${i + 1}: Duplicate VIN "${row.vin}" already exists on vehicle ${vinConflict.vehicleNumber}.`,
              { autoClose: 6000 }
            );
            return;
          }
        }
      }

      const duplicates: ExistingVehicleMatch[] = [];

      excelData.forEach((row, idx) => {
        const rowVehNum = (row.vehicleNumber || "")
          .toString()
          .trim()
          .toUpperCase();
        const rowVehType = (row.vehicleType || "")
          .toString()
          .trim()
          .toUpperCase();

        const match = existingDocs.find((ex) => {
          const exVehNum = (ex.vehicleNumber || "")
            .toString()
            .trim()
            .toUpperCase();
          const exVehType = (ex.vehicleType || "")
            .toString()
            .trim()
            .toUpperCase();
          return (
            exVehNum === rowVehNum &&
            (rowVehType ? exVehType === rowVehType : true)
          );
        });

        if (match) {
          duplicates.push({
            rowNumber: idx + 1,
            vehicleNumber: row.vehicleNumber || match.vehicleNumber,
            vehicleType: row.vehicleType || match.vehicleType,
            companyName: row.companyName || match.companyName,
            engineName: row.engineName || match.engineName,
            existingDocId: match.id,
            existingCompany: match.myCompany || match.companyName,
            newMiles: row.currentMiles || row.hoursReading || "",
            newMyCompany: row.myCompany || "",
            newData: row,
          });
        }
      });

      setIsPreChecking(false);

      if (duplicates.length > 0) {
        setExistingMatches(duplicates);
        setShowOverwriteModal(true);
      } else {
        // No duplicates found, save all directly as new
        await executeUpload(false, []);
      }
    } catch (error) {
      setIsPreChecking(false);
      console.error("Error pre-checking vehicles:", error);
      toast.error("Failed to check existing vehicles: " + error);
    }
  };

  const executeUpload = async (
    allowOverwrite: boolean,
    overrideMatches?: ExistingVehicleMatch[]
  ) => {
    setShowOverwriteModal(false);
    setIsSaving(true);
    setUploadErrors([]);

    const matchesMap = new Map<string, string>();
    const currentMatches = overrideMatches || existingMatches;

    if (allowOverwrite) {
      currentMatches.forEach((m) => {
        const keyWithBoth = `${m.vehicleNumber
          .trim()
          .toUpperCase()}_${m.vehicleType.trim().toUpperCase()}`;
        matchesMap.set(keyWithBoth, m.existingDocId);
        matchesMap.set(m.vehicleNumber.trim().toUpperCase(), m.existingDocId);
      });
    }

    const errors: string[] = [];
    let addedCount = 0;
    let updatedCount = 0;

    for (let i = 0; i < excelData.length; i++) {
      const data = excelData[i];
      try {
        const keyWithBoth = `${(data.vehicleNumber || "")
          .trim()
          .toUpperCase()}_${(data.vehicleType || "").trim().toUpperCase()}`;
        const keyNumOnly = (data.vehicleNumber || "").trim().toUpperCase();
        const existingDocId = allowOverwrite
          ? matchesMap.get(keyWithBoth) || matchesMap.get(keyNumOnly)
          : undefined;

        const res = await saveOrUpdateVehicle(data, existingDocId);
        if (res.action === "updated") {
          updatedCount++;
        } else {
          addedCount++;
        }
      } catch (error) {
        const rowNumber = i + 1;
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        errors.push(
          `Row ${rowNumber} (${data.vehicleNumber || "entry"}): ${errorMessage}`
        );
      }
    }

    setUploadErrors(errors);
    setIsSaving(false);

    if (addedCount > 0 || updatedCount > 0) {
      if (user) {
        logActivity({
          userId: user.uid,
          ownerId: effectiveUserId,
          userName: user.displayName || user.email || "User",
          userEmail: user.email || "",
          action: "IMPORT_EXCEL",
          category: "Vehicles",
          title: `Imported Vehicles (${addedCount} added, ${updatedCount} updated)`,
          description: `Uploaded and parsed vehicle Excel sheet with ${excelData.length} entries`,
          metadata: {
            addedCount,
            updatedCount,
            failureCount: errors.length,
            totalRows: excelData.length,
          },
        });
      }

      let successMsg = "";
      if (updatedCount > 0 && addedCount > 0) {
        successMsg = `Successfully updated ${updatedCount} existing and added ${addedCount} new vehicles!`;
      } else if (updatedCount > 0) {
        successMsg = `Successfully overwritten & updated ${updatedCount} vehicle(s)!`;
      } else {
        successMsg = `Successfully added ${addedCount} new vehicle(s)!`;
      }

      toast.success(successMsg, { autoClose: 5000 });
      setTimeout(() => {
        router.push("/account/my-vehicles");
      }, 1500);
    }

    if (errors.length > 0) {
      toast.error(
        `${errors.length} error(s) occurred during upload. See details below.`,
        { autoClose: 6000 }
      );
    }
  };

  if (isLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-100 fixed top-0 left-0 z-50">
        <HashLoader color="#F96176" />
      </div>
    );
  }

  return (
    <div className="w-full max-w-[96%] 2xl:max-w-[1650px] mx-auto px-4 md:px-8 py-6">
      <ToastContainer />
      <h1 className="text-2xl font-bold mb-6">Import Vehicles</h1>
      {userRole === "SubOwner" && (
        <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
          <p className="text-blue-700 text-sm">
            Adding vehicle to Owner&lsquo;s account
          </p>
        </div>
      )}

      <Card className="p-4 mb-6">
        <div className="space-y-4">
          {/* Default Company (Quick Assign All) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label
                htmlFor="myCompany"
                className="text-base font-semibold block"
              >
                Default My Company (Quick Assign All)
              </Label>
              <Link
                href="/my-companies"
                className="text-xs font-semibold text-[#F96176] hover:underline"
              >
                + Add / Manage Companies
              </Link>
            </div>
            <div className="flex gap-2 items-center">
              <select
                id="myCompany"
                value={selectedMyCompanyId}
                onChange={(e) => handleApplyCompanyToAll(e.target.value)}
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#F96176] focus:border-transparent bg-white text-sm"
              >
                <option value="">Select default company for all</option>
                {myCompaniesList.map((comp) => (
                  <option key={comp.id} value={comp.id}>
                    {comp.companyName}
                  </option>
                ))}
              </select>
              <Link
                href="/my-companies"
                title="Add New Company"
                className="p-3 bg-[#F96176] text-white rounded-lg hover:bg-[#e05065] transition-colors shrink-0 flex items-center justify-center h-[46px] w-[46px]"
              >
                <span className="text-xl font-bold leading-none">+</span>
              </Link>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Selecting a company here applies it as the default for all
              imported vehicles. You can also customize individual vehicles in
              the table below.
            </p>
          </div>

          <div>
            <Label
              htmlFor="excelFile"
              className="text-base font-semibold mb-2 block"
            >
              Upload Excel File (.xlsx)
            </Label>
            <input
              id="excelFile"
              type="file"
              accept=".xlsx"
              onChange={handleFileUpload}
              disabled={isParsing || isSaving}
              className="block w-full text-sm text-gray-600
                file:mr-4 file:py-2.5 file:px-5
                file:rounded-lg file:border-0
                file:text-sm file:font-semibold
                file:bg-rose-500 file:text-white
                hover:file:bg-rose-600 file:cursor-pointer
                cursor-pointer bg-white p-3 border border-gray-200 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-rose-400"
            />
          </div>

          <div className="space-y-4 bg-gradient-to-br from-[#58BB87]/10 to-emerald-50 border border-[#58BB87]/30 rounded-2xl p-5 text-center">
            <h3 className="font-bold text-base text-[#1f5639]">
              Download Sample Vehicle Templates
            </h3>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                onClick={() => setShowInstructions(true)}
                className="bg-[#58BB87] hover:bg-[#49a976] text-white font-bold px-6 py-5 rounded-xl shadow-lg hover:shadow-xl ring-4 ring-[#58BB87]/20 flex items-center gap-2.5"
              >
                <FaFileDownload className="animate-bounce" />
                Download Vehicle Template
              </Button>
              <Button variant="outline" asChild className="bg-white font-semibold">
                <Link href={sampleFiles.truckCompanies} target="_blank">
                  Truck Companies & Engines
                </Link>
              </Button>
              <Button variant="outline" asChild className="bg-white font-semibold">
                <Link href={sampleFiles.trailerCompanies} target="_blank">
                  Trailer Companies & Engines
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {excelData.length > 0 && (
        <>
          <Card className="p-4 mb-6">
            <div className="overflow-x-auto">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-xl font-bold">
                    Preview Data ({excelData.length} Vehicles)
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Mandatory Fields: Vehicle Type *, Vehicle Make *, My Company *, Engine Name *, Vehicle Number *
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">
                    Valid: {excelData.length - invalidRowCount}
                  </span>
                  {fleetDuplicateCount > 0 && (
                    <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-800">
                      Existing Fleet Match: {fleetDuplicateCount}
                    </span>
                  )}
                  {invalidRowCount > 0 && (
                    <span className="px-3 py-1 rounded-full bg-rose-100 text-rose-800">
                      Errors: {invalidRowCount}
                    </span>
                  )}
                </div>
              </div>

              {invalidRowCount > 0 && (
                <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
                  <FaTimesCircle className="text-rose-600 text-base shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {invalidRowCount} row(s) contain missing mandatory fields, unsupported types/makes/engines, or duplicate Vehicle # / VINs.
                    </p>
                    <p className="mt-0.5 text-rose-700">
                      Assign missing My Company selections inline, remove invalid/duplicate rows using the trash icon, or fix and re-upload your Excel file to enable Upload & Save.
                    </p>
                  </div>
                </div>
              )}

              {fleetDuplicateCount > 0 && invalidRowCount === 0 && (
                <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                  <FaExclamationTriangle className="text-amber-600 text-base shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {fleetDuplicateCount} vehicle(s) already exist in your fleet.
                    </p>
                    <p className="mt-0.5 text-amber-800">
                      When you click Upload & Save, you will be asked to confirm whether to overwrite the existing records.
                    </p>
                  </div>
                </div>
              )}

              <table className="min-w-full divide-y divide-gray-200 border text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      #
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap min-w-[200px]">
                      Status / Validation
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      Vehicle # *
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      Vehicle Type *
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      Vehicle Make *
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      Engine Name *
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap bg-rose-50/70 border-x border-rose-200">
                      My Company *
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      VIN
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      License Plate
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      Year
                    </th>
                    <th className="px-4 py-3.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      Miles / Hours
                    </th>
                    <th className="px-3 py-3.5 text-center font-semibold text-gray-700 whitespace-nowrap">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {validatedRows.map(({ index, row, errors, isValid, existingFleetMatch }) => {
                    const isTruck = row.vehicleType === "Truck";
                    const missingCompany = !row.mycomId || !row.myCompany;
                    return (
                      <tr
                        key={index}
                        className={
                          !isValid
                            ? "bg-rose-50/40 hover:bg-rose-50/70"
                            : existingFleetMatch
                            ? "bg-amber-50/30 hover:bg-amber-50/60"
                            : "hover:bg-gray-50"
                        }
                      >
                        <td className="px-4 py-3 font-medium">{index + 1}</td>
                        <td className="px-4 py-3 align-top">
                          {isValid ? (
                            existingFleetMatch ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                                  <FaExclamationTriangle className="text-[10px]" />
                                  Duplicate in Fleet
                                </span>
                                <p className="text-[11px] text-amber-700">
                                  Matches existing vehicle #{existingFleetMatch.vehicleNumber}
                                </p>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                                <FaCheckCircle className="text-[11px]" />
                                Ready
                              </span>
                            )
                          ) : (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                                <FaTimesCircle className="text-[11px]" />
                                Invalid
                              </span>
                              <ul className="text-[11px] text-rose-700 list-disc pl-4 space-y-0.5">
                                {errors.map((err, eIdx) => (
                                  <li key={eIdx}>{err}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          {row.vehicleNumber ? (
                            String(row.vehicleNumber)
                          ) : (
                            <span className="text-rose-600 text-xs font-semibold">
                              Missing *
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.vehicleType ? (
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-semibold ${
                                isTruck
                                  ? "bg-rose-100 text-rose-700"
                                  : row.vehicleType === "Trailer"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-rose-200 text-rose-900"
                              }`}
                            >
                              {String(row.vehicleType)}
                            </span>
                          ) : (
                            <span className="text-rose-600 text-xs font-semibold">
                              Missing *
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.companyName ? (
                            String(row.companyName)
                          ) : (
                            <span className="text-rose-600 text-xs font-semibold">
                              Missing *
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.engineName ? (
                            String(row.engineName)
                          ) : (
                            <span className="text-rose-600 text-xs font-semibold">
                              Missing *
                            </span>
                          )}
                        </td>
                        {/* Per-Vehicle Assign My Company Dropdown */}
                        <td className="px-4 py-3 min-w-[210px] bg-rose-50/30 border-x border-rose-100">
                          <select
                            value={row.mycomId || ""}
                            onChange={(e) => {
                              const compId = e.target.value;
                              const matched = myCompaniesList.find(
                                (c) => c.id === compId
                              );
                              setExcelData((prev) =>
                                prev.map((r, i) =>
                                  i === index
                                    ? {
                                        ...r,
                                        mycomId: compId,
                                        myCompany: matched?.companyName || "",
                                      }
                                    : r
                                )
                              );
                            }}
                            className={`w-full p-2 rounded-lg text-xs bg-white focus:ring-2 focus:ring-[#F96176] focus:border-transparent font-medium shadow-sm ${
                              missingCompany
                                ? "border-2 border-rose-500 bg-rose-50 text-rose-800"
                                : "border border-gray-300"
                            }`}
                          >
                            <option value="">Select Company *</option>
                            {myCompaniesList.map((comp) => (
                              <option key={comp.id} value={comp.id}>
                                {comp.companyName}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          {String(row.vin || "—")}
                        </td>
                        <td className="px-4 py-3">
                          {String(row.licensePlate || "—")}
                        </td>
                        <td className="px-4 py-3">{String(row.year || "—")}</td>
                        <td className="px-4 py-3">
                          {row.currentMiles
                            ? `${row.currentMiles} mi`
                            : row.hoursReading
                            ? `${row.hoursReading} hrs`
                            : "—"}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(index)}
                            title="Remove row from import"
                            className="p-2 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <FaTrash size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Button
            onClick={handleUpload}
            disabled={
              isSaving ||
              isPreChecking ||
              excelData.length === 0 ||
              invalidRowCount > 0
            }
            className="w-full bg-[#F96176] hover:bg-[#e05064] disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed text-white py-3 text-lg font-semibold cursor-pointer"
          >
            {isPreChecking
              ? "Checking for Existing Vehicles..."
              : isSaving
              ? "Saving & Uploading Vehicles..."
              : invalidRowCount > 0
              ? `Fix ${invalidRowCount} Error(s) to Enable Upload & Save`
              : `Upload & Save ${excelData.length} Vehicles`}
          </Button>
        </>
      )}

      {uploadErrors.length > 0 && (
        <Card className="p-4 mt-6 border-red-200 bg-red-50">
          <h2 className="text-xl font-bold mb-4 text-red-600">Upload Errors</h2>
          <div className="space-y-2">
            {uploadErrors.map((error, index) => (
              <p key={index} className="text-red-600 text-sm">
                • {error}
              </p>
            ))}
          </div>
        </Card>
      )}

      {/* Overwrite Confirmation Modal */}
      <Modal
        show={showOverwriteModal}
        onClose={() => setShowOverwriteModal(false)}
      >
        <div className="p-6 max-w-2xl">
          <div className="flex items-center gap-3 mb-4 text-amber-600">
            <div className="p-3 bg-amber-100 rounded-full">
              <FaExclamationTriangle className="text-2xl text-amber-600" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-gray-900">
                Existing Vehicle(s) Found
              </h3>
              <p className="text-sm text-gray-500">
                {existingMatches.length} vehicle(s) from your file already exist
                in your account.
              </p>
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 mb-4 text-sm text-amber-900">
            <p className="font-semibold mb-1">
              Do you want to overwrite and update the existing vehicle details?
            </p>
            <p className="text-xs text-amber-800">
              Confirming will update their specifications (My Company, Engine,
              Miles/Hours, Services) with the new details from this Excel file.
            </p>
          </div>

          <div className="max-h-60 overflow-y-auto border rounded-lg mb-6 shadow-xs">
            <table className="min-w-full divide-y divide-gray-200 text-xs">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">
                    Row
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">
                    Vehicle #
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">
                    Type
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">
                    Company
                  </th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-600">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {existingMatches.map((m, idx) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="px-3 py-2 text-gray-500">{m.rowNumber}</td>
                    <td className="px-3 py-2 font-bold text-gray-800">
                      {m.vehicleNumber}
                    </td>
                    <td className="px-3 py-2 text-gray-600">{m.vehicleType}</td>
                    <td className="px-3 py-2 text-gray-600">
                      {m.newMyCompany || m.companyName || "—"}
                    </td>
                    <td className="px-3 py-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                        Will Overwrite
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-3">
            <Button
              variant="outline"
              onClick={() => setShowOverwriteModal(false)}
              className="px-4 py-2 text-gray-700 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              onClick={() => executeUpload(true)}
              className="bg-[#F96176] hover:bg-[#e05064] text-white px-5 py-2 font-semibold flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <FaCheck size={14} /> Yes, Overwrite & Import All
            </Button>
          </div>
        </div>
      </Modal>

      <Modal show={showInstructions} onClose={() => setShowInstructions(false)}>
        <div className="p-6 text-center">
          <h3 className="text-lg font-bold mb-4 text-gray-900">
            Select Vehicle Template
          </h3>
          <div className="flex flex-col items-center gap-3">
            <Button
              asChild
              className="w-full max-w-xs justify-center bg-[#58BB87] hover:bg-[#49a976] text-white font-bold shadow-md py-5 rounded-xl"
            >
              <Link href={sampleFiles.truck} download>
                <FaFileDownload className="mr-2 animate-bounce" />
                Truck Template
              </Link>
            </Button>
            <Button
              asChild
              className="w-full max-w-xs justify-center bg-[#F96176] hover:bg-[#e05064] text-white font-bold shadow-md py-5 rounded-xl"
            >
              <Link href={sampleFiles.trailer} download>
                <FaFileDownload className="mr-2 animate-bounce" />
                Trailer Template
              </Link>
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
