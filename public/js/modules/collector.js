import { state } from '../core/state.js';
import { apiFetch } from '../core/api.js';
import { escapeHtml, showToast } from '../core/ui.js';

const OFFLINE_QUEUE_KEY = 'guiadata_offline_queue_v10';

function loadOfflineQueue() {
  try {
    state.collectorOfflineQueue = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
  } catch {
    state.collectorOfflineQueue = [];
  }
}

function saveOfflineQueue() {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(state.collectorOfflineQueue || []));
  } catch {}
}

function isQuestionVisible(q, answers) {
  if (!q) return false;
  if (q._logic && Array.isArray(q._logic.rules) && q._logic.rules.length > 0 && !q.relevant) {
    const mode = q._logic.conjunction === 'OR' ? 'OR' : 'AND';
    const evalRule = (r) => {
      const tid = r.targetId || r.target;
      if (!tid) return true;
      const cur = answers[tid];
      const op = r.op || '=';
      const val = String(r.val ?? '');
      if (op === 'not_empty') return cur !== undefined && cur !== null && cur !== '' && (!Array.isArray(cur) || cur.length > 0);
      if (op === 'contains' || op === 'selected') return Array.isArray(cur) ? cur.includes(val) : String(cur || '') === val;
      if (op === '!=') return String(cur ?? '') !== val;
      if (['>', '<', '>=', '<='].includes(op)) {
        const a = Number(cur);
        const b = Number(val);
        if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
        if (op === '>') return a > b;
        if (op === '<') return a < b;
        if (op === '>=') return a >= b;
        return a <= b;
      }
      return String(cur ?? '') === val;
    };
    return mode === 'OR' ? q._logic.rules.some(evalRule) : q._logic.rules.every(evalRule);
  }

  const expr = String(q.relevant || '').trim();
  if (!expr) return true;
  try {
    const jsExpr = expr
      .replace(/\$\{([^}]+)\}/g, (_, id) => `getVal(${JSON.stringify(id)})`)
      .replace(/selected\(\s*getVal\(([^)]+)\)\s*,\s*([^)]+)\)/g, 'hasVal($1, $2)')
      .replace(/\band\b/gi, '&&')
      .replace(/\bor\b/gi, '||')
      .replace(/!=/g, '!==')
      .replace(/(^|[^!<>=])=([^=])/g, '$1===$2');

    const getVal = (id) => (answers[id] === undefined || answers[id] === null ? '' : answers[id]);
    const hasVal = (id, target) => Array.isArray(answers[id]) ? answers[id].includes(target) : String(answers[id] || '') === String(target);
    return new Function('getVal', 'hasVal', `return Boolean(${jsExpr});`)(getVal, hasVal);
  } catch {
    return true;
  }
}

function getFilteredOptions(q, answers) {
  const opts = Array.isArray(q.options) ? q.options : [];
  if (!q.choice_filter && !q._cascadeParentId) return opts;
  if (q._cascadeParentId) {
    const pVal = answers[q._cascadeParentId];
    if (!pVal) return opts;
    return opts.filter((o) => typeof o === 'object' && String(o.filter || '') === String(pVal));
  }
  const m = String(q.choice_filter || '').match(/(\w+)\s*=\s*\$\{([^}]+)\}/);
  if (!m) return opts;
  const filterKey = m[1];
  const parentVal = answers[m[2]];
  if (!parentVal) return opts;
  return opts.filter((o) => typeof o === 'object' && String(o[filterKey] || '') === String(parentVal));
}

function getVisibleQuestions(form, answers) {
  if (!form) return [];
  return (form.questions || []).filter((q) => {
    if (!q || ['begin_group', 'end_group', 'begin_repeat', 'end_repeat'].includes(q.type)) return false;
    return isQuestionVisible(q, answers);
  });
}

