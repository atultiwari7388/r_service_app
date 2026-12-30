"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import { useAuth } from "@/contexts/AuthContexts";
import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  addDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { useLoadScript } from "@react-google-maps/api";
import usePlacesAutocomplete, { getGeocode } from "use-places-autocomplete";
import { HashLoader } from "react-spinners";
import toast from "react-hot-toast";
import Link from "next/link";
import {
  FaBuilding,
  FaPlus,
  FaEllipsisV,
  FaCheckCircle,
  FaEdit,
  FaMapMarkerAlt,
  FaTimes,
  FaPauseCircle,
  FaPlayCircle,
  FaTruck,
} from "react-icons/fa";
import { CompanyType } from "@/types/types";
import {
  formatAddress,
  formatCity,
  formatState,
  formatCountry,
  composeFormattedAddress,
} from "@/utils/formatAddress";
import {
  SUPPORTED_COUNTRIES,
  COUNTRY_REGISTRATION_FIELDS,
  normalizeCountry,
  ALL_COUNTRY_REGISTRATION_KEYS,
  CountryRegistrationFieldKey,
} from "@/utils/countryFields";

const GOOGLE_LIBRARIES: "places"[] = ["places"];

const COUNTRY_OPTIONS = [...SUPPORTED_COUNTRIES];

// In-memory cache to avoid duplicate Geocoding API calls across the session
const myCompaniesGeocodeCache = new Map<string, google.maps.GeocoderResult[]>();

interface AddressAutocompleteInputProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onAddressSelect: (details: {
    address: string;
    city: string;
    state: string;
    country: string;
    postalCode?: string;
  }) => void;
  disabled?: boolean;
}

const AddressAutocompleteInput: React.FC<AddressAutocompleteInputProps> = ({
  value,
  onChange,
  onAddressSelect,
  disabled,
}) => {
  /*
  // Google Places Autocomplete disabled here (active only on Registration and Find Mechanic)
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const {
    ready,
    suggestions: { status, data },
    setValue: setPlacesValue,
    clearSuggestions,
  } = usePlacesAutocomplete({
    requestOptions: {
      componentRestrictions: { country: ["us", "ca", "gb", "au", "mx"] },
    },
    debounce: 650,
    cache: 86400,
    defaultValue: value,
  });

  // Sync external value
  useEffect(() => {
    setPlacesValue(value, false);
  }, [value, setPlacesValue]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    onChange(e);
    if (val.trim().length < 3) {
      setPlacesValue(val, false);
      clearSuggestions();
      setShowDropdown(false);
    } else {
      setPlacesValue(val, true);
      setShowDropdown(true);
    }
  };

  const handleSelect = async (description: string) => {
    setShowDropdown(false);
    clearSuggestions();
    setPlacesValue(description, false);

    try {
      let results = myCompaniesGeocodeCache.get(description);
      if (!results) {
        results = await getGeocode({ address: description });
        if (results && results.length > 0) {
          myCompaniesGeocodeCache.set(description, results);
        }
      }
      if (results && results[0]) {
        const components = results[0].address_components;
        let streetNumber = "";
        let route = "";
        let city = "";
        let state = "";
        let country = "";
        let postalCode = "";

        components.forEach((c) => {
          const types = c.types;
          if (types.includes("street_number")) {
            streetNumber = c.long_name;
          }
          if (types.includes("route")) {
            route = c.long_name;
          }
          if (
            types.includes("locality") ||
            types.includes("sublocality") ||
            types.includes("postal_town")
          ) {
            city = c.long_name;
          }
          if (types.includes("administrative_area_level_1")) {
            state = c.short_name; // e.g. "TX", "CA"
          }
          if (types.includes("country")) {
            if (c.short_name === "US" || c.long_name === "United States") {
              country = "USA";
            } else if (c.short_name === "CA" || c.long_name === "Canada") {
              country = "Canada";
            } else if (c.short_name === "GB" || c.long_name === "United Kingdom") {
              country = "UK";
            } else if (c.short_name === "AU" || c.long_name === "Australia") {
              country = "Australia";
            } else if (c.short_name === "MX" || c.long_name === "Mexico") {
              country = "Mexico";
            } else {
              country = c.long_name;
            }
          }
          if (types.includes("postal_code")) {
            postalCode = c.long_name;
          }
        });

        const fullStreet = streetNumber
          ? `${streetNumber} ${route}`
          : route || description.split(",")[0];

        onAddressSelect({
          address: fullStreet || description,
          city,
          state,
          country,
          postalCode,
        });
      }
    } catch (err) {
      console.error("Geocoding failed:", err);
      onAddressSelect({
        address: description,
        city: "",
        state: "",
        country: "",
        postalCode: "",
      });
    }
  };
  */

  return (
    <div className="relative rounded-lg shadow-sm">
      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
        <FaMapMarkerAlt className="text-sm" />
      </div>
      <input
        type="text"
        id="address"
        name="address"
        placeholder="Enter street address manually (e.g. 123 Main St)"
        value={value}
        onChange={onChange}
        disabled={disabled}
        className="block w-full pl-10 pr-3.5 py-2.5 bg-gray-50 border border-gray-300 rounded-lg text-sm text-gray-900 focus:ring-2 focus:ring-[#F96176] focus:border-transparent transition"
        required
      />

      {/* Autocomplete Dropdown commented out - user types address manually */}
      {/*
      {showDropdown && status === "OK" && data.length > 0 && (
        <ul className="absolute z-50 left-0 right-0 mt-1.5 bg-white border border-gray-200 rounded-xl shadow-xl max-h-60 overflow-y-auto divide-y divide-gray-100">
          {data.map(({ place_id, description, structured_formatting }) => (
            <li
              key={place_id}
              onClick={() => handleSelect(description)}
              className="px-4 py-2.5 hover:bg-red-50/60 cursor-pointer flex items-start gap-2.5 text-xs transition"
            >
              <FaMapMarkerAlt className="text-[#F96176] mt-0.5 shrink-0 text-sm" />
              <div className="flex flex-col text-left">
                <span className="font-bold text-gray-900">
                  {structured_formatting?.main_text || description}
                </span>
                <span className="text-gray-500 text-[11px]">
                  {structured_formatting?.secondary_text || ""}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      */}
    </div>
  );
};

