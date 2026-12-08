export function percentage(
  numerator: number,
  denominator: number
): number | null {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    numerator < 0 ||
    denominator <= 0 ||
    numerator > denominator
  ) {
    return null;
  }

  return Math.round(
    (numerator / denominator) * 1000
  ) / 10;
}

export function validScore(
  value: unknown
): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  ) {
    return null;
  }

  return value;
}

export function scoreBand(
  score: unknown
): "strong" | "fair" | "poor" | "unavailable" {
  const value = validScore(score);

  if (value === null) {
    return "unavailable";
  }

  if (value >= 80) {
    return "strong";
  }

  if (value >= 60) {
    return "fair";
  }

  return "poor";
}

export function formatMetric(
  value: number | null,
  suffix = ""
): string {
  if (
    value === null ||
    !Number.isFinite(value)
  ) {
    return "Unavailable";
  }

  return (
    value.toLocaleString("en-US", {
      maximumFractionDigits: 1,
    }) + suffix
  );
}