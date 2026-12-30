import { api, setToken, getToken } from './api.js';
import { showToast } from './components/toast.js';

export const authState = {
  user: null,
};

export function getCurrentUser() {
  return authState.user;
}

export async function restoreSession() {
  if (!getToken() && localStorage.getItem('ems_logged_in') !== '1') {
    authState.user = null;
    return null;
  }
  try {
    const res = await api.get('/api/auth/me', { silent: true });
    authState.user = res.data.user;
    return authState.user;
  } catch {
    setToken('');
    localStorage.removeItem('ems_logged_in');
    authState.user = null;
    return null;
  }
}

export async function login(email, password, remember = true) {
  const res = await api.post('/api/auth/login', { email, password, remember });
  setToken(res.data.token);
  localStorage.setItem('ems_logged_in', '1');
  authState.user = res.data.user;
  showToast(`Welcome back, ${authState.user.display_name || authState.user.email}!`, 'success');
  return authState.user;
}

export const loginWithCredentials = login;

export async function demoLogin(role) {
  const res = await api.post('/api/auth/demo-login', { role });
  setToken(res.data.token);
  localStorage.setItem('ems_logged_in', '1');
  authState.user = res.data.user;
  showToast(`Switched to ${authState.user.role_display_name} (${authState.user.display_name})`, 'success');
  return authState.user;
}

export const loginAsDemoRole = demoLogin;

export async function logout() {
  try { await api.post('/api/auth/logout', {}, { silent: true }); } catch {}
  setToken('');
  localStorage.removeItem('ems_logged_in');
  authState.user = null;
  window.location.hash = '#/login';
}

export function hasRole(...roles) {
  return authState.user && roles.includes(authState.user.role);
}
