export type AdminAnalytics = {
  reports: {
    active: number;
    expired: number;
    emailed: number;
    unemailed: number;
    emailConversionRate: number | null;
    last24Hours: number;
    last7Days: number;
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