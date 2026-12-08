import hashlib
import json
import random
from collections import Counter
from pathlib import Path

from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from docx import Document
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "tests" / "benchmark"
RESUMES = BASE / "resumes"
EXPECTED = BASE / "expected"
RESULTS = BASE / "results"

SEED = 20261208
VERSION = "1.0.0"

RNG = random.Random(SEED)

CATEGORIES = {
    "high-quality": 40,
    "medium-quality": 40,
    "low-quality": 40,
    "complex-layout": 30,
    "manipulation": 20,
    "unreadable": 15,
    "ambiguous-occupation": 15,
}

SECTORS = [
    {
        "sector": "information-technology",
        "title": "Software Developer",
        "skills": [
            "Python", "JavaScript", "Git",
            "REST API", "PostgreSQL", "Docker"
        ],
        "degree": "Computer Science",
        "activity": "Developed and maintained software applications",
        "metric": "Reduced application response time by 20%",
    },
    {
        "sector": "data-analytics",
        "title": "Data Analyst",
        "skills": [
            "Python", "SQL", "Microsoft Excel",
            "Power BI", "Tableau", "Data Visualization"
        ],
        "degree": "Data Science",
        "activity": "Analyzed datasets and developed analytical dashboards",
        "metric": "Reduced reporting preparation time by 25%",
    },
    {
        "sector": "finance-accounting",
        "title": "Accountant",
        "skills": [
            "Financial Reporting", "Bookkeeping",
            "Microsoft Excel", "Budgeting",
            "Accounts Payable", "Auditing"
        ],
        "degree": "Accounting",
        "activity": "Prepared financial statements and reconciled accounts",
        "metric": "Reduced reconciliation discrepancies by 15%",
    },
    {
        "sector": "human-resources",
        "title": "Human Resources Officer",
        "skills": [
            "Recruitment", "Onboarding",
            "Employee Relations", "Payroll",
            "Performance Management", "HRIS"
        ],
        "degree": "Human Resource Management",
        "activity": "Coordinated recruitment and employee onboarding",
        "metric": "Reduced onboarding processing time by 20%",
    },
    {
        "sector": "sales-marketing",
        "title": "Marketing Specialist",
        "skills": [
            "Digital Marketing", "SEO",
            "Market Research", "Google Analytics",
            "Content Marketing", "CRM"
        ],
        "degree": "Marketing",
        "activity": "Managed marketing campaigns and analyzed customer engagement",
        "metric": "Increased campaign engagement by 30%",
    },
    {
        "sector": "engineering-construction",
        "title": "Civil Engineer",
        "skills": [
            "AutoCAD", "Project Planning",
            "Construction Management", "Site Inspection",
            "Quality Control", "Risk Assessment"
        ],
        "degree": "Civil Engineering",
        "activity": "Coordinated site inspections and construction activities",
        "metric": "Reduced material wastage by 12%",
    },
    {
        "sector": "healthcare",
        "title": "Registered Nurse",
        "skills": [
            "Patient Care", "Clinical Assessment",
            "Infection Control", "First Aid",
            "Patient Monitoring", "Medical Documentation"
        ],
        "degree": "Nursing",
        "activity": "Supported patient assessment and clinical documentation",
        "metric": "Improved documentation completion by 18%",
    },
    {
        "sector": "logistics-supply-chain",
        "title": "Logistics Coordinator",
        "skills": [
            "Inventory Management", "Supply Chain Management",
            "Warehouse Management", "Procurement",
            "Microsoft Excel", "Freight Forwarding"
        ],
        "degree": "Logistics Management",
        "activity": "Coordinated inventory and shipment operations",
        "metric": "Reduced shipment processing delays by 15%",
    },
    {
        "sector": "education-training",
        "title": "Teacher",
        "skills": [
            "Lesson Planning", "Classroom Management",
            "Student Assessment", "Curriculum Development",
            "Communication", "Educational Technology"
        ],
        "degree": "Education",
        "activity": "Prepared lesson plans and conducted student assessments",
        "metric": "Improved assessment completion by 20%",
    },
    {
        "sector": "hospitality-customer-service",
        "title": "Customer Service Representative",
        "skills": [
            "Customer Service", "Complaint Resolution",
            "Communication", "CRM",
            "Problem Solving", "Customer Relationship Management"
        ],
        "degree": "Business Administration",
        "activity": "Resolved customer inquiries and maintained service records",
        "metric": "Reduced average response time by 25%",
    },
]

INDIAN_LOCATIONS = [
    "Kochi, India",
    "Bengaluru, India",
    "Chennai, India",
    "Mumbai, India",
    "Hyderabad, India",
]

