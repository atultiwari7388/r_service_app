"use client";

import React, { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  collection,
  getDocs,
  updateDoc,
  doc,
  getDoc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContexts";
import MainLayout from "@/components/layout/MainLayout";
import toast from "react-hot-toast";
import {
  Truck,
  ArrowLeft,
  RefreshCw,
  Building2,
  CheckCircle2,
  Plus,
  Hash,
  Gauge,
  Calendar,
  Fingerprint,
  BadgeInfo,
} from "lucide-react";
import { FLEET_VEHICLE_TYPES } from "@/lib/constants";
import { isTeamMemberProfile } from "@/lib/jobWorkflow";

interface CompanyOption {
  id: string;
  companyName: string;
  isDefault: boolean;
}

export default function EditVehiclePage() {
  const params = useParams();
  const router = useRouter();
  const auth = useAuth();
  const user = auth?.user;
  const mechanicProfile = auth?.mechanicProfile;

  const vId = params?.vId as string;
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State matching AddVehiclePage & mobile AddEditVehicleScreen
  const [vehicleNumber, setVehicleNumber] = useState<string>("");
  const [selectedVehicleType, setSelectedVehicleType] =
    useState<string>("Service Truck");
  const [myCompaniesList, setMyCompaniesList] = useState<CompanyOption[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState<boolean>(true);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>("");
  const [selectedCompanyName, setSelectedCompanyName] = useState<string>("");

  const [engineName, setEngineName] = useState<string>("");
  const [year, setYear] = useState<string>("");
  const [licensePlate, setLicensePlate] = useState<string>("");
  const [vin, setVin] = useState<string>("");
  const [currentReading, setCurrentReading] = useState<string>("");
  const [active, setActive] = useState<boolean>(true);

  const isMember = isTeamMemberProfile(mechanicProfile);
  const effectiveMechanicId =
    isMember && mechanicProfile?.ownerId ? mechanicProfile.ownerId : user?.uid;

  // 1. Load workshop companies matching AddVehiclePage
  useEffect(() => {
    if (!effectiveMechanicId) {
      setLoadingCompanies(false);
      return;
    }

    const fetchMyCompanies = async () => {
      setLoadingCompanies(true);
      try {
        const snap = await getDocs(
          collection(db, "Mechanics", effectiveMechanicId, "myCompanies")
        );
        const list: CompanyOption[] = [];

        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const name = String(data.companyName || "").trim();
          if (name && data.isActive !== false) {
            list.push({
              id: docSnap.id,
              companyName: name,
              isDefault: Boolean(data.isDefault),
            });
          }
        });

        setMyCompaniesList(list);
      } catch (err) {
        console.error("Error fetching myCompanies:", err);
      } finally {
        setLoadingCompanies(false);
      }
    };

    fetchMyCompanies();
  }, [effectiveMechanicId]);

  // 2. Load existing vehicle data
  useEffect(() => {
    if (!effectiveMechanicId || !vId) {
      setLoadingInitial(false);
      return;
    }

    const loadVehicle = async () => {
      try {
        const docRef = doc(db, "Mechanics", effectiveMechanicId, "Vehicles", vId);
        const snap = await getDoc(docRef);
        if (snap.exists()) {
          const data = snap.data();
          setVehicleNumber(String(data.vehicleNumber || ""));
          setSelectedVehicleType(String(data.vehicleType || "Service Truck"));
          setSelectedCompanyId(String(data.mycomId || ""));
          setSelectedCompanyName(
            String(data.myCompany || data.companyName || "")
          );
          setEngineName(String(data.engineName || ""));
          setYear(String(data.year || ""));
          setLicensePlate(String(data.licensePlate || ""));
          setVin(String(data.vin || ""));
          setCurrentReading(
            String(data.currentReading || data.currentMiles || "")
          );
          setActive(data.active !== false);
        } else {
          toast.error("Vehicle record not found");
        }
      } catch (err) {
        console.error("Error loading vehicle:", err);
        toast.error("Failed to load vehicle record");
      } finally {
        setLoadingInitial(false);
      }
    };

    loadVehicle();
  }, [effectiveMechanicId, vId]);

  // Sync company selection if loaded vehicle only stored myCompany name without mycomId
  useEffect(() => {
    if (!selectedCompanyId && selectedCompanyName && myCompaniesList.length > 0) {
      const matched = myCompaniesList.find(
        (c) =>
          c.companyName.trim().toLowerCase() ===
          selectedCompanyName.trim().toLowerCase()
      );
      if (matched) {
        setSelectedCompanyId(matched.id);
      }
    }
  }, [selectedCompanyId, selectedCompanyName, myCompaniesList]);

  const vehicleTypeOptions: string[] =
    !selectedVehicleType ||
    (FLEET_VEHICLE_TYPES as readonly string[]).includes(selectedVehicleType)
      ? [...FLEET_VEHICLE_TYPES]
      : [selectedVehicleType, ...FLEET_VEHICLE_TYPES];

  // Submit Update matching AddVehiclePage schema
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!effectiveMechanicId || !vId) {
      toast.error("Unauthorized");
      return;
    }

    const trimmedNumber = vehicleNumber.trim();
    if (!trimmedNumber) {
      toast.error("Vehicle / Unit Number is required");
      return;
    }

    if (!selectedVehicleType) {
      toast.error("Vehicle Type is required");
      return;
    }

    setIsSubmitting(true);

    try {
      const vehiclesRef = collection(
        db,
        "Mechanics",
        effectiveMechanicId,
        "Vehicles"
      );

      // Prevent duplicate vehicleNumber with another vehicle in the fleet
      const existing = await getDocs(
        query(vehiclesRef, where("vehicleNumber", "==", trimmedNumber))
      );
      const duplicateDoc = existing.docs.find((d) => d.id !== vId);
      if (duplicateDoc) {
        toast.error(`Vehicle with number ${trimmedNumber} already exists.`);
        setIsSubmitting(false);
        return;
      }

      const trimmedCompany = selectedCompanyName.trim();
      const docRef = doc(db, "Mechanics", effectiveMechanicId, "Vehicles", vId);
      await updateDoc(docRef, {
        vehicleNumber: trimmedNumber,
        vehicleType: selectedVehicleType,
        companyName: trimmedCompany,
        myCompany: trimmedCompany,
        mycomId: selectedCompanyId || null,
        engineName: engineName.trim(),
        vin: vin.trim(),
        licensePlate: licensePlate.trim(),
        year: year.trim(),
        currentReading: currentReading.trim(),
        currentMiles: currentReading.trim(),
        active,
        updatedAt: serverTimestamp(),
      });

      toast.success("Vehicle updated successfully!");
      router.push("/account/my-vehicles");
    } catch (err: any) {
      console.error("Error updating vehicle:", err);
      toast.error(err?.message || "Failed to update vehicle");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <MainLayout>
      <div className="py-8 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto space-y-6">
        {/* Back Link + Header */}
        <div>
          <Link
            href="/account/my-vehicles"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-[#F96176] transition mb-3 cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back to My Vehicles</span>
          </Link>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F96176]">
            <Truck size={14} />
            <span>Workshop Service Fleet</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mt-1">
            Edit Fleet Vehicle
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            Update service truck, heavy-duty rig, or trailer unit details and availability.
          </p>
        </div>

        {loadingInitial ? (
          <div className="py-24 text-center text-gray-400 flex flex-col items-center justify-center gap-3">
            <RefreshCw size={26} className="animate-spin text-[#F96176]" />
            <span className="text-xs font-semibold text-gray-500">
              Loading vehicle information...
            </span>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-gray-200 shadow-xs p-6 sm:p-8">
            <form onSubmit={handleSubmit} className="space-y-5 text-xs">
              {/* 1. Vehicle / Unit Number */}
              <div>
                <label className="block text-gray-700 font-bold mb-1.5">
                  Vehicle / Unit Number <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Hash
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#F96176]"
                  />
                  <input
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    placeholder="e.g. Unit #104 or Truck-03"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-hidden focus:border-[#F96176] font-semibold"
                    required
                  />
                </div>
              </div>

              {/* 2. Vehicle Type Dropdown */}
              <div>
                <label className="block text-gray-700 font-bold mb-1.5">
                  Vehicle Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedVehicleType}
                  onChange={(e) => setSelectedVehicleType(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-hidden focus:border-[#F96176] font-medium"
                  required
                >
                  {vehicleTypeOptions.map((typeOption) => (
                    <option key={typeOption} value={typeOption}>
                      {typeOption}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Assign to Company */}
              {(loadingCompanies || myCompaniesList.length > 0) && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-gray-700 font-bold">
                      Assign to Company
                    </label>
                    <Link
                      href="/my-companies"
                      className="text-xs font-bold text-[#F96176] hover:underline flex items-center gap-1"
                    >
                      <Plus size={12} />
                      <span>Manage My Companies</span>
                    </Link>
                  </div>

                  {loadingCompanies ? (
                    <div className="py-3 flex items-center gap-2 text-gray-400">
                      <RefreshCw size={14} className="animate-spin text-[#F96176]" />
                      <span>Loading companies...</span>
                    </div>
                  ) : (
                    <div className="flex gap-2 items-center">
                      <select
                        value={selectedCompanyId}
                        onChange={(e) => {
                          const compId = e.target.value;
                          setSelectedCompanyId(compId);
                          const matched = myCompaniesList.find(
                            (c) => c.id === compId
                          );
                          setSelectedCompanyName(matched?.companyName || "");
                        }}
                        className="w-full px-4 py-3 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 bg-white focus:outline-hidden focus:border-[#F96176] font-medium"
                      >
                        <option value="">Select Company</option>
                        {myCompaniesList.map((comp) => (
                          <option key={comp.id} value={comp.id}>
                            {comp.companyName}
                            {comp.isDefault ? " (Default)" : ""}
                          </option>
                        ))}
                      </select>
                      <Link
                        href="/my-companies"
                        title="Add / Manage Companies"
                        className="p-3 bg-rose-50 border border-rose-200 hover:bg-[#F96176] hover:text-white text-[#F96176] rounded-xl transition-colors shrink-0 flex items-center justify-center h-[46px] w-[46px] cursor-pointer"
                      >
                        <Building2 size={18} />
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {/* 4. Make / Model & Engine */}
              <div>
                <label className="block text-gray-700 font-bold mb-1.5">
                  Make / Model &amp; Engine
                </label>
                <div className="relative">
                  <Truck
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#F96176]"
                  />
                  <input
                    type="text"
                    value={engineName}
                    onChange={(e) => setEngineName(e.target.value)}
                    placeholder="e.g. Peterbilt 579 - Cummins X15"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-hidden focus:border-[#F96176]"
                  />
                </div>
              </div>

              {/* 5. Year & License Plate */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-700 font-bold mb-1.5">
                    Year
                  </label>
                  <div className="relative">
                    <Calendar
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#F96176]"
                    />
                    <input
                      type="number"
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      placeholder="e.g. 2023"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-hidden focus:border-[#F96176]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-gray-700 font-bold mb-1.5">
                    License Plate
                  </label>
                  <div className="relative">
                    <BadgeInfo
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#F96176]"
                    />
                    <input
                      type="text"
                      value={licensePlate}
                      onChange={(e) => setLicensePlate(e.target.value)}
                      placeholder="e.g. 7XYZ99"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-hidden focus:border-[#F96176]"
                    />
                  </div>
                </div>
              </div>

              {/* 6. Vehicle Identification Number (VIN) */}
              <div>
                <label className="block text-gray-700 font-bold mb-1.5">
                  Vehicle Identification Number (VIN)
                </label>
                <div className="relative">
                  <Fingerprint
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#F96176]"
                  />
                  <input
                    type="text"
                    value={vin}
                    onChange={(e) => setVin(e.target.value)}
                    placeholder="17-character VIN number"
                    maxLength={17}
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-hidden focus:border-[#F96176]"
                  />
                </div>
              </div>

              {/* 7. Current Mileage / Odometer Reading */}
              <div>
                <label className="block text-gray-700 font-bold mb-1.5">
                  Current Mileage / Odometer Reading
                </label>
                <div className="relative">
                  <Gauge
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#F96176]"
                  />
                  <input
                    type="number"
                    value={currentReading}
                    onChange={(e) => setCurrentReading(e.target.value)}
                    placeholder="e.g. 142500 mi"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-900 focus:outline-hidden focus:border-[#F96176]"
                  />
                </div>
              </div>

              {/* 8. Vehicle Active & Available Switch */}
              <div className="p-4 rounded-2xl border border-gray-200 bg-gray-50/70 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs sm:text-sm font-bold text-gray-900">
                    Vehicle Active &amp; Available
                  </div>
                  <p className="text-[11px] sm:text-xs text-gray-500 mt-0.5">
                    Can be dispatched and assigned to technicians
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  onClick={() => setActive((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    active ? "bg-[#58BB87]" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                      active ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-6 border-t border-gray-100">
                <Link
                  href="/account/my-vehicles"
                  className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 font-semibold hover:bg-gray-50 transition cursor-pointer"
                >
                  Cancel
                </Link>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 rounded-xl bg-[#F96176] hover:bg-[#e0485d] text-white font-bold transition shadow-xs hover:shadow-md disabled:opacity-60 flex items-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={15} />
                      <span>Update Vehicle</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
