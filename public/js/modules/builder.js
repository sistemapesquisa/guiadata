import { state, QUESTION_TYPES } from '../core/state.js';
import { apiFetch, apiDownload } from '../core/api.js';
import { escapeHtml, slugifyVarId, formatDateTime, showToast, openModal, closeModal, confirmDialog } from '../core/ui.js';
import { loadForms } from './projects.js';
import { saveItemToLibrary } from './library.js';
import { renderInteractiveFormSession } from './collector.js';

function pushUndoSnapshot() {
  if (!state.builderForm) return;
  state.undoStack.push(JSON.stringify(state.builderForm));
  if (state.undoStack.length > 40) state.undoStack.shift();
  state.redoStack = [];
}

export function initBuilderForm(form) {
  state.builderForm = JSON.parse(JSON.stringify(form));
  if (!Array.isArray(state.builderForm.questions)) state.builderForm.questions = [];
  if (!state.builderForm.settings) state.builderForm.settings = {};
  state.builderTab = 'questions';
  state.builderDrawerIdx = null;
  state.builderSearch = '';
  state.undoStack = [];
  state.redoStack = [];
}

function getTypeMeta(type) {
  return QUESTION_TYPES.find((t) => t.value === type) || { value: type, label: type, icon: 'fa-solid fa-circle-question' };
}

function buildQuestionByType(type, indexNum) {
  const q = {
    id: `${type === 'audio_record' ? 'q_audio' : (type === 'geopoint' ? 'q_gps' : 'q')}_${indexNum}`,
    text: type === 'begin_group' ? `Seção ${indexNum}` : (type === 'end_group' ? 'Fim da seção' : `Nova questão ${indexNum}`),
    type,
    required: !['note', 'begin_group', 'end_group', 'calculate'].includes(type)
  };
  if (['select_one', 'select_multiple', 'rank'].includes(type)) {
    q.options = [
      { name: 'op_1', label: 'Opção 1' },
      { name: 'op_2', label: 'Opção 2' }
    ];
  } else if (type === 'range') {
    q.parameters = { start: 0, end: 10, step: 1 };
  } else if (type === 'matrix') {
    q.matrixRows = ['Atendimento', 'Infraestrutura'];
    q.matrixCols = ['Ótimo', 'Bom', 'Regular', 'Ruim'];
  }
  return q;
}

function renderContextualSection(q, idx) {
  const t = q.type;
  const f = state.builderForm;
  const hasCascade = Boolean(q._cascadeParentId || q.choice_filter);

  if (['select_one', 'select_multiple', 'rank', 'single_choice', 'multiple_choice'].includes(t)) {
    const opts = Array.isArray(q.options) ? q.options : [];
    const rowsHtml = opts.map((opt, oIdx) => {
      const val = typeof opt === 'object' ? (opt.name ?? opt.value ?? '') : String(opt);
      const lbl = typeof opt === 'object' ? (opt.label ?? opt.name ?? '') : String(opt);
      const filterVal = typeof opt === 'object' ? (opt.filter ?? '') : '';
      return `
        <div class="opt-row" data-opt-idx="${oIdx}">
          <input type="text" class="input input-sm opt-label" value="${escapeHtml(lbl)}" placeholder="Rótulo da opção">
          <input type="text" class="input input-sm opt-code" value="${escapeHtml(val)}" placeholder="código">
          ${hasCascade ? `<input type="text" class="input input-sm opt-filter" value="${escapeHtml(filterVal)}" placeholder="codigo_pai">` : ''}
          <button type="button" class="btn-icon" data-opt-del="${oIdx}" title="Remover opção"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        </div>
      `;
    }).join('');

    return `
      <div class="q-context-panel">
        <div class="row-between">
          <span class="field-label">Opções de Resposta (${opts.length})${hasCascade ? ' · Cascata ativa' : ''}</span>
          <div class="row-gap-sm">
            <button type="button" class="btn btn-sm btn-ghost" data-preset="yesno">Sim / Não</button>
            <button type="button" class="btn btn-sm btn-ghost" data-preset="likert">Likert 5</button>
            <button type="button" class="btn btn-sm" data-add-opt="${idx}">+ Opção</button>
          </div>
        </div>
        <div class="stack-xs">
          ${rowsHtml || '<span class="text-xs text-muted">Adicione opções abaixo.</span>'}
          <input type="text" class="opt-add-ghost" data-quick-opt="${idx}" placeholder="+ Clique aqui para adicionar outra opção (aperte Enter)...">
        </div>
      </div>
    `;
  }

  if (t === 'matrix') {
    const rows = Array.isArray(q.matrixRows) ? q.matrixRows : ['Atendimento', 'Infraestrutura'];
    const cols = Array.isArray(q.matrixCols) ? q.matrixCols : ['Ótimo', 'Bom', 'Regular', 'Ruim'];
    return `
      <div class="q-context-panel">
        <div class="grid-2">
          <div class="field field-inline">
            <label class="field-label">Linhas / Itens (um por linha)</label>
            <textarea class="textarea" data-matrix="rows">${escapeHtml(rows.join('\n'))}</textarea>
          </div>
          <div class="field field-inline">
            <label class="field-label">Colunas / Escala (uma por linha)</label>
            <textarea class="textarea" data-matrix="cols">${escapeHtml(cols.join('\n'))}</textarea>
          </div>
        </div>
      </div>
    `;
  }

  if (t === 'date' || t === 'datetime') {
    const app = q.appearance || '';
    const cons = q.constraint || '';
    return `
      <div class="q-context-panel">
        <div class="q-context-row">
          <div class="field field-inline">
            <label class="field-label">Formato de calendário</label>
            <select class="select" data-prop="appearance">
              <option value="" ${app === '' ? 'selected' : ''}>Calendário Completo</option>
              <option value="month-year" ${app === 'month-year' ? 'selected' : ''}>Mês e Ano</option>
              <option value="year" ${app === 'year' ? 'selected' : ''}>Apenas Ano</option>
            </select>
          </div>
          <div class="field field-inline">
            <label class="field-label">Restrição de data</label>
            <div class="row-gap-sm">
              <button type="button" class="btn btn-sm ${cons.includes('<= today()') ? 'btn-primary' : ''}" data-date-rule="past">Até hoje</button>
              <button type="button" class="btn btn-sm ${cons.includes('>= today()') ? 'btn-primary' : ''}" data-date-rule="future">Futura</button>
              <button type="button" class="btn btn-sm" data-date-rule="clear">Livre</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (t === 'image') {
    const app = q.appearance || '';
    const maxPx = (q.parameters && q.parameters['max-pixels']) || '';
    return `
      <div class="q-context-panel">
        <div class="q-context-row">
          <div class="field field-inline">
            <label class="field-label">Origem permitida</label>
            <select class="select" data-prop="appearance">
              <option value="" ${app === '' ? 'selected' : ''}>Câmera ou Galeria</option>
              <option value="new" ${app === 'new' ? 'selected' : ''}>Apenas Câmera (ao vivo)</option>
            </select>
          </div>
          <div class="field field-inline">
            <label class="field-label">Tamanho da foto</label>
            <select class="select" data-param="max-pixels">
              <option value="" ${maxPx === '' ? 'selected' : ''}>Original do aparelho</option>
              <option value="1280" ${String(maxPx) === '1280' ? 'selected' : ''}>Padrão (1280px)</option>
              <option value="800" ${String(maxPx) === '800' ? 'selected' : ''}>Compacta (800px)</option>
            </select>
          </div>
        </div>
      </div>
    `;
  }

  if (t === 'geopoint') {
    const cur = q.constraint || '';
    return `
      <div class="q-context-panel">
        <div class="row-between">
          <span class="field-label">Precisão mínima de satélite (GPS)</span>
          <div class="row-gap-sm">
            <button type="button" class="btn btn-sm ${cur.includes('<= 15') ? 'btn-primary' : ''}" data-gps-acc="15">≤ 15m</button>
            <button type="button" class="btn btn-sm ${cur.includes('<= 25') ? 'btn-primary' : ''}" data-gps-acc="25">≤ 25m</button>
            <button type="button" class="btn btn-sm ${cur.includes('<= 50') ? 'btn-primary' : ''}" data-gps-acc="50">≤ 50m (Padrão)</button>
            <button type="button" class="btn btn-sm ${!cur ? 'btn-primary' : ''}" data-gps-acc="clear">Livre (Indoor)</button>
          </div>
        </div>
      </div>
    `;
  }

  if (t === 'audio_record' || t === 'audio') {
    return `
      <div class="q-context-panel">
        <span class="text-xs text-secondary">Grava áudio real da entrevista no coletor Web/ODK e vincula o link direto de reprodução no Excel (.xlsx).</span>
      </div>
    `;
  }

  if (t === 'calculate') {
    const calc = (q.parameters && q.parameters.calculation) || '';
    return `
      <div class="q-context-panel">
        <div class="field field-inline">
          <label class="field-label">Fórmula de cálculo</label>
          <input type="text" class="input input-mono" data-param="calculation" value="${escapeHtml(calc)}" placeholder="Ex: \${q_a} + \${q_b}">
        </div>
      </div>
    `;
  }

  if (t === 'range' || t === 'integer' || t === 'decimal') {
    const min = q.parameters && q.parameters.start !== undefined ? q.parameters.start : '';
    const max = q.parameters && q.parameters.end !== undefined ? q.parameters.end : '';
    return `
      <div class="q-context-panel">
        <div class="q-context-row">
          <div class="field field-inline">
            <label class="field-label">Valor mínimo</label>
            <input type="number" class="input input-sm" data-param="start" value="${escapeHtml(min)}" placeholder="Ex: 0">
          </div>
          <div class="field field-inline">
            <label class="field-label">Valor máximo</label>
            <input type="number" class="input input-sm" data-param="end" value="${escapeHtml(max)}" placeholder="Ex: 100">
          </div>
        </div>
      </div>
    `;
  }

  return '';
}

function getReadableLogicBadge(q, allQuestions) {
  if (q._logic && Array.isArray(q._logic.rules) && q._logic.rules.length > 0) {
    const r = q._logic.rules[0];
    const parent = allQuestions.find((x) => x.id === r.targetId);
    const pName = parent ? (parent.text || parent.id).slice(0, 26) : r.targetId;
    if (r.op === 'not_empty') return `Exibir se ${pName} preenchida`;
    return `Se ${pName} ${r.op} ${r.val}`;
  }
  if (q.relevant) return `Condição: ${q.relevant}`;
  return '';
}

function compileSingleVisualRule(rule) {
  if (!rule || !rule.targetId) return '';
  if (rule.op === 'not_empty') return `\${${rule.targetId}} != ''`;
  if (rule.op === 'selected') return `selected(\${${rule.targetId}}, '${rule.val}')`;
  if (['>', '<'].includes(rule.op) && /^-?\d+(\.\d+)?$/.test(String(rule.val || ''))) {
    return `\${${rule.targetId}} ${rule.op} ${rule.val}`;
  }
  return `\${${rule.targetId}} ${rule.op} '${String(rule.val || '').replace(/'/g, '')}'`;
}