function compressImageBlob(file, maxPx = 1280) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.width;
      let h = img.height;
      if (maxPx && Math.max(w, h) > maxPx) {
        const scale = maxPx / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((blob) => resolve(blob || file), 'image/jpeg', 0.82);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

let mediaRecorder = null;
let audioChunks = [];

function startActiveFormSession(formObj) {
  state.collectorForm = JSON.parse(JSON.stringify(formObj));
  state.collectorFormId = formObj.id;
  state.collectorIdx = 0;
  state.collectorAnswers = {};
  state.collectorError = '';
  state.collectorGps = null;
  state.collectorStartedAt = Date.now();
  if (state.collectorAudioPreviewUrl) URL.revokeObjectURL(state.collectorAudioPreviewUrl);
  state.collectorAudioBlob = null;
  state.collectorAudioPreviewUrl = null;
  Object.values(state.collectorPhotos).forEach((p) => { if (p.previewUrl) URL.revokeObjectURL(p.previewUrl); });
  state.collectorPhotos = {};
}

export async function syncOfflineQueue() {
  loadOfflineQueue();
  if (state.collectorOfflineQueue.length === 0) return;
  const remaining = [];
  let synced = 0;
  for (const item of state.collectorOfflineQueue) {
    try {
      await apiFetch('/api/interviews', { method: 'POST', body: JSON.stringify(item) });
      synced++;
    } catch {
      remaining.push(item);
    }
  }
  state.collectorOfflineQueue = remaining;
  saveOfflineQueue();
  if (synced > 0) showToast('success', `${synced} entrevista(s) da fila offline sincronizada(s).`);
}

function renderQuestionInput(q, sessionState) {
  const val = sessionState.answers[q.id];
  const t = q.type;

  if (t === 'select_one' || t === 'single_choice') {
    const opts = getFilteredOptions(q, sessionState.answers);
    return `
      <div class="choice-list" data-q-choice="${escapeHtml(q.id)}">
        ${opts.map((opt) => {
          const code = typeof opt === 'object' ? (opt.name ?? opt.value) : opt;
          const lbl = typeof opt === 'object' ? (opt.label ?? opt.name) : opt;
          const selected = String(val || '') === String(code);
          return `
            <label class="choice-item ${selected ? 'is-selected' : ''}" data-val="${escapeHtml(code)}">
              <input type="radio" name="col_radio_${escapeHtml(q.id)}" value="${escapeHtml(code)}" ${selected ? 'checked' : ''}>
              <span>${escapeHtml(lbl)}</span>
            </label>
          `;
        }).join('')}
      </div>
    `;
  }

  if (t === 'select_multiple' || t === 'multiple_choice') {
    const opts = getFilteredOptions(q, sessionState.answers);
    const arr = Array.isArray(val) ? val : [];
    return `
      <div class="choice-list" data-q-multi="${escapeHtml(q.id)}">
        ${opts.map((opt) => {
          const code = typeof opt === 'object' ? (opt.name ?? opt.value) : opt;
          const lbl = typeof opt === 'object' ? (opt.label ?? opt.name) : opt;
          const checked = arr.includes(String(code));
          return `
            <label class="choice-item ${checked ? 'is-selected' : ''}" data-val="${escapeHtml(code)}">
              <input type="checkbox" value="${escapeHtml(code)}" ${checked ? 'checked' : ''}>
              <span>${escapeHtml(lbl)}</span>
            </label>
          `;
        }).join('')}
      </div>
    `;
  }

  if (t === 'integer' || t === 'decimal' || t === 'number' || t === 'range') {
    const step = t === 'decimal' ? 'any' : '1';
    return `<input data-q-input="${escapeHtml(q.id)}" type="number" step="${step}" class="input" value="${escapeHtml(val ?? '')}" placeholder="Digite um número">`;
  }

  if (t === 'date') return `<input data-q-input="${escapeHtml(q.id)}" type="date" class="input" value="${escapeHtml(val || '')}">`;
  if (t === 'time') return `<input data-q-input="${escapeHtml(q.id)}" type="time" class="input" value="${escapeHtml(val || '')}">`;
  if (t === 'datetime') return `<input data-q-input="${escapeHtml(q.id)}" type="datetime-local" class="input" value="${escapeHtml(val || '')}">`;

  if (t === 'geopoint') {
    const gps = sessionState.gps;
    return `
      <div class="media-capture-box">
        <div class="row-between">
          <span class="text-sm">${gps ? `Coordenada: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} (±${gps.acc}m)` : 'Coordenada GPS ainda não capturada.'}</span>
          <button type="button" class="btn btn-sm btn-primary" data-q-gps="${escapeHtml(q.id)}"><i class="fa-solid fa-location-crosshairs" aria-hidden="true"></i> Capturar GPS</button>
        </div>
        <input data-q-input="${escapeHtml(q.id)}" type="text" class="input input-mono" value="${escapeHtml(val || '')}" placeholder="-3.1190, -60.0217, 45, 8.2">
      </div>
    `;
  }

  if (t === 'image') {
    const photo = sessionState.photos[q.id];
    return `
      <div class="media-capture-box">
        <input data-q-img="${escapeHtml(q.id)}" type="file" accept="image/*" ${q.appearance === 'new' ? 'capture="environment"' : ''} class="input">
        ${photo ? `<img class="img-preview" src="${escapeHtml(photo.previewUrl)}" alt="Pré-visualização">` : '<span class="text-xs text-muted">Nenhuma imagem anexada.</span>'}
      </div>
    `;
  }

  if (t === 'audio_record' || t === 'audio') {
    const isRec = mediaRecorder && mediaRecorder.state === 'recording';
    return `
      <div class="media-capture-box">
        <div class="row-between">
          <span class="text-sm">${sessionState.audioBlob ? 'Áudio gravado pronto para envio.' : (isRec ? 'Gravando áudio pelo microfone...' : 'Pressione para gravar áudio real pelo microfone.')}</span>
          <div class="row-gap-sm">
            ${!isRec ? `<button type="button" class="btn btn-sm btn-accent" data-q-rec-start="${escapeHtml(q.id)}"><i class="fa-solid fa-microphone" aria-hidden="true"></i> Gravar áudio</button>` : `<button type="button" class="btn btn-sm btn-primary" data-q-rec-stop="${escapeHtml(q.id)}"><i class="fa-solid fa-stop" aria-hidden="true"></i> Parar</button>`}
            ${sessionState.audioBlob ? `<button type="button" class="btn btn-sm btn-ghost" data-q-rec-clear="${escapeHtml(q.id)}">Descartar</button>` : ''}
          </div>
        </div>
        ${sessionState.audioPreviewUrl ? `<audio controls src="${escapeHtml(sessionState.audioPreviewUrl)}"></audio>` : ''}
      </div>
    `;
  }

  if (t === 'note') {
    return `<p class="text-secondary">${escapeHtml(q.hint || q.text)}</p>`;
  }

  return `<input data-q-input="${escapeHtml(q.id)}" type="text" class="input" value="${escapeHtml(val || '')}" placeholder="Digite a resposta...">`;
}

