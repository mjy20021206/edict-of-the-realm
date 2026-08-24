from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any
from zipfile import ZipFile
from xml.etree import ElementTree as ET

SOURCE = Path(r"E:\ST_project\san14pk-helper-master\三国志14PK全资料V2.xlsx")
OUTPUT = Path("src/content/generated/san14Reference.generated.json")
OFFICER_OUTPUT = Path("src/content/generated/san14Officers.generated.json")
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def column_index(cell_ref: str) -> int:
    letters = "".join(char for char in cell_ref if char.isalpha())
    value = 0
    for char in letters:
        value = value * 26 + ord(char.upper()) - 64
    return value - 1


def scalar(value: str) -> Any:
    if value == "":
        return None
    try:
        if "." in value:
            return float(value)
        return int(value)
    except ValueError:
        return value


def read_workbook() -> tuple[dict[str, list[list[Any]]], dict[str, dict[str, Any]]]:
    with ZipFile(SOURCE) as archive:
        shared_root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
        shared = ["".join(item.itertext()) for item in shared_root.findall(".//m:si", NS)]
        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        relationships = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        targets = {item.attrib["Id"]: item.attrib["Target"] for item in relationships}
        sheets: dict[str, list[list[Any]]] = {}
        metadata: dict[str, dict[str, Any]] = {}
        for sheet in workbook.find("m:sheets", NS):
            name = sheet.attrib["name"]
            target = targets[sheet.attrib[f"{{{REL_NS}}}id"]]
            root = ET.fromstring(archive.read("xl/" + target))
            rows: list[list[Any]] = []
            for row in root.findall(".//m:sheetData/m:row", NS):
                values: list[Any] = []
                for cell in row.findall("m:c", NS):
                    while len(values) <= column_index(cell.attrib.get("r", "A1")):
                        values.append(None)
                    value = cell.find("m:v", NS)
                    text = "" if value is None else value.text or ""
                    if cell.attrib.get("t") == "s" and text:
                        text = shared[int(text)]
                    values[column_index(cell.attrib.get("r", "A1"))] = scalar(text)
                rows.append(values)
            sheets[name] = rows
            populated = sum(any(value not in (None, "") for value in row) for row in rows)
            metadata[name] = {"rows": len(rows), "populatedRows": populated, "status": "available" if populated else "unavailable"}
        return sheets, metadata


def records(rows: list[list[Any]], headers: list[str] | None = None) -> list[dict[str, Any]]:
    if not rows:
        return []
    names = headers or [str(value or f"column{index + 1}") for index, value in enumerate(rows[0])]
    output: list[dict[str, Any]] = []
    for row in rows[1:]:
        item = {name: row[index] if index < len(row) else None for index, name in enumerate(names)}
        if any(value not in (None, "") for value in item.values()):
            output.append(item)
    return output


def at(row: list[Any], index: int) -> Any:
    return row[index] if index < len(row) else None


def unique_text(values: list[Any]) -> list[str]:
    result: list[str] = []
    for value in values:
        if value in (None, ""):
            continue
        text = str(value).strip()
        if text and text not in result:
            result.append(text)
    return result


def split_names(value: Any) -> list[str]:
    if not isinstance(value, str):
        return []
    return unique_text(value.replace("、", "\n").splitlines())


def parse_scenario_state(value: Any) -> dict[str, Any]:
    if value in (None, "", "x"):
        return {"status": "absent"}
    text = str(value).strip()
    if "(" not in text or not text.endswith(")"):
        return {"status": "present", "raw": text}
    location, marker = text[:-1].rsplit("(", 1)
    status = {"-": "not-debuted", "未": "undiscovered", "野": "free"}.get(marker, "serving")
    result: dict[str, Any] = {"status": status, "location": location}
    if status == "serving":
        result["force"] = marker
    return result


