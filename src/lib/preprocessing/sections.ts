import type {
  NormalizedLine,
  PreparedSection,
  SectionId,
} from "./types";

import { normalizeHeading } from "./normalize";

const SECTION_ALIASES: Record<
  SectionId,
  readonly string[]
> = {
  summary: [
    "summary",
    "professional summary",
    "career summary",
    "profile",
    "professional profile",
    "personal profile",
    "career objective",
    "objective",
    "about me",
    "executive summary",
  ],

  skills: [
    "skills",
    "technical skills",
    "core skills",
    "core competencies",
    "key competencies",
    "key skills",
    "professional skills",
    "technical competencies",
    "areas of expertise",
    "competencies",
    "skills and competencies",
    "technical expertise",
    "computer skills",
    "soft skills",
  ],

  experience: [
    "experience",
    "work experience",
    "professional experience",
    "employment history",
    "work history",
    "career history",
    "employment",
    "relevant experience",
    "industry experience",
    "professional background",
  ],

  internships: [
    "internship",
    "internships",
    "internship experience",
    "industrial training",
    "practical experience",
    "clinical experience",
    "training experience",
  ],

  education: [
    "education",
    "educational qualification",
    "educational qualifications",
    "academic qualifications",
    "academic background",
    "academic history",
    "qualifications",
    "education and qualifications",
  ],

  projects: [
    "projects",
    "academic projects",
    "personal projects",
    "professional projects",
    "technical projects",
    "key projects",
    "selected projects",
    "research projects",
    "project experience",
  ],

  certifications: [
    "certifications",
    "certificates",
    "professional certifications",
    "licenses",
    "licences",
    "licenses and certifications",
    "certifications and licenses",
    "certifications and training",
  ],

  training: [
    "training",
    "professional training",
    "professional development",
    "courses",
    "professional courses",
    "workshops",
    "industrial exposure",
    "continuing education",
  ],

  achievements: [
    "achievements",
    "awards",
    "honors",
    "honours",
    "awards and achievements",
    "honors and awards",
    "accomplishments",
    "key achievements",
  ],

  languages: [
    "languages",
    "language skills",
    "language proficiency",
    "languages known",
  ],

  volunteering: [
    "volunteering",
    "volunteer experience",
    "volunteer work",
    "voluntary experience",
    "community service",
    "social activities",
  ],

  publications: [
    "publications",
    "research",
    "research publications",
    "papers",
    "conference presentations",
  ],

  references: [
    "references",
    "professional references",
    "referees",
  ],

  interests: [
    "interests",
    "hobbies",
    "hobbies and interests",
    "personal interests",
  ],

  "personal-details": [
    "personal details",
    "personal information",
    "additional personal information",
  ],

  other: [
    "additional information",
    "additional activities",
    "extracurricular activities",
    "professional memberships",
    "memberships",
    "declaration",
  ],
};

const HEADING_LOOKUP = new Map<string, SectionId>();

for (const [id, aliases] of Object.entries(
  SECTION_ALIASES
)) {
  for (const alias of aliases) {
    HEADING_LOOKUP.set(
      normalizeHeading(alias),
      id as SectionId
    );
  }
}

export function identifySectionHeading(
  text: string
): SectionId | null {
  const normalized = normalizeHeading(text);

  if (!normalized || normalized.length > 80) {
    return null;
  }

  return HEADING_LOOKUP.get(normalized) ?? null;
}

export function extractSections(
  lines: readonly NormalizedLine[]
): PreparedSection[] {
  const headings: {
    id: SectionId;
    position: number;
  }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const id = identifySectionHeading(
      lines[i].text
    );

    if (id) {
      headings.push({
        id,
        position: i,
      });
    }
  }

  const sections: PreparedSection[] = [];

  for (let i = 0; i < headings.length; i++) {
    const current = headings[i];
    const next = headings[i + 1];

    const start = current.position + 1;
    const end = next
      ? next.position
      : lines.length;

    const body = lines.slice(start, end);

    sections.push({
      id: current.id,
      heading: lines[current.position].text,
      headingIndex: lines[current.position].index,
      startIndex: body[0]?.index ?? start,
      endIndex:
        body[body.length - 1]?.index ??
        current.position,
      lines: body,
      text: body
        .map((line) => line.text)
        .join("\n"),
    });
  }

  return sections;
}

export function getSectionsById(
  sections: readonly PreparedSection[],
  id: SectionId
): PreparedSection[] {
  return sections.filter(
    (section) => section.id === id
  );
}

export function getSectionForLine(
  sections: readonly PreparedSection[],
  lineIndex: number
): SectionId | null {
  for (const section of sections) {
    if (
      lineIndex === section.headingIndex ||
      (
        lineIndex >= section.startIndex &&
        lineIndex <= section.endIndex
      )
    ) {
      return section.id;
    }
  }

  return null;
}