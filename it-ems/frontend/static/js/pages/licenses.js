import { api, formatINR, formatDate, escapeHtml } from '../api.js';
import { hasRole } from '../auth.js';
import { openModal, closeModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { initPageEffects } from '../animations.js';

export async function renderLicensesPage(container) {
  const canWrite = hasRole('super_admin', 'it_admin');
  const [licRes, empRes] = await Promise.all([api('/software-licenses'), api('/employees?limit=100')]);
  const licenses = licRes.data;
  const employees = empRes.data;

  container.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-3 mb-4" data-reveal="fade-up">
      <div>
        <h1 style="font-size:24px;">Software Licenses & SaaS Seat Allocation</h1>
        <p class="text-muted">Monitor seat utilisation, over-allocations, license keys & upcoming renewals</p>
      </div>
      ${canWrite ? `<button id="add-lic-btn" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg"></i> Add Software License</button>` : ''}
    </div>

    <div class="grid grid-3">
      ${licenses.map((l, idx) => {
        const pct = Math.min(100, Math.round((l.used_seats / Math.max(l.total_seats, 1)) * 100));
        const daysLeft = l.renewal_date ? Math.round((new Date(l.renewal_date) - new Date()) / 86400000) : 999;
        return `
          <div class="card card-hover" data-tilt data-reveal="fade-up" data-delay="${idx * 45}">
            <div class="flex justify-between items-center mb-2">
              <strong style="font-size:15px;">${escapeHtml(l.name)}</strong>
              ${l.over_allocated ? `<span class="badge badge-danger badge-pulse">Over-allocated!</span>` : (daysLeft <= 30 ? `<span class="badge badge-warning badge-pulse">Renews in ${daysLeft}d</span>` : `<span class="badge badge-success">Active</span>`)}
            </div>
            <div class="text-subtle" style="font-size:12px;">${escapeHtml(l.vendor)} • ${l.license_type} • ${formatINR(l.cost_per_seat_paise)}/seat</div>
            <div class="mt-3 mb-2">
              <div class="flex justify-between" style="font-size:12.5px;margin-bottom:4px;">
                <span>Seats Used</span>
                <strong>${l.used_seats} / ${l.total_seats}</strong>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%;background:${l.over_allocated ? 'var(--danger)' : ''};"></div>
              </div>
            </div>
            <div class="flex justify-between items-center text-subtle mt-2" style="font-size:12px;">
              <span>Renewal: ${formatDate(l.renewal_date)}</span>
              ${canWrite ? `<button class="btn btn-outline btn-sm assign-lic-btn" data-id="${l.id}" data-name="${escapeHtml(l.name)}">+ Assign Seat</button>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelectorAll('.assign-lic-btn').forEach((b) => {
    b.onclick = () => {
      openModal({
        title: `Assign Seat — ${b.dataset.name}`,
        maxWidth: '420px',
        bodyHtml: `<form id="lic-asgn">
          <div class="form-group"><label class="form-label">Employee</label><select name="employee_id">${employees.map((e) => `<option value="${e.id}">${e.emp_code} — ${escapeHtml(e.display_name)}</option>`).join('')}</select></div>
          <button class="btn btn-primary w-full">Assign License Seat</button>
        </form>`,
        onMount(dlg) {
          dlg.querySelector('#lic-asgn').onsubmit = async (ev) => {
            ev.preventDefault();
            try {
              await api(`/software-licenses/${b.dataset.id}/assign`, { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) });
              closeModal();
              showToast('License seat assigned', 'success');
              renderLicensesPage(container);
            } catch (err) {
              showToast(err.message, 'error');
            }
          };
        },
      });
    };
  });

  container.querySelector('#add-lic-btn')?.addEventListener('click', () => {
    openModal({
      title: 'Add Software License',
      maxWidth: '440px',
      bodyHtml: `<form id="new-lic">
        <div class="form-group"><label class="form-label">Software Name</label><input name="name" required placeholder="e.g. Datadog APM" /></div>
        <div class="form-group"><label class="form-label">Vendor</label><input name="vendor" required placeholder="Datadog" /></div>
        <div class="form-group"><label class="form-label">Total Seats</label><input name="total_seats" type="number" value="15" /></div>
        <div class="form-group"><label class="form-label">Cost / Seat (INR)</label><input name="cost_per_seat_inr" type="number" value="1500" /></div>
        <div class="form-group"><label class="form-label">Renewal Date</label><input name="renewal_date" type="date" /></div>
        <button class="btn btn-primary w-full">Save License</button>
      </form>`,
      onMount(dlg) {
        dlg.querySelector('#new-lic').onsubmit = async (ev) => {
          ev.preventDefault();
          await api('/software-licenses', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) });
          closeModal();
          showToast('License added', 'success');
          renderLicensesPage(container);
        };
      },
    });
  });

  initPageEffects(container);
}
