export function showToast(message, type = 'info', title = '') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const icons = {
    success: 'bi-check-circle-fill text-success',
    error: 'bi-x-circle-fill text-danger',
    warning: 'bi-exclamation-triangle-fill text-warning',
    info: 'bi-info-circle-fill text-primary',
  };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <i class="bi ${icons[type] || icons.info}" style="font-size:18px;margin-top:1px;"></i>
    <div style="flex:1;min-width:0;">
      ${title ? `<div class="fw-bold text-sm">${title}</div>` : ''}
      <div class="text-sm">${message}</div>
    </div>
    <div class="toast-progress"></div>
  `;
  toast.addEventListener('click', () => toast.remove());
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4200);
}
