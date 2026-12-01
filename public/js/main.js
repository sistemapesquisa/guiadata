import { state } from './core/state.js';
import {
  escapeHtml,
  closeModal,
  showToast,
  canViewProjects,
  canViewAuditLogs,
  isDevUser
} from './core/ui.js';
import {
  bindLoginForm,
  restoreSession,
  showLoginScreen,
  showAppWorkspace,
  updateSidebarPermissions,
  getDevReturnSession,
  stopImpersonationSession,
  logout
} from './modules/auth.js';
import { loadForms, renderProjectsView, openCreateProjectModal } from './modules/projects.js';
import { renderWorkspaceView } from './modules/workspace.js';
import { initBuilderForm } from './modules/builder.js';
import { loadUserLibrary, renderLibraryView } from './modules/library.js';
import { renderCollectorView, syncOfflineQueue } from './modules/collector.js';
import { renderTeamView, loadRolesCatalog } from './modules/team.js';
import { renderAuditView } from './modules/audit.js';
import { renderDevControlView } from './modules/dev.js';

const THEME_PREF_KEY = 'guiadata_theme_pref';

function applyThemePreference(pref) {
  const normalized = (pref === 'light' || pref === 'dark') ? pref : 'auto';
  const sysDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const resolved = normalized === 'auto' ? (sysDark ? 'dark' : 'light') : normalized;

  document.documentElement.setAttribute('data-theme', resolved);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', resolved === 'dark' ? '#0f1116' : '#1d4ed8');

  document.querySelectorAll('.theme-pill-btn[data-theme-pref]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themePref === normalized);
  });

  if (state.activeView === 'workspace' && state.workspaceTab === 'data' && state.dataSubTab === 'map') {
    navigate('workspace');
  }
}

function initThemeController() {
  let saved = 'auto';
  try {
    localStorage.removeItem('guiadata_theme');
    saved = localStorage.getItem(THEME_PREF_KEY) || 'auto';
  } catch {}
  applyThemePreference(saved);

  document.querySelectorAll('.theme-pill-btn[data-theme-pref]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.themePref;
      try {
        if (val === 'auto') localStorage.removeItem(THEME_PREF_KEY);
        else localStorage.setItem(THEME_PREF_KEY, val);
      } catch {}
      applyThemePreference(val);
    });
  });

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onBrowserChange = () => {
      let cur = 'auto';
      try { cur = localStorage.getItem(THEME_PREF_KEY) || 'auto'; } catch {}
      if (cur === 'auto') applyThemePreference('auto');
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onBrowserChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onBrowserChange);
  }
}

const navActions = {
  openProjects: () => navigate('projects'),
  openWorkspace: (formId, tab = 'summary', customFormObj = null) => {
    if (formId) {
      state.activeProjectId = formId;
      state.resultsFormId = formId;
      state.interviewsPage = 1;
    }
    state.workspaceTab = tab;
    if (customFormObj) initBuilderForm(customFormObj);
    navigate('workspace', customFormObj);
  },
  openBuilder: (formObj) => {
    if (formObj) {
      initBuilderForm(formObj);
      state.activeProjectId = formObj.id;
    }
    state.workspaceTab = 'form';
    navigate('workspace', formObj);
  },
  openCollector: (formId, customFormObj = null) => {
    if (formId) state.collectorFormId = formId;
    navigate('collector', customFormObj);
  }
};

function toggleMobileSidebar(open) {
  const sb = document.getElementById('sidebar');
  const bd = document.getElementById('sidebar-backdrop');
  if (sb) sb.classList.toggle('mobile-open', open);
  if (bd) bd.classList.toggle('active', open);
}

