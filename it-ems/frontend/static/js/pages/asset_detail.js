import { api, downloadFile, formatINR, formatDate, statusBadge, escapeHtml } from '../api.js';
import { hasRole } from '../auth.js';
import { openModal, closeModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { initPageEffects, celebrateSuccess } from '../animations.js';

export async function openAssetEditModal(assetCode, onSaved) {
  const res = await api(`/assets/${encodeURIComponent(assetCode)}`);
  const { asset: a, history = [], locations = [] } = res.data;
  const activeAssignment = history.find((h) => !h.returned_at);
  let cfgStr = a.config || '{}';
  try { cfgStr = JSON.stringify(JSON.parse(cfgStr), null, 2); } catch {}

  openModal({
    title: `Edit Asset Details — ${a.asset_code}`,
    maxWidth: '640px',
    bodyHtml: `<form id="ast-edit-form">
      <div class="grid grid-2" style="gap:10px;">
        <div class="form-group"><label class="form-label">Brand</label><input name="brand" value="${escapeHtml(a.brand || '')}" required /></div>
        <div class="form-group"><label class="form-label">Model</label><input name="model" value="${escapeHtml(a.model || '')}" required /></div>
        <div class="form-group"><label class="form-label">Serial Number</label><input name="serial_number" value="${escapeHtml(a.serial_number || '')}" required /></div>
        <div class="form-group"><label class="form-label">Asset Tag</label><input name="asset_tag" value="${escapeHtml(a.asset_tag || '')}" /></div>
        <div class="form-group"><label class="form-label">Condition</label><select name="condition">
          ${['New', 'Good', 'Fair', 'Damaged'].map((c) => `<option ${a.condition === c ? 'selected' : ''}>${c}</option>`).join('')}
        </select></div>
        <div class="form-group"><label class="form-label">Status</label><select name="status">
          ${['In Stock', 'Assigned', 'Under Repair', 'Lost', 'Retired'].map((s) => `<option ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select></div>
        <div class="form-group"><label class="form-label">Vendor</label><input name="vendor" value="${escapeHtml(a.vendor || '')}" /></div>
        <div class="form-group"><label class="form-label">Invoice Number</label><input name="invoice_number" value="${escapeHtml(a.invoice_number || '')}" /></div>
        <div class="form-group"><label class="form-label">Purchase Date</label><input name="purchase_date" type="date" value="${escapeHtml((a.purchase_date || '').slice(0, 10))}" /></div>
        <div class="form-group"><label class="form-label">Purchase Price (INR ₹)</label><input name="purchase_price_inr" type="number" step="0.01" value="${Math.round((a.purchase_price_paise || 0) / 100)}" /></div>
        <div class="form-group"><label class="form-label">Warranty Start</label><input name="warranty_start" type="date" value="${escapeHtml((a.warranty_start || '').slice(0, 10))}" /></div>
        <div class="form-group"><label class="form-label">Warranty End</label><input name="warranty_end" type="date" value="${escapeHtml((a.warranty_end || '').slice(0, 10))}" /></div>
      </div>
      ${locations.length ? `<div class="form-group"><label class="form-label">Office Location</label><select name="location_id">
        ${locations.map((l) => `<option value="${l.id}" ${Number(a.location_id) === Number(l.id) ? 'selected' : ''}>${escapeHtml(l.name)} (${escapeHtml(l.city || '')})</option>`).join('')}
      </select></div>` : ''}
      ${activeAssignment ? `
        <div style="margin:10px 0;padding:12px;border-radius:10px;border:1px solid var(--border);background:var(--surface-2);">
          <div style="font-weight:700;font-size:12.5px;margin-bottom:8px;"><i class="bi bi-person-badge text-primary"></i> Assigned Employee Record (${escapeHtml(a.holder_name || '')} • ${escapeHtml(a.holder_emp_code || '')})</div>
          <div class="grid grid-2" style="gap:10px;">
            <div class="form-group"><label class="form-label">Issue Condition</label><select name="issue_condition">
              ${['New', 'Good', 'Fair', 'Damaged'].map((c) => `<option ${activeAssignment.issue_condition === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select></div>
            <div class="form-group"><label class="form-label">Assignment Purpose</label><input name="assignment_purpose" value="${escapeHtml(activeAssignment.purpose || '')}" /></div>
          </div>
          <div class="form-group" style="margin-bottom:0;"><label class="form-label">Assignment Notes</label><input name="assignment_notes" value="${escapeHtml(activeAssignment.notes || '')}" /></div>
        </div>
      ` : ''}
      <div class="form-group"><label class="form-label">Hardware Specs / Config JSON</label><textarea name="config" rows="3" class="font-mono" style="font-size:12px;">${escapeHtml(cfgStr)}</textarea></div>
      <div class="form-group"><label class="form-label">Notes</label><textarea name="notes" rows="2">${escapeHtml(a.notes || '')}</textarea></div>
      <button class="btn btn-primary w-full"><i class="bi bi-check2-circle"></i> Save Asset Changes</button>
    </form>`,
    onMount(dlg) {
      dlg.querySelector('#ast-edit-form').onsubmit = async (ev) => {
        ev.preventDefault();
        const fd = Object.fromEntries(new FormData(ev.target));
        try {
          fd.config = JSON.parse(fd.config || '{}');
        } catch {
          return showToast('Config must be valid JSON', 'warning');
        }
        await api(`/assets/${encodeURIComponent(a.asset_code)}`, { method: 'PUT', body: fd });
        closeModal();
        celebrateSuccess(`Updated ${a.asset_code} details!`);
        if (onSaved) onSaved();
      };
    },
  });
}

export async function renderAssetDetailPage(container, assetCode) {
  container.innerHTML = `<div class="skeleton skeleton-card" style="height:220px;"></div>`;
  try {
    const [res, empRes] = await Promise.all([
      api(`/assets/${encodeURIComponent(assetCode)}`),
      api('/employees?limit=100'),
    ]);
    const { asset: a, history, maintenance, tickets } = res.data;
    const employees = empRes.data;
    const canWrite = hasRole('super_admin', 'it_admin');
    let cfg = {};
    try { cfg = JSON.parse(a.config || '{}'); } catch {}

    container.innerHTML = `
      <div class="flex items-center justify-between flex-wrap gap-3 mb-4" data-reveal="fade-up">
        <div>
          <div class="flex items-center gap-2">
            <h1 style="font-size:24px;" class="font-mono">${a.asset_code}</h1>
            ${statusBadge(a.status)}
            ${statusBadge(a.condition)}
          </div>
          <p class="text-muted" style="margin:4px 0 0;">${escapeHtml(a.brand)} ${escapeHtml(a.model)} • ${escapeHtml(a.category_name)} • SN: <code>${escapeHtml(a.serial_number)}</code></p>
        </div>
        <div class="flex gap-2 flex-wrap">
          ${canWrite ? `<button id="ast-edit-btn" class="btn btn-outline btn-sm"><i class="bi bi-pencil-square"></i> Edit Details</button>` : ''}
          ${canWrite && a.status === 'In Stock' ? `<button id="ast-assign-btn" class="btn btn-primary btn-sm"><i class="bi bi-person-plus"></i> Assign</button>` : ''}
          ${canWrite && a.status === 'Assigned' ? `
            <button id="ast-return-btn" class="btn btn-outline btn-sm"><i class="bi bi-box-arrow-in-left"></i> Return</button>
            <button id="ast-transfer-btn" class="btn btn-outline btn-sm"><i class="bi bi-arrow-left-right"></i> Transfer</button>
          ` : ''}
          <button id="ast-handover-pdf" class="btn btn-accent btn-sm"><i class="bi bi-file-pdf"></i> Handover PDF</button>
          <a href="/print/handover/${a.asset_code}" target="_blank" class="btn btn-outline btn-sm"><i class="bi bi-printer"></i> Print Form</a>
        </div>
      </div>

      <div class="grid grid-3 mb-4">
        <div class="card" style="grid-column:span 2;" data-reveal="fade-up">
          <div class="card-header"><span class="card-title"><i class="bi bi-cpu text-primary"></i> Hardware & Purchase Specification</span></div>
          <div class="grid grid-2 mb-3">
            <div><small class="text-subtle">Current Holder</small><div>${a.holder_name ? `<a href="#/employees/${a.holder_emp_code}"><strong>${escapeHtml(a.holder_name)} (${a.holder_emp_code})</strong></a>` : 'In Stock Pool'}</div></div>
            <div><small class="text-subtle">Purchase Date & Price</small><div><strong>${formatDate(a.purchase_date)}</strong> • ${formatINR(a.purchase_price_paise)}</div></div>
            <div><small class="text-subtle">Vendor / Invoice</small><div>${escapeHtml(a.vendor || '-')} • ${escapeHtml(a.invoice_number || '-')}</div></div>
            <div><small class="text-subtle">Warranty Period</small><div>${formatDate(a.warranty_start)} to <strong>${formatDate(a.warranty_end)}</strong></div></div>
          </div>
          <h4 class="mb-2" style="font-size:13.5px;">Exact Configuration JSON</h4>
          <div class="grid grid-3" style="gap:10px;">
            ${Object.entries(cfg).map(([k, v]) => `
              <div style="background:var(--surface-2);padding:8px 12px;border-radius:8px;border:1px solid var(--border);">
                <div class="text-subtle" style="font-size:11px;text-transform:uppercase;">${escapeHtml(k.replace(/_/g, ' '))}</div>
                <strong style="font-size:13px;">${escapeHtml(String(v))}</strong>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="card flex flex-col items-center justify-between" data-tilt data-reveal="fade-up" data-delay="80">
          <div style="text-align:center;">
            <span class="badge badge-info mb-2">Asset QR Tag</span>
            <div id="asset-qr-box" style="padding:12px;background:#fff;border-radius:12px;display:inline-block;margin:8px 0;"></div>
            <div class="font-mono" style="font-weight:700;">${escapeHtml(a.asset_tag || a.asset_code)}</div>
            <small class="text-subtle">Scan to inspect asset history</small>
          </div>
          <div class="w-full mt-3 text-subtle" style="font-size:12px;text-align:center;">
            Location: <strong>${escapeHtml(a.location_name || 'Vadodara HQ')}</strong>
          </div>
        </div>
      </div>

      <div class="grid grid-2">
        <div class="card" data-reveal="fade-up">
          <div class="card-header"><span class="card-title"><i class="bi bi-clock-history text-primary"></i> Complete Assignment History Timeline (${history.length})</span></div>
          <div class="timeline">
            ${history.map((h) => `
              <div class="timeline-item">
                <div class="flex justify-between items-center">
                  <a href="#/employees/${h.emp_code}"><strong>${escapeHtml(h.display_name)} (${h.emp_code})</strong></a>
                  ${h.returned_at ? '<span class="badge badge-neutral">Returned</span>' : '<span class="badge badge-success">Current Holder</span>'}
                </div>
                <div class="text-muted" style="font-size:12.5px;margin-top:3px;">
                  Issued: <strong>${formatDate(h.issued_at)}</strong> (${h.issue_condition})
                  ${h.returned_at ? `→ Returned: <strong>${formatDate(h.returned_at)}</strong> (${h.return_condition || 'Good'})` : ''}
                </div>
                ${h.notes ? `<div class="text-subtle" style="font-size:12px;margin-top:2px;">${escapeHtml(h.notes)}</div>` : ''}
              </div>
            `).join('') || '<p class="text-muted">Never assigned yet.</p>'}
          </div>
        </div>

        <div class="card" data-reveal="fade-up" data-delay="80">
          <div class="card-header"><span class="card-title"><i class="bi bi-wrench-adjustable text-accent"></i> Maintenance, Upgrades & Tickets</span></div>
          ${maintenance.map((m) => `
            <div style="padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;">
              <div class="flex justify-between"><strong>${m.maintenance_type}: ${escapeHtml(m.upgrade_details || m.vendor)}</strong>${statusBadge(m.status)}</div>
              <div class="text-subtle" style="font-size:12px;">Date: ${formatDate(m.sent_date)} • Cost: ${formatINR(m.cost_paise)} • ${escapeHtml(m.notes || '')}</div>
            </div>
          `).join('') || '<p class="text-muted">No maintenance or upgrade records.</p>'}
          ${tickets.map((t) => `
            <div style="padding:10px;background:var(--surface-2);border-radius:10px;margin-top:8px;">
              <strong>${t.ticket_code}: ${escapeHtml(t.issue_summary)}</strong> ${statusBadge(t.status)}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    if (window.QRCode) {
      new window.QRCode(container.querySelector('#asset-qr-box'), {
        text: `IT-EMS|${a.asset_code}|${a.brand} ${a.model}|SN:${a.serial_number}`,
        width: 128,
        height: 128,
      });
    }

    container.querySelector('#ast-handover-pdf').onclick = () => downloadFile(`/assets/${a.asset_code}/handover-pdf`, `handover_${a.asset_code}.pdf`).catch((e) => showToast(e.message, 'error'));
    container.querySelector('#ast-edit-btn')?.addEventListener('click', () => openAssetEditModal(a.asset_code, () => renderAssetDetailPage(container, assetCode)));

    container.querySelector('#ast-assign-btn')?.addEventListener('click', () => {
      openModal({
        title: `Assign ${a.asset_code} (${a.brand} ${a.model})`,
        maxWidth: '460px',
        bodyHtml: `<form id="asgn-form">
          <div class="form-group"><label class="form-label">Select Employee</label><select name="employee_id">${employees.map((e) => `<option value="${e.id}">${e.emp_code} — ${escapeHtml(e.display_name)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Issue Date & Time</label><input name="issued_at" value="${new Date().toISOString().replace('T',' ').slice(0,19)}" required /></div>
          <div class="form-group"><label class="form-label">Condition at Issue</label><select name="issue_condition"><option>New</option><option selected>Good</option><option>Fair</option></select></div>
          <div class="form-group"><label class="form-label">Accessories (comma-separated)</label><input name="acc" value="Charger, Laptop Bag" /></div>
          <div class="form-group"><label class="form-label">Purpose / Notes</label><input name="purpose" value="Workstation allocation" /></div>
          <button class="btn btn-primary w-full">Confirm Assignment</button>
        </form>`,
        onMount(dlg) {
          dlg.querySelector('#asgn-form').onsubmit = async (ev) => {
            ev.preventDefault();
            const fd = Object.fromEntries(new FormData(ev.target));
            fd.accessories_issued = fd.acc.split(',').map((s) => s.trim()).filter(Boolean);
            await api(`/assets/${a.asset_code}/assign`, { method: 'POST', body: fd });
            closeModal();
            celebrateSuccess(`Assigned ${a.asset_code}!`);
            renderAssetDetailPage(container, assetCode);
          };
        },
      });
    });

    container.querySelector('#ast-return-btn')?.addEventListener('click', () => {
      openModal({
        title: `Return ${a.asset_code} from ${escapeHtml(a.holder_name || '')}`,
        maxWidth: '460px',
        bodyHtml: `<form id="ret-form">
          <div class="form-group"><label class="form-label">Return Date & Time</label><input name="returned_at" value="${new Date().toISOString().replace('T',' ').slice(0,19)}" required /></div>
          <div class="form-group"><label class="form-label">Returned Condition</label><select name="return_condition"><option selected>Good</option><option>Fair</option><option>Damaged</option></select></div>
          <div class="form-group"><label class="form-label">Next Pool Status</label><select name="next_status"><option value="In Stock">In Stock</option><option value="Under Repair">Under Repair</option><option value="Retired">Retired</option></select></div>
          <div class="form-group"><label class="flex items-center gap-2"><input name="data_wiped" type="checkbox" checked style="width:auto;" /> Data wipe & reset confirmed</label></div>
          <div class="form-group"><label class="form-label">Notes</label><input name="notes" placeholder="Screen & keyboard inspected OK" /></div>
          <button class="btn btn-primary w-full">Confirm Return</button>
        </form>`,
        onMount(dlg) {
          dlg.querySelector('#ret-form').onsubmit = async (ev) => {
            ev.preventDefault();
            const fd = Object.fromEntries(new FormData(ev.target));
            fd.data_wiped = !!dlg.querySelector('[name="data_wiped"]').checked;
            await api(`/assets/${a.asset_code}/return`, { method: 'POST', body: fd });
            closeModal();
            celebrateSuccess(`Returned ${a.asset_code}!`);
            renderAssetDetailPage(container, assetCode);
          };
        },
      });
    });

    container.querySelector('#ast-transfer-btn')?.addEventListener('click', () => {
      openModal({
        title: `Transfer ${a.asset_code} to Another Employee`,
        maxWidth: '440px',
        bodyHtml: `<form id="trf-form">
          <div class="form-group"><label class="form-label">New Employee</label><select name="to_employee_id">${employees.map((e) => `<option value="${e.id}">${e.emp_code} — ${escapeHtml(e.display_name)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Transfer Reason</label><input name="notes" value="Team reallocation" /></div>
          <button class="btn btn-primary w-full">Transfer Ownership</button>
        </form>`,
        onMount(dlg) {
          dlg.querySelector('#trf-form').onsubmit = async (ev) => {
            ev.preventDefault();
            await api(`/assets/${a.asset_code}/transfer`, { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) });
            closeModal();
            celebrateSuccess(`Transferred ${a.asset_code}!`);
            renderAssetDetailPage(container, assetCode);
          };
        },
      });
    });

    initPageEffects(container);
  } catch (err) {
    container.innerHTML = `<div class="card text-danger">${escapeHtml(err.message)}</div>`;
  }
}
