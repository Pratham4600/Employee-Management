"""
IT-EMS Frontend Server (Python Flask + Jinja2, port 3000)
- Serves HTML5/CSS3/JS SPA shell & static assets
- Proxies /api/* requests to the Node.js Express API (port 5000) for zero-friction same-origin cookies
- Renders server-side Jinja2 printable documents (Payslip, Asset Handover, ID Card, Employee Profile)
"""
import os
import json
import socket
import sqlite3
from pathlib import Path
from datetime import datetime
import requests
from flask import Flask, render_template, request, Response, jsonify
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
load_dotenv(ROOT_DIR / ".env")

app = Flask(
    __name__,
    template_folder=str(BASE_DIR / "templates"),
    static_folder=str(BASE_DIR / "static"),
)
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0

API_URL = os.getenv("API_URL", "http://127.0.0.1:5000")
DB_PATH = ROOT_DIR / "data" / "ems.db"


def get_db_conn():
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def fmt_inr(paise):
    val = (paise or 0) / 100.0
    s = f"{val:,.2f}"
    whole, dec = s.split(".")
    whole = whole.replace(",", "")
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
    return f"₹{whole}.{dec}"


app.jinja_env.filters["inr"] = fmt_inr


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api", defaults={"path": ""}, methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
@app.route("/api/<path:path>", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
def proxy_api(path):
    target_url = f"{API_URL}/api/{path}" if path else f"{API_URL}/api"
    headers = {
        k: v
        for k, v in request.headers.items()
        if k.lower() not in ("host", "content-length", "connection")
    }
    headers["X-Forwarded-Host"] = request.host
    headers["X-Forwarded-Proto"] = request.scheme
    try:
        resp = requests.request(
            method=request.method,
            url=target_url,
            headers=headers,
            params=request.args,
            data=request.get_data(),
            cookies=request.cookies,
            allow_redirects=False,
            proxies={"http": None, "https": None},
            timeout=30,
        )
        excluded = {"content-encoding", "transfer-encoding", "connection", "content-length", "set-cookie"}
        resp_headers = [(k, v) for k, v in resp.raw.headers.items() if k.lower() not in excluded]
        flask_resp = Response(resp.content, status=resp.status_code, headers=resp_headers)
        set_cookies = resp.raw.headers.getlist("Set-Cookie") if hasattr(resp.raw.headers, "getlist") else []
        for cookie_hdr in set_cookies:
            flask_resp.headers.add("Set-Cookie", cookie_hdr)
        return flask_resp
    except requests.RequestException as exc:
        return jsonify({"success": False, "message": f"Backend API unavailable: {exc}"}), 502


@app.route("/print/payslip/<int:payslip_id>")
def print_payslip(payslip_id):
    if not DB_PATH.exists():
        return "Database not initialized", 404
    conn = get_db_conn()
    try:
        slip = conn.execute("""
            SELECT p.*, pr.month_label, e.emp_code, e.display_name, e.doj, e.work_email,
                   d.name AS department_name, des.title AS designation_title, l.name AS location_name,
                   b.bank_name, b.account_masked, s.pan_masked, s.uan
            FROM payslips p
            JOIN payroll_runs pr ON pr.id = p.payroll_run_id
            JOIN employees e ON e.id = p.employee_id
            LEFT JOIN departments d ON d.id = e.department_id
            LEFT JOIN designations des ON des.id = e.designation_id
            LEFT JOIN locations l ON l.id = e.location_id
            LEFT JOIN bank_accounts b ON b.employee_id = e.id
            LEFT JOIN employee_statutory_ids s ON s.employee_id = e.id
            WHERE p.id = ?
        """, (payslip_id,)).fetchone()
        if not slip:
            return "Payslip not found", 404
        items = conn.execute("SELECT * FROM payslip_items WHERE payslip_id = ?", (payslip_id,)).fetchall()
        earnings = [dict(i) for i in items if i["item_type"] == "Earning"]
        deductions = [dict(i) for i in items if i["item_type"] == "Deduction"]
        return render_template("payslip.html", slip=dict(slip), earnings=earnings, deductions=deductions, now=datetime.now().strftime("%d-%m-%Y %H:%M"))
    finally:
        conn.close()


@app.route("/print/handover/<asset_code>")
def print_handover(asset_code):
    conn = get_db_conn()
    try:
        asset = conn.execute("""
            SELECT a.*, c.name AS category_name FROM assets a
            JOIN asset_categories c ON c.id = a.category_id
            WHERE UPPER(a.asset_code) = UPPER(?) OR a.id = ?
        """, (asset_code, int(asset_code) if asset_code.isdigit() else -1)).fetchone()
        if not asset:
            return "Asset not found", 404
        assign = conn.execute("""
            SELECT aa.*, e.emp_code, e.display_name, e.work_email, d.name AS department_name
            FROM asset_assignments aa
            JOIN employees e ON e.id = aa.employee_id
            LEFT JOIN departments d ON d.id = e.department_id
            WHERE aa.asset_id = ?
            ORDER BY aa.id DESC LIMIT 1
        """, (asset["id"],)).fetchone()
        cfg = json.loads(asset["config"] or "{}")
        acc = json.loads(assign["accessories_issued"] or "[]") if assign else []
        return render_template("handover.html", asset=dict(asset), assign=dict(assign) if assign else {}, cfg=cfg, accessories=acc, now=datetime.now().strftime("%d-%m-%Y"))
    finally:
        conn.close()


@app.route("/print/id-card/<emp_code>")
def print_id_card(emp_code):
    conn = get_db_conn()
    try:
        emp = conn.execute("""
            SELECT e.*, d.name AS department_name, des.title AS designation_title, l.name AS location_name
            FROM employees e
            LEFT JOIN departments d ON d.id = e.department_id
            LEFT JOIN designations des ON des.id = e.designation_id
            LEFT JOIN locations l ON l.id = e.location_id
            WHERE UPPER(e.emp_code) = UPPER(?)
        """, (emp_code,)).fetchone()
        if not emp:
            return "Employee not found", 404
        return render_template("id_card.html", emp=dict(emp))
    finally:
        conn.close()


@app.route("/print/profile/<emp_code>")
def print_profile(emp_code):
    conn = get_db_conn()
    try:
        emp = conn.execute("""
            SELECT e.*, d.name AS department_name, des.title AS designation_title, l.name AS location_name, m.display_name AS manager_name
            FROM employees e
            LEFT JOIN departments d ON d.id = e.department_id
            LEFT JOIN designations des ON des.id = e.designation_id
            LEFT JOIN locations l ON l.id = e.location_id
            LEFT JOIN employees m ON m.id = e.reporting_manager_id
            WHERE UPPER(e.emp_code) = UPPER(?)
        """, (emp_code,)).fetchone()
        if not emp:
            return "Employee not found", 404
        skills = [dict(r) for r in conn.execute("SELECT * FROM employee_skills WHERE employee_id = ?", (emp["id"],)).fetchall()]
        assets = [dict(r) for r in conn.execute("""
            SELECT a.*, c.name AS category_name, aa.issued_at FROM assets a
            JOIN asset_categories c ON c.id = a.category_id
            LEFT JOIN asset_assignments aa ON aa.asset_id = a.id AND aa.employee_id = ? AND aa.returned_at IS NULL
            WHERE a.current_employee_id = ? AND a.deleted_at IS NULL
        """, (emp["id"], emp["id"])).fetchall()]
        return render_template("profile.html", emp=dict(emp), skills=skills, assets=assets, now=datetime.now().strftime("%d-%m-%Y"))
    finally:
        conn.close()


def get_lan_ip():
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


if __name__ == "__main__":
    port = int(os.getenv("FRONTEND_PORT", "3000"))
    lan_ip = get_lan_ip()
    print(f"Phone / Same Wi-Fi URL: http://{lan_ip}:{port}")
    app.run(host="0.0.0.0", port=port, debug=False)