function renderTopbarContext(view) {
  const ctx = document.getElementById('topbar-context');
  if (!ctx) return;

  if (view === 'projects') {
    ctx.innerHTML = `
      <div class="topbar-search-wrap">
        <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        <input id="topbar-search-input" type="search" class="input" placeholder="Pesquisar projetos..." value="${state.projectsSearch.replace(/"/g, '&quot;')}">
      </div>
    `;
    ctx.querySelector('#topbar-search-input')?.addEventListener('input', (e) => {
      state.projectsSearch = e.target.value;
      const container = document.getElementById('page-container');
      if (container && state.activeView === 'projects') {
        renderProjectsView(container, navActions);
      }
    });
  } else if (view !== 'workspace') {
    const titles = {
      library: 'Minha Biblioteca',
      collector: 'Coletor Web',
      team: 'Equipe & Cargos',
      audit: 'Auditoria Interna',
      dev: 'Painel Super Admin'
    };
    ctx.innerHTML = `
      <div class="topbar-proj-crumb">
        <span class="topbar-proj-title">${titles[view] || 'GuiaData'}</span>
      </div>
    `;
  }
}

async function navigate(view, extraData = null) {
  if (view === 'dev' && !isDevUser()) view = canViewProjects() ? 'projects' : 'collector';
  if (view === 'audit' && !canViewAuditLogs()) view = canViewProjects() ? 'projects' : 'collector';
  if (view === 'projects' && !canViewProjects()) view = 'collector';

  state.activeView = view;
  toggleMobileSidebar(false);

  const shell = document.getElementById('app-shell');
  if (shell) {
    shell.classList.toggle('is-workspace-rail', view === 'workspace');
    shell.classList.toggle('is-workspace-view', view === 'workspace');
  }

  const statusPanel = document.getElementById('sidebar-status-panel');
  if (statusPanel) statusPanel.classList.toggle('is-hidden', view !== 'projects' || !canViewProjects());

  const activeTarget = view === 'workspace' ? 'projects' : view;
  document.querySelectorAll('#sidebar-nav .nav-link').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === activeTarget);
  });
  document.querySelectorAll('#mobile-bottom-nav .mobile-nav-btn[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === activeTarget);
  });

  renderTopbarContext(view);

  const container = document.getElementById('page-container');
  if (!container) return;

  try {
    if (view === 'projects') {
      await renderProjectsView(container, navActions);
    } else if (view === 'workspace') {
      await renderWorkspaceView(container, navActions, extraData);
    } else if (view === 'library') {
      await loadUserLibrary();
      renderLibraryView(container, navActions);
    } else if (view === 'collector') {
      renderCollectorView(container, extraData);
    } else if (view === 'team') {
      await renderTeamView(container);
    } else if (view === 'audit') {
      await renderAuditView(container);
    } else if (view === 'dev') {
      await renderDevControlView(container, async (fromImpersonate = false) => {
        await bootstrapAuthenticatedApp();
        if (!fromImpersonate && state.activeView === 'dev') await navigate('dev');
      });
    }
  } catch (err) {
    showToast('error', err.message || 'Erro ao carregar visualização.');
  }
}

function renderGlobalBanners(healthInfo = null) {
  const annBar = document.getElementById('sys-announcement-bar');
  if (annBar && healthInfo) {
    const ann = healthInfo.announcement;
    if (ann && ann.active && ann.text) {
      annBar.className = `announcement-bar is-${ann.level || 'info'}`;
      annBar.textContent = ann.text;
    } else {
      annBar.className = 'announcement-bar is-hidden';
      annBar.textContent = '';
    }
  }

  const impBar = document.getElementById('dev-impersonate-bar');
  if (impBar) {
    const devRet = getDevReturnSession();
    if (devRet && state.user) {
      impBar.classList.remove('is-hidden');
      impBar.innerHTML = `
        <span>Visualizando o sistema como <strong>${escapeHtml(state.user.name)}</strong> (@${escapeHtml(state.user.username || '')})</span>
        <button type="button" class="btn btn-sm btn-primary" id="btn-exit-impersonate">Voltar ao Painel Dev</button>
      `;
      impBar.querySelector('#btn-exit-impersonate')?.addEventListener('click', async () => {
        if (stopImpersonationSession()) {
          showAppWorkspace();
          await bootstrapAuthenticatedApp();
          await navigate('dev');
        }
      });
    } else {
      impBar.classList.add('is-hidden');
      impBar.innerHTML = '';
    }
  }
}

let wsInstance = null;
let wsReconnectTimer = null;

