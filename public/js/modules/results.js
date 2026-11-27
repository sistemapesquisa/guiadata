import { state } from '../core/state.js';
import { apiFetch, apiDownload } from '../core/api.js';
import {
  escapeHtml,
  cleanResearcherName,
  canAuditAudio,
  canBuildForms,
  formatDateTime,
  openModal,
  closeModal,
  showToast,
  confirmDialog
} from '../core/ui.js';
import { openBackupAndStorageModal } from './backups.js';

function destroyCharts() {
  (state.resultsCharts || []).forEach((ch) => {
    try { ch.destroy(); } catch {}
  });
  state.resultsCharts = [];
}

function resolveOptionLabel(q, rawVal) {
  if (!q || !Array.isArray(q.options)) return String(rawVal ?? '');
  const s = String(rawVal ?? '').trim();
  const found = q.options.find((o) =>
    typeof o === 'object' ? (String(o.name) === s || String(o.value) === s) : String(o) === s
  );
  if (!found) return s;
  return typeof found === 'object' ? (found.label || found.name || s) : found;
}

function formatAnswerDisplay(q, raw, useCodes = false) {
  if (raw === undefined || raw === null || raw === '') return '';
  if (Array.isArray(raw)) {
    return raw.map((v) => (useCodes ? String(v) : resolveOptionLabel(q, v))).join(', ');
  }
  if (typeof raw === 'object') return JSON.stringify(raw);
  const str = String(raw);
  if (q && ['select_multiple', 'multiple_choice'].includes(q.type)) {
    const sep = str.includes(',') ? ',' : /\s+/;
    return str.split(sep).map((v) => v.trim()).filter(Boolean).map((v) => (useCodes ? String(v) : resolveOptionLabel(q, v))).join(', ');
  }
  return useCodes ? str : resolveOptionLabel(q, str);
}

function auditBadgeHtml(status) {
  if (status === 'approved') return '<span class="badge badge-ok">Aprovada</span>';
  if (status === 'rejected') return '<span class="badge badge-err">Rejeitada</span>';
  return '<span class="badge badge-warn">Pendente</span>';
}

async function loadPaginatedInterviews(formId) {
  const params = new URLSearchParams({
    form_id: formId,
    page: String(state.interviewsPage),
    limit: String(state.interviewsLimit)
  });
  if (state.interviewsFilterStatus && state.interviewsFilterStatus !== 'all') {
    params.set('audit_status', state.interviewsFilterStatus);
  }
  if (state.interviewsSearch) {
    params.set('search', state.interviewsSearch);
  }

  const res = await apiFetch(`/api/interviews?${params.toString()}`);
  state.interviewsItems = Array.isArray(res.items) ? res.items : [];
  state.interviewsTotal = Number(res.total || 0);
  state.interviewsTotalPages = Number(res.totalPages || 1);
  state.interviewsSummary = res.summary || { total: 0, approved: 0, pending: 0, rejected: 0 };
}

async function openSubmissionFichaModal(interviewId, form, onUpdated) {
  try {
    const item = await apiFetch(`/api/interviews/${encodeURIComponent(interviewId)}`);
    const canAudit = canAuditAudio();
    const visibleQs = (form.questions || []).filter((q) => q && !['begin_group', 'end_group', 'begin_repeat', 'end_repeat'].includes(q.type));
    const data = item.data || {};

    const fieldsHtml = visibleQs.map((q) => {
      const raw = data[q.id];
      const valStr = Array.isArray(raw) ? raw.join(', ') : (raw && typeof raw === 'object' ? JSON.stringify(raw) : String(raw ?? ''));
      const readable = formatAnswerDisplay(q, raw, false);

      if (['image', 'photo'].includes(q.type)) {
        const mediaEntry = item.media && item.media[q.id];
        const photoUrl = mediaEntry && (mediaEntry.signed_url || mediaEntry.url);
        return `
          <div class="ficha-item">
            <div class="ficha-label">${escapeHtml(q.text)} <span class="cell-mono">(${escapeHtml(q.id)})</span></div>
            <div class="ficha-val">${photoUrl
              ? `<a href="${escapeHtml(photoUrl)}" target="_blank" rel="noopener"><img src="${escapeHtml(photoUrl)}" alt="Foto coletada" class="ficha-photo-preview"></a>`
              : escapeHtml(readable || 'Sem foto')}</div>
          </div>
        `;
      }

      if (canAudit && ['text', 'integer', 'decimal', 'select_one', 'single_choice'].includes(q.type)) {
        if (['select_one', 'single_choice'].includes(q.type) && Array.isArray(q.options) && q.options.length > 0) {
          const opts = q.options.map((o) => {
            const code = typeof o === 'object' ? (o.name ?? o.value) : o;
            const lbl = typeof o === 'object' ? (o.label ?? o.name) : o;
            return `<option value="${escapeHtml(code)}" ${String(raw ?? '') === String(code) ? 'selected' : ''}>${escapeHtml(lbl)}</option>`;
          }).join('');
          return `
            <div class="ficha-item">
              <div class="ficha-label">${escapeHtml(q.text)} <span class="cell-mono">(${escapeHtml(q.id)})</span></div>
              <select class="select input-sm" data-edit-qid="${escapeHtml(q.id)}">${opts}</select>
            </div>
          `;
        }
        return `
          <div class="ficha-item">
            <div class="ficha-label">${escapeHtml(q.text)} <span class="cell-mono">(${escapeHtml(q.id)})</span></div>
            <input type="text" class="input input-sm" data-edit-qid="${escapeHtml(q.id)}" value="${escapeHtml(valStr)}">
          </div>
        `;
      }

      if (q.type === 'audio_record' || q.type === 'audio') {
        return `
          <div class="ficha-item">
            <div class="ficha-label">${escapeHtml(q.text)} <span class="cell-mono">(${escapeHtml(q.id)})</span></div>
            <div class="ficha-val">${item.has_audio ? 'Gravado (ouça no player acima)' : 'Sem áudio gravado'}</div>
          </div>
        `;
      }

      return `
        <div class="ficha-item">
          <div class="ficha-label">${escapeHtml(q.text)} <span class="cell-mono">(${escapeHtml(q.id)})</span></div>
          <div class="ficha-val">${escapeHtml(readable || '—')}</div>
        </div>
      `;
    }).join('');

    openModal({
      title: `Ficha da Entrevista · ${item.id}`,
      wide: true,
      bodyHtml: `
        <div class="stack-md">
          <div class="row-between">
            <div class="stack-xs">
              <span class="text-sm">Pesquisador: <strong>${escapeHtml(cleanResearcherName(item.researcher_name || item.researcher_id))}</strong></span>
              <span class="text-xs text-muted">${formatDateTime(item.created_at)} · GPS: ${item.latitude && item.longitude ? `${Number(item.latitude).toFixed(5)}, ${Number(item.longitude).toFixed(5)} (±${item.gps_accuracy || '—'}m)` : 'Não registrado'} · Duração: ${item.duration_seconds ? `${item.duration_seconds}s` : '—'}</span>
            </div>
            ${auditBadgeHtml(item.audit_status)}
          </div>

          <div class="ficha-item">
            <div class="ficha-label">Áudio da Entrevista</div>
            ${item.has_audio && item.audio_play_url
              ? `<div class="row-gap-sm"><audio controls preload="metadata" src="${escapeHtml(item.audio_play_url)}"></audio><a class="btn btn-sm" href="${escapeHtml(item.audio_play_url)}" target="_blank" rel="noopener">Abrir arquivo</a></div>`
              : '<span class="badge badge-muted">Sem áudio gravado nesta entrevista</span>'}
          </div>

          <div class="ficha-grid">${fieldsHtml}</div>

          ${canAudit ? `
            <div class="grid-2">
              <div class="field field-inline">
                <label class="field-label" for="ficha-audit-status">Parecer da Auditoria</label>
                <select id="ficha-audit-status" class="select">
                  <option value="approved" ${item.audit_status === 'approved' ? 'selected' : ''}>Aprovada (válida na cota)</option>
                  <option value="pending" ${!item.audit_status || item.audit_status === 'pending' ? 'selected' : ''}>Pendente de revisão</option>
                  <option value="rejected" ${item.audit_status === 'rejected' ? 'selected' : ''}>Rejeitada (descartar)</option>
                </select>
              </div>
              <div class="field field-inline">
                <label class="field-label" for="ficha-audit-notes">Observação do supervisor</label>
                <input id="ficha-audit-notes" type="text" class="input" value="${escapeHtml(item.audit_notes || '')}" placeholder="Ex: Áudio verificado, entrevista coerente">
              </div>
            </div>
          ` : ''}
        </div>
      `,
      buttons: [
        { label: 'Fechar', variant: 'btn-ghost' },
        ...(canBuildForms() ? [{
          label: 'Excluir entrevista',
          variant: 'btn-danger-ghost',
          onClick: async () => {
            closeModal();
            const ok = await confirmDialog('Excluir entrevista', `Deseja realmente excluir a entrevista ${item.id}?`, 'Excluir', true);
            if (!ok) return;
            try {
              await apiFetch('/api/interviews/clear', {
                method: 'DELETE',
                body: JSON.stringify({ ids: [item.id] })
              });
              showToast('success', 'Entrevista excluída com sucesso.');
              if (typeof onUpdated === 'function') onUpdated();
            } catch (err) {
              showToast('error', err.message);
            }
          }
        }] : []),
        ...(canAudit ? [{
          label: 'Salvar ficha & parecer',
          variant: 'btn-primary',
          onClick: async () => {
            const nextData = { ...data };
            document.querySelectorAll('[data-edit-qid]').forEach((el) => {
              nextData[el.dataset.editQid] = el.value;
            });
            const audit_status = document.getElementById('ficha-audit-status')?.value || item.audit_status;
            const audit_notes = document.getElementById('ficha-audit-notes')?.value || '';
            try {
              await apiFetch(`/api/interviews/${encodeURIComponent(item.id)}`, {
                method: 'PUT',
                body: JSON.stringify({ data: nextData, audit_status, audit_notes })
              });
              closeModal();
              showToast('success', 'Ficha e status atualizados.');
              if (typeof onUpdated === 'function') onUpdated();
            } catch (err) {
              showToast('error', err.message);
            }
          }
        }] : [])
      ]
    });
  } catch (err) {
    showToast('error', err.message);
  }
}

