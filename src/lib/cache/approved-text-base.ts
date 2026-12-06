// --------------------------------------------------
// APPROVED SCORING CACHE TEXT
// --------------------------------------------------

// Only application-controlled messages and explicitly
// approved numerical templates are accepted.
//
// Never approve arbitrary resume or job description text.

const APPROVED_TEXT = new Set<string>([
  // Scoring identity
  "Posting Global Resume Quality Score",
  "Posting Global Resume Structure Standard",
  "1.0.0",
  "legacy-keywords-1.0.0",

  // Quality and structure statuses
  "scored",
  "provisional",
  "unscorable",
  "pass",
  "partial",
  "fail",
  "uncertain",
  "unassessed",
  "not-applicable",
  "good",
  "fair",
  "poor",

  // Relevance statuses and modes
  "available",
  "not-requested",
  "insufficient-data",
  "job-description",
  "target-role",
  "none",

  // Section identifiers
  "summary",
  "skills",
  "experience",
  "internships",
  "education",
  "projects",
  "certifications",
  "training",
  "achievements",
  "languages",
  "volunteering",
  "publications",
  "references",
  "interests",
  "personal-details",
  "other",

  // Module and category identifiers
  "structure",
  "readability",
  "contact",
  "sections",
  "keywords",
  "layout",
  "header",
  "section-presence",
  "section-order",
  "section-content",

  // Module labels
  "Resume structure",
  "Readability and formatting",
  "Contact information",
  "Section completeness",
  "Professional summary",
  "Skills presentation",
  "Experience and achievements",
  "Projects and practical achievements",
  "Keywords and skills",

  // Structure criterion labels
  "Header arrangement",
  "Section ordering",
  "Recognized section headings",
  "Content grouping",
  "Additional section placement",

  // Readability criterion labels
  "Text extraction",
  "Reading order",
  "Column layout",
  "Tables and text boxes",
  "Resume length",
  "Bullet presentation",
  "Graphics and characters",

  // Contact criterion labels
  "Candidate name",
  "Phone number",
  "Email address",
  "Location",

  // Section criterion labels
  "Practical evidence",
  "Education completeness",
  "Skills completeness",
  "Date information",

  // Summary criterion labels
  "Summary presence",
  "Summary length",
  "Professional background",
  "Competencies and contributions",
  "Summary specificity",

  // Skills criterion labels
  "Skills section",
  "Distinct skill entries",
  "Skills organization",
  "Skill duplication",
  "Skills clarity",

  // Achievement criterion labels
  "Responsibilities",
  "Individual contributions",
  "Action language",
  "Concise descriptions",
  "Methods and tools",
  "Outcomes and results",
  "Meaningful quantification",

  // Cap identifiers
  "NON_SINGLE_COLUMN",
  "MANDATORY_STRUCTURE",

  // Quality notes
  "This is the Posting Global Resume Quality Score. It is not a universal ATS score or a guarantee of employer selection.",
  "Resume quality is evaluated independently of target job roles and job descriptions.",
  "The resume does not meet the mandatory Posting Global Resume Structure Standard.",
  "Mandatory resume properties could not be reliably verified.",
  "Insufficient assessment coverage for a meaningful quality score.",

  // Structure quality messages
  "Header information follows the required order.",
  "Main sections follow the required order.",
  "Required section headings are recognized.",
  "Resume content is grouped into populated sections.",
  "Additional sections are correctly positioned.",

  // Readability messages
  "Resume text was reliably extracted.",
  "Text extraction could not be reliably verified.",
  "Document reading order is verified.",
  "Document reading order could not be verified.",
  "Verified single-column layout.",
  "Replace the multi-column or mixed layout with a single-column layout.",
  "Column layout could not be verified.",
  "Table or text-box presence could not be fully verified.",
  "No tables or text boxes detected.",
  "Move important information into the main document text.",
  "Actual document page count is unavailable.",
  "Resume is within the recommended page length.",
  "Explicit bullet markers could not be assessed.",
  "Detected bullet statements use readable characters.",
  "Replace unsupported bullet characters with standard text markers.",
  "Replace potentially unsupported characters with readable text.",
  "Graphical elements could not be fully verified.",
  "No unsupported text characters detected.",
  "Use a single-column layout to become eligible for a score above 79.",
  "Use concise statements or standard bullet points to describe practical work.",

  // Contact messages
  "Candidate name identified in the header.",
  "Add a clearly identifiable name at the top.",
  "Add a valid phone number to the resume header.",
  "Valid phone number identified in the header.",
  "Email address identified in the header.",
  "Add a valid email address to the resume header.",
  "Location identified in the resume header.",
  "Add a recognizable city and state or country.",
  "Consider adding a relevant LinkedIn profile.",

  // Section completeness messages
  "Practical experience contains descriptive content.",
  "Provide more detail about your professional experience.",
  "Describe relevant academic projects, internships or practical work.",
  "Education contains descriptive information.",
  "Include your qualification and educational institution.",
  "The skills section contains descriptive content.",
  "Populate the skills section with genuine competencies.",
  "Review date ranges where the end date precedes the start date.",
  "Relevant date information is available.",
  "Add clear employment date ranges.",
  "Add your education dates or graduation year.",

  // Summary messages
  "A populated summary is available.",
  "Add a professional summary or career objective.",
  "Summary is within the preferred length.",
  "Aim for a concise summary of approximately 35 to 90 words.",
  "Summary contains professional or educational background indicators.",
  "Describe your professional or educational background clearly.",
  "Summary contains competency and contribution indicators.",
  "Explain your genuine competencies and the value you can contribute.",
  "No configured generic phrases detected in the summary.",
  "Replace generic expressions with specific background and capabilities.",

  // Skills messages
  "A populated skills section is available.",
  "Add a dedicated skills section.",
  "List additional genuine and specific competencies where applicable.",
  "Skills are presented in a structured list.",
  "Separate individual skills or group related competencies.",
  "No exact duplicate skill entries detected.",
  "Remove repeated skill entries and retain distinct competencies.",
  "Skill entries are presented as concise text.",
  "Replace vague or overly long entries with specific skills.",
  "Consider prioritizing your strongest skills and grouping related competencies.",

  // Achievement messages
  "Practical sections contain descriptive statements.",
  "Provide more detail about your work or academic projects.",
  "Statements contain contribution and action indicators.",
  "Explain your own responsibilities and contributions.",
  "Descriptive statements use recognized action language.",
  "Practical descriptions are concise.",
  "Start suitable work statements with specific action verbs.",
  "Keep project descriptions concise and focused.",
  "Statements contain method or tool indicators.",
  "Describe the methods, tools or processes you used.",
  "Statements contain outcome indicators.",
  "Explain the actual outcomes, deliverables or learning achieved.",
  "Statements contain contextual numerical evidence.",
  "Where appropriate, include accurate figures describing scale or results.",
  "Use only genuine responsibilities, outcomes and numerical evidence. Do not invent achievements.",

  // Layout validation
  "Document extraction passed reliability checks.",
  "Document extraction could not be reliably verified.",
  "Reading order verification is not required.",
  "Physical line verification is not required.",
  "Physical line placement is verified.",
  "Physical line placement could not be verified.",
  "Sufficient logical lines are available.",
  "Insufficient logical lines for reliable structure validation.",
  "Document column classification is verified.",
  "Document column classification could not be reliably verified.",
  "Single-column layout is not mandatory.",
  "The resume uses a verified single-column layout.",
  "A verified multi-column or mixed-column layout was detected. Use a single-column resume layout.",
  "Single-column compliance could not be verified.",

  // Header validation
  "Candidate name is not mandatory.",
  "Candidate name identified.",
  "Candidate name is missing or could not be identified.",
  "Name position cannot be checked without an identified name.",
  "Candidate name appears on the first logical line.",
  "Place the candidate name on the first logical line of the resume.",
  "Job title is optional for fresher resumes.",
  "Job title identified.",
  "Experienced candidates must include a job title.",
  "Job title position cannot be evaluated.",
  "Job title appears immediately after the candidate name.",
  "Place the job title immediately after the candidate name.",
  "Location is not mandatory.",
  "Candidate location identified.",
  "Include a recognizable city, state or country in the resume header.",
  "Location position cannot be evaluated.",
  "Location appears in the correct header position.",
  "Place the location immediately after the job title, or after the name when a job title is not included.",
  "Phone number is not mandatory.",
  "A valid phone number was identified in the header.",
  "Include a valid phone number in the resume header.",
  "Email address is not mandatory.",
  "Include an email address in the resume header.",
  "Contact position cannot be evaluated because required fields are missing.",
  "Contact information appears immediately after the location.",
  "Place the phone number and email immediately after the location.",
  "Contact format cannot be evaluated.",
  "Phone and email use an accepted contact format.",
  "Place the phone number and email on the same line or on consecutive separate lines.",
  "Contact order cannot be evaluated.",
  "Phone number appears before the email address.",
  "The order of the phone number and email could not be verified.",
  "Place the phone number before the email address.",
  "Professional links are optional or their order cannot be evaluated.",
  "Professional links appear after the email address.",
  "Professional link placement could not be verified.",
  "Place all professional links after the email address.",
  "Header boundary cannot be fully evaluated.",
  "Professional summary begins immediately after the contact header.",
  "Begin the professional summary immediately after the contact information and optional professional links.",

  // Section ordering
  "Summary and skills order cannot be evaluated.",
  "Professional summary appears before skills.",
  "Place the professional summary before all skills sections.",
  "Skills and practical section order cannot be evaluated.",
  "Skills appear before experience, internships and projects.",
  "Place skills before experience, internships and projects.",
  "Education and skills order cannot be evaluated.",
  "Education appears after skills.",
  "Place education after all skills sections.",
  "Education and practical section order cannot be evaluated.",
  "Education appears after practical sections.",
  "Place education after experience, internships and projects.",
  "Additional section order is not applicable or cannot be evaluated.",
  "Additional sections appear after education.",
  "Place certifications, training, languages, volunteering and other additional sections after education.",
  "The first section cannot be evaluated without a recognized summary.",
  "Professional summary is the first recognized section.",
  "Make the professional summary the first section after the header.",
  "No optional projects or internship sections are present.",
  "Projects and internship sections contain readable content.",
  "Remove empty projects or internship sections, or add relevant content.",

  // Relevance messages
  "No job description or target role was provided.",
  "Resume quality is unaffected.",
  "The current keyword dictionary could not identify enough skills in the job description.",
  "This does not indicate poor resume quality.",
  "There is insufficient keyword information for a relevance estimate.",
  "This is a preliminary keyword relevance estimate using the current skill dictionary.",
  "It is not a literal percentage of all job requirements matched.",
  "Keyword relevance does not affect the resume quality score.",
  "Scored against the skills we found in the job ad you pasted.",
  "We found few skills in the job ad, so we used the standard list for this role.",
  "Your resume covers the key skills in the job ad",
]);

