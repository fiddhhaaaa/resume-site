import importlib.util
import json
import random
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]

BASE = ROOT / "tests" / "benchmark"
ARCHIVE = ROOT / "tests" / "benchmark-v1"

RESUMES = BASE / "resumes"
EXPECTED = BASE / "expected"
RESULTS = BASE / "results"

SEED = 20261209

MANIFEST_VERSION = "1.0.0"
DATASET_VERSION = "2.0.0"

RNG = random.Random(SEED)


def load_original_generator():
    path = (
        ROOT / "scripts" / "generate-benchmark.py"
    )

    spec = importlib.util.spec_from_file_location(
        "benchmark_original",
        path,
    )

    if spec is None or spec.loader is None:
        raise RuntimeError(
            "Unable to load original generator."
        )

    module = importlib.util.module_from_spec(spec)

    spec.loader.exec_module(module)

    return module


ORIGINAL = load_original_generator()


EVALUATION_COUNTS = {
    "high-quality": 12,
    "medium-quality": 12,
    "low-quality": 12,
    "complex-layout": 9,
    "manipulation": 6,
    "unreadable": 5,
    "ambiguous-occupation": 4,
}


PROJECT_TITLES = {
    "information-technology":
        "Software Development Project",

    "data-analytics":
        "Data Analysis Project",

    "finance-accounting":
        "Accounting and Financial Records Project",

    "human-resources":
        "Human Resources Management Project",

    "sales-marketing":
        "Marketing Campaign Project",

    "engineering-construction":
        "Civil Engineering Planning Project",

    "healthcare":
        "Supervised Nursing Simulation Project",

    "logistics-supply-chain":
        "Logistics Operations Project",

    "education-training":
        "Teaching Practice Project",

    "hospitality-customer-service":
        "Customer Service Simulation Project",
}


def prepare_directories():
    if not (ARCHIVE / "manifest.json").exists():
        raise RuntimeError(
            "Original benchmark archive is missing. "
            "Preserve benchmark V1 before continuing."
        )

    if BASE.exists():
        raise RuntimeError(
            "Benchmark destination already exists. "
            "Existing documents will not be overwritten."
        )

    for directory in [
        RESUMES,
        EXPECTED,
        RESULTS,
    ]:
        directory.mkdir(
            parents=True,
            exist_ok=True,
        )


def alphabetic_identifier(index):
    value = index + 1

    letters = ""

    while value > 0:
        value, remainder = divmod(
            value - 1,
            26,
        )

        letters = (
            chr(65 + remainder) + letters
        )

    return letters


def synthetic_name(index):
    return (
        "Synthetic Candidate "
        + alphabetic_identifier(index)
    )


def create_category_pool(split):
    pool = []

    for category, total in ORIGINAL.CATEGORIES.items():
        evaluation_count = (
            EVALUATION_COUNTS[category]
        )

        count = (
            evaluation_count
            if split == "evaluation"
            else total - evaluation_count
        )

        pool.extend([category] * count)

    RNG.shuffle(pool)

    return pool


def create_assignments():
    calibration = create_category_pool(
        "calibration"
    )

    evaluation = create_category_pool(
        "evaluation"
    )

    assignments = []

    evaluation_blocks = {
        2, 3, 6, 9, 12, 15
    }

    for index in range(200):
        block = index // 10

        split = (
            "evaluation"
            if block in evaluation_blocks
            else "calibration"
        )

        category = (
            evaluation.pop()
            if split == "evaluation"
            else calibration.pop()
        )

        assignments.append({
            "index": index,

            "sector":
                ORIGINAL.SECTORS[index % 10],

            "category": category,

            "split": split,

            "careerLevel": (
                "fresher"
                if block % 2 == 0
                else "experienced"
            ),

            "market": (
                "IN"
                if block % 4 < 2
                else "AE"
            ),
        })

    assert not calibration
    assert not evaluation

    return assignments


def section_index(profile, heading):
    for index, item in enumerate(
        profile["sections"]
    ):
        if item[0] == heading:
            return index

    return None


