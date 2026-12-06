import csv
from datetime import datetime
import hashlib
import json
import re
import unicodedata

from collections import defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent

ESCO = ROOT / "data" / "raw" / "esco"
ONET = ROOT / "data" / "raw" / "onet" / "db_31_0_csv"
OUTPUT = ROOT / "data" / "processed" / "knowledge"

ESCO_SOURCE = "esco-1.2.1"
ONET_SOURCE = "onet-31.0"

TABLES = [
    "sources",
    "occupations",
    "occupation_aliases",
    "skills",
    "skill_aliases",
    "groups",
    "occupation_skills",
    "tasks",
    "ratings",
    "hierarchy",
]

records = {table: {} for table in TABLES}
statistics = defaultdict(int)
input_hashes = {}


def clean(value):
    return str(value or "").strip()


def normalize(value):
    value = unicodedata.normalize("NFKC", clean(value))
    value = value.casefold()
    value = value.replace("\u2019", "'")
    value = value.replace("\u2013", "-")
    value = value.replace("\u2014", "-")
    return re.sub(r"\s+", " ", value).strip()


def stable_id(source, kind, external_id):
    digest = hashlib.sha256(
        clean(external_id).encode("utf-8")
    ).hexdigest()

    return f"{source}:{kind}:{digest}"


def nullable(value):
    return clean(value) or None


def number(value):
    value = clean(value)

    if not value or value.lower() in {
        "n/a", "na", "null", "none"
    }:
        return None

    result = float(value)

    if result != result or abs(result) == float("inf"):
        raise ValueError("Non-finite numeric value")

    return result


def integer(value):
    result = number(value)

    if result is None:
        return None

    if not result.is_integer():
        raise ValueError(f"Expected integer: {value}")

    return int(result)


def yes(value):
    return normalize(value) in {
        "y", "yes", "true", "1"
    }


def aliases(value):
    return [
        clean(item)
        for item in clean(value).splitlines()
        if clean(item)
    ]


def parse_esco_datetime(value):
    value = clean(value)

    match = re.fullmatch(
        r"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})"
        r"(?:\.(\d{1,6}))?"
        r"(Z|[+-]\d{2}:\d{2})",
        value
    )

    if not match:
        raise ValueError(
            f"Unsupported ESCO timestamp: {value}"
        )

    base, fraction, timezone = match.groups()

    fraction = (fraction or "").ljust(6, "0")

    if timezone == "Z":
        timezone = "+00:00"

    normalized = (
        f"{base}.{fraction}{timezone}"
    )

    return datetime.fromisoformat(normalized)


def deduplicate_esco_rows(rows, filename):
    unique = {}

    for row in rows:
        identifier = clean(row.get("conceptUri"))

        if not identifier:
            raise ValueError(
                f"{filename}: missing concept URI"
            )

        previous = unique.get(identifier)

        if previous is None:
            unique[identifier] = row
            continue

        different_fields = {
            field
            for field in set(previous) | set(row)
            if previous.get(field) != row.get(field)
        }

        unexpected_fields = (
            different_fields - {"modifiedDate"}
        )

        if unexpected_fields:
            raise ValueError(
                f"{filename}: conflicting identifier "
                f"{identifier}; fields: "
                f"{sorted(unexpected_fields)}"
            )

        statistics[
            f"{filename}_duplicate_rows_resolved"
        ] += 1

        if "modifiedDate" in different_fields:
            previous_date = parse_esco_datetime(
                previous["modifiedDate"]
            )

            current_date = parse_esco_datetime(
                row["modifiedDate"]
            )

            if current_date > previous_date:
                unique[identifier] = row

    result = list(unique.values())

    print(
        f"PASS - {filename}: "
        f"{len(result):,} unique concepts; "
        f"{len(rows) - len(result):,} duplicates resolved"
    )

    return result


def read_csv(folder, filename, required):
    path = folder / filename

    if not path.is_file():
        raise FileNotFoundError(path)

    input_hashes[f"{folder.name}/{filename}"] = (
        hashlib.sha256(path.read_bytes()).hexdigest()
    )

    with path.open(
        encoding="utf-8-sig",
        newline=""
    ) as handle:
        reader = csv.DictReader(handle)

        missing = set(required) - set(
            reader.fieldnames or []
        )

        if missing:
            raise ValueError(
                f"{filename}: missing columns {missing}"
            )

        rows = list(reader)

    print(f"READ - {filename}: {len(rows):,}")

    if folder == ESCO and filename in {
        "occupations_en.csv",
        "skills_en.csv",
        "ISCOGroups_en.csv",
        "skillGroups_en.csv",
    }:
        rows = deduplicate_esco_rows(
            rows, filename
        )

    return rows


