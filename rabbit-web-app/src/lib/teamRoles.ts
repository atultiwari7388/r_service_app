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

export function resolveOfficeRole(rawInput: string): OfficeDbRole | null {
  const normalized = rawInput
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");

  if (normalized === "coowner" || normalized === "subowner") {
    return "SubOwner";
  }
  if (normalized === "manager") {
    return "Manager";
  }
  if (normalized === "accountant") {
    return "Accountant";
  }
  return null;
}

export function officeRoleToLabel(dbRole?: string | null): string {
  if (dbRole === "SubOwner") return "Co-Owner";
  if (dbRole === "Manager") return "Manager";
  if (dbRole === "Accountant") return "Accountant";
  return "";
}

export function isOfficeRole(role?: string | null): boolean {
  return role === "SubOwner" || role === "Manager" || role === "Accountant";
}
