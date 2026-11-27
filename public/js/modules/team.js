import { state } from '../core/state.js';
import { apiFetch } from '../core/api.js';
import { renderQrSvg } from '../core/qrcode.js';
import { openBackupAndStorageModal } from './backups.js';
import {
  escapeHtml,
  cleanResearcherName,
  roleLabel,
  isAdminRole,
  canManageBackups,
  slugifyVarId,
  openModal,
  closeModal,
  confirmDialog,
  showToast
} from '../core/ui.js';

let teamSubTab = 'members'; // 'members' | 'roles'
let teamFilterRole = 'all';

const RESERVED_ROLE_NAMES = new Set([
  'admin', 'administrador', 'administradora', 'dev', 'desenvolvedor', 'superadmin', 'super admin',
  'master', 'sistema', 'system', 'suporte', 'coordinator', 'coordenador', 'coordenadora',
  'coordenador de pesquisas', 'coordenacao', 'analyst', 'analista', 'analista estatistico',
  'estatistico', 'supervisor', 'supervisora', 'supervisor de campo', 'supervisao',
  'researcher', 'pesquisador', 'pesquisadora', 'pesquisador de campo', 'entrevistador', 'entrevistadora'
]);

function normalizeRoleCmp(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function loadRolesCatalog() {
  try {
    const res = await apiFetch('/api/roles');
    if (res && typeof res === 'object') {
      state.roles = {
        builtinRoles: Array.isArray(res.builtinRoles) ? res.builtinRoles : [],
        customRoles: Array.isArray(res.customRoles) ? res.customRoles : [],
        permissionCatalog: Array.isArray(res.permissionCatalog) ? res.permissionCatalog : []
      };
    }
  } catch {}
  return state.roles;
}

function isRoleProjectRestricted(roleId) {
  if (roleId === 'Admin' || roleId === 'DEV') return false;
  const b = (state.roles.builtinRoles || []).find((r) => r.id === roleId);
  if (b) return !b.capabilities.includes('all') && !b.capabilities.includes('view_all_projects');
  const c = (state.roles.customRoles || []).find((r) => r.id === roleId);
  if (c) return !c.capabilities.includes('all') && !c.capabilities.includes('view_all_projects');
  return roleId === 'Researcher';
}

export async function renderTeamView(container) {
  const [usersRes, prodRes] = await Promise.all([
    apiFetch('/api/users'),
    apiFetch('/api/analytics/team-productivity').catch(() => ({ researchers: [] })),
    loadRolesCatalog()
  ]);

  state.users = Array.isArray(usersRes) ? usersRes : [];
  const prodMap = new Map((prodRes.researchers || []).map((r) => [r.id, r]));
  const customRoles = state.roles.customRoles || [];
  const builtinRoles = state.roles.builtinRoles || [];

  const headHtml = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Equipe &amp; Cargos</h1>
        <p class="page-subtitle">Divida pesquisadores por cidade/projeto com isolamento rigoroso e crie cargos personalizados com permissões sob medida.</p>
      </div>
      <div class="page-head-actions">
        ${canManageBackups() ? `<button type="button" class="btn" id="btn-admin-backup"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Backups &amp; Recuperação</button>` : ''}
        <button type="button" class="btn" id="btn-new-custom-role"><i class="fa-solid fa-user-shield" aria-hidden="true"></i> Criar cargo</button>
        <button type="button" class="btn btn-primary" id="btn-add-member"><i class="fa-solid fa-user-plus" aria-hidden="true"></i> Novo colaborador</button>
      </div>
    </div>

    <div class="pill-group team-top-tabs">
      <button type="button" class="pill-btn ${teamSubTab === 'members' ? 'active' : ''}" data-tsub="members">
        <i class="fa-solid fa-users" aria-hidden="true"></i> Colaboradores (${state.users.length})
      </button>
      <button type="button" class="pill-btn ${teamSubTab === 'roles' ? 'active' : ''}" data-tsub="roles">
        <i class="fa-solid fa-id-badge" aria-hidden="true"></i> Cargos e Permissões (${builtinRoles.length + customRoles.length})
      </button>
    </div>
  `;

  if (teamSubTab === 'roles') {
    const permMap = new Map((state.roles.permissionCatalog || []).map((p) => [p.id, p.label]));
    const renderCapBadges = (caps) => {
      if (!Array.isArray(caps) || caps.length === 0) return '<span class="badge badge-muted">Sem permissões</span>';
      if (caps.includes('all')) return '<span class="badge badge-ok">Acesso Administrativo Completo</span>';
      return caps.map((c) => `<span class="badge badge-muted">${escapeHtml(permMap.get(c) || c)}</span>`).join(' ');
    };

    const customCardsHtml = customRoles.length > 0
      ? customRoles.map((r) => `
          <div class="role-card" data-role-id="${escapeHtml(r.id)}">
            <div class="row-between">
              <div>
                <div class="row-gap-sm">
                  <strong class="role-card-title">${escapeHtml(r.name)}</strong>
                  <span class="badge badge-accent">Personalizado</span>
                  <span class="badge badge-muted">${r.users_count || 0} colaborador(es)</span>
                </div>
                <p class="text-xs text-secondary">${escapeHtml(r.description || 'Cargo criado sob medida pela coordenação.')}</p>
              </div>
              <div class="row-nowrap">
                <button type="button" class="btn btn-sm" data-ract="edit">Editar permissões</button>
                <button type="button" class="btn btn-sm btn-danger-ghost" data-ract="del">Excluir</button>
              </div>
            </div>
            <div class="role-perm-tags">${renderCapBadges(r.capabilities)}</div>
          </div>
        `).join('')
      : `<div class="empty-box"><h3>Nenhum cargo personalizado criado ainda</h3><p class="text-sm text-secondary">Clique em <strong>Criar cargo</strong> para montar funções sob medida (ex: Supervisor Regional, Fiscal de Áudio, Assistente de Campo).</p></div>`;

    const builtinCardsHtml = builtinRoles.map((r) => `
      <div class="role-card is-builtin">
        <div class="row-between">
          <div>
            <div class="row-gap-sm">
              <strong class="role-card-title">${escapeHtml(r.name)}</strong>
              <span class="badge badge-muted">Padrão do Sistema</span>
              <span class="badge badge-muted">${r.users_count || 0} colaborador(es)</span>
            </div>
            <p class="text-xs text-secondary">${escapeHtml(r.description || '')}</p>
          </div>
        </div>
        <div class="role-perm-tags">${renderCapBadges(r.capabilities)}</div>
      </div>
    `).join('');

    container.innerHTML = `
      ${headHtml}
      <div class="section-stack">
        <div class="surface surface-pad stack-sm">
          <div class="row-between">
            <div>
              <h2 class="modal-title">Meus Cargos Personalizados</h2>
              <p class="text-xs text-muted">O sistema impede nomes duplicados e valida dependências automaticamente para nunca quebrar nenhuma tela.</p>
            </div>
          </div>
          <div class="stack-sm" id="custom-roles-list">${customCardsHtml}</div>
        </div>

        <div class="surface surface-pad stack-sm">
          <h2 class="modal-title">Cargos Predefinidos</h2>
          <div class="stack-sm">${builtinCardsHtml}</div>
        </div>
      </div>
    `;

    bindCommonTeamButtons(container);

    container.querySelector('#custom-roles-list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-ract]');
      if (!btn) return;
      const card = btn.closest('.role-card[data-role-id]');
      const roleId = card?.dataset.roleId;
      const roleObj = customRoles.find((x) => x.id === roleId);
      if (!roleObj) return;

      if (btn.dataset.ract === 'edit') {
        openRoleModal(roleObj, () => renderTeamView(container));
      } else if (btn.dataset.ract === 'del') {
        const ok = await confirmDialog('Excluir cargo personalizado', `Deseja remover o cargo "${roleObj.name}"?`, 'Excluir cargo', true);
        if (!ok) return;
        try {
          await apiFetch(`/api/roles/${encodeURIComponent(roleObj.id)}`, { method: 'DELETE' });
          showToast('success', 'Cargo excluído com sucesso.');
          renderTeamView(container);
        } catch (err) {
          showToast('error', err.message);
        }
      }
    });
    return;
  }

  // Colaboradores sub-tab
  const filtered = state.users.filter((u) => {
    if (teamFilterRole === 'all') return true;
    return u.role === teamFilterRole;
  });

  const rowsHtml = filtered.map((u) => {
    const p = prodMap.get(u.id);
    const assigned = Array.isArray(u.assigned_forms) ? u.assigned_forms : [];
    const restricted = u.is_project_restricted !== undefined ? u.is_project_restricted : isRoleProjectRestricted(u.role);

    let assignedBadgeHtml = '';
    if (restricted) {
      if (assigned.length > 0) {
        const names = assigned.map((a) => a.form_title).slice(0, 2).join(', ');
        const extra = assigned.length > 2 ? ` +${assigned.length - 2}` : '';
        assignedBadgeHtml = `<div><span class="badge badge-ok">${assigned.length} liberado(s)</span><div class="cell-sub">${escapeHtml(names + extra)}</div></div>`;
      } else {
        assignedBadgeHtml = '<span class="badge badge-warn">Nenhum marcado (sem acesso)</span>';
      }
    } else {
      assignedBadgeHtml = '<span class="badge badge-muted">Visão global</span>';
    }

    return `
      <tr data-user-id="${escapeHtml(u.id)}">
        <td>
          <div class="cell-title">${escapeHtml(cleanResearcherName(u.name))}</div>
          <div class="cell-sub cell-mono">@${escapeHtml(u.username || u.id)}${u.email ? ` · ${escapeHtml(u.email)}` : ' · sem e-mail'}</div>
        </td>
        <td><span class="badge badge-muted">${escapeHtml(roleLabel(u.role, u.role_name))}</span></td>
        <td>${assignedBadgeHtml}</td>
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

  const customFilterPills = customRoles.map((cr) =>
    `<button type="button" class="pill-btn ${teamFilterRole === cr.id ? 'active' : ''}" data-trole="${escapeHtml(cr.id)}">${escapeHtml(cr.name)}</button>`
  ).join('');

  container.innerHTML = `
    ${headHtml}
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
              ${customFilterPills}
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
            <tbody id="team-tbody">${rowsHtml || '<tr><td colspan="5" class="text-center text-muted">Nenhum colaborador neste filtro.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  bindCommonTeamButtons(container);

  container.querySelectorAll('.pill-btn[data-trole]').forEach((b) => {
    b.addEventListener('click', () => {
      teamFilterRole = b.dataset.trole;
      renderTeamView(container);
    });
  });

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
                <p class="text-xs text-muted">Isolamento ativo: este celular enxergará <strong>somente</strong> as pesquisas marcadas e implantadas para este colaborador.</p>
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

function bindCommonTeamButtons(container) {
  container.querySelectorAll('.pill-btn[data-tsub]').forEach((b) => {
    b.addEventListener('click', () => {
      teamSubTab = b.dataset.tsub;
      renderTeamView(container);
    });
  });

  container.querySelector('#btn-admin-backup')?.addEventListener('click', () => {
    openBackupAndStorageModal(() => renderTeamView(container), 'backups');
  });

  container.querySelector('#btn-new-custom-role')?.addEventListener('click', () => {
    openRoleModal(null, () => {
      teamSubTab = 'roles';
      renderTeamView(container);
    });
  });

  container.querySelector('#btn-add-member')?.addEventListener('click', () => {
    openUserModal(null, () => {
      teamSubTab = 'members';
      renderTeamView(container);
    });
  });
}

function openRoleModal(existingRole, onDone) {
  const isEdit = Boolean(existingRole);
  const catalog = state.roles.permissionCatalog || [];
  const activeCaps = new Set(existingRole && Array.isArray(existingRole.capabilities) ? existingRole.capabilities : ['submit_interviews']);

  const groups = new Map();
  catalog.forEach((p) => {
    const g = p.group || 'Permissões';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(p);
  });

  const groupsHtml = Array.from(groups.entries()).map(([groupName, perms]) => `
    <div class="perm-group-box">
      <div class="perm-group-title">${escapeHtml(groupName)}</div>
      <div class="role-perm-grid">
        ${perms.map((p) => `
          <label class="check-item">
            <input type="checkbox" class="role-cap-cb" value="${escapeHtml(p.id)}" ${activeCaps.has(p.id) ? 'checked' : ''}>
            <span>
              <span class="check-title">${escapeHtml(p.label)}</span>
              <span class="check-sub">${escapeHtml(p.desc)}</span>
            </span>
          </label>
        `).join('')}
      </div>
    </div>
  `).join('');

  openModal({
    title: isEdit ? `Editar Cargo · ${existingRole.name}` : 'Criar Novo Cargo Personalizado',
    wide: true,
    bodyHtml: `
      <form id="role-modal-form" class="stack-sm">
        <div id="role-dup-warning" class="auth-error is-hidden" role="alert"></div>
        <div class="grid-2">
          <div class="field field-inline">
            <label class="field-label" for="r-name">Nome do cargo *</label>
            <input id="r-name" type="text" class="input" value="${escapeHtml(existingRole ? existingRole.name : '')}" placeholder="Ex: Supervisor Regional Interior" required>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="r-desc">Descrição rápida (opcional)</label>
            <input id="r-desc" type="text" class="input" value="${escapeHtml(existingRole ? (existingRole.description || '') : '')}" placeholder="Ex: Audita áudios apenas das cidades atribuídas">
          </div>
        </div>

        <div id="role-isolation-hint" class="role-hint-banner"></div>

        <div class="stack-sm">${groupsHtml}</div>
      </form>
    `,
    onMount: (bodyEl) => {
      const nameIn = bodyEl.querySelector('#r-name');
      const warnEl = bodyEl.querySelector('#role-dup-warning');
      const hintEl = bodyEl.querySelector('#role-isolation-hint');
      const getCb = (id) => bodyEl.querySelector(`.role-cap-cb[value="${id}"]`);

      const syncLogicalDependencies = (changedId = '') => {
        const cbViewProj = getCb('view_projects');
        const cbViewAll = getCb('view_all_projects');
        const cbReports = getCb('view_reports');
        const cbAudit = getCb('audit_interviews');
        const cbExport = getCb('export_data');
        const cbBuild = getCb('build_forms');
        const cbManageForms = getCb('manage_forms');
        const cbOdk = getCb('manage_odk');

        if (changedId === 'view_projects' && cbViewProj && !cbViewProj.checked) {
          [cbViewAll, cbReports, cbAudit, cbExport, cbBuild, cbManageForms, cbOdk].forEach((c) => { if (c) c.checked = false; });
        } else if (changedId === 'view_reports' && cbReports && !cbReports.checked) {
          [cbAudit, cbExport].forEach((c) => { if (c) c.checked = false; });
        } else if (changedId === 'build_forms' && cbBuild && !cbBuild.checked) {
          if (cbManageForms) cbManageForms.checked = false;
        } else {
          if (cbManageForms?.checked && cbBuild) cbBuild.checked = true;
          if ((cbAudit?.checked || cbExport?.checked) && cbReports) cbReports.checked = true;
          if ([cbViewAll, cbReports, cbAudit, cbExport, cbBuild, cbManageForms, cbOdk].some((c) => c?.checked) && cbViewProj) {
            cbViewProj.checked = true;
          }
        }

        if (hintEl) {
          if (cbViewAll?.checked) {
            hintEl.textContent = 'Visão Global marcada: colaboradores com este cargo verão todos os projetos da plataforma.';
          } else {
            hintEl.textContent = 'Isolamento por Pesquisa ativo: colaboradores com este cargo verão SOMENTE os projetos marcados e implantados no cadastro deles.';
          }
        }
      };

      const checkDuplicateRoleName = () => {
        const typed = String(nameIn?.value || '').trim();
        const cmp = normalizeRoleCmp(typed);
        if (!warnEl) return false;
        if (!cmp) {
          warnEl.classList.add('is-hidden');
          return false;
        }
        if (RESERVED_ROLE_NAMES.has(cmp)) {
          warnEl.textContent = `O cargo "${typed}" já existe como cargo padrão do sistema. Diferencie o nome (ex: "${typed} Regional") para evitar duplicidade.`;
          warnEl.classList.remove('is-hidden');
          return true;
        }
        const dupCustom = (state.roles.customRoles || []).find(
          (c) => (!isEdit || c.id !== existingRole.id) && normalizeRoleCmp(c.name) === cmp
        );
        if (dupCustom) {
          warnEl.textContent = `Já existe um cargo personalizado chamado "${dupCustom.name}". Não é permitido duplicar nomes de cargos.`;
          warnEl.classList.remove('is-hidden');
          return true;
        }
        warnEl.classList.add('is-hidden');
        return false;
      };

      nameIn?.addEventListener('input', checkDuplicateRoleName);
      bodyEl.querySelectorAll('.role-cap-cb').forEach((cb) => {
        cb.addEventListener('change', () => syncLogicalDependencies(cb.value));
      });
      syncLogicalDependencies();
    },
    buttons: [
      { label: 'Cancelar', variant: 'btn-ghost' },
      {
        label: isEdit ? 'Salvar permissões' : 'Criar cargo',
        variant: 'btn-primary',
        onClick: async () => {
          const name = document.getElementById('r-name')?.value.trim() || '';
          const description = document.getElementById('r-desc')?.value.trim() || '';
          const capabilities = Array.from(document.querySelectorAll('.role-cap-cb:checked')).map((c) => c.value);

          if (name.length < 2) {
            showToast('warning', 'Informe o nome do cargo.');
            return;
          }
          if (capabilities.length === 0) {
            showToast('warning', 'Selecione pelo menos uma permissão de acesso.');
            return;
          }
          try {
            if (isEdit) {
              await apiFetch(`/api/roles/${encodeURIComponent(existingRole.id)}`, {
                method: 'PUT',
                body: JSON.stringify({ name, description, capabilities })
              });
              showToast('success', `Cargo "${name}" atualizado.`);
            } else {
              await apiFetch('/api/roles', {
                method: 'POST',
                body: JSON.stringify({ name, description, capabilities })
              });
              showToast('success', `Cargo "${name}" criado com sucesso.`);
            }
            closeModal();
            if (typeof onDone === 'function') onDone();
          } catch (err) {
            showToast('error', err.message);
          }
        }
      }
    ]
  });
}

function toUsernameSlug(text) {
  return slugifyVarId(text, 'pesquisador').replace(/_/g, '.');
}

function openUserModal(existingUser, onDone) {
  const isEdit = Boolean(existingUser);
  const builtinOpts = [
    ['Researcher', 'Pesquisador de Campo'],
    ['Supervisor', 'Supervisor de Campo'],
    ['Analyst', 'Analista Estatístico'],
    ['Coordinator', 'Coordenador de Pesquisas'],
    ...(isAdminRole() ? [['Admin', 'Administrador']] : [])
  ].map(([v, lbl]) => `<option value="${v}" ${(existingUser ? existingUser.role === v : v === 'Researcher') ? 'selected' : ''}>${lbl}</option>`).join('');

  const customRoles = state.roles.customRoles || [];
  const customOptGroup = customRoles.length > 0
    ? `<optgroup label="Cargos Personalizados">${customRoles.map((r) => `<option value="${escapeHtml(r.id)}" ${existingUser && existingUser.role === r.id ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('')}</optgroup>`
    : '';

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
        <span class="check-sub">${f.status === 'published' ? 'Implantado (liberado p/ coleta)' : 'Rascunho (aguardando implantação)'}</span>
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
            <select id="u-role" class="select">${builtinOpts}${customOptGroup}</select>
          </div>
        </div>

        <div class="grid-2">
          <div class="field field-inline">
            <label class="field-label" for="u-phone">WhatsApp / Telefone (opcional)</label>
            <input id="u-phone" type="text" class="input" value="${escapeHtml(existingUser ? (existingUser.phone || '') : '')}" placeholder="(92) 99999-0000">
          </div>
          <div class="field field-inline">
            <label class="field-label" for="u-email">E-mail (opcional — dispensado p/ campo)</label>
            <input id="u-email" type="email" class="input" value="${escapeHtml(existingUser ? (existingUser.email || '') : '')}" placeholder="opcional@empresa.com">
          </div>
        </div>

        <div class="field field-inline">
          <label class="field-label">Projetos liberados para este colaborador</label>
          <div id="u-proj-rule-banner" class="role-hint-banner"></div>
          <div class="stack-xs">${projectCheckboxes || '<span class="text-xs text-muted">Nenhum projeto cadastrado ainda.</span>'}</div>
        </div>
      </form>
    `,
    onMount: (bodyEl) => {
      const nameIn = bodyEl.querySelector('#u-name');
      const userIn = bodyEl.querySelector('#u-username');
      const passIn = bodyEl.querySelector('#u-pass');
      const roleSel = bodyEl.querySelector('#u-role');
      const warnEl = bodyEl.querySelector('#u-dup-warning');
      const ruleBanner = bodyEl.querySelector('#u-proj-rule-banner');
      let manualUserEdited = isEdit && Boolean(existingUser?.username);

      const updateRoleIsolationBanner = () => {
        if (!ruleBanner || !roleSel) return;
        const restricted = isRoleProjectRestricted(roleSel.value);
        if (restricted) {
          ruleBanner.textContent = 'Trava de segurança ativa: marque abaixo o(s) projeto(s) deste colaborador. Se nenhum estiver marcado (ou enquanto estiver em Rascunho), ele ficará sem acesso a nenhum questionário.';
        } else {
          ruleBanner.textContent = 'Este cargo possui visão global de todos os projetos. Para limitar a uma cidade/pesquisa específica, escolha "Pesquisador de Campo" ou crie um Cargo Personalizado sem visão global.';
        }
      };

      roleSel?.addEventListener('change', updateRoleIsolationBanner);
      updateRoleIsolationBanner();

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
            warnEl.textContent = `Atenção: já existe um colaborador chamado "${dup.name}" (@${dup.username}). Adicione sobrenome ou área (ex: "${cleanTyped} - Interior") para não confundir nos relatórios.`;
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
              showToast('success', `Colaborador "${username}" pronto para acesso.`);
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
