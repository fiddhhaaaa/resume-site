import {
  ROLE_DETECTION_CONFIG,
} from "@/config/role-detection";

import type {
  OccupationRecord,
  SkillRelationType,
} from "@/lib/knowledge";

import type {
  DocumentAnalysisResult,
} from "@/lib/nlp";

import type {
  RoleCareerLevel,
  RoleCandidate,
  RoleCandidateResult,
  RoleCandidateEvidence,
} from "./types";

import {
  extractRoleSkillEvidence,
} from "./skill-evidence";

import type {
  RoleSkillEvidence,
} from "./skill-evidence";

import {
  findOccupationsBySkills,
} from "./skill-lookup";

import type {
  RoleSkillLookup,
} from "./skill-lookup";

export interface RankedSkillMatch {
  skill: RoleSkillEvidence;
  relationType: SkillRelationType;
  specificity: number;
  contribution: number;
}

export interface RankedRole {
  occupation: OccupationRecord;

  score: number;
  titleScore: number;
  skillScore: number;

  titleEvidence: RoleCandidateEvidence[];
  matchedSkills: RankedSkillMatch[];

  matchedSkillCount: number;

  discovery:
    | "title"
    | "skills"
    | "combined";
}

export interface RoleRankingResult {
  version: string;
  careerLevel: RoleCareerLevel;
  roles: RankedRole[];

  coverage: {
    status: "complete" | "partial";

    positiveSkillCount: number;
    excludedSkillCount: number;
    relationshipCount: number;

    discoveredOccupationCount: number;
    returnedOccupationCount: number;

    evaluatedOccupationCount?: number;
    rankedOccupationCount?: number;

    outputLimited?: boolean;
    omittedDeclaredTitleCount?: number;

    truncated: boolean;
  };

  warnings: string[];
}

const MAXIMUM_RANKED_ROLES = 30;

const RELATION_WEIGHTS: Record<
  SkillRelationType,
  number
> = {
  essential: 1,
  optional: 0.5,
  software: 0.9,
  competency: 0.7,
  knowledge: 0.7,
  regional: 0.8,
};

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(
  value: number,
  minimum: number,
  maximum: number
): number {
  return Math.min(
    maximum,
    Math.max(minimum, value)
  );
}

export function calculateSkillSpecificity(
  occupationFrequency: number,
  sourceOccupationCount: number
): number {
  if (
    !Number.isFinite(occupationFrequency) ||
    !Number.isFinite(sourceOccupationCount) ||
    occupationFrequency < 1 ||
    sourceOccupationCount < 1 ||
    occupationFrequency > sourceOccupationCount
  ) {
    return 0;
  }

  return clamp(
    1 - occupationFrequency / sourceOccupationCount,
    0,
    1
  );
}

export function calculateTitleScore(
  candidate: RoleCandidate | undefined,
  level: RoleCareerLevel
): number {
  if (!candidate) {
    return 0;
  }

  const weights =
    ROLE_DETECTION_CONFIG.weights[level];

  let header = 0;
  let summary = 0;
  let experience = 0;
  let educationAndProjects = 0;

  for (const item of candidate.evidence) {
    const strength = clamp(
      item.strength / 100,
      0,
      1
    );

    switch (item.phrase.source) {
      case "header":
        header = Math.max(header, strength);
        break;

      case "summary":
        summary = Math.max(summary, strength);
        break;

      case "experience":
      case "internships":
        experience = Math.max(
          experience,
          strength
        );
        break;

      case "education":
      case "projects":
      case "training":
        educationAndProjects = Math.max(
          educationAndProjects,
          strength
        );
        break;
    }
  }

  return round(
    header * weights.header +
    summary * weights.summary +
    experience * weights.experience +
    educationAndProjects *
      weights.educationAndProjects
  );
}

