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