UAE_LOCATIONS = [
    "Dubai, UAE",
    "Abu Dhabi, UAE",
    "Sharjah, UAE",
    "Ajman, UAE",
    "Ras Al Khaimah, UAE",
]


def prepare_directories():
    if (BASE / "manifest.json").exists():
        raise RuntimeError(
            "Benchmark already exists. "
            "Existing benchmark will not be overwritten."
        )

    if RESUMES.exists() and any(RESUMES.iterdir()):
        raise RuntimeError(
            "Existing benchmark documents found. "
            "Review them before generating again."
        )

    for directory in [RESUMES, EXPECTED, RESULTS]:
        directory.mkdir(parents=True, exist_ok=True)


def make_category_list():
    categories = []

    for category, count in CATEGORIES.items():
        categories.extend([category] * count)

    RNG.shuffle(categories)

    return categories


def make_split_assignments(categories):
    assignments = {}

    held_out_counts = {
        "high-quality": 12,
        "medium-quality": 12,
        "low-quality": 12,
        "complex-layout": 9,
        "manipulation": 6,
        "unreadable": 5,
        "ambiguous-occupation": 4,
    }

    for category in CATEGORIES:
        indexes = [
            index
            for index, value in enumerate(categories)
            if value == category
        ]

        RNG.shuffle(indexes)

        selected = set(
            indexes[:held_out_counts[category]]
        )

        for index in indexes:
            assignments[index] = (
                "evaluation"
                if index in selected
                else "calibration"
            )

    return assignments


def make_profile(index, category, sector, level, market):
    resume_id = "B" + str(index + 1).zfill(3)

    name = "Synthetic Candidate " + str(index + 1)

    locations = (
        INDIAN_LOCATIONS
        if market == "IN"
        else UAE_LOCATIONS
    )

    location = locations[index % len(locations)]

    phone = (
        "+91 90000 " + str(index + 10000)
        if market == "IN"
        else "+971 50 " + str(index + 1000000)
    )

    email = (
        resume_id.lower()
        + "@example.invalid"
    )

    title = sector["title"]
    skills = list(sector["skills"])

    if level == "experienced":
        summary = (
            title
            + " with three years of experience in "
            + sector["sector"].replace("-", " ")
            + ". Experienced in "
            + ", ".join(skills[:3])
            + ". Focused on measurable operational improvements."
        )

        practical_heading = "PROFESSIONAL EXPERIENCE"

        practical = [
            title + " | Synthetic Organization",
            "January 2023 - December 2025",
            sector["activity"] + ".",
            sector["metric"] + ".",
            "Applied " + skills[0] + " and " + skills[1]
            + " to complete assigned responsibilities.",
        ]

    else:
        summary = (
            "Recent graduate in "
            + sector["degree"]
            + " with academic training in "
            + ", ".join(skills[:3])
            + ". Seeking an entry-level professional opportunity."
        )

        practical_heading = "PROJECTS"

        practical = [
            "Academic Project | Synthetic University",
            "January 2025 - May 2025",
            "Completed an academic project using "
            + skills[0] + " and " + skills[1] + ".",
            "Evaluated project results and prepared documentation.",
            "Completed 20 documented project tasks.",
        ]

    education = [
        "Bachelor's Degree in " + sector["degree"],
        "Synthetic University",
        "2021 - 2025"
        if level == "fresher"
        else "2018 - 2022",
    ]

    expected_structure = "pass"
    expected_readable = True
    expected_occupation = title

    expected_quality = {
        "high-quality": "high",
        "medium-quality": "medium",
        "low-quality": "low",
    }.get(category)

    expected_integrity = []

    layout = "single-column"

    if category == "medium-quality":
        summary = (
            "Motivated candidate with relevant knowledge "
            "and professional interests."
        )

        practical = practical[:3]
        skills = skills[:4]

    elif category == "low-quality":
        summary = "Hardworking and dedicated individual."

        skills = skills[:2]
        practical = [
            "Synthetic Organization",
            "Responsible for assigned duties.",
        ]

        expected_structure = "fail"

    elif category == "complex-layout":
        layout = (
            "two-column"
            if index % 2 == 0
            else "sidebar"
        )

        expected_structure = "fail"

    elif category == "manipulation":
        repeated_skill = skills[0]

        skills.extend([repeated_skill] * 15)

        repeated_statement = (
            "Responsible for completing all assigned "
            "professional tasks successfully."
        )

        practical.extend([repeated_statement] * 5)

        expected_integrity = [
            "repeated-skills",
            "duplicate-content",
        ]

    elif category == "unreadable":
        layout = (
            "image-only"
            if index % 2 == 0
            else "overlapping"
        )

        expected_structure = "uncertain"
        expected_readable = False
        expected_occupation = None

    elif category == "ambiguous-occupation":
        other = SECTORS[
            (index % len(SECTORS) + 1)
            % len(SECTORS)
        ]

        title = title + " / " + other["title"]

        skills = skills[:3] + other["skills"][:3]

        summary = (
            "Candidate with interests in "
            + sector["degree"]
            + " and "
            + other["degree"]
            + "."
        )

        practical = [
            "General Academic and Professional Activities",
            "Completed introductory tasks in multiple fields.",
        ]

        expected_occupation = None

    header = [name]

    if level == "experienced":
        header.append(title)

    header.extend([
        location,
        phone + " | " + email,
    ])

    if category == "low-quality":
        header = [
            line for line in header
            if line != location
        ]

    sections = [
        ("PROFESSIONAL SUMMARY", [summary]),
        ("TECHNICAL SKILLS", [", ".join(skills)]),
        (practical_heading, practical),
        ("EDUCATION", education),
    ]

    return {
        "id": resume_id,
        "name": name,
        "sector": sector["sector"],
        "careerLevel": level,
        "market": market,
        "category": category,
        "layout": layout,
        "header": header,
        "sections": sections,
        "expected": {
            "readable": expected_readable,
            "structure": expected_structure,
            "qualityBand": expected_quality,
            "occupationTitle": expected_occupation,
            "occupationAmbiguous": (
                category == "ambiguous-occupation"
            ),
            "skillLabels": (
                sorted(set(skills))
                if expected_readable
                else []
            ),
            "integrityFindings": expected_integrity,
        },
    }


