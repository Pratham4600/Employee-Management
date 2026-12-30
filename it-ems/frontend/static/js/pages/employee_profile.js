import { api, downloadFile, formatINR, formatDate, getInitials, statusBadge, escapeHtml } from '../api.js';
import { hasRole } from '../auth.js';
import { openModal, closeModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { initPageEffects } from '../animations.js';

export async function renderEmployeeProfilePage(container, empCode) {
  container.innerHTML = `<div class="skeleton skeleton-card" style="height:180px;"></div>`;

  try {
    const res = await api(`/employees/${encodeURIComponent(empCode)}`);
    const d = res.data;
    const e = d.employee;
    const canEditHr = hasRole('super_admin', 'hr');
    const canEditProfile = canEditHr;
    const canAssignAsset = hasRole('super_admin', 'it_admin');

    const tabs = [
      { id: 'personal', label: 'Personal', icon: 'bi-person' },
      { id: 'job', label: 'Job & History', icon: 'bi-briefcase' },
      { id: 'skills', label: 'IT Skills & Projects', icon: 'bi-code-square' },
      ...(d.can_view_salary ? [{ id: 'salary', label: 'Salary & Payslips', icon: 'bi-cash-coin' }] : []),
      ...(d.can_view_statutory ? [{ id: 'statutory', label: 'Statutory & IDs', icon: 'bi-shield-lock' }] : []),
      ...(hasRole('it_admin') ? [] : [{ id: 'documents', label: `Documents (${d.documents.length})`, icon: 'bi-folder2-open' }]),
      { id: 'assets', label: `IT Assets (${d.assets.length})`, icon: 'bi-laptop' },
      { id: 'attendance', label: 'Attendance & Leave', icon: 'bi-calendar2-week' },
      { id: 'performance', label: 'Performance', icon: 'bi-graph-up' },
      ...(canEditHr ? [{ id: 'audit', label: 'Activity / Audit', icon: 'bi-journal-text' }] : []),
    ];

    container.innerHTML = `
      <div class="profile-sticky-bar" id="prof-sticky-bar">
        <div class="flex items-center gap-2">
          <div class="avatar" style="background:${e.avatar_color};width:32px;height:32px;font-size:12px;">${getInitials(e.display_name)}</div>
          <strong>${escapeHtml(e.display_name)}</strong>
          <span class="font-mono text-subtle">${e.emp_code}</span>
          ${statusBadge(e.status)}
        </div>
        <div class="flex gap-2">
          <button class="btn btn-outline btn-sm" id="sticky-pdf-btn"><i class="bi bi-file-earmark-pdf"></i> Profile PDF</button>
          <a href="/print/id-card/${e.emp_code}" target="_blank" class="btn btn-outline btn-sm"><i class="bi bi-person-badge"></i> ID Card</a>
        </div>
      </div>

      <div class="parallax-banner mb-4" id="prof-cover" data-parallax="0.15" data-reveal="fade-up">
        <div class="flex items-center justify-between flex-wrap gap-4">
          <div class="flex items-center gap-3">
            <div class="avatar avatar-lg" style="background:${e.avatar_color};border:3px solid rgba(255,255,255,0.6);">${getInitials(e.display_name)}</div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h1 style="font-size:26px;">${escapeHtml(e.display_name)}</h1>
                <span class="badge" style="background:rgba(255,255,255,0.2);color:#fff;">${e.emp_code}</span>
                ${statusBadge(e.status)}
              </div>
              <div style="opacity:0.92;margin-top:4px;">${escapeHtml(e.designation_title || '')} • ${escapeHtml(e.department_name || '')} • ${escapeHtml(e.work_mode || '')}</div>
              <div style="font-size:12.5px;opacity:0.82;margin-top:4px;"><i class="bi bi-envelope"></i> ${escapeHtml(e.work_email)} &nbsp;|&nbsp; <i class="bi bi-calendar3"></i> Joined ${formatDate(e.doj)} &nbsp;|&nbsp; <i class="bi bi-geo-alt"></i> ${escapeHtml(e.location_name || '')}</div>
            </div>
          </div>
          <div class="flex gap-2 flex-wrap">
            ${canEditProfile ? `<button id="edit-prof-btn" class="btn btn-sm" style="background:#fff;color:var(--primary-deep);"><i class="bi bi-pencil"></i> Edit</button>` : ''}
            ${canAssignAsset ? `<a href="#/assets" class="btn btn-sm" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.35);"><i class="bi bi-laptop"></i> Assign Asset</a>` : ''}
            <button id="dl-prof-pdf" class="btn btn-sm" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.35);"><i class="bi bi-file-pdf"></i> Profile PDF</button>
            <a href="/print/id-card/${e.emp_code}" target="_blank" class="btn btn-sm" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.35);"><i class="bi bi-printer"></i> ID Card</a>
            ${canEditHr ? `<button id="gen-letter-btn" class="btn btn-sm" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.35);"><i class="bi bi-envelope-paper"></i> Letters</button>` : ''}
          </div>
        </div>
      </div>

      <div class="tabs-bar" id="prof-tabs">
        ${tabs.map((t, i) => `<button class="tab-btn ${i === 0 ? 'active' : ''}" data-tab="${t.id}"><i class="bi ${t.icon}"></i> ${t.label}</button>`).join('')}
      </div>

      <div id="prof-tab-body" class="page-enter"></div>
    `;

    // Collapsing sticky header effect on scroll
    const stickyBar = container.querySelector('#prof-sticky-bar');
    const coverEl = container.querySelector('#prof-cover');
    const onScroll = () => {
      if (!document.body.contains(coverEl)) { window.removeEventListener('scroll', onScroll); return; }
      const rect = coverEl.getBoundingClientRect();
      stickyBar.classList.toggle('visible', rect.bottom < 70);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    const bodyEl = container.querySelector('#prof-tab-body');

    function renderTab(tabId) {
      if (tabId === 'personal') {
        bodyEl.innerHTML = `
          <div class="grid grid-2">
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-person-vcard text-primary"></i> Personal Information</span></div>
              <table class="data-table">
                <tr><td class="text-muted">Full Name</td><td><strong>${escapeHtml(e.display_name)}</strong></td></tr>
                <tr><td class="text-muted">Date of Birth</td><td>${formatDate(e.dob)}</td></tr>
                <tr><td class="text-muted">Gender / Marital</td><td>${escapeHtml(e.gender || '-')} / ${escapeHtml(e.marital_status || '-')}</td></tr>
                <tr><td class="text-muted">Blood Group</td><td><span class="badge badge-danger">${escapeHtml(e.blood_group || '-')}</span></td></tr>
                <tr><td class="text-muted">Personal Email</td><td>${escapeHtml(e.personal_email || '-')}</td></tr>
                <tr><td class="text-muted">Personal / Work Phone</td><td>${escapeHtml(e.personal_phone || '-')} / ${escapeHtml(e.work_phone || '-')}</td></tr>
              </table>
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-geo-alt text-accent"></i> Addresses & Emergency Contacts</span></div>
              ${d.addresses.map((a) => `
                <div style="padding:8px 0;border-bottom:1px solid var(--border);">
                  <span class="badge badge-neutral">${a.address_type}</span>
                  <div style="margin-top:4px;">${escapeHtml(a.line1)}, ${escapeHtml(a.line2 || '')}, ${escapeHtml(a.city)}, ${escapeHtml(a.state)} - ${a.pin_code}</div>
                </div>
              `).join('') || '<p class="text-muted">Restricted / None</p>'}
              <h4 class="mt-3 mb-2" style="font-size:13.5px;">Emergency Contacts</h4>
              ${d.emergencyContacts.map((c) => `
                <div class="flex justify-between" style="padding:5px 0;">
                  <span><strong>${escapeHtml(c.name)}</strong> (${c.relation})</span>
                  <span class="font-mono">${escapeHtml(c.phone)}</span>
                </div>
              `).join('') || '<p class="text-muted">None</p>'}
            </div>
          </div>
        `;
      } else if (tabId === 'job') {
        bodyEl.innerHTML = `
          <div class="grid grid-2">
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-briefcase text-primary"></i> Employment Details</span></div>
              <table class="data-table">
                <tr><td class="text-muted">Department</td><td><strong>${escapeHtml(e.department_name)}</strong></td></tr>
                <tr><td class="text-muted">Designation / Grade</td><td>${escapeHtml(e.designation_title)} (${e.job_level})</td></tr>
                <tr><td class="text-muted">Employment Type</td><td>${escapeHtml(e.employment_type)}</td></tr>
                <tr><td class="text-muted">Reporting Manager</td><td>${e.manager_code ? `<a href="#/employees/${e.manager_code}">${escapeHtml(e.manager_name)} (${e.manager_code})</a>` : 'Board / Top'}</td></tr>
                <tr><td class="text-muted">Date of Joining</td><td>${formatDate(e.doj)}</td></tr>
                <tr><td class="text-muted">Probation / Confirmation</td><td>${formatDate(e.probation_end_date)} / ${formatDate(e.confirmation_date)}</td></tr>
                <tr><td class="text-muted">Shift / Desk</td><td>${escapeHtml(e.shift_name || 'General')} • ${escapeHtml(e.desk_number || 'Remote')}</td></tr>
              </table>
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-mortarboard text-accent"></i> Education & Prior Experience</span></div>
              ${d.education.map((ed) => `<div style="padding:7px 0;border-bottom:1px solid var(--border);"><strong>${escapeHtml(ed.degree)}</strong><div class="text-subtle">${escapeHtml(ed.institute)} • ${ed.passing_year} (${ed.grade})</div></div>`).join('')}
              <h4 class="mt-3 mb-2" style="font-size:13.5px;">Prior Experience</h4>
              ${d.experience.map((ex) => `<div style="padding:7px 0;border-bottom:1px solid var(--border);"><strong>${escapeHtml(ex.role_title)} — ${escapeHtml(ex.company_name)}</strong><div class="text-subtle">${formatDate(ex.from_date)} to ${formatDate(ex.to_date)}</div></div>`).join('') || '<p class="text-muted">Fresher / First full-time role</p>'}
            </div>
          </div>
        `;
      } else if (tabId === 'skills') {
        bodyEl.innerHTML = `
          <div class="grid grid-2">
            <div class="card">
              <div class="card-header">
                <span class="card-title"><i class="bi bi-cpu text-primary"></i> IT Skills & Bench Status: ${statusBadge(e.bench_status)}</span>
                <button id="add-skill-btn" class="btn btn-outline btn-sm"><i class="bi bi-plus"></i> Add Skill</button>
              </div>
              <div class="flex flex-wrap gap-2">
                ${d.skills.map((s) => `<span class="badge ${s.proficiency === 'Expert' ? 'badge-success' : 'badge-info'}" style="padding:6px 12px;">${escapeHtml(s.skill_name)} • ${s.proficiency} (${s.years_exp}y)</span>`).join('') || '<p class="text-muted">No skills listed</p>'}
              </div>
              <h4 class="mt-4 mb-2" style="font-size:14px;">Certifications</h4>
              ${d.certifications.map((c) => `
                <div class="flex justify-between items-center" style="padding:8px 0;border-bottom:1px solid var(--border);">
                  <div><strong>${escapeHtml(c.name)}</strong><div class="text-subtle" style="font-size:12px;">${escapeHtml(c.issuer)} • ID: ${escapeHtml(c.credential_id || '-')}</div></div>
                  <span class="badge badge-warning">Exp: ${formatDate(c.expiry_date)}</span>
                </div>
              `).join('') || '<p class="text-muted">No certifications recorded</p>'}
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-kanban text-accent"></i> Project Allocations</span></div>
              ${d.projects.map((p) => `
                <div style="padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:10px;">
                  <div class="flex justify-between"><strong>${escapeHtml(p.project_name)} (${p.project_code})</strong><span class="badge badge-primary">${p.allocation_pct}%</span></div>
                  <div class="text-muted" style="font-size:12.5px;">Client: ${escapeHtml(p.client_name)} • Role: ${escapeHtml(p.role_in_project)}</div>
                  <div class="text-subtle" style="font-size:11.5px;margin-top:4px;">Stack: ${escapeHtml(p.tech_stack)} • ${p.is_billable ? 'Billable' : 'Internal'}</div>
                </div>
              `).join('') || '<p class="text-muted">Currently on bench / non-project role</p>'}
            </div>
          </div>
        `;
        bodyEl.querySelector('#add-skill-btn')?.addEventListener('click', () => {
          openModal({
            title: 'Add Technical Skill',
            maxWidth: '400px',
            bodyHtml: `<form id="sk-form">
              <div class="form-group"><label class="form-label">Skill Name</label><input name="skill_name" required placeholder="e.g. Kubernetes" /></div>
              <div class="form-group"><label class="form-label">Proficiency</label><select name="proficiency"><option>Beginner</option><option selected>Intermediate</option><option>Expert</option></select></div>
              <div class="form-group"><label class="form-label">Years Exp</label><input name="years_exp" type="number" step="0.5" value="2" /></div>
              <button class="btn btn-primary w-full">Save Skill</button>
            </form>`,
            onMount(dlg) {
              dlg.querySelector('#sk-form').onsubmit = async (ev) => {
                ev.preventDefault();
                await api(`/employees/${e.id}/skills`, { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) });
                closeModal();
                showToast('Skill added', 'success');
                renderEmployeeProfilePage(container, empCode);
              };
            },
          });
        });
      } else if (tabId === 'salary') {
        const s = d.salary;
        bodyEl.innerHTML = `
          <div class="grid grid-3 mb-3">
            <div class="kpi-card"><div class="kpi-label">Annual CTC</div><div class="kpi-value text-primary">${formatINR(s?.annual_ctc_paise)}</div></div>
            <div class="kpi-card"><div class="kpi-label">Monthly Gross</div><div class="kpi-value">${formatINR(s?.monthly_gross_paise)}</div></div>
            <div class="kpi-card"><div class="kpi-label">Monthly Net Take-Home</div><div class="kpi-value text-success">${formatINR(s?.monthly_net_paise)}</div></div>
          </div>
          <div class="grid grid-2 mb-3">
            <div class="card">
              <div class="card-header">
                <span class="card-title"><i class="bi bi-list-columns-reverse text-primary"></i> Salary Breakdown</span>
                ${canEditHr ? `<button id="revise-sal-btn" class="btn btn-outline btn-sm"><i class="bi bi-graph-up-arrow"></i> Revise CTC</button>` : ''}
              </div>
              <table class="data-table">
                <thead><tr><th>Component</th><th>Type</th><th style="text-align:right;">Monthly</th></tr></thead>
                <tbody>
                  ${(s?.components || []).map((c) => `<tr><td>${escapeHtml(c.name)}</td><td>${statusBadge(c.component_type)}</td><td style="text-align:right;" class="tabular">${formatINR(c.monthly_amount_paise)}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-bank text-accent"></i> Bank & Revision History</span></div>
              ${d.bank ? `<div style="padding:10px;background:var(--surface-2);border-radius:10px;margin-bottom:14px;">
                <strong>${escapeHtml(d.bank.bank_name)}</strong> (${d.bank.branch_name})<br/>
                <span class="font-mono">${d.bank.account_masked}</span> • IFSC: <strong>${d.bank.ifsc_code}</strong>
              </div>` : ''}
              <div class="timeline">
                ${d.revisions.map((rv) => `
                  <div class="timeline-item">
                    <strong>${formatINR(rv.old_ctc_paise)} → ${formatINR(rv.new_ctc_paise)} <span class="badge badge-success">+${rv.hike_pct}%</span></strong>
                    <div class="text-subtle" style="font-size:12px;">Effective ${formatDate(rv.effective_date)} • ${escapeHtml(rv.reason)}</div>
                  </div>
                `).join('') || '<p class="text-muted">Initial compensation active</p>'}
              </div>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title"><i class="bi bi-receipt text-success"></i> Monthly Payslips (${d.payslips.length})</span></div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Month</th><th>Paid Days</th><th>Gross</th><th>Deductions</th><th>Net Pay</th><th>Status</th><th>PDF / Print</th></tr></thead>
                <tbody>
                  ${d.payslips.map((p) => `
                    <tr>
                      <td><strong>${escapeHtml(p.month_label)}</strong></td>
                      <td>${p.paid_days} (LOP ${p.lop_days})</td>
                      <td>${formatINR(p.gross_paise)}</td>
                      <td>${formatINR(p.total_deductions_paise)}</td>
                      <td><strong class="text-success">${formatINR(p.net_paise)}</strong></td>
                      <td>${statusBadge(p.status)}</td>
                      <td class="flex gap-1">
                        <button class="btn btn-primary btn-sm ps-pdf-btn" data-id="${p.id}"><i class="bi bi-file-pdf"></i> PDF</button>
                        <a href="/print/payslip/${p.id}" target="_blank" class="btn btn-outline btn-sm"><i class="bi bi-printer"></i></a>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
        bodyEl.querySelectorAll('.ps-pdf-btn').forEach((b) => {
          b.onclick = () => downloadFile(`/payslips/${b.dataset.id}/pdf`, `payslip_${b.dataset.id}.pdf`).catch((err) => showToast(err.message, 'error'));
        });
        bodyEl.querySelector('#revise-sal-btn')?.addEventListener('click', () => {
          openModal({
            title: 'Revise Annual CTC',
            maxWidth: '420px',
            bodyHtml: `<form id="rev-form">
              <div class="form-group"><label class="form-label">New Annual CTC (INR ₹)</label><input name="annual_ctc_inr" type="number" required value="${Math.round((s?.annual_ctc_paise || 100000000) / 100 * 1.12)}" /></div>
              <div class="form-group"><label class="form-label">Reason</label><input name="reason" value="Annual Appraisal Hike" required /></div>
              <button class="btn btn-primary w-full">Apply Salary Revision</button>
            </form>`,
            onMount(dlg) {
              dlg.querySelector('#rev-form').onsubmit = async (ev) => {
                ev.preventDefault();
                const salRes = await api(`/employees/${e.id}/salary`, { method: 'PUT', body: Object.fromEntries(new FormData(ev.target)) });
                closeModal();
                showToast(salRes.message || 'Salary revised & recorded', salRes.data?.pendingConfirmation ? 'info' : 'success', 5500);
                renderEmployeeProfilePage(container, empCode);
              };
            },
          });
        });
      } else if (tabId === 'statutory') {
        const st = d.statutory || {};
        bodyEl.innerHTML = `
          <div class="card">
            <div class="card-header">
              <span class="card-title"><i class="bi bi-shield-lock text-danger"></i> Statutory & Identity Records (AES-256 Encrypted)</span>
              <button id="reveal-stat-btn" class="btn btn-outline btn-sm"><i class="bi bi-eye"></i> Click to Reveal (Audit Logged)</button>
            </div>
            <div id="stat-grid" class="grid grid-3">
              <div class="card"><div class="text-subtle">PAN</div><strong class="font-mono" style="font-size:17px;">${escapeHtml(st.pan_masked || '-')}</strong></div>
              <div class="card"><div class="text-subtle">Aadhaar</div><strong class="font-mono" style="font-size:17px;">${escapeHtml(st.aadhaar_masked || '-')}</strong></div>
              <div class="card"><div class="text-subtle">UAN (PF)</div><strong class="font-mono" style="font-size:17px;">${escapeHtml(st.uan || '-')}</strong></div>
              <div class="card"><div class="text-subtle">Passport</div><strong class="font-mono" style="font-size:17px;">${escapeHtml(st.passport_masked || '-')}</strong></div>
              <div class="card"><div class="text-subtle">Passport Expiry</div><strong>${formatDate(st.passport_expiry)}</strong></div>
              <div class="card"><div class="text-subtle">ESI Number</div><strong class="font-mono">${escapeHtml(st.esi_number || 'Not Applicable')}</strong></div>
            </div>
          </div>
        `;
        bodyEl.querySelector('#reveal-stat-btn').onclick = async () => {
          const rv = await api(`/employees/${e.id}/statutory?reveal=1`);
          const x = rv.data || {};
          showToast('Statutory IDs revealed (this view has been audit logged)', 'warning');
          bodyEl.querySelector('#stat-grid').innerHTML = `
            <div class="card"><div class="text-subtle">PAN (Decrypted)</div><strong class="font-mono text-danger" style="font-size:17px;">${escapeHtml(x.pan || '-')}</strong></div>
            <div class="card"><div class="text-subtle">Aadhaar (Decrypted)</div><strong class="font-mono text-danger" style="font-size:17px;">${escapeHtml(x.aadhaar || '-')}</strong></div>
            <div class="card"><div class="text-subtle">UAN (PF)</div><strong class="font-mono" style="font-size:17px;">${escapeHtml(x.uan || '-')}</strong></div>
            <div class="card"><div class="text-subtle">Passport (Decrypted)</div><strong class="font-mono text-danger" style="font-size:17px;">${escapeHtml(x.passport_number || '-')}</strong></div>
            <div class="card"><div class="text-subtle">Passport Expiry</div><strong>${formatDate(x.passport_expiry)}</strong></div>
            <div class="card"><div class="text-subtle">ESI Number</div><strong class="font-mono">${escapeHtml(x.esi_number || 'N/A')}</strong></div>
          `;
        };
      } else if (tabId === 'documents') {
        bodyEl.innerHTML = `
          <div class="card">
            <div class="card-header">
              <span class="card-title"><i class="bi bi-folder2-open text-primary"></i> Employee Document Vault</span>
              <button id="up-doc-btn" class="btn btn-primary btn-sm"><i class="bi bi-cloud-upload"></i> Upload Document</button>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Type</th><th>Title</th><th>File</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  ${d.documents.map((doc) => `
                    <tr>
                      <td><span class="badge badge-info">${escapeHtml(doc.doc_type)}</span></td>
                      <td><strong>${escapeHtml(doc.title)}</strong></td>
                      <td class="text-subtle">${escapeHtml(doc.file_name)}</td>
                      <td>${doc.is_verified ? '<span class="badge badge-success">Verified</span>' : '<span class="badge badge-warning">Pending Verification</span>'}</td>
                      <td class="flex gap-1">
                        <button class="btn btn-outline btn-sm doc-dl-btn" data-id="${doc.id}" data-name="${escapeHtml(doc.file_name)}"><i class="bi bi-download"></i> Download</button>
                        ${canEditHr && !doc.is_verified ? `<button class="btn btn-success btn-sm doc-ver-btn" data-id="${doc.id}"><i class="bi bi-check2"></i> Verify</button>` : ''}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
        bodyEl.querySelectorAll('.doc-dl-btn').forEach((b) => {
          b.onclick = () => downloadFile(`/employees/${e.id}/documents/${b.dataset.id}/download`, b.dataset.name).catch((err) => showToast(err.message, 'error'));
        });
        bodyEl.querySelectorAll('.doc-ver-btn').forEach((b) => {
          b.onclick = async () => {
            await api(`/employees/${e.id}/documents/${b.dataset.id}/verify`, { method: 'PATCH' });
            showToast('Document verified', 'success');
            renderEmployeeProfilePage(container, empCode);
          };
        });
        bodyEl.querySelector('#up-doc-btn').onclick = () => {
          openModal({
            title: 'Upload Employee Document',
            maxWidth: '440px',
            bodyHtml: `<form id="doc-up-form">
              <div class="form-group"><label class="form-label">Document Type</label><select name="doc_type"><option>ID Proof</option><option>Address Proof</option><option>Education</option><option>Experience</option><option>Offer Letter</option><option>Other</option></select></div>
              <div class="form-group"><label class="form-label">Title</label><input name="title" required placeholder="e.g. Passport Scan" /></div>
              <div class="form-group"><label class="form-label">Select File</label><input name="file" type="file" required /></div>
              <button class="btn btn-primary w-full">Upload</button>
            </form>`,
            onMount(dlg) {
              dlg.querySelector('#doc-up-form').onsubmit = async (ev) => {
                ev.preventDefault();
                await api(`/employees/${e.id}/documents`, { method: 'POST', body: new FormData(ev.target) });
                closeModal();
                showToast('Document uploaded', 'success');
                renderEmployeeProfilePage(container, empCode);
              };
            },
          });
        };
      } else if (tabId === 'assets') {
        bodyEl.innerHTML = `
          <div class="grid grid-2">
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-laptop text-primary"></i> Currently Assigned Equipment (${d.assets.length})</span></div>
              ${d.assets.map((a) => {
                let cfg = {};
                try { cfg = JSON.parse(a.config || '{}'); } catch {}
                return `
                  <div style="padding:12px;border:1px solid var(--border);border-radius:12px;margin-bottom:10px;">
                    <div class="flex justify-between items-center">
                      <a href="#/assets/${a.asset_code}" class="font-mono" style="font-weight:700;font-size:14px;">${a.asset_code} — ${escapeHtml(a.brand)} ${escapeHtml(a.model)}</a>
                      <span class="badge badge-success">${escapeHtml(a.category_name)}</span>
                    </div>
                    <div class="text-subtle" style="font-size:12px;margin-top:4px;">SN: <code>${escapeHtml(a.serial_number)}</code> • Issued: ${formatDate(a.issued_at)}</div>
                    ${cfg.processor || cfg.ram ? `<div class="text-muted" style="font-size:12px;margin-top:4px;">${escapeHtml(cfg.processor || '')} • ${escapeHtml(cfg.ram || '')} • ${escapeHtml(cfg.storage || '')}</div>` : ''}
                  </div>
                `;
              }).join('') || '<p class="text-muted">No active hardware assets assigned.</p>'}
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-clock-history text-accent"></i> Assignment History & Licenses</span></div>
              <div class="timeline">
                ${d.assetHistory.map((h) => `
                  <div class="timeline-item">
                    <strong><a href="#/assets/${h.asset_code}">${h.asset_code}</a> — ${escapeHtml(h.brand)} ${escapeHtml(h.model)}</strong>
                    <div class="text-subtle" style="font-size:12px;">Issued: ${formatDate(h.issued_at)} ${h.returned_at ? `• Returned: ${formatDate(h.returned_at)}` : '• <span class="text-success">Active</span>'}</div>
                  </div>
                `).join('') || '<p class="text-muted">No assignment history</p>'}
              </div>
              <h4 class="mt-3 mb-2" style="font-size:13.5px;">Assigned Software Licenses (${d.licenses.length})</h4>
              <div class="flex flex-wrap gap-1">
                ${d.licenses.map((l) => `<span class="badge badge-primary">${escapeHtml(l.name)}</span>`).join('') || '<span class="text-muted">None</span>'}
              </div>
            </div>
          </div>
        `;
      } else if (tabId === 'attendance') {
        bodyEl.innerHTML = `
          <div class="grid grid-2">
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-calendar2-check text-primary"></i> Leave Balances (${new Date().getFullYear()})</span></div>
              ${d.leaveBalances.map((lb) => `
                <div style="margin-bottom:12px;">
                  <div class="flex justify-between" style="font-size:13px;margin-bottom:4px;">
                    <strong>${escapeHtml(lb.leave_type)}</strong>
                    <span>${lb.balance} / ${lb.allocated} days left</span>
                  </div>
                  <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, (lb.balance / Math.max(lb.allocated, 1)) * 100)}%;background:${lb.color};"></div></div>
                </div>
              `).join('')}
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title"><i class="bi bi-clock text-accent"></i> Recent 15 Attendance Logs</span></div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Date</th><th>In</th><th>Out</th><th>Hours</th><th>Status</th></tr></thead>
                  <tbody>
                    ${d.recentAttendance.slice(0, 15).map((a) => `
                      <tr><td>${formatDate(a.att_date)}</td><td>${a.check_in || '-'}</td><td>${a.check_out || '-'}</td><td>${a.work_hours || 0}h</td><td>${statusBadge(a.status)}</td></tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
      } else if (tabId === 'performance') {
        bodyEl.innerHTML = `
          <div class="card">
            <div class="card-header"><span class="card-title"><i class="bi bi-award text-primary"></i> Performance Review History</span></div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Cycle</th><th>Reviewer</th><th>Self Rating</th><th>Manager Rating</th><th>Final</th><th>Status</th></tr></thead>
                <tbody>
                  ${d.reviews.map((r) => `
                    <tr>
                      <td><strong>${escapeHtml(r.cycle_name)}</strong></td>
                      <td>${escapeHtml(r.reviewer_name || '-')}</td>
                      <td>${r.self_rating || '-'} / 5</td>
                      <td>${r.manager_rating || '-'} / 5</td>
                      <td><strong>${r.final_rating || '-'} / 5</strong></td>
                      <td>${statusBadge(r.status)}</td>
                    </tr>
                  `).join('') || '<tr><td colspan="6" class="text-muted">No reviews yet</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (tabId === 'audit') {
        bodyEl.innerHTML = `
          <div class="card">
            <div class="card-header"><span class="card-title"><i class="bi bi-journal-text"></i> Profile Audit Trail</span></div>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
                <tbody>
                  ${d.audit.map((a) => `<tr><td class="font-mono" style="font-size:11.5px;">${a.created_at}</td><td>${escapeHtml(a.user_email)}</td><td><span class="badge badge-info">${a.action}</span></td><td>${a.entity_type}</td><td style="font-size:12px;">${escapeHtml(a.new_values || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="text-muted">No entries</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }
    }

    container.querySelectorAll('#prof-tabs .tab-btn').forEach((btn) => {
      btn.onclick = () => {
        container.querySelectorAll('#prof-tabs .tab-btn').forEach((x) => x.classList.remove('active'));
        btn.classList.add('active');
        renderTab(btn.dataset.tab);
      };
    });

    container.querySelector('#dl-prof-pdf').onclick = () => downloadFile(`/employees/${e.id}/pdf`, `profile_${e.emp_code}.pdf`).catch((err) => showToast(err.message, 'error'));
    container.querySelector('#sticky-pdf-btn').onclick = () => downloadFile(`/employees/${e.id}/pdf`, `profile_${e.emp_code}.pdf`).catch((err) => showToast(err.message, 'error'));

    container.querySelector('#gen-letter-btn')?.addEventListener('click', () => {
      openModal({
        title: `Generate HR Letter — ${e.display_name}`,
        maxWidth: '400px',
        bodyHtml: `<div class="grid" style="gap:10px;">
          <button class="btn btn-outline let-btn" data-type="offer"><i class="bi bi-file-earmark-text"></i> Offer Letter PDF</button>
          <button class="btn btn-outline let-btn" data-type="experience"><i class="bi bi-award"></i> Experience Letter PDF</button>
          <button class="btn btn-outline let-btn" data-type="relieving"><i class="bi bi-envelope-check"></i> Relieving Letter PDF</button>
        </div>`,
        onMount(dlg) {
          dlg.querySelectorAll('.let-btn').forEach((b) => {
            b.onclick = () => downloadFile(`/employees/${e.id}/letter/${b.dataset.type}`, `${b.dataset.type}_${e.emp_code}.pdf`).catch((err) => showToast(err.message, 'error'));
          });
        },
      });
    });

    container.querySelector('#edit-prof-btn')?.addEventListener('click', () => {
      openModal({
        title: `Edit Profile — ${e.display_name}`,
        maxWidth: '480px',
        bodyHtml: `<form id="edit-emp-form">
          <div class="form-group"><label class="form-label">Personal Phone</label><input name="personal_phone" value="${escapeHtml(e.personal_phone || '')}" /></div>
          <div class="form-group"><label class="form-label">Personal Email</label><input name="personal_email" value="${escapeHtml(e.personal_email || '')}" /></div>
          ${canEditHr ? `
            <div class="form-group"><label class="form-label">Status</label><select name="status"><option ${e.status==='Active'?'selected':''}>Active</option><option ${e.status==='On Notice'?'selected':''}>On Notice</option><option ${e.status==='On Leave'?'selected':''}>On Leave</option><option ${e.status==='Resigned'?'selected':''}>Resigned</option></select></div>
            <div class="form-group"><label class="form-label">Work Mode</label><select name="work_mode"><option ${e.work_mode==='Hybrid'?'selected':''}>Hybrid</option><option ${e.work_mode==='On-site'?'selected':''}>On-site</option><option ${e.work_mode==='Remote'?'selected':''}>Remote</option></select></div>
          ` : ''}
          <div class="form-group"><label class="form-label">Bio</label><textarea name="bio" rows="3">${escapeHtml(e.bio || '')}</textarea></div>
          <button class="btn btn-primary w-full">Save Changes</button>
        </form>`,
        onMount(dlg) {
          dlg.querySelector('#edit-emp-form').onsubmit = async (ev) => {
            ev.preventDefault();
            const updRes = await api(`/employees/${e.id}`, { method: 'PUT', body: Object.fromEntries(new FormData(ev.target)) });
            closeModal();
            showToast(updRes.message || 'Profile updated', updRes.data?.pendingConfirmation ? 'info' : 'success', 5500);
            renderEmployeeProfilePage(container, empCode);
          };
        },
      });
    });

    renderTab('personal');
    initPageEffects(container);
  } catch (err) {
    container.innerHTML = `<div class="card text-danger">${escapeHtml(err.message)}</div>`;
  }
}
