import { api, downloadFile, formatDate, getInitials, statusBadge, escapeHtml } from '../api.js';
import { hasRole } from '../auth.js';
import { renderDataTable } from '../components/table.js';
import { openModal, closeModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { initPageEffects, setButtonLoading } from '../animations.js';

export async function renderEmployeesPage(container) {
  let state = {
    search: '',
    department_id: '',
    status: '',
    work_mode: '',
    include_archived: false,
    view: 'table', // table | grid
    sort: 'emp_code',
    order: 'asc',
    page: 1,
    limit: 15,
  };

  const canEdit = hasRole('super_admin', 'hr');

  const [deptRes, desigRes, locRes] = await Promise.all([
    api('/departments'),
    api('/designations'),
    api('/locations'),
  ]);
  const depts = deptRes.data;
  const desigs = desigRes.data;
  const locs = locRes.data;

  container.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-3 mb-3" data-reveal="fade-up">
      <div>
        <h1 style="font-size:24px;">Employee Directory</h1>
        <p class="text-muted" style="margin:2px 0 0;">Search profiles, technical skills, laptops & reporting hierarchy</p>
      </div>
      <div class="flex items-center gap-2 flex-wrap">
        <div class="btn-group flex gap-1">
          <button id="view-table-btn" class="btn btn-primary btn-sm"><i class="bi bi-table"></i> Table</button>
          <button id="view-grid-btn" class="btn btn-outline btn-sm"><i class="bi bi-grid-3x3-gap"></i> 3D Flip Grid</button>
        </div>
        <button id="exp-xlsx-btn" class="btn btn-outline btn-sm"><i class="bi bi-file-earmark-excel text-success"></i> Excel</button>
        <button id="exp-csv-btn" class="btn btn-outline btn-sm"><i class="bi bi-filetype-csv"></i> CSV</button>
        ${canEdit ? `
          <button id="imp-emp-btn" class="btn btn-outline btn-sm"><i class="bi bi-upload"></i> Import</button>
          <button id="add-emp-btn" class="btn btn-primary btn-sm"><i class="bi bi-person-plus-fill"></i> Add Employee</button>
        ` : ''}
      </div>
    </div>

    <div class="card mb-3" data-reveal="fade-up">
      <div class="grid-filter">
        <div>
          <label class="form-label">Search Name, ID, Email, or Skill (e.g. React, AWS)</label>
          <input id="emp-search" type="search" placeholder="Search Riya, EMP-0007, Python..." />
        </div>
        <div>
          <label class="form-label">Department</label>
          <select id="emp-dept">
            <option value="">All Departments</option>
            ${depts.map((d) => `<option value="${d.id}">${escapeHtml(d.name)} (${d.headcount})</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="form-label">Status</label>
          <select id="emp-status">
            <option value="">All Statuses</option>
            <option>Active</option><option>On Notice</option><option>On Leave</option><option>Resigned</option><option>Terminated</option>
          </select>
        </div>
        <div>
          <label class="form-label">Work Mode</label>
          <select id="emp-mode">
            <option value="">All Modes</option>
            <option>Hybrid</option><option>On-site</option><option>Remote</option>
          </select>
        </div>
        <label class="flex items-center gap-1" style="font-size:12.5px;padding-bottom:8px;cursor:pointer;white-space:nowrap;">
          <input id="emp-archived" type="checkbox" style="width:auto;" /> Show Archived
        </label>
      </div>
    </div>

    <div id="emp-list-region">
      <div class="skeleton skeleton-card"></div>
    </div>
  `;

  const listEl = container.querySelector('#emp-list-region');

  async function loadEmployees() {
    const qs = new URLSearchParams({
      search: state.search,
      department_id: state.department_id,
      status: state.status,
      work_mode: state.work_mode,
      include_archived: state.include_archived ? '1' : '0',
      sort: state.sort,
      order: state.order,
      page: String(state.page),
      limit: String(state.limit),
    });
    const res = await api(`/employees?${qs.toString()}`);
    const rows = res.data;
    const meta = res.meta;

    if (state.view === 'grid') {
      listEl.innerHTML = `
        <div class="grid grid-auto">
          ${rows.map((r, i) => `
            <div class="flip-card" data-reveal="fade-up" data-delay="${Math.min(i * 40, 350)}">
              <div class="flip-card-inner">
                <div class="flip-face">
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-subtle" style="font-size:11.5px;font-weight:700;">${r.emp_code}</span>
                    ${statusBadge(r.status)}
                  </div>
                  <div class="flex flex-col items-center" style="text-align:center;margin:8px 0;">
                    <div class="avatar" style="width:58px;height:58px;font-size:19px;background:${r.avatar_color};margin-bottom:8px;">${getInitials(r.display_name)}</div>
                    <strong style="font-size:15px;">${escapeHtml(r.display_name)}</strong>
                    <div class="text-muted" style="font-size:12px;">${escapeHtml(r.designation_title || '')}</div>
                    <span class="badge badge-neutral mt-2">${escapeHtml(r.department_name || '')}</span>
                  </div>
                  <div class="flex justify-between text-subtle" style="font-size:11.5px;">
                    <span><i class="bi bi-geo-alt"></i> ${escapeHtml(r.location_city || '')}</span>
                    <span>Hover to flip <i class="bi bi-arrow-repeat"></i></span>
                  </div>
                </div>
                <div class="flip-face flip-back">
                  <div>
                    <strong style="font-size:14px;color:var(--primary);">${escapeHtml(r.display_name)}</strong>
                    <div class="text-subtle" style="font-size:11.5px;margin-bottom:10px;">${escapeHtml(r.work_email)}</div>
                    <div style="font-size:12px;margin-bottom:6px;"><i class="bi bi-laptop text-accent"></i> ${escapeHtml(r.primary_laptop || 'No laptop assigned')}</div>
                    <div style="font-size:12px;margin-bottom:6px;"><i class="bi bi-diagram-2"></i> Mgr: ${escapeHtml(r.manager_name || 'Board')}</div>
                    <div style="font-size:11.5px;color:var(--text-muted);"><i class="bi bi-code-slash"></i> ${escapeHtml(r.top_skills || 'General Operations')}</div>
                  </div>
                  <a href="#/employees/${r.emp_code}" class="btn btn-primary btn-sm w-full"><i class="bi bi-person-lines-fill"></i> Open Profile</a>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
        ${meta.totalPages > 1 ? `
          <div class="pagination mt-4">
            <span class="text-muted">Page ${meta.page} of ${meta.totalPages} (${meta.total} employees)</span>
            <div class="flex gap-1">
              <button class="btn btn-outline btn-sm" id="grid-prev" ${meta.page <= 1 ? 'disabled' : ''}>Prev</button>
              <button class="btn btn-outline btn-sm" id="grid-next" ${meta.page >= meta.totalPages ? 'disabled' : ''}>Next</button>
            </div>
          </div>
        ` : ''}
      `;
      listEl.querySelector('#grid-prev')?.addEventListener('click', () => { state.page--; loadEmployees(); });
      listEl.querySelector('#grid-next')?.addEventListener('click', () => { state.page++; loadEmployees(); });
      initPageEffects(listEl);
      return;
    }

    renderDataTable(listEl, {
      columns: [
        {
          key: 'emp_code',
          label: 'ID',
          render: (r) => `<a href="#/employees/${r.emp_code}" class="font-mono" style="font-weight:700;">${r.emp_code}</a>`,
        },
        {
          key: 'display_name',
          label: 'Employee',
          render: (r) => `
            <div class="avatar-popover-wrap gap-2">
              <div class="avatar" style="background:${r.avatar_color};">${getInitials(r.display_name)}</div>
              <div>
                <a href="#/employees/${r.emp_code}" style="font-weight:600;color:var(--text);">${escapeHtml(r.display_name)}</a>
                <div class="text-subtle" style="font-size:11.5px;">${escapeHtml(r.work_email)}</div>
              </div>
              <div class="avatar-popover">
                <strong>${escapeHtml(r.display_name)}</strong>
                <div class="text-muted" style="font-size:11.5px;">${escapeHtml(r.designation_title || '')}</div>
                <div class="text-subtle mt-2" style="font-size:11px;"><i class="bi bi-laptop"></i> ${escapeHtml(r.primary_laptop || 'No laptop')}</div>
                <div class="text-subtle" style="font-size:11px;"><i class="bi bi-geo-alt"></i> ${escapeHtml(r.location_city || '')} • ${r.work_mode}</div>
              </div>
            </div>
          `,
        },
        { key: 'department', label: 'Department', render: (r) => `<strong>${escapeHtml(r.department_name || '-')}</strong><div class="text-subtle" style="font-size:11.5px;">${escapeHtml(r.designation_title || '')}</div>` },
        { key: 'work_mode', label: 'Location / Mode', render: (r) => `${escapeHtml(r.location_city || '-')} <span class="badge badge-neutral">${r.work_mode}</span>`, sortable: false },
        { key: 'doj', label: 'Joined', render: (r) => formatDate(r.doj) },
        { key: 'status', label: 'Status', render: (r) => `${statusBadge(r.status)} ${r.deleted_at ? '<span class="badge badge-danger">Archived</span>' : ''}` },
        {
          key: 'actions',
          label: 'Actions',
          sortable: false,
          render: (r) => `
            <div class="flex gap-1 row-actions">
              <a href="#/employees/${r.emp_code}" class="btn btn-outline btn-sm" title="View Profile"><i class="bi bi-eye"></i></a>
              ${canEdit && !r.deleted_at ? `<button class="btn btn-outline btn-sm emp-arch-btn" data-id="${r.id}" data-name="${escapeHtml(r.display_name)}" title="Archive"><i class="bi bi-archive"></i></button>` : ''}
              ${canEdit && r.deleted_at ? `<button class="btn btn-success btn-sm emp-rest-btn" data-id="${r.id}" title="Restore"><i class="bi bi-arrow-counterclockwise"></i></button>` : ''}
            </div>
          `,
        },
      ],
      rows,
      sortBy: state.sort,
      sortOrder: state.order,
      onSort: (col) => {
        if (state.sort === col) state.order = state.order === 'asc' ? 'desc' : 'asc';
        else { state.sort = col; state.order = 'asc'; }
        loadEmployees();
      },
      page: meta.page,
      totalPages: meta.totalPages,
      total: meta.total,
      onPage: (p) => { state.page = p; loadEmployees(); },
    });

    listEl.querySelectorAll('.emp-arch-btn').forEach((b) => {
      b.onclick = async () => {
        if (await confirmDialog({ title: 'Request Employee Deletion', message: `Deleting ${b.dataset.name} requires both HR Manager and Super Admin to agree. Send deletion approval request?`, confirmLabel: 'Send Delete Request', danger: true })) {
          try {
            const delRes = await api(`/employees/${b.dataset.id}`, { method: 'DELETE' });
            showToast(delRes.message || 'Deletion request sent for approval', 'info', 5500);
            loadEmployees();
          } catch (err) {
            showToast(err.message, 'error');
          }
        }
      };
    });
    listEl.querySelectorAll('.emp-rest-btn').forEach((b) => {
      b.onclick = async () => {
        await api(`/employees/${b.dataset.id}/restore`, { method: 'POST' });
        showToast('Employee restored', 'success');
        loadEmployees();
      };
    });

    initPageEffects(listEl);
  }

  let searchTimer = null;
  container.querySelector('#emp-search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.search = e.target.value.trim(); state.page = 1; loadEmployees(); }, 220);
  });
  container.querySelector('#emp-dept').onchange = (e) => { state.department_id = e.target.value; state.page = 1; loadEmployees(); };
  container.querySelector('#emp-status').onchange = (e) => { state.status = e.target.value; state.page = 1; loadEmployees(); };
  container.querySelector('#emp-mode').onchange = (e) => { state.work_mode = e.target.value; state.page = 1; loadEmployees(); };
  container.querySelector('#emp-archived').onchange = (e) => { state.include_archived = e.target.checked; state.page = 1; loadEmployees(); };

  container.querySelector('#view-table-btn').onclick = () => {
    state.view = 'table';
    container.querySelector('#view-table-btn').className = 'btn btn-primary btn-sm';
    container.querySelector('#view-grid-btn').className = 'btn btn-outline btn-sm';
    loadEmployees();
  };
  container.querySelector('#view-grid-btn').onclick = () => {
    state.view = 'grid';
    container.querySelector('#view-grid-btn').className = 'btn btn-primary btn-sm';
    container.querySelector('#view-table-btn').className = 'btn btn-outline btn-sm';
    loadEmployees();
  };

  container.querySelector('#exp-xlsx-btn').onclick = () => downloadFile('/employees/export?format=xlsx', 'employees.xlsx').catch((e) => showToast(e.message, 'error'));
  container.querySelector('#exp-csv-btn').onclick = () => downloadFile('/employees/export?format=csv', 'employees.csv').catch((e) => showToast(e.message, 'error'));

  container.querySelector('#imp-emp-btn')?.addEventListener('click', () => {
    openModal({
      title: 'Import Employees (CSV / Excel Validation)',
      bodyHtml: `
        <p class="text-muted">Upload a CSV or XLSX file with columns: <code>first_name, last_name, work_email, dob, doj, pan</code>. Python pandas/openpyxl service validates every row.</p>
        <input id="imp-file" type="file" accept=".csv,.xlsx" class="mb-3" />
        <button id="imp-run" class="btn btn-primary">Validate Import File</button>
        <div id="imp-res" class="mt-3"></div>
      `,
      onMount(dlg) {
        dlg.querySelector('#imp-run').onclick = async () => {
          const f = dlg.querySelector('#imp-file').files[0];
          if (!f) return showToast('Choose a file first', 'warning');
          const fd = new FormData();
          fd.append('file', f);
          try {
            const res = await api('/employees/import', { method: 'POST', body: fd });
            const d = res.data;
            dlg.querySelector('#imp-res').innerHTML = `
              <div class="badge badge-success">Valid Rows: ${d.valid_rows.length}</div>
              <div class="badge badge-danger">Errors: ${d.errors.length}</div>
              <pre style="font-size:11.5px;background:var(--surface-2);padding:10px;border-radius:8px;margin-top:10px;max-height:180px;overflow:auto;">${escapeHtml(JSON.stringify(d, null, 2))}</pre>
            `;
          } catch (err) {
            showToast(err.message, 'error');
          }
        };
      },
    });
  });

  container.querySelector('#add-emp-btn')?.addEventListener('click', () => {
    const draft = JSON.parse(localStorage.getItem('ems_emp_draft') || '{}');
    openModal({
      title: 'Add New Employee (Multi-Step Wizard)',
      maxWidth: '640px',
      bodyHtml: `
        <form id="add-emp-form">
          <div class="tabs-bar" id="wiz-tabs">
            <button type="button" class="tab-btn active" data-step="1">1. Personal</button>
            <button type="button" class="tab-btn" data-step="2">2. Job & Org</button>
            <button type="button" class="tab-btn" data-step="3">3. Salary & Statutory</button>
          </div>
          <div class="wiz-pane" data-step="1">
            <div class="grid grid-2">
              <div class="form-group"><label class="form-label">First Name *</label><input name="first_name" required value="${escapeHtml(draft.first_name || '')}" /></div>
              <div class="form-group"><label class="form-label">Last Name *</label><input name="last_name" required value="${escapeHtml(draft.last_name || '')}" /></div>
              <div class="form-group"><label class="form-label">Date of Birth * (Age >= 18)</label><input name="dob" type="date" required value="${draft.dob || '1997-06-15'}" /></div>
              <div class="form-group"><label class="form-label">Gender *</label><select name="gender"><option>Female</option><option>Male</option><option>Other</option></select></div>
              <div class="form-group"><label class="form-label">Work Email *</label><input name="work_email" type="email" required value="${escapeHtml(draft.work_email || '')}" placeholder="name@technova.com" /></div>
              <div class="form-group"><label class="form-label">Personal Phone (+91...)</label><input name="personal_phone" value="${escapeHtml(draft.personal_phone || '+91 9876543210')}" /></div>
            </div>
          </div>
          <div class="wiz-pane" data-step="2" style="display:none;">
            <div class="grid grid-2">
              <div class="form-group"><label class="form-label">Department</label><select name="department_id">${depts.map((d) => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('')}</select></div>
              <div class="form-group"><label class="form-label">Designation</label><select name="designation_id">${desigs.map((g) => `<option value="${g.id}">${escapeHtml(g.title)} (${g.level})</option>`).join('')}</select></div>
              <div class="form-group"><label class="form-label">Date of Joining *</label><input name="doj" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
              <div class="form-group"><label class="form-label">Work Mode</label><select name="work_mode"><option>Hybrid</option><option>On-site</option><option>Remote</option></select></div>
              <div class="form-group"><label class="form-label">Location</label><select name="location_id">${locs.map((l) => `<option value="${l.id}">${escapeHtml(l.name)}</option>`).join('')}</select></div>
              <div class="form-group"><label class="form-label">Employment Type</label><select name="employment_type"><option>Full-time</option><option>Contract</option><option>Intern</option><option>Consultant</option></select></div>
            </div>
          </div>
          <div class="wiz-pane" data-step="3" style="display:none;">
            <div class="grid grid-2">
              <div class="form-group"><label class="form-label">Annual CTC (INR ₹)</label><input name="annual_ctc_inr" type="number" value="1200000" min="100000" /></div>
              <div class="form-group"><label class="form-label">PAN (ABCDE1234F)</label><input name="pan" placeholder="ABCDE1234F" /></div>
              <div class="form-group"><label class="form-label">Aadhaar (12 digits)</label><input name="aadhaar" placeholder="234567890123" /></div>
            </div>
            <p class="text-subtle" style="font-size:12px;">Default onboarding tasks, leave balances & user login (Welcome@123) will be auto-created.</p>
          </div>
          <div class="flex justify-between mt-3">
            <button type="button" id="save-draft-btn" class="btn btn-outline btn-sm">Save Draft</button>
            <button type="submit" id="create-emp-submit" class="btn btn-primary">Create Employee</button>
          </div>
        </form>
      `,
      onMount(dlg) {
        dlg.querySelectorAll('#wiz-tabs .tab-btn').forEach((tb) => {
          tb.onclick = () => {
            dlg.querySelectorAll('#wiz-tabs .tab-btn').forEach((x) => x.classList.remove('active'));
            tb.classList.add('active');
            dlg.querySelectorAll('.wiz-pane').forEach((p) => { p.style.display = p.dataset.step === tb.dataset.step ? 'block' : 'none'; });
          };
        });
        dlg.querySelector('#save-draft-btn').onclick = () => {
          const data = Object.fromEntries(new FormData(dlg.querySelector('#add-emp-form')));
          localStorage.setItem('ems_emp_draft', JSON.stringify(data));
          showToast('Draft saved locally', 'info');
        };
        dlg.querySelector('#add-emp-form').onsubmit = async (ev) => {
          ev.preventDefault();
          const btn = dlg.querySelector('#create-emp-submit');
          const data = Object.fromEntries(new FormData(ev.target));
          setButtonLoading(btn, true);
          try {
            await api('/employees', { method: 'POST', body: data });
            localStorage.removeItem('ems_emp_draft');
            closeModal();
            showToast(`Created employee ${data.first_name} ${data.last_name}`, 'success');
            loadEmployees();
          } catch (err) {
            setButtonLoading(btn, false);
            showToast(err.message, 'error');
          }
        };
      },
    });
  });

  await loadEmployees();
}
