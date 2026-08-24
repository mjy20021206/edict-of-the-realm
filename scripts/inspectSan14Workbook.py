from __future__ import annotations

from pathlib import Path
import sys
from zipfile import ZipFile
from xml.etree import ElementTree as ET

WORKBOOK = Path(r"E:\ST_project\san14pk-helper-master\三国志14PK全资料V2.xlsx")
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"


def main() -> None:
    with ZipFile(WORKBOOK) as archive:
        shared_root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
        shared = ["".join(item.itertext()) for item in shared_root.findall(".//m:si", NS)]
        workbook = ET.fromstring(archive.read("xl/workbook.xml"))
        relationships = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        targets = {item.attrib["Id"]: item.attrib["Target"] for item in relationships}

        requested = sys.argv[1] if len(sys.argv) > 1 else ""
        limit = int(sys.argv[2]) if len(sys.argv) > 2 else 5
        for sheet in workbook.find("m:sheets", NS):
            if requested and sheet.attrib["name"] != requested:
                continue
            target = targets[sheet.attrib[f"{{{REL_NS}}}id"]]
            root = ET.fromstring(archive.read("xl/" + target))
            rows = root.findall(".//m:sheetData/m:row", NS)
            print(f"### {sheet.attrib['name']} rows={len(rows)}")
            for row in rows[:limit]:
                values = []
                for cell in row.findall("m:c", NS):
                    value = cell.find("m:v", NS)
                    text = "" if value is None else value.text or ""
                    if cell.attrib.get("t") == "s" and text:
                        text = shared[int(text)]
                    values.append(f"{cell.attrib.get('r')}={text}")
                print(" | ".join(values))


if __name__ == "__main__":
    main()
