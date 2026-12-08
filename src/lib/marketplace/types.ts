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

export type ProductApprovalStatus =
  | "pending_review"
  | "published"
  | "revision_requested"
  | "rejected"
  | "hidden"
  | "out_of_stock";

export type ProductUnitType =
  | "kg"
  | "liter"
  | "dozen"
  | "hali"
  | "piece"
  | "jar"
  | "pot"
  | "pack";

/** Public-safe view (`public.public_source_profiles`, approved sources ONLY — ZERO private fields!). */
export interface PublicSourceProfile {
  id: string;
  slug: string;
  fullName: string;
  fullNameBn: string;
  businessName: string;
  businessNameBn: string;
  profilePhotoUrl: string;
  village: string;
  unionName: string;
  upazila: string;
  district: string;
  bio: string;
  bioBn: string;
  approvedAt: string | null;
}

export interface PilotCategoryOption {
  id: string;
  name: string;
  nameBn: string;
  slug: string;
  complaintWindowHours: number;
}

export interface SourceProductVariant {
  id: string;
  label: string;
  labelBn: string;
  weightGrams: number;
  sourcePrice: number;
  sellingPrice?: number;
  stockQty: number;
  isDefault: boolean;
}

export interface SourceProductItem {
  id: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  title: string;
  titleBn: string;
  shortDescription?: string;
  shortDescriptionBn?: string;
  description?: string;
  descriptionBn?: string;
  productionAddress?: string;
  productionAddressBn?: string;
  qualityNotes?: string;
  qualityNotesBn?: string;
  primaryImage: string;
  galleryImages?: string[];
  approvalStatus: ProductApprovalStatus;
  isActive: boolean;
  sourcePrice: number;
  unitType: ProductUnitType;
  availabilityType: "ready_now" | "coming_soon";
  availableFromDate: string | null;
  productSpecs?: Record<string, string>;
  adminReviewNote: string;
  variants: SourceProductVariant[];
  submittedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
}

export interface AdminSourceProductVariant {
  id: string;
  label: string;
  labelBn: string;
  weightGrams: number;
  sourcePrice: number;
  sellingPrice: number;
  compareAtPrice: number | null;
  stockQty: number;
  isDefault: boolean;
}

export interface AdminSourceProductItem {
  id: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  title: string;
  titleBn: string;
  shortDescription: string;
  shortDescriptionBn: string;
  description: string;
  descriptionBn: string;
  primaryImage: string;
  galleryImages: string[];
  unitType: ProductUnitType;
  isActive: boolean;
  approvalStatus: ProductApprovalStatus;
  sourcePrice: number;
  productionAddress: string;
  productionAddressBn: string;
  qualityNotes: string;
  qualityNotesBn: string;
  availabilityType: "ready_now" | "coming_soon";
  availableFromDate: string | null;
  productSpecs: Record<string, string>;
  adminReviewNote: string;
  submittedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
  variants: AdminSourceProductVariant[];
  source: {
    id: string;
    slug: string;
    status: SourceStatus;
    fullName: string;
    fullNameBn: string;
    businessName: string;
    businessNameBn: string;
    village: string;
    unionName: string;
    upazila: string;
    district: string;
    mobile: string;
    profilePhotoUrl: string;
  } | null;
}

export interface AdminSourceProductCounts {
  total: number;
  pendingReview: number;
  published: number;
  revisionRequested: number;
  rejected: number;
  hidden: number;
}
