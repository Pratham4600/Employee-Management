"""
Deterministic Demo Data Generator for IT-EMS (TechNova Solutions Pvt. Ltd.)
Uses Faker('en_IN') and random.seed(42) so Reset Demo Data always produces identical results.
"""
import json
import random
import sys
from datetime import date, datetime, timedelta
from faker import Faker


def generate_seed_payload(reference_date: date | None = None) -> dict:
    random.seed(42)
    fake = Faker("en_IN")
    Faker.seed(42)

    today = reference_date or date.today()
    now_iso = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    def fmt_date(d: date) -> str:
        return d.strftime("%Y-%m-%d")

    def rand_pan() -> str:
        letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
        return (
            "".join(random.choices(letters, k=3))
            + random.choice(["P", "C", "A"])
            + random.choice(letters)
            + f"{random.randint(1000, 9999)}"
            + random.choice(letters)
        )

    def rand_aadhaar() -> str:
        return f"{random.randint(2,9)}{random.randint(100,999)}{random.randint(1000,9999)}{random.randint(1000,9999)}"

    def rand_uan() -> str:
        return f"100{random.randint(100000000, 999999999)}"

    def rand_ifsc(bank_code: str) -> str:
        return f"{bank_code}0{random.randint(100000, 999999)}"

    def rand_phone() -> str:
        return f"+91 {random.choice(['98','99','97','96','94','90','88','79'])}{random.randint(10000000, 99999999)}"

    # 1. Roles & Permissions
    roles = [
        {"id": 1, "name": "super_admin", "display_name": "Super Admin", "description": "Full unrestricted system access"},
        {"id": 2, "name": "hr", "display_name": "HR", "description": "Full HR, payroll, attendance, leave and employee management"},
        {"id": 3, "name": "it_admin", "display_name": "IT Admin", "description": "Full IT assets, licenses, repairs and access management"},
        {"id": 4, "name": "manager", "display_name": "Manager", "description": "Team profile, leave approval, attendance and performance reviews"},
        {"id": 5, "name": "employee", "display_name": "Employee", "description": "Self-service portal for profile, payslips, leave and assets"},
    ]

    permissions = [
        ("employees.read_all", "employees", "View all employees"),
        ("employees.read_basic", "employees", "View basic employee directory"),
        ("employees.write", "employees", "Create/update/archive employees"),
        ("employees.salary_read", "payroll", "View employee salary and bank details"),
        ("employees.statutory_read", "employees", "Reveal PAN/Aadhaar/Passport"),
        ("assets.read", "assets", "View IT assets"),
        ("assets.write", "assets", "Manage IT assets, assignments and licenses"),
        ("payroll.manage", "payroll", "Run payroll and generate payslips"),
        ("leave.approve", "leave", "Approve or reject team leave requests"),
        ("attendance.manage", "attendance", "Manage attendance and regularisations"),
        ("performance.manage", "performance", "Manage review cycles and evaluations"),
        ("reports.view", "reports", "View and export analytical reports"),
        ("admin.settings", "admin", "Manage settings, audit logs and reset demo"),
    ]

    role_perm_map = {
        "super_admin": [p[0] for p in permissions],
        "hr": [
            "employees.read_all", "employees.read_basic", "employees.write",
            "employees.salary_read", "employees.statutory_read", "assets.read",
            "payroll.manage", "leave.approve", "attendance.manage",
            "performance.manage", "reports.view",
        ],
        "it_admin": ["employees.read_basic", "assets.read", "assets.write", "reports.view"],
        "manager": ["employees.read_basic", "assets.read", "leave.approve", "performance.manage", "reports.view"],
        "employee": ["employees.read_basic"],
    }

    # 2. Locations, Shifts, Departments, Designations
    locations = [
        {"id": 1, "name": "Vadodara HQ", "city": "Vadodara", "state": "Gujarat", "country": "India", "address": "14th Floor, Atlantis K10, Sarabhai Road, Vadodara 390007", "is_hq": 1},
        {"id": 2, "name": "Ahmedabad Tech Park", "city": "Ahmedabad", "state": "Gujarat", "country": "India", "address": "8th Floor, Mondeal Heights, SG Highway, Ahmedabad 380015", "is_hq": 0},
        {"id": 3, "name": "Pune Hinjewadi Center", "city": "Pune", "state": "Maharashtra", "country": "India", "address": "Phase 2, Rajiv Gandhi Infotech Park, Hinjewadi, Pune 411057", "is_hq": 0},
        {"id": 4, "name": "Bengaluru Koramangala Hub", "city": "Bengaluru", "state": "Karnataka", "country": "India", "address": "4th Block, 80 Feet Road, Koramangala, Bengaluru 560034", "is_hq": 0},
    ]

    shifts = [
        {"id": 1, "name": "General Day Shift", "start_time": "09:30", "end_time": "18:30", "grace_minutes": 15, "working_hours": 9, "weekly_off": "Saturday,Sunday"},
        {"id": 2, "name": "UK/EU Overlap Shift", "start_time": "13:00", "end_time": "22:00", "grace_minutes": 15, "working_hours": 9, "weekly_off": "Saturday,Sunday"},
        {"id": 3, "name": "US Support Rotational", "start_time": "18:30", "end_time": "03:30", "grace_minutes": 15, "working_hours": 9, "weekly_off": "Saturday,Sunday"},
    ]

    departments = [
        {"id": 1, "code": "MGMT", "name": "Management", "cost_center": "CC-100", "description": "Executive Leadership & Strategy"},
        {"id": 2, "code": "ENG", "name": "Engineering", "cost_center": "CC-200", "description": "Full-Stack & Product Software Engineering"},
        {"id": 3, "code": "QA", "name": "QA / Testing", "cost_center": "CC-210", "description": "Quality Assurance & Test Automation"},
        {"id": 4, "code": "DEVOPS", "name": "DevOps / Cloud", "cost_center": "CC-220", "description": "Cloud Infrastructure, SRE & CI/CD"},
        {"id": 5, "code": "DESIGN", "name": "UI/UX Design", "cost_center": "CC-230", "description": "Product Design & Visual Experience"},
        {"id": 6, "code": "DATA", "name": "Data / AI", "cost_center": "CC-240", "description": "Data Engineering, Analytics & ML"},
        {"id": 7, "code": "HR", "name": "HR", "cost_center": "CC-300", "description": "People Operations & Talent Acquisition"},
        {"id": 8, "code": "FIN", "name": "Finance & Accounts", "cost_center": "CC-310", "description": "Accounting, Compliance & Payroll"},
        {"id": 9, "code": "IT", "name": "IT Support / Admin", "cost_center": "CC-320", "description": "Enterprise IT, Security & Asset Operations"},
        {"id": 10, "code": "SALES", "name": "Sales & Business Dev", "cost_center": "CC-400", "description": "Enterprise Sales & Client Partnerships"},
        {"id": 11, "code": "INTERN", "name": "Interns", "cost_center": "CC-500", "description": "University Campus & Engineering Internships"},
        {"id": 12, "code": "SUP", "name": "Support", "cost_center": "CC-410", "description": "Customer Success & L2/L3 Technical Support"},
    ]

    # Designation specs (title, level, dept_id, min_ctc_lakhs, max_ctc_lakhs)
    designations_data = [
        ("Chief Executive Officer", "L8", 1, 100, 150),
        ("Chief Operating Officer", "L7", 1, 55, 80),
        ("Engineering Manager", "L6", 2, 30, 45),
        ("Tech Lead", "L5", 2, 22, 32),
        ("Senior Software Engineer", "L4", 2, 14, 22),
        ("Software Engineer", "L3", 2, 9, 14),
        ("Associate Software Engineer", "L1", 2, 4.5, 6),
        ("QA Lead", "L5", 3, 20, 28),
        ("Senior QA Engineer", "L4", 3, 12, 18),
        ("QA Engineer", "L2", 3, 6, 9),
        ("Automation Tester", "L3", 3, 9, 13),
        ("DevOps Lead", "L5", 4, 24, 32),
        ("DevOps Engineer", "L3", 4, 11, 16),
        ("Cloud Engineer", "L3", 4, 10, 15),
        ("Design Lead", "L5", 5, 22, 29),
        ("Senior UI/UX Designer", "L4", 5, 14, 20),
        ("UI/UX Designer", "L2", 5, 7, 10),
        ("Data Scientist", "L4", 6, 16, 22),
        ("ML Engineer", "L4", 6, 15, 21),
        ("Data Analyst", "L2", 6, 7, 10),
        ("HR Manager", "L6", 7, 26, 36),
        ("HR Executive", "L2", 7, 6, 8.5),
        ("Talent Acquisition Specialist", "L3", 7, 8, 12),
        ("Finance Manager", "L6", 8, 28, 38),
        ("Senior Accountant", "L3", 8, 9, 13),
        ("Payroll Executive", "L2", 8, 6, 8.5),
        ("IT Administrator", "L4", 9, 14, 19),
        ("System Administrator", "L3", 9, 9, 13),
        ("Network Engineer", "L2", 9, 6.5, 9),
        ("Sales Manager", "L6", 10, 28, 40),
        ("Business Development Executive", "L2", 10, 6.5, 9),
        ("Pre-Sales Consultant", "L4", 10, 14, 20),
        ("Software Intern", "L1", 11, 2.8, 3.6),
        ("Design Intern", "L1", 11, 2.4, 3.2),
        ("QA Intern", "L1", 11, 2.4, 3.2),
        ("Customer Support Lead", "L4", 12, 12, 17),
        ("Support Executive", "L2", 12, 5.5, 8.5),
    ]
    designations = []
    desig_by_title = {}
    for idx, (title, lvl, dept_id, min_l, max_l) in enumerate(designations_data, start=1):
        obj = {
            "id": idx,
            "title": title,
            "level": lvl,
            "department_id": dept_id,
            "min_ctc_paise": int(min_l * 100000 * 100),
            "max_ctc_paise": int(max_l * 100000 * 100),
        }
        designations.append(obj)
        desig_by_title[title] = obj

    # 3. Define 55 Employees Blueprint (exact fixed showcase positions + realistic distribution)
    # Roles & hierarchy:
    # EMP-0001: CEO (super_admin) -> admin@technova.com
    # EMP-0002: COO -> reports to EMP-0001
    # EMP-0003: Engineering Manager (manager@technova.com) -> reports to EMP-0002, manages team of 8+
    # EMP-0004: HR Manager (hr@technova.com) -> reports to EMP-0002
    # EMP-0005: IT Administrator (it@technova.com) -> reports to EMP-0002
    # EMP-0006: Engineering Manager 2 -> reports to EMP-0002
    # EMP-0007: Riya Patel (employee@technova.com) -> Senior Software Engineer, reports to EMP-0003, joined 2022-03-15, CTC 14,40,000
    avatar_colors = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#f43f5e"]

    fixed_employees = [
        # (emp_num, first, last, gender, dept_id, desig_title, emp_type, work_mode, loc_id, status, manager_id, doj, custom_ctc, demo_role, demo_email)
        (1, "Vikramaditya", "Desai", "Male", 1, "Chief Executive Officer", "Full-time", "On-site", 1, "Active", None, "2016-04-01", 12000000, "super_admin", "admin@technova.com"),
        (2, "Meera", "Nair", "Female", 1, "Chief Operating Officer", "Full-time", "Hybrid", 1, "Active", 1, "2017-01-15", 6800000, None, None),
        (3, "Aarav", "Mehta", "Male", 2, "Engineering Manager", "Full-time", "Hybrid", 1, "Active", 2, "2018-06-11", 3600000, "manager", "manager@technova.com"),
        (4, "Sneha", "Kulkarni", "Female", 7, "HR Manager", "Full-time", "On-site", 1, "Active", 2, "2019-02-04", 3000000, "hr", "hr@technova.com"),
        (5, "Rohan", "Sharma", "Male", 9, "IT Administrator", "Full-time", "On-site", 1, "Active", 2, "2019-08-19", 1650000, "it_admin", "it@technova.com"),
        (6, "Siddharth", "Joshi", "Male", 2, "Engineering Manager", "Full-time", "Hybrid", 3, "Active", 2, "2019-11-05", 3450000, None, None),
        (7, "Riya", "Patel", "Female", 2, "Senior Software Engineer", "Full-time", "Hybrid", 1, "Active", 3, "2022-03-15", 1440000, "employee", "employee@technova.com"),
    ]

    # Remaining 48 slots across departments to reach exactly 55:
    # Current counts: MGMT=2, ENG=3, HR=1, IT=1 (7 total)
    # Target counts (55): MGMT=2, ENG=19 (+16), QA=5 (+5), DEVOPS=4 (+4), DESIGN=4 (+4), DATA=4 (+4),
    #                     HR=3 (+2), FIN=3 (+3), IT=3 (+2), SALES=3 (+3), INTERN=3 (+3), SUP=2 (+2)
    # 7 + 16 + 5 + 4 + 4 + 4 + 2 + 3 + 2 + 3 + 3 + 2 = 55!
    role_slots = [
        # Engineering (+16)
        (2, "Tech Lead", "Full-time", "Hybrid", 1, "Active", 3),
        (2, "Tech Lead", "Full-time", "Hybrid", 3, "Active", 6),
        (2, "Senior Software Engineer", "Full-time", "Hybrid", 1, "Active", 3),
        (2, "Senior Software Engineer", "Full-time", "Remote", 4, "Active", 3),
        (2, "Senior Software Engineer", "Full-time", "Hybrid", 2, "Active", 6),
        (2, "Senior Software Engineer", "Full-time", "On-site", 1, "Active", 6),
        (2, "Senior Software Engineer", "Full-time", "Hybrid", 3, "On Notice", 6), # On Notice 1
        (2, "Software Engineer", "Full-time", "Hybrid", 1, "Active", 3),
        (2, "Software Engineer", "Full-time", "Remote", 4, "Active", 3),
        (2, "Software Engineer", "Full-time", "On-site", 1, "Active", 3),
        (2, "Software Engineer", "Full-time", "Hybrid", 2, "On Leave", 3), # On Leave 1
        (2, "Software Engineer", "Contract", "Remote", 3, "Active", 6),
        (2, "Software Engineer", "Full-time", "Hybrid", 1, "Resigned", 6), # Resigned 1 (keeps unreturned laptop!)
        (2, "Software Engineer", "Full-time", "On-site", 2, "Terminated", 6), # Terminated 1 (archived)
        (2, "Associate Software Engineer", "Full-time", "On-site", 1, "Active", 3), # Mid-onboarding 1 (joined recently)
        (2, "Associate Software Engineer", "Full-time", "Hybrid", 1, "Active", 6),
        # QA (+5)
        (3, "QA Lead", "Full-time", "Hybrid", 1, "Active", 2),
        (3, "Senior QA Engineer", "Full-time", "Hybrid", 1, "Active", 16),
        (3, "Automation Tester", "Full-time", "Remote", 3, "Active", 16),
        (3, "QA Engineer", "Full-time", "On-site", 1, "Active", 16),
        (3, "QA Engineer", "Contract", "Hybrid", 2, "On Notice", 16), # On Notice 2
        # DevOps (+4)
        (4, "DevOps Lead", "Full-time", "Hybrid", 1, "Active", 2),
        (4, "DevOps Engineer", "Full-time", "Remote", 4, "Active", 29),
        (4, "Cloud Engineer", "Full-time", "Hybrid", 1, "Active", 29), # Mid-onboarding 2
        (4, "DevOps Engineer", "Consultant", "Remote", 3, "Active", 29),
        # Design (+4)
        (5, "Design Lead", "Full-time", "Hybrid", 1, "Active", 2),
        (5, "Senior UI/UX Designer", "Full-time", "Hybrid", 4, "Active", 33),
        (5, "UI/UX Designer", "Full-time", "On-site", 1, "On Leave", 33), # On Leave 2
        (5, "UI/UX Designer", "Part-time", "Remote", 3, "Active", 33),
        # Data / AI (+4)
        (6, "Data Scientist", "Full-time", "Hybrid", 4, "Active", 2),
        (6, "ML Engineer", "Full-time", "Hybrid", 1, "Active", 37),
        (6, "ML Engineer", "Full-time", "Remote", 3, "Active", 37),
        (6, "Data Analyst", "Full-time", "On-site", 1, "Resigned", 37), # Resigned 2 (keeps unreturned laptop!)
        # HR (+2)
        (7, "Talent Acquisition Specialist", "Full-time", "On-site", 1, "Active", 4),
        (7, "HR Executive", "Full-time", "Hybrid", 1, "Active", 4),
        # Finance (+3)
        (8, "Finance Manager", "Full-time", "On-site", 1, "Active", 2),
        (8, "Senior Accountant", "Full-time", "On-site", 1, "Active", 43),
        (8, "Payroll Executive", "Full-time", "On-site", 2, "Active", 43),
        # IT Support (+2)
        (9, "System Administrator", "Full-time", "On-site", 1, "Active", 5),
        (9, "Network Engineer", "Full-time", "On-site", 2, "Active", 5),
        # Sales (+3)
        (10, "Sales Manager", "Full-time", "Hybrid", 4, "Active", 2),
        (10, "Pre-Sales Consultant", "Consultant", "Remote", 3, "Active", 48),
        (10, "Business Development Executive", "Full-time", "On-site", 1, "On Notice", 48), # On Notice 3
        # Interns (+3)
        (11, "Software Intern", "Intern", "On-site", 1, "Active", 3), # Mid-onboarding 3
        (11, "Design Intern", "Intern", "Hybrid", 1, "Active", 33),
        (11, "QA Intern", "Intern", "On-site", 2, "Active", 16),
        # Support (+2)
        (12, "Customer Support Lead", "Full-time", "On-site", 1, "Active", 2),
        (12, "Support Executive", "Contract", "On-site", 1, "Terminated", 54), # Terminated 2 (archived)
    ]

    # Wait: let's adjust manager indices carefully after assigning EMP-0008..EMP-0055!
    # Above, fixed_employees are 1..7.
    # Let's check index positions of leads in role_slots (which start at EMP-0008, index 0):
    # Slot 0 -> EMP-0008 (Tech Lead), Slot 16 -> EMP-0024 (QA Lead)? Let's verify exact emp IDs!
    # Fixed: 1..7.
    # role_slots index 0..15 -> EMP-0008..EMP-0023 (16 Engineering)
    # role_slots index 16..20 -> EMP-0024..EMP-0028 (5 QA, so QA Lead is 24!)
    # role_slots index 21..24 -> EMP-0029..EMP-0032 (4 DevOps, DevOps Lead is 29!)
    # role_slots index 25..28 -> EMP-0033..EMP-0036 (4 Design, Design Lead is 33!)
    # role_slots index 29..32 -> EMP-0037..EMP-0040 (4 Data, Data Scientist Lead is 37!)
    # role_slots index 33..34 -> EMP-0041..EMP-0042 (2 HR)
    # role_slots index 35..37 -> EMP-0043..EMP-0045 (3 Finance, Finance Manager is 43!)
    # role_slots index 38..39 -> EMP-0046..EMP-0047 (2 IT)
    # role_slots index 40..42 -> EMP-0048..EMP-0050 (3 Sales, Sales Manager is 48!)
    # role_slots index 43..45 -> EMP-0051..EMP-0053 (3 Interns)
    # role_slots index 46..47 -> EMP-0054..EMP-0055 (2 Support, Support Lead is 54!)
    # Look how clean our manager references above already are: 24? Let's fix 16 -> 24 for QA members!
    fixed_role_slots = []
    for idx, slot in enumerate(role_slots):
        dept_id, title, etype, wmode, loc_id, status, mgr_id = slot
        if mgr_id == 16:
            mgr_id = 24
        fixed_role_slots.append((dept_id, title, etype, wmode, loc_id, status, mgr_id))

    indian_first_male = [
        "Arjun", "Kabir", "Vivaan", "Aditya", "Reyansh", "Harsh", "Pranav", "Karan",
        "Nikhil", "Tanmay", "Manish", "Dev", "Yash", "Parth", "Dhruv", "Aniket",
        "Saurabh", "Gaurav", "Nitin", "Varun", "Kunal", "Rishabh", "Tushar", "Deepak",
        "Mihir", "Jay", "Bhavesh", "Darshan", "Chirag", "Tejas",
    ]
    indian_first_female = [
        "Ananya", "Priya", "Kavya", "Diya", "Isha", "Neha", "Pooja", "Shruti",
        "Tanvi", "Aishwarya", "Nandini", "Aditi", "Roshni", "Mansi", "Kruti", "Hetal",
        "Foram", "Jinal", "Swati", "Pallavi", "Rashmi", "Komal", "Vidhi", "Nidhi",
    ]
    indian_last_names = [
        "Patel", "Shah", "Desai", "Mehta", "Joshi", "Kulkarni", "Deshmukh", "Nair",
        "Iyer", "Menon", "Rao", "Reddy", "Sharma", "Verma", "Gupta", "Agarwal",
        "Bhatt", "Trivedi", "Solanki", "Chauhan", "Prajapati", "Modi", "Parekh", "Amin",
        "Kapoor", "Malhotra", "Srinivasan", "Chatterjee", "Banerjee", "Sheth",
    ]

    city_data = {
        1: ("Vadodara", "Gujarat", "390007"),
        2: ("Ahmedabad", "Gujarat", "380015"),
        3: ("Pune", "Maharashtra", "411057"),
        4: ("Bengaluru", "Karnataka", "560034"),
    }
    blood_groups = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"]
    banks = [
        ("HDFC Bank", "HDFC", "Alkapuri Branch"),
        ("ICICI Bank", "ICIC", "Race Course Road Branch"),
        ("State Bank of India", "SBIN", "Sayajigunj Branch"),
        ("Axis Bank", "UTIB", "SG Highway Branch"),
        ("Kotak Mahindra Bank", "KKBK", "MG Road Branch"),
    ]

    employees = []
    users = []
    addresses = []
    emergency_contacts = []
    dependents = []
    education_rows = []
    experience_rows = []
    statutory_rows = []
    bank_rows = []

    used_emails = set()

    def build_employee(emp_id, first, last, gender, dept_id, desig_title, etype, wmode, loc_id, status, mgr_id, doj_date, custom_ctc_inr=None, demo_role=None, demo_email=None):
        emp_code = f"EMP-{emp_id:04d}"
        base_email = f"{first.lower()}.{last.lower()}@technova.com".replace(" ", "")
        work_email = base_email
        counter = 2
        while work_email in used_emails:
            work_email = f"{first.lower()}.{last.lower()}{counter}@technova.com"
            counter += 1
        used_emails.add(work_email)

        login_email = demo_email or work_email
        if demo_email:
            used_emails.add(demo_email)

        desig = desig_by_title[desig_title]
        dob_year = today.year - random.randint(23, 52) if etype != "Intern" else today.year - random.randint(20, 23)
        dob_month = random.randint(1, 12)
        dob_day = random.randint(1, 28)

        # Ensure at least 4 birthdays & 3 work anniversaries within next 30 days
        if emp_id in (7, 10, 18, 26, 35):
            b_target = today + timedelta(days=(emp_id * 4) % 27 + 2)
            dob_month, dob_day = b_target.month, b_target.day

        dob_date = date(dob_year, dob_month, dob_day)

        if emp_id in (11, 20, 30, 42):
            anniv_target = today + timedelta(days=(emp_id * 3) % 25 + 3)
            doj_date = date(random.randint(2019, 2023), anniv_target.month, min(anniv_target.day, 28))

        prob_end = doj_date + timedelta(days=180)
        conf_date = prob_end if prob_end <= today else None

        notice_date = None
        lwd = None
        deleted_at = None
        if status == "On Notice":
            notice_date = fmt_date(today - timedelta(days=random.randint(10, 35)))
            lwd = fmt_date(today + timedelta(days=random.randint(15, 45)))
        elif status == "Resigned":
            notice_date = fmt_date(today - timedelta(days=75))
            lwd = fmt_date(today - timedelta(days=random.randint(5, 18)))
        elif status == "Terminated":
            notice_date = fmt_date(today - timedelta(days=40))
            lwd = fmt_date(today - timedelta(days=random.randint(8, 20)))
            deleted_at = fmt_date(today - timedelta(days=5)) + " 18:00:00"

        city, state, pin = city_data[loc_id]
        bench_status = "N/A"
        if dept_id in (2, 3, 4, 5, 6):
            bench_status = "On Project"

        emp_obj = {
            "id": emp_id,
            "emp_code": emp_code,
            "first_name": first,
            "middle_name": None,
            "last_name": last,
            "display_name": f"{first} {last}",
            "dob": fmt_date(dob_date),
            "gender": gender,
            "marital_status": random.choice(["Single", "Married"]) if (today.year - dob_year) > 25 else "Single",
            "blood_group": random.choice(blood_groups),
            "nationality": "Indian",
            "personal_email": f"{first.lower()}.{last.lower()}{random.randint(10,99)}@gmail.com",
            "personal_phone": rand_phone(),
            "work_email": work_email,
            "work_phone": rand_phone(),
            "avatar_url": None,
            "avatar_color": avatar_colors[emp_id % len(avatar_colors)],
            "doj": fmt_date(doj_date),
            "probation_end_date": fmt_date(prob_end),
            "confirmation_date": fmt_date(conf_date) if conf_date else None,
            "department_id": dept_id,
            "designation_id": desig["id"],
            "job_level": desig["level"],
            "employment_type": etype,
            "work_mode": wmode,
            "location_id": loc_id,
            "desk_number": f"{city[:3].upper()}-F{random.randint(1,4)}-{random.randint(10,99)}" if wmode != "Remote" else None,
            "reporting_manager_id": mgr_id,
            "hr_partner_id": 4,
            "status": status,
            "shift_id": 1 if dept_id != 12 else 2,
            "weekly_off": "Saturday,Sunday",
            "notice_date": notice_date,
            "last_working_day": lwd,
            "bench_status": bench_status,
            "bio": f"{desig_title} at TechNova Solutions specializing in modern enterprise delivery.",
            "deleted_at": deleted_at,
            "_ctc_inr": custom_ctc_inr or int(random.randint(desig["min_ctc_paise"] // 100, desig["max_ctc_paise"] // 100) / 10000) * 10000,
        }
        employees.append(emp_obj)

        role_name = demo_role or ("manager" if emp_id in (6, 24, 29, 33, 37, 43, 48, 54) else "employee")
        role_id = {"super_admin": 1, "hr": 2, "it_admin": 3, "manager": 4, "employee": 5}[role_name]
        plain_pw = {
            "super_admin": "Admin@123",
            "hr": "Hr@12345",
            "it_admin": "It@12345",
            "manager": "Manager@123",
            "employee": "Employee@123" if demo_email == "employee@technova.com" else "Welcome@123",
        }[role_name] if demo_email else "Welcome@123"

        users.append({
            "id": emp_id,
            "email": login_email,
            "plain_password": plain_pw,
            "role_id": role_id,
            "employee_id": emp_id,
            "is_active": 0 if status in ("Resigned", "Terminated") else 1,
            "deleted_at": deleted_at,
        })

        street = fake.street_address().replace("\n", ", ")
        addresses.append({
            "employee_id": emp_id, "address_type": "Current",
            "line1": street[:120], "line2": f"Near {fake.city()} Circle",
            "city": city, "state": state, "country": "India", "pin_code": pin,
        })
        addresses.append({
            "employee_id": emp_id, "address_type": "Permanent",
            "line1": f"{random.randint(10, 299)}, Shanti Nagar Society", "line2": "Opp. City Garden",
            "city": city, "state": state, "country": "India", "pin_code": pin,
        })

        emergency_contacts.append({
            "employee_id": emp_id,
            "name": f"{random.choice(indian_first_male if gender=='Female' else indian_first_female)} {last}",
            "relation": random.choice(["Spouse", "Father", "Mother", "Sibling"]),
            "phone": rand_phone(),
            "is_primary": 1,
        })

        if emp_obj["marital_status"] == "Married":
            dependents.append({
                "employee_id": emp_id,
                "name": f"{random.choice(indian_first_female if gender=='Male' else indian_first_male)} {last}",
                "relation": "Spouse",
                "dob": fmt_date(date(dob_year + random.randint(-2, 3), random.randint(1, 12), random.randint(1, 28))),
            })

        degree = random.choice(["B.Tech Computer Science", "B.E. Information Technology", "MCA", "M.Tech Software Systems", "B.Des Product Design", "MBA HR"])
        if dept_id == 7:
            degree = "MBA Human Resources"
        elif dept_id == 8:
            degree = random.choice(["B.Com", "CA Inter", "MBA Finance"])
        elif dept_id == 5:
            degree = "B.Des Interaction Design"
        education_rows.append({
            "employee_id": emp_id,
            "degree": degree,
            "institute": random.choice(["MS University Baroda", "Nirma University", "DAIICT Gandhinagar", "NIT Surat", "COEP Pune", "RVCE Bengaluru"]),
            "passing_year": dob_year + 22,
            "grade": f"{round(random.uniform(7.2, 9.4), 2)} CGPA",
        })

        if doj_date.year >= 2020 and etype != "Intern":
            experience_rows.append({
                "employee_id": emp_id,
                "company_name": random.choice(["Infosys Ltd.", "TCS", "Wipro Technologies", "Persistent Systems", "Cybage Software", "TatvaSoft"]),
                "role_title": "Software Engineer" if dept_id in (2,3,4) else "Analyst",
                "from_date": fmt_date(doj_date - timedelta(days=900)),
                "to_date": fmt_date(doj_date - timedelta(days=20)),
                "reason_for_leaving": "Career Growth",
            })

        pan = rand_pan()
        aadhaar = rand_aadhaar()
        passport = f"{random.choice('ABCDEFGH')}{random.randint(1000000, 9999999)}"
        statutory_rows.append({
            "employee_id": emp_id,
            "pan_plain": pan,
            "pan_masked": f"XXXXX{pan[5:]}",
            "aadhaar_plain": aadhaar,
            "aadhaar_masked": f"XXXX-XXXX-{aadhaar[-4:]}",
            "uan": rand_uan(),
            "esi_number": f"ESI{random.randint(1000000000, 9999999999)}" if emp_obj["_ctc_inr"] < 600000 else None,
            "passport_plain": passport,
            "passport_masked": f"XXX{passport[-4:]}",
            "passport_expiry": fmt_date(today + timedelta(days=45 if emp_id in (12, 22) else random.randint(200, 2200))),
        })

        b_name, b_code, b_branch = random.choice(banks)
        acct_num = f"{random.randint(100000000000, 999999999999)}"
        bank_rows.append({
            "employee_id": emp_id,
            "account_holder": f"{first} {last}",
            "bank_name": b_name,
            "account_plain": acct_num,
            "account_masked": f"XXXXXXXX{acct_num[-4:]}",
            "ifsc_code": rand_ifsc(b_code),
            "branch_name": b_branch,
        })

    # Build fixed 7
    for (enum, first, last, gender, dept_id, desig_title, etype, wmode, loc_id, status, mgr_id, doj_str, custom_ctc, demo_role, demo_email) in fixed_employees:
        build_employee(enum, first, last, gender, dept_id, desig_title, etype, wmode, loc_id, status, mgr_id, date.fromisoformat(doj_str), custom_ctc, demo_role, demo_email)

    # Build remaining 48
    for idx, (dept_id, desig_title, etype, wmode, loc_id, status, mgr_id) in enumerate(fixed_role_slots, start=8):
        gender = "Female" if (idx % 5 in (0, 2)) else "Male"
        first = random.choice(indian_first_female if gender == "Female" else indian_first_male)
        last = random.choice(indian_last_names)
        if idx in (22, 31, 51):  # 3 mid-onboarding recent joiners
            doj = today - timedelta(days=random.randint(3, 18))
        elif etype == "Intern":
            doj = today - timedelta(days=random.randint(15, 90))
        else:
            doj = date(random.randint(2018, 2025), random.randint(1, 12), random.randint(1, 28))
            if doj > today - timedelta(days=45):
                doj = today - timedelta(days=60)
        build_employee(idx, first, last, gender, dept_id, desig_title, etype, wmode, loc_id, status, mgr_id, doj)

    # Mark 5 engineers/QA/Design on bench
    bench_emp_ids = [15, 19, 26, 36, 40]
    for e in employees:
        if e["id"] in bench_emp_ids:
            e["bench_status"] = "On Bench"

    # 4. Salary Structures, Revisions, Payroll Runs (6 past Paid + current Draft), Loans, Reimbursements
    salary_structures = []
    salary_components = []
    salary_revisions = []
    struct_id_seq = 1

    def compute_salary_split(annual_ctc_inr: int):
        annual_paise = annual_ctc_inr * 100
        employer_pf_yr = min(int(annual_paise * 0.048), 21600 * 100)
        gratuity_yr = int(annual_paise * 0.021)
        insurance_yr = 18000 * 100
        gross_yr = annual_paise - employer_pf_yr - gratuity_yr - insurance_yr
        monthly_gross = gross_yr // 12

        basic = int(monthly_gross * 0.45)
        hra = int(basic * 0.40)
        conveyance = 1600 * 100
        medical = 1250 * 100
        lta = int(monthly_gross * 0.05)
        variable = int(monthly_gross * 0.06)
        special = max(0, monthly_gross - (basic + hra + conveyance + medical + lta + variable))
        monthly_gross = basic + hra + conveyance + medical + lta + variable + special

        emp_pf = min(int(basic * 0.12), 1800 * 100)
        pt = 200 * 100 if monthly_gross > 12000 * 100 else 0
        # Simple Indian New Regime slab monthly TDS estimate
        taxable_yr = max(0, annual_ctc_inr - 75000)
        if taxable_yr <= 700000:
            tds_yr = 0
        elif taxable_yr <= 1200000:
            tds_yr = int((taxable_yr - 700000) * 0.10)
        elif taxable_yr <= 1600000:
            tds_yr = 50000 + int((taxable_yr - 1200000) * 0.15)
        elif taxable_yr <= 2400000:
            tds_yr = 110000 + int((taxable_yr - 1600000) * 0.20)
        else:
            tds_yr = 270000 + int((taxable_yr - 2400000) * 0.30)
        tds = (tds_yr * 100) // 12

        total_ded = emp_pf + pt + tds
        monthly_net = monthly_gross - total_ded

        earnings = [
            ("Basic Salary", basic),
            ("House Rent Allowance (HRA)", hra),
            ("Special Allowance", special),
            ("Conveyance Allowance", conveyance),
            ("Medical Allowance", medical),
            ("Leave Travel Allowance (LTA)", lta),
            ("Variable / Performance Pay", variable),
        ]
        deductions = [
            ("Provident Fund (Employee)", emp_pf),
            ("Professional Tax (PT)", pt),
            ("Income Tax (TDS)", tds),
        ]
        return {
            "annual_ctc_paise": annual_paise,
            "monthly_gross_paise": monthly_gross,
            "monthly_net_paise": monthly_net,
            "employer_pf_paise": employer_pf_yr // 12,
            "gratuity_paise": gratuity_yr // 12,
            "insurance_paise": insurance_yr // 12,
            "earnings": earnings,
            "deductions": deductions,
        }

    emp_salary_map = {}
    for emp in employees:
        eid = emp["id"]
        split = compute_salary_split(emp["_ctc_inr"])
        emp_salary_map[eid] = split
        doj = date.fromisoformat(emp["doj"])
        rev_count = 2 if eid == 7 else (random.randint(1, 2) if (eid % 5 != 0 and doj < today - timedelta(days=400)) else 0)
        eff_date = fmt_date(doj)

        if rev_count > 0:
            curr_ctc = emp["_ctc_inr"]
            revs = []
            for r in range(rev_count):
                hike = random.choice([10, 12, 15, 18, 20])
                old_ctc = int(curr_ctc / (1 + hike / 100.0) / 1000) * 1000
                rev_d = today - timedelta(days=365 * (r + 1) - random.randint(-20, 20))
                if rev_d <= doj:
                    rev_d = doj + timedelta(days=180)
                revs.append({
                    "employee_id": eid,
                    "effective_date": fmt_date(rev_d),
                    "old_ctc_paise": old_ctc * 100,
                    "new_ctc_paise": curr_ctc * 100,
                    "hike_pct": round(((curr_ctc - old_ctc) / old_ctc) * 100, 1),
                    "reason": random.choice(["Annual Appraisal", "Promotion & Merit Hike", "Market Correction"]),
                    "approved_by": 1 if eid <= 6 else 4,
                })
                curr_ctc = old_ctc
            revs.reverse()
            salary_revisions.extend(revs)
            eff_date = revs[-1]["effective_date"]

        sid = struct_id_seq
        struct_id_seq += 1
        salary_structures.append({
            "id": sid,
            "employee_id": eid,
            "effective_from": eff_date,
            "annual_ctc_paise": split["annual_ctc_paise"],
            "monthly_gross_paise": split["monthly_gross_paise"],
            "monthly_net_paise": split["monthly_net_paise"],
            "employer_pf_paise": split["employer_pf_paise"],
            "gratuity_paise": split["gratuity_paise"],
            "insurance_paise": split["insurance_paise"],
            "is_current": 1,
        })
        for name, amt in split["earnings"]:
            salary_components.append({"structure_id": sid, "name": name, "component_type": "Earning", "monthly_amount_paise": amt, "annual_amount_paise": amt * 12, "is_taxable": 1})
        for name, amt in split["deductions"]:
            salary_components.append({"structure_id": sid, "name": name, "component_type": "Deduction", "monthly_amount_paise": amt, "annual_amount_paise": amt * 12, "is_taxable": 0})

    # Loans (4 active) & Reimbursements (8)
    loans_advances = [
        {"employee_id": 12, "loan_type": "Emergency Loan", "principal_paise": 12000000, "emi_paise": 1000000, "remaining_paise": 6000000, "start_date": fmt_date(today - timedelta(days=180)), "tenure_months": 12, "status": "Active", "approved_by": 4, "reason": "Medical family emergency"},
        {"employee_id": 19, "loan_type": "Salary Advance", "principal_paise": 4500000, "emi_paise": 1500000, "remaining_paise": 1500000, "start_date": fmt_date(today - timedelta(days=60)), "tenure_months": 3, "status": "Active", "approved_by": 4, "reason": "Relocation deposit"},
        {"employee_id": 27, "loan_type": "Laptop Loan", "principal_paise": 6000000, "emi_paise": 500000, "remaining_paise": 3500000, "start_date": fmt_date(today - timedelta(days=150)), "tenure_months": 12, "status": "Active", "approved_by": 4, "reason": "Personal workstation upgrade"},
        {"employee_id": 34, "loan_type": "Salary Advance", "principal_paise": 3000000, "emi_paise": 1000000, "remaining_paise": 2000000, "start_date": fmt_date(today - timedelta(days=30)), "tenure_months": 3, "status": "Active", "approved_by": 4, "reason": "House shifting advance"},
    ]
    loan_emi_by_emp = {l["employee_id"]: l["emi_paise"] for l in loans_advances}

    reimbursements = [
        {"employee_id": 7, "category": "Internet", "amount_paise": 149900, "claim_date": fmt_date(today - timedelta(days=12)), "description": "Fiber broadband monthly WFH bill", "status": "Approved", "reviewed_by": 4},
        {"employee_id": 7, "category": "Certification", "amount_paise": 1250000, "claim_date": fmt_date(today - timedelta(days=3)), "description": "AWS Solutions Architect renewal exam fee", "status": "Pending", "reviewed_by": None},
        {"employee_id": 10, "category": "Travel", "amount_paise": 845000, "claim_date": fmt_date(today - timedelta(days=5)), "description": "Client visit Vadodara-Mumbai rail & cab", "status": "Pending", "reviewed_by": None},
        {"employee_id": 14, "category": "Meal", "amount_paise": 230000, "claim_date": fmt_date(today - timedelta(days=18)), "description": "Release deployment late night team dinner", "status": "Paid", "reviewed_by": 4},
        {"employee_id": 29, "category": "Certification", "amount_paise": 2400000, "claim_date": fmt_date(today - timedelta(days=25)), "description": "CKA Kubernetes certification fee", "status": "Paid", "reviewed_by": 4},
        {"employee_id": 48, "category": "Travel", "amount_paise": 1620000, "claim_date": fmt_date(today - timedelta(days=4)), "description": "Bengaluru client demo flight & stay", "status": "Pending", "reviewed_by": None},
        {"employee_id": 33, "category": "Internet", "amount_paise": 119900, "claim_date": fmt_date(today - timedelta(days=9)), "description": "Monthly home broadband", "status": "Approved", "reviewed_by": 4},
        {"employee_id": 5, "category": "Medical", "amount_paise": 420000, "claim_date": fmt_date(today - timedelta(days=2)), "description": "Annual health checkup", "status": "Pending", "reviewed_by": None},
    ]

    # Payroll runs: 6 past months (Paid) + current month (Draft)
    payroll_runs = []
    payslips = []
    payslip_items = []
    payslip_seq = 1

    def shift_month(base_d: date, offset_months: int) -> date:
        m = base_d.month - 1 + offset_months
        y = base_d.year + m // 12
        m = m % 12 + 1
        return date(y, m, 1)

    for m_offset in range(-6, 1):
        m_date = shift_month(today, m_offset)
        m_key = m_date.strftime("%Y-%m")
        m_label = m_date.strftime("%B %Y")
        is_current = m_offset == 0
        run_status = "Draft" if is_current else "Paid"
        run_id = m_offset + 7

        total_gross = 0
        total_ded = 0
        total_net = 0
        emp_count = 0

        for emp in employees:
            eid = emp["id"]
            if emp["status"] == "Terminated" and m_offset > -1:
                continue
            if date.fromisoformat(emp["doj"]) > m_date.replace(day=28):
                continue

            split = emp_salary_map[eid]
            working_days = 22
            lop_days = 1.0 if (eid % 11 == 0 and m_offset in (-2, -4)) else 0.0
            paid_days = working_days - lop_days
            ratio = paid_days / working_days

            gross = int(split["monthly_gross_paise"] * ratio)
            bonus = 1500000 if (m_offset == -1 and eid in (7, 8, 17, 29)) else 0
            reimb = 149900 if (m_offset == -1 and eid == 7) else 0
            emi = loan_emi_by_emp.get(eid, 0) if m_offset >= -3 else 0

            pf = split["deductions"][0][1]
            pt = split["deductions"][1][1]
            tds = split["deductions"][2][1]
            ded = pf + pt + tds + emi
            net = gross + bonus + reimb - ded

            total_gross += gross + bonus + reimb
            total_ded += ded
            total_net += net
            emp_count += 1

            pid = payslip_seq
            payslip_seq += 1
            payslips.append({
                "id": pid,
                "payroll_run_id": run_id,
                "employee_id": eid,
                "month_key": m_key,
                "working_days": working_days,
                "paid_days": paid_days,
                "lop_days": lop_days,
                "gross_paise": gross,
                "total_deductions_paise": ded,
                "bonus_paise": bonus,
                "reimbursement_paise": reimb,
                "loan_emi_paise": emi,
                "net_paise": net,
                "ytd_gross_paise": (gross * (m_offset + 7)),
                "ytd_tax_paise": (tds * (m_offset + 7)),
                "status": run_status,
            })
            for cname, camt in split["earnings"]:
                payslip_items.append({"payslip_id": pid, "name": cname, "item_type": "Earning", "amount_paise": int(camt * ratio)})
            if bonus:
                payslip_items.append({"payslip_id": pid, "name": "Spot Performance Bonus", "item_type": "Earning", "amount_paise": bonus})
            if reimb:
                payslip_items.append({"payslip_id": pid, "name": "Reimbursement Payout", "item_type": "Earning", "amount_paise": reimb})
            for cname, camt in split["deductions"]:
                payslip_items.append({"payslip_id": pid, "name": cname, "item_type": "Deduction", "amount_paise": camt})
            if emi:
                payslip_items.append({"payslip_id": pid, "name": "Loan / Advance EMI", "item_type": "Deduction", "amount_paise": emi})

        payroll_runs.append({
            "id": run_id,
            "month_key": m_key,
            "month_label": m_label,
            "status": run_status,
            "total_employees": emp_count,
            "total_gross_paise": total_gross,
            "total_deductions_paise": total_ded,
            "total_net_paise": total_net,
            "processed_by": None if is_current else 4,
            "processed_at": None if is_current else fmt_date(m_date.replace(day=28)) + " 16:30:00",
            "paid_at": None if is_current else fmt_date(shift_month(m_date, 1)) + " 10:00:00",
            "notes": "Pending monthly payroll review & lock" if is_current else f"Processed and disbursed for {m_label}",
        })

    # 5. IT Assets (~110+ assets covering all categories, Riya Patel AST-00112 showcase, history, repairs, stock, licenses)
    asset_categories = [
        {"id": 1, "name": "Laptop", "prefix": "AST", "icon": "bi-laptop", "description": "Enterprise laptops & MacBooks"},
        {"id": 2, "name": "Desktop / PC", "prefix": "DSK", "icon": "bi-pc-display", "description": "Workstations and desktop towers"},
        {"id": 3, "name": "Monitor", "prefix": "MON", "icon": "bi-display", "description": "External LCD/IPS displays"},
        {"id": 4, "name": "Peripherals", "prefix": "PER", "icon": "bi-keyboard", "description": "Keyboards, mice, headsets, webcams"},
        {"id": 5, "name": "Mobile / Tablet", "prefix": "MOB", "icon": "bi-phone", "description": "QA & mobile test devices"},
        {"id": 6, "name": "Networking", "prefix": "NET", "icon": "bi-router", "description": "Routers, hotspots and dongles"},
        {"id": 7, "name": "Accessories", "prefix": "ACC", "icon": "bi-usb-drive", "description": "Docking stations, hubs, external drives"},
        {"id": 8, "name": "ID & Access", "prefix": "IDC", "icon": "bi-person-badge", "description": "RFID office access cards"},
    ]

    category_fields = [
        (1, "processor", "Processor", "text", None, 1),
        (1, "generation", "Generation", "text", None, 0),
        (1, "cores", "CPU Cores", "number", None, 0),
        (1, "ram", "RAM Size & Type", "text", None, 1),
        (1, "storage", "Storage", "text", None, 1),
        (1, "gpu", "Graphics / GPU", "text", None, 0),
        (1, "display", "Display", "text", None, 0),
        (1, "os", "Operating System", "text", None, 1),
        (1, "battery_health", "Battery Health %", "number", None, 0),
        (1, "mac_address", "MAC Address", "text", None, 0),
        (1, "hostname", "Hostname", "text", None, 0),
        (1, "disk_encryption", "Disk Encryption", "select", "BitLocker ON,FileVault ON,OFF", 0),
        (1, "edr_installed", "Antivirus / EDR", "text", None, 0),
        (1, "charger_included", "Charger Included", "boolean", None, 0),
        (1, "bag_included", "Laptop Bag Included", "boolean", None, 0),
        (2, "processor", "Processor", "text", None, 1),
        (2, "ram", "RAM", "text", None, 1),
        (2, "storage", "Storage", "text", None, 1),
        (2, "gpu", "GPU", "text", None, 0),
        (2, "motherboard", "Motherboard", "text", None, 0),
        (2, "psu", "PSU", "text", None, 0),
        (2, "os", "OS", "text", None, 1),
        (2, "hostname", "Hostname", "text", None, 0),
        (2, "ip_address", "Static IP", "text", None, 0),
        (3, "size", "Screen Size", "text", None, 1),
        (3, "resolution", "Resolution", "text", None, 1),
        (3, "panel_type", "Panel Type", "select", "IPS,VA,TN,OLED", 0),
        (3, "ports", "Ports", "text", None, 0),
        (4, "peripheral_type", "Type", "select", "Keyboard,Mouse,Headset,Webcam,Combo", 1),
        (4, "connection", "Connection", "select", "Wireless / Bluetooth,Logi Bolt / Unifying,Wired USB", 1),
        (5, "os", "OS & Version", "text", None, 1),
        (5, "imei", "IMEI Number", "text", None, 1),
        (5, "storage", "Storage", "text", None, 1),
        (6, "device_type", "Device Type", "select", "4G/5G Dongle,Wi-Fi Router,Firewall", 1),
        (6, "sim_plan", "SIM / Carrier", "text", None, 0),
        (7, "accessory_type", "Accessory Type", "select", "Docking Station,USB-C Hub,External SSD,Adapter", 1),
        (8, "rfid_number", "RFID Card Number", "text", None, 1),
    ]

    laptop_profiles = {
        "dev": [
            ("Dell", "Latitude 5440", {"processor": "Intel Core i7-1355U", "generation": "13th Gen", "cores": 10, "ram": "16 GB DDR4", "storage": "512 GB NVMe SSD", "gpu": "Intel Iris Xe", "display": '14" FHD IPS', "os": "Windows 11 Pro", "battery_health": 94, "disk_encryption": "BitLocker ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 82000),
            ("Lenovo", "ThinkPad T14 Gen 4", {"processor": "AMD Ryzen 7 PRO 7840U", "generation": "7040 Series", "cores": 8, "ram": "32 GB DDR5", "storage": "1 TB NVMe SSD", "gpu": "AMD Radeon 780M", "display": '14" WUXGA', "os": "Windows 11 Pro", "battery_health": 97, "disk_encryption": "BitLocker ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 118000),
            ("Apple", 'MacBook Pro 14" M3', {"processor": "Apple M3 Pro", "generation": "M3", "cores": 11, "ram": "18 GB Unified", "storage": "512 GB SSD", "gpu": "14-core Apple GPU", "display": '14.2" Liquid Retina XDR', "os": "macOS Sequoia 15.1", "battery_health": 98, "disk_encryption": "FileVault ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 189000),
        ],
        "ml": [
            ("Dell", "XPS 15 9530", {"processor": "Intel Core i9-13900H", "generation": "13th Gen", "cores": 14, "ram": "32 GB DDR5", "storage": "1 TB NVMe SSD", "gpu": "NVIDIA RTX 4060 8GB", "display": '15.6" OLED 3.5K', "os": "Ubuntu 24.04 / Win 11 Dual", "battery_health": 92, "disk_encryption": "BitLocker ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 215000),
            ("Lenovo", "Legion Pro 5", {"processor": "Intel Core i7-13700HX", "generation": "13th Gen", "cores": 16, "ram": "32 GB DDR5", "storage": "1 TB NVMe SSD", "gpu": "NVIDIA RTX 4070 8GB", "display": '16" WQXGA 165Hz', "os": "Windows 11 Pro", "battery_health": 91, "disk_encryption": "BitLocker ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 178000),
        ],
        "design": [
            ("Apple", 'MacBook Pro 14" M3 Pro', {"processor": "Apple M3 Pro", "generation": "M3", "cores": 12, "ram": "18 GB Unified", "storage": "1 TB SSD", "gpu": "18-core Apple GPU", "display": '14.2" Liquid Retina XDR', "os": "macOS Sequoia 15.1", "battery_health": 99, "disk_encryption": "FileVault ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 199000),
        ],
        "standard": [
            ("HP", "EliteBook 840 G9", {"processor": "Intel Core i5-1245U", "generation": "12th Gen", "cores": 10, "ram": "16 GB DDR5", "storage": "512 GB NVMe SSD", "gpu": "Intel Iris Xe", "display": '14" FHD Anti-Glare', "os": "Windows 11 Pro", "battery_health": 90, "disk_encryption": "BitLocker ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 74000),
            ("Apple", "MacBook Air M2", {"processor": "Apple M2", "generation": "M2", "cores": 8, "ram": "16 GB Unified", "storage": "256 GB SSD", "gpu": "8-core Apple GPU", "display": '13.6" Liquid Retina', "os": "macOS Sonoma 14.6", "battery_health": 95, "disk_encryption": "FileVault ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 99000),
        ],
        "old": [
            ("Dell", "Latitude 5400", {"processor": "Intel Core i5-8365U", "generation": "8th Gen", "cores": 4, "ram": "8 GB DDR4", "storage": "256 GB SSD", "gpu": "Intel UHD 620", "display": '14" HD', "os": "Windows 10 Pro", "battery_health": 64, "disk_encryption": "BitLocker ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": False}, 56000),
            ("HP", "ProBook 440 G7", {"processor": "Intel Core i5-10210U", "generation": "10th Gen", "cores": 4, "ram": "8 GB DDR4", "storage": "256 GB SSD", "gpu": "Intel UHD", "display": '14" FHD', "os": "Windows 11 Pro", "battery_health": 71, "disk_encryption": "BitLocker ON", "edr_installed": "CrowdStrike Falcon", "charger_included": True, "bag_included": True}, 58000),
        ],
    }

    assets = []
    asset_assignments = []
    asset_tickets = []
    asset_maintenance = []
    asset_seq = 1

    def rand_mac():
        return ":".join(f"{random.randint(0,255):02X}" for _ in range(6))

    def next_code(prefix="AST", override_num=None):
        nonlocal asset_seq
        num = override_num if override_num else asset_seq
        if not override_num:
            asset_seq += 1
        return f"{prefix}-{num:05d}"

    # Reserve AST-00112 explicitly for Riya Patel's Dell Latitude 5440!
    riya_laptop_id = 1
    riya_laptop_cfg = {
        "processor": "Intel Core i7-1355U", "generation": "13th Gen", "cores": 10,
        "ram": "16 GB DDR4", "storage": "512 GB NVMe SSD", "gpu": "Intel Iris Xe",
        "display": '14" FHD IPS', "os": "Windows 11 Pro 23H2", "battery_health": 94,
        "mac_address": "D4:54:8B:92:4A:1C", "hostname": "TN-EMP0007-LAT",
        "disk_encryption": "BitLocker ON", "edr_installed": "CrowdStrike Falcon",
        "charger_included": True, "bag_included": True,
    }
    assets.append({
        "id": riya_laptop_id,
        "asset_code": "AST-00112",
        "category_id": 1,
        "brand": "Dell",
        "model": "Latitude 5440",
        "serial_number": "DL5440X92K",
        "asset_tag": "TN-LAP-0112",
        "purchase_date": "2022-03-02",
        "purchase_price_paise": 8200000,
        "vendor": "Dell Authorized Partner - Horizon IT Vadodara",
        "invoice_number": "INV-2022-0312",
        "warranty_start": "2022-03-02",
        "warranty_end": fmt_date(today + timedelta(days=340)),
        "amc_details": "Dell ProSupport Plus Extended",
        "condition": "Good",
        "status": "Assigned",
        "location_id": 1,
        "current_employee_id": 7,
        "config": json.dumps(riya_laptop_cfg),
        "notes": "Primary developer workstation issued at joining with extended warranty.",
    })
    asset_assignments.append({
        "asset_id": riya_laptop_id,
        "employee_id": 7,
        "issued_at": "2022-03-15 10:30:00",
        "issued_by": 5,
        "issue_condition": "New",
        "accessories_issued": json.dumps(["Original 65W USB-C Charger", "Dell Essential Backpack"]),
        "purpose": "Primary Development Workstation",
        "ack_at": "2022-03-15 11:00:00",
        "returned_at": None,
        "notes": "Handed over during Day-1 IT induction.",
    })
    asset_seq = 2

    # Assign laptops to all 55 employees (except 2 Terminated employees who returned theirs, plus keep 2 Resigned employees holding unreturned laptops!)
    # That gives: ~53 assigned laptops + 4 in stock + 3 under repair + 1 lost + 2 retired = 63 laptops!
    unreturned_ex_emp_ids = [e["id"] for e in employees if e["status"] == "Resigned"]  # 2 Resigned employees still hold laptops!
    returned_ex_emp_ids = [e["id"] for e in employees if e["status"] == "Terminated"]

    aid_counter = 2
    old_laptop_ids = []
    for emp in employees:
        eid = emp["id"]
        if eid == 7:
            continue
        if eid in returned_ex_emp_ids:
            continue  # their laptop was returned (we'll add as In Stock with prior history)

        dept_id = emp["department_id"]
        if dept_id == 6:
            pool = laptop_profiles["ml"]
        elif dept_id == 5:
            pool = laptop_profiles["design"]
        elif dept_id in (2, 3, 4):
            pool = laptop_profiles["dev"]
        elif emp["employment_type"] == "Intern" or eid in (13, 18, 25, 38, 45, 50):
            pool = laptop_profiles["old"]
        else:
            pool = laptop_profiles["standard"]

        brand, model, base_cfg, price_inr = random.choice(pool)
        cfg = dict(base_cfg)
        cfg["mac_address"] = rand_mac()
        cfg["hostname"] = f"TN-{emp['emp_code'].replace('-','')}"

        if pool is laptop_profiles["old"]:
            p_date = date(random.choice([2019, 2020]), random.randint(1, 12), random.randint(1, 28))
            old_laptop_ids.append(aid_counter)
        else:
            doj_d = date.fromisoformat(emp["doj"])
            p_date = doj_d - timedelta(days=random.randint(5, 20))

        # Warranty distribution: ensure 8 expiring within 60 days, 10 expired
        if eid in (3, 8, 12, 16, 21, 28, 34, 41):
            w_end = today + timedelta(days=random.randint(8, 55))
        elif eid in (10, 13, 18, 25, 30, 38, 44, 45, 50, 52):
            w_end = today - timedelta(days=random.randint(30, 400))
        else:
            w_end = p_date + timedelta(days=1095)

        issue_dt = date.fromisoformat(emp["doj"]) + timedelta(days=random.randint(0, 2))
        if issue_dt > today:
            issue_dt = today

        cur_id = aid_counter
        aid_counter += 1
        acode = f"AST-{cur_id:05d}" if cur_id != 112 else f"AST-{cur_id+500:05d}"
        assets.append({
            "id": cur_id,
            "asset_code": acode,
            "category_id": 1,
            "brand": brand,
            "model": model,
            "serial_number": f"{brand[:2].upper()}{random.randint(100000,999999)}{chr(65 + cur_id % 26)}",
            "asset_tag": f"TN-LAP-{cur_id:04d}",
            "purchase_date": fmt_date(p_date),
            "purchase_price_paise": price_inr * 100,
            "vendor": random.choice(["Horizon IT Vadodara", "Ingram Micro India", "Apple Enterprise Partner", "Redington India"]),
            "invoice_number": f"INV-{p_date.year}-{cur_id:04d}",
            "warranty_start": fmt_date(p_date),
            "warranty_end": fmt_date(w_end),
            "amc_details": "Standard 3-Yr Onsite",
            "condition": "Fair" if pool is laptop_profiles["old"] else "Good",
            "status": "Assigned",
            "location_id": emp["location_id"],
            "current_employee_id": eid,
            "config": json.dumps(cfg),
            "notes": "Upgraded RAM from 8GB to 16GB in 2024" if cur_id == 9 else None,
        })

        # Add prior assignment history for ~15 laptops so timelines are rich!
        if cur_id % 3 == 0 and len(returned_ex_emp_ids) > 0:
            prev_emp = random.choice(returned_ex_emp_ids + [4, 5, 6])
            prev_issue = p_date + timedelta(days=10)
            prev_ret = issue_dt - timedelta(days=4)
            if prev_ret > prev_issue:
                asset_assignments.append({
                    "asset_id": cur_id,
                    "employee_id": prev_emp,
                    "issued_at": fmt_date(prev_issue) + " 10:00:00",
                    "issued_by": 5,
                    "issue_condition": "New",
                    "accessories_issued": json.dumps(["Charger", "Laptop Bag"]),
                    "purpose": "Initial allocation",
                    "ack_at": fmt_date(prev_issue) + " 10:30:00",
                    "returned_at": fmt_date(prev_ret) + " 17:15:00",
                    "received_by": 5,
                    "return_condition": "Good",
                    "data_wiped": 1,
                    "notes": "Returned cleanly; wiped & re-imaged before reissue.",
                })

        asset_assignments.append({
            "asset_id": cur_id,
            "employee_id": eid,
            "issued_at": fmt_date(issue_dt) + " 10:15:00",
            "issued_by": 5,
            "issue_condition": "New" if cur_id % 3 != 0 else "Good",
            "accessories_issued": json.dumps(["Charger", "Bag"]),
            "purpose": "Role workstation",
            "ack_at": fmt_date(issue_dt) + " 11:00:00",
            "returned_at": None,
            "notes": "Unreturned notice pending" if eid in unreturned_ex_emp_ids else None,
        })

        # Upgrade history for asset id 9 (RAM 8 -> 16 GB)
        if cur_id == 9:
            asset_maintenance.append({
                "asset_id": cur_id,
                "maintenance_type": "Upgrade",
                "vendor": "In-house IT Team",
                "sent_date": fmt_date(today - timedelta(days=120)),
                "actual_return_date": fmt_date(today - timedelta(days=120)),
                "cost_paise": 380000,
                "is_warranty_claim": 0,
                "upgrade_details": "RAM upgraded from 8 GB DDR4 to 16 GB DDR4",
                "status": "Completed",
                "notes": "Upgraded for Docker workload.",
            })

    # Add 4 In-Stock Laptops (2 with returned history from Terminated employees), 3 Under Repair, 1 Lost, 2 Retired
    extra_laptop_specs = [
        ("In Stock", "New", laptop_profiles["dev"][0], None),
        ("In Stock", "New", laptop_profiles["standard"][0], None),
        ("In Stock", "Good", laptop_profiles["dev"][1], returned_ex_emp_ids[0]),
        ("In Stock", "Good", laptop_profiles["standard"][1], returned_ex_emp_ids[1] if len(returned_ex_emp_ids) > 1 else None),
        ("Under Repair", "Damaged", laptop_profiles["dev"][0], None),
        ("Under Repair", "Fair", laptop_profiles["standard"][0], None),
        ("Under Repair", "Damaged", laptop_profiles["ml"][0], None),
        ("Lost", "Fair", laptop_profiles["old"][0], None),
        ("Retired", "Damaged", laptop_profiles["old"][0], None),
        ("Retired", "Fair", laptop_profiles["old"][1], None),
    ]
    for st, cond, (brand, model, base_cfg, prev_eid), _ in [(s, c, p, pe) for s, c, p, pe in extra_laptop_specs]:
        pass  # loop properly below

    ticket_seq = 1
    for st, cond, prof, prev_eid in extra_laptop_specs:
        brand, model, base_cfg, price_inr = prof
        cfg = dict(base_cfg)
        cfg["mac_address"] = rand_mac()
        cfg["hostname"] = f"TN-POOL-{aid_counter:03d}"
        p_date = today - timedelta(days=1400 if st == "Retired" else random.randint(60, 500))
        cur_id = aid_counter
        aid_counter += 1
        assets.append({
            "id": cur_id,
            "asset_code": f"AST-{cur_id:05d}",
            "category_id": 1,
            "brand": brand,
            "model": model,
            "serial_number": f"{brand[:2].upper()}SP{random.randint(10000,99999)}{cur_id}",
            "asset_tag": f"TN-LAP-{cur_id:04d}",
            "purchase_date": fmt_date(p_date),
            "purchase_price_paise": price_inr * 100,
            "vendor": "Horizon IT Vadodara",
            "invoice_number": f"INV-{p_date.year}-{cur_id:04d}",
            "warranty_start": fmt_date(p_date),
            "warranty_end": fmt_date(p_date + timedelta(days=1095)),
            "condition": cond,
            "status": st,
            "location_id": 1,
            "current_employee_id": None,
            "config": json.dumps(cfg),
            "notes": f"Status: {st}",
        })
        if prev_eid:
            asset_assignments.append({
                "asset_id": cur_id,
                "employee_id": prev_eid,
                "issued_at": fmt_date(p_date + timedelta(days=10)) + " 10:00:00",
                "issued_by": 5,
                "issue_condition": "New",
                "accessories_issued": json.dumps(["Charger", "Bag"]),
                "purpose": "Standard issue",
                "ack_at": fmt_date(p_date + timedelta(days=10)) + " 10:30:00",
                "returned_at": fmt_date(today - timedelta(days=12)) + " 16:00:00",
                "received_by": 5,
                "return_condition": "Good",
                "data_wiped": 1,
                "notes": "Returned on exit & sanitized.",
            })
        if st == "Under Repair":
            t_id = ticket_seq
            ticket_seq += 1
            asset_tickets.append({
                "id": t_id,
                "ticket_code": f"TKT-{t_id:04d}",
                "asset_id": cur_id,
                "reported_by": random.choice([8, 12, 19]),
                "reported_at": fmt_date(today - timedelta(days=random.randint(3, 14))),
                "issue_summary": random.choice(["Motherboard power failure", "Display hinge cracked", "Keyboard backlight & USB-C port dead"]),
                "description": "Sent to authorized service center for diagnosis.",
                "priority": "High",
                "status": "In Progress",
                "assigned_to": 5,
            })
            asset_maintenance.append({
                "asset_id": cur_id,
                "ticket_id": t_id,
                "maintenance_type": "Repair",
                "vendor": f"{brand} Authorized Care Vadodara",
                "sent_date": fmt_date(today - timedelta(days=5)),
                "expected_return_date": fmt_date(today + timedelta(days=7)),
                "cost_paise": random.choice([0, 450000, 890000]),
                "is_warranty_claim": 1 if cur_id % 2 == 0 else 0,
                "status": "In Progress",
                "notes": "Awaiting spare parts",
            })

    # 6 Resolved maintenance tickets with costs
    for r_i in range(6):
        t_id = ticket_seq
        ticket_seq += 1
        target_aid = 10 + r_i * 4
        r_date = today - timedelta(days=30 + r_i * 20)
        asset_tickets.append({
            "id": t_id,
            "ticket_code": f"TKT-{t_id:04d}",
            "asset_id": target_aid,
            "reported_by": 10 + r_i,
            "reported_at": fmt_date(r_date),
            "issue_summary": random.choice(["Battery swollen replacement", "SSD health warning", "Fan thermal noise", "Trackpad click issue"]),
            "priority": "Medium",
            "status": "Resolved",
            "assigned_to": 5,
            "resolved_at": fmt_date(r_date + timedelta(days=4)),
            "resolution_notes": "Part replaced and tested OK.",
        })
        asset_maintenance.append({
            "asset_id": target_aid,
            "ticket_id": t_id,
            "maintenance_type": "Repair",
            "vendor": "Horizon IT Service",
            "sent_date": fmt_date(r_date + timedelta(days=1)),
            "actual_return_date": fmt_date(r_date + timedelta(days=4)),
            "cost_paise": random.choice([320000, 550000, 740000, 210000]),
            "is_warranty_claim": 0,
            "status": "Completed",
            "notes": "Resolved within SLA.",
        })

    # 8 Desktops/PCs (Support / Accounts)
    desktop_eids = [43, 44, 45, 54, 46, 47, None, None]
    for i, deid in enumerate(desktop_eids, start=1):
        cur_id = aid_counter
        aid_counter += 1
        st = "Assigned" if deid else ("Retired" if i == 8 else "In Stock")
        assets.append({
            "id": cur_id,
            "asset_code": f"DSK-{i:05d}",
            "category_id": 2,
            "brand": "Dell",
            "model": "OptiPlex 7010 Tower",
            "serial_number": f"OPT7010-{i:04d}",
            "asset_tag": f"TN-DSK-{i:04d}",
            "purchase_date": "2023-01-15",
            "purchase_price_paise": 6200000,
            "vendor": "Horizon IT Vadodara",
            "warranty_start": "2023-01-15",
            "warranty_end": "2026-01-15",
            "condition": "Good",
            "status": st,
            "location_id": 1,
            "current_employee_id": deid,
            "config": json.dumps({"processor": "Intel Core i5-13500", "ram": "16 GB DDR4", "storage": "512 GB NVMe", "gpu": "Intel UHD 770", "motherboard": "Dell Q670", "psu": "260W Bronze", "os": "Windows 11 Pro", "hostname": f"TN-DSK-{i:02d}", "ip_address": f"10.10.2.{20+i}"}),
        })
        if deid:
            asset_assignments.append({
                "asset_id": cur_id, "employee_id": deid, "issued_at": "2023-02-01 10:00:00",
                "issued_by": 5, "issue_condition": "New", "accessories_issued": json.dumps(["Power Cable", "Wired Keyboard & Mouse"]),
                "purpose": "Desk Workstation", "ack_at": "2023-02-01 10:15:00",
            })

    # Riya Patel's additional assets (Monitor Dell 24", Logitech MX Keys, MX Master 3, Jabra Headset, Access Card)
    riya_extras = [
        (3, "MON-00001", "Dell", "P2422H 24\" FHD", {"size": '24"', "resolution": "1920x1080", "panel_type": "IPS", "ports": "HDMI, DisplayPort, VGA, USB Hub"}, 15500),
        (4, "PER-00001", "Logitech", "MX Keys Wireless Keyboard", {"peripheral_type": "Keyboard", "connection": "Wireless / Bluetooth"}, 9800),
        (4, "PER-00002", "Logitech", "MX Master 3S Mouse", {"peripheral_type": "Mouse", "connection": "Wireless / Bluetooth"}, 8900),
        (4, "PER-00003", "Jabra", "Evolve2 40 Stereo Headset", {"peripheral_type": "Headset", "connection": "Wired USB"}, 11200),
        (8, "IDC-00007", "HID", "Proximity RFID Access Card", {"rfid_number": "RFID-TN-0007"}, 450),
    ]
    for cat_id, code, brand, model, cfg, price_inr in riya_extras:
        cur_id = aid_counter
        aid_counter += 1
        assets.append({
            "id": cur_id, "asset_code": code, "category_id": cat_id, "brand": brand, "model": model,
            "serial_number": f"{code.replace('-','')}-{cur_id:03d}", "asset_tag": f"TN-{code}",
            "purchase_date": "2022-03-05", "purchase_price_paise": price_inr * 100, "vendor": "Horizon IT Vadodara",
            "warranty_start": "2022-03-05", "warranty_end": "2025-03-05", "condition": "Good",
            "status": "Assigned", "location_id": 1, "current_employee_id": 7, "config": json.dumps(cfg),
        })
        asset_assignments.append({
            "asset_id": cur_id, "employee_id": 7, "issued_at": "2022-03-15 10:35:00",
            "issued_by": 5, "issue_condition": "New", "accessories_issued": json.dumps(["Standard Cables"]),
            "purpose": "Senior Engineer Desk Setup", "ack_at": "2022-03-15 11:00:00",
        })

    # Additional 20 Monitors, 6 Docking Stations, 4 Mobile Test Devices, 3 Networking Devices, and Access Cards for key staff
    for m_i in range(2, 22):
        cur_id = aid_counter
        aid_counter += 1
        target_emp = m_i + 1 if m_i <= 18 else None
        is_27 = m_i % 3 == 0
        assets.append({
            "id": cur_id, "asset_code": f"MON-{m_i:05d}", "category_id": 3,
            "brand": random.choice(["Dell", "LG"]), "model": 'UltraSharp U2723QE 27"' if is_27 else 'UltraGear 24" IPS',
            "serial_number": f"MONSN{m_i:05d}", "asset_tag": f"TN-MON-{m_i:04d}",
            "purchase_date": "2023-05-10", "purchase_price_paise": (34000 if is_27 else 16000) * 100,
            "vendor": "Horizon IT Vadodara", "warranty_start": "2023-05-10", "warranty_end": "2026-05-10",
            "condition": "Good", "status": "Assigned" if target_emp else "In Stock", "location_id": 1,
            "current_employee_id": target_emp,
            "config": json.dumps({"size": '27"' if is_27 else '24"', "resolution": "3840x2160" if is_27 else "1920x1080", "panel_type": "IPS", "ports": "HDMI, DP, USB-C"}),
        })
        if target_emp:
            asset_assignments.append({
                "asset_id": cur_id, "employee_id": target_emp, "issued_at": "2023-06-01 11:00:00",
                "issued_by": 5, "issue_condition": "New", "accessories_issued": json.dumps(["HDMI Cable", "Power Cable"]),
                "purpose": "Dual Monitor Setup", "ack_at": "2023-06-01 11:15:00",
            })

    for d_i in range(1, 7):
        cur_id = aid_counter
        aid_counter += 1
        target_emp = [3, 6, 8, 9, 29, None][d_i - 1]
        assets.append({
            "id": cur_id, "asset_code": f"ACC-{d_i:05d}", "category_id": 7, "brand": "Dell", "model": "WD19S 180W USB-C Dock",
            "serial_number": f"DOCKWD19-{d_i:03d}", "asset_tag": f"TN-ACC-{d_i:04d}",
            "purchase_date": "2023-07-01", "purchase_price_paise": 1850000, "vendor": "Horizon IT Vadodara",
            "warranty_start": "2023-07-01", "warranty_end": "2026-07-01", "condition": "Good",
            "status": "Assigned" if target_emp else "In Stock", "location_id": 1, "current_employee_id": target_emp,
            "config": json.dumps({"accessory_type": "Docking Station"}),
        })
        if target_emp:
            asset_assignments.append({
                "asset_id": cur_id, "employee_id": target_emp, "issued_at": "2023-07-10 10:00:00",
                "issued_by": 5, "issue_condition": "New", "accessories_issued": json.dumps(["180W Adapter"]), "purpose": "Workstation Dock",
            })

    mobiles = [
        ("Google", "Pixel 8", "Android 15", "256 GB", 24),
        ("Apple", "iPhone 15", "iOS 18.1", "128 GB", 25),
        ("Samsung", "Galaxy S24", "Android 14", "256 GB", 26),
        ("Apple", "iPad Air M2", "iPadOS 18", "128 GB", 33),
    ]
    for m_i, (br, mo, os_v, st_v, teid) in enumerate(mobiles, start=1):
        cur_id = aid_counter
        aid_counter += 1
        assets.append({
            "id": cur_id, "asset_code": f"MOB-{m_i:05d}", "category_id": 5, "brand": br, "model": mo,
            "serial_number": f"MOB{m_i}X{random.randint(10000,99999)}", "asset_tag": f"TN-MOB-{m_i:04d}",
            "purchase_date": "2024-02-15", "purchase_price_paise": 6800000, "vendor": "Croma Enterprise",
            "warranty_start": "2024-02-15", "warranty_end": "2025-02-15", "condition": "Good",
            "status": "Assigned", "location_id": 1, "current_employee_id": teid,
            "config": json.dumps({"os": os_v, "imei": f"35{random.randint(1000000000000,9999999999999)}", "storage": st_v}),
        })
        asset_assignments.append({
            "asset_id": cur_id, "employee_id": teid, "issued_at": "2024-03-01 12:00:00",
            "issued_by": 5, "issue_condition": "New", "accessories_issued": json.dumps(["USB-C Cable"]), "purpose": "Mobile App QA Testing",
        })

    for n_i in range(1, 4):
        cur_id = aid_counter
        aid_counter += 1
        assets.append({
            "id": cur_id, "asset_code": f"NET-{n_i:05d}", "category_id": 6, "brand": "Cisco" if n_i == 1 else "JioFi",
            "model": "Meraki MX67 Firewall" if n_i == 1 else "5G Portable Hotspot",
            "serial_number": f"NETSN-{n_i:04d}", "asset_tag": f"TN-NET-{n_i:04d}",
            "purchase_date": "2023-04-01", "purchase_price_paise": 4500000 if n_i == 1 else 450000,
            "vendor": "NetConnect India", "warranty_start": "2023-04-01", "warranty_end": "2026-04-01",
            "condition": "Good", "status": "Assigned" if n_i == 1 else "In Stock", "location_id": 1,
            "current_employee_id": 47 if n_i == 1 else None,
            "config": json.dumps({"device_type": "Firewall" if n_i == 1 else "4G/5G Dongle", "sim_plan": "Jio Business Unlimited"}),
        })

    # Asset Kits
    asset_kits = [
        {"id": 1, "name": "Developer Standard Kit", "target_role": "Software Engineer", "description": "16GB+ Laptop, 24\" Monitor, Wireless KB/Mouse, Headset, Access Card"},
        {"id": 2, "name": "Designer Creative Kit", "target_role": "UI/UX Designer", "description": "MacBook Pro 14\" M3, 27\" 4K Monitor, MX Master Mouse, Access Card"},
        {"id": 3, "name": "QA & Automation Kit", "target_role": "QA Engineer", "description": "16GB Laptop, 24\" Monitor, Mobile Test Device, Headset, Access Card"},
        {"id": 4, "name": "Engineering Manager Kit", "target_role": "Engineering Manager", "description": "32GB ThinkPad/MacBook Pro, 27\" Monitor, Docking Station, Headset"},
        {"id": 5, "name": "Intern Starter Kit", "target_role": "Intern", "description": "8GB Laptop, Wired Headset, Access Card"},
        {"id": 6, "name": "HR & Finance Kit", "target_role": "HR / Finance", "description": "16GB EliteBook/MacBook Air, Headset, Access Card"},
    ]
    asset_kit_items = [
        (1, 1, "16 GB RAM, i7 / Ryzen 7 Laptop", 1), (1, 3, "24\" FHD IPS Monitor", 1), (1, 4, "Keyboard + Mouse + Headset", 1), (1, 8, "RFID Access Card", 1),
        (2, 1, "MacBook Pro 14\" M3 Pro", 1), (2, 3, "27\" 4K Color-Calibrated Monitor", 1), (2, 8, "RFID Access Card", 1),
        (3, 1, "16 GB RAM Laptop", 1), (3, 5, "Android / iOS Test Device", 1), (3, 8, "RFID Access Card", 1),
        (4, 1, "32 GB Laptop", 1), (4, 7, "USB-C Docking Station", 1), (4, 3, "27\" Monitor", 1),
        (5, 1, "8 GB Training Laptop", 1), (5, 8, "RFID Access Card", 1),
        (6, 1, "EliteBook / MacBook Air 16GB", 1), (6, 8, "RFID Access Card", 1),
    ]

    # 6. Software Licenses (12) + Assignments + System Access
    software_licenses = [
        {"id": 1, "name": "Microsoft 365 Business", "vendor": "Microsoft", "license_type": "Per Seat", "total_seats": 60, "cost_per_seat_paise": 120000, "renewal_date": fmt_date(today + timedelta(days=120)), "key_plain": "M365-TECH-9921-AB42"},
        {"id": 2, "name": "JetBrains All Products Pack", "vendor": "JetBrains", "license_type": "Per Seat", "total_seats": 28, "cost_per_seat_paise": 210000, "renewal_date": fmt_date(today + timedelta(days=22)), "key_plain": "JB-ALL-4421-XY19"},
        {"id": 3, "name": "GitHub Enterprise Cloud", "vendor": "GitHub", "license_type": "Per Seat", "total_seats": 35, "cost_per_seat_paise": 175000, "renewal_date": fmt_date(today + timedelta(days=180)), "key_plain": "GH-ENT-8820-ZZ01"},
        {"id": 4, "name": "Jira & Confluence Cloud", "vendor": "Atlassian", "license_type": "Per Seat", "total_seats": 55, "cost_per_seat_paise": 85000, "renewal_date": fmt_date(today + timedelta(days=90)), "key_plain": "ATL-JR-3310-CD11"},
        {"id": 5, "name": "Slack Business+", "vendor": "Salesforce / Slack", "license_type": "Per Seat", "total_seats": 60, "cost_per_seat_paise": 105000, "renewal_date": fmt_date(today + timedelta(days=200)), "key_plain": "SLK-BUS-7721-EF90"},
        {"id": 6, "name": "Figma Organization", "vendor": "Figma", "license_type": "Per Seat", "total_seats": 8, "cost_per_seat_paise": 360000, "renewal_date": fmt_date(today + timedelta(days=18)), "key_plain": "FIG-ORG-5512-GH34"}, # expiring soon
        {"id": 7, "name": "Adobe Creative Cloud", "vendor": "Adobe", "license_type": "Per Seat", "total_seats": 4, "cost_per_seat_paise": 480000, "renewal_date": fmt_date(today + timedelta(days=150)), "key_plain": "ADB-CC-1102-KL55"}, # will be over-allocated (5 assigned / 4 seats!)
        {"id": 8, "name": "AWS IAM / SSO Developer Access", "vendor": "Amazon Web Services", "license_type": "Enterprise", "total_seats": 30, "cost_per_seat_paise": 0, "renewal_date": fmt_date(today + timedelta(days=365)), "key_plain": "AWS-ORG-TECH-9001"},
        {"id": 9, "name": "Postman Enterprise", "vendor": "Postman", "license_type": "Per Seat", "total_seats": 25, "cost_per_seat_paise": 150000, "renewal_date": fmt_date(today + timedelta(days=25)), "key_plain": "PMN-ENT-6632-MN78"},
        {"id": 10, "name": "CrowdStrike Falcon EDR", "vendor": "CrowdStrike", "license_type": "Per Seat", "total_seats": 65, "cost_per_seat_paise": 95000, "renewal_date": fmt_date(today + timedelta(days=240)), "key_plain": "CS-EDR-2290-OP12"},
        {"id": 11, "name": "WireGuard Enterprise VPN", "vendor": "Tailscale / WireGuard", "license_type": "Per Seat", "total_seats": 60, "cost_per_seat_paise": 50000, "renewal_date": fmt_date(today + timedelta(days=300)), "key_plain": "VPN-TN-4410-QR67"},
        {"id": 12, "name": "Docker Business", "vendor": "Docker Inc.", "license_type": "Per Seat", "total_seats": 24, "cost_per_seat_paise": 195000, "renewal_date": fmt_date(today + timedelta(days=14)), "key_plain": "DCK-BUS-9914-ST88"}, # expiring within 30 days
    ]

    license_assignments = []
    # Riya Patel (7) gets M365, JetBrains, GitHub, Jira, Slack, Postman, VPN, EDR
    for lic_id in (1, 2, 3, 4, 5, 9, 10, 11):
        license_assignments.append({"license_id": lic_id, "employee_id": 7, "assigned_at": "2022-03-15", "assigned_by": 5, "status": "Active"})

    for emp in employees:
        eid = emp["id"]
        if eid == 7 or emp["status"] in ("Resigned", "Terminated"):
            continue
        license_assignments.append({"license_id": 1, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})
        license_assignments.append({"license_id": 4, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})
        license_assignments.append({"license_id": 5, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})
        license_assignments.append({"license_id": 10, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})
        license_assignments.append({"license_id": 11, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})
        if emp["department_id"] in (2, 3, 4, 6):
            license_assignments.append({"license_id": 3, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})
        if emp["department_id"] in (2, 6) and eid <= 25:
            license_assignments.append({"license_id": 2, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})
        if emp["department_id"] in (2, 4) and eid <= 22:
            license_assignments.append({"license_id": 12, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})
        if emp["department_id"] == 5 or eid in (3, 10):
            license_assignments.append({"license_id": 6, "employee_id": eid, "assigned_at": emp["doj"], "assigned_by": 5, "status": "Active"})

    # Make Adobe Creative Cloud (id=7, total_seats=4) intentionally over-allocated with 5 assignments!
    for aeid in (33, 34, 35, 36, 52):
        license_assignments.append({"license_id": 7, "employee_id": aeid, "assigned_at": fmt_date(today - timedelta(days=40)), "assigned_by": 5, "status": "Active"})

    system_access = []
    for emp in employees:
        eid = emp["id"]
        revoked = emp["status"] in ("Resigned", "Terminated")
        rev_at = emp["last_working_day"] if revoked else None
        st = "Revoked" if revoked else "Active"
        for sys_name in ["Corporate Email (M365)", "Enterprise VPN", "Jira & Confluence", "Slack Workspace"]:
            system_access.append({
                "employee_id": eid, "system_name": sys_name, "account_identifier": emp["work_email"],
                "access_level": "Admin" if eid in (1, 5) else "Standard",
                "granted_at": emp["doj"], "granted_by": 5, "revoked_at": rev_at, "revoked_by": 5 if revoked else None, "status": st,
            })
        if emp["department_id"] in (2, 3, 4, 6):
            system_access.append({
                "employee_id": eid, "system_name": "GitHub Enterprise", "account_identifier": f"gh-{emp['first_name'].lower()}-{eid}",
                "access_level": "Maintainer" if emp["job_level"] in ("L5", "L6") else "Developer",
                "granted_at": emp["doj"], "granted_by": 5, "revoked_at": rev_at, "revoked_by": 5 if revoked else None, "status": st,
            })
        if emp["department_id"] == 4 or emp["job_level"] in ("L5", "L6"):
            system_access.append({
                "employee_id": eid, "system_name": "AWS Cloud Console", "account_identifier": f"aws-{emp['emp_code'].lower()}",
                "access_level": "PowerUser" if emp["department_id"] == 4 else "ReadOnly",
                "granted_at": emp["doj"], "granted_by": 5, "revoked_at": rev_at, "revoked_by": 5 if revoked else None, "status": st,
            })

    # 7. Holidays & 90 Days Attendance & Leaves
    yr = today.year
    holidays = [
        (f"{yr}-01-14", "Uttarayan / Makar Sankranti", "Regional"),
        (f"{yr}-01-26", "Republic Day", "National"),
        (f"{yr}-03-14", "Holi / Dhuleti", "National"),
        (f"{yr}-05-01", "Gujarat Foundation Day", "Regional"),
        (f"{yr}-08-15", "Independence Day", "National"),
        (f"{yr}-08-27", "Janmashtami", "Regional"),
        (f"{yr}-10-02", "Gandhi Jayanti", "National"),
        (f"{yr}-10-20", "Dussehra / Navratri", "Regional"),
        (f"{yr}-11-08", "Diwali", "National"),
        (f"{yr}-11-09", "Gujarati New Year (Bestu Varas)", "Regional"),
        (f"{yr}-12-25", "Christmas Day", "National"),
    ]
    holiday_set = {h[0] for h in holidays}

    leave_types = [
        {"id": 1, "code": "CL", "name": "Casual Leave", "annual_quota": 10, "carry_forward_max": 0, "is_paid": 1, "color": "#3b82f6"},
        {"id": 2, "code": "SL", "name": "Sick Leave", "annual_quota": 8, "carry_forward_max": 0, "is_paid": 1, "color": "#ef4444"},
        {"id": 3, "code": "EL", "name": "Earned / Privilege Leave", "annual_quota": 15, "carry_forward_max": 30, "is_paid": 1, "color": "#10b981"},
        {"id": 4, "code": "ML", "name": "Maternity Leave", "annual_quota": 182, "carry_forward_max": 0, "is_paid": 1, "color": "#ec4899"},
        {"id": 5, "code": "PL", "name": "Paternity Leave", "annual_quota": 10, "carry_forward_max": 0, "is_paid": 1, "color": "#6366f1"},
        {"id": 6, "code": "CO", "name": "Comp-Off", "annual_quota": 5, "carry_forward_max": 0, "is_paid": 1, "color": "#f59e0b"},
        {"id": 7, "code": "LOP", "name": "Unpaid Leave (LOP)", "annual_quota": 30, "carry_forward_max": 0, "is_paid": 0, "color": "#64748b"},
        {"id": 8, "code": "BL", "name": "Bereavement Leave", "annual_quota": 5, "carry_forward_max": 0, "is_paid": 1, "color": "#8b5cf6"},
    ]

    leave_balances = []
    leave_requests = []
    # Leave requests: ~135 historical + 12 pending + 2 on leave today (EMP-0018 & EMP-0035, who have status 'On Leave')
    on_leave_today_eids = [e["id"] for e in employees if e["status"] == "On Leave"]
    today_str = fmt_date(today)

    for emp in employees:
        eid = emp["id"]
        for lt in leave_types:
            if lt["code"] == "ML" and emp["gender"] != "Female":
                continue
            if lt["code"] == "PL" and emp["gender"] != "Male":
                continue
            used = round(random.uniform(0, min(4, lt["annual_quota"] * 0.4)), 1) if lt["id"] <= 3 else 0
            pending = 2.0 if (eid == 7 and lt["id"] == 3) else 0.0
            bal = max(0, lt["annual_quota"] - used - pending)
            leave_balances.append({
                "employee_id": eid, "leave_type_id": lt["id"], "year": today.year,
                "allocated": lt["annual_quota"], "used": used, "pending": pending, "balance": bal,
            })

    # Riya Patel (EMP-0007) showcase pending leave
    leave_requests.append({
        "employee_id": 7, "leave_type_id": 3, "from_date": fmt_date(today + timedelta(days=10)),
        "to_date": fmt_date(today + timedelta(days=11)), "days": 2.0, "is_half_day": 0,
        "reason": "Family function in Ahmedabad", "status": "Pending", "approver_id": 3,
    })

    # 2 on leave today
    for oeid in on_leave_today_eids:
        leave_requests.append({
            "employee_id": oeid, "leave_type_id": 2 if oeid == 18 else 4,
            "from_date": fmt_date(today - timedelta(days=2)), "to_date": fmt_date(today + timedelta(days=3)),
            "days": 5.0, "is_half_day": 0, "reason": "Medical rest / Extended leave", "status": "Approved",
            "approver_id": 3 if oeid == 18 else 33, "actioned_at": fmt_date(today - timedelta(days=3)) + " 14:00:00",
        })

    # 11 more pending leave requests (assigned to proper managers)
    pending_candidates = [8, 9, 10, 12, 14, 25, 26, 30, 34, 38, 49]
    for peid in pending_candidates:
        emp_obj = employees[peid - 1]
        lt_id = random.choice([1, 2, 3])
        f_d = today + timedelta(days=random.randint(3, 25))
        d_cnt = random.choice([1.0, 2.0])
        leave_requests.append({
            "employee_id": peid, "leave_type_id": lt_id, "from_date": fmt_date(f_d),
            "to_date": fmt_date(f_d + timedelta(days=int(d_cnt) - 1)), "days": d_cnt, "is_half_day": 0,
            "reason": random.choice(["Personal errand", "Outstation family travel", "Medical checkup", "Home maintenance"]),
            "status": "Pending", "approver_id": emp_obj["reporting_manager_id"] or 4,
        })

    # ~135 historical leave requests
    for i in range(135):
        emp_obj = random.choice(employees[:50])
        eid = emp_obj["id"]
        lt_id = random.choice([1, 2, 3])
        f_d = today - timedelta(days=random.randint(7, 88))
        if f_d.weekday() >= 5:
            f_d -= timedelta(days=2)
        d_cnt = random.choice([0.5, 1.0, 2.0])
        st = random.choices(["Approved", "Rejected", "Cancelled"], weights=[80, 12, 8])[0]
        leave_requests.append({
            "employee_id": eid, "leave_type_id": lt_id, "from_date": fmt_date(f_d),
            "to_date": fmt_date(f_d if d_cnt <= 1 else f_d + timedelta(days=1)), "days": d_cnt,
            "is_half_day": 1 if d_cnt == 0.5 else 0,
            "reason": random.choice(["Fever & rest", "Personal work", "Short trip", "Doctor appointment", "Festival visit"]),
            "status": st, "approver_id": emp_obj["reporting_manager_id"] or 4,
            "approver_comment": "Approved" if st == "Approved" else ("Critical sprint deadline" if st == "Rejected" else "Withdrawn"),
            "actioned_at": fmt_date(f_d - timedelta(days=1)) + " 11:30:00",
        })

    # Attendance: last 90 days for every employee
    attendance_records = []
    regularisation_requests = []
    for emp in employees:
        eid = emp["id"]
        if emp["status"] == "Terminated":
            continue
        doj_d = date.fromisoformat(emp["doj"])
        for d_off in range(89, -1, -1):
            cur_d = today - timedelta(days=d_off)
            if cur_d < doj_d:
                continue
            d_str = fmt_date(cur_d)
            if cur_d.weekday() >= 5:
                continue
            if d_str in holiday_set:
                attendance_records.append({
                    "employee_id": eid, "att_date": d_str, "check_in": None, "check_out": None,
                    "work_hours": 0, "overtime_hours": 0, "status": "Holiday", "is_late": 0, "is_early_leave": 0,
                })
                continue
            if d_off == 0 and eid in on_leave_today_eids:
                attendance_records.append({
                    "employee_id": eid, "att_date": d_str, "check_in": None, "check_out": None,
                    "work_hours": 0, "overtime_hours": 0, "status": "Leave", "is_late": 0, "is_early_leave": 0,
                })
                continue

            roll = random.random()
            if roll < 0.04:
                attendance_records.append({
                    "employee_id": eid, "att_date": d_str, "check_in": None, "check_out": None,
                    "work_hours": 0, "overtime_hours": 0, "status": "Leave", "is_late": 0, "is_early_leave": 0,
                })
            elif roll < 0.06:
                attendance_records.append({
                    "employee_id": eid, "att_date": d_str, "check_in": "09:35", "check_out": "14:00",
                    "work_hours": 4.4, "overtime_hours": 0, "status": "Half-Day", "is_late": 0, "is_early_leave": 1,
                })
            else:
                is_wfh = emp["work_mode"] == "Remote" or (emp["work_mode"] == "Hybrid" and random.random() < 0.35)
                is_late = 1 if random.random() < 0.12 else 0
                in_min = random.randint(46, 85) if is_late else random.randint(15, 42)
                in_hr = 9 + in_min // 60
                in_m = in_min % 60
                out_hr = random.choice([18, 18, 19, 19])
                out_m = random.randint(25, 58)
                hrs = round((out_hr * 60 + out_m - (in_hr * 60 + in_m)) / 60.0, 2)
                ot = round(max(0.0, hrs - 9.0), 2)
                attendance_records.append({
                    "employee_id": eid, "att_date": d_str,
                    "check_in": f"{in_hr:02d}:{in_m:02d}", "check_out": f"{out_hr:02d}:{out_m:02d}",
                    "work_hours": hrs, "overtime_hours": ot,
                    "status": "WFH" if is_wfh else "Present",
                    "is_late": is_late, "is_early_leave": 0,
                })

    for reg_eid in (7, 11, 15, 25):
        regularisation_requests.append({
            "employee_id": reg_eid, "att_date": fmt_date(today - timedelta(days=random.randint(2, 6))),
            "requested_in": "09:30", "requested_out": "18:45",
            "reason": "Biometric punch missed during client call", "status": "Pending",
        })

    # 8. Skills, Certifications, Projects
    tech_skill_pool = [
        ("React", "Primary"), ("Node.js", "Primary"), ("Python", "Primary"), ("TypeScript", "Primary"),
        ("Java", "Primary"), ("Spring Boot", "Secondary"), ("Angular", "Secondary"), (".NET Core", "Secondary"),
        ("PostgreSQL", "Secondary"), ("MongoDB", "Secondary"), ("AWS", "Cloud"), ("Docker", "Cloud"),
        ("Kubernetes", "Cloud"), ("Terraform", "Cloud"), ("Selenium", "Tool"), ("Playwright", "Tool"),
        ("Figma", "Tool"), ("TensorFlow", "Primary"), ("PyTorch", "Primary"), ("Power BI", "Tool"),
    ]
    employee_skills = []
    # Riya Patel showcase skills
    for sk, cat, prof, yrs, pri in [
        ("React", "Primary", "Expert", 4.5, 1), ("Node.js", "Primary", "Expert", 4.0, 1),
        ("AWS", "Cloud", "Intermediate", 2.5, 1), ("TypeScript", "Primary", "Expert", 3.5, 0),
        ("PostgreSQL", "Secondary", "Intermediate", 3.0, 0), ("Docker", "Cloud", "Intermediate", 2.0, 0),
    ]:
        employee_skills.append({"employee_id": 7, "skill_name": sk, "category": cat, "proficiency": prof, "years_exp": yrs, "is_primary": pri})

    for emp in employees:
        eid = emp["id"]
        if eid == 7:
            continue
        if emp["department_id"] in (2, 3, 4, 5, 6, 11):
            chosen = random.sample(tech_skill_pool, k=random.randint(4, 7))
            for idx_s, (sk, cat) in enumerate(chosen):
                employee_skills.append({
                    "employee_id": eid, "skill_name": sk, "category": cat,
                    "proficiency": random.choice(["Beginner", "Intermediate", "Expert"]),
                    "years_exp": round(random.uniform(1.0, 7.0), 1),
                    "is_primary": 1 if idx_s < 2 else 0,
                })

    employee_certifications = [
        # Riya Patel AWS cert expiring soon!
        {"employee_id": 7, "name": "AWS Certified Developer - Associate", "issuer": "Amazon Web Services", "issue_date": fmt_date(today - timedelta(days=1055)), "expiry_date": fmt_date(today + timedelta(days=40)), "credential_id": "AWS-DEV-77492"},
        {"employee_id": 8, "name": "AWS Solutions Architect - Professional", "issuer": "Amazon Web Services", "issue_date": fmt_date(today - timedelta(days=1060)), "expiry_date": fmt_date(today + timedelta(days=35)), "credential_id": "AWS-SAP-11290"},
        {"employee_id": 24, "name": "ISTQB Advanced Test Manager", "issuer": "ISTQB", "issue_date": "2023-04-12", "expiry_date": None, "credential_id": "ISTQB-8842"},
        {"employee_id": 29, "name": "Certified Kubernetes Administrator (CKA)", "issuer": "CNCF", "issue_date": fmt_date(today - timedelta(days=1045)), "expiry_date": fmt_date(today + timedelta(days=50)), "credential_id": "LF-CKA-44021"},
        {"employee_id": 3, "name": "Certified ScrumMaster (CSM)", "issuer": "Scrum Alliance", "issue_date": "2023-08-10", "expiry_date": fmt_date(today + timedelta(days=25)), "credential_id": "CSM-99012"},
        {"employee_id": 37, "name": "Microsoft Azure AI Engineer Associate", "issuer": "Microsoft", "issue_date": "2024-05-15", "expiry_date": fmt_date(today + timedelta(days=320)), "credential_id": "AZ-AI-5521"},
        {"employee_id": 4, "name": "SHRM Certified Professional", "issuer": "SHRM", "issue_date": "2023-02-01", "expiry_date": fmt_date(today + timedelta(days=400)), "credential_id": "SHRM-CP-2214"},
    ]

    projects = [
        {"id": 1, "code": "PRJ-FIN", "name": "FinEdge Banking Portal", "client_name": "FinEdge Capital Ltd.", "tech_stack": "React, Node.js, PostgreSQL, AWS", "start_date": "2024-01-10", "status": "Active", "is_internal": 0, "manager_id": 3},
        {"id": 2, "code": "PRJ-MED", "name": "MediTrack Hospital App", "client_name": "CarePlus Health Systems", "tech_stack": "React Native, Python, FastAPI, Docker", "start_date": "2024-03-01", "status": "Active", "is_internal": 0, "manager_id": 6},
        {"id": 3, "code": "PRJ-SHP", "name": "ShopSphere E-commerce", "client_name": "Sphere Retail Group", "tech_stack": "Next.js, Java, Spring Boot, Kubernetes", "start_date": "2023-09-15", "status": "Active", "is_internal": 0, "manager_id": 3},
        {"id": 4, "code": "PRJ-LOG", "name": "LogiTrack Fleet Analytics", "client_name": "TransGlobal Logistics", "tech_stack": "Angular, .NET Core, Azure, Power BI", "start_date": "2024-06-01", "status": "Active", "is_internal": 0, "manager_id": 6},
        {"id": 5, "code": "PRJ-EDU", "name": "EduLearn LMS", "client_name": "BrightFuture EdTech", "tech_stack": "React, Python, TensorFlow, AWS", "start_date": "2024-08-10", "status": "Active", "is_internal": 0, "manager_id": 3},
        {"id": 6, "code": "INT-EMS", "name": "TechNova Internal EMS Platform", "client_name": "Internal IT", "tech_stack": "Node.js, Python, FastAPI, SQLite", "start_date": "2024-02-01", "status": "Active", "is_internal": 1, "manager_id": 5},
        {"id": 7, "code": "INT-CLOUD", "name": "Zero-Trust Cloud Migration", "client_name": "Internal DevOps", "tech_stack": "Terraform, Kubernetes, AWS", "start_date": "2024-05-01", "status": "Active", "is_internal": 1, "manager_id": 29},
        {"id": 8, "code": "INT-AI", "name": "NovaCopilot AI Assistant", "client_name": "Internal R&D", "tech_stack": "Python, PyTorch, FastAPI, React", "start_date": "2024-09-01", "status": "Active", "is_internal": 1, "manager_id": 37},
    ]

    project_allocations = [
        {"project_id": 1, "employee_id": 7, "role_in_project": "Senior Full-Stack Lead", "allocation_pct": 100, "start_date": "2024-01-10", "is_billable": 1, "is_current": 1},
    ]
    for emp in employees:
        eid = emp["id"]
        if eid == 7 or eid in bench_emp_ids or emp["status"] in ("Resigned", "Terminated"):
            continue
        if emp["department_id"] in (2, 3, 4, 5, 6):
            pid = ((eid % 5) + 1) if emp["department_id"] != 4 else 7
            project_allocations.append({
                "project_id": pid, "employee_id": eid,
                "role_in_project": emp["bio"].split(" at ")[0],
                "allocation_pct": random.choice([50, 100, 100]),
                "start_date": "2024-04-01",
                "is_billable": 1 if pid <= 5 else 0,
                "is_current": 1,
            })

    # 9. Performance, Training, Onboarding/Offboarding
    performance_cycles = [
        {"id": 1, "name": "H1 Annual Review Cycle", "start_date": fmt_date(today - timedelta(days=210)), "end_date": fmt_date(today - timedelta(days=30)), "status": "Completed"},
        {"id": 2, "name": "H2 Current Appraisal Cycle", "start_date": fmt_date(today - timedelta(days=20)), "end_date": fmt_date(today + timedelta(days=40)), "status": "Active"},
    ]
    performance_reviews = []
    goals = []
    one_on_one_notes = []

    for emp in employees[:48]:
        eid = emp["id"]
        if emp["status"] == "Terminated":
            continue
        rating = 4.0 if eid == 7 else random.choices([2.5, 3.0, 3.5, 4.0, 4.5, 5.0], weights=[5, 18, 30, 28, 14, 5])[0]
        performance_reviews.append({
            "cycle_id": 1, "employee_id": eid, "reviewer_id": emp["reporting_manager_id"] or 1,
            "self_rating": rating, "self_comments": "Delivered all sprint milestones and mentored junior engineers.",
            "manager_rating": rating, "manager_comments": "Strong ownership, consistent delivery quality and collaboration.",
            "final_rating": rating, "promotion_recommended": 1 if rating >= 4.5 else 0,
            "recommended_hike_pct": 18 if rating >= 4.5 else (12 if rating >= 4.0 else 8),
            "status": "Completed", "submitted_at": fmt_date(today - timedelta(days=45)), "completed_at": fmt_date(today - timedelta(days=32)),
        })
        if eid <= 22:
            performance_reviews.append({
                "cycle_id": 2, "employee_id": eid, "reviewer_id": emp["reporting_manager_id"] or 1,
                "self_rating": 4.2 if eid == 7 else round(random.uniform(3.2, 4.8), 1),
                "self_comments": "Leading architecture modernization and API performance tuning.",
                "status": "Self Submitted", "submitted_at": fmt_date(today - timedelta(days=5)),
            })
        else:
            performance_reviews.append({
                "cycle_id": 2, "employee_id": eid, "reviewer_id": emp["reporting_manager_id"] or 1,
                "status": "Pending",
            })

        goals.append({
            "cycle_id": 2, "employee_id": eid,
            "title": "Deliver 99.9% SLA on assigned modules" if emp["department_id"] == 2 else "Achieve quarterly operational KPIs",
            "description": "Zero critical production defects and complete peer reviews on time.",
            "weightage": 50, "progress_pct": random.randint(45, 95),
            "target_date": fmt_date(today + timedelta(days=40)), "status": "In Progress",
        })

    for eid in (7, 8, 9, 10, 11):
        one_on_one_notes.append({
            "employee_id": eid, "manager_id": 3, "meeting_date": fmt_date(today - timedelta(days=eid)),
            "notes": "Discussed career path to Tech Lead, workload balance and cloud certification prep.",
            "action_items": "Complete AWS renewal; shadow system design review.",
        })

    trainings = [
        {"id": 1, "title": "Information Security & Phishing Defense", "category": "Security", "instructor": "Rohan Sharma", "duration_hours": 2.0, "is_mandatory": 1},
        {"id": 2, "title": "Clean Architecture & Microservices", "category": "Engineering", "instructor": "Aarav Mehta", "duration_hours": 8.0, "is_mandatory": 0},
        {"id": 3, "title": "POSH Compliance & Workplace Ethics", "category": "Compliance", "instructor": "Sneha Kulkarni", "duration_hours": 1.5, "is_mandatory": 1},
        {"id": 4, "title": "Cloud Cost Optimization on AWS", "category": "Cloud", "instructor": "DevOps Lead", "duration_hours": 4.0, "is_mandatory": 0},
        {"id": 5, "title": "Prompt Engineering & Applied GenAI", "category": "AI / ML", "instructor": "Data Science Lead", "duration_hours": 6.0, "is_mandatory": 0},
        {"id": 6, "title": "Agile Leadership & Effective 1-on-1s", "category": "Leadership", "instructor": "Meera Nair", "duration_hours": 3.0, "is_mandatory": 0},
    ]
    training_enrollments = []
    for emp in employees[:42]:
        eid = emp["id"]
        for tid in random.sample([1, 2, 3, 4, 5, 6], k=2):
            done = (eid + tid) % 2 == 0
            training_enrollments.append({
                "training_id": tid, "employee_id": eid,
                "enrolled_at": fmt_date(today - timedelta(days=45)),
                "due_date": fmt_date(today + timedelta(days=20)),
                "completed_at": fmt_date(today - timedelta(days=10)) if done else None,
                "score": random.randint(82, 98) if done else None,
                "status": "Completed" if done else "In Progress",
            })

    onboarding_templates = [
        ("Standard IT Onboarding", "Collect ID Proof, PAN & Education Certificates", "HR", 1, 1),
        ("Standard IT Onboarding", "Verify Bank Account & UAN Details", "HR", 2, 2),
        ("Standard IT Onboarding", "Create Corporate Email, VPN & Slack Accounts", "IT Admin", 1, 3),
        ("Standard IT Onboarding", "Assign Laptop & Standard Role Hardware Kit", "IT Admin", 1, 4),
        ("Standard IT Onboarding", "Sign NDA & Information Security Policy", "Employee", 3, 5),
        ("Standard IT Onboarding", "Assign Engineering Buddy & Codebase Walkthrough", "Manager", 5, 6),
        ("Standard IT Onboarding", "30-Day HR Induction Check-in", "HR", 30, 7),
    ]
    onboarding_tasks = []
    for emp_id, pct_target in [(22, 0.3), (31, 0.6), (51, 0.86)]:
        total_t = len(onboarding_templates)
        done_cnt = max(1, int(round(total_t * pct_target)))
        doj_d = date.fromisoformat(employees[emp_id - 1]["doj"])
        for idx_t, (_, t_title, owner, offset_d, _) in enumerate(onboarding_templates):
            is_done = 1 if idx_t < done_cnt else 0
            onboarding_tasks.append({
                "employee_id": emp_id, "task_title": t_title, "owner_role": owner,
                "due_date": fmt_date(doj_d + timedelta(days=offset_d)),
                "is_completed": is_done,
                "completed_at": fmt_date(doj_d + timedelta(days=1)) + " 14:00:00" if is_done else None,
            })

    offboarding_records = []
    on_notice_eids = [e["id"] for e in employees if e["status"] == "On Notice"]
    off_eids = unreturned_ex_emp_ids[:1] + on_notice_eids[:2]
    for idx_o, oeid in enumerate(off_eids):
        emp_o = employees[oeid - 1]
        is_blocked = emp_o["status"] == "Resigned"  # has unreturned laptop!
        offboarding_records.append({
            "employee_id": oeid,
            "resignation_date": emp_o["notice_date"] or fmt_date(today - timedelta(days=20)),
            "notice_period_days": 60,
            "last_working_day": emp_o["last_working_day"] or fmt_date(today + timedelta(days=25)),
            "exit_interview_done": 1 if is_blocked else 0,
            "kt_completed": 1 if idx_o < 2 else 0,
            "assets_returned": 0, # blocked when laptop is unreturned!
            "access_revoked": 1 if is_blocked else 0,
            "fnf_settled": 0,
            "fnf_amount_paise": 14500000 if is_blocked else 0,
            "relieving_letter_issued": 0,
            "status": "In Progress",
        })

    # 10. Documents (3-6 per employee, served/generated on demand by Python service)
    employee_documents = []
    doc_types = [
        ("Offer Letter", "Signed Offer Letter.pdf"),
        ("Appointment Letter", "Appointment Letter.pdf"),
        ("ID Proof", "Masked PAN & Aadhaar ID.pdf"),
        ("Education", "Degree Certificate.pdf"),
        ("NDA", "Employee Confidentiality NDA.pdf"),
        ("Resume", "Candidate Resume.pdf"),
    ]
    for emp in employees:
        eid = emp["id"]
        cnt = 6 if eid == 7 else random.randint(3, 5)
        for d_idx in range(cnt):
            dtype, fname = doc_types[d_idx]
            employee_documents.append({
                "employee_id": eid,
                "doc_type": dtype,
                "title": f"{dtype} - {emp['emp_code']}",
                "file_path": f"generated://{emp['emp_code']}/{dtype.lower().replace(' ', '_')}.pdf",
                "file_name": f"{emp['emp_code']}_{fname}",
                "mime_type": "application/pdf",
                "file_size": random.randint(48000, 185000),
                "uploaded_by": 4,
                "expiry_date": fmt_date(today + timedelta(days=30)) if (eid in (12, 22) and dtype == "ID Proof") else None,
                "is_verified": 0 if (eid >= 50 or (eid % 9 == 0 and d_idx == 2)) else 1,
                "verified_by": 4,
            })

    # 11. Announcements, Policies, Audit Logs (220+), Notifications
    announcements = [
        {"title": "Diwali Holiday & Gift Hamper Schedule", "category": "Event", "priority": "Important", "pinned": 1, "published_by": 4, "content": f"TechNova Vadodara, Ahmedabad, Pune & Bengaluru offices will remain closed for Diwali & Bestu Varas. Wishing everyone a joyful festive season!"},
        {"title": "Updated Laptop Refresh & Accessory Policy 2026", "category": "IT", "priority": "Normal", "pinned": 1, "published_by": 5, "content": "Employees with laptops older than 36 months are eligible for priority hardware refresh. Contact IT Admin or raise an asset ticket."},
        {"title": "Q4 All-Hands Townhall — CEO Roadmap Update", "category": "General", "priority": "Important", "pinned": 0, "published_by": 1, "content": "Join Vikramaditya Desai and Meera Nair this Friday at 4:00 PM IST for our quarterly engineering & revenue showcase."},
        {"title": "Mandatory Information Security & SOC2 Training", "category": "IT", "priority": "Urgent", "pinned": 0, "published_by": 5, "content": "All employees must complete the 2-hour InfoSec refresher module before month-end to retain AWS and GitHub access."},
        {"title": "Revised Hybrid Work & WFH Reimbursement Guidelines", "category": "HR", "priority": "Normal", "pinned": 0, "published_by": 4, "content": "Hybrid employees may claim up to ₹1,500/month toward broadband internet under Reimbursements with valid invoice."},
    ]

    policies = [
        {"id": 1, "title": "Code of Conduct & Workplace Ethics", "category": "HR", "version": "2.1", "effective_date": "2025-01-01", "content": "TechNova Solutions maintains a zero-tolerance policy toward harassment, discrimination, and conflicts of interest across all branches."},
        {"id": 2, "title": "IT Acceptable Use & Endpoint Security Policy", "category": "IT Security", "version": "3.0", "effective_date": "2025-04-01", "content": "All company-issued laptops must retain BitLocker/FileVault disk encryption and CrowdStrike EDR active at all times. Unapproved USB storage is prohibited."},
        {"id": 3, "title": "Hybrid & Remote Work Policy", "category": "Operations", "version": "1.4", "effective_date": "2025-02-15", "content": "Hybrid staff work 3 days/week from assigned hubs. Core collaboration hours are 10:30 AM to 5:30 PM IST."},
        {"id": 4, "title": "Leave & Attendance Policy", "category": "HR", "version": "2.0", "effective_date": "2025-01-01", "content": "Employees receive 10 Casual, 8 Sick, and 15 Earned leaves annually. Earned leave carries forward up to 30 days."},
        {"id": 5, "title": "Information Security & Data Privacy (ISO 27001)", "category": "Compliance", "version": "2.2", "effective_date": "2025-06-01", "content": "Customer data, Aadhaar/PAN records, and source repositories must never be stored on personal devices or unencrypted media."},
    ]
    policy_acknowledgements = []
    for pol in policies:
        for emp in employees[:46]:
            if (emp["id"] + pol["id"]) % 7 != 0:
                policy_acknowledgements.append({"policy_id": pol["id"], "employee_id": emp["id"]})

    audit_actions = [
        ("LOGIN", "user", "User authenticated via web portal"),
        ("UPDATE", "employee", "Updated emergency contact & current address"),
        ("ASSIGN_ASSET", "asset", "Assigned laptop/peripheral via IT Asset Desk"),
        ("RUN_PAYROLL", "payroll_run", "Processed monthly payroll batch"),
        ("VIEW_SENSITIVE", "employee_statutory_ids", "Revealed masked PAN/Aadhaar record"),
        ("APPROVE_LEAVE", "leave_request", "Approved team member leave request"),
        ("CREATE", "reimbursement", "Submitted broadband/travel claim"),
        ("UPDATE", "software_license", "Allocated software seat license"),
    ]
    audit_logs = []
    for a_i in range(225):
        act, etype, desc = audit_actions[a_i % len(audit_actions)]
        actor = users[a_i % 7]
        ts = today - timedelta(days=a_i % 58)
        audit_logs.append({
            "user_id": actor["id"],
            "user_email": actor["email"],
            "action": act,
            "entity_type": etype,
            "entity_id": str((a_i % 55) + 1),
            "old_values": json.dumps({"status": "Draft"}) if act == "RUN_PAYROLL" else None,
            "new_values": json.dumps({"note": desc}),
            "ip_address": f"192.168.1.{10 + (a_i % 90)}",
            "created_at": fmt_date(ts) + f" {9 + (a_i % 9):02d}:{(a_i * 7) % 60:02d}:00",
        })

    notifications = []
    demo_notif_templates = [
        (1, "Current Month Payroll in Draft", "Review attendance LOP and lock payroll for the current month.", "warning", "#/payroll"),
        (1, "2 Ex-Employees Hold Unreturned Laptops", "Resigned staff still have assigned laptops pending IT return.", "alert", "#/assets"),
        (1, "4 Upcoming Employee Birthdays", "Send wishes to colleagues celebrating birthdays this month.", "info", "#/dashboard"),
        (4, "12 Pending Leave Approvals", "Team leave requests are awaiting manager or HR action.", "warning", "#/leave"),
        (4, "3 Employees in Offboarding", "One offboarding checklist is blocked by an unreturned laptop.", "alert", "#/onboarding"),
        (5, "3 Software Licenses Expiring Within 30 Days", "JetBrains, Figma & Docker Business renewals are due soon.", "warning", "#/licenses"),
        (5, "8 Asset Warranties Expiring in 60 Days", "Check Dell/Lenovo support contracts for upcoming renewals.", "info", "#/assets"),
        (5, "3 Open Hardware Repair Tickets", "Devices are currently at authorized service centers.", "alert", "#/assets"),
        (3, "3 Team Leave Requests Pending", "Riya Patel and 2 engineers requested leave.", "warning", "#/leave"),
        (3, "H2 Appraisal Cycle Active", "Review submitted self-appraisals for your engineering team.", "info", "#/performance"),
        (7, "AWS Certification Expiring in 40 Days", "Your AWS Developer Associate credential is due for renewal.", "warning", "#/employees/EMP-0007"),
        (7, "Latest Payslip Available", "Your monthly payslip PDF is ready for download.", "success", "#/payroll"),
        (7, "Broadband Reimbursement Approved", "Your ₹1,499 internet claim was approved by HR.", "success", "#/payroll"),
    ]
    for uid, title, msg, ntype, link in demo_notif_templates:
        notifications.append({"user_id": uid, "title": title, "message": msg, "notif_type": ntype, "link": link, "is_read": 0})
    # Add extra notifications so each admin role has 15+
    for uid in (1, 4, 5):
        for n_i in range(12):
            notifications.append({
                "user_id": uid,
                "title": f"System Digest #{n_i + 1}",
                "message": random.choice([
                    "Probation completion reminder for recent joiner.",
                    "Policy acknowledgement progress reached 85%.",
                    "Monthly attendance summary synced with payroll.",
                    "Asset audit verification scheduled for Vadodara HQ.",
                ]),
                "notif_type": "info",
                "link": "#/dashboard",
                "is_read": 1 if n_i > 5 else 0,
            })

    settings = [
        ("company_name", "TechNova Solutions Pvt. Ltd.", "Legal company name"),
        ("company_city", "Vadodara, Gujarat, India", "Headquarters city"),
        ("company_email", "hr@technova.com", "Primary HR contact email"),
        ("currency_symbol", "₹", "Default display currency"),
        ("currency_code", "INR", "ISO currency code"),
        ("date_format", "DD-MM-YYYY", "Default display date format"),
        ("timezone", "Asia/Kolkata", "System timezone"),
        ("pf_employee_pct", "12", "Employee Provident Fund %"),
        ("pf_employer_pct", "12", "Employer Provident Fund %"),
        ("pt_monthly_inr", "200", "Gujarat Professional Tax INR"),
        ("probation_days", "180", "Standard probation period in days"),
    ]

    return {
        "roles": roles,
        "permissions": permissions,
        "role_perm_map": role_perm_map,
        "locations": locations,
        "shifts": shifts,
        "departments": departments,
        "designations": designations,
        "employees": employees,
        "users": users,
        "addresses": addresses,
        "emergency_contacts": emergency_contacts,
        "dependents": dependents,
        "education_rows": education_rows,
        "experience_rows": experience_rows,
        "statutory_rows": statutory_rows,
        "bank_rows": bank_rows,
        "salary_structures": salary_structures,
        "salary_components": salary_components,
        "salary_revisions": salary_revisions,
        "loans_advances": loans_advances,
        "reimbursements": reimbursements,
        "payroll_runs": payroll_runs,
        "payslips": payslips,
        "payslip_items": payslip_items,
        "asset_categories": asset_categories,
        "category_fields": category_fields,
        "assets": assets,
        "asset_assignments": asset_assignments,
        "asset_tickets": asset_tickets,
        "asset_maintenance": asset_maintenance,
        "asset_kits": asset_kits,
        "asset_kit_items": asset_kit_items,
        "software_licenses": software_licenses,
        "license_assignments": license_assignments,
        "system_access": system_access,
        "holidays": holidays,
        "leave_types": leave_types,
        "leave_balances": leave_balances,
        "leave_requests": leave_requests,
        "attendance_records": attendance_records,
        "regularisation_requests": regularisation_requests,
        "employee_skills": employee_skills,
        "employee_certifications": employee_certifications,
        "projects": projects,
        "project_allocations": project_allocations,
        "performance_cycles": performance_cycles,
        "performance_reviews": performance_reviews,
        "goals": goals,
        "one_on_one_notes": one_on_one_notes,
        "trainings": trainings,
        "training_enrollments": training_enrollments,
        "onboarding_templates": onboarding_templates,
        "onboarding_tasks": onboarding_tasks,
        "offboarding_records": offboarding_records,
        "employee_documents": employee_documents,
        "announcements": announcements,
        "policies": policies,
        "policy_acknowledgements": policy_acknowledgements,
        "audit_logs": audit_logs,
        "notifications": notifications,
        "settings": settings,
    }


if __name__ == "__main__":
    payload = generate_seed_payload()
    if "--json" in sys.argv:
        sys.stdout.write(json.dumps(payload))
    else:
        print(f"Generated IT-EMS deterministic dataset: {len(payload['employees'])} employees, {len(payload['assets'])} assets, {len(payload['attendance_records'])} attendance rows, {len(payload['payslips'])} payslips, {len(payload['audit_logs'])} audit logs.")
