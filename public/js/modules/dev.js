import { apiFetch, apiDownload } from '../core/api.js';
import { startImpersonationSession } from './auth.js';
import { openBackupAndStorageModal } from './backups.js';
import {
  escapeHtml,
  isDevUser,
  formatDateTime,
  openModal,
  closeModal,
  confirmDialog,
  showToast
} from '../core/ui.js';

let devSubTab = 'saas'; // 'saas' | 'accounts' | 'projects' | 'maintenance' | 'security'
let devAccountFilter = 'all';
let devAccountSearch = '';

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function projStatusBadge(st) {
  if (st === 'published') return '<span class="badge badge-ok">Implantado</span>';
  if (st === 'archived') return '<span class="badge badge-muted">Arquivado</span>';
  return '<span class="badge badge-warn">Rascunho</span>';
}

export async function renderDevControlView(container, onReloadApp = null) {
  if (!isDevUser()) {
    container.innerHTML = '<div class="surface empty-box"><h3>Acesso restrito</h3></div>';
    return;
  }

  const [overview, rolesRes] = await Promise.all([
    apiFetch('/api/dev/overview'),
    apiFetch('/api/roles').catch(() => ({ builtinRoles: [], customRoles: [] }))
  ]);

  const c = overview.counts || {};
  const ctrl = overview.control || {
    locked: false,
    lockMessage: '',
    readOnly: false,
    readOnlyMessage: '',
    announcement: { active: false, level: 'info', text: '' },
    tenantName: '',
    planNote: ''
  };
  const users = Array.isArray(overview.users) ? overview.users : [];
  const projects = Array.isArray(overview.projects) ? overview.projects : [];
  const rateLocks = Array.isArray(overview.rateLocks) ? overview.rateLocks : [];
  const recentLogs = Array.isArray(overview.recentLogs) ? overview.recentLogs : [];

  const allSelectableRoles = [
    ...(rolesRes.builtinRoles || []).map((r) => ({ id: r.id, name: r.name })),
    ...(rolesRes.customRoles || []).map((r) => ({ id: r.id, name: `${r.name} (Personalizado)` }))
  ];

  const headerHtml = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Painel Dev · Central de Controle</h1>
        <p class="page-subtitle">Ambiente exclusivo e oculto para gestão SaaS, resgate de acessos, manutenção de dados e diagnóstico completo.</p>
      </div>
      <div class="page-head-actions">
        <button type="button" class="btn" id="btn-dev-refresh"><i class="fa-solid fa-rotate" aria-hidden="true"></i> Atualizar</button>
        <button type="button" class="btn btn-primary" id="btn-dev-dump"><i class="fa-solid fa-download" aria-hidden="true"></i> Dump Completo (.json)</button>
      </div>
    </div>

    <div class="pill-group dev-nav-pills">
      <button type="button" class="pill-btn ${devSubTab === 'saas' ? 'active' : ''}" data-dtab="saas"><i class="fa-solid fa-sliders" aria-hidden="true"></i> Controle SaaS &amp; Avisos</button>
      <button type="button" class="pill-btn ${devSubTab === 'accounts' ? 'active' : ''}" data-dtab="accounts"><i class="fa-solid fa-users-gear" aria-hidden="true"></i> Contas &amp; Resgate</button>
      <button type="button" class="pill-btn ${devSubTab === 'projects' ? 'active' : ''}" data-dtab="projects"><i class="fa-solid fa-folder-tree" aria-hidden="true"></i> Projetos &amp; Coletas</button>
      <button type="button" class="pill-btn ${devSubTab === 'maintenance' ? 'active' : ''}" data-dtab="maintenance"><i class="fa-solid fa-screwdriver-wrench" aria-hidden="true"></i> Banco &amp; Reparo</button>
      <button type="button" class="pill-btn ${devSubTab === 'security' ? 'active' : ''}" data-dtab="security"><i class="fa-solid fa-user-secret" aria-hidden="true"></i> Segurança &amp; Logs</button>
    </div>

    <div class="stats-row dev-kpi-strip">
      <div class="stat-tile">
        <div class="stat-label">Status SaaS</div>
        <div class="stat-value ${ctrl.locked ? 'text-err' : (ctrl.readOnly ? 'text-accent' : 'text-ok')}">${ctrl.locked ? 'Bloqueado' : (ctrl.readOnly ? 'Leitura' : 'Ativo')}</div>
        <div class="stat-sub">${escapeHtml(ctrl.tenantName || 'Instância Comercial')}</div>
      </div>
      <div class="stat-tile">
        <div class="stat-label">Projetos &amp; Coletas</div>
        <div class="stat-value">${c.submissions || 0}</div>
        <div class="stat-sub">${c.forms || 0} projetos (${c.publishedForms || 0} em campo)</div>
      </div>
      <div class="stat-tile">
        <div class="stat-label">Contas do Cliente</div>
        <div class="stat-value">${c.activeUsers || 0}</div>
        <div class="stat-sub">${c.suspendedUsers || 0} suspensas · ${c.deletedUsers || 0} removidas</div>
      </div>
      <div class="stat-tile">
        <div class="stat-label">Saúde &amp; Mídia</div>
        <div class="stat-value">${formatBytes(c.mediaBytes)}</div>
        <div class="stat-sub">${c.mediaFiles || 0} arquivos · ${(c.orphanAssignments || 0) + (c.orphanMediaChunks || 0)} órfão(s)</div>
      </div>
    </div>
  `;

  let bodyHtml = '';

  if (devSubTab === 'saas') {
    const ann = ctrl.announcement || { active: false, level: 'info', text: '' };
    bodyHtml = `
      <div class="section-stack">
        <div class="surface surface-pad stack-sm dev-saas-card ${ctrl.locked ? 'is-locked' : ''}">
          <div class="row-between">
            <div>
              <h2 class="modal-title">Bloqueio Total do Cliente (Suspensão SaaS)</h2>
              <p class="text-sm text-secondary">Impede imediatamente login, painel web e aplicativo ODK de todos os usuários do cliente. Sua conta mestre continua livre.</p>
            </div>
            <span class="badge ${ctrl.locked ? 'badge-err' : 'badge-ok'}">${ctrl.locked ? 'BLOQUEADO' : 'LIBERADO'}</span>
          </div>
          <div class="dev-lock-bar">
            <input id="dev-lock-msg" type="text" class="input" value="${escapeHtml(ctrl.lockMessage || '')}" placeholder="Mensagem exibida ao cliente durante o bloqueio...">
            <button type="button" class="btn ${ctrl.locked ? 'btn-primary' : 'btn-accent'}" id="btn-toggle-platform-lock">
              ${ctrl.locked ? 'Liberar acesso agora' : 'Bloquear acesso do cliente'}
            </button>
          </div>
        </div>

        <div class="surface surface-pad stack-sm">
          <div class="row-between">
            <div>
              <h2 class="modal-title">Modo Somente Leitura (Congelar Base)</h2>
              <p class="text-sm text-secondary">Permite que o cliente consulte gráficos, mapas e baixe planilhas, mas bloqueia qualquer alteração, exclusão ou novo envio.</p>
            </div>
            <span class="badge ${ctrl.readOnly ? 'badge-warn' : 'badge-muted'}">${ctrl.readOnly ? 'SOMENTE LEITURA ATIVO' : 'ESCRITA LIBERADA'}</span>
          </div>
          <div class="dev-lock-bar">
            <input id="dev-ro-msg" type="text" class="input" value="${escapeHtml(ctrl.readOnlyMessage || '')}" placeholder="Aviso quando alguém tentar editar em modo leitura...">
            <button type="button" class="btn ${ctrl.readOnly ? 'btn-primary' : ''}" id="btn-toggle-readonly">
              ${ctrl.readOnly ? 'Desativar somente leitura' : 'Ativar somente leitura'}
            </button>
          </div>
        </div>

        <div class="surface surface-pad stack-sm">
          <div class="row-between">
            <div>
              <h2 class="modal-title">Aviso Global no Sistema</h2>
              <p class="text-sm text-secondary">Exibe uma faixa informativa no topo da tela de todos os usuários conectados (manutenção, prazo de campo ou recado comercial).</p>
            </div>
            <span class="badge ${ann.active ? 'badge-accent' : 'badge-muted'}">${ann.active ? 'AVISO VISÍVEL' : 'DESATIVADO'}</span>
          </div>
          <div class="grid-2">
            <div class="field field-inline">
              <label class="field-label" for="dev-ann-level">Estilo da faixa</label>
              <select id="dev-ann-level" class="select">
                <option value="info" ${ann.level === 'info' ? 'selected' : ''}>Informativo (Azul)</option>
                <option value="warning" ${ann.level === 'warning' ? 'selected' : ''}>Atenção / Prazo (Amarelo)</option>
                <option value="critical" ${ann.level === 'critical' ? 'selected' : ''}>Urgente (Vermelho)</option>
              </select>
            </div>
            <div class="field field-inline">
              <label class="field-label" for="dev-tenant-name">Nome da instância / cliente</label>
              <input id="dev-tenant-name" type="text" class="input" value="${escapeHtml(ctrl.tenantName || '')}" placeholder="Ex: Instituto Pesquisa Norte">
            </div>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="dev-ann-text">Texto do aviso global</label>
            <input id="dev-ann-text" type="text" class="input" value="${escapeHtml(ann.text || '')}" placeholder="Ex: Manutenção programada hoje às 23h...">
          </div>
          <div class="row-gap-sm">
            <button type="button" class="btn btn-primary" id="btn-save-ann-on">Publicar / Atualizar Aviso</button>
            <button type="button" class="btn" id="btn-save-ann-off">Ocultar Aviso</button>
          </div>
        </div>
      </div>
    `;
  } else if (devSubTab === 'accounts') {
    const filteredUsers = users.filter((u) => {
      if (devAccountFilter !== 'all' && u.status !== devAccountFilter) return false;
      if (devAccountSearch) {
        const q = devAccountSearch.toLowerCase();
        return `${u.name} ${u.username} ${u.email} ${u.role_name}`.toLowerCase().includes(q);
      }
      return true;
    });

    const userRows = filteredUsers.map((u) => {
      const stBadge = u.status === 'active'
        ? '<span class="badge badge-ok">Ativo</span>'
        : (u.status === 'suspended' ? '<span class="badge badge-warn">Suspenso</span>' : '<span class="badge badge-err">Removido</span>');

      return `
        <tr data-dev-uid="${escapeHtml(u.id)}">
          <td>
            <div class="cell-title">${escapeHtml(u.name)}</div>
            <div class="cell-sub cell-mono">@${escapeHtml(u.username)}${u.email ? ` · ${escapeHtml(u.email)}` : ''}</div>
          </td>
          <td><span class="badge badge-muted">${escapeHtml(u.role_name)}</span></td>
          <td>${stBadge}</td>
          <td class="cell-mono">${u.interviews_count}</td>
          <td>
            <div class="row-gap-sm">
              ${u.status === 'active' ? `<button type="button" class="btn btn-sm btn-primary" data-dact="impersonate" title="Entrar na visão exata deste colaborador">Ver como usuário</button>` : ''}
              <button type="button" class="btn btn-sm" data-dact="pass">Senha</button>
              <button type="button" class="btn btn-sm" data-dact="role">Cargo</button>
              ${u.status === 'active'
                ? '<button type="button" class="btn btn-sm btn-danger-ghost" data-dact="suspend">Suspender</button>'
                : '<button type="button" class="btn btn-sm" data-dact="activate">Reativar</button>'}
              ${u.status === 'deleted' ? '<button type="button" class="btn btn-sm btn-danger-ghost" data-dact="hard-delete">Apagar vez</button>' : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');

    bodyHtml = `
      <div class="section-stack">
        ${rateLocks.length > 0 ? `
          <div class="surface surface-pad row-between">
            <div class="stack-xs">
              <strong>Tentativas Recentes de Senha Incorreta (${rateLocks.length})</strong>
              <div class="text-xs text-secondary">
                ${rateLocks.map((r) => `<span class="badge ${r.blocked ? 'badge-err' : 'badge-warn'}">${escapeHtml(r.identifier)} · IP ${escapeHtml(r.ip)} (${r.attempts}x)</span>`).join(' ')}
              </div>
            </div>
            <button type="button" class="btn btn-sm" id="btn-dev-clear-locks">Limpar bloqueios agora</button>
          </div>
        ` : ''}

        <div class="surface">
          <div class="surface-pad stack-sm">
            <div class="row-between">
              <div>
                <h2 class="modal-title">Contas da Instância (Sua conta permanece 100% oculta desta lista)</h2>
                <p class="text-xs text-muted">Crie um Admin de emergência se o cliente perder acesso, reative contas removidas, redefina senhas ou entre na visão de qualquer usuário sem deixar rastro.</p>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="btn-dev-create-admin"><i class="fa-solid fa-user-plus" aria-hidden="true"></i> Criar Admin de Emergência</button>
            </div>
            <div class="toolbar">
              <div class="pill-group">
                <button type="button" class="pill-btn ${devAccountFilter === 'all' ? 'active' : ''}" data-daf="all">Todos (${users.length})</button>
                <button type="button" class="pill-btn ${devAccountFilter === 'active' ? 'active' : ''}" data-daf="active">Ativos (${c.activeUsers || 0})</button>
                <button type="button" class="pill-btn ${devAccountFilter === 'suspended' ? 'active' : ''}" data-daf="suspended">Suspensos (${c.suspendedUsers || 0})</button>
                <button type="button" class="pill-btn ${devAccountFilter === 'deleted' ? 'active' : ''}" data-daf="deleted">Removidos (${c.deletedUsers || 0})</button>
              </div>
              <input id="dev-acc-search" type="search" class="input col-w-md" placeholder="Buscar conta..." value="${escapeHtml(devAccountSearch)}">
            </div>
          </div>

          <div class="table-scroll">
            <table class="table">
              <thead>
                <tr>
                  <th>Conta / Login</th>
                  <th>Cargo</th>
                  <th>Status</th>
                  <th>Coletas</th>
                  <th>Ações de Resgate</th>
                </tr>
              </thead>
              <tbody id="dev-users-tbody">${userRows || '<tr><td colspan="5" class="text-center text-muted">Nenhuma conta encontrada.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } else if (devSubTab === 'projects') {
    const projRows = projects.map((p) => `
      <tr data-dev-fid="${escapeHtml(p.id)}">
        <td>
          <div class="cell-title">${escapeHtml(p.title)}</div>
          <div class="cell-sub cell-mono">${escapeHtml(p.id)} · V${p.version} · ${p.questions_count} perg.</div>
        </td>
        <td>${projStatusBadge(p.status)}</td>
        <td class="cell-mono">${p.total_interviews} (${p.approved_interviews} apr · ${p.pending_interviews} pend · ${p.rejected_interviews} rej)</td>
        <td class="cell-mono">${p.audio_count} (${formatBytes(p.audio_bytes)})</td>
        <td>
          <div class="row-gap-sm">
            ${p.status !== 'published' ? '<button type="button" class="btn btn-sm btn-primary" data-dpact="pub">Implantar</button>' : '<button type="button" class="btn btn-sm" data-dpact="draft">Pausar (Rascunho)</button>'}
            ${p.pending_interviews > 0 ? '<button type="button" class="btn btn-sm" data-dpact="approve_all">Aprovar pendentes</button>' : ''}
            ${p.rejected_interviews > 0 ? '<button type="button" class="btn btn-sm" data-dpact="revert_rej">Reverter rejeitadas</button>' : ''}
            ${p.total_interviews > 0 ? '<button type="button" class="btn btn-sm btn-danger-ghost" data-dpact="purge">Zerar coletas</button>' : ''}
          </div>
        </td>
      </tr>
    `).join('');

    const userOpts = users.filter((u) => u.status !== 'deleted').map((u) =>
      `<option value="${escapeHtml(u.id)}">${escapeHtml(u.name)} (@${escapeHtml(u.username)})</option>`
    ).join('');
    const deletedUserOpts = users.filter((u) => u.status === 'deleted').map((u) =>
      `<option value="${escapeHtml(u.id)}">[Removido] ${escapeHtml(u.name)} (@${escapeHtml(u.username)})</option>`
    ).join('');
    const formOpts = ['<option value="all">Em todos os projetos</option>', ...projects.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title)}</option>`)].join('');

    bodyHtml = `
      <div class="section-stack">
        <div class="surface">
          <div class="surface-pad">
            <h2 class="modal-title">Projetos &amp; Saneamento Rápido de Coletas</h2>
            <p class="text-xs text-muted">Force publicação/pausa, aprove lotes pendentes ou limpe coletas de teste com snapshot automático prévio.</p>
          </div>
          <div class="table-scroll">
            <table class="table">
              <thead>
                <tr>
                  <th>Projeto</th>
                  <th>Status</th>
                  <th>Coletas</th>
                  <th>Áudios / Mídia</th>
                  <th>Intervenção</th>
                </tr>
              </thead>
              <tbody id="dev-proj-tbody">${projRows || '<tr><td colspan="5" class="text-center text-muted">Nenhum projeto cadastrado.</td></tr>'}</tbody>
            </table>
          </div>
        </div>

        <div class="surface surface-pad stack-sm">
          <h2 class="modal-title">Transferir Entrevistas entre Colaboradores</h2>
          <p class="text-xs text-muted">Útil quando um pesquisador foi cadastrado duplicado ou saiu da equipe e suas coletas precisam ser unificadas em outra conta.</p>
          <div class="grid-3">
            <div class="field field-inline">
              <label class="field-label" for="dev-tr-from">Pesquisador de origem</label>
              <select id="dev-tr-from" class="select">${userOpts}${deletedUserOpts}</select>
            </div>
            <div class="field field-inline">
              <label class="field-label" for="dev-tr-to">Pesquisador de destino</label>
              <select id="dev-tr-to" class="select">${userOpts}</select>
            </div>
            <div class="field field-inline">
              <label class="field-label" for="dev-tr-form">Escopo do projeto</label>
              <select id="dev-tr-form" class="select">${formOpts}</select>
            </div>
          </div>
          <div>
            <button type="button" class="btn btn-primary" id="btn-dev-transfer">Transferir entrevistas agora</button>
          </div>
        </div>
      </div>
    `;
  } else if (devSubTab === 'maintenance') {
    bodyHtml = `
      <div class="section-stack">
        <div class="surface surface-pad stack-sm">
          <h2 class="modal-title">Integridade do Banco de Dados &amp; Limpeza de Órfãos</h2>
          <p class="text-sm text-secondary">Detecta e limpa automaticamente vínculos de projetos excluídos, blocos de áudio sem entrevista associada e restos de cadastros antigos.</p>
          <div class="resumo-info-grid">
            <div>
              <div class="info-kv-label">Vínculos Órfãos</div>
              <div class="info-kv-val">${c.orphanAssignments || 0}</div>
            </div>
            <div>
              <div class="info-kv-label">Mídias Órfãs</div>
              <div class="info-kv-val">${c.orphanMediaChunks || 0}</div>
            </div>
            <div>
              <div class="info-kv-label">Snapshots Salvos</div>
              <div class="info-kv-val">${c.snapshots || 0}</div>
            </div>
            <div>
              <div class="info-kv-label">Registros de Auditoria</div>
              <div class="info-kv-val">${c.auditBlocks || 0}</div>
            </div>
          </div>
          <div class="row-gap-sm">
            <button type="button" class="btn btn-primary" id="btn-dev-repair"><i class="fa-solid fa-broom" aria-hidden="true"></i> Executar Reparo de Integridade</button>
            <button type="button" class="btn" id="btn-dev-snapshot"><i class="fa-solid fa-database" aria-hidden="true"></i> Criar Snapshot Mestre</button>
            <button type="button" class="btn" id="btn-dev-open-backups"><i class="fa-solid fa-box-archive" aria-hidden="true"></i> Abrir Backups &amp; Áudios</button>
          </div>
        </div>
      </div>
    `;
  } else if (devSubTab === 'security') {
    const logRows = recentLogs.map((l) => `
      <tr>
        <td class="cell-mono text-xs">${escapeHtml(formatDateTime(l.created_at))}</td>
        <td>
          <div class="cell-title">${escapeHtml(l.actor_name)} ${l.is_stealth ? '<span class="badge badge-accent">Oculto</span>' : ''}</div>
          <div class="cell-sub">${escapeHtml(l.actor_role)}</div>
        </td>
        <td>${escapeHtml(l.summary_pt)}</td>
        <td class="cell-mono text-xs">${escapeHtml(l.ip || '—')} · ${escapeHtml(l.device || '—')}</td>
      </tr>
    `).join('');

    bodyHtml = `
      <div class="section-stack">
        <div class="surface surface-pad stack-sm">
          <div class="row-between">
            <div>
              <h2 class="modal-title">Conta Mestre Invisível (@guilherme_dev)</h2>
              <p class="text-sm text-secondary">Não aparece na aba Equipe, não entra na contagem de cargos, é filtrada dos backups comuns e não pode ser excluída por nenhum Administrador do cliente.</p>
            </div>
            <span class="badge badge-ok">Proteção Ativa</span>
          </div>
          <div class="grid-3">
            <div class="field field-inline">
              <label class="field-label" for="dev-cur-pw">Senha atual *</label>
              <input id="dev-cur-pw" type="password" class="input" placeholder="Senha atual">
            </div>
            <div class="field field-inline">
              <label class="field-label" for="dev-new-master-pw">Nova senha mestre *</label>
              <input id="dev-new-master-pw" type="password" class="input" placeholder="Mínimo 6 caracteres">
            </div>
            <div class="field field-inline">
              <label class="field-label">&nbsp;</label>
              <button type="button" class="btn btn-primary" id="btn-dev-change-master-pw">Atualizar Minha Senha</button>
            </div>
          </div>
        </div>

        <div class="surface">
          <div class="surface-pad row-between">
            <div>
              <h2 class="modal-title">Monitor Completo de Eventos (Incluindo Ocultos &amp; Bloqueios)</h2>
              <p class="text-xs text-muted">Últimos 40 eventos registrados na instância.</p>
            </div>
            <button type="button" class="btn btn-sm" id="btn-dev-verify-sha">Verificar Cadeia SHA-256</button>
          </div>
          <div class="table-scroll">
            <table class="table">
              <thead>
                <tr>
                  <th>Data/Hora</th>
                  <th>Autor</th>
                  <th>Evento</th>
                  <th>IP / Dispositivo</th>
                </tr>
              </thead>
              <tbody>${logRows || '<tr><td colspan="4" class="text-center text-muted">Sem registros ainda.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  container.innerHTML = `${headerHtml}${bodyHtml}`;

  // Global actions
  container.querySelector('#btn-dev-refresh')?.addEventListener('click', () => renderDevControlView(container, onReloadApp));
  container.querySelector('#btn-dev-dump')?.addEventListener('click', async () => {
    try {
      await apiDownload('/api/backup/pendrive', `GuiaData_MasterDump_${new Date().toISOString().slice(0, 10)}.json`);
      showToast('success', 'Dump completo baixado.');
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelectorAll('.pill-btn[data-dtab]').forEach((b) => {
    b.addEventListener('click', () => {
      devSubTab = b.dataset.dtab;
      renderDevControlView(container, onReloadApp);
    });
  });

  // Tab: SaaS & Control
  container.querySelector('#btn-toggle-platform-lock')?.addEventListener('click', async () => {
    const nextLocked = !ctrl.locked;
    const lockMessage = container.querySelector('#dev-lock-msg')?.value.trim() || '';
    if (nextLocked) {
      const ok = await confirmDialog(
        'Bloquear plataforma para o cliente',
        'Todos os usuários do cliente (incluindo Administradores e ODK Collect) ficarão impedidos de acessar até você liberar novamente. Sua conta @guilherme_dev continua funcionando normalmente.',
        'Bloquear agora',
        true
      );
      if (!ok) return;
    }
    try {
      await apiFetch('/api/dev/control', { method: 'POST', body: JSON.stringify({ locked: nextLocked, lockMessage }) });
      showToast('success', nextLocked ? 'Plataforma bloqueada para o cliente.' : 'Acesso liberado para o cliente.');
      renderDevControlView(container, onReloadApp);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-toggle-readonly')?.addEventListener('click', async () => {
    const nextRo = !ctrl.readOnly;
    const readOnlyMessage = container.querySelector('#dev-ro-msg')?.value.trim() || '';
    try {
      await apiFetch('/api/dev/control', { method: 'POST', body: JSON.stringify({ readOnly: nextRo, readOnlyMessage }) });
      showToast('success', nextRo ? 'Modo somente leitura ativado.' : 'Modo normal reativado.');
      renderDevControlView(container, onReloadApp);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  const saveAnnouncement = async (active) => {
    const level = container.querySelector('#dev-ann-level')?.value || 'info';
    const text = container.querySelector('#dev-ann-text')?.value.trim() || '';
    const tenantName = container.querySelector('#dev-tenant-name')?.value.trim() || '';
    if (active && !text) {
      showToast('warning', 'Digite o texto do aviso antes de publicar.');
      return;
    }
    try {
      await apiFetch('/api/dev/control', {
        method: 'POST',
        body: JSON.stringify({ tenantName, announcement: { active, level, text } })
      });
      showToast('success', active ? 'Aviso global publicado.' : 'Aviso global ocultado.');
      if (typeof onReloadApp === 'function') await onReloadApp();
      renderDevControlView(container, onReloadApp);
    } catch (err) {
      showToast('error', err.message);
    }
  };
  container.querySelector('#btn-save-ann-on')?.addEventListener('click', () => saveAnnouncement(true));
  container.querySelector('#btn-save-ann-off')?.addEventListener('click', () => saveAnnouncement(false));

  // Tab: Accounts
  container.querySelectorAll('.pill-btn[data-daf]').forEach((b) => {
    b.addEventListener('click', () => {
      devAccountFilter = b.dataset.daf;
      renderDevControlView(container, onReloadApp);
    });
  });

  let accTimer = null;
  container.querySelector('#dev-acc-search')?.addEventListener('input', (e) => {
    devAccountSearch = e.target.value;
    clearTimeout(accTimer);
    accTimer = setTimeout(() => renderDevControlView(container, onReloadApp), 220);
  });

  container.querySelector('#btn-dev-clear-locks')?.addEventListener('click', async () => {
    try {
      const r = await apiFetch('/api/dev/clear-rate-limits', { method: 'POST' });
      showToast('success', r.message || 'Bloqueios limpos.');
      renderDevControlView(container, onReloadApp);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-dev-create-admin')?.addEventListener('click', () => {
    openModal({
      title: 'Criar Administrador de Emergência',
      bodyHtml: `
        <div class="stack-sm">
          <div class="field field-inline">
            <label class="field-label" for="dev-adm-name">Nome completo *</label>
            <input id="dev-adm-name" type="text" class="input" value="Administrador Resgate">
          </div>
          <div class="field field-inline">
            <label class="field-label" for="dev-adm-user">Usuário de acesso *</label>
            <input id="dev-adm-user" type="text" class="input input-mono" placeholder="ex: admin.resgate">
          </div>
          <div class="field field-inline">
            <label class="field-label" for="dev-adm-pass">Senha *</label>
            <input id="dev-adm-pass" type="text" class="input input-mono" placeholder="Mínimo 4 caracteres">
          </div>
        </div>
      `,
      buttons: [
        { label: 'Cancelar', variant: 'btn-ghost' },
        {
          label: 'Criar Administrador',
          variant: 'btn-primary',
          onClick: async () => {
            const name = document.getElementById('dev-adm-name')?.value.trim();
            const username = document.getElementById('dev-adm-user')?.value.trim();
            const password = document.getElementById('dev-adm-pass')?.value.trim();
            try {
              const r = await apiFetch('/api/dev/create-admin', { method: 'POST', body: JSON.stringify({ name, username, password }) });
              showToast('success', r.message || 'Administrador criado.');
              closeModal();
              renderDevControlView(container, onReloadApp);
            } catch (err) {
              showToast('error', err.message);
            }
          }
        }
      ]
    });
  });

  container.querySelector('#dev-users-tbody')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-dact]');
    if (!btn) return;
    const tr = btn.closest('tr[data-dev-uid]');
    const uid = tr?.dataset.devUid;
    const u = users.find((x) => x.id === uid);
    if (!u) return;

    const act = btn.dataset.dact;
    if (act === 'impersonate') {
      try {
        const res = await apiFetch(`/api/dev/impersonate/${encodeURIComponent(u.id)}`, { method: 'POST' });
        startImpersonationSession(res.user, res.token);
        showToast('info', `Visualizando como ${u.name}.`);
        if (typeof onReloadApp === 'function') await onReloadApp(true);
      } catch (err) {
        showToast('error', err.message);
      }
    } else if (act === 'suspend' || act === 'activate') {
      const targetSt = act === 'suspend' ? 'suspended' : 'active';
      try {
        await apiFetch(`/api/dev/users/${encodeURIComponent(u.id)}/status`, { method: 'POST', body: JSON.stringify({ status: targetSt }) });
        showToast('success', targetSt === 'suspended' ? `Conta de ${u.name} suspensa.` : `Conta de ${u.name} reativada.`);
        renderDevControlView(container, onReloadApp);
      } catch (err) {
        showToast('error', err.message);
      }
    } else if (act === 'hard-delete') {
      const ok = await confirmDialog('Apagar registro definitivamente', `Remover "${u.name}" por completo do banco de usuários?`, 'Apagar definitivo', true);
      if (!ok) return;
      try {
        const r = await apiFetch(`/api/dev/users/${encodeURIComponent(u.id)}/hard-delete`, { method: 'DELETE' });
        showToast('success', r.message || 'Removido.');
        renderDevControlView(container, onReloadApp);
      } catch (err) {
        showToast('error', err.message);
      }
    } else if (act === 'pass') {
      openModal({
        title: `Redefinir senha · ${u.name} (@${u.username})`,
        bodyHtml: `
          <div class="field field-inline">
            <label class="field-label" for="dev-new-pass">Nova senha ou PIN *</label>
            <input id="dev-new-pass" type="text" class="input input-mono" placeholder="Digite a nova senha...">
          </div>
        `,
        buttons: [
          { label: 'Cancelar', variant: 'btn-ghost' },
          {
            label: 'Salvar nova senha',
            variant: 'btn-primary',
            onClick: async () => {
              const pw = document.getElementById('dev-new-pass')?.value.trim();
              if (!pw || pw.length < 4) {
                showToast('warning', 'Informe pelo menos 4 caracteres.');
                return;
              }
              try {
                await apiFetch(`/api/dev/users/${encodeURIComponent(u.id)}/reset-password`, { method: 'POST', body: JSON.stringify({ password: pw }) });
                showToast('success', `Senha de "${u.name}" redefinida.`);
                closeModal();
              } catch (err) {
                showToast('error', err.message);
              }
            }
          }
        ]
      });
    } else if (act === 'role') {
      const opts = allSelectableRoles.map((r) => `<option value="${escapeHtml(r.id)}" ${u.role === r.id ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('');
      openModal({
        title: `Alterar cargo · ${u.name}`,
        bodyHtml: `
          <div class="field field-inline">
            <label class="field-label" for="dev-new-role">Selecione o cargo</label>
            <select id="dev-new-role" class="select">${opts}</select>
          </div>
        `,
        buttons: [
          { label: 'Cancelar', variant: 'btn-ghost' },
          {
            label: 'Aplicar cargo',
            variant: 'btn-primary',
            onClick: async () => {
              const nextRole = document.getElementById('dev-new-role')?.value;
              try {
                await apiFetch(`/api/dev/users/${encodeURIComponent(u.id)}/role`, { method: 'POST', body: JSON.stringify({ role: nextRole }) });
                showToast('success', 'Cargo atualizado.');
                closeModal();
                renderDevControlView(container, onReloadApp);
              } catch (err) {
                showToast('error', err.message);
              }
            }
          }
        ]
      });
    }
  });

  // Tab: Projects & Transfer
  container.querySelector('#dev-proj-tbody')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-dpact]');
    if (!btn) return;
    const tr = btn.closest('tr[data-dev-fid]');
    const fid = tr?.dataset.devFid;
    const p = projects.find((x) => x.id === fid);
    if (!p) return;

    const act = btn.dataset.dpact;
    try {
      if (act === 'pub' || act === 'draft') {
        const r = await apiFetch(`/api/dev/projects/${encodeURIComponent(fid)}/action`, {
          method: 'POST',
          body: JSON.stringify({ action: 'force_status', status: act === 'pub' ? 'published' : 'draft' })
        });
        showToast('success', r.message || 'Status atualizado.');
      } else if (act === 'approve_all') {
        const r = await apiFetch(`/api/dev/projects/${encodeURIComponent(fid)}/action`, { method: 'POST', body: JSON.stringify({ action: 'approve_all_pending' }) });
        showToast('success', r.message);
      } else if (act === 'revert_rej') {
        const r = await apiFetch(`/api/dev/projects/${encodeURIComponent(fid)}/action`, { method: 'POST', body: JSON.stringify({ action: 'revert_rejected' }) });
        showToast('success', r.message);
      } else if (act === 'purge') {
        const ok = await confirmDialog('Zerar coletas do projeto', `Apagar todas as ${p.total_interviews} entrevista(s) de "${p.title}"? (Um backup automático será criado antes.)`, 'Zerar coletas', true);
        if (!ok) return;
        const r = await apiFetch(`/api/dev/projects/${encodeURIComponent(fid)}/action`, { method: 'POST', body: JSON.stringify({ action: 'purge_interviews' }) });
        showToast('success', r.message);
      }
      renderDevControlView(container, onReloadApp);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-dev-transfer')?.addEventListener('click', async () => {
    const fromUserId = container.querySelector('#dev-tr-from')?.value;
    const toUserId = container.querySelector('#dev-tr-to')?.value;
    const formId = container.querySelector('#dev-tr-form')?.value || 'all';
    if (!fromUserId || !toUserId || fromUserId === toUserId) {
      showToast('warning', 'Escolha origem e destino diferentes.');
      return;
    }
    const ok = await confirmDialog('Transferir entrevistas', 'Mover todas as coletas do colaborador de origem para o colaborador de destino selecionado?', 'Transferir');
    if (!ok) return;
    try {
      const r = await apiFetch('/api/dev/reassign-interviews', { method: 'POST', body: JSON.stringify({ fromUserId, toUserId, formId }) });
      showToast('success', r.message);
      renderDevControlView(container, onReloadApp);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  // Tab: Maintenance
  container.querySelector('#btn-dev-repair')?.addEventListener('click', async () => {
    try {
      const r = await apiFetch('/api/dev/repair-integrity', { method: 'POST' });
      showToast('success', r.message || 'Reparo concluído.');
      renderDevControlView(container, onReloadApp);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-dev-snapshot')?.addEventListener('click', async () => {
    try {
      await apiFetch('/api/backup/snapshots', { method: 'POST', body: JSON.stringify({ label: 'Snapshot Mestre (Painel Dev)' }) });
      showToast('success', 'Snapshot mestre salvo com sucesso.');
      renderDevControlView(container, onReloadApp);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-dev-open-backups')?.addEventListener('click', () => {
    openBackupAndStorageModal(() => renderDevControlView(container, onReloadApp), 'backups');
  });

  // Tab: Security
  container.querySelector('#btn-dev-change-master-pw')?.addEventListener('click', async () => {
    const currentPassword = container.querySelector('#dev-cur-pw')?.value || '';
    const newPassword = container.querySelector('#dev-new-master-pw')?.value.trim() || '';
    try {
      const r = await apiFetch('/api/dev/master-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
      showToast('success', r.message || 'Senha atualizada.');
      container.querySelector('#dev-cur-pw').value = '';
      container.querySelector('#dev-new-master-pw').value = '';
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-dev-verify-sha')?.addEventListener('click', async () => {
    try {
      const v = await apiFetch('/api/audit-trail/verify');
      showToast(v.valid !== false ? 'success' : 'error', v.statusText);
    } catch (err) {
      showToast('error', err.message);
    }
  });
}
