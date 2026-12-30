"""
Excel, CSV, and PDF Report Generation & Import Validation using openpyxl + csv + reportlab.
Works reliably with zero C-extension DLL issues, and uses pandas if available.
"""
import csv
import io
import re
from datetime import date, datetime
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet


def generate_excel_report(title: str, columns: list[str], rows: list[dict]) -> bytes:
    if not columns and rows:
        columns = list(rows[0].keys())

    wb = openpyxl.Workbook()
    ws = wb.active
    sheet_name = re.sub(r"[\\/*?:\[\]]", "", title)[:30] or "Report"
    ws.title = sheet_name

    ws["A1"] = f"TechNova Solutions Pvt. Ltd. — {title}"
    ws["A1"].font = Font(size=13, bold=True, color="1E3A8A")
    ws["A2"] = f"Generated: {datetime.now().strftime('%d-%m-%Y %H:%M IST')}"
    ws["A2"].font = Font(size=9, italic=True, color="475569")

    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=10)

    for col_idx, col_name in enumerate(columns, start=1):
        cell = ws.cell(row=3, column=col_idx, value=col_name)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")

    for r_idx, row in enumerate(rows, start=4):
        for c_idx, col_name in enumerate(columns, start=1):
            ws.cell(row=r_idx, column=c_idx, value=row.get(col_name, ""))

    for col_idx, col_name in enumerate(columns, start=1):
        max_len = max([len(str(col_name))] + [len(str(r.get(col_name, ""))) for r in rows[:100]])
        ws.column_dimensions[ws.cell(row=3, column=col_idx).column_letter].width = min(max(max_len + 4, 14), 42)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def generate_csv_report(columns: list[str], rows: list[dict]) -> bytes:
    if not columns and rows:
        columns = list(rows[0].keys())
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=columns, extrasaction="ignore")
    writer.writeheader()
    for r in rows:
        writer.writerow({c: r.get(c, "") for c in columns})
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def generate_pdf_table_report(title: str, columns: list[str], rows: list[dict]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=12 * mm, rightMargin=12 * mm, topMargin=12 * mm, bottomMargin=12 * mm)
    styles = getSampleStyleSheet()
    story = [
        Paragraph(f"<b>TechNova Solutions Pvt. Ltd. — {title}</b>", styles["Heading2"]),
        Paragraph(f"<font size='8' color='#475569'>Generated on {datetime.now().strftime('%d-%m-%Y %H:%M IST')} | Total records: {len(rows)}</font>", styles["Normal"]),
        Spacer(1, 8),
    ]
    if not columns and rows:
        columns = list(rows[0].keys())
    table_data = [[c.replace("_", " ").title() for c in columns]]
    for r in rows[:200]:
        table_data.append([str(r.get(c, ""))[:45] for c in columns])

    avail_w = 270 * mm
    col_w = [avail_w / max(len(columns), 1)] * len(columns)
    t = Table(table_data, colWidths=col_w, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e3a8a")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cbd5e1")),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(t)
    doc.build(story)
    return buf.getvalue()


def validate_employee_import(file_bytes: bytes, filename: str) -> dict:
    records = []
    headers = []
    try:
        if filename.lower().endswith(".csv"):
            text = file_bytes.decode("utf-8-sig", errors="replace")
            reader = csv.DictReader(io.StringIO(text))
            headers = reader.fieldnames or []
            records = list(reader)
        else:
            wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
            ws = wb.active
            rows_iter = list(ws.iter_rows(values_only=True))
            if not rows_iter:
                return {"valid_rows": [], "errors": [{"row": 0, "error": "Empty workbook"}]}
            headers = [str(h).strip() if h is not None else "" for h in rows_iter[0]]
            for row_vals in rows_iter[1:]:
                if any(v is not None and str(v).strip() != "" for v in row_vals):
                    records.append({headers[i]: ("" if row_vals[i] is None else str(row_vals[i]).strip()) for i in range(len(headers))})
    except Exception as exc:
        return {"valid_rows": [], "errors": [{"row": 0, "error": f"Unable to parse file: {exc}"}]}

    required = ["first_name", "last_name", "work_email", "dob", "doj"]
    missing = [c for c in required if c not in headers]
    if missing:
        return {"valid_rows": [], "errors": [{"row": 0, "error": f"Missing required columns: {', '.join(missing)}"}]}

    valid_rows = []
    errors = []
    today = date.today()
    email_re = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    pan_re = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")

    for idx, row_dict in enumerate(records):
        row_num = idx + 2
        clean = {k: (v.strip() if isinstance(v, str) and v.strip() != "" else (None if v in (None, "") else str(v).strip())) for k, v in row_dict.items()}
        row_errs = []

        for req in required:
            if not clean.get(req):
                row_errs.append(f"{req} is required")

        email = clean.get("work_email") or ""
        if email and not email_re.match(email):
            row_errs.append("Invalid work_email format")

        dob_str = clean.get("dob") or ""
        if dob_str:
            try:
                dob_d = date.fromisoformat(dob_str[:10])
                age = (today - dob_d).days / 365.25
                if age < 18:
                    row_errs.append("Employee must be at least 18 years old")
            except ValueError:
                row_errs.append("Invalid dob (use YYYY-MM-DD)")

        pan = clean.get("pan")
        if pan and not pan_re.match(pan.upper()):
            row_errs.append("Invalid PAN format (expected ABCDE1234F)")

        if row_errs:
            errors.append({"row": row_num, "errors": row_errs, "email": email})
        else:
            valid_rows.append(clean)

    return {"valid_rows": valid_rows, "errors": errors, "total_rows": len(records)}