def update_summary(profile, summary):
    index = section_index(
        profile,
        "PROFESSIONAL SUMMARY",
    )

    if index is not None:
        profile["sections"][index] = (
            "PROFESSIONAL SUMMARY",
            [summary],
        )


def update_practical(profile, lines):
    heading = (
        "PROJECTS"
        if profile["careerLevel"] == "fresher"
        else "PROFESSIONAL EXPERIENCE"
    )

    index = section_index(
        profile,
        heading,
    )

    if index is not None:
        profile["sections"][index] = (
            heading,
            lines,
        )


def improve_fresher_project(
    profile,
    sector,
    split,
):
    skills = sector["skills"]

    project_title = PROJECT_TITLES[
        sector["sector"]
    ]

    if split == "calibration":
        lines = [
            project_title,
            "Synthetic University",
            "January 2025 - May 2025",

            "Completed supervised academic "
            "exercises involving "
            + skills[0]
            + " and "
            + skills[1]
            + ".",

            "Documented findings and reviewed "
            "project outcomes.",

            "Completed 20 simulated "
            "project tasks.",
        ]

    else:
        lines = [
            project_title,
            "Synthetic Academic Programme",
            "February 2025 - June 2025",

            "Applied "
            + skills[0]
            + " during a simulated "
            "academic assignment.",

            "Used "
            + skills[1]
            + " to review project results.",

            "Prepared 12 documented "
            "academic deliverables.",
        ]

    update_practical(
        profile,
        lines,
    )


def apply_template_family(
    profile,
    sector,
    split,
):
    category = profile["category"]
    level = profile["careerLevel"]

    if category not in {
        "high-quality",
        "medium-quality",
    }:
        return

    skills = sector["skills"]

    if (
        level == "fresher"
        and category == "high-quality"
    ):
        improve_fresher_project(
            profile,
            sector,
            split,
        )

    if split == "calibration":
        return

    if category == "medium-quality":
        update_summary(
            profile,

            "Candidate seeking professional "
            "development and opportunities "
            "to apply relevant knowledge.",
        )

        return

    if level == "fresher":
        update_summary(
            profile,

            "Graduate of "
            + sector["degree"]
            + " with academic exposure to "
            + skills[0]
            + ", "
            + skills[1]
            + " and "
            + skills[2]
            + ". Interested in applying "
            "academic knowledge through "
            "entry-level responsibilities.",
        )

    else:
        update_summary(
            profile,

            "Professional background as "
            + sector["title"]
            + " with three years of experience. "
            "Practical knowledge includes "
            + ", ".join(skills[:3])
            + ". Focused on consistent "
            "service and operational outcomes.",
        )

        update_practical(
            profile,
            [
                sector["title"],
                "Synthetic Enterprise",
                "February 2023 - November 2025",

                sector["activity"] + ".",

                "Used "
                + skills[0]
                + " and "
                + skills[1]
                + " in assigned responsibilities.",

                sector["metric"] + ".",
            ],
        )


def create_profiles(assignments):
    profiles = []

    for assignment in assignments:
        index = assignment["index"]

        profile = ORIGINAL.make_profile(
            index,
            assignment["category"],
            assignment["sector"],
            assignment["careerLevel"],
            assignment["market"],
        )

        name = synthetic_name(index)

        profile["name"] = name
        profile["header"][0] = name

        profile["split"] = (
            assignment["split"]
        )

        profile["templateFamily"] = (
            "family-a"
            if assignment["split"] == "calibration"
            else "family-b"
        )

        apply_template_family(
            profile,
            assignment["sector"],
            assignment["split"],
        )

        profiles.append(profile)

    return profiles


def assign_formats(profiles):
    formats = {
        profile["id"]: "pdf"
        for profile in profiles
    }

    for sector in ORIGINAL.SECTORS:
        sector_name = sector["sector"]

        for split, target in [
            ("calibration", 2),
            ("evaluation", 1),
        ]:
            eligible = [
                profile
                for profile in profiles

                if (
                    profile["sector"] == sector_name

                    and profile["split"] == split

                    and profile["layout"]
                    == "single-column"
                )
            ]

            RNG.shuffle(eligible)

            if len(eligible) < target:
                raise RuntimeError(
                    "Insufficient DOCX candidates: "
                    + sector_name
                    + " / "
                    + split
                )

            for profile in eligible[:target]:
                formats[profile["id"]] = "docx"

    return formats