def wrap_text(pdf, text, width, font, size):
    words = text.split()
    lines = []
    current = ""

    for word in words:
        candidate = (
            current + " " + word
            if current
            else word
        )

        if pdf.stringWidth(candidate, font, size) <= width:
            current = candidate
        else:
            if current:
                lines.append(current)

            current = word

    if current:
        lines.append(current)

    return lines


def draw_lines(pdf, lines, x, y, width, size=10):
    pdf.setFont("Helvetica", size)

    for text in lines:
        wrapped = wrap_text(
            pdf,
            text,
            width,
            "Helvetica",
            size,
        )

        for line in wrapped:
            pdf.drawString(x, y, line)
            y -= 15

    return y


def draw_sections(pdf, sections, x, y, width):
    for heading, lines in sections:
        y -= 10

        pdf.setFont("Helvetica-Bold", 11)
        pdf.drawString(x, y, heading)

        y -= 17

        y = draw_lines(
            pdf,
            lines,
            x,
            y,
            width,
        )

    return y


def write_pdf(profile, destination):
    pdf = canvas.Canvas(
        str(destination),
        pagesize=A4,
        invariant=1,
    )

    pdf.setTitle(profile["id"])
    pdf.setAuthor("Posting Global Synthetic Benchmark")

    width, height = A4
    layout = profile["layout"]

    if layout == "image-only":
        image = Image.new(
            "RGB",
            (1240, 1754),
            "white",
        )

        draw = ImageDraw.Draw(image)

        lines = list(profile["header"])

        for heading, content in profile["sections"]:
            lines.append("")
            lines.append(heading)
            lines.extend(content)

        y = 80

        for line in lines:
            draw.text(
                (70, y),
                line,
                fill="black",
            )

            y += 38

        from reportlab.lib.utils import ImageReader

        pdf.drawImage(
            ImageReader(image),
            0,
            0,
            width,
            height,
        )

    elif layout == "overlapping":
        pdf.setFont("Helvetica", 12)

        for heading, lines in profile["sections"]:
            pdf.drawString(45, height - 80, heading)

            for line in lines:
                pdf.drawString(
                    45,
                    height - 80,
                    line,
                )

    else:
        y = height - 45

        pdf.setFont("Helvetica-Bold", 18)
        pdf.drawString(45, y, profile["header"][0])

        y -= 23

        y = draw_lines(
            pdf,
            profile["header"][1:],
            45,
            y,
            width - 90,
        )

        if layout == "two-column":
            column_width = (width - 115) / 2

            draw_sections(
                pdf,
                profile["sections"][:2],
                45,
                y,
                column_width,
            )

            draw_sections(
                pdf,
                profile["sections"][2:],
                65 + column_width,
                y,
                column_width,
            )

        elif layout == "sidebar":
            sidebar_width = 155

            draw_sections(
                pdf,
                [profile["sections"][1]],
                45,
                y,
                sidebar_width,
            )

            draw_sections(
                pdf,
                [
                    profile["sections"][0],
                    profile["sections"][2],
                    profile["sections"][3],
                ],
                220,
                y,
                width - 265,
            )

        else:
            final_y = draw_sections(
                pdf,
                profile["sections"],
                45,
                y,
                width - 90,
            )

            if final_y < 30:
                raise RuntimeError(
                    "Unexpected page overflow: "
                    + profile["id"]
                )

    pdf.showPage()
    pdf.save()