def add(table, key, row):
    existing = records[table].get(key)

    if existing is not None:
        if existing != row:
            statistics[f"{table}_duplicate_keys"] += 1

        return

    records[table][key] = row


def add_occupation(
    source, external_id, title,
    description=None, classification=None,
    isco=None, status="active", metadata=None
):
    external_id = clean(external_id)
    title = clean(title)

    if not external_id or not normalize(title):
        raise ValueError("Invalid occupation")

    occupation_id = stable_id(
        source, "occupation", external_id
    )

    add("occupations", occupation_id, {
        "id": occupation_id,
        "source_id": source,
        "external_id": external_id,
        "title": title,
        "normalized_title": normalize(title),
        "description": nullable(description),
        "classification_code": nullable(classification),
        "isco_group": nullable(isco),
        "status": clean(status) or "active",
        "metadata": metadata or {},
    })

    add_occupation_alias(
        occupation_id, title, "preferred"
    )

    return occupation_id


def add_occupation_alias(
    occupation_id, label, alias_type
):
    label = clean(label)
    normalized = normalize(label)

    if not normalized:
        return

    key = (
        occupation_id,
        normalized,
        alias_type
    )

    add("occupation_aliases", key, {
        "occupation_id": occupation_id,
        "alias": label,
        "normalized_alias": normalized,
        "alias_type": alias_type,
        "metadata": {},
    })


def add_skill(
    source, external_id, label,
    skill_type, reuse_level=None,
    description=None, status="active",
    metadata=None
):
    external_id = clean(external_id)
    label = clean(label)

    if not external_id or not normalize(label):
        raise ValueError("Invalid skill")

    skill_id = stable_id(
        source, "skill", external_id
    )

    add("skills", skill_id, {
        "id": skill_id,
        "source_id": source,
        "external_id": external_id,
        "label": label,
        "normalized_label": normalize(label),
        "skill_type": clean(skill_type),
        "reuse_level": nullable(reuse_level),
        "description": nullable(description),
        "status": clean(status) or "active",
        "metadata": metadata or {},
    })

    add_skill_alias(skill_id, label, "preferred")

    return skill_id


def add_skill_alias(skill_id, label, alias_type):
    label = clean(label)
    normalized = normalize(label)

    if not normalized:
        return

    key = (skill_id, normalized, alias_type)

    add("skill_aliases", key, {
        "skill_id": skill_id,
        "alias": label,
        "normalized_alias": normalized,
        "alias_type": alias_type,
        "metadata": {},
    })


def add_relation(
    occupation_id, skill_id,
    source, relation_type, metadata=None
):
    if occupation_id not in records["occupations"]:
        raise ValueError("Unknown occupation reference")

    if skill_id not in records["skills"]:
        raise ValueError("Unknown skill reference")

    key = (
        occupation_id,
        skill_id,
        source,
        relation_type
    )

    add("occupation_skills", key, {
        "occupation_id": occupation_id,
        "skill_id": skill_id,
        "source_id": source,
        "relation_type": relation_type,
        "metadata": metadata or {},
    })


def add_group(
    source, external_id, label,
    group_type, code=None, description=None
):
    group_id = stable_id(
        source, "group", external_id
    )

    add("groups", group_id, {
        "id": group_id,
        "source_id": source,
        "external_id": clean(external_id),
        "group_type": group_type,
        "label": clean(label),
        "code": nullable(code),
        "description": nullable(description),
        "metadata": {},
    })

    return group_id


