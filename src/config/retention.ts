// Central data retention configuration.
//
// The privacy policy reads these values
// so published retention periods remain
// consistent with application behavior.

export const RETENTION = {
  // Customer resume and finished resume files.
  filesAfterDeliveryDays: 90,

  // Orders that were never paid.
  unpaidOrderDays: 7,

  // Resume checks nobody requested by email.
  unclaimedReportDays: 7,

  // Reports requested by email.
  emailedReportDays: 30,

  // Temporary encrypted scoring calculations.
  //
  // Reading a cache entry must never
  // extend its expiration.
  scoringCacheHours: 24,
} as const;