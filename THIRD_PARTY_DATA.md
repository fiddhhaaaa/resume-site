# Third-Party Occupational Data

## Posting Global

Knowledge engine version: 1.0.0

## 1. ESCO Classification

Source: European Commission

Dataset version: 1.2.1 (selected release)

Language: English

Source website:
https://esco.ec.europa.eu/

Dataset download:
https://esco.ec.europa.eu/en/use-esco/download

### Attribution

This service uses the ESCO classification of the European Commission.

Posting Global has normalized and adapted the
classification for occupational lookup and resume
analysis.

### Imported data

- Occupations: 3,039
- Skills: 13,939
- Essential relationships: 67,600
- Optional relationships: 58,451
- Classification groups: 1,259

### Modifications

- Normalization of occupation and skill labels.
- Creation of searchable alternative title indexes.
- Deduplication of repeated concept identifiers.
- Retention of the latest modification timestamps.
- Conversion into a relational database structure.
- Creation of internal identifiers.
- Preparation of occupational lookup functions.

Original ESCO concept identifiers are preserved.

The downloaded release version should be confirmed
against the original archive before production use.

## 2. O*NET Database

Dataset version: 31.0

Language: English

Source:
U.S. Department of Labor, Employment and Training
Administration (USDOL/ETA).

Dataset website:
https://www.onetcenter.org/database.html

Database license:
https://www.onetcenter.org/license_db.html

Creative Commons Attribution 4.0 International:
https://creativecommons.org/licenses/by/4.0/

### Attribution

Posting Global incorporates adapted information from
the O*NET 31.0 Database, provided by USDOL/ETA,
under the CC BY 4.0 license.

O*NET® is a trademark of USDOL/ETA.

Posting Global is responsible for its modifications.
These modifications have not been approved, tested,
or endorsed by USDOL/ETA.

### Imported data

- Occupations: 1,016
- Skills and competencies: 8,976
- Occupational tasks: 18,838
- Occupational ratings: 236,769
- Software relationships: 31,821
- Competency relationships: 31,850
- Knowledge relationships: 29,964

### Modifications

- Normalization of occupational titles.
- Normalization of software and competency labels.
- Creation of searchable occupation and skill aliases.
- Conversion into a relational database structure.
- Creation of internal identifiers.
- Exclusion of suppressed and irrelevant ratings
  from standard lookup results.
- Creation of occupational profile lookup functions.

Original O*NET-SOC occupation codes and relevant
element identifiers are retained.

The project uses selected downloadable database
files, not the Career Exploration Tools or live
Web Services API.

## 3. Combined Knowledge Database

Knowledge engine version: 1.0.0

- Sources: 2
- Occupations: 4,055
- Occupation aliases: 101,282
- Skills: 22,915
- Skill aliases: 110,430
- Classification groups: 1,259
- Occupation-skill relationships: 219,686
- Tasks: 18,838
- Ratings: 236,769
- Hierarchy relationships: 24,467

Total imported records: 739,703

ESCO and O*NET occupational classifications are
maintained separately.

Occupations are not automatically merged solely
because their titles are similar.

## 4. India and UAE Market Adaptations

Posting Global supports India and UAE as target
markets.

The source datasets primarily represent European
and United States occupational classifications.

They do not establish mandatory hiring requirements
for India or the UAE.

Regional adaptations must have documented evidence
and verified review status before use.

Unverified regional adaptations are excluded from
normal knowledge lookup results.

## 5. Resume Analysis Limitations

Occupational information provides reference context
for resume analysis.

It does not guarantee:

- Employment eligibility.
- Employer-specific requirements.
- Professional licensing eligibility.
- Interview selection.
- Recruitment outcomes.
- Compatibility with every ATS platform.

Missing source coverage must not be interpreted as
proof that a candidate lacks a skill.

Occupational education and training ratings are
reference observations, not mandatory qualifications.

## 6. Dataset Storage and Reproducibility

Raw datasets are stored locally under data/raw/.

Prepared datasets are stored locally under
data/processed/knowledge/.

Raw and processed datasets are excluded from Git.

Preparation manifests contain SHA-256 checksums
for input and generated dataset files.

Database migrations and preparation scripts are
maintained in version control.

The initial import is transactional and refuses to
overwrite existing occupational knowledge records.

## 7. Production Requirements

Before enabling occupational knowledge in production:

- Confirm the original dataset release versions.
- Review applicable source licensing conditions.
- Publish customer-accessible attribution.
- Verify production database permissions.
- Import and validate the production knowledge data.
- Validate regional adaptations independently.
- Confirm lookup performance under expected load.
- Update knowledge-dependent scoring versions.

## 8. Modification Inquiries

For questions about Posting Global's adaptations,
use the contact page:

https://postingglobal.com/contact
