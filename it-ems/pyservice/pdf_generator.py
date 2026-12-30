"""
PDF Generation Service using ReportLab for IT-EMS (TechNova Solutions Pvt. Ltd.)
Generates Payslips, Asset Handover Forms, Employee Profiles, Letters, and Placeholder Docs.
"""
import io
from datetime import datetime
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, HRFlowable


PRIMARY = colors.HexColor("#1e3a8a")
ACCENT = colors.HexColor("#0d9488")
LIGHT_BG = colors.HexColor("#f1f5f9")
BORDER = colors.HexColor("#cbd5e1")
TEXT_DARK = colors.HexColor("#0f172a")
TEXT_MUTED = colors.HexColor("#475569")


def _inr(paise: int | float | None) -> str:
    val = (paise or 0) / 100.0
    # Indian comma formatting
    s = f"{val:,.2f}"
    parts = s.split(".")
    whole = parts[0].replace(",", "")
    if len(whole) > 3:
        last3 = whole[-3:]
        rest = whole[:-3]
        groups = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        whole = ",".join(reversed(groups)) + "," + last3
    return f"Rs. {whole}.{parts[1]}"


def _company_header(company_name: str, subtitle: str):
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("CompTitle", parent=styles["Heading1"], fontSize=16, textColor=PRIMARY, spaceAfter=2)
    sub_style = ParagraphStyle("CompSub", parent=styles["Normal"], fontSize=9, textColor=TEXT_MUTED)
    doc_title_style = ParagraphStyle("DocTitle", parent=styles["Heading2"], fontSize=12, textColor=ACCENT, alignment=2)
    header_table = Table(
        [
            [
                Paragraph(f"<b>{company_name}</b><br/><font size='8' color='#475569'>14th Floor, Atlantis K10, Sarabhai Road, Vadodara, Gujarat 390007</font>", title_style),
                Paragraph(f"<b>{subtitle}</b><br/><font size='8' color='#475569'>Generated: {datetime.now().strftime('%d-%m-%Y %H:%M')}</font>", doc_title_style),
            ]
        ],
        colWidths=[115 * mm, 65 * mm],
    )
    header_table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    return [header_table, HRFlowable(width="100%", thickness=1.5, color=PRIMARY, spaceAfter=8)]


