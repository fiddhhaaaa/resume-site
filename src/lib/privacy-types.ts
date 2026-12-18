// --------------------------------------------------
// CUSTOMER PRIVACY MANAGEMENT TYPES
// --------------------------------------------------

export type PrivacyIdentifierType =
  | "email"
  | "phone";

export type PrivacyIdentifier = {
  type: PrivacyIdentifierType;
  value: string;
};

// --------------------------------------------------
// REVIEWABLE RECORD TYPES
// --------------------------------------------------

export type PrivacyRecordType =
  | "lead"
  | "order"
  | "report"
  | "report_request"
  | "service_request"
  | "manual_paid_customer";

export type PrivacyMatchType =
  | "direct"
  | "linked";

export type PrivacyRecordAction =
  | "delete"
  | "anonymize";

export type PrivacyRecordReference = {
  type: PrivacyRecordType;
  id: string;
};

// --------------------------------------------------
// PRIVACY PREVIEW RECORD
// --------------------------------------------------

export type PrivacyPreviewRecord = {
  id: string;

  type: PrivacyRecordType;

  reference: string;

  name: string | null;

  email: string | null;

  phoneNumber: string | null;

  status: string | null;

  createdAt: string;

  matchType: PrivacyMatchType;

  action: PrivacyRecordAction;

  relatedRecords: PrivacyRecordReference[];

  warnings: string[];
};

// --------------------------------------------------
// PRIVACY PREVIEW SUMMARY
// --------------------------------------------------

export type PrivacyPreviewCounts = {
  leads: number;

  orders: number;

  reports: number;

  reportRequests: number;

  serviceRequests: number;
  manualPaidCustomers: number;

  cacheEntries: number;

  sharedCacheEntries: number;
};

// --------------------------------------------------
// PRIVACY PREVIEW RESPONSE
// --------------------------------------------------

export type PrivacyPreview = {
  records: PrivacyPreviewRecord[];

  counts: PrivacyPreviewCounts;

  reviewToken: string;

  expiresAt: string;

  warnings: string[];
};

// --------------------------------------------------
// EXPLICIT DELETION SELECTION
// --------------------------------------------------

export type PrivacySelection = {
  leads: string[];

  orders: string[];

  reports: string[];

  reportRequests: string[];

  serviceRequests: string[];
  manualPaidCustomers: string[];
};

// --------------------------------------------------
// CONFIRMED DELETION REQUEST
// --------------------------------------------------

export type PrivacyDeletionRequest = {
  identifier: PrivacyIdentifier;

  selection: PrivacySelection;

  reviewToken: string;

  confirmed: true;
};

// --------------------------------------------------
// PRIVACY DELETION RESULT
// --------------------------------------------------

export type PrivacyDeletionResult = {
  leads: number;

  orders: number;

  reports: number;

  reportRequests: number;

  serviceRequests: number;
  manualPaidCustomers: number;

  cacheEntries: number;
};