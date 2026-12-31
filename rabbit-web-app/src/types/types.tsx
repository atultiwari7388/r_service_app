import { Timestamp } from "firebase/firestore";
import { OwnerCurrentSubscription } from "./subscription";
import type { AssignmentStatus, ChargeBreakdown, JobStatusCode } from "@/lib/jobWorkflow";
import type { AppliedCommission } from "@/lib/commission";

export interface LocationLatLng {
  latitude: number;
  longitude: number;
}

export interface AddressType {
  id: string;
  address: string;
  addressType: string;
  date: Timestamp;
  isAddressSelected: boolean;
  location: LocationLatLng;
}

export interface LoginFormValues {
  email: string;
  password: string;
}

export interface SignupFormValues {
  name: string;
  email: string;
  address: string;
  phoneNumber: string;
  password: string;
}

export interface ForgotPasswordFormValues {
  email: string;
}

/** Profile */

export interface ProfileValues {
  active: boolean;
  address: string;
  createdBy: string;
  created_at: Timestamp;
  email: string;
  fcmToken: string;
  isLocationSet: boolean;
  isNotificationOn: boolean;
  isTeamMember: boolean;
  lastAddress: string;
  phoneNumber: string;
  profilePicture: string;
  role: string;
  uid: string;
  updated_at: Timestamp;
  userName: string;
  wallet: number;
  perMileCharge: string;
  vehicleRange: string;
  city: string;
  state: string;
  country: string;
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
  isAdd: boolean;
  isEdit: boolean;
  isView: boolean;
  isOwner: boolean;
  isCheque?: boolean;
  chequePermission?: {
    view?: boolean;
    edit?: boolean;
    add?: boolean;
  };
  isDispatch?: boolean;
  dispatchPermission?: {
    view?: boolean;
    edit?: boolean;
    add?: boolean;
  };
  expensesPermission?: {
    view?: boolean;
    edit?: boolean;
    add?: boolean;
  };
  isGuest?: boolean;
  isAnonymous?: boolean;
  isSubscriptionPurchase?: boolean;
  currentSubscription?: OwnerCurrentSubscription;
}

/** Services */

export interface ServiceType {
  title: string;
  image_type: number;
  price_type: number;
  priority: number;
  image: string;
  isFeatured: boolean;
}

/** Companies */

export interface CompanyType {
  id: string;
  companyName: string;
  dot: string;
  mc: string;
  nsc?: string;
  cvor?: string;
  nir?: string;
  cbsa?: string;
  rfc?: string;
  ftp?: string;
  voln?: string;
  abn?: string;
  hva?: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode?: string;
  isDefault: boolean;
  isActive: boolean;
  created_at?: Timestamp | Date;
  updated_at?: Timestamp | Date;
}

/** Vehicles */

export interface VehicleTypes {
  id: string;
  companyName: string;
  engineName: string;
  createdAt: Timestamp;
  currentReading: string;
  dot: string;
  engineNumber: string;
  iccms: string;
  isSet: boolean;
  licensePlate: string | null;
  vehicleNumber: string;
  vehicleType: string;
  vin: string | null;
  year: Timestamp;
  active: boolean;
  currentMiles: string;
  hoursReading: string;
  currentMilesArray?: { date: any; miles?: string | number; value?: string }[];
  hoursReadingArray?: { date: any; hours?: string | number; reading?: string | number; value?: string }[];
  myCompany?: string;
  mycomId?: string;
  updatedAt?: string;
  isAssignedToOther?: boolean;
  sharingPending?: boolean;
  sharedWith?: {
    borrowerId?: string;
    borrowerName?: string;
    borrowerCompanyName?: string;
    borrowerEmail?: string;
  };
}

/** Mechanics Offer and User History Interface */