// --------------------------------------------------
// APPROVED SECTION MESSAGE TEMPLATES
// --------------------------------------------------

const SECTION_LABELS = [
  "Professional summary",
  "Skills or core competencies",
  "Professional experience",
  "Education",
];

for (const label of SECTION_LABELS) {
  APPROVED_TEXT.add(
    `${label} is optional for this resume.`
  );

  APPROVED_TEXT.add(
    `${label} content is not applicable.`
  );

  APPROVED_TEXT.add(
    `${label} section identified.`
  );

  APPROVED_TEXT.add(
    `Include a recognizable ${label.toLowerCase()} section.`
  );

  APPROVED_TEXT.add(
    `${label} content cannot be evaluated.`
  );

  APPROVED_TEXT.add(
    `${label} contains readable content.`
  );

  APPROVED_TEXT.add(
    `Add meaningful content to the empty ${label.toLowerCase()} section.`
  );
}

// --------------------------------------------------
// APPROVED STRUCTURE ASSESSMENT MESSAGES
// --------------------------------------------------

const STRUCTURE_LABELS = [
  "Header arrangement",
  "Section ordering",
  "Recognized section headings",
  "Content grouping",
  "Additional section placement",
];

for (const label of STRUCTURE_LABELS) {
  APPROVED_TEXT.add(
    `${label} could not be reliably assessed.`
  );
}

