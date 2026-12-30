import { authState, login, logout, hasRole } from './auth.js';
import { api, avatarHtml } from './api.js';
import { renderLoginPage } from './pages/login.js';
import { renderDashboardPage } from './pages/dashboard.js';
import { renderEmployeesPage } from './pages/employees.js';
import { renderEmployeeProfilePage } from './pages/employee_profile.js';
import { renderOrgChartPage } from './pages/org_chart.js';
import { renderAssetsPage } from './pages/assets.js';
import { renderAssetDetailPage } from './pages/asset_detail.js';
import { renderLicensesPage } from './pages/licenses.js';
import { renderAttendancePage } from './pages/attendance.js';
import { renderLeavePage } from './pages/leave.js';
import { renderPayrollPage } from './pages/payroll.js';
import { renderOnboardingPage } from './pages/onboarding.js';
import { renderPerformancePage } from './pages/performance.js';
import { renderTrainingPage } from './pages/training.js';
import { renderReportsPage } from './pages/reports.js';
import {
  renderAnnouncementsPage,
  renderPoliciesPage,
  renderSettingsPage,
  renderAuditLogsPage,
} from './pages/admin_pages.js';
import { openModal } from './components/modal.js';
import { showToast } from './components/toast.js';

const NAV_ITEMS = [
  { section: 'Overview' },
  { route: '#/dashboard', label: 'Dashboard', icon: 'bi-speedometer2', roles: 'all' },
  { section: 'People & HR' },
  { route: '#/my-profile', label: 'My Profile', icon: 'bi-person-badge', roles: ['employee'] },
  { route: '#/employees', label: 'Employees', icon: 'bi-people', roles: ['super_admin', 'hr', 'it_admin', 'manager'] },
  { route: '#/org-chart', label: 'Org Chart', icon: 'bi-diagram-3', roles: ['super_admin', 'hr', 'it_admin', 'manager'] },
  { route: '#/attendance', label: 'Attendance', icon: 'bi-clock-history', roles: 'all' },
  { route: '#/leave', label: 'Leave', icon: 'bi-calendar2-check', roles: 'all' },
  { route: '#/payroll', label: 'Payroll & Payslips', icon: 'bi-cash-stack', roles: ['super_admin', 'hr', 'employee'] },
  { route: '#/onboarding', label: 'On / Offboarding', icon: 'bi-person-check', roles: ['super_admin', 'hr', 'it_admin', 'manager'] },
  { route: '#/performance', label: 'Performance', icon: 'bi-graph-up-arrow', roles: ['super_admin', 'hr', 'manager', 'employee'] },
  { route: '#/training', label: 'Training', icon: 'bi-mortarboard', roles: 'all' },
  { section: 'IT Operations' },
  { route: '#/assets', label: 'IT Assets', icon: 'bi-laptop', roles: 'all' },
  { route: '#/licenses', label: 'Software Licenses', icon: 'bi-key', roles: ['super_admin', 'hr', 'it_admin'] },
  { section: 'Governance' },
  { route: '#/reports', label: 'Reports & Exports', icon: 'bi-file-earmark-bar-graph', roles: ['super_admin', 'hr', 'it_admin', 'manager'] },
  { route: '#/announcements', label: 'Announcements', icon: 'bi-megaphone', roles: 'all' },
  { route: '#/policies', label: 'Policies', icon: 'bi-file-text', roles: 'all' },
  { route: '#/audit-logs', label: 'Audit Logs', icon: 'bi-shield-check', roles: ['super_admin', 'hr'] },
  { route: '#/settings', label: 'Settings', icon: 'bi-gear', roles: 'all' },
];

export function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('ems_theme', next);
  const icon = document.querySelector('#theme-toggle-btn i');
  if (icon) icon.className = next === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-stars-fill';
}