async function renderTableSubtab(host, form) {
  await loadPaginatedInterviews(form.id);
  const canAudit = canAuditAudio();
  const visibleQs = (form.questions || []).filter((q) => q && !['begin_group', 'end_group', 'begin_repeat', 'end_repeat', 'audio_record', 'audio', 'geopoint'].includes(q.type));
  const shownQs = state.tableColumnMode === 'all' ? visibleQs : visibleQs.slice(0, 2);

  const rowsHtml = state.interviewsItems.map((item) => {
    const qCells = shownQs.map((q) => {
      const raw = item.data ? item.data[q.id] : '';
      const display = formatAnswerDisplay(q, raw, state.tableValueMode === 'codes');
      return `<td>${escapeHtml(display || '—')}</td>`;
    }).join('');

    const audioCell = item.has_audio && item.audio_play_url
      ? `
        <div class="row-nowrap">
          <audio class="audio-player-inline" controls preload="none" src="${escapeHtml(item.audio_play_url)}"></audio>
          <a class="btn-icon" href="${escapeHtml(item.audio_play_url)}" target="_blank" rel="noopener" title="Abrir áudio em nova aba" aria-label="Abrir áudio em nova aba"><i class="fa-solid fa-up-right-from-square" aria-hidden="true"></i></a>
        </div>
      `
      : '<span class="badge badge-muted">Sem áudio</span>';

    const actionCell = `
      <div class="row-nowrap">
        <button type="button" class="btn btn-sm" data-ficha-id="${escapeHtml(item.id)}">Ficha</button>
        ${canAudit ? `<button type="button" class="btn btn-sm" data-audit-id="${escapeHtml(item.id)}" data-audit-st="approved">Aprovar</button>` : ''}
        ${canAudit ? `<button type="button" class="btn btn-sm btn-danger-ghost" data-audit-id="${escapeHtml(item.id)}" data-audit-st="rejected">Rejeitar</button>` : ''}
      </div>
    `;

    return `
      <tr>
        <td>
          <div class="cell-mono">${escapeHtml(item.id)}</div>
          <div class="cell-sub">${formatDateTime(item.created_at)}</div>
        </td>
        <td>${escapeHtml(cleanResearcherName(item.researcher_name || item.researcher_id))}</td>
        ${qCells}
        <td>${auditBadgeHtml(item.audit_status)}</td>
        <td>${audioCell}</td>
        <td>${actionCell}</td>
      </tr>
    `;
  }).join('');

  host.innerHTML = `
    <div class="surface">
      <div class="surface-pad stack-sm">
        <div class="toolbar">
          <div class="pill-group">
            <button type="button" class="pill-btn ${state.interviewsFilterStatus === 'all' ? 'active' : ''}" data-ist="all">Todas (${state.interviewsSummary.total})</button>
            <button type="button" class="pill-btn ${state.interviewsFilterStatus === 'approved' ? 'active' : ''}" data-ist="approved">Aprovadas (${state.interviewsSummary.approved})</button>
            <button type="button" class="pill-btn ${state.interviewsFilterStatus === 'pending' ? 'active' : ''}" data-ist="pending">Pendentes (${state.interviewsSummary.pending})</button>
            <button type="button" class="pill-btn ${state.interviewsFilterStatus === 'rejected' ? 'active' : ''}" data-ist="rejected">Rejeitadas (${state.interviewsSummary.rejected})</button>
          </div>
          <div class="toolbar-group">
            <div class="pill-group">
              <button type="button" class="pill-btn ${state.tableColumnMode === 'essential' ? 'active' : ''}" data-colmode="essential">Essenciais</button>
              <button type="button" class="pill-btn ${state.tableColumnMode === 'all' ? 'active' : ''}" data-colmode="all">Todas (${visibleQs.length})</button>
            </div>
            <div class="pill-group">
              <button type="button" class="pill-btn ${state.tableValueMode === 'labels' ? 'active' : ''}" data-valmode="labels">Rótulos</button>
              <button type="button" class="pill-btn ${state.tableValueMode === 'codes' ? 'active' : ''}" data-valmode="codes">Códigos</button>
            </div>
            <div class="search-field">
              <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
              <input id="resp-search" type="search" class="input" placeholder="Buscar resposta ou ID..." value="${escapeHtml(state.interviewsSearch)}">
            </div>
          </div>
        </div>
      </div>

      ${state.interviewsItems.length > 0 ? `
        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>Coleta / Data</th>
                <th>Pesquisador</th>
                ${shownQs.map((q) => `<th>${escapeHtml(q.text.length > 22 ? `${q.text.slice(0, 21)}…` : q.text)}</th>`).join('')}
                <th>Auditoria</th>
                <th>Áudio da Entrevista</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody id="resp-tbody">${rowsHtml}</tbody>
          </table>
        </div>
      ` : '<div class="empty-box"><h3>Nenhuma entrevista encontrada</h3></div>'}

      <div class="pagination-bar">
        <span>Mostrando ${state.interviewsItems.length} de ${state.interviewsTotal} registros · Página ${state.interviewsPage} de ${state.interviewsTotalPages}</span>
        <div class="row-gap-sm">
          <button type="button" class="btn btn-sm" id="btn-page-prev" ${state.interviewsPage <= 1 ? 'disabled' : ''}>Anterior</button>
          <button type="button" class="btn btn-sm" id="btn-page-next" ${state.interviewsPage >= state.interviewsTotalPages ? 'disabled' : ''}>Próxima</button>
        </div>
      </div>
    </div>
  `;

  host.querySelectorAll('.pill-btn[data-ist]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.interviewsFilterStatus = btn.dataset.ist;
      state.interviewsPage = 1;
      renderTableSubtab(host, form);
    });
  });

  host.querySelectorAll('.pill-btn[data-colmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tableColumnMode = btn.dataset.colmode;
      renderTableSubtab(host, form);
    });
  });

  host.querySelectorAll('.pill-btn[data-valmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tableValueMode = btn.dataset.valmode;
      renderTableSubtab(host, form);
    });
  });

  let searchTimer = null;
  host.querySelector('#resp-search')?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.interviewsSearch = e.target.value;
      state.interviewsPage = 1;
      renderTableSubtab(host, form);
    }, 250);
  });

  host.querySelector('#btn-page-prev')?.addEventListener('click', () => {
    if (state.interviewsPage > 1) {
      state.interviewsPage--;
      renderTableSubtab(host, form);
    }
  });

  host.querySelector('#btn-page-next')?.addEventListener('click', () => {
    if (state.interviewsPage < state.interviewsTotalPages) {
      state.interviewsPage++;
      renderTableSubtab(host, form);
    }
  });

  host.querySelector('#resp-tbody')?.addEventListener('click', async (e) => {
    const fichaBtn = e.target.closest('button[data-ficha-id]');
    if (fichaBtn) {
      openSubmissionFichaModal(fichaBtn.dataset.fichaId, form, () => renderTableSubtab(host, form));
      return;
    }

    const auditBtn = e.target.closest('button[data-audit-id]');
    if (!auditBtn) return;
    try {
      await apiFetch(`/api/interviews/${encodeURIComponent(auditBtn.dataset.auditId)}/audit-review`, {
        method: 'POST',
        body: JSON.stringify({ status: auditBtn.dataset.auditSt, notes: 'Revisão rápida pela tabela' })
      });
      showToast('success', 'Status de auditoria atualizado.');
      renderTableSubtab(host, form);
    } catch (err) {
      showToast('error', err.message);
    }
  });
}

