import { api, fmtINR, fmtDate, statusBadge, avatarHtml, skeletonCards } from '../api.js';
import { authState } from '../auth.js';
import { hydratePageMotion } from '../animations.js';
import { renderChart } from '../components/charts.js';

export async function renderDashboardPage(container) {
  container.innerHTML = `
    <div class="hero-banner">
      <div class="hero-banner-bg" data-parallax="0.25"></div>
      <div style="position:relative;z-index:1" class="flex-between">
        <div>
          <div class="text-xs" style="opacity:.85;letter-spacing:.06em;">TECHNOVA SOLUTIONS PVT. LTD. • VADODARA</div>
          <h1 style="margin:4px 0 6px;font-size:24px;">Welcome, ${authState.user.display_name || authState.user.email}</h1>
          <div class="text-sm" style="opacity:.9;">Role: <strong>${authState.user.role_display_name}</strong> • Live operational overview</div>
        </div>
        <div class="flex gap-2">
          ${authState.user.employee_id ? `<a href="#/employees/${authState.user.emp_code}" class="btn btn-sm" style="background:rgba(255,255,255,.18);color:#fff;border-color:rgba(255,255,255,.3);"><i class="bi bi-person"></i> My Profile</a>` : ''}
          ${['super_admin', 'it_admin'].includes(authState.user.role) ? `<a href="#/assets" class="btn btn-sm" style="background:#fff;color:#1e3a8a;"><i class="bi bi-laptop"></i> IT Asset Desk</a>` : ''}
        </div>
      </div>
    </div>
    <div id="dash-body">${skeletonCards(6)}</div>
  `;

  const res = await api.get('/api/dashboard/summary');
  const d = res.data;
  const k = d.kpis;
  const role = d.role;
  const body = container.querySelector('#dash-body');

  if (role === 'employee') {
    const rs = d.roleSpecific || {};
    const myBalTotal = (rs.leaveBalances || []).reduce((s, b) => s + Number(b.balance || 0), 0);
    body.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card" data-tilt data-reveal="fade-up" data-stagger>
          <div class="kpi-icon" style="background:var(--primary-soft);color:var(--primary)"><i class="bi bi-calendar2-check"></i></div>
          <div class="kpi-value" data-count="${Math.round(myBalTotal)}">0</div>
          <div class="kpi-label">Available Leave Days</div>
        </div>
        <div class="kpi-card" data-tilt data-reveal="fade-up" data-stagger>
          <div class="kpi-icon" style="background:var(--accent-soft);color:var(--accent)"><i class="bi bi-clock-history"></i></div>
          <div class="kpi-value" data-count="${rs.myAttendance?.days_logged || 0}">0</div>
          <div class="kpi-label">Days Worked This Month</div>
        </div>
        <div class="kpi-card" data-tilt data-reveal="fade-up" data-stagger>
          <div class="kpi-icon" style="background:rgba(14,165,233,.14);color:#0284c7"><i class="bi bi-laptop"></i></div>
          <div class="kpi-value" data-count="${(rs.myAssets || []).length}">0</div>
          <div class="kpi-label">Assigned IT Assets</div>
        </div>
        <div class="kpi-card" data-tilt data-reveal="fade-up" data-stagger>
          <div class="kpi-icon" style="background:rgba(16,185,129,.14);color:#059669"><i class="bi bi-cash-coin"></i></div>
          <div class="kpi-value">${rs.myLatestPayslip ? fmtINR(rs.myLatestPayslip.net_paise) : '-'}</div>
          <div class="kpi-label">Latest Net Pay (${rs.myLatestPayslip?.month_label || 'N/A'})</div>
        </div>
      </div>

      <div class="grid-2 mt-3">
        <div class="card card-hover" data-reveal="fade-up">
          <div class="card-header"><h4><i class="bi bi-laptop text-primary"></i> My Assigned IT Hardware</h4><a href="#/employees/${authState.user.emp_code}" class="text-sm">View All</a></div>
          <div class="table-wrap">
            <table class="ems-table">
              <thead><tr><th>Code</th><th>Device</th><th>Category</th><th>Serial</th></tr></thead>
              <tbody>
                ${(rs.myAssets || []).map((a) => `
                  <tr onclick="location.hash='#/assets/${a.asset_code}'" style="cursor:pointer">
                    <td class="fw-bold mono">${a.asset_code}</td>
                    <td>${a.brand} ${a.model}</td>
                    <td>${a.category_name}</td>
                    <td class="mono text-xs">${a.serial_number}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card card-hover" data-reveal="fade-up">
          <div class="card-header"><h4><i class="bi bi-megaphone text-primary"></i> Company Announcements</h4><a href="#/announcements" class="text-sm">All</a></div>
          ${(d.lists.announcements || []).map((a) => `
            <div style="padding:10px 0;border-bottom:1px solid var(--border)">
              <div class="flex-between"><strong>${a.title}</strong>${statusBadge(a.priority)}</div>
              <div class="text-xs muted mt-1">${a.content}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    hydratePageMotion(body);
    return;
  }

  // Admin / HR / IT Admin / Manager Dashboard
  const kpiCards = [
    { label: 'Total Workforce', val: k.total_employees, icon: 'bi-people-fill', color: '#4f46e5', bg: 'rgba(79,70,229,.12)' },
    { label: 'Active Employees', val: k.active_employees, icon: 'bi-person-check-fill', color: '#10b981', bg: 'rgba(16,185,129,.12)' },
    { label: 'On Leave Today', val: k.on_leave_today, icon: 'bi-calendar-x', color: '#f59e0b', bg: 'rgba(245,158,11,.14)' },
    { label: 'Pending Leave Requests', val: k.pending_leaves, icon: 'bi-hourglass-split', color: '#ec4899', bg: 'rgba(236,72,153,.12)' },
    { label: 'Assets Assigned', val: k.assets_assigned, icon: 'bi-laptop', color: '#0284c7', bg: 'rgba(14,165,233,.12)' },
    { label: 'Assets In Stock', val: k.assets_in_stock, icon: 'bi-box-seam', color: '#0d9488', bg: 'rgba(13,148,136,.12)' },
    { label: 'Warranties Expiring (60d)', val: k.warranties_expiring_60, icon: 'bi-shield-exclamation', color: '#ef4444', bg: 'rgba(239,68,68,.12)' },
    { label: 'Laptops Refresh (>3 Yrs)', val: k.laptops_refresh_due, icon: 'bi-arrow-repeat', color: '#8b5cf6', bg: 'rgba(139,92,246,.12)' },
  ];

  if (k.monthly_payroll_inr !== null) {
    kpiCards.splice(4, 0, {
      label: `Monthly Net Payroll (${k.payroll_month_label})`,
      val: k.monthly_payroll_inr,
      inr: true,
      icon: 'bi-currency-rupee',
      color: '#059669',
      bg: 'rgba(16,185,129,.14)',
    });
  }

  body.innerHTML = `
    <div class="kpi-grid">
      ${kpiCards.map((c) => `
        <div class="kpi-card" data-tilt data-reveal="fade-up" data-stagger>
          <div class="flex-between">
            <span class="kpi-label">${c.label}</span>
            <div class="kpi-icon" style="background:${c.bg};color:${c.color}"><i class="bi ${c.icon}"></i></div>
          </div>
          <div class="kpi-value" data-count="${c.val}" ${c.inr ? 'data-prefix="₹" data-inr="true"' : ''}>0</div>
        </div>
      `).join('')}
    </div>

    ${d.lists.unreturnedAssets?.length ? `
      <div class="card mt-3" style="border-left:4px solid var(--danger);background:rgba(239,68,68,.05);" data-reveal="fade-up">
        <div class="flex-between">
          <div>
            <strong style="color:var(--danger)"><i class="bi bi-exclamation-octagon-fill"></i> Unreturned Assets Alert (${d.lists.unreturnedAssets.length} Ex-Employees)</strong>
            <div class="text-sm muted">Resigned / Terminated staff still holding company laptops:</div>
          </div>
          <a href="#/assets" class="btn btn-sm btn-danger">Recover Assets</a>
        </div>
        <div class="flex gap-2 mt-2" style="flex-wrap:wrap">
          ${d.lists.unreturnedAssets.map((u) => `
            <a href="#/assets/${u.asset_code}" class="badge badge-danger badge-pulse">${u.asset_code} (${u.brand} ${u.model}) — ${u.display_name} (${u.emp_status})</a>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="grid-2 mt-3">
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><h4>Headcount by Department</h4></div>
        <div style="height:260px"><canvas id="chart-dept"></canvas></div>
      </div>
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><h4>${d.charts.payrollTrend?.length ? '6-Month Payroll Trend (INR)' : 'IT Assets by Category'}</h4></div>
        <div style="height:260px"><canvas id="chart-second"></canvas></div>
      </div>
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><h4>Asset Status &amp; Employment Mix</h4></div>
        <div class="grid-2" style="height:230px">
          <div style="position:relative;height:210px"><canvas id="chart-asset-status"></canvas></div>
          <div style="position:relative;height:210px"><canvas id="chart-gender"></canvas></div>
        </div>
      </div>
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><h4>Attendance Last 30 Days</h4></div>
        <div style="height:230px"><canvas id="chart-att30"></canvas></div>
      </div>
    </div>

    <div class="grid-3 mt-3">
      <div class="card" data-reveal="fade-up">
        <div class="card-header"><h4><i class="bi bi-cake2 text-primary"></i> Birthdays &amp; Anniversaries (30d)</h4></div>
        ${(d.lists.upcomingBirthdays || []).slice(0, 4).map((b) => `
          <div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div class="flex-center">${avatarHtml(b)}<div><div class="fw-semi">${b.display_name}</div><div class="text-xs muted">Birthday in ${b.days_away}d</div></div></div>
            <span class="badge badge-primary">${b.date_md}</span>
          </div>
        `).join('')}
        ${(d.lists.upcomingAnniversaries || []).slice(0, 3).map((a) => `
          <div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div class="flex-center">${avatarHtml(a)}<div><div class="fw-semi">${a.display_name}</div><div class="text-xs muted">${a.years} Yr Work Anniversary</div></div></div>
            <span class="badge badge-success">in ${a.days_away}d</span>
          </div>
        `).join('')}
      </div>

      <div class="card" data-reveal="fade-up">
        <div class="card-header"><h4><i class="bi bi-calendar2-week text-primary"></i> Pending Leave Approvals</h4><a href="#/leave" class="text-sm">Manage</a></div>
        ${(d.lists.pendingLeaveList || []).slice(0, 5).map((l) => `
          <div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div>
              <div class="fw-semi">${l.display_name} <span class="text-xs muted">(${l.emp_code})</span></div>
              <div class="text-xs muted">${l.leave_type} • ${fmtDate(l.from_date)} (${l.days}d)</div>
            </div>
            ${statusBadge('Pending')}
          </div>
        `).join('') || '<div class="muted text-sm">No pending leaves</div>'}
      </div>

      <div class="card" data-reveal="fade-up">
        <div class="card-header"><h4><i class="bi bi-award text-primary"></i> Expiring Certifications &amp; Notices</h4></div>
        ${(d.lists.expiringCerts || []).map((c) => `
          <div style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div class="flex-between"><span class="fw-semi">${c.display_name}</span><span class="badge badge-warning">${fmtDate(c.expiry_date)}</span></div>
            <div class="text-xs muted">${c.name}</div>
          </div>
        `).join('')}
        ${(d.lists.announcements || []).slice(0, 2).map((a) => `
          <div style="padding:8px 0;border-bottom:1px solid var(--border)">
            <div class="fw-semi text-sm"><i class="bi bi-megaphone"></i> ${a.title}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  hydratePageMotion(body);

  // Render Charts
  renderChart(body.querySelector('#chart-dept'), {
    type: 'bar',
    data: {
      labels: d.charts.headcountByDept.map((x) => x.label),
      datasets: [{ label: 'Headcount', data: d.charts.headcountByDept.map((x) => x.value), backgroundColor: '#4f46e5', borderRadius: 6 }],
    },
    options: { scales: { y: { beginAtZero: true } } },
  });

  if (d.charts.payrollTrend?.length) {
    renderChart(body.querySelector('#chart-second'), {
      type: 'line',
      data: {
        labels: d.charts.payrollTrend.map((x) => x.label),
        datasets: [
          { label: 'Gross INR', data: d.charts.payrollTrend.map((x) => x.gross_inr), borderColor: '#4f46e5', tension: 0.35, fill: false },
          { label: 'Net INR', data: d.charts.payrollTrend.map((x) => x.net_inr), borderColor: '#0d9488', backgroundColor: 'rgba(13,148,136,.12)', tension: 0.35, fill: true },
        ],
      },
      options: { scales: { y: { beginAtZero: false } } },
    });
  } else {
    renderChart(body.querySelector('#chart-second'), {
      type: 'bar',
      data: {
        labels: d.charts.assetCategoryDist.map((x) => x.label),
        datasets: [{ label: 'Assets', data: d.charts.assetCategoryDist.map((x) => x.value), backgroundColor: '#0d9488', borderRadius: 6 }],
      },
      options: { scales: { y: { beginAtZero: true } } },
    });
  }

  renderChart(body.querySelector('#chart-asset-status'), {
    type: 'doughnut',
    data: {
      labels: d.charts.assetStatusDist.map((x) => x.label),
      datasets: [{ data: d.charts.assetStatusDist.map((x) => x.value), backgroundColor: ['#10b981', '#0ea5e9', '#ef4444', '#f59e0b', '#64748b'] }],
    },
  });

  renderChart(body.querySelector('#chart-gender'), {
    type: 'pie',
    data: {
      labels: d.charts.genderRatio.map((x) => x.label),
      datasets: [{ data: d.charts.genderRatio.map((x) => x.value), backgroundColor: ['#4f46e5', '#ec4899', '#14b8a6'] }],
    },
  });

  renderChart(body.querySelector('#chart-att30'), {
    type: 'bar',
    data: {
      labels: d.charts.attendance30.map((x) => x.att_date.slice(5)),
      datasets: [
        { label: 'Present', data: d.charts.attendance30.map((x) => x.present), backgroundColor: '#10b981' },
        { label: 'WFH', data: d.charts.attendance30.map((x) => x.wfh), backgroundColor: '#0ea5e9' },
        { label: 'Leave/Half', data: d.charts.attendance30.map((x) => x.leave_half), backgroundColor: '#f59e0b' },
      ],
    },
    options: { scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } },
  });
}
