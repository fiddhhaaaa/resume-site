import type {
  ParsedResume,
  ParsedLine,
} from "../parsers/types";

export type NormalizedLine = {
  index: number;
  originalText: string;
  text: string;
  comparisonText: string;
  page: number | null;
  columnIndex: number | null;
  source: ParsedLine["source"];
  originalLine: ParsedLine;
};

export type PreprocessingWarning = {
  code: string;
  message: string;
};

export type SectionId =
  | "summary"
  | "skills"
  | "experience"
  | "internships"
  | "education"
  | "projects"
  | "certifications"
  | "training"
  | "achievements"
  | "languages"
  | "volunteering"
  | "publications"
  | "references"
  | "interests"
  | "personal-details"
  | "other";

export type PreparedSection = {
  id: SectionId;
  heading: string;
  headingIndex: number;
  startIndex: number;
  endIndex: number;
  lines: NormalizedLine[];
  text: string;
};

export type HeaderField = {
  value: string;
  lineIndex: number;
};

export type PreparedHeader = {
  name: HeaderField | null;
  jobTitle: HeaderField | null;
  location: HeaderField | null;
  emails: HeaderField[];
  phones: HeaderField[];
  links: HeaderField[];
  lines: NormalizedLine[];
  endIndex: number;
};

export type ResumeDate = {
  raw: string;
  year: number | null;
  month: number | null;
  ongoing: boolean;
  precision: "month" | "year" | "ongoing";
};

export type DateRange = {
  raw: string;
  start: ResumeDate;
  end: ResumeDate;
  lineIndex: number;
  sectionId: SectionId | null;
  chronological: boolean | null;
};

export type DateOccurrence = {
  date: ResumeDate;
  lineIndex: number;
  sectionId: SectionId | null;
};

export type PreparedDates = {
  ranges: DateRange[];
  occurrences: DateOccurrence[];
};

export type PreparedResume = {
  original: ParsedResume;
  originalText: string;
  normalizedText: string;
  lines: NormalizedLine[];
  lineCount: number;
  wordCount: number;
  header: PreparedHeader;
  sections: PreparedSection[];
  dates: PreparedDates;
  warnings: PreprocessingWarning[];
  preprocessingVersion: string;
};