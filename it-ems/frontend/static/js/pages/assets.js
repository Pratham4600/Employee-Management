import { api, formatINR, formatDate, statusBadge, escapeHtml } from '../api.js';
import { hasRole } from '../auth.js';
import { renderDataTable } from '../components/table.js';
import { openModal, closeModal } from '../components/modal.js';
import { showToast } from '../components/toast.js';
import { initPageEffects, celebrateSuccess, setButtonLoading } from '../animations.js';
import { openAssetEditModal } from './asset_detail.js';

export async function renderAssetsPage(container) {
  const canWrite = hasRole('super_admin', 'it_admin');
  let state = {
    tab: 'inventory',
    search: '',
    category_id: '',
    status: '',
    warranty_expiring: false,
    refresh_candidates: false,
    page: 1,
    limit: 20,
  };

  const [sumRes, catRes, empRes, kitsRes] = await Promise.all([
    api('/assets/summary'),
    api('/asset-categories'),
    api('/employees?limit=100'),
    api('/asset-kits'),
  ]);
  const summary = sumRes.data;
  const categories = catRes.data;
  const employees = empRes.data;
  const kits = kitsRes.data;

  container.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-3 mb-3" data-reveal="fade-up">
      <div>
        <h1 style="font-size:24px;">IT Asset & Equipment Management</h1>
        <p class="text-muted" style="margin:2px 0 0;">Track exact hardware configurations, assignment dates, repairs, kits & QR tags</p>
      </div>
      <div class="flex gap-2 flex-wrap">
        <button id="qr-sheet-btn" class="btn btn-outline btn-sm"><i class="bi bi-qr-code"></i> QR Label Sheet</button>
        ${canWrite ? `
          <button id="assign-kit-btn" class="btn btn-outline btn-sm"><i class="bi bi-box-seam"></i> Assign Role Kit</button>
          <button id="add-cat-btn" class="btn btn-outline btn-sm"><i class="bi bi-tags"></i> + Category</button>
          <button id="add-asset-btn" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg"></i> Add Asset</button>
        ` : ''}
      </div>
    </div>

    <div class="grid grid-4 mb-4">
      <div class="kpi-card card-hover" data-tilt data-reveal="fade-up">
        <div class="kpi-icon" style="background:var(--primary-soft);color:var(--primary);"><i class="bi bi-pc-display"></i></div>
        <div class="kpi-value" data-count="${summary.counts.total}">0</div>
        <div class="kpi-label">Total Tracked Assets</div>
      </div>
      <div class="kpi-card card-hover" data-tilt data-reveal="fade-up" data-delay="60">
        <div class="kpi-icon" style="background:var(--success-soft);color:var(--success);"><i class="bi bi-check2-circle"></i></div>
        <div class="kpi-value" data-count="${summary.counts.assigned}" data-suffix=" / ${summary.counts.in_stock} stock">0</div>
        <div class="kpi-label">Assigned / In Stock</div>
      </div>
      <div class="kpi-card card-hover" data-tilt data-reveal="fade-up" data-delay="120">
        <div class="kpi-icon" style="background:var(--warning-soft);color:var(--warning);"><i class="bi bi-shield-exclamation"></i></div>
        <div class="kpi-value" data-count="${summary.counts.warranties_expiring_60}">0</div>
        <div class="kpi-label">Warranties Expiring (60d)</div>
      </div>
      <div class="kpi-card card-hover" data-tilt data-reveal="fade-up" data-delay="180">
        <div class="kpi-icon" style="background:var(--danger-soft);color:var(--danger);"><i class="bi bi-arrow-repeat"></i></div>
        <div class="kpi-value" data-count="${summary.counts.laptops_refresh_due}">0</div>
        <div class="kpi-label">Laptops >3 Yrs (Refresh) • ₹${summary.totalRepairCostInr.toLocaleString('en-IN')} Repairs</div>
      </div>
    </div>

    ${summary.unreturnedExEmployees.length ? `
      <div class="card mb-3" style="border-left:4px solid var(--danger);background:var(--danger-soft);">
        <strong><i class="bi bi-exclamation-triangle-fill text-danger"></i> Unreturned Assets Held by Ex-Employees (${summary.unreturnedExEmployees.length}):</strong>
        <div class="mt-2 flex flex-wrap gap-2">
          ${summary.unreturnedExEmployees.map((u) => `
            <a href="#/assets/${u.asset_code}" class="badge badge-danger">${u.asset_code} (${u.brand} ${u.model}) — ${escapeHtml(u.display_name)} [${u.emp_status}]</a>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <div class="tabs-bar" id="asset-tabs">
      <button class="tab-btn active" data-tab="inventory"><i class="bi bi-laptop"></i> Asset Inventory</button>
      <button class="tab-btn" data-tab="maintenance"><i class="bi bi-tools"></i> Maintenance & Repair Tickets</button>
      <button class="tab-btn" data-tab="kits"><i class="bi bi-box-seam"></i> Standard Role Kits (${kits.length})</button>
    </div>

    <div id="asset-tab-body"></div>
  `;

  const bodyEl = container.querySelector('#asset-tab-body');

  async function renderInventory() {
    bodyEl.innerHTML = `
      <div class="card mb-3">
        <div class="grid-filter-assets">
          <div>
            <label class="form-label">Search (Code, Serial, Holder, or NL e.g. "older than 3 years", "8 GB")</label>
            <input id="ast-search" type="search" value="${escapeHtml(state.search)}" placeholder="Try: AST-00112, Riya, MacBook, older than 3 years, 8 GB..." />
          </div>
          <div>
            <label class="form-label">Category</label>
            <select id="ast-cat">
              <option value="">All Categories</option>
              ${categories.map((c) => `<option value="${c.id}" ${String(state.category_id)===String(c.id)?'selected':''}>${escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="form-label">Status</label>
            <select id="ast-status">
              <option value="">All Statuses</option>
              <option ${state.status==='Assigned'?'selected':''}>Assigned</option>
              <option ${state.status==='In Stock'?'selected':''}>In Stock</option>
              <option ${state.status==='Under Repair'?'selected':''}>Under Repair</option>
              <option ${state.status==='Lost'?'selected':''}>Lost</option>
              <option ${state.status==='Retired'?'selected':''}>Retired</option>
            </select>
          </div>
          <label class="flex items-center gap-1" style="font-size:12px;padding-bottom:8px;cursor:pointer;">
            <input id="ast-war" type="checkbox" ${state.warranty_expiring?'checked':''} style="width:auto;" /> Warranty <=60d
          </label>
          <label class="flex items-center gap-1" style="font-size:12px;padding-bottom:8px;cursor:pointer;">
            <input id="ast-ref" type="checkbox" ${state.refresh_candidates?'checked':''} style="width:auto;" /> >3 Yrs Refresh
          </label>
        </div>
      </div>
      <div id="ast-table-wrap"></div>
    `;

    const tblWrap = bodyEl.querySelector('#ast-table-wrap');
    async function loadList() {
      const qs = new URLSearchParams({
        search: state.search,
        category_id: state.category_id,
        status: state.status,
        warranty_expiring: state.warranty_expiring ? '1' : '0',
        refresh_candidates: state.refresh_candidates ? '1' : '0',
        page: String(state.page),
        limit: String(state.limit),
      });
      const res = await api(`/assets?${qs.toString()}`);
      renderDataTable(tblWrap, {
        columns: [
          { key: 'asset_code', label: 'Asset ID', render: (r) => `<a href="#/assets/${r.asset_code}" class="font-mono" style="font-weight:700;">${r.asset_code}</a>` },
          { key: 'category_name', label: 'Category', render: (r) => `<span class="badge badge-neutral"><i class="bi ${r.category_icon}"></i> ${escapeHtml(r.category_name)}</span>` },
          {
            key: 'brand',
            label: 'Hardware & Config',
            render: (r) => {
              let cfg = {};
              try { cfg = JSON.parse(r.config || '{}'); } catch {}
              const spec = [cfg.processor, cfg.ram, cfg.storage, cfg.size].filter(Boolean).slice(0, 3).join(' • ');
              return `<strong>${escapeHtml(r.brand)} ${escapeHtml(r.model)}</strong><div class="text-subtle" style="font-size:11.5px;">SN: ${escapeHtml(r.serial_number)} ${spec ? `• ${escapeHtml(spec)}` : ''}</div>`;
            },
          },
          {
            key: 'holder_name',
            label: 'Assigned To & Issued Date',
            render: (r) => r.holder_name
              ? `<a href="#/employees/${r.holder_emp_code}"><strong>${escapeHtml(r.holder_name)}</strong></a> <small class="text-subtle">(${r.holder_emp_code})</small><div class="text-subtle" style="font-size:11.5px;">Issued: ${formatDate(r.current_issued_at)}</div>`
              : '<span class="text-subtle">Available Pool</span>',
          },
          { key: 'warranty_end', label: 'Warranty', render: (r) => formatDate(r.warranty_end) },
          { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) },
          {
            key: 'actions',
            label: 'Actions',
            sortable: false,
            render: (r) => `<div class="flex gap-1">
              ${canWrite ? `<button class="btn btn-outline btn-sm ast-edit-row" data-code="${r.asset_code}" title="Edit Asset Details"><i class="bi bi-pencil"></i> Edit</button>` : ''}
              <a href="#/assets/${r.asset_code}" class="btn btn-outline btn-sm"><i class="bi bi-eye"></i> Manage</a>
            </div>`,
          },
        ],
        rows: res.data,
        page: res.meta.page,
        totalPages: res.meta.totalPages,
        total: res.meta.total,
        onPage: (p) => { state.page = p; loadList(); },
      });
      tblWrap.querySelectorAll('.ast-edit-row').forEach((btn) => {
        btn.onclick = () => openAssetEditModal(btn.dataset.code, () => loadList());
      });
      initPageEffects(tblWrap);
    }

    let tm = null;
    bodyEl.querySelector('#ast-search').addEventListener('input', (e) => {
      clearTimeout(tm);
      tm = setTimeout(() => { state.search = e.target.value.trim(); state.page = 1; loadList(); }, 220);
    });
    bodyEl.querySelector('#ast-cat').onchange = (e) => { state.category_id = e.target.value; state.page = 1; loadList(); };
    bodyEl.querySelector('#ast-status').onchange = (e) => { state.status = e.target.value; state.page = 1; loadList(); };
    bodyEl.querySelector('#ast-war').onchange = (e) => { state.warranty_expiring = e.target.checked; state.page = 1; loadList(); };
    bodyEl.querySelector('#ast-ref').onchange = (e) => { state.refresh_candidates = e.target.checked; state.page = 1; loadList(); };
    await loadList();
  }

  async function renderMaintenance() {
    const res = await api('/maintenance');
    const { tickets, records } = res.data;
    bodyEl.innerHTML = `
      <div class="flex justify-between items-center mb-3">
        <h3>Open & Resolved Repair Tickets (${tickets.length})</h3>
        ${canWrite ? `<button id="new-maint-btn" class="btn btn-primary btn-sm"><i class="bi bi-wrench"></i> Log Repair / Upgrade</button>` : ''}
      </div>
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header"><span class="card-title">Tickets</span></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Ticket</th><th>Asset</th><th>Issue</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${tickets.map((t) => `
                  <tr>
                    <td class="font-mono">${t.ticket_code}</td>
                    <td><a href="#/assets/${t.asset_code}">${t.asset_code}</a><div class="text-subtle" style="font-size:11px;">${escapeHtml(t.brand)} ${escapeHtml(t.model)}</div></td>
                    <td>${escapeHtml(t.issue_summary)}</td>
                    <td>${statusBadge(t.status)}</td>
                    <td>${canWrite && t.status !== 'Resolved' ? `<button class="btn btn-success btn-sm res-tkt-btn" data-id="${t.id}">Resolve</button>` : formatDate(t.resolved_at)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><span class="card-title">Service & Hardware Upgrade Log</span></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Asset</th><th>Type</th><th>Details / Vendor</th><th>Cost</th><th>Status</th></tr></thead>
              <tbody>
                ${records.map((m) => `
                  <tr>
                    <td><a href="#/assets/${m.asset_code}">${m.asset_code}</a></td>
                    <td><span class="badge badge-info">${m.maintenance_type}</span></td>
                    <td>${escapeHtml(m.upgrade_details || m.notes || m.vendor)}</td>
                    <td>${formatINR(m.cost_paise)}</td>
                    <td>${statusBadge(m.status)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    bodyEl.querySelectorAll('.res-tkt-btn').forEach((b) => {
      b.onclick = async () => {
        await api(`/maintenance/tickets/${b.dataset.id}`, { method: 'PATCH', body: { status: 'Resolved' } });
        showToast('Ticket resolved & asset returned to pool/owner', 'success');
        renderMaintenance();
      };
    });
    bodyEl.querySelector('#new-maint-btn')?.addEventListener('click', () => {
      openModal({
        title: 'Log Repair Ticket or Hardware Upgrade',
        maxWidth: '460px',
        bodyHtml: `<form id="maint-form">
          <div class="form-group"><label class="form-label">Asset ID (numeric ID)</label><input name="asset_id" type="number" required value="1" /></div>
          <div class="form-group"><label class="form-label">Type</label><select name="maintenance_type"><option>Repair</option><option>Upgrade</option><option>Preventive</option></select></div>
          <div class="form-group"><label class="form-label">Issue / Upgrade Summary</label><input name="issue_summary" required placeholder="e.g. RAM 16->32GB or Battery replacement" /></div>
          <div class="form-group"><label class="form-label">Vendor</label><input name="vendor" value="Dell Authorized Care" /></div>
          <div class="form-group"><label class="form-label">Estimated Cost (INR ₹)</label><input name="cost_inr" type="number" value="0" /></div>
          <button class="btn btn-primary w-full">Save Record</button>
        </form>`,
        onMount(dlg) {
          dlg.querySelector('#maint-form').onsubmit = async (ev) => {
            ev.preventDefault();
            await api('/maintenance', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) });
            closeModal();
            showToast('Maintenance record created', 'success');
            renderMaintenance();
          };
        },
      });
    });
  }

  function renderKits() {
    bodyEl.innerHTML = `
      <div class="grid grid-3">
        ${kits.map((k) => `
          <div class="card card-hover" data-tilt>
            <div class="flex justify-between items-center mb-2">
              <strong style="font-size:15px;">${escapeHtml(k.name)}</strong>
              <span class="badge badge-primary">${escapeHtml(k.target_role)}</span>
            </div>
            <p class="text-muted" style="font-size:12.5px;">${escapeHtml(k.description)}</p>
            <ul style="padding-left:18px;font-size:12.5px;margin:10px 0;">
              ${k.items.map((it) => `<li><strong>${escapeHtml(it.category_name)}:</strong> ${escapeHtml(it.recommended_spec)}</li>`).join('')}
            </ul>
            ${canWrite ? `<button class="btn btn-outline btn-sm w-full kit-go-btn" data-id="${k.id}" data-name="${escapeHtml(k.name)}"><i class="bi bi-lightning"></i> Assign Kit to Employee</button>` : ''}
          </div>
        `).join('')}
      </div>
    `;
    bodyEl.querySelectorAll('.kit-go-btn').forEach((b) => {
      b.onclick = () => openKitModal(b.dataset.id, b.dataset.name);
    });
    initPageEffects(bodyEl);
  }

  function openKitModal(kitId = null, kitName = '') {
    openModal({
      title: kitName ? `Assign ${kitName}` : 'Assign Standard Role Hardware Kit',
      maxWidth: '450px',
      bodyHtml: `<form id="kit-assign-form">
        <div class="form-group"><label class="form-label">Select Kit</label><select name="kit_id">${kits.map((k) => `<option value="${k.id}" ${String(k.id)===String(kitId)?'selected':''}>${escapeHtml(k.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Target Employee</label><select name="employee_id">${employees.map((e) => `<option value="${e.id}">${e.emp_code} — ${escapeHtml(e.display_name)}</option>`).join('')}</select></div>
        <button class="btn btn-primary w-full"><i class="bi bi-check2-all"></i> Auto-Assign Available Stock</button>
      </form>`,
      onMount(dlg) {
        dlg.querySelector('#kit-assign-form').onsubmit = async (ev) => {
          ev.preventDefault();
          const fd = Object.fromEntries(new FormData(ev.target));
          const r = await api(`/asset-kits/${fd.kit_id}/assign`, { method: 'POST', body: { employee_id: Number(fd.employee_id) } });
          closeModal();
          celebrateSuccess(r.message);
          showToast(r.message, 'success');
          renderAssetsPage(container);
        };
      },
    });
  }

  container.querySelectorAll('#asset-tabs .tab-btn').forEach((b) => {
    b.onclick = () => {
      container.querySelectorAll('#asset-tabs .tab-btn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      state.tab = b.dataset.tab;
      if (state.tab === 'inventory') renderInventory();
      else if (state.tab === 'maintenance') renderMaintenance();
      else renderKits();
    };
  });

  container.querySelector('#assign-kit-btn')?.addEventListener('click', () => openKitModal());

  container.querySelector('#add-cat-btn')?.addEventListener('click', () => {
    openModal({
      title: 'Add Dynamic Asset Category',
      maxWidth: '440px',
      bodyHtml: `<form id="cat-form">
        <div class="form-group"><label class="form-label">Category Name</label><input name="name" required placeholder="e.g. VR Headset" /></div>
        <div class="form-group"><label class="form-label">Code Prefix</label><input name="prefix" required value="VRH" /></div>
        <div class="form-group"><label class="form-label">Custom Spec Fields (comma-separated keys)</label><input name="field_keys" value="resolution,storage,controllers" /></div>
        <button class="btn btn-primary w-full">Create Category</button>
      </form>`,
      onMount(dlg) {
        dlg.querySelector('#cat-form').onsubmit = async (ev) => {
          ev.preventDefault();
          const d = Object.fromEntries(new FormData(ev.target));
          const fields = d.field_keys.split(',').map((k) => k.trim()).filter(Boolean).map((k) => ({ field_key: k, field_label: k.replace(/_/g, ' ').toUpperCase(), field_type: 'text' }));
          await api('/asset-categories', { method: 'POST', body: { name: d.name, prefix: d.prefix, fields } });
          closeModal();
          showToast('Category added!', 'success');
          renderAssetsPage(container);
        };
      },
    });
  });

  container.querySelector('#add-asset-btn')?.addEventListener('click', () => {
    openModal({
      title: 'Add New IT Asset (Dynamic Category Config)',
      maxWidth: '580px',
      bodyHtml: `<form id="add-ast-form">
        <div class="grid grid-2">
          <div class="form-group"><label class="form-label">Category *</label><select id="new-ast-cat" name="category_id">${categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">Brand *</label><input name="brand" required placeholder="Dell / Apple / Lenovo" /></div>
          <div class="form-group"><label class="form-label">Model *</label><input name="model" required placeholder="Latitude 5450" /></div>
          <div class="form-group"><label class="form-label">Serial Number *</label><input name="serial_number" required placeholder="SN-UNIQUE-123" /></div>
          <div class="form-group"><label class="form-label">Purchase Date *</label><input name="purchase_date" type="date" required value="${new Date().toISOString().slice(0,10)}" /></div>
          <div class="form-group"><label class="form-label">Purchase Price (INR ₹)</label><input name="purchase_price_inr" type="number" value="85000" /></div>
          <div class="form-group"><label class="form-label">Warranty End</label><input name="warranty_end" type="date" /></div>
          <div class="form-group"><label class="form-label">Vendor</label><input name="vendor" value="Horizon IT Vadodara" /></div>
        </div>
        <h4 class="mt-2 mb-2" style="font-size:13.5px;">Category-Specific Configuration</h4>
        <div id="dyn-cfg-fields" class="grid grid-2"></div>
        <button id="add-ast-sub" class="btn btn-primary w-full mt-3">Save Asset to Stock</button>
      </form>`,
      onMount(dlg) {
        const catSel = dlg.querySelector('#new-ast-cat');
        const cfgBox = dlg.querySelector('#dyn-cfg-fields');
        const drawFields = () => {
          const cat = categories.find((c) => String(c.id) === String(catSel.value));
          cfgBox.innerHTML = (cat?.fields || []).slice(0, 8).map((f) => `
            <div class="form-group">
              <label class="form-label">${escapeHtml(f.field_label)}</label>
              <input class="cfg-inp" data-key="${f.field_key}" placeholder="${escapeHtml(f.field_label)}" />
            </div>
          `).join('');
        };
        catSel.onchange = drawFields;
        drawFields();

        dlg.querySelector('#add-ast-form').onsubmit = async (ev) => {
          ev.preventDefault();
          const btn = dlg.querySelector('#add-ast-sub');
          const fd = Object.fromEntries(new FormData(ev.target));
          const config = {};
          dlg.querySelectorAll('.cfg-inp').forEach((inp) => { if (inp.value.trim()) config[inp.dataset.key] = inp.value.trim(); });
          fd.config = config;
          setButtonLoading(btn, true);
          try {
            await api('/assets', { method: 'POST', body: fd });
            closeModal();
            showToast('Asset added to In Stock inventory', 'success');
            renderAssetsPage(container);
          } catch (err) {
            setButtonLoading(btn, false);
            showToast(err.message, 'error');
          }
        };
      },
    });
  });

  container.querySelector('#qr-sheet-btn').onclick = async () => {
    const res = await api('/assets?limit=12');
    openModal({
      title: 'Printable QR Asset Label Sheet',
      maxWidth: '720px',
      bodyHtml: `
        <div class="flex justify-between items-center mb-3">
          <span class="text-muted">Print-ready QR labels for TechNova IT assets</span>
          <button onclick="window.print()" class="btn btn-primary btn-sm"><i class="bi bi-printer"></i> Print Sheet</button>
        </div>
        <div class="grid grid-3" id="qr-sheet-grid">
          ${res.data.map((a) => `
            <div style="border:1px dashed var(--border-strong);padding:10px;border-radius:10px;text-align:center;">
              <div class="qr-slot" data-txt="IT-EMS|${a.asset_code}|${a.serial_number}" style="display:flex;justify-content:center;"></div>
              <strong class="font-mono" style="font-size:12px;display:block;margin-top:6px;">${a.asset_code}</strong>
              <small class="text-subtle">${escapeHtml(a.brand)} ${escapeHtml(a.model)}</small>
            </div>
          `).join('')}
        </div>
      `,
      onMount(dlg) {
        if (window.QRCode) {
          dlg.querySelectorAll('.qr-slot').forEach((el) => {
            new window.QRCode(el, { text: el.dataset.txt, width: 72, height: 72 });
          });
        }
      },
    });
  };

  await renderInventory();
  initPageEffects(container);
}
