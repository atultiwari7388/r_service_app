"use client";

import { useAuth } from "@/contexts/AuthContexts";
import { db, functions } from "@/lib/firebase";
import { httpsCallable } from "firebase/functions";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import HashLoader from "react-spinners/HashLoader";
import { FiUploadCloud } from "react-icons/fi";
import DriverExcelImportModal from "@/components/dispatch/DriverExcelImportModal";
import { logActivity } from "@/lib/auditLogger";
import OfficeRoleSelector from "@/components/team/OfficeRoleSelector";
import {
  TEAM_DROPDOWN_ROLES,
  TEAM_MEMBER_CATEGORY,
  isOfficeRole,
  resolveOfficeRole,
} from "@/lib/teamRoles";

interface Vehicle {
  id: string;
  companyName: string;
  vehicleNumber: string;
  licensePlate: string | null;
  vin: string | null;
  year: string;
  isSet: boolean;
}

interface CreateTeamMemberForm {
  memberName: string;
  memberEmail: string;
  memberEmail2: string;
  memberPhoneNumber: string;
  memberTelephone: string;
  memberPassword: string;
  companyName: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postal: string;
  licenseNumber: string;
  socialSecurity: string;
  perMileCharge: string;
  role: string;
  payType: string;
  assignedVehicles: string[];
  recordAccess: string[];
  chequeAccess: string[];
  chequePermission: {
    view: boolean;
    edit: boolean;
    add: boolean;
  };
  dispatchPermission: {
    view: boolean;
    edit: boolean;
    add: boolean;
  };
  expensesPermission: {
    view: boolean;
    edit: boolean;
    add: boolean;
  };
  licExpiryDate: Date | null;
  dob: Date | null;
  lastDrugTest: Date | null;
  dateOfHire: Date | null;
  dateOfTermination: Date | null;
  currentDeviceId: null;
  createdFrom: string;
}

interface UserData {
  role: string;
  createdBy?: string;
}

// Role categories are shared via @/lib/teamRoles

const payTypes = ["Per Mile", "Per Trip", "Per Hour", "Monthly"];
const recordAccessOptions = ["View", "Edit", "Add"];

