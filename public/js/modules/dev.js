import { apiFetch, apiDownload } from '../core/api.js';
import {
  escapeHtml,
  isDevUser,
  formatDateTime,
  openModal,
  closeModal,
  confirmDialog,
  showToast
} from '../core/ui.js';

function formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export async function renderDevControlView(container) {
  if (!isDevUser()) {
    container.innerHTML = '<div class="surface empty-box"><h3>Acesso restrito</h3></div>';
    return;
  }

  const [overview, rolesRes] = await Promise.all([
    apiFetch('/api/dev/overview'),
    apiFetch('/api/roles').catch(() => ({ builtinRoles: [], customRoles: [] }))
  ]);

  const c = overview.counts || {};
  const lock = overview.platformLock || { locked: false, message: '' };
  const users = Array.isArray(overview.users) ? overview.users : [];
  const rateLocks = Array.isArray(overview.rateLocks) ? overview.rateLocks : [];
  const allSelectableRoles = [
    ...(rolesRes.builtinRoles || []).map((r) => ({ id: r.id, name: r.name })),
    ...(rolesRes.customRoles || []).map((r) => ({ id: r.id, name: `${r.name} (Personalizado)` }))
  ];

  const userRows = users.map((u) => {
    const stBadge = u.status === 'active'
      ? '<span class="badge badge-ok">Ativo</span>'
      : (u.status === 'suspended' ? '<span class="badge badge-warn">Suspenso</span>' : '<span class="badge badge-err">Removido</span>');

    return `
      <tr data-dev-uid="${escapeHtml(u.id)}">
        <td>
          <div class="cell-title">
            ${escapeHtml(u.name)}
            ${u.is_dev ? '<span class="badge badge-accent">Conta Mestre Oculta</span>' : ''}
          </div>
          <div class="cell-sub cell-mono">@${escapeHtml(u.username)}${u.email ? ` · ${escapeHtml(u.email)}` : ''}</div>
        </td>
        <td><span class="badge badge-muted">${escapeHtml(u.role_name)}</span></td>
        <td>${stBadge}</td>
        <td class="cell-mono">${u.interviews_count}</td>
        <td class="text-xs text-muted">${escapeHtml(formatDateTime(u.created_at))}</td>
        <td>
          <div class="row-nowrap">
            <button type="button" class="btn btn-sm" data-dact="pass">Redefinir senha</button>
            ${!u.is_dev ? `
              <button type="button" class="btn btn-sm" data-dact="role">Mudar cargo</button>
              ${u.status === 'active'
                ? '<button type="button" class="btn btn-sm btn-danger-ghost" data-dact="suspend">Suspender</button>'
                : '<button type="button" class="btn btn-sm btn-primary" data-dact="activate">Reativar</button>'}
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Painel Super Admin · Controle SaaS</h1>
        <p class="page-subtitle">Acesso mestre invisível (@guilherme_dev): controle de bloqueio de cliente, recuperação de contas Admin e diagnóstico global.</p>
      </div>
      <div class="page-head-actions">
        <button type="button" class="btn" id="btn-dev-clear-locks"><i class="fa-solid fa-unlock" aria-hidden="true"></i> Limpar bloqueios de login (${c.activeRateLocks || 0})</button>
        <button type="button" class="btn" id="btn-dev-snapshot"><i class="fa-solid fa-database" aria-hidden="true"></i> Criar Snapshot Mestre</button>
        <button type="button" class="btn btn-primary" id="btn-dev-dump"><i class="fa-solid fa-download" aria-hidden="true"></i> Dump Completo (.json)</button>
      </div>
    </div>

    <div class="section-stack">
      <div class="surface surface-pad stack-sm dev-saas-card ${lock.locked ? 'is-locked' : ''}">
        <div class="row-between">
          <div>
            <h2 class="modal-title">Controle de Acesso SaaS / Modo Manutenção</h2>
            <p class="text-sm text-secondary">Quando ativado, bloqueia imediatamente o acesso de todos os usuários e Administradores do cliente, mantendo apenas o seu acesso mestre liberado.</p>
          </div>
          <span class="badge ${lock.locked ? 'badge-err' : 'badge-ok'}">${lock.locked ? 'PLATAFORMA BLOQUEADA P/ CLIENTE' : 'ACESSO NORMAL LIBERADO'}</span>
        </div>
        <div class="dev-lock-bar">
          <input id="dev-lock-msg" type="text" class="input" value="${escapeHtml(lock.message || 'Plataforma em manutenção programada ou aguardando regularização contratual.')}" placeholder="Mensagem exibida ao cliente durante o bloqueio...">
          <button type="button" class="btn ${lock.locked ? 'btn-primary' : 'btn-accent'}" id="btn-toggle-platform-lock">
            ${lock.locked ? 'Liberar acesso do cliente agora' : 'Bloquear acesso do cliente'}
          </button>
        </div>
      </div>

      <div class="stats-row">
        <div class="stat-tile">
          <div class="stat-label">Projetos Totais</div>
          <div class="stat-value">${c.forms || 0}</div>
          <div class="stat-sub">${c.publishedForms || 0} implantados · ${c.draftForms || 0} rascunhos</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Entrevistas no Banco</div>
          <div class="stat-value">${c.submissions || 0}</div>
          <div class="stat-sub">${c.mediaFiles || 0} mídias (${formatBytes(c.mediaBytes)})</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Contas na Instância</div>
          <div class="stat-value">${c.activeUsers || 0}</div>
          <div class="stat-sub">${c.suspendedUsers || 0} suspensas · ${c.deletedUsers || 0} removidas</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Cargos &amp; Auditoria</div>
          <div class="stat-value">${c.auditBlocks || 0}</div>
          <div class="stat-sub">${c.customRoles || 0} cargo(s) extra · ${c.snapshots || 0} backups</div>
        </div>
      </div>

      ${rateLocks.length > 0 ? `
        <div class="surface surface-pad stack-xs">
          <h3 class="modal-title">Tentativas Recentes de Senha Incorreta (${rateLocks.length})</h3>
          <div class="text-xs text-secondary">
            ${rateLocks.map((r) => `<span class="badge ${r.blocked ? 'badge-err' : 'badge-warn'}">${escapeHtml(r.identifier)} · IP ${escapeHtml(r.ip)} (${r.attempts}x)</span>`).join(' ')}
          </div>
        </div>
      ` : ''}

      <div class="surface">
        <div class="surface-pad">
          <h2 class="modal-title">Gestão Global de Contas (Incluindo Administradores, Suspensos e Removidos)</h2>
          <p class="text-xs text-muted">A sua conta @guilherme_dev permanece 100% invisível na aba Equipe, nas planilhas e nos logs vistos pelos Administradores comuns.</p>
        </div>
        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>Conta / Login</th>
                <th>Cargo Atual</th>
                <th>Status</th>
                <th>Coletas</th>
                <th>Criado em</th>
                <th>Controle Mestre</th>
              </tr>
            </thead>
            <tbody id="dev-users-tbody">${userRows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-toggle-platform-lock')?.addEventListener('click', async () => {
    const nextLocked = !lock.locked;
    const msg = container.querySelector('#dev-lock-msg')?.value.trim() || '';
    if (nextLocked) {
      const ok = await confirmDialog(
        'Bloquear plataforma para o cliente',
        'Todos os usuários (incluindo Administradores e ODK Collect) ficarão impedidos de acessar até você liberar novamente. Seu usuário guilherme_dev continuará com acesso livre. Confirmar?',
        'Bloquear agora',
        true
      );
      if (!ok) return;
    }
    try {
      await apiFetch('/api/dev/platform-lock', {
        method: 'POST',
        body: JSON.stringify({ locked: nextLocked, message: msg })
      });
      showToast('success', nextLocked ? 'Plataforma bloqueada para o cliente.' : 'Acesso liberado para o cliente.');
      renderDevControlView(container);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-dev-clear-locks')?.addEventListener('click', async () => {
    try {
      const r = await apiFetch('/api/dev/clear-rate-limits', { method: 'POST' });
      showToast('success', r.message || 'Bloqueios limpos.');
      renderDevControlView(container);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-dev-snapshot')?.addEventListener('click', async () => {
    try {
      await apiFetch('/api/backup/snapshots', {
        method: 'POST',
        body: JSON.stringify({ label: 'Snapshot Mestre (Painel Dev)' })
      });
      showToast('success', 'Snapshot mestre salvo com sucesso.');
      renderDevControlView(container);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#btn-dev-dump')?.addEventListener('click', async () => {
    try {
      await apiDownload('/api/backup/pendrive', `GuiaData_MasterDump_${new Date().toISOString().slice(0, 10)}.json`);
      showToast('success', 'Dump completo baixado.');
    } catch (err) {
      showToast('error', err.message);
    }
  });

  container.querySelector('#dev-users-tbody')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-dact]');
    if (!btn) return;
    const tr = btn.closest('tr[data-dev-uid]');
    const uid = tr?.dataset.devUid;
    const u = users.find((x) => x.id === uid);
    if (!u) return;

    const act = btn.dataset.dact;
    if (act === 'suspend' || act === 'activate') {
      const targetSt = act === 'suspend' ? 'suspended' : 'active';
      try {
        await apiFetch(`/api/dev/users/${encodeURIComponent(u.id)}/status`, {
          method: 'POST',
          body: JSON.stringify({ status: targetSt })
        });
        showToast('success', targetSt === 'suspended' ? `Conta de ${u.name} suspensa.` : `Conta de ${u.name} reativada.`);
        renderDevControlView(container);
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
                await apiFetch(`/api/dev/users/${encodeURIComponent(u.id)}/reset-password`, {
                  method: 'POST',
                  body: JSON.stringify({ password: pw })
                });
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
      const opts = allSelectableRoles.map((r) =>
        `<option value="${escapeHtml(r.id)}" ${u.role === r.id ? 'selected' : ''}>${escapeHtml(r.name)}</option>`
      ).join('');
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
                await apiFetch(`/api/dev/users/${encodeURIComponent(u.id)}/role`, {
                  method: 'POST',
                  body: JSON.stringify({ role: nextRole })
                });
                showToast('success', 'Cargo atualizado.');
                closeModal();
                renderDevControlView(container);
              } catch (err) {
                showToast('error', err.message);
              }
            }
          }
        ]
      });
    }
  });
}