async function renderReportsSubtab(host, form) {
  destroyCharts();
  const descRes = await apiFetch(`/api/analytics/descriptive/${encodeURIComponent(form.id)}`);
  const questions = Array.isArray(descRes.questions) ? descRes.questions : [];
  const reportQuestions = questions.filter((q) => (q.kind === 'categorical' && q.distribution && q.distribution.length > 0) || q.kind === 'numeric');

  const cardsHtml = reportQuestions.map((q, idx) => {
    if (q.kind === 'numeric') {
      return `
        <article class="report-card">
          <div>
            <div class="cell-title">${escapeHtml(q.label || q.id)}</div>
            <div class="cell-sub">Base válida: ${q.n} respostas · Desvio padrão: ${q.stdDev ?? '—'}</div>
          </div>
          <div class="stats-row">
            <div class="stat-tile"><div class="stat-label">Média</div><div class="stat-value">${q.mean ?? '—'}</div></div>
            <div class="stat-tile"><div class="stat-label">Mediana</div><div class="stat-value">${q.median ?? '—'}</div></div>
            <div class="stat-tile"><div class="stat-label">Mín / Máx</div><div class="stat-value">${q.min ?? '—'} / ${q.max ?? '—'}</div></div>
          </div>
        </article>
      `;
    }

    const dist = (q.distribution || []).slice(0, 10);
    const rows = dist.map((d) => `
      <tr>
        <td>${escapeHtml(d.category)}</td>
        <td class="cell-mono">${d.count}</td>
        <td class="cell-mono fw-600">${d.pct}%</td>
      </tr>
    `).join('');

    return `
      <article class="report-card">
        <div>
          <div class="cell-title">${escapeHtml(q.label || q.id)}</div>
          <div class="cell-sub">N = ${q.n} · Margem de erro 95%: ${escapeHtml(descRes.marginOfError95 || '—')}</div>
        </div>
        ${dist.length <= 12 ? `<div class="chart-box"><canvas id="rep-chart-${idx}"></canvas></div>` : ''}
        <div class="table-scroll">
          <table class="table">
            <thead><tr><th>Categoria</th><th>Freq. (N)</th><th>%</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </article>
    `;
  }).join('');

  const ctVars = (form.questions || []).filter((q) => ['select_one', 'select_multiple', 'single_choice', 'multiple_choice'].includes(q.type));
  const ctOpts = ctVars.map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.text)}</option>`).join('');

  host.innerHTML = `
    <div class="section-stack">
      <div class="surface surface-pad row-between">
        <div>
          <h2 class="modal-title">Relatório Automático de Resultados</h2>
          <p class="text-sm text-secondary">Base válida: ${descRes.totalInterviews || 0} entrevistas · Margem de erro 95%: ${escapeHtml(descRes.marginOfError95 || '±0%')}</p>
        </div>
        <button type="button" class="btn btn-primary no-print" id="btn-print-report"><i class="fa-solid fa-print" aria-hidden="true"></i> Imprimir / Salvar PDF</button>
      </div>

      <div class="grid-2">${cardsHtml || '<div class="empty-box"><h3>Sem dados suficientes</h3></div>'}</div>

      <div class="surface surface-pad section-stack">
        <div>
          <h2 class="modal-title">Cruzamento Bivariado (Qui-Quadrado &amp; V de Cramér)</h2>
          <p class="text-sm text-secondary">Analise associação estatística entre qualquer duas variáveis categóricas do questionário.</p>
        </div>
        <div class="crosstab-bar no-print">
          <div class="field field-inline">
            <label class="field-label" for="ct-row-var">Variável em Linha</label>
            <select id="ct-row-var" class="select">${ctOpts}</select>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="ct-col-var">Variável em Coluna</label>
            <select id="ct-col-var" class="select">${ctOpts}</select>
          </div>
          <button type="button" class="btn btn-primary" id="btn-run-crosstab">Calcular cruzamento</button>
        </div>
        <div id="crosstab-output"><p class="text-sm text-muted">Calculando cruzamento inicial...</p></div>
      </div>
    </div>
  `;

  host.querySelector('#btn-print-report')?.addEventListener('click', () => window.print());

  if (typeof window.Chart === 'function') {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#475569';
    const barColor = isDark ? '#3b82f6' : '#1d4ed8';

    reportQuestions.forEach((q, idx) => {
      if (q.kind !== 'categorical') return;
      const canvas = host.querySelector(`#rep-chart-${idx}`);
      if (!canvas) return;
      const topCats = (q.distribution || []).slice(0, 8);
      const ch = new window.Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: topCats.map((c) => c.category.length > 26 ? c.category.slice(0, 24) + '…' : c.category),
          datasets: [{ data: topCats.map((c) => Number(c.pct || 0)), backgroundColor: barColor, borderRadius: 4 }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { max: 100, ticks: { color: textColor, callback: (val) => `${val}%` }, grid: { display: false } },
            y: { ticks: { color: textColor, font: { size: 11 } }, grid: { display: false } }
          }
        }
      });
      state.resultsCharts.push(ch);
    });
  }

  const rowSel = host.querySelector('#ct-row-var');
  const colSel = host.querySelector('#ct-col-var');
  if (ctVars.length > 1 && colSel) {
    const votoIdx = ctVars.findIndex((v) => v.id === 'q_voto_estimulado');
    colSel.selectedIndex = votoIdx >= 0 ? votoIdx : 1;
  }

  const runCt = async () => {
    const rowVarId = rowSel?.value;
    const colVarId = colSel?.value;
    if (!rowVarId || !colVarId) return;
    try {
      const res = await apiFetch(`/api/analytics/cross-tab/${encodeURIComponent(form.id)}`, {
        method: 'POST',
        body: JSON.stringify({ rowVarId, colVarId })
      });
      const out = host.querySelector('#crosstab-output');
      if (!out) return;
      const rowCats = res.rowCategories || [];
      const colCats = res.colCategories || [];
      const cells = res.cells || {};
      const rowTotals = res.rowTotals || {};
      const chi = res.chiSquare || {};

      const bodyRows = rowCats.map((rCat) => {
        const rowCells = colCats.map((cCat) => {
          const c = (cells[rCat] && cells[rCat][cCat]) || { count: 0, rowPct: 0 };
          const pct = Number(c.rowPct || 0);
          const heat = pct >= 50 ? 'heat-4' : (pct >= 30 ? 'heat-3' : (pct >= 15 ? 'heat-2' : (pct > 0 ? 'heat-1' : '')));
          return `<td class="${heat}"><strong>${c.count}</strong> <span class="text-xs text-muted">(${c.rowPct}%)</span></td>`;
        }).join('');
        return `<tr><td class="fw-600">${escapeHtml(rCat)}</td>${rowCells}<td class="cell-mono">${rowTotals[rCat] || 0}</td></tr>`;
      }).join('');

      out.innerHTML = `
        <div class="stack-md">
          <div class="row-gap-md">
            <span class="badge badge-muted">N = ${res.totalResponses}</span>
            <span class="badge badge-muted">χ² = ${chi.statistic ?? 0}</span>
            <span class="badge badge-muted">p = ${chi.pValue ?? 1}</span>
            <span class="badge badge-accent">V de Cramér = ${chi.cramersV ?? 0}</span>
            <span class="text-xs text-secondary">${escapeHtml(chi.pValueText || '')}</span>
          </div>
          <div class="table-scroll">
            <table class="table">
              <thead>
                <tr>
                  <th class="th-corner">${escapeHtml(res.rowLabel)} \\ ${escapeHtml(res.colLabel)}</th>
                  ${colCats.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>${bodyRows}</tbody>
            </table>
          </div>
        </div>
      `;
    } catch (err) {
      showToast('error', err.message);
    }
  };

  host.querySelector('#btn-run-crosstab')?.addEventListener('click', runCt);
  if (ctVars.length >= 2) runCt();
}

