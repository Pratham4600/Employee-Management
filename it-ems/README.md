# IT-EMS — Full-Stack Employee & IT Asset Management System

> Built for **TechNova Solutions Pvt. Ltd.** (Vadodara, Gujarat, India) — pre-seeded with **55 Indian IT employees**, **109+ IT assets & peripherals**, **12 software licenses**, **6 months of processed payroll**, **90 days of attendance**, and **225+ audit logs** on first boot.

---

## 1. Architecture Overview

| Layer | Technology | Port | Responsibility |
|---|---|---|---|
| **Frontend + Print Server** | HTML5, CSS3, ES6+ Vanilla JS + **Python Flask & Jinja2** | `3000` | Serves responsive mobile/desktop SPA shell & static files, proxies `/api/*` to Express (`5000`), renders printable views (`/print/payslip/:id`, `/print/handover/:code`, `/print/id-card/:code`, `/print/profile/:code`) |
| **Core REST API** | **Node.js + Express.js** (`node:sqlite` / SQLite3) | `5000` | Auth (JWT + refresh), RBAC, Joi validation, AES-256-GCM field encryption, employee confirmation & dual-approval workflows, CRUD APIs, cron reminders, Swagger at `/api/docs` |
| **Python Microservice** | **Python FastAPI + ReportLab + OpenPyXL + Faker** | `8000` | Deterministic `en_IN` demo seeding (`seed_data.py`), PDF generation (Payslips, Asset Handovers, Profiles, Letters), Excel/CSV/PDF exports, import validation, attrition analytics |

---

## 2. Quick Start

### Prerequisites
- Node.js v20+ (tested on v24.20.0 using built-in `node:sqlite`)
- Python 3.11+ (tested on 3.14.2)

### One-Time Install
```bash
npm run setup
# Optional: cp .env.example .env (app also runs with built-in dev defaults if .env is omitted)
```

### Run All 3 Services Together
```bash
npm run dev
# Or on Windows: run.bat
# Or on Linux/macOS: ./run.sh
```
- **Desktop Web App:** http://localhost:3000
- **Phone / Same Wi-Fi:** Printed in terminal on startup (e.g. `http://<your-pc-ip>:3000`)
- **Node API & Swagger Docs:** http://localhost:5000/api/docs
- **Python Microservice:** http://localhost:8000/health

On first start, `data/ems.db` is automatically created from `server/db/schema.sql` and populated via `pyservice/seed_data.py` (`random.seed(42)`).

---

## 3. Opening the Website on Your Phone

Because the Flask frontend on port `3000` binds to `0.0.0.0` and proxies all `/api/*` requests directly to the backend, your phone only needs access to **port `3000`**:

### Option A — Same Wi-Fi Network (LAN)
1. Start the app (`npm run dev`). Look at the `[WEB]` log line for your PC's Wi-Fi URL (for example: `http://192.168.1.2:3000`).
2. Make sure your phone is connected to the **same Wi-Fi**.
3. Open that `http://<PC-IP>:3000` URL in Chrome or Safari on your phone.
   - *Windows note:* If the phone cannot connect, allow **Python / TCP port 3000** in Windows Defender Firewall (or switch the Wi-Fi profile from Public to Private).

### Option B — From Any Network via VS Code Port Forwarding (Recommended HTTPS)
1. Open the project folder in **VS Code** and run `npm run dev` in the VS Code terminal.
2. Open the **Ports** tab next to Terminal (`Ctrl+Shift+P` → `Ports: Focus on Ports View`).
3. Click **Forward a Port** → enter `3000` → right-click the forwarded port → **Port Visibility** → **Public** (or sign in with GitHub on your phone).
4. Open the generated `https://...-3000.inc1.devtunnels.ms` URL on your phone — works over mobile data (4G/5G) with full HTTPS!

---

## 4. Roles, Login & Security Rules

Login uses email & password credentials (`Remember me` is unchecked by default, and role switching inside the app requires re-authenticating with the target role's password):

| Role | Email | Password | Permissions |
|---|---|---|---|
| **Super Admin** | `admin@technova.com` | `Admin@123` | Full authority across employees, IT assets, software licenses, announcements, settings, and admin operations |
| **HR Manager** | `hr@technova.com` | `Hr@12345` | Employee management & payroll/leave HR operations only (blocked from IT assets/settings/announcements) |
| **IT Admin** | `it@technova.com` | `It@12345` | Full authority to manage & edit details of both **In Stock** and **employee-assigned IT assets**, repairs, kits, and licenses |
| **Eng. Manager** | `manager@technova.com` | `Manager@123` | Views own team & approves team leaves/reviews |
| **Employee** | `employee@technova.com` | `Employee@123` | `EMP-0007` (Riya Patel) — restricted strictly to viewing **own profile** and self-service modules (blocked from viewing other employees, directory, org chart, or reports) |

### Confirmation Workflows
- **Employee Detail / Salary Changes:** When HR or Super Admin edits another employee's details or salary, changes stay pending (`202`) and trigger a confirmation popup for that employee showing current vs. proposed values; changes apply only if the employee clicks **I Agree — Apply Changes**.
- **Employee Deletion:** Deleting an employee sends **no** confirmation popup to the employee. Instead, it sends an approval popup to the counterpart authority (**HR + Super Admin must both agree** before archiving).

---

## 5. Testing

```bash
# Run all Node.js Jest unit & integration tests (18 tests) + Python pytest suite (4 tests)
npm test
```

---

## 6. Uploading to GitHub

`.gitignore` is pre-configured to exclude `.env`, `node_modules/`, `data/*.db`, `uploads/*`, and Python caches.

### Option A — Drag & Drop in GitHub Web UI (No Git Commands Needed)
1. Open your GitHub repository → click **Add file → Upload files**.
2. Drag all files/folders from the clean `it-ems-github\it-ems` export folder directly into GitHub (89 clean source files, under GitHub's 100-file web upload limit).
3. Click **Commit changes**.

### Option B — Command Line (`git push`)
```bash
git add .
git commit -m "Initial commit: TechNova IT-EMS full-stack platform"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```
