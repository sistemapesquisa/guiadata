import { state } from '../core/state.js';
import { apiFetch } from '../core/api.js';
import {
  escapeHtml,
  cleanResearcherName,
  canBuildForms,
  canViewReports,
  formatDateShort,
  openModal,
  closeModal,
  confirmDialog,
  showToast
} from '../core/ui.js';
import { renderQrSvg, encodeOdkQrPayload } from '../core/qrcode.js';
import { openBackupAndStorageModal } from './backups.js';

export async function loadForms() {
  const forms = await apiFetch('/api/forms');
  state.forms = Array.isArray(forms) ? forms : [];

  const total = state.forms.length;
  const pub = state.forms.filter((f) => f.status === 'published').length;
  const draft = state.forms.filter((f) => f.status === 'draft').length;
  const arch = state.forms.filter((f) => f.status === 'archived').length;

  const setTxt = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(v);
  };
  setTxt('nav-projects-count', total);
  setTxt('sb-cnt-all', total);
  setTxt('sb-cnt-pub', pub);
  setTxt('sb-cnt-draft', draft);
  setTxt('sb-cnt-arch', arch);

  return state.forms;
}

export function statusBadgeHtml(status) {
  if (status === 'published') return '<span class="badge badge-ok">Implantado</span>';
  if (status === 'archived') return '<span class="badge badge-muted">Arquivado</span>';
  return '<span class="badge badge-warn">Rascunho</span>';
}

function getQuotaTargetTotal(form) {
  const quotas = (form.settings && Array.isArray(form.settings.quotas)) ? form.settings.quotas : [];
  if (quotas.length === 0) return 0;
  const byQuestion = new Map();
  quotas.forEach((q) => {
    const qId = q.question_id || q.variable || 'geral';
    byQuestion.set(qId, (byQuestion.get(qId) || 0) + Number(q.target_count || q.limit || 0));
  });
  let maxGroupTarget = 0;
  byQuestion.forEach((val) => {
    if (val > maxGroupTarget) maxGroupTarget = val;
  });
  return maxGroupTarget;
}

function syncSidebarStatusButtons() {
  document.querySelectorAll('.status-rail-btn[data-sb-status]').forEach((b) => {
    b.classList.toggle('active', b.dataset.sbStatus === state.projectsFilterStatus);
  });
}