def prepare_esco():
    print("\nPREPARING ESCO\n")

    occupations = {}
    skills = {}
    entities = {}

    for row in read_csv(
        ESCO, "occupations_en.csv",
        ["conceptUri", "preferredLabel",
         "altLabels", "iscoGroup"]
    ):
        uri = clean(row["conceptUri"])

        occupation_id = add_occupation(
            ESCO_SOURCE,
            uri,
            row["preferredLabel"],
            row.get("description"),
            row.get("code"),
            row.get("iscoGroup"),
            row.get("status"),
            {
                "definition": clean(row.get("definition")),
                "naceCode": clean(row.get("naceCode")),
                "modifiedDate": clean(
                    row.get("modifiedDate")
                ),
            }
        )

        occupations[uri] = occupation_id
        entities[uri] = (
            occupation_id, "occupation"
        )

        for label in aliases(row.get("altLabels")):
            add_occupation_alias(
                occupation_id, label, "alternative"
            )

        for label in aliases(row.get("hiddenLabels")):
            add_occupation_alias(
                occupation_id, label, "hidden"
            )

    for row in read_csv(
        ESCO, "skills_en.csv",
        ["conceptUri", "preferredLabel", "skillType"]
    ):
        uri = clean(row["conceptUri"])

        skill_id = add_skill(
            ESCO_SOURCE,
            uri,
            row["preferredLabel"],
            row["skillType"],
            row.get("reuseLevel"),
            row.get("description"),
            row.get("status"),
            {
                "definition": clean(row.get("definition")),
                "modifiedDate": clean(
                    row.get("modifiedDate")
                ),
            }
        )

        skills[uri] = skill_id
        entities[uri] = (skill_id, "skill")

        for label in aliases(row.get("altLabels")):
            add_skill_alias(
                skill_id, label, "alternative"
            )

        for label in aliases(row.get("hiddenLabels")):
            add_skill_alias(
                skill_id, label, "hidden"
            )

    for filename, group_type in [
        ("ISCOGroups_en.csv", "occupation"),
        ("skillGroups_en.csv", "skill"),
    ]:
        for row in read_csv(
            ESCO, filename,
            ["conceptUri", "preferredLabel"]
        ):
            uri = clean(row["conceptUri"])

            group_id = add_group(
                ESCO_SOURCE,
                uri,
                row["preferredLabel"],
                group_type,
                row.get("code"),
                row.get("description")
            )

            entities[uri] = (group_id, "group")

    for row in read_csv(
        ESCO, "occupationSkillRelations_en.csv",
        ["occupationUri", "skillUri", "relationType"]
    ):
        occupation_id = occupations.get(
            clean(row["occupationUri"])
        )

        skill_id = skills.get(
            clean(row["skillUri"])
        )

        relation_type = clean(row["relationType"])

        if not occupation_id or not skill_id:
            raise ValueError(
                "Unresolved ESCO occupation-skill relation"
            )

        if relation_type not in {
            "essential", "optional"
        }:
            raise ValueError(
                f"Unexpected relation: {relation_type}"
            )

        add_relation(
            occupation_id,
            skill_id,
            ESCO_SOURCE,
            relation_type
        )

    for filename in [
        "broaderRelationsOccPillar_en.csv",
        "broaderRelationsSkillPillar_en.csv",
    ]:
        for row in read_csv(
            ESCO, filename,
            ["conceptUri", "broaderUri"]
        ):
            child = entities.get(
                clean(row["conceptUri"])
            )

            parent = entities.get(
                clean(row["broaderUri"])
            )

            if not child or not parent:
                statistics[
                    "unresolved_esco_hierarchy"
                ] += 1
                continue

            if child == parent:
                statistics[
                    "esco_self_relationships"
                ] += 1
                continue

            key = (
                ESCO_SOURCE,
                child[0], child[1],
                parent[0], parent[1],
                "broader"
            )

            add("hierarchy", key, {
                "source_id": ESCO_SOURCE,
                "child_id": child[0],
                "child_type": child[1],
                "parent_id": parent[0],
                "parent_type": parent[1],
                "relation_type": "broader",
                "metadata": {},
            })

    print(
        f"PASS - ESCO occupations: "
        f"{len(occupations):,}"
    )

    print(
        f"PASS - ESCO skills: "
        f"{len(skills):,}"
    )