function renderCardDrawer(q, idx) {
  if (state.builderDrawerIdx !== idx) return '';
  const allQs = state.builderForm.questions || [];
  const prevQs = allQs.slice(0, idx).filter((pq) => pq && pq.id && !['begin_group', 'end_group', 'begin_repeat', 'end_repeat', 'note'].includes(pq.type));
  const choicePrevQs = prevQs.filter((pq) => ['select_one', 'single_choice'].includes(pq.type));

  const rule = (q._logic && Array.isArray(q._logic.rules) && q._logic.rules[0]) ? q._logic.rules[0] : { targetId: '', op: '=', val: '' };
  const selectedParent = prevQs.find((pq) => pq.id === rule.targetId) || null;
  const parentOpts = (selectedParent && Array.isArray(selectedParent.options)) ? selectedParent.options : [];

  const valControlHtml = rule.op === 'not_empty'
    ? '<span class="text-xs text-muted">(Não precisa informar valor)</span>'
    : (parentOpts.length > 0
      ? `<select class="select input-sm" data-logic="val">
          <option value="">-- Escolha uma opção --</option>
          ${parentOpts.map((o) => {
            const c = typeof o === 'object' ? (o.name ?? o.value) : o;
            const l = typeof o === 'object' ? (o.label ?? o.name) : o;
            return `<option value="${escapeHtml(c)}" ${String(rule.val) === String(c) ? 'selected' : ''}>${escapeHtml(l)} (${escapeHtml(c)})</option>`;
          }).join('')}
        </select>`
      : `<input type="text" class="input input-sm" data-logic="val" value="${escapeHtml(rule.val || '')}" placeholder="Valor esperado...">`);

  const cascadeParentId = q._cascadeParentId || '';
  const isChoice = ['select_one', 'select_multiple', 'rank'].includes(q.type);
  const canValidate = !['note', 'begin_group', 'end_group', 'audio_record', 'audio', 'image', 'geopoint'].includes(q.type);

  return `
    <div class="q-drawer">
      <div class="stack-xs">
        <div class="row-between">
          <span class="field-label">Lógica de Pulo Visual (quando exibir esta pergunta?)</span>
          ${(q._logic || q.relevant) ? `<button type="button" class="btn btn-sm btn-ghost" data-act="clear-logic">Limpar condição</button>` : ''}
        </div>
        ${prevQs.length > 0 ? `
          <div class="logic-builder-row">
            <select class="select input-sm" data-logic="targetId">
              <option value="">-- Sempre exibir (sem regra de pulo) --</option>
              ${prevQs.map((pq, pIdx) => `<option value="${escapeHtml(pq.id)}" ${rule.targetId === pq.id ? 'selected' : ''}>#${pIdx + 1} · ${escapeHtml((pq.text || pq.id).slice(0, 42))}</option>`).join('')}
            </select>
            <select class="select input-sm" data-logic="op">
              <option value="=" ${rule.op === '=' ? 'selected' : ''}>é igual a</option>
              <option value="!=" ${rule.op === '!=' ? 'selected' : ''}>é diferente de</option>
              <option value="selected" ${rule.op === 'selected' ? 'selected' : ''}>contém opção</option>
              <option value="not_empty" ${rule.op === 'not_empty' ? 'selected' : ''}>foi respondida</option>
              <option value=">" ${rule.op === '>' ? 'selected' : ''}>maior que</option>
              <option value="<" ${rule.op === '<' ? 'selected' : ''}>menor que</option>
            </select>
            ${valControlHtml}
            <button type="button" class="btn btn-sm btn-primary" data-act="apply-logic">Aplicar</button>
          </div>
        ` : '<span class="text-xs text-muted">Adicione perguntas antes desta para criar regras de pulo.</span>'}
      </div>

      ${isChoice && choicePrevQs.length > 0 ? `
        <div class="q-context-row">
          <div class="field field-inline">
            <label class="field-label">Filtro em Cascata (filtrar opções conforme pergunta pai)</label>
            <select class="select input-sm" data-cascade-parent>
              <option value="">Sem filtro cascata</option>
              ${choicePrevQs.map((pq) => `<option value="${escapeHtml(pq.id)}" ${cascadeParentId === pq.id ? 'selected' : ''}>${escapeHtml(pq.text || pq.id)}</option>`).join('')}
            </select>
          </div>
        </div>
      ` : ''}

      <div class="q-context-row">
        <div class="field field-inline">
          <label class="field-label">Condição avançada (opcional)</label>
          <input type="text" class="input input-mono input-sm" data-prop="relevant" value="${escapeHtml(q.relevant || '')}" placeholder="Gerado automaticamente pela lógica visual acima">
        </div>
        ${canValidate ? `
          <div class="field field-inline">
            <label class="field-label">Regra de validação (opcional)</label>
            <input type="text" class="input input-mono input-sm" data-prop="constraint" value="${escapeHtml(q.constraint || '')}" placeholder="Ex: . >= 16 and . <= 120">
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function openTypePickerModal(insertAtIdx, onPick) {
  const groups = ['Escolha', 'Texto & Número', 'Data & Hora', 'Mídia & Local', 'Estrutura'];
  const groupsHtml = groups.map((gName) => {
    const items = QUESTION_TYPES.filter((t) => t.group === gName);
    return `
      <div class="stack-xs">
        <span class="field-label">${escapeHtml(gName)}</span>
        <div class="type-picker-grid">
          ${items.map((t) => `
            <button type="button" class="type-picker-btn" data-pick-type="${escapeHtml(t.value)}">
              <i class="${escapeHtml(t.icon)}" aria-hidden="true"></i>
              <span>
                <span class="type-picker-name">${escapeHtml(t.label)}</span>
                <span class="type-picker-desc">${escapeHtml(t.desc)}</span>
              </span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  openModal({
    title: 'Escolha o Tipo de Pergunta',
    wide: true,
    bodyHtml: `<div class="stack-md">${groupsHtml}</div>`,
    buttons: [{ label: 'Cancelar', variant: 'btn-ghost' }],
    onMount: (bodyEl) => {
      bodyEl.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-pick-type]');
        if (!btn) return;
        closeModal();
        onPick(btn.dataset.pickType, insertAtIdx);
      });
    }
  });
}