export interface MechanicsOffer {
  arrivalCharges: string;
  fixPrice: number;
  languages: string[];
  latitude: number;
  longitude: number;
  mDp: string;
  mId: string;
  mName: string;
  workshopName?: string;
  mNumber: string;
  mechanicAddress: string;
  offerAcceptedDate: Timestamp;
  perHourCharges: string;
  rating: string;
  reviewSubmitted: boolean;
  status: number;
  time: 10;
  finalDiagnosedAmount?: number;
  inspectionNotes?: string;
  inspectionCompletedAt?: Timestamp | Date | any;
  repairCompletedByTechnician?: boolean;
  repairFinishedAt?: Timestamp | Date | any;
  customerSignOff?: boolean;
  customerSignOffAt?: Timestamp | Date | any;
  assignedMemberId?: string;
  assignedMemberName?: string;
  assignedMemberPhone?: string;
  assignedMemberCity?: string;
  isAssignedByOwner?: boolean;
  assignmentStatus?: AssignmentStatus | (string & {});
  memberAcceptedAt?: Timestamp | Date | any;
  isPaid?: boolean;
  paidAmount?: number;
  cancelReason?: string;
}

export interface HistoryItem {
  cancelBy: string;
  cancelReason: string;
  companyName: string;
  description: string;
  fixPriceEnabled: boolean;
  id: string;
  images: string[];
  isImageSelected: boolean;
  mRating: string;
  mReview: string;
  mReviewSubmitted: boolean;
  mechanicsOffer: MechanicsOffer[];
  nearByDistance: number;
  orderDate: Timestamp;
  orderId: string;
  ownerId: string;
  payMode: string;
  rating: string;
  review: string;
  reviewSubmitted: boolean;
  role: string;
  selectedService: string;
  /** JobStatusCode: 0 open, 2 accepted/upfront pending, 3 arrival paid, 4 ongoing, 5 completed, -1 cancelled */
  status: JobStatusCode | number;
  userDeliveryAddress: string;
  userId: string;
  userLat: number;
  userLong: number;
  userName: string;
  userPhoneNumber: string;
  userPhoto: string;
  vehicleNumber: string;
  engineName?: string;
  isGuest?: boolean;
  finalDiagnosedAmount?: number;
  inspectionNotes?: string;
  inspectionCompletedAt?: Timestamp | Date | any;
  repairCompletedByTechnician?: boolean;
  repairFinishedAt?: Timestamp | Date | any;
  mechanicCompletedAt?: Timestamp | Date | any;
  mechanicCompleteTime?: string;
  jobStartedAt?: Timestamp | Date | any;
  jobDurationMinutes?: number;
  hoursWorked?: number;
  chargeBreakdown?: ChargeBreakdown;
  customerSignOff?: boolean;
  customerSignOffAt?: Timestamp | Date | any;
  customerSignOffRejected?: boolean;
  customerSignOffNote?: string;
  assignedMemberId?: string;
  assignedMemberName?: string;
  assignedMemberPhone?: string;
  assignedMemberCity?: string;
  assignedByOwnerId?: string;
  isAssignedByOwner?: boolean;
  assignmentStatus?: AssignmentStatus | (string & {});
  memberAcceptedAt?: Timestamp | Date | any;
  memberArrivedAtSite?: boolean;
  memberArrivedAt?: Timestamp | Date | any;
  isPaid?: boolean;
  paidAmount?: number;
  totalPaidAmount?: number;
  upfrontPaidAmount?: number;
  upfrontPayMode?: string;
  upfrontPaymentStatus?: string;
  finalPayMode?: string;
  finalPaymentMethod?: string;
  finalPaymentStatus?: string;
  finalPaidAmount?: number;
  finalCalculatedAmount?: number;
  finalBargained?: boolean;
  finalPaymentPaid?: boolean;
  paidAt?: string | Timestamp | Date;
  paidCurrency?: string;
  currency?: string;
  // On-site arrival & inspection (see src/lib/jobWorkflow.ts for the lifecycle)
  arrivedAtLocation?: boolean;
  arrivedAt?: Timestamp | Date | any;
  estimatedRepairMinutes?: number;
  activeJobStartedAt?: Timestamp | Date | any;
  handoverRequested?: boolean;
  // Commission & settlement (see lib/commission.ts)
  mechanicCommission?: number; // locked at inspection from the workshop owner's plan
  mechanicCommissionRule?: AppliedCommission;
  mechanicNetEarning?: number;
  customerServiceFee?: number; // locked at payment from the customer's plan
  customerServiceFeeRule?: AppliedCommission;
  totalAmountDue?: number; // work order + customer service fee
  settlementId?: string; // jobSettlements/{id}, written at customer sign-off (status lives there)
}
