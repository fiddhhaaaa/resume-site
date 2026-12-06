import { QUALITY_CONFIG } from "@/config/quality";

import { scorePhone } from "@/lib/scoring/phone";

import type {
  QualityInput,
  QualityModuleResult,
} from "./types";

import {
  createCriterion,
  createEvidence,
  createQualityModule,
} from "./utils";

export function scoreQualityContact({
  prepared,
  applyingTo,
}: QualityInput): QualityModuleResult {
  const weights =
    QUALITY_CONFIG.criteria.contact;

  const {
    name,
    location,
    emails,
    phones,
    links,
  } = prepared.header;

  const phoneResults = phones.map(
    (phone) => ({
      field: phone,
      result: scorePhone(
        phone.value,
        applyingTo
      ),
    })
  );

  const bestPhone = phoneResults
    .filter(
      (phone) => phone.result.valid
    )
    .sort(
      (a, b) =>
        b.result.points -
        a.result.points
    )[0];

  const tips: string[] = [];

  if (
    !links.some(
      (link) =>
        /linkedin\.com/i.test(
          link.value
        )
    )
  ) {
    tips.push(
      "Consider adding a relevant LinkedIn profile."
    );
  }

  return createQualityModule({
    id: "contact",
    label: "Contact information",

    criteria: [
      createCriterion({
        id: "QC_NAME",
        label: "Candidate name",
        max: weights.name,
        points:
          name
            ? weights.name
            : 0,
        message:
          name
            ? "Candidate name identified in the header."
            : "Add a clearly identifiable name at the top.",
        evidence: createEvidence(
          name
            ? [name.lineIndex]
            : []
        ),
      }),

      createCriterion({
        id: "QC_PHONE",
        label: "Phone number",
        max: weights.phone,
        points:
          bestPhone?.result.points ?? 0,
        message:
          !bestPhone
            ? "Add a valid phone number to the resume header."
            : bestPhone.result.issues.length > 0
              ? bestPhone.result.issues.join(" ")
              : "Valid phone number identified in the header.",
        evidence: createEvidence(
          phones.map(
            (phone) => phone.lineIndex
          )
        ),
      }),

      createCriterion({
        id: "QC_EMAIL",
        label: "Email address",
        max: weights.email,
        points:
          emails.length > 0
            ? weights.email
            : 0,
        message:
          emails.length > 0
            ? "Email address identified in the header."
            : "Add a valid email address to the resume header.",
        evidence: createEvidence(
          emails.map(
            (email) => email.lineIndex
          )
        ),
      }),

      createCriterion({
        id: "QC_LOCATION",
        label: "Location",
        max: weights.location,
        points:
          location
            ? weights.location
            : 0,
        message:
          location
            ? "Location identified in the resume header."
            : "Add a recognizable city and state or country.",
        evidence: createEvidence(
          location
            ? [location.lineIndex]
            : []
        ),
      }),
    ],

    tips,
  });
}