export function openEnketoPreviewModal(formObj) {
  openModal({
    title: `Pré-visualização Interativa · ${formObj.title}`,
    wide: true,
    bodyHtml: '<div id="enketo-preview-host"></div>',
    buttons: [{ label: 'Fechar pré-visualização', variant: 'btn-ghost' }],
    onMount: (bodyEl) => {
      const host = bodyEl.querySelector('#enketo-preview-host');
      if (host) {
        renderInteractiveFormSession(host, JSON.parse(JSON.stringify(formObj)), { previewOnly: true });
      }
    }
  });
}

async function openVersionHistoryModal(formId) {
  try {
    const res = await apiFetch(`/api/forms/${encodeURIComponent(formId)}/version-history`);
    const stats = Array.isArray(res.versionStats) ? res.versionStats : [];
    const rowsHtml = stats.map((v) => `
      <tr>
        <td class="cell-mono">V${escapeHtml(v.form_version)}</td>
        <td>${escapeHtml(v.interview_count)} coletas</td>
        <td>${formatDateTime(v.first_collected)}</td>
        <td>${formatDateTime(v.last_collected)}</td>
      </tr>
    `).join('');

    openModal({
      title: 'Histórico de Versões do Questionário',
      wide: true,
      bodyHtml: `
        <div class="stack-sm">
          <div class="row-between">
            <span class="text-sm text-secondary">Versão ativa: <strong>V${escapeHtml(res.form?.currentVersion || 1)}</strong> · ${escapeHtml(res.form?.questionCount || 0)} perguntas</span>
            <span class="badge badge-ok">${res.form?.status === 'published' ? 'Implementado' : 'Rascunho'}</span>
          </div>
          ${stats.length > 0 ? `
            <div class="table-scroll">
              <table class="table">
                <thead><tr><th>Versão</th><th>Coletas</th><th>Primeira</th><th>Última</th></tr></thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          ` : '<p class="text-sm text-muted">Nenhuma entrevista registrada nas versões anteriores.</p>'}
        </div>
      `,
      buttons: [{ label: 'Fechar', variant: 'btn-primary' }]
    });
  } catch (err) {
    showToast('error', err.message);
  }
}