def prepare_onet():
    print("\nPREPARING O*NET\n")

    occupations = {}

    for row in read_csv(
        ONET, "occupation_data.csv",
        ["O*NET-SOC Code", "Title", "Description"]
    ):
        code = clean(row["O*NET-SOC Code"])

        occupations[code] = add_occupation(
            ONET_SOURCE,
            code,
            row["Title"],
            row["Description"],
            classification=code
        )

    for filename, field, alias_type in [
        ("job_titles.csv", "Job Title", "alternative"),
        (
            "sample_of_reported_titles.csv",
            "Reported Job Title",
            "reported"
        ),
    ]:
        for row in read_csv(
            ONET, filename,
            ["O*NET-SOC Code", field]
        ):
            occupation_id = occupations.get(
                clean(row["O*NET-SOC Code"])
            )

            if not occupation_id:
                raise ValueError(
                    f"Unknown occupation in {filename}"
                )

            add_occupation_alias(
                occupation_id,
                row[field],
                alias_type
            )

            if filename == "job_titles.csv":
                add_occupation_alias(
                    occupation_id,
                    row.get("Short Title"),
                    "short"
                )

    for row in read_csv(
        ONET, "software_skills.csv",
        ["O*NET-SOC Code", "Workplace Example",
         "Element ID", "Element Name"]
    ):
        occupation_id = occupations.get(
            clean(row["O*NET-SOC Code"])
        )

        if not occupation_id:
            raise ValueError(
                "Unknown software skill occupation"
            )

        label = clean(row["Workplace Example"])

        if not label:
            statistics["empty_software_labels"] += 1
            continue

        element_id = clean(row["Element ID"])

        external_id = (
            f"software:{element_id}:{normalize(label)}"
        )

        skill_id = add_skill(
            ONET_SOURCE,
            external_id,
            label,
            "software",
            metadata={
                "elementId": element_id,
                "category": clean(row["Element Name"]),
            }
        )

        add_relation(
            occupation_id,
            skill_id,
            ONET_SOURCE,
            "software",
            {
                "hotTechnology": yes(
                    row.get("Hot Technology")
                ),
                "inDemand": yes(row.get("In Demand")),
            }
        )

    scales = {}

    for row in read_csv(
        ONET, "scales_reference.csv",
        ["Scale ID", "Minimum", "Maximum"]
    ):
        scales[clean(row["Scale ID"])] = (
            number(row["Minimum"]),
            number(row["Maximum"])
        )

    domains = [
        ("essential_skills.csv", "essential_skills"),
        (
            "transferable_skills.csv",
            "transferable_skills"
        ),
        ("knowledge.csv", "knowledge"),
        ("work_activities.csv", "work_activities"),
        ("education.csv", "education"),
        (
            "training_and_experience.csv",
            "training_and_experience"
        ),
    ]

    for filename, domain in domains:
        for row in read_csv(
            ONET, filename,
            [
                "O*NET-SOC Code",
                "Element ID",
                "Element Name",
                "Scale ID",
                "Scale Name",
                "Data Value",
            ]
        ):
            occupation_id = occupations.get(
                clean(row["O*NET-SOC Code"])
            )

            if not occupation_id:
                raise ValueError(
                    f"Unknown occupation in {filename}"
                )

            element_id = clean(row["Element ID"])
            element_name = clean(row["Element Name"])
            scale_id = clean(row["Scale ID"])
            category = clean(row.get("Category"))

            if scale_id not in scales:
                raise ValueError(
                    f"Unknown O*NET scale: {scale_id}"
                )

            scale_min, scale_max = scales[scale_id]

            suppressed = yes(
                row.get("Recommend Suppress")
            )

            not_relevant = yes(
                row.get("Not Relevant")
            )

            skill_id = None

            if domain in {
                "essential_skills",
                "transferable_skills",
                "knowledge",
            }:
                skill_id = add_skill(
                    ONET_SOURCE,
                    f"{domain}:{element_id}",
                    element_name,
                    domain
                )

                # Ratings are retained separately.
                # Only relevant, unsuppressed importance
                # observations create competency links.
                if (
                    not suppressed
                    and not not_relevant
                    and scale_id == "IM"
                    and number(row["Data Value"])
                    is not None
                ):
                    relation_type = (
                        "knowledge"
                        if domain == "knowledge"
                        else "competency"
                    )

                    add_relation(
                        occupation_id,
                        skill_id,
                        ONET_SOURCE,
                        relation_type
                    )

            rating_id = stable_id(
                ONET_SOURCE,
                "rating",
                json.dumps([
                    occupation_id,
                    domain,
                    element_id,
                    scale_id,
                    category,
                ])
            )

            add("ratings", rating_id, {
                "id": rating_id,
                "occupation_id": occupation_id,
                "source_id": ONET_SOURCE,
                "skill_id": skill_id,
                "domain": domain,
                "element_id": element_id,
                "element_name": element_name,
                "scale_id": scale_id,
                "scale_name": clean(row["Scale Name"]),
                "category": category,
                "data_value": number(row["Data Value"]),
                "scale_min": scale_min,
                "scale_max": scale_max,
                "sample_size": integer(row.get("N")),
                "suppressed": suppressed,
                "not_relevant": not_relevant,
                "metadata": {
                    "date": clean(row.get("Date")),
                    "domainSource": clean(
                        row.get("Domain Source")
                    ),
                },
            })

    for row in read_csv(
        ONET, "task_statements.csv",
        ["O*NET-SOC Code", "Task ID", "Task"]
    ):
        occupation_id = occupations.get(
            clean(row["O*NET-SOC Code"])
        )

        if not occupation_id:
            raise ValueError("Unknown task occupation")

        external_id = clean(row["Task ID"])

        task_id = stable_id(
            ONET_SOURCE,
            "task",
            f"{occupation_id}:{external_id}"
        )

        task_text = clean(row["Task"])

        if not task_text:
            raise ValueError("Empty occupational task")

        add("tasks", task_id, {
            "id": task_id,
            "occupation_id": occupation_id,
            "source_id": ONET_SOURCE,
            "external_id": external_id,
            "task_text": task_text,
            "task_type": nullable(row.get("Task Type")),
            "metadata": {
                "date": clean(row.get("Date")),
                "domainSource": clean(
                    row.get("Domain Source")
                ),
            },
        })

    for row in read_csv(
        ONET, "job_zones.csv",
        ["O*NET-SOC Code", "Job Zone"]
    ):
        occupation_id = occupations.get(
            clean(row["O*NET-SOC Code"])
        )

        if not occupation_id:
            raise ValueError("Unknown job zone occupation")

        records["occupations"][
            occupation_id
        ]["metadata"]["jobZone"] = clean(
            row["Job Zone"]
        )

    print(
        f"PASS - O*NET occupations: "
        f"{len(occupations):,}"
    )