/**
 * Reusable Interactive Form Runner — Powers both Web Collector & Builder Enketo Preview Modal
 */
export function renderInteractiveFormSession(host, formObj, { previewOnly = false, onFinish = null } = {}) {
  const session = {
    form: formObj,
    idx: 0,
    answers: {},
    error: '',
    gps: null,
    audioBlob: null,
    audioPreviewUrl: null,
    photos: {},
    startedAt: Date.now()
  };

  const isSinglePage = Boolean(formObj && formObj.settings && formObj.settings.form_layout === 'single_page');

  const bindStageHandlers = (visibleQs) => {
    host.querySelectorAll('[data-q-choice]').forEach((el) => {
      el.addEventListener('change', (e) => {
        session.answers[el.dataset.qChoice] = e.target.value;
        session.error = '';
        renderStep();
      });
    });

    host.querySelectorAll('[data-q-multi]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const qId = el.dataset.qMulti;
        const val = String(e.target.value);
        const cur = Array.isArray(session.answers[qId]) ? [...session.answers[qId]] : [];
        const i = cur.indexOf(val);
        if (i >= 0) cur.splice(i, 1);
        else cur.push(val);
        session.answers[qId] = cur;
        session.error = '';
        renderStep();
      });
    });

    host.querySelectorAll('[data-q-input]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        session.answers[inp.dataset.qInput] = e.target.value;
        session.error = '';
      });
    });

    host.querySelectorAll('[data-q-gps]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qId = btn.dataset.qGps;
        if (previewOnly) {
          session.gps = { lat: -3.119, lng: -60.021, acc: 6.5 };
          session.answers[qId] = '-3.119000, -60.021000, 45, 6.5';
          renderStep();
          return;
        }
        if (!navigator.geolocation) return showToast('warning', 'Geolocalização não disponível neste navegador.');
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            const acc = Math.round((pos.coords.accuracy || 10) * 10) / 10;
            session.gps = { lat, lng, acc };
            session.answers[qId] = `${lat.toFixed(6)}, ${lng.toFixed(6)}, ${Math.round(pos.coords.altitude || 45)}, ${acc}`;
            renderStep();
          },
          (err) => showToast('error', `Falha no GPS: ${err.message}`),
          { enableHighAccuracy: true, timeout: 10000 }
        );
      });
    });

    host.querySelectorAll('[data-q-img]').forEach((inp) => {
      inp.addEventListener('change', async (e) => {
        const qId = inp.dataset.qImg;
        const qObj = visibleQs.find((x) => x.id === qId) || {};
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const maxPx = Number(qObj.parameters && qObj.parameters['max-pixels']) || 1280;
        const compressed = await compressImageBlob(file, maxPx);
        if (session.photos[qId]?.previewUrl) URL.revokeObjectURL(session.photos[qId].previewUrl);
        session.photos[qId] = { blob: compressed, previewUrl: URL.createObjectURL(compressed) };
        session.answers[qId] = file.name;
        renderStep();
      });
    });

    host.querySelectorAll('[data-q-rec-start]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const qId = btn.dataset.qRecStart;
        if (previewOnly) return showToast('info', 'Pré-visualização: gravação real disponível na coleta em campo.');
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          audioChunks = [];
          mediaRecorder = new MediaRecorder(stream);
          mediaRecorder.ondataavailable = (ev) => { if (ev.data.size > 0) audioChunks.push(ev.data); };
          mediaRecorder.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            const blob = new Blob(audioChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
            if (session.audioPreviewUrl) URL.revokeObjectURL(session.audioPreviewUrl);
            session.audioBlob = blob;
            session.audioPreviewUrl = URL.createObjectURL(blob);
            session.answers[qId] = 'audio_capturado';
            renderStep();
          };
          mediaRecorder.start();
          renderStep();
        } catch (err) {
          showToast('error', `Microfone indisponível: ${err.message}`);
        }
      });
    });

    host.querySelectorAll('[data-q-rec-stop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
      });
    });

    host.querySelectorAll('[data-q-rec-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (session.audioPreviewUrl) URL.revokeObjectURL(session.audioPreviewUrl);
        session.audioBlob = null;
        session.audioPreviewUrl = null;
        delete session.answers[btn.dataset.qRecClear];
        renderStep();
      });
    });
  };

  const renderStep = () => {
    const visibleQs = getVisibleQuestions(session.form, session.answers);
    if (visibleQs.length === 0) {
      host.innerHTML = '<div class="empty-box"><h3>Nenhuma questão visível</h3></div>';
      return;
    }

    if (isSinglePage) {
      host.innerHTML = `
        <div class="collector-card stack-md">
          <div class="collector-progress-meta">
            <span>Página única · ${visibleQs.length} pergunta(s) ${previewOnly ? '· Modo Teste' : ''}</span>
          </div>
          ${session.error ? `<div class="auth-error">${escapeHtml(session.error)}</div>` : ''}
          ${visibleQs.map((q, i) => `
            <div class="stack-xs">
              <h3 class="collector-question-title">${i + 1}. ${escapeHtml(q.text)}${q.required ? ' *' : ''}</h3>
              ${q.hint ? `<p class="collector-hint">${escapeHtml(q.hint)}</p>` : ''}
              ${renderQuestionInput(q, session)}
            </div>
          `).join('<hr class="divider">')}
          <div class="collector-actions">
            <button type="button" class="btn btn-ghost" id="btn-col-reset">Reiniciar</button>
            <button type="button" class="btn btn-primary" id="btn-col-submit">${previewOnly ? 'Validar teste' : 'Finalizar e enviar'}</button>
          </div>
        </div>
      `;
    } else {
      if (session.idx >= visibleQs.length) session.idx = visibleQs.length - 1;
      const currentQ = visibleQs[session.idx];
      const pct = Math.round(((session.idx + 1) / visibleQs.length) * 100);

      host.innerHTML = `
        <div class="collector-card">
          <div class="collector-progress-meta">
            <span>Pergunta ${session.idx + 1} de ${visibleQs.length} ${previewOnly ? '· Modo Teste' : ''}</span>
            <span>${pct}%</span>
          </div>
          <progress class="gd-progress" value="${pct}" max="100"></progress>

          <h2 class="collector-question-title">${escapeHtml(currentQ.text)}${currentQ.required ? ' *' : ''}</h2>
          ${currentQ.hint ? `<p class="collector-hint">${escapeHtml(currentQ.hint)}</p>` : ''}

          ${session.error ? `<div class="auth-error">${escapeHtml(session.error)}</div>` : ''}

          <div id="col-input-stage">${renderQuestionInput(currentQ, session)}</div>

          <div class="collector-actions">
            <button type="button" class="btn" id="btn-col-prev" ${session.idx === 0 ? 'disabled' : ''}>Anterior</button>
            <div class="row-gap-sm">
              <button type="button" class="btn btn-ghost" id="btn-col-reset">Reiniciar</button>
              ${session.idx < visibleQs.length - 1
                ? `<button type="button" class="btn btn-primary" id="btn-col-next">Próxima</button>`
                : `<button type="button" class="btn btn-primary" id="btn-col-submit">${previewOnly ? 'Validar teste' : 'Finalizar e enviar'}</button>`}
            </div>
          </div>
        </div>
      `;
    }

    bindStageHandlers(visibleQs);

    const validateQuestion = (q) => {
      if (previewOnly) return true;
      const v = session.answers[q.id];
      if (q.required && q.type !== 'note') {
        const missing = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
        if (missing) {
          session.error = q.constraint_message || `A pergunta "${q.text}" é obrigatória.`;
          renderStep();
          return false;
        }
      }
      if (q.max_selections && Array.isArray(v) && v.length > Number(q.max_selections)) {
        session.error = `Selecione no máximo ${q.max_selections} opções em "${q.text}".`;
        renderStep();
        return false;
      }
      return true;
    };

    host.querySelector('#btn-col-prev')?.addEventListener('click', () => {
      if (session.idx > 0) {
        session.idx--;
        session.error = '';
        renderStep();
      }
    });

    host.querySelector('#btn-col-next')?.addEventListener('click', () => {
      if (!validateQuestion(visibleQs[session.idx])) return;
      if (session.idx < visibleQs.length - 1) {
        session.idx++;
        session.error = '';
        renderStep();
      }
    });

    host.querySelector('#btn-col-reset')?.addEventListener('click', () => {
      session.idx = 0;
      session.answers = {};
      session.error = '';
      renderStep();
    });

    host.querySelector('#btn-col-submit')?.addEventListener('click', async () => {
      if (isSinglePage) {
        for (const q of visibleQs) {
          if (!validateQuestion(q)) return;
        }
      } else if (!validateQuestion(visibleQs[session.idx])) {
        return;
      }
      if (previewOnly) {
        showToast('success', 'Teste do fluxo concluído sem gravar dados no servidor.');
        if (typeof onFinish === 'function') onFinish(session.answers);
        return;
      }
      const durSec = Math.max(1, Math.round((Date.now() - session.startedAt) / 1000));
      const payloadMeta = {
        formId: session.form.id,
        formVersion: session.form.version || 1,
        durationSeconds: durSec,
        latitude: session.gps ? session.gps.lat : null,
        longitude: session.gps ? session.gps.lng : null,
        gpsAccuracy: session.gps ? session.gps.acc : null,
        deviceId: 'coletor_web',
        data: { ...session.answers }
      };

      try {
        const fd = new FormData();
        fd.append('payload', JSON.stringify(payloadMeta));
        if (session.audioBlob) {
          const ext = (session.audioBlob.type || '').includes('wav') ? 'wav' : 'webm';
          fd.append('audio', session.audioBlob, `gravacao.${ext}`);
        }
        Object.entries(session.photos).forEach(([qId, photo]) => {
          if (photo && photo.blob) fd.append(`image_${qId}`, photo.blob, `${qId}.jpg`);
        });
        const res = await apiFetch('/api/interviews', { method: 'POST', body: fd });
        showToast('success', `Entrevista ${res.interviewId} salva com sucesso.`);
        session.idx = 0;
        session.answers = {};
        session.startedAt = Date.now();
        renderStep();
      } catch (err) {
        const msg = String(err?.message || '');
        if (/permiss|liberado|implantado|bloquead|suspens|autorizad/i.test(msg)) {
          showToast('error', msg);
          return;
        }
        state.collectorOfflineQueue.push(payloadMeta);
        saveOfflineQueue();
        showToast('warning', `Sem conexão: entrevista salva na fila offline (${msg}).`);
        session.idx = 0;
        session.answers = {};
        renderStep();
      }
    });
  };

  renderStep();
}