function renderQuestionsTab() {
  const f = state.builderForm;
  const qs = f.questions || [];
  const search = state.builderSearch.toLowerCase().trim();

  const itemsHtml = qs.map((q, idx) => {
    if (search && !String(q.text || '').toLowerCase().includes(search) && !String(q.id || '').toLowerCase().includes(search)) {
      return '';
    }
    const isStructural = ['begin_group', 'end_group', 'note'].includes(q.type);
    const meta = getTypeMeta(q.type);
    const logicSummary = getReadableLogicBadge(q, qs);

    return `
      <div class="q-insert-divider" data-insert-at="${idx}">
        <span class="q-insert-line"></span>
        <button type="button" class="q-insert-btn" data-insert-at="${idx}">+ Inserir aqui</button>
        <span class="q-insert-line"></span>
      </div>
      <article class="q-card ${q.type === 'begin_group' || q.type === 'end_group' ? 'is-group' : ''}" data-q-idx="${idx}">
        <div class="q-card-head">
          <div class="q-card-left">
            <span class="drag-handle" title="Arrastar para reordenar"><i class="fa-solid fa-grip-vertical" aria-hidden="true"></i></span>
            <span class="q-num">#${idx + 1}</span>
            <div class="q-title-wrap">
              <input type="text" class="q-label-input" data-prop="text" value="${escapeHtml(q.text || '')}" placeholder="Enunciado da questão">
              <input type="text" class="q-hint-input" data-prop="hint" value="${escapeHtml(q.hint || '')}" placeholder="Orientação ao entrevistador (opcional)">
            </div>
          </div>

          <div class="q-card-actions">
            <button type="button" class="q-type-chip" data-act="change-type" title="Trocar tipo da pergunta">
              <i class="${escapeHtml(meta.icon)}" aria-hidden="true"></i>
              <span>${escapeHtml(meta.label)}</span>
            </button>
            ${!isStructural ? `
              <button type="button" class="btn btn-sm ${q.required ? 'btn-accent' : 'btn-ghost'}" data-act="req" title="Tornar pergunta obrigatória ou opcional">${q.required ? 'Obrigatória' : 'Opcional'}</button>
              <button type="button" class="btn btn-sm ${state.builderDrawerIdx === idx ? 'btn-primary' : ''}" data-act="drawer" title="Regras de exibição e validação"><i class="fa-solid fa-sliders" aria-hidden="true"></i> Regras</button>
              <button type="button" class="btn-icon" data-act="save-lib" title="Salvar na Minha Biblioteca"><i class="fa-solid fa-bookmark" aria-hidden="true"></i></button>
            ` : ''}
            <button type="button" class="btn-icon" data-act="dup" title="Duplicar pergunta"><i class="fa-regular fa-copy" aria-hidden="true"></i></button>
            <button type="button" class="btn-icon" data-act="del" title="Excluir pergunta"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
          </div>
        </div>

        <div class="q-meta-strip">
          <span class="xml-chip">código: <input type="text" data-prop="id" value="${escapeHtml(q.id || '')}" aria-label="Código da variável"></span>
          ${q.required ? '<span class="badge badge-accent">Obrigatória</span>' : ''}
          ${logicSummary ? `<span class="badge badge-muted">${escapeHtml(logicSummary)}</span>` : ''}
          ${(q.choice_filter || q._cascadeParentId) ? '<span class="badge badge-muted">Cascata</span>' : ''}
        </div>

        ${renderContextualSection(q, idx)}
        ${renderCardDrawer(q, idx)}
      </article>
    `;
  }).join('');

  const libraryQuickBtns = (state.library || []).slice(0, 5).map((item) =>
    `<button type="button" class="btn btn-sm" data-insert-lib="${escapeHtml(item.id)}">+ ${escapeHtml(item.title)}</button>`
  ).join('');

  return `
    <div class="toolbar">
      <div class="toolbar-group">
        <div class="search-field">
          <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
          <input id="builder-search" type="search" class="input" placeholder="Filtrar variáveis..." value="${escapeHtml(state.builderSearch)}">
        </div>
        ${libraryQuickBtns}
      </div>
      <div class="toolbar-group">
        <button type="button" class="btn btn-sm" id="btn-open-lib-picker"><i class="fa-regular fa-bookmark" aria-hidden="true"></i> Da Biblioteca (${(state.library || []).length})</button>
        <button type="button" class="btn btn-sm" id="btn-sphinx-import"><i class="fa-solid fa-bolt" aria-hidden="true"></i> Colar pergunta em texto</button>
        <button type="button" class="btn btn-sm btn-primary" id="btn-open-type-picker"><i class="fa-solid fa-plus" aria-hidden="true"></i> Adicionar pergunta</button>
      </div>
    </div>

    <div id="builder-q-list" class="q-timeline">
      ${itemsHtml || '<div class="surface empty-box"><h3>Nenhuma questão ainda</h3><p class="text-sm">Adicione sua primeira questão usando os botões abaixo.</p></div>'}
    </div>

    <div class="add-dock">
      <div class="row-gap-sm">
        <button type="button" class="btn btn-sm btn-primary" data-quick-add="select_one">+ Seleção única</button>
        <button type="button" class="btn btn-sm" data-quick-add="select_multiple">+ Múltipla</button>
        <button type="button" class="btn btn-sm" data-quick-add="text">+ Texto</button>
        <button type="button" class="btn btn-sm" data-quick-add="integer">+ Número</button>
        <button type="button" class="btn btn-sm" data-quick-add="date">+ Data</button>
        <button type="button" class="btn btn-sm" data-quick-add="geopoint">+ GPS</button>
        <button type="button" class="btn btn-sm" data-quick-add="image">+ Foto</button>
        <button type="button" class="btn btn-sm" data-quick-add="audio_record">+ Áudio</button>
      </div>
    </div>
  `;
}