export async function renderProjectsView(container, navActions) {
  const canEdit = canBuildForms();
  const canSeeReports = canViewReports();
  syncSidebarStatusButtons();

  const projectStatsMap = new Map();
  let totalCollections = 0;
  if (state.forms.length > 0 && canSeeReports) {
    await Promise.all(
      state.forms.map(async (f) => {
        try {
          const res = await apiFetch(`/api/interviews?form_id=${encodeURIComponent(f.id)}&page=1&limit=1`);
          const n = Number(res.summary ? res.summary.total : (res.total || 0));
          projectStatsMap.set(f.id, n);
          totalCollections += n;
        } catch {
          projectStatsMap.set(f.id, 0);
        }
      })
    );
  }

  const publishedCount = state.forms.filter((f) => f.status === 'published').length;
  const draftCount = state.forms.filter((f) => f.status === 'draft').length;
  const archivedCount = state.forms.filter((f) => f.status === 'archived').length;

  const filtered = state.forms.filter((f) => {
    if (state.projectsFilterStatus !== 'all' && f.status !== state.projectsFilterStatus) return false;
    if (state.projectsSearch) {
      const q = state.projectsSearch.toLowerCase();
      return String(f.title || '').toLowerCase().includes(q) || String(f.id || '').toLowerCase().includes(q);
    }
    return true;
  });

  const validIdsSet = new Set(filtered.map((f) => f.id));
  state.projectsSelectedIds = (state.projectsSelectedIds || []).filter((id) => validIdsSet.has(id));
  const selectedSet = new Set(state.projectsSelectedIds);
  const allChecked = filtered.length > 0 && filtered.every((f) => selectedSet.has(f.id));

  const rowsHtml = filtered.map((f) => {
    const count = projectStatsMap.get(f.id) ?? 0;
    const target = getQuotaTargetTotal(f);
    const pct = target > 0 ? Math.min(100, Math.round((count / target) * 100)) : 0;
    const varCount = Array.isArray(f.questions) ? f.questions.length : 0;

    return `
      <tr data-form-id="${escapeHtml(f.id)}">
        <td>
          <input type="checkbox" class="proj-row-cb" value="${escapeHtml(f.id)}" ${selectedSet.has(f.id) ? 'checked' : ''} aria-label="Selecionar ${escapeHtml(f.title)}">
        </td>
        <td class="row-link" data-act="open-summary">
          <div class="cell-title">${escapeHtml(f.title)}</div>
          <div class="cell-sub">Versão ${escapeHtml(f.version || 1)} · ${varCount} pergunta(s)</div>
        </td>
        <td>${statusBadgeHtml(f.status)}</td>
        <td class="progress-cell">
          <div class="progress-meta">
            <span>${target > 0 ? `${count} / ${target}` : `${count} coletas`}</span>
            ${target > 0 ? `<span class="text-muted">${pct}%</span>` : ''}
          </div>
          ${target > 0 ? `<progress class="gd-progress ${pct >= 100 ? 'is-done' : ''}" value="${pct}" max="100"></progress>` : ''}
        </td>
        <td class="text-muted">${formatDateShort(f.updated_at)}</td>
        <td>
          <div class="row-nowrap">
            <button type="button" class="btn btn-sm btn-primary" data-act="open-summary">Abrir</button>
            ${canEdit ? `<button type="button" class="btn btn-sm" data-act="build">Formulário</button>` : ''}
            ${canSeeReports ? `<button type="button" class="btn btn-sm" data-act="map">Mapa</button>` : ''}
            ${canEdit ? `<button type="button" class="btn btn-sm btn-ghost" data-act="more" title="Mais opções">···</button>` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Meus Projetos</h1>
        <p class="page-subtitle">Selecione um projeto para editar perguntas, acompanhar o mapa ou exportar o Excel com links de áudio.</p>
      </div>
      <div class="page-head-actions">
        <button type="button" class="btn" id="btn-odk-connect"><i class="fa-solid fa-qrcode" aria-hidden="true"></i> Conectar Celulares (QR)</button>
        ${canEdit ? `<button type="button" class="btn" id="btn-open-backups"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Backups &amp; Espaço</button>` : ''}
        ${canEdit ? `<button type="button" class="btn" id="btn-import-xls"><i class="fa-solid fa-file-import" aria-hidden="true"></i> Importar Planilha</button>` : ''}
        ${canEdit ? `<button type="button" class="btn btn-primary" id="btn-new-project"><i class="fa-solid fa-plus" aria-hidden="true"></i> Novo Projeto</button>` : ''}
      </div>
    </div>

    <div class="section-stack">
      <div class="stats-row">
        <div class="stat-tile">
          <div class="stat-label">Em Campo (Implantados)</div>
          <div class="stat-value text-ok">${publishedCount}</div>
          <div class="stat-sub">Liberados no ODK Collect</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Em Edição (Rascunhos)</div>
          <div class="stat-value">${draftCount}</div>
          <div class="stat-sub">Aguardando implantação</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Arquivados</div>
          <div class="stat-value">${archivedCount}</div>
          <div class="stat-sub">Pesquisas encerradas</div>
        </div>
        <div class="stat-tile">
          <div class="stat-label">Entrevistas Coletadas</div>
          <div class="stat-value text-accent">${totalCollections}</div>
          <div class="stat-sub">Total registrado na base</div>
        </div>
      </div>

      ${selectedSet.size > 0 && canEdit ? `
        <div class="batch-bar">
          <span class="text-sm fw-600">${selectedSet.size} projeto(s) selecionado(s)</span>
          <div class="row-gap-sm">
            <button type="button" class="btn btn-sm" id="btn-batch-archive">Arquivar selecionados</button>
            <button type="button" class="btn btn-sm btn-danger-ghost" id="btn-batch-delete">Excluir selecionados</button>
          </div>
        </div>
      ` : ''}

      <div class="surface">
        <div class="surface-pad">
          <div class="toolbar">
            <div class="pill-group" role="group" aria-label="Filtrar por status">
              <button type="button" class="pill-btn ${state.projectsFilterStatus === 'all' ? 'active' : ''}" data-status="all">Todos (${state.forms.length})</button>
              <button type="button" class="pill-btn ${state.projectsFilterStatus === 'published' ? 'active' : ''}" data-status="published">Implantados (${publishedCount})</button>
              <button type="button" class="pill-btn ${state.projectsFilterStatus === 'draft' ? 'active' : ''}" data-status="draft">Rascunhos (${draftCount})</button>
              <button type="button" class="pill-btn ${state.projectsFilterStatus === 'archived' ? 'active' : ''}" data-status="archived">Arquivados (${archivedCount})</button>
            </div>
            <div class="search-field">
              <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
              <input id="proj-search-input" type="search" class="input" placeholder="Buscar projeto..." value="${escapeHtml(state.projectsSearch)}">
            </div>
          </div>
        </div>

        ${filtered.length > 0 ? `
          <div class="table-scroll">
            <table class="table">
              <thead>
                <tr>
                  <th><input type="checkbox" id="proj-select-all" ${allChecked ? 'checked' : ''} aria-label="Selecionar todos"></th>
                  <th>Nome do Projeto</th>
                  <th>Status</th>
                  <th>Submissões</th>
                  <th>Última Edição</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody id="projects-tbody">${rowsHtml}</tbody>
            </table>
          </div>
        ` : `
          <div class="empty-box">
            <h3>Nenhum projeto encontrado</h3>
            <p class="text-sm">Ajuste a busca ou clique em <strong>Novo Projeto</strong> para começar uma pesquisa.</p>
          </div>
        `}
      </div>
    </div>
  `;

  container.querySelectorAll('.pill-btn[data-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.projectsFilterStatus = btn.dataset.status;
      renderProjectsView(container, navActions);
    });
  });

  container.querySelector('#proj-search-input')?.addEventListener('input', (e) => {
    state.projectsSearch = e.target.value;
    const topSearch = document.getElementById('topbar-search-input');
    if (topSearch && topSearch.value !== state.projectsSearch) topSearch.value = state.projectsSearch;
    renderProjectsView(container, navActions);
  });

  container.querySelector('#proj-select-all')?.addEventListener('change', (e) => {
    state.projectsSelectedIds = e.target.checked ? filtered.map((f) => f.id) : [];
    renderProjectsView(container, navActions);
  });

  container.querySelector('#btn-batch-archive')?.addEventListener('click', async () => {
    for (const id of state.projectsSelectedIds) {
      await apiFetch(`/api/forms/${encodeURIComponent(id)}/archive`, { method: 'PATCH' }).catch(() => {});
    }
    state.projectsSelectedIds = [];
    await loadForms();
    showToast('info', 'Projetos selecionados arquivados.');
    renderProjectsView(container, navActions);
  });

  container.querySelector('#btn-batch-delete')?.addEventListener('click', async () => {
    const ok = await confirmDialog('Excluir selecionados', `Excluir permanentemente ${state.projectsSelectedIds.length} projeto(s)?`, 'Excluir', true);
    if (!ok) return;
    for (const id of state.projectsSelectedIds) {
      await apiFetch(`/api/forms/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    }
    state.projectsSelectedIds = [];
    await loadForms();
    showToast('success', 'Projetos excluídos.');
    renderProjectsView(container, navActions);
  });

  container.querySelector('#btn-odk-connect')?.addEventListener('click', () => openOdkConnectModal(navActions));
  container.querySelector('#btn-open-backups')?.addEventListener('click', () => openBackupAndStorageModal(() => renderProjectsView(container, navActions)));
  container.querySelector('#btn-import-xls')?.addEventListener('click', () => openImportXlsModal(() => renderProjectsView(container, navActions)));
  container.querySelector('#btn-new-project')?.addEventListener('click', () => openCreateProjectModal(navActions));

  const tbody = container.querySelector('#projects-tbody');
  if (tbody) {
    tbody.addEventListener('change', (e) => {
      const cb = e.target.closest('.proj-row-cb');
      if (!cb) return;
      const set = new Set(state.projectsSelectedIds);
      if (cb.checked) set.add(cb.value);
      else set.delete(cb.value);
      state.projectsSelectedIds = Array.from(set);
      renderProjectsView(container, navActions);
    });

    tbody.addEventListener('click', (e) => {
      const target = e.target.closest('[data-act]');
      if (!target) return;
      const tr = target.closest('tr[data-form-id]');
      const formId = tr ? tr.dataset.formId : null;
      const form = state.forms.find((x) => x.id === formId);
      if (!form) return;

      const act = target.dataset.act;
      if (act === 'open-summary') navActions.openWorkspace(form.id, 'summary');
      else if (act === 'build') navActions.openWorkspace(form.id, 'form');
      else if (act === 'map') {
        state.dataSubTab = 'map';
        navActions.openWorkspace(form.id, 'data');
      } else if (act === 'more') openProjectActionsModal(form, () => renderProjectsView(container, navActions));
    });
  }
}

export async function openOdkConnectModal(navActions = null) {
  let qrData = { payloadJson: { general: { server_url: window.location.origin }, admin: {} }, compressedBase64: '' };
  let isTokenMode = false;
  try {
    if (state.user && state.user.id) {
      const tokRes = await apiFetch('/api/odk/app-user-qr', {
        method: 'POST',
        body: JSON.stringify({ userId: state.user.id, formId: 'all', publicUrl: window.location.origin })
      });
      if (tokRes && tokRes.compressedBase64) {
        qrData = tokRes;
        isTokenMode = true;
      }
    }
    if (!qrData.compressedBase64) {
      qrData = await apiFetch('/api/odk/qr-settings');
    }
  } catch {
    qrData.compressedBase64 = await encodeOdkQrPayload(qrData.payloadJson);
  }

  const serverUrl = qrData.tokenServerUrl || qrData.payloadJson?.general?.server_url || window.location.origin;
  const qrSvg = renderQrSvg(qrData.compressedBase64, 220);

  openModal({
    title: 'Conectar Celular via QR Code',
    wide: true,
    bodyHtml: `
      <div class="qr-setup-grid">
        <div class="odk-qr-box">
          <div class="qr-frame" id="modal-qr-frame">${qrSvg}</div>
          <span class="text-xs text-muted">Escaneie no app ODK Collect (Adicionar projeto &gt; Código QR)</span>
        </div>
        <div class="stack-sm">
          <p class="text-sm text-secondary">${isTokenMode
            ? `Este QR já autentica sua conta (<strong>${escapeHtml(cleanResearcherName(state.user?.name || state.user?.username || 'Campo'))}</strong>) automaticamente sem precisar digitar senha no celular e funciona via 4G/Wi-Fi fora desta rede.`
            : 'Escaneie no ODK Collect e depois informe Usuário e PIN no aparelho.'}</p>
          <div class="field field-inline">
            <label class="field-label" for="odk-url-copy">Endereço de sincronização</label>
            <input id="odk-url-copy" type="text" class="input input-mono" value="${escapeHtml(serverUrl)}" readonly>
          </div>
          <div class="row-gap-sm">
            <button type="button" class="btn btn-sm" id="btn-copy-odk-url"><i class="fa-regular fa-copy" aria-hidden="true"></i> Copiar URL</button>
            ${navActions && state.forms[0] ? `<button type="button" class="btn btn-sm btn-accent" id="btn-config-qr-restr">Ajustar restrições &amp; QR por usuário</button>` : ''}
          </div>
        </div>
      </div>
    `,
    buttons: [{ label: 'Fechar', variant: 'btn-primary' }],
    onMount: (bodyEl) => {
      bodyEl.querySelector('#btn-copy-odk-url')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(serverUrl);
          showToast('success', 'URL copiada.');
        } catch {
          showToast('info', serverUrl);
        }
      });
      bodyEl.querySelector('#btn-config-qr-restr')?.addEventListener('click', () => {
        closeModal();
        const targetId = state.activeProjectId || state.forms[0]?.id;
        if (targetId && navActions) navActions.openWorkspace(targetId, 'collect');
      });
    }
  });
}

export function openCreateProjectModal(navActions) {
  openModal({
    title: 'Novo Projeto',
    bodyHtml: `
      <form id="create-proj-form" class="stack-sm">
        <div class="field">
          <label class="field-label" for="new-proj-title">Nome da pesquisa *</label>
          <input id="new-proj-title" type="text" class="input" placeholder="Ex: Pesquisa Eleitoral — Novembro 2026" required>
        </div>
        <div class="field field-inline">
          <label class="field-label" for="new-proj-desc">Descrição (opcional)</label>
          <textarea id="new-proj-desc" class="textarea" placeholder="Descreva rapidamente o objetivo desta pesquisa..."></textarea>
        </div>
      </form>
    `,
    buttons: [
      { label: 'Cancelar', variant: 'btn-ghost' },
      {
        label: 'Criar e abrir construtor',
        variant: 'btn-primary',
        onClick: async () => {
          const titleRaw = document.getElementById('new-proj-title')?.value || '';
          const title = titleRaw.replace(/\s+/g, ' ').trim();
          const description = document.getElementById('new-proj-desc')?.value.trim() || '';
          if (!title) {
            showToast('warning', 'Informe o nome da pesquisa.');
            return;
          }
          const dupProj = (state.forms || []).find((x) => String(x.title || '').trim().toLowerCase() === title.toLowerCase());
          if (dupProj) {
            showToast('warning', `Já existe um projeto chamado "${dupProj.title}". Escolha um nome diferente para facilitar a identificação.`);
            return;
          }
          try {
            const res = await apiFetch('/api/forms', {
              method: 'POST',
              body: JSON.stringify({
                title,
                status: 'draft',
                questions: [
                  {
                    id: 'q_1',
                    text: 'Qual sua avaliação geral?',
                    type: 'select_one',
                    required: true,
                    options: [
                      { name: 'op_1', label: 'Ótima' },
                      { name: 'op_2', label: 'Boa' },
                      { name: 'op_3', label: 'Regular' }
                    ]
                  }
                ],
                settings: {
                  description,
                  form_layout: 'pages',
                  audit_audio: false,
                  audit_location: false,
                  collect_metadata: true,
                  metadata: { start: true, end: true, today: true, deviceid: true }
                }
              })
            });
            await loadForms();
            closeModal();
            showToast('success', 'Projeto criado.');
            navActions.openWorkspace(res.form.id, 'form', res.form);
          } catch (err) {
            showToast('error', err.message);
          }
        }
      }
    ]
  });
}

function openImportXlsModal(onDone) {
  openModal({
    title: 'Importar Planilha (.xlsx)',
    bodyHtml: `
      <div class="stack-sm">
        <p class="text-sm text-secondary">Selecione uma planilha Excel (.xlsx) com as perguntas e opções do questionário.</p>
        <div class="field">
          <label class="field-label" for="xls-file-input">Arquivo .xlsx</label>
          <input id="xls-file-input" type="file" accept=".xlsx,.xls" class="input">
        </div>
      </div>
    `,
    buttons: [
      { label: 'Cancelar', variant: 'btn-ghost' },
      {
        label: 'Importar',
        variant: 'btn-primary',
        onClick: async () => {
          const input = document.getElementById('xls-file-input');
          const file = input && input.files ? input.files[0] : null;
          if (!file) {
            showToast('warning', 'Selecione um arquivo Excel (.xlsx).');
            return;
          }
          try {
            if (typeof window.XLSX === 'object') {
              const buf = await file.arrayBuffer();
              const wb = window.XLSX.read(buf, { type: 'array' });
              const surveySheet = wb.Sheets.survey || wb.Sheets[wb.SheetNames[0]];
              const choicesSheet = wb.Sheets.choices;
              const settingsSheet = wb.Sheets.settings;
              const payload = {
                title: file.name.replace(/\.(xlsx|xls)$/i, ''),
                survey: surveySheet ? window.XLSX.utils.sheet_to_json(surveySheet) : [],
                choices: choicesSheet ? window.XLSX.utils.sheet_to_json(choicesSheet) : [],
                settings: settingsSheet ? window.XLSX.utils.sheet_to_json(settingsSheet) : []
              };
              await apiFetch('/api/forms/upload-xlsform', { method: 'POST', body: JSON.stringify(payload) });
            } else {
              const fd = new FormData();
              fd.append('file', file);
              await apiFetch('/api/forms/upload-xlsform', { method: 'POST', body: fd });
            }
            await loadForms();
            closeModal();
            showToast('success', 'Planilha importada como rascunho.');
            onDone();
          } catch (err) {
            showToast('error', err.message);
          }
        }
      }
    ]
  });
}

function openRenameProjectModal(form, onRefresh) {
  openModal({
    title: 'Editar Nome e Descrição do Projeto',
    bodyHtml: `
      <div class="stack-sm">
        <div class="field field-inline">
          <label class="field-label" for="ren-proj-title">Nome do projeto *</label>
          <input id="ren-proj-title" type="text" class="input" value="${escapeHtml(form.title || '')}" required>
        </div>
        <div class="field field-inline">
          <label class="field-label" for="ren-proj-desc">Descrição (opcional)</label>
          <textarea id="ren-proj-desc" class="textarea">${escapeHtml(form.settings?.description || '')}</textarea>
        </div>
      </div>
    `,
    buttons: [
      { label: 'Cancelar', variant: 'btn-ghost' },
      {
        label: 'Salvar alterações',
        variant: 'btn-primary',
        onClick: async () => {
          const nextTitle = (document.getElementById('ren-proj-title')?.value || '').replace(/\s+/g, ' ').trim();
          const nextDesc = document.getElementById('ren-proj-desc')?.value.trim() || '';
          if (!nextTitle) return showToast('warning', 'Informe o nome do projeto.');
          const dup = (state.forms || []).find((x) => x.id !== form.id && String(x.title || '').trim().toLowerCase() === nextTitle.toLowerCase());
          if (dup) return showToast('warning', `Já existe outro projeto chamado "${dup.title}".`);
          try {
            await apiFetch('/api/forms', {
              method: 'POST',
              body: JSON.stringify({
                id: form.id,
                title: nextTitle,
                status: form.status,
                version: form.version,
                questions: form.questions || [],
                settings: { ...(form.settings || {}), description: nextDesc }
              })
            });
            await loadForms();
            closeModal();
            showToast('success', 'Nome e descrição atualizados.');
            onRefresh();
          } catch (err) {
            showToast('error', err.message);
          }
        }
      }
    ]
  });
}

function openProjectActionsModal(form, onRefresh) {
  openModal({
    title: form.title,
    bodyHtml: `
      <div class="stack-sm">
        <p class="text-sm text-secondary cell-mono">Código: ${escapeHtml(form.id)} · Versão ${escapeHtml(form.version || 1)}</p>
        <div class="stack-xs">
          <button type="button" class="btn" data-op="rename">Renomear projeto / editar descrição</button>
          ${form.status !== 'published' ? `<button type="button" class="btn btn-primary" data-op="publish">Implantar projeto em campo</button>` : ''}
          ${form.status === 'published' ? `<button type="button" class="btn" data-op="new-version">Criar nova versão (Rascunho)</button>` : ''}
          <button type="button" class="btn" data-op="audio-space">Liberar espaço de áudios deste projeto</button>
          ${form.status !== 'archived' ? `<button type="button" class="btn" data-op="archive">Arquivar projeto</button>` : `<button type="button" class="btn" data-op="unarchive">Reativar projeto</button>`}
          <button type="button" class="btn btn-danger-ghost" data-op="delete">Excluir projeto</button>
        </div>
      </div>
    `,
    buttons: [{ label: 'Fechar', variant: 'btn-ghost' }],
    onMount: (bodyEl) => {
      bodyEl.addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-op]');
        if (!b) return;
        const op = b.dataset.op;
        try {
          if (op === 'rename') {
            closeModal();
            openRenameProjectModal(form, onRefresh);
            return;
          }
          if (op === 'audio-space') {
            closeModal();
            openBackupAndStorageModal(onRefresh, 'storage', form.id);
            return;
          }
          if (op === 'publish') {
            await apiFetch(`/api/forms/${encodeURIComponent(form.id)}/publish`, { method: 'POST' });
            showToast('success', 'Projeto implantado.');
          } else if (op === 'new-version') {
            const res = await apiFetch(`/api/forms/${encodeURIComponent(form.id)}/new-version`, { method: 'POST' });
            showToast('success', `Nova versão V${res.version} criada.`);
          } else if (op === 'archive') {
            await apiFetch(`/api/forms/${encodeURIComponent(form.id)}/archive`, { method: 'PATCH' });
            showToast('info', 'Projeto arquivado.');
          } else if (op === 'unarchive') {
            await apiFetch(`/api/forms/${encodeURIComponent(form.id)}/unarchive`, { method: 'PATCH' });
            showToast('success', 'Projeto reativado.');
          } else if (op === 'delete') {
            closeModal();
            const ok = await confirmDialog('Excluir projeto', `Confirma excluir "${form.title}"? Caso existam entrevistas, um ponto automático de segurança será salvo em Backups antes da remoção.`, 'Excluir projeto', true);
            if (!ok) return;
            await apiFetch(`/api/forms/${encodeURIComponent(form.id)}`, { method: 'DELETE' });
            showToast('success', 'Projeto removido (cópia de segurança preservada em Backups).');
          }
          closeModal();
          await loadForms();
          onRefresh();
        } catch (err) {
          showToast('error', err.message);
        }
      });
    }
  });
}
