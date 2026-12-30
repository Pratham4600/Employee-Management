import { api } from '../api.js';
import { hasRole } from '../auth.js';
import { hydratePageMotion } from '../animations.js';

const REPORT_TYPES = [
  { id: 'headcount', label: 'Headcount by Department', icon: 'bi-people' },
  { id: 'attrition', label: 'Attrition & Exits', icon: 'bi-person-dash' },
  { id: 'joiners', label: 'New Joiners', icon: 'bi-person-plus' },
  { id: 'asset_register', label: 'IT Asset Register', icon: 'bi-laptop' },
  { id: 'license_utilisation', label: 'License Utilisation', icon: 'bi-key' },
  { id: 'unreturned_assets', label: 'Unreturned Ex-Employee Assets', icon: 'bi-exclamation-triangle' },
  { id: 'attendance_summary', label: 'Attendance Summary (90d)', icon: 'bi-clock' },
  { id: 'leave_balance', label: 'Leave Balance Register', icon: 'bi-calendar2-check' },
  { id: 'bench_report', label: 'Bench Talent Report', icon: 'bi-person-workspace' },
  { id: 'certification_expiry', label: 'Certification Expiry', icon: 'bi-award' },
  { id: 'department_cost', label: 'Department Cost (HR/Admin)', icon: 'bi-building', hrOnly: true },
  { id: 'salary_register', label: 'Salary Register (HR/Admin)', icon: 'bi-cash-stack', hrOnly: true },
];

export async function renderReportsPage(container) {
  const isHr = hasRole('super_admin', 'hr');
  const visibleReports = REPORT_TYPES.filter((r) => !r.hrOnly || isHr);
  let activeType = visibleReports[0].id;

  container.innerHTML = `
    <div class="flex-between mb-2">
      <div><h2 style="margin:0">Reports &amp; Analytics Exports</h2><div class="text-sm muted">Generate live tables and export to Excel (.xlsx), CSV, or PDF via Python microservice</div></div>
      <div class="flex gap-2">
        <button class="btn btn-primary btn-sm" id="rep-xlsx"><i class="bi bi-file-earmark-excel"></i> Export Excel</button>
        <button class="btn btn-outline btn-sm" id="rep-csv"><i class="bi bi-filetype-csv"></i> CSV</button>
        <button class="btn btn-outline btn-sm" id="rep-pdf"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
      </div>
    </div>

    <div class="grid-4 mb-3">
      ${visibleReports.map((r) => `
        <button class="card card-hover rep-pick" data-type="${r.id}" style="text-align:left;cursor:pointer;padding:14px" data-reveal="fade-up" data-stagger>
          <div class="flex-center"><i class="bi ${r.icon} text-primary" style="font-size:18px"></i><strong class="text-sm">${r.label}</strong></div>
        </button>
      `).join('')}
    </div>

    <div class="card" id="rep-preview" data-reveal="fade-up"><div class="skeleton" style="height:280px"></div></div>
  `;

  async function loadReport(type) {
    activeType = type;
    container.querySelectorAll('.rep-pick').forEach((b) => {
      b.style.borderColor = b.dataset.type === type ? 'var(--primary)' : 'var(--border)';
    });
    const res = await api.get(`/api/reports/${type}?format=json`);
    const { title, columns = [], rows = [] } = res.data;
    container.querySelector('#rep-preview').innerHTML = `
      <div class="flex-between mb-2">
        <h4 style="margin:0">${title}</h4>
        <span class="badge badge-primary">${rows.length} Rows</span>
      </div>
      <div class="table-wrap" style="max-height:420px">
        <table class="ems-table">
          <thead><tr>${columns.map((c) => `<th>${c.replace(/_/g, ' ')}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map((r) => `<tr>${columns.map((c) => `<td>${r[c] ?? '-'}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${columns.length}" class="muted">No rows</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  }

  container.querySelectorAll('.rep-pick').forEach((b) => {
    b.onclick = () => loadReport(b.dataset.type);
  });

  container.querySelector('#rep-xlsx').onclick = () => api.download(`/api/reports/${activeType}?format=xlsx`, `${activeType}.xlsx`);
  container.querySelector('#rep-csv').onclick = () => api.download(`/api/reports/${activeType}?format=csv`, `${activeType}.csv`);
  container.querySelector('#rep-pdf').onclick = () => api.download(`/api/reports/${activeType}?format=pdf`, `${activeType}.pdf`);

  await loadReport(activeType);
  hydratePageMotion(container);
}
