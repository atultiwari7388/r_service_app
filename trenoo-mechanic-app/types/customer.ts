export interface CustomerRecord {
  uid: string;
  name: string;
  userName?: string;
  email: string;
  phoneNumber?: string;
  companyName?: string;
  country?: string;
  dot?: string;
  mc?: string;
  nsc?: string;
  cvor?: string;
  nir?: string;
  cbsa?: string;
  rfc?: string;
  ftp?: string;
  voln?: string;
  abn?: string;
  hva?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  postalCode?: string;
  // Legacy optional fields kept for older customer records
  secondaryEmail?: string;
  telephone?: string;
  licenseNumber?: string;
  socialSecurityNumber?: string;
  createBy: string;
  createdBy?: string;
  createdByWorkshopName?: string;
  role?: string;
  active?: boolean;
  createdAt?: any;
  updatedAt?: any;
}
