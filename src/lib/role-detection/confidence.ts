import type {
  RankedRole,
  RoleRankingResult,
} from "./ranking";

export const ROLE_CONFIDENCE_CONFIG = {
  version: "1.1.0",

  minimumScore: 5,
  minimumSkillCount: 3,
  minimumAbsoluteMargin: 2,
  minimumRelativeMargin: 0.15,
  strongHeaderStrength: 80,
  highConfidenceMargin: 5,
  maximumAlternatives: 5,

  fresher: {
    minimumRelevantSkills: 4,
    minimumDemonstratedSkills: 2,
    minimumSupportingSources: 2,
    minimumSpecificity: 0.5,
    minimumRelativeMargin: 0.2,
  },
} as const;

export type RoleConfidenceStatus =
  | "high"
  | "moderate"
  | "ambiguous"
  | "insufficient"
  | "incomplete";

export interface RoleConfidenceResult {
  version: string;

  status: RoleConfidenceStatus;

  primaryRole: RankedRole | null;

  alternatives: RankedRole[];

  absoluteMargin: number | null;

  relativeMargin: number | null;

  allowRoleRecommendations: boolean;

  reasons: string[];
}

export function hasStrongDeclaredTitle(
  role: RankedRole
): boolean {
  return role.titleEvidence.some(
    (item) =>
      item.phrase.source === "header" &&
      item.phrase.intent === "declared" &&
      item.phrase.wholeLine &&
      item.strength >=
        ROLE_CONFIDENCE_CONFIG
          .strongHeaderStrength
  );
}

export function countDemonstratedSkills(
  role: RankedRole
): number {
  return new Set(
    role.matchedSkills
      .filter(
        (item) =>
          item.skill.context ===
            "demonstrated" &&
          !item.skill.conflicting
      )
      .map(
        (item) =>
          item.skill.normalizedLabel
      )
  ).size;
}

function countSupportingSources(
  role: RankedRole
): number {
  return new Set(
    role.titleEvidence
      .filter(
        (item) =>
          item.phrase.intent !==
            "aspirational" &&
          item.strength >= 50
      )
      .map(
        (item) => item.phrase.source
      )
  ).size;
}

function hasFresherCorroboration(
  role: RankedRole
): boolean {
  const config =
    ROLE_CONFIDENCE_CONFIG.fresher;

  const relevantSkills =
    role.matchedSkills.filter(
      (item) =>
        !item.skill.conflicting &&
        item.skill.weight > 0 &&
        Number.isFinite(item.specificity) &&
        item.specificity >=
          config.minimumSpecificity &&
        (
          item.skill.context ===
            "demonstrated" ||
          item.skill.context ===
            "studied" ||
          item.skill.context ===
            "listed"
        )
    );

  const uniqueSkills = new Set(
    relevantSkills.map(
      (item) =>
        item.skill.normalizedLabel
    )
  );

  const demonstratedSkills = new Set(
    relevantSkills
      .filter(
        (item) =>
          item.skill.context ===
            "demonstrated"
      )
      .map(
        (item) =>
          item.skill.normalizedLabel
      )
  );

  const supportingEvidence =
    role.titleEvidence.filter(
      (item) =>
        item.phrase.intent !==
          "aspirational" &&
        item.strength >= 30 &&
        item.phrase.source !== "header"
    );

  const supportingSources = new Set(
    supportingEvidence.map(
      (item) => item.phrase.source
    )
  );

  const hasPracticalOrAcademicEvidence =
    supportingEvidence.some(
      (item) =>
        item.phrase.source ===
          "projects" ||
        item.phrase.source ===
          "internships" ||
        item.phrase.source ===
          "experience" ||
        item.phrase.source ===
          "education" ||
        item.phrase.source ===
          "training"
    );

  return (
    uniqueSkills.size >=
      config.minimumRelevantSkills &&
    demonstratedSkills.size >=
      config.minimumDemonstratedSkills &&
    supportingSources.size >=
      config.minimumSupportingSources &&
    hasPracticalOrAcademicEvidence
  );
}

