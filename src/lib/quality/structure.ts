import { QUALITY_CONFIG } from "@/config/quality";

import type {
  QualityInput,
  QualityModuleResult,
} from "./types";

import {
  createCriterion,
  createEvidence,
  createQualityModule,
  ratioPoints,
} from "./utils";

export function scoreQualityStructure({
  structure,
}: QualityInput): QualityModuleResult {
  const weights =
    QUALITY_CONFIG.criteria.structure;

  function evaluate(
    id: string,
    label: string,
    max: number,
    ruleIds: string[],
    success: string
  ) {
    const rules = structure.rules.filter(
      (rule) => ruleIds.includes(rule.id)
    );

    const applicable = rules.filter(
      (rule) =>
        rule.status === "pass" ||
        rule.status === "fail"
    );

    const failures = applicable.filter(
      (rule) => rule.status === "fail"
    );

    const uncertain = rules.some(
      (rule) => rule.status === "uncertain"
    );

    const evidence = createEvidence(
      rules.flatMap(
        (rule) => rule.lineIndices
      )
    );

    if (
      rules.length === 0 ||
      uncertain ||
      structure.status === "uncertain"
    ) {
      return createCriterion({
        id,
        label,
        max,
        points: null,
        message:
          `${label} could not be reliably assessed.`,
        evidence,
      });
    }

    const points =
      applicable.length === 0
        ? max
        : ratioPoints(
            applicable.length -
              failures.length,
            applicable.length,
            max
          );

    return createCriterion({
      id,
      label,
      max,
      points,
      message:
        failures.length > 0
          ? failures
              .map((rule) => rule.message)
              .join(" ")
          : success,
      evidence,
    });
  }

  return createQualityModule({
    id: "structure",
    label: "Resume structure",

    criteria: [
      evaluate(
        "QS_HEADER",
        "Header arrangement",
        weights.header,
        [
          "H02_NAME_POSITION",
          "H04_JOB_TITLE_POSITION",
          "H06_LOCATION_POSITION",
          "H09_CONTACT_POSITION",
          "H10_CONTACT_FORMAT",
          "H11_CONTACT_ORDER",
          "H12_LINK_ORDER",
        ],
        "Header information follows the required order."
      ),

      evaluate(
        "QS_ORDER",
        "Section ordering",
        weights.sectionOrder,
        [
          "S05_SUMMARY_BEFORE_SKILLS",
          "S06_SKILLS_BEFORE_PRACTICAL",
          "S07_EDUCATION_AFTER_SKILLS",
          "S08_EDUCATION_AFTER_PRACTICAL",
          "S10_SUMMARY_FIRST",
        ],
        "Main sections follow the required order."
      ),

      evaluate(
        "QS_HEADINGS",
        "Recognized section headings",
        weights.headings,
        [
          "S01_SUMMARY_PRESENCE",
          "S02_SKILLS_PRESENCE",
          "S03_EXPERIENCE_PRESENCE",
          "S04_EDUCATION_PRESENCE",
        ],
        "Required section headings are recognized."
      ),

      evaluate(
        "QS_GROUPING",
        "Content grouping",
        weights.grouping,
        [
          "H13_HEADER_BOUNDARY",
          "S01_SUMMARY_CONTENT",
          "S02_SKILLS_CONTENT",
          "S03_EXPERIENCE_CONTENT",
          "S04_EDUCATION_CONTENT",
          "S11_OPTIONAL_PRACTICAL_CONTENT",
        ],
        "Resume content is grouped into populated sections."
      ),

      evaluate(
        "QS_ADDITIONAL",
        "Additional section placement",
        weights.additionalSections,
        [
          "S09_ADDITIONAL_AFTER_EDUCATION",
        ],
        "Additional sections are correctly positioned."
      ),
    ],
  });
}