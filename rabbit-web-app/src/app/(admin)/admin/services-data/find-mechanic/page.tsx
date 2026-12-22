"use client";

import React, { useEffect, useMemo, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "@/lib/firebase";
import ServicesDataModeTabs from "@/components/admin/ServicesDataModeTabs";
import {
  Wrench,
  RefreshCw,
  Search,
  Plus,
  Edit2,
  Trash2,
  Copy,
  Download,
  X,
  Star,
  Image as ImageIcon,
  DollarSign,
  Code2,
  Table as TableIcon,
  Upload,
  AlertTriangle,
  ArrowUpDown,
} from "lucide-react";
import toast from "react-hot-toast";

export interface FindMechanicServiceItem {
  title: string;
  image: string;
  image_type: number; // 0 = optional/none, 1 = mandatory
  price_type: number; // 0 = variable/quote, 1 = fixed
  priority: number;
  isFeatured: boolean;
  [key: string]: unknown;
}

type FeaturedFilter = "all" | "featured" | "standard";
type BinaryTypeFilter = "all" | "0" | "1";
type SortOption = "original" | "priority_asc" | "priority_desc" | "title_asc";

const EMPTY_FORM: FindMechanicServiceItem = {
  title: "",
  image: "",
  image_type: 0,
  price_type: 0,
  priority: 1,
  isFeatured: false,
};

function normalizeServiceItem(raw: Record<string, unknown>): FindMechanicServiceItem {
  return {
    ...raw,
    title: String(raw?.title ?? "").trim(),
    image: typeof raw?.image === "string" ? raw.image.trim() : "",
    image_type: Number(raw?.image_type) === 1 ? 1 : 0,
    price_type: Number(raw?.price_type) === 1 ? 1 : 0,
    priority: Number.isFinite(Number(raw?.priority)) ? Number(raw.priority) : 0,
    isFeatured: Boolean(raw?.isFeatured),
  };
}

export default function AdminFindMechanicServicesPage() {
  const [services, setServices] = useState<FindMechanicServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState("");
  const [featuredFilter, setFeaturedFilter] = useState<FeaturedFilter>("all");
  const [imageTypeFilter, setImageTypeFilter] = useState<BinaryTypeFilter>("all");
  const [priceTypeFilter, setPriceTypeFilter] = useState<BinaryTypeFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("original");
  const [activeTab, setActiveTab] = useState<"services" | "json">("services");

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [formData, setFormData] = useState<FindMechanicServiceItem>(EMPTY_FORM);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Delete confirmation state
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    service: FindMechanicServiceItem | null;
    index: number | null;
  }>({
    isOpen: false,
    service: null,
    index: null,
  });

  const fetchServices = async () => {
    setLoading(true);
    try {
      const docRef = doc(db, "metadata", "servicesList");
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const rawData = docSnap.data();
        if (Array.isArray(rawData?.data)) {
          const parsed = rawData.data
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
            .map(normalizeServiceItem);
          setServices(parsed);
        } else {
          setServices([]);
        }
      } else {
        setServices([]);
      }
    } catch (err: any) {
      console.error("Error fetching metadata/servicesList:", err);
      toast.error(`Failed to load Find Mechanic services: ${err?.message || "Unknown error"}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchServices();
  }, []);

  const persistServices = async (
    updatedList: FindMechanicServiceItem[],
    successMsg = "Changes saved to Firebase!"
  ) => {
    setSaving(true);
    try {
      const docRef = doc(db, "metadata", "servicesList");
      await setDoc(docRef, { data: updatedList }, { merge: true });
      setServices(updatedList);
      toast.success(successMsg);
      return true;
    } catch (err: any) {
      console.error("Error saving metadata/servicesList:", err);
      toast.error(`Failed to save: ${err?.message || "Unknown error"}`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleOpenAddModal = () => {
    const nextPriority =
      services.length > 0
        ? Math.max(...services.map((s) => Number(s.priority) || 0)) + 1
        : 1;
    setModalMode("add");
    setEditingIndex(null);
    setFormData({
      ...EMPTY_FORM,
      priority: nextPriority,
    });
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (service: FindMechanicServiceItem, index: number) => {
    setModalMode("edit");
    setEditingIndex(index);
    setFormData({ ...service });
    setIsModalOpen(true);
  };

  const handleCloneService = (service: FindMechanicServiceItem) => {
    setModalMode("add");
    setEditingIndex(null);
    setFormData({
      ...service,
      title: `${service.title} (Copy)`,
    });
    setIsModalOpen(true);
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    try {
      const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storageRef = ref(storage, `service_images/${Date.now()}_${sanitizedName}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setFormData((prev) => ({ ...prev, image: url }));
      toast.success("Image uploaded successfully");
    } catch (err: any) {
      console.error("Error uploading service image:", err);
      toast.error(`Image upload failed: ${err?.message || "Unknown error"}`);
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = formData.title.trim();
    if (!trimmedTitle) {
      toast.error("Please enter a service title");
      return;
    }

    const duplicateIdx = services.findIndex(
      (s, idx) =>
        s.title.toLowerCase() === trimmedTitle.toLowerCase() &&
        (modalMode === "add" || idx !== editingIndex)
    );
    if (duplicateIdx !== -1) {
      toast.error(`Service "${trimmedTitle}" already exists.`);
      return;
    }

    const normalizedItem: FindMechanicServiceItem = {
      ...formData,
      title: trimmedTitle,
      image: (formData.image || "").trim(),
      image_type: Number(formData.image_type) === 1 ? 1 : 0,
      price_type: Number(formData.price_type) === 1 ? 1 : 0,
      priority: Number.isFinite(Number(formData.priority)) ? Number(formData.priority) : 0,
      isFeatured: Boolean(formData.isFeatured),
    };

    let updatedList: FindMechanicServiceItem[];
    if (modalMode === "add") {
      updatedList = [...services, normalizedItem];
    } else {
      if (editingIndex === null || editingIndex < 0 || editingIndex >= services.length) {
        return;
      }
      updatedList = [...services];
      updatedList[editingIndex] = normalizedItem;
    }

    const ok = await persistServices(
      updatedList,
      modalMode === "add" ? "Service added successfully!" : "Service updated successfully!"
    );
    if (ok) {
      setIsModalOpen(false);
    }
  };

  const handleToggleFeatured = async (index: number) => {
    if (saving || index < 0 || index >= services.length) return;
    const updatedList = [...services];
    updatedList[index] = {
      ...updatedList[index],
      isFeatured: !updatedList[index].isFeatured,
    };
    await persistServices(
      updatedList,
      updatedList[index].isFeatured
        ? `"${updatedList[index].title}" added to Quick Services`
        : `"${updatedList[index].title}" removed from Quick Services`
    );
  };

  const handleConfirmDelete = async () => {
    if (deleteModal.index === null) return;
    const updatedList = services.filter((_, idx) => idx !== deleteModal.index);
    const ok = await persistServices(updatedList, "Service deleted successfully");
    if (ok) {
      setDeleteModal({ isOpen: false, service: null, index: null });
    }
  };

  const handleDownloadBackup = () => {
    const dataStr =
      "data:text/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify({ data: services }, null, 2));
    const anchor = document.createElement("a");
    anchor.setAttribute("href", dataStr);
    anchor.setAttribute(
      "download",
      `servicesList_backup_${new Date().toISOString().slice(0, 10)}.json`
    );
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    toast.success("Backup JSON downloaded!");
  };

  // Preserve original Firestore array index across filtering & sorting
  const displayedRows = useMemo(() => {
    const indexed = services.map((item, originalIndex) => ({
      item,
      originalIndex,
    }));

    const filtered = indexed.filter(({ item }) => {
      if (featuredFilter === "featured" && !item.isFeatured) return false;
      if (featuredFilter === "standard" && item.isFeatured) return false;

      if (imageTypeFilter !== "all" && String(item.image_type) !== imageTypeFilter) {
        return false;
      }
      if (priceTypeFilter !== "all" && String(item.price_type) !== priceTypeFilter) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return item.title.toLowerCase().includes(q);
      }

      return true;
    });

    if (sortBy === "priority_asc") {
      filtered.sort((a, b) => a.item.priority - b.item.priority);
    } else if (sortBy === "priority_desc") {
      filtered.sort((a, b) => b.item.priority - a.item.priority);
    } else if (sortBy === "title_asc") {
      filtered.sort((a, b) => a.item.title.localeCompare(b.item.title));
    }

    return filtered;
  }, [services, featuredFilter, imageTypeFilter, priceTypeFilter, searchQuery, sortBy]);

  const featuredCount = useMemo(
    () => services.filter((s) => s.isFeatured).length,
    [services]
  );
  const mandatoryImageCount = useMemo(
    () => services.filter((s) => s.image_type === 1).length,
    [services]
  );
  const fixedPriceCount = useMemo(
    () => services.filter((s) => s.price_type === 1).length,
    [services]
  );

  return (
    <div className="space-y-6">
      <ServicesDataModeTabs />

      {/* Header Banner */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-rose-50 border border-rose-100 rounded-lg text-[#F96176]">
              <Wrench className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl font-bold text-gray-900">
                  Services Data — For Find Mechanic
                </h1>
                <span className="px-2 py-0.5 text-[11px] font-bold bg-[#F96176]/10 text-[#F96176] rounded-full">
                  {services.length} Total Services
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-1">
                Manage roadside assistance services in{" "}
                <code className="px-1.5 py-0.5 bg-gray-100 rounded text-[11px] font-mono text-gray-700">
                  metadata/servicesList
                </code>{" "}
                including Quick Picks (isFeatured), image requirements, pricing type, and priority.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleOpenAddModal}
              className="flex items-center gap-2 px-4 py-2 bg-[#F96176] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#F96176]/90 transition shadow-sm"
            >
              <Plus className="w-4 h-4" /> Add Service
            </button>
            <button
              onClick={fetchServices}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-300 text-gray-700 text-xs sm:text-sm font-semibold rounded-lg hover:bg-gray-50 transition shadow-xs disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={handleDownloadBackup}
              className="flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-300 text-gray-700 text-xs sm:text-sm font-semibold rounded-lg hover:bg-gray-50 transition shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export JSON</span>
            </button>
          </div>
        </div>
      </div>

      {/* Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div
          onClick={() => setFeaturedFilter("all")}
          className={`bg-white p-4 rounded-xl border transition cursor-pointer shadow-xs ${
            featuredFilter === "all"
              ? "border-[#F96176] ring-1 ring-[#F96176]"
              : "border-gray-200 hover:border-gray-300"
          }`}
        >
          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
            All Services
          </span>
          <div className="text-2xl font-bold text-gray-900">{services.length}</div>
          <span className="text-xs text-gray-500 mt-0.5 block">Total in servicesList</span>
        </div>

        <div
          onClick={() =>
            setFeaturedFilter((prev) => (prev === "featured" ? "all" : "featured"))
          }
          className={`bg-white p-4 rounded-xl border transition cursor-pointer shadow-xs ${
            featuredFilter === "featured"
              ? "border-[#F96176] ring-1 ring-[#F96176]"
              : "border-gray-200 hover:border-gray-300"
          }`}
        >
          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1 flex items-center gap-1">
            <Star className="w-3.5 h-3.5 text-amber-500" /> Quick Services
          </span>
          <div className="text-2xl font-bold text-amber-600">{featuredCount}</div>
          <span className="text-xs text-gray-500 mt-0.5 block">isFeatured: true</span>
        </div>

        <div
          onClick={() =>
            setImageTypeFilter((prev) => (prev === "1" ? "all" : "1"))
          }
          className={`bg-white p-4 rounded-xl border transition cursor-pointer shadow-xs ${
            imageTypeFilter === "1"
              ? "border-[#F96176] ring-1 ring-[#F96176]"
              : "border-gray-200 hover:border-gray-300"
          }`}
        >
          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1 flex items-center gap-1">
            <ImageIcon className="w-3.5 h-3.5 text-blue-600" /> Mandatory Image
          </span>
          <div className="text-2xl font-bold text-blue-600">{mandatoryImageCount}</div>
          <span className="text-xs text-gray-500 mt-0.5 block">image_type: 1</span>
        </div>

        <div
          onClick={() =>
            setPriceTypeFilter((prev) => (prev === "1" ? "all" : "1"))
          }
          className={`bg-white p-4 rounded-xl border transition cursor-pointer shadow-xs ${
            priceTypeFilter === "1"
              ? "border-[#F96176] ring-1 ring-[#F96176]"
              : "border-gray-200 hover:border-gray-300"
          }`}
        >
          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1 flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-emerald-600" /> Fixed Price Type
          </span>
          <div className="text-2xl font-bold text-emerald-600">{fixedPriceCount}</div>
          <span className="text-xs text-gray-500 mt-0.5 block">price_type: 1</span>
        </div>
      </div>

      {/* Filters & View Tabs */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-xs p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search service title..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F96176]/30 focus:border-[#F96176] text-gray-900"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Dropdown filters + Table/JSON toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={featuredFilter}
              onChange={(e) => setFeaturedFilter(e.target.value as FeaturedFilter)}
              className="px-3 py-2 text-xs font-semibold border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#F96176]/30"
            >
              <option value="all">Featured: All</option>
              <option value="featured">Quick Picks Only (true)</option>
              <option value="standard">Standard Only (false)</option>
            </select>

            <select
              value={imageTypeFilter}
              onChange={(e) => setImageTypeFilter(e.target.value as BinaryTypeFilter)}
              className="px-3 py-2 text-xs font-semibold border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#F96176]/30"
            >
              <option value="all">Image Type: All</option>
              <option value="1">1 — Mandatory</option>
              <option value="0">0 — None / Optional</option>
            </select>

            <select
              value={priceTypeFilter}
              onChange={(e) => setPriceTypeFilter(e.target.value as BinaryTypeFilter)}
              className="px-3 py-2 text-xs font-semibold border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#F96176]/30"
            >
              <option value="all">Price Type: All</option>
              <option value="0">Price Type 0</option>
              <option value="1">Price Type 1</option>
            </select>

            <div className="flex items-center gap-1 border border-gray-200 rounded-lg px-2.5 py-1.5 bg-white">
              <ArrowUpDown className="w-3.5 h-3.5 text-gray-400" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="text-xs font-semibold text-gray-700 bg-transparent focus:outline-none"
              >
                <option value="original">Order: Default</option>
                <option value="priority_asc">Priority: Low → High</option>
                <option value="priority_desc">Priority: High → Low</option>
                <option value="title_asc">Title: A → Z</option>
              </select>
            </div>

            <div className="inline-flex rounded-lg border border-gray-200 p-0.5 bg-gray-50">
              <button
                onClick={() => setActiveTab("services")}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition ${
                  activeTab === "services"
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" /> Table
              </button>
              <button
                onClick={() => setActiveTab("json")}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition ${
                  activeTab === "json"
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                <Code2 className="w-3.5 h-3.5" /> JSON
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
          <div className="w-8 h-8 border-4 border-[#F96176] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-500 font-medium">
            Loading Find Mechanic services...
          </p>
        </div>
      ) : activeTab === "json" ? (
        <div className="bg-gray-900 rounded-xl border border-gray-800 p-4 sm:p-6 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-mono text-gray-400">
              metadata/servicesList ({displayedRows.length} visible / {services.length} total)
            </span>
            <button
              onClick={() => {
                navigator.clipboard.writeText(JSON.stringify({ data: services }, null, 2));
                toast.success("Copied JSON to clipboard");
              }}
              className="px-3 py-1 text-xs font-semibold bg-gray-800 text-gray-200 rounded-md hover:bg-gray-700"
            >
              Copy JSON
            </button>
          </div>
          <pre className="text-xs font-mono text-emerald-300 leading-relaxed max-h-[600px] overflow-y-auto">
            {JSON.stringify(
              { data: displayedRows.map((row) => row.item) },
              null,
              2
            )}
          </pre>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/80 border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  <th className="py-3.5 px-4 w-16">#</th>
                  <th className="py-3.5 px-4">Service</th>
                  <th className="py-3.5 px-4 text-center">Priority</th>
                  <th className="py-3.5 px-4 text-center">Quick Picks (isFeatured)</th>
                  <th className="py-3.5 px-4 text-center">Image Type</th>
                  <th className="py-3.5 px-4 text-center">Price Type</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {displayedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-gray-500">
                      No services matched your filters.
                    </td>
                  </tr>
                ) : (
                  displayedRows.map(({ item, originalIndex }) => (
                    <tr
                      key={`${originalIndex}-${item.title}`}
                      className="hover:bg-gray-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono text-xs text-gray-400">
                        {originalIndex}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          {item.image ? (
                            <img
                              src={item.image}
                              alt={item.title}
                              className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0 bg-gray-100"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg border border-dashed border-gray-300 bg-gray-50 flex items-center justify-center text-gray-400 shrink-0">
                              <Wrench className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-900 truncate">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-gray-400 truncate max-w-xs">
                              {item.image ? "Image URL attached" : "No image URL"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-gray-100 text-gray-700">
                          {item.priority}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleToggleFeatured(originalIndex)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition border ${
                            item.isFeatured
                              ? "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
                              : "bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100"
                          }`}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              item.isFeatured
                                ? "fill-amber-500 text-amber-500"
                                : "text-gray-400"
                            }`}
                          />
                          <span>{item.isFeatured ? "Featured" : "Standard"}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            item.image_type === 1
                              ? "bg-blue-50 text-blue-700 border border-blue-200"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {item.image_type === 1 ? "1 (Mandatory)" : "0 (None)"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            item.price_type === 1
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {item.price_type === 1 ? "1 (Fixed)" : "0 (Variable)"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => handleOpenEditModal(item, originalIndex)}
                            title="Edit Service"
                            className="p-2 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleCloneService(item)}
                            title="Clone Service"
                            className="p-2 rounded-lg text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 transition"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() =>
                              setDeleteModal({
                                isOpen: true,
                                service: item,
                                index: originalIndex,
                              })
                            }
                            title="Delete Service"
                            className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-bold text-gray-900">
                {modalMode === "add"
                  ? "Add Find Mechanic Service"
                  : "Edit Find Mechanic Service"}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-6 space-y-5">
              {/* Title */}
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Service Title *
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="e.g. Tire Steer, Air Leak truck, Brake Service"
                  className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F96176]/30 focus:border-[#F96176] text-gray-900"
                  required
                />
              </div>

              {/* Priority & Featured */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                    Priority
                  </label>
                  <input
                    type="number"
                    value={formData.priority}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        priority: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F96176]/30 focus:border-[#F96176] text-gray-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                    Quick Services (isFeatured)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        isFeatured: !prev.isFeatured,
                      }))
                    }
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm font-semibold flex items-center justify-between transition ${
                      formData.isFeatured
                        ? "bg-amber-50 border-amber-300 text-amber-800"
                        : "bg-gray-50 border-gray-300 text-gray-700"
                    }`}
                  >
                    <span>
                      {formData.isFeatured ? "Featured (true)" : "Standard (false)"}
                    </span>
                    <Star
                      className={`w-4 h-4 ${
                        formData.isFeatured
                          ? "fill-amber-500 text-amber-500"
                          : "text-gray-400"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* image_type & price_type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                    Image Type (image_type)
                  </label>
                  <select
                    value={formData.image_type}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        image_type: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#F96176]/30"
                  >
                    <option value={0}>0 — None / Optional</option>
                    <option value={1}>1 — Mandatory</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                    Price Type (price_type)
                  </label>
                  <select
                    value={formData.price_type}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        price_type: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm border border-gray-300 rounded-lg bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#F96176]/30"
                  >
                    <option value={0}>0 — Quote / Variable</option>
                    <option value={1}>1 — Fixed Price</option>
                  </select>
                </div>
              </div>

              {/* Image Upload / URL */}
              <div className="space-y-2.5">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                  Service Image (Optional URL or Upload)
                </label>

                <div className="flex items-center gap-4">
                  {formData.image ? (
                    <img
                      src={formData.image}
                      alt="Service preview"
                      className="w-16 h-16 rounded-xl object-cover border border-gray-200 bg-gray-100 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl border border-dashed border-gray-300 bg-gray-50 flex items-center justify-center text-gray-400 shrink-0">
                      <ImageIcon className="w-6 h-6" />
                    </div>
                  )}

                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-700 cursor-pointer transition">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadingImage ? "Uploading..." : "Upload Image"}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageFileUpload}
                          disabled={uploadingImage}
                          className="hidden"
                        />
                      </label>
                      {formData.image && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((prev) => ({ ...prev, image: "" }))
                          }
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100"
                        >
                          Clear Image
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={formData.image}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          image: e.target.value,
                        }))
                      }
                      placeholder="Paste image URL or leave empty"
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F96176]/30 text-gray-900"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImage}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#F96176] rounded-lg hover:bg-[#F96176]/90 disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : modalMode === "add"
                    ? "Add Service"
                    : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteModal.isOpen && deleteModal.service && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <div className="p-2.5 rounded-full bg-red-50">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-gray-900">Delete Service</h3>
            </div>
            <p className="text-sm text-gray-600">
              Are you sure you want to remove{" "}
              <span className="font-bold text-gray-900">
                {deleteModal.service.title}
              </span>{" "}
              from{" "}
              <code className="text-xs font-mono bg-gray-100 px-1 py-0.5 rounded">
                metadata/servicesList
              </code>
              ?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() =>
                  setDeleteModal({ isOpen: false, service: null, index: null })
                }
                className="px-4 py-2 text-sm font-semibold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {saving ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