function renderXlsformTab() {
  const qs = state.builderForm.questions || [];
  const rowsHtml = qs.map((q, idx) => `
    <tr>
      <td class="text-muted">${idx + 1}</td>
      <td class="cell-mono">${escapeHtml(q.type)}</td>
      <td class="cell-mono">${escapeHtml(q.id)}</td>
      <td>${escapeHtml(q.text)}</td>
      <td>${q.required ? 'Sim' : 'Não'}</td>
      <td class="cell-mono text-secondary">${escapeHtml(q.relevant || '')}</td>
      <td class="cell-mono text-secondary">${escapeHtml(q.constraint || '')}</td>
    </tr>
  `).join('');

  return `
    <div class="surface">
      <div class="surface-pad row-between">
        <span class="text-sm text-secondary">Resumo estruturado de todas as perguntas e regras do questionário.</span>
        <button type="button" class="btn btn-sm" id="btn-export-xlsform-file"><i class="fa-solid fa-download" aria-hidden="true"></i> Baixar Planilha (.xlsx)</button>
      </div>
      <div class="table-scroll">
        <table class="table">
          <thead>
            <tr><th>#</th><th>Tipo</th><th>Código</th><th>Pergunta</th><th>Obrigatória</th><th>Condição</th><th>Validação</th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

function renderQuotasTab() {
  const f = state.builderForm;
  const quotas = Array.isArray(f.settings && f.settings.quotas) ? f.settings.quotas : [];
  const choiceQs = (f.questions || []).filter((q) => ['select_one', 'single_choice'].includes(q.type));

  const rowsHtml = quotas.map((qt, idx) => `
    <tr data-qt-idx="${idx}">
      <td>${escapeHtml(qt.question_text || qt.question_id)}</td>
      <td class="cell-mono">${escapeHtml(qt.target_value)}</td>
      <td><input type="number" class="input input-sm col-w-sm" data-qt-target="${idx}" value="${escapeHtml(qt.target_count)}" min="1"></td>
      <td><button type="button" class="btn-icon" data-qt-del="${idx}" title="Remover cota"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></td>
    </tr>
  `).join('');

  const qOpts = choiceQs.map((q) => `<option value="${escapeHtml(q.id)}">${escapeHtml(q.text)}</option>`).join('');

  return `
    <div class="surface surface-pad section-stack">
      <div>
        <h2 class="modal-title">Cotas Amostrais</h2>
        <p class="text-sm text-secondary">Defina metas de coleta por estrato (ex: Zona Norte = 10, Feminino = 21).</p>
      </div>
      <div class="q-context-row">
        <div class="field field-inline">
          <label class="field-label" for="qt-var-select">Variável</label>
          <select id="qt-var-select" class="select">${qOpts || '<option value="">Nenhuma seleção única</option>'}</select>
        </div>
        <div class="field field-inline">
          <label class="field-label" for="qt-val-input">Categoria / Código</label>
          <input id="qt-val-input" type="text" class="input" placeholder="Ex: norte">
        </div>
        <div class="field field-inline">
          <label class="field-label" for="qt-limit-input">Meta</label>
          <input id="qt-limit-input" type="number" class="input" value="10" min="1">
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-quota">+ Adicionar cota</button>
      </div>
      ${quotas.length > 0 ? `
        <div class="table-scroll">
          <table class="table">
            <thead><tr><th>Variável</th><th>Categoria</th><th>Meta</th><th></th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      ` : '<p class="text-sm text-muted">Nenhuma cota configurada neste projeto.</p>'}
    </div>
  `;
}

function renderBuilderSettingsPanel(f) {
  const s = f.settings || {};
  const layoutMode = s.form_layout || 'pages';
  const collectMeta = s.collect_metadata !== false;
  const meta = (s.metadata && typeof s.metadata === 'object') ? s.metadata : {};
  const isMeta = (k, defVal) => (meta[k] !== undefined ? Boolean(meta[k]) : defVal);

  return `
    <aside class="builder-settings-panel" aria-label="Layout e configurações do formulário">
      <div class="builder-settings-group">
        <div class="row-between">
          <h2 class="modal-title">Layout e configurações</h2>
        </div>
        <div class="field field-inline">
          <label class="field-label" for="bf-layout-select">Modo de exibição na coleta</label>
          <select id="bf-layout-select" class="select input-sm">
            <option value="pages" ${layoutMode === 'pages' ? 'selected' : ''}>Uma pergunta por tela (Padrão ODK / Web)</option>
            <option value="single_page" ${layoutMode === 'single_page' ? 'selected' : ''}>Página única — todas na mesma tela (ODK &amp; Web)</option>
          </select>
        </div>
      </div>

      <div class="builder-settings-group">
        <span class="field-label">Metadados automáticos (invisíveis)</span>
        <div class="meta-check-grid">
          <label class="meta-check-item"><input type="checkbox" data-bmeta="start" ${isMeta('start', collectMeta) ? 'checked' : ''}> Hora de início</label>
          <label class="meta-check-item"><input type="checkbox" data-bmeta="end" ${isMeta('end', collectMeta) ? 'checked' : ''}> Hora de fim</label>
          <label class="meta-check-item"><input type="checkbox" data-bmeta="today" ${isMeta('today', collectMeta) ? 'checked' : ''}> Data de hoje</label>
          <label class="meta-check-item"><input type="checkbox" data-bmeta="username" ${isMeta('username', false) ? 'checked' : ''}> Usuário</label>
          <label class="meta-check-item"><input type="checkbox" data-bmeta="deviceid" ${isMeta('deviceid', collectMeta) ? 'checked' : ''}> ID aparelho</label>
          <label class="meta-check-item"><input type="checkbox" data-bmeta="phonenumber" ${isMeta('phonenumber', false) ? 'checked' : ''}> Telefone</label>
          <label class="meta-check-item"><input type="checkbox" data-bmeta="start_geopoint" ${isMeta('start_geopoint', false) ? 'checked' : ''}> GPS ao abrir</label>
          <label class="meta-check-item"><input type="checkbox" data-bmeta="audit" ${isMeta('audit', false) ? 'checked' : ''}> Trilha tempo</label>
        </div>
      </div>

      <div class="builder-settings-group">
        <span class="field-label">Áudio de auditoria em segundo plano</span>
        <label class="switch-row">
          <span>Gravar áudio automaticamente no ODK Collect</span>
          <input type="checkbox" id="bf-bg-audio" ${s.audit_audio ? 'checked' : ''}>
        </label>
        ${s.audit_audio ? `
          <div class="field field-inline">
            <label class="field-label" for="bf-audio-quality">Qualidade do arquivo</label>
            <select id="bf-audio-quality" class="select input-sm">
              <option value="low" ${(!s.audio_quality || s.audio_quality === 'low') ? 'selected' : ''}>Padrão — Voz nítida (toca no navegador e no Excel)</option>
              <option value="normal" ${s.audio_quality === 'normal' ? 'selected' : ''}>Alta definição (toca no navegador e no Excel)</option>
              <option value="voice-only" ${s.audio_quality === 'voice-only' ? 'selected' : ''}>Econômica (apenas reprodutor externo)</option>
            </select>
          </div>
        ` : ''}
        <span class="text-xs text-muted">Cada entrevista enviada com áudio recebe link direto clicável na planilha Excel.</span>
      </div>
    </aside>
  `;
}

export function renderBuilderSection(host, formObj, navActions) {
  if (!state.builderForm || state.builderForm.id !== formObj.id) {
    initBuilderForm(formObj);
  }
  const f = state.builderForm;

  let bodyHtml = '';
  if (state.builderTab === 'questions') bodyHtml = renderQuestionsTab();
  else if (state.builderTab === 'xlsform') bodyHtml = renderXlsformTab();
  else if (state.builderTab === 'quotas') bodyHtml = renderQuotasTab();
  else bodyHtml = `<div id="xml-preview-host" class="code-viewer">Carregando OpenRosa XML...</div>`;

  const showRightPanel = state.builderTab === 'questions' && state.builderSettingsOpen;

  host.innerHTML = `
    <div class="ws-body-pad">
      <div class="builder-actionbar">
        <div class="builder-title-wrap">
          <input id="builder-title-input" type="text" class="builder-title-input" value="${escapeHtml(f.title || '')}" aria-label="Título do questionário">
          <button type="button" class="btn btn-sm" id="btn-version-history"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> V${escapeHtml(f.version || 1)}</button>
        </div>
        <div class="row-gap-sm">
          <button type="button" class="btn-icon" id="btn-undo" title="Desfazer" ${state.undoStack.length === 0 ? 'disabled' : ''}><i class="fa-solid fa-rotate-left" aria-hidden="true"></i></button>
          <button type="button" class="btn-icon" id="btn-redo" title="Refazer" ${state.redoStack.length === 0 ? 'disabled' : ''}><i class="fa-solid fa-rotate-right" aria-hidden="true"></i></button>
          <button type="button" class="btn btn-sm" id="btn-preview-enketo"><i class="fa-solid fa-eye" aria-hidden="true"></i> Pré-visualizar</button>
          <button type="button" class="btn btn-sm ${state.builderSettingsOpen ? 'btn-accent' : ''}" id="btn-toggle-settings"><i class="fa-solid fa-gear" aria-hidden="true"></i> Configurações</button>
          <button type="button" class="btn btn-sm" id="btn-save-form">Salvar</button>
          <button type="button" class="btn btn-sm btn-primary" id="btn-publish-form">${f.status === 'published' ? 'Republicar' : 'Implantar'}</button>
        </div>
      </div>

      <div class="tabs-bar" role="tablist">
        <button type="button" class="tab-link ${state.builderTab === 'questions' ? 'active' : ''}" data-btab="questions">Perguntas (${(f.questions || []).length})</button>
        <button type="button" class="tab-link ${state.builderTab === 'quotas' ? 'active' : ''}" data-btab="quotas">Cotas Amostrais</button>
        <button type="button" class="tab-link ${state.builderTab === 'xlsform' ? 'active' : ''}" data-btab="xlsform">Estrutura em Planilha</button>
      </div>

      <div class="builder-split ${showRightPanel ? '' : 'is-panel-closed'}">
        <div id="builder-tab-content">${bodyHtml}</div>
        ${showRightPanel ? renderBuilderSettingsPanel(f) : ''}
      </div>
    </div>
  `;

  bindBuilderEvents(host, formObj, navActions);
}

function bindBuilderEvents(host, formObj, navActions) {
  const f = state.builderForm;
  const rerender = () => renderBuilderSection(host, formObj, navActions);

  host.querySelector('#builder-title-input')?.addEventListener('input', (e) => {
    f.title = e.target.value;
  });

  host.querySelector('#btn-version-history')?.addEventListener('click', () => openVersionHistoryModal(f.id));
  host.querySelector('#btn-preview-enketo')?.addEventListener('click', () => openEnketoPreviewModal(f));
  host.querySelector('#btn-toggle-settings')?.addEventListener('click', () => {
    state.builderSettingsOpen = !state.builderSettingsOpen;
    rerender();
  });

  host.querySelector('#bf-layout-select')?.addEventListener('change', (e) => {
    if (!f.settings) f.settings = {};
    f.settings.form_layout = e.target.value === 'single_page' ? 'single_page' : 'pages';
  });

  host.querySelectorAll('[data-bmeta]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (!f.settings) f.settings = {};
      if (!f.settings.metadata || typeof f.settings.metadata !== 'object') {
        const base = f.settings.collect_metadata !== false;
        f.settings.metadata = { start: base, end: base, today: base, deviceid: base };
      }
      f.settings.metadata[cb.dataset.bmeta] = cb.checked;
      f.settings.collect_metadata = true;
    });
  });

  host.querySelector('#bf-bg-audio')?.addEventListener('change', (e) => {
    if (!f.settings) f.settings = {};
    f.settings.audit_audio = Boolean(e.target.checked);
    rerender();
  });

  host.querySelector('#bf-audio-quality')?.addEventListener('change', (e) => {
    if (!f.settings) f.settings = {};
    f.settings.audio_quality = e.target.value;
  });

  host.querySelector('#btn-undo')?.addEventListener('click', () => {
    if (state.undoStack.length === 0) return;
    state.redoStack.push(JSON.stringify(state.builderForm));
    state.builderForm = JSON.parse(state.undoStack.pop());
    rerender();
  });

  host.querySelector('#btn-redo')?.addEventListener('click', () => {
    if (state.redoStack.length === 0) return;
    state.undoStack.push(JSON.stringify(state.builderForm));
    state.builderForm = JSON.parse(state.redoStack.pop());
    rerender();
  });

  const saveCurrent = async (publishAfter = false) => {
    try {
      const payload = { ...f, status: publishAfter ? 'published' : f.status };
      const res = await apiFetch('/api/forms', { method: 'POST', body: JSON.stringify(payload) });
      if (res && res.form) state.builderForm = JSON.parse(JSON.stringify(res.form));
      await loadForms();
      showToast('success', publishAfter ? 'Formulário implementado no ODK Collect.' : 'Rascunho salvo.');
      if (publishAfter) navActions.openWorkspace(state.builderForm.id, 'form', state.builderForm);
      else rerender();
    } catch (err) {
      showToast('error', err.message);
    }
  };

  host.querySelector('#btn-save-form')?.addEventListener('click', () => saveCurrent(false));
  host.querySelector('#btn-publish-form')?.addEventListener('click', () => saveCurrent(true));

  host.querySelectorAll('.tab-link[data-btab]').forEach((tab) => {
    tab.addEventListener('click', async () => {
      state.builderTab = tab.dataset.btab;
      rerender();
      if (state.builderTab === 'xml') {
        try {
          const xmlText = await apiFetch(`/api/odk/forms/${encodeURIComponent(f.id)}`);
          const xmlHost = host.querySelector('#xml-preview-host');
          if (xmlHost) xmlHost.textContent = typeof xmlText === 'string' ? xmlText : JSON.stringify(xmlText);
        } catch (err) {
          const xmlHost = host.querySelector('#xml-preview-host');
          if (xmlHost) xmlHost.textContent = `Salve o formulário primeiro para gerar XML (${err.message}).`;
        }
      }
    });
  });

  if (state.builderTab === 'xlsform') {
    host.querySelector('#btn-export-xlsform-file')?.addEventListener('click', () =>
      apiDownload(`/api/forms/${encodeURIComponent(f.id)}/export-xlsform`, `${f.id}.xlsx`).catch((err) => showToast('error', err.message))
    );
  }

  if (state.builderTab === 'quotas') {
    const varSelect = host.querySelector('#qt-var-select');
    const valInput = host.querySelector('#qt-val-input');
    const limInput = host.querySelector('#qt-limit-input');
    host.querySelector('#btn-add-quota')?.addEventListener('click', async () => {
      const qId = varSelect?.value;
      const qObj = (f.questions || []).find((x) => x.id === qId);
      const val = valInput?.value.trim();
      const targetCount = Number(limInput?.value) || 10;
      if (!qId || !val) {
        showToast('warning', 'Escolha a variável e informe o código da categoria.');
        return;
      }
      if (!f.settings.quotas) f.settings.quotas = [];
      f.settings.quotas.push({
        id: `qt_${Date.now()}`,
        question_id: qId,
        question_text: qObj ? qObj.text : qId,
        target_value: val,
        target_count: targetCount
      });
      await apiFetch(`/api/forms/${encodeURIComponent(f.id)}/quotas`, {
        method: 'POST',
        body: JSON.stringify({ quotas: f.settings.quotas })
      }).catch(() => {});
      rerender();
      showToast('success', 'Cota adicionada.');
    });

    host.querySelectorAll('[data-qt-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        f.settings.quotas.splice(Number(btn.dataset.qtDel), 1);
        rerender();
      });
    });

    host.querySelectorAll('[data-qt-target]').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        f.settings.quotas[Number(inp.dataset.qtTarget)].target_count = Math.max(1, Number(e.target.value) || 1);
      });
    });
  }

  if (state.builderTab !== 'questions') return;

  const insertQuestionAt = (type, atIdx) => {
    pushUndoSnapshot();
    const newQ = buildQuestionByType(type, f.questions.length + 1);
    if (atIdx >= 0 && atIdx <= f.questions.length) f.questions.splice(atIdx, 0, newQ);
    else f.questions.push(newQ);
    state.builderDrawerIdx = null;
    rerender();
  };

  host.querySelector('#builder-search')?.addEventListener('input', (e) => {
    state.builderSearch = e.target.value;
    rerender();
  });

  host.querySelector('#btn-open-lib-picker')?.addEventListener('click', () => openLibraryPickerModal(f, rerender));
  host.querySelector('#btn-sphinx-import')?.addEventListener('click', () => openSphinxImportModal(rerender));
  host.querySelector('#btn-open-type-picker')?.addEventListener('click', () => openTypePickerModal(f.questions.length, insertQuestionAt));

  host.querySelectorAll('[data-insert-lib]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = state.library.find((x) => x.id === btn.dataset.insertLib);
      if (!item) return;
      pushUndoSnapshot();
      const items = Array.isArray(item.payload) ? item.payload : [item.payload];
      items.forEach((orig) => {
        const c = JSON.parse(JSON.stringify(orig));
        c.id = slugifyVarId(`${c.id}_${f.questions.length + 1}`, `q_${f.questions.length + 1}`);
        f.questions.push(c);
      });
      rerender();
      showToast('success', `"${item.title}" inserido.`);
    });
  });

  host.querySelectorAll('[data-quick-add]').forEach((btn) => {
    btn.addEventListener('click', () => insertQuestionAt(btn.dataset.quickAdd, f.questions.length));
  });

  const listEl = host.querySelector('#builder-q-list');
  if (listEl && typeof window.Sortable === 'function') {
    new window.Sortable(listEl, {
      handle: '.drag-handle',
      draggable: '.q-card',
      animation: 150,
      delay: 140,
      delayOnTouchOnly: true,
      touchStartThreshold: 5,
      onEnd: (evt) => {
        const fromIdx = Number(evt.item?.dataset?.qIdx);
        const cards = Array.from(listEl.querySelectorAll('.q-card'));
        const newIdx = cards.indexOf(evt.item);
        if (isNaN(fromIdx) || newIdx < 0 || fromIdx === newIdx) return;
        pushUndoSnapshot();
        const [moved] = f.questions.splice(fromIdx, 1);
        f.questions.splice(newIdx, 0, moved);
        state.builderDrawerIdx = null;
        rerender();
      }
    });
  }

  listEl?.addEventListener('input', (e) => {
    const card = e.target.closest('.q-card[data-q-idx]');
    if (!card) return;
    const q = f.questions[Number(card.dataset.qIdx)];
    if (!q) return;

    const prop = e.target.dataset.prop;
    if (prop) {
      q[prop] = e.target.value;
      return;
    }
    const param = e.target.dataset.param;
    if (param) {
      if (!q.parameters) q.parameters = {};
      q.parameters[param] = e.target.value;
      return;
    }
    const optRow = e.target.closest('.opt-row[data-opt-idx]');
    if (optRow) {
      const oIdx = Number(optRow.dataset.optIdx);
      const opt = q.options[oIdx];
      if (!opt) return;
      if (e.target.classList.contains('opt-label')) {
        if (typeof opt === 'object') opt.label = e.target.value;
        else q.options[oIdx] = { name: slugifyVarId(e.target.value, `op_${oIdx + 1}`), label: e.target.value };
      } else if (e.target.classList.contains('opt-code')) {
        if (typeof opt === 'object') opt.name = e.target.value;
        else q.options[oIdx] = { name: e.target.value, label: String(opt) };
      } else if (e.target.classList.contains('opt-filter')) {
        if (typeof opt === 'object') opt.filter = e.target.value.trim();
        else q.options[oIdx] = { name: slugifyVarId(String(opt)), label: String(opt), filter: e.target.value.trim() };
      }
      return;
    }
    const matrixKind = e.target.dataset.matrix;
    if (matrixKind === 'rows') q.matrixRows = e.target.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (matrixKind === 'cols') q.matrixCols = e.target.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  });

  listEl?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const inp = e.target.closest('input[data-quick-opt]');
    if (!inp) return;
    e.preventDefault();
    const label = inp.value.trim();
    if (!label) return;
    const qIdx = Number(inp.dataset.quickOpt);
    const q = f.questions[qIdx];
    if (!q) return;
    pushUndoSnapshot();
    if (!Array.isArray(q.options)) q.options = [];
    q.options.push({ name: slugifyVarId(label, `op_${q.options.length + 1}`), label });
    rerender();
    setTimeout(() => {
      host.querySelector(`input[data-quick-opt="${qIdx}"]`)?.focus();
    }, 10);
  });

  listEl?.addEventListener('change', (e) => {
    const quickOpt = e.target.closest('input[data-quick-opt]');
    if (quickOpt) {
      const label = quickOpt.value.trim();
      if (!label) return;
      const qIdx = Number(quickOpt.dataset.quickOpt);
      const q = f.questions[qIdx];
      if (!q) return;
      pushUndoSnapshot();
      if (!Array.isArray(q.options)) q.options = [];
      q.options.push({ name: slugifyVarId(label, `op_${q.options.length + 1}`), label });
      rerender();
      return;
    }
    const card = e.target.closest('.q-card[data-q-idx]');
    if (!card) return;
    const q = f.questions[Number(card.dataset.qIdx)];
    if (!q) return;

    if (e.target.dataset.prop === 'appearance' || e.target.dataset.param === 'max-pixels') {
      if (e.target.dataset.prop) q[e.target.dataset.prop] = e.target.value;
      if (e.target.dataset.param) {
        if (!q.parameters) q.parameters = {};
        q.parameters[e.target.dataset.param] = e.target.value;
      }
    } else if (e.target.dataset.logic === 'targetId') {
      pushUndoSnapshot();
      const targetId = e.target.value;
      if (!targetId) {
        delete q._logic;
        q.relevant = '';
      } else {
        const curOp = card.querySelector('[data-logic="op"]')?.value || '=';
        q._logic = { conjunction: 'AND', rules: [{ targetId, op: curOp, val: '' }] };
      }
      rerender();
    } else if (e.target.dataset.logic === 'op') {
      if (q._logic && q._logic.rules && q._logic.rules[0]) {
        q._logic.rules[0].op = e.target.value;
        rerender();
      }
    } else if (e.target.dataset.logic === 'val') {
      if (q._logic && q._logic.rules && q._logic.rules[0]) {
        q._logic.rules[0].val = e.target.value;
      }
    } else if (e.target.hasAttribute('data-cascade-parent')) {
      pushUndoSnapshot();
      const pid = e.target.value;
      if (pid) {
        q._cascadeParentId = pid;
        q.choice_filter = `filter = \${${pid}}`;
      } else {
        delete q._cascadeParentId;
        q.choice_filter = '';
      }
      rerender();
    }
  });

  listEl?.addEventListener('click', async (e) => {
    const insBtn = e.target.closest('button.q-insert-btn[data-insert-at]');
    if (insBtn) {
      openTypePickerModal(Number(insBtn.dataset.insertAt), insertQuestionAt);
      return;
    }

    const card = e.target.closest('.q-card[data-q-idx]');
    if (!card) return;
    const idx = Number(card.dataset.qIdx);
    const q = f.questions[idx];
    if (!q) return;

    const btn = e.target.closest('button');
    if (!btn) return;

    if (btn.dataset.act === 'change-type') {
      openTypePickerModal(idx, (newType) => {
        pushUndoSnapshot();
        q.type = newType;
        if (['select_one', 'select_multiple', 'rank'].includes(newType) && !Array.isArray(q.options)) {
          q.options = [{ name: 'op_1', label: 'Opção 1' }, { name: 'op_2', label: 'Opção 2' }];
        }
        rerender();
      });
    } else if (btn.dataset.act === 'req') {
      pushUndoSnapshot();
      q.required = !q.required;
      rerender();
    } else if (btn.dataset.act === 'drawer') {
      state.builderDrawerIdx = state.builderDrawerIdx === idx ? null : idx;
      rerender();
    } else if (btn.dataset.act === 'apply-logic') {
      const tid = card.querySelector('[data-logic="targetId"]')?.value || '';
      const op = card.querySelector('[data-logic="op"]')?.value || '=';
      const val = card.querySelector('[data-logic="val"]')?.value ?? '';
      pushUndoSnapshot();
      if (!tid) {
        delete q._logic;
        q.relevant = '';
      } else {
        q._logic = { conjunction: 'AND', rules: [{ targetId: tid, op, val }] };
        q.relevant = compileSingleVisualRule(q._logic.rules[0]);
      }
      showToast('success', 'Regra de pulo aplicada.');
      rerender();
    } else if (btn.dataset.act === 'clear-logic') {
      pushUndoSnapshot();
      delete q._logic;
      q.relevant = '';
      rerender();
    } else if (btn.dataset.act === 'dup') {
      pushUndoSnapshot();
      const copy = JSON.parse(JSON.stringify(q));
      copy.id = `${q.id}_copia`;
      f.questions.splice(idx + 1, 0, copy);
      rerender();
    } else if (btn.dataset.act === 'del') {
      const ok = await confirmDialog('Remover questão', `Excluir "${q.text || q.id}"?`, 'Excluir', true);
      if (!ok) return;
      pushUndoSnapshot();
      f.questions.splice(idx, 1);
      state.builderDrawerIdx = null;
      rerender();
    } else if (btn.dataset.act === 'save-lib') {
      try {
        await saveItemToLibrary({
          title: (q.text || q.id).slice(0, 42),
          item_type: 'question',
          category: f.category || 'Personalizado',
          payload: JSON.parse(JSON.stringify(q))
        });
        showToast('success', 'Questão salva na Minha Biblioteca.');
        rerender();
      } catch (err) {
        showToast('error', err.message);
      }
    } else if (btn.dataset.addOpt !== undefined) {
      pushUndoSnapshot();
      if (!Array.isArray(q.options)) q.options = [];
      const n = q.options.length + 1;
      q.options.push({ name: `op_${n}`, label: `Opção ${n}` });
      rerender();
    } else if (btn.dataset.optDel !== undefined) {
      pushUndoSnapshot();
      q.options.splice(Number(btn.dataset.optDel), 1);
      rerender();
    } else if (btn.dataset.preset) {
      pushUndoSnapshot();
      if (btn.dataset.preset === 'yesno') {
        q.options = [{ name: 'sim', label: 'Sim' }, { name: 'nao', label: 'Não' }];
      } else if (btn.dataset.preset === 'likert') {
        q.options = [
          { name: 'otimo', label: 'Ótimo' },
          { name: 'bom', label: 'Bom' },
          { name: 'regular', label: 'Regular' },
          { name: 'ruim', label: 'Ruim' },
          { name: 'pessimo', label: 'Péssimo' }
        ];
      }
      rerender();
    } else if (btn.dataset.dateRule) {
      pushUndoSnapshot();
      if (btn.dataset.dateRule === 'past') q.constraint = '. <= today()';
      else if (btn.dataset.dateRule === 'future') q.constraint = '. >= today()';
      else q.constraint = '';
      rerender();
    } else if (btn.dataset.gpsAcc) {
      pushUndoSnapshot();
      if (btn.dataset.gpsAcc === 'clear') {
        q.constraint = '';
        q.constraint_message = '';
      } else {
        q.constraint = `selected-at(., 3) <= ${btn.dataset.gpsAcc}`;
        q.constraint_message = `Aguarde precisão GPS de até ${btn.dataset.gpsAcc}m.`;
      }
      rerender();
    }
  });
}

function openLibraryPickerModal(formObj, onDone) {
  const items = state.library || [];
  openModal({
    title: 'Adicionar da Minha Biblioteca',
    wide: true,
    bodyHtml: items.length > 0
      ? `<div class="lib-grid">${items.map((it) => {
          const qs = Array.isArray(it.payload) ? it.payload : [it.payload];
          const first = qs[0] || {};
          return `
            <article class="lib-card">
              <div>
                <span class="badge badge-muted">${escapeHtml(it.category || 'Personalizado')}</span>
                <div class="cell-title">${escapeHtml(it.title)}</div>
                <div class="cell-sub">${escapeHtml(first.text || '')}</div>
              </div>
              <button type="button" class="btn btn-sm btn-primary" data-pick-lib="${escapeHtml(it.id)}">Inserir no formulário</button>
            </article>
          `;
        }).join('')}</div>`
      : '<div class="empty-box"><h3>Sua biblioteca está vazia</h3><p class="text-sm">Salve perguntas pelo botão marcador em qualquer questão ou acesse Minha Biblioteca.</p></div>',
    buttons: [{ label: 'Fechar', variant: 'btn-ghost' }],
    onMount: (bodyEl) => {
      bodyEl.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-pick-lib]');
        if (!b) return;
        const item = items.find((x) => x.id === b.dataset.pickLib);
        if (!item) return;
        pushUndoSnapshot();
        const arr = Array.isArray(item.payload) ? item.payload : [item.payload];
        arr.forEach((orig) => {
          const c = JSON.parse(JSON.stringify(orig));
          c.id = slugifyVarId(`${c.id}_${formObj.questions.length + 1}`, `q_${formObj.questions.length + 1}`);
          formObj.questions.push(c);
        });
        closeModal();
        onDone();
        showToast('success', `"${item.title}" adicionado ao formulário.`);
      });
    }
  });
}

function openSphinxImportModal(onDone) {
  openModal({
    title: 'Adicionar Pergunta em Texto',
    bodyHtml: `
      <div class="stack-sm">
        <p class="text-sm text-secondary">Cole abaixo o enunciado na primeira linha e uma opção por linha (se deixar apenas uma linha, vira texto livre).</p>
        <textarea id="sphinx-raw-text" class="textarea" placeholder="Qual sua avaliação dos serviços de limpeza urbana?&#10;Ótima&#10;Boa&#10;Regular&#10;Ruim"></textarea>
      </div>
    `,
    buttons: [
      { label: 'Cancelar', variant: 'btn-ghost' },
      {
        label: 'Inserir no questionário',
        variant: 'btn-primary',
        onClick: () => {
          const raw = document.getElementById('sphinx-raw-text')?.value || '';
          const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          if (lines.length === 0) {
            showToast('warning', 'Informe o enunciado.');
            return;
          }
          pushUndoSnapshot();
          const label = lines[0];
          const q = {
            id: slugifyVarId(label, `q_${state.builderForm.questions.length + 1}`),
            text: label,
            type: lines.length > 1 ? 'select_one' : 'text',
            required: true
          };
          if (lines.length > 1) {
            q.options = lines.slice(1).map((optLbl, idx) => ({
              name: slugifyVarId(optLbl, `op_${idx + 1}`),
              label: optLbl
            }));
          }
          state.builderForm.questions.push(q);
          closeModal();
          onDone();
          showToast('success', 'Pergunta importada.');
        }
      }
    ]
  });
}
