import { api, statusBadge } from '../api.js';
import { authState, hasRole } from '../auth.js';
import { hydratePageMotion } from '../animations.js';
import { openModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';

export async function renderPerformancePage(container) {
  const [cycRes, revRes, goalRes, oooRes] = await Promise.all([
    api.get('/api/performance/cycles'),
    api.get('/api/performance/reviews'),
    api.get('/api/goals'),
    api.get('/api/one-on-ones'),
  ]);
  const cycles = cycRes.data || [];
  const reviews = revRes.data || [];
  const goals = goalRes.data || [];
  const oneOnOnes = oooRes.data || [];
  const canManage = hasRole('super_admin', 'hr', 'manager');

  container.innerHTML = `
    <div class="flex-between mb-2">
      <div><h2 style="margin:0">Performance &amp; OKRs</h2><div class="text-sm muted">Review cycles, self/manager evaluations, goals &amp; 1-on-1 notes</div></div>
      ${authState.user.employee_id ? `<button class="btn btn-primary btn-sm" id="btn-add-goal"><i class="bi bi-bullseye"></i> Add Goal</button>` : ''}
    </div>

    <div class="grid-2 mb-3">
      ${cycles.map((c) => `
        <div class="card card-hover" data-tilt data-reveal="fade-up">
          <div class="flex-between"><strong>${c.name}</strong>${statusBadge(c.status)}</div>
          <div class="text-xs muted mt-1">${c.start_date} to ${c.end_date}</div>
        </div>
      `).join('')}
    </div>

    <div class="card mb-3" data-reveal="fade-up">
      <h4>Appraisal Reviews (${reviews.length})</h4>
      <div class="table-wrap mt-1" style="max-height:380px">
        <table class="ems-table">
          <thead><tr><th>Cycle</th><th>Employee</th><th>Self</th><th>Manager</th><th>Final</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${reviews.slice(0, 40).map((r) => `
              <tr>
                <td class="text-xs">${r.cycle_name}</td>
                <td><a href="#/employees/${r.emp_code}" class="fw-semi">${r.display_name}</a> <span class="text-xs muted">(${r.emp_code})</span></td>
                <td class="num">${r.self_rating ?? '-'}</td>
                <td class="num">${r.manager_rating ?? '-'}</td>
                <td class="num fw-bold">${r.final_rating ?? '-'}</td>
                <td>${statusBadge(r.status)}</td>
                <td>
                  ${r.status !== 'Completed' && (r.employee_id === authState.user.employee_id || canManage)
                    ? `<button class="btn btn-outline btn-sm btn-rev-edit" data-id="${r.id}" data-emp="${r.display_name}" data-eid="${r.employee_id}">Evaluate</button>`
                    : '-'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="grid-2">
      <div class="card" data-reveal="fade-up">
        <h4>Goals / OKRs</h4>
        ${goals.slice(0, 10).map((g) => `
          <div style="padding:10px 0;border-bottom:1px solid var(--border)">
            <div class="flex-between"><strong>${g.title}</strong><span class="badge badge-primary">${g.progress_pct}%</span></div>
            <div class="text-xs muted">${g.display_name} • Weight: ${g.weightage}%</div>
            <div class="progress-track mt-1"><div class="progress-fill" style="width:${g.progress_pct}%"></div></div>
          </div>
        `).join('')}
      </div>
      <div class="card" data-reveal="fade-up">
        <h4>1-on-1 Meeting Notes</h4>
        ${oneOnOnes.map((n) => `
          <div class="card mb-2" style="padding:12px">
            <div class="flex-between"><strong>${n.employee_name} ↔ ${n.manager_name}</strong><span class="text-xs muted">${n.meeting_date}</span></div>
            <div class="text-xs mt-1">${n.notes}</div>
            <div class="text-xs muted mt-1"><strong>Action Items:</strong> ${n.action_items || '-'}</div>
          </div>
        `).join('') || '<div class="muted text-sm">No 1-on-1 notes visible</div>'}
      </div>
    </div>
  `;

  container.querySelectorAll('.btn-rev-edit').forEach((b) => {
    b.onclick = () => {
      const isSelf = Number(b.dataset.eid) === authState.user.employee_id;
      openModal({
        title: `Review — ${b.dataset.emp}`,
        bodyHtml: `
          <div class="form-group"><label class="form-label">Rating (1–5)</label><input type="number" step="0.5" min="1" max="5" class="form-control" id="rv-rate" value="4" /></div>
          <div class="form-group"><label class="form-label">Comments</label><textarea class="form-control" id="rv-comm" rows="3">Consistent delivery and collaboration.</textarea></div>
        `,
        footerHtml: `<button class="btn btn-primary" id="rv-save">Submit Review</button>`,
        onOpen: ({ bodyEl, footerEl, close }) => {
          footerEl.querySelector('#rv-save').onclick = async () => {
            const payload = isSelf && !canManage
              ? { mode: 'self', self_rating: Number(bodyEl.querySelector('#rv-rate').value), self_comments: bodyEl.querySelector('#rv-comm').value }
              : { mode: 'manager', manager_rating: Number(bodyEl.querySelector('#rv-rate').value), manager_comments: bodyEl.querySelector('#rv-comm').value };
            await api.post(`/api/performance/reviews/${b.dataset.id}/submit`, payload);
            showToast('Performance review saved', 'success');
            close();
            renderPerformancePage(container);
          };
        },
      });
    };
  });

  const goalBtn = container.querySelector('#btn-add-goal');
  if (goalBtn) {
    goalBtn.onclick = () => {
      openModal({
        title: 'Add Performance Goal / OKR',
        bodyHtml: `
          <div class="form-group"><label class="form-label">Goal Title *</label><input class="form-control" id="gl-title" placeholder="Reduce API latency by 25%" /></div>
          <div class="form-group"><label class="form-label">Weightage %</label><input type="number" class="form-control" id="gl-wt" value="25" /></div>
        `,
        footerHtml: `<button class="btn btn-primary" id="gl-save">Save Goal</button>`,
        onOpen: ({ bodyEl, footerEl, close }) => {
          footerEl.querySelector('#gl-save').onclick = async () => {
            await api.post('/api/goals', {
              title: bodyEl.querySelector('#gl-title').value.trim(),
              weightage: Number(bodyEl.querySelector('#gl-wt').value),
            });
            showToast('Goal added', 'success');
            close();
            renderPerformancePage(container);
          };
        },
      });
    };
  }

  hydratePageMotion(container);
}
