
from pathlib import Path
from io import BytesIO

from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.text import WD_BREAK

from PIL import Image, ImageDraw


# --------------------------------------------------
# Configuration
# --------------------------------------------------

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "tests" / "fixtures" / "resumes"

WIDTH, HEIGHT = A4

MARGIN = 42
LINE_HEIGHT = 17

NAME = "ASHA TEST"
JOB_TITLE = "Data Analyst"
LOCATION = "Calicut, Kerala"
PHONE = "+91 98765 43210"
EMAIL = "asha.test@example.com"

CONTACT = f"{PHONE} | {EMAIL}"

FOLDERS = [
    "single-column",
    "multi-column",
    "mixed-layout",
    "invalid",
    "docx",
]

for folder in FOLDERS:
    (FIXTURES / folder).mkdir(
        parents=True,
        exist_ok=True
    )


# --------------------------------------------------
# Synthetic resume content
# --------------------------------------------------

BODY = [
    "PROFESSIONAL SUMMARY",
    "Data Analyst with experience in reporting and analytics.",
    "Skilled in data preparation and business intelligence.",
    "Experienced in developing actionable business insights.",
    "TECHNICAL SKILLS",
    "Python, SQL, Microsoft Excel, Power BI",
    "Data Cleaning, Data Visualization, Statistical Analysis",
    "PROFESSIONAL EXPERIENCE",
    "Data Analyst - Example Analytics",
    "January 2023 - December 2025",
    "Developed dashboards for business performance monitoring.",
    "Automated recurring reports using Python and SQL.",
    "Improved reporting efficiency by 25 percent.",
    "Analyzed customer data to identify business trends.",
    "EDUCATION",
    "Bachelor of Technology in Data Science",
    "Example University, 2018 - 2022",
    "CERTIFICATIONS",
    "Data Analytics Fundamentals",
    "LANGUAGES",
    "English, Malayalam",
]

LEFT_COLUMN = [
    "PROFESSIONAL SUMMARY",
    "Experienced data analytics professional",
    "Skilled in business intelligence",
    "Focused on actionable business insights",
    "TECHNICAL SKILLS",
    "Python SQL and Microsoft Excel",
    "Power BI and data visualization",
    "Statistical analysis and reporting",
    "CERTIFICATIONS",
    "Data Analytics Fundamentals",
    "LANGUAGES",
    "English and Malayalam",
]

RIGHT_COLUMN = [
    "PROFESSIONAL EXPERIENCE",
    "Data Analyst at Example Analytics",
    "January 2023 to December 2025",
    "Developed business performance dashboards",
    "Automated recurring monthly reports",
    "Analyzed customer behavior patterns",
    "Improved reporting efficiency significantly",
    "EDUCATION",
    "Bachelor of Technology in Data Science",
    "Example University academic program",
    "Graduated during the year 2022",
    "Completed practical analytics projects",
]

HEADINGS = {
    "PROFESSIONAL SUMMARY",
    "TECHNICAL SKILLS",
    "PROFESSIONAL EXPERIENCE",
    "EDUCATION",
    "CERTIFICATIONS",
    "LANGUAGES",
    "PROJECTS",
}


# --------------------------------------------------
# PDF helper functions
# --------------------------------------------------

def new_pdf(folder, filename):
    path = FIXTURES / folder / filename

    pdf = canvas.Canvas(
        str(path),
        pagesize=A4,
        invariant=1,
    )

    pdf.setTitle(filename)
    pdf.setAuthor("Posting Global Synthetic Test Fixtures")

    return pdf, path


def draw_line(pdf, text, x, y, size=10, bold=False):
    font = "Helvetica-Bold" if bold else "Helvetica"

    pdf.setFont(font, size)
    pdf.drawString(x, y, text)


def draw_lines(
    pdf,
    lines,
    x,
    y,
    size=10,
    spacing=LINE_HEIGHT,
):
    for text in lines:
        draw_line(
            pdf,
            text,
            x,
            y,
            size=size,
            bold=text in HEADINGS,
        )

        y -= spacing

    return y


def draw_header(
    pdf,
    centered=False,
    separate_contact=False,
):
    y = HEIGHT - MARGIN

    header = [
        (NAME, 19, True),
        (JOB_TITLE, 12, True),
        (LOCATION, 10, False),
    ]

    if separate_contact:
        header.extend([
            (PHONE, 10, False),
            (EMAIL, 10, False),
        ])
    else:
        header.append((CONTACT, 10, False))

    for text, size, bold in header:
        font = "Helvetica-Bold" if bold else "Helvetica"

        pdf.setFont(font, size)

        if centered:
            pdf.drawCentredString(WIDTH / 2, y, text)
        else:
            pdf.drawString(MARGIN, y, text)

        y -= 24 if size == 19 else 17

    return y - 12


