import type {
  OccupationalReport,
} from "@/lib/scoring/occupational";

import type {
  ReportOccupation,
  ReportRecommendation,
} from "./types";

export function presentOccupation(
  report?: OccupationalReport | null
): ReportOccupation {
  if (
    !report ||
    report.status !== "completed" ||
    !report.relevance
  ) {
    return {
      status: "unavailable",
      title: null,
      relevanceScore: null,

      description:
        "Occupational assessment is unavailable. Resume quality is assessed independently.",
    };
  }

  const relevance = report.relevance;

  if (
    relevance.coverage.status ===
    "role-uncertain"
  ) {
    return {
      status: "uncertain",
      title: null,
      relevanceScore: null,

      description:
        "A single occupation could not be identified with sufficient confidence. General resume recommendations are available.",
    };
  }

  if (
    relevance.coverage.status !==
      "eligible" ||
    !relevance.occupationTitle?.trim()
  ) {
    return {
      status: "unavailable",
      title: null,
      relevanceScore: null,

      description:
        "There is insufficient verified evidence for a complete occupational assessment.",
    };
  }

  return {
    status: "identified",

    title:
      relevance.occupationTitle.trim(),

    // Numeric occupational relevance remains
    // disabled until benchmark calibration.

    relevanceScore: null,

    description:
      "Occupation identified from recognized resume evidence. This is an automated occupational assessment, not a hiring decision.",
  };
}

export function presentOccupationalRecommendations(
  report?: OccupationalReport | null
): ReportRecommendation[] {
  if (
    !report ||
    report.status !== "completed" ||
    !report.recommendations
  ) {
    return [];
  }

  const recommendations =
    report.recommendations;

  if (
    recommendations.status !== "available" &&
    recommendations.status !== "general-only"
  ) {
    return [];
  }

  const occupation =
    presentOccupation(report);

  return recommendations.recommendations
    .filter(
      (item) =>
        !item.occupationSpecific ||
        (
          occupation.status === "identified" &&
          recommendations.status === "available"
        )
    )
    .filter(
      (item) => item.message.trim().length > 0
    )
    .map((item) => ({
      id: "occupational-" + item.id,

      category: "occupational",

      title: item.title,

      message: item.message,

      priority:
        item.priority === "high"
          ? "high"
          : item.priority === "medium"
            ? "medium"
            : "low",
    }));
}