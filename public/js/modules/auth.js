import { state } from '../core/state.js';
import { apiFetch, getAuthToken, setAuthSession } from '../core/api.js';
import {
  canViewProjects,
  canBuildForms,
  canManageTeam,
  canViewAuditLogs,
  hasUserCapability,
  isDevUser,
  roleLabel,
  showToast
} from '../core/ui.js';

const DEV_RETURN_KEY = 'gd_dev_return';

export function startImpersonationSession(targetUser, targetToken) {
  const curToken = getAuthToken();
  if (curToken && state.user && !sessionStorage.getItem(DEV_RETURN_KEY)) {
    sessionStorage.setItem(DEV_RETURN_KEY, JSON.stringify({ user: state.user, token: curToken }));
  }
  setAuthSession(targetUser, targetToken);
}

export function getDevReturnSession() {
  try {
    const raw = sessionStorage.getItem(DEV_RETURN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function stopImpersonationSession() {
  const saved = getDevReturnSession();
  sessionStorage.removeItem(DEV_RETURN_KEY);
  if (saved && saved.user && saved.token) {
    setAuthSession(saved.user, saved.token);
    return true;
  }
  return false;
}

export function updateSidebarPermissions() {
  const nameEl = document.getElementById('sidebar-user-name');
  const roleEl = document.getElementById('sidebar-user-role');
  const avatarEl = document.getElementById('topbar-user-avatar');
  if (nameEl) nameEl.textContent = state.user ? state.user.name : '—';
  if (roleEl) roleEl.textContent = state.user ? roleLabel(state.user.role, state.user.role_name) : '—';
  if (avatarEl) {
    const parts = String(state.user?.name || 'GD').trim().split(/\s+/);
    const initials = parts.length > 1 ? (parts[0][0] + parts[parts.length - 1][0]) : String(parts[0] || 'GD').slice(0, 2);
    avatarEl.textContent = initials.toUpperCase();
  }

  const countBadge = document.getElementById('nav-projects-count');
  if (countBadge) countBadge.textContent = String((state.forms || []).length);

  const navProjects = document.querySelector('.nav-link[data-view="projects"]');
  const navLib = document.querySelector('.nav-link[data-view="library"]');
  const navCol = document.querySelector('.nav-link[data-view="collector"]');
  const navTeam = document.querySelector('.nav-link[data-view="team"]');
  const navAudit = document.querySelector('.nav-link[data-view="audit"]');
  const navDev = document.querySelector('.nav-link[data-view="dev"]');
  const newBtn = document.getElementById('sidebar-new-btn');
  const statusPanel = document.getElementById('sidebar-status-panel');

  if (navProjects) navProjects.classList.toggle('is-hidden', !canViewProjects());
  if (navLib) navLib.classList.toggle('is-hidden', !canBuildForms());
  if (navCol) navCol.classList.toggle('is-hidden', !hasUserCapability('submit_interviews'));
  if (navTeam) navTeam.classList.toggle('is-hidden', !canManageTeam());
  if (navAudit) navAudit.classList.toggle('is-hidden', !canViewAuditLogs());
  if (navDev) navDev.classList.toggle('is-hidden', !isDevUser());
  if (newBtn) newBtn.classList.toggle('is-hidden', !canBuildForms());
  if (statusPanel && !canViewProjects()) statusPanel.classList.add('is-hidden');

  // Sync mobile bottom navigation bar
  const mbProjects = document.querySelector('.mobile-nav-btn[data-view="projects"]');
  const mbCol = document.querySelector('.mobile-nav-btn[data-view="collector"]');
  const mbTeam = document.querySelector('.mobile-nav-btn[data-view="team"]');
  const mbAudit = document.querySelector('.mobile-nav-btn[data-view="audit"]');
  if (mbProjects) mbProjects.classList.toggle('is-hidden', !canViewProjects());
  if (mbCol) mbCol.classList.toggle('is-hidden', !hasUserCapability('submit_interviews'));
  if (mbTeam) mbTeam.classList.toggle('is-hidden', !canManageTeam());
  if (mbAudit) mbAudit.classList.toggle('is-hidden', !canViewAuditLogs());
}

export function showLoginScreen() {
  const authEl = document.getElementById('auth-screen');
  const appEl = document.getElementById('app-shell');
  if (authEl) authEl.classList.remove('is-hidden');
  if (appEl) appEl.classList.add('is-hidden');
}

export function showAppWorkspace() {
  const authEl = document.getElementById('auth-screen');
  const appEl = document.getElementById('app-shell');
  if (authEl) authEl.classList.add('is-hidden');
  if (appEl) appEl.classList.remove('is-hidden');
  updateSidebarPermissions();
}

export async function restoreSession() {
  const token = getAuthToken();
  if (!token) return false;
  try {
    const res = await apiFetch('/api/auth/me');
    if (res && res.user) {
      state.user = res.user;
      return true;
    }
  } catch {
    setAuthSession(null, null);
  }
  return false;
}

export function logout() {
  if (getAuthToken()) {
    apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  }
  sessionStorage.removeItem(DEV_RETURN_KEY);
  setAuthSession(null, null);
  state.forms = [];
  state.users = [];
  state.roles = { builtinRoles: [], customRoles: [], permissionCatalog: [] };
  state.builderForm = null;
  state.collectorForm = null;
  state.collectorFormId = null;
  state.activeProjectId = null;
  state.interviewsItems = [];
  document.getElementById('dev-impersonate-bar')?.classList.add('is-hidden');
  showLoginScreen();
}

export function bindLoginForm(onAuthenticated) {
  const form = document.getElementById('login-form');
  const errBox = document.getElementById('login-error');
  const submitBtn = document.getElementById('login-submit');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailInput = document.getElementById('login-email');
    const pwdInput = document.getElementById('login-password');
    const username = emailInput ? emailInput.value.trim() : '';
    const password = pwdInput ? pwdInput.value : '';

    if (errBox) {
      errBox.textContent = '';
      errBox.classList.add('is-hidden');
    }
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
      setAuthSession(res.user, res.token);
      if (pwdInput) pwdInput.value = '';
      showAppWorkspace();
      showToast('success', `Bem-vindo(a), ${res.user.name}.`);
      if (typeof onAuthenticated === 'function') await onAuthenticated();
    } catch (err) {
      if (errBox) {
        errBox.textContent = err.message || 'Falha na autenticação.';
        errBox.classList.remove('is-hidden');
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}
