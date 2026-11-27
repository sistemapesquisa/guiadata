import { state } from './state.js';

export function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function cleanResearcherName(raw) {
  return String(raw || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isDevUser() {
  return Boolean(state.user && (state.user.is_dev === true || state.user.role === 'DEV'));
}

export function isAdminRole() {
  const role = state.user ? state.user.role : '';
  return isDevUser() || role === 'Admin';
}

export function hasUserCapability(cap) {
  if (!state.user) return false;
  if (isDevUser()) return true;
  if (Array.isArray(state.user.capabilities)) {
    return state.user.capabilities.includes('all') || state.user.capabilities.includes(cap);
  }
  const fallback = {
    Admin: ['all'],
    Coordinator: ['view_projects', 'view_all_projects', 'build_forms', 'manage_forms', 'manage_odk', 'manage_users', 'view_reports', 'export_data', 'submit_interviews', 'audit_interviews'],
    Analyst: ['view_projects', 'view_all_projects', 'build_forms', 'manage_forms', 'view_reports', 'export_data', 'submit_interviews', 'audit_interviews'],
    Supervisor: ['view_projects', 'view_all_projects', 'view_reports', 'audit_interviews', 'submit_interviews'],
    Researcher: ['submit_interviews']
  };
  const caps = fallback[state.user.role] || [];
  return caps.includes('all') || caps.includes(cap);
}

export function canViewProjects() {
  return hasUserCapability('view_projects');
}

export function canViewAllProjects() {
  return hasUserCapability('view_all_projects');
}

export function canBuildForms() {
  return hasUserCapability('build_forms');
}

export function canManageForms() {
  return hasUserCapability('manage_forms');
}

export function canViewReports() {
  return hasUserCapability('view_reports');
}

export function canAuditAudio() {
  return hasUserCapability('audit_interviews');
}

export function canExportData() {
  return hasUserCapability('export_data');
}

export function canManageTeam() {
  return hasUserCapability('manage_users');
}

export function canManageBackups() {
  return hasUserCapability('manage_backups') || isAdminRole();
}

export function canViewAuditLogs() {
  return hasUserCapability('view_audit_logs') || isAdminRole();
}

export function roleLabel(role, explicitLabel = '') {
  if (explicitLabel) return explicitLabel;
  if (role === 'DEV') return isDevUser() ? 'Super Admin Dev' : 'Administrador';
  const map = {
    Admin: 'Administrador',
    Analyst: 'Analista',
    Coordinator: 'Coordenador',
    Supervisor: 'Supervisor',
    Researcher: 'Pesquisador de Campo'
  };
  if (map[role]) return map[role];
  if (state.roles && Array.isArray(state.roles.customRoles)) {
    const found = state.roles.customRoles.find((r) => r.id === role || r.name === role);
    if (found) return found.name;
  }
  if (state.user && state.user.role === role && state.user.role_name) {
    return state.user.role_name;
  }
  return role || 'Colaborador';
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function formatDateShort(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('pt-BR');
}

export function showToast(type, message) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const cls = type === 'success' || type === 'ok'
    ? 'is-ok'
    : (type === 'error' || type === 'err' ? 'is-err' : (type === 'warning' || type === 'warn' ? 'is-warn' : 'is-info'));

  const item = document.createElement('div');
  item.className = `toast-item ${cls}`;

  const span = document.createElement('span');
  span.textContent = String(message || '');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-icon';
  btn.setAttribute('aria-label', 'Fechar notificação');
  btn.textContent = '×';
  btn.addEventListener('click', () => item.remove());

  item.appendChild(span);
  item.appendChild(btn);
  root.appendChild(item);

  setTimeout(() => {
    if (item.parentNode) item.remove();
  }, 2600);
}

let activeModalCleanup = null;

export function closeModal() {
  const root = document.getElementById('modal-root');
  const panel = document.getElementById('modal-panel');
  const body = document.getElementById('modal-body');
  const foot = document.getElementById('modal-foot');
  if (root) root.classList.add('is-hidden');
  if (panel) panel.classList.remove('is-wide');
  if (body) body.innerHTML = '';
  if (foot) foot.innerHTML = '';
  if (typeof activeModalCleanup === 'function') {
    try { activeModalCleanup(); } catch {}
  }
  activeModalCleanup = null;
}

export function openModal({ title, bodyHtml = '', wide = false, buttons = [], onMount = null }) {
  const root = document.getElementById('modal-root');
  const panel = document.getElementById('modal-panel');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  const footEl = document.getElementById('modal-foot');
  if (!root || !titleEl || !bodyEl || !footEl) return;

  if (typeof activeModalCleanup === 'function') {
    try { activeModalCleanup(); } catch {}
    activeModalCleanup = null;
  }

  titleEl.textContent = title || '';
  if (panel) panel.classList.toggle('is-wide', Boolean(wide));
  bodyEl.innerHTML = bodyHtml;
  footEl.innerHTML = '';

  buttons.forEach((btnDef) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${btnDef.variant || ''}`.trim();
    b.textContent = btnDef.label;
    b.addEventListener('click', () => {
      if (typeof btnDef.onClick === 'function') btnDef.onClick();
      else closeModal();
    });
    footEl.appendChild(b);
  });

  root.classList.remove('is-hidden');
  if (typeof onMount === 'function') {
    const res = onMount(bodyEl, footEl);
    if (typeof res === 'function') activeModalCleanup = res;
  }
}

export function confirmDialog(title, message, confirmLabel = 'Confirmar', danger = false) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (val) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };

    openModal({
      title,
      bodyHtml: `<p class="text-secondary">${escapeHtml(message)}</p>`,
      buttons: [
        { label: 'Cancelar', variant: 'btn-ghost', onClick: () => settle(false) },
        { label: confirmLabel, variant: danger ? 'btn-accent' : 'btn-primary', onClick: () => settle(true) }
      ],
      onMount: () => () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }
    });
  });
}

export function slugifyVarId(text, fallback = 'var') {
  const base = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
  if (!base) return fallback;
  return /^[0-9]/.test(base) ? `q_${base}` : base;
}
