import { api, fmtDate, statusBadge, avatarHtml } from '../api.js';
import { authState, hasRole } from '../auth.js';
import { hydratePageMotion, celebrateBurst } from '../animations.js';
import { openModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';

export async function renderLeavePage(container) {
  const [lvRes, ltRes] = await Promise.all([
    api.get('/api/leaves'),
    api.get('/api/leave-types'),
  ]);
  const { balances = [], requests = [], calendar = [] } = lvRes.data || {};
  const leaveTypes = ltRes.data || [];
  const canApprove = hasRole('super_admin', 'hr', 'manager');

  container.innerHTML = `
    <div class="flex-between mb-2">
      <div>
        <h2 style="margin:0">Leave Management</h2>
        <div class="text-sm muted">Balances, team leave approvals, overlap protection &amp; leave calendar</div>
      </div>
      ${authState.user.employee_id ? `<button class="btn btn-primary btn-sm" id="btn-apply-leave"><i class="bi bi-calendar-plus"></i> Apply Leave</button>` : ''}
    </div>

    ${balances.length ? `
      <div class="kpi-grid mb-3">
        ${balances.map((b) => {
          const pct = Math.min(100, Math.round((b.balance / Math.max(1, b.allocated)) * 100));
          return `
            <div class="kpi-card" data-tilt data-reveal="fade-up" data-stagger>
              <div class="flex-between"><span class="kpi-label">${b.leave_type} (${b.code})</span><span class="badge badge-primary">${b.balance} left</span></div>
              <div class="kpi-value" data-count="${Math.round(b.balance)}">0</div>
              <div class="progress-track mt-1"><div class="progress-fill" style="width:${pct}%;background:${b.color}"></div></div>
              <div class="text-xs muted mt-1">Used: ${b.used} • Pending: ${b.pending} • Quota: ${b.allocated}</div>
            </div>
          `;
        }).join('')}
      </div>
    ` : ''}

    <div class="grid-3">
      <div class="card" style="grid-column:span 2" data-reveal="fade-up">
        <div class="card-header"><h4>Leave Requests (${requests.length})</h4></div>
        <div class="table-wrap" style="max-height:460px">
          <table class="ems-table">
            <thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${requests.map((r) => `
                <tr data-lv-row="${r.id}">
                  <td>
                    <div class="flex-center">
                      ${avatarHtml(r)}
                      <div><a href="#/employees/${r.emp_code}" class="fw-semi">${r.display_name}</a><div class="text-xs muted">${r.emp_code}</div></div>
                    </div>
                  </td>
                  <td><span class="badge badge-primary">${r.leave_code}</span></td>
                  <td class="text-xs num">${fmtDate(r.from_date)} → ${fmtDate(r.to_date)}</td>
                  <td class="fw-bold">${r.days}</td>
                  <td class="text-xs">${r.reason}</td>
                  <td>${statusBadge(r.status)}</td>
                  <td>
                    ${canApprove && r.status === 'Pending' ? `
                      <div class="flex gap-1">
                        <button class="btn btn-success btn-sm btn-lv-app" data-id="${r.id}">Approve</button>
                        <button class="btn btn-danger btn-sm btn-lv-rej" data-id="${r.id}">Reject</button>
                      </div>
                    ` : `<span class="text-xs muted">${r.approver_name || '-'}</span>`}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card" data-reveal="fade-up">
        <h4><i class="bi bi-calendar-event text-primary"></i> Approved Leave Calendar</h4>
        ${calendar.slice(0, 10).map((c) => `
          <div style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div class="flex-between"><strong>${c.display_name}</strong><span class="badge badge-info">${c.days}d</span></div>
            <div class="text-xs muted">${c.leave_type} • ${fmtDate(c.from_date)} to ${fmtDate(c.to_date)}</div>
          </div>
        `).join('') || '<div class="muted text-sm">No upcoming approved leaves</div>'}
      </div>
    </div>
  `;

  container.querySelectorAll('.btn-lv-app').forEach((b) => {
    b.onclick = async () => {
      await api.patch(`/api/leaves/${b.dataset.id}/approve`, { comment: 'Approved' });
      celebrateBurst(b);
      showToast('Leave approved', 'success');
      renderLeavePage(container);
    };
  });
  container.querySelectorAll('.btn-lv-rej').forEach((b) => {
    b.onclick = async () => {
      await api.patch(`/api/leaves/${b.dataset.id}/reject`, { comment: 'Declined due to sprint schedule' });
      showToast('Leave rejected', 'warning');
      renderLeavePage(container);
    };
  });

  const applyBtn = container.querySelector('#btn-apply-leave');
  if (applyBtn) {
    applyBtn.onclick = () => {
      openModal({
        title: 'Apply for Leave',
        bodyHtml: `
          <div class="form-group"><label class="form-label">Leave Type</label><select class="form-select" id="lv-type">${leaveTypes.map((lt) => `<option value="${lt.id}">${lt.name} (${lt.code})</option>`).join('')}</select></div>
          <div class="grid-2">
            <div class="form-group"><label class="form-label">From Date</label><input type="date" class="form-control" id="lv-from" value="${new Date().toISOString().slice(0, 10)}" /></div>
            <div class="form-group"><label class="form-label">To Date</label><input type="date" class="form-control" id="lv-to" value="${new Date().toISOString().slice(0, 10)}" /></div>
          </div>
          <label class="flex-center text-sm mb-2"><input type="checkbox" id="lv-half" /> Half Day</label>
          <div class="form-group"><label class="form-label">Reason *</label><textarea class="form-control" id="lv-reason" rows="2" placeholder="Reason for leave..."></textarea></div>
        `,
        footerHtml: `<button class="btn btn-primary" id="lv-submit">Submit Request</button>`,
        onOpen: ({ bodyEl, footerEl, close }) => {
          footerEl.querySelector('#lv-submit').onclick = async () => {
            await api.post('/api/leaves', {
              leave_type_id: Number(bodyEl.querySelector('#lv-type').value),
              from_date: bodyEl.querySelector('#lv-from').value,
              to_date: bodyEl.querySelector('#lv-to').value,
              is_half_day: bodyEl.querySelector('#lv-half').checked,
              reason: bodyEl.querySelector('#lv-reason').value.trim(),
            });
            showToast('Leave request submitted for approval', 'success');
            close();
            renderLeavePage(container);
          };
        },
      });
    };
  }

  hydratePageMotion(container);
}
