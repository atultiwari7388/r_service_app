"use client";

import React, { useEffect, useMemo, useState } from "react";
import MainLayout from "@/components/layout/MainLayout";
import {
  UserCheck,
  Plus,
  Search,
  Mail,
  Phone,
  MapPin,
  Calendar,
  CreditCard,
  ShieldCheck,
  Eye,
  EyeOff,
  X,
  Loader2,
  User as UserIcon,
  Lock,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContexts";
import { db, functions } from "@/lib/firebase";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { CustomerRecord } from "@/types/customer";
import { isTeamMemberProfile } from "@/lib/jobWorkflow";
import { SUPPORTED_COUNTRIES } from "@/lib/countryFields";
import { formatLocationTitleCase, formatUSPhoneNumber } from "@/lib/utils";
import toast from "react-hot-toast";

interface CustomerFormState {
  name: string;
  email: string;
  secondaryEmail: string;
  phoneNumber: string;
  telephone: string;
  licenseNumber: string;
  socialSecurityNumber: string;
  address: string;
  city: string;
  state: string;
  country: string;
  zipCode: string;
  licenseExpiryDate: string;
  dob: string;
  dateOfHire: string;
  lastDrugTest: string;
}

const INITIAL_FORM_STATE: CustomerFormState = {
  name: "",
  email: "",
  secondaryEmail: "",
  phoneNumber: "",
  telephone: "",
  licenseNumber: "",
  socialSecurityNumber: "",
  address: "",
  city: "",
  state: "",
  country: "USA",
  zipCode: "",
  licenseExpiryDate: "",
  dob: "",
  dateOfHire: "",
  lastDrugTest: "",
};

function formatCustomerDate(value: any, rawFallback?: string): string {
  let date: Date | null = null;
  if (value && typeof value.toDate === "function") {
    date = value.toDate();
  } else if (value && typeof value.seconds === "number") {
    date = new Date(value.seconds * 1000);
  } else if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (rawFallback && rawFallback.trim()) {
    const parsed = new Date(rawFallback);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }

  if (!date || Number.isNaN(date.getTime())) return "N/A";
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const year = date.getUTCFullYear();
  return `${month}/${day}/${year}`;
}

function maskSSN(ssn?: string): string {
  const clean = (ssn || "").trim();
  if (!clean) return "N/A";
  if (clean.length <= 4) return clean;
  return `***-**-${clean.slice(-4)}`;
}

export default function CustomersPage() {
  const auth = useAuth();
  const currentUser = auth?.user;
  const mechanicProfile = auth?.mechanicProfile;
  const isMember = isTeamMemberProfile(mechanicProfile);

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCityFilter, setSelectedCityFilter] = useState("All");

  // Create customer modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [formState, setFormState] =
    useState<CustomerFormState>(INITIAL_FORM_STATE);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Customer details preview modal state
  const [viewingCustomer, setViewingCustomer] =
    useState<CustomerRecord | null>(null);
  const [showFullSSN, setShowFullSSN] = useState(false);

  useEffect(() => {
    if (!currentUser?.uid || isMember) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const customersRef = collection(db, "customers");
    const q = query(customersRef, where("createBy", "==", currentUser.uid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: CustomerRecord[] = [];
        snapshot.forEach((docSnap) => {
          list.push({
            ...(docSnap.data() as CustomerRecord),
            uid: docSnap.id,
          });
        });

        list.sort((a, b) => {
          const aTime = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const bTime = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return bTime - aTime;
        });

        setCustomers(list);
        setLoading(false);
      },
      (err) => {
        console.error("Error fetching customers:", err);
        toast.error("Failed to load customers");
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [currentUser?.uid, isMember]);

  const operatingCities = useMemo(() => {
    return Array.from(
      new Set(
        customers
          .map((c) => formatLocationTitleCase(c.city))
          .filter((city): city is string => Boolean(city))
      )
    );
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      const cityFormatted = formatLocationTitleCase(c.city);
      const matchesCity =
        selectedCityFilter === "All" || cityFormatted === selectedCityFilter;
      if (!matchesCity) return false;
      if (!q) return true;

      return [
        c.name,
        c.email,
        c.secondaryEmail,
        c.phoneNumber,
        c.telephone,
        c.licenseNumber,
        cityFormatted,
        c.state,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [customers, searchQuery, selectedCityFilter]);

  const updateField = <K extends keyof CustomerFormState>(
    key: K,
    value: CustomerFormState[K]
  ) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
  };

  const handleCloseAddModal = () => {
    if (isSubmitting) return;
    setIsAddModalOpen(false);
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();

    const cleanName = formState.name.trim();
    const cleanEmail = formState.email.trim().toLowerCase();
    const cleanSecondary = formState.secondaryEmail.trim().toLowerCase();

    if (!cleanName) {
      toast.error("Customer name is required.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      toast.error("Please enter a valid primary email address.");
      return;
    }

    if (cleanSecondary && !emailRegex.test(cleanSecondary)) {
      toast.error("Please enter a valid secondary email address.");
      return;
    }

    setIsSubmitting(true);
    const toastId = toast.loading(
      "Checking email availability & creating customer..."
    );

    try {
      const createCustomerFn = httpsCallable(
        functions,
        "createWorkshopCustomer"
      );
      const response: any = await createCustomerFn({
        name: cleanName,
        email: cleanEmail,
        secondaryEmail: cleanSecondary,
        phoneNumber: formState.phoneNumber.trim(),
        telephone: formState.telephone.trim(),
        licenseNumber: formState.licenseNumber.trim(),
        socialSecurityNumber: formState.socialSecurityNumber.trim(),
        address: formState.address.trim(),
        city: formState.city.trim(),
        state: formState.state.trim(),
        country: formState.country.trim(),
        zipCode: formState.zipCode.trim(),
        licenseExpiryDate: formState.licenseExpiryDate,
        dob: formState.dob,
        dateOfHire: formState.dateOfHire,
        lastDrugTest: formState.lastDrugTest,
      });

      const data = response?.data || {};

      if (data.alreadyExists || data.success === false) {
        toast.error(
          data.message ||
            "This email is already registered. Please use another email.",
          { id: toastId }
        );
        return;
      }

      toast.success(
        data.message || `Customer ${cleanName} created successfully!`,
        { id: toastId, duration: 5000 }
      );
      setFormState(INITIAL_FORM_STATE);
      setIsAddModalOpen(false);
    } catch (err: any) {
      console.error("Create customer error:", err);
      toast.error(
        err?.message || "Failed to create customer. Please try again.",
        { id: toastId }
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isMember) {
    return (
      <MainLayout>
        <div className="max-w-lg mx-auto my-20 p-8 bg-white rounded-3xl border border-gray-200 shadow-xs text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-[#F96176] flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-gray-900">Owner Only Access</h2>
          <p className="text-xs text-gray-500">
            Customer creation and records are accessible only to the Workshop
            Owner.
          </p>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-gray-200">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F96176]">
              <UserCheck size={15} />
              <span>Fleet Customer Directory</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mt-1">
              Customers
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-1">
              Create and manage customer accounts. Login credentials are
              generated automatically and emailed to the customer.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-[#F96176] hover:bg-[#e0485d] text-white font-bold text-xs sm:text-sm transition flex items-center gap-2 shadow-md shadow-[#F96176]/20 cursor-pointer"
          >
            <Plus size={16} />
            <span>Add Customer</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-white border border-gray-200/80 shadow-xs flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-[#F96176] flex items-center justify-center font-bold">
              <UserCheck className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-gray-400">
                Total Customers
              </span>
              <p className="text-xl sm:text-2xl font-extrabold text-gray-900">
                {customers.length}
              </p>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-gray-200/80 shadow-xs flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-[#58BB87] flex items-center justify-center font-bold">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-gray-400">
                Active Accounts
              </span>
              <p className="text-xl sm:text-2xl font-extrabold text-[#58BB87]">
                {customers.filter((c) => c.active !== false).length}
              </p>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-gray-200/80 shadow-xs flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
              <MapPin className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-gray-400">
                Customer Cities
              </span>
              <p className="text-xl sm:text-2xl font-extrabold text-gray-900">
                {operatingCities.length}
              </p>
            </div>
          </div>
        </div>

        {/* Search & City Filter Bar */}
        <div className="bg-white rounded-2xl p-4 border border-gray-200/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, email, phone, license or city..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm focus:outline-none focus:border-[#F96176] transition"
            />
          </div>

          {operatingCities.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedCityFilter("All")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  selectedCityFilter === "All"
                    ? "bg-gray-900 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                All Cities ({customers.length})
              </button>
              {operatingCities.map((city) => {
                const count = customers.filter(
                  (c) => formatLocationTitleCase(c.city) === city
                ).length;
                return (
                  <button
                    key={city}
                    type="button"
                    onClick={() => setSelectedCityFilter(city)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                      selectedCityFilter === city
                        ? "bg-[#F96176] text-white"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    <MapPin className="w-3 h-3" />
                    <span>{city}</span>
                    <span className="opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Customers Table */}
        {loading ? (
          <div className="p-16 text-center bg-white rounded-3xl border border-gray-200 shadow-xs">
            <div className="w-10 h-10 border-3 border-[#F96176] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-sm font-semibold text-gray-700">
              Loading customers...
            </p>
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-3xl border border-gray-200 shadow-xs max-w-md mx-auto space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 text-[#F96176] flex items-center justify-center mx-auto border border-rose-100">
              <UserCheck className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {searchQuery || selectedCityFilter !== "All"
                  ? "No matching customers found"
                  : "No customers added yet"}
              </h3>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                {searchQuery || selectedCityFilter !== "All"
                  ? "Try clearing your search or city filter."
                  : "Add your first customer account. Login credentials will automatically be emailed to them."}
              </p>
            </div>
            {searchQuery || selectedCityFilter !== "All" ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCityFilter("All");
                }}
                className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold hover:bg-gray-200 transition cursor-pointer"
              >
                Reset Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-[#F96176] text-white text-xs font-bold hover:bg-[#e0485d] transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" /> Add First Customer
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200/80 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                    <th className="py-3.5 px-4 sm:px-6">Customer</th>
                    <th className="py-3.5 px-4">Contact</th>
                    <th className="py-3.5 px-4">License &amp; Compliance</th>
                    <th className="py-3.5 px-4">Location</th>
                    <th className="py-3.5 px-4">Hire / Drug Test</th>
                    <th className="py-3.5 px-4 sm:px-6 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs sm:text-sm">
                  {filteredCustomers.map((customer) => {
                    const displayName =
                      customer.name || customer.userName || "Customer";
                    const initials =
                      displayName
                        .split(" ")
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((n) => n[0])
                        .join("")
                        .toUpperCase() || "C";
                    const formattedCity = formatLocationTitleCase(customer.city);
                    const formattedState = (customer.state || "").trim();
                    const locationSummary = [formattedCity, formattedState]
                      .filter(Boolean)
                      .join(", ");

                    return (
                      <tr
                        key={customer.uid}
                        className="hover:bg-gray-50/70 transition-colors"
                      >
                        <td className="py-4 px-4 sm:px-6">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#F96176] to-[#ff7d8f] text-white flex items-center justify-center font-extrabold text-xs shadow-2xs shrink-0">
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-gray-900 truncate max-w-[180px]">
                                {displayName}
                              </p>
                              <p className="text-[11px] text-gray-500 truncate max-w-[200px] flex items-center gap-1">
                                <Mail className="w-3 h-3 shrink-0 text-gray-400" />
                                {customer.email}
                              </p>
                              {customer.secondaryEmail && (
                                <p className="text-[10px] text-gray-400 truncate max-w-[200px]">
                                  Alt: {customer.secondaryEmail}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <div className="space-y-1 text-xs">
                            {customer.phoneNumber ? (
                              <a
                                href={`tel:${customer.phoneNumber}`}
                                className="inline-flex items-center gap-1.5 font-semibold text-gray-800 hover:text-[#F96176] transition"
                              >
                                <Phone className="w-3.5 h-3.5 text-gray-400" />
                                <span>
                                  {formatUSPhoneNumber(customer.phoneNumber)}
                                </span>
                              </a>
                            ) : (
                              <span className="text-gray-400 italic">No phone</span>
                            )}
                            {customer.telephone && (
                              <p className="text-[11px] text-gray-500">
                                Tel: {formatUSPhoneNumber(customer.telephone)}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <div className="space-y-1 text-xs">
                            <p className="font-semibold text-gray-800">
                              {customer.licenseNumber || "No License #"}
                            </p>
                            <p className="text-[11px] text-gray-500">
                              Exp:{" "}
                              {formatCustomerDate(
                                customer.licenseExpiryDate,
                                customer.licenseExpiryDateRaw
                              )}
                            </p>
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <div className="space-y-0.5 text-xs">
                            <p className="font-medium text-gray-800 flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[#F96176] shrink-0" />
                              <span className="truncate max-w-[160px]">
                                {locationSummary || "Not specified"}
                              </span>
                            </p>
                            {(customer.country || customer.zipCode) && (
                              <p className="text-[11px] text-gray-400 pl-4.5">
                                {[
                                  formatLocationTitleCase(customer.country),
                                  customer.zipCode || customer.postalCode,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <div className="space-y-1 text-[11px] text-gray-600">
                            <p>
                              Hired:{" "}
                              <span className="font-semibold text-gray-800">
                                {formatCustomerDate(
                                  customer.dateOfHire,
                                  customer.dateOfHireRaw
                                )}
                              </span>
                            </p>
                            <p>
                              Drug Test:{" "}
                              <span className="font-semibold text-gray-800">
                                {formatCustomerDate(
                                  customer.lastDrugTest,
                                  customer.lastDrugTestRaw
                                )}
                              </span>
                            </p>
                          </div>
                        </td>

                        <td className="py-4 px-4 sm:px-6 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setShowFullSSN(false);
                              setViewingCustomer(customer);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 hover:border-[#F96176] text-gray-700 hover:text-[#F96176] hover:bg-rose-50/50 text-xs font-semibold transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ADD CUSTOMER MODAL */}
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl border border-gray-100 my-8">
              <div className="px-6 sm:px-8 py-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-rose-50/70 via-white to-emerald-50/50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#F96176] text-white flex items-center justify-center shadow-xs">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-gray-900">
                      Add New Customer
                    </h2>
                    <p className="text-xs text-gray-500">
                      A random password will be generated and emailed to the
                      customer automatically.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseAddModal}
                  disabled={isSubmitting}
                  className="p-2 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form
                onSubmit={handleCreateCustomer}
                className="p-6 sm:p-8 max-h-[78vh] overflow-y-auto space-y-6 text-xs"
              >
                {/* Section 1: Basic & Contact */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500 border-b border-gray-100 pb-2">
                    <UserIcon className="w-3.5 h-3.5 text-[#F96176]" />
                    <span>Identity &amp; Contact Information</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">
                        Full Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.name}
                        onChange={(e) => updateField("name", e.target.value)}
                        placeholder="e.g. John Doe"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">
                        Email <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        value={formState.email}
                        onChange={(e) => updateField("email", e.target.value)}
                        placeholder="customer@example.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">
                        Secondary Email
                      </label>
                      <input
                        type="email"
                        value={formState.secondaryEmail}
                        onChange={(e) =>
                          updateField("secondaryEmail", e.target.value)
                        }
                        placeholder="secondary@example.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        value={formState.phoneNumber}
                        onChange={(e) =>
                          updateField(
                            "phoneNumber",
                            formatUSPhoneNumber(e.target.value)
                          )
                        }
                        placeholder="(555) 123-4567"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="font-bold text-gray-700">
                        Telephone
                      </label>
                      <input
                        type="tel"
                        value={formState.telephone}
                        onChange={(e) =>
                          updateField(
                            "telephone",
                            formatUSPhoneNumber(e.target.value)
                          )
                        }
                        placeholder="(555) 987-6543"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: License, SSN & Dates */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500 border-b border-gray-100 pb-2">
                    <CreditCard className="w-3.5 h-3.5 text-[#58BB87]" />
                    <span>License &amp; Compliance Records</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">
                        License Number
                      </label>
                      <input
                        type="text"
                        value={formState.licenseNumber}
                        onChange={(e) =>
                          updateField("licenseNumber", e.target.value)
                        }
                        placeholder="CDL / License Number"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">
                        Social Security Number
                      </label>
                      <input
                        type="text"
                        value={formState.socialSecurityNumber}
                        onChange={(e) =>
                          updateField("socialSecurityNumber", e.target.value)
                        }
                        placeholder="XXX-XX-XXXX"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-gray-400" />
                        <span>License Expiry Date</span>
                      </label>
                      <input
                        type="date"
                        value={formState.licenseExpiryDate}
                        onChange={(e) =>
                          updateField("licenseExpiryDate", e.target.value)
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-gray-400" />
                        <span>Date of Birth (DOB)</span>
                      </label>
                      <input
                        type="date"
                        value={formState.dob}
                        onChange={(e) => updateField("dob", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-gray-400" />
                        <span>Date of Hire</span>
                      </label>
                      <input
                        type="date"
                        value={formState.dateOfHire}
                        onChange={(e) =>
                          updateField("dateOfHire", e.target.value)
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-gray-400" />
                        <span>Last Drug Test</span>
                      </label>
                      <input
                        type="date"
                        value={formState.lastDrugTest}
                        onChange={(e) =>
                          updateField("lastDrugTest", e.target.value)
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 3: Address */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500 border-b border-gray-100 pb-2">
                    <MapPin className="w-3.5 h-3.5 text-[#F96176]" />
                    <span>Address &amp; Location</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="font-bold text-gray-700">Address</label>
                      <input
                        type="text"
                        value={formState.address}
                        onChange={(e) => updateField("address", e.target.value)}
                        placeholder="Street address, suite, etc."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">City</label>
                      <input
                        type="text"
                        value={formState.city}
                        onChange={(e) => updateField("city", e.target.value)}
                        placeholder="e.g. Fresno"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">State</label>
                      <input
                        type="text"
                        value={formState.state}
                        onChange={(e) => updateField("state", e.target.value)}
                        placeholder="e.g. California / CA"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">Country</label>
                      <select
                        value={formState.country}
                        onChange={(e) => updateField("country", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white focus:border-[#F96176] focus:outline-none"
                      >
                        {SUPPORTED_COUNTRIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="font-bold text-gray-700">
                        Zip Code
                      </label>
                      <input
                        type="text"
                        value={formState.zipCode}
                        onChange={(e) => updateField("zipCode", e.target.value)}
                        placeholder="e.g. 93711"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:border-[#F96176] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Email & Duplicate Check Info */}
                {/*
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#58BB87] shrink-0 mt-0.5" />
                  <span>
                    Email uniqueness is verified across Users, Mechanics, and
                    Customers before creation. Once created, a random password
                    is generated and sent to the primary email using the
                    Trenoops Mechanic template.
                  </span>
                </div>
                */}

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={handleCloseAddModal}
                    disabled={isSubmitting}
                    className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-6 py-2.5 rounded-xl bg-[#F96176] hover:bg-[#e0485d] text-white font-bold shadow-md shadow-[#F96176]/20 transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Creating Customer...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" />
                        <span>Create Customer</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* VIEW CUSTOMER DETAILS MODAL */}
        {viewingCustomer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl border border-gray-100 my-8">
              <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-rose-50/60 to-white">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">
                    {viewingCustomer.name || viewingCustomer.userName}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {viewingCustomer.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingCustomer(null)}
                  className="p-2 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
                <div className="grid grid-cols-2 gap-3">
                  <DetailItem
                    label="Primary Email"
                    value={viewingCustomer.email}
                  />
                  <DetailItem
                    label="Secondary Email"
                    value={viewingCustomer.secondaryEmail || "N/A"}
                  />
                  <DetailItem
                    label="Phone Number"
                    value={
                      viewingCustomer.phoneNumber
                        ? formatUSPhoneNumber(viewingCustomer.phoneNumber)
                        : "N/A"
                    }
                  />
                  <DetailItem
                    label="Telephone"
                    value={
                      viewingCustomer.telephone
                        ? formatUSPhoneNumber(viewingCustomer.telephone)
                        : "N/A"
                    }
                  />
                  <DetailItem
                    label="License Number"
                    value={viewingCustomer.licenseNumber || "N/A"}
                  />
                  <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                    <p className="text-[10px] font-bold uppercase text-gray-400">
                      Social Security Number
                    </p>
                    <div className="flex items-center justify-between mt-1">
                      <span className="font-semibold text-gray-800">
                        {showFullSSN
                          ? viewingCustomer.socialSecurityNumber || "N/A"
                          : maskSSN(viewingCustomer.socialSecurityNumber)}
                      </span>
                      {viewingCustomer.socialSecurityNumber && (
                        <button
                          type="button"
                          onClick={() => setShowFullSSN((v) => !v)}
                          className="text-gray-500 hover:text-[#F96176] cursor-pointer"
                          title={showFullSSN ? "Hide SSN" : "Reveal SSN"}
                        >
                          {showFullSSN ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  <DetailItem
                    label="License Expiry Date"
                    value={formatCustomerDate(
                      viewingCustomer.licenseExpiryDate,
                      viewingCustomer.licenseExpiryDateRaw
                    )}
                  />
                  <DetailItem
                    label="Date of Birth (DOB)"
                    value={formatCustomerDate(
                      viewingCustomer.dob,
                      viewingCustomer.dobRaw
                    )}
                  />
                  <DetailItem
                    label="Date of Hire"
                    value={formatCustomerDate(
                      viewingCustomer.dateOfHire,
                      viewingCustomer.dateOfHireRaw
                    )}
                  />
                  <DetailItem
                    label="Last Drug Test"
                    value={formatCustomerDate(
                      viewingCustomer.lastDrugTest,
                      viewingCustomer.lastDrugTestRaw
                    )}
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-gray-400">
                    Address
                  </p>
                  <p className="font-semibold text-gray-800">
                    {[
                      viewingCustomer.address,
                      formatLocationTitleCase(viewingCustomer.city),
                      viewingCustomer.state,
                      viewingCustomer.zipCode || viewingCustomer.postalCode,
                      formatLocationTitleCase(viewingCustomer.country),
                    ]
                      .filter(Boolean)
                      .join(", ") || "N/A"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
      <p className="text-[10px] font-bold uppercase text-gray-400">{label}</p>
      <p className="font-semibold text-gray-800 mt-1 break-all">{value}</p>
    </div>
  );
}