def create_expected_label(
    profile,
    extension,
):
    original = profile["expected"]

    layout = profile["layout"]

    if layout == "image-only":
        text_extractability = (
            "image-only"
        )

    elif layout == "overlapping":
        text_extractability = (
            "text-present-unreliable"
        )

    else:
        text_extractability = (
            "text-present"
        )

    if extension == "docx":
        scoring_eligibility = (
            "not-eligible"
        )

        eligibility_reason = (
            "Physical layout is not verified "
            "by the current DOCX parser."
        )

    elif layout in {
        "image-only",
        "overlapping",
    }:
        scoring_eligibility = (
            "not-eligible"
        )

        eligibility_reason = (
            "Reliable extraction is not expected."
        )

    elif layout in {
        "two-column",
        "sidebar",
    }:
        scoring_eligibility = (
            "requires-layout-assessment"
        )

        eligibility_reason = (
            "Complex layout requires "
            "reliable structural assessment."
        )

    else:
        scoring_eligibility = "eligible"

        eligibility_reason = (
            "Single-column text PDF."
        )

    expected_structure = (
        "uncertain"
        if extension == "docx"
        else original["structure"]
    )

    explicit_skills = []

    for heading, lines in profile["sections"]:
        if heading == "TECHNICAL SKILLS":
            for line in lines:
                explicit_skills.extend(
                    skill.strip()
                    for skill in line.split(",")
                    if skill.strip()
                )

    explicit_skills = sorted(
        set(explicit_skills)
    )

    return {
        "id": profile["id"],

        "split": profile["split"],

        "templateFamily":
            profile["templateFamily"],

        "textExtractability":
            text_extractability,

        "scoringEligibility":
            scoring_eligibility,

        "eligibilityReason":
            eligibility_reason,

        "structure":
            expected_structure,

        "intendedQualityBand":
            original["qualityBand"],

        "occupationTitle":
            original["occupationTitle"],

        "occupationAmbiguous":
            original["occupationAmbiguous"],

        "occupationLabelStatus":
            "requires-independent-review",

        "explicitSkillLabels":
            explicit_skills,

        "skillLabelsExhaustive":
            False,

        "skillLabelStatus":
            "explicit-mentions-only",

        "integrityScenarios":
            original["integrityFindings"],

        "integrityLabelStatus":
            "requires-review",

        "labelStatus":
            "requires-review",
    }


def validate_dataset(records, labels):
    assert len(records) == 200
    assert len(labels) == 200

    assert len({
        record["id"]
        for record in records
    }) == 200

    assert Counter(
        record["category"]
        for record in records
    ) == Counter(ORIGINAL.CATEGORIES)

    assert Counter(
        record["split"]
        for record in records
    ) == {
        "calibration": 140,
        "evaluation": 60,
    }

    assert Counter(
        record["careerLevel"]
        for record in records
    ) == {
        "fresher": 100,
        "experienced": 100,
    }

    assert Counter(
        record["market"]
        for record in records
    ) == {
        "IN": 100,
        "AE": 100,
    }

    assert Counter(
        record["format"]
        for record in records
    ) == {
        "pdf": 170,
        "docx": 30,
    }

    evaluation_records = [
        record
        for record in records
        if record["split"] == "evaluation"
    ]

    assert Counter(
        record["category"]
        for record in evaluation_records
    ) == Counter(EVALUATION_COUNTS)

    for sector in ORIGINAL.SECTORS:
        sector_name = sector["sector"]

        sector_records = [
            record
            for record in records
            if record["sector"] == sector_name
        ]

        assert len(sector_records) == 20

        assert Counter(
            record["split"]
            for record in sector_records
        ) == {
            "calibration": 14,
            "evaluation": 6,
        }

        assert Counter(
            record["format"]
            for record in sector_records
        ) == {
            "pdf": 17,
            "docx": 3,
        }

    label_ids = {
        label["id"]
        for label in labels
    }

    assert label_ids == {
        record["id"]
        for record in records
    }

    for record in records:
        path = BASE / record["file"]

        assert path.exists()

        assert path.stat().st_size > 0

        assert ORIGINAL.sha256_file(
            path
        ) == record["sha256"]

    calibration_families = {
        record["templateFamily"]
        for record in records
        if record["split"] == "calibration"
    }

    evaluation_families = {
        record["templateFamily"]
        for record in records
        if record["split"] == "evaluation"
    }

    assert calibration_families.isdisjoint(
        evaluation_families
    )