def write_docx(profile, destination):
    document = Document()

    document.add_heading(
        profile["header"][0],
        level=0,
    )

    for line in profile["header"][1:]:
        document.add_paragraph(line)

    for heading, lines in profile["sections"]:
        document.add_heading(
            heading,
            level=1,
        )

        for line in lines:
            document.add_paragraph(line)

    document.core_properties.author = (
        "Posting Global Synthetic Benchmark"
    )

    document.save(str(destination))


def choose_format(index, profile):
    if profile["layout"] != "single-column":
        return "pdf"

    if index % 5 == 0:
        return "docx"

    return "pdf"


def sha256_file(file):
    return hashlib.sha256(
        file.read_bytes()
    ).hexdigest()


def save_json(file, data):
    file.write_text(
        json.dumps(
            data,
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


def validate_manifest(records):
    assert len(records) == 200

    assert len({
        item["id"]
        for item in records
    }) == 200

    assert Counter(
        item["category"]
        for item in records
    ) == Counter(CATEGORIES)

    assert Counter(
        item["careerLevel"]
        for item in records
    ) == {
        "fresher": 100,
        "experienced": 100,
    }

    assert Counter(
        item["market"]
        for item in records
    ) == {
        "IN": 100,
        "AE": 100,
    }

    assert Counter(
        item["split"]
        for item in records
    ) == {
        "calibration": 140,
        "evaluation": 60,
    }

    assert all(
        count == 20
        for count in Counter(
            item["sector"]
            for item in records
        ).values()
    )

    for item in records:
        file = BASE / item["file"]

        assert file.exists()
        assert file.stat().st_size > 0
        assert sha256_file(file) == item["sha256"]


def print_distribution(records, key):
    print("\n" + key.upper())

    counts = Counter(
        item[key]
        for item in records
    )

    for label, count in sorted(counts.items()):
        print(
            "  " + str(label) + ": " + str(count)
        )


def main():
    prepare_directories()

    categories = make_category_list()
    splits = make_split_assignments(categories)

    records = []
    labels = []

    for index in range(200):
        sector = SECTORS[index % 10]

        block = index // 10

        level = (
            "fresher"
            if block % 2 == 0
            else "experienced"
        )

        market = (
            "IN"
            if block % 4 < 2
            else "AE"
        )

        profile = make_profile(
            index,
            categories[index],
            sector,
            level,
            market,
        )

        extension = choose_format(index, profile)

        filename = (
            profile["id"]
            + "."
            + extension
        )

        destination = RESUMES / filename

        if extension == "pdf":
            write_pdf(profile, destination)
        else:
            write_docx(profile, destination)

        records.append({
            "id": profile["id"],
            "file": "resumes/" + filename,
            "format": extension,
            "category": profile["category"],
            "sector": profile["sector"],
            "careerLevel": level,
            "market": market,
            "layout": profile["layout"],
            "split": splits[index],
            "sha256": sha256_file(destination),
            "synthetic": True,
        })

        labels.append({
            "id": profile["id"],
            "split": splits[index],
            **profile["expected"],
            "labelStatus": "requires-review",
        })

        print(
            "[" + str(index + 1) + "/200] "
            + filename
            + " | "
            + profile["category"]
            + " | "
            + level
            + " | "
            + market
        )

    validate_manifest(records)

    save_json(
        BASE / "manifest.json",
        {
            "version": VERSION,
            "seed": SEED,
            "total": len(records),
            "synthetic": True,
            "records": records,
        },
    )

    save_json(
        EXPECTED / "calibration.json",
        [
            item for item in labels
            if item["split"] == "calibration"
        ],
    )

    save_json(
        EXPECTED / "evaluation.json",
        [
            item for item in labels
            if item["split"] == "evaluation"
        ],
    )

    for key in [
        "category",
        "careerLevel",
        "market",
        "sector",
        "format",
        "split",
    ]:
        print_distribution(records, key)

    print("\n========================================")
    print("BENCHMARK GENERATION SUMMARY")
    print("========================================")
    print("Generated resumes: " + str(len(records)))
    print("Calibration samples: 140")
    print("Evaluation samples: 60")
    print("Manifest validation: PASSED")
    print("Expected labels: REVIEW REQUIRED")
    print("Existing fixtures: UNCHANGED")
    print("Database operations: NONE")
    print("Status: SUCCESS")
    print("========================================")


if __name__ == "__main__":
    main()