function round(
  value: number
): number {
  return Math.round(
    value * 10000
  ) / 10000;
}

export function assessRoleConfidence(
  ranking: RoleRankingResult
): RoleConfidenceResult {
  const config =
    ROLE_CONFIDENCE_CONFIG;

  const roles = [...ranking.roles].sort(
    (a, b) =>
      b.score - a.score ||
      b.titleScore - a.titleScore ||
      b.skillScore - a.skillScore ||
      a.occupation.id.localeCompare(
        b.occupation.id
      )
  );

  const first = roles[0];

  const second = roles[1];

  const absoluteMargin =
    first && second
      ? round(first.score - second.score)
      : null;

  const relativeMargin =
    first &&
    absoluteMargin !== null &&
    first.score > 0
      ? round(
          absoluteMargin / first.score
        )
      : null;

  const result: RoleConfidenceResult = {
    version: config.version,

    status: "insufficient",

    primaryRole: null,

    alternatives: roles.slice(
      0,
      config.maximumAlternatives
    ),

    absoluteMargin,

    relativeMargin,

    allowRoleRecommendations: false,

    reasons: [],
  };

  if (
    ranking.coverage.status === "partial"
  ) {
    result.status = "incomplete";

    result.reasons.push(
      "Occupation analysis coverage is incomplete."
    );

    return result;
  }

  if (!first) {
    result.reasons.push(
      "No occupation candidates were identified."
    );

    return result;
  }

  if (
    !Number.isFinite(first.score) ||
    first.score < config.minimumScore
  ) {
    result.reasons.push(
      "Occupation evidence is below the minimum threshold."
    );

    return result;
  }

  const declared =
    hasStrongDeclaredTitle(first);

  const demonstrated =
    countDemonstratedSkills(first);

  const supportingSources =
    countSupportingSources(first);

  const fresherCorroborated =
    ranking.careerLevel === "fresher" &&
    hasFresherCorroboration(first);

  if (
    !declared &&
    !fresherCorroborated &&
    first.matchedSkillCount <
      config.minimumSkillCount &&
    supportingSources < 2
  ) {
    result.reasons.push(
      "Insufficient independent role evidence."
    );

    return result;
  }

  const closeCompetitor =
    second !== undefined &&
    (
      (
        absoluteMargin !== null &&
        absoluteMargin <
          config.minimumAbsoluteMargin
      ) ||
      (
        relativeMargin !== null &&
        relativeMargin <
          config.minimumRelativeMargin
      )
    );

  if (closeCompetitor) {
    result.status = "ambiguous";

    result.reasons.push(
      "Multiple occupations have similar evidence scores."
    );

    return result;
  }

  const competingDeclaredTitle =
    roles.slice(1).some(
      hasStrongDeclaredTitle
    );

  if (competingDeclaredTitle) {
    result.status = "ambiguous";

    result.reasons.push(
      "Multiple declared occupation matches remain unresolved."
    );

    return result;
  }

  const corroborated =
    demonstrated >= 2 ||
    supportingSources >= 2;

  const sufficientMargin =
    absoluteMargin === null ||
    absoluteMargin >=
      config.highConfidenceMargin;

  const sufficientFresherMargin =
    sufficientMargin &&
    (
      relativeMargin === null ||
      relativeMargin >=
        config.fresher.minimumRelativeMargin
    );

  result.primaryRole = first;

  result.alternatives = roles.slice(
    1,
    config.maximumAlternatives + 1
  );

  if (
    declared &&
    corroborated &&
    sufficientMargin
  ) {
    result.status = "high";

    result.allowRoleRecommendations = true;

    result.reasons.push(
      "Declared professional title is supported by additional evidence."
    );

    return result;
  }

  if (
    !declared &&
    fresherCorroborated &&
    sufficientFresherMargin
  ) {
    result.status = "high";

    result.allowRoleRecommendations = true;

    result.reasons.push(
      "Occupation evidence is supported by relevant skills and independent practical or academic evidence."
    );

    return result;
  }

  result.status = "moderate";

  result.reasons.push(
    "A plausible occupation was identified but stronger corroboration is required."
  );

  return result;
}