def generate_payslip_pdf(data: dict) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    styles = getSampleStyleSheet()
    story = []
    company = data.get("company_name", "TechNova Solutions Pvt. Ltd.")
    month_label = data.get("month_label", data.get("month_key", ""))
    story.extend(_company_header(company, f"PAYSLIP - {month_label.upper()}"))

    emp = data.get("employee", {})
    slip = data.get("payslip", {})
    info_rows = [
        ["Employee Name:", emp.get("display_name", "-"), "Employee ID:", emp.get("emp_code", "-")],
        ["Department:", emp.get("department_name", "-"), "Designation:", emp.get("designation_title", "-")],
        ["Date of Joining:", emp.get("doj", "-"), "Work Location:", emp.get("location_name", "Vadodara HQ")],
        ["Bank Account:", emp.get("bank_masked", "XXXXXXXX1234"), "PAN / UAN:", f"{emp.get('pan_masked', 'XXXXX1234F')} / {emp.get('uan', '-')}"],
        ["Working Days:", str(slip.get("working_days", 22)), "Paid Days / LOP:", f"{slip.get('paid_days', 22)} / {slip.get('lop_days', 0)}"],
    ]
    info_tbl = Table(info_rows, colWidths=[32 * mm, 58 * mm, 32 * mm, 58 * mm])
    info_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), LIGHT_BG),
        ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
        ("INNERGRID", (0, 0), (-1, -1), 0.25, BORDER),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(info_tbl)
    story.append(Spacer(1, 8))

    earnings = [i for i in data.get("items", []) if i.get("item_type") == "Earning"]
    deductions = [i for i in data.get("items", []) if i.get("item_type") == "Deduction"]
    max_len = max(len(earnings), len(deductions), 1)
    ed_rows = [["EARNINGS", "AMOUNT", "DEDUCTIONS", "AMOUNT"]]
    for idx in range(max_len):
        e_name = earnings[idx]["name"] if idx < len(earnings) else ""
        e_amt = _inr(earnings[idx]["amount_paise"]) if idx < len(earnings) else ""
        d_name = deductions[idx]["name"] if idx < len(deductions) else ""
        d_amt = _inr(deductions[idx]["amount_paise"]) if idx < len(deductions) else ""
        ed_rows.append([e_name, e_amt, d_name, d_amt])

    gross_total = (slip.get("gross_paise", 0) or 0) + (slip.get("bonus_paise", 0) or 0) + (slip.get("reimbursement_paise", 0) or 0)
    ed_rows.append([
        "Total Gross Earnings", _inr(gross_total),
        "Total Deductions", _inr(slip.get("total_deductions_paise", 0)),
    ])

    ed_tbl = Table(ed_rows, colWidths=[56 * mm, 34 * mm, 56 * mm, 34 * mm])
    ed_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), PRIMARY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("BACKGROUND", (0, -1), (-1, -1), LIGHT_BG),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("ALIGN", (3, 0), (3, -1), "RIGHT"),
        ("BOX", (0, 0), (-1, -1), 0.75, PRIMARY),
        ("INNERGRID", (0, 0), (-1, -1), 0.3, BORDER),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(ed_tbl)
    story.append(Spacer(1, 10))

    net_tbl = Table([
        ["NET PAYABLE SALARY", _inr(slip.get("net_paise", 0))],
        ["YTD Gross / YTD Tax Deducted", f"{_inr(slip.get('ytd_gross_paise', 0))}  |  {_inr(slip.get('ytd_tax_paise', 0))}"],
    ], colWidths=[110 * mm, 70 * mm])
    net_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), ACCENT),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 11),
        ("ALIGN", (1, 0), (1, -1), "RIGHT"),
        ("BACKGROUND", (0, 1), (-1, 1), LIGHT_BG),
        ("FONTSIZE", (0, 1), (-1, 1), 8.5),
        ("BOX", (0, 0), (-1, -1), 0.75, ACCENT),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(net_tbl)
    story.append(Spacer(1, 14))
    story.append(Paragraph("<font size='8' color='#64748b'>This is a system-generated payslip from TechNova IT-EMS and does not require a physical signature.</font>", styles["Normal"]))
    doc.build(story)
    return buf.getvalue()


def generate_asset_handover_pdf(data: dict) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    styles = getSampleStyleSheet()
    story = []
    mode = data.get("mode", "HANDOVER")
    story.extend(_company_header(data.get("company_name", "TechNova Solutions Pvt. Ltd."), f"IT ASSET {mode} FORM"))

    asset = data.get("asset", {})
    emp = data.get("employee", {})
    assign = data.get("assignment", {})
    cfg = asset.get("config", {})
    if isinstance(cfg, str):
        import json
        try:
            cfg = json.loads(cfg)
        except Exception:
            cfg = {}

    meta = [
        ["Employee Name:", emp.get("display_name", "-"), "Employee ID:", emp.get("emp_code", "-")],
        ["Department:", emp.get("department_name", "-"), "Work Email:", emp.get("work_email", "-")],
        ["Asset Code:", asset.get("asset_code", "-"), "Category:", asset.get("category_name", "-")],
        ["Brand & Model:", f"{asset.get('brand', '')} {asset.get('model', '')}", "Serial Number:", asset.get("serial_number", "-")],
        ["Issue Date/Time:", assign.get("issued_at", "-"), "Condition:", assign.get("issue_condition", asset.get("condition", "Good"))],
    ]
    if assign.get("returned_at"):
        meta.append(["Return Date/Time:", assign.get("returned_at"), "Return Condition:", assign.get("return_condition", "-")])

    t = Table(meta, colWidths=[34 * mm, 56 * mm, 34 * mm, 56 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), LIGHT_BG),
        ("BOX", (0, 0), (-1, -1), 0.6, PRIMARY),
        ("INNERGRID", (0, 0), (-1, -1), 0.3, BORDER),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(t)
    story.append(Spacer(1, 8))

    story.append(Paragraph("<b>Hardware / Configuration Specifications</b>", styles["Heading3"]))
    cfg_rows = [["Specification", "Value"]]
    for k, v in cfg.items():
        cfg_rows.append([str(k).replace("_", " ").title(), str(v)])
    if len(cfg_rows) == 1:
        cfg_rows.append(["Configuration", "Standard configuration"])
    ct = Table(cfg_rows, colWidths=[65 * mm, 115 * mm])
    ct.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), PRIMARY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
        ("INNERGRID", (0, 0), (-1, -1), 0.25, BORDER),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(ct)
    story.append(Spacer(1, 10))

    acc = assign.get("accessories_issued", [])
    if isinstance(acc, list):
        acc_str = ", ".join(acc) if acc else "None"
    else:
        acc_str = str(acc)
    story.append(Paragraph(f"<b>Accessories Included:</b> {acc_str}", styles["Normal"]))
    story.append(Spacer(1, 6))
    story.append(Paragraph("<b>Declaration:</b> I acknowledge receipt of the above company IT asset in good working condition and agree to comply with TechNova IT Acceptable Use & Security Policy. Upon separation or transfer, I will return all equipment and accessories to IT Admin.", styles["Normal"]))
    story.append(Spacer(1, 18))

    sig = Table([
        ["___________________________", "___________________________"],
        [f"Employee: {emp.get('display_name', '')}", "Issued / Received By: IT Admin"],
        [f"Date: {datetime.now().strftime('%d-%m-%Y')}", f"Asset Tag: {asset.get('asset_tag', '-')}"],
    ], colWidths=[90 * mm, 90 * mm])
    sig.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER"), ("FONTSIZE", (0, 0), (-1, -1), 9)]))
    story.append(sig)
    doc.build(story)
    return buf.getvalue()