def prepare_sources():
    for source in [
        {
            "id": ESCO_SOURCE,
            "source_name": "ESCO",
            "source_version": "1.2.1",
            "source_url": (
                "https://esco.ec.europa.eu/"
            ),
            "license_name": (
                "European Commission reuse conditions"
            ),
            "license_url": (
                "https://esco.ec.europa.eu/"
                "en/use-esco/download"
            ),
            "attribution": (
                "This service uses the ESCO "
                "classification of the European Commission."
            ),
            "geographic_scope": "EU",
            "checksum": None,
            "metadata": {
                "adapted": True,
                "language": "en",
                "versionVerification": "user-selected",
            },
        },
        {
            "id": ONET_SOURCE,
            "source_name": "O*NET",
            "source_version": "31.0",
            "source_url": (
                "https://www.onetcenter.org/database.html"
            ),
            "license_name": "CC BY 4.0",
            "license_url": (
                "https://creativecommons.org/licenses/by/4.0/"
            ),
            "attribution": (
                "Adapted from the O*NET 31.0 Database, "
                "U.S. Department of Labor, "
                "Employment and Training Administration."
            ),
            "geographic_scope": "US",
            "checksum": None,
            "metadata": {
                "adapted": True,
                "language": "en",
            },
        },
    ]:
        add("sources", source["id"], source)


