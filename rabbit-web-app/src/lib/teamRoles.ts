export type OfficeDbRole = "SubOwner" | "Manager" | "Accountant";

export const TEAM_MEMBER_CATEGORY = "Team Member";

export const TEAM_DROPDOWN_ROLES = [
  { display: "Team Member", value: TEAM_MEMBER_CATEGORY },
  { display: "Driver", value: "Driver" },
  { display: "Vendor", value: "Vendor" },
  { display: "Other Staff", value: "Other Staff" },
] as const;

export const OFFICE_ROLE_OPTIONS: ReadonlyArray<{
  label: string;
  dbValue: OfficeDbRole;
}> = [
  { label: "Co-Owner", dbValue: "SubOwner" },
  { label: "Manager", dbValue: "Manager" },
  { label: "Accountant", dbValue: "Accountant" },
];

export function resolveOfficeRole(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const normalized = trimmed.toLowerCase().replace(/[^a-z]/g, "");
  if (normalized === "coowner" || normalized === "subowner") {
    return "SubOwner";
  }
  if (normalized === "manager") {
    return "Manager";
  }
  if (normalized === "accountant") {
    return "Accountant";
  }
  return trimmed;
}

export function officeRoleToLabel(dbRole?: string | null): string {
  if (dbRole === "SubOwner") return "Co-Owner";
  return (dbRole || "").trim();
}

export function isOfficeRole(role?: string | null): boolean {
  const trimmed = (role || "").trim();
  if (!trimmed) return false;
  return (
    trimmed !== "Driver" &&
    trimmed !== "Vendor" &&
    trimmed !== "Other Staff" &&
    trimmed !== "Owner"
  );
}

export interface CrudPermissionFlags {
  view: boolean;
  edit: boolean;
  add: boolean;
}

interface PermissionSource {
  role?: string | null;
  isOwner?: boolean;
  isTeamMember?: boolean;
  createdBy?: string | null;
  isCheque?: boolean;
  chequePermission?: Partial<CrudPermissionFlags> | null;
  isDispatch?: boolean;
  dispatchPermission?: Partial<CrudPermissionFlags> | null;
  expensesPermission?: Partial<CrudPermissionFlags> | null;
  isView?: boolean;
  isEdit?: boolean;
  isAdd?: boolean;
}

export function isTeamMemberUserData(
  userData?: PermissionSource | null,
  uid?: string | null
): boolean {
  if (!userData) return false;
  if (userData.role === "Owner" || userData.isOwner === true) return false;
  if (userData.isTeamMember === true) return true;
  const createdBy = (userData.createdBy || "").trim();
  return Boolean(createdBy && (!uid || createdBy !== uid));
}

export function resolveChequePermission(
  userData?: PermissionSource | null
): CrudPermissionFlags {
  if (!userData) return { view: false, edit: false, add: false };
  if (userData.role === "Owner" || userData.isOwner === true) {
    return { view: true, edit: true, add: true };
  }
  const cp = userData.chequePermission;
  if (cp && typeof cp === "object") {
    return {
      view: cp.view === true,
      edit: cp.edit === true,
      add: cp.add === true,
    };
  }
  const legacyCheque = userData.isCheque === true;
  return { view: legacyCheque, edit: legacyCheque, add: legacyCheque };
}

export function resolveExpensesPermission(
  userData?: PermissionSource | null
): CrudPermissionFlags {
  if (!userData) return { view: false, edit: false, add: false };
  if (userData.role === "Owner" || userData.isOwner === true) {
    return { view: true, edit: true, add: true };
  }
  const ep = userData.expensesPermission;
  if (ep && typeof ep === "object") {
    return {
      view: ep.view === true,
      edit: ep.edit === true,
      add: ep.add === true,
    };
  }
  return { view: false, edit: false, add: false };
}

export function resolveRecordsPermission(
  userData?: PermissionSource | null
): CrudPermissionFlags {
  if (!userData) return { view: false, edit: false, add: false };
  if (userData.role === "Owner" || userData.isOwner === true) {
    return { view: true, edit: true, add: true };
  }
  return {
    view: userData.isView === true,
    edit: userData.isEdit === true,
    add: userData.isAdd === true,
  };
}

export function resolveDispatchPermission(
  userData?: PermissionSource | null
): CrudPermissionFlags {
  if (!userData) return { view: false, edit: false, add: false };
  if (userData.role === "Owner" || userData.isOwner === true) {
    return { view: true, edit: true, add: true };
  }
  const dp = userData.dispatchPermission;
  if (dp && typeof dp === "object") {
    return {
      view: dp.view === true,
      edit: dp.edit === true,
      add: dp.add === true,
    };
  }
  const legacyDispatch =
    userData.isDispatch === true || userData.role === "SubOwner";
  return { view: legacyDispatch, edit: legacyDispatch, add: legacyDispatch };
}

export function hasAnyCrudPermission(perm: CrudPermissionFlags): boolean {
  return perm.view || perm.edit || perm.add;
}

/**
 * Pay Invoice is part of the Financial suite and requires at least one Expenses or Cheques permission.
 */
export function canAccessPayInvoice(
  userData?: PermissionSource | null
): boolean {
  if (!userData) return false;
  if (userData.role === "Owner" || userData.isOwner === true) return true;
  return (
    hasAnyCrudPermission(resolveExpensesPermission(userData)) ||
    hasAnyCrudPermission(resolveChequePermission(userData))
  );
}

/**
 * Standard non-check invoice payments require Financial write access (Add or Edit on Expenses or Cheques).
 */
export function canSubmitStandardPayment(
  userData?: PermissionSource | null
): boolean {
  if (!userData) return false;
  if (userData.role === "Owner" || userData.isOwner === true) return true;
  const ep = resolveExpensesPermission(userData);
  const cp = resolveChequePermission(userData);
  return ep.add || ep.edit || cp.add || cp.edit;
}
