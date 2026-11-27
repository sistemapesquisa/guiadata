export const state = {
  user: null,
  token: null,
  activeView: 'projects', // 'projects' | 'workspace' | 'library' | 'collector' | 'team'
  activeProjectId: null,
  workspaceTab: 'summary', // 'summary' | 'form' | 'data' | 'collect'

  forms: [],
  users: [],
  roles: { builtinRoles: [], customRoles: [], permissionCatalog: [] },
  routes: [],
  library: [],
  auditFilters: {
    search: '',
    category: 'all',
    severity: 'all',
    actor_id: 'all',
    period: 'all',
    page: 1
  },
  odkQrConfig: null,
  odkQrMode: 'token', // 'token' | 'manual_login'
  odkQrUserId: '',
  odkQrScope: '',

  // Projects list filters & batch selection
  projectsFilterStatus: 'all',
  projectsSearch: '',
  projectsSelectedIds: [],

  // Workspace summary period filter
  summaryPeriod: 'all', // '7d' | '31d' | '3m' | 'all'

  // Builder workspace state
  builderForm: null,
  builderTab: 'questions', // 'questions' | 'quotas' | 'xlsform' | 'xml'
  builderDrawerIdx: null,
  builderSearch: '',
  builderSettingsOpen: true,
  undoStack: [],
  redoStack: [],

  // Data / Results sub-tabs inside Project Workspace
  resultsFormId: null,
  dataSubTab: 'table', // 'table' | 'reports' | 'audio' | 'downloads' | 'map'
  tableColumnMode: 'essential', // 'essential' | 'all'
  tableValueMode: 'labels', // 'labels' | 'codes'
  interviewsPage: 1,
  interviewsLimit: 15,
  interviewsTotal: 0,
  interviewsTotalPages: 1,
  interviewsItems: [],
  interviewsSummary: { total: 0, approved: 0, pending: 0, rejected: 0 },
  interviewsFilterStatus: 'all',
  interviewsSearch: '',
  audioFilterStatus: 'all',

  // Full-Bleed Map state
  mapFilterResearcher: 'all',
  mapFilterStatus: 'all',
  mapLayer: 'streets', // 'streets' | 'light' | 'dark' | 'satellite'
  mapColorBy: 'audit_status', // 'audit_status' | 'researcher' | <question_id>
  mapSelectedCategory: 'all',
  mapPanelOpen: 'layers', // null | 'layers' | 'filters'

  exportValuesFormat: 'labels', // 'labels' | 'codes'
  exportScope: 'all', // 'all' | 'valid'
  resultsCharts: [],
  summaryCharts: [],

  // Web Collector state
  collectorFormId: null,
  collectorForm: null,
  collectorIdx: 0,
  collectorAnswers: {},
  collectorAudioBlob: null,
  collectorAudioPreviewUrl: null,
  collectorPhotos: {},
  collectorGps: null,
  collectorStartedAt: null,
  collectorOfflineQueue: [],
  collectorError: ''
};

export const QUESTION_TYPES = [
  { value: 'select_one', label: 'Seleção Única', desc: 'Escolha única entre opções', icon: 'fa-regular fa-circle-dot', group: 'Escolha' },
  { value: 'select_multiple', label: 'Múltipla Escolha', desc: 'Marcar várias alternativas', icon: 'fa-regular fa-square-check', group: 'Escolha' },
  { value: 'matrix', label: 'Matriz Likert', desc: 'Grade de avaliação por linha', icon: 'fa-solid fa-table-cells', group: 'Escolha' },
  { value: 'rank', label: 'Ranking / Ordem', desc: 'Ordenação por preferência', icon: 'fa-solid fa-arrow-down-1-9', group: 'Escolha' },
  { value: 'text', label: 'Texto Livre', desc: 'Resposta aberta ou espontânea', icon: 'fa-solid fa-font', group: 'Texto & Número' },
  { value: 'integer', label: 'Número Inteiro', desc: 'Idade, quantidade, contagem', icon: 'fa-solid fa-hashtag', group: 'Texto & Número' },
  { value: 'decimal', label: 'Decimal / Moeda', desc: 'Valores reais ou renda', icon: 'fa-solid fa-percent', group: 'Texto & Número' },
  { value: 'range', label: 'Escala Numérica', desc: 'Nota de 0 a 10 / NPS', icon: 'fa-solid fa-sliders', group: 'Texto & Número' },
  { value: 'date', label: 'Data', desc: 'Calendário de coleta', icon: 'fa-regular fa-calendar', group: 'Data & Hora' },
  { value: 'time', label: 'Horário', desc: 'Hora exata do registro', icon: 'fa-regular fa-clock', group: 'Data & Hora' },
  { value: 'datetime', label: 'Data e Hora', desc: 'Registro completo de data/hora', icon: 'fa-regular fa-calendar-check', group: 'Data & Hora' },
  { value: 'geopoint', label: 'Ponto GPS', desc: 'Latitude, longitude e precisão', icon: 'fa-solid fa-location-dot', group: 'Mídia & Local' },
  { value: 'image', label: 'Foto / Evidência', desc: 'Registro fotográfico pela câmera', icon: 'fa-solid fa-camera', group: 'Mídia & Local' },
  { value: 'audio_record', label: 'Áudio de Auditoria', desc: 'Gravação real com link no Excel', icon: 'fa-solid fa-microphone', group: 'Mídia & Local' },
  { value: 'note', label: 'Nota / Texto Fixo', desc: 'Leitura obrigatória sem input', icon: 'fa-regular fa-note-sticky', group: 'Estrutura' },
  { value: 'calculate', label: 'Cálculo Automático', desc: 'Variável derivada / escore', icon: 'fa-solid fa-calculator', group: 'Estrutura' },
  { value: 'begin_group', label: 'Início de Seção', desc: 'Agrupar perguntas em bloco', icon: 'fa-regular fa-folder-open', group: 'Estrutura' },
  { value: 'end_group', label: 'Fim de Seção', desc: 'Fechar bloco de seção aberto', icon: 'fa-solid fa-folder-minus', group: 'Estrutura' }
];