// --------------------------------------------------
// APPROVED NUMERICAL MESSAGE TEMPLATES
// --------------------------------------------------

const NUMERIC_TEMPLATES: readonly RegExp[] = [
  /^Consider reducing the resume to [12] page\(s\) where appropriate\.$/,

  /^\d{1,6} distinct skill-like entries identified\.$/,

  /^(?:[1-9]\d?|100) of 100 configured points could not be assessed\.$/,

  /^This provisional score is based on (?:100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)% assessment coverage\. Unassessed criteria are excluded from the score denominator\.$/,

  /^The resume is not eligible for a score above 79 because mandatory structure requirements were not satisfied\.$/,

  /^\d{1,6} relevant skills? found$/,

  /^Reversed date range detected on line \d{1,6}\.$/,
];

// --------------------------------------------------
// EXACT RULE AND CRITERION IDENTIFIERS
// --------------------------------------------------

const APPROVED_IDS = new Set([
  "L01_EXTRACTION_RELIABILITY",
  "L02_READING_ORDER",
  "L03_PHYSICAL_LINES",
  "L04_SUFFICIENT_LINES",
  "L05_COLUMN_CLASSIFICATION",
  "L06_SINGLE_COLUMN",

  "H01_NAME",
  "H02_NAME_POSITION",
  "H03_JOB_TITLE",
  "H04_JOB_TITLE_POSITION",
  "H05_LOCATION",
  "H06_LOCATION_POSITION",
  "H07_PHONE",
  "H08_EMAIL",
  "H09_CONTACT_POSITION",
  "H10_CONTACT_FORMAT",
  "H11_CONTACT_ORDER",
  "H12_LINK_ORDER",
  "H13_HEADER_BOUNDARY",

  "S01_SUMMARY_PRESENCE",
  "S01_SUMMARY_CONTENT",
  "S02_SKILLS_PRESENCE",
  "S02_SKILLS_CONTENT",
  "S03_EXPERIENCE_PRESENCE",
  "S03_EXPERIENCE_CONTENT",
  "S04_EDUCATION_PRESENCE",
  "S04_EDUCATION_CONTENT",
  "S05_SUMMARY_BEFORE_SKILLS",
  "S06_SKILLS_BEFORE_PRACTICAL",
  "S07_EDUCATION_AFTER_SKILLS",
  "S08_EDUCATION_AFTER_PRACTICAL",
  "S09_ADDITIONAL_AFTER_EDUCATION",
  "S10_SUMMARY_FIRST",
  "S11_OPTIONAL_PRACTICAL_CONTENT",

  "QS_HEADER",
  "QS_ORDER",
  "QS_HEADINGS",
  "QS_GROUPING",
  "QS_ADDITIONAL",

  "QR_EXTRACTION",
  "QR_READING_ORDER",
  "QR_COLUMNS",
  "QR_TABLES_TEXTBOXES",
  "QR_LENGTH",
  "QR_BULLETS",
  "QR_GRAPHICS",

  "QC_NAME",
  "QC_PHONE",
  "QC_EMAIL",
  "QC_LOCATION",

  "QSE_PRACTICAL",
  "QSE_EDUCATION",
  "QSE_SKILLS",
  "QSE_DATES",

  "QSU_PRESENCE",
  "QSU_LENGTH",
  "QSU_BACKGROUND",
  "QSU_COMPETENCIES",
  "QSU_CLARITY",

  "QSK_PRESENCE",
  "QSK_ENTRIES",
  "QSK_ORGANIZATION",
  "QSK_DUPLICATION",
  "QSK_PRESENTATION",

  "QA_DETAIL",
  "QA_CONTRIBUTION",
  "QA_DESCRIPTION",
  "QA_METHODS",
  "QA_OUTCOMES",
  "QA_QUANTIFICATION",
]);

// --------------------------------------------------
// SINGLE MESSAGE VALIDATION
// --------------------------------------------------

function isApprovedSingleText(
  value: string
): boolean {
  return (
    APPROVED_TEXT.has(value) ||
    APPROVED_IDS.has(value) ||
    NUMERIC_TEMPLATES.some(
      (pattern) => pattern.test(value)
    )
  );
}

// --------------------------------------------------
// COMBINED MESSAGE VALIDATION
// --------------------------------------------------

// Structure scoring can join multiple predefined
// failure messages into one recommendation.
//
// Every component must be independently approved.

export function isApprovedCacheText(
  value: unknown
): value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 2000
  ) {
    return false;
  }

  if (isApprovedSingleText(value)) {
    return true;
  }

  const sentences =
    value.split(/(?<=\.) /);

  if (
    sentences.length < 2 ||
    sentences.length > 20
  ) {
    return false;
  }

  return sentences.every(
    isApprovedSingleText
  );
}