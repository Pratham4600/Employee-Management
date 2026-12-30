import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient
from main import app
from seed_data import generate_seed_payload
from pdf_generator import generate_payslip_pdf, generate_asset_handover_pdf
from report_generator import generate_excel_report, validate_employee_import

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_deterministic_seed():
    p1 = generate_seed_payload()
    p2 = generate_seed_payload()
    assert len(p1["employees"]) == 55
    assert p1["employees"][6]["emp_code"] == "EMP-0007"
    assert p1["employees"][6]["display_name"] == "Riya Patel"
    assert p1["assets"][0]["asset_code"] == "AST-00112"
    assert len(p1["employees"]) == len(p2["employees"])
    assert p1["employees"][10]["display_name"] == p2["employees"][10]["display_name"]


def test_payslip_and_handover_pdf():
    pdf1 = generate_payslip_pdf({
        "company_name": "TechNova Solutions Pvt. Ltd.",
        "month_label": "November 2026",
        "employee": {"display_name": "Riya Patel", "emp_code": "EMP-0007"},
        "payslip": {"working_days": 22, "paid_days": 22, "lop_days": 0, "gross_paise": 11000000, "total_deductions_paise": 1200000, "net_paise": 9800000},
        "items": [{"name": "Basic Salary", "item_type": "Earning", "amount_paise": 5000000}, {"name": "PF", "item_type": "Deduction", "amount_paise": 180000}],
    })
    assert pdf1[:4] == b"%PDF"

    pdf2 = generate_asset_handover_pdf({
        "asset": {"asset_code": "AST-00112", "brand": "Dell", "model": "Latitude 5440", "serial_number": "DL5440X92K", "config": {"ram": "16 GB"}},
        "employee": {"display_name": "Riya Patel", "emp_code": "EMP-0007"},
        "assignment": {"issued_at": "2022-03-15 10:30:00", "accessories_issued": ["Charger", "Bag"]},
    })
    assert pdf2[:4] == b"%PDF"


def test_excel_report_and_import_validation():
    xlsx = generate_excel_report("Employees", ["emp_code", "name"], [{"emp_code": "EMP-0001", "name": "Test User"}])
    assert xlsx[:2] == b"PK"

    csv_bytes = b"first_name,last_name,work_email,dob,doj,pan\nAsha,Patel,asha@technova.com,1996-05-10,2024-01-10,ABCDE1234F\nBad,Age,bad-email,2018-01-01,2024-01-10,INVALID\n"
    res = validate_employee_import(csv_bytes, "test.csv")
    assert len(res["valid_rows"]) == 1
    assert len(res["errors"]) == 1