export function calculateSkillContribution(
  evidence: RoleSkillEvidence,
  relationType: SkillRelationType,
  specificity: number
): number {
  return (
    evidence.weight *
    RELATION_WEIGHTS[relationType] *
    clamp(specificity, 0, 1)
  );
}

export function calculateOccupationSkillScore(
  matches: RankedSkillMatch[],
  availableSkills: RoleSkillEvidence[],
  sourceId: string,
  level: RoleCareerLevel
): number {
  const weights =
    ROLE_DETECTION_CONFIG.weights[level];

  const available = availableSkills.filter(
    (item) => item.sourceId === sourceId
  );

  const availableLabels = new Set(
    available.map(
      (item) => item.normalizedLabel
    )
  );

  if (availableLabels.size === 0) {
    return 0;
  }

  const bestByLabel =
    new Map<string, number>();

  for (const match of matches) {
    const label =
      match.skill.normalizedLabel;

    if (
      !availableLabels.has(label) ||
      match.skill.sourceId !== sourceId
    ) {
      continue;
    }

    const previous =
      bestByLabel.get(label) ?? 0;

    bestByLabel.set(
      label,
      Math.max(
        previous,
        match.contribution
      )
    );
  }

  const contribution = Array.from(
    bestByLabel.values()
  ).reduce(
    (sum, value) => sum + value,
    0
  );

  const denominator = Math.max(
    3,
    availableLabels.size
  );

  const ratio = clamp(
    contribution / denominator,
    0,
    1
  );

  return round(ratio * weights.skills);
}