async function connectWebSocket() {
  if (!window.location.protocol.startsWith('http')) return;
  try {
    const h = await fetch('/api/health').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (h) renderGlobalBanners(h);
    if (!h || h.wsSupported === false) return;
  } catch {
    return;
  }

  if (wsInstance && (wsInstance.readyState === WebSocket.OPEN || wsInstance.readyState === WebSocket.CONNECTING)) return;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  try {
    wsInstance = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsInstance.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg && msg.topic === 'new_submission') {
          if (state.activeView === 'projects' || (state.activeView === 'workspace' && ['summary', 'data'].includes(state.workspaceTab))) {
            navigate(state.activeView);
          }
        }
      } catch {}
    });
    wsInstance.addEventListener('close', () => {
      wsInstance = null;
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = setTimeout(() => { if (state.user) connectWebSocket(); }, 6000);
    });
  } catch {}
}

async function bootstrapAuthenticatedApp() {
  await Promise.all([loadForms(), loadUserLibrary().catch(() => {}), loadRolesCatalog().catch(() => {})]);
  updateSidebarPermissions();
  renderGlobalBanners(null);
  await syncOfflineQueue();
  connectWebSocket();
  if (!canViewProjects()) {
    await navigate('collector');
  } else {
    await navigate('projects');
  }
}

function bindShellEvents() {
  document.querySelectorAll('#sidebar-nav .nav-link[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.view));
  });
  document.querySelectorAll('#mobile-bottom-nav .mobile-nav-btn[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.view));
  });
  document.getElementById('mobile-more-menu')?.addEventListener('click', () => {
    const sb = document.getElementById('sidebar');
    toggleMobileSidebar(!(sb && sb.classList.contains('mobile-open')));
  });

  document.querySelectorAll('.status-rail-btn[data-sb-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.projectsFilterStatus = btn.dataset.sbStatus;
      if (state.activeView !== 'projects') navigate('projects');
      else {
        const c = document.getElementById('page-container');
        if (c) renderProjectsView(c, navActions);
      }
    });
  });

  document.getElementById('sidebar-new-btn')?.addEventListener('click', () => openCreateProjectModal(navActions));
  document.getElementById('brand-home-btn')?.addEventListener('click', () => navigate('projects'));
  document.getElementById('btn-logout')?.addEventListener('click', logout);
  document.getElementById('mobile-menu-btn')?.addEventListener('click', () => toggleMobileSidebar(true));
  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => toggleMobileSidebar(false));
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('modal-root')?.addEventListener('click', (e) => {
    if (e.target && e.target.id === 'modal-root') closeModal();
  });

  window.addEventListener('guiadata:unauthorized', () => {
    logout();
    showToast('warning', 'Sessão expirada. Entre novamente.');
  });

  const updateNetPill = (online) => {
    const pill = document.getElementById('net-status-pill');
    if (!pill) return;
    pill.classList.toggle('is-offline', !online);
    pill.textContent = online ? 'Online' : 'Reconectar';
    pill.title = online
      ? 'Conexão estável ativa (clique para verificar)'
      : 'Sem internet no momento — clique para religar e sincronizar';
  };

  document.getElementById('net-status-pill')?.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/health/reconnect', { method: 'POST' });
      if (res.ok) {
        updateNetPill(true);
        if (state.user) await syncOfflineQueue();
        showToast('success', 'Conexão verificada e sincronizada.');
      } else {
        updateNetPill(false);
      }
    } catch {
      updateNetPill(false);
      showToast('warning', 'Sem internet no momento. Suas coletas continuam funcionando offline.');
    }
  });

  window.addEventListener('guiadata:netstatus', (ev) => {
    if (ev.detail && typeof ev.detail.online === 'boolean') updateNetPill(ev.detail.online);
  });

  window.addEventListener('offline', () => updateNetPill(false));

  window.addEventListener('online', () => {
    updateNetPill(true);
    if (state.user) {
      syncOfflineQueue();
      connectWebSocket();
    }
  });
}

(async function init() {
  initThemeController();
  bindShellEvents();
  bindLoginForm(bootstrapAuthenticatedApp);

  const ok = await restoreSession();
  if (ok) {
    showAppWorkspace();
    await bootstrapAuthenticatedApp();
  } else {
    showLoginScreen();
  }
})();
