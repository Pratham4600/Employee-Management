import { startTopLoader, finishTopLoader } from './animations.js';
import { showToast } from './components/toast.js';

export function getToken() {
  return localStorage.getItem('ems_token') || '';
}

export function setToken(token) {
  if (token) localStorage.setItem('ems_token', token);
  else localStorage.removeItem('ems_token');
}

function normalizeUrl(url) {
  if (url.startsWith('/api')) return url;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `/api${url.startsWith('/') ? '' : '/'}${url}`;
}

async function request(url, { method = 'GET', body = null, isForm = false, silent = false, headers: customHeaders = {} } = {}) {
  startTopLoader();
  const fullUrl = normalizeUrl(url);
  const headers = { ...customHeaders };
  const tok = getToken();
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const isFormData = isForm || (body instanceof FormData);
  if (body && !isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const res = await fetch(fullUrl, {
      method,
      headers,
      credentials: 'include',
      body: body ? (isFormData || typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
    const data = await res.json().catch(() => ({ success: false, message: `HTTP ${res.status}` }));
    if (!res.ok || data.success === false) {
      if (res.status === 401 && !fullUrl.includes('/auth/')) {
        setToken('');
        if (window.location.hash !== '#/login') window.location.hash = '#/login';
      }
      if (!silent) showToast(data.message || `Error ${res.status}`, 'error');
      const err = new Error(data.message || 'API error');
      err.status = res.status;
      err.payload = data;
      throw err;
    }
    return data;
  } finally {
    finishTopLoader();
  }
}

export function api(url, opts = {}) {
  return request(url, opts);
}

api.get = (url, opts) => request(url, { method: 'GET', ...opts });
api.post = (url, body, opts) => request(url, { method: 'POST', body, ...opts });
api.put = (url, body, opts) => request(url, { method: 'PUT', body, ...opts });
api.patch = (url, body, opts) => request(url, { method: 'PATCH', body, ...opts });
api.del = (url, opts) => request(url, { method: 'DELETE', ...opts });
api.upload = (url, formData, opts) => request(url, { method: 'POST', body: formData, isForm: true, ...opts });
api.download = async (url, filename = 'download.pdf') => downloadFile(url, filename);

export async function downloadFile(url, fallbackFilename = 'download.pdf') {
  startTopLoader();
  try {
    const headers = {};
    const tok = getToken();
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const res = await fetch(normalizeUrl(url), { headers, credentials: 'include' });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const msg = errJson.message || `Download failed (${res.status})`;
      showToast(msg, 'error');
      throw new Error(msg);
    }
    const blob = await res.blob();
    const disp = res.headers.get('content-disposition') || '';
    const match = disp.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : fallbackFilename;
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
    showToast(`Downloaded ${filename}`, 'success');
  } finally {
    finishTopLoader();
  }
}

export function fmtINR(paiseOrInr, isPaise = true) {
  const num = Number(paiseOrInr || 0) / (isPaise ? 100 : 1);
  return '₹' + num.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

export const formatINR = fmtINR;

export function fmtDate(iso) {
  if (!iso) return '-';
  const d = String(iso).slice(0, 10);
  const parts = d.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export const formatDate = fmtDate;

export function getInitials(name = '') {
  const p = String(name).trim().split(/\s+/);
  if (!p[0]) return '?';
  return (p[0][0] + (p[1]?.[0] || '')).toUpperCase();
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function statusBadge(status) {
  const s = String(status || '').toLowerCase();
  let cls = 'badge-neutral';
  let pulse = '';
  if (['active', 'assigned', 'approved', 'paid', 'completed', 'good', 'new', 'on project', 'resolved'].includes(s)) cls = 'badge-success';
  else if (['in stock', 'wfh', 'present', 'processed', 'hybrid', 'self submitted', 'enrolled'].includes(s)) cls = 'badge-info';
  else if (['pending', 'on notice', 'draft', 'in progress', 'on leave', 'on bench', 'fair'].includes(s)) cls = 'badge-warning';
  else if (['under repair', 'rejected', 'terminated', 'resigned', 'lost', 'retired', 'damaged', 'absent'].includes(s)) {
    cls = 'badge-danger';
    if (['under repair', 'on notice'].includes(s)) pulse = 'badge-pulse';
  }
  if (s === 'on notice') pulse = 'badge-pulse';
  return `<span class="badge ${cls} ${pulse}">${status || '-'}</span>`;
}

export function avatarHtml(emp, extraCls = '') {
  const name = emp?.display_name || emp?.employee_name || 'User';
  const initials = getInitials(name);
  const color = emp?.avatar_color || '#4f46e5';
  const popAttrs = emp?.emp_code
    ? `data-pop-name="${escapeHtml(name)}" data-pop-role="${escapeHtml(emp.designation_title || '')}" data-pop-dept="${escapeHtml(emp.department_name || '')}" data-pop-laptop="${escapeHtml(emp.primary_laptop || '')}"`
    : '';
  return `<div class="avatar ${extraCls}" style="background:${color}" ${popAttrs}>${initials}</div>`;
}

export function skeletonCards(count = 4) {
  return `<div class="grid grid-4">${Array.from({ length: count }).map(() => `<div class="skeleton skeleton-card"></div>`).join('')}</div>`;
}
