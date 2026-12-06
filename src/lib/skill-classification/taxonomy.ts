import {
  SKILL_CLASSIFICATION_CONFIG,
} from "@/config/skill-classification";

import type {
  SkillRecord,
} from "@/lib/knowledge";

import {
  classifySkill,
  getSkillCategoryLabel,
} from "./classify";

import type {
  SkillCategory,
  SkillGroup,
  SkillClassification,
} from "./types";

interface TaxonomyRule {
  code: string;
  category: SkillCategory;
}

interface TaxonomyMatch {
  group: SkillGroup;
  rule: TaxonomyRule;
  specificity: number;
}

const CONFIG =
  SKILL_CLASSIFICATION_CONFIG;

export const ESCO_TAXONOMY_RULES:
  readonly TaxonomyRule[] = [

  {
    code: "S1.9",
    category: "analytical",
  },
  {
    code: "S1.3",
    category: "industry",
  },
  {
    code: "S1.6",
    category: "industry",
  },
  {
    code: "S1",
    category: "interpersonal",
  },

  {
    code: "S2.1",
    category: "analytical",
  },
  {
    code: "S2.6",
    category: "analytical",
  },
  {
    code: "S2.7",
    category: "analytical",
  },
  {
    code: "S2.8",
    category: "operational",
  },
  {
    code: "S2.2",
    category: "operational",
  },
  {
    code: "S2.3",
    category: "operational",
  },

  {
    code: "S3.4",
    category: "interpersonal",
  },
  {
    code: "S3",
    category: "industry",
  },

  {
    code: "S4.4",
    category: "operational",
  },
  {
    code: "S4",
    category: "management",
  },

  {
    code: "S5.1",
    category: "technical",
  },
  {
    code: "S5.2",
    category: "technical",
  },
  {
    code: "S5.5",
    category: "analytical",
  },
  {
    code: "S5.7",
    category: "technical",
  },
  {
    code: "S5",
    category: "digital",
  },

  {
    code: "S6.5",
    category: "technical",
  },
  {
    code: "S6.7",
    category: "technical",
  },
  {
    code: "S6",
    category: "operational",
  },

  {
    code: "S7",
    category: "technical",
  },
  {
    code: "S8",
    category: "technical",
  },

  {
    code: "T1.2",
    category: "analytical",
  },
  {
    code: "T1.3",
    category: "digital",
  },
  {
    code: "T2.1",
    category: "analytical",
  },
  {
    code: "T2.3",
    category: "analytical",
  },
  {
    code: "T4.4",
    category: "management",
  },
  {
    code: "T4",
    category: "interpersonal",
  },
  {
    code: "T5",
    category: "technical",
  },

  {
    code: "K",
    category: "knowledge",
  },
];

function compareText(
  a: string,
  b: string
): number {
  return a === b
    ? 0
    : a < b
      ? -1
      : 1;
}

function matchesCode(
  code: string,
  prefix: string
): boolean {
  return (
    code === prefix ||
    code.startsWith(prefix + ".")
  );
}

export function matchTaxonomyCode(
  code: string | null
): TaxonomyRule | null {
  if (!code) {
    return null;
  }

  const normalized =
    code.trim().toUpperCase();

  const matches =
    ESCO_TAXONOMY_RULES.filter(
      (rule) =>
        matchesCode(
          normalized,
          rule.code
        )
    ).sort(
      (a, b) =>
        b.code.length -
          a.code.length ||

        compareText(
          a.code,
          b.code
        )
    );

  return matches[0] ?? null;
}

export function classifySkillWithHierarchy(
  skill: SkillRecord,
  groups: SkillGroup[],
  truncated = false
): SkillClassification {
  const base = classifySkill(skill);

  if (
    skill.source_id !==
    CONFIG.sources.esco
  ) {
    return base;
  }

  const unique =
    new Map<string, SkillGroup>();

  for (const group of groups) {
    if (
      group.sourceId !==
      skill.source_id
    ) {
      continue;
    }

    if (
      !Number.isInteger(group.depth) ||
      group.depth < 1 ||
      group.depth >
        CONFIG.limits.maximumHierarchyDepth
    ) {
      continue;
    }

    const previous =
      unique.get(group.id);

    if (
      !previous ||
      group.depth < previous.depth
    ) {
      unique.set(
        group.id,
        { ...group }
      );
    }
  }

  const validGroups =
    Array.from(unique.values()).sort(
      (a, b) =>
        a.depth - b.depth ||

        compareText(
          a.code ?? "",
          b.code ?? ""
        ) ||

        compareText(a.id, b.id)
    );

  const result: SkillClassification = {
    ...base,

    groups: validGroups,

    reasons: [...base.reasons],
  };

  if (
    truncated ||
    validGroups.length >
      CONFIG.limits.maximumGroupsPerSkill
  ) {
    result.groups =
      validGroups.slice(
        0,
        CONFIG.limits.maximumGroupsPerSkill
      );

    result.reasons.push(
      "Hierarchy coverage is incomplete; source classification retained."
    );

    return result;
  }

  if (
    base.confidence === "high"
  ) {
    return result;
  }

  const matches: TaxonomyMatch[] = [];

  for (const group of validGroups) {
    const rule =
      matchTaxonomyCode(group.code);

    if (!rule) {
      continue;
    }

    matches.push({
      group,

      rule,

      specificity:
        rule.code.length,
    });
  }

  if (matches.length === 0) {
    return result;
  }

  matches.sort(
    (a, b) =>
      a.group.depth -
        b.group.depth ||

      b.specificity -
        a.specificity ||

      compareText(
        a.rule.code,
        b.rule.code
      ) ||

      compareText(
        a.group.id,
        b.group.id
      )
  );

  const best = matches[0];

  const equallyRanked =
    matches.filter(
      (item) =>
        item.group.depth ===
          best.group.depth &&

        item.specificity ===
          best.specificity
    );

  const categories =
    new Set(
      equallyRanked.map(
        (item) =>
          item.rule.category
      )
    );

  if (categories.size > 1) {
    result.reasons.push(
      "Equally ranked taxonomy groups indicate conflicting categories."
    );

    return result;
  }

  const category =
    best.rule.category;

  return {
    ...result,

    category,

    categoryLabel:
      getSkillCategoryLabel(category),

    sourceCategory:
      best.group.label,

    method:
      "source-hierarchy",

    confidence:
      "moderate",

    reasons: [
      "Classification adapted from ESCO hierarchy.",

      "Matched taxonomy code: " +
        best.rule.code,

      "Source group: " +
        best.group.label,

      "Hierarchy depth: " +
        best.group.depth,
    ],
  };
}