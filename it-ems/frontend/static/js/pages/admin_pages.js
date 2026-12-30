import { api, statusBadge } from '../api.js';
import { hasRole } from '../auth.js';
import { hydratePageMotion, applyMotionPreference } from '../animations.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { showToast } from '../components/toast.js';

export async function renderAnnouncementsPage(container) {
  const res = await api.get('/api/announcements');
  const rows = res.data || [];
  const canPost = hasRole('super_admin', 'hr', 'it_admin');

  container.innerHTML = `
    <div class="flex-between mb-2">
      <div><h2 style="margin:0">Company Announcements</h2><div class="text-sm muted">HR, IT &amp; Leadership broadcasts</div></div>
      ${canPost ? `<button class="btn btn-primary btn-sm" id="btn-new-ann"><i class="bi bi-megaphone"></i> Post Announcement</button>` : ''}
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      ${rows.map((a) => `
        <div class="card card-hover" data-reveal="fade-up" data-stagger>
          <div class="flex-between">
            <div class="flex-center">
              ${a.pinned ? '<i class="bi bi-pin-angle-fill text-primary"></i>' : ''}
              <h4 style="margin:0">${a.title}</h4>
            </div>
            <div class="flex gap-1"><span class="badge badge-primary">${a.category}</span>${statusBadge(a.priority)}</div>
          </div>
          <p class="mt-1 mb-2">${a.content}</p>
          <div class="text-xs muted">Published by ${a.author_name || 'Management'} • ${a.published_at || ''}</div>
        </div>
      `).join('')}
    </div>
  `;

  const btn = container.querySelector('#btn-new-ann');
  if (btn) {
    btn.onclick = () => {
      openModal({
        title: 'Publish Announcement',
        bodyHtml: `
          <div class="form-group"><label class="form-label">Title *</label><input class="form-control" id="an-title" /></div>
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Category</label><select class="form-select" id="an-cat"><option>General</option><option>HR</option><option>IT</option><option>Event</option></select></div>
            <div class="form-group"><label class="form-label">Priority</label><select class="form-select" id="an-pri"><option>Normal</option><option>Important</option><option>Urgent</option></select></div>
          </div>
          <div class="form-group"><label class="form-label">Content *</label><textarea class="form-control" id="an-body" rows="3"></textarea></div>
        `,
        footerHtml: `<button class="btn btn-primary" id="an-save">Publish</button>`,
        onOpen: ({ bodyEl, footerEl, close }) => {
          footerEl.querySelector('#an-save').onclick = async () => {
            await api.post('/api/announcements', {
              title: bodyEl.querySelector('#an-title').value.trim(),
              category: bodyEl.querySelector('#an-cat').value,
              priority: bodyEl.querySelector('#an-pri').value,
              content: bodyEl.querySelector('#an-body').value.trim(),
            });
            showToast('Announcement published', 'success');
            close();
            renderAnnouncementsPage(container);
          };
        },
      });
    };
  }
  hydratePageMotion(container);
}

export async function renderPoliciesPage(container) {
  const res = await api.get('/api/policies');
  const rows = res.data || [];

  container.innerHTML = `
    <div class="mb-2">
      <h2 style="margin:0">Company Policies &amp; Compliance</h2>
      <div class="text-sm muted">Review and acknowledge mandatory IT &amp; HR governance policies</div>
    </div>
    <div class="grid-2">
      ${rows.map((p) => `
        <div class="card card-hover" data-reveal="fade-up" data-stagger>
          <div class="flex-between">
            <span class="badge badge-primary">${p.category} • v${p.version}</span>
            <span class="badge ${p.my_acknowledged ? 'badge-success' : 'badge-warning'}">${p.my_acknowledged ? 'Acknowledged' : 'Pending Ack'}</span>
          </div>
          <h4 class="mt-1">${p.title}</h4>
          <p class="text-sm muted">${p.content}</p>
          <div class="flex-between mt-2">
            <span class="text-xs muted">Acknowledged by <strong>${p.ack_count}</strong> staff</span>
            ${!p.my_acknowledged ? `<button class="btn btn-primary btn-sm btn-ack-pol" data-id="${p.id}">Acknowledge Policy</button>` : '<span class="text-xs text-success fw-bold"><i class="bi bi-check2-all"></i> Signed</span>'}
          </div>
        </div>
      `).join('')}
    </div>
  `;

  container.querySelectorAll('.btn-ack-pol').forEach((b) => {
    b.onclick = async () => {
      await api.post(`/api/policies/${b.dataset.id}/acknowledge`, {});
      showToast('Policy acknowledged', 'success');
      renderPoliciesPage(container);
    };
  });
  hydratePageMotion(container);
}

