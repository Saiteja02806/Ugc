#!/usr/bin/env python3
"""
Excel workbook I/O helper for UGCPilot's Excel-Driven Viral Asset Pipeline.

Uses openpyxl to create, read, append, and update `library-master.xlsx` while
preserving all existing founder edits, Excel DataValidation dropdowns, styling,
hyperlinks, and the Instructions cheat sheet.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

SHEET_REFERENCES = "References"
SHEET_INSTRUCTIONS = "Instructions"
MAX_VALIDATION_ROW = 2500

COLUMNS: list[tuple[str, int]] = [
    ("id", 26),
    ("status", 17),
    ("format", 15),
    ("workflow_recipe", 23),
    ("product_fit", 14),
    ("sub_library", 16),
    ("title", 34),
    ("source_url", 38),
    ("source_platform", 16),
    ("view_count", 13),
    ("duration_seconds", 16),
    ("aspect_ratio", 13),
    ("verified", 11),
    ("upload_batch_sequence", 20),
    ("cut_1_start_s", 14),
    ("cut_1_end_s", 14),
    ("cut_2_start_s", 14),
    ("cut_2_end_s", 14),
    ("hook_script", 36),
    ("demo_script", 36),
    ("outro_script", 32),
    ("scene_prompt", 36),
    ("notes", 30),
    ("local_video_path", 40),
    ("local_poster_path", 40),
    ("local_contact_strip_path", 40),
    ("source_sha256", 20),
    ("gcs_video_url", 44),
    ("gcs_poster_url", 44),
    ("local_preview_video_path", 40),
    ("local_audio_path", 40),
    ("audio_duration_seconds", 18),
    ("audio_sha256", 20),
    ("gcs_preview_video_url", 44),
    ("gcs_audio_url", 44),
    ("hook_formula", 40),
    ("demo_coaching_tip", 40),
    ("voice_speed", 13),
    ("delivery_style", 36),
    ("cutout_layout", 23),
    ("avoid_copying", 36),
    ("blueprint_json", 44),
    ("cut_markers_json", 36),
]

DROPDOWNS: dict[str, list[str]] = {
    "status": ["pending_review", "published", "rejected", "archived"],
    "format": ["talking_head", "hook", "wall_text", "slideshow"],
    "workflow_recipe": [
        "talking_head_full",
        "talking_head_demo",
        "talking_head_sandwich",
        "cutout_avatar",
        "hook_action",
        "hook_vocal",
        "wall_text",
        "slideshow",
    ],
    "product_fit": ["mobile_app", "web_saas", "universal"],
    "source_platform": ["tiktok", "instagram", "youtube", "manual"],
    "aspect_ratio": ["9:16", "16:9", "4:5", "1:1"],
    "verified": ["TRUE", "FALSE"],
    "cutout_layout": [
        "bottom_right_fixed",
        "bottom_left_fixed",
        "center_to_bottom_left",
        "corner_hop",
        "bottom_center_fixed",
    ],
}

HEADER_FILL = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
HEADER_FONT = Font(name="Calibri", size=11, bold=True, color="F8FAFC")
BODY_FONT = Font(name="Calibri", size=10, color="111827")
LINK_FONT = Font(name="Calibri", size=10, color="1D4ED8", underline="single")
THIN_BORDER = Border(
    left=Side(style="thin", color="E2E8F0"),
    right=Side(style="thin", color="E2E8F0"),
    top=Side(style="thin", color="E2E8F0"),
    bottom=Side(style="thin", color="E2E8F0"),
)

STATUS_FILLS: dict[str, PatternFill] = {
    "published": PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid"),
    "pending_review": PatternFill(start_color="FEF9C3", end_color="FEF9C3", fill_type="solid"),
    "rejected": PatternFill(start_color="FFE4E6", end_color="FFE4E6", fill_type="solid"),
    "archived": PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid"),
}


def configure_utf8_stdio() -> None:
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")


def populate_instructions_sheet(ws) -> None:
    ws.delete_rows(1, ws.max_row)
    rows = [
        ("UGCPilot Viral Library Master — Quick Guide", "", ""),
        ("", "", ""),
        ("DAILY WORKFLOW", "Command / Action", "Notes"),
        (
            "1. Download viral videos",
            "Save .mp4/.mov/.webm locally (optionally in subfolders like talking_head/mobile or cutout/web)",
            "Keep a links.csv or links.txt if you want source URLs + view counts attached automatically.",
        ),
        (
            "2. Ingest into Excel + Gallery",
            'npm run library:ingest -- --dir "C:/path/to/videos" --format talking_head --fit mobile_app [--transcribe]',
            "Auto-probes duration & aspect ratio, extracts poster + 4-frame contact strip, skips duplicates, appends rows as pending_review. Add --transcribe to auto-fill scripts.",
        ),
        (
            "3. Watch, tag, & transcribe",
            "Open outputs/viral-library/review.html alongside this Excel file; run npm run library:ingest -- --transcribe-pending after tagging recipes/cuts",
            "Pick format, workflow_recipe, product_fit, optional cut_1_start_s/cut_1_end_s, verified=TRUE, and flip status to published (or rejected).",
        ),
        (
            "4. Dry-run validate (70/30 check)",
            "npm run library:sync",
            "Validates every row & reports exact Mobile App (70% target) vs Web SaaS (30% target) split. Touches NOTHING remotely.",
        ),
        (
            "5. Publish to GCS + Supabase",
            "npm run library:sync -- --execute --yes",
            "Uploads immutable media to GCS, writes gcs_video_url/gcs_poster_url back here, and upserts published/archived rows to explore_references.",
        ),
        ("", "", ""),
        ("WORKFLOW RECIPES", "Required format column", "What it creates in UGCPilot"),
        ("talking_head_full", "talking_head", "Pure full-screen AI Talking Head (Avatar 6 + ElevenLabs voice)."),
        ("talking_head_demo", "talking_head", "Talking Head Hook -> Screen Recording / Product Demo."),
        ("talking_head_sandwich", "talking_head", "Talking Head Hook -> Demo -> Talking Head Outro."),
        ("cutout_avatar", "talking_head", "Transparent Cutout Avatar overlaid on app/website footage or screenshots."),
        ("hook_action", "hook", "Silent/visual action hook (Kling/Seedance/Wan hook recreation)."),
        ("hook_vocal", "hook", "Spoken hook video."),
        ("wall_text", "wall_text", "Text-on-screen / Wall of Text clip."),
        ("slideshow", "slideshow", "Photo carousel / slideshow reference."),
        ("", "", ""),
        ("PRODUCT FIT (70/30 TARGET)", "Meaning", "Feed targeting"),
        ("mobile_app", "Shows phone UI, iOS/Android app, or fits consumer mobile apps", "Target 70% of targeted library."),
        ("web_saas", "Shows laptop/desktop dashboard, browser SaaS, or B2B workflow", "Target 30% of targeted library."),
        ("universal", "Works equally well for both Mobile Apps and Web SaaS", "Eligible for both feeds."),
        ("", "", ""),
        ("STATUS VALUES", "Meaning", "Sync behavior"),
        ("pending_review", "Freshly ingested, waiting for founder review", "Skipped during sync."),
        ("published", "Approved for production Explore library", "Uploaded to GCS & upserted as published."),
        ("rejected", "Not usable / skip", "Skipped during sync."),
        ("archived", "Previously published, now hidden from Explore", "Upserted as archived to hide from Explore."),
    ]

    title_font = Font(name="Calibri", size=14, bold=True, color="0F172A")
    section_fill = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
    section_font = Font(name="Calibri", size=11, bold=True, color="0F172A")

    for r_idx, row_vals in enumerate(rows, start=1):
        for c_idx, val in enumerate(row_vals, start=1):
            cell = ws.cell(row=r_idx, column=c_idx, value=val)
            cell.alignment = Alignment(vertical="top", wrap_text=True)
            if r_idx == 1:
                cell.font = title_font
            elif row_vals[0] in (
                "DAILY WORKFLOW",
                "WORKFLOW RECIPES",
                "PRODUCT FIT (70/30 TARGET)",
                "STATUS VALUES",
            ):
                cell.fill = section_fill
                cell.font = section_font
            else:
                cell.font = BODY_FONT

    ws.column_dimensions["A"].width = 30
    ws.column_dimensions["B"].width = 52
    ws.column_dimensions["C"].width = 66
    ws.freeze_panes = "A2"


def ensure_references_header_and_validations(ws) -> dict[str, int]:
    """Ensures all canonical headers exist (appending any missing columns without reordering existing ones)."""
    existing_headers: dict[str, int] = {}
    if ws.max_row >= 1:
        for col_idx in range(1, ws.max_column + 1):
            val = ws.cell(row=1, column=col_idx).value
            if isinstance(val, str) and val.strip():
                existing_headers[val.strip()] = col_idx

    if not existing_headers:
        for col_idx, (col_name, width) in enumerate(COLUMNS, start=1):
            cell = ws.cell(row=1, column=col_idx, value=col_name)
            cell.fill = HEADER_FILL
            cell.font = HEADER_FONT
            cell.alignment = Alignment(horizontal="left", vertical="center")
            cell.border = THIN_BORDER
            ws.column_dimensions[get_column_letter(col_idx)].width = width
            existing_headers[col_name] = col_idx
    else:
        width_map = dict(COLUMNS)
        next_col = max(existing_headers.values(), default=0) + 1
        for col_name, width in COLUMNS:
            if col_name not in existing_headers:
                cell = ws.cell(row=1, column=next_col, value=col_name)
                cell.fill = HEADER_FILL
                cell.font = HEADER_FONT
                cell.alignment = Alignment(horizontal="left", vertical="center")
                cell.border = THIN_BORDER
                ws.column_dimensions[get_column_letter(next_col)].width = width
                existing_headers[col_name] = next_col
                next_col += 1
            else:
                col_idx = existing_headers[col_name]
                col_letter = get_column_letter(col_idx)
                if not ws.column_dimensions[col_letter].width:
                    ws.column_dimensions[col_letter].width = width_map[col_name]

    ws.row_dimensions[1].height = 24
    ws.freeze_panes = "E2"

    last_col_letter = get_column_letter(max(existing_headers.values(), default=len(COLUMNS)))
    ws.auto_filter.ref = f"A1:{last_col_letter}{max(ws.max_row, 2)}"

    # Rebuild dropdown validations cleanly so duplicates never accumulate
    ws.data_validations.dataValidation = []
    for col_name, options in DROPDOWNS.items():
        col_idx = existing_headers.get(col_name)
        if not col_idx:
            continue
        col_letter = get_column_letter(col_idx)
        formula = '"' + ",".join(options) + '"'
        dv = DataValidation(type="list", formula1=formula, allow_blank=True)
        dv.error = f"Select one of: {', '.join(options)}"
        dv.errorTitle = f"Invalid {col_name}"
        dv.prompt = f"Allowed values: {', '.join(options)}"
        dv.promptTitle = col_name
        ws.add_data_validation(dv)
        dv.add(f"{col_letter}2:{col_letter}{MAX_VALIDATION_ROW}")

    return existing_headers


def open_or_create_workbook(workbook_path: Path):
    if workbook_path.exists():
        wb = load_workbook(workbook_path)
    else:
        wb = Workbook()
        ws = wb.active
        ws.title = SHEET_REFERENCES

    if SHEET_REFERENCES not in wb.sheetnames:
        ws_ref = wb.create_sheet(title=SHEET_REFERENCES, index=0)
    else:
        ws_ref = wb[SHEET_REFERENCES]

    header_map = ensure_references_header_and_validations(ws_ref)

    if SHEET_INSTRUCTIONS not in wb.sheetnames:
        ws_inst = wb.create_sheet(title=SHEET_INSTRUCTIONS)
        populate_instructions_sheet(ws_inst)

    return wb, ws_ref, header_map


def style_row_cell(cell, col_name: str, val: Any) -> None:
    cell.border = THIN_BORDER
    cell.alignment = Alignment(vertical="center", wrap_text=False)
    if col_name == "source_url" and isinstance(val, str) and val.startswith(("http://", "https://")):
        cell.hyperlink = val
        cell.font = LINK_FONT
    else:
        cell.font = BODY_FONT
    if col_name == "status" and isinstance(val, str):
        fill = STATUS_FILLS.get(val.strip().lower())
        if fill is not None:
            cell.fill = fill


def find_last_data_row(ws) -> int:
    for r in range(ws.max_row, 1, -1):
        for c in range(1, ws.max_column + 1):
            val = ws.cell(row=r, column=c).value
            if val is not None and str(val).strip() != "":
                return r
    return 1


def normalize_output_value(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return val
    return str(val)


def cmd_init(workbook_path: Path) -> dict[str, Any]:
    workbook_path.parent.mkdir(parents=True, exist_ok=True)
    existed = workbook_path.exists()
    wb, ws_ref, header_map = open_or_create_workbook(workbook_path)
    populate_instructions_sheet(wb[SHEET_INSTRUCTIONS])
    wb.save(workbook_path)
    return {
        "ok": True,
        "workbook": str(workbook_path),
        "created": not existed,
        "rowCount": max(0, find_last_data_row(ws_ref) - 1),
        "columns": list(header_map.keys()),
    }


def cmd_read(workbook_path: Path) -> dict[str, Any]:
    if not workbook_path.exists():
        return {"ok": True, "exists": False, "headers": [c[0] for c in COLUMNS], "rows": []}

    wb = load_workbook(workbook_path, data_only=True)
    if SHEET_REFERENCES not in wb.sheetnames:
        return {"ok": True, "exists": True, "headers": [], "rows": []}

    ws = wb[SHEET_REFERENCES]
    headers: list[tuple[int, str]] = []
    for col_idx in range(1, ws.max_column + 1):
        raw = ws.cell(row=1, column=col_idx).value
        if raw is not None and str(raw).strip():
            headers.append((col_idx, str(raw).strip()))

    rows: list[dict[str, Any]] = []
    for row_idx in range(2, ws.max_row + 1):
        record: dict[str, Any] = {"__rowNumber": row_idx}
        has_value = False
        for col_idx, header_name in headers:
            val = normalize_output_value(ws.cell(row=row_idx, column=col_idx).value)
            if val is not None and str(val).strip() != "":
                has_value = True
            record[header_name] = val
        if has_value:
            rows.append(record)

    return {
        "ok": True,
        "exists": True,
        "headers": [h for _, h in headers],
        "rows": rows,
    }


def cmd_append(workbook_path: Path, payload: Any) -> dict[str, Any]:
    if not isinstance(payload, list):
        raise ValueError("append payload must be a JSON array of row objects")

    workbook_path.parent.mkdir(parents=True, exist_ok=True)
    wb, ws_ref, header_map = open_or_create_workbook(workbook_path)
    next_row = find_last_data_row(ws_ref) + 1
    appended = 0

    for item in payload:
        if not isinstance(item, dict):
            continue
        for col_name, col_idx in header_map.items():
            if col_name not in item:
                continue
            val = item[col_name]
            if col_name == "verified" and isinstance(val, bool):
                val = "TRUE" if val else "FALSE"
            cell = ws_ref.cell(row=next_row, column=col_idx, value=val)
            style_row_cell(cell, col_name, val)
        ws_ref.row_dimensions[next_row].height = 20
        next_row += 1
        appended += 1

    last_col_letter = get_column_letter(max(header_map.values(), default=len(COLUMNS)))
    ws_ref.auto_filter.ref = f"A1:{last_col_letter}{max(ws_ref.max_row, 2)}"
    wb.save(workbook_path)
    return {
        "ok": True,
        "workbook": str(workbook_path),
        "appended": appended,
        "totalRows": max(0, find_last_data_row(ws_ref) - 1),
    }


def _apply_row_patches(
    workbook_path: Path,
    payload: Any,
    allowed_cols: set[str],
    command_name: str,
) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError(f"{command_name} payload must be a JSON object mapping id -> fields")
    if not workbook_path.exists():
        raise FileNotFoundError(f"Workbook not found: {workbook_path}")

    wb, ws_ref, header_map = open_or_create_workbook(workbook_path)
    id_col = header_map.get("id")
    if not id_col:
        raise ValueError("Workbook References sheet is missing 'id' column")

    updated_ids: list[str] = []

    for row_idx in range(2, ws_ref.max_row + 1):
        row_id_val = ws_ref.cell(row=row_idx, column=id_col).value
        if row_id_val is None:
            continue
        row_id = str(row_id_val).strip()
        if row_id not in payload:
            continue
        patch = payload[row_id]
        if not isinstance(patch, dict):
            continue
        row_changed = False
        for key, value in patch.items():
            if key not in allowed_cols:
                continue
            col_idx = header_map.get(key)
            if not col_idx:
                continue
            cell = ws_ref.cell(row=row_idx, column=col_idx)
            cell.value = value
            style_row_cell(cell, key, value)
            row_changed = True
        if row_changed:
            updated_ids.append(row_id)

    wb.save(workbook_path)
    return {
        "ok": True,
        "workbook": str(workbook_path),
        "updatedCount": len(updated_ids),
        "updatedIds": updated_ids,
    }


def cmd_update_urls(workbook_path: Path, payload: Any) -> dict[str, Any]:
    return _apply_row_patches(
        workbook_path,
        payload,
        {
            "gcs_video_url",
            "gcs_poster_url",
            "gcs_preview_video_url",
            "gcs_audio_url",
            "audio_sha256",
            "local_poster_path",
        },
        "update-urls",
    )


def cmd_update_scripts(workbook_path: Path, payload: Any) -> dict[str, Any]:
    return _apply_row_patches(
        workbook_path,
        payload,
        {
            "cut_1_start_s",
            "cut_1_end_s",
            "cut_2_start_s",
            "cut_2_end_s",
            "hook_script",
            "demo_script",
            "outro_script",
            "scene_prompt",
            "hook_formula",
            "demo_coaching_tip",
            "voice_speed",
            "delivery_style",
            "cutout_layout",
            "avoid_copying",
            "blueprint_json",
            "cut_markers_json",
        },
        "update-scripts",
    )


def cmd_update_media(workbook_path: Path, payload: Any) -> dict[str, Any]:
    return _apply_row_patches(
        workbook_path,
        payload,
        {
            "duration_seconds",
            "aspect_ratio",
            "source_sha256",
            "local_video_path",
            "local_poster_path",
            "local_contact_strip_path",
            "local_preview_video_path",
            "local_audio_path",
            "audio_duration_seconds",
            "audio_sha256",
            "notes",
        },
        "update-media",
    )


def main() -> int:
    configure_utf8_stdio()
    parser = argparse.ArgumentParser(description="UGCPilot Viral Library Excel I/O helper")
    parser.add_argument(
        "command",
        choices=["init", "read", "append", "update-urls", "update-scripts", "update-media"],
    )
    parser.add_argument("--workbook", required=True, help="Path to .xlsx workbook")
    args = parser.parse_args()

    workbook_path = Path(os.path.abspath(args.workbook))

    if args.command == "init":
        result = cmd_init(workbook_path)
    elif args.command == "read":
        result = cmd_read(workbook_path)
    elif args.command == "append":
        raw_input = sys.stdin.read()
        payload = json.loads(raw_input) if raw_input.strip() else []
        result = cmd_append(workbook_path, payload)
    elif args.command == "update-urls":
        raw_input = sys.stdin.read()
        payload = json.loads(raw_input) if raw_input.strip() else {}
        result = cmd_update_urls(workbook_path, payload)
    elif args.command == "update-scripts":
        raw_input = sys.stdin.read()
        payload = json.loads(raw_input) if raw_input.strip() else {}
        result = cmd_update_scripts(workbook_path, payload)
    elif args.command == "update-media":
        raw_input = sys.stdin.read()
        payload = json.loads(raw_input) if raw_input.strip() else {}
        result = cmd_update_media(workbook_path, payload)
    else:
        raise ValueError(f"Unsupported command: {args.command}")

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:  # pragma: no cover - surfaced to Node caller
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        raise SystemExit(1)