def generate_employee_profile_pdf(data: dict) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    styles = getSampleStyleSheet()
    story = []
    emp = data.get("employee", {})
    story.extend(_company_header(data.get("company_name", "TechNova Solutions Pvt. Ltd."), f"EMPLOYEE DOSSIER - {emp.get('emp_code', '')}"))

    rows = [
        ["Full Name:", emp.get("display_name", "-"), "Employee Code:", emp.get("emp_code", "-")],
        ["Department:", emp.get("department_name", "-"), "Designation:", emp.get("designation_title", "-")],
        ["Status:", emp.get("status", "-"), "Employment Type:", emp.get("employment_type", "-")],
        ["Work Email:", emp.get("work_email", "-"), "Phone:", emp.get("personal_phone", "-")],
        ["Date of Joining:", emp.get("doj", "-"), "Location / Mode:", f"{emp.get('location_name', '-')} ({emp.get('work_mode', '-')})"],
        ["Reporting Manager:", emp.get("manager_name", "-"), "Blood Group:", emp.get("blood_group", "-")],
    ]
    t = Table(rows, colWidths=[34 * mm, 56 * mm, 34 * mm, 56 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), LIGHT_BG),
        ("BOX", (0, 0), (-1, -1), 0.6, PRIMARY),
        ("INNERGRID", (0, 0), (-1, -1), 0.3, BORDER),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(t)
    story.append(Spacer(1, 10))

    skills = data.get("skills", [])
    if skills:
        story.append(Paragraph("<b>IT Skills & Competencies</b>", styles["Heading3"]))
        sk_rows = [["Skill", "Category", "Proficiency", "Experience"]]
        for s in skills[:12]:
            sk_rows.append([s.get("skill_name", ""), s.get("category", ""), s.get("proficiency", ""), f"{s.get('years_exp', 0)} yrs"])
        st = Table(sk_rows, colWidths=[60 * mm, 40 * mm, 45 * mm, 35 * mm])
        st.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), PRIMARY), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("BOX", (0, 0), (-1, -1), 0.5, BORDER), ("INNERGRID", (0, 0), (-1, -1), 0.25, BORDER),
            ("FONTSIZE", (0, 0), (-1, -1), 8.5), ("PADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(st)
        story.append(Spacer(1, 10))

    assets = data.get("assets", [])
    if assets:
        story.append(Paragraph("<b>Assigned IT Assets</b>", styles["Heading3"]))
        arows = [["Asset Code", "Category", "Device", "Serial Number", "Issued On"]]
        for a in assets:
            arows.append([a.get("asset_code", ""), a.get("category_name", ""), f"{a.get('brand', '')} {a.get('model', '')}", a.get("serial_number", ""), (a.get("issued_at") or "-")[:10]])
        at = Table(arows, colWidths=[28 * mm, 28 * mm, 58 * mm, 38 * mm, 28 * mm])
        at.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), ACCENT), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("BOX", (0, 0), (-1, -1), 0.5, BORDER), ("INNERGRID", (0, 0), (-1, -1), 0.25, BORDER),
            ("FONTSIZE", (0, 0), (-1, -1), 8), ("PADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(at)

    doc.build(story)
    return buf.getvalue()


def generate_letter_pdf(letter_type: str, data: dict) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
    styles = getSampleStyleSheet()
    body = ParagraphStyle("LetterBody", parent=styles["Normal"], fontSize=10.5, leading=16, spaceAfter=10)
    emp = data.get("employee", {})
    name = emp.get("display_name", "Employee")
    desig = emp.get("designation_title", "Software Engineer")
    dept = emp.get("department_name", "Engineering")
    doj = emp.get("doj", "-")
    lwd = emp.get("last_working_day") or datetime.now().strftime("%Y-%m-%d")
    ctc = _inr(data.get("annual_ctc_paise", 120000000))

    story = _company_header(data.get("company_name", "TechNova Solutions Pvt. Ltd."), f"{letter_type.upper()} LETTER")
    story.append(Spacer(1, 8))
    story.append(Paragraph(f"Date: {datetime.now().strftime('%d-%m-%Y')}", body))
    story.append(Paragraph(f"To,<br/><b>{name}</b> ({emp.get('emp_code', '')})<br/>{emp.get('work_email', '')}", body))
    story.append(Spacer(1, 6))

    lt = letter_type.lower()
    if lt == "offer":
        story.append(Paragraph(f"<b>Subject: Offer of Employment — {desig}</b>", body))
        story.append(Paragraph(f"Dear {name},<br/>We are pleased to offer you the position of <b>{desig}</b> in the <b>{dept}</b> department at TechNova Solutions Pvt. Ltd., Vadodara, effective <b>{doj}</b>.", body))
        story.append(Paragraph(f"Your annual Cost to Company (CTC) will be <b>{ctc}</b> per annum. Please sign and return a duplicate copy as acceptance.", body))
    elif lt == "relieving":
        story.append(Paragraph(f"<b>Subject: Relieving & Full-and-Final Clearance Letter</b>", body))
        story.append(Paragraph(f"Dear {name},<br/>This is to confirm that your resignation from TechNova Solutions Pvt. Ltd. as <b>{desig}</b> has been accepted, and you are relieved from your duties effective close of business on <b>{lwd}</b>.", body))
        story.append(Paragraph("We confirm all company assets and accounts have been reconciled. We wish you every success in your future endeavors.", body))
    else:
        story.append(Paragraph("<b>TO WHOMSOEVER IT MAY CONCERN — EXPERIENCE CERTIFICATE</b>", body))
        story.append(Paragraph(f"This is to certify that <b>{name}</b> ({emp.get('emp_code', '')}) was employed with TechNova Solutions Pvt. Ltd. from <b>{doj}</b> to <b>{lwd}</b> as <b>{desig}</b> in the <b>{dept}</b> department.", body))
        story.append(Paragraph("During their tenure, their conduct and professional performance were exemplary. We wish them all the best ahead.", body))

    story.append(Spacer(1, 24))
    story.append(Paragraph("For <b>TechNova Solutions Pvt. Ltd.</b><br/><br/>Authorized Signatory — Human Resources", body))
    doc.build(story)
    return buf.getvalue()


def generate_placeholder_doc_pdf(title: str, emp_name: str, emp_code: str, doc_type: str) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
    styles = getSampleStyleSheet()
    story = _company_header("TechNova Solutions Pvt. Ltd.", doc_type.upper())
    story.append(Spacer(1, 10))
    story.append(Paragraph(f"<b>Document Title:</b> {title}", styles["Heading3"]))
    story.append(Paragraph(f"<b>Employee:</b> {emp_name} ({emp_code})", styles["Normal"]))
    story.append(Spacer(1, 10))
    story.append(Paragraph(
        f"This verified digital record represents the archived <b>{doc_type}</b> on file in the TechNova IT-EMS Document Vault for {emp_name}.",
        styles["Normal"],
    ))
    doc.build(story)
    return buf.getvalue()
