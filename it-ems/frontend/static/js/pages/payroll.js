import { api, fmtINR, fmtDate, statusBadge } from '../api.js';
import { authState, hasRole } from '../auth.js';
import { hydratePageMotion, celebrateBurst } from '../animations.js';
import { openModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';

export async function renderPayrollPage(container) {
  const isHr = hasRole('super_admin', 'hr');
  const [payRes, reimbRes] = await Promise.all([
    api.get('/api/payroll'),
    api.get('/api/reimbursements'),
  ]);
  const { runs = [], myPayslips = [] } = payRes.data || {};
  const reimbursements = reimbRes.data || [];

  if (!isHr) {
    container.innerHTML = `
      <div class="flex-between mb-2">
        <div><h2 style="margin:0">My Payslips &amp; Reimbursements</h2><div class="text-sm muted">Download monthly payslip PDFs or submit expense claims</div></div>
        <button class="btn btn-primary btn-sm" id="btn-new-reimb"><i class="bi bi-receipt"></i> Claim Reimbursement</button>
      </div>
      <div class="card mb-3" data-reveal="fade-up">
        <h4>Monthly Payslips</h4>
        <div class="table-wrap mt-1">
          <table class="ems-table">
            <thead><tr><th>Month</th><th>Paid Days</th><th>Gross</th><th>Deductions</th><th>Net Pay</th><th>Status</th><th>Download</th></tr></thead>
            <tbody>
              ${myPayslips.map((p) => `
                <tr>
                  <td class="fw-bold">${p.month_label}</td>
                  <td>${p.paid_days} / ${p.working_days}</td>
                  <td class="num">${fmtINR(p.gross_paise)}</td>
                  <td class="num">${fmtINR(p.total_deductions_paise)}</td>
                  <td class="num fw-bold" style="color:var(--success)">${fmtINR(p.net_paise)}</td>
                  <td>${statusBadge(p.status)}</td>
                  <td>
                    <button class="btn btn-primary btn-sm btn-ps-pdf" data-id="${p.id}" data-mk="${p.month_key}"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
                    <a href="/print/payslip/${p.id}" target="_blank" class="btn btn-outline btn-sm"><i class="bi bi-printer"></i></a>
                  </td>
                </tr>
              `).join('') || '<tr><td colspan="7" class="muted">No payslips found</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
      <div class="card" data-reveal="fade-up">
        <h4>My Reimbursements</h4>
        <table class="ems-table mt-1">
          <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>
            ${reimbursements.map((r) => `<tr><td>${fmtDate(r.claim_date)}</td><td>${r.category}</td><td>${r.description}</td><td class="num fw-bold">${fmtINR(r.amount_paise)}</td><td>${statusBadge(r.status)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
    container.querySelectorAll('.btn-ps-pdf').forEach((b) => {
      b.onclick = () => api.download(`/api/payslips/${b.dataset.id}/pdf`, `Payslip_${authState.user.emp_code}_${b.dataset.mk}.pdf`);
    });
    container.querySelector('#btn-new-reimb').onclick = () => openReimbModal(() => renderPayrollPage(container));
    hydratePageMotion(container);
    return;
  }

  const loansRes = await api.get('/api/loans');
  const loans = loansRes.data || [];
  const selectedMonth = runs[0]?.month_key || new Date().toISOString().slice(0, 7);

  container.innerHTML = `
    <div class="flex-between mb-2">
      <div>
        <h2 style="margin:0">Payroll &amp; Compensation</h2>
        <div class="text-sm muted">Run monthly payroll, calculate LOP &amp; EMIs, generate Payslip PDFs, bank CSV &amp; F&amp;F settlements</div>
      </div>
      <div class="flex gap-2">
        <button class="btn btn-outline btn-sm" id="btn-fnf"><i class="bi bi-calculator"></i> F&amp;F Calculator</button>
        <button class="btn btn-outline btn-sm" id="btn-new-reimb"><i class="bi bi-receipt"></i> New Claim</button>
      </div>
    </div>

    <div class="grid-3 mb-3">
      ${runs.slice(0, 3).map((r) => `
        <div class="card card-hover" data-tilt data-reveal="fade-up" data-stagger>
          <div class="flex-between">
            <strong>${r.month_label}</strong>
            ${statusBadge(r.status)}
          </div>
          <div class="kpi-value" style="font-size:22px">${fmtINR(r.total_net_paise)}</div>
          <div class="text-xs muted">${r.total_employees} Employees • Gross: ${fmtINR(r.total_gross_paise)}</div>
          <div class="flex gap-1 mt-2">
            <button class="btn btn-outline btn-sm btn-view-run" data-mk="${r.month_key}">Inspect</button>
            ${r.status === 'Draft' ? `<button class="btn btn-primary btn-sm btn-run-pay" data-mk="${r.month_key}"><i class="bi bi-play-fill"></i> Run Payroll</button>` : ''}
            ${r.status === 'Processed' ? `<button class="btn btn-success btn-sm btn-approve-pay" data-mk="${r.month_key}">Mark Paid &amp; Lock</button>` : ''}
            <button class="btn btn-outline btn-sm btn-bank-csv" data-mk="${r.month_key}"><i class="bi bi-filetype-csv"></i> Bank CSV</button>
          </div>
        </div>
      `).join('')}
    </div>

    <div class="card mb-3" id="payroll-detail-card" data-reveal="fade-up">
      <div class="skeleton" style="height:260px"></div>
    </div>

    <div class="grid-2">
      <div class="card" data-reveal="fade-up">
        <h4>Reimbursement Claims (${reimbursements.length})</h4>
        <div class="table-wrap mt-1">
          <table class="ems-table">
            <thead><tr><th>Employee</th><th>Category</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${reimbursements.map((r) => `
                <tr>
                  <td><strong>${r.display_name}</strong><div class="text-xs muted">${r.description}</div></td>
                  <td>${r.category}</td>
                  <td class="num fw-bold">${fmtINR(r.amount_paise)}</td>
                  <td>${statusBadge(r.status)}</td>
                  <td>
                    ${r.status === 'Pending' ? `
                      <button class="btn btn-success btn-sm btn-reimb-act" data-id="${r.id}" data-st="Approved">Approve</button>
                      <button class="btn btn-danger btn-sm btn-reimb-act" data-id="${r.id}" data-st="Rejected">Reject</button>
                    ` : '-'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card" data-reveal="fade-up">
        <h4>Active Loans &amp; Advances (${loans.length})</h4>
        <div class="table-wrap mt-1">
          <table class="ems-table">
            <thead><tr><th>Employee</th><th>Type</th><th>EMI / Mo</th><th>Remaining</th><th>Status</th></tr></thead>
            <tbody>
              ${loans.map((l) => `
                <tr>
                  <td><strong>${l.display_name}</strong> <span class="text-xs muted">(${l.emp_code})</span></td>
                  <td>${l.loan_type}</td>
                  <td class="num">${fmtINR(l.emi_paise)}</td>
                  <td class="num fw-bold">${fmtINR(l.remaining_paise)}</td>
                  <td>${statusBadge(l.status)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  async function loadMonthDetail(mk) {
    const res = await api.get(`/api/payroll/${mk}`);
    const { run, payslips } = res.data;
    const box = container.querySelector('#payroll-detail-card');
    box.innerHTML = `
      <div class="flex-between mb-2">
        <div>
          <h4 style="margin:0">${run.month_label} — Register (${payslips.length} Payslips)</h4>
          <div class="text-xs muted">${run.notes || ''}</div>
        </div>
        <div class="flex gap-2">
          <select class="form-select" id="run-month-sel" style="width:auto">
            ${runs.map((r) => `<option value="${r.month_key}" ${r.month_key === mk ? 'selected' : ''}>${r.month_label} (${r.status})</option>`).join('')}
          </select>
          ${run.status === 'Draft' ? `<button class="btn btn-primary btn-sm" id="btn-run-selected"><i class="bi bi-play-fill"></i> Run Payroll</button>` : ''}
          ${run.status === 'Processed' ? `<button class="btn btn-success btn-sm" id="btn-lock-selected"><i class="bi bi-lock"></i> Mark Paid</button>` : ''}
        </div>
      </div>
      <div class="table-wrap" style="max-height:360px">
        <table class="ems-table">
          <thead><tr><th>Emp ID</th><th>Name</th><th>Dept</th><th>Paid/LOP</th><th>Gross</th><th>Deductions</th><th>Net Pay</th><th>Payslip</th></tr></thead>
          <tbody>
            ${payslips.map((p) => `
              <tr>
                <td class="mono"><a href="#/employees/${p.emp_code}">${p.emp_code}</a></td>
                <td class="fw-semi">${p.display_name}</td>
                <td class="text-xs">${p.department_name || ''}</td>
                <td class="text-xs">${p.paid_days} / <span class="${p.lop_days > 0 ? 'badge badge-danger' : ''}">${p.lop_days}</span></td>
                <td class="num">${fmtINR(p.gross_paise)}</td>
                <td class="num">${fmtINR(p.total_deductions_paise)}</td>
                <td class="num fw-bold">${fmtINR(p.net_paise)}</td>
                <td>
                  <button class="btn btn-outline btn-sm btn-slip-pdf" data-id="${p.id}" data-code="${p.emp_code}" data-mk="${p.month_key}"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
                  <a href="/print/payslip/${p.id}" target="_blank" class="btn btn-outline btn-sm"><i class="bi bi-printer"></i></a>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    box.querySelector('#run-month-sel').onchange = (e) => loadMonthDetail(e.target.value);
    box.querySelectorAll('.btn-slip-pdf').forEach((b) => {
      b.onclick = () => api.download(`/api/payslips/${b.dataset.id}/pdf`, `Payslip_${b.dataset.code}_${b.dataset.mk}.pdf`);
    });
    const runBtn = box.querySelector('#btn-run-selected');
    if (runBtn) runBtn.onclick = () => runPayrollWithSteps(mk, runBtn);
    const lockBtn = box.querySelector('#btn-lock-selected');
    if (lockBtn) lockBtn.onclick = async () => {
      await api.post(`/api/payroll/${mk}/approve`, {});
      celebrateBurst(lockBtn);
      showToast(`Payroll ${mk} locked & marked Paid!`, 'success');
      renderPayrollPage(container);
    };
  }

  async function runPayrollWithSteps(mk, btnEl) {
    openModal({
      title: `Running Monthly Payroll — ${mk}`,
      bodyHtml: `
        <div class="text-sm mb-2" id="pr-step-text">Step 1/4: Syncing 90-day attendance &amp; LOP days...</div>
        <div class="progress-track"><div class="progress-fill" id="pr-prog" style="width:20%"></div></div>
      `,
      footerHtml: `<span class="text-xs muted">Calculating earnings, PF, PT, TDS &amp; loan EMIs...</span>`,
    });
    const prog = document.getElementById('pr-prog');
    const txt = document.getElementById('pr-step-text');
    await new Promise((r) => setTimeout(r, 350));
    if (txt) txt.textContent = 'Step 2/4: Applying approved reimbursements & active loan EMIs...';
    if (prog) prog.style.width = '55%';
    await new Promise((r) => setTimeout(r, 350));
    if (txt) txt.textContent = 'Step 3/4: Computing payslips & statutory totals...';
    if (prog) prog.style.width = '82%';

    const res = await api.post('/api/payroll/run', { month_key: mk });
    if (txt) txt.textContent = `Step 4/4: Done! ${res.data.total_employees} payslips processed.`;
    if (prog) prog.style.width = '100%';
    celebrateBurst(btnEl);
    setTimeout(() => {
      document.getElementById('app-modal')?.close();
      showToast(res.message, 'success');
      renderPayrollPage(container);
    }, 500);
  }

  container.querySelectorAll('.btn-view-run').forEach((b) => { b.onclick = () => loadMonthDetail(b.dataset.mk); });
  container.querySelectorAll('.btn-run-pay').forEach((b) => { b.onclick = () => runPayrollWithSteps(b.dataset.mk, b); });
  container.querySelectorAll('.btn-approve-pay').forEach((b) => {
    b.onclick = async () => {
      await api.post(`/api/payroll/${b.dataset.mk}/approve`, {});
      celebrateBurst(b);
      showToast('Payroll locked & Paid', 'success');
      renderPayrollPage(container);
    };
  });
  container.querySelectorAll('.btn-bank-csv').forEach((b) => {
    b.onclick = () => api.download(`/api/payroll/${b.dataset.mk}/bank-csv`, `bank_transfer_${b.dataset.mk}.csv`);
  });
  container.querySelectorAll('.btn-reimb-act').forEach((b) => {
    b.onclick = async () => {
      await api.patch(`/api/reimbursements/${b.dataset.id}`, { status: b.dataset.st });
      showToast(`Reimbursement ${b.dataset.st}`, 'success');
      renderPayrollPage(container);
    };
  });
  container.querySelector('#btn-new-reimb').onclick = () => openReimbModal(() => renderPayrollPage(container));
  container.querySelector('#btn-fnf').onclick = async () => {
    const empRes = await api.get('/api/employees?limit=100');
    const emps = empRes.data || [];
    openModal({
      title: 'Full & Final (F&F) Settlement Calculator',
      bodyHtml: `
        <div class="form-group"><label class="form-label">Employee</label><select class="form-select" id="fnf-emp">${emps.map((e) => `<option value="${e.id}">${e.emp_code} — ${e.display_name}</option>`).join('')}</select></div>
        <div class="grid-2">
          <div class="form-group"><label class="form-label">Unused Earned Leave Days</label><input type="number" class="form-control" id="fnf-lv" value="12" /></div>
          <div class="form-group"><label class="form-label">Notice Shortfall Days</label><input type="number" class="form-control" id="fnf-nt" value="0" /></div>
        </div>
        <label class="flex-center text-sm mb-2"><input type="checkbox" id="fnf-grat" /> Eligible for Gratuity (5+ yrs)</label>
        <div id="fnf-out"></div>
      `,
      footerHtml: `<button class="btn btn-primary" id="fnf-calc">Calculate F&amp;F</button>`,
      onOpen: ({ bodyEl, footerEl }) => {
        footerEl.querySelector('#fnf-calc').onclick = async () => {
          const r = await api.post('/api/payroll/fnf-calculate', {
            employee_id: Number(bodyEl.querySelector('#fnf-emp').value),
            leave_encash_days: Number(bodyEl.querySelector('#fnf-lv').value),
            notice_recovery_days: Number(bodyEl.querySelector('#fnf-nt').value),
            gratuity_eligible: bodyEl.querySelector('#fnf-grat').checked,
          });
          const d = r.data;
          bodyEl.querySelector('#fnf-out').innerHTML = `
            <div class="card" style="background:var(--surface-alt);padding:12px">
              <div>Monthly Net: <strong>${fmtINR(d.monthly_net_paise)}</strong></div>
              <div>Leave Encashment: <strong>+${fmtINR(d.leave_encash_paise)}</strong></div>
              <div>Gratuity: <strong>+${fmtINR(d.gratuity_paise)}</strong></div>
              <div>Loan Recovery: <strong>-${fmtINR(d.loan_recovery_paise)}</strong></div>
              <hr style="border:none;border-top:1px solid var(--border);margin:8px 0"/>
              <div style="font-size:16px">Net F&amp;F Payable: <strong style="color:var(--success)">${fmtINR(d.net_payable_paise ?? d.net_fnf_paise)}</strong></div>
            </div>
          `;
        };
      },
    });
  };

  await loadMonthDetail(selectedMonth);
  hydratePageMotion(container);
}

function openReimbModal(onSuccess) {
  openModal({
    title: 'Submit Expense Reimbursement',
    bodyHtml: `
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Category</label><select class="form-select" id="rb-cat"><option>Internet</option><option>Travel</option><option>Certification</option><option>Medical</option><option>Meal</option></select></div>
        <div class="form-group"><label class="form-label">Amount (INR)</label><input type="number" class="form-control" id="rb-amt" value="1499" /></div>
      </div>
      <div class="form-group"><label class="form-label">Description</label><input class="form-control" id="rb-desc" placeholder="Broadband bill / Travel details" /></div>
    `,
    footerHtml: `<button class="btn btn-primary" id="rb-save">Submit Claim</button>`,
    onOpen: ({ bodyEl, footerEl, close }) => {
      footerEl.querySelector('#rb-save').onclick = async () => {
        await api.post('/api/reimbursements', {
          category: bodyEl.querySelector('#rb-cat').value,
          amount_inr: Number(bodyEl.querySelector('#rb-amt').value),
          description: bodyEl.querySelector('#rb-desc').value.trim(),
        });
        showToast('Reimbursement claim submitted', 'success');
        close();
        onSuccess();
      };
    },
  });
}
