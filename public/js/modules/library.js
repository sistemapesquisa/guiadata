import { state } from '../core/state.js';
import { apiFetch } from '../core/api.js';
import { escapeHtml, slugifyVarId, showToast, confirmDialog } from '../core/ui.js';

export async function loadUserLibrary() {
  try {
    const items = await apiFetch('/api/library');
    state.library = Array.isArray(items) ? items : [];
  } catch {
    state.library = [];
  }
  return state.library;
}

export async function saveItemToLibrary({ title, item_type = 'question', category = 'Personalizado', payload }) {
  const res = await apiFetch('/api/library', {
    method: 'POST',
    body: JSON.stringify({ title, item_type, category, payload })
  });
  await loadUserLibrary();
  return res;
}

export function renderLibraryView(container, navActions) {
  const cardsHtml = state.library.map((item) => {
    const qs = Array.isArray(item.payload) ? item.payload : [item.payload];
    const firstQ = qs[0] || {};
    return `
      <article class="lib-card" data-lib-id="${escapeHtml(item.id)}">
        <div>
          <div class="row-between">
            <span class="badge badge-muted">${escapeHtml(item.category || 'Personalizado')}</span>
            <span class="text-xs text-muted">${item.item_type === 'block' ? `${qs.length} questões` : escapeHtml(firstQ.type || 'text')}</span>
          </div>
          <h3 class="cell-title" data-role="lib-title">${escapeHtml(item.title)}</h3>
          <p class="cell-sub">${escapeHtml(firstQ.text || '')}</p>
        </div>
        <div class="row-between">
          <button type="button" class="btn btn-sm btn-primary" data-lib-act="insert">Usar no construtor</button>
          <button type="button" class="btn-icon" data-lib-act="delete" title="Excluir da biblioteca">
            <i class="fa-solid fa-trash" aria-hidden="true"></i>
          </button>
        </div>
      </article>
    `;
  }).join('');

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Minha Biblioteca</h1>
        <p class="page-subtitle">Monte seu acervo próprio de perguntas e blocos reutilizáveis, sem modelos fixos impostos.</p>
      </div>
      <div class="page-head-actions">
        <button type="button" class="btn" id="btn-lib-to-builder">Ir para construtor</button>
      </div>
    </div>

    <div class="section-stack">
      <div class="surface surface-pad">
        <h2 class="modal-title">Cadastrar pergunta rápida</h2>
        <p class="text-sm text-secondary">Digite o enunciado e coloque uma opção por linha (deixe opções vazias para texto, número, data, GPS ou áudio).</p>
        <hr class="divider">
        <form id="lib-create-form" class="stack-sm">
          <div class="grid-3">
            <div class="field field-inline">
              <label class="field-label" for="lib-title">Título curto</label>
              <input id="lib-title" type="text" class="input" placeholder="Ex: Avaliação Saúde Manaus" required>
            </div>
            <div class="field field-inline">
              <label class="field-label" for="lib-category">Categoria</label>
              <input id="lib-category" type="text" class="input" value="Eleitoral">
            </div>
            <div class="field field-inline">
              <label class="field-label" for="lib-type">Tipo</label>
              <select id="lib-type" class="select">
                <option value="select_one">Seleção Única</option>
                <option value="select_multiple">Múltipla Escolha</option>
                <option value="text">Texto Livre</option>
                <option value="integer">Número Inteiro</option>
                <option value="date">Data</option>
                <option value="geopoint">Ponto GPS</option>
                <option value="image">Foto</option>
                <option value="audio_record">Áudio</option>
              </select>
            </div>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="lib-text">Enunciado da pergunta</label>
            <input id="lib-text" type="text" class="input" placeholder="Ex: Como você avalia o atendimento nos postos de saúde?" required>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="lib-options">Opções (uma por linha)</label>
            <textarea id="lib-options" class="textarea" placeholder="Ótimo&#10;Bom&#10;Regular&#10;Ruim"></textarea>
          </div>
          <div class="row-between">
            <span class="text-xs text-muted">${state.library.length} item(ns) salvo(s)</span>
            <button type="submit" class="btn btn-primary">Salvar na biblioteca</button>
          </div>
        </form>
      </div>

      ${state.library.length > 0 ? `<div class="lib-grid" id="lib-cards-grid">${cardsHtml}</div>` : `
        <div class="surface empty-box">
          <h3>Sua biblioteca está vazia</h3>
          <p class="text-sm">Cadastre sua primeira pergunta acima ou salve qualquer questão pelo ícone de marcador no construtor.</p>
        </div>
      `}
    </div>
  `;

  const toBuilderBtn = container.querySelector('#btn-lib-to-builder');
  if (toBuilderBtn) {
    toBuilderBtn.addEventListener('click', () => {
      const targetForm = state.builderForm || state.forms[0];
      if (targetForm) navActions.openBuilder(targetForm);
      else showToast('info', 'Crie um projeto primeiro.');
    });
  }

  const formEl = container.querySelector('#lib-create-form');
  if (formEl) {
    formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('lib-title')?.value.trim();
      const category = document.getElementById('lib-category')?.value.trim() || 'Personalizado';
      const type = document.getElementById('lib-type')?.value || 'select_one';
      const text = document.getElementById('lib-text')?.value.trim();
      const rawOpts = document.getElementById('lib-options')?.value || '';
      if (!title || !text) return;

      const options = rawOpts
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((lbl, idx) => ({ name: slugifyVarId(lbl, `op_${idx + 1}`), label: lbl }));

      const qObj = {
        id: slugifyVarId(title, 'q_lib'),
        text,
        type,
        required: true
      };
      if (['select_one', 'select_multiple'].includes(type)) qObj.options = options;

      try {
        await saveItemToLibrary({ title, item_type: 'question', category, payload: qObj });
        showToast('success', 'Pergunta salva na Minha Biblioteca.');
        renderLibraryView(container, navActions);
      } catch (err) {
        showToast('error', err.message);
      }
    });
  }

  const grid = container.querySelector('#lib-cards-grid');
  if (grid) {
    grid.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-lib-act]');
      if (!btn) return;
      const card = btn.closest('[data-lib-id]');
      const id = card ? card.dataset.libId : null;
      const item = state.library.find((x) => x.id === id);
      if (!item) return;

      if (btn.dataset.libAct === 'delete') {
        const ok = await confirmDialog('Remover da biblioteca', `Remover "${item.title}"?`, 'Remover', true);
        if (!ok) return;
        await apiFetch(`/api/library/${encodeURIComponent(id)}`, { method: 'DELETE' });
        await loadUserLibrary();
        renderLibraryView(container, navActions);
        showToast('success', 'Item removido.');
      } else if (btn.dataset.libAct === 'insert') {
        const target = state.builderForm || state.forms[0];
        if (!target) {
          showToast('warning', 'Crie ou abra um projeto antes de inserir.');
          return;
        }
        const clone = JSON.parse(JSON.stringify(target));
        const toAdd = Array.isArray(item.payload) ? item.payload : [item.payload];
        toAdd.forEach((q) => {
          const copy = JSON.parse(JSON.stringify(q));
          copy.id = slugifyVarId(`${copy.id}_${clone.questions.length + 1}`, `q_${clone.questions.length + 1}`);
          clone.questions.push(copy);
        });
        navActions.openBuilder(clone);
        showToast('success', `"${item.title}" inserido no questionário.`);
      }
    });
  }
}
