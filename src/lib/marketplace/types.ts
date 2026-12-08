export type SourceStatus =
  | "pending"
  | "needs_info"
  | "approved"
  | "rejected"
  | "suspended";

export interface VerificationChecklist {
  nid_clear_name_match: boolean;
  face_photo_match: boolean;
  address_checked: boolean;
  phone_call_verified: boolean;
  field_visit_notes: string;
}

export interface SourceStatusResponse {
  registered: boolean;
  id?: string;
  slug?: string;
  status?: SourceStatus;
  fullName?: string;
  fullNameBn?: string;
  businessName?: string;
  businessNameBn?: string;
  profilePhotoUrl?: string;
  village?: string;
  unionName?: string;
  upazila?: string;
  district?: string;
  bio?: string;
  bioBn?: string;
  mobile?: string;
  email?: string;
  isServiceableDistrict?: boolean;
  rejectionReason?: string;
  nidUploaded?: boolean;
  nidPurged?: boolean;
  payoutChannel?: "bkash" | "nagad" | "bank" | null;
  payoutAccountNumber?: string;
  payoutAccountName?: string;
  payoutBankName?: string;
  payoutBranchName?: string;
  payoutAccountUpdatedAt?: string | null;
  authCollisionFlag?: boolean;
  unreadNotifications?: number;
  approvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminSourceRecord {
  id: string;
  userId: string;
  slug: string;
  status: SourceStatus;
  fullName: string;
  fullNameBn: string;
  businessName: string;
  businessNameBn: string;
  profilePhotoUrl: string;
  village: string;
  unionName: string;
  upazila: string;
  district: string;
  isServiceableDistrict: boolean;
  bio: string;
  bioBn: string;
  mobile: string;
  email: string;
  hasNidFiles: boolean;
  nidPurgedAt: string | null;
  payoutChannel: "bkash" | "nagad" | "bank" | null;
  payoutAccountNumber: string;
  payoutAccountName: string;
  payoutBankName: string;
  payoutBranchName: string;
  payoutAccountUpdatedAt: string | null;
  verificationChecklist: VerificationChecklist;
  adminNote: string;
  rejectionReason: string;
  failedFulfillmentCount: number;
  authCollisionFlag: boolean;
  termsAcceptedAt: string;
  termsVersion: string;
  reviewedAt: string | null;
  approvedAt: string | null;
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSourceCounts {
  total: number;
  pending: number;
  needsInfo: number;
  approved: number;
  rejected: number;
  suspended: number;
}

export interface MarketplaceSettingsData {
  comingSoonOrderMode: "disabled" | "preorder";
  payoutHoldHours: number;
  hideSellingPriceFromSource: boolean;
  serviceableDistricts: string[];
  defaultCollectionCost: number;
  defaultPackagingCost: number;
  updatedAt?: string;
}

export interface CategoryMarketplaceFlag {
  id: string;
  name: string;
  nameBn: string;
  slug: string;
  isActive: boolean;
  sourceSubmissionsEnabled: boolean;
  complaintWindowHours: number;
}

export interface InAppNotification {
  id: string;
  eventKey: string;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  actionUrl: string;
  metadata: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}