def save_json(path, data):
    path.write_text(
        json.dumps(
            data,
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


def main():
    print(
        "\nPOSTING GLOBAL - BENCHMARK V2\n"
    )

    assignments = create_assignments()

    profiles = create_profiles(
        assignments
    )

    formats = assign_formats(
        profiles
    )

    prepare_directories()

    records = []
    labels = []

    for index, profile in enumerate(profiles):
        extension = formats[
            profile["id"]
        ]

        filename = (
            profile["id"]
            + "."
            + extension
        )

        destination = RESUMES / filename

        if extension == "pdf":
            ORIGINAL.write_pdf(
                profile,
                destination,
            )

        else:
            ORIGINAL.write_docx(
                profile,
                destination,
            )

        records.append({
            "id": profile["id"],

            "file":
                "resumes/" + filename,

            "format": extension,

            "category":
                profile["category"],

            "sector":
                profile["sector"],

            "careerLevel":
                profile["careerLevel"],

            "market":
                profile["market"],

            "layout":
                profile["layout"],

            "split":
                profile["split"],

            "templateFamily":
                profile["templateFamily"],

            "sha256":
                ORIGINAL.sha256_file(
                    destination
                ),

            "synthetic": True,
        })

        labels.append(
            create_expected_label(
                profile,
                extension,
            )
        )

        print(
            "["
            + str(index + 1)
            + "/200] "
            + filename
            + " | "
            + profile["category"]
            + " | "
            + profile["split"]
        )

    validate_dataset(
        records,
        labels,
    )

    save_json(
        BASE / "manifest.json",
        {
            "version":
                MANIFEST_VERSION,

            "datasetVersion":
                DATASET_VERSION,

            "seed": SEED,

            "total": len(records),

            "synthetic": True,

            "independentlyValidated": False,

            "records": records,
        },
    )

    for split in [
        "calibration",
        "evaluation",
    ]:
        save_json(
            EXPECTED / (split + ".json"),
            [
                label
                for label in labels
                if label["split"] == split
            ],
        )

    for key in [
        "category",
        "careerLevel",
        "market",
        "sector",
        "format",
        "split",
        "templateFamily",
    ]:
        ORIGINAL.print_distribution(
            records,
            key,
        )

    print("\nSCORING ELIGIBILITY")

    eligibility_counts = Counter(
        label["scoringEligibility"]
        for label in labels
    )

    for key, count in sorted(
        eligibility_counts.items()
    ):
        print(
            "  "
            + key
            + ": "
            + str(count)
        )

    print(
        "\n========================================"
    )

    print("BENCHMARK V2 GENERATION SUMMARY")
    print("Dataset version: " + DATASET_VERSION)
    print("Generated resumes: 200")
    print("Calibration samples: 140")
    print("Evaluation samples: 60")
    print("PDF documents: 170")
    print("DOCX documents: 30")
    print("Industry sectors: 10")
    print("DOCX per industry: 3")
    print("Manifest validation: PASSED")
    print("Original benchmark: PRESERVED")
    print("Expected labels: REVIEW REQUIRED")
    print("Independent validation: PENDING")
    print("Database operations: NONE")
    print("Status: SUCCESS")

    print(
        "========================================"
    )


if __name__ == "__main__":
    main()