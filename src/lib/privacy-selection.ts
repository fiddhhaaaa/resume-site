import {
  PrivacyPreviewError,
} from "./privacy-preview";

import type {
  PrivacySelection,
  PrivacyPreviewRecord,
  PrivacyRecordType,
} from "./privacy-types";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_SELECTED_RECORDS = 200;

const UUID_RE =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const SELECTION_FIELDS = [
  "leads",
  "orders",
  "reports",
  "reportRequests",
  "serviceRequests",
  "manualPaidCustomers",
] as const;

type SelectionField =
  typeof SELECTION_FIELDS[number];

const RECORD_TYPES: Record<
  SelectionField,
  PrivacyRecordType
> = {
  leads: "lead",
  orders: "order",
  reports: "report",
  reportRequests: "report_request",
  serviceRequests: "service_request",
  manualPaidCustomers: "manual_paid_customer",
};

// --------------------------------------------------
// RECORD KEY
// --------------------------------------------------

function recordKey(
  type: PrivacyRecordType,
  id: string
): string {
  return `${type}:${id.toLowerCase()}`;
}

// --------------------------------------------------
// NORMALIZE SELECTED RECORD IDS
// --------------------------------------------------

function normalizeIds(
  value: unknown
): string[] {
  if (
    !Array.isArray(value) ||
    value.length > MAX_SELECTED_RECORDS
  ) {
    throw new PrivacyPreviewError(
      "INVALID_SELECTION",
      "Invalid record selection."
    );
  }

  const ids = new Set<string>();

  for (const item of value) {
    if (
      typeof item !== "string" ||
      !UUID_RE.test(item)
    ) {
      throw new PrivacyPreviewError(
        "INVALID_RECORD_ID",
        "An invalid record identifier was supplied."
      );
    }

    const id = item.toLowerCase();

    if (ids.has(id)) {
      throw new PrivacyPreviewError(
        "DUPLICATE_RECORD_ID",
        "Duplicate record identifiers are not allowed."
      );
    }

    ids.add(id);
  }

  return Array.from(ids).sort();
}

// --------------------------------------------------
// NORMALIZE COMPLETE SELECTION
// --------------------------------------------------

export function normalizePrivacySelection(
  input: unknown
): PrivacySelection {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new PrivacyPreviewError(
      "INVALID_SELECTION",
      "Select the records to process."
    );
  }

  const candidate =
    input as Record<string, unknown>;

  const allowedFields = new Set<string>(
    SELECTION_FIELDS
  );

  for (const key of Object.keys(candidate)) {
    if (!allowedFields.has(key)) {
      throw new PrivacyPreviewError(
        "UNKNOWN_SELECTION_FIELD",
        "An unsupported selection field was supplied."
      );
    }
  }

  const selection: PrivacySelection = {
    leads: [],
    orders: [],
    reports: [],
    reportRequests: [],
    serviceRequests: [],
    manualPaidCustomers: [],
  };

  let total = 0;

  for (const field of SELECTION_FIELDS) {
    if (
      !Object.prototype.hasOwnProperty.call(
        candidate,
        field
      )
    ) {
      throw new PrivacyPreviewError(
        "MISSING_SELECTION_FIELD",
        "The record selection is incomplete."
      );
    }

    selection[field] = normalizeIds(
      candidate[field]
    );

    total += selection[field].length;
  }

  if (total === 0) {
    throw new PrivacyPreviewError(
      "EMPTY_SELECTION",
      "Select at least one record."
    );
  }

  if (total > MAX_SELECTED_RECORDS) {
    throw new PrivacyPreviewError(
      "SELECTION_TOO_LARGE",
      "Too many records were selected."
    );
  }

  return selection;
}

// --------------------------------------------------
// BUILD SELECTED RECORD KEYS
// --------------------------------------------------

export function getSelectedRecordKeys(
  selection: PrivacySelection
): Set<string> {
  const selected = new Set<string>();

  for (const field of SELECTION_FIELDS) {
    const type = RECORD_TYPES[field];

    for (const id of selection[field]) {
      selected.add(
        recordKey(type, id)
      );
    }
  }

  return selected;
}

// --------------------------------------------------
// VALIDATE AGAINST CURRENT PREVIEW
// --------------------------------------------------

export function validatePrivacySelection(
  input: unknown,
  records: PrivacyPreviewRecord[]
): PrivacySelection {
  const selection =
    normalizePrivacySelection(input);

  const available = new Map<
    string,
    PrivacyPreviewRecord
  >();

  for (const record of records) {
    const key = recordKey(
      record.type,
      record.id
    );

    if (available.has(key)) {
      throw new PrivacyPreviewError(
        "INVALID_PREVIEW",
        "Duplicate records were found in the preview.",
        409
      );
    }

    available.set(key, record);
  }

  const selected =
    getSelectedRecordKeys(selection);

  for (const key of selected) {
    const record = available.get(key);

    if (!record) {
      throw new PrivacyPreviewError(
        "RECORD_NOT_IN_PREVIEW",
        "A selected record is no longer available in the reviewed preview.",
        409
      );
    }

    const expectedAction =
      (record.type === "order" ||
       record.type === "manual_paid_customer")
        ? "anonymize"
        : "delete";

    if (record.action !== expectedAction) {
      throw new PrivacyPreviewError(
        "INVALID_RECORD_ACTION",
        "An unsupported record action was detected.",
        409
      );
    }
  }

  return selection;
}

// --------------------------------------------------
// CHECK WHETHER A RECORD IS SELECTED
// --------------------------------------------------

export function isPrivacyRecordSelected(
  selection: PrivacySelection,
  type: PrivacyRecordType,
  id: string
): boolean {
  return getSelectedRecordKeys(
    selection
  ).has(
    recordKey(type, id)
  );
}