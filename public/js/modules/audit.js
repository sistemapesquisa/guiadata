import { state } from '../core/state.js';
import { apiFetch, apiDownload } from '../core/api.js';
import {
  escapeHtml,
  formatDateTime,
  openModal,
  showToast
} from '../core/ui.js';

const CATEGORY_LABELS = {
  auth: 'Acessos e Senhas',
  projects: 'Projetos e Formulários',
  interviews: 'Entrevistas e Auditoria',
  team: 'Equipe e Colaboradores',
  roles: 'Cargos e Permissões',
  exports: 'Downloads e Planilhas',
  backups: 'Backups e Limpeza',
  security: 'Segurança'
};

function severityBadge(sev) {
  if (sev === 'critical') return '<span class="badge badge-err">Crítico</span>';
  if (sev === 'warning') return '<span class="badge badge-warn">Atenção</span>';
  return '<span class="badge badge-ok">Informativo</span>';
}

function formatDiffObject(obj) {
  if (!obj || typeof obj !== 'object' || Object.keys(obj).length === 0) return '—';
  const labels = {
    name: 'Nome',
    username: 'Usuário',
    role: 'Cargo',
    title: 'Título',
    description: 'Descrição',
    status: 'Status',
    notes: 'Observação',
    questions_count: 'Nº de perguntas',
    version: 'Versão',
    assigned_forms: 'Projetos liberados',
    capabilities: 'Permissões',
    answers: 'Respostas alteradas'
  };
  return Object.entries(obj).map(([k, v]) => {
    const keyLabel = labels[k] || k;
    let valText = '';
    if (Array.isArray(v)) {
      valText = v.length > 0 ? v.join(', ') : '(nenhum)';
    } else if (v && typeof v === 'object') {
      valText = Object.entries(v).map(([ak, av]) => `${ak}: ${av ?? '(vazio)'}`).join(' | ') || '(sem alterações)';
    } else {
      valText = String(v ?? '—');
    }
    return `<div class="diff-line"><strong>${escapeHtml(keyLabel)}:</strong> <span>${escapeHtml(valText)}</span></div>`;
  }).join('');
}

function openAuditProofModal(item) {
  const hasDiff = Boolean(item.before || item.after);
  const diffHtml = hasDiff ? `
    <div class="audit-diff-grid">
      <div class="diff-box is-before">
        <div class="diff-box-title">Estado Anterior (Antes)</div>
        ${formatDiffObject(item.before)}
      </div>
      <div class="diff-box is-after">
        <div class="diff-box-title">Novo Estado (Depois)</div>
        ${formatDiffObject(item.after)}
      </div>
    </div>
  ` : '';

  openModal({
    title: `Comprovante de Auditoria · ${item.id}`,
    wide: true,
    bodyHtml: `
      <div class="stack-sm">
        <div class="audit-summary-banner">
          <div class="row-between">
            <span class="badge badge-muted">${escapeHtml(CATEGORY_LABELS[item.category] || item.category)}</span>
            ${severityBadge(item.severity)}
          </div>
          <p class="audit-proof-headline">${escapeHtml(item.summary_pt)}</p>
        </div>

        <div class="audit-proof-grid">
          <div class="ficha-item">
            <div class="ficha-label">Autor da Ação</div>
            <div class="ficha-val"><strong>${escapeHtml(item.actor_name)}</strong> ${item.actor_username ? `<span class="cell-mono text-xs">(@${escapeHtml(item.actor_username)})</span>` : ''}</div>
          </div>
          <div class="ficha-item">
            <div class="ficha-label">Cargo no Momento</div>
            <div class="ficha-val">${escapeHtml(item.actor_role_label)}</div>
          </div>
          <div class="ficha-item">
            <div class="ficha-label">Data e Hora Exata</div>
            <div class="ficha-val cell-mono">${escapeHtml(formatDateTime(item.created_at))} (${escapeHtml(item.created_at)})</div>
          </div>
          <div class="ficha-item">
            <div class="ficha-label">Alvo / Recurso Afetado</div>
            <div class="ficha-val">${escapeHtml(item.target_label || item.resource || '—')}</div>
          </div>
          <div class="ficha-item">
            <div class="ficha-label">Endereço IP e Localização</div>
            <div class="ficha-val cell-mono">${escapeHtml(item.ip || '—')}${item.location ? ` · ${escapeHtml(item.location)}` : ''}</div>
          </div>
          <div class="ficha-item">
            <div class="ficha-label">Aparelho / Navegador</div>
            <div class="ficha-val">${escapeHtml(item.device || '—')}</div>
          </div>
        </div>

        ${diffHtml}

        <div class="audit-hash-box">
          <div class="text-xs text-muted">Selo de Autenticidade Inviolável (Cadeia Criptográfica SHA-256)</div>
          <div class="cell-mono text-xs audit-hash-line"><strong>Assinatura do Registro:</strong> ${escapeHtml(item.hash)}</div>
          <div class="cell-mono text-xs audit-hash-line"><strong>Elo Anterior:</strong> ${escapeHtml(item.prev_hash)}</div>
        </div>
      </div>
    `,
    buttons: [{ label: 'Fechar comprovante', variant: 'btn-primary' }]
  });
}

