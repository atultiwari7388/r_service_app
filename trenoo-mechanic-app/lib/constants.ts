export const APP_CONFIG = {
  name: "Treno Mechanic Fleet & Trailer Platform",
  companyName: "Regal Application LLC",
  copyright: "© Regal Application LLC, All Rights Reserved.",
  contact: {
    email: "team@trenoops.com",
    address: "California, 93711, USA",
    phone: "+15593886914",
    phoneDisplay: "+1 (559) 388-6914",
    whatsappUrl: "https://wa.me/15593886914",
  },
  social: {
    facebook: "https://facebook.com",
    twitter: "https://twitter.com",
    instagram: "https://instagram.com",
  },
  colors: {
    primary: "#F96176",
    primaryHover: "#e0485d",
    primaryLight: "#FFEBF3",
    secondary: "#58BB87",
    secondaryHover: "#48a674",
    secondaryLight: "#EAF8F1",
    navy: "#0B132B",
    navyCard: "#1C2541",
    navyHover: "#273469",
    orange: "#FF9900",
    tertiary: "#F96176",
  },
};

export const FLEET_VEHICLE_TYPES = [
  "Service Truck",
  "Service Van",
  "Pickup Truck",
  "Tow Truck / Wrecker",
  "Flatbed Tow Truck",
  "Service / Equipment Trailer",
  "Other",
] as const;

export interface SidebarMenuItem {
  key: string;
  label: string;
  href: string;
  description: string;
}

// Exactly 7 menus requested by user (NO submenus):
// Jobs, My Services, Invoice, Check, Inspections, Team, Reports, Export
export const SIDEBAR_MENU_ITEMS: SidebarMenuItem[] = [
  {
    key: "jobs",
    label: "Jobs",
    href: "/jobs",
    description: "Commercial truck & trailer work orders and bay assignments",
  },
  {
    key: "earnings",
    label: "Earnings",
    href: "/earnings",
    description: "Job earnings, platform commission & settlements",
  },
  {
    key: "my-services",
    label: "My Services",
    href: "/my-services",
    description: "Commercial repair capabilities and emergency specialties",
  },
  {
    key: "my-companies",
    label: "My Companies",
    href: "/my-companies",
    description: "Manage company profiles, active status, DOT/MC credentials",
  },
  {
    key: "my-vehicles",
    label: "My Vehicles",
    href: "/account/my-vehicles",
    description: "Manage commercial repair rigs, service fleet, and trailer chassis",
  },
  {
    key: "invoice",
    label: "Invoices",
    href: "/invoice",
    description: "Fleet billing, parts & labor work orders, accounts receivable",
  },
  {
    key: "check",
    label: "Checks",
    href: "/check",
    description: "Vendor checks, fleet driver payout drafts, bank ledger",
  },
  {
    key: "inspections",
    label: "Inspections",
    href: "/inspections",
    description: "Annual DOT inspections, 90-day BIT, trailer chassis audits",
  },
  {
    key: "team",
    label: "Team/Mechanic",
    href: "/team",
    description: "Heavy duty diesel technicians, trailer specialists, shop bays",
  },
  // {
  //   key: "customers",
  //   label: "Customers",
  //   href: "/customers",
  //   description: "Create and manage fleet customer and driver accounts",
  // },
  {
    key: "reports",
    label: "Reports",
    href: "/reports",
    description: "Fleet maintenance turnaround & parts analytics",
  },
  {
    key: "export",
    label: "Export Data",
    href: "/export",
    description: "QuickBooks accounting & DOT compliance export",
  },
];
