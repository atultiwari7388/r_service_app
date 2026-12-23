"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { doc, getDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContexts";
import toast from "react-hot-toast";

export interface ServiceItem {
  id: string;
  title: string;
  image_type?: number;
  price_type?: number;
  image?: string;
  category?: string;
  description?: string;
}

export const DEFAULT_PLATFORM_SERVICES: ServiceItem[] = [
  { id: "air_leak", title: "Air Leak truck", category: "Pneumatics" },
  { id: "battery", title: "Battery", category: "Electrical" },
  { id: "brake_service", title: "Brake Service", category: "Brakes" },
  { id: "electrical", title: "Electrical", category: "Electrical" },
  { id: "engine_diagnostic", title: "Engine Diagnostic", category: "Diagnostics" },
  { id: "engine_sign", title: "Engine Sign", category: "Diagnostics" },
  { id: "fuel_def", title: "Fuel Delivery / DEF", category: "Fuel & Fluids" },
  { id: "jump_start", title: "Jump Start", category: "Emergency" },
  { id: "lockout_service", title: "Lockout Service", category: "Emergency" },
  { id: "oil_leak", title: "Oil & Fluid Leak", category: "Fuel & Fluids" },
  { id: "reefer_repair", title: "Reefer Repair", category: "Refrigeration" },
  { id: "suspension", title: "Suspension & Steering", category: "Chassis" },
  { id: "tire_steer", title: "Tire Steer", category: "Tires" },
  { id: "tire_drive", title: "Tire Drive / Trailer", category: "Tires" },
  { id: "towing", title: "Towing", category: "Emergency" },
  { id: "transmission", title: "Transmission & Clutch", category: "Drivetrain" },
].sort((a, b) =>
  a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
);

function dedupeAndSortServices(items: ServiceItem[]): ServiceItem[] {
  const seen = new Set<string>();
  const unique: ServiceItem[] = [];

  for (const item of items) {
    const title = String(item.title || "").trim();
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...item, title });
  }

  unique.sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
  );
  return unique;
}

/**
 * Deduplicates selected service titles case-insensitively and, when the
 * platform catalog is available, keeps only valid catalog titles mapped to
 * their canonical catalog casing in alphabetical order.
 */
export function normalizeSelectedServicesAgainstCatalog(
  rawSelected: unknown,
  catalogTitles?: string[]
): string[] {
  if (!Array.isArray(rawSelected)) return [];

  const catalogMap = new Map<string, string>();
  if (Array.isArray(catalogTitles) && catalogTitles.length > 0) {
    for (const t of catalogTitles) {
      const cleaned = String(t || "").trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!catalogMap.has(key)) {
        catalogMap.set(key, cleaned);
      }
    }
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of rawSelected) {
    const cleaned = String(entry || "").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;

    if (catalogMap.size > 0) {
      const canonical = catalogMap.get(key);
      if (!canonical) continue;
      seen.add(key);
      result.push(canonical);
    } else {
      seen.add(key);
      result.push(cleaned);
    }
  }

  result.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return result;
}

let cachedCatalogPromise: Promise<ServiceItem[]> | null = null;

export async function fetchPlatformCatalogServices(
  forceRefresh = false
): Promise<ServiceItem[]> {
  if (!forceRefresh && cachedCatalogPromise) {
    return cachedCatalogPromise;
  }

  const loader = (async () => {
    try {
      const docSnap = await getDoc(doc(db, "metadata", "servicesList"));
      if (docSnap.exists() && Array.isArray(docSnap.data()?.data)) {
        const rawList = docSnap.data()!.data as any[];
        const parsed: ServiceItem[] = rawList
          .map((item, index) => ({
            id: `platform_${index}_${String(item?.title || "")
              .toLowerCase()
              .replace(/\s+/g, "_")}`,
            title: String(item?.title || "").trim(),
            image_type: Number(item?.image_type) || 0,
            price_type: Number(item?.price_type) || 0,
            image: item?.image || "",
          }))
          .filter((s) => s.title.length > 0);

        if (parsed.length > 0) {
          return dedupeAndSortServices(parsed);
        }
      }
      return DEFAULT_PLATFORM_SERVICES;
    } catch (err) {
      console.warn("Could not fetch metadata/servicesList, using defaults:", err);
      return DEFAULT_PLATFORM_SERVICES;
    }
  })();

  cachedCatalogPromise = loader;
  return loader;
}

/**
 * Computes accurate active offered service count across Dashboard, Profile,
 * and Team screens by deduplicating and matching against metadata/servicesList.
 */
