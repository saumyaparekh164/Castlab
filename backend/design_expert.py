"""Read the run table from a Stat-Ease native Design-Expert project."""

from collections import Counter
from decimal import Decimal, InvalidOperation
import re
from xml.etree import ElementTree as ET

NATIVE_SUFFIXES = (".dxpx", ".dpdx")
DEX_DOCTYPE = '<!DOCTYPE DEXXMLDoc SYSTEM "DEXXMLDoc.DTD">'
MAX_RUNS = 500
MISSING = {"", "missing", "n/a", "na", "*", "-"}


def _tree(data):
    if len(data) > 8 * 1024 * 1024:
        raise ValueError("This Design-Expert project exceeds the 8 MB preview limit.")
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        text = data.decode("utf-16")
    else:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("cp1252")
    # This document type is a marker used by Design-Expert. Strip it before
    # parsing so the external DTD is never resolved. Reject all other declarations.
    text = text.replace(DEX_DOCTYPE, "", 1).strip()
    if re.search(r"<!\s*(?:DOCTYPE|ENTITY)", text, re.IGNORECASE):
        raise ValueError("Only the standard Design-Expert DTD marker is supported.")
    try:
        root = ET.fromstring(text)
    except ET.ParseError as error:
        raise ValueError("This file could not be read as native Design-Expert XML. Open it in Design-Expert and save a new .dxpx copy.") from error
    if root.tag != "DEXXMLDoc":
        raise ValueError("Choose a native Design-Expert .dxpx or .dpdx file.")
    return root


def _columns(root, path, label, maximum):
    columns = [{key: (node.get(key) or "").strip() for key in ("id", "name", "unit", "type")} for node in root.findall(path)]
    if len(columns) > maximum or any(not item["id"] for item in columns) or len({item["id"] for item in columns}) != len(columns):
        raise ValueError(f"The project has an unsupported {label} layout.")
    for item in columns:
        item["name"] = item["name"] or f"{label} {item['id']}"
    names = Counter(item["name"].casefold() for item in columns)
    for item in columns:
        if names[item["name"].casefold()] > 1:
            item["name"] += f" ({item['id']})"
    return columns


def _positive_id(raw, label):
    if raw is None or not raw.isascii() or not raw.isdecimal() or len(raw)>7 or not 0 < int(raw) <= 1000000:
        raise ValueError(f"The project has an invalid {label}.")
    return int(raw)


def _cells(row, tag, allowed):
    result = {}
    for cell in row.findall(tag):
        key = cell.get("id")
        if key not in allowed or key in result:
            raise ValueError("A source run contains an unknown or repeated column ID.")
        result[key] = (cell.text or "").strip()
    return result


def _numerical_token(value):
    try:
        number = Decimal(value)
    except InvalidOperation:
        return None
    return number if number.is_finite() and abs(number.adjusted()) <= 250 else None


def parse_design_expert(data):
    root = _tree(data)
    info = root.find("designInfo")
    factors = _columns(root, "factorInfo/factor", "Factor", 50)
    responses = _columns(root, "responseInfo/response", "Response", 50)
    blocks = {node.get("code"): node.get("name") for node in root.findall("blockInfo/block")}
    nodes = root.findall("run")
    if info is None or not factors or not 1 <= len(nodes) <= MAX_RUNS:
        raise ValueError(f"The native project must contain a design with 1–{MAX_RUNS} runs and identifiable factors.")
    factor_ids = {item["id"] for item in factors}
    response_ids = {item["id"] for item in responses}
    seen_order, seen_standard = set(), set()
    runs = []
    for node in nodes:
        order = _positive_id(node.get("runNo"), "run order")
        standard = _positive_id(node.get("stdNo"), "standard order")
        if order in seen_order or standard in seen_standard:
            raise ValueError("Design-Expert run order and standard order must each be unique.")
        seen_order.add(order)
        seen_standard.add(standard)
        values = _cells(node, "facActual", factor_ids)
        measurements = _cells(node, "resVal", response_ids)
        status = node.get("rowStatus") or "Unspecified"
        missing = [factor["id"] for factor in factors if (
            (value := values.get(factor["id"], "")).casefold() in MISSING or
            (factor["type"] in {"Numeric", "Mixture"} and _numerical_token(value) is None)
        )]
        block_code = node.get("blockNo") or "0"
        runs.append({
            "order": order, "standard": standard, "blockCode": block_code,
            "block": node.get("blockName") or blocks.get(block_code) or f"Block {block_code}",
            "point": node.get("pointName") or "", "sourceStatus": status,
            "note": node.get("note") or "", "factorValues": values, "sourceResponses": measurements,
            "eligible": status == "Normal" and not missing, "missingFactors": missing,
        })
    runs.sort(key=lambda run: run["order"])
    return {
        "format": "Design-Expert (.dxpx)", "nativeName": root.get("name") or "",
        "method": info.get("designType") or "Design-Expert",
        "studyType": info.get("studyType") or "", "studySubType": info.get("studySubType") or "", "factors": factors, "responses": responses,
        "runs": runs,
    }


def native_plan(project, included, controls, unit_overrides, specimens):
    selected = set(included)
    control = set(controls)
    eligible = {row["order"] for row in project["runs"] if row["eligible"]}
    if not selected or not selected <= eligible or not control <= selected:
        raise ValueError("Select complete, normal source runs. Controls must be among the selected runs.")
    factors = project["factors"]
    names = {factor["id"]: factor["name"] for factor in factors}
    units = {factor["id"]: factor["unit"] or str(unit_overrides.get(factor["id"], "")).strip() for factor in factors}
    if any(not unit for unit in units.values()):
        raise ValueError("Confirm the missing factor units. For a categorical or dimensionless factor, enter unitless.")
    counts = Counter()
    treatment_ids = {}
    rows = []
    for original in project["runs"]:
        if original["order"] not in selected:
            continue
        values = original["factorValues"]
        key = tuple(_numerical_token(values[factor["id"]]) if factor["type"] in {"Numeric", "Mixture"} else values[factor["id"]] for factor in factors)
        counts[key] += 1
        treatment_ids.setdefault(key, original["standard"])
        rows.append({
            **original, "factorValues": {names[id]: value for id, value in values.items()},
            "treatment": treatment_ids[key], "batchReplicate": counts[key],
            "control": original["order"] in control, "plannedSpecimens": specimens,
        })
    return {
        "method": project["method"], "studyType": project["studyType"], "studySubType": project["studySubType"], "nativeFormat": project["format"],
        "splitPlot": "split" in project["studySubType"].casefold(),
        "factorNames": list(names.values()), "factors": [{**factor, "unit": units[factor["id"]]} for factor in factors],
        "responses": project["responses"], "runs": rows, "sourceRunCount": len(project["runs"]),
        "batchCount": len(rows), "specimenCount": len(rows) * specimens,
        "basis": [
            "Source run order, standard order, blocks, and actual factor settings are retained.",
            "One planned run represents one independently mixed batch. Specimen counts are a planning estimate.",
            "Source responses are reference values. This import creates no laboratory readings.",
        ],
    }