function renderShell(root) {
  const user = authState.user;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

  const navHtml = NAV_ITEMS.map((item) => {
    if (item.section) return `<div class="nav-section-title">${item.section}</div>`;
    if (item.roles !== 'all' && !item.roles.includes(user.role)) return '';
    const href = item.route === '#/my-profile' && user.emp_code ? `#/employees/${user.emp_code}` : item.route;
    return `
      <a href="${href}" class="nav-link" data-nav="${href}">
        <i class="bi ${item.icon}"></i>
        <span class="nav-label">${item.label}</span>
      </a>
    `;
  }).join('');

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" id="app-sidebar">
        <div class="sidebar-brand">
          <div class="brand-mark"><i class="bi bi-cpu-fill"></i></div>
          <div class="brand-text">
            <strong>TechNova</strong>
            <small>IT-EMS Platform</small>
          </div>
          <button type="button" class="icon-btn sidebar-close-btn" id="sidebar-close-btn" aria-label="Close navigation"><i class="bi bi-x-lg"></i></button>
        </div>
        <nav class="sidebar-nav">${navHtml}</nav>
      </aside>
      <div class="sidebar-backdrop" id="sidebar-backdrop"></div>

      <div class="main-wrap">
        <div class="demo-banner">
          <div>
            <i class="bi bi-stars"></i> <strong>Demo Mode:</strong> Signed in as <strong>${user.role_display_name}</strong> (${user.display_name || user.email})
          </div>
          <div class="flex-center">
            <label class="text-xs" for="switch-role-sel">Switch Role:</label>
            <select id="switch-role-sel">
              <option value="super_admin" ${user.role === 'super_admin' ? 'selected' : ''}>Super Admin</option>
              <option value="hr" ${user.role === 'hr' ? 'selected' : ''}>HR Manager</option>
              <option value="it_admin" ${user.role === 'it_admin' ? 'selected' : ''}>IT Admin</option>
              <option value="manager" ${user.role === 'manager' ? 'selected' : ''}>Eng. Manager</option>
              <option value="employee" ${user.role === 'employee' ? 'selected' : ''}>Employee (Riya Patel)</option>
            </select>
          </div>
        </div>

        <header class="topbar">
          <div class="flex-center gap-2">
            <button class="icon-btn" id="sidebar-toggle-btn" title="Toggle sidebar"><i class="bi bi-list"></i></button>
            <button type="button" class="search-trigger" id="open-cmd-palette">
              <i class="bi bi-search"></i>
              <span>Search employees, AST-00112, pages...</span>
              <kbd>Ctrl+K</kbd>
            </button>
          </div>

          <div class="flex-center gap-2">
            <button class="icon-btn" id="notif-btn" title="Notifications">
              <i class="bi bi-bell"></i>
              <span id="notif-badge" class="badge badge-danger" style="position:absolute;top:-5px;right:-5px;padding:1px 5px;font-size:10px" hidden>0</span>
            </button>
            <button class="icon-btn" id="theme-toggle-btn" title="Toggle Dark/Light Theme">
              <i class="bi ${isDark ? 'bi-sun-fill' : 'bi-moon-stars-fill'}"></i>
            </button>
            <div class="flex-center" style="cursor:pointer" id="user-menu-btn">
              ${avatarHtml(user)}
              <div class="text-xs user-meta-text" style="line-height:1.2">
                <div class="fw-bold">${user.display_name || user.email}</div>
                <div class="muted">${user.role_display_name}</div>
              </div>
            </div>
            <button class="icon-btn" id="logout-btn" title="Logout"><i class="bi bi-box-arrow-right"></i></button>
          </div>
        </header>

        <main class="page-content page-enter" id="page-container"></main>
      </div>
    </div>
  `;

  const sb = root.querySelector('#app-sidebar');
  const sbBackdrop = root.querySelector('#sidebar-backdrop');
  const closeMobileSidebar = () => {
    sb?.classList.remove('mobile-open');
    sbBackdrop?.classList.remove('open');
  };
  root.querySelector('#sidebar-toggle-btn').onclick = () => {
    if (window.innerWidth <= 960) {
      const opening = !sb.classList.contains('mobile-open');
      sb.classList.toggle('mobile-open', opening);
      sbBackdrop?.classList.toggle('open', opening);
    } else {
      sb.classList.toggle('collapsed');
    }
  };
  sbBackdrop?.addEventListener('click', closeMobileSidebar);
  root.querySelector('#sidebar-close-btn')?.addEventListener('click', closeMobileSidebar);
  root.querySelectorAll('.sidebar-nav .nav-link').forEach((link) => {
    link.addEventListener('click', closeMobileSidebar);
  });

  root.querySelector('#theme-toggle-btn').onclick = toggleTheme;
  root.querySelector('#logout-btn').onclick = logout;
  const roleAccounts = {
    super_admin: { label: 'Super Admin', email: 'admin@technova.com' },
    hr: { label: 'HR Manager', email: 'hr@technova.com' },
    it_admin: { label: 'IT Admin', email: 'it@technova.com' },
    manager: { label: 'Engineering Manager', email: 'manager@technova.com' },
    employee: { label: 'Employee (Riya Patel)', email: 'employee@technova.com' },
  };

  const roleSel = root.querySelector('#switch-role-sel');
  roleSel.onchange = (e) => {
    const targetRole = e.target.value;
    if (targetRole === user.role) return;
    const acct = roleAccounts[targetRole];
    if (!acct) {
      roleSel.value = user.role;
      return;
    }

    let switched = false;
    const dlg = openModal({
      title: `Switch Role to ${acct.label}`,
      maxWidth: '420px',
      bodyHtml: `
        <form id="switch-role-form" autocomplete="off">
          <p class="text-sm muted" style="margin-top:0;">Enter the password for <strong>${acct.label}</strong> to switch roles.</p>
          <div class="form-group">
            <label class="form-label">Target Account Email</label>
            <input type="email" id="sw-email" value="${acct.email}" required autocomplete="off" />
          </div>
          <div class="form-group">
            <label class="form-label">Password *</label>
            <input type="password" id="sw-password" value="" required placeholder="Enter password for ${acct.label}" autocomplete="new-password" />
          </div>
          <div class="flex justify-between gap-2 mt-3">
            <button type="button" class="btn btn-outline" id="sw-cancel-btn">Cancel</button>
            <button type="submit" class="btn btn-primary" id="sw-submit-btn"><i class="bi bi-shield-lock"></i> Verify &amp; Switch</button>
          </div>
        </form>
      `,
      onOpen: ({ bodyEl, close }) => {
        const pwInp = bodyEl.querySelector('#sw-password');
        setTimeout(() => pwInp.focus(), 50);

        bodyEl.querySelector('#sw-cancel-btn').onclick = () => {
          roleSel.value = user.role;
          close();
        };

        bodyEl.querySelector('#switch-role-form').onsubmit = async (ev) => {
          ev.preventDefault();
          const btn = bodyEl.querySelector('#sw-submit-btn');
          const emailVal = bodyEl.querySelector('#sw-email').value.trim();
          const pwVal = pwInp.value;
          if (!emailVal || !pwVal) {
            pwInp.classList.add('input-error');
            setTimeout(() => pwInp.classList.remove('input-error'), 400);
            return;
          }
          btn.disabled = true;
          btn.innerHTML = '<i class="bi bi-arrow-repeat"></i> Verifying...';
          try {
            await login(emailVal, pwVal, true);
            switched = true;
            close();
            renderShell(root);
            await navigate();
          } catch {
            btn.disabled = false;
            btn.innerHTML = '<i class="bi bi-shield-lock"></i> Verify &amp; Switch';
            pwInp.value = '';
            pwInp.classList.add('input-error');
            setTimeout(() => pwInp.classList.remove('input-error'), 400);
            pwInp.focus();
          }
        };
      },
    });
    dlg.addEventListener('close', () => {
      if (!switched) roleSel.value = user.role;
    }, { once: true });
  };

  root.querySelector('#user-menu-btn').onclick = () => {
    if (user.emp_code) window.location.hash = `#/employees/${user.emp_code}`;
  };

  // Load notifications count
  api.get('/api/notifications', { silent: true }).then((r) => {
    const items = Array.isArray(r.data) ? r.data : (r.data?.items || []);
    const unread = items.filter((n) => !n.is_read).length;
    const badge = root.querySelector('#notif-badge');
    const bell = root.querySelector('#notif-btn');
    if (badge && unread > 0) {
      badge.hidden = false;
      badge.textContent = String(unread);
      bell.classList.add('bell-wiggle');
    }
    if (bell) {
      bell.onclick = () => {
        openModal({
          title: `Notifications (${unread} unread)`,
          bodyHtml: items.map((n) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--border)">
              <div class="flex-between"><strong>${n.title}</strong>${!n.is_read ? '<span class="badge badge-primary">New</span>' : ''}</div>
              <div class="text-xs muted mt-1">${n.message}</div>
            </div>
          `).join('') || '<div class="muted">All caught up!</div>',
          footerHtml: `<button class="btn btn-primary btn-sm" id="mk-all-read">Mark All Read</button>`,
          onOpen: ({ footerEl, close }) => {
            footerEl.querySelector('#mk-all-read').onclick = async () => {
              await api.patch('/api/notifications/read-all', {});
              if (badge) badge.hidden = true;
              showToast('Notifications marked as read', 'success');
              close();
            };
          },
        });
      };
    }
  }).catch(() => {});
}

function render403(container) {
  container.innerHTML = `<div class="card" style="text-align:center;padding:48px"><h1>403</h1><p class="muted">Your role does not have permission to view this module.</p><a href="#/dashboard" class="btn btn-primary">Return to Dashboard</a></div>`;
}

function render404(container) {
  container.innerHTML = `<div class="card" style="text-align:center;padding:48px"><h1>404</h1><p class="muted">Page not found.</p><a href="#/dashboard" class="btn btn-primary">Return to Dashboard</a></div>`;
}

let activePromptReqId = null;
let confirmPollTimer = null;

export async function checkPendingConfirmations() {
  if (!authState.user) return;
  const dlg = document.getElementById('app-modal');
  if (dlg && dlg.open && activePromptReqId) return;
  try {
    const res = await api.get('/api/change-requests/pending-for-me', { silent: true });
    const list = res.data || [];
    if (!list.length) return;
    const reqItem = list[0];
    if (activePromptReqId === reqItem.id && dlg?.open) return;
    activePromptReqId = reqItem.id;

    const isDelete = reqItem.request_type === 'DELETE';
    const changeRows = Object.entries(reqItem.changes || {})
      .filter(([k]) => k !== 'payload')
      .map(([, d]) => `
        <tr>
          <td><strong>${d.label || ''}</strong></td>
          <td class="text-muted">${d.old_value ?? '-'}</td>
          <td><strong class="${isDelete ? 'text-danger' : 'text-success'}">${d.new_value ?? '-'}</strong></td>
        </tr>
      `).join('');

    openModal({
      title: isDelete
        ? `Approval Required: Delete Employee ${reqItem.emp_code}`
        : 'Confirm Changes to Your Employee Details',
      maxWidth: '540px',
      bodyHtml: `
        <div class="card mb-3" style="background:${isDelete ? 'var(--danger-soft)' : 'var(--warning-soft)'};border-left:4px solid ${isDelete ? 'var(--danger)' : 'var(--warning)'};">
          <strong>${reqItem.requested_by_name} (${reqItem.requested_by_role.toUpperCase()})</strong>
          ${isDelete
            ? `requested to <strong>delete/archive ${reqItem.target_name} (${reqItem.emp_code})</strong>. Both HR Manager and Super Admin must agree before deletion.`
            : `proposed updates to your profile details. Only if you agree will these changes be applied.`}
        </div>
        <div class="table-wrap mb-3">
          <table class="ems-table">
            <thead><tr><th>Field</th><th>Current Value</th><th>${isDelete ? 'Action' : 'Proposed New Value'}</th></tr></thead>
            <tbody>${changeRows}</tbody>
          </table>
        </div>
        <div class="form-group">
          <label class="form-label">Comment (optional)</label>
          <input id="cr-comment" type="text" placeholder="Optional note..." />
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline text-danger" id="cr-decline-btn"><i class="bi bi-x-circle"></i> Decline</button>
        <button type="button" class="btn btn-success" id="cr-agree-btn"><i class="bi bi-check-circle-fill"></i> ${isDelete ? 'Agree &amp; Delete Employee' : 'I Agree — Apply Changes'}</button>
      `,
      onOpen: ({ bodyEl, footerEl, close }) => {
        const respond = async (decision) => {
          const comment = bodyEl.querySelector('#cr-comment')?.value || '';
          const agreeBtn = footerEl.querySelector('#cr-agree-btn');
          const decBtn = footerEl.querySelector('#cr-decline-btn');
          agreeBtn.disabled = true;
          decBtn.disabled = true;
          try {
            const r = await api.post(`/api/change-requests/${reqItem.id}/respond`, { decision, comment });
            activePromptReqId = null;
            close();
            showToast(r.message, decision === 'Approved' ? 'success' : 'warning', 5000);
            await navigate();
            setTimeout(checkPendingConfirmations, 350);
          } catch {
            agreeBtn.disabled = false;
            decBtn.disabled = false;
          }
        };
        footerEl.querySelector('#cr-agree-btn').onclick = () => respond('Approved');
        footerEl.querySelector('#cr-decline-btn').onclick = () => respond('Rejected');
      },
    });
  } catch {}
}

export async function navigate() {
  const root = document.getElementById('app-root');
  const hash = window.location.hash || '#/dashboard';

  if (!authState.user) {
    if (confirmPollTimer) { clearInterval(confirmPollTimer); confirmPollTimer = null; }
    renderLoginPage(root);
    return;
  }

  if (hash === '#/login') {
    window.location.hash = '#/dashboard';
    return;
  }

  if (!root.querySelector('.app-shell')) {
    renderShell(root);
    if (!confirmPollTimer) {
      confirmPollTimer = setInterval(checkPendingConfirmations, 8000);
    }
  }

  // Close mobile sidebar if open
  root.querySelector('#app-sidebar')?.classList.remove('mobile-open');
  root.querySelector('#sidebar-backdrop')?.classList.remove('open');

  // Highlight active nav link
  const baseHash = '#/' + hash.replace(/^#\//, '').split('/')[0];
  root.querySelectorAll('.nav-link').forEach((el) => {
    el.classList.toggle('active', el.dataset.nav === hash || el.dataset.nav === baseHash);
  });

  const container = root.querySelector('#page-container');
  container.classList.remove('page-enter');
  void container.offsetWidth;
  container.classList.add('page-enter');

  try {
    if (hash === '#/dashboard' || hash === '#/') {
      await renderDashboardPage(container);
    } else if (hash === '#/employees') {
      if (authState.user.role === 'employee') {
        if (authState.user.emp_code) {
          window.location.hash = `#/employees/${authState.user.emp_code}`;
          return;
        }
        return render403(container);
      }
      await renderEmployeesPage(container);
    } else if (hash.startsWith('#/employees/')) {
      const empId = decodeURIComponent(hash.slice('#/employees/'.length));
      if (authState.user.role === 'employee' && empId.toUpperCase() !== String(authState.user.emp_code || '').toUpperCase() && empId !== String(authState.user.employee_id)) {
        return render403(container);
      }
      await renderEmployeeProfilePage(container, empId);
    } else if (hash === '#/org-chart') {
      if (authState.user.role === 'employee') return render403(container);
      await renderOrgChartPage(container);
    } else if (hash === '#/assets') {
      await renderAssetsPage(container);
    } else if (hash.startsWith('#/assets/')) {
      const assetId = decodeURIComponent(hash.slice('#/assets/'.length));
      await renderAssetDetailPage(container, assetId);
    } else if (hash === '#/licenses') {
      if (!hasRole('super_admin', 'hr', 'it_admin')) return render403(container);
      await renderLicensesPage(container);
    } else if (hash === '#/attendance') {
      await renderAttendancePage(container);
    } else if (hash === '#/leave') {
      await renderLeavePage(container);
    } else if (hash === '#/payroll') {
      if (!hasRole('super_admin', 'hr', 'employee')) return render403(container);
      await renderPayrollPage(container);
    } else if (hash === '#/onboarding') {
      if (!hasRole('super_admin', 'hr', 'it_admin', 'manager')) return render403(container);
      await renderOnboardingPage(container);
    } else if (hash === '#/performance') {
      await renderPerformancePage(container);
    } else if (hash === '#/training') {
      await renderTrainingPage(container);
    } else if (hash === '#/reports') {
      if (!hasRole('super_admin', 'hr', 'it_admin', 'manager')) return render403(container);
      await renderReportsPage(container);
    } else if (hash === '#/announcements') {
      await renderAnnouncementsPage(container);
    } else if (hash === '#/policies') {
      await renderPoliciesPage(container);
    } else if (hash === '#/audit-logs') {
      if (!hasRole('super_admin', 'hr')) return render403(container);
      await renderAuditLogsPage(container);
    } else if (hash === '#/settings') {
      await renderSettingsPage(container, toggleTheme);
    } else {
      render404(container);
    }
  } catch (err) {
    if (err?.status === 403) render403(container);
    else container.innerHTML = `<div class="card"><h3>Error Loading Page</h3><p class="muted">${err?.message || 'Unexpected error'}</p></div>`;
  }
  checkPendingConfirmations();
}
