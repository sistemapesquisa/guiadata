import { state } from '../core/state.js';
import { apiFetch, getAuthToken, setAuthSession } from '../core/api.js';
import { canBuildForms, canManageTeam, roleLabel, showToast } from '../core/ui.js';

export function updateSidebarPermissions() {
  const nameEl = document.getElementById('sidebar-user-name');
  const roleEl = document.getElementById('sidebar-user-role');
  const avatarEl = document.getElementById('topbar-user-avatar');
  if (nameEl) nameEl.textContent = state.user ? state.user.name : '—';
  if (roleEl) roleEl.textContent = state.user ? roleLabel(state.user.role) : '—';
  if (avatarEl) {
    const parts = String(state.user?.name || 'GD').trim().split(/\s+/);
    const initials = parts.length > 1 ? (parts[0][0] + parts[parts.length - 1][0]) : String(parts[0] || 'GD').slice(0, 2);
    avatarEl.textContent = initials.toUpperCase();
  }

  const countBadge = document.getElementById('nav-projects-count');
  if (countBadge) countBadge.textContent = String((state.forms || []).length);

  const navLib = document.querySelector('.nav-link[data-view="library"]');
  const navTeam = document.querySelector('.nav-link[data-view="team"]');
  const newBtn = document.getElementById('sidebar-new-btn');

  if (navLib) navLib.classList.toggle('is-hidden', !canBuildForms());
  if (navTeam) navTeam.classList.toggle('is-hidden', !canManageTeam());
  if (newBtn) newBtn.classList.toggle('is-hidden', !canBuildForms());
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
  setAuthSession(null, null);
  state.forms = [];
  state.builderForm = null;
  state.activeProjectId = null;
  state.interviewsItems = [];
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
