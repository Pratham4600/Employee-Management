-- IT-EMS Relational Database Schema (SQLite default, PostgreSQL-compatible standard SQL)
-- All monetary values are stored as INTEGER in paise (1 INR = 100 paise) to avoid floating-point errors.

PRAGMA foreign_keys = ON;

-- ==========================================
-- 1. RBAC & AUTHENTICATION
-- ==========================================
CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(50) NOT NULL UNIQUE,
    display_name VARCHAR(100) NOT NULL,
    description TEXT,
    is_system INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code VARCHAR(100) NOT NULL UNIQUE,
    module VARCHAR(50) NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role_id INTEGER NOT NULL REFERENCES roles(id),
    employee_id INTEGER,
    is_active INTEGER DEFAULT 1,
    must_change_password INTEGER DEFAULT 0,
    failed_attempts INTEGER DEFAULT 0,
    locked_until TEXT,
    last_login_at TEXT,
    reset_token VARCHAR(255),
    reset_token_expires TEXT,
    refresh_token VARCHAR(500),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT
);

-- ==========================================
-- 2. ORGANIZATION SETUP
-- ==========================================
CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    cost_center VARCHAR(50),
    head_employee_id INTEGER,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS designations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title VARCHAR(100) NOT NULL UNIQUE,
    level VARCHAR(20) NOT NULL, -- L1..L8
    department_id INTEGER REFERENCES departments(id),
    min_ctc_paise INTEGER DEFAULT 0,
    max_ctc_paise INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL UNIQUE,
    city VARCHAR(80) NOT NULL,
    state VARCHAR(80) NOT NULL,
    country VARCHAR(80) DEFAULT 'India',
    address TEXT,
    timezone VARCHAR(60) DEFAULT 'Asia/Kolkata',
    is_hq INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS shifts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(80) NOT NULL UNIQUE,
    start_time VARCHAR(10) NOT NULL, -- HH:MM
    end_time VARCHAR(10) NOT NULL,
    grace_minutes INTEGER DEFAULT 15,
    working_hours INTEGER DEFAULT 9,
    weekly_off TEXT DEFAULT 'Saturday,Sunday',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- 3. EMPLOYEE MASTER & PROFILE SUB-TABLES
