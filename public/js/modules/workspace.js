import { state } from '../core/state.js';
import { apiFetch, apiDownload } from '../core/api.js';
import { escapeHtml, cleanResearcherName, formatDateTime, showToast, openModal, closeModal } from '../core/ui.js';
import { renderQrSvg, encodeOdkQrPayload } from '../core/qrcode.js';
import { loadForms, statusBadgeHtml } from './projects.js';
import { renderBuilderSection, openEnketoPreviewModal } from './builder.js';
import { renderDataSection } from './results.js';
import { renderInteractiveFormSession } from './collector.js';

function destroySummaryCharts() {
  (state.summaryCharts || []).forEach((ch) => { try { ch.destroy(); } catch {} });
  state.summaryCharts = [];
}

function filterDaysByPeriod(days, period) {
  if (!Array.isArray(days) || days.length === 0) return [];
  if (period === 'all') return days;
  const maxDays = period === '7d' ? 7 : (period === '31d' ? 31 : 90);
  const cutoff = new Date(Date.now() - maxDays * 86400000).toISOString().slice(0, 10);
  return days.filter((d) => String(d.date || '') >= cutoff);
}

async function renderSummaryTab(host, form, navActions, parentContainer) {
  destroySummaryCharts();

  const [intRes, timelineRes, quotasRes, teamRes] = await Promise.all([
    apiFetch(`/api/interviews?form_id=${encodeURIComponent(form.id)}&page=1&limit=1`),
    apiFetch(`/api/interviews/timeline/${encodeURIComponent(form.id)}`).catch(() => ({ days: [] })),
    apiFetch(`/api/forms/${encodeURIComponent(form.id)}/quotas/progress`).catch(() => ({ quotas: [] })),
    apiFetch(`/api/analytics/team-productivity?form_id=${encodeURIComponent(form.id)}`).catch(() => ({ researchers: [] }))
  ]);

  const summary = intRes.summary || { total: 0, approved: 0, pending: 0, rejected: 0 };
  const allDays = Array.isArray(timelineRes.days) ? timelineRes.days : [];
  const days = filterDaysByPeriod(allDays, state.summaryPeriod);
  const periodSum = days.reduce((acc, d) => acc + Number(d.total || 0), 0);

  const quotas = Array.isArray(quotasRes.quotas) ? quotasRes.quotas : [];
  const researchers = (teamRes.researchers || []).filter((r) => r.total_interviews > 0);
  const approvalPct = summary.total > 0 ? Math.round((summary.approved / summary.total) * 100) : 100;
  const desc = (form.settings && form.settings.description) || 'Sem descrição informada.';
  const bgAudio = Boolean(form.settings && form.settings.audit_audio);

  const quotasHtml = quotas.map((qt) => {
    const qObj = (form.questions || []).find((x) => x.id === qt.question_id);
    const optObj = qObj && Array.isArray(qObj.options) ? qObj.options.find((o) => String(o.name ?? o) === String(qt.target_value)) : null;
    const label = optObj ? (optObj.label || optObj.name || qt.target_value) : qt.target_value;
    const pct = Math.min(100, Number(qt.percent || 0));
    return `
      <div class="quota-item">
        <div class="quota-top">
          <span><strong>${escapeHtml(qt.question_text)}</strong> · ${escapeHtml(label)}</span>
          <span class="cell-mono">${qt.current_count} / ${qt.target_count} (${pct}%)</span>
        </div>
        <progress class="gd-progress ${pct >= 100 ? 'is-done' : ''}" value="${pct}" max="100"></progress>
      </div>
    `;
  }).join('');

  const leaderboardHtml = researchers.map((r) => `
    <tr>
      <td><div class="cell-title">${escapeHtml(cleanResearcherName(r.name))}</div></td>
      <td class="cell-mono">${r.total_interviews}</td>
      <td class="cell-mono text-ok">${r.approved_interviews}</td>
      <td class="cell-mono text-err">${r.rejected_interviews}</td>
      <td class="cell-mono">${r.approval_rate}%</td>
    </tr>
  `).join('');

  host.innerHTML = `
    <div class="ws-body-pad">
      <div class="resumo-grid">
        <div class="section-stack">
          <div class="surface surface-pad stack-sm">
            <div class="row-between">
              <h2 class="modal-title">Informações do projeto</h2>
              <div class="row-gap-sm">
                <button type="button" class="btn btn-sm" id="sum-edit-meta"><i class="fa-regular fa-pen-to-square" aria-hidden="true"></i> Editar nome/descrição</button>
                ${form.status !== 'published' ? `<button type="button" class="btn btn-sm btn-primary" id="sum-publish-now">Implantar em campo</button>` : ''}
              </div>
            </div>
            <p class="text-sm text-secondary">${escapeHtml(desc)}</p>
            <div class="resumo-info-grid">
              <div>
                <div class="info-kv-label">Status</div>
                <div class="info-kv-val">${statusBadgeHtml(form.status)}</div>
              </div>
              <div>
                <div class="info-kv-label">Perguntas</div>
                <div class="info-kv-val">${(form.questions || []).length}</div>
              </div>
              <div>
                <div class="info-kv-label">Versão</div>
                <div class="info-kv-val">V${escapeHtml(form.version || 1)}</div>
              </div>
              <div>
                <div class="info-kv-label">Última modificação</div>
                <div class="info-kv-val">${formatDateTime(form.updated_at)}</div>
              </div>
              <div>
                <div class="info-kv-label">Áudio em segundo plano</div>
                <div class="info-kv-val">${bgAudio ? '<span class="text-ok">Ativado</span>' : 'Desativado'}</div>
              </div>
            </div>
          </div>

          <div class="surface surface-pad stack-sm">
            <div class="row-between">
              <h2 class="modal-title">Submissões</h2>
              <button type="button" class="btn btn-sm" id="sum-go-data">Abrir tabela de dados</button>
            </div>

            <div class="period-tabs-bar" role="tablist">
              <button type="button" class="period-tab-btn ${state.summaryPeriod === '7d' ? 'active' : ''}" data-period="7d">Últimos 7 dias</button>
              <button type="button" class="period-tab-btn ${state.summaryPeriod === '31d' ? 'active' : ''}" data-period="31d">Últimos 31 dias</button>
              <button type="button" class="period-tab-btn ${state.summaryPeriod === '3m' ? 'active' : ''}" data-period="3m">Últimos 3 meses</button>
              <button type="button" class="period-tab-btn ${state.summaryPeriod === 'all' ? 'active' : ''}" data-period="all">Todo o período</button>
            </div>

            ${days.length > 0
              ? `<div class="chart-box"><canvas id="sum-timeline-chart"></canvas></div>`
              : '<div class="empty-box"><h3>Sem coletas neste recorte</h3><p class="text-sm">Selecione "Todo o período" ou inicie a coleta pelo QR Code ODK.</p></div>'}

            <div class="stats-row">
              <div class="stat-tile">
                <div class="stat-label">No período selecionado</div>
                <div class="stat-value">${periodSum}</div>
              </div>
              <div class="stat-tile">
                <div class="stat-label">Total acumulado</div>
                <div class="stat-value text-accent">${summary.total}</div>
              </div>
              <div class="stat-tile">
                <div class="stat-label">Aprovadas na auditoria</div>
                <div class="stat-value text-ok">${summary.approved} <span class="text-xs text-muted">(${approvalPct}%)</span></div>
              </div>
              <div class="stat-tile">
                <div class="stat-label">Pendentes / Rejeitadas</div>
                <div class="stat-value">${summary.pending} / <span class="text-err">${summary.rejected}</span></div>
              </div>
            </div>
          </div>

          ${quotas.length > 0 ? `
            <div class="surface surface-pad stack-sm">
              <div class="row-between">
                <h2 class="modal-title">Progresso das Cotas Amostrais</h2>
                <button type="button" class="btn btn-sm" id="sum-go-quotas">Ajustar cotas</button>
              </div>
              <div class="grid-2">${quotasHtml}</div>
            </div>
          ` : ''}

          ${researchers.length > 0 ? `
            <div class="surface surface-pad stack-sm">
              <h2 class="modal-title">Produção da Equipe neste Projeto</h2>
              <div class="table-scroll">
                <table class="table">
                  <thead><tr><th>Pesquisador</th><th>Total</th><th>Aprov.</th><th>Rej.</th><th>Taxa</th></tr></thead>
                  <tbody>${leaderboardHtml}</tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>

        <aside class="quick-links-card">
          <div class="quick-links-head">Links rápidos</div>
          <button type="button" class="quick-link-row" data-qact="collect">
            <span class="quick-link-icon"><i class="fa-solid fa-qrcode" aria-hidden="true"></i></span>
            <span class="quick-link-copy">
              <span class="quick-link-title">Coletar dados (QR ODK &amp; Web)</span>
              <span class="quick-link-sub">Configurar celulares ou aplicar no navegador</span>
            </span>
            <i class="fa-solid fa-chevron-right text-muted" aria-hidden="true"></i>
          </button>
          <button type="button" class="quick-link-row" data-qact="team">
            <span class="quick-link-icon"><i class="fa-solid fa-user-plus" aria-hidden="true"></i></span>
            <span class="quick-link-copy">
              <span class="quick-link-title">Liberar equipe de campo</span>
              <span class="quick-link-sub">Cadastrar usuário + PIN sem precisar de e-mail</span>
            </span>
            <i class="fa-solid fa-chevron-right text-muted" aria-hidden="true"></i>
          </button>
          <button type="button" class="quick-link-row" data-qact="edit-form">
            <span class="quick-link-icon"><i class="fa-solid fa-pen-ruler" aria-hidden="true"></i></span>
            <span class="quick-link-copy">
              <span class="quick-link-title">Editar formulário</span>
              <span class="quick-link-sub">Perguntas, regras visuais e áudio de fundo</span>
            </span>
            <i class="fa-solid fa-chevron-right text-muted" aria-hidden="true"></i>
          </button>
          <button type="button" class="quick-link-row" data-qact="preview">
            <span class="quick-link-icon"><i class="fa-solid fa-eye" aria-hidden="true"></i></span>
            <span class="quick-link-copy">
              <span class="quick-link-title">Pré-visualizar formulário</span>
              <span class="quick-link-sub">Testar na tela sem gravar no banco</span>
            </span>
            <i class="fa-solid fa-chevron-right text-muted" aria-hidden="true"></i>
          </button>
          <button type="button" class="quick-link-row" data-qact="map">
            <span class="quick-link-icon"><i class="fa-solid fa-map-location-dot" aria-hidden="true"></i></span>
            <span class="quick-link-copy">
              <span class="quick-link-title">Mapa em tela cheia</span>
              <span class="quick-link-sub">Pinos por candidato/zona e áudio no clique</span>
            </span>
            <i class="fa-solid fa-chevron-right text-muted" aria-hidden="true"></i>
          </button>
          <button type="button" class="quick-link-row" data-qact="excel">
            <span class="quick-link-icon"><i class="fa-solid fa-file-excel" aria-hidden="true"></i></span>
            <span class="quick-link-copy">
              <span class="quick-link-title">Baixar Excel com áudios</span>
              <span class="quick-link-sub">Planilha completa com links clicáveis</span>
            </span>
            <i class="fa-solid fa-chevron-right text-muted" aria-hidden="true"></i>
          </button>
        </aside>
      </div>
    </div>
  `;

  if (days.length > 0 && typeof window.Chart === 'function') {
    const canvas = host.querySelector('#sum-timeline-chart');
    if (canvas) {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      const ch = new window.Chart(canvas, {
        type: 'bar',
        data: {
          labels: days.map((d) => d.date),
          datasets: [
            { label: 'Aprovadas', data: days.map((d) => Number(d.approved || 0)), backgroundColor: dark ? '#4ade80' : '#15803d', borderRadius: 4 },
            { label: 'Pendentes', data: days.map((d) => Number(d.pending || 0)), backgroundColor: dark ? '#60a5fa' : '#1d4ed8', borderRadius: 4 },
            { label: 'Rejeitadas', data: days.map((d) => Number(d.rejected || 0)), backgroundColor: dark ? '#f87171' : '#b91c1c', borderRadius: 4 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { stacked: true, ticks: { color: dark ? '#94a3b8' : '#64748b' }, grid: { display: false } },
            y: { stacked: true, beginAtZero: true, ticks: { precision: 0, color: dark ? '#94a3b8' : '#64748b' }, grid: { color: dark ? '#26334d' : '#e2e8f0' } }
          },
          plugins: {
            legend: { labels: { color: dark ? '#cbd5e1' : '#334155', boxWidth: 12 } }
          }
        }
      });
      state.summaryCharts.push(ch);
    }
  }

  host.querySelectorAll('.period-tab-btn[data-period]').forEach((b) => {
    b.addEventListener('click', () => {
      state.summaryPeriod = b.dataset.period;
      renderSummaryTab(host, form, navActions, parentContainer);
    });
  });

  host.querySelector('#sum-edit-meta')?.addEventListener('click', () => {
    openModal({
      title: 'Editar nome e descrição do projeto',
      bodyHtml: `
        <div class="stack-sm">
          <div class="field field-inline">
            <label class="field-label" for="edit-proj-title">Nome do projeto *</label>
            <input id="edit-proj-title" type="text" class="input" value="${escapeHtml(form.title || '')}" required>
          </div>
          <div class="field field-inline">
            <label class="field-label" for="edit-proj-desc">Descrição</label>
            <textarea id="edit-proj-desc" class="textarea">${escapeHtml(form.settings?.description || '')}</textarea>
          </div>
        </div>
      `,
      buttons: [
        { label: 'Cancelar', variant: 'btn-ghost' },
        {
          label: 'Salvar',
          variant: 'btn-primary',
          onClick: async () => {
            const newTitle = document.getElementById('edit-proj-title')?.value.trim();
            const newDesc = document.getElementById('edit-proj-desc')?.value.trim() || '';
            if (!newTitle) return showToast('warning', 'Informe o nome do projeto.');
            try {
              const nextSettings = { ...(form.settings || {}), description: newDesc };
              await apiFetch('/api/forms', {
                method: 'POST',
                body: JSON.stringify({
                  id: form.id,
                  title: newTitle,
                  status: form.status,
                  version: form.version,
                  questions: form.questions,
                  settings: nextSettings
                })
              });
              await loadForms();
              closeModal();
              showToast('success', 'Informações atualizadas.');
              renderWorkspaceView(parentContainer, navActions);
            } catch (err) {
              showToast('error', err.message);
            }
          }
        }
      ]
    });
  });

  host.querySelector('#sum-publish-now')?.addEventListener('click', async () => {
    try {
      await apiFetch(`/api/forms/${encodeURIComponent(form.id)}/publish`, { method: 'POST' });
      await loadForms();
      showToast('success', 'Projeto implantado e disponível para coleta.');
      renderWorkspaceView(parentContainer, navActions);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  host.querySelector('#sum-go-data')?.addEventListener('click', () => {
    state.workspaceTab = 'data';
    state.dataSubTab = 'table';
    renderWorkspaceView(parentContainer, navActions);
  });

  host.querySelector('#sum-go-quotas')?.addEventListener('click', () => {
    state.workspaceTab = 'form';
    state.builderTab = 'quotas';
    renderWorkspaceView(parentContainer, navActions);
  });

  host.querySelectorAll('.quick-link-row[data-qact]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.qact;
      if (act === 'collect') {
        state.workspaceTab = 'collect';
        renderWorkspaceView(parentContainer, navActions);
      } else if (act === 'team') {
        document.querySelector('.nav-link[data-view="team"]')?.click();
      } else if (act === 'edit-form') {
        state.workspaceTab = 'form';
        renderWorkspaceView(parentContainer, navActions);
      } else if (act === 'preview') {
        openEnketoPreviewModal(form);
      } else if (act === 'map') {
        state.workspaceTab = 'data';
        state.dataSubTab = 'map';
        renderWorkspaceView(parentContainer, navActions);
      } else if (act === 'excel') {
        apiDownload(`/api/export/${encodeURIComponent(form.id)}/xlsx?public_url=${encodeURIComponent(window.location.origin)}`, `GuiaData_${form.id}.xlsx`)
          .catch((e) => showToast('error', e.message));
      }
    });
  });
}

async function renderCollectTab(host, form) {
  let qrData = {
    settings: {
      publicUrl: '',
      general: {
        form_update_mode: 'match_exactly',
        autosend: 'wifi_and_cellular',
        constraint_behavior: 'on_swipe',
        image_size: 'medium',
        guidance_hint: 'yes_always'
      },
      admin: {
        edit_saved: false,
        delete_saved: false,
        change_server: false,
        jump_to: true,
        moving_backwards: true,
        access_settings: false,
        admin_pw: ''
      }
    },
    payloadJson: { general: { server_url: window.location.origin }, admin: {} },
    compressedBase64: ''
  };

  let usersList = [];
  const [qrRes, uRes] = await Promise.allSettled([
    apiFetch('/api/odk/qr-settings'),
    apiFetch('/api/users')
  ]);
  if (qrRes.status === 'fulfilled' && qrRes.value) {
    qrData = qrRes.value;
    state.odkQrConfig = qrData.settings;
  }
  if (uRes.status === 'fulfilled' && Array.isArray(uRes.value)) {
    usersList = uRes.value.filter((u) => u.status !== 'suspended');
  }
  if (usersList.length === 0 && state.user) {
    usersList = [state.user];
  }
  state.users = usersList;

  const selectedUserId = (usersList.some((u) => u.id === state.odkQrUserId) ? state.odkQrUserId : (state.user?.id || usersList[0]?.id || ''));
  state.odkQrUserId = selectedUserId;

  const defaultScope = form.status === 'published' ? form.id : 'all';
  const selectedScope = state.odkQrScope || defaultScope;
  state.odkQrScope = selectedScope;

  const cfg = qrData.settings;
  let serverUrl = qrData.payloadJson?.general?.server_url || window.location.origin;

  if (state.odkQrMode === 'token' && selectedUserId) {
    try {
      const tokQr = await apiFetch('/api/odk/app-user-qr', {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedUserId,
          formId: selectedScope,
          publicUrl: cfg.publicUrl || window.location.origin,
          settings: cfg
        })
      });
      if (tokQr && tokQr.compressedBase64) {
        qrData.compressedBase64 = tokQr.compressedBase64;
        serverUrl = tokQr.tokenServerUrl || tokQr.payloadJson?.general?.server_url || serverUrl;
      }
    } catch {}
  }
  if (!qrData.compressedBase64) {
    qrData.compressedBase64 = await encodeOdkQrPayload(qrData.payloadJson);
  }

  const qrSvg = renderQrSvg(qrData.compressedBase64, 225);
  const curUpdMode = (cfg.general?.form_update_mode === 'previously_downloaded_only' ? 'previously_downloaded' : cfg.general?.form_update_mode) || 'match_exactly';
  const curGuideHint = (cfg.general?.guidance_hint === 'yes' ? 'yes_always' : cfg.general?.guidance_hint) || 'yes_always';
  const userOptsHtml = usersList.map((u) =>
    `<option value="${escapeHtml(u.id)}" ${u.id === selectedUserId ? 'selected' : ''}>${escapeHtml(cleanResearcherName(u.name))} (@${escapeHtml(u.username || u.id)})</option>`
  ).join('');

  host.innerHTML = `
    <div class="ws-body-pad">
      <div class="section-stack">
        <div class="surface surface-pad section-stack">
          <div class="row-between">
            <div>
              <h2 class="modal-title">Conexão com Aplicativo de Campo (ODK Collect)</h2>
              <p class="text-sm text-secondary">Funciona de qualquer rede externa sem precisar estar no mesmo Wi-Fi. Basta escanear este QR Code no aplicativo ODK Collect.</p>
            </div>
            <div class="row-gap-sm no-print">
              <button type="button" class="btn btn-sm" id="btn-test-openrosa"><i class="fa-solid fa-plug-circle-check" aria-hidden="true"></i> Testar conexão</button>
              <button type="button" class="btn btn-sm" id="btn-print-qr-sheet"><i class="fa-solid fa-print" aria-hidden="true"></i> Imprimir Folha QR</button>
            </div>
          </div>

          <div class="qr-setup-grid">
            <div class="odk-qr-box">
              <div class="qr-frame" id="ws-odk-qr-frame">${qrSvg}</div>
              <span class="cell-mono text-xs" id="ws-odk-url-badge">${escapeHtml(serverUrl)}</span>
              <ol class="qr-guide-list">
                <li>Abra o <strong>ODK Collect</strong> no celular &gt; toque no ícone superior direito &gt; <strong>Adicionar projeto</strong>.</li>
                <li>Escaneie este QR Code (funciona no 4G/5G ou qualquer Wi-Fi, fora da mesma rede).</li>
                <li>Os formulários implantados já baixam automaticamente prontos para coleta.</li>
              </ol>
            </div>

            <div class="stack-sm">
              <div class="grid-2">
                <div class="field field-inline">
                  <label class="field-label" for="odk-qr-mode">Modo do QR Code</label>
                  <select id="odk-qr-mode" class="select">
                    <option value="token" ${state.odkQrMode === 'token' ? 'selected' : ''}>Acesso Direto 1-Clique (Sem senha no celular)</option>
                    <option value="manual_login" ${state.odkQrMode === 'manual_login' ? 'selected' : ''}>QR Geral da Equipe (Pede Usuário e PIN no celular)</option>
                  </select>
                </div>
                <div class="field field-inline">
                  <label class="field-label" for="odk-public-url">Endereço de sincronização</label>
                  <div class="row-nowrap">
                    <input id="odk-public-url" type="url" class="input input-mono" value="${escapeHtml(cfg.publicUrl || window.location.origin)}">
                    <button type="button" class="btn btn-sm" id="btn-use-cur-origin">Usar atual</button>
                  </div>
                </div>
              </div>

              ${state.odkQrMode === 'token' ? `
                <div class="grid-2">
                  <div class="field field-inline">
                    <label class="field-label" for="odk-qr-user">Entrevistador vinculado ao QR</label>
                    <select id="odk-qr-user" class="select">${userOptsHtml}</select>
                  </div>
                  <div class="field field-inline">
                    <label class="field-label" for="odk-qr-scope">Escopo de formulários no aparelho</label>
                    <select id="odk-qr-scope" class="select">
                      <option value="${escapeHtml(form.id)}" ${selectedScope === form.id ? 'selected' : ''}>Apenas este projeto (${escapeHtml(form.title.slice(0, 32))})</option>
                      <option value="all" ${selectedScope === 'all' ? 'selected' : ''}>Todos os projetos implantados</option>
                    </select>
                  </div>
                </div>
              ` : `
                <div class="empty-box">
                  <p class="text-xs text-secondary">No modo QR Geral, o pesquisador digita Usuário e PIN no aparelho. Recomenda-se manter "Atualização manual" ou liberar "Alterar URL/Configurações" se usar login digitado.</p>
                </div>
              `}

              <div class="grid-3">
                <div class="field field-inline">
                  <label class="field-label" for="odk-upd-mode">Atualização dos formulários</label>
                  <select id="odk-upd-mode" class="select">
                    <option value="match_exactly" ${curUpdMode === 'match_exactly' ? 'selected' : ''}>Espelhar servidor (recomendado)</option>
                    <option value="manual" ${curUpdMode === 'manual' ? 'selected' : ''}>Manual</option>
                    <option value="previously_downloaded" ${curUpdMode === 'previously_downloaded' ? 'selected' : ''}>Atualizar já baixados</option>
                  </select>
                </div>
                <div class="field field-inline">
                  <label class="field-label" for="odk-autosend">Envio automático</label>
                  <select id="odk-autosend" class="select">
                    <option value="wifi_and_cellular" ${cfg.general?.autosend === 'wifi_and_cellular' ? 'selected' : ''}>Wi-Fi e Dados Móveis (4G)</option>
                    <option value="wifi_only" ${cfg.general?.autosend === 'wifi_only' ? 'selected' : ''}>Apenas Wi-Fi</option>
                    <option value="off" ${cfg.general?.autosend === 'off' ? 'selected' : ''}>Desligado (Envio manual)</option>
                  </select>
                </div>
                <div class="field field-inline">
                  <label class="field-label" for="odk-img-size">Resolução de foto</label>
                  <select id="odk-img-size" class="select">
                    <option value="very_small" ${cfg.general?.image_size === 'very_small' ? 'selected' : ''}>Compacta (320px)</option>
                    <option value="small" ${cfg.general?.image_size === 'small' ? 'selected' : ''}>Pequena (640px)</option>
                    <option value="medium" ${cfg.general?.image_size === 'medium' ? 'selected' : ''}>Média (1024px — Padrão)</option>
                    <option value="large" ${cfg.general?.image_size === 'large' ? 'selected' : ''}>Grande (2048px)</option>
                    <option value="original" ${cfg.general?.image_size === 'original' ? 'selected' : ''}>Original</option>
                  </select>
                </div>
              </div>

              <div class="grid-2">
                <div class="field field-inline">
                  <label class="field-label" for="odk-constraint-mode">Validação das respostas</label>
                  <select id="odk-constraint-mode" class="select">
                    <option value="on_swipe" ${(cfg.general?.constraint_behavior || 'on_swipe') === 'on_swipe' ? 'selected' : ''}>Ao avançar de tela (Padrão)</option>
                    <option value="on_finalize" ${cfg.general?.constraint_behavior === 'on_finalize' ? 'selected' : ''}>Ao finalizar o formulário</option>
                  </select>
                </div>
                <div class="field field-inline">
                  <label class="field-label" for="odk-guidance-mode">Dicas de preenchimento</label>
                  <select id="odk-guidance-mode" class="select">
                    <option value="yes_always" ${curGuideHint === 'yes_always' ? 'selected' : ''}>Sempre visíveis</option>
                    <option value="yes_collapsed" ${curGuideHint === 'yes_collapsed' ? 'selected' : ''}>Recolhidas (clique para abrir)</option>
                    <option value="no" ${curGuideHint === 'no' ? 'selected' : ''}>Ocultas</option>
                  </select>
                </div>
              </div>

              <div class="stack-xs">
                <span class="field-label">Restrições Personalizadas do Pesquisador no ODK Collect (Admin):</span>
                <div class="qr-restrictions-grid">
                  <label class="check-item">
                    <input type="checkbox" id="adm-edit-saved" ${cfg.admin?.edit_saved ? 'checked' : ''}>
                    <span><span class="check-title">Editar formulários salvos</span><span class="check-sub">Desmarcado impede alteração após salvar</span></span>
                  </label>
                  <label class="check-item">
                    <input type="checkbox" id="adm-delete-saved" ${cfg.admin?.delete_saved ? 'checked' : ''}>
                    <span><span class="check-title">Excluir coletas do aparelho</span><span class="check-sub">Desmarcado protege provas de campo</span></span>
                  </label>
                  <label class="check-item">
                    <input type="checkbox" id="adm-change-server" ${cfg.admin?.change_server ? 'checked' : ''}>
                    <span><span class="check-title">Alterar URL do servidor</span><span class="check-sub">Desmarcado trava no servidor oficial</span></span>
                  </label>
                  <label class="check-item">
                    <input type="checkbox" id="adm-jump-to" ${cfg.admin?.jump_to !== false ? 'checked' : ''}>
                    <span><span class="check-title">Navegar pelo índice</span><span class="check-sub">Permite ir para telas já preenchidas</span></span>
                  </label>
                  <label class="check-item">
                    <input type="checkbox" id="adm-moving-back" ${cfg.admin?.moving_backwards !== false ? 'checked' : ''}>
                    <span><span class="check-title">Voltar à tela anterior</span><span class="check-sub">Permite corrigir resposta durante a coleta</span></span>
                  </label>
                  <label class="check-item">
                    <input type="checkbox" id="adm-access-settings" ${cfg.admin?.access_settings ? 'checked' : ''}>
                    <span><span class="check-title">Abrir menu de configurações</span><span class="check-sub">Desmarcado oculta opções avançadas do ODK</span></span>
                  </label>
                </div>
              </div>

              <div class="row-between no-print">
                <div class="field field-inline">
                  <label class="field-label" for="odk-admin-pw">Senha mestra do Admin no aparelho ODK (opcional)</label>
                  <input id="odk-admin-pw" type="text" class="input input-sm input-mono col-w-md" value="${escapeHtml(cfg.admin?.admin_pw || '')}" placeholder="Ex: 2026">
                </div>
                <button type="button" class="btn btn-primary" id="btn-save-qr-config"><i class="fa-solid fa-check" aria-hidden="true"></i> Salvar configurações &amp; atualizar QR</button>
              </div>
            </div>
          </div>
        </div>

        <div class="surface surface-pad stack-sm no-print">
          <div>
            <h2 class="modal-title">Coletor Web Offline (Navegador)</h2>
            <p class="text-sm text-secondary">Aplique este questionário diretamente pelo navegador com suporte à fila offline.</p>
          </div>
          <div id="ws-web-collector-host"></div>
        </div>
      </div>
    </div>
  `;

  const webHost = host.querySelector('#ws-web-collector-host');
  if (webHost) renderInteractiveFormSession(webHost, form, { previewOnly: false });

  const collectSettingsFromDom = () => ({
    publicUrl: host.querySelector('#odk-public-url')?.value.trim() || window.location.origin,
    general: {
      form_update_mode: host.querySelector('#odk-upd-mode')?.value || 'match_exactly',
      autosend: host.querySelector('#odk-autosend')?.value || 'wifi_and_cellular',
      constraint_behavior: host.querySelector('#odk-constraint-mode')?.value || 'on_swipe',
      image_size: host.querySelector('#odk-img-size')?.value || 'medium',
      guidance_hint: host.querySelector('#odk-guidance-mode')?.value || 'yes_always',
      periodic_form_updates_check: 'every_fifteen_minutes',
      protocol: 'odk_default'
    },
    admin: {
      edit_saved: Boolean(host.querySelector('#adm-edit-saved')?.checked),
      delete_saved: Boolean(host.querySelector('#adm-delete-saved')?.checked),
      change_server: Boolean(host.querySelector('#adm-change-server')?.checked),
      jump_to: Boolean(host.querySelector('#adm-jump-to')?.checked),
      moving_backwards: Boolean(host.querySelector('#adm-moving-back')?.checked),
      access_settings: Boolean(host.querySelector('#adm-access-settings')?.checked),
      change_form_metadata: false,
      admin_pw: host.querySelector('#odk-admin-pw')?.value.trim() || ''
    }
  });

  const refreshLiveQrPreview = async () => {
    const nextSettings = collectSettingsFromDom();
    try {
      let b64Out = '';
      let outUrl = nextSettings.publicUrl;
      if (state.odkQrMode === 'token') {
        const uid = host.querySelector('#odk-qr-user')?.value || state.odkQrUserId || state.user?.id;
        const sc = host.querySelector('#odk-qr-scope')?.value || state.odkQrScope || 'all';
        state.odkQrUserId = uid;
        state.odkQrScope = sc;
        const tokRes = await apiFetch('/api/odk/app-user-qr', {
          method: 'POST',
          body: JSON.stringify({ userId: uid, formId: sc, publicUrl: nextSettings.publicUrl, settings: nextSettings })
        });
        b64Out = tokRes.compressedBase64;
        outUrl = tokRes.tokenServerUrl || tokRes.payloadJson?.general?.server_url || outUrl;
      } else {
        const encRes = await apiFetch('/api/odk/qr-encode', {
          method: 'POST',
          body: JSON.stringify({ settings: nextSettings, publicUrl: nextSettings.publicUrl })
        });
        b64Out = encRes.compressedBase64;
        outUrl = encRes.payloadJson?.general?.server_url || outUrl;
      }
      const frame = host.querySelector('#ws-odk-qr-frame');
      const badge = host.querySelector('#ws-odk-url-badge');
      if (frame && b64Out) frame.innerHTML = renderQrSvg(b64Out, 225);
      if (badge) badge.textContent = outUrl;
    } catch {}
  };

  host.querySelector('#odk-qr-mode')?.addEventListener('change', (e) => {
    state.odkQrMode = e.target.value;
    renderCollectTab(host, form);
  });
  host.querySelector('#odk-qr-user')?.addEventListener('change', refreshLiveQrPreview);
  host.querySelector('#odk-qr-scope')?.addEventListener('change', refreshLiveQrPreview);
  host.querySelectorAll('#odk-upd-mode, #odk-autosend, #odk-img-size, #odk-constraint-mode, #odk-guidance-mode, .qr-restrictions-grid input[type="checkbox"]').forEach((el) => {
    el.addEventListener('change', refreshLiveQrPreview);
  });

  host.querySelector('#btn-use-cur-origin')?.addEventListener('click', () => {
    const inp = host.querySelector('#odk-public-url');
    if (inp) inp.value = window.location.origin;
    refreshLiveQrPreview();
  });

  host.querySelector('#btn-print-qr-sheet')?.addEventListener('click', () => window.print());

  host.querySelector('#btn-test-openrosa')?.addEventListener('click', async () => {
    try {
      const pubUrl = host.querySelector('#odk-public-url')?.value.trim() || window.location.origin;
      const res = await apiFetch(`/api/odk/test-connection?public_url=${encodeURIComponent(pubUrl)}`);
      showToast('success', `Conexão ativa · ${res.publishedFormsCount} questionário(s) disponível(is) para sincronização.`);
    } catch (err) {
      showToast('error', err.message);
    }
  });

  host.querySelector('#btn-save-qr-config')?.addEventListener('click', async () => {
    const nextSettings = collectSettingsFromDom();
    try {
      const res = await apiFetch('/api/odk/qr-settings', {
        method: 'PUT',
        body: JSON.stringify({ settings: nextSettings, publicUrl: nextSettings.publicUrl })
      });
      state.odkQrConfig = res.settings;
      await refreshLiveQrPreview();
      showToast('success', 'QR Code ODK atualizado com suas configurações.');
    } catch (err) {
      showToast('error', err.message);
    }
  });
}

export async function renderWorkspaceView(container, navActions, overrideFormObj = null) {
  let form = state.forms.find((f) => f.id === state.activeProjectId) || state.forms[0];
  if (overrideFormObj && overrideFormObj.id) {
    form = overrideFormObj;
    state.activeProjectId = form.id;
  }
  if (!form) {
    navActions.openProjects();
    return;
  }
  state.activeProjectId = form.id;
  state.resultsFormId = form.id;

  const isBuilderActive = state.workspaceTab === 'form';
  const curTitle = (isBuilderActive && state.builderForm && state.builderForm.id === form.id)
    ? state.builderForm.title
    : form.title;

  const ctxSlot = document.getElementById('topbar-context');
  if (ctxSlot) {
    ctxSlot.innerHTML = `
      <div class="topbar-proj-crumb">
        <button type="button" class="btn btn-sm btn-ghost" id="ws-top-back"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Projetos</button>
        <span class="text-muted">/</span>
        <span class="topbar-proj-title" title="${escapeHtml(curTitle)}">${escapeHtml(curTitle)}</span>
        ${statusBadgeHtml(form.status)}
      </div>
    `;
    ctxSlot.querySelector('#ws-top-back')?.addEventListener('click', () => navActions.openProjects());
  }

  container.innerHTML = `
    <div class="ws-tabs-bar no-print">
      <nav class="ws-tabs-center" role="tablist">
        <button type="button" class="project-tab-btn ${state.workspaceTab === 'summary' ? 'active' : ''}" data-wtab="summary">
          <i class="fa-solid fa-house" aria-hidden="true"></i> Resumo
        </button>
        <button type="button" class="project-tab-btn ${state.workspaceTab === 'form' ? 'active' : ''}" data-wtab="form">
          <i class="fa-solid fa-pen-ruler" aria-hidden="true"></i> Formulário
        </button>
        <button type="button" class="project-tab-btn ${state.workspaceTab === 'data' ? 'active' : ''}" data-wtab="data">
          <i class="fa-solid fa-table" aria-hidden="true"></i> Dados
        </button>
        <button type="button" class="project-tab-btn ${state.workspaceTab === 'collect' ? 'active' : ''}" data-wtab="collect">
          <i class="fa-solid fa-mobile-screen" aria-hidden="true"></i> Coleta &amp; ODK
        </button>
      </nav>
      <div class="row-gap-sm">
        <button type="button" class="btn btn-sm" id="ws-quick-preview"><i class="fa-solid fa-eye" aria-hidden="true"></i> Pré-visualizar</button>
        <button type="button" class="btn btn-sm btn-primary" id="ws-quick-odk"><i class="fa-solid fa-qrcode" aria-hidden="true"></i> QR ODK</button>
      </div>
    </div>
    <div id="workspace-tab-host"></div>
  `;

  container.querySelector('#ws-quick-preview')?.addEventListener('click', () =>
    openEnketoPreviewModal(state.builderForm && state.builderForm.id === form.id ? state.builderForm : form)
  );
  container.querySelector('#ws-quick-odk')?.addEventListener('click', () => {
    state.workspaceTab = 'collect';
    renderWorkspaceView(container, navActions);
  });

  container.querySelectorAll('.project-tab-btn[data-wtab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.workspaceTab = tab.dataset.wtab;
      renderWorkspaceView(container, navActions);
    });
  });

  const host = container.querySelector('#workspace-tab-host');
  if (!host) return;

  if (state.workspaceTab === 'summary') await renderSummaryTab(host, form, navActions, container);
  else if (state.workspaceTab === 'form') renderBuilderSection(host, overrideFormObj || form, navActions);
  else if (state.workspaceTab === 'data') await renderDataSection(host, form);
  else if (state.workspaceTab === 'collect') await renderCollectTab(host, form);
}
