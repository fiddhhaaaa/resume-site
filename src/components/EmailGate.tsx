"use client";

// Compatibility wrapper for the existing
// ATS checker interface.
//
// Automated email collection has been
// replaced by WhatsApp report requests.

import WhatsAppReportGate from "./WhatsAppReportGate";

export default function EmailGate({
  claimId,
}: {
  claimId: string;
}) {
  return (
    <WhatsAppReportGate
      key={claimId}
      claimId={claimId}
    />
  );
}