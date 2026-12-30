import { api, fmtDate, statusBadge } from '../api.js';
import { hasRole } from '../auth.js';
import { hydratePageMotion } from '../animations.js';
import { showToast } from '../components/toast.js';

export async function renderOnboardingPage(container) {
  const [onbRes, offRes] = await Promise.all([
    api.get('/api/onboarding'),
    hasRole('super_admin', 'hr', 'it_admin') ? api.get('/api/offboarding') : Promise.resolve({ data: [] }),
  ]);
  const onboarding = onbRes.data || [];
  const offboarding = offRes.data || [];
  const canEdit = hasRole('super_admin', 'hr', 'it_admin', 'manager');

  container.innerHTML = `
    <div class="mb-2">
      <h2 style="margin:0">Onboarding &amp; Offboarding</h2>
      <div class="text-sm muted">New-joiner checklists &amp; exit clearance enforcement (blocked while assets remain unreturned)</div>
    </div>

    <div class="grid-2">
      <div class="card" data-reveal="fade-up">
        <h4>Active Onboarding Checklists (${onboarding.length})</h4>
        ${onboarding.map((emp) => `
          <div class="card mt-2" style="padding:14px">
            <div class="flex-between">
              <a href="#/employees/${emp.emp_code}" class="fw-bold">${emp.display_name} (${emp.emp_code})</a>
              <span class="badge badge-primary">${emp.progress_pct}% Complete</span>
            </div>
            <div class="text-xs muted mb-2">${emp.department_name} • Joined ${fmtDate(emp.doj)}</div>
            <div class="progress-track mb-2"><div class="progress-fill" style="width:${emp.progress_pct}%"></div></div>
            ${emp.tasks.map((t) => `
              <label class="flex-between text-xs" style="padding:5px 0;border-bottom:1px dashed var(--border);cursor:pointer">
                <span class="flex-center">
                  <input type="checkbox" class="ob-task-chk" data-id="${t.id}" ${t.is_completed ? 'checked' : ''} ${!canEdit ? 'disabled' : ''} />
                  <span style="${t.is_completed ? 'text-decoration:line-through;opacity:.6' : ''}">${t.task_title}</span>
                </span>
                <span class="badge badge-muted">${t.owner_role}</span>
              </label>
            `).join('')}
          </div>
        `).join('') || '<div class="muted text-sm">No active onboarding</div>'}
      </div>

      <div class="card" data-reveal="fade-up">
        <h4>Offboarding &amp; Exit Clearance (${offboarding.length})</h4>
        ${offboarding.map((ob) => `
          <div class="card mt-2" style="padding:14px;border-left:4px solid ${ob.unreturned_assets_count > 0 ? 'var(--danger)' : 'var(--warning)'}">
            <div class="flex-between">
              <a href="#/employees/${ob.emp_code}" class="fw-bold">${ob.display_name} (${ob.emp_code})</a>
              ${statusBadge(ob.status)}
            </div>
            <div class="text-xs muted mt-1">${ob.department_name} • LWD: ${fmtDate(ob.last_working_day)}</div>
            <div class="flex gap-1 mt-2" style="flex-wrap:wrap">
              <span class="badge ${ob.exit_interview_done ? 'badge-success' : 'badge-muted'}">Exit Interview: ${ob.exit_interview_done ? 'Done' : 'Pending'}</span>
              <span class="badge ${ob.kt_completed ? 'badge-success' : 'badge-muted'}">KT: ${ob.kt_completed ? 'Done' : 'Pending'}</span>
              <span class="badge ${ob.unreturned_assets_count > 0 ? 'badge-danger badge-pulse' : 'badge-success'}">Unreturned Assets: ${ob.unreturned_assets_count}</span>
              <span class="badge ${ob.active_access_count > 0 ? 'badge-warning' : 'badge-success'}">Active Access: ${ob.active_access_count}</span>
            </div>
            ${hasRole('super_admin', 'hr') && ob.status !== 'Completed' ? `
              <button class="btn btn-primary btn-sm mt-2 btn-comp-off" data-id="${ob.id}">Mark Offboarding Complete</button>
            ` : ''}
          </div>
        `).join('') || '<div class="muted text-sm">Restricted or none active</div>'}
      </div>
    </div>
  `;

  container.querySelectorAll('.ob-task-chk').forEach((chk) => {
    chk.onchange = async () => {
      await api.patch(`/api/onboarding/tasks/${chk.dataset.id}`, { is_completed: chk.checked });
      showToast('Onboarding checklist updated', 'success');
      renderOnboardingPage(container);
    };
  });

  container.querySelectorAll('.btn-comp-off').forEach((btn) => {
    btn.onclick = async () => {
      await api.patch(`/api/offboarding/${btn.dataset.id}`, { status: 'Completed' });
      showToast('Offboarding marked Completed!', 'success');
      renderOnboardingPage(container);
    };
  });

  hydratePageMotion(container);
}