def validate():
    print("\nVALIDATING PREPARED DATA\n")

    expected = {
        ESCO_SOURCE: 3039,
        ONET_SOURCE: 1016,
    }

    for source, count in expected.items():
        actual = sum(
            row["source_id"] == source
            for row in records["occupations"].values()
        )

        if actual != count:
            raise ValueError(
                f"{source}: expected {count}, got {actual}"
            )

    esco_skills = sum(
        row["source_id"] == ESCO_SOURCE
        for row in records["skills"].values()
    )

    if esco_skills != 13939:
        raise ValueError(
            f"Unexpected ESCO skill count: {esco_skills}"
        )

    for relation_type, expected_count in [
        ("essential", 67600),
        ("optional", 58451),
    ]:
        actual = sum(
            row["source_id"] == ESCO_SOURCE
            and row["relation_type"] == relation_type
            for row in records[
                "occupation_skills"
            ].values()
        )

        if actual != expected_count:
            raise ValueError(
                f"{relation_type}: expected "
                f"{expected_count}, got {actual}"
            )

    for row in records["occupation_aliases"].values():
        if row["occupation_id"] not in records[
            "occupations"
        ]:
            raise ValueError("Orphan occupation alias")

    for row in records["skill_aliases"].values():
        if row["skill_id"] not in records["skills"]:
            raise ValueError("Orphan skill alias")

    for row in records["ratings"].values():
        if row["occupation_id"] not in records[
            "occupations"
        ]:
            raise ValueError("Orphan rating")

        if (
            row["skill_id"] is not None
            and row["skill_id"] not in records["skills"]
        ):
            raise ValueError("Orphan rating skill")

    expected_tables = {
        "sources": 2,
        "occupations": 4055,
        "occupation_aliases": 101282,
        "skills": 22915,
        "skill_aliases": 110430,
        "groups": 1259,
        "occupation_skills": 219686,
        "tasks": 18838,
        "ratings": 236769,
        "hierarchy": 24467,
    }

    for table, expected_count in expected_tables.items():
        actual_count = len(records[table])

        if actual_count != expected_count:
            raise ValueError(
                f"{table}: expected {expected_count}, "
                f"got {actual_count}"
            )

        print(
            f"PASS - {table}: "
            f"{actual_count:,} verified records"
        )

    if statistics.get("unresolved_esco_hierarchy", 0):
        raise ValueError(
            "Unresolved ESCO hierarchy references"
        )

    if statistics.get("esco_self_relationships", 0):
        raise ValueError(
            "Invalid ESCO self relationships"
        )

    for table in [
        "occupations",
        "skills",
        "groups",
        "occupation_skills",
        "tasks",
        "ratings",
        "hierarchy",
    ]:
        if statistics.get(f"{table}_duplicate_keys", 0):
            raise ValueError(
                f"Unexpected conflicting records: {table}"
            )

    print("PASS - All prepared table counts")
    print("PASS - Hierarchy diagnostics")
    print("PASS - Expected occupation counts")
    print("PASS - Expected ESCO skill count")
    print("PASS - ESCO relationship counts")
    print("PASS - Alias reference integrity")
    print("PASS - Rating reference integrity")


def export():
    OUTPUT.mkdir(parents=True, exist_ok=True)

    manifest = {
        "schemaVersion": 1,
        "sources": [ESCO_SOURCE, ONET_SOURCE],
        "inputHashes": input_hashes,
        "tables": {},
        "diagnostics": dict(statistics),
    }

    print("\nEXPORTING KNOWLEDGE DATA\n")

    for table in TABLES:
        filename = f"{table}.jsonl"
        destination = OUTPUT / filename

        with destination.open(
            "w", encoding="utf-8", newline="\n"
        ) as handle:
            for row in records[table].values():
                handle.write(
                    json.dumps(
                        row,
                        ensure_ascii=False,
                        allow_nan=False,
                        separators=(",", ":")
                    ) + "\n"
                )

        count = len(records[table])

        manifest["tables"][table] = {
            "file": filename,
            "records": count,
            "sha256": hashlib.sha256(
                destination.read_bytes()
            ).hexdigest(),
        }

        print(f"PASS - {table}: {count:,}")

    manifest_path = OUTPUT / "manifest.json"

    manifest_path.write_text(
        json.dumps(
            manifest,
            ensure_ascii=False,
            indent=2
        ),
        encoding="utf-8"
    )

    print("\nDIAGNOSTICS")

    if statistics:
        for key, value in sorted(statistics.items()):
            print(f"{key}: {value:,}")
    else:
        print("No duplicate or skipped records reported.")

    total = sum(
        len(records[table])
        for table in TABLES
    )

    print("\n========================================")
    print("KNOWLEDGE PREPARATION SUMMARY")
    print(f"Tables prepared: {len(TABLES)}")
    print(f"Total records: {total:,}")
    print(f"Output: {OUTPUT}")
    print("Status: SUCCESS")
    print("========================================")


def main():
    print(
        "\nPOSTING GLOBAL - "
        "OCCUPATIONAL KNOWLEDGE PREPARATION\n"
    )

    prepare_sources()
    prepare_esco()
    prepare_onet()
    validate()
    export()


if __name__ == "__main__":
    main()
