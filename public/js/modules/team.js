import { state } from '../core/state.js';
import { apiFetch } from '../core/api.js';
import { renderQrSvg } from '../core/qrcode.js';
import { openBackupAndStorageModal } from './backups.js';
import {
  escapeHtml,
  cleanResearcherName,
  roleLabel,
  isAdminRole,
  slugifyVarId,
  openModal,
  closeModal,
  confirmDialog,
  showToast
} from '../core/ui.js';

let teamFilterRole = 'all';

export async function renderTeamView(container) {
  const [usersRes, prodRes] = await Promise.all([
    apiFetch('/api/users'),
    apiFetch('/api/analytics/team-productivity').catch(() => ({ researchers: [] }))
  ]);

  state.users = Array.isArray(usersRes) ? usersRes : [];
  const prodMap = new Map((prodRes.researchers || []).map((r) => [r.id, r]));

  const filtered = state.users.filter((u) => {
    if (teamFilterRole === 'all') return true;
    return u.role === teamFilterRole;
  });

  const rowsHtml = filtered.map((u) => {
    const p = prodMap.get(u.id);
    const assignedCount = Array.isArray(u.assigned_forms) ? u.assigned_forms.length : 0;
    const assignedText = u.role === 'Researcher'
      ? (assignedCount > 0 ? `${assignedCount} projeto(s)` : 'Todos publicados')
      : 'Acesso global';
    return `
      <tr data-user-id="${escapeHtml(u.id)}">
        <td>
          <div class="cell-title">${escapeHtml(cleanResearcherName(u.name))}</div>
          <div class="cell-sub cell-mono">@${escapeHtml(u.username || u.id)}${u.email ? ` · ${escapeHtml(u.email)}` : ' · sem e-mail'}</div>
        </td>
        <td><span class="badge badge-muted">${escapeHtml(roleLabel(u.role))}</span></td>
        <td class="text-sm text-secondary">${escapeHtml(assignedText)}</td>
        <td class="cell-mono">${p ? `${p.total_interviews} (${p.approval_rate}% aprov.)` : '—'}</td>
        <td>
          <div class="row-nowrap">
            <button type="button" class="btn btn-sm btn-primary" data-uact="qr"><i class="fa-solid fa-qrcode" aria-hidden="true"></i> QR ODK</button>
            <button type="button" class="btn btn-sm" data-uact="edit">Editar</button>
            <button type="button" class="btn btn-sm btn-danger-ghost" data-uact="del">Excluir</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Equipe de Campo</h1>
        <p class="page-subtitle">Cadastre entrevistadores usando apenas Nome, Usuário e PIN (sem precisar de e-mail) e gere o QR Code individual de coleta.</p>
      </div>
      <div class="page-head-actions">
        ${isAdminRole() ? `<button type="button" class="btn" id="btn-admin-backup"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Backups &amp; Recuperação</button>` : ''}
        <button type="button" class="btn btn-primary" id="btn-add-member"><i class="fa-solid fa-user-plus" aria-hidden="true"></i> Novo colaborador</button>
      </div>
    </div>

    <div class="section-stack">
      <div class="surface">
        <div class="surface-pad">
          <div class="toolbar">
            <div class="pill-group">
              <button type="button" class="pill-btn ${teamFilterRole === 'all' ? 'active' : ''}" data-trole="all">Todos (${state.users.length})</button>
              <button type="button" class="pill-btn ${teamFilterRole === 'Researcher' ? 'active' : ''}" data-trole="Researcher">Pesquisadores</button>
              <button type="button" class="pill-btn ${teamFilterRole === 'Supervisor' ? 'active' : ''}" data-trole="Supervisor">Supervisores</button>
              <button type="button" class="pill-btn ${teamFilterRole === 'Analyst' ? 'active' : ''}" data-trole="Analyst">Analistas</button>
              <button type="button" class="pill-btn ${teamFilterRole === 'Coordinator' ? 'active' : ''}" data-trole="Coordinator">Coordenadores</button>
            </div>
          </div>
        </div>

        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>Colaborador / Acesso</th>
                <th>Cargo</th>
                <th>Projetos Liberados</th>
                <th>Produção em Campo</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody id="team-tbody">${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('.pill-btn[data-trole]').forEach((b) => {
    b.addEventListener('click', () => {
      teamFilterRole = b.dataset.trole;
      renderTeamView(container);
    });
  });

  container.querySelector('#btn-admin-backup')?.addEventListener('click', () => {
    openBackupAndStorageModal(() => renderTeamView(container), 'backups');
  });

  container.querySelector('#btn-add-member')?.addEventListener('click', () => openUserModal(null, () => renderTeamView(container)));

  container.querySelector('#team-tbody')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-uact]');
    if (!btn) return;
    const tr = btn.closest('tr[data-user-id]');
    const userId = tr ? tr.dataset.userId : null;
    const user = state.users.find((u) => u.id === userId);
    if (!user) return;

    if (btn.dataset.uact === 'qr') {
      try {
        const res = await apiFetch('/api/odk/app-user-qr', {
          method: 'POST',
          body: JSON.stringify({ userId: user.id, formId: 'all', publicUrl: window.location.origin })
        });
        const qrSvg = renderQrSvg(res.compressedBase64, 225);
        openModal({
          title: `Crachá QR ODK · ${cleanResearcherName(user.name)}`,
          wide: true,
          bodyHtml: `
            <div class="qr-setup-grid">
              <div class="odk-qr-box">
                <div class="qr-frame">${qrSvg}</div>
                <span class="cell-mono text-xs">@${escapeHtml(user.username || user.id)}</span>
              </div>
              <div class="stack-sm">
                <p class="text-sm text-secondary">Peça ao entrevistador para abrir o <strong>ODK Collect</strong> no celular, tocar em <strong>Adicionar projeto</strong> e escanear este QR Code.</p>
                <p class="text-xs text-muted">O aparelho já conecta autenticado em 1 segundo via 4G/5G ou Wi-Fi com todas as restrições aplicadas, sem precisar digitar senha.</p>
                <div class="field field-inline">
                  <label class="field-label" for="user-qr-url">URL Exclusiva do Entrevistador</label>
                  <input id="user-qr-url" type="text" class="input input-mono input-sm" value="${escapeHtml(res.tokenServerUrl || '')}" readonly>
                </div>
              </div>
            </div>
          `,
          buttons: [{ label: 'Fechar', variant: 'btn-primary' }]
        });
      } catch (err) {
        showToast('error', err.message);
      }
    } else if (btn.dataset.uact === 'edit') {
      openUserModal(user, () => renderTeamView(container));
    } else if (btn.dataset.uact === 'del') {
      const ok = await confirmDialog('Remover colaborador', `Desativar o acesso de "${user.name}"?`, 'Remover', true);
      if (!ok) return;
      try {
        await apiFetch(`/api/users/${encodeURIComponent(userId)}`, { method: 'DELETE' });
        showToast('success', 'Colaborador removido.');
        renderTeamView(container);
      } catch (err) {
        showToast('error', err.message);
      }
    }
  });
}

function toUsernameSlug(text) {
  return slugifyVarId(text, 'pesquisador').replace(/_/g, '.');
}

function openUserModal(existingUser, onDone) {
  const isEdit = Boolean(existingUser);
  const roleOptions = [
    ['Researcher', 'Pesquisador de Campo'],
    ['Supervisor', 'Supervisor de Campo'],
    ['Analyst', 'Analista Estatístico'],
    ['Coordinator', 'Coordenador de Pesquisas'],
    ...(isAdminRole() ? [['Admin', 'Administrador']] : [])
  ].map(([v, lbl]) => `<option value="${v}" ${(existingUser ? existingUser.role === v : v === 'Researcher') ? 'selected' : ''}>${lbl}</option>`).join('');

  const assignedSet = new Set(
    existingUser && Array.isArray(existingUser.assigned_forms)
      ? existingUser.assigned_forms.map((af) => af.form_id)
      : []
  );

  const projectCheckboxes = (state.forms || []).map((f) => `
    <label class="check-item">
      <input type="checkbox" class="u-form-cb" value="${escapeHtml(f.id)}" ${assignedSet.has(f.id) ? 'checked' : ''}>
      <span>
        <span class="check-title">${escapeHtml(f.title)}</span>
        <span class="check-sub">${f.status === 'published' ? 'Implementado' : 'Rascunho'}</span>
      </span>
    </label>
  `).join('');

  openModal({
    title: isEdit ? `Editar ${existingUser.name}` : 'Novo Colaborador (Sem E-mail)',
    wide: true,
    bodyHtml: `
      <form id="user-modal-form" class="stack-sm">
        <div id="u-dup-warning" class="auth-error is-hidden" role="alert"></div>
        <div class="grid-2">
          <div class="field field-inline">
            <label class="field-label" for="u-name">Nome completo *</label>
            <input id="u-name" type="text" class="input" value="${escapeHtml(existingUser ? existingUser.name : '')}" placeholder="Ex: João Silva" required>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="u-username">Usuário de acesso (ODK / Web) *</label>
            <input id="u-username" type="text" class="input input-mono" value="${escapeHtml(existingUser ? (existingUser.username || '') : '')}" placeholder="ex: joao.silva" required>
          </div>
        </div>

        <div class="grid-2">
          <div class="field field-inline">
            <label class="field-label" for="u-pass">${isEdit ? 'Nova Senha / PIN (deixe vazio p/ manter)' : 'Senha / PIN do ODK Collect *'}</label>
            <div class="row-nowrap">
              <input id="u-pass" type="text" class="input input-mono" placeholder="${isEdit ? 'Opcional na edição' : 'Ex: 4821'}" ${isEdit ? '' : 'required'}>
              <button type="button" class="btn btn-sm" id="btn-gen-pin">Gerar PIN</button>
            </div>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="u-role">Cargo</label>
            <select id="u-role" class="select">${roleOptions}</select>
          </div>
        </div>

        <div class="grid-2">
          <div class="field field-inline">
            <label class="field-label" for="u-phone">WhatsApp / Telefone (opcional)</label>
            <input id="u-phone" type="text" class="input" value="${escapeHtml(existingUser ? (existingUser.phone || '') : '')}" placeholder="(92) 99999-0000">
          </div>
          <div class="field field-inline">
            <label class="field-label" for="u-email">E-mail (opcional — dispensa p/ campo)</label>
            <input id="u-email" type="email" class="input" value="${escapeHtml(existingUser ? (existingUser.email || '') : '')}" placeholder="opcional@empresa.com">
          </div>
        </div>

        <div class="field field-inline">
          <label class="field-label">Projetos liberados para este usuário (vazio = todos os publicados)</label>
          <div class="stack-xs">${projectCheckboxes || '<span class="text-xs text-muted">Nenhum projeto cadastrado.</span>'}</div>
        </div>
      </form>
    `,
    onMount: (bodyEl) => {
      const nameIn = bodyEl.querySelector('#u-name');
      const userIn = bodyEl.querySelector('#u-username');
      const passIn = bodyEl.querySelector('#u-pass');
      const warnEl = bodyEl.querySelector('#u-dup-warning');
      let manualUserEdited = isEdit && Boolean(existingUser?.username);

      const usedUsernames = new Set(
        (state.users || [])
          .filter((u) => !isEdit || u.id !== existingUser.id)
          .map((u) => String(u.username || '').toLowerCase())
      );

      userIn?.addEventListener('input', () => { manualUserEdited = true; });
      nameIn?.addEventListener('input', () => {
        const cleanTyped = String(nameIn.value || '').replace(/\s+/g, ' ').trim();
        if (!manualUserEdited && userIn) {
          const baseSlug = toUsernameSlug(cleanTyped);
          let candidate = baseSlug;
          let seq = 2;
          while (usedUsernames.has(candidate.toLowerCase())) {
            candidate = `${baseSlug}.${seq++}`;
          }
          userIn.value = candidate;
        }
        if (warnEl) {
          const dup = (state.users || []).find(
            (u) => (!isEdit || u.id !== existingUser.id) && String(u.name || '').trim().toLowerCase() === cleanTyped.toLowerCase()
          );
          if (dup && cleanTyped) {
            warnEl.textContent = `Atenção: já existe um colaborador chamado "${dup.name}" (@${dup.username}). Adicione sobrenome ou área (ex: "${cleanTyped} - Zona Norte") para não confundir nos relatórios.`;
            warnEl.classList.remove('is-hidden');
          } else {
            warnEl.textContent = '';
            warnEl.classList.add('is-hidden');
          }
        }
      });
      bodyEl.querySelector('#btn-gen-pin')?.addEventListener('click', () => {
        if (passIn) passIn.value = String(Math.floor(1000 + Math.random() * 9000));
      });
    },
    buttons: [
      { label: 'Cancelar', variant: 'btn-ghost' },
      {
        label: isEdit ? 'Salvar alterações' : 'Cadastrar colaborador',
        variant: 'btn-primary',
        onClick: async () => {
          const name = document.getElementById('u-name')?.value.trim();
          const username = document.getElementById('u-username')?.value.trim() || toUsernameSlug(name);
          const email = document.getElementById('u-email')?.value.trim() || '';
          const role = document.getElementById('u-role')?.value;
          const phone = document.getElementById('u-phone')?.value.trim() || '';
          const password = document.getElementById('u-pass')?.value.trim() || '';
          const form_ids = Array.from(document.querySelectorAll('.u-form-cb:checked')).map((cb) => cb.value);

          if (!name || !username || (!isEdit && !password)) {
            showToast('warning', 'Informe nome, usuário e senha/PIN.');
            return;
          }
          try {
            const payload = { name, username, email, role, phone, form_ids };
            if (password) payload.password = password;
            if (isEdit) {
              await apiFetch(`/api/users/${encodeURIComponent(existingUser.id)}`, { method: 'PUT', body: JSON.stringify(payload) });
              showToast('success', 'Colaborador atualizado.');
            } else {
              await apiFetch('/api/users', { method: 'POST', body: JSON.stringify(payload) });
              showToast('success', `Colaborador "${username}" pronto para login no ODK Collect.`);
            }
            closeModal();
            onDone();
          } catch (err) {
            showToast('error', err.message);
          }
        }
      }
    ]
  });
}