-- ==========================================
CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    emp_code VARCHAR(20) NOT NULL UNIQUE, -- EMP-0001
    first_name VARCHAR(80) NOT NULL,
    middle_name VARCHAR(80),
    last_name VARCHAR(80) NOT NULL,
    display_name VARCHAR(160) NOT NULL,
    dob TEXT NOT NULL,
    gender VARCHAR(20) NOT NULL,
    marital_status VARCHAR(30) DEFAULT 'Single',
    blood_group VARCHAR(10),
    nationality VARCHAR(60) DEFAULT 'Indian',
    personal_email VARCHAR(150),
    personal_phone VARCHAR(25),
    work_email VARCHAR(150) NOT NULL UNIQUE,
    work_phone VARCHAR(25),
    avatar_url TEXT,
    avatar_color VARCHAR(20) DEFAULT '#4f46e5',
    doj TEXT NOT NULL,
    probation_end_date TEXT,
    confirmation_date TEXT,
    department_id INTEGER REFERENCES departments(id),
    designation_id INTEGER REFERENCES designations(id),
    job_level VARCHAR(10) DEFAULT 'L3',
    employment_type VARCHAR(30) DEFAULT 'Full-time', -- Full-time, Part-time, Contract, Intern, Consultant
    work_mode VARCHAR(20) DEFAULT 'Hybrid', -- On-site, Hybrid, Remote
    location_id INTEGER REFERENCES locations(id),
    desk_number VARCHAR(30),
    reporting_manager_id INTEGER REFERENCES employees(id),
    hr_partner_id INTEGER REFERENCES employees(id),
    status VARCHAR(30) DEFAULT 'Active', -- Active, On Notice, Resigned, Terminated, On Leave
    shift_id INTEGER REFERENCES shifts(id),
    weekly_off VARCHAR(50) DEFAULT 'Saturday,Sunday',
    notice_date TEXT,
    last_working_day TEXT,
    bench_status VARCHAR(20) DEFAULT 'On Project', -- On Project, On Bench, N/A
    bio TEXT,
    custom_data TEXT DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS employee_addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    address_type VARCHAR(20) NOT NULL, -- Current, Permanent
    line1 VARCHAR(200) NOT NULL,
    line2 VARCHAR(200),
    city VARCHAR(80) NOT NULL,
    state VARCHAR(80) NOT NULL,
    country VARCHAR(80) DEFAULT 'India',
    pin_code VARCHAR(12) NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    relation VARCHAR(50) NOT NULL,
    phone VARCHAR(25) NOT NULL,
    is_primary INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS dependents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    relation VARCHAR(50) NOT NULL,
    dob TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS employee_education (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    degree VARCHAR(120) NOT NULL,
    institute VARCHAR(200) NOT NULL,
    passing_year INTEGER,
    grade VARCHAR(40),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS employee_experience (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    company_name VARCHAR(150) NOT NULL,
    role_title VARCHAR(120) NOT NULL,
    from_date TEXT NOT NULL,
    to_date TEXT NOT NULL,
    reason_for_leaving TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS employee_skills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    skill_name VARCHAR(80) NOT NULL,
    category VARCHAR(50) DEFAULT 'Technical', -- Primary, Secondary, Cloud, Tool
    proficiency VARCHAR(30) DEFAULT 'Intermediate', -- Beginner, Intermediate, Expert
    years_exp REAL DEFAULT 1.0,
    is_primary INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS employee_certifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    issuer VARCHAR(120) NOT NULL,
    issue_date TEXT NOT NULL,
    expiry_date TEXT,
    credential_id VARCHAR(100),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    client_name VARCHAR(150) NOT NULL,
    tech_stack TEXT,
    start_date TEXT NOT NULL,
    end_date TEXT,
    status VARCHAR(30) DEFAULT 'Active',
    is_internal INTEGER DEFAULT 0,
    manager_id INTEGER REFERENCES employees(id),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS project_allocations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    role_in_project VARCHAR(100) NOT NULL,
    allocation_pct INTEGER DEFAULT 100,
    start_date TEXT NOT NULL,
    end_date TEXT,
    is_billable INTEGER DEFAULT 1,
    is_current INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS employee_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    doc_type VARCHAR(80) NOT NULL, -- Offer Letter, Appointment Letter, ID Proof, Address Proof, Education, Experience, Relieving, NDA, Resume
    title VARCHAR(150) NOT NULL,
    file_path TEXT NOT NULL,
    file_name VARCHAR(200) NOT NULL,
    mime_type VARCHAR(100) DEFAULT 'application/pdf',
    file_size INTEGER DEFAULT 0,
    uploaded_by INTEGER REFERENCES users(id),
    expiry_date TEXT,
    is_verified INTEGER DEFAULT 0,
    verified_by INTEGER REFERENCES users(id),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS employee_statutory_ids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
    pan_enc TEXT,
    pan_masked VARCHAR(20),
    aadhaar_enc TEXT,
    aadhaar_masked VARCHAR(25),
    uan VARCHAR(30),
    esi_number VARCHAR(30),
    passport_number_enc TEXT,
    passport_masked VARCHAR(25),
    passport_expiry TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bank_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
    account_holder VARCHAR(150) NOT NULL,
    bank_name VARCHAR(120) NOT NULL,
    account_number_enc TEXT NOT NULL,
    account_masked VARCHAR(30) NOT NULL,
    ifsc_code VARCHAR(20) NOT NULL,
    branch_name VARCHAR(120) NOT NULL,
    is_primary INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- 4. SALARY, PAYROLL, LOANS & REIMBURSEMENTS
-- ==========================================
CREATE TABLE IF NOT EXISTS salary_structures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    effective_from TEXT NOT NULL,
    annual_ctc_paise INTEGER NOT NULL,
    monthly_gross_paise INTEGER NOT NULL,
    monthly_net_paise INTEGER NOT NULL,
    employer_pf_paise INTEGER DEFAULT 0,
    gratuity_paise INTEGER DEFAULT 0,
    insurance_paise INTEGER DEFAULT 0,
    is_current INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS salary_components (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    structure_id INTEGER NOT NULL REFERENCES salary_structures(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    component_type VARCHAR(20) NOT NULL, -- Earning, Deduction, Employer
    monthly_amount_paise INTEGER NOT NULL,
    annual_amount_paise INTEGER NOT NULL,
    is_taxable INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS salary_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    effective_date TEXT NOT NULL,
    old_ctc_paise INTEGER NOT NULL,
    new_ctc_paise INTEGER NOT NULL,
    hike_pct REAL NOT NULL,
    reason VARCHAR(200),
    approved_by INTEGER REFERENCES employees(id),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payroll_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    month_key VARCHAR(7) NOT NULL UNIQUE, -- YYYY-MM
    month_label VARCHAR(40) NOT NULL,
    status VARCHAR(20) DEFAULT 'Draft', -- Draft, Processed, Paid
    total_employees INTEGER DEFAULT 0,
    total_gross_paise INTEGER DEFAULT 0,
    total_deductions_paise INTEGER DEFAULT 0,
    total_net_paise INTEGER DEFAULT 0,
    processed_by INTEGER REFERENCES users(id),
    processed_at TEXT,
    paid_at TEXT,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payslips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    payroll_run_id INTEGER NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    month_key VARCHAR(7) NOT NULL,
    working_days INTEGER DEFAULT 22,
    paid_days REAL DEFAULT 22,
    lop_days REAL DEFAULT 0,
    gross_paise INTEGER NOT NULL,
    total_deductions_paise INTEGER NOT NULL,
    bonus_paise INTEGER DEFAULT 0,
    reimbursement_paise INTEGER DEFAULT 0,
    loan_emi_paise INTEGER DEFAULT 0,
    net_paise INTEGER NOT NULL,
    ytd_gross_paise INTEGER DEFAULT 0,
    ytd_tax_paise INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'Draft',
    pdf_path TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(payroll_run_id, employee_id)
);

CREATE TABLE IF NOT EXISTS payslip_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    payslip_id INTEGER NOT NULL REFERENCES payslips(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    item_type VARCHAR(20) NOT NULL, -- Earning, Deduction
    amount_paise INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS loans_advances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    loan_type VARCHAR(40) NOT NULL, -- Salary Advance, Laptop Loan, Emergency Loan
    principal_paise INTEGER NOT NULL,
    emi_paise INTEGER NOT NULL,
    remaining_paise INTEGER NOT NULL,
    start_date TEXT NOT NULL,
    tenure_months INTEGER NOT NULL,
    status VARCHAR(20) DEFAULT 'Active', -- Active, Closed
    approved_by INTEGER REFERENCES employees(id),
    reason TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reimbursements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    category VARCHAR(50) NOT NULL, -- Travel, Internet, Certification, Medical, Meal
    amount_paise INTEGER NOT NULL,
    claim_date TEXT NOT NULL,
    description TEXT NOT NULL,
    receipt_path TEXT,
    status VARCHAR(20) DEFAULT 'Pending', -- Pending, Approved, Rejected, Paid
    reviewed_by INTEGER REFERENCES employees(id),
    reviewed_at TEXT,
    comment TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- 5. ATTENDANCE & LEAVE MANAGEMENT
-- ==========================================
CREATE TABLE IF NOT EXISTS holidays (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    holiday_date TEXT NOT NULL UNIQUE,
    name VARCHAR(120) NOT NULL,
    holiday_type VARCHAR(30) DEFAULT 'Public', -- National, Regional, Optional
    location_id INTEGER REFERENCES locations(id),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS attendance_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    att_date TEXT NOT NULL, -- YYYY-MM-DD
    check_in TEXT,
    check_out TEXT,
    work_hours REAL DEFAULT 0,
    overtime_hours REAL DEFAULT 0,
    status VARCHAR(30) NOT NULL, -- Present, WFH, Half-Day, Leave, Absent, Holiday, Weekend
    is_late INTEGER DEFAULT 0,
    is_early_leave INTEGER DEFAULT 0,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(employee_id, att_date)
);

CREATE TABLE IF NOT EXISTS regularisation_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    att_date TEXT NOT NULL,
    requested_in TEXT NOT NULL,
    requested_out TEXT NOT NULL,
    reason TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'Pending', -- Pending, Approved, Rejected
    reviewed_by INTEGER REFERENCES employees(id),
    reviewed_at TEXT,
    comment TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS leave_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(80) NOT NULL UNIQUE,
    annual_quota REAL NOT NULL,
    carry_forward_max REAL DEFAULT 0,
    is_paid INTEGER DEFAULT 1,
    requires_attachment INTEGER DEFAULT 0,
    color VARCHAR(20) DEFAULT '#3b82f6',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS leave_balances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    leave_type_id INTEGER NOT NULL REFERENCES leave_types(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    allocated REAL NOT NULL,
    used REAL DEFAULT 0,
    pending REAL DEFAULT 0,
    balance REAL NOT NULL,
    UNIQUE(employee_id, leave_type_id, year)
);

CREATE TABLE IF NOT EXISTS leave_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    leave_type_id INTEGER NOT NULL REFERENCES leave_types(id),
    from_date TEXT NOT NULL,
    to_date TEXT NOT NULL,
    days REAL NOT NULL,
    is_half_day INTEGER DEFAULT 0,
    half_day_session VARCHAR(20), -- First Half, Second Half
    reason TEXT NOT NULL,
    attachment_path TEXT,
    status VARCHAR(20) DEFAULT 'Pending', -- Pending, Approved, Rejected, Cancelled
    approver_id INTEGER REFERENCES employees(id),
    approver_comment TEXT,
    actioned_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- 6. IT ASSET & SOFTWARE LICENSE MANAGEMENT
-- ==========================================
CREATE TABLE IF NOT EXISTS asset_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(80) NOT NULL UNIQUE,
    prefix VARCHAR(10) DEFAULT 'AST',
    icon VARCHAR(50) DEFAULT 'bi-laptop',
    description TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS asset_category_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL REFERENCES asset_categories(id) ON DELETE CASCADE,
    field_key VARCHAR(60) NOT NULL,
    field_label VARCHAR(100) NOT NULL,
    field_type VARCHAR(30) DEFAULT 'text', -- text, number, select, boolean
    options TEXT, -- comma-separated for select
    is_required INTEGER DEFAULT 0,
    UNIQUE(category_id, field_key)
);

CREATE TABLE IF NOT EXISTS assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_code VARCHAR(25) NOT NULL UNIQUE, -- AST-00001
    category_id INTEGER NOT NULL REFERENCES asset_categories(id),
    brand VARCHAR(80) NOT NULL,
    model VARCHAR(120) NOT NULL,
    serial_number VARCHAR(120) NOT NULL UNIQUE,
    asset_tag VARCHAR(60) UNIQUE,
    purchase_date TEXT NOT NULL,
    purchase_price_paise INTEGER NOT NULL DEFAULT 0,
    vendor VARCHAR(120),
    invoice_number VARCHAR(80),
    invoice_path TEXT,
    warranty_start TEXT,
    warranty_end TEXT,
    amc_details TEXT,
    condition VARCHAR(30) DEFAULT 'Good', -- New, Good, Fair, Damaged
    status VARCHAR(30) DEFAULT 'In Stock', -- In Stock, Assigned, Under Repair, Lost, Retired
    location_id INTEGER REFERENCES locations(id),
    current_employee_id INTEGER REFERENCES employees(id),
    config TEXT NOT NULL DEFAULT '{}', -- JSON category-specific hardware/software configuration
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS asset_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    issued_at TEXT NOT NULL,
    issued_by INTEGER REFERENCES employees(id),
    issue_condition VARCHAR(30) DEFAULT 'Good',
    accessories_issued TEXT, -- JSON list
    purpose TEXT,
    expected_return_date TEXT,
    ack_at TEXT,
    returned_at TEXT,
    received_by INTEGER REFERENCES employees(id),
    return_condition VARCHAR(30),
    damage_notes TEXT,
    accessories_returned TEXT,
    data_wiped INTEGER DEFAULT 0,
    notes TEXT,
    handover_pdf_path TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS asset_kits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL UNIQUE, -- Developer Kit, Designer Kit, etc.
    target_role VARCHAR(80) NOT NULL,
    description TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS asset_kit_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kit_id INTEGER NOT NULL REFERENCES asset_kits(id) ON DELETE CASCADE,
    category_id INTEGER NOT NULL REFERENCES asset_categories(id),
    recommended_spec TEXT NOT NULL,
    quantity INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS asset_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_code VARCHAR(25) NOT NULL UNIQUE,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    reported_by INTEGER REFERENCES employees(id),
    reported_at TEXT NOT NULL,
    issue_summary VARCHAR(200) NOT NULL,
    description TEXT,
    priority VARCHAR(20) DEFAULT 'Medium', -- Low, Medium, High, Critical
    status VARCHAR(30) DEFAULT 'Open', -- Open, In Progress, Resolved, Closed
    assigned_to INTEGER REFERENCES employees(id),
    resolved_at TEXT,
    resolution_notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS asset_maintenance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    ticket_id INTEGER REFERENCES asset_tickets(id),
    maintenance_type VARCHAR(40) NOT NULL, -- Repair, Upgrade, Preventive
    vendor VARCHAR(120),
    sent_date TEXT NOT NULL,
    expected_return_date TEXT,
    actual_return_date TEXT,
    cost_paise INTEGER DEFAULT 0,
    is_warranty_claim INTEGER DEFAULT 0,
    upgrade_details TEXT, -- e.g. RAM 8GB -> 16GB
    status VARCHAR(30) DEFAULT 'In Progress', -- Scheduled, In Progress, Completed
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS software_licenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(120) NOT NULL,
    vendor VARCHAR(120) NOT NULL,
    license_type VARCHAR(40) DEFAULT 'Subscription', -- Per Seat, Floating, Enterprise, Perpetual
    total_seats INTEGER NOT NULL,
    cost_per_seat_paise INTEGER DEFAULT 0,
    total_cost_paise INTEGER DEFAULT 0,
    purchase_date TEXT,
    renewal_date TEXT,
    license_key_enc TEXT,
    license_key_masked VARCHAR(40),
    status VARCHAR(20) DEFAULT 'Active',
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS license_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    license_id INTEGER NOT NULL REFERENCES software_licenses(id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    assigned_at TEXT NOT NULL,
    assigned_by INTEGER REFERENCES employees(id),
    revoked_at TEXT,
    status VARCHAR(20) DEFAULT 'Active',
    UNIQUE(license_id, employee_id, status)
);

CREATE TABLE IF NOT EXISTS system_access (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    system_name VARCHAR(80) NOT NULL, -- Email, VPN, Git, AWS Console, Jira, Slack
    account_identifier VARCHAR(150),
    access_level VARCHAR(50) DEFAULT 'Standard',
    granted_at TEXT NOT NULL,
    granted_by INTEGER REFERENCES employees(id),
    revoked_at TEXT,
    revoked_by INTEGER REFERENCES employees(id),
    status VARCHAR(20) DEFAULT 'Active' -- Active, Revoked
);

-- ==========================================
-- 7. PERFORMANCE, TRAINING & ON/OFFBOARDING
-- ==========================================
CREATE TABLE IF NOT EXISTS performance_cycles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(120) NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status VARCHAR(30) DEFAULT 'Active', -- Draft, Active, Completed
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS performance_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cycle_id INTEGER NOT NULL REFERENCES performance_cycles(id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    reviewer_id INTEGER REFERENCES employees(id),
    self_rating REAL,
    self_comments TEXT,
    manager_rating REAL,
    manager_comments TEXT,
    final_rating REAL,
    promotion_recommended INTEGER DEFAULT 0,
    recommended_hike_pct REAL DEFAULT 0,
    status VARCHAR(30) DEFAULT 'Pending', -- Pending, Self Submitted, Completed
    submitted_at TEXT,
    completed_at TEXT,
    UNIQUE(cycle_id, employee_id)
);

CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cycle_id INTEGER REFERENCES performance_cycles(id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    weightage INTEGER DEFAULT 25,
    progress_pct INTEGER DEFAULT 0,
    target_date TEXT,
    status VARCHAR(30) DEFAULT 'In Progress', -- Not Started, In Progress, Completed
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS one_on_one_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    manager_id INTEGER NOT NULL REFERENCES employees(id),
    meeting_date TEXT NOT NULL,
    notes TEXT NOT NULL,
    action_items TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS trainings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title VARCHAR(150) NOT NULL,
    category VARCHAR(60) NOT NULL,
    instructor VARCHAR(120),
    duration_hours REAL DEFAULT 4,
    is_mandatory INTEGER DEFAULT 0,
    description TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS training_enrollments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    enrolled_at TEXT NOT NULL,
    due_date TEXT,
    completed_at TEXT,
    score INTEGER,
    status VARCHAR(30) DEFAULT 'Enrolled', -- Enrolled, In Progress, Completed
    UNIQUE(training_id, employee_id)
);

CREATE TABLE IF NOT EXISTS onboarding_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(120) NOT NULL,
    task_title VARCHAR(200) NOT NULL,
    owner_role VARCHAR(50) NOT NULL, -- HR, IT Admin, Manager, Employee
    due_days_offset INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS onboarding_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    task_title VARCHAR(200) NOT NULL,
    owner_role VARCHAR(50) NOT NULL,
    due_date TEXT,
    is_completed INTEGER DEFAULT 0,
    completed_by INTEGER REFERENCES users(id),
    completed_at TEXT,
    notes TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS offboarding_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
    resignation_date TEXT NOT NULL,
    notice_period_days INTEGER DEFAULT 60,
    last_working_day TEXT NOT NULL,
    exit_interview_done INTEGER DEFAULT 0,
    exit_interview_notes TEXT,
    kt_completed INTEGER DEFAULT 0,
    assets_returned INTEGER DEFAULT 0,
    access_revoked INTEGER DEFAULT 0,
    fnf_settled INTEGER DEFAULT 0,
    fnf_amount_paise INTEGER DEFAULT 0,
    relieving_letter_issued INTEGER DEFAULT 0,
    status VARCHAR(30) DEFAULT 'In Progress', -- In Progress, Completed
    completed_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- 8. COMMUNICATION, AUDIT & SETTINGS
-- ==========================================
CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title VARCHAR(200) NOT NULL,
    content TEXT NOT NULL,
    category VARCHAR(40) DEFAULT 'General', -- General, Policy, Event, IT, HR
    priority VARCHAR(20) DEFAULT 'Normal', -- Normal, Important, Urgent
    pinned INTEGER DEFAULT 0,
    published_by INTEGER REFERENCES employees(id),
    published_at TEXT DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS policies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title VARCHAR(180) NOT NULL,
    category VARCHAR(60) NOT NULL,
    version VARCHAR(20) DEFAULT '1.0',
    effective_date TEXT NOT NULL,
    content TEXT NOT NULL,
    requires_ack INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS policy_acknowledgements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    policy_id INTEGER NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    acknowledged_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(policy_id, employee_id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    notif_type VARCHAR(40) DEFAULT 'info', -- info, warning, success, alert
    link TEXT,
    is_read INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id),
    user_email VARCHAR(150),
    action VARCHAR(60) NOT NULL, -- CREATE, UPDATE, DELETE, VIEW_SENSITIVE, LOGIN, ASSIGN_ASSET, RUN_PAYROLL, RESET_DEMO
    entity_type VARCHAR(60) NOT NULL,
    entity_id VARCHAR(60),
    old_values TEXT,
    new_values TEXT,
    ip_address VARCHAR(60),
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS custom_fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type VARCHAR(50) NOT NULL, -- employee, asset
    field_key VARCHAR(60) NOT NULL,
    field_label VARCHAR(100) NOT NULL,
    field_type VARCHAR(30) DEFAULT 'text',
    options TEXT,
    is_required INTEGER DEFAULT 0,
    UNIQUE(entity_type, field_key)
);

CREATE TABLE IF NOT EXISTS employee_change_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    request_type VARCHAR(20) NOT NULL, -- UPDATE, SALARY_UPDATE, DELETE
    requested_by_user_id INTEGER NOT NULL REFERENCES users(id),
    requested_by_role VARCHAR(40) NOT NULL,
    requested_by_name VARCHAR(160) NOT NULL,
    approver_role VARCHAR(40) NOT NULL, -- employee, super_admin, hr
    approver_user_id INTEGER REFERENCES users(id),
    changes_json TEXT NOT NULL DEFAULT '{}',
    status VARCHAR(20) DEFAULT 'Pending', -- Pending, Approved, Rejected, Cancelled
    responded_by_user_id INTEGER REFERENCES users(id),
    response_comment TEXT,
    responded_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- INDEXES FOR PERFORMANCE (scales to 5,000+ employees)
-- ==========================================
CREATE INDEX IF NOT EXISTS idx_employees_dept ON employees(department_id);
CREATE INDEX IF NOT EXISTS idx_employees_status ON employees(status);
CREATE INDEX IF NOT EXISTS idx_employees_manager ON employees(reporting_manager_id);
CREATE INDEX IF NOT EXISTS idx_employees_code ON employees(emp_code);
CREATE INDEX IF NOT EXISTS idx_att_emp_date ON attendance_records(employee_id, att_date);
CREATE INDEX IF NOT EXISTS idx_att_date ON attendance_records(att_date);
CREATE INDEX IF NOT EXISTS idx_leave_emp ON leave_requests(employee_id, status);
CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);
CREATE INDEX IF NOT EXISTS idx_assets_emp ON assets(current_employee_id);
CREATE INDEX IF NOT EXISTS idx_asset_assign_asset ON asset_assignments(asset_id, returned_at);
CREATE INDEX IF NOT EXISTS idx_asset_assign_emp ON asset_assignments(employee_id, issued_at);
CREATE INDEX IF NOT EXISTS idx_payslips_run ON payslips(payroll_run_id, employee_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
