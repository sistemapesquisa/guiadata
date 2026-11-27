import { state } from '../core/state.js';
import { apiFetch, apiDownload } from '../core/api.js';
import {
  escapeHtml,
  formatDateTime,
  isAdminRole,
  openModal,
  closeModal,
  confirmDialog,
  showToast
} from '../core/ui.js';
import { loadForms } from './projects.js';

function formatBytesPtBr(bytes) {
  const b = Number(bytes || 0);
  if (b <= 0) return '0 KB';
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(2)} MB`;
}

function triggerLabelPt(type) {
  if (type === 'auto_pre_delete') return 'Automático (antes de excluir)';
  if (type === 'auto_pre_restore') return 'Automático (antes de restaurar)';
  return 'Salvo manualmente';
}

export async function openBackupAndStorageModal(onDataChanged = null, initialTab = 'backups', preselectedFormId = 'all') {
  let activeTab = initialTab === 'storage' ? 'storage' : 'backups';
  let uploadedBackupObj = null;
  let uploadedFileName = '';

  const renderModalContent = async () => {
    const [snapsRes, storageRes] = await Promise.all([
      apiFetch('/api/backup/snapshots').catch(() => ({ snapshots: [] })),
      apiFetch('/api/storage/summary').catch(() => ({
        totalInterviews: 0,
        totalAudioCount: 0,
        totalAudioBytes: 0,
        totalPhotoCount: 0,
        totalPhotoBytes: 0,
        snapshotsCount: 0,
        projects: []
      }))
    ]);

    const snapshots = Array.isArray(snapsRes.snapshots) ? snapsRes.snapshots : [];
    const projects = Array.isArray(storageRes.projects) ? storageRes.projects : [];

    const tabsHtml = `
      <div class="tabs-bar">
        <button type="button" class="tab-link ${activeTab === 'backups' ? 'active' : ''}" data-bstab="backups">
          <i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Cópias de Segurança &amp; Recuperação (${snapshots.length})
        </button>
        <button type="button" class="tab-link ${activeTab === 'storage' ? 'active' : ''}" data-bstab="storage">
          <i class="fa-solid fa-broom" aria-hidden="true"></i> Espaço &amp; Limpeza de Áudios (${storageRes.totalAudioCount || 0})
        </button>
      </div>
    `;

    let innerHtml = '';

    if (activeTab === 'backups') {
      const snapRows = snapshots.map((s) => `
        <tr data-snap-id="${escapeHtml(s.id)}">
          <td>
            <div class="cell-title">${escapeHtml(s.label)}</div>
            <div class="cell-sub">${formatDateTime(s.created_at)} · ${escapeHtml(triggerLabelPt(s.trigger_type))}</div>
          </td>
          <td class="text-sm">${s.forms_count} projeto(s) · ${s.interviews_count} entrevista(s)</td>
          <td class="cell-mono text-xs text-muted">${formatBytesPtBr(s.size_bytes)}</td>
          <td>
            <div class="row-nowrap">
              <button type="button" class="btn btn-sm btn-primary" data-sact="restore">Restaurar</button>
              <button type="button" class="btn btn-sm" data-sact="download" title="Baixar este ponto para o computador">Baixar</button>
              <button type="button" class="btn-icon" data-sact="delete" title="Apagar este ponto antigo"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
            </div>
          </td>
        </tr>
      `).join('');

      const uploadedForms = uploadedBackupObj && Array.isArray(uploadedBackupObj.forms) ? uploadedBackupObj.forms : [];
      const uploadedInts = uploadedBackupObj
        ? (Array.isArray(uploadedBackupObj.interviews) ? uploadedBackupObj.interviews : (Array.isArray(uploadedBackupObj.submissions) ? uploadedBackupObj.submissions : []))
        : [];

      innerHtml = `
        <div class="stack-md">
          <div class="surface surface-pad stack-sm">
            <div class="row-between">
              <div>
                <h3 class="cell-title">1. Salvar ou baixar cópia de segurança agora</h3>
                <p class="text-xs text-secondary">Crie um ponto de restauração rápido dentro do sistema ou salve um arquivo completo no computador.</p>
              </div>
              <div class="row-gap-sm">
                <button type="button" class="btn btn-sm" id="btn-dl-json-bkp"><i class="fa-solid fa-download" aria-hidden="true"></i> Baixar arquivo (.json)</button>
                ${isAdminRole() ? `<button type="button" class="btn btn-sm btn-ghost" id="btn-dl-zip-bkp" title="Pacote complementar"><i class="fa-solid fa-file-zipper" aria-hidden="true"></i> Pacote offline</button>` : ''}
              </div>
            </div>
            <div class="row-nowrap">
              <input id="snap-label-input" type="text" class="input input-sm" placeholder="Identificação opcional (ex: Antes da limpeza de áudios de novembro)">
              <button type="button" class="btn btn-sm btn-primary" id="btn-create-snap"><i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Criar ponto agora</button>
            </div>
          </div>

          <div class="surface surface-pad stack-sm">
            <div>
              <h3 class="cell-title">2. Pontos de restauração salvos no sistema</h3>
              <p class="text-xs text-secondary">O sistema também cria pontos automáticos antes da exclusão de qualquer projeto que possua entrevistas.</p>
            </div>
            ${snapshots.length > 0 ? `
              <div class="table-scroll">
                <table class="table">
                  <thead>
                    <tr><th>Ponto Salvo / Data</th><th>Conteúdo</th><th>Tamanho</th><th>Ações</th></tr>
                  </thead>
                  <tbody id="snaps-tbody">${snapRows}</tbody>
                </table>
              </div>
            ` : '<p class="text-xs text-muted">Nenhum ponto salvo ainda. Clique em "Criar ponto agora" acima para guardar o primeiro.</p>'}
          </div>

          <div class="surface surface-pad stack-sm">
            <div>
              <h3 class="cell-title">3. Recuperar informações de um backup antigo do computador</h3>
              <p class="text-xs text-secondary">Selecione um arquivo <code>.json</code> salvo anteriormente para recuperar tudo ou apenas um projeto específico.</p>
            </div>
            <input id="restore-file-input" type="file" accept=".json,application/json" class="input input-sm">
            ${uploadedBackupObj ? `
              <div class="bkp-preview-box stack-xs">
                <div class="text-sm fw-600">Arquivo lido: ${escapeHtml(uploadedFileName)} (${uploadedForms.length} projeto(s) e ${uploadedInts.length} entrevista(s))</div>
                <div class="grid-2">
                  <div class="field field-inline">
                    <label class="field-label" for="restore-scope-form">O que deseja recuperar?</label>
                    <select id="restore-scope-form" class="select input-sm">
                      <option value="">Todos os projetos deste arquivo (${uploadedForms.length})</option>
                      ${uploadedForms.map((f) => `<option value="${escapeHtml(f.id)}">Apenas: ${escapeHtml(f.title || f.id)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field field-inline">
                    <label class="field-label" for="restore-mode-sel">Como aplicar?</label>
                    <select id="restore-mode-sel" class="select input-sm">
                      <option value="merge">Seguro — recuperar apenas itens ausentes (não apaga dados novos)</option>
                      <option value="replace">Substituir pelos dados exatos deste backup</option>
                    </select>
                  </div>
                </div>
                <div class="row-between">
                  <span class="text-xs text-muted">Suas senhas e acessos de equipe atuais são preservados.</span>
                  <button type="button" class="btn btn-sm btn-primary" id="btn-run-file-restore"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Restaurar agora</button>
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      `;
    } else {
      const projOpts = projects.map((p) =>
        `<option value="${escapeHtml(p.form_id)}" ${preselectedFormId === p.form_id ? 'selected' : ''}>${escapeHtml(p.title)} (${p.audio_count} áudio(s) · ${formatBytesPtBr(p.audio_bytes)})</option>`
      ).join('');

      const projRows = projects.map((p) => `
        <tr>
          <td><div class="cell-title">${escapeHtml(p.title)}</div></td>
          <td class="cell-mono">${p.total_interviews}</td>
          <td class="cell-mono">${p.audio_count} (${p.approved_audio_count} aprov.)</td>
          <td class="cell-mono">${formatBytesPtBr(p.audio_bytes)}</td>
          <td>
            <button type="button" class="btn btn-sm" data-dl-proj-xlsx="${escapeHtml(p.form_id)}"><i class="fa-solid fa-file-excel" aria-hidden="true"></i> Baixar Excel</button>
          </td>
        </tr>
      `).join('');

      innerHtml = `
        <div class="stack-md">
          <div class="stats-row">
            <div class="stat-tile">
              <div class="stat-label">Entrevistas Salvas</div>
              <div class="stat-value">${storageRes.totalInterviews || 0}</div>
              <div class="stat-sub">Respostas preservadas</div>
            </div>
            <div class="stat-tile">
              <div class="stat-label">Gravações de Áudio</div>
              <div class="stat-value text-accent">${storageRes.totalAudioCount || 0}</div>
              <div class="stat-sub">${formatBytesPtBr(storageRes.totalAudioBytes)} ocupados</div>
            </div>
            <div class="stat-tile">
              <div class="stat-label">Fotos Anexadas</div>
              <div class="stat-value">${storageRes.totalPhotoCount || 0}</div>
              <div class="stat-sub">${formatBytesPtBr(storageRes.totalPhotoBytes)} ocupados</div>
            </div>
            <div class="stat-tile">
              <div class="stat-label">Pontos de Backup</div>
              <div class="stat-value text-ok">${storageRes.snapshotsCount || 0}</div>
              <div class="stat-sub">Máx. 15 automáticos</div>
            </div>
          </div>

          <div class="surface surface-pad stack-sm">
            <div>
              <h3 class="cell-title">Limpeza Inteligente de Áudios (Liberar Espaço na Nuvem)</h3>
              <p class="text-xs text-secondary">Remove apenas os arquivos pesados de gravação de voz após a conferência. <strong>Todas as respostas do questionário, coordenadas GPS, nomes de pesquisadores e status continuam 100% intactos.</strong></p>
            </div>
            <div class="grid-2">
              <div class="field field-inline">
                <label class="field-label" for="clean-proj-sel">Projeto alvo</label>
                <select id="clean-proj-sel" class="select input-sm">
                  <option value="all" ${preselectedFormId === 'all' ? 'selected' : ''}>Todos os projetos (${storageRes.totalAudioCount || 0} áudios · ${formatBytesPtBr(storageRes.totalAudioBytes)})</option>
                  ${projOpts}
                </select>
              </div>
              <div class="field field-inline">
                <label class="field-label" for="clean-scope-sel">Quais áudios remover?</label>
                <select id="clean-scope-sel" class="select input-sm">
                  <option value="approved">Apenas de entrevistas já Aprovadas (mantém pendentes)</option>
                  <option value="reviewed">De entrevistas já auditadas (Aprovadas e Rejeitadas)</option>
                  <option value="all_audio">Todos os áudios do projeto selecionado</option>
                </select>
              </div>
            </div>
            <div class="row-between">
              <span class="text-xs text-muted">Dica: baixe a planilha Excel abaixo caso queira guardar o relatório antes da limpeza.</span>
              <button type="button" class="btn btn-sm btn-primary" id="btn-exec-audio-clean"><i class="fa-solid fa-broom" aria-hidden="true"></i> Liberar espaço de áudios</button>
            </div>
          </div>

          ${projects.length > 0 ? `
            <div class="surface">
              <div class="table-scroll">
                <table class="table">
                  <thead>
                    <tr><th>Projeto</th><th>Entrevistas</th><th>Áudios</th><th>Espaço de Áudio</th><th>Planilha</th></tr>
                  </thead>
                  <tbody>${projRows}</tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }

    const bodyHost = document.getElementById('modal-body');
    if (!bodyHost) return;
    bodyHost.innerHTML = `${tabsHtml}${innerHtml}`;
    bindEvents(bodyHost, snapshots);
  };

  const bindEvents = (bodyEl, snapshots) => {
    bodyEl.querySelectorAll('[data-bstab]').forEach((tBtn) => {
      tBtn.addEventListener('click', () => {
        activeTab = tBtn.dataset.bstab;
        renderModalContent();
      });
    });

    bodyEl.querySelector('#btn-dl-json-bkp')?.addEventListener('click', () => {
      const today = new Date().toISOString().slice(0, 10);
      apiDownload('/api/backup/export-json', `GuiaData_Backup_Completo_${today}.json`)
        .then(() => showToast('success', 'Arquivo de backup salvo no computador.'))
        .catch((e) => showToast('error', e.message));
    });

    bodyEl.querySelector('#btn-dl-zip-bkp')?.addEventListener('click', () => {
      apiDownload('/api/backup/pendrive', 'GuiaData_Pacote_Offline.zip')
        .catch((e) => showToast('error', e.message));
    });

    bodyEl.querySelector('#btn-create-snap')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      const label = bodyEl.querySelector('#snap-label-input')?.value.trim() || 'Ponto de restauração manual';
      try {
        await apiFetch('/api/backup/snapshots', { method: 'POST', body: JSON.stringify({ label }) });
        showToast('success', 'Ponto de restauração salvo com sucesso.');
        await renderModalContent();
      } catch (err) {
        showToast('error', err.message);
        btn.disabled = false;
      }
    });

    bodyEl.querySelector('#snaps-tbody')?.addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-sact]');
      if (!b) return;
      const tr = b.closest('tr[data-snap-id]');
      const snapId = tr ? tr.dataset.snapId : '';
      const snap = snapshots.find((x) => x.id === snapId);
      if (!snapId || !snap) return;

      const act = b.dataset.sact;
      if (act === 'download') {
        apiDownload(`/api/backup/snapshots/${encodeURIComponent(snapId)}/download`, `GuiaData_${snapId}.json`)
          .catch((err) => showToast('error', err.message));
      } else if (act === 'delete') {
        try {
          await apiFetch(`/api/backup/snapshots/${encodeURIComponent(snapId)}`, { method: 'DELETE' });
          showToast('info', 'Ponto antigo removido.');
          await renderModalContent();
        } catch (err) {
          showToast('error', err.message);
        }
      } else if (act === 'restore') {
        b.disabled = true;
        try {
          const res = await apiFetch('/api/backup/restore', {
            method: 'POST',
            body: JSON.stringify({ snapshotId: snapId, mode: 'merge' })
          });
          await loadForms();
          showToast('success', res.message || 'Dados recuperados com sucesso.');
          if (typeof onDataChanged === 'function') onDataChanged();
          await renderModalContent();
        } catch (err) {
          showToast('error', err.message);
          b.disabled = false;
        }
      }
    });

    bodyEl.querySelector('#restore-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const txt = await file.text();
        const parsed = JSON.parse(txt);
        if (!parsed || (!Array.isArray(parsed.forms) && !Array.isArray(parsed.interviews) && !Array.isArray(parsed.submissions))) {
          showToast('warning', 'Este arquivo não parece ser uma cópia de segurança válida do GuiaData.');
          return;
        }
        uploadedBackupObj = parsed;
        uploadedFileName = file.name;
        await renderModalContent();
      } catch {
        showToast('error', 'Não foi possível ler este arquivo JSON.');
      }
    });

    bodyEl.querySelector('#btn-run-file-restore')?.addEventListener('click', async (ev) => {
      if (!uploadedBackupObj) return;
      const btn = ev.currentTarget;
      btn.disabled = true;
      const onlyFormId = bodyEl.querySelector('#restore-scope-form')?.value || '';
      const mode = bodyEl.querySelector('#restore-mode-sel')?.value || 'merge';
      try {
        const res = await apiFetch('/api/backup/restore', {
          method: 'POST',
          body: JSON.stringify({ backupData: uploadedBackupObj, mode, onlyFormId })
        });
        uploadedBackupObj = null;
        uploadedFileName = '';
        await loadForms();
        showToast('success', res.message || 'Backup restaurado com sucesso.');
        if (typeof onDataChanged === 'function') onDataChanged();
        await renderModalContent();
      } catch (err) {
        showToast('error', err.message);
        btn.disabled = false;
      }
    });

    bodyEl.querySelectorAll('[data-dl-proj-xlsx]').forEach((b) => {
      b.addEventListener('click', () => {
        const fid = b.dataset.dlProjXlsx;
        apiDownload(`/api/export/${encodeURIComponent(fid)}/xlsx?public_url=${encodeURIComponent(window.location.origin)}`, `GuiaData_${fid}.xlsx`)
          .catch((err) => showToast('error', err.message));
      });
    });

    bodyEl.querySelector('#btn-exec-audio-clean')?.addEventListener('click', async (ev) => {
      const formId = bodyEl.querySelector('#clean-proj-sel')?.value || 'all';
      const scope = bodyEl.querySelector('#clean-scope-sel')?.value || 'approved';
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const res = await apiFetch('/api/storage/cleanup-audio', {
          method: 'POST',
          body: JSON.stringify({ formId, scope })
        });
        showToast(res.cleanedCount > 0 ? 'success' : 'info', res.message);
        if (typeof onDataChanged === 'function') onDataChanged();
        await renderModalContent();
      } catch (err) {
        showToast('error', err.message);
        btn.disabled = false;
      }
    });
  };

  openModal({
    title: 'Central de Cópias de Segurança & Espaço',
    wide: true,
    bodyHtml: '<p class="text-sm text-muted">Carregando informações...</p>',
    buttons: [{ label: 'Fechar', variant: 'btn-ghost' }],
    onMount: () => { renderModalContent(); }
  });
}