async function renderAudioGallerySubtab(host, form) {
  const res = await apiFetch(`/api/interviews/map-points/${encodeURIComponent(form.id)}`);
  const allPts = Array.isArray(res.points) ? res.points : [];
  const canAudit = canAuditAudio();

  const filtered = allPts.filter((pt) => {
    if (state.audioFilterStatus === 'with_audio') return pt.has_audio;
    if (state.audioFilterStatus === 'pending') return !pt.audit_status || pt.audit_status === 'pending';
    if (state.audioFilterStatus === 'approved') return pt.audit_status === 'approved';
    if (state.audioFilterStatus === 'rejected') return pt.audit_status === 'rejected';
    return pt.has_audio || state.audioFilterStatus === 'all';
  });

  const withAudioCount = allPts.filter((p) => p.has_audio).length;

  const cardsHtml = filtered.map((pt) => `
    <div class="surface surface-pad row-between" data-audio-id="${escapeHtml(pt.id)}">
      <div class="stack-xs">
        <div class="row-gap-sm">
          <span class="cell-mono fw-600">${escapeHtml(pt.id)}</span>
          ${auditBadgeHtml(pt.audit_status)}
          <span class="text-xs text-muted">${formatDateTime(pt.created_at)}</span>
        </div>
        <span class="text-sm text-secondary">Pesquisador: <strong>${escapeHtml(cleanResearcherName(pt.researcher_name || pt.researcher_id))}</strong> · Duração: ${pt.duration_seconds ? `${pt.duration_seconds}s` : '—'}</span>
      </div>
      <div class="row-nowrap">
        ${pt.has_audio && pt.audio_play_url
          ? `<audio class="audio-player-inline" controls preload="none" src="${escapeHtml(pt.audio_play_url)}"></audio>`
          : '<span class="badge badge-muted">Sem áudio</span>'}
        <button type="button" class="btn btn-sm" data-ficha-id="${escapeHtml(pt.id)}">Ficha</button>
        ${canAudit ? `<button type="button" class="btn btn-sm" data-aud-id="${escapeHtml(pt.id)}" data-aud-st="approved">Aprovar</button>` : ''}
        ${canAudit ? `<button type="button" class="btn btn-sm btn-danger-ghost" data-aud-id="${escapeHtml(pt.id)}" data-aud-st="rejected">Rejeitar</button>` : ''}
      </div>
    </div>
  `).join('');

  host.innerHTML = `
    <div class="section-stack">
      <div class="surface surface-pad toolbar">
        <div class="pill-group">
          <button type="button" class="pill-btn ${state.audioFilterStatus === 'all' ? 'active' : ''}" data-af="all">Todos (${allPts.length})</button>
          <button type="button" class="pill-btn ${state.audioFilterStatus === 'with_audio' ? 'active' : ''}" data-af="with_audio">Com áudio (${withAudioCount})</button>
          <button type="button" class="pill-btn ${state.audioFilterStatus === 'pending' ? 'active' : ''}" data-af="pending">Pendentes</button>
          <button type="button" class="pill-btn ${state.audioFilterStatus === 'approved' ? 'active' : ''}" data-af="approved">Aprovados</button>
          <button type="button" class="pill-btn ${state.audioFilterStatus === 'rejected' ? 'active' : ''}" data-af="rejected">Rejeitados</button>
        </div>
        <div class="row-gap-sm">
          ${canBuildForms() ? `<button type="button" class="btn btn-sm" id="btn-audio-cleanup"><i class="fa-solid fa-broom" aria-hidden="true"></i> Liberar espaço de áudios</button>` : ''}
        </div>
      </div>
      <div class="stack-sm" id="audio-gallery-list">${cardsHtml || '<div class="surface empty-box"><h3>Nenhum registro neste filtro</h3></div>'}</div>
    </div>
  `;

  host.querySelectorAll('.pill-btn[data-af]').forEach((b) => {
    b.addEventListener('click', () => {
      state.audioFilterStatus = b.dataset.af;
      renderAudioGallerySubtab(host, form);
    });
  });

  host.querySelector('#btn-audio-cleanup')?.addEventListener('click', () => {
    openBackupAndStorageModal(() => renderAudioGallerySubtab(host, form), 'storage', form.id);
  });

  host.querySelector('#audio-gallery-list')?.addEventListener('click', async (e) => {
    const fBtn = e.target.closest('button[data-ficha-id]');
    if (fBtn) {
      openSubmissionFichaModal(fBtn.dataset.fichaId, form, () => renderAudioGallerySubtab(host, form));
      return;
    }
    const aBtn = e.target.closest('button[data-aud-id]');
    if (!aBtn) return;
    try {
      await apiFetch(`/api/interviews/${encodeURIComponent(aBtn.dataset.audId)}/audit-review`, {
        method: 'POST',
        body: JSON.stringify({ status: aBtn.dataset.audSt, notes: 'Conferência na galeria de áudio' })
      });
      showToast('success', 'Auditoria salva.');
      renderAudioGallerySubtab(host, form);
    } catch (err) {
      showToast('error', err.message);
    }
  });
}

