import { api } from '../api.js';
import { authState } from '../auth.js';

const QUICK_PAGES = [
  { label: 'Dashboard', route: '#/dashboard', icon: 'bi-speedometer2' },
  { label: 'Employees Directory', route: '#/employees', icon: 'bi-people', hideForEmployee: true },
  { label: 'Riya Patel (EMP-0007 Showcase)', route: '#/employees/EMP-0007', icon: 'bi-person-badge', hideForEmployee: true },
  { label: 'IT Assets Inventory', route: '#/assets', icon: 'bi-laptop' },
  { label: 'Dell Latitude 5440 (AST-00112 Showcase)', route: '#/assets/AST-00112', icon: 'bi-cpu' },
  { label: 'Software & Licenses', route: '#/licenses', icon: 'bi-key' },
  { label: 'Organization Chart', route: '#/org-chart', icon: 'bi-diagram-3', hideForEmployee: true },
  { label: 'Attendance & Check-in', route: '#/attendance', icon: 'bi-clock-history' },
  { label: 'Leave Management', route: '#/leave', icon: 'bi-calendar2-check' },
  { label: 'Payroll & Payslips', route: '#/payroll', icon: 'bi-cash-stack' },
  { label: 'Reports & Exports', route: '#/reports', icon: 'bi-file-earmark-bar-graph', hideForEmployee: true },
  { label: 'Settings & Demo Reset', route: '#/settings', icon: 'bi-gear' },
];

let openPaletteFn = () => {};
export function openCommandPalette() { openPaletteFn(); }

let bound = false;
export function initCommandPalette() {
  if (bound) return;
  bound = true;
  const dlg = document.getElementById('cmd-palette');
  const input = document.getElementById('cmd-input');
  const resultsEl = document.getElementById('cmd-results');
  if (!dlg || !input) return;

  const open = () => {
    dlg.showModal();
    input.value = '';
    renderDefaults();
    setTimeout(() => input.focus(), 40);
  };
  openPaletteFn = open;

  function visibleQuickPages() {
    const role = authState.user?.role;
    if (role !== 'employee') return QUICK_PAGES;
    const base = QUICK_PAGES.filter((p) => !p.hideForEmployee);
    if (authState.user?.emp_code) {
      base.splice(1, 0, { label: `My Profile (${authState.user.emp_code})`, route: `#/employees/${authState.user.emp_code}`, icon: 'bi-person-badge' });
    }
    return base;
  }

  function renderDefaults() {
    resultsEl.innerHTML = `<div class="text-xs muted" style="padding:6px 12px">QUICK NAVIGATION</div>` +
      visibleQuickPages().map((p) => `
        <div class="cmd-item" data-route="${p.route}">
          <span class="flex-center"><i class="bi ${p.icon}"></i> ${p.label}</span>
          <span class="text-xs muted">Jump</span>
        </div>
      `).join('');
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (dlg.open) dlg.close();
      else open();
    }
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('#open-cmd-palette')) open();
    const item = e.target.closest('.cmd-item[data-route]');
    if (item) {
      dlg.close();
      window.location.hash = item.dataset.route;
    }
  });

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!q) return renderDefaults();
    timer = setTimeout(async () => {
      try {
        const res = await api.get(`/api/search?q=${encodeURIComponent(q)}`, { silent: true });
        const { employees = [], assets = [], projects = [] } = res.data || {};
        const pageMatches = visibleQuickPages().filter((p) => p.label.toLowerCase().includes(q.toLowerCase()));
        let html = '';
        if (employees.length) {
          html += `<div class="text-xs muted" style="padding:6px 12px">EMPLOYEES</div>`;
          html += employees.map((e) => `
            <div class="cmd-item" data-route="#/employees/${e.emp_code}">
              <span><strong>${e.display_name}</strong> <span class="muted">(${e.emp_code})</span></span>
              <span class="text-xs muted">${e.designation_title || ''}</span>
            </div>
          `).join('');
        }
        if (assets.length) {
          html += `<div class="text-xs muted" style="padding:6px 12px">IT ASSETS</div>`;
          html += assets.map((a) => `
            <div class="cmd-item" data-route="#/assets/${a.asset_code}">
              <span><strong>${a.asset_code}</strong> — ${a.brand} ${a.model}</span>
              <span class="text-xs muted">${a.status}</span>
            </div>
          `).join('');
        }
        if (projects.length) {
          html += `<div class="text-xs muted" style="padding:6px 12px">PROJECTS</div>`;
          html += projects.map((p) => `
            <div class="cmd-item" data-route="#/org-chart">
              <span><strong>${p.code}</strong> — ${p.name}</span>
              <span class="text-xs muted">${p.client_name}</span>
            </div>
          `).join('');
        }
        if (pageMatches.length) {
          html += `<div class="text-xs muted" style="padding:6px 12px">PAGES</div>`;
          html += pageMatches.map((p) => `
            <div class="cmd-item" data-route="${p.route}">
              <span class="flex-center"><i class="bi ${p.icon}"></i> ${p.label}</span>
              <span class="text-xs muted">Page</span>
            </div>
          `).join('');
        }
        resultsEl.innerHTML = html || `<div class="muted text-sm" style="padding:16px">No results for "${q}"</div>`;
      } catch {}
    }, 180);
  });
}
