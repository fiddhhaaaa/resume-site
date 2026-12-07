export type ReportAssessmentStatus =
  | "complete"
  | "provisional"
  | "partial"
  | "unavailable"
  | "legacy";

export type ReportQuality = {
  name: string;
  score: number | null;
  maximumScore: number;
  band: "good" | "fair" | "poor" | null;
  status: ReportAssessmentStatus;
  coverage: number | null;
  structureStatus: "pass" | "fail" | "unavailable";
  eligibleMaximum: number | null;
  description: string;
};

export type ReportQualityModule = {
  id: string;
  label: string;
  points: number | null;
  maximumPoints: number;
  assessedPoints: number | null;
  unassessedPoints: number | null;
  coverage: number | null;
  status: ReportAssessmentStatus;
  issues: {
    message: string;
    lost: number;
  }[];
  passed: string[];
  tips: string[];
};

export type ReportRecommendation = {
  id: string;
  category: "quality" | "occupational" | "integrity";
  title: string;
  message: string;
  priority: "high" | "medium" | "low";
};

export type ReportOccupation = {
  status: "identified" | "uncertain" | "unavailable";
  title: string | null;
  relevanceScore: number | null;
  description: string;
};

export type ReportIntegrityFinding = {
  id: string;
  category: string;
  severity: "informational" | "warning" | "significant";
  evidenceStatus: "observed" | "suspected" | "verified";
  message: string;
  recommendation: string;
};

export type ReportIntegrity = {
  status: ReportAssessmentStatus;
  findingCount: number | null;
  findings: ReportIntegrityFinding[];
  warnings: string[];
  description: string;
};

export type ResumeReportPresentation = {
  version: string;
  quality: ReportQuality;
  modules: ReportQualityModule[];
  occupation: ReportOccupation;
  integrity: ReportIntegrity;
  recommendations: ReportRecommendation[];
  limitations: string[];
};

export type ResumeReportPreview = {
  version: string;
  quality: ReportQuality;
  occupationStatus: ReportOccupation["status"];
  visibleRecommendations: ReportRecommendation[];
  lockedRecommendationCount: number;
  limitations: string[];
};