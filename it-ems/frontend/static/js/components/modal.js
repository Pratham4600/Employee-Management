export function openModal({ title = 'Details', bodyHtml = '', footerHtml = '', maxWidth = '680px', onOpen = null, onMount = null }) {
  const dlg = document.getElementById('app-modal');
  dlg.style.maxWidth = maxWidth;
  dlg.innerHTML = `
    <div class="modal-hdr">
      <h3 id="modal-title" style="font-size:16px;">${title}</h3>
      <button type="button" class="btn-icon" id="modal-close-btn" aria-label="Close modal"><i class="bi bi-x-lg"></i></button>
    </div>
    <div class="modal-body" id="modal-body">${bodyHtml}</div>
    ${footerHtml ? `<div class="modal-ftr" id="modal-footer">${footerHtml}</div>` : '<div class="modal-ftr" id="modal-footer" style="display:none;"></div>'}
  `;

  const bodyEl = dlg.querySelector('#modal-body');
  const footerEl = dlg.querySelector('#modal-footer');
  const closeBtn = dlg.querySelector('#modal-close-btn');
  const close = () => { if (dlg.open) dlg.close(); };
  closeBtn.onclick = close;

  if (!dlg.open) dlg.showModal();
  if (onOpen) onOpen({ dlg, bodyEl, footerEl, close });
  if (onMount) onMount(dlg);
  return dlg;
}

export function closeModal() {
  const dlg = document.getElementById('app-modal');
  if (dlg && dlg.open) dlg.close();
}

export function confirmDialog({ title = 'Confirm Action', message = 'Are you sure?', confirmText = null, confirmLabel = 'Confirm', danger = false }) {
  const label = confirmText || confirmLabel;
  return new Promise((resolve) => {
    const dlg = openModal({
      title,
      maxWidth: '440px',
      bodyHtml: `<p style="margin:0;color:var(--text-muted);">${message}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-outline" id="cfm-cancel">Cancel</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cfm-ok">${label}</button>
      `,
      onOpen: ({ footerEl, close }) => {
        footerEl.querySelector('#cfm-cancel').onclick = () => { close(); resolve(false); };
        footerEl.querySelector('#cfm-ok').onclick = () => { close(); resolve(true); };
      },
    });
    dlg.addEventListener('cancel', () => resolve(false), { once: true });
  });
}
