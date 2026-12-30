import { api, downloadFile, formatINR, formatDate, statusBadge, escapeHtml } from '../api.js';
import { hasRole } from '../auth.js';
import { openModal, closeModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { initPageEffects, isReducedMotion, setReducedMotion, celebrateSuccess } from '../animations.js';

// 1. ONBOARDING & OFFBOARDING
export async function renderOnboardingPage(container) {
  const canOffboard = hasRole('super_admin', 'hr', 'it_admin');
  const [obRes, offRes] = await Promise.all([
    api('/onboarding'),
    canOffboard ? api('/offboarding') : Promise.resolve({ data: [] }),
  ]);
  const onboardingList = obRes.data;
  const offboardingList = offRes.data;

  container.innerHTML = `
    <div class="mb-4" data-reveal="fade-up">
      <h1 style="font-size:24px;">Employee Onboarding & Offboarding</h1>
      <p class="text-muted">Track Day-1 IT/HR checklists and enforce asset return clearance on exit</p>
    </div>

    <h3 class="mb-2">Active Onboarding Checklists (${onboardingList.length})</h3>
    <div class="grid grid-3 mb-4">
      ${onboardingList.map((o, idx) => `
        <div class="card card-hover" data-reveal="fade-up" data-delay="${idx * 60}">
          <div class="flex justify-between items-center mb-2">
            <div><a href="#/employees/${o.emp_code}"><strong>${escapeHtml(o.display_name)}</strong></a><div class="text-subtle" style="font-size:11.5px;">${escapeHtml(o.department_name)} • Joined ${formatDate(o.doj)}</div></div>
            <span class="badge badge-primary">${o.progress_pct}%</span>
          </div>
          <div class="progress-track mb-3"><div class="progress-fill" style="width:${o.progress_pct}%;"></div></div>
          ${o.tasks.map((t) => `
            <label class="flex items-center gap-2" style="font-size:12.5px;padding:4px 0;cursor:pointer;">
              <input type="checkbox" class="ob-chk" data-id="${t.id}" ${t.is_completed ? 'checked' : ''} style="width:auto;" />
              <span style="${t.is_completed ? 'text-decoration:line-through;opacity:0.65;' : ''}">${escapeHtml(t.task_title)}</span>
              <small class="text-subtle" style="margin-left:auto;">${t.owner_role}</small>
            </label>
          `).join('')}
        </div>
      `).join('')}
    </div>

    ${canOffboard ? `
      <h3 class="mb-2">Offboarding & Exit Clearance (${offboardingList.length})</h3>
      <div class="grid grid-3">
        ${offboardingList.map((f) => `
          <div class="card" style="${f.unreturned_assets_count > 0 ? 'border-left:4px solid var(--danger);' : ''}" data-reveal="fade-up">
            <div class="flex justify-between items-center mb-2">
              <div><a href="#/employees/${f.emp_code}"><strong>${escapeHtml(f.display_name)}</strong></a><div class="text-subtle" style="font-size:11.5px;">LWD: ${formatDate(f.last_working_day)}</div></div>
              ${statusBadge(f.status)}
            </div>
            ${f.unreturned_assets_count > 0 ? `<div class="badge badge-danger mb-2"><i class="bi bi-laptop"></i> Blocked: ${f.unreturned_assets_count} Unreturned Asset(s)</div>` : '<div class="badge badge-success mb-2">All Assets Cleared</div>'}
            <div style="font-size:12.5px;" class="flex flex-col gap-1">
              <span>${f.exit_interview_done ? '✅' : '⬜'} Exit Interview</span>
              <span>${f.kt_completed ? '✅' : '⬜'} Knowledge Transfer</span>
              <span>${f.unreturned_assets_count === 0 ? '✅' : '❌'} All IT Assets Returned</span>
              <span>${f.active_access_count === 0 ? '✅' : '⚠️'} System Access Revoked (${f.active_access_count} active)</span>
            </div>
            ${f.status !== 'Completed' ? `<button class="btn btn-primary btn-sm w-full mt-3 off-complete-btn" data-id="${f.id}">Mark Offboarding Complete</button>` : ''}
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;

  container.querySelectorAll('.ob-chk').forEach((chk) => {
    chk.onchange = async () => {
      await api(`/onboarding/tasks/${chk.dataset.id}`, { method: 'PATCH', body: { is_completed: chk.checked } });
      showToast('Onboarding task updated', 'success');
      renderOnboardingPage(container);
    };
  });

  container.querySelectorAll('.off-complete-btn').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(`/offboarding/${btn.dataset.id}`, { method: 'PATCH', body: { status: 'Completed' } });
        celebrateSuccess('Offboarding Completed!');
        renderOnboardingPage(container);
      } catch (err) {
        showToast(err.message, 'error', 5500);
      }
    };
  });

  initPageEffects(container);
}

// 2. PERFORMANCE & OKRs
export async function renderPerformancePage(container) {
  const [cycRes, revRes, goalRes] = await Promise.all([
    api('/performance/cycles'),
    api('/performance/reviews'),
    api('/goals'),
  ]);
  const cycles = cycRes.data;
  const reviews = revRes.data;
  const goals = goalRes.data;

  container.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-3 mb-4" data-reveal="fade-up">
      <div>
        <h1 style="font-size:24px;">Performance Reviews & OKRs</h1>
        <p class="text-muted">Review cycles, self & manager evaluations, ratings & goal tracking</p>
      </div>
      <button id="add-goal-btn" class="btn btn-primary btn-sm"><i class="bi bi-bullseye"></i> Add Goal / OKR</button>
    </div>

    <div class="grid grid-2 mb-4">
      ${cycles.map((c) => `
        <div class="card" data-reveal="fade-up">
          <div class="flex justify-between items-center">
            <strong>${escapeHtml(c.name)}</strong>
            ${statusBadge(c.status)}
          </div>
          <div class="text-subtle" style="font-size:12.5px;margin-top:4px;">${formatDate(c.start_date)} to ${formatDate(c.end_date)}</div>
        </div>
      `).join('')}
    </div>

    <div class="grid grid-3">
      <div class="card" style="grid-column:span 2;" data-reveal="fade-up">
        <div class="card-header"><span class="card-title"><i class="bi bi-star-half text-warning"></i> Appraisals (${reviews.length})</span></div>
        <div class="table-wrap" style="max-height:430px;overflow:auto;">
          <table class="data-table">
            <thead><tr><th>Cycle</th><th>Employee</th><th>Self</th><th>Manager</th><th>Final</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${reviews.slice(0, 45).map((r) => `
                <tr>
                  <td><small>${escapeHtml(r.cycle_name)}</small></td>
                  <td><a href="#/employees/${r.emp_code}"><strong>${escapeHtml(r.display_name)}</strong></a><div class="text-subtle" style="font-size:11px;">${escapeHtml(r.department_name)}</div></td>
                  <td>${r.self_rating || '-'}</td>
                  <td>${r.manager_rating || '-'}</td>
                  <td><strong>${r.final_rating || '-'}</strong></td>
                  <td>${statusBadge(r.status)}</td>
                  <td>${r.status !== 'Completed' ? `<button class="btn btn-outline btn-sm rev-eval-btn" data-id="${r.id}" data-name="${escapeHtml(r.display_name)}">Evaluate</button>` : 'Done'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card" data-reveal="fade-up" data-delay="80">
        <div class="card-header"><span class="card-title"><i class="bi bi-bullseye text-accent"></i> Active Goals / OKRs</span></div>
        <div style="max-height:420px;overflow:auto;">
          ${goals.slice(0, 10).map((g) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--border);">
              <div class="flex justify-between"><strong>${escapeHtml(g.display_name)}</strong><span class="badge badge-info">${g.progress_pct}%</span></div>
              <div style="font-size:12.5px;">${escapeHtml(g.title)}</div>
              <div class="progress-track mt-1"><div class="progress-fill" style="width:${g.progress_pct}%;"></div></div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('.rev-eval-btn').forEach((b) => {
    b.onclick = () => {
      openModal({
        title: `Submit Evaluation — ${b.dataset.name}`,
        maxWidth: '440px',
        bodyHtml: `<form id="eval-form">
          <div class="form-group"><label class="form-label">Rating (1 to 5)</label><input name="rating" type="number" min="1" max="5" step="0.5" value="4" required /></div>
          <div class="form-group"><label class="form-label">Comments</label><textarea name="comments" rows="3" required>Consistent delivery, strong technical ownership.</textarea></div>
          <button class="btn btn-primary w-full">Submit Review</button>
        </form>`,
        onMount(dlg) {
          dlg.querySelector('#eval-form').onsubmit = async (ev) => {
            ev.preventDefault();
            const fd = Object.fromEntries(new FormData(ev.target));
            const body = hasRole('super_admin', 'hr', 'manager')
              ? { manager_rating: fd.rating, manager_comments: fd.comments, self_rating: fd.rating, self_comments: fd.comments }
              : { self_rating: fd.rating, self_comments: fd.comments };
            await api(`/performance/reviews/${b.dataset.id}/submit`, { method: 'POST', body });
            closeModal();
            showToast('Performance review submitted', 'success');
            renderPerformancePage(container);
          };
        },
      });
    };
  });

  container.querySelector('#add-goal-btn').onclick = () => {
    openModal({
      title: 'Add Goal / OKR',
      maxWidth: '420px',
      bodyHtml: `<form id="goal-form">
        <div class="form-group"><label class="form-label">Goal Title</label><input name="title" required placeholder="Reduce API p95 latency by 30%" /></div>
        <div class="form-group"><label class="form-label">Weightage %</label><input name="weightage" type="number" value="25" /></div>
        <button class="btn btn-primary w-full">Create Goal</button>
      </form>`,
      onMount(dlg) {
        dlg.querySelector('#goal-form').onsubmit = async (ev) => {
          ev.preventDefault();
          await api('/goals', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) });
          closeModal();
          showToast('Goal added', 'success');
          renderPerformancePage(container);
        };
      },
    });
  };

  initPageEffects(container);
}

// 3. TRAINING
export async function renderTrainingPage(container) {
  const res = await api('/trainings');
  const { courses, myEnrollments } = res.data;

  container.innerHTML = `
    <div class="mb-4" data-reveal="fade-up">
      <h1 style="font-size:24px;">Learning & Training Portal</h1>
      <p class="text-muted">Mandatory compliance modules, technical upskilling & completion tracking</p>
    </div>

    <div class="grid grid-3 mb-4">
      ${courses.map((c, idx) => `
        <div class="card card-hover" data-tilt data-reveal="fade-up" data-delay="${idx * 55}">
          <div class="flex justify-between items-center mb-2">
            <span class="badge badge-primary">${escapeHtml(c.category)}</span>
            ${c.is_mandatory ? '<span class="badge badge-danger">Mandatory</span>' : '<span class="badge badge-neutral">Optional</span>'}
          </div>
          <strong style="font-size:15px;">${escapeHtml(c.title)}</strong>
          <div class="text-subtle mt-1" style="font-size:12px;">Instructor: ${escapeHtml(c.instructor)} • ${c.duration_hours} hrs</div>
          <div class="mt-3 flex justify-between items-center">
            <small class="text-muted">${c.completed_count} / ${c.enrolled_count} completed</small>
            <button class="btn btn-outline btn-sm tr-enroll-btn" data-id="${c.id}">Enroll</button>
          </div>
        </div>
      `).join('')}
    </div>

    ${myEnrollments.length ? `
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><span class="card-title"><i class="bi bi-mortarboard text-accent"></i> My Enrolled Courses</span></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Course</th><th>Category</th><th>Due Date</th><th>Score</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${myEnrollments.map((m) => `
                <tr>
                  <td><strong>${escapeHtml(m.title)}</strong></td>
                  <td>${escapeHtml(m.category)}</td>
                  <td>${formatDate(m.due_date)}</td>
                  <td>${m.score ? `${m.score}%` : '-'}</td>
                  <td>${statusBadge(m.status)}</td>
                  <td>${m.status !== 'Completed' ? `<button class="btn btn-success btn-sm tr-done-btn" data-id="${m.id}">Mark Complete</button>` : 'Certified'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : ''}
  `;

  container.querySelectorAll('.tr-enroll-btn').forEach((b) => {
    b.onclick = async () => {
      try {
        await api('/trainings/enroll', { method: 'POST', body: { training_id: Number(b.dataset.id) } });
        showToast('Enrolled in course!', 'success');
        renderTrainingPage(container);
      } catch (err) {
        showToast(err.message, 'warning');
      }
    };
  });
  container.querySelectorAll('.tr-done-btn').forEach((b) => {
    b.onclick = async () => {
      await api(`/trainings/enrollments/${b.dataset.id}`, { method: 'PATCH', body: { status: 'Completed', score: 95 } });
      showToast('Course marked completed!', 'success');
      renderTrainingPage(container);
    };
  });
  initPageEffects(container);
}

// 4. REPORTS & EXPORTS (Python pandas/openpyxl/reportlab)
export async function renderReportsPage(container) {
  const reports = [
    { id: 'headcount', title: 'Headcount by Department', icon: 'bi-people' },
    { id: 'attrition', title: 'Attrition & Exits', icon: 'bi-person-dash' },
    { id: 'asset_register', title: 'IT Asset Register', icon: 'bi-laptop' },
    { id: 'license_utilisation', title: 'Software License Utilisation', icon: 'bi-key' },
    { id: 'bench_report', title: 'Engineering Bench Report', icon: 'bi-code-slash' },
    { id: 'certification_expiry', title: 'Certification Expiry', icon: 'bi-award' },
    { id: 'attendance_summary', title: '30-Day Attendance Summary', icon: 'bi-clock-history' },
    { id: 'leave_balance', title: 'Leave Balance Register', icon: 'bi-calendar2-check' },
    ...(hasRole('super_admin', 'hr') ? [
      { id: 'department_cost', title: 'Department Payroll Cost', icon: 'bi-cash-stack' },
      { id: 'salary_register', title: 'Salary Register', icon: 'bi-file-earmark-spreadsheet' },
    ] : []),
  ];

  let activeReport = reports[0].id;

  container.innerHTML = `
    <div class="mb-4" data-reveal="fade-up">
      <h1 style="font-size:24px;">Analytics & Export Center</h1>
      <p class="text-muted">Live reports with instant Excel (.xlsx), CSV & PDF export powered by Python service</p>
    </div>
    <div class="grid grid-3">
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><span class="card-title">Available Reports</span></div>
        <div class="flex flex-col gap-1" id="rep-list">
          ${reports.map((r) => `
            <button class="btn ${r.id === activeReport ? 'btn-primary' : 'btn-outline'} btn-sm" style="justify-content:flex-start;" data-rep="${r.id}">
              <i class="bi ${r.icon}"></i> ${r.title}
            </button>
          `).join('')}
        </div>
      </div>
      <div class="card" style="grid-column:span 2;" id="rep-preview" data-reveal="fade-up" data-delay="80">
        <div class="skeleton" style="height:260px;"></div>
      </div>
    </div>
  `;

  async function loadReport(type) {
    const slot = container.querySelector('#rep-preview');
    const res = await api(`/reports/${type}?format=json`);
    const { title, columns, rows } = res.data;
    slot.innerHTML = `
      <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
        <div><h3 style="font-size:17px;">${escapeHtml(title)}</h3><small class="text-subtle">${rows.length} rows</small></div>
        <div class="flex gap-2">
          <button class="btn btn-outline btn-sm exp-btn" data-fmt="xlsx"><i class="bi bi-file-earmark-excel text-success"></i> Excel</button>
          <button class="btn btn-outline btn-sm exp-btn" data-fmt="csv"><i class="bi bi-filetype-csv"></i> CSV</button>
          <button class="btn btn-primary btn-sm exp-btn" data-fmt="pdf"><i class="bi bi-file-pdf"></i> PDF</button>
        </div>
      </div>
      <div class="table-wrap" style="max-height:440px;overflow:auto;">
        <table class="data-table">
          <thead><tr>${columns.map((c) => `<th>${escapeHtml(c.replace(/_/g, ' '))}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.slice(0, 60).map((r) => `<tr>${columns.map((c) => `<td>${escapeHtml(r[c] ?? '-')}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
    slot.querySelectorAll('.exp-btn').forEach((b) => {
      b.onclick = () => downloadFile(`/reports/${type}?format=${b.dataset.fmt}`, `${type}.${b.dataset.fmt}`).catch((e) => showToast(e.message, 'error'));
    });
  }

  container.querySelectorAll('#rep-list [data-rep]').forEach((b) => {
    b.onclick = () => {
      activeReport = b.dataset.rep;
      container.querySelectorAll('#rep-list [data-rep]').forEach((x) => { x.className = x.dataset.rep === activeReport ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm'; });
      loadReport(activeReport);
    };
  });

  await loadReport(activeReport);
  initPageEffects(container);
}

// 5. ANNOUNCEMENTS
export async function renderAnnouncementsPage(container) {
  const canPost = hasRole('super_admin', 'hr', 'it_admin');
  const res = await api('/announcements');
  container.innerHTML = `
    <div class="flex items-center justify-between mb-4" data-reveal="fade-up">
      <div><h1 style="font-size:24px;">Company Announcements</h1><p class="text-muted">Official notices, IT advisories & HR updates</p></div>
      ${canPost ? `<button id="new-ann-btn" class="btn btn-primary btn-sm"><i class="bi bi-megaphone"></i> Publish Notice</button>` : ''}
    </div>
    <div class="grid grid-2">
      ${res.data.map((a, idx) => `
        <div class="card card-hover" data-reveal="fade-up" data-delay="${idx * 50}">
          <div class="flex justify-between items-center mb-2">
            <span class="badge badge-primary">${escapeHtml(a.category)}</span>
            ${statusBadge(a.priority)}
          </div>
          <h3 style="font-size:16px;margin-bottom:8px;">${a.pinned ? '📌 ' : ''}${escapeHtml(a.title)}</h3>
          <p class="text-muted" style="margin:0 0 12px;">${escapeHtml(a.content)}</p>
          <small class="text-subtle">Posted by ${escapeHtml(a.author_name || 'Admin')} • ${formatDate(a.published_at)}</small>
        </div>
      `).join('')}
    </div>
  `;
  container.querySelector('#new-ann-btn')?.addEventListener('click', () => {
    openModal({
      title: 'Publish Announcement',
      maxWidth: '460px',
      bodyHtml: `<form id="ann-form">
        <div class="form-group"><label class="form-label">Title</label><input name="title" required /></div>
        <div class="form-group"><label class="form-label">Category</label><select name="category"><option>General</option><option>HR</option><option>IT</option><option>Event</option></select></div>
        <div class="form-group"><label class="form-label">Priority</label><select name="priority"><option>Normal</option><option>Important</option><option>Urgent</option></select></div>
        <div class="form-group"><label class="form-label">Message</label><textarea name="content" rows="3" required></textarea></div>
        <button class="btn btn-primary w-full">Publish</button>
      </form>`,
      onMount(dlg) {
        dlg.querySelector('#ann-form').onsubmit = async (ev) => {
          ev.preventDefault();
          await api('/announcements', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) });
          closeModal();
          showToast('Announcement published', 'success');
          renderAnnouncementsPage(container);
        };
      },
    });
  });
  initPageEffects(container);
}

// 6. POLICIES
export async function renderPoliciesPage(container) {
  const res = await api('/policies');
  container.innerHTML = `
    <div class="mb-4" data-reveal="fade-up">
      <h1 style="font-size:24px;">Company Policies & Compliance</h1>
      <p class="text-muted">Review official IT, HR, and ISO 27001 policies and submit acknowledgement</p>
    </div>
    <div class="grid grid-2">
      ${res.data.map((p, idx) => `
        <div class="card card-hover" data-reveal="fade-up" data-delay="${idx * 55}">
          <div class="flex justify-between items-center mb-2">
            <span class="badge badge-info">${escapeHtml(p.category)} • v${p.version}</span>
            <span class="badge badge-neutral">${p.ack_count} / ${p.total_employees} acknowledged</span>
          </div>
          <h3 style="font-size:16px;margin-bottom:6px;">${escapeHtml(p.title)}</h3>
          <p class="text-muted" style="font-size:13px;">${escapeHtml(p.content)}</p>
          <div class="flex justify-between items-center mt-3">
            <small class="text-subtle">Effective: ${formatDate(p.effective_date)}</small>
            ${p.user_acknowledged ? `<span class="badge badge-success"><i class="bi bi-check2-all"></i> Acknowledged</span>` : `<button class="btn btn-primary btn-sm ack-pol-btn" data-id="${p.id}">Acknowledge</button>`}
          </div>
        </div>
      `).join('')}
    </div>
  `;
  container.querySelectorAll('.ack-pol-btn').forEach((b) => {
    b.onclick = async () => {
      try {
        await api(`/policies/${b.dataset.id}/acknowledge`, { method: 'POST' });
        showToast('Policy acknowledged!', 'success');
        renderPoliciesPage(container);
      } catch (err) {
        showToast(err.message, 'error');
      }
    };
  });
  initPageEffects(container);
}

// 7. SETTINGS & DEMO RESET
export async function renderSettingsPage(container) {
  const isSuper = hasRole('super_admin');
  const [setRes, deptRes] = await Promise.all([api('/settings'), api('/departments')]);
  const settingsMap = Object.fromEntries(setRes.data.map((s) => [s.key, s.value]));
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

  container.innerHTML = `
    <div class="mb-4" data-reveal="fade-up">
      <h1 style="font-size:24px;">System Settings & Preferences</h1>
      <p class="text-muted">Theme, accessibility reduced-motion toggle, company configuration & demo reset</p>
    </div>

    <div class="grid grid-2 mb-4">
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><span class="card-title"><i class="bi bi-sliders text-primary"></i> Appearance & Accessibility</span></div>
        <div class="flex justify-between items-center py-2" style="padding:10px 0;border-bottom:1px solid var(--border);">
          <div><strong>Dark Mode</strong><div class="text-subtle" style="font-size:12px;">Switch between light and dark surface theme</div></div>
          <label class="switch"><input id="set-dark-toggle" type="checkbox" ${isDark ? 'checked' : ''} /><span class="slider"></span></label>
        </div>
        <div class="flex justify-between items-center py-2" style="padding:10px 0;">
          <div><strong>Reduce Animations</strong><div class="text-subtle" style="font-size:12px;">Disables 3D tilt, parallax & long transitions (WCAG friendly)</div></div>
          <label class="switch"><input id="set-motion-toggle" type="checkbox" ${isReducedMotion() ? 'checked' : ''} /><span class="slider"></span></label>
        </div>
      </div>

      <div class="card" data-reveal="fade-up" data-delay="80">
        <div class="card-header"><span class="card-title"><i class="bi bi-database-gear text-danger"></i> Demo Data & Backup Controls</span></div>
        <p class="text-muted" style="font-size:13px;">Restore the entire database back to the deterministic 55-employee, 109-asset, 6-month payroll initial seed.</p>
        <div class="flex gap-2 flex-wrap">
          ${isSuper ? `
            <button id="reset-demo-btn" class="btn btn-danger"><i class="bi bi-arrow-clockwise"></i> Reset Demo Data</button>
            <button id="backup-json-btn" class="btn btn-outline"><i class="bi bi-download"></i> Export Full Backup JSON</button>
          ` : '<span class="badge badge-neutral">Super Admin required for system reset</span>'}
        </div>
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><span class="card-title"><i class="bi bi-building text-accent"></i> Company & Payroll Rules</span></div>
        <form id="comp-set-form">
          <div class="form-group"><label class="form-label">Company Name</label><input name="company_name" value="${escapeHtml(settingsMap.company_name || '')}" ${!isSuper?'disabled':''} /></div>
          <div class="grid grid-2">
            <div class="form-group"><label class="form-label">City</label><input name="company_city" value="${escapeHtml(settingsMap.company_city || '')}" ${!isSuper?'disabled':''} /></div>
            <div class="form-group"><label class="form-label">PF Employee %</label><input name="pf_employee_pct" value="${escapeHtml(settingsMap.pf_employee_pct || '12')}" ${!isSuper?'disabled':''} /></div>
          </div>
          ${isSuper ? `<button class="btn btn-primary btn-sm">Save Settings</button>` : ''}
        </form>
      </div>

      <div class="card" data-reveal="fade-up" data-delay="80">
        <div class="card-header"><span class="card-title"><i class="bi bi-diagram-2 text-primary"></i> Departments (${deptRes.data.length})</span></div>
        <div style="max-height:240px;overflow:auto;">
          ${deptRes.data.map((d) => `
            <div class="flex justify-between items-center" style="padding:6px 0;border-bottom:1px solid var(--border);">
              <span><strong>${escapeHtml(d.name)}</strong> <small class="font-mono text-subtle">(${d.code})</small></span>
              <span class="badge badge-neutral">${d.headcount} staff</span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  container.querySelector('#set-dark-toggle').onchange = (e) => {
    const t = e.target.checked ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('ems_theme', t);
    showToast(`Theme switched to ${t} mode`, 'info');
  };
  container.querySelector('#set-motion-toggle').onchange = (e) => {
    setReducedMotion(e.target.checked);
    showToast(e.target.checked ? 'Reduced motion enabled' : 'Full motion animations enabled', 'info');
  };

  container.querySelector('#comp-set-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    await api('/settings', { method: 'PUT', body: Object.fromEntries(new FormData(ev.target)) });
    showToast('Company settings updated', 'success');
  });

  container.querySelector('#reset-demo-btn')?.addEventListener('click', async () => {
    if (await confirmDialog({
      title: 'Reset All Demo Data?',
      message: 'This will wipe all edits and restore the exact 55 employees, 109 IT assets, 6 months payroll & 90 days attendance from seed (seed=42).',
      confirmLabel: 'Reset Now',
      danger: true,
    })) {
      const r = await api('/admin/reset-demo', { method: 'POST' });
      celebrateSuccess(`Restored ${r.data.employees} Employees & ${r.data.assets} Assets!`);
      setTimeout(() => window.location.reload(), 1000);
    }
  });

  container.querySelector('#backup-json-btn')?.addEventListener('click', () => {
    downloadFile('/admin/backup', 'technova_ems_backup.json').catch((e) => showToast(e.message, 'error'));
  });

  initPageEffects(container);
}

// 8. AUDIT LOGS
export async function renderAuditLogsPage(container) {
  let state = { search: '', action: '', page: 1 };
  container.innerHTML = `
    <div class="mb-4" data-reveal="fade-up">
      <h1 style="font-size:24px;">Security & Audit Logs</h1>
      <p class="text-muted">Immutable trail of logins, sensitive PAN/Aadhaar reveals, asset assignments & payroll runs</p>
    </div>
    <div class="card mb-3">
      <div class="grid grid-2">
        <input id="aud-search" type="search" placeholder="Filter by email, entity or details..." />
        <select id="aud-act">
          <option value="">All Actions</option>
          <option>LOGIN</option><option>DEMO_LOGIN</option><option>VIEW_SENSITIVE</option>
          <option>ASSIGN_ASSET</option><option>RETURN_ASSET</option><option>RUN_PAYROLL</option>
          <option>APPROVE_LEAVE</option><option>UPDATE</option><option>CREATE</option>
        </select>
      </div>
    </div>
    <div class="card" id="aud-table-slot"></div>
  `;

  async function loadAudit() {
    const res = await api(`/audit-logs?search=${encodeURIComponent(state.search)}&action=${encodeURIComponent(state.action)}&page=${state.page}&limit=25`);
    const slot = container.querySelector('#aud-table-slot');
    slot.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th><th>IP</th></tr></thead>
          <tbody>
            ${res.data.map((a) => `
              <tr>
                <td class="font-mono" style="font-size:11.5px;">${escapeHtml(a.created_at)}</td>
                <td><strong>${escapeHtml(a.user_email)}</strong></td>
                <td><span class="badge ${a.action === 'VIEW_SENSITIVE' ? 'badge-danger' : 'badge-info'}">${a.action}</span></td>
                <td>${escapeHtml(a.entity_type)} #${escapeHtml(a.entity_id || '-')}</td>
                <td style="font-size:12px;max-width:280px;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(a.new_values || '')}</td>
                <td class="font-mono" style="font-size:11.5px;">${escapeHtml(a.ip_address)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="pagination">
        <span class="text-muted">Page ${res.meta.page} of ${res.meta.totalPages} (${res.meta.total} entries)</span>
        <div class="flex gap-1">
          <button class="btn btn-outline btn-sm" id="aud-prev" ${res.meta.page<=1?'disabled':''}>Prev</button>
          <button class="btn btn-outline btn-sm" id="aud-next" ${res.meta.page>=res.meta.totalPages?'disabled':''}>Next</button>
        </div>
      </div>
    `;
    slot.querySelector('#aud-prev').onclick = () => { state.page--; loadAudit(); };
    slot.querySelector('#aud-next').onclick = () => { state.page++; loadAudit(); };
  }

  let tm = null;
  container.querySelector('#aud-search').addEventListener('input', (e) => {
    clearTimeout(tm);
    tm = setTimeout(() => { state.search = e.target.value.trim(); state.page = 1; loadAudit(); }, 220);
  });
  container.querySelector('#aud-act').onchange = (e) => { state.action = e.target.value; state.page = 1; loadAudit(); };
  await loadAudit();
  initPageEffects(container);
}