function getPointCategory(pt, colorBy, form, resMap) {
  if (colorBy === 'researcher') {
    const label = resMap.get(pt.researcher_id) || pt.researcher_id || 'Sem pesquisador';
    return { key: pt.researcher_id || 'none', label };
  }
  if (colorBy === 'audit_status' || !colorBy) {
    const st = pt.audit_status || 'pending';
    const labels = { approved: 'Aprovada', pending: 'Pendente', rejected: 'Rejeitada' };
    return { key: st, label: labels[st] || st };
  }
  const qObj = (form.questions || []).find((x) => x.id === colorBy);
  const raw = pt.data ? pt.data[colorBy] : '';
  const firstVal = Array.isArray(raw) ? raw[0] : raw;
  if (firstVal === undefined || firstVal === null || firstVal === '') {
    return { key: '__empty__', label: 'Não respondido' };
  }
  return { key: String(firstVal), label: resolveOptionLabel(qObj, firstVal) };
}

async function renderMapSubtab(host, form) {
  const [mapRes, geoRes, forensicRes] = await Promise.all([
    apiFetch(`/api/interviews/map-points/${encodeURIComponent(form.id)}`),
    apiFetch(`/api/analytics/geospatial/${encodeURIComponent(form.id)}`).catch(() => null),
    apiFetch(`/api/analytics/forensic-audit/${encodeURIComponent(form.id)}`).catch(() => null)
  ]);

  const points = Array.isArray(mapRes.points) ? mapRes.points : [];
  const validGeo = points.filter((p) => p.latitude && p.longitude);
  const researchersMap = new Map();
  validGeo.forEach((p) => {
    if (!researchersMap.has(p.researcher_id)) {
      researchersMap.set(p.researcher_id, cleanResearcherName(p.researcher_name || p.researcher_id));
    }
  });

  const baseFiltered = validGeo.filter((p) => {
    if (state.mapFilterResearcher !== 'all' && p.researcher_id !== state.mapFilterResearcher) return false;
    if (state.mapFilterStatus !== 'all' && (p.audit_status || 'pending') !== state.mapFilterStatus) return false;
    return true;
  });

  const catQuestions = (form.questions || []).filter((q) => ['select_one', 'single_choice'].includes(q.type));

  // Build deterministic category palette (0..7 CSS classes, zero inline styles)
  const catStats = new Map();
  baseFiltered.forEach((pt) => {
    const cat = getPointCategory(pt, state.mapColorBy, form, researchersMap);
    if (!catStats.has(cat.key)) {
      catStats.set(cat.key, { key: cat.key, label: cat.label, count: 0 });
    }
    catStats.get(cat.key).count++;
  });

  const categories = Array.from(catStats.values()).sort((a, b) => b.count - a.count);
  const colorIdxMap = new Map();
  categories.forEach((c, i) => {
    let cIdx = i % 8;
    if (state.mapColorBy === 'audit_status') {
      if (c.key === 'approved') cIdx = 1;
      else if (c.key === 'rejected') cIdx = 2;
      else cIdx = 0;
    }
    c.colorIdx = cIdx;
    colorIdxMap.set(c.key, cIdx);
  });

  const shownGeo = baseFiltered.filter((pt) => {
    if (state.mapSelectedCategory === 'all') return true;
    return getPointCategory(pt, state.mapColorBy, form, researchersMap).key === state.mapSelectedCategory;
  });

  const resOpts = Array.from(researchersMap.entries())
    .map(([id, name]) => `<option value="${escapeHtml(id)}" ${state.mapFilterResearcher === id ? 'selected' : ''}>${escapeHtml(name)}</option>`)
    .join('');

  const colorQOpts = catQuestions.map((q) =>
    `<option value="${escapeHtml(q.id)}" ${state.mapColorBy === q.id ? 'selected' : ''}>Pergunta: ${escapeHtml((q.text || q.id).slice(0, 38))}</option>`
  ).join('');

  const legendRows = categories.map((c) => {
    const pct = baseFiltered.length > 0 ? Math.round((c.count / baseFiltered.length) * 100) : 0;
    return `
      <button type="button" class="map-legend-row ${state.mapSelectedCategory === c.key ? 'active' : ''}" data-mcat="${escapeHtml(c.key)}">
        <span class="map-legend-left">
          <span class="cat-swatch cat-swatch-${c.colorIdx}"></span>
          <span class="map-legend-label">${escapeHtml(c.label)}</span>
        </span>
        <span class="cell-mono text-xs text-muted">${c.count} (${pct}%)</span>
      </button>
    `;
  }).join('');

  const activePopover = state.mapPanelOpen;
  const radiusLabel = geoRes ? `${geoRes.dispersion_radius_km ?? Math.round((geoRes.dispersion_radius_meters || 0) / 100) / 10} km` : '—';

  host.innerHTML = `
    <div class="map-stage" id="map-stage-root">
      <div id="results-map-canvas" class="map-canvas-full"></div>

      <div class="map-stats-pill">
        <span><strong>${shownGeo.length}</strong> / ${validGeo.length} ponto(s) GPS</span>
        <span class="text-muted">·</span>
        <span>Raio: ${escapeHtml(radiusLabel)}</span>
        ${forensicRes ? `<span class="text-muted">·</span><span>Confiabilidade: <strong>${forensicRes.globalTrustScore}%</strong></span>` : ''}
      </div>

      <div class="map-floating-controls">
        <button type="button" class="map-tool-btn ${activePopover === 'filters' ? 'active' : ''}" id="btn-map-filters" title="Colorir por pergunta e filtrar">
          <i class="fa-solid fa-sliders" aria-hidden="true"></i>
        </button>
        <button type="button" class="map-tool-btn ${activePopover === 'layers' ? 'active' : ''}" id="btn-map-layers" title="Estilo do mapa">
          <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
        </button>
        <button type="button" class="map-tool-btn" id="btn-map-center" title="Centralizar nos pontos">
          <i class="fa-solid fa-crosshairs" aria-hidden="true"></i>
        </button>
        <button type="button" class="map-tool-btn" id="btn-map-fullscreen" title="Tela cheia">
          <i class="fa-solid fa-expand" aria-hidden="true"></i>
        </button>
      </div>

      ${activePopover === 'filters' ? `
        <div class="map-popover-card" id="map-popover-filters">
          <div class="row-between">
            <span class="field-label">Colorir e filtrar mapa</span>
            <button type="button" class="btn-icon" id="btn-close-map-pop" aria-label="Fechar painel"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="map-color-by">Colorir pinos por</label>
            <select id="map-color-by" class="select input-sm">
              <option value="audit_status" ${state.mapColorBy === 'audit_status' ? 'selected' : ''}>Status da Auditoria</option>
              <option value="researcher" ${state.mapColorBy === 'researcher' ? 'selected' : ''}>Pesquisador de Campo</option>
              ${colorQOpts}
            </select>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="map-filter-res">Pesquisador</label>
            <select id="map-filter-res" class="select input-sm">
              <option value="all">Todos os pesquisadores</option>
              ${resOpts}
            </select>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="map-filter-st">Auditoria</label>
            <select id="map-filter-st" class="select input-sm">
              <option value="all" ${state.mapFilterStatus === 'all' ? 'selected' : ''}>Todos os status</option>
              <option value="approved" ${state.mapFilterStatus === 'approved' ? 'selected' : ''}>Aprovadas</option>
              <option value="pending" ${state.mapFilterStatus === 'pending' ? 'selected' : ''}>Pendentes</option>
              <option value="rejected" ${state.mapFilterStatus === 'rejected' ? 'selected' : ''}>Rejeitadas</option>
            </select>
          </div>
          <div class="row-gap-sm">
            <button type="button" class="btn btn-sm" id="btn-verify-sha">Verificar integridade</button>
            <button type="button" class="btn btn-sm btn-danger-ghost" id="btn-lgpd-anon">LGPD</button>
          </div>
        </div>
      ` : ''}

      ${activePopover === 'layers' ? `
        <div class="map-popover-card" id="map-popover-layers">
          <div class="row-between">
            <span class="field-label">Camada do Mapa</span>
            <button type="button" class="btn-icon" id="btn-close-map-pop" aria-label="Fechar painel"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
          </div>
          <div class="stack-xs">
            <button type="button" class="btn btn-sm ${state.mapLayer === 'streets' ? 'btn-primary' : ''}" data-mlayer="streets">Ruas &amp; Bairros (Padrão)</button>
            <button type="button" class="btn btn-sm ${state.mapLayer === 'light' ? 'btn-primary' : ''}" data-mlayer="light">Claro Minimalista</button>
            <button type="button" class="btn btn-sm ${state.mapLayer === 'dark' ? 'btn-primary' : ''}" data-mlayer="dark">Escuro Noturno</button>
            <button type="button" class="btn btn-sm ${state.mapLayer === 'satellite' ? 'btn-primary' : ''}" data-mlayer="satellite">Satélite + Ruas</button>
          </div>
        </div>
      ` : ''}

      ${validGeo.length > 0 && categories.length > 0 ? `
        <div class="map-legend-card" id="map-legend-card">
          <div class="row-between">
            <span class="field-label">Legenda</span>
            ${state.mapSelectedCategory !== 'all' ? `<button type="button" class="btn btn-sm btn-ghost" data-mcat="all">Mostrar todos</button>` : `<span class="text-xs text-muted">Clique p/ filtrar</span>`}
          </div>
          ${legendRows}
        </div>
      ` : ''}

      ${validGeo.length === 0 ? `
        <div class="map-empty-overlay">
          <div class="map-empty-box">
            <h3 class="modal-title">Este projeto ainda não possui pontos GPS</h3>
            <p class="text-sm text-secondary">Para visualizar as coletas aqui, adicione uma pergunta do tipo <strong>Ponto GPS</strong> ou ative o <strong>GPS ao abrir</strong> em Configurações.</p>
          </div>
        </div>
      ` : ''}
    </div>
  `;

  host.querySelector('#btn-map-filters')?.addEventListener('click', () => {
    state.mapPanelOpen = state.mapPanelOpen === 'filters' ? null : 'filters';
    renderMapSubtab(host, form);
  });
  host.querySelector('#btn-map-layers')?.addEventListener('click', () => {
    state.mapPanelOpen = state.mapPanelOpen === 'layers' ? null : 'layers';
    renderMapSubtab(host, form);
  });
  host.querySelector('#btn-close-map-pop')?.addEventListener('click', () => {
    state.mapPanelOpen = null;
    renderMapSubtab(host, form);
  });

  host.querySelectorAll('[data-mlayer]').forEach((b) => {
    b.addEventListener('click', () => {
      state.mapLayer = b.dataset.mlayer;
      renderMapSubtab(host, form);
    });
  });

  host.querySelectorAll('.map-legend-row[data-mcat], button[data-mcat]').forEach((b) => {
    b.addEventListener('click', () => {
      const val = b.dataset.mcat;
      state.mapSelectedCategory = (val === 'all' || state.mapSelectedCategory === val) ? 'all' : val;
      renderMapSubtab(host, form);
    });
  });

  host.querySelector('#map-color-by')?.addEventListener('change', (e) => {
    state.mapColorBy = e.target.value;
    state.mapSelectedCategory = 'all';
    renderMapSubtab(host, form);
  });
  host.querySelector('#map-filter-res')?.addEventListener('change', (e) => {
    state.mapFilterResearcher = e.target.value;
    renderMapSubtab(host, form);
  });
  host.querySelector('#map-filter-st')?.addEventListener('change', (e) => {
    state.mapFilterStatus = e.target.value;
    renderMapSubtab(host, form);
  });

  host.querySelector('#btn-map-fullscreen')?.addEventListener('click', () => {
    const stage = host.querySelector('#map-stage-root');
    if (!stage) return;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else stage.requestFullscreen?.().catch(() => {});
  });

  if (typeof window.L === 'object') {
    const mapEl = host.querySelector('#results-map-canvas');
    mapEl.classList.toggle('is-dark-filter', state.mapLayer === 'dark');

    const map = window.L.map(mapEl).setView([-3.1019, -60.0250], 12);

    if (state.mapLayer === 'light') {
      window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 16,
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri'
      }).addTo(map);
      window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 16,
        maxZoom: 19
      }).addTo(map);
    } else if (state.mapLayer === 'satellite') {
      window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 18,
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri'
      }).addTo(map);
      window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 18,
        maxZoom: 19
      }).addTo(map);
    } else {
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);
    }

    const bounds = [];
    const summaryQs = (form.questions || []).filter((q) => ['select_one', 'single_choice'].includes(q.type)).slice(0, 3);

    shownGeo.forEach((pt) => {
      const lat = Number(pt.latitude);
      const lng = Number(pt.longitude);
      if (isNaN(lat) || isNaN(lng)) return;
      bounds.push([lat, lng]);

      const parts = cleanResearcherName(pt.researcher_name || pt.researcher_id).split(' ').filter(Boolean);
      const initials = parts.length > 1 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : String(parts[0] || 'P').slice(0, 2).toUpperCase();
      const cat = getPointCategory(pt, state.mapColorBy, form, researchersMap);
      const colorIdx = colorIdxMap.get(cat.key) ?? 0;

      const icon = window.L.divIcon({
        className: 'custom-map-pin',
        html: `<div class="map-pin map-pin-c${colorIdx}">${escapeHtml(initials)}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });

      const answersSnippet = summaryQs.map((sq) => {
        const val = pt.data ? pt.data[sq.id] : '';
        if (!val) return '';
        return `<div><strong>${escapeHtml((sq.text || sq.id).slice(0, 24))}:</strong> ${escapeHtml(resolveOptionLabel(sq, val))}</div>`;
      }).join('');

      const popup = `
        <div class="popup-box">
          <div class="popup-title">${escapeHtml(cleanResearcherName(pt.researcher_name || pt.researcher_id))}</div>
          <div class="popup-meta">
            <div>ID: ${escapeHtml(pt.id)} · ${escapeHtml(cat.label)}</div>
            <div>Precisão GPS: ${pt.gps_accuracy ? `±${pt.gps_accuracy}m` : '—'}</div>
            ${answersSnippet}
            ${pt.has_audio && pt.audio_play_url ? `<div><audio controls preload="none" src="${escapeHtml(pt.audio_play_url)}"></audio></div>` : '<div>Sem áudio gravado</div>'}
            <div class="row-gap-sm"><button type="button" class="btn btn-sm btn-primary" data-pop-ficha="${escapeHtml(pt.id)}">Abrir Ficha Completa</button></div>
          </div>
        </div>
      `;
      window.L.marker([lat, lng], { icon }).bindPopup(popup).addTo(map);
    });

    if (bounds.length > 0) map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    setTimeout(() => map.invalidateSize(), 200);

    host.querySelector('#btn-map-center')?.addEventListener('click', () => {
      if (bounds.length > 0) map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      else map.setView([-3.1019, -60.0250], 12);
    });

    mapEl.addEventListener('click', (e) => {
      const fBtn = e.target.closest('button[data-pop-ficha]');
      if (!fBtn) return;
      openSubmissionFichaModal(fBtn.dataset.popFicha, form, () => renderMapSubtab(host, form));
    });
  }

  host.querySelector('#btn-verify-sha')?.addEventListener('click', async () => {
    try {
      const resVerify = await apiFetch('/api/audit-trail/verify');
      showToast(resVerify.isValid ? 'success' : 'error', resVerify.isValid ? `Integridade confirmada (${resVerify.totalRecords} registros verificados).` : 'Divergência detectada nos registros.');
    } catch (err) {
      showToast('error', err.message);
    }
  });

  host.querySelector('#btn-lgpd-anon')?.addEventListener('click', async () => {
    const ok = await confirmDialog('Anonimização LGPD', 'Ofuscar campos identificáveis e arredondar coordenadas neste projeto?', 'Anonimizar', true);
    if (!ok) return;
    try {
      const resAnon = await apiFetch(`/api/lgpd/anonymize/${encodeURIComponent(form.id)}`, { method: 'POST', body: '{}' });
      showToast('success', resAnon.message || 'Dados anonimizados.');
    } catch (err) {
      showToast('error', err.message);
    }
  });
}

function renderDownloadsSubtab(host, form) {
  host.innerHTML = `
    <div class="surface surface-pad section-stack">
      <div>
        <h2 class="modal-title">Exportar Planilha Organizada &amp; Dicionário Estatístico</h2>
        <p class="text-sm text-secondary">O arquivo Excel (.xlsx) já vem formatado em Português com 5 abas prontas: <strong>Respostas</strong>, <strong>Resumo da Pesquisa</strong>, <strong>Equipe de Campo</strong>, <strong>Dicionário de Variáveis</strong> e <strong>Base Codificada</strong>, com links clicáveis de áudio.</p>
      </div>

      <div class="grid-2">
        <div class="field field-inline">
          <label class="field-label" for="dl-val-fmt">Formato dos valores na planilha</label>
          <select id="dl-val-fmt" class="select">
            <option value="labels" ${state.exportValuesFormat === 'labels' ? 'selected' : ''}>Rótulos legíveis (Ex: Zona Norte, Candidato A)</option>
            <option value="codes" ${state.exportValuesFormat === 'codes' ? 'selected' : ''}>Códigos curtos (Ex: norte, cand_situacao)</option>
          </select>
        </div>
        <div class="field field-inline">
          <label class="field-label" for="dl-scope">Escopo das entrevistas</label>
          <select id="dl-scope" class="select">
            <option value="all" ${state.exportScope === 'all' ? 'selected' : ''}>Todas as coletas registradas</option>
            <option value="valid" ${state.exportScope === 'valid' ? 'selected' : ''}>Apenas válidas (exclui rejeitadas na auditoria)</option>
          </select>
        </div>
      </div>

      <div class="grid-3">
        <button type="button" class="btn btn-primary" id="dl-btn-xlsx"><i class="fa-solid fa-file-excel" aria-hidden="true"></i> Baixar Excel (.xlsx)</button>
        <button type="button" class="btn" id="dl-btn-csv"><i class="fa-solid fa-file-csv" aria-hidden="true"></i> Baixar CSV UTF-8</button>
        <button type="button" class="btn" id="dl-btn-xlsform"><i class="fa-solid fa-table" aria-hidden="true"></i> Estrutura em Planilha (.xlsx)</button>
        <button type="button" class="btn" id="dl-btn-spss"><i class="fa-solid fa-code" aria-hidden="true"></i> Sintaxe IBM SPSS (.sps)</button>
        <button type="button" class="btn" id="dl-btn-r"><i class="fa-brands fa-r-project" aria-hidden="true"></i> Script R (.R)</button>
        <button type="button" class="btn" id="dl-btn-cb"><i class="fa-solid fa-book" aria-hidden="true"></i> Dicionário de Variáveis (HTML)</button>
      </div>
    </div>
  `;

  host.querySelector('#dl-val-fmt')?.addEventListener('change', (e) => { state.exportValuesFormat = e.target.value; });
  host.querySelector('#dl-scope')?.addEventListener('change', (e) => { state.exportScope = e.target.value; });

  const qs = () => `format_values=${encodeURIComponent(state.exportValuesFormat)}&scope=${encodeURIComponent(state.exportScope)}&public_url=${encodeURIComponent(window.location.origin)}`;

  host.querySelector('#dl-btn-xlsx')?.addEventListener('click', () =>
    apiDownload(`/api/export/${encodeURIComponent(form.id)}/xlsx?${qs()}`, `GuiaData_${form.id}.xlsx`).catch((e) => showToast('error', e.message))
  );
  host.querySelector('#dl-btn-csv')?.addEventListener('click', () =>
    apiDownload(`/api/export/${encodeURIComponent(form.id)}?${qs()}`, `export_${form.id}.csv`).catch((e) => showToast('error', e.message))
  );
  host.querySelector('#dl-btn-xlsform')?.addEventListener('click', () =>
    apiDownload(`/api/forms/${encodeURIComponent(form.id)}/export-xlsform`, `${form.id}_XLSForm.xlsx`).catch((e) => showToast('error', e.message))
  );
  host.querySelector('#dl-btn-spss')?.addEventListener('click', () =>
    apiDownload(`/api/export/${encodeURIComponent(form.id)}/spss-syntax`, `sintaxe_${form.id}.sps`).catch((e) => showToast('error', e.message))
  );
  host.querySelector('#dl-btn-r')?.addEventListener('click', () =>
    apiDownload(`/api/export/${encodeURIComponent(form.id)}/r-script`, `script_${form.id}.R`).catch((e) => showToast('error', e.message))
  );
  host.querySelector('#dl-btn-cb')?.addEventListener('click', () =>
    apiDownload(`/api/export/${encodeURIComponent(form.id)}/codebook?format=html`, `codebook_${form.id}.html`).catch((e) => showToast('error', e.message))
  );
}

export async function renderDataSection(host, form) {
  const isMap = state.dataSubTab === 'map';

  host.innerHTML = `
    <div class="data-layout">
      <nav class="data-sidebar no-print" role="tablist" aria-label="Visualizações de dados">
        <button type="button" class="data-sidebar-btn ${state.dataSubTab === 'table' ? 'active' : ''}" data-dtab="table">
          <i class="fa-solid fa-table" aria-hidden="true"></i> Tabela
        </button>
        <button type="button" class="data-sidebar-btn ${state.dataSubTab === 'reports' ? 'active' : ''}" data-dtab="reports">
          <i class="fa-solid fa-chart-simple" aria-hidden="true"></i> Relatórios
        </button>
        <button type="button" class="data-sidebar-btn ${state.dataSubTab === 'audio' ? 'active' : ''}" data-dtab="audio">
          <i class="fa-solid fa-headphones" aria-hidden="true"></i> Galeria
        </button>
        <button type="button" class="data-sidebar-btn ${state.dataSubTab === 'downloads' ? 'active' : ''}" data-dtab="downloads">
          <i class="fa-solid fa-download" aria-hidden="true"></i> Downloads
        </button>
        <button type="button" class="data-sidebar-btn ${isMap ? 'active' : ''}" data-dtab="map">
          <i class="fa-solid fa-location-dot" aria-hidden="true"></i> Mapa
        </button>
      </nav>
      <div id="data-subtab-host" class="data-content ${isMap ? 'is-map-mode' : ''}"></div>
    </div>
  `;

  host.querySelectorAll('.data-sidebar-btn[data-dtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.dataSubTab = btn.dataset.dtab;
      renderDataSection(host, form);
    });
  });

  const subHost = host.querySelector('#data-subtab-host');
  if (!subHost) return;
  if (state.dataSubTab === 'table') await renderTableSubtab(subHost, form);
  else if (state.dataSubTab === 'reports') await renderReportsSubtab(subHost, form);
  else if (state.dataSubTab === 'audio') await renderAudioGallerySubtab(subHost, form);
  else if (state.dataSubTab === 'map') await renderMapSubtab(subHost, form);
  else renderDownloadsSubtab(subHost, form);
}