interface CompanyFormData {
  companyName: string;
  dot: string;
  mc: string;
  nsc: string;
  cvor: string;
  nir: string;
  cbsa: string;
  rfc: string;
  ftp: string;
  voln: string;
  abn: string;
  hva: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode?: string;
  isDefault: boolean;
  isActive: boolean;
}

const initialFormData: CompanyFormData = {
  companyName: "",
  dot: "",
  mc: "",
  nsc: "",
  cvor: "",
  nir: "",
  cbsa: "",
  rfc: "",
  ftp: "",
  voln: "",
  abn: "",
  hva: "",
  address: "",
  city: "",
  state: "",
  country: "USA",
  postalCode: "",
  isDefault: false,
  isActive: true,
};

export default function MyCompaniesPage() {
  const {
    user,
    userData: authUserData,
    effectiveOwnerId: authEffectiveOwnerId,
  } = useAuth() || { user: null };
  const [companies, setCompanies] = useState<CompanyType[]>([]);
  const [loading, setLoading] = useState(true);
  const [effectiveUserId, setEffectiveUserId] = useState<string>("");
  const [userRole, setUserRole] = useState<string>("");
  const [vehicleCountByCompanyId, setVehicleCountByCompanyId] = useState<
    Record<string, number>
  >({});
  // For Staff (Manager / Accountant) - map of assigned vehicle numbers per company
  const [staffVehiclesByCompany, setStaffVehiclesByCompany] = useState<
    Record<string, string[]>
  >({});

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [formData, setFormData] = useState<CompanyFormData>(initialFormData);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Load Google Maps Places script
  const { isLoaded } = useLoadScript({
    googleMapsApiKey:
      process.env.NEXT_PUBLIC_GOOGLE_API_KEY ||
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
      "",
    libraries: GOOGLE_LIBRARIES,
  });

  // Open action dropdown tracking
  const [activeDropdownId, setActiveDropdownId] = useState<string | null>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = () => setActiveDropdownId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  // Determine effectiveUserId immediately from AuthContext when available
  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }

    if (authUserData) {
      setUserRole(authUserData.role || "");
      setEffectiveUserId(authEffectiveOwnerId || user.uid);
      return;
    }

    const resolveEffectiveUser = async () => {
      try {
        const userDoc = await getDoc(doc(db, "Users", user.uid));
        if (userDoc.exists()) {
          const data = userDoc.data();
          const role = data.role || "";
          setUserRole(role);
          if (role !== "Owner" && data.createdBy) {
            setEffectiveUserId(data.createdBy);
          } else {
            setEffectiveUserId(user.uid);
          }
        } else {
          setEffectiveUserId(user.uid);
        }
      } catch (error) {
        console.error("Error resolving effective user:", error);
        setEffectiveUserId(user.uid);
      }
    };

    resolveEffectiveUser();
  }, [user?.uid, authUserData, authEffectiveOwnerId]);

  // Real-time listener for companies & vehicles
  useEffect(() => {
    if (!effectiveUserId) return;

    setLoading(true);
    const companiesRef = collection(db, "Users", effectiveUserId, "myCompanies");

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
            nsc: data.nsc || "",
            cvor: data.cvor || "",
            nir: data.nir || "",
            cbsa: data.cbsa || "",
            rfc: data.rfc || "",
            ftp: data.ftp || "",
            voln: data.voln || "",
            abn: data.abn || "",
            hva: data.hva || "",
            address: data.address || "",
            city: data.city || "",
            state: data.state || "",
            country: data.country || "",
            postalCode: data.postalCode || "",
            isDefault: Boolean(data.isDefault),
            isActive: data.isActive !== false, // default to true if undefined
            created_at: data.created_at,
            updated_at: data.updated_at,
          });
        });
        setCompanies(loaded);
        setLoading(false);
      },
      (error) => {
        console.error("Error fetching companies:", error);
        toast.error("Failed to load companies");
        setLoading(false);
      }
    );

    // Listen to vehicles
    // If Manager, Accountant, or SubOwner, fetch from Users/{user.uid}/Vehicles to get their assigned vehicles
    const isAssignedView = ["manager", "accountant", "subowner", "coowner", "co-owner"].includes(
      userRole?.toLowerCase() || ""
    );
    const vehiclesTargetUid = isAssignedView ? user?.uid : effectiveUserId;

    if (!vehiclesTargetUid) return;

    const vehiclesRef = collection(db, "Users", vehiclesTargetUid, "Vehicles");
    const unsubscribeVehicles = onSnapshot(vehiclesRef, (snapshot) => {
      const counts: Record<string, number> = {};
      const staffVehicles: Record<string, string[]> = {};

      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const comId = data.mycomId;
        const comName = (data.myCompany || "").toString().trim();
        const fallbackName = (data.companyName || "").toString().trim();
        const resolvedName = comName || fallbackName;
        const vehicleNum = (data.vehicleNumber || "").toString().trim();

        if (comId) {
          counts[comId] = (counts[comId] || 0) + 1;
        } else if (resolvedName) {
          const lower = resolvedName.toLowerCase();
          counts[lower] = (counts[lower] || 0) + 1;
        }

        if (isAssignedView && vehicleNum) {
          const key = comId || (resolvedName ? resolvedName.toLowerCase() : "unassigned");
          if (!staffVehicles[key]) {
            staffVehicles[key] = [];
          }
          if (!staffVehicles[key].includes(vehicleNum)) {
            staffVehicles[key].push(vehicleNum);
          }

          // Also map by company name if comId exists so lookup by either works
          if (resolvedName) {
            const nameKey = resolvedName.toLowerCase();
            if (!staffVehicles[nameKey]) {
              staffVehicles[nameKey] = [];
            }
            if (!staffVehicles[nameKey].includes(vehicleNum)) {
              staffVehicles[nameKey].push(vehicleNum);
            }
          }
        }
      });

      setVehicleCountByCompanyId(counts);
      if (isAssignedView) {
        setStaffVehiclesByCompany(staffVehicles);
      }
    });

    return () => {
      unsubscribeCompanies();
      unsubscribeVehicles();
    };
  }, [effectiveUserId, userRole, user?.uid]);

  // Sort companies: Default first, then A to Z
  // If staff or SubOwner, filter only companies that have assigned vehicles
  const sortedCompanies = useMemo(() => {
    const isAssignedView = ["manager", "accountant", "subowner", "coowner", "co-owner"].includes(
      userRole?.toLowerCase() || ""
    );
    let list = [...companies];

    if (isAssignedView) {
      list = list.filter((comp) => {
        const byId = staffVehiclesByCompany[comp.id];
        const byName = staffVehiclesByCompany[comp.companyName.trim().toLowerCase()];
        return (byId && byId.length > 0) || (byName && byName.length > 0);
      });
    }

    return list.sort((a, b) => {
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      return a.companyName.localeCompare(b.companyName);
    });
  }, [companies, userRole, staffVehiclesByCompany]);

  const handleOpenAddModal = () => {
    setEditingCompanyId(null);
    setFormData(initialFormData);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (company: CompanyType) => {
    setEditingCompanyId(company.id);
    setFormData({
      companyName: company.companyName,
      dot: company.dot || "",
      mc: company.mc || "",
      nsc: company.nsc || "",
      cvor: company.cvor || "",
      nir: company.nir || "",
      cbsa: company.cbsa || "",
      rfc: company.rfc || "",
      ftp: company.ftp || "",
      voln: company.voln || "",
      abn: company.abn || "",
      hva: company.hva || "",
      address: company.address || "",
      city: company.city || "",
      state: company.state || "",
      country: company.country ? normalizeCountry(company.country) : "USA",
      postalCode: company.postalCode || "",
      isDefault: company.isDefault,
      isActive: company.isActive,
    });
    setIsModalOpen(true);
  };

  const handleFormChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;
    if (type === "checkbox") {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleAddressSelect = (details: {
    address: string;
    city: string;
    state: string;
    country: string;
    postalCode?: string;
  }) => {
    setFormData((prev) => ({
      ...prev,
      address: details.address ? formatAddress(details.address) : prev.address,
      city: details.city ? formatCity(details.city) : prev.city,
      state: details.state ? formatState(details.state) : prev.state,
      country: details.country
        ? formatCountry(normalizeCountry(details.country))
        : prev.country || "USA",
      postalCode: details.postalCode || prev.postalCode,
    }));
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId) {
      toast.error("User not authenticated");
      return;
    }

    if (userRole !== "Owner") {
      toast.error("Only the account owner can add or edit companies.");
      return;
    }

    if (!formData.companyName.trim()) {
      toast.error("Company Name is required");
      return;
    }

    if (!formData.address.trim()) {
      toast.error("Address is required");
      return;
    }

    if (!formData.city.trim()) {
      toast.error("City is required");
      return;
    }

    if (!formData.state.trim()) {
      toast.error("State is required");
      return;
    }

    if (!formData.country.trim()) {
      toast.error("Country is required");
      return;
    }

    setIsSubmitting(true);

    try {
      const companiesRef = collection(db, "Users", effectiveUserId, "myCompanies");
      const existingSnapshot = await getDocs(companiesRef);
      const isFirstCompany = existingSnapshot.empty;
      const makeDefault = formData.isDefault || isFirstCompany;

      // If makeDefault is true, unmark all other companies
      if (makeDefault) {
        const batch = writeBatch(db);
        existingSnapshot.docs.forEach((docSnap) => {
          if (docSnap.id !== editingCompanyId) {
            batch.update(docSnap.ref, { isDefault: false });
          }
        });
        await batch.commit();
      }

      const formattedAddress = formatAddress(formData.address);
      const formattedCity = formatCity(formData.city);
      const formattedState = formatState(formData.state);
      const formattedCountry = formatCountry(formData.country);

      const payload = {
        companyName: formData.companyName.trim(),
        dot: formData.dot.trim(),
        mc: formData.mc.trim(),
        nsc: formData.nsc.trim(),
        cvor: formData.cvor.trim(),
        nir: formData.nir.trim(),
        cbsa: formData.cbsa.trim(),
        rfc: formData.rfc.trim(),
        ftp: formData.ftp.trim(),
        voln: formData.voln.trim(),
        abn: formData.abn.trim(),
        hva: formData.hva.trim(),
        address: formattedAddress,
        city: formattedCity,
        state: formattedState,
        country: formattedCountry,
        postalCode: (formData.postalCode || "").trim(),
        isDefault: makeDefault,
        isActive: formData.isActive,
        updated_at: serverTimestamp(),
      };

      if (editingCompanyId) {
        await updateDoc(
          doc(db, "Users", effectiveUserId, "myCompanies", editingCompanyId),
          payload
        );
        toast.success("Company updated successfully!");
      } else {
        await addDoc(companiesRef, {
          ...payload,
          created_at: serverTimestamp(),
        });
        toast.success("Company added successfully!");
      }

      // Sync root user document if default
      if (makeDefault) {
        await updateDoc(doc(db, "Users", effectiveUserId), {
          companyName: formData.companyName.trim(),
          dot: formData.dot.trim(),
          mc: formData.mc.trim(),
          nsc: formData.nsc.trim(),
          cvor: formData.cvor.trim(),
          nir: formData.nir.trim(),
          cbsa: formData.cbsa.trim(),
          rfc: formData.rfc.trim(),
          ftp: formData.ftp.trim(),
          voln: formData.voln.trim(),
          abn: formData.abn.trim(),
          hva: formData.hva.trim(),
          address: formattedAddress,
          city: formattedCity,
          state: formattedState,
          country: formattedCountry,
          postalCode: (formData.postalCode || "").trim(),
          updated_at: new Date(),
        });
      }

      setIsModalOpen(false);
    } catch (error) {
      console.error("Error saving company:", error);
      toast.error("Failed to save company");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetAsDefault = async (company: CompanyType) => {
    if (!effectiveUserId) return;

    if (userRole !== "Owner") {
      toast.error("Only the account owner can set the default company.");
      return;
    }

    try {
      const companiesRef = collection(db, "Users", effectiveUserId, "myCompanies");
      const existingSnapshot = await getDocs(companiesRef);
      const batch = writeBatch(db);

      existingSnapshot.docs.forEach((docSnap) => {
        batch.update(docSnap.ref, { isDefault: docSnap.id === company.id });
      });

      await batch.commit();

      // Sync root user document
      await updateDoc(doc(db, "Users", effectiveUserId), {
        companyName: company.companyName,
        dot: company.dot || "",
        mc: company.mc || "",
        nsc: company.nsc || "",
        cvor: company.cvor || "",
        nir: company.nir || "",
        cbsa: company.cbsa || "",
        rfc: company.rfc || "",
        ftp: company.ftp || "",
        voln: company.voln || "",
        abn: company.abn || "",
        hva: company.hva || "",
        address: company.address || "",
        city: company.city || "",
        state: company.state || "",
        country: company.country || "",
        postalCode: company.postalCode || "",
        updated_at: new Date(),
      });

      toast.success(`${company.companyName} set as default company`);
    } catch (error) {
      console.error("Error setting default company:", error);
      toast.error("Failed to set default company");
    }
  };

  const handleToggleStatus = async (company: CompanyType) => {
    if (!effectiveUserId) return;

    if (userRole !== "Owner") {
      toast.error("Only the account owner can change company status.");
      return;
    }

    try {
      const newStatus = !company.isActive;
      await updateDoc(
        doc(db, "Users", effectiveUserId, "myCompanies", company.id),
        {
          isActive: newStatus,
          updated_at: serverTimestamp(),
        }
      );

      toast.success(
        newStatus
          ? `${company.companyName} marked as Active`
          : `${company.companyName} marked as Closed / Inactive`
      );
    } catch (error) {
      console.error("Error toggling company status:", error);
      toast.error("Failed to update status");
    }
  };

  if (!user) {
    return (
      <div className="container mx-auto px-6 py-12 text-center text-gray-700">
        Please log in to manage your companies.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-100 fixed top-0 left-0 z-50">
        <HashLoader color="#F96176" />
      </div>
    );
  }

  const isAssignedView = ["manager", "accountant", "subowner", "coowner", "co-owner"].includes(
    userRole?.toLowerCase() || ""
  );
  const isOwner = userRole === "Owner";

  return (
    <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 min-h-[calc(100vh-80px)]">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-6 mb-8 border-b border-gray-200 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 flex items-center gap-3">
            <FaBuilding className="text-[#F96176]" />
            {isAssignedView ? "Assigned Companies" : "My Companies"}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {isAssignedView
              ? "View companies associated with your assigned vehicles"
              : "Manage your company profiles, active status, DOT/MC credentials and dispatch entities"}
          </p>
        </div>

        {isOwner && (
          <button
            onClick={handleOpenAddModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#F96176] text-white text-sm font-semibold shadow hover:bg-[#e05065] transition-colors self-start sm:self-auto"
          >
            <FaPlus />
            Add Company
          </button>
        )}
      </div>

      {isAssignedView && (
        <div className="mb-6 p-3 bg-rose-50 border border-rose-200 rounded-lg text-[#F96176] text-sm flex items-center gap-2">
          <FaTruck className="shrink-0" />
          <span>Showing companies for vehicles currently assigned to your account.</span>
        </div>
      )}

      {/* Companies List */}
      {sortedCompanies.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center max-w-md mx-auto shadow-sm">
          <div className="w-16 h-16 bg-red-50 text-[#F96176] rounded-full flex items-center justify-center mx-auto mb-4 text-2xl">
            {isAssignedView ? <FaTruck /> : <FaBuilding />}
          </div>
          <h3 className="text-lg font-bold text-gray-900 mb-1">
            {isAssignedView
              ? "No Assigned Vehicles or Companies"
              : "No Companies Found"}
          </h3>
          <p className="text-sm text-gray-500 mb-6">
            {isAssignedView
              ? "There are currently no vehicles assigned to your account. Companies associated with your assigned vehicles will appear here."
              : "Add your primary or subsidiary logistics companies to assign them to vehicles and service records."}
          </p>
          {isOwner && (
            <button
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F96176] text-white text-sm font-semibold hover:bg-[#e05065] transition-colors"
            >
              <FaPlus />
              Add First Company
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedCompanies.map((company) => {
            const fullAddress = composeFormattedAddress({
              address: company.address,
              city: company.city,
              state: company.state,
              country: company.country,
            });

            const vehicleCount =
              vehicleCountByCompanyId[company.id] ??
              vehicleCountByCompanyId[company.companyName.trim().toLowerCase()] ??
              0;

            const assignedVehicles = isAssignedView
              ? staffVehiclesByCompany[company.id] ||
                staffVehiclesByCompany[company.companyName.trim().toLowerCase()] ||
                []
              : [];

            return (
              <div
                key={company.id}
                className={`bg-white rounded-xl border ${
                  company.isDefault && isOwner
                    ? "border-[#F96176] ring-1 ring-[#F96176]/30 shadow-md"
                    : "border-gray-200 shadow-sm hover:shadow-md"
                } p-5 transition-all relative flex flex-col justify-between`}
              >
                <div>
                  {/* Top Header Row */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`p-3 rounded-xl ${
                          company.isDefault && isOwner
                            ? "bg-[#F96176]/10 text-[#F96176]"
                            : "bg-gray-100 text-gray-700"
                        }`}
                      >
                        <FaBuilding className="text-xl" />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-gray-900 leading-snug">
                          {company.companyName}
                        </h3>
                        <div className="flex items-center gap-2 mt-1">
                          {/* Active / Closed Badge */}
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                              company.isActive
                                ? "bg-green-50 text-green-700 border border-green-200"
                                : "bg-orange-50 text-orange-700 border border-orange-200"
                            }`}
                          >
                            {company.isActive ? "Active" : "Closed"}
                          </span>

                          {/* Default Badge (Owner only) */}
                          {company.isDefault && isOwner && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-[#F96176]/10 text-[#F96176] border border-[#F96176]/30">
                              Default
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Dropdown Menu (Only for Owner) */}
                    {isOwner && (
                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveDropdownId(
                              activeDropdownId === company.id ? null : company.id
                            );
                          }}
                          className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition-colors"
                        >
                          <FaEllipsisV />
                        </button>

                        {activeDropdownId === company.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 mt-1 w-48 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-20 text-sm"
                          >
                            <Link
                              href={`/my-companies/vehicles/${company.id}`}
                              className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-gray-700"
                            >
                              <FaTruck className="text-[#F96176]" />
                              View Vehicles
                            </Link>

                            <button
                              onClick={() => {
                                setActiveDropdownId(null);
                                handleToggleStatus(company);
                              }}
                              className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-gray-700"
                            >
                              {company.isActive ? (
                                <>
                                  <FaPauseCircle className="text-orange-500" />
                                  Mark as Closed
                                </>
                              ) : (
                                <>
                                  <FaPlayCircle className="text-green-600" />
                                  Mark as Active
                                </>
                              )}
                            </button>

                            {!company.isDefault && (
                              <button
                                onClick={() => {
                                  setActiveDropdownId(null);
                                  handleSetAsDefault(company);
                                }}
                                className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-[#F96176]"
                              >
                                <FaCheckCircle />
                                Set as Default
                              </button>
                            )}

                            <button
                              onClick={() => {
                                setActiveDropdownId(null);
                                handleOpenEditModal(company);
                              }}
                              className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-gray-700"
                            >
                              <FaEdit />
                              Edit Company
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Country & Registration Badges */}
                  <div className="flex flex-wrap gap-2 my-3">
                    {company.country && (
                      <span className="inline-block px-2.5 py-1 bg-red-50 text-[#F96176] text-xs font-semibold rounded-md border border-[#F96176]/20">
                        {normalizeCountry(company.country)}
                      </span>
                    )}
                    {(() => {
                      const countryKey = normalizeCountry(company.country);
                      const fieldConfigs = COUNTRY_REGISTRATION_FIELDS[countryKey] || [];
                      const renderedBadges = fieldConfigs
                        .filter((f) => Boolean(company[f.key]))
                        .map((f) => (
                          <span
                            key={f.key}
                            className="inline-block px-2.5 py-1 bg-gray-100 text-gray-800 text-xs font-semibold rounded-md border border-gray-200"
                          >
                            {f.badgeLabel}: {company[f.key]}
                          </span>
                        ));

                      const otherKeys = ALL_COUNTRY_REGISTRATION_KEYS.filter(
                        (k) =>
                          !fieldConfigs.some((f) => f.key === k) &&
                          Boolean(company[k])
                      );
                      const otherBadges = otherKeys.map((k) => (
                        <span
                          key={k}
                          className="inline-block px-2.5 py-1 bg-gray-100 text-gray-800 text-xs font-semibold rounded-md border border-gray-200"
                        >
                          {k.toUpperCase()}: {company[k]}
                        </span>
                      ));

                      return [...renderedBadges, ...otherBadges];
                    })()}
                  </div>
                </div>

                {/* Footer Section */}
                <div>
                  {/* Assigned Vehicles (Manager / Accountant / SubOwner) */}
                  {isAssignedView && assignedVehicles.length > 0 && (
                    <div className="pt-3 mt-3 border-t border-gray-100">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700 mb-2">
                        <FaTruck className="text-[#F96176]" />
                        <span>Assigned Vehicles ({assignedVehicles.length})</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {assignedVehicles.map((vNum) => (
                          <span
                            key={vNum}
                            className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200"
                          >
                            {vNum}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Address Section */}
                  {fullAddress && (
                    <div className="pt-3 mt-3 border-t border-gray-100 flex items-start gap-2 text-xs text-gray-500">
                      <FaMapMarkerAlt className="mt-0.5 text-gray-400 shrink-0" />
                      <span className="line-clamp-2 leading-relaxed">{fullAddress}</span>
                    </div>
                  )}

                  {/* View Assigned Vehicles Button */}
                  <div className="pt-3 mt-3 border-t border-gray-100">
                    <Link
                      href={`/my-companies/vehicles/${company.id}`}
                      className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-gray-50 hover:bg-[#F96176]/10 border border-gray-200 hover:border-[#F96176]/30 text-xs font-semibold text-gray-700 hover:text-[#F96176] transition-all group"
                    >
                      <span className="flex items-center gap-2">
                        <FaTruck className="text-[#F96176] text-sm group-hover:scale-110 transition-transform" />
                        View Assigned Vehicles
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white group-hover:bg-[#F96176] text-gray-700 group-hover:text-white border border-gray-200 group-hover:border-[#F96176] transition-colors">
                        {isAssignedView
                          ? `${assignedVehicles.length} ${assignedVehicles.length === 1 ? "Vehicle" : "Vehicles"}`
                          : `${vehicleCount} ${vehicleCount === 1 ? "Vehicle" : "Vehicles"}`}
                      </span>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl relative my-8">
            <div className="flex items-center justify-between pb-4 border-b border-gray-200">
              <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <FaBuilding className="text-[#F96176]" />
                {editingCompanyId ? "Edit Company" : "Add New Company"}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100"
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSaveCompany} className="mt-4 space-y-4">
              {/* Company Name */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Company Name *
                </label>
                <input
                  type="text"
                  name="companyName"
                  value={formData.companyName}
                  onChange={handleFormChange}
                  placeholder="e.g. Apex Freight Logistics"
                  className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#F96176] focus:border-transparent bg-gray-50"
                  required
                />
              </div>

              {/* Country Select */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Country *
                </label>
                <select
                  name="country"
                  value={formData.country}
                  onChange={handleFormChange}
                  className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#F96176] focus:border-transparent bg-gray-50"
                  required
                >
                  {COUNTRY_OPTIONS.map((country) => (
                    <option key={country} value={country}>
                      {country}
                    </option>
                  ))}
                </select>
              </div>

              {/* Dynamic Country Registration Fields */}
              {(() => {
                const currentFields =
                  COUNTRY_REGISTRATION_FIELDS[normalizeCountry(formData.country)] || [];
                if (currentFields.length === 0) return null;
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {currentFields.map((field) => (
                      <div
                        key={field.key}
                        className={currentFields.length === 1 ? "sm:col-span-2" : ""}
                      >
                        <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                          {field.label}{" "}
                          <span className="text-gray-400 font-normal">
                            ({field.optional ? "Optional" : "Required"})
                          </span>
                        </label>
                        <input
                          type="text"
                          name={field.key}
                          value={formData[field.key as keyof CompanyFormData] as string || ""}
                          onChange={handleFormChange}
                          placeholder={field.placeholder}
                          className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#F96176] focus:border-transparent bg-gray-50"
                        />
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Street Address */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Street Address *
                </label>
                <AddressAutocompleteInput
                  value={formData.address}
                  onChange={handleFormChange}
                  onAddressSelect={handleAddressSelect}
                />
              </div>

              {/* City & State */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                    City *
                  </label>
                  <input
                    type="text"
                    name="city"
                    value={formData.city}
                    onChange={handleFormChange}
                    onBlur={() =>
                      setFormData((prev) => ({
                        ...prev,
                        address: formatAddress(prev.address),
                        city: formatCity(prev.city),
                      }))
                    }
                    placeholder="Fresno"
                    className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#F96176] focus:border-transparent bg-gray-50"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                    State *
                  </label>
                  <input
                    type="text"
                    name="state"
                    value={formData.state}
                    onChange={handleFormChange}
                    onBlur={() =>
                      setFormData((prev) => ({
                        ...prev,
                        state: formatState(prev.state),
                      }))
                    }
                    placeholder="CA"
                    className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#F96176] focus:border-transparent bg-gray-50"
                    required
                  />
                </div>
              </div>

              {/* Postal Code */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Postal / Zip Code <span className="text-gray-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  name="postalCode"
                  value={formData.postalCode || ""}
                  onChange={handleFormChange}
                  placeholder="e.g. 75201"
                  className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-[#F96176] focus:border-transparent bg-gray-50"
                />
              </div>

              {/* Active Status Switch */}
              <div className="flex items-center justify-between p-3.5 bg-gray-50 rounded-xl border border-gray-200">
                <div>
                  <div className="text-sm font-semibold text-gray-900">Active Status</div>
                  <div className="text-xs text-gray-500">
                    {formData.isActive
                      ? "Company is operational & available for dispatch"
                      : "Company is closed / inactive"}
                  </div>
                </div>
                <input
                  type="checkbox"
                  name="isActive"
                  checked={formData.isActive}
                  onChange={handleFormChange}
                  className="toggle toggle-success"
                />
              </div>

              {/* Default Company Switch */}
              <div className="flex items-center justify-between p-3.5 bg-gray-50 rounded-xl border border-gray-200">
                <div>
                  <div className="text-sm font-semibold text-gray-900">
                    Set as Default Company
                  </div>
                  <div className="text-xs text-gray-500">
                    Primary company for default profile and vehicle assignments
                  </div>
                </div>
                <input
                  type="checkbox"
                  name="isDefault"
                  checked={formData.isDefault}
                  onChange={handleFormChange}
                  className="toggle toggle-secondary"
                />
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#F96176] rounded-lg hover:bg-[#e05065] transition-colors disabled:opacity-50"
                >
                  {isSubmitting
                    ? "Saving..."
                    : editingCompanyId
                    ? "Update Company"
                    : "Save Company"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