def generate() -> None:
    sheets, sheet_meta = read_workbook()

    formations = [
        {
            "name": at(row, 0), "description": at(row, 1), "type": at(row, 2), "cost": at(row, 3),
            "ranged": at(row, 4), "width3": at(row, 5), "width5": at(row, 6), "mobility": at(row, 7),
            "armyAttack": at(row, 8), "defense": at(row, 9), "siege": at(row, 10), "breach": at(row, 11),
        }
        for row in sheets["阵型说明"][1:]
        if row and row[0]
    ]
    terrain = [
        {"name": at(row, 0), "fire": at(row, 1), "march": at(row, 2), "notes": at(row, 3), "mobilityCost": at(row, 4)}
        for row in sheets["地形"][1:]
        if row and row[0]
    ]
    facilities = [
        {"name": at(row, 0), "category": at(row, 1), "days": at(row, 2), "cost": at(row, 3), "durability": at(row, 4), "range": at(row, 5), "effect1": at(row, 6), "effect2": at(row, 7), "effectRange": at(row, 8), "unlock": at(row, 9), "notes": at(row, 10)}
        for row in sheets["设施"][1:]
        if row and row[0]
    ]
    traits = [
        {"name": at(row, 0), "color": at(row, 1), "effect": at(row, 2), "notes": at(row, 3)}
        for row in sheets["个性说明"][1:]
        if row and row[0]
    ]
    tactics = [
        {"name": at(row, 0), "system": at(row, 1), "attribute": at(row, 2), "point": at(row, 3), "damageFactor": at(row, 4), "radius": at(row, 5), "effect": at(row, 6), "cooldown": at(row, 7), "notes": at(row, 8)}
        for row in sheets["战法说明"][1:]
        if row and row[0]
    ]
    policies = [
        {"category": at(row, 0), "name": at(row, 1), "description": at(row, 2), "upgradeType": at(row, 3), "levels": row[4:14], "notes": at(row, 14)}
        for row in sheets["政策说明"][1:]
        if row and row[1]
    ]
    trade = [
        {"country": at(row, 0), "reward": at(row, 1), "effect": at(row, 2), "notes": at(row, 3)}
        for row in sheets["交易"][1:]
        if row and row[0]
    ]
    items = [
        {"name": at(row, 0), "category": at(row, 1), "effect": at(row, 2), "value": at(row, 3), "notes": at(row, 4)}
        for row in sheets["名品"][1:]
        if row and row[0]
    ]

    doctrine_types = []
    for row in sheets["主义"][2:13]:
        if row and row[0]:
            doctrine_types.append({"name": at(row, 0), "specialty": at(row, 1), "slots": row[2:7]})
    doctrine_levels = [
        {"level": row[8], "totalCost": row[9], "officeCount": row[10], "requiredPoints": row[11]}
        for row in sheets["主义"][3:13]
        if len(row) > 8 and row[8] is not None
    ]

    payload = {
        "manifest": {
            "source": SOURCE.name,
            "sourcePath": str(SOURCE),
            "sourceSha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
            "sourceBytes": SOURCE.stat().st_size,
            "generatedBy": "generateSan14Reference.py",
            "contractVersion": 1,
            "sheets": sheet_meta,
        },
        "formations": formations,
        "terrain": terrain,
        "facilities": facilities,
        "traits": traits,
        "tactics": tactics,
        "policies": policies,
        "doctrines": {"types": doctrine_types, "levels": doctrine_levels, "experienceNotes": [row[1] for row in sheets["主义"][15:] if len(row) > 1 and row[1]]},
        "trade": trade,
        "items": items,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    officer_rows = sheets["全武将"]
    scenario_headers = [str(value) for value in officer_rows[0][22:58]]
    grouped: dict[str, list[tuple[int, list[Any]]]] = {}
    for source_row, row in enumerate(officer_rows[1:], start=2):
        name = at(row, 0)
        if isinstance(name, str) and name.strip():
            grouped.setdefault(name.strip(), []).append((source_row, row))

    relation_by_name: dict[str, list[Any]] = {}
    for row in sheets["连携"][1:]:
        name = at(row, 0)
        if isinstance(name, str) and name.strip():
            relation_by_name[name.strip()] = row

    officers: list[dict[str, Any]] = []
    relations: list[dict[str, Any]] = []
    for name, variants in grouped.items():
        first = variants[0][1]
        stable_id = "san14.officer." + hashlib.sha1(name.encode("utf-8")).hexdigest()[:12]
        scenario_values: dict[str, dict[str, Any]] = {}
        for scenario_index, scenario_name in enumerate(scenario_headers, start=22):
            source = next((at(row, scenario_index) for _, row in variants if at(row, scenario_index) not in (None, "")), None)
            scenario_values[scenario_name] = parse_scenario_state(source)
        officers.append({
            "id": stable_id,
            "name": name,
            "gender": at(first, 1),
            "birthYear": at(first, 2),
            "debutYear": at(first, 3),
            "deathYear": at(first, 4),
            "lifespan": at(first, 5),
            "stats": {"leadership": at(first, 6), "strength": at(first, 7), "intelligence": at(first, 8), "politics": at(first, 9), "charisma": at(first, 10), "total": at(first, 11)},
            "doctrine": at(first, 12),
            "policies": unique_text([at(row, index) for _, row in variants for index in (13, 14, 18)]),
            "formations": unique_text([at(row, index) for _, row in variants for index in (15, 21)]),
            "traits": unique_text([at(row, index) for _, row in variants for index in (16, 19)]),
            "tactics": unique_text([at(row, index) for _, row in variants for index in (17, 20)]),
            "scenarios": scenario_values,
            "sourceRows": [variants[0][0], variants[-1][0]],
        })
        relation = relation_by_name.get(name)
        if relation:
            relations.append({
                "officerId": stable_id,
                "name": name,
                "affinity": at(relation, 1),
                "links": {"star": split_names(at(relation, 2)), "double": split_names(at(relation, 3)), "circle": split_names(at(relation, 4)), "cross": split_names(at(relation, 6))},
                "dislikes": split_names(at(relation, 5)),
                "loves": split_names(at(relation, 7)),
                "spouses": split_names(at(relation, 8)),
                "sworn": split_names(at(relation, 9)),
                "father": split_names(at(relation, 10)),
                "mother": split_names(at(relation, 11)),
            })

    officer_payload = {
        "manifest": {
            "source": SOURCE.name,
            "sourceSha256": payload["manifest"]["sourceSha256"],
            "contractVersion": 1,
            "scenarioCount": len(scenario_headers),
            "officerCount": len(officers),
            "relationCount": len(relations),
        },
        "scenarios": scenario_headers,
        "officers": officers,
        "relations": relations,
    }
    OFFICER_OUTPUT.write_text(json.dumps(officer_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"outputs": [str(OUTPUT), str(OFFICER_OUTPUT)], "sha256": payload["manifest"]["sourceSha256"], "counts": {"officers": len(officers), "relations": len(relations), **{key: len(value) if isinstance(value, list) else len(value.get("types", [])) for key, value in payload.items() if key != "manifest"}}}, ensure_ascii=False))


if __name__ == "__main__":
    generate()