def finish_pdf(pdf, path):
    pdf.save()
    print(f"Created: {path.relative_to(ROOT)}")


# --------------------------------------------------
# T01 - Standard single-column resume
# --------------------------------------------------

def generate_t01():
    pdf, path = new_pdf(
        "single-column",
        "T01_standard.pdf",
    )

    y = draw_header(pdf)
    draw_lines(pdf, BODY, MARGIN, y)

    finish_pdf(pdf, path)


# --------------------------------------------------
# T02 - Single column with right-aligned dates
# --------------------------------------------------

def generate_t02():
    pdf, path = new_pdf(
        "single-column",
        "T02_right_aligned_dates.pdf",
    )

    y = draw_header(pdf)

    for text in BODY:
        if text == "Data Analyst - Example Analytics":
            draw_line(pdf, text, MARGIN, y)

            pdf.setFont("Helvetica", 10)
            pdf.drawRightString(
                WIDTH - MARGIN,
                y,
                "2023 - 2025",
            )

        elif text == "January 2023 - December 2025":
            continue

        elif text == "Example University, 2018 - 2022":
            draw_line(
                pdf,
                "Example University",
                MARGIN,
                y,
            )

            pdf.setFont("Helvetica", 10)
            pdf.drawRightString(
                WIDTH - MARGIN,
                y,
                "2018 - 2022",
            )

        else:
            draw_line(
                pdf,
                text,
                MARGIN,
                y,
                bold=text in HEADINGS,
            )

        y -= LINE_HEIGHT

    finish_pdf(pdf, path)


# --------------------------------------------------
# T03 - Single column with centered header
# --------------------------------------------------

def generate_t03():
    pdf, path = new_pdf(
        "single-column",
        "T03_centered_header.pdf",
    )

    y = draw_header(pdf, centered=True)
    draw_lines(pdf, BODY, MARGIN, y)

    finish_pdf(pdf, path)


# --------------------------------------------------
# T04 - Equal-width two-column resume
# --------------------------------------------------

def generate_t04():
    pdf, path = new_pdf(
        "multi-column",
        "T04_two_columns.pdf",
    )

    y = HEIGHT - MARGIN

    left = [
        NAME,
        JOB_TITLE,
        LOCATION,
        PHONE,
        EMAIL,
    ] + LEFT_COLUMN

    right = RIGHT_COLUMN + [
        "PROJECTS",
        "Developed an analytics reporting system",
        "Created interactive business dashboards",
        "Applied statistical analysis techniques",
        "Presented findings to business teams",
    ]

    draw_lines(pdf, left, MARGIN, y, size=9)

    draw_lines(
        pdf,
        right,
        WIDTH / 2 + 15,
        y,
        size=9,
    )

    finish_pdf(pdf, path)


# --------------------------------------------------
# T05 - Narrow sidebar resume
# --------------------------------------------------

def generate_t05():
    pdf, path = new_pdf(
        "multi-column",
        "T05_narrow_sidebar.pdf",
    )

    y = HEIGHT - MARGIN

    sidebar = [
        NAME,
        JOB_TITLE,
        LOCATION,
        PHONE,
        EMAIL,
        "TECHNICAL SKILLS",
        "Python SQL Excel",
        "Power BI Reporting",
        "Data Cleaning Methods",
        "Statistical Data Analysis",
        "Business Intelligence Tools",
        "CERTIFICATIONS",
        "Data Analytics Fundamentals",
        "LANGUAGES",
        "English and Malayalam",
    ]

    main = [
        "PROFESSIONAL SUMMARY",
        "Data Analyst with professional analytics experience.",
        "Skilled in preparing and interpreting business data.",
        "Experienced in developing performance dashboards.",
    ] + RIGHT_COLUMN

    draw_lines(pdf, sidebar, MARGIN, y, size=8)

    draw_lines(
        pdf,
        main,
        205,
        y,
        size=10,
    )

    finish_pdf(pdf, path)


# --------------------------------------------------
# T06 - Three-column resume
# --------------------------------------------------