export default function CreateTeamMemberPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const { user } = useAuth() || { user: null };
  const currentUserId = user?.uid;
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [selectedRoleCategory, setSelectedRoleCategory] = useState("");
  const [officeRoleInput, setOfficeRoleInput] = useState("");
  const [effectiveUserId, setEffectiveUserId] = useState<string | null>(null);
  const [currentUserData, setCurrentUserData] = useState<UserData | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const [formData, setFormData] = useState<CreateTeamMemberForm>({
    memberName: "",
    memberEmail: "",
    memberEmail2: "",
    memberPhoneNumber: "",
    memberTelephone: "",
    memberPassword: "12345678",
    companyName: "",
    address: "",
    city: "",
    state: "",
    country: "",
    postal: "",
    licenseNumber: "",
    socialSecurity: "",
    perMileCharge: "",
    role: "",
    payType: "",
    assignedVehicles: [],
    recordAccess: [],
    chequeAccess: [],
    chequePermission: {
      view: false,
      edit: false,
      add: false,
    },
    dispatchPermission: {
      view: false,
      edit: false,
      add: false,
    },
    expensesPermission: {
      view: false,
      edit: false,
      add: false,
    },
    licExpiryDate: null,
    dob: null,
    lastDrugTest: null,
    dateOfHire: null,
    dateOfTermination: null,
    currentDeviceId: null,
    createdFrom: "Web",
  });

  // Fetch current user data and determine effectiveUserId
  const fetchCurrentUserData = async () => {
    if (!currentUserId) return;

    try {
      const userDoc = await getDoc(doc(db, "Users", currentUserId));
      if (userDoc.exists()) {
        const userData = userDoc.data() as UserData;
        setCurrentUserData(userData);
        console.log("Current user data:", currentUserData);

        // If current user is SubOwner, use createdBy as effectiveUserId
        // Otherwise, use their own user ID
        if (userData.role === "SubOwner" && userData.createdBy) {
          setEffectiveUserId(userData.createdBy);
        } else {
          setEffectiveUserId(currentUserId);
        }
      }
    } catch (error) {
      console.error("Error fetching current user data:", error);
      toast.error("Failed to load user data");
    }
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleRoleCategoryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextCategory = e.target.value;
    setSelectedRoleCategory(nextCategory);
    if (nextCategory === TEAM_MEMBER_CATEGORY) {
      setOfficeRoleInput("");
      setFormData((prev) => ({
        ...prev,
        role: "",
      }));
    } else {
      setOfficeRoleInput("");
      setFormData((prev) => ({
        ...prev,
        role: nextCategory,
      }));
    }
  };

  const handleOfficeRoleInputChange = (nextValue: string) => {
    setOfficeRoleInput(nextValue);
    const resolved = resolveOfficeRole(nextValue);
    setFormData((prev) => ({
      ...prev,
      role: resolved || "",
    }));
  };

  const handleDateChange = (name: string, date: Date | null) => {
    setFormData((prev) => ({
      ...prev,
      [name]: date,
    }));
  };

  const handleVehicleSelection = (vehicleId: string) => {
    setFormData((prev) => ({
      ...prev,
      assignedVehicles: prev.assignedVehicles.includes(vehicleId)
        ? prev.assignedVehicles.filter((id) => id !== vehicleId)
        : [...prev.assignedVehicles, vehicleId],
    }));
  };

  const handleAccessChange = (type: "recordAccess", value: string) => {
    setFormData((prev) => ({
      ...prev,
      [type]: prev[type].includes(value)
        ? prev[type].filter((item) => item !== value)
        : [...prev[type], value],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedRoleCategory) {
      toast.error("Please select a role");
      return;
    }

    if (selectedRoleCategory === TEAM_MEMBER_CATEGORY) {
      const resolvedOfficeRole = resolveOfficeRole(officeRoleInput);
      if (!resolvedOfficeRole) {
        toast.error("Please enter or select a role name");
        return;
      }
    }

    if (formData.role === "Vendor" || formData.role === "Other Staff") {
      if (!formData.memberName.trim()) {
        toast.error(
          formData.role === "Vendor"
            ? "Vendor Name is required"
            : "Name is required"
        );
        return;
      }
    } else {
      if (
        !formData.memberName.trim() ||
        !formData.memberEmail.trim() ||
        !formData.memberPhoneNumber.trim()
      ) {
        toast.error("Required fields missing");
        return;
      }
    }

    if (!effectiveUserId) {
      toast.error("User authentication error");
      return;
    }

    setShowConfirmation(true);
  };

  const confirmCreateMember = async () => {
    setIsLoading(true);
    setShowConfirmation(false);

    try {
      const isDirectoryRole =
        formData.role === "Vendor" || formData.role === "Other Staff";

      // Check if email exists in Users or Mechanics collection (case-insensitive) when email is provided
      if (formData.memberEmail.trim()) {
        const trimmedMemberEmail = formData.memberEmail.trim();
        const lowerMemberEmail = trimmedMemberEmail.toLowerCase();

        const userQueries = [
          getDocs(
            query(collection(db, "Users"), where("email", "==", trimmedMemberEmail))
          ),
          ...(lowerMemberEmail !== trimmedMemberEmail
            ? [
                getDocs(
                  query(
                    collection(db, "Users"),
                    where("email", "==", lowerMemberEmail)
                  )
                ),
              ]
            : []),
        ];
        const mechanicQueries = [
          getDocs(
            query(
              collection(db, "Mechanics"),
              where("email", "==", trimmedMemberEmail)
            )
          ),
          ...(lowerMemberEmail !== trimmedMemberEmail
            ? [
                getDocs(
                  query(
                    collection(db, "Mechanics"),
                    where("email", "==", lowerMemberEmail)
                  )
                ),
              ]
            : []),
        ];

        const [usersSnaps, mechanicsSnaps] = await Promise.all([
          Promise.all(userQueries),
          Promise.all(mechanicQueries),
        ]);

        const existsInUsers = usersSnaps.some((s) => !s.empty);
        const existsInMechanics = mechanicsSnaps.some((s) =>
          s.docs.some((d) => {
            const mData = d.data();
            return Boolean(mData?.uid || mData?.userName);
          })
        );

        // If email exists in either collection, show error
        if (existsInUsers || existsInMechanics) {
          toast.error("This email is already registered with another account");
          setIsLoading(false);
          return;
        }
      }

      const createTeamMember = httpsCallable(functions, "createTeamMember");

      const formatPhoneForBackend = (p: string) => {
        if (!p) return "";
        const trimmed = p.trim();
        if (trimmed.startsWith("+")) return trimmed;
        const digits = trimmed.replace(/\D/g, "");
        if (digits.length === 10) return `+1${digits}`;
        if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
        return `+1${digits}`;
      };

      const finalEmail = formData.memberEmail.trim();
      const finalPhone = formData.memberPhoneNumber.trim()
        ? formatPhoneForBackend(formData.memberPhoneNumber)
        : "";
      const finalPassword = isDirectoryRole ? "" : formData.memberPassword;

      const finalRecordAccess = formData.recordAccess;
      const finalChequePermission = formData.chequePermission;
      const finalDispatchPermission = formData.dispatchPermission;
      const finalChequeAccess =
        finalChequePermission.view ||
        finalChequePermission.edit ||
        finalChequePermission.add
          ? ["Cheque"]
          : [];
      const finalExpensesPermission = formData.expensesPermission;

      await createTeamMember({
        name: formData.memberName.trim(),
        email: finalEmail,
        email2: formData.memberEmail2.trim(),
        phone: finalPhone,
        telephone: formData.memberTelephone
          ? formatPhoneForBackend(formData.memberTelephone)
          : "",
        password: finalPassword,
        companyName: formData.companyName || formData.memberName.trim(),
        address: formData.address,
        city: formData.city,
        state: formData.state,
        country: formData.country,
        postal: formData.postal,
        licenseNum: formData.licenseNumber,
        socialSecurity: formData.socialSecurity,
        currentUId: effectiveUserId, // Use the determined effectiveUserId
        selectedRole: formData.role,
        selectedPayType: formData.payType,
        selectedVehicles: formData.assignedVehicles,
        perMileCharge: formData.perMileCharge,
        selectedRecordAccess: finalRecordAccess,
        selectedChequeAccess: finalChequeAccess,
        chequePermission: finalChequePermission,
        dispatchPermission: finalDispatchPermission,
        expensesPermission: finalExpensesPermission,
        licExpiryDate: formData.licExpiryDate?.toISOString(),
        recordAccess: finalRecordAccess,
        chequeAccess: finalChequeAccess,
        dob: formData.dob,
        lastDrugTest: formData.lastDrugTest,
        dateOfHire: formData.dateOfHire,
        dateOfTermination: formData.dateOfTermination,
        profilePicture:
          "https://firebasestorage.googleapis.com/v0/b/rabbit-service-d3d90.appspot.com/o/profile.png?alt=media&token=43b149e9-b4ee-458f-8271-5946b77ff658",
        created_at: new Date(),
        updated_at: new Date(),
        currentDeviceId: formData.currentDeviceId,
        lastLogin: new Date(),
        createdFrom: formData.createdFrom,
      });

      // Update vehicle assignments using the effectiveUserId
      if (typeof effectiveUserId === "string") {
        for (const vehicleId of formData.assignedVehicles) {
          const vehicleDoc = await getDoc(
            doc(db, "Users", effectiveUserId, "Vehicles", vehicleId)
          );

          if (vehicleDoc.exists()) {
            const vehicleData = vehicleDoc.data();
            await setDoc(
              doc(db, "Users", effectiveUserId, "Vehicles", vehicleId),
              {
                ...vehicleData,
                assigned_at: new Date(),
                createdAt: new Date(),
              }
            );
          }
        }
      }

      // Audit Log
      if (user?.uid) {
        logActivity({
          ownerId:
            typeof effectiveUserId === "string" ? effectiveUserId : user.uid,
          userId: user.uid,
          action: "TEAM_MEMBER_CREATE",
          category: "Team",
          title: `Created Team Member (${formData.role})`,
          description: `Created member ${formData.memberName} with role ${formData.role} and email ${formData.memberEmail}`,
          targetName: `${formData.memberName} (${formData.role})`,
          metadata: {
            memberEmail: formData.memberEmail,
            role: formData.role,
            assignedVehiclesCount: formData.assignedVehicles.length,
          },
          path: "/account/manage-team/create-team-member",
        });
      }

      toast.success("Team member created successfully");
      router.push("/account/manage-team");
    } catch (error) {
      console.error(error);
      toast.error("Failed to create team member: " + error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchVehicles = async () => {
    if (!effectiveUserId) return;

    setIsLoading(true);
    try {
      const vehiclesRef = collection(db, "Users", effectiveUserId, "Vehicles");

      // ✅ Fetch only active vehicles
      const q = query(vehiclesRef, where("active", "==", true));

      const snapshot = await getDocs(q);

      const vehicleList = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      setVehicles(vehicleList as Vehicle[]);
    } catch (error) {
      console.error(error);
      toast.error("Failed to fetch vehicles");
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch current user data on component mount
  useEffect(() => {
    if (currentUserId) {
      fetchCurrentUserData();
    }
  }, [currentUserId]);

  // Fetch vehicles when effectiveUserId changes
  useEffect(() => {
    if (effectiveUserId) {
      fetchVehicles();
    }
  }, [effectiveUserId]);

  if (isLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-100 fixed top-0 left-0 z-50">
        <HashLoader color="#F96176" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-3 sm:p-4 md:p-6 w-full max-w-full overflow-hidden">
      {showConfirmation && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-4 sm:p-6 max-w-md w-full mx-auto">
            <h3 className="text-lg font-medium text-gray-900 mb-4">
              {formData.role === "Vendor" || formData.role === "Other Staff"
                ? `Confirm ${formData.role} Creation`
                : "Confirm Email Address"}
            </h3>
            <p className="text-sm text-gray-500 mb-6">
              {formData.role === "Vendor" || formData.role === "Other Staff" ? (
                formData.memberEmail.trim() ? (
                  <>
                    Please verify that <strong>{formData.memberEmail}</strong>{" "}
                    is correct for {formData.role}{" "}
                    <strong>{formData.memberName}</strong>.
                  </>
                ) : (
                  <>
                    You are creating {formData.role}{" "}
                    <strong>{formData.memberName}</strong> as a directory
                    contact record (no email required).
                  </>
                )
              ) : (
                <>
                  Please verify that <strong>{formData.memberEmail}</strong> is
                  correct. After creating this team member, you won&apos;t be
                  able to change their email address. An invitation will be sent
                  to this email for account activation.
                </>
              )}
            </p>
            <div className="flex justify-end space-x-3">
              <button
                onClick={() => setShowConfirmation(false)}
                className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Go Back
              </button>
              <button
                onClick={confirmCreateMember}
                className="px-4 py-2 bg-[#F96176] text-white rounded-md text-sm font-medium hover:bg-[#e54d62]"
              >
                Confirm & Create
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-2xl mx-auto bg-white rounded-lg shadow-md p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-gray-100">
          <h1 className="text-2xl font-bold text-gray-800">
            Create Team Member
          </h1>
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#58BB87] hover:bg-[#4aa975] text-white text-xs font-bold rounded-xl transition-all shadow-sm"
          >
            <FiUploadCloud className="w-4 h-4" />
            Import Drivers via Excel
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Role Selection */}
          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700">
                Select Role
              </label>
              <select
                name="role"
                value={selectedRoleCategory}
                onChange={handleRoleCategoryChange}
                className="mt-1 block w-full rounded-md border border-gray-300 p-2"
              >
                <option value="">Select a role</option>
                {TEAM_DROPDOWN_ROLES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.display}
                  </option>
                ))}
              </select>
            </div>

            {selectedRoleCategory === TEAM_MEMBER_CATEGORY && (
              <OfficeRoleSelector
                value={officeRoleInput}
                onChange={handleOfficeRoleInputChange}
              />
            )}
          </div>

          {/* Basic Info Fields */}
          <div className="space-y-4">
            <input
              type="text"
              placeholder={
                formData.role === "Vendor" ? "Vendor Name*" : "Name*"
              }
              name="memberName"
              value={formData.memberName}
              onChange={handleInputChange}
              className="w-full p-2 border rounded"
              required
            />
            <input
              type="email"
              placeholder={
                formData.role === "Vendor" || formData.role === "Other Staff"
                  ? "Email (Optional)"
                  : "Email*"
              }
              name="memberEmail"
              value={formData.memberEmail}
              onChange={handleInputChange}
              className="w-full p-2 border rounded"
              required={
                formData.role !== "Vendor" && formData.role !== "Other Staff"
              }
            />
            {formData.role !== "Other Staff" && formData.role !== "Vendor" && (
              <input
                type="email"
                placeholder="Secondary Email"
                name="memberEmail2"
                value={formData.memberEmail2}
                onChange={handleInputChange}
                className="w-full p-2 border rounded"
              />
            )}
            <input
              type="tel"
              placeholder={
                formData.role === "Vendor" || formData.role === "Other Staff"
                  ? "Phone Number (Optional)"
                  : "Phone Number*"
              }
              name="memberPhoneNumber"
              value={formData.memberPhoneNumber}
              onChange={handleInputChange}
              className="w-full p-2 border rounded"
              required={
                formData.role !== "Vendor" && formData.role !== "Other Staff"
              }
            />
            {formData.role !== "Other Staff" && formData.role !== "Vendor" && (
              <input
                type="tel"
                placeholder="Telephone"
                name="memberTelephone"
                value={formData.memberTelephone}
                onChange={handleInputChange}
                className="w-full p-2 border rounded"
              />
            )}
            {/* Other Staff & Vendor: optional address & location fields */}
            {(formData.role === "Other Staff" ||
              formData.role === "Vendor") && (
              <>
                <input
                  type="text"
                  placeholder="Address (Optional)"
                  name="address"
                  value={formData.address}
                  onChange={handleInputChange}
                  className="w-full p-2 border rounded"
                />
                <div className="grid grid-cols-2 gap-4">
                  <input
                    type="text"
                    placeholder="City (Optional)"
                    name="city"
                    value={formData.city}
                    onChange={handleInputChange}
                    className="w-full p-2 border rounded"
                  />
                  <input
                    type="text"
                    placeholder="State (Optional)"
                    name="state"
                    value={formData.state}
                    onChange={handleInputChange}
                    className="w-full p-2 border rounded"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <input
                    type="text"
                    placeholder="Country (Optional)"
                    name="country"
                    value={formData.country}
                    onChange={handleInputChange}
                    className="w-full p-2 border rounded"
                  />
                  <input
                    type="text"
                    placeholder="Zip Code (Optional)"
                    name="postal"
                    value={formData.postal}
                    onChange={handleInputChange}
                    className="w-full p-2 border rounded"
                  />
                </div>
              </>
            )}
            {/* Fields for non-Vendor roles */}
            {formData.role !== "Vendor" && formData.role !== "Other Staff" && (
              <>
                <input
                  type="text"
                  placeholder="License Number"
                  name="licenseNumber"
                  value={formData.licenseNumber}
                  onChange={handleInputChange}
                  className="w-full p-2 border rounded"
                />

                <input
                  type="text"
                  placeholder="Social Security Number"
                  name="socialSecurity"
                  value={formData.socialSecurity}
                  onChange={handleInputChange}
                  className="w-full p-2 border rounded"
                />

                <input
                  type="text"
                  placeholder="Address"
                  name="address"
                  value={formData.address}
                  onChange={handleInputChange}
                  className="w-full p-2 border rounded"
                />

                <div className="grid grid-cols-2 gap-4">
                  <input
                    type="text"
                    placeholder="City*"
                    name="city"
                    value={formData.city}
                    onChange={handleInputChange}
                    className="w-full p-2 border rounded"
                    required
                  />

                  <input
                    type="text"
                    placeholder="State*"
                    name="state"
                    value={formData.state}
                    onChange={handleInputChange}
                    className="w-full p-2 border rounded"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <input
                    type="text"
                    placeholder="Country*"
                    name="country"
                    value={formData.country}
                    onChange={handleInputChange}
                    className="w-full p-2 border rounded"
                    required
                  />

                  <input
                    type="text"
                    placeholder="Zip Code"
                    name="postal"
                    value={formData.postal}
                    onChange={handleInputChange}
                    className="w-full p-2 border rounded"
                  />
                </div>

                {/* Date Fields */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      License Expiry Date
                    </label>
                    <input
                      type="date"
                      onChange={(e) =>
                        handleDateChange("licExpiryDate", e.target.valueAsDate)
                      }
                      className="w-full p-2 border rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      onChange={(e) =>
                        handleDateChange("dob", e.target.valueAsDate)
                      }
                      className="w-full p-2 border rounded"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Last Drug Test
                    </label>
                    <input
                      type="date"
                      onChange={(e) =>
                        handleDateChange("lastDrugTest", e.target.valueAsDate)
                      }
                      className="w-full p-2 border rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">
                      Date of Hire
                    </label>
                    <input
                      type="date"
                      onChange={(e) =>
                        handleDateChange("dateOfHire", e.target.valueAsDate)
                      }
                      className="w-full p-2 border rounded"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Date of Termination
                  </label>
                  <input
                    type="date"
                    onChange={(e) =>
                      handleDateChange(
                        "dateOfTermination",
                        e.target.valueAsDate
                      )
                    }
                    className="w-full p-2 border rounded"
                  />
                </div>

                {/* Pay Type Selection - Show for login-enabled roles */}
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Pay Type
                  </label>
                  <select
                    name="payType"
                    value={formData.payType}
                    onChange={handleInputChange}
                    className="mt-1 block w-full rounded-md border border-gray-300 p-2"
                  >
                    <option value="">Select pay type</option>
                    {payTypes.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Driver Specific Fields */}
                {formData.role === "Driver" &&
                  formData.payType === "Per Mile" && (
                    <input
                      type="number"
                      placeholder="Pay Per Mile"
                      name="perMileCharge"
                      value={formData.perMileCharge}
                      onChange={handleInputChange}
                      className="w-full p-2 border rounded"
                    />
                  )}

                {/* Vehicle Assignment - Show for Team Members, Drivers, and Other Staff */}
                {(isOfficeRole(formData.role) ||
                  formData.role === "Driver" ||
                  formData.role === "Other Staff") && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Assign Vehicles (Optional)
                    </label>
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm text-gray-500">
                        {formData.assignedVehicles.length} selected
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            formData.assignedVehicles.length === vehicles.length
                          ) {
                            setFormData((prev) => ({
                              ...prev,
                              assignedVehicles: [],
                            }));
                          } else {
                            setFormData((prev) => ({
                              ...prev,
                              assignedVehicles: vehicles.map(
                                (vehicle) => vehicle.id
                              ),
                            }));
                          }
                        }}
                        className="text-sm text-blue-600 hover:text-blue-800"
                      >
                        {formData.assignedVehicles.length === vehicles.length
                          ? "Deselect All"
                          : "Select All"}
                      </button>
                    </div>
                    <div className="space-y-2 border rounded p-2 max-h-60 overflow-y-auto">
                      {/* Sort vehicles alphabetically by vehicleNumber before mapping */}
                      {[...vehicles]
                        .sort((a, b) =>
                          a.vehicleNumber.localeCompare(b.vehicleNumber)
                        )
                        .map((vehicle) => (
                          <label
                            key={vehicle.id}
                            className="flex items-center space-x-2"
                          >
                            <input
                              type="checkbox"
                              checked={formData.assignedVehicles.includes(
                                vehicle.id
                              )}
                              onChange={() =>
                                handleVehicleSelection(vehicle.id)
                              }
                            />
                            <span>
                              {vehicle.vehicleNumber} - {vehicle.companyName}
                            </span>
                          </label>
                        ))}
                    </div>
                  </div>
                )}

                {/* Record Access Controls */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Record Access
                  </label>
                  <div className="space-y-2 border rounded p-2">
                    {recordAccessOptions.map((access) => (
                      <label
                        key={access}
                        className="flex items-center space-x-2"
                      >
                        <input
                          type="checkbox"
                          checked={formData.recordAccess.includes(access)}
                          onChange={() =>
                            handleAccessChange("recordAccess", access)
                          }
                        />
                        <span>{access}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Expenses Permission */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Expenses Permission
                  </label>
                  <div className="space-y-2 border rounded p-2">
                    {(["view", "edit", "add"] as const).map((perm) => (
                      <label key={perm} className="flex items-center space-x-2">
                        <input
                          type="checkbox"
                          checked={formData.expensesPermission[perm]}
                          onChange={(e) =>
                            setFormData((prev) => ({
                              ...prev,
                              expensesPermission: {
                                ...prev.expensesPermission,
                                [perm]: e.target.checked,
                              },
                            }))
                          }
                        />
                        <span className="capitalize">{perm}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Cheque & Dispatch Permissions - Show for Team Member roles (Co-Owner, Manager, Accountant, and custom roles) */}
                {isOfficeRole(formData.role) && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Cheque Permission
                      </label>
                      <div className="space-y-2 border rounded p-2">
                        {(["view", "edit", "add"] as const).map((perm) => (
                          <label
                            key={perm}
                            className="flex items-center space-x-2"
                          >
                            <input
                              type="checkbox"
                              checked={formData.chequePermission[perm]}
                              onChange={(e) =>
                                setFormData((prev) => ({
                                  ...prev,
                                  chequePermission: {
                                    ...prev.chequePermission,
                                    [perm]: e.target.checked,
                                  },
                                }))
                              }
                            />
                            <span className="capitalize">{perm}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Dispatch Permission
                      </label>
                      <div className="space-y-2 border rounded p-2">
                        {(["view", "edit", "add"] as const).map((perm) => (
                          <label
                            key={perm}
                            className="flex items-center space-x-2"
                          >
                            <input
                              type="checkbox"
                              checked={formData.dispatchPermission[perm]}
                              onChange={(e) =>
                                setFormData((prev) => ({
                                  ...prev,
                                  dispatchPermission: {
                                    ...prev.dispatchPermission,
                                    [perm]: e.target.checked,
                                  },
                                }))
                              }
                            />
                            <span className="capitalize">{perm}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {/** Don't show password for vendor and other staff */}
            {formData.role !== "Vendor" && formData.role !== "Other Staff" && (
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="Password*"
                  name="memberPassword"
                  value={formData.memberPassword}
                  onChange={handleInputChange}
                  className="w-full p-2 border rounded pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? (
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  ) : (
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                      />
                    </svg>
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end space-x-4">
            <Link href="/account/manage-team">
              <button
                type="button"
                className="px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
              >
                Cancel
              </button>
            </Link>
            <button
              type="submit"
              className="px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-[#F96176] hover:bg-[#e54d62]"
            >
              Create Member
            </button>
          </div>
        </form>
      </div>

      {isImportModalOpen && effectiveUserId && (
        <DriverExcelImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          effectiveUserId={effectiveUserId}
          onSuccess={() => router.push("/account/manage-team")}
        />
      )}
    </div>
  );
}
