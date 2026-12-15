import type { ServiceAnalytics } from "./service-analytics";

export type AdminAnalytics = {
  service: ServiceAnalytics;

  reports: {
    active: number;
    expired: number;

    withoutWhatsAppRequest: number;

    legacyEmailed: number;

    last24Hours: number;
    last7Days: number;
  };

  whatsapp: {
    // One request per ATS report.
    requests: number;

    // Repeated redirects are counted
    // separately from unique requests.
    redirectAttempts: number;

    // Requests awaiting an executive's
    // confirmation of customer contact.
    awaitingContact: number;

    // Cumulative funnel stages.
    confirmedContacts: number;
    reportsSent: number;

    // Current operational statuses.
    awaitingReportDelivery: number;
    closedRequests: number;

    // Distinct linked customer records.
    uniqueCustomers: number;

    // Requests associated with a
    // recorded paid order.
    paidConversions: number;

    // Conversion percentages.
    requestRate: number | null;
    contactRate: number | null;
    deliveryRate: number | null;
    paidConversionRate: number | null;

    // Billing country distribution.
    billingIndia: number;
    billingUae: number;
    billingUnknown: number;
  };

  customers: {
    total: number;

    withWhatsAppNumber: number;

    whatsappConfirmed: number;

    whatsappMarketingConsent: number;

    freeAtsCustomers: number;

    directPrepaidCustomers: number;

    directPayAfterCustomers: number;

    otherCustomers: number;
  };

  payments: {
    // Recorded paid orders.
    paidOrders: number;

    india: {
      paidOrders: number;

      // Amount stored in paise.
      amountMinor: number;
    };

    uae: {
      paidOrders: number;

      // Amount stored in fils.
      amountMinor: number;
    };
  };

  quality: {
    averageScore: number | null;

    scored: number;
    unavailable: number;

    strong: number;
    fair: number;
    poor: number;

    averageCoverage: number | null;

    complete: number;
    provisional: number;
    legacy: number;

    structurePassed: number;
    structureFailed: number;
    structureUnavailable: number;
  };

  career: {
    fresher: number;
    experienced: number;
    unknown: number;
  };

  market: {
    india: number;
    uae: number;
    unknown: number;
  };

  occupational: {
    completed: number;
    unavailable: number;
    uncertain: number;
  };

  integrity: {
    complete: number;
    partial: number;
    unavailable: number;
  };

  generatedAt: string;
};