def generate_t06():
    pdf, path = new_pdf(
        "multi-column",
        "T06_three_columns.pdf",
    )

    y = HEIGHT - MARGIN

    first = [
        NAME,
        JOB_TITLE,
        LOCATION,
        PHONE,
        EMAIL,
        "TECHNICAL SKILLS",
        "Python SQL and Excel",
        "Business Intelligence Tools",
        "Data Cleaning Techniques",
        "Statistical Data Analysis",
        "Data Visualization Methods",
        "Professional Reporting Skills",
    ]

    second = [
        "PROFESSIONAL EXPERIENCE",
        "Example Analytics Company",
        "January 2023 to December 2025",
        "Developed monthly business reports",
        "Analyzed customer behavior",
        "Created performance dashboards",
        "Automated reporting workflows",
        "Improved reporting efficiency",
        "Prepared business data models",
        "Validated customer data quality",
        "Presented analytical business findings",
        "Supported operational decision making",
    ]

    third = [
        "EDUCATION",
        "Bachelor of Technology",
        "Artificial Intelligence Studies",
        "Example University Program",
        "Academic Graduation 2022",
        "CERTIFICATIONS",
        "Data Analytics Fundamentals",
        "Business Intelligence Training",
        "Advanced Microsoft Excel",
        "LANGUAGES",
        "English and Malayalam",
        "Professional Communication Skills",
    ]

    usable_width = WIDTH - 2 * MARGIN
    column_width = usable_width / 3

    for index, lines in enumerate(
        [first, second, third]
    ):
        x = MARGIN + index * column_width

        draw_lines(
            pdf,
            lines,
            x,
            y,
            size=7.5,
        )

    finish_pdf(pdf, path)


# --------------------------------------------------
# T07 - Full-width header and two-column body
# --------------------------------------------------

def generate_t07():
    pdf, path = new_pdf(
        "mixed-layout",
        "T07_mixed_header.pdf",
    )

    y = draw_header(pdf, centered=True)

    full_width_text = (
        "Data analytics professional experienced in business "
        "reporting, data preparation and performance analysis."
    )

    draw_line(
        pdf,
        full_width_text,
        MARGIN,
        y,
        size=9,
    )

    y -= 35

    draw_lines(
        pdf,
        LEFT_COLUMN,
        MARGIN,
        y,
        size=9,
    )

    draw_lines(
        pdf,
        RIGHT_COLUMN,
        WIDTH / 2 + 15,
        y,
        size=9,
    )

    finish_pdf(pdf, path)


# --------------------------------------------------
# T08 - Staggered column baselines
# --------------------------------------------------

def generate_t08():
    pdf, path = new_pdf(
        "multi-column",
        "T08_staggered_columns.pdf",
    )

    y = HEIGHT - MARGIN

    left = [
        NAME,
        JOB_TITLE,
        LOCATION,
        CONTACT,
    ] + LEFT_COLUMN

    # Keep contact information inside the left column.
    left[3] = EMAIL
    left.insert(3, PHONE)

    draw_lines(
        pdf,
        left,
        MARGIN,
        y,
        size=9,
        spacing=18,
    )

    draw_lines(
        pdf,
        RIGHT_COLUMN,
        WIDTH / 2 + 15,
        y - 8,
        size=9,
        spacing=19,
    )

    finish_pdf(pdf, path)


# --------------------------------------------------
# T09 - Resume containing a visual table
# --------------------------------------------------

def generate_t09():
    pdf, path = new_pdf(
        "single-column",
        "T09_table_layout.pdf",
    )

    y = draw_header(pdf)

    y = draw_lines(
        pdf,
        BODY[:4],
        MARGIN,
        y,
    )

    y -= 10

    table = [
        ("Skill", "Proficiency"),
        ("Python", "Advanced"),
        ("SQL", "Advanced"),
        ("Power BI", "Intermediate"),
        ("Microsoft Excel", "Advanced"),
    ]

    table_width = WIDTH - 2 * MARGIN
    row_height = 24

    pdf.setLineWidth(0.5)

    for index, row in enumerate(table):
        bottom = y - row_height

        pdf.rect(
            MARGIN,
            bottom,
            table_width,
            row_height,
        )

        pdf.line(
            MARGIN + table_width / 2,
            bottom,
            MARGIN + table_width / 2,
            y,
        )

        draw_line(
            pdf,
            row[0],
            MARGIN + 8,
            bottom + 8,
            bold=index == 0,
        )

        draw_line(
            pdf,
            row[1],
            MARGIN + table_width / 2 + 8,
            bottom + 8,
            bold=index == 0,
        )

        y = bottom

    y -= 25

    draw_lines(
        pdf,
        BODY[7:],
        MARGIN,
        y,
    )

    finish_pdf(pdf, path)


# --------------------------------------------------
# T10 - Incorrect contact information placement
# --------------------------------------------------

def generate_t10():
    pdf, path = new_pdf(
        "single-column",
        "T10_wrong_contact.pdf",
    )

    y = draw_header(
        pdf,
        separate_contact=True,
    )

    draw_lines(pdf, BODY, MARGIN, y)

    finish_pdf(pdf, path)


# --------------------------------------------------
# T11 - Different layouts across two pages
# --------------------------------------------------