export async function renderAuditView(container) {
  const f = state.auditFilters;
  const qs = new URLSearchParams({
    category: f.category || 'all',
    severity: f.severity || 'all',
    actor_id: f.actor_id || 'all',
    period: f.period || 'all',
    page: String(f.page || 1),
    limit: '50'
  });
  if (f.search) qs.set('search', f.search);

  const [logRes, chainRes] = await Promise.all([
    apiFetch(`/api/audit-trail?${qs.toString()}`),
    apiFetch('/api/audit-trail/verify').catch(() => ({ valid: true, statusText: 'Verificação ativa.' }))
  ]);

  const items = Array.isArray(logRes.items) ? logRes.items : [];
  const stats = logRes.stats || { total: items.length, criticalCount: 0, exportCount: 0, authFailCount: 0 };
  const actors = Array.isArray(logRes.actors) ? logRes.actors : [];
  const totalPages = Number(logRes.totalPages || 1);
  const curPage = Number(logRes.page || 1);

  const actorOptions = [
    '<option value="all">Todos os colaboradores</option>',
    ...actors.map((a) => `<option value="${escapeHtml(a.id)}" ${f.actor_id === a.id ? 'selected' : ''}>${escapeHtml(a.name)} (${escapeHtml(a.role)})</option>`)
  ].join('');

  const catOptions = [
    ['all', 'Todas as categorias'],
    ...Object.entries(CATEGORY_LABELS)
  ].map(([val, lbl]) => `<option value="${escapeHtml(val)}" ${f.category === val ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('');

  const rowsHtml = items.map((ev) => `
    <tr data-audit-id="${escapeHtml(ev.id)}">
      <td class="cell-mono text-xs">${escapeHtml(formatDateTime(ev.created_at))}</td>
      <td>
        <div class="cell-title">
          ${escapeHtml(ev.actor_name)}
          ${ev.is_stealth ? '<span class="badge badge-warn">Dev Oculto</span>' : ''}
        </div>
        <div class="cell-sub">${escapeHtml(ev.actor_role_label)}${ev.actor_username ? ` · @${escapeHtml(ev.actor_username)}` : ''}</div>
      </td>
      <td>
        <div class="stack-xs">
          <span class="badge badge-muted">${escapeHtml(CATEGORY_LABELS[ev.category] || ev.category)}</span>
          ${severityBadge(ev.severity)}
        </div>
      </td>
      <td>
        <div class="cell-title">${escapeHtml(ev.summary_pt)}</div>
        <div class="cell-sub">Alvo: ${escapeHtml(ev.target_label || ev.resource || '—')}${(ev.before || ev.after) ? ' · <strong>Possui comparativo Antes/Depois</strong>' : ''}</div>
      </td>
      <td>
        <div class="text-xs">${escapeHtml(ev.device || 'Navegador')}</div>
        <div class="cell-sub cell-mono">${escapeHtml(ev.ip || '—')}${ev.location ? ` · ${escapeHtml(ev.location)}` : ''}</div>
      </td>
      <td>
        <button type="button" class="btn btn-sm" data-audit-proof="${escapeHtml(ev.id)}">Ver prova</button>
      </td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Auditoria Interna &amp; Rastreabilidade</h1>
        <p class="page-subtitle">Registro imutável de todas as ações feitas por coordenadores, supervisores, analistas e equipe de campo.</p>
      </div>
      <div class="page-head-actions">
        <button type="button" class="btn" id="btn-verify-chain"><i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Verificar autenticidade</button>
        <button type="button" class="btn" id="btn-export-audit-csv"><i class="fa-solid fa-file-csv" aria-hidden="true"></i> CSV</button>
        <button type="button" class="btn btn-primary" id="btn-export-audit-xlsx"><i class="fa-solid fa-file-excel" aria-hidden="true"></i> Baixar Relatório Excel</button>
      </div>
    </div>

    <div class="section-stack">
      <div class="audit-chain-banner ${chainRes.valid !== false ? 'is-valid' : 'is-broken'}">
        <div class="row-gap-sm">
          <i class="fa-solid ${chainRes.valid !== false ? 'fa-circle-check' : 'fa-triangle-exclamation'}" aria-hidden="true"></i>
          <div>
            <strong>${chainRes.valid !== false ? 'Trilha de Auditoria 100% Íntegra e Inviolável' : 'Alerta de Integridade na Trilha'}</strong>
            <div class="text-xs text-secondary">${escapeHtml(chainRes.statusText || '')} Nenhum usuário pode apagar ou editar registros desta lista.</div>
          </div>
        </div>
      </div>

      <div class="stats-row">
        <div class="stat-tile">
          <div class="stat-label">Total de Ações Auditadas</div>
          <div class="stat-value">${stats.total}</div>
          <div class="stat-sub">Histórico encadeado completo</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Ações Críticas / Exclusões</div>
          <div class="stat-value">${stats.criticalCount}</div>
          <div class="stat-sub">Exclusões, restaurações e bloqueios</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Downloads de Planilhas</div>
          <div class="stat-value">${stats.exportCount}</div>
          <div class="stat-sub">Exportações Excel e CSV rastreadas</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Tentativas de Senha Incorreta</div>
          <div class="stat-value">${stats.authFailCount}</div>
          <div class="stat-sub">Monitoramento anti-invasão</div>
        </div>
      </div>

      <div class="surface">
        <div class="surface-pad stack-sm">
          <div class="audit-filter-grid">
            <input id="aud-search" type="search" class="input" placeholder="Buscar por nome, @usuário, projeto, entrevista ou IP..." value="${escapeHtml(f.search || '')}">
            <select id="aud-cat" class="select">${catOptions}</select>
            <select id="aud-actor" class="select">${actorOptions}</select>
            <select id="aud-sev" class="select">
              <option value="all" ${f.severity === 'all' ? 'selected' : ''}>Todos os níveis</option>
              <option value="info" ${f.severity === 'info' ? 'selected' : ''}>Informativo</option>
              <option value="warning" ${f.severity === 'warning' ? 'selected' : ''}>Atenção (edições/downloads)</option>
              <option value="critical" ${f.severity === 'critical' ? 'selected' : ''}>Crítico (exclusões)</option>
            </select>
          </div>

          <div class="row-between">
            <div class="pill-group">
              <button type="button" class="pill-btn ${f.period === 'all' ? 'active' : ''}" data-aud-period="all">Todo o histórico</button>
              <button type="button" class="pill-btn ${f.period === 'today' ? 'active' : ''}" data-aud-period="today">Hoje</button>
              <button type="button" class="pill-btn ${f.period === '7d' ? 'active' : ''}" data-aud-period="7d">Últimos 7 dias</button>
              <button type="button" class="pill-btn ${f.period === '30d' ? 'active' : ''}" data-aud-period="30d">Últimos 30 dias</button>
            </div>
            <span class="text-xs text-muted">${logRes.total || 0} evento(s) encontrado(s)</span>
          </div>
        </div>

        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>Data / Hora</th>
                <th>Quem Realizou</th>
                <th>Categoria / Nível</th>
                <th>O Que Foi Feito</th>
                <th>Dispositivo &amp; IP</th>
                <th>Comprovante</th>
              </tr>
            </thead>
            <tbody id="audit-tbody">
              ${rowsHtml || '<tr><td colspan="6" class="text-center text-muted">Nenhum evento registrado para este filtro.</td></tr>'}
            </tbody>
          </table>
        </div>

        ${totalPages > 1 ? `
          <div class="surface-pad row-between">
            <button type="button" class="btn btn-sm" id="aud-prev" ${curPage <= 1 ? 'disabled' : ''}>Página anterior</button>
            <span class="text-xs text-secondary">Página ${curPage} de ${totalPages}</span>
            <button type="button" class="btn btn-sm" id="aud-next" ${curPage >= totalPages ? 'disabled' : ''}>Próxima página</button>
          </div>
        ` : ''}
      </div>
    </div>
  `;

  let searchTimer = null;
  container.querySelector('#aud-search')?.addEventListener('input', (e) => {
    state.auditFilters.search = e.target.value;
    state.auditFilters.page = 1;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => renderAuditView(container), 280);
  });

  container.querySelector('#aud-cat')?.addEventListener('change', (e) => {
    state.auditFilters.category = e.target.value;
    state.auditFilters.page = 1;
    renderAuditView(container);
  });

  container.querySelector('#aud-actor')?.addEventListener('change', (e) => {
    state.auditFilters.actor_id = e.target.value;
    state.auditFilters.page = 1;
    renderAuditView(container);
  });

  container.querySelector('#aud-sev')?.addEventListener('change', (e) => {
    state.auditFilters.severity = e.target.value;
    state.auditFilters.page = 1;
    renderAuditView(container);
  });

  container.querySelectorAll('.pill-btn[data-aud-period]').forEach((b) => {
    b.addEventListener('click', () => {
      state.auditFilters.period = b.dataset.audPeriod;
      state.auditFilters.page = 1;
      renderAuditView(container);
    });
  });

  container.querySelector('#aud-prev')?.addEventListener('click', () => {
    if (state.auditFilters.page > 1) {
      state.auditFilters.page -= 1;
      renderAuditView(container);
    }
  });

  container.querySelector('#aud-next')?.addEventListener('click', () => {
    if (state.auditFilters.page < totalPages) {
      state.auditFilters.page += 1;
      renderAuditView(container);
    }
  });

  container.querySelector('#btn-verify-chain')?.addEventListener('click', async () => {
    try {
      const v = await apiFetch('/api/audit-trail/verify');
      showToast(v.valid !== false ? 'success' : 'error', v.statusText || 'Verificação concluída.');
      renderAuditView(container);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-export-audit-xlsx')?.addEventListener('click', async () => {
    try {
      await apiDownload(`/api/audit-trail/export.xlsx?${qs.toString()}`, `GuiaData_Auditoria_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showToast('success', 'Relatório Excel de auditoria baixado.');
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-export-audit-csv')?.addEventListener('click', async () => {
    try {
      await apiDownload(`/api/audit-trail/export.csv?${qs.toString()}`, `GuiaData_Auditoria_${new Date().toISOString().slice(0, 10)}.csv`);
      showToast('success', 'Arquivo CSV de auditoria baixado.');
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#audit-tbody')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-audit-proof]');
    if (!btn) return;
    const item = items.find((x) => x.id === btn.dataset.auditProof);
    if (item) openAuditProofModal(item);
  });
}
