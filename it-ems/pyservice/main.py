"""
IT-EMS Python Microservice (FastAPI, port 8000)
Handles PDF generation, Excel/CSV reporting, import validation, analytics, and deterministic seeding.
"""
import io
import os
import uvicorn
from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.responses import Response, JSONResponse
from pydantic import BaseModel
from typing import Any

from pdf_generator import (
    generate_payslip_pdf,
    generate_asset_handover_pdf,
    generate_employee_profile_pdf,
    generate_letter_pdf,
    generate_placeholder_doc_pdf,
)
from report_generator import (
    generate_excel_report,
    generate_csv_report,
    generate_pdf_table_report,
    validate_employee_import,
)
from analytics import compute_attrition_analytics, compute_asset_utilisation
from seed_data import generate_seed_payload

app = FastAPI(title="IT-EMS Python Microservice", version="1.0.0")


class ReportRequest(BaseModel):
    title: str = "Report"
    format: str = "xlsx"
    columns: list[str] = []
    rows: list[dict[str, Any]] = []


class PlaceholderDocRequest(BaseModel):
    title: str
    emp_name: str
    emp_code: str
    doc_type: str


@app.get("/health")
def health():
    return {"status": "ok", "service": "it-ems-pyservice"}


@app.post("/py/payslip-pdf")
def payslip_pdf(payload: dict[str, Any]):
    pdf_bytes = generate_payslip_pdf(payload)
    fname = f"payslip_{payload.get('employee', {}).get('emp_code', 'emp')}_{payload.get('month_key', 'month')}.pdf"
    return Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{fname}"'})


@app.post("/py/asset-handover-pdf")
def asset_handover_pdf(payload: dict[str, Any]):
    pdf_bytes = generate_asset_handover_pdf(payload)
    fname = f"handover_{payload.get('asset', {}).get('asset_code', 'asset')}.pdf"
    return Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{fname}"'})


@app.post("/py/employee-profile-pdf")
def employee_profile_pdf(payload: dict[str, Any]):
    pdf_bytes = generate_employee_profile_pdf(payload)
    fname = f"profile_{payload.get('employee', {}).get('emp_code', 'emp')}.pdf"
    return Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{fname}"'})


@app.post("/py/letter")
def letter_pdf(payload: dict[str, Any]):
    ltype = payload.get("letter_type", "experience")
    pdf_bytes = generate_letter_pdf(ltype, payload)
    fname = f"{ltype}_letter_{payload.get('employee', {}).get('emp_code', 'emp')}.pdf"
    return Response(content=pdf_bytes, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{fname}"'})


@app.post("/py/placeholder-doc-pdf")
def placeholder_doc_pdf(req: PlaceholderDocRequest):
    pdf_bytes = generate_placeholder_doc_pdf(req.title, req.emp_name, req.emp_code, req.doc_type)
    return Response(content=pdf_bytes, media_type="application/pdf")


@app.post("/py/report-excel")
def report_export(req: ReportRequest):
    fmt = req.format.lower()
    if fmt == "csv":
        data = generate_csv_report(req.columns, req.rows)
        return Response(content=data, media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{req.title}.csv"'})
    if fmt == "pdf":
        data = generate_pdf_table_report(req.title, req.columns, req.rows)
        return Response(content=data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{req.title}.pdf"'})
    data = generate_excel_report(req.title, req.columns, req.rows)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{req.title}.xlsx"'},
    )


@app.post("/py/import-validate")
async def import_validate(file: UploadFile = File(...)):
    content = await file.read()
    result = validate_employee_import(content, file.filename or "import.csv")
    return JSONResponse(content=result)


@app.get("/py/analytics/attrition")
def analytics_attrition():
    return compute_attrition_analytics()


@app.get("/py/analytics/assets")
def analytics_assets():
    return compute_asset_utilisation()


@app.post("/py/seed")
def seed_payload():
    return generate_seed_payload()


if __name__ == "__main__":
    import socket
    port = int(os.getenv("PYSERVICE_PORT", "8000"))
    host = os.getenv("PYSERVICE_HOST", "127.0.0.1")
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.2)
        if s.connect_ex((host, port)) == 0:
            print(f"[pyservice] Port {port} already in use on {host}; binding fallback port {port + 1}")
            port = port + 1
    uvicorn.run(app, host=host, port=port)
