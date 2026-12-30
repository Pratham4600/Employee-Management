import { api, fmtDate, statusBadge } from '../api.js';
import { authState, hasRole } from '../auth.js';
import { hydratePageMotion } from '../animations.js';
import { openModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';

export async function renderAttendancePage(container) {
  const scope = hasRole('super_admin', 'hr') ? 'company' : (hasRole('manager') ? 'team' : 'self');
  const [attRes, regRes, holRes] = await Promise.all([
    api.get(`/api/attendance?scope=${scope}`),
    api.get('/api/attendance/regularisations'),
    api.get('/api/holidays'),
  ]);
  const records = Array.isArray(attRes.data) ? attRes.data : (attRes.data?.records || []);
  const regularisations = regRes.data || [];
  const holidays = holRes.data || [];
  const canApprove = hasRole('super_admin', 'hr', 'manager');

  container.innerHTML = `
    <div class="flex-between mb-2">
      <div>
        <h2 style="margin:0">Attendance &amp; Holidays</h2>
        <div class="text-sm muted">Daily check-in/out, 90-day logs, regularisations &amp; Gujarat/India holiday calendar</div>
      </div>
      <div class="flex gap-2" style="flex-wrap:wrap">
        ${authState.user.employee_id ? `
          <button class="btn btn-primary btn-sm" id="btn-checkin"><i class="bi bi-box-arrow-in-right"></i> Check In (Office)</button>
          <button class="btn btn-accent btn-sm" id="btn-checkin-wfh"><i class="bi bi-house-laptop"></i> Check In (WFH)</button>
          <button class="btn btn-outline btn-sm" id="btn-checkout"><i class="bi bi-box-arrow-right"></i> Check Out</button>
          <button class="btn btn-outline btn-sm" id="btn-req-reg"><i class="bi bi-pencil-square"></i> Regularise</button>
        ` : ''}
      </div>
    </div>

    <div class="grid-3">
      <div class="card" style="grid-column:span 2" data-reveal="fade-up">
        <div class="card-header"><h4>Attendance Register</h4><span class="badge badge-info">${records.length} Recent Records</span></div>
        <div class="table-wrap" style="max-height:430px">
          <table class="ems-table">
            <thead><tr><th>Date</th><th>Employee</th><th>Status</th><th>In</th><th>Out</th><th>Hours</th></tr></thead>
            <tbody>
              ${records.slice(0, 80).map((r) => `
                <tr>
                  <td class="num">${fmtDate(r.att_date)}</td>
                  <td>${r.emp_code ? `<a href="#/employees/${r.emp_code}" class="fw-semi">${r.display_name}</a> <span class="text-xs muted">(${r.emp_code})</span>` : `<span class="fw-semi">${authState.user.display_name || 'Me'}</span>`}</td>
                  <td>${statusBadge(r.status)} ${r.is_late ? '<span class="badge badge-warning">Late</span>' : ''}</td>
                  <td class="mono">${r.check_in || '-'}</td>
                  <td class="mono">${r.check_out || '-'}</td>
                  <td class="num">${r.work_hours || 0}h</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card" data-reveal="fade-up">
          <h4>Regularisation Requests</h4>
          ${regularisations.map((rg) => `
            <div style="padding:8px 0;border-bottom:1px solid var(--border)">
              <div class="flex-between"><strong>${rg.display_name}</strong>${statusBadge(rg.status)}</div>
              <div class="text-xs muted">${fmtDate(rg.att_date)} (${rg.requested_in}–${rg.requested_out})</div>
              <div class="text-xs">${rg.reason}</div>
              ${canApprove && rg.status === 'Pending' ? `
                <div class="flex gap-1 mt-1">
                  <button class="btn btn-success btn-sm btn-reg-act" data-id="${rg.id}" data-st="Approved">Approve</button>
                  <button class="btn btn-danger btn-sm btn-reg-act" data-id="${rg.id}" data-st="Rejected">Reject</button>
                </div>
              ` : ''}
            </div>
          `).join('') || '<div class="muted text-sm">None</div>'}
        </div>

        <div class="card" data-reveal="fade-up">
          <h4>Holiday Calendar</h4>
          ${holidays.map((h) => `
            <div class="flex-between" style="padding:6px 0;border-bottom:1px solid var(--border)">
              <span class="text-sm fw-semi">${h.name}</span>
              <span class="badge badge-primary">${fmtDate(h.holiday_date)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  const ci = container.querySelector('#btn-checkin');
  if (ci) ci.onclick = async () => {
    const r = await api.post('/api/attendance/check-in', { mode: 'Present' });
    showToast(r.message, 'success');
    renderAttendancePage(container);
  };
  const ciWfh = container.querySelector('#btn-checkin-wfh');
  if (ciWfh) ciWfh.onclick = async () => {
    const r = await api.post('/api/attendance/check-in', { mode: 'WFH' });
    showToast(r.message, 'success');
    renderAttendancePage(container);
  };
  const co = container.querySelector('#btn-checkout');
  if (co) co.onclick = async () => {
    const r = await api.post('/api/attendance/check-out', {});
    showToast(r.message, 'success');
    renderAttendancePage(container);
  };
  const reqBtn = container.querySelector('#btn-req-reg');
  if (reqBtn) reqBtn.onclick = () => {
    openModal({
      title: 'Request Attendance Regularisation',
      bodyHtml: `
        <div class="form-group"><label class="form-label">Date</label><input type="date" class="form-control" id="rg-date" value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="grid-2">
          <div class="form-group"><label class="form-label">Check In</label><input class="form-control" id="rg-in" value="09:30" /></div>
          <div class="form-group"><label class="form-label">Check Out</label><input class="form-control" id="rg-out" value="18:30" /></div>
        </div>
        <div class="form-group"><label class="form-label">Reason</label><input class="form-control" id="rg-reason" value="Client call overlap" /></div>
      `,
      footerHtml: `<button class="btn btn-primary" id="rg-save">Submit</button>`,
      onOpen: ({ bodyEl, footerEl, close }) => {
        footerEl.querySelector('#rg-save').onclick = async () => {
          await api.post('/api/attendance/regularisations', {
            att_date: bodyEl.querySelector('#rg-date').value,
            requested_in: bodyEl.querySelector('#rg-in').value,
            requested_out: bodyEl.querySelector('#rg-out').value,
            reason: bodyEl.querySelector('#rg-reason').value,
          });
          showToast('Regularisation submitted', 'success');
          close();
          renderAttendancePage(container);
        };
      },
    });
  };

  container.querySelectorAll('.btn-reg-act').forEach((b) => {
    b.onclick = async () => {
      await api.patch(`/api/attendance/regularisations/${b.dataset.id}`, { status: b.dataset.st });
      showToast(`Regularisation ${b.dataset.st}`, 'success');
      renderAttendancePage(container);
    };
  });

  hydratePageMotion(container);
}