export async function rankRoleCandidates(
  titles: RoleCandidateResult,
  document: DocumentAnalysisResult,
  level: RoleCareerLevel,
  lookup: RoleSkillLookup =
    findOccupationsBySkills
): Promise<RoleRankingResult> {
  const warnings = [
    ...titles.warnings,
  ];

  const skillEvidence =
    extractRoleSkillEvidence(
      document,
      level
    );

  const skillsById = new Map(
    skillEvidence.skills.map(
      (item) => [
        item.skillId,
        item,
      ] as const
    )
  );

  const lookupResult =
    skillsById.size > 0
      ? await lookup(
          Array.from(skillsById.keys())
        )
      : {
          relations: [],
          truncated: false,
        };

  const titleCandidates = new Map(
    titles.candidates.map(
      (candidate) => [
        candidate.occupation.id,
        candidate,
      ] as const
    )
  );

  const occupations =
    new Map<string, OccupationRecord>();

  const matchesByOccupation =
    new Map<
      string,
      Map<string, RankedSkillMatch>
    >();

  for (const candidate of titles.candidates) {
    occupations.set(
      candidate.occupation.id,
      candidate.occupation
    );
  }

  for (const relation of lookupResult.relations) {
    const skill = skillsById.get(
      relation.skillId
    );

    if (!skill) {
      continue;
    }

    if (
      skill.sourceId !==
      relation.occupation.source_id
    ) {
      continue;
    }

    const specificity =
      calculateSkillSpecificity(
        relation.occupationFrequency,
        relation.sourceOccupationCount
      );

    const contribution =
      calculateSkillContribution(
        skill,
        relation.relationType,
        specificity
      );

    if (contribution <= 0) {
      continue;
    }

    const occupationId =
      relation.occupation.id;

    occupations.set(
      occupationId,
      relation.occupation
    );

    const matches =
      matchesByOccupation.get(
        occupationId
      ) ?? new Map<
        string,
        RankedSkillMatch
      >();

    const previous = matches.get(
      skill.skillId
    );

    if (
      !previous ||
      contribution > previous.contribution ||
      (
        contribution === previous.contribution &&
        relation.relationType <
          previous.relationType
      )
    ) {
      matches.set(
        skill.skillId,
        {
          skill,

          relationType:
            relation.relationType,

          specificity,

          contribution,
        }
      );
    }

    matchesByOccupation.set(
      occupationId,
      matches
    );
  }

  const ranked: RankedRole[] = [];

  for (const occupation of occupations.values()) {
    const titleCandidate =
      titleCandidates.get(
        occupation.id
      );

    const matches = Array.from(
      matchesByOccupation.get(
        occupation.id
      )?.values() ?? []
    ).sort(
      (a, b) =>
        b.contribution - a.contribution ||
        a.skill.skillId.localeCompare(
          b.skill.skillId
        )
    );

    const titleScore =
      calculateTitleScore(
        titleCandidate,
        level
      );

    const skillScore =
      calculateOccupationSkillScore(
        matches,
        skillEvidence.skills,
        occupation.source_id,
        level
      );

    const matchedSkillCount =
      new Set(
        matches.map(
          (item) =>
            item.skill.normalizedLabel
        )
      ).size;

    if (
      titleScore === 0 &&
      skillScore === 0
    ) {
      continue;
    }

    ranked.push({
      occupation,

      score: round(
        titleScore + skillScore
      ),

      titleScore,
      skillScore,

      titleEvidence:
        titleCandidate?.evidence ?? [],

      matchedSkills: matches,

      matchedSkillCount,

      discovery:
        titleCandidate && matches.length > 0
          ? "combined"
          : titleCandidate
            ? "title"
            : "skills",
    });
  }

  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      b.titleScore - a.titleScore ||
      b.skillScore - a.skillScore ||
      a.occupation.normalized_title.localeCompare(
        b.occupation.normalized_title
      ) ||
      a.occupation.id.localeCompare(
        b.occupation.id
      )
  );

  const selected = ranked.slice(
    0,
    MAXIMUM_RANKED_ROLES
  );

  const outputLimited =
    ranked.length > MAXIMUM_RANKED_ROLES;

  const omittedDeclaredTitleCount =
    ranked.slice(
      MAXIMUM_RANKED_ROLES
    ).filter(
      (role) =>
        role.titleEvidence.some(
          (item) =>
            item.phrase.source === "header" &&
            item.phrase.intent === "declared" &&
            item.phrase.wholeLine &&
            item.strength >= 80
        )
    ).length;

  const truncated =
    titles.coverage.truncated ||
    document.coverage.truncated ||
    skillEvidence.truncated ||
    lookupResult.truncated;

  const partial =
    truncated ||
    titles.coverage.status === "partial" ||
    document.coverage.status === "partial" ||
    omittedDeclaredTitleCount > 0;

  if (partial) {
    warnings.push(
      "Role ranking coverage is incomplete."
    );
  }

  if (outputLimited) {
    warnings.push(
      "Only the highest-ranked occupations are returned."
    );
  }

  if (omittedDeclaredTitleCount > 0) {
    warnings.push(
      "Additional declared occupation matches require assessment."
    );
  }

  if (
    document.coverage.status === "empty"
  ) {
    warnings.push(
      "No NLP vocabulary evidence was available."
    );
  }

  if (
    skillEvidence.skills.length === 0
  ) {
    warnings.push(
      "No positive skill evidence was available for occupation ranking."
    );
  }

  if (ranked.length === 0) {
    warnings.push(
      "Insufficient evidence to rank occupations."
    );
  }

  return {
    version:
      ROLE_DETECTION_CONFIG.version,

    careerLevel: level,

    roles: selected,

    coverage: {
      status:
        partial
          ? "partial"
          : "complete",

      positiveSkillCount:
        skillEvidence.skills.length,

      excludedSkillCount:
        skillEvidence.excludedCount,

      relationshipCount:
        lookupResult.relations.length,

      discoveredOccupationCount:
        occupations.size,

      evaluatedOccupationCount:
        occupations.size,

      rankedOccupationCount:
        ranked.length,

      returnedOccupationCount:
        selected.length,

      outputLimited,

      omittedDeclaredTitleCount,

      truncated,
    },

    warnings: Array.from(
      new Set(warnings)
    ),
  };
}