def generate_t11():
    pdf, path = new_pdf(
        "mixed-layout",
        "T11_mixed_pages.pdf",
    )

    y = draw_header(pdf)

    draw_lines(pdf, BODY, MARGIN, y)

    pdf.showPage()

    y = HEIGHT - MARGIN

    draw_lines(
        pdf,
        LEFT_COLUMN,
        MARGIN,
        y,
        size=9,
    )

    draw_lines(
        pdf,
        RIGHT_COLUMN,
        WIDTH / 2 + 15,
        y,
        size=9,
    )

    finish_pdf(pdf, path)


# --------------------------------------------------
# T12 - Overlapping text
# --------------------------------------------------

def generate_t12():
    pdf, path = new_pdf(
        "invalid",
        "T12_overlapping_text.pdf",
    )

    y = draw_header(pdf)

    draw_lines(pdf, BODY, MARGIN, y)

    overlap_y = y - 3 * LINE_HEIGHT

    draw_line(
        pdf,
        "OVERLAPPING TEST CONTENT",
        MARGIN,
        overlap_y,
    )

    draw_line(
        pdf,
        "SECOND OVERLAPPING TEXT",
        MARGIN + 4,
        overlap_y,
    )

    finish_pdf(pdf, path)


# --------------------------------------------------
# T13 - Image-only PDF
# --------------------------------------------------

def generate_t13():
    pdf, path = new_pdf(
        "invalid",
        "T13_image_only.pdf",
    )

    image = Image.new(
        "RGB",
        (1240, 1754),
        "white",
    )

    draw = ImageDraw.Draw(image)

    lines = [
        NAME,
        JOB_TITLE,
        LOCATION,
        CONTACT,
    ] + BODY

    y = 80

    for text in lines:
        draw.text(
            (80, y),
            text,
            fill="black",
        )

        y += 45

    buffer = BytesIO()

    image.save(buffer, format="PNG")
    buffer.seek(0)

    pdf.drawImage(
        ImageReader(buffer),
        0,
        0,
        width=WIDTH,
        height=HEIGHT,
    )

    finish_pdf(pdf, path)


# --------------------------------------------------
# DOCX helper functions
# --------------------------------------------------

def add_docx_lines(document, lines):
    for text in lines:
        paragraph = document.add_paragraph()
        run = paragraph.add_run(text)

        if text in HEADINGS:
            run.bold = True


def finish_docx(document, path):
    document.core_properties.author = (
        "Posting Global Synthetic Test Fixtures"
    )

    document.save(str(path))

    print(f"Created: {path.relative_to(ROOT)}")


# --------------------------------------------------
# T14 - Standard DOCX resume
# --------------------------------------------------

def generate_t14():
    path = (
        FIXTURES
        / "docx"
        / "T14_standard.docx"
    )

    document = Document()

    document.add_heading(NAME, level=0)

    document.add_paragraph(JOB_TITLE)
    document.add_paragraph(LOCATION)
    document.add_paragraph(CONTACT)

    add_docx_lines(document, BODY)

    finish_docx(document, path)


# --------------------------------------------------
# T15 - Two-column DOCX resume
# --------------------------------------------------

def generate_t15():
    path = (
        FIXTURES
        / "docx"
        / "T15_two_columns.docx"
    )

    document = Document()

    section = document.sections[0]

    columns = section._sectPr.find(
        qn("w:cols")
    )

    if columns is None:
        columns = OxmlElement("w:cols")
        section._sectPr.append(columns)

    columns.set(qn("w:num"), "2")
    columns.set(qn("w:space"), "720")

    add_docx_lines(
        document,
        [
            NAME,
            JOB_TITLE,
            LOCATION,
            PHONE,
            EMAIL,
        ] + LEFT_COLUMN,
    )

    paragraph = document.add_paragraph()
    paragraph.add_run().add_break(WD_BREAK.COLUMN)

    add_docx_lines(document, RIGHT_COLUMN)

    finish_docx(document, path)


# --------------------------------------------------
# Main execution
# --------------------------------------------------

def main():
    generators = [
        generate_t01,
        generate_t02,
        generate_t03,
        generate_t04,
        generate_t05,
        generate_t06,
        generate_t07,
        generate_t08,
        generate_t09,
        generate_t10,
        generate_t11,
        generate_t12,
        generate_t13,
        generate_t14,
        generate_t15,
    ]

    print("=" * 60)
    print("POSTING GLOBAL - RESUME PARSER TEST FIXTURES")
    print("=" * 60)

    for generator in generators:
        generator()

    print("=" * 60)
    print("Successfully generated 15 resume test fixtures.")
    print("=" * 60)


if __name__ == "__main__":
    main()
