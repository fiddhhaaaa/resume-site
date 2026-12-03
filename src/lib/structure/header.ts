import { STRUCTURE_STANDARD } from "@/config/structure";

import type {
  StructureValidationInput,
  StructureRuleResult,
  StructureCategory,
  StructureRuleStatus,
} from "./types";

import type {
  HeaderField,
} from "../preprocessing";

const EMAIL_RE =
  /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function createRule(
  id: string,
  category: StructureCategory,
  status: StructureRuleStatus,
  message: string,
  lineIndices: number[] = []
): StructureRuleResult {
  return {
    id,
    category,
    status,
    message,
    lineIndices: [...new Set(lineIndices)].sort(
      (a, b) => a - b
    ),
  };
}

function getFieldPosition(
  field: HeaderField,
  text: string
): number {
  return text
    .toLowerCase()
    .indexOf(field.value.toLowerCase());
}

function getPhonePosition(
  field: HeaderField,
  text: string
): number {
  const masked = text.replace(
    EMAIL_RE,
    (match) => " ".repeat(match.length)
  );

  return getFieldPosition(field, masked);
}

export function validateHeader(
  input: StructureValidationInput
): StructureRuleResult[] {
  const { prepared, level } = input;

  const { header, lines } = prepared;

  const config = STRUCTURE_STANDARD.header;

  const rules: StructureRuleResult[] = [];

  const name = header.name;
  const title = header.jobTitle;
  const location = header.location;

  const phones = [...header.phones].sort(
    (a, b) => a.lineIndex - b.lineIndex
  );

  const emails = [...header.emails].sort(
    (a, b) => a.lineIndex - b.lineIndex
  );

  const links = [...header.links].sort(
    (a, b) => a.lineIndex - b.lineIndex
  );

  const phone = phones[0] ?? null;
  const email = emails[0] ?? null;

  const titleRequired =
    config.requireJobTitle[level];

  function getLineText(
    index: number
  ): string {
    return (
      lines.find(
        (line) => line.index === index
      )?.text ?? ""
    );
  }

  // H01 - CANDIDATE NAME

  if (!config.requireName) {
    rules.push(
      createRule(
        "H01_NAME",
        "header",
        "not-applicable",
        "Candidate name is not mandatory."
      )
    );
  } else {
    rules.push(
      createRule(
        "H01_NAME",
        "header",
        name ? "pass" : "fail",
        name
          ? "Candidate name identified."
          : "Candidate name is missing or could not be identified.",
        name ? [name.lineIndex] : []
      )
    );
  }

  // H02 - NAME POSITION

  if (!name) {
    rules.push(
      createRule(
        "H02_NAME_POSITION",
        "header",
        "not-applicable",
        "Name position cannot be checked without an identified name."
      )
    );
  } else {
    const valid = name.lineIndex === 0;

    rules.push(
      createRule(
        "H02_NAME_POSITION",
        "header",
        valid ? "pass" : "fail",
        valid
          ? "Candidate name appears on the first logical line."
          : "Place the candidate name on the first logical line of the resume.",
        [name.lineIndex]
      )
    );
  }

  // H03 - JOB TITLE

  if (!titleRequired && !title) {
    rules.push(
      createRule(
        "H03_JOB_TITLE",
        "header",
        "not-applicable",
        "Job title is optional for fresher resumes."
      )
    );
  } else {
    rules.push(
      createRule(
        "H03_JOB_TITLE",
        "header",
        title ? "pass" : "fail",
        title
          ? "Job title identified."
          : "Experienced candidates must include a job title.",
        title ? [title.lineIndex] : []
      )
    );
  }

  // H04 - JOB TITLE POSITION

  if (!name || !title) {
    rules.push(
      createRule(
        "H04_JOB_TITLE_POSITION",
        "header",
        "not-applicable",
        "Job title position cannot be evaluated."
      )
    );
  } else {
    const valid =
      title.lineIndex === name.lineIndex + 1;

    rules.push(
      createRule(
        "H04_JOB_TITLE_POSITION",
        "header",
        valid ? "pass" : "fail",
        valid
          ? "Job title appears immediately after the candidate name."
          : "Place the job title immediately after the candidate name.",
        [
          name.lineIndex,
          title.lineIndex,
        ]
      )
    );
  }

  // H05 - LOCATION

  if (!config.requireLocation) {
    rules.push(
      createRule(
        "H05_LOCATION",
        "header",
        "not-applicable",
        "Location is not mandatory."
      )
    );
  } else {
    rules.push(
      createRule(
        "H05_LOCATION",
        "header",
        location ? "pass" : "fail",
        location
          ? "Candidate location identified."
          : "Include a recognizable city, state or country in the resume header.",
        location ? [location.lineIndex] : []
      )
    );
  }

  // H06 - LOCATION POSITION

  const precedingField = title ?? name;

  if (!location || !precedingField) {
    rules.push(
      createRule(
        "H06_LOCATION_POSITION",
        "header",
        "not-applicable",
        "Location position cannot be evaluated."
      )
    );
  } else {
    const valid =
      location.lineIndex ===
      precedingField.lineIndex + 1;

    rules.push(
      createRule(
        "H06_LOCATION_POSITION",
        "header",
        valid ? "pass" : "fail",
        valid
          ? "Location appears in the correct header position."
          : "Place the location immediately after the job title, or after the name when a job title is not included.",
        [
          precedingField.lineIndex,
          location.lineIndex,
        ]
      )
    );
  }

  // H07 - PHONE NUMBER

  if (!config.requirePhone) {
    rules.push(
      createRule(
        "H07_PHONE",
        "contact",
        "not-applicable",
        "Phone number is not mandatory."
      )
    );
  } else {
    rules.push(
      createRule(
        "H07_PHONE",
        "contact",
        phone ? "pass" : "fail",
        phone
          ? "A valid phone number was identified in the header."
          : "Include a valid phone number in the resume header.",
        phone ? [phone.lineIndex] : []
      )
    );
  }

  // H08 - EMAIL ADDRESS

  if (!config.requireEmail) {
    rules.push(
      createRule(
        "H08_EMAIL",
        "contact",
        "not-applicable",
        "Email address is not mandatory."
      )
    );
  } else {
    rules.push(
      createRule(
        "H08_EMAIL",
        "contact",
        email ? "pass" : "fail",
        email
          ? "Email address identified in the header."
          : "Include an email address in the resume header.",
        email ? [email.lineIndex] : []
      )
    );
  }

  // H09 - CONTACT POSITION

  if (!location || !phone || !email) {
    rules.push(
      createRule(
        "H09_CONTACT_POSITION",
        "contact",
        "not-applicable",
        "Contact position cannot be evaluated because required fields are missing."
      )
    );
  } else {
    const firstContactIndex = Math.min(
      phone.lineIndex,
      email.lineIndex
    );

    const valid =
      firstContactIndex ===
      location.lineIndex + 1;

    rules.push(
      createRule(
        "H09_CONTACT_POSITION",
        "contact",
        valid ? "pass" : "fail",
        valid
          ? "Contact information appears immediately after the location."
          : "Place the phone number and email immediately after the location.",
        [
          location.lineIndex,
          phone.lineIndex,
          email.lineIndex,
        ]
      )
    );
  }

  // H10 - CONTACT LINE FORMAT

  if (!phone || !email) {
    rules.push(
      createRule(
        "H10_CONTACT_FORMAT",
        "contact",
        "not-applicable",
        "Contact format cannot be evaluated."
      )
    );
  } else {
    const difference = Math.abs(
      phone.lineIndex - email.lineIndex
    );

    const sameLine =
      difference === 0 &&
      config.allowSameLineContact;

    const separateLines =
      difference === 1 &&
      config.allowSeparateLineContact;

    const valid = sameLine || separateLines;

    rules.push(
      createRule(
        "H10_CONTACT_FORMAT",
        "contact",
        valid ? "pass" : "fail",
        valid
          ? "Phone and email use an accepted contact format."
          : "Place the phone number and email on the same line or on consecutive separate lines.",
        [
          phone.lineIndex,
          email.lineIndex,
        ]
      )
    );
  }

  // H11 - PHONE BEFORE EMAIL

  if (
    !config.requirePhoneBeforeEmail ||
    !phone ||
    !email
  ) {
    rules.push(
      createRule(
        "H11_CONTACT_ORDER",
        "contact",
        "not-applicable",
        "Contact order cannot be evaluated."
      )
    );
  } else {
    let status: StructureRuleStatus;

    if (phone.lineIndex < email.lineIndex) {
      status = "pass";
    } else if (
      phone.lineIndex > email.lineIndex
    ) {
      status = "fail";
    } else {
      const text = getLineText(
        phone.lineIndex
      );

      const phonePosition =
        getPhonePosition(phone, text);

      const emailPosition =
        getFieldPosition(email, text);

      if (
        phonePosition < 0 ||
        emailPosition < 0
      ) {
        status = "uncertain";
      } else {
        status =
          phonePosition < emailPosition
            ? "pass"
            : "fail";
      }
    }

    const message =
      status === "pass"
        ? "Phone number appears before the email address."
        : status === "uncertain"
          ? "The order of the phone number and email could not be verified."
          : "Place the phone number before the email address.";

    rules.push(
      createRule(
        "H11_CONTACT_ORDER",
        "contact",
        status,
        message,
        [
          phone.lineIndex,
          email.lineIndex,
        ]
      )
    );
  }

  // H12 - PROFESSIONAL LINKS AFTER EMAIL

  if (
    !config.requireLinksAfterEmail ||
    links.length === 0 ||
    !email
  ) {
    rules.push(
      createRule(
        "H12_LINK_ORDER",
        "header",
        "not-applicable",
        "Professional links are optional or their order cannot be evaluated."
      )
    );
  } else {
    let status: StructureRuleStatus =
      "pass";

    for (const link of links) {
      if (link.lineIndex < email.lineIndex) {
        status = "fail";
        break;
      }

      if (
        link.lineIndex === email.lineIndex
      ) {
        const text = getLineText(
          email.lineIndex
        );

        const emailPosition =
          getFieldPosition(email, text);

        const linkPosition =
          getFieldPosition(link, text);

        if (
          emailPosition < 0 ||
          linkPosition < 0
        ) {
          status = "uncertain";
          continue;
        }

        if (linkPosition <= emailPosition) {
          status = "fail";
          break;
        }
      }
    }

    rules.push(
      createRule(
        "H12_LINK_ORDER",
        "header",
        status,
        status === "pass"
          ? "Professional links appear after the email address."
          : status === "uncertain"
            ? "Professional link placement could not be verified."
            : "Place all professional links after the email address.",
        [
          email.lineIndex,
          ...links.map(
            (link) => link.lineIndex
          ),
        ]
      )
    );
  }

  // H13 - HEADER BOUNDARY

  const summary =
    prepared.sections.find(
      (section) => section.id === "summary"
    );

  const lastContactIndex = Math.max(
    phone?.lineIndex ?? -1,
    email?.lineIndex ?? -1,
    ...links.map(
      (link) => link.lineIndex
    )
  );

  if (
    !summary ||
    !phone ||
    !email ||
    lastContactIndex < 0
  ) {
    rules.push(
      createRule(
        "H13_HEADER_BOUNDARY",
        "header",
        "not-applicable",
        "Header boundary cannot be fully evaluated."
      )
    );
  } else {
    const valid =
      summary.headingIndex ===
      lastContactIndex + 1;

    rules.push(
      createRule(
        "H13_HEADER_BOUNDARY",
        "header",
        valid ? "pass" : "fail",
        valid
          ? "Professional summary begins immediately after the contact header."
          : "Begin the professional summary immediately after the contact information and optional professional links.",
        [
          lastContactIndex,
          summary.headingIndex,
        ]
      )
    );
  }

  return rules;
}