export function useValidSelectedServicesCount(rawSelected: unknown): number {
  const [catalogTitles, setCatalogTitles] = useState<string[] | undefined>(
    undefined
  );

  useEffect(() => {
    let active = true;
    fetchPlatformCatalogServices().then((catalog) => {
      if (active) {
        setCatalogTitles(catalog.map((c) => c.title));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return useMemo(
    () => normalizeSelectedServicesAgainstCatalog(rawSelected, catalogTitles).length,
    [rawSelected, catalogTitles]
  );
}

export function useMechanicServices() {
  const auth = useAuth();
  const user = auth?.user;
  const currentUID = user?.uid || "";

  const [platformServices, setPlatformServices] = useState<ServiceItem[]>([]);
  const [rawSelectedServices, setRawSelectedServices] = useState<string[]>([]);
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [initialSelectedServices, setInitialSelectedServices] = useState<string[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeFilter, setActiveFilter] = useState<"all" | "selected" | "unselected">("all");

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [catalog, mechanicSnap] = await Promise.all([
        fetchPlatformCatalogServices(true),
        currentUID
          ? getDoc(doc(db, "Mechanics", currentUID))
          : Promise.resolve(null),
      ]);

      setPlatformServices(catalog);

      const rawSelected =
        mechanicSnap && mechanicSnap.exists() && Array.isArray(mechanicSnap.data()?.selected_services)
          ? (mechanicSnap.data()!.selected_services as unknown[]).map((s) =>
              String(s || "").trim()
            )
          : [];

      const catalogTitles = catalog.map((c) => c.title);
      const normalized = normalizeSelectedServicesAgainstCatalog(
        rawSelected,
        catalogTitles
      );

      setRawSelectedServices(rawSelected);
      setSelectedServices(normalized);
      setInitialSelectedServices(normalized);
    } catch (err) {
      console.error("Error loading mechanic services:", err);
      toast.error("Failed to load your selected services");
    } finally {
      setIsLoading(false);
    }
  }, [currentUID]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Catalog services sorted alphabetically
  const allServices = useMemo(() => {
    return dedupeAndSortServices(platformServices);
  }, [platformServices]);

  const selectedKeySet = useMemo(() => {
    return new Set(selectedServices.map((s) => s.toLowerCase()));
  }, [selectedServices]);

  // Filtered services based on search and active filter (already sorted A–Z)
  const filteredServices = useMemo(() => {
    let result = allServices;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.category?.toLowerCase().includes(q) ||
          s.description?.toLowerCase().includes(q)
      );
    }

    if (activeFilter === "selected") {
      result = result.filter((s) => selectedKeySet.has(s.title.toLowerCase()));
    } else if (activeFilter === "unselected") {
      result = result.filter((s) => !selectedKeySet.has(s.title.toLowerCase()));
    }

    return result;
  }, [allServices, searchQuery, activeFilter, selectedKeySet]);

  const toggleService = useCallback(
    (title: string) => {
      const targetKey = title.trim().toLowerCase();
      setSelectedServices((prev) => {
        const exists = prev.some((s) => s.toLowerCase() === targetKey);
        const next = exists
          ? prev.filter((s) => s.toLowerCase() !== targetKey)
          : [...prev, title.trim()];
        return normalizeSelectedServicesAgainstCatalog(
          next,
          allServices.map((s) => s.title)
        );
      });
    },
    [allServices]
  );

  const selectAll = useCallback(() => {
    setSelectedServices(allServices.map((s) => s.title));
  }, [allServices]);

  const deselectAll = useCallback(() => {
    setSelectedServices([]);
  }, []);

  const hasChanges = useMemo(() => {
    if (selectedServices.length !== initialSelectedServices.length) return true;
    const sortedCurrent = [...selectedServices].sort();
    const sortedInitial = [...initialSelectedServices].sort();
    return sortedCurrent.some((val, idx) => val !== sortedInitial[idx]);
  }, [selectedServices, initialSelectedServices]);

  const saveServices = useCallback(async () => {
    if (!currentUID) {
      toast.error("Authentication required to save services");
      return false;
    }

    const cleanedSelection = normalizeSelectedServicesAgainstCatalog(
      selectedServices,
      allServices.map((s) => s.title)
    );

    setIsSaving(true);
    try {
      const mechanicDocRef = doc(db, "Mechanics", currentUID);
      await updateDoc(mechanicDocRef, {
        selected_services: cleanedSelection,
        custom_services: [],
        updated_at: serverTimestamp(),
      });

      setRawSelectedServices(cleanedSelection);
      setSelectedServices(cleanedSelection);
      setInitialSelectedServices(cleanedSelection);
      toast.success("Services saved successfully!");
      return true;
    } catch (err: any) {
      console.error("Error saving selected services:", err);
      toast.error(err?.message || "Error saving services. Please try again.");
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [currentUID, selectedServices, allServices]);

  return {
    allServices,
    filteredServices,
    selectedServices,
    selectedKeySet,
    rawSelectedServices,
    isLoading,
    isSaving,
    hasChanges,
    searchQuery,
    setSearchQuery,
    activeFilter,
    setActiveFilter,
    toggleService,
    selectAll,
    deselectAll,
    saveServices,
    refreshServices: loadData,
  };
}
