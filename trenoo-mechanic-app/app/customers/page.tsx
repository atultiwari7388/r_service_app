"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import MainLayout from "@/components/layout/MainLayout";
import {
  UserCheck,
  Plus,
  Search,
  Mail,
  Phone,
  MapPin,
  ShieldCheck,
  Eye,
  Edit3,
  X,
  Loader2,
  User as UserIcon,
  Building2,
  Globe,
  Lock,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContexts";
import { db, functions } from "@/lib/firebase";
import {
  collection,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { CustomerRecord } from "@/types/customer";
import { isTeamMemberProfile } from "@/lib/jobWorkflow";
import {
  COUNTRY_REGISTRATION_FIELDS,
  CountryRegistrationFieldKey,
  normalizeCountry,
  SUPPORTED_COUNTRIES,
} from "@/lib/countryFields";
import { formatLocationTitleCase, formatUSPhoneNumber } from "@/lib/utils";
import toast from "react-hot-toast";

interface CustomerFormState {
  email: string;
  phoneNumber: string;
  companyName: string;
  country: string;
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
  zipCode: string;
}

const INITIAL_FORM_STATE: CustomerFormState = {
  email: "",
  phoneNumber: "",
  companyName: "",
  country: "USA",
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
  zipCode: "",
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface EmailCheckResult {
  status: "idle" | "checking" | "available" | "exists";
  existingIn: string | null;
  checkedEmail: string;
}

function getTimestampMillis(value: any): number {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export default function CustomersPage() {
  const auth = useAuth();
  const currentUser = auth?.user;
  const mechanicProfile = auth?.mechanicProfile;
  const isMember = isTeamMemberProfile(mechanicProfile);

  const [usersCustomers, setUsersCustomers] = useState<CustomerRecord[]>([]);
  const [legacyCustomers, setLegacyCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCityFilter, setSelectedCityFilter] = useState("All");

  // Add / Edit modal state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] =
    useState<CustomerRecord | null>(null);
  const [formState, setFormState] =
    useState<CustomerFormState>(INITIAL_FORM_STATE);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Real-time email check state across Users, Mechanics, customers
  const [emailCheck, setEmailCheck] = useState<EmailCheckResult>({
    status: "idle",
    existingIn: null,
    checkedEmail: "",
  });
  const emailCheckSeqRef = useRef(0);

  // Customer details preview modal state
  const [viewingCustomer, setViewingCustomer] =
    useState<CustomerRecord | null>(null);

  // Listen to `Users` where `createdByMechanicId == currentUser.uid`
  // plus legacy `customers` where `createBy == currentUser.uid` during transition
  useEffect(() => {
    if (!currentUser?.uid || isMember) {
      setLoading(false);
      return;
    }

    setLoading(true);
    let usersLoaded = false;
    let legacyLoaded = false;
    const finishIfReady = () => {
      if (usersLoaded && legacyLoaded) {
        setLoading(false);
      }
    };

    const unsubUsers = onSnapshot(
      query(
        collection(db, "Users"),
        where("createdByMechanicId", "==", currentUser.uid)
      ),
      (snapshot) => {
        const list: CustomerRecord[] = [];
        snapshot.forEach((docSnap) => {
          list.push({
            ...(docSnap.data() as CustomerRecord),
            uid: docSnap.id,
          });
        });
        setUsersCustomers(list);
        usersLoaded = true;
        finishIfReady();
      },
      (err) => {
        console.error("Error fetching Users customers:", err);
        usersLoaded = true;
        finishIfReady();
      }
    );

    const unsubLegacy = onSnapshot(
      query(
        collection(db, "customers"),
        where("createBy", "==", currentUser.uid)
      ),
      (snapshot) => {
        const list: CustomerRecord[] = [];
        snapshot.forEach((docSnap) => {
          list.push({
            ...(docSnap.data() as CustomerRecord),
            uid: docSnap.id,
          });
        });
        setLegacyCustomers(list);
        legacyLoaded = true;
        finishIfReady();
      },
      () => {
        legacyLoaded = true;
        finishIfReady();
      }
    );

    return () => {
      unsubUsers();
      unsubLegacy();
    };
  }, [currentUser?.uid, isMember]);

  const customers = useMemo(() => {
    const merged = new Map<string, CustomerRecord>();
    legacyCustomers.forEach((c) => merged.set(c.uid, c));
    usersCustomers.forEach((c) => merged.set(c.uid, c));
    return Array.from(merged.values()).sort((a, b) => {
      const aTime =
        getTimestampMillis(a.createdAt) || getTimestampMillis(a.created_at);
      const bTime =
        getTimestampMillis(b.createdAt) || getTimestampMillis(b.created_at);
      return bTime - aTime;
    });
  }, [usersCustomers, legacyCustomers]);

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
        c.companyName,
        c.name,
        c.userName,
        c.email,
        c.phoneNumber,
        c.dot,
        c.mc,
        cityFormatted,
        c.state,
        c.zipCode || c.postalCode,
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

  /**
   * Queries Users, Mechanics, and customers (O(1) indexed limit(2))
   * to verify whether an email is already registered anywhere in the database.
   */
  const verifyEmailUniqueness = useCallback(
    async (
      rawEmail: string,
      excludeUid?: string | null,
      showToastOnDuplicate = false
    ): Promise<{ exists: boolean; existingIn: string | null }> => {
      const trimmed = rawEmail.trim();
      const normalized = trimmed.toLowerCase();

      if (!normalized || !EMAIL_REGEX.test(normalized)) {
        setEmailCheck({ status: "idle", existingIn: null, checkedEmail: "" });
        return { exists: false, existingIn: null };
      }

      // Skip uniqueness check if editing customer's unchanged email
      if (
        excludeUid &&
        editingCustomer?.email &&
        editingCustomer.email.trim().toLowerCase() === normalized
      ) {
        setEmailCheck({
          status: "available",
          existingIn: null,
          checkedEmail: normalized,
        });
        return { exists: false, existingIn: null };
      }

      const seq = ++emailCheckSeqRef.current;
      setEmailCheck({
        status: "checking",
        existingIn: null,
        checkedEmail: normalized,
      });

      const queryCollectionByEmail = async (
        colName: string
      ): Promise<boolean> => {
        const lowerSnap = await getDocs(
          query(
            collection(db, colName),
            where("email", "==", normalized),
            limit(2)
          )
        );
        if (lowerSnap.docs.some((d) => d.id !== excludeUid)) {
          return true;
        }

        if (trimmed !== normalized) {
          const exactSnap = await getDocs(
            query(
              collection(db, colName),
              where("email", "==", trimmed),
              limit(2)
            )
          );
          if (exactSnap.docs.some((d) => d.id !== excludeUid)) {
            return true;
          }
        }
        return false;
      };

      try {
        const [inUsers, inMechanics, inCustomers] = await Promise.all([
          queryCollectionByEmail("Users"),
          queryCollectionByEmail("Mechanics"),
          queryCollectionByEmail("customers"),
        ]);

        if (seq !== emailCheckSeqRef.current) {
          return { exists: false, existingIn: null };
        }

        const matchedCollection = inUsers
          ? "Users"
          : inMechanics
          ? "Mechanics"
          : inCustomers
          ? "customers"
          : null;

        if (matchedCollection) {
          setEmailCheck({
            status: "exists",
            existingIn: matchedCollection,
            checkedEmail: normalized,
          });
          if (showToastOnDuplicate) {
            toast.error(
              `This email is already registered in ${matchedCollection}. Please use a different email.`
            );
          }
          return { exists: true, existingIn: matchedCollection };
        }

        setEmailCheck({
          status: "available",
          existingIn: null,
          checkedEmail: normalized,
        });
        return { exists: false, existingIn: null };
      } catch (clientErr) {
        try {
          const checkFn = httpsCallable(
            functions,
            "checkCustomerEmailAvailability"
          );
          const res: any = await checkFn({
            email: trimmed,
            excludeUid: excludeUid || null,
          });

          if (seq !== emailCheckSeqRef.current) {
            return { exists: false, existingIn: null };
          }

          if (res?.data?.exists) {
            const existingIn = res.data.existingIn || "database";
            setEmailCheck({
              status: "exists",
              existingIn,
              checkedEmail: normalized,
            });
            if (showToastOnDuplicate) {
              toast.error(
                `This email is already registered in ${existingIn}. Please use a different email.`
              );
            }
            return { exists: true, existingIn };
          }

          setEmailCheck({
            status: "available",
            existingIn: null,
            checkedEmail: normalized,
          });
          return { exists: false, existingIn: null };
        } catch (callableErr) {
          console.warn(
            "Email uniqueness check fallback failed:",
            clientErr,
            callableErr
          );
          if (seq === emailCheckSeqRef.current) {
            setEmailCheck({
              status: "idle",
              existingIn: null,
              checkedEmail: "",
            });
          }
          return { exists: false, existingIn: null };
        }
      }
    },
    [editingCustomer?.email]
  );

  // Debounced live email uniqueness check whenever mechanic owner enters email
  useEffect(() => {
    if (!isFormModalOpen) return;

    const normalized = formState.email.trim().toLowerCase();
    if (!normalized || !EMAIL_REGEX.test(normalized)) {
      emailCheckSeqRef.current++;
      setEmailCheck({ status: "idle", existingIn: null, checkedEmail: "" });
      return;
    }

    const timer = setTimeout(() => {
      verifyEmailUniqueness(
        formState.email,
        editingCustomer?.uid || null,
        false
      );
    }, 450);

    return () => clearTimeout(timer);
  }, [
    formState.email,
    isFormModalOpen,
    editingCustomer?.uid,
    verifyEmailUniqueness,
  ]);

  const handleOpenAddModal = () => {
    setEditingCustomer(null);
    setFormState(INITIAL_FORM_STATE);
    emailCheckSeqRef.current++;
    setEmailCheck({ status: "idle", existingIn: null, checkedEmail: "" });
    setIsFormModalOpen(true);
  };

  const handleOpenEditModal = (customer: CustomerRecord) => {
    setEditingCustomer(customer);
    setFormState({
      email: customer.email || "",
      phoneNumber: customer.phoneNumber || "",
      companyName: customer.companyName || "",
      country: customer.country ? normalizeCountry(customer.country) : "USA",
      dot: customer.dot || "",
      mc: customer.mc || "",
      nsc: customer.nsc || "",
      cvor: customer.cvor || "",
      nir: customer.nir || "",
      cbsa: customer.cbsa || "",
      rfc: customer.rfc || "",
      ftp: customer.ftp || "",
      voln: customer.voln || "",
      abn: customer.abn || "",
      hva: customer.hva || "",
      address: customer.address || "",
      city: customer.city || "",
      state: customer.state || "",
      zipCode: customer.zipCode || customer.postalCode || "",
    });
    emailCheckSeqRef.current++;
    setEmailCheck({ status: "idle", existingIn: null, checkedEmail: "" });
    setIsFormModalOpen(true);
  };

  const handleCloseFormModal = () => {
    if (isSubmitting) return;
    setIsFormModalOpen(false);
    setEditingCustomer(null);
    emailCheckSeqRef.current++;
    setEmailCheck({ status: "idle", existingIn: null, checkedEmail: "" });
  };

  const handleSubmitCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanEmail = formState.email.trim().toLowerCase();
    const cleanPhone = formState.phoneNumber.trim();
    const cleanCompany = formState.companyName.trim();
    const cleanAddress = formState.address.trim();
    const cleanCity = formState.city.trim();
    const cleanState = formState.state.trim();
    const cleanCountry = formState.country.trim() || "USA";

    if (
      !cleanEmail ||
      !cleanPhone ||
      !cleanCompany ||
      !cleanAddress ||
      !cleanCity ||
      !cleanState ||
      !cleanCountry
    ) {
      toast.error("Please fill all required personal and company fields.");
      return;
    }

    if (!EMAIL_REGEX.test(cleanEmail)) {
      toast.error("Please enter a valid email address.");
      return;
    }

    // Re-verify across Users, Mechanics, customers before saving
    const dupCheck = await verifyEmailUniqueness(
      cleanEmail,
      editingCustomer?.uid || null,
      true
    );
    if (dupCheck.exists) {
      return;
    }

    setIsSubmitting(true);
    const isEditing = Boolean(editingCustomer?.uid);
    const toastId = toast.loading(
      isEditing
        ? "Updating customer account..."
        : "Checking email availability & creating customer..."
    );

    const payload = {
      email: cleanEmail,
      phoneNumber: cleanPhone,
      companyName: cleanCompany,
      country: cleanCountry,
      dot: formState.dot.trim(),
      mc: formState.mc.trim(),
      nsc: formState.nsc.trim(),
      cvor: formState.cvor.trim(),
      nir: formState.nir.trim(),
      cbsa: formState.cbsa.trim(),
      rfc: formState.rfc.trim(),
      ftp: formState.ftp.trim(),
      voln: formState.voln.trim(),
      abn: formState.abn.trim(),
      hva: formState.hva.trim(),
      address: cleanAddress,
      city: cleanCity,
      state: cleanState,
      zipCode: formState.zipCode.trim(),
      postalCode: formState.zipCode.trim(),
    };

    try {
      const fnName = isEditing
        ? "updateWorkshopCustomer"
        : "createWorkshopCustomer";
      const callableFn = httpsCallable(functions, fnName);
      const response: any = await callableFn(
        isEditing
          ? { ...payload, customerId: editingCustomer!.uid }
          : payload
      );

      const data = response?.data || {};

      if (data.alreadyExists || data.success === false) {
        setEmailCheck({
          status: "exists",
          existingIn: data.existingIn || null,
          checkedEmail: cleanEmail,
        });
        toast.error(
          data.message ||
            "This email is already registered. Please use another email.",
          { id: toastId }
        );
        return;
      }

      toast.success(
        data.message ||
          (isEditing
            ? `Customer ${cleanCompany} updated successfully!`
            : `Customer ${cleanCompany} created successfully!`),
        { id: toastId, duration: 5000 }
      );
      setFormState(INITIAL_FORM_STATE);
      setEditingCustomer(null);
      setIsFormModalOpen(false);
    } catch (err: any) {
      console.error(
        isEditing ? "Update customer error:" : "Create customer error:",
        err
      );
      toast.error(
        err?.message ||
          (isEditing
            ? "Failed to update customer. Please try again."
            : "Failed to create customer. Please try again."),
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

  const normalizedCountry = normalizeCountry(formState.country);
  const countryFields = COUNTRY_REGISTRATION_FIELDS[normalizedCountry] || [];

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
            onClick={handleOpenAddModal}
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
              placeholder="Search by company, email, phone, DOT, MC, or city..."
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
                onClick={handleOpenAddModal}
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
                    <th className="py-3.5 px-4">Company Details</th>
                    <th className="py-3.5 px-4">Contact</th>
                    <th className="py-3.5 px-4">Location</th>
                    <th className="py-3.5 px-4 sm:px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs sm:text-sm">
                  {filteredCustomers.map((customer) => {
                    const displayLabel =
                      customer.companyName ||
                      customer.userName ||
                      customer.name ||
                      customer.email ||
                      "Customer";
                    const initials =
                      displayLabel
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

                    const custCountry = normalizeCountry(customer.country);
                    const regFields =
                      COUNTRY_REGISTRATION_FIELDS[custCountry] || [];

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
                              <p className="font-bold text-gray-900 truncate max-w-[200px]">
                                {displayLabel}
                              </p>
                              <p className="text-[11px] text-gray-500 truncate max-w-[210px] flex items-center gap-1">
                                <Mail className="w-3 h-3 shrink-0 text-gray-400" />
                                {customer.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <div className="space-y-1 text-xs">
                            <p className="font-bold text-gray-800 flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-[#F96176] shrink-0" />
                              <span className="truncate max-w-[180px]">
                                {customer.companyName || "N/A"}
                              </span>
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {regFields.map((rf) => {
                                const val =
                                  customer[rf.key as keyof CustomerRecord];
                                if (!val) return null;
                                return (
                                  <span
                                    key={rf.key}
                                    className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[10px] font-semibold"
                                  >
                                    {rf.badgeLabel}: {String(val)}
                                  </span>
                                );
                              })}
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
                              <span className="text-gray-400 italic">
                                No phone
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-4">
                          <div className="space-y-0.5 text-xs">
                            <p className="font-medium text-gray-800 flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[#F96176] shrink-0" />
                              <span className="truncate max-w-[170px]">
                                {locationSummary || "Not specified"}
                              </span>
                            </p>
                            {(customer.address ||
                              customer.country ||
                              customer.zipCode ||
                              customer.postalCode) && (
                              <p className="text-[11px] text-gray-400 pl-4.5 truncate max-w-[200px]">
                                {[
                                  customer.address,
                                  customer.zipCode || customer.postalCode,
                                  customer.country,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-4 sm:px-6 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(customer)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 hover:border-[#58BB87] text-gray-700 hover:text-[#58BB87] hover:bg-emerald-50/50 text-xs font-semibold transition cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setViewingCustomer(customer)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 hover:border-[#F96176] text-gray-700 hover:text-[#F96176] hover:bg-rose-50/50 text-xs font-semibold transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ADD / EDIT CUSTOMER MODAL (Matches rabbit-web-app /sign-up without name & password inputs) */}
        {isFormModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border border-gray-100 my-8">
              <div className="px-6 sm:px-8 py-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-rose-50/70 via-white to-emerald-50/50">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-2xl text-white flex items-center justify-center shadow-xs ${
                      editingCustomer ? "bg-[#58BB87]" : "bg-[#F96176]"
                    }`}
                  >
                    {editingCustomer ? (
                      <Edit3 className="w-5 h-5" />
                    ) : (
                      <UserCheck className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-gray-900">
                      {editingCustomer ? "Edit Customer" : "Add New Customer"}
                    </h2>
                    <p className="text-xs text-gray-500">
                      {editingCustomer
                        ? "Update customer contact and company details."
                        : "A random password will be generated and emailed automatically. Customer will verify their email on first login."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseFormModal}
                  disabled={isSubmitting}
                  className="p-2 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form
                onSubmit={handleSubmitCustomer}
                className="p-6 sm:p-8 max-h-[78vh] overflow-y-auto space-y-7 text-xs"
              >
                {/* ================= 1. PERSONAL DETAILS SECTION ================= */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 pb-2.5 border-b border-gray-200">
                    <div className="p-1.5 rounded-lg bg-[#F96176]/10 text-[#F96176]">
                      <UserIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">
                        Personal Details
                      </h3>
                      <p className="text-[11px] text-gray-500">
                        Customer login email and phone contact
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Email Address */}
                    <div className="space-y-1.5">
                      <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                        Email Address <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        value={formState.email}
                        onChange={(e) => updateField("email", e.target.value)}
                        onBlur={() => {
                          if (formState.email.trim()) {
                            verifyEmailUniqueness(
                              formState.email,
                              editingCustomer?.uid || null,
                              true
                            );
                          }
                        }}
                        placeholder="john@example.com"
                        className={`w-full px-3.5 py-2.5 rounded-xl border bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:outline-none transition ${
                          emailCheck.status === "exists"
                            ? "border-rose-400 focus:border-rose-500"
                            : emailCheck.status === "available"
                            ? "border-emerald-400 focus:border-emerald-500"
                            : "border-gray-200 focus:border-[#F96176]"
                        }`}
                      />
                      {emailCheck.status === "checking" && (
                        <p className="text-[11px] text-gray-500 flex items-center gap-1.5">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>
                            Checking email across Users, Mechanics &amp;
                            Customers...
                          </span>
                        </p>
                      )}
                      {emailCheck.status === "exists" && (
                        <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Already registered in{" "}
                            {emailCheck.existingIn || "database"}. Please use
                            another email.
                          </span>
                        </p>
                      )}
                      {emailCheck.status === "available" && (
                        <p className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Email is available</span>
                        </p>
                      )}
                    </div>

                    {/* Phone Number */}
                    <div className="space-y-1.5">
                      <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                        Phone Number <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={formState.phoneNumber}
                        onChange={(e) =>
                          updateField(
                            "phoneNumber",
                            normalizedCountry === "USA" ||
                              normalizedCountry === "Canada"
                              ? formatUSPhoneNumber(e.target.value)
                              : e.target.value
                          )
                        }
                        placeholder="(555) 123-4567"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:border-[#F96176] focus:outline-none transition"
                      />
                    </div>
                  </div>
                </div>

                {/* ================= 2. COMPANY DETAILS SECTION ================= */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 pb-2.5 border-b border-gray-200">
                    <div className="p-1.5 rounded-lg bg-[#F96176]/10 text-[#F96176]">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">
                        Company Details
                      </h3>
                      <p className="text-[11px] text-gray-500">
                        Primary company information and credentials
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Company Name */}
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                        Company Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.companyName}
                        onChange={(e) =>
                          updateField("companyName", e.target.value)
                        }
                        placeholder="Apex Freight Logistics LLC"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:border-[#F96176] focus:outline-none transition"
                      />
                    </div>

                    {/* Country */}
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-gray-400" />
                        <span>
                          Country <span className="text-rose-500">*</span>
                        </span>
                      </label>
                      <select
                        required
                        value={formState.country}
                        onChange={(e) => updateField("country", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:border-[#F96176] focus:outline-none transition"
                      >
                        {SUPPORTED_COUNTRIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Country-Specific Optional Registration Fields (DOT, MC, etc.) */}
                    {countryFields.map((field) => (
                      <div
                        key={field.key}
                        className={`space-y-1.5 ${
                          countryFields.length === 1 ? "sm:col-span-2" : ""
                        }`}
                      >
                        <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                          {field.label}{" "}
                          <span className="text-gray-400 font-normal normal-case">
                            ({field.optional ? "Optional" : "Required"})
                          </span>
                        </label>
                        <input
                          type="text"
                          value={
                            formState[
                              field.key as CountryRegistrationFieldKey
                            ] || ""
                          }
                          onChange={(e) =>
                            updateField(
                              field.key as CountryRegistrationFieldKey,
                              e.target.value
                            )
                          }
                          placeholder={field.placeholder}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:border-[#F96176] focus:outline-none transition"
                        />
                      </div>
                    ))}

                    {/* Street Address */}
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                        Street Address <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.address}
                        onChange={(e) => updateField("address", e.target.value)}
                        placeholder="123 Logistics Parkway"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:border-[#F96176] focus:outline-none transition"
                      />
                    </div>

                    {/* City */}
                    <div className="space-y-1.5">
                      <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                        City <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.city}
                        onChange={(e) => updateField("city", e.target.value)}
                        placeholder="Dallas"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:border-[#F96176] focus:outline-none transition"
                      />
                    </div>

                    {/* State */}
                    <div className="space-y-1.5">
                      <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                        State <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formState.state}
                        onChange={(e) => updateField("state", e.target.value)}
                        placeholder="TX"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:border-[#F96176] focus:outline-none transition"
                      />
                    </div>

                    {/* ZIP Code */}
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block font-bold text-gray-700 uppercase tracking-wider text-[11px]">
                        ZIP Code{" "}
                        <span className="text-gray-400 font-normal normal-case">
                          (Optional)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={formState.zipCode}
                        onChange={(e) => updateField("zipCode", e.target.value)}
                        placeholder="e.g. 75201"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50/70 text-sm text-gray-900 focus:bg-white focus:border-[#F96176] focus:outline-none transition"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={handleCloseFormModal}
                    disabled={isSubmitting}
                    className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isSubmitting ||
                      emailCheck.status === "exists" ||
                      emailCheck.status === "checking"
                    }
                    className={`px-6 py-2.5 rounded-xl text-white font-bold shadow-md transition inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                      editingCustomer
                        ? "bg-[#58BB87] hover:bg-[#49a373] shadow-[#58BB87]/20"
                        : "bg-[#F96176] hover:bg-[#e0485d] shadow-[#F96176]/20"
                    }`}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>
                          {editingCustomer
                            ? "Updating Customer..."
                            : "Creating Customer..."}
                        </span>
                      </>
                    ) : (
                      <>
                        {editingCustomer ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                        <span>
                          {editingCustomer
                            ? "Update Customer"
                            : "Create Customer"}
                        </span>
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
                    {viewingCustomer.companyName ||
                      viewingCustomer.userName ||
                      viewingCustomer.name ||
                      viewingCustomer.email}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {viewingCustomer.email}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingCustomer;
                      setViewingCustomer(null);
                      handleOpenEditModal(target);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#58BB87] font-bold text-xs transition cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingCustomer(null)}
                    className="p-2 rounded-xl hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-5 text-xs max-h-[75vh] overflow-y-auto">
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Personal Details
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <DetailItem
                      label="Email Address"
                      value={viewingCustomer.email || "N/A"}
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
                      label="Account Source"
                      value={
                        viewingCustomer.accountSource === "mechanic"
                          ? "Mechanic Created"
                          : viewingCustomer.accountSource || "Mechanic Created"
                      }
                    />
                    <DetailItem
                      label="Full Name"
                      value={
                        viewingCustomer.userName ||
                        viewingCustomer.name ||
                        "Not Set (Blank)"
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Company Details
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <DetailItem
                      label="Company Name"
                      value={viewingCustomer.companyName || "N/A"}
                    />
                    <DetailItem
                      label="Country"
                      value={viewingCustomer.country || "USA"}
                    />
                    {(
                      COUNTRY_REGISTRATION_FIELDS[
                        normalizeCountry(viewingCustomer.country)
                      ] || []
                    ).map((rf) => (
                      <DetailItem
                        key={rf.key}
                        label={rf.label}
                        value={
                          String(
                            viewingCustomer[rf.key as keyof CustomerRecord] ||
                              ""
                          ) || "N/A"
                        }
                      />
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-gray-400">
                    Company Address
                  </p>
                  <p className="font-semibold text-gray-800">
                    {[
                      viewingCustomer.address,
                      formatLocationTitleCase(viewingCustomer.city),
                      viewingCustomer.state,
                      viewingCustomer.zipCode || viewingCustomer.postalCode,
                      viewingCustomer.country,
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