export async function renderSettingsPage(container, onThemeToggle) {
  const res = await api.get('/api/settings');
  const settings = res.data || {};
  const isSuper = hasRole('super_admin');
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const reduceMotion = localStorage.getItem('ems_reduce_motion') === 'true';

  container.innerHTML = `
    <div class="mb-2">
      <h2 style="margin:0">System Settings &amp; Preferences</h2>
      <div class="text-sm muted">Appearance, accessibility motion control, company parameters &amp; demo reset</div>
    </div>

    <div class="grid-2">
      <div class="card" data-reveal="fade-up">
        <h4>Interface &amp; Accessibility</h4>
        <div class="flex-between" style="padding:12px 0;border-bottom:1px solid var(--border)">
          <div><strong>Dark Mode</strong><div class="text-xs muted">Switch between light and dark theme</div></div>
          <label class="switch"><input type="checkbox" id="set-dark" ${isDark ? 'checked' : ''} /><span class="slider"></span></label>
        </div>
        <div class="flex-between" style="padding:12px 0;border-bottom:1px solid var(--border)">
          <div><strong>Reduce Animations</strong><div class="text-xs muted">Disable parallax, 3D tilt, and long transitions</div></div>
          <label class="switch"><input type="checkbox" id="set-reduce" ${reduceMotion ? 'checked' : ''} /><span class="slider"></span></label>
        </div>
        <div class="mt-3">
          <h4 style="color:var(--danger)">Demo Data Management</h4>
          <p class="text-xs muted">Restore all 55 employees, 109 IT assets, 6 months of payroll, and 90 days of attendance back to seed #42.</p>
          ${isSuper ? `
            <div class="flex gap-2">
              <button class="btn btn-danger btn-sm" id="btn-reset-demo"><i class="bi bi-arrow-clockwise"></i> Reset Demo Data</button>
              <button class="btn btn-outline btn-sm" id="btn-backup-json"><i class="bi bi-download"></i> Export JSON Backup</button>
            </div>
          ` : '<span class="badge badge-muted">Super Admin required for Reset Demo Data</span>'}
        </div>
      </div>

      <div class="card" data-reveal="fade-up">
        <h4>Organization Parameters</h4>
        <div class="form-group"><label class="form-label">Company Name</label><input class="form-control" id="st-cname" value="${settings.company_name || 'TechNova Solutions Pvt. Ltd.'}" ${!isSuper ? 'disabled' : ''} /></div>
        <div class="grid-2">
          <div class="form-group"><label class="form-label">City / HQ</label><input class="form-control" id="st-city" value="${settings.company_city || 'Vadodara, Gujarat'}" ${!isSuper ? 'disabled' : ''} /></div>
          <div class="form-group"><label class="form-label">Currency Symbol</label><input class="form-control" id="st-curr" value="${settings.currency_symbol || '₹'}" ${!isSuper ? 'disabled' : ''} /></div>
          <div class="form-group"><label class="form-label">Employee PF %</label><input class="form-control" id="st-pf" value="${settings.pf_employee_pct || '12'}" ${!isSuper ? 'disabled' : ''} /></div>
          <div class="form-group"><label class="form-label">Monthly PT (INR)</label><input class="form-control" id="st-pt" value="${settings.pt_monthly_inr || '200'}" ${!isSuper ? 'disabled' : ''} /></div>
        </div>
        ${isSuper ? `<button class="btn btn-primary btn-sm" id="btn-save-settings">Save Company Settings</button>` : ''}
      </div>
    </div>
  `;

  container.querySelector('#set-dark').onchange = () => { onThemeToggle(); };
  container.querySelector('#set-reduce').onchange = (e) => {
    localStorage.setItem('ems_reduce_motion', String(e.target.checked));
    applyMotionPreference();
    showToast(e.target.checked ? 'Reduced motion enabled' : 'Rich motion effects enabled', 'info');
  };

  if (isSuper) {
    container.querySelector('#btn-save-settings').onclick = async () => {
      await api.put('/api/settings', {
        company_name: container.querySelector('#st-cname').value,
        company_city: container.querySelector('#st-city').value,
        currency_symbol: container.querySelector('#st-curr').value,
        pf_employee_pct: container.querySelector('#st-pf').value,
        pt_monthly_inr: container.querySelector('#st-pt').value,
      });
      showToast('Company settings updated', 'success');
    };
    container.querySelector('#btn-backup-json').onclick = () => api.download('/api/admin/backup', 'it_ems_backup.json');
    container.querySelector('#btn-reset-demo').onclick = async () => {
      const okC = await confirmDialog({
        title: 'Reset Demo Dataset',
        message: 'This will wipe any edits and restore the original 55 employees, 109 assets, and demo records. Continue?',
        confirmText: 'Reset Demo Data',
        danger: true,
      });
      if (!okC) return;
      await api.post('/api/admin/reset-demo', {});
      showToast('Demo data restored to original state!', 'success');
      window.location.hash = '#/dashboard';
    };
  }
  hydratePageMotion(container);
}

export async function renderAuditLogsPage(container) {
  container.innerHTML = `
    <div class="flex-between mb-2">
      <div><h2 style="margin:0">Security &amp; Audit Trail</h2><div class="text-sm muted">Immutable log of logins, sensitive field reveals, payroll runs &amp; asset transfers</div></div>
      <input type="text" id="aud-search" class="form-control" style="max-width:280px" placeholder="Filter by email or action..." />
    </div>
    <div class="card" id="aud-box"><div class="skeleton" style="height:360px"></div></div>
  `;

  async function loadAudit() {
    const q = encodeURIComponent(container.querySelector('#aud-search').value.trim());
    const res = await api.get(`/api/audit-logs?search=${q}&limit=60`);
    const rows = res.data || [];
    container.querySelector('#aud-box').innerHTML = `
      <div class="table-wrap" style="max-height:520px">
        <table class="ems-table">
          <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th><th>IP</th></tr></thead>
          <tbody>
            ${rows.map((a) => `
              <tr>
                <td class="text-xs mono">${a.created_at}</td>
                <td class="text-xs">${a.user_email || 'system'}</td>
                <td><span class="badge badge-primary">${a.action}</span></td>
                <td class="text-xs">${a.entity_type} #${a.entity_id || ''}</td>
                <td class="text-xs muted" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${a.new_values || '-'}</td>
                <td class="text-xs mono">${a.ip_address || '-'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  let t = null;
  container.querySelector('#aud-search').addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(loadAudit, 220);
  });
  await loadAudit();
  hydratePageMotion(container);
}