export function renderCollectorView(container, customForm = null) {
  loadOfflineQueue();
  if (customForm) {
    startActiveFormSession(customForm);
  } else if (state.forms.length === 0) {
    state.collectorForm = null;
    state.collectorFormId = null;
  } else if (!state.collectorForm || !state.forms.some((f) => f.id === state.collectorFormId)) {
    const published = state.forms.filter((f) => f.status === 'published');
    const initial = state.forms.find((f) => f.id === state.collectorFormId) || published[0] || state.forms[0];
    if (initial) startActiveFormSession(initial);
    else {
      state.collectorForm = null;
      state.collectorFormId = null;
    }
  }

  const formOpts = state.forms.map((f) =>
    `<option value="${escapeHtml(f.id)}" ${state.collectorFormId === f.id ? 'selected' : ''}>${escapeHtml(f.title)} (V${f.version || 1})</option>`
  ).join('');

  container.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">Coletor Web</h1>
        <p class="page-subtitle">Aplicação direta em navegador com suporte offline, GPS e áudio.</p>
      </div>
      <div class="page-head-actions">
        ${state.collectorOfflineQueue.length > 0 ? `<button type="button" class="btn btn-sm btn-accent" id="btn-sync-offline">Sincronizar fila (${state.collectorOfflineQueue.length})</button>` : ''}
        <select id="col-form-select" class="select col-w-md" aria-label="Selecionar pesquisa">${formOpts || '<option value="">Nenhum questionário liberado</option>'}</select>
      </div>
    </div>

    <div id="collector-session-host" class="collector-wrap"></div>
  `;

  container.querySelector('#col-form-select')?.addEventListener('change', (e) => {
    const f = state.forms.find((x) => x.id === e.target.value);
    if (f) {
      startActiveFormSession(f);
      renderCollectorView(container, f);
    }
  });

  container.querySelector('#btn-sync-offline')?.addEventListener('click', async () => {
    await syncOfflineQueue();
    renderCollectorView(container);
  });

  const host = container.querySelector('#collector-session-host');
  if (host && state.collectorForm) {
    renderInteractiveFormSession(host, state.collectorForm, { previewOnly: false });
  } else if (host) {
    host.innerHTML = `
      <div class="surface empty-box">
        <h3>Nenhum questionário liberado para o seu usuário</h3>
        <p class="text-sm text-secondary">Solicite à coordenação a liberação e implantação da pesquisa correspondente à sua área.</p>
      </div>
    `;
  }
}
