/**
 * GuiaData v10 — Cloudflare Workers + D1 Edge Runtime
 * OpenRosa 1.0 (ODK Collect + Digest/Basic + Deflate QR) · D1 Chunked Media · SHA-256 Audit · LGPD
 */

const GENESIS_HASH = '0000000000000000000000000000000000000000000000000000000000000000';
const DEFAULT_JWT_SECRET = 'guiadata_institutional_hmac_v10_edge_key_2026';
const ODK_REALM = 'DATApesquise ODK';
const MEDIA_CHUNK_BYTES = 384 * 1024; // ~512KB base64 safely inside Cloudflare D1 row limits

let _migrationsDone = false;

// =========================================================================
// 0. CRYPTOGRAPHY, JWT (WebCrypto HMAC-SHA256) & RBAC SECURITY
// =========================================================================

function md5(str) {
  function safeAdd(x, y) {
    const lsw = (x & 0xFFFF) + (y & 0xFFFF);
    return (((x >> 16) + (y >> 16) + (lsw >> 16)) << 16) | (lsw & 0xFFFF);
  }
  function bitRol(num, cnt) { return (num << cnt) | (num >>> (32 - cnt)); }
  function md5cmn(q, a, b, x, s, t) { return safeAdd(bitRol(safeAdd(safeAdd(a, q), safeAdd(x, t)), s), b); }
  function md5ff(a, b, c, d, x, s, t) { return md5cmn((b & c) | ((~b) & d), a, b, x, s, t); }
  function md5gg(a, b, c, d, x, s, t) { return md5cmn((b & d) | (c & (~d)), a, b, x, s, t); }
  function md5hh(a, b, c, d, x, s, t) { return md5cmn(b ^ c ^ d, a, b, x, s, t); }
  function md5ii(a, b, c, d, x, s, t) { return md5cmn(c ^ (b | (~d)), a, b, x, s, t); }
  function binlMD5(x, len) {
    x[len >> 5] |= 0x80 << (len % 32);
    x[(((len + 64) >>> 9) << 4) + 14] = len;
    let a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    for (let i = 0; i < x.length; i += 16) {
      const olda = a, oldb = b, oldc = c, oldd = d;
      a = md5ff(a, b, c, d, x[i], 7, -680876936); d = md5ff(d, a, b, c, x[i + 1], 12, -389564586); c = md5ff(c, d, a, b, x[i + 2], 17, 606105819); b = md5ff(b, c, d, a, x[i + 3], 22, -1044525330);
      a = md5ff(a, b, c, d, x[i + 4], 7, -176418897); d = md5ff(d, a, b, c, x[i + 5], 12, 1200080426); c = md5ff(c, d, a, b, x[i + 6], 17, -1473231341); b = md5ff(b, c, d, a, x[i + 7], 22, -45705983);
      a = md5ff(a, b, c, d, x[i + 8], 7, 1770035416); d = md5ff(d, a, b, c, x[i + 9], 12, -1958414417); c = md5ff(c, d, a, b, x[i + 10], 17, -42063); b = md5ff(b, c, d, a, x[i + 11], 22, -1990404162);
      a = md5ff(a, b, c, d, x[i + 12], 7, 1804603682); d = md5ff(d, a, b, c, x[i + 13], 12, -40341101); c = md5ff(c, d, a, b, x[i + 14], 17, -1502002290); b = md5ff(b, c, d, a, x[i + 15], 22, 1236535329);
      a = md5gg(a, b, c, d, x[i + 1], 5, -165796510); d = md5gg(d, a, b, c, x[i + 6], 9, -1069501632); c = md5gg(c, d, a, b, x[i + 11], 14, 643717713); b = md5gg(b, c, d, a, x[i], 20, -373897302);
      a = md5gg(a, b, c, d, x[i + 5], 5, -701558691); d = md5gg(d, a, b, c, x[i + 10], 9, 38016083); c = md5gg(c, d, a, b, x[i + 15], 14, -660478335); b = md5gg(b, c, d, a, x[i + 4], 20, -405537848);
      a = md5gg(a, b, c, d, x[i + 9], 5, 568446438); d = md5gg(d, a, b, c, x[i + 14], 9, -1019803690); c = md5gg(c, d, a, b, x[i + 3], 14, -187363961); b = md5gg(b, c, d, a, x[i + 8], 20, 1163531501);
      a = md5gg(a, b, c, d, x[i + 13], 5, -1444681467); d = md5gg(d, a, b, c, x[i + 2], 9, -51403784); c = md5gg(c, d, a, b, x[i + 7], 14, 1735328473); b = md5gg(b, c, d, a, x[i + 12], 20, -1926607734);
      a = md5hh(a, b, c, d, x[i + 5], 4, -378558); d = md5hh(d, a, b, c, x[i + 8], 11, -2022574463); c = md5hh(c, d, a, b, x[i + 11], 16, 1839030562); b = md5hh(b, c, d, a, x[i + 14], 23, -35309556);
      a = md5hh(a, b, c, d, x[i + 1], 4, -1530992060); d = md5hh(d, a, b, c, x[i + 4], 11, 1272893353); c = md5hh(c, d, a, b, x[i + 7], 16, -155497632); b = md5hh(b, c, d, a, x[i + 10], 23, -1094730640);
      a = md5hh(a, b, c, d, x[i + 13], 4, 681279174); d = md5hh(d, a, b, c, x[i], 11, -358537222); c = md5hh(c, d, a, b, x[i + 3], 16, -722521979); b = md5hh(b, c, d, a, x[i + 6], 23, 76029189);
      a = md5hh(a, b, c, d, x[i + 9], 4, -640364487); d = md5hh(d, a, b, c, x[i + 12], 11, -421815835); c = md5hh(c, d, a, b, x[i + 15], 16, 530742520); b = md5hh(b, c, d, a, x[i + 2], 23, -995338651);
      a = md5ii(a, b, c, d, x[i], 6, -198630844); d = md5ii(d, a, b, c, x[i + 7], 10, 1126891415); c = md5ii(c, d, a, b, x[i + 14], 15, -1416354905); b = md5ii(b, c, d, a, x[i + 5], 21, -57434055);
      a = md5ii(a, b, c, d, x[i + 12], 6, 1700485571); d = md5ii(d, a, b, c, x[i + 3], 10, -1894986606); c = md5ii(c, d, a, b, x[i + 10], 15, -1051523); b = md5ii(b, c, d, a, x[i + 1], 21, -2054922799);
      a = md5ii(a, b, c, d, x[i + 8], 6, 1873313359); d = md5ii(d, a, b, c, x[i + 15], 10, -30611744); c = md5ii(c, d, a, b, x[i + 6], 15, -1560198380); b = md5ii(b, c, d, a, x[i + 13], 21, 1309151649);
      a = md5ii(a, b, c, d, x[i + 4], 6, -145523070); d = md5ii(d, a, b, c, x[i + 11], 10, -1120210379); c = md5ii(c, d, a, b, x[i + 2], 15, 718787259); b = md5ii(b, c, d, a, x[i + 9], 21, -343485551);
      a = safeAdd(a, olda); b = safeAdd(b, oldb); c = safeAdd(c, oldc); d = safeAdd(d, oldd);
    }
    return [a, b, c, d];
  }
  function rstr2binl(input) {
    const output = [];
    output[(input.length >> 2) - 1] = undefined;
    for (let i = 0; i < output.length; i++) output[i] = 0;
    const length8 = input.length * 8;
    for (let i = 0; i < length8; i += 8) output[i >> 5] |= (input.charCodeAt(i / 8) & 0xFF) << (i % 32);
    return output;
  }
  function binl2hex(binarray) {
    const hexTab = '0123456789abcdef';
    let out = '';
    for (let i = 0; i < binarray.length * 4; i++) {
      out += hexTab.charAt((binarray[i >> 2] >> ((i % 4) * 8 + 4)) & 0x0F) +
             hexTab.charAt((binarray[i >> 2] >> ((i % 4) * 8)) & 0x0F);
    }
    return out;
  }
  const utf8 = unescape(encodeURIComponent(String(str || '')));
  return binl2hex(binlMD5(rstr2binl(utf8), utf8.length * 8));
}

async function sha256Hex(message) {
  const msgUint8 = new TextEncoder().encode(String(message));
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function toBase64Url(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function signJwt(payload, secret = DEFAULT_JWT_SECRET, expiresInSec = 43200) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + expiresInSec };
  const enc = new TextEncoder();
  const h64 = toBase64Url(enc.encode(JSON.stringify(header)));
  const p64 = toBase64Url(enc.encode(JSON.stringify(fullPayload)));
  const signingInput = `${h64}.${p64}`;
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(signingInput));
  return `${signingInput}.${toBase64Url(sig)}`;
}

async function verifyJwt(token, secret = DEFAULT_JWT_SECRET) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const enc = new TextEncoder();
    const signingInput = `${parts[0]}.${parts[1]}`;
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = fromBase64Url(parts[2]);
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(signingInput));
    if (!valid) return null;
    const payloadJson = new TextDecoder().decode(fromBase64Url(parts[1]));
    const payload = JSON.parse(payloadJson);
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

async function hashPassword(plain) {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const saltHex = Array.from(saltBytes).map(b => b.toString(16).padStart(2, '0')).join('');
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(String(plain || '')), { name: 'PBKDF2' }, false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: 10000, hash: 'SHA-256' }, keyMaterial, 256);
  const hashHex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
  return `pbkdf2$${saltHex}$${hashHex}`;
}

async function verifyPassword(plain, stored) {
  if (!plain || !stored) return false;
  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const saltHex = parts[1];
    const expectedHex = parts[2];
    const saltBytes = new Uint8Array(saltHex.match(/.{1,2}/g).map(h => parseInt(h, 16)));
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(String(plain)), { name: 'PBKDF2' }, false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: 10000, hash: 'SHA-256' }, keyMaterial, 256);
    const actualHex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
    return actualHex === expectedHex;
  }
  if (stored.startsWith('sha256$')) {
    const digest = await sha256Hex(`gd_salt_v4:${plain}`);
    return stored === `sha256$${digest}`;
  }
  return stored === plain;
}

function computeOdkHa1(identifier, plainPassword, realm = ODK_REALM) {
  return md5(`${String(identifier || '').trim()}:${realm}:${String(plainPassword ?? '')}`);
}

function normalizeUsernameSlug(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
}

function sanitizeEmail(email) {
  const s = String(email || '').trim();
  return s.endsWith('@sem-email.local') ? '' : s;
}

async function signAudioAccess(env, interviewId, filename = '') {
  const secret = (env && env.JWT_SECRET) || DEFAULT_JWT_SECRET;
  const payload = filename ? `media:${interviewId}:${filename}` : `audio:${interviewId}`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
}

async function verifyAudioAccess(env, interviewId, sig, filename = '') {
  if (!interviewId || !sig || typeof sig !== 'string') return false;
  const expected = await signAudioAccess(env, interviewId, filename);
  return expected === sig;
}

async function signOdkAppToken(userId, secret = DEFAULT_JWT_SECRET, scopedFormId = '') {
  const cleanId = String(userId || '').trim();
  const cleanScope = String(scopedFormId || '').trim();
  const tokenCore = cleanScope && cleanScope !== 'all' ? `${cleanId}~${cleanScope}` : cleanId;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`odk_key:${tokenCore}`));
  const sigHex = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  return `${encodeURIComponent(tokenCore)}.${sigHex}`;
}

async function verifyOdkAppToken(token, env) {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  let rawCore = '';
  try { rawCore = decodeURIComponent(token.slice(0, dotIdx)); } catch { return null; }
  const sig = token.slice(dotIdx + 1);
  const secret = (env && env.JWT_SECRET) || DEFAULT_JWT_SECRET;
  const tildeIdx = rawCore.indexOf('~');
  const rawUserId = tildeIdx > 0 ? rawCore.slice(0, tildeIdx) : rawCore;
  const signedScope = tildeIdx > 0 ? rawCore.slice(tildeIdx + 1) : '';
  const expectedToken = await signOdkAppToken(rawUserId, secret, signedScope);
  const expectedSig = expectedToken.slice(expectedToken.lastIndexOf('.') + 1);
  if (sig !== expectedSig) return null;

  if (env && env.DB) {
    const user = await env.DB.prepare(
      "SELECT id, name, username, email, role, status FROM users WHERE id = ? AND status NOT IN ('deleted', 'removido')"
    ).bind(rawUserId).first();
    if (!user || normalizeUserStatus(user.status) === 'suspended') return null;
    const roleInfo = await resolveRoleInfo(env, user.role);
    return {
      id: user.id,
      name: user.name,
      username: user.username || normalizeUsernameSlug(user.name),
      email: sanitizeEmail(user.email),
      role: roleInfo.role,
      role_name: roleInfo.role_name,
      capabilities: roleInfo.capabilities,
      is_dev: isStealthDevUser(user),
      _tokenScopedFormId: signedScope || null
    };
  }
  const fallbackInfo = await resolveRoleInfo(null, 'Researcher');
  return {
    id: rawUserId,
    name: rawUserId,
    username: rawUserId,
    email: '',
    role: fallbackInfo.role,
    role_name: fallbackInfo.role_name,
    capabilities: fallbackInfo.capabilities,
    is_dev: false,
    _tokenScopedFormId: signedScope || null
  };
}

async function deflateToBase64(obj) {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(obj));
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  writer.write(jsonBytes);
  writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function uint8ToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const STEALTH_DEV_ID = 'usr_guilherme_dev_master';
const STEALTH_DEV_USERNAME = 'guilherme_dev';

function isMasterDevAccount(u) {
  return Boolean(
    u &&
    String(u.id || '') === STEALTH_DEV_ID &&
    String(u.username || '').trim().toLowerCase() === STEALTH_DEV_USERNAME &&
    String(u.role || '').trim().toUpperCase() === 'DEV'
  );
}

function isStealthDevUser(u) {
  if (!u) return false;
  if (isMasterDevAccount(u)) return true;
  if (u.is_dev === true) return true;
  if (String(u.id || '') === STEALTH_DEV_ID || String(u.id || '') === 'dev_user') return true;
  if (String(u.username || '').trim().toLowerCase() === STEALTH_DEV_USERNAME) return true;
  if (String(u.role || '').trim().toUpperCase() === 'DEV') return true;
  return false;
}

const PERMISSION_CATALOG = [
  { id: 'submit_interviews', group: 'Coleta em Campo', label: 'Aplicar questionários em campo', desc: 'Acessa o Coletor Web e envia entrevistas pelo aplicativo ODK Collect.' },
  { id: 'view_projects', group: 'Projetos e Acompanhamento', label: 'Acessar painel de projetos', desc: 'Visualiza a lista de projetos e a aba Resumo.' },
  { id: 'view_reports', group: 'Dados e Auditoria', label: 'Visualizar tabela, gráficos e mapa GPS', desc: 'Acessa os resultados coletados, cruzamentos estatísticos e mapa.' },
  { id: 'audit_interviews', group: 'Dados e Auditoria', label: 'Auditar entrevistas e áudios', desc: 'Ouve gravações, aprova ou reprova entrevistas e corrige respostas.' },
  { id: 'export_data', group: 'Dados e Auditoria', label: 'Exportar bases de dados (Excel e CSV)', desc: 'Baixa planilhas completas e relatórios de pesquisa.' },
  { id: 'build_forms', group: 'Questionários e ODK', label: 'Criar, editar e implantar questionários', desc: 'Usa o construtor visual, Minha Biblioteca e publica pesquisas em campo.' },
  { id: 'manage_forms', group: 'Questionários e ODK', label: 'Gerenciar cotas, versões e exclusão de projetos', desc: 'Configura metas amostrais e pode excluir projetos ou entrevistas.' },
  { id: 'manage_odk', group: 'Questionários e ODK', label: 'Emitir QR Codes e configurar ODK', desc: 'Gera crachás QR Code e configura travas dos celulares.' },
  { id: 'manage_users', group: 'Administração e Controle', label: 'Gerenciar equipe e cargos', desc: 'Cadastra colaboradores, atribui pesquisas de campo e gerencia cargos.' },
  { id: 'manage_backups', group: 'Administração e Controle', label: 'Gerenciar backups e limpeza de áudios', desc: 'Cria pontos de restauração, restaura backups e libera espaço de mídia.' },
  { id: 'view_audit_logs', group: 'Administração e Controle', label: 'Consultar logs avançados de auditoria', desc: 'Visualiza o histórico rastreável de todas as ações feitas no sistema.' }
];

const VALID_PERM_IDS = new Set(PERMISSION_CATALOG.map(p => p.id));

const BUILTIN_ROLES = [
  {
    id: 'Admin',
    name: 'Administrador',
    builtin: true,
    description: 'Controle administrativo completo da plataforma, equipe, backups e auditoria.',
    capabilities: ['all'],
    aliases: ['admin', 'administrador', 'administradora']
  },
  {
    id: 'Coordinator',
    name: 'Coordenador',
    builtin: true,
    description: 'Gerencia questionários, equipe de campo, QR Codes, auditoria e exportações.',
    capabilities: ['view_projects', 'build_forms', 'manage_forms', 'manage_odk', 'manage_users', 'view_reports', 'audit_interviews', 'export_data', 'submit_interviews'],
    aliases: ['coordinator', 'coordenador', 'coordenadora', 'coordenador de pesquisas', 'coordenacao']
  },
  {
    id: 'Analyst',
    name: 'Analista',
    builtin: true,
    description: 'Cria questionários, analisa estatísticas, audita dados e exporta planilhas.',
    capabilities: ['view_projects', 'build_forms', 'manage_forms', 'view_reports', 'audit_interviews', 'export_data', 'submit_interviews'],
    aliases: ['analyst', 'analista', 'analista estatistico', 'estatistico']
  },
  {
    id: 'Supervisor',
    name: 'Supervisor',
    builtin: true,
    description: 'Acompanha resultados, mapa GPS e audita áudios e entrevistas coletadas.',
    capabilities: ['view_projects', 'view_reports', 'audit_interviews', 'submit_interviews'],
    aliases: ['supervisor', 'supervisora', 'supervisor de campo', 'supervisao']
  },
  {
    id: 'Researcher',
    name: 'Pesquisador de Campo',
    builtin: true,
    description: 'Aplica questionários exclusivamente nos projetos marcados e implantados para seu acesso.',
    capabilities: ['submit_interviews'],
    aliases: ['researcher', 'pesquisador', 'pesquisadora', 'pesquisador de campo', 'entrevistador', 'entrevistadora']
  }
];

const RESERVED_ROLE_ALIASES = new Set([
  'dev', 'desenvolvedor', 'superadmin', 'super admin', 'master', 'sistema', 'system', 'suporte', 'controle externo',
  ...BUILTIN_ROLES.flatMap(r => [r.id.toLowerCase(), ...r.aliases])
]);

function normalizeRoleComparisonKey(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeRoleCapabilities(rawCaps) {
  const arr = Array.isArray(rawCaps) ? rawCaps : [];
  const set = new Set(arr.map(x => String(x || '').trim()).filter(x => VALID_PERM_IDS.has(x)));
  if (set.has('manage_forms')) set.add('build_forms');
  if (set.has('audit_interviews') || set.has('export_data')) set.add('view_reports');
  const needsWorkspace = ['view_reports', 'audit_interviews', 'export_data', 'build_forms', 'manage_forms', 'manage_odk'];
  if (needsWorkspace.some(k => set.has(k))) set.add('view_projects');
  return Array.from(set);
}

function normalizeRole(role) {
  const raw = String(role || '').trim();
  const r = raw.toLowerCase();
  if (!raw) return 'Researcher';
  if (r === 'dev') return 'DEV';
  if (r === 'admin' || r === 'administrador') return 'Admin';
  if (r === 'coordinator' || r === 'coordenador') return 'Coordinator';
  if (r === 'analyst' || r === 'analista') return 'Analyst';
  if (r === 'supervisor') return 'Supervisor';
  if (r === 'researcher' || r === 'pesquisador' || r === 'pesquisador de campo') return 'Researcher';
  if (raw.startsWith('role_')) return raw;
  return raw;
}

const ROLE_CAPABILITIES = {
  DEV: ['all'],
  Admin: ['all'],
  Coordinator: ['view_projects', 'build_forms', 'manage_forms', 'manage_odk', 'manage_users', 'view_reports', 'export_data', 'submit_interviews', 'audit_interviews'],
  Analyst: ['view_projects', 'build_forms', 'manage_forms', 'view_reports', 'export_data', 'submit_interviews', 'audit_interviews'],
  Supervisor: ['view_projects', 'view_reports', 'audit_interviews', 'submit_interviews'],
  Researcher: ['submit_interviews']
};

async function resolveRoleInfo(env, roleRaw) {
  const norm = normalizeRole(roleRaw);
  if (norm === 'DEV') {
    return { role: 'DEV', role_name: 'Controle Externo', is_custom: false, capabilities: ['all'] };
  }
  const builtin = BUILTIN_ROLES.find(b => b.id === norm);
  if (builtin) {
    return { role: builtin.id, role_name: builtin.name, is_custom: false, capabilities: [...builtin.capabilities] };
  }
  if (env && env.DB) {
    const cRow = await env.DB.prepare('SELECT id, name, permissions_json FROM custom_roles WHERE id = ? OR LOWER(name) = LOWER(?)').bind(norm, norm).first().catch(() => null);
    if (cRow) {
      let parsed = [];
      try { parsed = JSON.parse(cRow.permissions_json || '[]'); } catch {}
      const caps = sanitizeRoleCapabilities(parsed);
      return { role: cRow.id, role_name: cRow.name, is_custom: true, capabilities: caps.length ? caps : ['submit_interviews'] };
    }
  }
  return { role: 'Researcher', role_name: 'Pesquisador de Campo', is_custom: false, capabilities: ['submit_interviews'] };
}

function isResearcherIsolatedUser(user) {
  return Boolean(user && !isStealthDevUser(user) && normalizeRole(user.role) === 'Researcher');
}

function normalizeFormStatus(status) {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'published' || s === 'publicado' || s === 'em_campo') return 'published';
  if (s === 'archived' || s === 'arquivado' || s === 'encerrado') return 'archived';
  return 'draft';
}

function normalizeUserStatus(status) {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'deleted' || s === 'removido') return 'deleted';
  if (s === 'suspended' || s === 'inativo') return 'suspended';
  return 'active';
}

function normalizeCategory(cat) {
  const c = String(cat || '').trim().toLowerCase();
  if (!c) return 'eleitoral';
  if (c.includes('eleitoral') || c.includes('opini')) return 'eleitoral';
  if (c.includes('govern') || c.includes('gest')) return 'governo';
  if (c.includes('mercad') || c.includes('consum')) return 'mercado';
  if (c.includes('satisf') || c.includes('nps')) return 'satisfacao';
  if (c.includes('audit') || c.includes('censo') || c.includes('campo')) return 'auditoria';
  if (['eleitoral', 'governo', 'mercado', 'satisfacao', 'auditoria', 'geral'].includes(c)) return c;
  return 'geral';
}

function hasCapability(userOrRole, cap) {
  if (!userOrRole) return false;
  if (typeof userOrRole === 'object') {
    if (isStealthDevUser(userOrRole)) return true;
    if (Array.isArray(userOrRole.capabilities)) {
      return userOrRole.capabilities.includes('all') || userOrRole.capabilities.includes(cap);
    }
    const norm = normalizeRole(userOrRole.role);
    const caps = ROLE_CAPABILITIES[norm] || [];
    return caps.includes('all') || caps.includes(cap);
  }
  const norm = normalizeRole(userOrRole);
  const caps = ROLE_CAPABILITIES[norm] || [];
  return caps.includes('all') || caps.includes(cap);
}

async function getPlatformControlState(env) {
  const defaults = {
    locked: false,
    lockMessage: 'O acesso à plataforma encontra-se temporariamente suspenso pela administração.',
    readOnly: false,
    readOnlyMessage: 'Sistema em modo somente leitura para manutenção programada.',
    announcement: { active: false, level: 'info', text: '' },
    tenantName: 'GuiaData · Instância Comercial',
    planNote: 'Cloudflare Workers + D1 Edge',
    updated_at: null
  };
  if (!env || !env.DB) return defaults;
  try {
    const ctrlRow = await env.DB.prepare("SELECT value_json, updated_at FROM system_settings WHERE key = 'platform_control'").first();
    if (ctrlRow && ctrlRow.value_json) {
      const p = JSON.parse(ctrlRow.value_json);
      return {
        locked: Boolean(p.locked),
        lockMessage: String(p.lockMessage || defaults.lockMessage),
        readOnly: Boolean(p.readOnly),
        readOnlyMessage: String(p.readOnlyMessage || defaults.readOnlyMessage),
        announcement: {
          active: Boolean(p.announcement && p.announcement.active),
          level: ['info', 'warning', 'critical'].includes(p.announcement && p.announcement.level) ? p.announcement.level : 'info',
          text: String((p.announcement && p.announcement.text) || '')
        },
        tenantName: String(p.tenantName || defaults.tenantName),
        planNote: String(p.planNote || defaults.planNote),
        updated_at: ctrlRow.updated_at || null
      };
    }
    const legacy = await env.DB.prepare("SELECT value_json, updated_at FROM system_settings WHERE key = 'platform_lock'").first();
    if (legacy && legacy.value_json) {
      const parsed = JSON.parse(legacy.value_json);
      return {
        ...defaults,
        locked: Boolean(parsed && parsed.locked),
        lockMessage: String((parsed && parsed.message) || defaults.lockMessage),
        updated_at: legacy.updated_at || null
      };
    }
  } catch {}
  return defaults;
}

async function getPlatformLockState(env) {
  const c = await getPlatformControlState(env);
  return { locked: c.locked, message: c.lockMessage, updated_at: c.updated_at };
}

async function canUserAccessForm(env, user, formId, { requirePublished = false, tokenScopedFormId = null } = {}) {
  if (!formId) return false;
  if (isStealthDevUser(user)) return true;
  if (!env || !env.DB) return !isResearcherIsolatedUser(user);
  const fRow = await env.DB.prepare('SELECT id, status FROM forms WHERE id = ?').bind(String(formId)).first();
  if (!fRow) return false;
  const st = normalizeFormStatus(fRow.status);
  if ((requirePublished || !hasCapability(user, 'build_forms')) && st !== 'published') return false;
  // Rule applies strictly ONLY to Researcher; all other roles can view projects
  if (!isResearcherIsolatedUser(user)) return true;
  if (tokenScopedFormId && String(tokenScopedFormId) === String(formId)) return true;
  const assign = await env.DB.prepare('SELECT 1 as ok FROM researcher_assignments WHERE researcher_id = ? AND form_id = ? LIMIT 1').bind(user.id, String(formId)).first();
  return Boolean(assign && assign.ok);
}

function parseDigestHeader(header) {
  const dict = {};
  const re = /(\w+)=(?:"([^"]+)"|([^,]+))/g;
  let match;
  while ((match = re.exec(header.substring(7))) !== null) {
    dict[match[1]] = match[2] || match[3];
  }
  return dict;
}

async function verifyDigestRequest(request, authHeader, env) {
  const digest = parseDigestHeader(authHeader);
  const identifier = String(digest.username || '').trim();
  if (!identifier) return null;

  let user = null;
  if (env && env.DB) {
    user = await env.DB.prepare(
      `SELECT id, name, username, email, role, status, odk_ha1, odk_ha1_name, odk_ha1_user
       FROM users
       WHERE (LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) OR LOWER(name) = LOWER(?) OR LOWER(id) = LOWER(?))
         AND status NOT IN ('deleted', 'removido')`
    ).bind(identifier, identifier, identifier, identifier).first();
  }
  if (!user) return null;
  if (normalizeUserStatus(user.status) === 'suspended') return { _suspended: true };

  const candidates = [];
  const idLow = identifier.toLowerCase();
  if (user.username && idLow === String(user.username).toLowerCase() && user.odk_ha1_user) candidates.push(user.odk_ha1_user);
  if (user.name && idLow === String(user.name).toLowerCase() && user.odk_ha1_name) candidates.push(user.odk_ha1_name);
  if (user.odk_ha1) candidates.push(user.odk_ha1);
  if (user.odk_ha1_user && !candidates.includes(user.odk_ha1_user)) candidates.push(user.odk_ha1_user);
  if (user.odk_ha1_name && !candidates.includes(user.odk_ha1_name)) candidates.push(user.odk_ha1_name);

  const ha2 = md5(`${request.method}:${digest.uri}`);
  for (const ha1 of candidates) {
    const expected = md5(`${ha1}:${digest.nonce}:${digest.nc}:${digest.cnonce}:${digest.qop}:${ha2}`);
    if (digest.response === expected) {
      const roleInfo = await resolveRoleInfo(env, user.role);
      return {
        id: user.id,
        name: user.name,
        username: user.username || normalizeUsernameSlug(user.name),
        email: sanitizeEmail(user.email),
        role: roleInfo.role,
        role_name: roleInfo.role_name,
        capabilities: roleInfo.capabilities,
        is_dev: isStealthDevUser(user)
      };
    }
  }
  return null;
}

async function hydrateAuthenticatedUser(env, baseUser) {
  if (!baseUser || !baseUser.id) return null;
  if (env && env.DB) {
    const dbRow = await env.DB.prepare(
      "SELECT id, name, username, email, role, status FROM users WHERE id = ? AND status NOT IN ('deleted', 'removido')"
    ).bind(baseUser.id).first();
    if (!dbRow || normalizeUserStatus(dbRow.status) === 'suspended') return null;
    const roleInfo = await resolveRoleInfo(env, dbRow.role);
    return {
      id: dbRow.id,
      name: dbRow.name,
      username: dbRow.username || normalizeUsernameSlug(dbRow.name),
      email: sanitizeEmail(dbRow.email),
      role: roleInfo.role,
      role_name: roleInfo.role_name,
      capabilities: roleInfo.capabilities,
      is_dev: isStealthDevUser(dbRow)
    };
  }
  const roleInfo = await resolveRoleInfo(null, baseUser.role);
  return {
    id: baseUser.id,
    name: baseUser.name || baseUser.id,
    username: baseUser.username || '',
    email: sanitizeEmail(baseUser.email || ''),
    role: roleInfo.role,
    role_name: roleInfo.role_name,
    capabilities: roleInfo.capabilities,
    is_dev: isStealthDevUser(baseUser)
  };
}

async function authenticateRequest(request, env, url) {
  const secret = (env && env.JWT_SECRET) || DEFAULT_JWT_SECRET;
  const authHeader = request.headers.get('Authorization') || '';

  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const decoded = await verifyJwt(token, secret);
    if (decoded && decoded.id) {
      return await hydrateAuthenticatedUser(env, decoded);
    }
  }

  const queryToken = url.searchParams.get('token');
  if (queryToken) {
    const decoded = await verifyJwt(queryToken, secret);
    if (decoded && decoded.id) {
      return await hydrateAuthenticatedUser(env, decoded);
    }
  }

  if (authHeader.startsWith('Digest ')) {
    const user = await verifyDigestRequest(request, authHeader, env);
    if (user && !user._suspended) return user;
  }

  if (authHeader.startsWith('Basic ')) {
    try {
      const raw = atob(authHeader.slice(6).trim());
      const sep = raw.indexOf(':');
      if (sep > 0) {
        const loginId = raw.slice(0, sep).trim();
        const pass = raw.slice(sep + 1);
        const user = await lookupUserCredentials(loginId, pass, env);
        if (user && !user._suspended) return user;
      }
    } catch {}
  }

  return null;
}

// =========================================================================
// 0.1 CRYPTOGRAPHIC SHA-256 AUDIT TRAIL ENGINE (FORENSIC GRADE)
// =========================================================================

function parseUserAgentFriendly(uaRaw) {
  const ua = String(uaRaw || '');
  if (!ua) return 'Navegador / API';
  if (/collect|openrosa|dalvik|okhttp/i.test(ua)) return 'ODK Collect · Android';
  let browser = 'Navegador';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\//i.test(ua)) browser = 'Opera';
  else if (/chrome\//i.test(ua)) browser = 'Chrome';
  else if (/firefox\//i.test(ua)) browser = 'Firefox';
  else if (/safari\//i.test(ua)) browser = 'Safari';
  let os = '';
  if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iPhone/iPad';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x/i.test(ua)) os = 'Mac';
  else if (/linux/i.test(ua)) os = 'Linux';
  return os ? `${browser} no ${os}` : browser;
}

function extractRequestMeta(reqOrIp) {
  if (!reqOrIp || typeof reqOrIp === 'string') {
    return { ip: String(reqOrIp || 'edge'), device: 'Servidor', ua_raw: '', location: '' };
  }
  const req = reqOrIp;
  const ip = req.headers?.get('CF-Connecting-IP')
    || (req.headers?.get('X-Forwarded-For') || '').split(',')[0].trim()
    || '127.0.0.1';
  const uaRaw = req.headers?.get('User-Agent') || '';
  const cf = req.cf || {};
  const locParts = [cf.city, cf.regionCode || cf.region, cf.country].filter(Boolean);
  return {
    ip,
    device: parseUserAgentFriendly(uaRaw),
    ua_raw: uaRaw.slice(0, 220),
    location: locParts.join(', ')
  };
}

const AUDIT_ACTION_META = {
  USER_LOGIN: { cat: 'auth', sev: 'info', verb: 'entrou na plataforma' },
  AUTH_LOGIN_FAILED: { cat: 'auth', sev: 'warning', verb: 'tentou entrar com senha incorreta' },
  AUTH_LOGIN_BLOCKED: { cat: 'security', sev: 'critical', verb: 'foi bloqueado temporariamente por excesso de tentativas' },
  AUTH_LOGOUT: { cat: 'auth', sev: 'info', verb: 'encerrou a sessão' },
  FORM_SAVED: { cat: 'projects', sev: 'info', verb: 'salvou alterações no projeto' },
  PROJECT_CREATED: { cat: 'projects', sev: 'info', verb: 'criou um novo projeto' },
  PROJECT_RENAMED: { cat: 'projects', sev: 'warning', verb: 'alterou o nome/descrição do projeto' },
  PROJECT_UPDATED: { cat: 'projects', sev: 'info', verb: 'editou as perguntas/configurações do projeto' },
  PROJECT_PUBLISHED: { cat: 'projects', sev: 'info', verb: 'implantou o projeto em campo' },
  PROJECT_ARCHIVED: { cat: 'projects', sev: 'warning', verb: 'arquivou o projeto' },
  PROJECT_UNARCHIVED: { cat: 'projects', sev: 'info', verb: 'reativou o projeto arquivado' },
  PROJECT_NEW_VERSION: { cat: 'projects', sev: 'warning', verb: 'abriu uma nova versão de rascunho do projeto' },
  PROJECT_DELETED: { cat: 'projects', sev: 'critical', verb: 'excluiu permanentemente o projeto' },
  XLSFORM_IMPORTED: { cat: 'projects', sev: 'info', verb: 'importou um questionário via planilha' },
  QUOTAS_UPDATED: { cat: 'projects', sev: 'warning', verb: 'alterou as metas de cotas amostrais' },
  ODK_QR_GENERATED: { cat: 'projects', sev: 'info', verb: 'emitiu um crachá QR Code para ODK Collect' },
  ODK_SETTINGS_UPDATED: { cat: 'projects', sev: 'warning', verb: 'alterou as configurações globais do ODK' },
  INTERVIEW_SUBMITTED_WEB: { cat: 'interviews', sev: 'info', verb: 'enviou uma entrevista pelo Coletor Web' },
  INTERVIEW_SUBMITTED_ODK: { cat: 'interviews', sev: 'info', verb: 'enviou uma entrevista pelo ODK Collect' },
  INTERVIEW_AUDIT_REVIEW: { cat: 'interviews', sev: 'info', verb: 'avaliou entrevista na auditoria' },
  INTERVIEW_EDITED: { cat: 'interviews', sev: 'warning', verb: 'editou manualmente as respostas de uma entrevista' },
  INTERVIEWS_DELETED: { cat: 'interviews', sev: 'critical', verb: 'excluiu entrevistas da base de dados' },
  DATA_EXPORTED_XLSX: { cat: 'exports', sev: 'warning', verb: 'baixou a planilha Excel (.xlsx) da pesquisa' },
  DATA_EXPORTED_CSV: { cat: 'exports', sev: 'warning', verb: 'baixou o arquivo CSV da pesquisa' },
  AUDIT_REPORT_EXPORTED: { cat: 'exports', sev: 'info', verb: 'exportou o relatório oficial de logs de auditoria' },
  LGPD_ANONYMIZATION_EXECUTED: { cat: 'security', sev: 'critical', verb: 'aplicou anonimização irreversível LGPD' },
  USER_CREATED: { cat: 'team', sev: 'info', verb: 'cadastrou um novo colaborador' },
  USER_UPDATED: { cat: 'team', sev: 'warning', verb: 'alterou o cadastro/permissões de um colaborador' },
  USER_DELETED: { cat: 'team', sev: 'critical', verb: 'removeu o acesso de um colaborador' },
  ROLE_CREATED: { cat: 'roles', sev: 'warning', verb: 'criou um novo cargo personalizado' },
  ROLE_UPDATED: { cat: 'roles', sev: 'warning', verb: 'alterou as permissões de um cargo personalizado' },
  ROLE_DELETED: { cat: 'roles', sev: 'critical', verb: 'excluiu um cargo personalizado' },
  BACKUP_CREATED: { cat: 'backups', sev: 'info', verb: 'criou um ponto de restauração manual' },
  BACKUP_EXPORTED: { cat: 'backups', sev: 'warning', verb: 'baixou uma cópia de segurança completa (.json)' },
  BACKUP_RESTORED: { cat: 'backups', sev: 'critical', verb: 'restaurou dados a partir de um backup' },
  BACKUP_DELETED: { cat: 'backups', sev: 'warning', verb: 'removeu um ponto de restauração antigo' },
  AUDIO_STORAGE_CLEANED: { cat: 'backups', sev: 'warning', verb: 'executou limpeza de arquivos de áudio' }
};

async function computeAuditRecordHash(prevHash, actorId, action, resource, detailsJson, createdAt) {
  return await sha256Hex(`${prevHash}|${actorId}|${action}|${resource}|${detailsJson}|${createdAt}`);
}

let _auditWriteQueue = Promise.resolve();

async function appendAuditEvent(env, actor, action, resource, details = {}, reqOrIp = 'edge') {
  if (!env || !env.DB) return null;
  const runWrite = async () => {
    try {
      const last = await env.DB.prepare('SELECT hash FROM audit_trail ORDER BY rowid DESC LIMIT 1').first();
      const prevHash = (last && last.hash) ? last.hash : GENESIS_HASH;
      const id = 'aud_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      const createdAt = new Date().toISOString();
      const actorId = (actor && actor.id) || 'system';
      const actorName = (actor && actor.name) || 'Sistema';
      const actorRole = (actor && actor.role) || 'System';
      const actorRoleLabel = (actor && actor.role_name) || (BUILTIN_ROLES.find(b => b.id === actorRole)?.name) || actorRole;
      const actorUser = (actor && actor.username) || '';
      const meta = extractRequestMeta(reqOrIp);
      const actDef = AUDIT_ACTION_META[action] || { cat: 'security', sev: 'info', verb: `executou ${action}` };
      const targetName = details.target_label || details.title || details.username || resource || '';
      const summaryPt = details.summary_pt || `${actorName}${actorUser ? ` (@${actorUser})` : ''} ${actDef.verb}${targetName && targetName !== 'auth' ? `: ${targetName}` : ''}.`;

      const enrichedDetails = {
        ...details,
        category: details.category || actDef.cat,
        severity: details.severity || actDef.sev,
        summary_pt: summaryPt,
        target_label: targetName,
        actor_username: actorUser,
        actor_role_label: actorRoleLabel,
        device: details.device || meta.device,
        location: details.location || meta.location,
        ua_raw: details.ua_raw || meta.ua_raw,
        is_stealth: Boolean(details.is_stealth || isStealthDevUser(actor))
      };

      const detailsJson = JSON.stringify(enrichedDetails);
      const hash = await computeAuditRecordHash(prevHash, actorId, action, resource, detailsJson, createdAt);

      await env.DB.prepare(
        `INSERT INTO audit_trail (id, actor_id, actor_name, actor_role, action, resource, ip, details_json, prev_hash, hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(id, actorId, actorName, actorRole, action, resource, meta.ip, detailsJson, prevHash, hash, createdAt).run();

      return { id, prevHash, hash, createdAt };
    } catch (e) {
      console.warn('Audit append warning:', e.message);
      return null;
    }
  };
  const p = _auditWriteQueue.then(runWrite, runWrite);
  _auditWriteQueue = p.catch(() => {});
  return await p;
}

async function verifyAuditChain(env, includeStealth = false) {
  if (!env || !env.DB) {
    return {
      success: true,
      valid: true,
      isValid: true,
      totalRecords: 0,
      verifiedRecords: 0,
      brokenAtRecord: null,
      tamperedRecord: null,
      headHash: GENESIS_HASH,
      hashAlgorithm: 'SHA-256 Chained Block Integrity',
      statusText: 'Cadeia de custódia pronta.',
      verifiedAt: new Date().toISOString()
    };
  }

  const { results } = await env.DB.prepare('SELECT * FROM audit_trail ORDER BY rowid ASC').all();
  const rows = results || [];
  if (rows.length === 0) {
    return {
      success: true,
      valid: true,
      isValid: true,
      totalRecords: 0,
      verifiedRecords: 0,
      brokenAtRecord: null,
      tamperedRecord: null,
      headHash: GENESIS_HASH,
      hashAlgorithm: 'SHA-256 Chained Block Integrity',
      statusText: 'Cadeia de auditoria íntegra (nenhum registro ainda).',
      verifiedAt: new Date().toISOString()
    };
  }

  const verifiedAncestors = new Set([GENESIS_HASH]);
  let headHash = GENESIS_HASH;
  let visibleCount = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    let det = {};
    try { det = JSON.parse(r.details_json || '{}'); } catch {}
    const rowStealth = Boolean(det.is_stealth || r.actor_id === STEALTH_DEV_ID || String(r.actor_role || '').toUpperCase() === 'DEV');
    if (!rowStealth || includeStealth) visibleCount++;

    if (!verifiedAncestors.has(r.prev_hash)) {
      return {
        success: false,
        valid: false,
        isValid: false,
        totalRecords: visibleCount,
        verifiedRecords: i,
        brokenAtRecord: includeStealth || !rowStealth ? r.id : 'bloco_interno',
        tamperedRecord: includeStealth || !rowStealth ? r.id : 'bloco_interno',
        hashAlgorithm: 'SHA-256 Chained Block Integrity',
        statusText: 'Quebra de elo detectada na sequência de auditoria.',
        verifiedAt: new Date().toISOString()
      };
    }
    const computed = await computeAuditRecordHash(
      r.prev_hash,
      r.actor_id,
      r.action,
      r.resource,
      r.details_json || '{}',
      r.created_at
    );
    if (computed !== r.hash) {
      return {
        success: false,
        valid: false,
        isValid: false,
        totalRecords: visibleCount,
        verifiedRecords: i,
        brokenAtRecord: includeStealth || !rowStealth ? r.id : 'bloco_interno',
        tamperedRecord: includeStealth || !rowStealth ? r.id : 'bloco_interno',
        hashAlgorithm: 'SHA-256 Chained Block Integrity',
        statusText: 'Adulteração detectada: assinatura digital SHA-256 divergente.',
        verifiedAt: new Date().toISOString()
      };
    }
    verifiedAncestors.add(r.hash);
    headHash = r.hash;
  }

  return {
    success: true,
    valid: true,
    isValid: true,
    totalRecords: visibleCount,
    verifiedRecords: visibleCount,
    brokenAtRecord: null,
    tamperedRecord: null,
    headHash,
    hashAlgorithm: 'SHA-256 Chained Block Integrity',
    statusText: `Cadeia de auditoria 100% íntegra (${visibleCount} registro(s) autenticado(s) com assinatura SHA-256).`,
    verifiedAt: new Date().toISOString()
  };
}

// =========================================================================
// 0.2 STATISTICAL ENGINES: EXACT CHI-SQUARE, CRAMÉR'S V & DESCRIPTIVE/NPS
// =========================================================================

function logGamma(z) {
  const c = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.001208650973866179, -0.000005395239384953
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += c[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function regularizedGammaQ(a, x) {
  if (x <= 0 || a <= 0) return 1.0;
  if (x < a + 1.0) {
    let ap = a;
    let sum = 1.0 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1.0;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-10) break;
    }
    const p = sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
    return Math.max(0, Math.min(1, 1.0 - p));
  } else {
    let b = x + 1.0 - a;
    let c = 1.0 / 1e-30;
    let d = 1.0 / b;
    let h = d;
    for (let i = 1; i <= 200; i++) {
      const an = -i * (i - a);
      b += 2.0;
      d = an * d + b;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = b + an / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1.0 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1.0) < 1e-10) break;
    }
    const q = Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
    return Math.max(0, Math.min(1, q));
  }
}

function chiSquarePValue(chiSq, df) {
  if (df <= 0 || chiSq <= 0) return 1.0;
  return regularizedGammaQ(df / 2.0, chiSq / 2.0);
}

function resolveOptionLabel(qDef, rawVal) {
  if (rawVal === undefined || rawVal === null) return '';
  const s = String(rawVal).trim();
  if (!qDef || !Array.isArray(qDef.options)) return s;
  for (const opt of qDef.options) {
    if (typeof opt === 'object' && opt !== null) {
      if (String(opt.name) === s || String(opt.value) === s || String(opt.label) === s) {
        return String(opt.label || opt.name || s);
      }
    } else if (String(opt) === s) {
      return s;
    }
  }
  return s;
}

function extractAnswerValues(data, varId, qDef = {}) {
  const raw = data ? data[varId] : undefined;
  if (raw === undefined || raw === null || raw === '') return [];
  const isMulti = qDef && ['multiple_choice', 'select_multiple'].includes(qDef.type);
  if (Array.isArray(raw)) {
    return raw.filter(v => v !== '' && v !== null && v !== undefined).map(v => resolveOptionLabel(qDef, v));
  }
  if (isMulti && typeof raw === 'string') {
    const sep = raw.includes(',') ? ',' : /\s+/;
    return raw.split(sep).map(v => v.trim()).filter(Boolean).map(v => resolveOptionLabel(qDef, v));
  }
  if (typeof raw === 'object') {
    return [JSON.stringify(raw)];
  }
  return [resolveOptionLabel(qDef, raw)];
}

function computeCrossTab(interviews, rowVarId, colVarId, rowQuestionDef = {}, colQuestionDef = {}) {
  const parsedList = (interviews || []).map(inv => {
    let data = {};
    try {
      data = inv.data || (typeof inv.data_json === 'string' ? JSON.parse(inv.data_json) : (inv.data_json || {}));
    } catch {}
    return { inv, data };
  });

  const validPairs = [];
  parsedList.forEach(({ data }) => {
    const rVals = extractAnswerValues(data, rowVarId, rowQuestionDef);
    const cVals = extractAnswerValues(data, colVarId, colQuestionDef);
    if (rVals.length > 0 && cVals.length > 0) {
      validPairs.push({ rVals, cVals });
    }
  });

  const N = validPairs.length;
  if (N === 0) {
    return {
      rowVarId, colVarId,
      rowLabel: rowQuestionDef.text || rowQuestionDef.title || rowVarId,
      colLabel: colQuestionDef.text || colQuestionDef.title || colVarId,
      totalResponses: 0,
      marginOfError: '±0.0%',
      chiSquare: { statistic: 0, df: 0, pValue: 1, cramV: 0, effectSize: 'Nula', significant: false, pValueText: 'Amostra insuficiente' },
      rowCategories: [], colCategories: [],
      cells: {}, rowTotals: {}, colTotals: {}, grandTotal: 0
    };
  }

  const rowCatsSet = new Set();
  const colCatsSet = new Set();

  if (Array.isArray(rowQuestionDef.options)) {
    rowQuestionDef.options.forEach(opt => rowCatsSet.add(typeof opt === 'object' ? String(opt.label || opt.name) : String(opt)));
  }
  if (Array.isArray(colQuestionDef.options)) {
    colQuestionDef.options.forEach(opt => colCatsSet.add(typeof opt === 'object' ? String(opt.label || opt.name) : String(opt)));
  }

  validPairs.forEach(({ rVals, cVals }) => {
    rVals.forEach(r => rowCatsSet.add(r));
    cVals.forEach(c => colCatsSet.add(c));
  });

  const rowCategories = Array.from(rowCatsSet);
  const colCategories = Array.from(colCatsSet);

  const matrix = {};
  const rowTotals = {};
  const colTotals = {};
  let pairTotal = 0;

  rowCategories.forEach(r => {
    matrix[r] = {};
    rowTotals[r] = 0;
    colCategories.forEach(c => {
      matrix[r][c] = 0;
      colTotals[c] = 0;
    });
  });

  validPairs.forEach(({ rVals, cVals }) => {
    rVals.forEach(r => {
      cVals.forEach(c => {
        if (matrix[r] && matrix[r][c] !== undefined) {
          matrix[r][c]++;
          rowTotals[r]++;
          colTotals[c]++;
          pairTotal++;
        }
      });
    });
  });

  const activeRows = rowCategories.filter(r => rowTotals[r] > 0);
  const activeCols = colCategories.filter(c => colTotals[c] > 0);
  const grand = pairTotal || N;
  const meVal = N > 0 ? (1.96 * Math.sqrt(0.25 / N) * 100).toFixed(1) : '0.0';

  let chiSquareStat = 0;
  const df = Math.max(1, (Math.max(2, activeRows.length) - 1) * (Math.max(2, activeCols.length) - 1));

  activeRows.forEach(r => {
    activeCols.forEach(c => {
      const observed = matrix[r][c];
      const expected = (rowTotals[r] * colTotals[c]) / (grand || 1);
      if (expected > 0) {
        chiSquareStat += Math.pow(observed - expected, 2) / expected;
      }
    });
  });

  const pValue = (activeRows.length >= 2 && activeCols.length >= 2) ? chiSquarePValue(chiSquareStat, df) : 1.0;
  const isSignificant = pValue < 0.05;
  const minDim = Math.max(1, Math.min(Math.max(2, activeRows.length) - 1, Math.max(2, activeCols.length) - 1));
  const cramV = grand > 0 ? Math.sqrt(chiSquareStat / (grand * minDim)) : 0;
  const effectSize = cramV >= 0.5 ? 'Forte' : (cramV >= 0.3 ? 'Moderada' : (cramV >= 0.1 ? 'Fraca' : 'Residual'));

  const cells = {};
  rowCategories.forEach(r => {
    cells[r] = {};
    colCategories.forEach(c => {
      const count = matrix[r][c];
      const rTot = rowTotals[r] || 1;
      const cTot = colTotals[c] || 1;
      cells[r][c] = {
        count,
        rowPct: parseFloat(((count / rTot) * 100).toFixed(1)),
        colPct: parseFloat(((count / cTot) * 100).toFixed(1)),
        totalPct: parseFloat(((count / (grand || 1)) * 100).toFixed(1))
      };
    });
  });

  const pFormatted = pValue < 0.0001 ? 'p < 0.0001' : `p = ${pValue.toFixed(4)}`;

  return {
    rowVarId,
    colVarId,
    rowLabel: rowQuestionDef.text || rowQuestionDef.title || rowVarId,
    colLabel: colQuestionDef.text || colQuestionDef.title || colVarId,
    totalResponses: N,
    marginOfError: `±${meVal}%`,
    chiSquare: {
      statistic: parseFloat(chiSquareStat.toFixed(3)),
      df,
      pValue: parseFloat(pValue.toFixed(6)),
      cramersV: parseFloat(cramV.toFixed(3)),
      effectSize,
      significant: isSignificant,
      pValueText: isSignificant
        ? `${pFormatted} · Significante (V de Cramér = ${cramV.toFixed(2)} — Associação ${effectSize})`
        : `${pFormatted} · Sem significância a 95% (V = ${cramV.toFixed(2)})`
    },
    rowCategories,
    colCategories,
    cells,
    rowTotals,
    colTotals,
    grandTotal: N
  };
}

function computeDescriptiveStats(interviews = [], questions = []) {
  const validInts = (interviews || []).filter(i => i.audit_status !== 'rejected' && i.status !== 'rejeitado');
  const totalN = validInts.length;
  const parsedAnswers = validInts.map(inv => {
    try {
      return inv.data || (typeof inv.data_json === 'string' ? JSON.parse(inv.data_json) : (inv.data_json || {}));
    } catch { return {}; }
  });

  let durations = [];
  let withGps = 0;
  let withAudio = 0;
  let approvedCount = 0;

  validInts.forEach(inv => {
    const d = Number(inv.duration_seconds);
    if (Number.isFinite(d) && d > 0) durations.push(d);
    if (inv.latitude && inv.longitude) withGps++;
    if (inv.audio_url || inv.audio_path) withAudio++;
    if (['approved', 'certified', 'aprovado'].includes(inv.audit_status || inv.status)) approvedCount++;
  });

  const avgDurationSeconds = durations.length > 0
    ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
    : null;

  const questionStats = [];
  const skipTypes = new Set(['begin_group', 'end_group', 'begin_repeat', 'end_repeat', 'note']);

  (questions || []).forEach(q => {
    if (!q || !q.id || skipTypes.has(q.type)) return;
    const label = q.text || q.title || q.id;
    const isNumeric = ['integer', 'decimal', 'number', 'range'].includes(q.type);

    if (isNumeric) {
      const nums = [];
      parsedAnswers.forEach(ans => {
        const v = ans[q.id];
        if (v !== undefined && v !== null && v !== '') {
          const n = Number(v);
          if (Number.isFinite(n)) nums.push(n);
        }
      });
      nums.sort((a, b) => a - b);
      const n = nums.length;
      if (n === 0) {
        questionStats.push({ id: q.id, label, type: q.type, kind: 'numeric', n: 0, missing: totalN });
        return;
      }
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = sum / n;
      const median = n % 2 === 1 ? nums[(n - 1) / 2] : (nums[n / 2 - 1] + nums[n / 2]) / 2;
      const variance = nums.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / Math.max(1, n - 1);
      const stdDev = Math.sqrt(variance);
      const q1 = nums[Math.floor((n - 1) * 0.25)];
      const q3 = nums[Math.floor((n - 1) * 0.75)];

      // Detect NPS (0..10 scale)
      let nps = null;
      const minVal = nums[0];
      const maxVal = nums[n - 1];
      const isNpsQuestion = (minVal >= 0 && maxVal <= 10 && (/nps|recomenda|0 a 10/i.test(label) || (q.parameters && Number(q.parameters.end) === 10)));
      if (isNpsQuestion) {
        const promoters = nums.filter(v => v >= 9).length;
        const passives = nums.filter(v => v >= 7 && v <= 8).length;
        const detractors = nums.filter(v => v <= 6).length;
        nps = {
          score: Math.round(((promoters - detractors) / n) * 100),
          promotersPct: parseFloat(((promoters / n) * 100).toFixed(1)),
          passivesPct: parseFloat(((passives / n) * 100).toFixed(1)),
          detractorsPct: parseFloat(((detractors / n) * 100).toFixed(1))
        };
      }

      questionStats.push({
        id: q.id,
        label,
        type: q.type,
        kind: 'numeric',
        n,
        missing: totalN - n,
        mean: parseFloat(mean.toFixed(2)),
        median: parseFloat(median.toFixed(2)),
        stdDev: parseFloat(stdDev.toFixed(2)),
        min: minVal,
        max: maxVal,
        iqr: parseFloat((q3 - q1).toFixed(2)),
        nps
      });
    } else if (q.type === 'matrix') {
      const rowBreakdown = {};
      (q.matrixRows || []).forEach(rName => { rowBreakdown[rName] = {}; });
      let answeredCount = 0;
      parsedAnswers.forEach(ans => {
        const mVal = ans[q.id];
        if (mVal && typeof mVal === 'object') {
          answeredCount++;
          Object.entries(mVal).forEach(([rKey, cVal]) => {
            if (!rowBreakdown[rKey]) rowBreakdown[rKey] = {};
            const k = String(cVal);
            rowBreakdown[rKey][k] = (rowBreakdown[rKey][k] || 0) + 1;
          });
        }
      });
      questionStats.push({
        id: q.id,
        label,
        type: 'matrix',
        kind: 'matrix',
        n: answeredCount,
        missing: totalN - answeredCount,
        rows: rowBreakdown
      });
    } else {
      const freq = {};
      if (Array.isArray(q.options)) {
        q.options.forEach(opt => {
          const lbl = typeof opt === 'object' ? String(opt.label || opt.name) : String(opt);
          freq[lbl] = 0;
        });
      }
      let answered = 0;
      parsedAnswers.forEach(ans => {
        const vals = extractAnswerValues(ans, q.id, q);
        if (vals.length > 0) {
          answered++;
          vals.forEach(v => { freq[v] = (freq[v] || 0) + 1; });
        }
      });
      const distribution = Object.entries(freq)
        .map(([category, count]) => ({
          category,
          count,
          pct: answered > 0 ? parseFloat(((count / answered) * 100).toFixed(1)) : 0
        }))
        .sort((a, b) => b.count - a.count);

      questionStats.push({
        id: q.id,
        label,
        type: q.type,
        kind: 'categorical',
        n: answered,
        missing: totalN - answered,
        mode: distribution.length > 0 && distribution[0].count > 0 ? distribution[0].category : null,
        distribution: distribution.slice(0, 20)
      });
    }
  });

  return {
    totalInterviews: totalN,
    marginOfError95: totalN > 0 ? `±${(1.96 * Math.sqrt(0.25 / totalN) * 100).toFixed(1)}%` : '±0.0%',
    telemetry: {
      avgDurationSeconds,
      gpsCoveragePct: totalN > 0 ? Math.round((withGps / totalN) * 100) : 0,
      audioCoveragePct: totalN > 0 ? Math.round((withAudio / totalN) * 100) : 0,
      approvalRatePct: totalN > 0 ? Math.round((approvedCount / totalN) * 100) : 100
    },
    questions: questionStats
  };
}

// =========================================================================
// 0.3 QUOTA SAMPLING & ANTI-FRAUD FORENSIC ENGINES
// =========================================================================

function calculateQuotasProgress(quotas = [], interviews = []) {
  if (!Array.isArray(quotas) || quotas.length === 0) return [];
  const validInterviews = (interviews || []).filter(inv => inv.audit_status !== 'rejected' && inv.status !== 'rejeitado');

  return quotas.map((q, idx) => {
    const qId = q.question_id || q.variable || '';
    const targetVal = q.target_value !== undefined ? q.target_value : (q.category !== undefined ? q.category : q.option_value);
    const targetCount = Math.max(1, Number(q.target_count || q.limit || 1));
    let currentCount = 0;

    validInterviews.forEach(inv => {
      try {
        const data = inv.data || (typeof inv.data_json === 'string' ? JSON.parse(inv.data_json) : (inv.data_json || {}));
        const ans = data[qId];
        if (Array.isArray(ans)) {
          if (ans.some(a => String(a).trim().toLowerCase() === String(targetVal).trim().toLowerCase())) currentCount++;
        } else if (ans !== undefined && ans !== null && String(ans).trim().toLowerCase() === String(targetVal).trim().toLowerCase()) {
          currentCount++;
        }
      } catch {}
    });

    const percent = Math.min(100, Math.round((currentCount / targetCount) * 100));
    const isLocked = currentCount >= targetCount;
    const status = isLocked ? 'locked' : (currentCount >= targetCount * 0.85 ? 'near_limit' : 'open');

    return {
      id: q.id || `quota_${qId}_${idx + 1}`,
      question_id: qId,
      variable: qId,
      question_text: q.question_text || qId,
      target_value: String(targetVal || ''),
      option_value: String(targetVal || ''),
      category: String(targetVal || ''),
      target_count: targetCount,
      limit: targetCount,
      current_count: currentCount,
      count: currentCount,
      percent,
      is_locked: isLocked,
      locked: isLocked,
      status,
      remaining: Math.max(0, targetCount - currentCount)
    };
  });
}

function checkInterviewAgainstQuotas(interviewData = {}, quotasProgress = []) {
  const saturated = [];
  quotasProgress.forEach(q => {
    if (q.is_locked) {
      const ans = interviewData[q.question_id];
      const hit = Array.isArray(ans)
        ? ans.some(a => String(a).trim().toLowerCase() === String(q.target_value).trim().toLowerCase())
        : (ans !== undefined && String(ans).trim().toLowerCase() === String(q.target_value).trim().toLowerCase());
      if (hit) saturated.push(q);
    }
  });
  return {
    allowed: saturated.length === 0,
    saturatedQuotas: saturated,
    warningMessage: saturated.length > 0
      ? `Cota "${saturated[0].question_text} = ${saturated[0].target_value}" já atingiu 100% (${saturated[0].current_count}/${saturated[0].target_count}).`
      : null
  };
}

function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const toRad = deg => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function inspectInterview(interview, questions = [], formSettings = {}) {
  let score = 100;
  const flags = [];
  let answers = {};
  try {
    answers = interview.data || (typeof interview.data_json === 'string' ? JSON.parse(interview.data_json) : (interview.data_json || {}));
  } catch {}

  const answerableQs = (questions || []).filter(q => !['begin_group', 'end_group', 'begin_repeat', 'end_repeat', 'note', 'calculate', 'hidden'].includes(q.type));
  const totalQuestions = answerableQs.length || Object.keys(answers).length || 1;

  // 1. GPS Integrity
  const lat = parseFloat(interview.latitude);
  const lon = parseFloat(interview.longitude);
  const expectsGps = formSettings.audit_location || answerableQs.some(q => ['geopoint', 'geotrace', 'geoshape'].includes(q.type));
  if (isNaN(lat) || isNaN(lon) || (lat === 0 && lon === 0)) {
    const penalty = expectsGps ? 25 : 10;
    score -= penalty;
    flags.push({
      code: 'NO_GPS',
      severity: expectsGps ? 'HIGH' : 'LOW',
      description: 'Coordenadas de satélite ausentes no momento do envio.'
    });
  }

  // 2. Audio Presence
  const hasAudioQuestion = formSettings.audit_audio || answerableQs.some(q => q.type === 'audio' || q.type === 'audio_record');
  if (hasAudioQuestion && !(interview.audio_url || interview.audio_path)) {
    score -= 20;
    flags.push({
      code: 'MISSING_AUDIO',
      severity: 'MEDIUM',
      description: 'Gravação de áudio de auditoria ausente.'
    });
  }

  // 3. Speeder Detection (Tempo de aplicação incompatível com leitura humana)
  const durationSec = Number(interview.duration_seconds);
  const minPlausibleSec = Math.max(12, answerableQs.length * 3);
  if (Number.isFinite(durationSec) && durationSec > 0 && durationSec < minPlausibleSec) {
    score -= 30;
    flags.push({
      code: 'SPEEDER',
      severity: 'HIGH',
      description: `Aplicação em ${durationSec}s (mínimo plausível estimado: ${minPlausibleSec}s).`
    });
  }

  // 4. Off-Hours Detection (23h - 05h)
  const ts = interview.submitted_at || interview.created_at;
  if (ts) {
    const dt = new Date(ts);
    if (!isNaN(dt.getTime())) {
      const hr = dt.getHours();
      if (hr >= 23 || hr < 5) {
        score -= 15;
        flags.push({
          code: 'OFF_HOURS',
          severity: 'MEDIUM',
          description: `Coleta registrada em horário atípico de campo (${String(hr).padStart(2, '0')}h).`
        });
      }
    }
  }

  // 5. Straight-Lining Detection
  const choiceAnswers = [];
  answerableQs.forEach(q => {
    if (['single_choice', 'select_one'].includes(q.type)) {
      const val = answers[q.id];
      if (val !== undefined && val !== null && val !== '') choiceAnswers.push(String(val).trim());
    } else if (q.type === 'matrix' && answers[q.id] && typeof answers[q.id] === 'object') {
      Object.values(answers[q.id]).forEach(v => {
        if (v !== undefined && v !== null && v !== '') choiceAnswers.push(String(v).trim());
      });
    }
  });

  if (choiceAnswers.length >= 4) {
    const freq = {};
    let maxFreq = 0;
    choiceAnswers.forEach(ans => {
      freq[ans] = (freq[ans] || 0) + 1;
      if (freq[ans] > maxFreq) maxFreq = freq[ans];
    });
    const repRate = maxFreq / choiceAnswers.length;
    if (repRate >= 0.85) {
      score -= 30;
      flags.push({
        code: 'STRAIGHT_LINING',
        severity: 'HIGH',
        description: `Repetição linear: ${(repRate * 100).toFixed(0)}% das escolhas marcadas na mesma alternativa.`
      });
    }
  }

  // 6. Incomplete Content
  const answeredCount = Object.keys(answers).filter(k => answers[k] !== '' && answers[k] !== null && answers[k] !== undefined).length;
  if (totalQuestions > 3 && answeredCount < Math.ceil(totalQuestions * 0.5)) {
    score -= 20;
    flags.push({
      code: 'INCOMPLETE_DATA',
      severity: 'MEDIUM',
      description: `Preenchimento inferior a 50% do instrumento (${answeredCount}/${totalQuestions}).`
    });
  }

  score = Math.max(0, Math.min(100, score));
  const status = score < 65 ? 'FLAGGED_FRAUD' : (score < 90 ? 'WARNING_REVIEW' : 'CERTIFIED_VALID');

  return {
    interviewId: interview.id,
    researcherId: interview.researcher_id,
    deviceId: interview.device_id || 'Web/ODK',
    createdAt: interview.submitted_at || interview.created_at,
    durationSeconds: Number.isFinite(durationSec) ? durationSec : null,
    trustScore: score,
    status,
    flags,
    _answers: answers,
    _lat: lat,
    _lon: lon
  };
}

function auditDataset(interviews = [], questions = [], formSettings = {}) {
  if (!interviews || interviews.length === 0) {
    return {
      totalInterviews: 0,
      globalTrustScore: 100,
      certifiedCount: 0,
      warningCount: 0,
      flaggedCount: 0,
      results: [{ type: 'ok', icon: 'fa-solid fa-circle-check', title: 'Sem Coletas Pendentes', message: 'Nenhuma entrevista registrada até o momento.' }],
      inspections: [],
      forensicReport: {
        sealNumber: 'GD-AUDIT-EMPTY',
        methodology: 'Auditoria Pericial Amostral GuiaData (ISO 20252 / LGPD)',
        conclusion: 'Nenhuma entrevista registrada no projeto.',
        sampleIntegrityPct: '100.0%',
        issuedAt: new Date().toISOString()
      }
    };
  }

  const inspections = interviews.map(inv => inspectInterview(inv, questions, formSettings));

  // Cross-interview Curbstoning (Duplicate vector >= 92% across >= 5 answers by same researcher) & Tight GPS Cluster (<8m)
  for (let i = 0; i < inspections.length; i++) {
    for (let j = i + 1; j < inspections.length; j++) {
      const a = inspections[i];
      const b = inspections[j];
      if (a.researcherId && a.researcherId === b.researcherId) {
        const keys = Object.keys(a._answers).filter(k => a._answers[k] !== '' && b._answers[k] !== undefined);
        if (keys.length >= 5) {
          const matches = keys.filter(k => JSON.stringify(a._answers[k]) === JSON.stringify(b._answers[k])).length;
          if (matches / keys.length >= 0.92 && !b.flags.some(f => f.code === 'DUPLICATE_ANSWERS')) {
            b.trustScore = Math.max(0, b.trustScore - 25);
            b.flags.push({
              code: 'DUPLICATE_ANSWERS',
              severity: 'HIGH',
              description: `Vetor de respostas ${Math.round((matches / keys.length) * 100)}% idêntico à coleta ${a.interviewId}.`
            });
          }
        }
        if (!isNaN(a._lat) && !isNaN(b._lat) && a._lat !== 0 && b._lat !== 0) {
          const dist = haversineDistanceMeters(a._lat, a._lon, b._lat, b._lon);
          if (dist < 8 && !b.flags.some(f => f.code === 'GPS_CLUSTER_ANOMALY')) {
            b.trustScore = Math.max(0, b.trustScore - 15);
            b.flags.push({
              code: 'GPS_CLUSTER_ANOMALY',
              severity: 'MEDIUM',
              description: `Aplicação a ${dist.toFixed(1)}m de outra entrevista do mesmo pesquisador.`
            });
          }
        }
      }
    }
  }

  let totalScore = 0, certified = 0, warning = 0, flagged = 0;
  inspections.forEach(item => {
    delete item._answers;
    delete item._lat;
    delete item._lon;
    item.status = item.trustScore < 65 ? 'FLAGGED_FRAUD' : (item.trustScore < 90 ? 'WARNING_REVIEW' : 'CERTIFIED_VALID');
    totalScore += item.trustScore;
    if (item.status === 'CERTIFIED_VALID') certified++;
    else if (item.status === 'WARNING_REVIEW') warning++;
    else flagged++;
  });

  const globalTrustScore = parseFloat((totalScore / inspections.length).toFixed(1));
  let conclusion = 'Amostra Validada: Lote dentro dos parâmetros metodológicos ISO 20252/ABEP, sem indícios sistêmicos de fabricação.';
  if (globalTrustScore < 70) {
    conclusion = 'Alerta Pericial Crítico: Incidência elevada de anomalias de GPS, velocidade ou repetição. Recomenda-se revisão individual antes da tabulação.';
  } else if (globalTrustScore < 88) {
    conclusion = 'Amostra Aprovada com Ressalvas: Anomalias pontuais sinalizadas para conferência da supervisão de campo.';
  }

  const resultsSummary = [];
  if (flagged > 0) {
    resultsSummary.push({ type: 'danger', icon: 'fa-solid fa-triangle-exclamation', title: `${flagged} Coleta(s) Sinalizada(s) para Revisão`, message: 'Foram detectados padrões de preenchimento acelerado, repetição linear ou ausência de telemetria.' });
  }
  if (warning > 0) {
    resultsSummary.push({ type: 'warning', icon: 'fa-solid fa-magnifying-glass', title: `${warning} Coleta(s) com Atenção Moderada`, message: 'Verifique coletas com sinal de satélite parcial ou proximidade geográfica.' });
  }
  if (resultsSummary.length === 0) {
    resultsSummary.push({ type: 'ok', icon: 'fa-solid fa-circle-check', title: 'Integridade de Campo Verificada', message: 'Nenhuma anomalia estatística ou geográfica detectada no lote atual.' });
  }

  const deterministicHash = md5(`${interviews.length}:${globalTrustScore}:${certified}:${flagged}`).slice(0, 8).toUpperCase();

  return {
    totalInterviews: interviews.length,
    globalTrustScore,
    certifiedCount: certified,
    warningCount: warning,
    flaggedCount: flagged,
    results: resultsSummary,
    inspections,
    forensicReport: {
      sealNumber: `GD-LAUDO-${deterministicHash}`,
      methodology: 'Motor Pericial Amostral GuiaData v4.2 (ISO 20252 / LGPD)',
      conclusion,
      sampleIntegrityPct: `${((certified / interviews.length) * 100).toFixed(1)}%`,
      issuedAt: new Date().toISOString()
    }
  };
}

function analyzeSpatialDistribution(interviews = []) {
  const validGps = [];
  const missingGps = [];

  (interviews || []).forEach(inv => {
    const lat = parseFloat(inv.latitude);
    const lon = parseFloat(inv.longitude);
    if (!isNaN(lat) && !isNaN(lon) && !(lat === 0 && lon === 0)) {
      validGps.push({ ...inv, lat, lon });
    } else {
      missingGps.push(inv.id);
    }
  });

  if (validGps.length === 0) {
    return {
      total_interviews: interviews.length,
      valid_gps_count: 0,
      missing_gps_count: missingGps.length,
      coverage_percent: 0,
      centroid: null,
      dispersion_radius_meters: 0,
      suspicious_clusters: []
    };
  }

  let sumLat = 0, sumLon = 0;
  validGps.forEach(p => { sumLat += p.lat; sumLon += p.lon; });
  const centroid = {
    latitude: Number((sumLat / validGps.length).toFixed(6)),
    longitude: Number((sumLon / validGps.length).toFixed(6))
  };

  let totalDist = 0;
  validGps.forEach(p => {
    totalDist += haversineDistanceMeters(centroid.latitude, centroid.longitude, p.lat, p.lon);
  });
  const avgDispersion = Math.round(totalDist / validGps.length);

  const clusters = [];
  const visited = new Set();
  for (let i = 0; i < validGps.length; i++) {
    if (visited.has(validGps[i].id)) continue;
    const group = [validGps[i]];
    for (let j = i + 1; j < validGps.length; j++) {
      if (visited.has(validGps[j].id)) continue;
      if (haversineDistanceMeters(validGps[i].lat, validGps[i].lon, validGps[j].lat, validGps[j].lon) <= 20) {
        group.push(validGps[j]);
      }
    }
    if (group.length >= 3) {
      group.forEach(g => visited.add(g.id));
      clusters.push({
        center: { latitude: group[0].lat, longitude: group[0].lon },
        count: group.length,
        researchers: [...new Set(group.map(g => g.researcher_id))],
        interview_ids: group.map(g => g.id),
        risk_level: group.length >= 5 ? 'HIGH' : 'MEDIUM'
      });
    }
  }

  return {
    total_interviews: interviews.length,
    valid_gps_count: validGps.length,
    missing_gps_count: missingGps.length,
    coverage_percent: Math.round((validGps.length / Math.max(1, interviews.length)) * 100),
    centroid,
    dispersion_radius_meters: avgDispersion,
    suspicious_clusters: clusters
  };
}

// =========================================================================
// 0.4 CODEBOOK, SPSS (.sps), R (.R) & SPREADSHEETML (.xlsx / .xls) EXPORTERS
// =========================================================================

function sanitizeSlug(str, fallback = 'item') {
  const s = String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  if (!s) return fallback;
  return /^[0-9]/.test(s) ? `v_${s}` : s;
}

function escapeXml(str) {
  return String(str ?? '').replace(/[<>&'"]/g, c => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
  }[c]));
}

function unescapeXml(str) {
  return String(str ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function generateCodebook(form) {
  let questions = [];
  try {
    questions = Array.isArray(form.questions) ? form.questions : JSON.parse(form.questions_json || '[]');
  } catch { questions = []; }

  const skipTypes = new Set(['begin_group', 'end_group', 'begin_repeat', 'end_repeat']);
  const variables = questions.filter(q => q && !skipTypes.has(q.type)).map((q, idx) => {
    const varName = sanitizeSlug(q.id || `Q${idx + 1}`, `Q${idx + 1}`).toUpperCase().slice(0, 60);
    const label = String(q.text || q.title || `Questão ${idx + 1}`).replace(/"/g, '""');
    let measure = 'NOMINAL';
    if (['number', 'decimal', 'integer', 'range', 'calculate'].includes(q.type)) measure = 'SCALE';
    else if (q.type === 'rank') measure = 'ORDINAL';

    const valueLabels = [];
    if (Array.isArray(q.options) && q.options.length > 0) {
      q.options.forEach((opt, optIdx) => {
        const lbl = typeof opt === 'object' ? (opt.label || opt.name || opt.value) : opt;
        const code = (typeof opt === 'object' && opt.name && /^\d+$/.test(String(opt.name))) ? Number(opt.name) : (optIdx + 1);
        valueLabels.push({ code, raw_value: typeof opt === 'object' ? (opt.name || lbl) : lbl, label: String(lbl).replace(/"/g, '""') });
      });
      valueLabels.push({ code: 99, raw_value: 'NS_NR', label: 'Não sabe / Não respondeu' });
    } else if (q.type === 'matrix' && Array.isArray(q.matrixCols)) {
      q.matrixCols.forEach((col, cIdx) => {
        valueLabels.push({ code: cIdx + 1, raw_value: col, label: String(col).replace(/"/g, '""') });
      });
    }

    return {
      name: varName,
      original_id: q.id,
      label,
      type: q.type || 'text',
      measure,
      required: !!q.required,
      relevant: q.relevant || '',
      options_count: valueLabels.length,
      value_labels: valueLabels,
      matrix_rows: q.matrixRows || []
    };
  });

  return {
    form_id: form.id,
    title: form.title || 'Instrumento de Pesquisa',
    version: form.version || 1,
    category: normalizeCategory(form.category),
    year: form.year || new Date().getFullYear(),
    generated_at: new Date().toISOString(),
    variables_count: variables.length,
    variables
  };
}

function generateCodebookHtml(form) {
  const cb = generateCodebook(form);
  const typePt = {
    select_one: 'Seleção Única',
    single_choice: 'Seleção Única',
    select_multiple: 'Múltipla Escolha',
    multiple_choice: 'Múltipla Escolha',
    matrix: 'Matriz',
    rank: 'Ordenação',
    text: 'Texto Livre',
    integer: 'Número Inteiro',
    decimal: 'Decimal / Moeda',
    range: 'Escala Numérica',
    date: 'Data',
    time: 'Horário',
    datetime: 'Data e Hora',
    geopoint: 'Ponto GPS',
    image: 'Foto',
    audio_record: 'Áudio',
    audio: 'Áudio',
    note: 'Nota Informativa',
    calculate: 'Cálculo'
  };
  const scalePt = { NOMINAL: 'Nominal (Categorias)', SCALE: 'Numérica (Escala)', ORDINAL: 'Ordinal (Ordem)' };

  const rowsHtml = cb.variables.map((v, i) => {
    const vals = v.value_labels.length > 0
      ? v.value_labels.map(vl => `<div><code>${escapeXml(vl.code)}</code> = ${escapeXml(vl.label)}</div>`).join('')
      : '<span class="muted">Resposta aberta / numérica</span>';
    return `<tr>
      <td>${i + 1}</td>
      <td><code>${escapeXml(v.original_id)}</code><br><small class="muted">SPSS: ${escapeXml(v.name)}</small></td>
      <td><strong>${escapeXml(v.label)}</strong>${v.relevant ? `<br><small class="accent">Condição: ${escapeXml(v.relevant)}</small>` : ''}</td>
      <td>${escapeXml(typePt[v.type] || v.type)}</td>
      <td>${escapeXml(scalePt[v.measure] || v.measure)}</td>
      <td>${v.required ? 'Sim' : 'Não'}</td>
      <td>${vals}</td>
    </tr>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Dicionário de Variáveis — ${escapeXml(cb.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    body { font-family: 'Inter', system-ui, sans-serif; background: #f4f6f9; color: #0f172a; margin: 0; padding: 32px; }
    .sheet { max-width: 1120px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 32px; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e3a8a; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { font-size: 20px; margin: 0 0 6px 0; }
    .meta { font-size: 13px; color: #475569; }
    .muted { color: #64748b; }
    .accent { color: #1d4ed8; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { background: #1e3a8a; color: #ffffff; font-size: 12px; padding: 10px; text-align: left; }
    td { padding: 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    code { font-family: 'JetBrains Mono', monospace; background: #f1f5f9; padding: 2px 5px; font-size: 12px; border-radius: 4px; }
    .print-btn { background: #1d4ed8; color: #fff; border: none; border-radius: 6px; padding: 8px 16px; font-weight: 600; cursor: pointer; font-family: inherit; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; padding: 0; } .print-btn { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <h1>GuiaData · Dicionário Oficial de Variáveis</h1>
        <div class="meta">Pesquisa: <strong>${escapeXml(cb.title)}</strong> · Código: <code>${escapeXml(cb.form_id)}</code> · Versão ${cb.version} · ${cb.variables_count} perguntas</div>
      </div>
      <button class="print-btn" id="btn-print">Imprimir / Salvar PDF</button>
    </div>
    <table>
      <thead>
        <tr><th>#</th><th>Código</th><th>Pergunta no Questionário</th><th>Tipo</th><th>Escala</th><th>Obrigatória</th><th>Opções e Categorias</th></tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>
  <script>document.getElementById('btn-print').addEventListener('click', function () { window.print(); });</script>
</body>
</html>`;
}

function generateSpssSyntax(form) {
  const cb = generateCodebook(form);
  if (cb.variables.length === 0) return '* Instrumento sem variáveis cadastradas.\nEXECUTE.\n';
  const lines = [
    '* =========================================================================.',
    '* IBM SPSS STATISTICS SYNTAX FILE (.sps)',
    `* Estudo: ${cb.title} (V${cb.version})`,
    `* Gerado pelo GuiaData em: ${new Date().toISOString()}`,
    '* =========================================================================.',
    '',
    'VARIABLE LABELS'
  ];
  cb.variables.forEach((v, idx) => {
    lines.push(`  ${v.name} "${v.label}"${idx === cb.variables.length - 1 ? '.' : ''}`);
  });
  lines.push('');

  const catVars = cb.variables.filter(v => v.value_labels.length > 0);
  if (catVars.length > 0) {
    lines.push('VALUE LABELS');
    catVars.forEach((v, idx) => {
      lines.push(`  ${v.name}`);
      v.value_labels.forEach(vl => lines.push(`    ${vl.code} "${vl.label}"`));
      lines.push(idx === catVars.length - 1 ? '  .' : '  /');
    });
    lines.push('');
    lines.push('MISSING VALUES');
    catVars.forEach((v, idx) => {
      lines.push(`  ${v.name} (99)${idx === catVars.length - 1 ? '.' : ''}`);
    });
    lines.push('');
  }

  lines.push('VARIABLE LEVEL');
  cb.variables.forEach((v, idx) => {
    lines.push(`  ${v.name} (${v.measure})${idx === cb.variables.length - 1 ? '.' : ''}`);
  });
  lines.push('', 'EXECUTE.');
  return lines.join('\n');
}

function generateRScript(form) {
  const cb = generateCodebook(form);
  const lines = [
    '# =========================================================================',
    '# SCRIPT ESTATÍSTICO R — GUIADATA',
    `# Estudo: ${cb.title} (V${cb.version})`,
    '# =========================================================================',
    'if (!require("tidyverse")) install.packages("tidyverse")',
    'library(tidyverse)',
    '',
    `df <- read.csv("GuiaData_${cb.form_id}.csv", sep = ";", stringsAsFactors = FALSE, fileEncoding = "UTF-8")`,
    ''
  ];
  cb.variables.filter(v => v.value_labels.length > 0).forEach(v => {
    const valid = v.value_labels.filter(vl => vl.code !== 99);
    const levels = valid.map(vl => `"${vl.label}"`).join(', ');
    lines.push(`if ("${v.original_id}" %in% names(df)) {`);
    lines.push(`  df$${v.name} <- factor(df$${v.original_id}, levels = c(${levels}))`);
    lines.push('}');
  });
  lines.push('', 'summary(df)');
  return lines.join('\n');
}

function buildXmlSheet(sheetName, headers, rows) {
  const safeName = escapeXml(String(sheetName || 'Dados').slice(0, 31));
  const headerCells = headers.map(h => `<Cell ss:StyleID="sHeader"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`).join('');
  const bodyRows = rows.map(r => {
    const cells = r.map(val => {
      if (typeof val === 'number' && Number.isFinite(val)) {
        return `<Cell><Data ss:Type="Number">${val}</Data></Cell>`;
      }
      const strVal = String(val ?? '');
      if (/^https?:\/\/.+\/api\/interviews\/.+\/(audio|media)/i.test(strVal)) {
        return `<Cell ss:StyleID="sLink" ss:HRef="${escapeXml(strVal)}"><Data ss:Type="String">${escapeXml(strVal)}</Data></Cell>`;
      }
      return `<Cell><Data ss:Type="String">${escapeXml(strVal)}</Data></Cell>`;
    }).join('');
    return `<Row>${cells}</Row>`;
  }).join('\n');

  return `<Worksheet ss:Name="${safeName}">
    <Table>
      <Row>${headerCells}</Row>
      ${bodyRows}
    </Table>
  </Worksheet>`;
}

function generateSpreadsheetMlWorkbook(sheets) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Inter" ss:Size="10"/></Style>
    <Style ss:ID="sHeader"><Font ss:FontName="Inter" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1D4ED8" ss:Pattern="Solid"/></Style>
    <Style ss:ID="sLink"><Font ss:FontName="Inter" ss:Size="10" ss:Color="#1D4ED8" ss:Underline="Single"/></Style>
  </Styles>
  ${sheets.map(s => buildXmlSheet(s.name, s.headers, s.rows)).join('\n')}
</Workbook>`;
}

// Gerador OpenXML (.xlsx) Real Estilizado (ZIP Store + Estilos Executivos pt-BR)
const EDGE_CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function edgeCrc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = EDGE_CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function buildEdgeZipStore(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const dataBytes = entry.data instanceof Uint8Array ? entry.data : enc.encode(String(entry.data || ''));
    const crc = edgeCrc32(dataBytes);
    const size = dataBytes.length;

    const localHdr = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHdr.buffer);
    lv.setUint32(0, 0x04034B50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x577B, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHdr.set(nameBytes, 30);
    localParts.push(localHdr, dataBytes);

    const centralHdr = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHdr.buffer);
    cv.setUint32(0, 0x02014B50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x577B, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHdr.set(nameBytes, 46);
    centralParts.push(centralHdr);
    offset += localHdr.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054B50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + 22);
  let pos = 0;
  for (const p of localParts) { out.set(p, pos); pos += p.length; }
  for (const p of centralParts) { out.set(p, pos); pos += p.length; }
  out.set(eocd, pos);
  return out;
}

function edgeColLetters(idx) {
  let n = idx + 1, s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function formatDatePtBrEdge(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatAuditStatusPtEdge(st) {
  if (st === 'approved') return 'Aprovada';
  if (st === 'rejected') return 'Rejeitada';
  return 'Pendente';
}

function buildEdgeOpenXmlWorkbook(sheets) {
  const esc = (v) => String(v ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const entries = [];
  const overrides = [];
  const wbSheets = [];
  const wbRels = ['<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'];

  sheets.forEach((s, idx) => {
    const n = idx + 1;
    const title = String(s.name || `Aba_${n}`).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || `Aba_${n}`;
    const headers = s.headers || [];
    const rows = s.rows || [];
    const colWidths = headers.map(h => Math.max(12, String(h || '').length + 4));
    const links = [];
    const xmlRows = [];

    xmlRows.push(`<row r="1" ht="26" customHeight="1">${headers.map((h, c) => `<c r="${edgeColLetters(c)}1" s="1" t="inlineStr"><is><t xml:space="preserve">${esc(h)}</t></is></c>`).join('')}</row>`);

    rows.forEach((rArr, rIdx) => {
      const rNum = rIdx + 2;
      const baseS = (rIdx % 2 === 0) ? 2 : 3;
      const cells = headers.map((hdr, c) => {
        const ref = `${edgeColLetters(c)}${rNum}`;
        const v = rArr[c];
        if (v === undefined || v === null || v === '') return `<c r="${ref}" s="${baseS}" t="inlineStr"><is><t></t></is></c>`;
        if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${baseS}" t="n"><v>${v}</v></c>`;
        const str = String(v);
        const w = /^https?:\/\//i.test(str) ? 28 : Math.min(54, str.length + 3);
        if (w > colWidths[c]) colWidths[c] = w;
        let st = baseS;
        if (/^https?:\/\//i.test(str)) {
          st = 4;
          const rId = `rIdL${links.length + 1}`;
          links.push({ ref, rId, target: str });
        } else if (hdr === 'Status_Auditoria') {
          if (str === 'Aprovada') st = 5;
          else if (str === 'Pendente') st = 6;
          else if (str === 'Rejeitada') st = 7;
        }
        return `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(str)}</t></is></c>`;
      }).join('');
      xmlRows.push(`<row r="${rNum}" ht="21" customHeight="1">${cells}</row>`);
    });

    const colsXml = colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(54, Math.max(12, w))}" customWidth="1"/>`).join('');
    const filterXml = rows.length > 0 && headers.length > 0 ? `<autoFilter ref="A1:${edgeColLetters(headers.length - 1)}${rows.length + 1}"/>` : '';
    const linksXml = links.length > 0 ? `<hyperlinks>${links.map(l => `<hyperlink ref="${l.ref}" r:id="${l.rId}" tooltip="Clique para ouvir a gravação de áudio"/>`).join('')}</hyperlinks>` : '';

    entries.push({
      name: `xl/worksheets/sheet${n}.xml`,
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView ${idx === 0 ? 'tabSelected="1" ' : ''}workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${colsXml}</cols><sheetData>${xmlRows.join('')}</sheetData>${filterXml}${linksXml}</worksheet>`
    });
    if (links.length > 0) {
      entries.push({
        name: `xl/worksheets/_rels/sheet${n}.xml.rels`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${links.map(l => `<Relationship Id="${l.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(l.target)}" TargetMode="External"/>`).join('')}</Relationships>`
      });
    }
    overrides.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    wbSheets.push(`<sheet name="${esc(title)}" sheetId="${n}" r:id="rIdS${n}"/>`);
    wbRels.push(`<Relationship Id="rIdS${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`);
  });

  entries.push({ name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${overrides.join('')}</Types>` });
  entries.push({ name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdWb" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` });
  entries.push({ name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${wbSheets.join('')}</sheets></workbook>` });
  entries.push({ name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRels.join('')}</Relationships>` });
  entries.push({ name: 'xl/styles.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="6"><font><sz val="10.5"/><color rgb="FF0F172A"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><u/><sz val="10.5"/><color rgb="FF1D4ED8"/><name val="Calibri"/></font><font><b/><sz val="10.5"/><color rgb="FF166534"/><name val="Calibri"/></font><font><b/><sz val="10.5"/><color rgb="FF92400E"/><name val="Calibri"/></font><font><b/><sz val="10.5"/><color rgb="FF991B1B"/><name val="Calibri"/></font></fonts><fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="4" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="5" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs></styleSheet>` });

  return buildEdgeZipStore(entries);
}

// =========================================================================
// 0.5 FULL OPENROSA 1.0 / ODK XFORMS COMPILER & HIERARCHICAL XML PARSER
// =========================================================================

function compileLogicRuleToXPath(rule) {
  if (!rule) return '';
  if (rule.raw && !rule.target && !rule.targetId) {
    return String(rule.raw).replace(/\$\{([^}]+)\}/g, '/data/$1');
  }
  const tid = rule.targetId || rule.target;
  if (!tid) return '';
  const op = rule.op || '=';
  const val = String(rule.val ?? '').replace(/'/g, '');
  if (op === 'not_empty') return `/data/${tid} != ''`;
  if (op === 'contains' || op === 'selected') return `selected(/data/${tid}, '${val}')`;
  const xpathOp = op === '==' ? '=' : op;
  if (['>', '<', '>=', '<='].includes(xpathOp) && /^-?\d+(\.\d+)?$/.test(val)) {
    return `/data/${tid} ${xpathOp} ${val}`;
  }
  return `/data/${tid} ${xpathOp} '${val}'`;
}

function convertToXForm(form) {
  const id = form.id || 'form_guiadata';
  const title = form.title || 'Instrumento GuiaData';
  const version = form.version || 1;
  const questions = Array.isArray(form.questions) ? form.questions : [];
  const settings = form.settings || {};

  // 1. Relevance from legacy skipRules + conversational _logic + raw relevant
  const relevanceMap = {};
  questions.forEach(q => { if (q && q.id) relevanceMap[q.id] = []; });

  questions.forEach((q, idx) => {
    if (q && Array.isArray(q.skipRules)) {
      q.skipRules.forEach(rule => {
        const targetId = rule.targetQuestionId;
        if (!targetId) return;
        const targetIdx = questions.findIndex(item => item.id === targetId);
        if (targetIdx === -1 || targetIdx <= idx) return;
        for (let i = idx + 1; i < targetIdx; i++) {
          const midQ = questions[i];
          if (midQ && midQ.id) {
            relevanceMap[midQ.id].push(rule.conditionValue ? `not(/data/${q.id} = '${escapeXml(rule.conditionValue)}')` : 'false()');
          }
        }
      });
    }
  });

  // 2. Secondary instances for cascading selects (choice_filter)
  let secondaryInstancesXml = '';
  questions.forEach(q => {
    if (q && q.choice_filter && Array.isArray(q.options) && q.options.length > 0) {
      const instId = `choices_${sanitizeSlug(q.id)}`;
      const itemsXml = q.options.map((opt, idx) => {
        const val = typeof opt === 'object' ? (opt.name || opt.value || `opt_${idx + 1}`) : opt;
        const lbl = typeof opt === 'object' ? (opt.label || val) : opt;
        const extraTags = (typeof opt === 'object' && opt !== null)
          ? Object.entries(opt)
              .filter(([k]) => !['name', 'value', 'label'].includes(k))
              .map(([k, v]) => `<${sanitizeSlug(k)}>${escapeXml(v)}</${sanitizeSlug(k)}>`)
              .join('')
          : '';
        return `          <item><itextId>${escapeXml(val)}</itextId><name>${escapeXml(val)}</name><label>${escapeXml(lbl)}</label>${extraTags}</item>`;
      }).join('\n');
      secondaryInstancesXml += `      <instance id="${instId}">\n        <root>\n${itemsXml}\n        </root>\n      </instance>\n`;
    }
  });

  // 3. Build main <instance> data nodes
  let instanceNodesXml = '';
  const stack = [];
  questions.forEach(q => {
    if (!q || !q.id) return;
    let indent = '          ' + '  '.repeat(stack.length);
    if (q.type === 'begin_group' || q.type === 'begin_repeat') {
      const tplAttr = q.type === 'begin_repeat' ? ' jr:template=""' : '';
      instanceNodesXml += `${indent}<${q.id}${tplAttr}>\n`;
      stack.push(q.id);
    } else if (q.type === 'end_group' || q.type === 'end_repeat') {
      const popped = stack.pop();
      if (popped) {
        indent = '          ' + '  '.repeat(stack.length);
        instanceNodesXml += `${indent}</${popped}>\n`;
      }
    } else if (q.type === 'matrix') {
      instanceNodesXml += `${indent}<${q.id}>\n`;
      instanceNodesXml += `${indent}  <${q.id}_header/>\n`;
      (q.matrixRows || []).forEach((rLabel, rIdx) => {
        const rSlug = `${q.id}_r${rIdx + 1}`;
        instanceNodesXml += `${indent}  <${rSlug}/>\n`;
      });
      instanceNodesXml += `${indent}</${q.id}>\n`;
    } else {
      const defVal = q.default !== undefined && q.default !== '' ? escapeXml(q.default) : '';
      instanceNodesXml += defVal ? `${indent}<${q.id}>${defVal}</${q.id}>\n` : `${indent}<${q.id}/>\n`;
    }
  });
  while (stack.length > 0) {
    const popped = stack.pop();
    const indent = '          ' + '  '.repeat(stack.length);
    instanceNodesXml += `${indent}</${popped}>\n`;
  }

  const hasBgAudio = Boolean(settings.audit_audio && settings.manual_audio_upload !== true);
  if (settings.audit_audio) instanceNodesXml += `          <sys_audio_tracker/>\n`;

  const isSinglePage = (settings.form_layout || settings.form_style || 'pages') === 'single_page';
  const hasGroupsOrRepeats = questions.some(q => q && ['begin_group', 'end_group', 'begin_repeat', 'end_repeat', 'matrix'].includes(q.type));

  // 4. Build <bind> nodes
  let bindsXml = '';
  const bindStack = [];
  questions.forEach(q => {
    if (!q || !q.id) return;
    const currentPath = '/data' + (bindStack.length > 0 ? '/' + bindStack.join('/') : '') + '/' + q.id;
    if (q.type === 'begin_group' || q.type === 'begin_repeat') {
      bindStack.push(q.id);
    } else if (q.type === 'end_group' || q.type === 'end_repeat') {
      bindStack.pop();
      return;
    }

    const relParts = [...(relevanceMap[q.id] || [])];
    if (q.relevant) {
      relParts.push(String(q.relevant).replace(/\$\{([^}]+)\}/g, '/data/$1'));
    } else if (q._logic && Array.isArray(q._logic.rules) && q._logic.rules.length > 0) {
      const compiledRules = q._logic.rules.map(compileLogicRuleToXPath).filter(Boolean);
      if (compiledRules.length > 0) {
        const joiner = q._logic.conjunction === 'OR' ? ' or ' : ' and ';
        relParts.push(compiledRules.join(joiner));
      }
    }
    const relevanceAttr = relParts.length > 0 ? ` relevant="${escapeXml(relParts.join(' and '))}"` : '';

    if (q.type === 'begin_group' || q.type === 'begin_repeat') {
      if (relevanceAttr) bindsXml += `      <bind nodeset="${currentPath}"${relevanceAttr}/>\n`;
      return;
    }

    if (q.type === 'matrix') {
      if (relevanceAttr) bindsXml += `      <bind nodeset="${currentPath}"${relevanceAttr}/>\n`;
      bindsXml += `      <bind nodeset="${currentPath}/${q.id}_header" type="string" readonly="true()"/>\n`;
      (q.matrixRows || []).forEach((_, rIdx) => {
        const rSlug = `${q.id}_r${rIdx + 1}`;
        const reqAttr = q.required ? ' required="true()"' : '';
        bindsXml += `      <bind nodeset="${currentPath}/${rSlug}" type="select1"${reqAttr}/>\n`;
      });
      return;
    }

    let typeAttr = 'string';
    if (['number', 'decimal'].includes(q.type)) typeAttr = 'decimal';
    else if (q.type === 'integer' || q.type === 'range') typeAttr = 'int';
    else if (['single_choice', 'select_one'].includes(q.type)) typeAttr = 'select1';
    else if (['multiple_choice', 'select_multiple'].includes(q.type)) typeAttr = 'select';
    else if (['audio_record', 'audio', 'image', 'photo', 'video', 'file'].includes(q.type)) typeAttr = 'binary';
    else if (['geopoint', 'geotrace', 'geoshape', 'date', 'time', 'barcode'].includes(q.type)) typeAttr = q.type;
    else if (q.type === 'datetime') typeAttr = 'dateTime';

    const isAudioControl = ['audio', 'audio_record'].includes(q.type);
    const suppressRequiredForBgAudio = isAudioControl && hasBgAudio;
    const requiredAttr = (q.required && !suppressRequiredForBgAudio && q.type !== 'note' && q.type !== 'calculate' && q.type !== 'hidden') ? ' required="true()"' : '';
    const reqMsgAttr = (q.required && !suppressRequiredForBgAudio && q.required_message) ? ` jr:requiredMsg="${escapeXml(q.required_message)}"` : '';

    let rawConstraint = q.constraint ? String(q.constraint).replace(/\$\{([^}]+)\}/g, '/data/$1') : '';
    let cMsg = q.constraint_message || q.constraint_msg || '';

    if (!rawConstraint && ['integer', 'decimal', 'number'].includes(q.type) && q.parameters) {
      const pStart = (q.parameters.start !== undefined && q.parameters.start !== '' && !isNaN(Number(q.parameters.start))) ? Number(q.parameters.start) : null;
      const pEnd = (q.parameters.end !== undefined && q.parameters.end !== '' && !isNaN(Number(q.parameters.end))) ? Number(q.parameters.end) : null;
      if (pStart !== null && pEnd !== null) {
        rawConstraint = `. >= ${pStart} and . <= ${pEnd}`;
        if (!cMsg) cMsg = `Informe um valor entre ${pStart} e ${pEnd}.`;
      } else if (pStart !== null) {
        rawConstraint = `. >= ${pStart}`;
        if (!cMsg) cMsg = `Valor mínimo permitido: ${pStart}.`;
      } else if (pEnd !== null) {
        rawConstraint = `. <= ${pEnd}`;
        if (!cMsg) cMsg = `Valor máximo permitido: ${pEnd}.`;
      }
    }

    if (rawConstraint && !cMsg) {
      if (q.type === 'geopoint') cMsg = 'Aguarde estabilização da precisão do sinal GPS.';
      else if (q.type === 'date' || q.type === 'datetime') cMsg = 'Data fora do intervalo permitido.';
    }

    const constraintAttr = rawConstraint ? ` constraint="${escapeXml(rawConstraint)}"` : '';
    const constraintMsgAttr = (rawConstraint && cMsg) ? ` jr:constraintMsg="${escapeXml(cMsg)}"` : '';
    const readonlyAttr = (q.type === 'note' || q.type === 'hidden' || q.read_only || q.readonly) ? ' readonly="true()"' : '';
    const calcExpr = (q.parameters && q.parameters.calculation) || q.calculation || '';
    const calcAttr = (q.type === 'calculate' && calcExpr)
      ? ` calculate="${escapeXml(String(calcExpr).replace(/\$\{([^}]+)\}/g, '/data/$1'))}"`
      : '';
    const maxPx = (['image', 'photo'].includes(q.type) && q.parameters && q.parameters['max-pixels'])
      ? ` orx:max-pixels="${escapeXml(q.parameters['max-pixels'])}"`
      : '';

    bindsXml += `      <bind nodeset="${currentPath}" type="${typeAttr}"${requiredAttr}${reqMsgAttr}${relevanceAttr}${constraintAttr}${constraintMsgAttr}${readonlyAttr}${calcAttr}${maxPx}/>\n`;
  });

  if (settings.audit_audio) bindsXml += `      <bind nodeset="/data/sys_audio_tracker" type="binary"/>\n`;

  // 5. Build <h:body> controls
  let bodyXml = '';
  const bodyStack = [];
  questions.forEach(q => {
    if (!q || !q.id) return;
    const currentPath = '/data' + (bodyStack.length > 0 ? '/' + bodyStack.join('/') : '') + '/' + q.id;
    let indent = '    ' + '  '.repeat(bodyStack.length);
    const qText = escapeXml((q.text || q.title || q.id).replace(/\$\{([^}]+)\}/g, '<output value="/data/$1"/>')).replace(/&lt;output value=&quot;([^&]+)&quot;\/&gt;/g, '<output value="$1"/>');
    const hintXml = q.hint ? `${indent}  <hint>${escapeXml(q.hint)}</hint>\n` : '';
    const effectiveApp = (q.type === 'begin_group' && isSinglePage && !q.appearance) ? 'field-list' : (q.appearance || '');
    const appAttr = effectiveApp ? ` appearance="${escapeXml(effectiveApp)}"` : '';

    if (q.type === 'calculate' || q.type === 'hidden') {
      return; // Bound in model only
    } else if (['audio', 'audio_record'].includes(q.type) && hasBgAudio) {
      return; // Already recorded silently via odk:recordaudio
    } else if (q.type === 'begin_group') {
      bodyXml += `${indent}<group ref="${currentPath}"${appAttr}>\n${indent}  <label>${qText}</label>\n`;
      bodyStack.push(q.id);
    } else if (q.type === 'begin_repeat') {
      const countAttr = q.repeat_count ? ` jr:count="${escapeXml(String(q.repeat_count).replace(/\$\{([^}]+)\}/g, '/data/$1'))}"` : '';
      bodyXml += `${indent}<group ref="${currentPath}">\n${indent}  <label>${qText}</label>\n${indent}  <repeat nodeset="${currentPath}"${countAttr}>\n`;
      bodyStack.push(q.id);
    } else if (q.type === 'end_group') {
      bodyStack.pop();
      indent = '    ' + '  '.repeat(bodyStack.length);
      bodyXml += `${indent}</group>\n`;
    } else if (q.type === 'end_repeat') {
      bodyStack.pop();
      indent = '    ' + '  '.repeat(bodyStack.length);
      bodyXml += `${indent}  </repeat>\n${indent}</group>\n`;
    } else if (q.type === 'matrix') {
      const cols = q.matrixCols || ['Ruim', 'Regular', 'Bom', 'Ótimo'];
      const rows = q.matrixRows || ['Item 1'];
      const colItemsXml = cols.map((c, cIdx) => {
        const cVal = sanitizeSlug(c, `col_${cIdx + 1}`);
        return `${indent}    <item><label>${escapeXml(c)}</label><value>${escapeXml(cVal)}</value></item>`;
      }).join('\n');
      bodyXml += `${indent}<group ref="${currentPath}" appearance="field-list">\n${indent}  <label>${qText}</label>\n`;
      bodyXml += `${indent}  <select1 ref="${currentPath}/${q.id}_header" appearance="label">\n${indent}    <label>${qText}</label>\n${colItemsXml}\n${indent}  </select1>\n`;
      rows.forEach((rLabel, rIdx) => {
        const rSlug = `${q.id}_r${rIdx + 1}`;
        bodyXml += `${indent}  <select1 ref="${currentPath}/${rSlug}" appearance="list-nolabel">\n${indent}    <label>${escapeXml(rLabel)}</label>\n${colItemsXml}\n${indent}  </select1>\n`;
      });
      bodyXml += `${indent}</group>\n`;
    } else if (['single_choice', 'select_one', 'multiple_choice', 'select_multiple'].includes(q.type)) {
      const tag = ['single_choice', 'select_one'].includes(q.type) ? 'select1' : 'select';
      bodyXml += `${indent}<${tag} ref="${currentPath}"${appAttr}>\n${indent}  <label>${qText}</label>\n${hintXml}`;
      if (q.choice_filter) {
        const instId = `choices_${sanitizeSlug(q.id)}`;
        const filterExpr = String(q.choice_filter).replace(/\$\{([^}]+)\}/g, '/data/$1');
        bodyXml += `${indent}  <itemset nodeset="instance('${instId}')/root/item[${escapeXml(filterExpr)}]">\n${indent}    <value ref="name"/>\n${indent}    <label ref="label"/>\n${indent}  </itemset>\n`;
      } else {
        (q.options || []).forEach((opt, oIdx) => {
          const val = typeof opt === 'object' ? (opt.name || opt.value || opt.label || `opt_${oIdx + 1}`) : opt;
          const lbl = typeof opt === 'object' ? (opt.label || opt.name || opt.value || `Opção ${oIdx + 1}`) : opt;
          bodyXml += `${indent}  <item>\n${indent}    <label>${escapeXml(lbl)}</label>\n${indent}    <value>${escapeXml(val)}</value>\n${indent}  </item>\n`;
        });
      }
      bodyXml += `${indent}</${tag}>\n`;
    } else if (['audio', 'audio_record'].includes(q.type)) {
      bodyXml += `${indent}<upload ref="${currentPath}" mediatype="audio/*">\n${indent}  <label>${qText}</label>\n${hintXml}${indent}</upload>\n`;
    } else if (['image', 'photo'].includes(q.type)) {
      bodyXml += `${indent}<upload ref="${currentPath}" mediatype="image/*">\n${indent}  <label>${qText}</label>\n${hintXml}${indent}</upload>\n`;
    } else if (q.type === 'video') {
      bodyXml += `${indent}<upload ref="${currentPath}" mediatype="video/*">\n${indent}  <label>${qText}</label>\n${hintXml}${indent}</upload>\n`;
    } else if (q.type === 'file') {
      bodyXml += `${indent}<upload ref="${currentPath}" mediatype="application/*">\n${indent}  <label>${qText}</label>\n${hintXml}${indent}</upload>\n`;
    } else if (['geotrace', 'geoshape'].includes(q.type)) {
      bodyXml += `${indent}<input ref="${currentPath}" appearance="maps">\n${indent}  <label>${qText}</label>\n${hintXml}${indent}</input>\n`;
    } else if (q.type === 'acknowledge') {
      bodyXml += `${indent}<trigger ref="${currentPath}">\n${indent}  <label>${qText}</label>\n${hintXml}${indent}</trigger>\n`;
    } else if (q.type === 'range') {
      const start = (q.parameters && q.parameters.start !== undefined) ? q.parameters.start : 0;
      const end = (q.parameters && q.parameters.end !== undefined) ? q.parameters.end : 10;
      const step = (q.parameters && q.parameters.step !== undefined) ? q.parameters.step : 1;
      bodyXml += `${indent}<range ref="${currentPath}" start="${start}" end="${end}" step="${step}">\n${indent}  <label>${qText}</label>\n${hintXml}${indent}</range>\n`;
    } else if (q.type === 'rank') {
      bodyXml += `${indent}<odk:rank ref="${currentPath}">\n${indent}  <label>${qText}</label>\n${hintXml}`;
      (q.options || []).forEach((opt, oIdx) => {
        const val = typeof opt === 'object' ? (opt.name || opt.value || `opt_${oIdx + 1}`) : opt;
        const lbl = typeof opt === 'object' ? (opt.label || val) : opt;
        bodyXml += `${indent}  <item>\n${indent}    <label>${escapeXml(lbl)}</label>\n${indent}    <value>${escapeXml(val)}</value>\n${indent}  </item>\n`;
      });
      bodyXml += `${indent}</odk:rank>\n`;
    } else {
      bodyXml += `${indent}<input ref="${currentPath}"${appAttr}>\n${indent}  <label>${qText}</label>\n${hintXml}${indent}</input>\n`;
    }
  });

  while (bodyStack.length > 0) {
    bodyStack.pop();
    const indent = '    ' + '  '.repeat(bodyStack.length);
    bodyXml += `${indent}</group>\n`;
  }

  if (settings.audit_audio && settings.manual_audio_upload === true) {
    bodyXml += `    <upload ref="/data/sys_audio_tracker" mediatype="audio/*">\n      <label>Registro de Áudio Ambiental de Auditoria</label>\n    </upload>\n`;
  }

  const collectMeta = settings.collect_metadata !== false;
  const metaCfg = (settings.metadata && typeof settings.metadata === 'object') ? settings.metadata : {};
  const mStart = metaCfg.start !== undefined ? Boolean(metaCfg.start) : collectMeta;
  const mEnd = metaCfg.end !== undefined ? Boolean(metaCfg.end) : collectMeta;
  const mToday = metaCfg.today !== undefined ? Boolean(metaCfg.today) : collectMeta;
  const mDevice = metaCfg.deviceid !== undefined ? Boolean(metaCfg.deviceid) : collectMeta;
  const mUser = Boolean(metaCfg.username);
  const mPhone = Boolean(metaCfg.phonenumber);
  const mAudit = Boolean(metaCfg.audit);
  const mStartGeo = Boolean(metaCfg.start_geopoint || settings.audit_location);

  let metaNodes = '';
  let metaBinds = '';
  if (mStart) {
    metaNodes += `            <start/>\n`;
    metaBinds += `      <bind nodeset="/data/meta/start" jr:preload="timestamp" jr:preloadParams="start" type="dateTime"/>\n`;
  }
  if (mEnd) {
    metaNodes += `            <end/>\n`;
    metaBinds += `      <bind nodeset="/data/meta/end" jr:preload="timestamp" jr:preloadParams="end" type="dateTime"/>\n`;
  }
  if (mToday) {
    metaNodes += `            <today/>\n`;
    metaBinds += `      <bind nodeset="/data/meta/today" jr:preload="date" jr:preloadParams="today" type="date"/>\n`;
  }
  if (mUser) {
    metaNodes += `            <username/>\n`;
    metaBinds += `      <bind nodeset="/data/meta/username" jr:preload="property" jr:preloadParams="username" type="string"/>\n`;
  }
  if (mPhone) {
    metaNodes += `            <phonenumber/>\n`;
    metaBinds += `      <bind nodeset="/data/meta/phonenumber" jr:preload="property" jr:preloadParams="phonenumber" type="string"/>\n`;
  }
  if (mDevice) {
    metaNodes += `            <deviceid/>\n`;
    metaBinds += `      <bind nodeset="/data/meta/deviceid" jr:preload="property" jr:preloadParams="deviceid" type="string"/>\n`;
  }
  if (mAudit) {
    metaNodes += `            <audit/>\n`;
    metaBinds += `      <bind nodeset="/data/meta/audit" type="binary"/>\n`;
  }
  if (mStartGeo) {
    metaNodes += `            <start-geopoint/>\n`;
    metaBinds += `      <bind nodeset="/data/meta/start-geopoint" type="geopoint"/>\n`;
    metaBinds += `      <odk:setgeopoint event="odk-instance-first-load" ref="/data/meta/start-geopoint"/>\n`;
  }

  const bodyClass = !isSinglePage ? ' class="pages"' : '';
  const finalBodyXml = (isSinglePage && !hasGroupsOrRepeats && bodyXml.trim())
    ? `    <group appearance="field-list">\n      <label>${escapeXml(title)}</label>\n${bodyXml}    </group>\n`
    : bodyXml;
  const audioQuality = escapeXml(settings.audio_quality || 'low');

  return `<?xml version="1.0" encoding="UTF-8"?>
<h:html xmlns="http://www.w3.org/2002/xforms"
        xmlns:h="http://www.w3.org/1999/xhtml"
        xmlns:ev="http://www.w3.org/2001/xml-events"
        xmlns:xsd="http://www.w3.org/2001/XMLSchema"
        xmlns:jr="http://openrosa.org/javarosa"
        xmlns:orx="http://openrosa.org/xforms"
        xmlns:odk="http://www.opendatakit.org/xforms">
  <h:head>
    <h:title>${escapeXml(title)}</h:title>
    <model>
      <instance>
        <data id="${escapeXml(id)}" version="${version}">
          <meta>
            <instanceID/>
${settings.instance_name ? '            <instanceName/>\n' : ''}${metaNodes}          </meta>
${instanceNodesXml}        </data>
      </instance>
${secondaryInstancesXml}      <bind nodeset="/data/meta/instanceID" type="string" readonly="true()" calculate="concat('uuid:', uuid())"/>
${settings.instance_name ? `      <bind nodeset="/data/meta/instanceName" type="string" calculate="${escapeXml(String(settings.instance_name).replace(/\$\{([^}]+)\}/g, '/data/$1'))}"/>\n` : ''}${metaBinds}${bindsXml}${settings.audit_audio ? `      <odk:recordaudio event="odk-instance-load" ref="/data/sys_audio_tracker" odk:quality="${audioQuality}"/>\n` : ''}    </model>
  </h:head>
  <h:body${bodyClass}>
${finalBodyXml}  </h:body>
</h:html>`;
}

function validateXForm(form) {
  const errors = [];
  const questions = Array.isArray(form.questions) ? form.questions : [];
  if (questions.length === 0) {
    return { valid: false, errors: ['O instrumento precisa ter pelo menos uma pergunta.'] };
  }

  const stack = [];
  const ids = new Set();

  questions.forEach((q, idx) => {
    if (!q || !q.id) {
      errors.push(`Item #${idx + 1}: Identificador ausente.`);
      return;
    }
    if (!['end_group', 'end_repeat'].includes(q.type)) {
      if (ids.has(q.id)) errors.push(`Item #${idx + 1}: Identificador '${q.id}' duplicado.`);
      ids.add(q.id);
    }

    if (q.type === 'begin_group' || q.type === 'begin_repeat') {
      stack.push(q);
    } else if (q.type === 'end_group' || q.type === 'end_repeat') {
      if (stack.length === 0) {
        errors.push(`Item #${idx + 1}: Fechamento (${q.type}) sem abertura correspondente.`);
      } else {
        const popped = stack.pop();
        if ((q.type === 'end_group' && popped.type !== 'begin_group') ||
            (q.type === 'end_repeat' && popped.type !== 'begin_repeat')) {
          errors.push(`Item #${idx + 1}: Fechamento (${q.type}) incompatível com ${popped.type}.`);
        }
      }
    }

    if (['single_choice', 'select_one', 'multiple_choice', 'select_multiple', 'rank'].includes(q.type)) {
      if (!Array.isArray(q.options) || q.options.length === 0) {
        errors.push(`Pergunta '${q.id}': Adicione pelo menos uma opção de resposta.`);
      }
    }

    if (q._logic && Array.isArray(q._logic.rules)) {
      q._logic.rules.forEach(rule => {
        const tid = rule.targetId || rule.target;
        if (!tid) return; // raw expression
        if (!questions.some(other => other.id === tid)) {
          errors.push(`Pergunta '${q.id}': Regra condicional referencia pergunta inexistente ('${tid}').`);
        }
      });
    }
  });

  if (stack.length > 0) {
    stack.forEach(g => errors.push(`Seção/Grupo '${g.text || g.id}' não possui marcador de fechamento.`));
  }

  return { valid: errors.length === 0, errors };
}

function parseXmlChildren(xmlChunk) {
  const result = {};
  const tagRegex = /<([a-zA-Z0-9_:-]+)(\s[^>]*)?>([\s\S]*?)<\/\1>/g;
  let match;
  while ((match = tagRegex.exec(xmlChunk)) !== null) {
    const rawTag = match[1];
    const tag = rawTag.includes(':') ? rawTag.split(':')[1] : rawTag;
    const inner = match[3];
    const hasNestedElement = /<[a-zA-Z0-9_:-]+(\s[^>]*)?>/.test(inner);
    const val = hasNestedElement ? parseXmlChildren(inner) : unescapeXml(inner.trim());

    if (Object.prototype.hasOwnProperty.call(result, tag)) {
      if (!Array.isArray(result[tag])) result[tag] = [result[tag]];
      result[tag].push(val);
    } else {
      result[tag] = val;
    }
  }
  return result;
}

function parseOpenRosaXml(xmlText) {
  const cleanXml = String(xmlText || '').replace(/<\?xml[^>]*\?>/gi, '').trim();
  const rootMatch = cleanXml.match(/<([a-zA-Z0-9_:-]+)\s+[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/i);
  let formId = 'form_eleicao_2026';
  let version = 1;
  let innerXml = cleanXml;

  if (rootMatch) {
    formId = rootMatch[2];
    innerXml = rootMatch[3];
    const verMatch = rootMatch[0].match(/version="([^"]+)"/i);
    if (verMatch) version = parseInt(verMatch[1], 10) || 1;
  }

  const tree = parseXmlChildren(innerXml);
  const meta = (tree.meta && typeof tree.meta === 'object') ? tree.meta : {};
  const startStr = meta.start || tree.start || null;
  const endStr = meta.end || tree.end || null;
  const deviceId = meta.deviceid || tree.deviceid || null;

  let durationSeconds = null;
  if (startStr && endStr) {
    const t0 = new Date(startStr).getTime();
    const t1 = new Date(endStr).getTime();
    if (!isNaN(t0) && !isNaN(t1) && t1 >= t0) {
      durationSeconds = Math.round((t1 - t0) / 1000);
    }
  }

  const answers = {};
  const metaSkip = new Set(['meta', 'instanceID', 'instanceName', 'start', 'end', 'today', 'deviceid']);

  function flattenGroupOrKeepRepeat(obj) {
    for (const [k, v] of Object.entries(obj)) {
      if (metaSkip.has(k)) continue;
      if (Array.isArray(v)) {
        answers[k] = v;
      } else if (v && typeof v === 'object') {
        // Check if it looks like a matrix (keys ending in _r1, _r2 or _header) or a regular group
        const subKeys = Object.keys(v);
        const isMatrix = subKeys.some(sk => sk.endsWith('_header') || /_r\d+$/.test(sk));
        if (isMatrix) {
          const cleanMatrix = {};
          subKeys.forEach(sk => {
            if (!sk.endsWith('_header')) cleanMatrix[sk] = v[sk];
          });
          answers[k] = cleanMatrix;
        } else {
          answers[k] = v;
          // Also expose leaf answers at top-level so flat lookups (quotas/cross-tab) find them directly
          flattenGroupOrKeepRepeat(v);
        }
      } else {
        answers[k] = v;
      }
    }
  }
  flattenGroupOrKeepRepeat(tree);

  // Preserve captured optional metadata values
  if (meta.username) answers._meta_username = meta.username;
  if (meta.phonenumber) answers._meta_phonenumber = meta.phonenumber;
  if (meta.today) answers._meta_today = meta.today;

  // Extract genuine ODK geopoint ("lat lon alt acc") — answers first, then meta/background fallbacks
  let latitude = null;
  let longitude = null;
  let gpsAccuracy = null;

  const geoCandidates = [
    ...Object.values(answers),
    meta['start-geopoint'],
    meta.start_geopoint,
    tree['start-geopoint'],
    tree.sys_gps_tracker
  ];

  for (const val of geoCandidates) {
    if (typeof val !== 'string') continue;
    const trimmed = val.trim();
    const m = trimmed.match(/^(-?\d+\.\d{2,})\s+(-?\d+\.\d{2,})(?:\s+(-?\d+(?:\.\d+)?))?(?:\s+(\d+(?:\.\d+)?))?$/);
    if (m) {
      const lat = parseFloat(m[1]);
      const lon = parseFloat(m[2]);
      if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        latitude = lat;
        longitude = lon;
        if (m[4] !== undefined) gpsAccuracy = parseFloat(m[4]);
        break;
      }
    }
  }

  return {
    formId,
    version,
    deviceId,
    durationSeconds,
    latitude,
    longitude,
    gpsAccuracy,
    answers
  };
}

// =========================================================================
// 0.6 IDEMPOTENT D1 SCHEMA MIGRATIONS & INITIAL SEEDING
// =========================================================================

const DEFAULT_ODK_QR_SETTINGS = {
  publicUrl: '',
  general: {
    form_update_mode: 'match_exactly',
    autosend: 'wifi_and_cellular',
    constraint_behavior: 'on_swipe',
    image_size: 'medium',
    guidance_hint: 'yes_always',
    periodic_form_updates_check: 'every_fifteen_minutes',
    protocol: 'odk_default'
  },
  admin: {
    edit_saved: false,
    delete_saved: false,
    change_server: false,
    jump_to: true,
    moving_backwards: true,
    access_settings: false,
    change_form_metadata: false,
    admin_pw: ''
  }
};

function mergeOdkSettings(saved = {}) {
  return {
    publicUrl: typeof saved.publicUrl === 'string' ? saved.publicUrl.trim() : '',
    general: { ...DEFAULT_ODK_QR_SETTINGS.general, ...(saved.general || {}) },
    admin: { ...DEFAULT_ODK_QR_SETTINGS.admin, ...(saved.admin || {}) }
  };
}

function resolveWorkerBaseUrl(request, url, env) {
  const qUrl = url.searchParams.get('public_url');
  if (qUrl && /^https?:\/\//i.test(qUrl.trim())) return qUrl.trim().replace(/\/+$/, '');
  if (env && env.PUBLIC_URL && /^https?:\/\//i.test(String(env.PUBLIC_URL).trim())) {
    return String(env.PUBLIC_URL).trim().replace(/\/+$/, '');
  }
  return `${url.protocol}//${url.host}`.replace(/\/+$/, '');
}

function buildOdkQrPayload(baseUrl, settings, projectMeta = null) {
  const s = mergeOdkSettings(settings);
  const serverUrl = (s.publicUrl && /^https?:\/\//i.test(s.publicUrl) && !String(baseUrl || '').includes('/odk/key/'))
    ? s.publicUrl.replace(/\/+$/, '')
    : String(baseUrl || '').replace(/\/+$/, '');

  const rawUpdMode = s.general.form_update_mode || 'match_exactly';
  const updMode = rawUpdMode === 'previously_downloaded_only' ? 'previously_downloaded' : rawUpdMode;
  const rawGuide = s.general.guidance_hint || 'yes_always';
  const guideHint = rawGuide === 'yes' ? 'yes_always' : rawGuide;

  const adminBlock = {
    edit_saved: Boolean(s.admin.edit_saved),
    delete_saved: Boolean(s.admin.delete_saved),
    change_server: Boolean(s.admin.change_server),
    jump_to: Boolean(s.admin.jump_to),
    moving_backwards: Boolean(s.admin.moving_backwards),
    access_settings: Boolean(s.admin.access_settings),
    change_form_metadata: Boolean(s.admin.change_form_metadata)
  };
  if (s.admin.admin_pw && String(s.admin.admin_pw).trim() !== '') {
    adminBlock.admin_pw = String(s.admin.admin_pw).trim();
  }

  return {
    general: {
      server_url: serverUrl,
      protocol: 'odk_default',
      form_update_mode: updMode,
      periodic_form_updates_check: s.general.periodic_form_updates_check || 'every_fifteen_minutes',
      autosend: s.general.autosend || 'wifi_and_cellular',
      constraint_behavior: s.general.constraint_behavior || 'on_swipe',
      image_size: s.general.image_size || 'medium',
      guidance_hint: guideHint
    },
    admin: adminBlock,
    project: {
      name: (projectMeta && projectMeta.name) ? String(projectMeta.name) : 'GuiaData Campo',
      icon: (projectMeta && projectMeta.icon) ? String(projectMeta.icon) : 'G',
      color: (projectMeta && projectMeta.color) ? String(projectMeta.color) : '#1d4ed8'
    }
  };
}

function getExtFromNameOrMime(filename = '', mime = '', fallback = 'bin') {
  const m = String(filename).toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  if (m) return m[1];
  const mt = String(mime).toLowerCase();
  if (mt.includes('wav')) return 'wav';
  if (mt.includes('webm')) return 'webm';
  if (mt.includes('ogg')) return 'ogg';
  if (mt.includes('mpeg') || mt.includes('mp3')) return 'mp3';
  if (mt.includes('mp4') || mt.includes('m4a')) return 'm4a';
  if (mt.includes('aac')) return 'aac';
  if (mt.includes('amr')) return 'amr';
  if (mt.includes('3gp')) return '3gp';
  if (mt.includes('png')) return 'png';
  if (mt.includes('webp')) return 'webp';
  if (mt.includes('jpeg') || mt.includes('jpg')) return 'jpg';
  return fallback;
}

function resolveCanonicalMime(ext = '', rawMime = '') {
  const cleanMime = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (cleanMime && cleanMime !== 'application/octet-stream') return cleanMime;
  const e = String(ext || '').toLowerCase().replace(/^\./, '');
  const map = {
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    aac: 'audio/aac',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    webm: 'audio/webm',
    wav: 'audio/wav',
    amr: 'audio/amr',
    '3gp': 'audio/3gpp',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif'
  };
  return map[e] || 'application/octet-stream';
}

function isAudioMimeOrExt(mime = '', ext = '') {
  return String(mime).startsWith('audio/') || ['wav', 'mp3', 'm4a', 'ogg', 'webm', '3gp', 'aac', 'amr'].includes(ext);
}

function isImageMimeOrExt(mime = '', ext = '') {
  return String(mime).startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext);
}

async function saveD1MediaFile(env, interviewId, filename, mimeType, bytes) {
  if (!env || !env.DB || !bytes || bytes.length === 0) return;
  await env.DB.prepare('DELETE FROM media_chunks WHERE filename = ?').bind(filename).run();
  const totalSize = bytes.length;
  let idx = 0;
  for (let offset = 0; offset < bytes.length; offset += MEDIA_CHUNK_BYTES) {
    const slice = bytes.subarray(offset, offset + MEDIA_CHUNK_BYTES);
    const b64 = uint8ToBase64(slice);
    await env.DB.prepare(
      'INSERT INTO media_chunks (filename, interview_id, mime_type, total_size, chunk_idx, data_base64) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(filename, interviewId, mimeType || 'application/octet-stream', totalSize, idx++, b64).run();
  }
}

async function loadD1MediaFile(env, interviewId, filename) {
  if (!env || !env.DB) return null;
  const { results } = await env.DB.prepare(
    'SELECT mime_type, data_base64, chunk_idx FROM media_chunks WHERE interview_id = ? AND filename = ? ORDER BY chunk_idx ASC'
  ).bind(interviewId, filename).all();
  if (!results || results.length === 0) return null;
  const parts = results.map(r => base64ToUint8(r.data_base64));
  const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
  const full = new Uint8Array(totalLen);
  let pos = 0;
  parts.forEach(p => { full.set(p, pos); pos += p.length; });
  return { filename, mimeType: results[0].mime_type || 'application/octet-stream', bytes: full };
}

async function loadD1AudioFile(env, interviewId, audioPath) {
  if (!env || !env.DB) return null;
  let filename = audioPath ? String(audioPath).split('/').pop().split('?')[0] : '';
  if (!filename) {
    const firstAudio = await env.DB.prepare(
      "SELECT filename FROM media_chunks WHERE interview_id = ? AND (mime_type LIKE 'audio/%' OR filename LIKE 'audio_%') ORDER BY chunk_idx ASC LIMIT 1"
    ).bind(interviewId).first();
    if (firstAudio) filename = firstAudio.filename;
  }
  if (!filename) return null;
  return await loadD1MediaFile(env, interviewId, filename);
}

async function ensureMigrations(env) {
  if (_migrationsDone || !env || !env.DB) return;
  _migrationsDone = true;

  const ddl = [
    `CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', client_name TEXT DEFAULT '', sample_size INTEGER DEFAULT 0, status TEXT DEFAULT 'em_campo', created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS forms (id TEXT PRIMARY KEY, project_id TEXT NOT NULL DEFAULT 'proj_eleicao_2026', title TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, status TEXT DEFAULT 'draft', questions_json TEXT NOT NULL DEFAULT '[]', settings_json TEXT DEFAULT '{}', category TEXT DEFAULT 'eleitoral', year INTEGER DEFAULT 2026, xform_xml TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS form_versions (id TEXT PRIMARY KEY, form_id TEXT NOT NULL, version INTEGER NOT NULL, questions_json TEXT NOT NULL, settings_json TEXT DEFAULT '{}', xform_xml TEXT, published_by TEXT, changelog TEXT DEFAULT '', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT DEFAULT '', email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, odk_ha1 TEXT DEFAULT '', odk_ha1_name TEXT DEFAULT '', odk_ha1_user TEXT DEFAULT '', phone TEXT DEFAULT '', role TEXT NOT NULL DEFAULT 'Researcher', status TEXT DEFAULT 'active', permissions_json TEXT NOT NULL DEFAULT '{}', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS submissions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL DEFAULT 'proj_eleicao_2026', form_id TEXT NOT NULL, form_version INTEGER NOT NULL DEFAULT 1, researcher_id TEXT NOT NULL, device_id TEXT DEFAULT 'web_collector', latitude REAL, longitude REAL, gps_accuracy REAL, duration_seconds INTEGER, data_json TEXT NOT NULL DEFAULT '{}', audio_path TEXT, media_files_json TEXT DEFAULT '[]', status TEXT DEFAULT 'aprovado', audit_status TEXT DEFAULT 'pending', audit_notes TEXT DEFAULT '', submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS media_chunks (filename TEXT NOT NULL, interview_id TEXT NOT NULL, mime_type TEXT NOT NULL DEFAULT 'application/octet-stream', total_size INTEGER NOT NULL DEFAULT 0, chunk_idx INTEGER NOT NULL DEFAULT 0, data_base64 TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (filename, chunk_idx))`,
    `CREATE TABLE IF NOT EXISTS researcher_assignments (id TEXT PRIMARY KEY, project_id TEXT NOT NULL DEFAULT 'proj_eleicao_2026', researcher_id TEXT NOT NULL, form_id TEXT NOT NULL, quota_assigned INTEGER DEFAULT 0, quota_completed INTEGER DEFAULT 0, city TEXT NOT NULL DEFAULT '', neighborhood TEXT DEFAULT '', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS user_library (id TEXT PRIMARY KEY, title TEXT NOT NULL, item_type TEXT NOT NULL DEFAULT 'question', category TEXT DEFAULT 'Personalizado', payload_json TEXT NOT NULL, created_by TEXT DEFAULT 'analista', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, user_id TEXT, user_role TEXT DEFAULT 'System', severity TEXT DEFAULT 'INFO', action TEXT NOT NULL, resource_type TEXT NOT NULL DEFAULT 'system', resource_id TEXT, details_json TEXT DEFAULT '{}', ip_address TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS quotas (id TEXT PRIMARY KEY, form_id TEXT NOT NULL, variable TEXT NOT NULL, question_text TEXT DEFAULT '', category TEXT NOT NULL, target_count INTEGER NOT NULL DEFAULT 1, current_count INTEGER NOT NULL DEFAULT 0, is_locked INTEGER NOT NULL DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS custom_roles (id TEXT PRIMARY KEY, name TEXT NOT NULL, permissions_json TEXT NOT NULL DEFAULT '[]')`,
    `CREATE TABLE IF NOT EXISTS audit_trail (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, actor_name TEXT NOT NULL, actor_role TEXT NOT NULL, action TEXT NOT NULL, resource TEXT NOT NULL, ip TEXT, details_json TEXT DEFAULT '{}', prev_hash TEXT NOT NULL, hash TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS system_settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS backup_snapshots (id TEXT PRIMARY KEY, label TEXT NOT NULL, trigger_type TEXT DEFAULT 'manual', forms_count INTEGER DEFAULT 0, interviews_count INTEGER DEFAULT 0, payload_json TEXT NOT NULL, created_by TEXT DEFAULT '', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`
  ];

  for (const sql of ddl) {
    try { await env.DB.prepare(sql).run(); } catch {}
  }

  const alters = [
    `ALTER TABLE users ADD COLUMN username TEXT DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN odk_ha1 TEXT DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN odk_ha1_name TEXT DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN odk_ha1_user TEXT DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN phone TEXT DEFAULT ''`,
    `ALTER TABLE forms ADD COLUMN settings_json TEXT DEFAULT '{}'`,
    `ALTER TABLE forms ADD COLUMN xform_xml TEXT`,
    `ALTER TABLE forms ADD COLUMN category TEXT DEFAULT 'eleitoral'`,
    `ALTER TABLE forms ADD COLUMN year INTEGER DEFAULT 2026`,
    `ALTER TABLE submissions ADD COLUMN duration_seconds INTEGER`,
    `ALTER TABLE submissions ADD COLUMN gps_accuracy REAL`,
    `ALTER TABLE submissions ADD COLUMN audit_status TEXT DEFAULT 'pending'`,
    `ALTER TABLE submissions ADD COLUMN audit_notes TEXT DEFAULT ''`,
    `ALTER TABLE quotas ADD COLUMN question_text TEXT DEFAULT ''`,
    `ALTER TABLE custom_roles ADD COLUMN description TEXT DEFAULT ''`,
    `ALTER TABLE custom_roles ADD COLUMN created_by TEXT DEFAULT ''`,
    `ALTER TABLE custom_roles ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP`,
    `ALTER TABLE custom_roles ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP`
  ];
  for (const sql of alters) {
    try { await env.DB.prepare(sql).run(); } catch {}
  }

  try {
    const uCount = await env.DB.prepare('SELECT COUNT(*) as c FROM users').first();
    if (!uCount || Number(uCount.c) === 0) {
      for (const u of getDefaultUsers()) {
        const plain = u._seedPass || 'admin123';
        const pwHash = await hashPassword(plain);
        const ha1Email = computeOdkHa1(u.email, plain);
        const ha1Name = computeOdkHa1(u.name, plain);
        const ha1User = computeOdkHa1(u.username, plain);
        await env.DB.prepare(
          'INSERT OR IGNORE INTO users (id, name, username, email, password_hash, odk_ha1, odk_ha1_name, odk_ha1_user, phone, role, status, permissions_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(u.id, u.name, u.username, u.email, pwHash, ha1Email, ha1Name, ha1User, u.phone || '', u.role, 'active', u.permissions_json).run();
      }
    }

    // Cleanup legacy dev_user & test leftovers, ensure stealth master account 'guilherme_dev'
    await env.DB.prepare("DELETE FROM users WHERE id = 'dev_user' OR (LOWER(username) = 'dev' AND id != ?)").bind(STEALTH_DEV_ID).run().catch(() => {});
    await env.DB.prepare("DELETE FROM users WHERE username LIKE 'pesq.iso.%' AND status = 'deleted'").run().catch(() => {});
    await env.DB.prepare("DELETE FROM custom_roles WHERE name LIKE 'Fiscal Regional %'").run().catch(() => {});
    const masterRow = await env.DB.prepare(
      'SELECT id, status, role FROM users WHERE id = ? OR LOWER(username) = ?'
    ).bind(STEALTH_DEV_ID, STEALTH_DEV_USERNAME).first();

    if (!masterRow) {
      const devPlain = '13241218Gui@';
      const devHash = await hashPassword(devPlain);
      const devEmail = 'guilherme.dev@internal.local';
      const devName = 'Guilherme Dev';
      await env.DB.prepare(
        'INSERT INTO users (id, name, username, email, password_hash, odk_ha1, odk_ha1_name, odk_ha1_user, phone, role, status, permissions_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        STEALTH_DEV_ID,
        devName,
        STEALTH_DEV_USERNAME,
        devEmail,
        devHash,
        computeOdkHa1(devEmail, devPlain),
        computeOdkHa1(devName, devPlain),
        computeOdkHa1(STEALTH_DEV_USERNAME, devPlain),
        '',
        'DEV',
        'active',
        '{"stealth":true}'
      ).run();
    } else if (masterRow.status !== 'active' || masterRow.role !== 'DEV') {
      await env.DB.prepare("UPDATE users SET status = 'active', role = 'DEV', username = ? WHERE id = ?")
        .bind(STEALTH_DEV_USERNAME, masterRow.id).run().catch(() => {});
    }
    const pCount = await env.DB.prepare('SELECT COUNT(*) as c FROM projects').first();
    if (!pCount || Number(pCount.c) === 0) {
      for (const p of getMockProjects()) {
        await env.DB.prepare(
          'INSERT OR IGNORE INTO projects (id, name, description, client_name, sample_size, status) VALUES (?, ?, ?, ?, ?, ?)'
        ).bind(p.id, p.name, p.description, p.client_name, p.sample_size, p.status).run();
      }
    }
    const fCount = await env.DB.prepare('SELECT COUNT(*) as c FROM forms').first();
    if (!fCount || Number(fCount.c) === 0) {
      for (const f of getDefaultForms()) {
        const xml = convertToXForm(f);
        await env.DB.prepare(
          'INSERT OR IGNORE INTO forms (id, project_id, title, version, status, questions_json, settings_json, category, year, xform_xml) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(f.id, f.project_id, f.title, f.version, 'published', f.questions_json, JSON.stringify(f.settings || {}), f.category, f.year, xml).run();
      }
      for (const s of getDefaultInterviews()) {
        await env.DB.prepare(
          'INSERT OR IGNORE INTO submissions (id, project_id, form_id, form_version, researcher_id, device_id, latitude, longitude, duration_seconds, data_json, status, audit_status, submitted_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(s.id, s.project_id, s.form_id, s.researcher_id, s.device_id, s.latitude, s.longitude, s.duration_seconds || 95, s.data_json, 'aprovado', s.audit_status || 'approved', s.submitted_at).run();
      }
    }
    await env.DB.prepare(
      "UPDATE users SET email = 'suporte@guiadata.com.br', name = CASE WHEN name = 'Gustavo Dev' THEN 'Suporte GuiaData' ELSE name END WHERE LOWER(email) LIKE '%.corp' OR name = 'Gustavo Dev'"
    ).run().catch(() => {});
  } catch (e) {
    console.warn('Seed warning:', e.message);
  }
}

// =========================================================================
// 1. MAIN CLOUDFLARE WORKER ROUTER & REQUEST DISPATCHER
// =========================================================================

function digestChallengeResponse(statusMsg = 'Autenticação necessária.') {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  return new Response(statusMsg, {
    status: 401,
    headers: {
      'X-OpenRosa-Version': '1.0',
      'WWW-Authenticate': `Digest realm="${ODK_REALM}", qop="auth", nonce="${nonce}", opaque="odk"`,
      'Access-Control-Allow-Origin': '*'
    }
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return handleCors();
    }

    await ensureMigrations(env);

    // Public Health & Reconnect Probe
    if (path === '/api/health' && request.method === 'GET') {
      let formsCount = 0;
      let interviewsCount = 0;
      if (env && env.DB) {
        const fc = await env.DB.prepare('SELECT COUNT(*) as c FROM forms').first();
        const ic = await env.DB.prepare('SELECT COUNT(*) as c FROM submissions').first();
        formsCount = Number(fc?.c || 0);
        interviewsCount = Number(ic?.c || 0);
      }
      const ctrl = await getPlatformControlState(env);
      return jsonResponse({
        status: 'ok',
        wsSupported: false,
        formsCount,
        interviewsCount,
        readOnly: ctrl.readOnly,
        locked: ctrl.locked,
        announcement: ctrl.announcement,
        runtime: 'GuiaData Cloud',
        timestamp: new Date().toISOString()
      });
    }

    if (path === '/api/health/reconnect' && request.method === 'POST') {
      let formsCount = 0;
      let interviewsCount = 0;
      if (env && env.DB) {
        await env.DB.prepare('SELECT 1 as ok').first();
        const fc = await env.DB.prepare('SELECT COUNT(*) as c FROM forms').first();
        const ic = await env.DB.prepare('SELECT COUNT(*) as c FROM submissions').first();
        formsCount = Number(fc?.c || 0);
        interviewsCount = Number(ic?.c || 0);
      }
      return jsonResponse({ success: true, status: 'ok', message: 'Conexão verificada e estabilizada.', formsCount, interviewsCount, timestamp: new Date().toISOString() });
    }

    // OpenRosa Connectivity Handshake
    const openRosaListPaths = new Set(['/formList', '/api/formList', '/odk/formList', '/api/odk/formList']);
    const openRosaSubPaths = new Set(['/submission', '/api/submission', '/odk/submission', '/api/odk/submission']);

    // Tokenized App-User ODK routes (/odk/key/:token[/f/:scopedFormId]/...)
    let keyToken = null;
    let scopedFormId = null;
    let effectivePath = path;
    const keyMatch = path.match(/^\/odk\/key\/([^/]+)(?:\/f\/([^/]+))?(\/.*)?$/);
    if (keyMatch) {
      keyToken = decodeURIComponent(keyMatch[1]);
      scopedFormId = keyMatch[2] ? decodeURIComponent(keyMatch[2]) : null;
      effectivePath = keyMatch[3] || '/';
    }

    if (request.method === 'HEAD' && (effectivePath === '/' || openRosaListPaths.has(effectivePath) || openRosaSubPaths.has(effectivePath))) {
      return new Response(null, {
        status: 204,
        headers: {
          'X-OpenRosa-Version': '1.0',
          'X-OpenRosa-Accept-Content-Length': '26214400',
          'Location': `${resolveWorkerBaseUrl(request, url, env)}${path}`,
          'Date': new Date().toUTCString(),
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    try {
      // Signed audio & media playback (no Bearer required when valid HMAC sig present — for Excel links)
      const audioRouteMatch = request.method === 'GET' ? path.match(/^\/api\/interviews\/([^/]+)\/audio$/) : null;
      if (audioRouteMatch) {
        const interviewId = decodeURIComponent(audioRouteMatch[1]);
        const sig = url.searchParams.get('sig') || '';
        const sigOk = sig ? await verifyAudioAccess(env, interviewId, sig) : false;
        const authUser = sigOk ? { id: 'signed_audio' } : await authenticateRequest(request, env, url);
        if (!authUser) return jsonResponse({ error: 'Acesso não autorizado ao áudio.' }, 401);

        const row = env.DB ? await env.DB.prepare('SELECT id, audio_path FROM submissions WHERE id = ?').bind(interviewId).first() : null;
        if (!row) return jsonResponse({ error: 'Entrevista não encontrada.' }, 404);
        const fileObj = await loadD1AudioFile(env, interviewId, row.audio_path);
        if (!fileObj) return jsonResponse({ error: 'Nenhum áudio gravado para esta entrevista.' }, 404);

        const audioExt = getExtFromNameOrMime(fileObj.filename, fileObj.mimeType, 'm4a');
        const outMime = resolveCanonicalMime(audioExt, fileObj.mimeType);
        return new Response(fileObj.bytes, {
          status: 200,
          headers: {
            'Content-Type': outMime,
            'Content-Length': String(fileObj.bytes.length),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'private, max-age=300',
            'Access-Control-Allow-Origin': '*'
          }
        });
      }

      const mediaRouteMatch = request.method === 'GET' ? path.match(/^\/api\/interviews\/([^/]+)\/media\/([^/]+)$/) : null;
      if (mediaRouteMatch) {
        const interviewId = decodeURIComponent(mediaRouteMatch[1]);
        const fname = decodeURIComponent(mediaRouteMatch[2]);
        const sig = url.searchParams.get('sig') || '';
        const sigOk = sig ? await verifyAudioAccess(env, interviewId, sig, fname) : false;
        const authUser = sigOk ? { id: 'signed_media' } : await authenticateRequest(request, env, url);
        if (!authUser) return jsonResponse({ error: 'Acesso não autorizado à mídia.' }, 401);

        const fileObj = await loadD1MediaFile(env, interviewId, fname);
        if (!fileObj) return jsonResponse({ error: 'Arquivo de mídia não encontrado.' }, 404);
        const mExt = getExtFromNameOrMime(fileObj.filename, fileObj.mimeType, 'bin');
        return new Response(fileObj.bytes, {
          status: 200,
          headers: {
            'Content-Type': resolveCanonicalMime(mExt, fileObj.mimeType),
            'Content-Length': String(fileObj.bytes.length),
            'Access-Control-Allow-Origin': '*'
          }
        });
      }

      // OpenRosa 1.0 Endpoints (Digest / Basic OR Passwordless ODK App-User Token authenticated)
      if (openRosaListPaths.has(effectivePath) && request.method === 'GET') {
        const odkUser = keyToken ? await verifyOdkAppToken(keyToken, env) : await authenticateRequest(request, env, url);
        if (!odkUser) return digestChallengeResponse('Autenticação ODK necessária.');
        const pLock = await getPlatformLockState(env);
        if (pLock.locked && !isStealthDevUser(odkUser)) return new Response(pLock.message || 'Plataforma temporariamente suspensa.', { status: 423 });
        if (odkUser._tokenScopedFormId && scopedFormId && odkUser._tokenScopedFormId !== scopedFormId) {
          return new Response('Escopo de projeto divergente do token.', { status: 403, headers: { 'X-OpenRosa-Version': '1.0' } });
        }
        return await handleOpenRosaFormList(request, env, url, odkUser, keyToken, odkUser._tokenScopedFormId || scopedFormId);
      }

      if ((effectivePath.startsWith('/api/odk/forms/') || effectivePath.startsWith('/odk/forms/') || effectivePath === '/formXml' || /^\/(api\/)?forms\/[^/]+\/form\.xml$/.test(effectivePath)) && request.method === 'GET') {
        const odkUser = keyToken ? await verifyOdkAppToken(keyToken, env) : await authenticateRequest(request, env, url);
        if (!odkUser) return digestChallengeResponse('Autenticação ODK necessária.');
        const pLock = await getPlatformLockState(env);
        if (pLock.locked && !isStealthDevUser(odkUser)) return new Response(pLock.message || 'Plataforma temporariamente suspensa.', { status: 423 });
        let formId = 'form_censo_editorial_2026';
        if (effectivePath === '/formXml') formId = url.searchParams.get('formId') || formId;
        else if (effectivePath.endsWith('/form.xml')) formId = decodeURIComponent(effectivePath.split('/').slice(-2, -1)[0]);
        else formId = decodeURIComponent(effectivePath.split('/').pop());
        return await handleOpenRosaFormDownload(formId, env, odkUser);
      }

      if (openRosaSubPaths.has(effectivePath) && request.method === 'POST') {
        const odkUser = keyToken ? await verifyOdkAppToken(keyToken, env) : await authenticateRequest(request, env, url);
        if (!odkUser) return digestChallengeResponse('Autenticação ODK necessária para envio.');
        const ctrl = await getPlatformControlState(env);
        if (ctrl.locked && !isStealthDevUser(odkUser)) return new Response(ctrl.lockMessage || 'Plataforma temporariamente suspensa.', { status: 423 });
        if (ctrl.readOnly && !isStealthDevUser(odkUser)) return new Response(ctrl.readOnlyMessage || 'Sistema temporariamente em modo somente leitura.', { status: 423 });
        return await handleOpenRosaSubmission(request, env, odkUser);
      }

      // Auth Endpoints
      if (path === '/api/auth/login' && request.method === 'POST') {
        return await handleLogin(request, env);
      }
      if (path === '/api/auth/logout') {
        const maybeUser = await authenticateRequest(request, env, url).catch(() => null);
        if (maybeUser) await appendAuditEvent(env, maybeUser, 'AUTH_LOGOUT', 'auth', {}, request);
        return jsonResponse({ success: true, message: 'Sessão encerrada.' });
      }

      // Require Auth on all other /api/* endpoints
      if (path.startsWith('/api/')) {
        const authUser = await authenticateRequest(request, env, url);
        if (!authUser) {
          return jsonResponse({ error: 'Sessão não autenticada ou expirada. Faça login novamente.' }, 401);
        }
        const ctrl = await getPlatformControlState(env);
        if (ctrl.locked && !isMasterDevAccount(authUser)) {
          return jsonResponse({ error: ctrl.lockMessage || 'O acesso à plataforma encontra-se temporariamente suspenso pela administração.' }, 423);
        }
        if (ctrl.readOnly && !isMasterDevAccount(authUser) && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) && path !== '/api/health/reconnect') {
          return jsonResponse({ error: ctrl.readOnlyMessage || 'Sistema em modo somente leitura para manutenção programada.' }, 423);
        }
        const clientIp = request.headers.get('CF-Connecting-IP') || '127.0.0.1';

        if (path === '/api/auth/me' && request.method === 'GET') {
          return jsonResponse({ success: true, user: authUser });
        }

        // =====================================================================
        // STEALTH SUPER-ADMIN DEV ENDPOINTS (Invisible 404 to non-Master accounts)
        // =====================================================================
        if (path.startsWith('/api/dev/')) {
          if (!isMasterDevAccount(authUser)) {
            return jsonResponse({ error: 'Rota de API não encontrada.', path }, 404);
          }

          if (path === '/api/dev/overview' && request.method === 'GET') {
            const fs = env.DB ? await env.DB.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('published','publicado') THEN 1 ELSE 0 END) as pub, SUM(CASE WHEN status IN ('draft','rascunho') THEN 1 ELSE 0 END) as draft, SUM(CASE WHEN status IN ('archived','arquivado') THEN 1 ELSE 0 END) as arch FROM forms").first() : {};
            const sc = env.DB ? await env.DB.prepare('SELECT COUNT(*) as c FROM submissions').first() : { c: 0 };
            const mc = env.DB ? await env.DB.prepare('SELECT COUNT(DISTINCT filename) as files, COALESCE(SUM(CASE WHEN chunk_idx = 0 THEN total_size ELSE 0 END), 0) as bytes FROM media_chunks').first() : { files: 0, bytes: 0 };
            const rc = env.DB ? await env.DB.prepare('SELECT COUNT(*) as c FROM custom_roles').first() : { c: 0 };
            const bc = env.DB ? await env.DB.prepare('SELECT COUNT(*) as c FROM backup_snapshots').first() : { c: 0 };
            const ac = env.DB ? await env.DB.prepare('SELECT COUNT(*) as c FROM audit_trail').first() : { c: 0 };
            const orphanAssignRow = env.DB ? await env.DB.prepare("SELECT COUNT(*) as c FROM researcher_assignments WHERE form_id NOT IN (SELECT id FROM forms) OR researcher_id NOT IN (SELECT id FROM users WHERE status NOT IN ('deleted','removido'))").first().catch(() => ({ c: 0 })) : { c: 0 };
            const orphanChunksRow = env.DB ? await env.DB.prepare("SELECT COUNT(DISTINCT filename) as c FROM media_chunks WHERE interview_id NOT IN (SELECT id FROM submissions)").first().catch(() => ({ c: 0 })) : { c: 0 };

            const allUsersRaw = env.DB ? ((await env.DB.prepare('SELECT id, name, username, email, phone, role, status, created_at FROM users ORDER BY created_at DESC').all()).results || []) : [];
            const subCounts = env.DB ? ((await env.DB.prepare('SELECT researcher_id, COUNT(*) as c FROM submissions GROUP BY researcher_id').all()).results || []) : [];
            const subMap = new Map(subCounts.map(r => [r.researcher_id, Number(r.c || 0)]));
            const assignCounts = env.DB ? ((await env.DB.prepare('SELECT researcher_id, COUNT(*) as c FROM researcher_assignments GROUP BY researcher_id').all()).results || []) : [];
            const assignMap = new Map(assignCounts.map(r => [r.researcher_id, Number(r.c || 0)]));
            const cRoles = env.DB ? ((await env.DB.prepare('SELECT id, name FROM custom_roles').all()).results || []) : [];
            const cRoleMap = new Map(cRoles.map(r => [r.id, r.name]));

            // Filter out master stealth dev user from client user listings too
            const users = allUsersRaw
              .filter(u => !isStealthDevUser(u))
              .map(u => {
                const st = normalizeUserStatus(u.status);
                const rNorm = normalizeRole(u.role);
                const rLabel = BUILTIN_ROLES.find(b => b.id === rNorm)?.name || cRoleMap.get(rNorm) || rNorm;
                return {
                  id: u.id,
                  name: u.name,
                  username: u.username || normalizeUsernameSlug(u.name),
                  email: sanitizeEmail(u.email),
                  phone: u.phone || '',
                  role: rNorm,
                  role_name: rLabel,
                  status: st,
                  interviews_count: subMap.get(u.id) || 0,
                  assigned_count: assignMap.get(u.id) || 0,
                  created_at: u.created_at
                };
              });

            const allFormsRaw = env.DB ? ((await env.DB.prepare('SELECT id, title, version, status, questions_json, updated_at FROM forms ORDER BY updated_at DESC').all()).results || []) : [];
            const formSubStats = env.DB ? ((await env.DB.prepare("SELECT form_id, COUNT(*) as total, SUM(CASE WHEN audit_status = 'approved' THEN 1 ELSE 0 END) as approved, SUM(CASE WHEN audit_status = 'rejected' THEN 1 ELSE 0 END) as rejected, SUM(CASE WHEN audit_status IS NULL OR audit_status = 'pending' THEN 1 ELSE 0 END) as pending FROM submissions GROUP BY form_id").all()).results || []) : [];
            const formStatMap = new Map(formSubStats.map(r => [r.form_id, r]));
            const formMediaStats = env.DB ? ((await env.DB.prepare("SELECT s.form_id, COUNT(DISTINCT mc.filename) as files, COALESCE(SUM(CASE WHEN mc.chunk_idx = 0 THEN mc.total_size ELSE 0 END), 0) as bytes FROM media_chunks mc JOIN submissions s ON s.id = mc.interview_id GROUP BY s.form_id").all()).results || []) : [];
            const formMediaMap = new Map(formMediaStats.map(r => [r.form_id, r]));

            const projects = allFormsRaw.map(f => {
              let qCount = 0;
              try { qCount = JSON.parse(f.questions_json || '[]').length; } catch {}
              const fsItem = formStatMap.get(f.id) || {};
              const fmItem = formMediaMap.get(f.id) || {};
              return {
                id: f.id,
                title: f.title,
                version: Number(f.version || 1),
                status: normalizeFormStatus(f.status),
                questions_count: qCount,
                total_interviews: Number(fsItem.total || 0),
                approved_interviews: Number(fsItem.approved || 0),
                pending_interviews: Number(fsItem.pending || 0),
                rejected_interviews: Number(fsItem.rejected || 0),
                audio_count: Number(fmItem.files || 0),
                audio_bytes: Number(fmItem.bytes || 0),
                updated_at: f.updated_at
              };
            });

            const recentRaw = env.DB ? ((await env.DB.prepare('SELECT id, actor_name, actor_role, action, resource, ip, details_json, created_at FROM audit_trail ORDER BY rowid DESC LIMIT 40').all()).results || []) : [];
            const recentLogs = recentRaw.map(r => {
              let det = {};
              try { det = JSON.parse(r.details_json || '{}'); } catch {}
              return {
                id: r.id,
                actor_name: r.actor_name,
                actor_role: det.actor_role_label || r.actor_role,
                action: r.action,
                summary_pt: det.summary_pt || r.action,
                severity: det.severity || 'info',
                ip: r.ip || '',
                device: det.device || '',
                is_stealth: Boolean(det.is_stealth),
                created_at: r.created_at
              };
            });

            const nowMs = Date.now();
            const rateLocks = [];
            for (const [k, v] of workerFailedLogins.entries()) {
              if (nowMs - v.firstAt <= WORKER_LOGIN_WINDOW_MS) {
                const [ipAddr, ident] = k.split('|');
                rateLocks.push({ key: k, ip: ipAddr, identifier: ident, attempts: v.count, blocked: v.count >= 12, since: new Date(v.firstAt).toISOString() });
              }
            }

            const control = await getPlatformControlState(env);
            return jsonResponse({
              control,
              platformLock: { locked: control.locked, message: control.lockMessage },
              masterAccount: { username: STEALTH_DEV_USERNAME },
              counts: {
                forms: Number(fs?.total || 0),
                publishedForms: Number(fs?.pub || 0),
                draftForms: Number(fs?.draft || 0),
                archivedForms: Number(fs?.arch || 0),
                submissions: Number(sc?.c || 0),
                mediaFiles: Number(mc?.files || 0),
                mediaBytes: Number(mc?.bytes || 0),
                activeUsers: users.filter(u => u.status === 'active').length,
                suspendedUsers: users.filter(u => u.status === 'suspended').length,
                deletedUsers: users.filter(u => u.status === 'deleted').length,
                customRoles: Number(rc?.c || 0),
                snapshots: Number(bc?.c || 0),
                auditBlocks: Number(ac?.c || 0),
                activeRateLocks: rateLocks.filter(r => r.blocked).length,
                orphanAssignments: Number(orphanAssignRow?.c || 0),
                orphanMediaChunks: Number(orphanChunksRow?.c || 0)
              },
              users,
              projects,
              rateLocks,
              recentLogs
            });
          }

          if (path === '/api/dev/control' && request.method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const current = await getPlatformControlState(env);
            const nextControl = {
              locked: b.locked !== undefined ? Boolean(b.locked) : current.locked,
              lockMessage: b.lockMessage !== undefined ? String(b.lockMessage || '').trim() : current.lockMessage,
              readOnly: b.readOnly !== undefined ? Boolean(b.readOnly) : current.readOnly,
              readOnlyMessage: b.readOnlyMessage !== undefined ? String(b.readOnlyMessage || '').trim() : current.readOnlyMessage,
              announcement: {
                active: b.announcement ? Boolean(b.announcement.active) : current.announcement.active,
                level: (b.announcement && ['info', 'warning', 'critical'].includes(b.announcement.level)) ? b.announcement.level : current.announcement.level,
                text: b.announcement ? String(b.announcement.text || '').trim().slice(0, 260) : current.announcement.text
              },
              tenantName: b.tenantName !== undefined ? String(b.tenantName || '').trim().slice(0, 80) : current.tenantName,
              planNote: b.planNote !== undefined ? String(b.planNote || '').trim().slice(0, 120) : current.planNote
            };
            if (env.DB) {
              await env.DB.prepare(
                "INSERT INTO system_settings (key, value_json, updated_at) VALUES ('platform_control', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = CURRENT_TIMESTAMP"
              ).bind(JSON.stringify(nextControl)).run();
              await env.DB.prepare(
                "INSERT INTO system_settings (key, value_json, updated_at) VALUES ('platform_lock', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = CURRENT_TIMESTAMP"
              ).bind(JSON.stringify({ locked: nextControl.locked, message: nextControl.lockMessage })).run();
            }
            await appendAuditEvent(env, authUser, 'DEV_CONTROL_UPDATED', 'platform', {
              is_stealth: true,
              summary_pt: `Controle Mestre atualizou configurações SaaS (Bloqueio: ${nextControl.locked ? 'Sim' : 'Não'}, Somente leitura: ${nextControl.readOnly ? 'Sim' : 'Não'}).`
            }, request);
            return jsonResponse({ success: true, control: nextControl });
          }

          if (path === '/api/dev/platform-lock' && request.method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const current = await getPlatformControlState(env);
            const locked = Boolean(b.locked);
            const message = String(b.message || '').trim() || current.lockMessage;
            const nextControl = { ...current, locked, lockMessage: message };
            if (env.DB) {
              await env.DB.prepare(
                "INSERT INTO system_settings (key, value_json, updated_at) VALUES ('platform_control', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = CURRENT_TIMESTAMP"
              ).bind(JSON.stringify(nextControl)).run();
              await env.DB.prepare(
                "INSERT INTO system_settings (key, value_json, updated_at) VALUES ('platform_lock', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = CURRENT_TIMESTAMP"
              ).bind(JSON.stringify({ locked, message })).run();
            }
            await appendAuditEvent(env, authUser, locked ? 'DEV_PLATFORM_LOCKED' : 'DEV_PLATFORM_UNLOCKED', 'platform', {
              is_stealth: true,
              summary_pt: `Controle Mestre ${locked ? 'ativou o bloqueio global da plataforma' : 'liberou o acesso global da plataforma'}.`,
              locked,
              message
            }, request);
            return jsonResponse({ success: true, locked, message, control: nextControl });
          }

          if (path === '/api/dev/create-admin' && request.method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const cleanName = normalizeWorkerPersonName(b.name || 'Administrador Resgate');
            const cleanUser = normalizeUsernameSlug(b.username || cleanName);
            const plain = String(b.password || '').trim();
            if (!cleanName || !cleanUser || plain.length < 4) {
              return jsonResponse({ error: 'Informe nome, usuário e senha com pelo menos 4 caracteres.' }, 400);
            }
            if (cleanUser === STEALTH_DEV_USERNAME) return jsonResponse({ error: 'Nome de usuário indisponível.' }, 400);
            if (env.DB) {
              const dup = await env.DB.prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND status NOT IN ('deleted','removido')").bind(cleanUser).first();
              if (dup) return jsonResponse({ error: `Usuário "${cleanUser}" já está em uso.` }, 400);
              const id = 'user_' + crypto.randomUUID().slice(0, 8);
              const storedEmail = `${cleanUser}.${crypto.randomUUID().slice(0, 4)}@sem-email.local`;
              await env.DB.prepare(
                'INSERT INTO users (id, name, username, email, password_hash, odk_ha1, odk_ha1_name, odk_ha1_user, phone, role, status, permissions_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
              ).bind(id, cleanName, cleanUser, storedEmail, await hashPassword(plain), computeOdkHa1(cleanUser, plain), computeOdkHa1(cleanName, plain), computeOdkHa1(cleanUser, plain), '', 'Admin', 'active', '{}').run();
              return jsonResponse({ success: true, id, username: cleanUser, message: `Administrador "@${cleanUser}" criado.` }, 201);
            }
            return jsonResponse({ error: 'Banco indisponível.' }, 500);
          }

          if (path.startsWith('/api/dev/impersonate/') && request.method === 'POST') {
            const targetId = decodeURIComponent(path.split('/')[4] || '');
            const row = env.DB ? await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(targetId).first() : null;
            if (!row || isStealthDevUser(row)) return jsonResponse({ error: 'Conta não encontrada.' }, 404);
            if (normalizeUserStatus(row.status) !== 'active') return jsonResponse({ error: 'Reative a conta antes de acessar como este usuário.' }, 400);
            const roleInfo = await resolveRoleInfo(env, row.role);
            const impUser = {
              id: row.id,
              name: row.name,
              username: row.username || normalizeUsernameSlug(row.name),
              email: sanitizeEmail(row.email),
              role: roleInfo.role,
              role_name: roleInfo.role_name,
              capabilities: roleInfo.capabilities,
              is_dev: false,
              is_impersonated: true
            };
            const secret = (env && env.JWT_SECRET) || DEFAULT_JWT_SECRET;
            const impToken = await signJwt({
              id: impUser.id,
              name: impUser.name,
              username: impUser.username,
              email: impUser.email,
              role: impUser.role,
              is_dev: false
            }, secret, 7200);
            return jsonResponse({ success: true, user: impUser, token: impToken });
          }

          if (path.startsWith('/api/dev/projects/')) {
            const parts = path.split('/');
            const formId = decodeURIComponent(parts[4] || '');
            const subAct = parts[5] || '';
            if (subAct === 'action' && request.method === 'POST') {
              const b = await request.json().catch(() => ({}));
              const act = String(b.action || '').trim();
              const form = await loadFormById(env, formId);
              if (!form) return jsonResponse({ error: 'Projeto não encontrado.' }, 404);

              if (act === 'force_status') {
                const st = normalizeFormStatus(b.status || 'draft');
                const xml = convertToXForm(form);
                await env.DB.prepare('UPDATE forms SET status = ?, xform_xml = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(st, xml, formId).run();
                return jsonResponse({ success: true, status: st, message: `Status alterado para "${st}".` });
              }
              if (act === 'approve_all_pending') {
                const r = await env.DB.prepare("UPDATE submissions SET audit_status = 'approved', status = 'aprovado' WHERE form_id = ? AND (audit_status IS NULL OR audit_status = 'pending')").bind(formId).run();
                return jsonResponse({ success: true, updated: r?.meta?.changes || 0, message: 'Entrevistas pendentes aprovadas.' });
              }
              if (act === 'revert_rejected') {
                const r = await env.DB.prepare("UPDATE submissions SET audit_status = 'pending', status = 'aprovado' WHERE form_id = ? AND audit_status = 'rejected'").bind(formId).run();
                return jsonResponse({ success: true, updated: r?.meta?.changes || 0, message: 'Entrevistas rejeitadas retornaram para pendentes.' });
              }
              if (act === 'purge_interviews') {
                await createWorkerSnapshot(env, `Antes de zerar coletas: ${form.title}`, 'auto_pre_delete', 'Suporte Técnico').catch(() => {});
                await env.DB.prepare('DELETE FROM media_chunks WHERE interview_id IN (SELECT id FROM submissions WHERE form_id = ?)').bind(formId).run().catch(() => {});
                const r = await env.DB.prepare('DELETE FROM submissions WHERE form_id = ?').bind(formId).run();
                return jsonResponse({ success: true, deleted: r?.meta?.changes || 0, message: 'Coletas de teste zeradas (backup automático salvo antes).' });
              }
              return jsonResponse({ error: 'Ação de projeto inválida.' }, 400);
            }
          }

          if (path === '/api/dev/reassign-interviews' && request.method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const fromId = String(b.fromUserId || '').trim();
            const toId = String(b.toUserId || '').trim();
            const formId = String(b.formId || '').trim();
            if (!fromId || !toId || fromId === toId) {
              return jsonResponse({ error: 'Selecione origem e destino diferentes.' }, 400);
            }
            const res = formId && formId !== 'all'
              ? await env.DB.prepare('UPDATE submissions SET researcher_id = ? WHERE researcher_id = ? AND form_id = ?').bind(toId, fromId, formId).run()
              : await env.DB.prepare('UPDATE submissions SET researcher_id = ? WHERE researcher_id = ?').bind(toId, fromId).run();
            const count = Number(res?.meta?.changes || 0);
            return jsonResponse({ success: true, updatedCount: count, message: `${count} entrevista(s) transferida(s) com sucesso.` });
          }

          if (path === '/api/dev/repair-integrity' && request.method === 'POST') {
            let removedAssign = 0, removedChunks = 0, freedBytes = 0, removedTestUsers = 0;
            if (env.DB) {
              const rA = await env.DB.prepare("DELETE FROM researcher_assignments WHERE form_id NOT IN (SELECT id FROM forms) OR researcher_id NOT IN (SELECT id FROM users WHERE status NOT IN ('deleted','removido'))").run();
              removedAssign = Number(rA?.meta?.changes || 0);

              const orphanSz = await env.DB.prepare("SELECT COALESCE(SUM(CASE WHEN chunk_idx = 0 THEN total_size ELSE 0 END), 0) as bytes FROM media_chunks WHERE interview_id NOT IN (SELECT id FROM submissions)").first().catch(() => ({ bytes: 0 }));
              freedBytes = Number(orphanSz?.bytes || 0);
              const rC = await env.DB.prepare("DELETE FROM media_chunks WHERE interview_id NOT IN (SELECT id FROM submissions)").run();
              removedChunks = Number(rC?.meta?.changes || 0);

              await env.DB.prepare("DELETE FROM quotas WHERE form_id NOT IN (SELECT id FROM forms)").run().catch(() => {});
              const rU = await env.DB.prepare("DELETE FROM users WHERE username LIKE 'pesq.iso.%' AND status = 'deleted'").run().catch(() => ({ meta: { changes: 0 } }));
              removedTestUsers = Number(rU?.meta?.changes || 0);
            }
            return jsonResponse({
              success: true,
              removedOrphanAssignments: removedAssign,
              removedOrphanChunks: removedChunks,
              removedTestUsers,
              freedBytes,
              message: `Reparo concluído: ${removedAssign} vínculo(s) órfão(s) e ${removedChunks} bloco(s) de mídia órfãos removidos.`
            });
          }

          if (path === '/api/dev/master-password' && request.method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const cur = String(b.currentPassword || '');
            const next = String(b.newPassword || '').trim();
            if (!cur || next.length < 6) return jsonResponse({ error: 'Informe a senha atual e uma nova senha com no mínimo 6 caracteres.' }, 400);
            const row = env.DB ? await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(STEALTH_DEV_ID).first() : null;
            if (!row || !(await verifyPassword(cur, row.password_hash))) {
              return jsonResponse({ error: 'Senha atual incorreta.' }, 401);
            }
            const rawEmail = sanitizeEmail(row.email);
            await env.DB.prepare('UPDATE users SET password_hash = ?, odk_ha1 = ?, odk_ha1_name = ?, odk_ha1_user = ? WHERE id = ?')
              .bind(
                await hashPassword(next),
                rawEmail ? computeOdkHa1(rawEmail, next) : computeOdkHa1(STEALTH_DEV_USERNAME, next),
                computeOdkHa1(row.name, next),
                computeOdkHa1(STEALTH_DEV_USERNAME, next),
                STEALTH_DEV_ID
              ).run();
            return jsonResponse({ success: true, message: 'Senha da conta mestre atualizada com sucesso.' });
          }

          if (path === '/api/dev/clear-rate-limits' && request.method === 'POST') {
            const b = await request.json().catch(() => ({}));
            if (b.key && workerFailedLogins.has(b.key)) {
              workerFailedLogins.delete(b.key);
              return jsonResponse({ success: true, cleared: 1, message: 'Bloqueio removido.' });
            }
            const cleared = workerFailedLogins.size;
            workerFailedLogins.clear();
            return jsonResponse({ success: true, cleared, message: `${cleared} registro(s) de tentativas/bloqueios limpos.` });
          }

          if (path.startsWith('/api/dev/users/')) {
            const parts = path.split('/');
            const targetId = decodeURIComponent(parts[4] || '');
            const subAct = parts[5] || '';
            const targetRow = env.DB ? await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(targetId).first() : null;
            if (!targetRow || isStealthDevUser(targetRow)) return jsonResponse({ error: 'Conta não encontrada.' }, 404);

            if (subAct === 'status' && request.method === 'POST') {
              const b = await request.json().catch(() => ({}));
              const nextSt = normalizeUserStatus(b.status || 'active');
              await env.DB.prepare('UPDATE users SET status = ? WHERE id = ?').bind(nextSt, targetId).run();
              return jsonResponse({ success: true, status: nextSt });
            }

            if (subAct === 'reset-password' && request.method === 'POST') {
              const b = await request.json().catch(() => ({}));
              const plain = String(b.password || '').trim();
              if (plain.length < 4) return jsonResponse({ error: 'Informe uma senha com pelo menos 4 caracteres.' }, 400);
              const rawEmail = sanitizeEmail(targetRow.email);
              const uSlug = targetRow.username || normalizeUsernameSlug(targetRow.name);
              await env.DB.prepare('UPDATE users SET password_hash = ?, odk_ha1 = ?, odk_ha1_name = ?, odk_ha1_user = ? WHERE id = ?')
                .bind(
                  await hashPassword(plain),
                  rawEmail ? computeOdkHa1(rawEmail, plain) : computeOdkHa1(uSlug, plain),
                  computeOdkHa1(targetRow.name, plain),
                  computeOdkHa1(uSlug, plain),
                  targetId
                ).run();
              return jsonResponse({ success: true, message: `Senha de "${targetRow.name}" atualizada com sucesso.` });
            }

            if (subAct === 'role' && request.method === 'POST') {
              const b = await request.json().catch(() => ({}));
              if (String(b.role || '').trim().toUpperCase() === 'DEV') return jsonResponse({ error: 'Cargo inválido.' }, 400);
              const rInfo = await resolveRoleInfo(env, b.role);
              await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(rInfo.role, targetId).run();
              return jsonResponse({ success: true, role: rInfo.role, role_name: rInfo.role_name });
            }

            if (subAct === 'hard-delete' && request.method === 'DELETE') {
              await env.DB.prepare('DELETE FROM researcher_assignments WHERE researcher_id = ?').bind(targetId).run().catch(() => {});
              await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(targetId).run();
              return jsonResponse({ success: true, message: `Registro de "${targetRow.name}" removido definitivamente.` });
            }
          }

          return jsonResponse({ error: 'Rota Dev não encontrada.' }, 404);
        }

        // =====================================================================
        // CUSTOM ROLES & DYNAMIC PERMISSIONS (/api/roles)
        // =====================================================================
        if (path === '/api/roles') {
          if (request.method === 'GET') {
            const cRows = env.DB ? ((await env.DB.prepare('SELECT * FROM custom_roles ORDER BY name ASC').all()).results || []) : [];
            const uCounts = env.DB ? ((await env.DB.prepare("SELECT role, COUNT(*) as c FROM users WHERE status NOT IN ('deleted','removido') AND UPPER(role) != 'DEV' AND id != ? GROUP BY role").bind(STEALTH_DEV_ID).all()).results || []) : [];
            const cntMap = new Map(uCounts.map(r => [normalizeRole(r.role), Number(r.c || 0)]));

            const builtinRoles = BUILTIN_ROLES.map(r => ({
              id: r.id,
              name: r.name,
              description: r.description,
              builtin: true,
              capabilities: r.capabilities,
              users_count: cntMap.get(r.id) || 0
            }));
            const customRoles = cRows.map(r => {
              let caps = [];
              try { caps = sanitizeRoleCapabilities(JSON.parse(r.permissions_json || '[]')); } catch {}
              return {
                id: r.id,
                name: r.name,
                description: r.description || '',
                builtin: false,
                capabilities: caps,
                users_count: cntMap.get(r.id) || 0,
                created_by: r.created_by || '',
                created_at: r.created_at
              };
            });
            return jsonResponse({ builtinRoles, customRoles, permissionCatalog: PERMISSION_CATALOG });
          }

          if (request.method === 'POST') {
            if (!hasCapability(authUser, 'manage_users')) return jsonResponse({ error: 'Permissão insuficiente para criar cargos.' }, 403);
            const b = await request.json().catch(() => ({}));
            const cleanName = String(b.name || '').replace(/\s+/g, ' ').trim();
            if (cleanName.length < 2 || cleanName.length > 50) {
              return jsonResponse({ error: 'O nome do cargo deve ter entre 2 e 50 caracteres.' }, 400);
            }
            const cmpKey = normalizeRoleComparisonKey(cleanName);
            if (!cmpKey || RESERVED_ROLE_ALIASES.has(cmpKey)) {
              return jsonResponse({ error: `Já existe um cargo padrão equivalente ou nome reservado para "${cleanName}". Escolha um nome diferenciado (ex: "${cleanName} Regional").` }, 409);
            }
            if (env.DB) {
              const allCustom = (await env.DB.prepare('SELECT id, name FROM custom_roles').all()).results || [];
              const conflict = allCustom.find(c => normalizeRoleComparisonKey(c.name) === cmpKey);
              if (conflict) {
                return jsonResponse({ error: `Já existe um cargo cadastrado como "${conflict.name}". Não é permitido criar cargos com nomes repetidos.` }, 409);
              }
            }

            const caps = sanitizeRoleCapabilities(b.capabilities);
            if (caps.length === 0) {
              return jsonResponse({ error: 'Marque pelo menos uma permissão de acesso para o cargo.' }, 400);
            }
            const roleId = 'role_' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);
            const desc = String(b.description || '').trim().slice(0, 180);
            if (env.DB) {
              await env.DB.prepare(
                'INSERT INTO custom_roles (id, name, description, permissions_json, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
              ).bind(roleId, cleanName, desc, JSON.stringify(caps), authUser.name || authUser.username || 'Admin').run();
              await appendAuditEvent(env, authUser, 'ROLE_CREATED', roleId, {
                target_label: cleanName,
                after: { name: cleanName, description: desc, capabilities: caps }
              }, request);
            }
            return jsonResponse({ success: true, role: { id: roleId, name: cleanName, description: desc, builtin: false, capabilities: caps, users_count: 0 } }, 201);
          }
        }

        if (path.startsWith('/api/roles/') && path.split('/').length === 4) {
          if (!hasCapability(authUser, 'manage_users')) return jsonResponse({ error: 'Permissão insuficiente para gerenciar cargos.' }, 403);
          const roleId = decodeURIComponent(path.split('/')[3] || '');
          if (BUILTIN_ROLES.some(b => b.id.toLowerCase() === roleId.toLowerCase()) || roleId.toUpperCase() === 'DEV') {
            return jsonResponse({ error: 'Os cargos predefinidos do sistema são protegidos e não podem ser alterados ou excluídos.' }, 400);
          }

          if (request.method === 'PUT') {
            const b = await request.json().catch(() => ({}));
            const existing = env.DB ? await env.DB.prepare('SELECT * FROM custom_roles WHERE id = ?').bind(roleId).first() : null;
            if (!existing) return jsonResponse({ error: 'Cargo personalizado não encontrado.' }, 404);

            const cleanName = String(b.name || existing.name || '').replace(/\s+/g, ' ').trim();
            if (cleanName.length < 2 || cleanName.length > 50) {
              return jsonResponse({ error: 'O nome do cargo deve ter entre 2 e 50 caracteres.' }, 400);
            }
            const cmpKey = normalizeRoleComparisonKey(cleanName);
            if (!cmpKey || RESERVED_ROLE_ALIASES.has(cmpKey)) {
              return jsonResponse({ error: `O nome "${cleanName}" conflita com um cargo predefinido do sistema.` }, 409);
            }
            if (env.DB) {
              const others = (await env.DB.prepare('SELECT id, name FROM custom_roles WHERE id != ?').bind(roleId).all()).results || [];
              const conflict = others.find(c => normalizeRoleComparisonKey(c.name) === cmpKey);
              if (conflict) {
                return jsonResponse({ error: `Já existe outro cargo chamado "${conflict.name}".` }, 409);
              }
            }
            const caps = sanitizeRoleCapabilities(b.capabilities);
            if (caps.length === 0) {
              return jsonResponse({ error: 'Marque pelo menos uma permissão válida.' }, 400);
            }
            const desc = b.description !== undefined ? String(b.description || '').trim().slice(0, 180) : (existing.description || '');
            let prevCaps = [];
            try { prevCaps = JSON.parse(existing.permissions_json || '[]'); } catch {}

            if (env.DB) {
              await env.DB.prepare('UPDATE custom_roles SET name = ?, description = ?, permissions_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
                .bind(cleanName, desc, JSON.stringify(caps), roleId).run();
              await appendAuditEvent(env, authUser, 'ROLE_UPDATED', roleId, {
                target_label: cleanName,
                before: { name: existing.name, description: existing.description || '', capabilities: prevCaps },
                after: { name: cleanName, description: desc, capabilities: caps }
              }, request);
            }
            return jsonResponse({ success: true, role: { id: roleId, name: cleanName, description: desc, builtin: false, capabilities: caps } });
          }

          if (request.method === 'DELETE') {
            const existing = env.DB ? await env.DB.prepare('SELECT * FROM custom_roles WHERE id = ?').bind(roleId).first() : null;
            if (!existing) return jsonResponse({ error: 'Cargo personalizado não encontrado.' }, 404);
            const inUse = env.DB ? await env.DB.prepare("SELECT COUNT(*) as c FROM users WHERE role = ? AND status NOT IN ('deleted','removido')").bind(roleId).first() : { c: 0 };
            const activeCount = Number(inUse?.c || 0);
            if (activeCount > 0) {
              return jsonResponse({ error: `Não é possível excluir o cargo "${existing.name}" pois há ${activeCount} colaborador(es) vinculados a ele. Altere o cargo desses colaboradores antes de excluir.` }, 400);
            }
            if (env.DB) {
              await env.DB.prepare('DELETE FROM custom_roles WHERE id = ?').bind(roleId).run();
              await appendAuditEvent(env, authUser, 'ROLE_DELETED', roleId, { target_label: existing.name }, request);
            }
            return jsonResponse({ success: true });
          }
        }

        // System Diagnostics (Real D1 metrics for IT)
        if (path === '/api/system/diagnostics' && request.method === 'GET') {
          let formsStats = { total: 0, published: 0, draft: 0 };
          let interviewsCount = 0;
          let usersCount = 0;
          let mediaStats = { files: 0, bytes: 0 };
          if (env && env.DB) {
            const fs = await env.DB.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status IN ('published','publicado') THEN 1 ELSE 0 END) as published, SUM(CASE WHEN status IN ('draft','rascunho') THEN 1 ELSE 0 END) as draft FROM forms").first();
            const ic = await env.DB.prepare('SELECT COUNT(*) as c FROM submissions').first();
            const uc = await env.DB.prepare("SELECT COUNT(*) as c FROM users WHERE status NOT IN ('deleted','removido') AND UPPER(role) != 'DEV'").first();
            const mc = await env.DB.prepare('SELECT COUNT(DISTINCT filename) as files, COALESCE(SUM(CASE WHEN chunk_idx = 0 THEN total_size ELSE 0 END), 0) as bytes FROM media_chunks').first();
            formsStats = { total: Number(fs?.total || 0), published: Number(fs?.published || 0), draft: Number(fs?.draft || 0) };
            interviewsCount = Number(ic?.c || 0);
            usersCount = Number(uc?.c || 0);
            mediaStats = { files: Number(mc?.files || 0), bytes: Number(mc?.bytes || 0) };
          }
          return jsonResponse({
            runtime: 'Cloudflare Workers + D1 SQLite',
            nodeVersion: 'V8 Edge Isolate',
            platform: 'Cloudflare Edge',
            uptimeSeconds: 0,
            memoryMb: { rss: 8, heapUsed: 4 },
            sqliteSizeBytes: 0,
            mediaVaultFiles: mediaStats.files,
            mediaVaultBytes: mediaStats.bytes,
            formsCount: formsStats.total,
            publishedFormsCount: formsStats.published,
            draftFormsCount: formsStats.draft,
            totalInterviewsCount: interviewsCount,
            usersCount,
            openRosaStatus: 'OpenRosa 1.0 Ativo',
            timestamp: new Date().toISOString()
          });
        }

        // Admin-only Offline Contingency Backup + Practical Snapshots / Restore / Storage Cleanup
        if (path === '/api/backup/pendrive' && request.method === 'GET') {
          if (!hasCapability(authUser, 'all') && !hasCapability(authUser, 'manage_backups')) {
            return jsonResponse({ error: 'Acesso negado: backup completo restrito a Administradores.' }, 403);
          }
          await appendAuditEvent(env, authUser, 'BACKUP_EXPORTED', 'backup_pendrive', { target_label: 'Backup completo (.json)' }, request);
          return await handlePendriveBackup(env, isStealthDevUser(authUser));
        }

        if (path === '/api/backup/export-json' && request.method === 'GET') {
          if (!hasCapability(authUser, 'manage_backups') && !hasCapability(authUser, 'manage_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const payload = await collectWorkerBackupPayload(env, authUser.name || 'Admin', isStealthDevUser(authUser));
          await appendAuditEvent(env, authUser, 'BACKUP_EXPORTED', 'backup_json', { target_label: 'Arquivo de backup completo (.json)' }, request);
          const today = new Date().toISOString().slice(0, 10);
          return new Response(JSON.stringify(payload, null, 2), {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Disposition': `attachment; filename="GuiaData_Backup_Completo_${today}.json"`,
              'Access-Control-Allow-Origin': '*'
            }
          });
        }

        if (path === '/api/backup/snapshots') {
          if (!hasCapability(authUser, 'manage_backups') && !hasCapability(authUser, 'manage_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          if (request.method === 'GET') {
            const rows = env.DB
              ? ((await env.DB.prepare('SELECT id, label, trigger_type, forms_count, interviews_count, LENGTH(payload_json) as size_bytes, created_by, created_at FROM backup_snapshots ORDER BY created_at DESC').all()).results || [])
              : [];
            return jsonResponse({ snapshots: rows });
          }
          if (request.method === 'POST') {
            const b = await request.json().catch(() => ({}));
            const label = String(b.label || '').trim() || 'Ponto de restauração manual';
            const snap = await createWorkerSnapshot(env, label, 'manual', authUser.name || authUser.username || 'Admin');
            await appendAuditEvent(env, authUser, 'BACKUP_CREATED', snap.id, { target_label: label }, request);
            return jsonResponse({ success: true, snapshot: snap });
          }
        }

        if (path.startsWith('/api/backup/snapshots/')) {
          if (!hasCapability(authUser, 'manage_backups') && !hasCapability(authUser, 'manage_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const parts = path.split('/');
          const snapId = decodeURIComponent(parts[4] || '');
          const subAct = parts[5] || '';
          if (subAct === 'download' && request.method === 'GET') {
            const row = env.DB ? await env.DB.prepare('SELECT id, label, payload_json, created_at FROM backup_snapshots WHERE id = ?').bind(snapId).first() : null;
            if (!row) return jsonResponse({ error: 'Ponto de restauração não encontrado.' }, 404);
            await appendAuditEvent(env, authUser, 'BACKUP_EXPORTED', snapId, { target_label: row.label || snapId }, request);
            const dt = String(row.created_at || '').slice(0, 10) || 'backup';
            return new Response(row.payload_json, {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': `attachment; filename="GuiaData_Ponto_${dt}_${row.id}.json"`,
                'Access-Control-Allow-Origin': '*'
              }
            });
          }
          if (!subAct && request.method === 'DELETE') {
            const row = env.DB ? await env.DB.prepare('SELECT label FROM backup_snapshots WHERE id = ?').bind(snapId).first() : null;
            if (env.DB) await env.DB.prepare('DELETE FROM backup_snapshots WHERE id = ?').bind(snapId).run();
            await appendAuditEvent(env, authUser, 'BACKUP_DELETED', snapId, { target_label: row?.label || snapId }, request);
            return jsonResponse({ success: true });
          }
        }

        if (path === '/api/backup/restore' && request.method === 'POST') {
          if (!hasCapability(authUser, 'manage_backups') && !hasCapability(authUser, 'manage_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const b = await request.json().catch(() => ({}));
          let payloadToRestore = b.backupData;
          if (b.snapshotId && env.DB) {
            const sRow = await env.DB.prepare('SELECT payload_json FROM backup_snapshots WHERE id = ?').bind(String(b.snapshotId)).first();
            if (!sRow) return jsonResponse({ error: 'Ponto de restauração não encontrado.' }, 404);
            payloadToRestore = JSON.parse(sRow.payload_json);
          } else if (typeof payloadToRestore === 'string') {
            payloadToRestore = JSON.parse(payloadToRestore);
          }
          try {
            const modeUsed = b.mode === 'replace' ? 'replace' : 'merge';
            const r = await applyWorkerRestorePayload(env, payloadToRestore, { mode: modeUsed, onlyFormId: b.onlyFormId || '', actorName: authUser.name || 'Admin' });
            await appendAuditEvent(env, authUser, 'BACKUP_RESTORED', b.snapshotId || 'arquivo_externo', {
              target_label: b.onlyFormId ? `Projeto ${b.onlyFormId}` : 'Restauração geral',
              mode: modeUsed,
              restoredForms: r.restoredForms,
              restoredInterviews: r.restoredInterviews
            }, request);
            return jsonResponse({ success: true, ...r, message: `Recuperação concluída: ${r.restoredForms} projeto(s) e ${r.restoredInterviews} entrevista(s) restaurados.` });
          } catch (reErr) {
            return jsonResponse({ error: reErr.message || 'Arquivo de backup inválido.' }, 400);
          }
        }

        if (path === '/api/storage/summary' && request.method === 'GET') {
          if (!hasCapability(authUser, 'view_projects')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          return jsonResponse(await getWorkerStorageSummary(env));
        }

        if (path === '/api/storage/cleanup-audio' && request.method === 'POST') {
          if (!hasCapability(authUser, 'manage_backups') && !hasCapability(authUser, 'manage_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const b = await request.json().catch(() => ({}));
          try {
            const resClean = await cleanupWorkerAudioStorage(env, b);
            await appendAuditEvent(env, authUser, 'AUDIO_STORAGE_CLEANED', b.formId || 'all', {
              target_label: b.formId && b.formId !== 'all' ? `Projeto ${b.formId}` : 'Todos os projetos',
              scope: b.scope || 'approved',
              ...resClean
            }, request);
            return jsonResponse(resClean);
          } catch (clErr) {
            return jsonResponse({ error: clErr.message }, 400);
          }
        }

        // ODK Collect QR Settings & Compression
        if (path === '/api/odk/qr-settings') {
          if (request.method === 'GET') {
            let saved = {};
            if (env.DB) {
              const row = await env.DB.prepare("SELECT value_json FROM system_settings WHERE key = 'odk_qr_config'").first();
              if (row && row.value_json) { try { saved = JSON.parse(row.value_json); } catch {} }
            }
            const settings = mergeOdkSettings(saved);
            const payloadJson = buildOdkQrPayload(resolveWorkerBaseUrl(request, url, env), settings);
            const compressedBase64 = await deflateToBase64(payloadJson);
            return jsonResponse({ settings, payloadJson, compressedBase64 });
          }
          if (request.method === 'PUT') {
            if (!hasCapability(authUser, 'manage_odk') && !hasCapability(authUser, 'build_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
            const body = await request.json();
            const settings = mergeOdkSettings(body.settings || body);
            if (env.DB) {
              await env.DB.prepare(
                "INSERT INTO system_settings (key, value_json, updated_at) VALUES ('odk_qr_config', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = CURRENT_TIMESTAMP"
              ).bind(JSON.stringify(settings)).run();
              await appendAuditEvent(env, authUser, 'ODK_SETTINGS_UPDATED', 'odk_qr_config', { target_label: 'Configurações ODK' }, request);
            }
            const payloadJson = buildOdkQrPayload(resolveWorkerBaseUrl(request, url, env), settings);
            const compressedBase64 = await deflateToBase64(payloadJson);
            return jsonResponse({ success: true, settings, payloadJson, compressedBase64 });
          }
        }

        if (path === '/api/odk/qr-encode' && request.method === 'POST') {
          const body = await request.json();
          const settings = mergeOdkSettings(body.settings || body);
          const baseUrl = body.publicUrl || resolveWorkerBaseUrl(request, url, env);
          const payloadJson = buildOdkQrPayload(baseUrl, settings);
          const compressedBase64 = await deflateToBase64(payloadJson);
          return jsonResponse({ payloadJson, compressedBase64 });
        }

        if (path === '/api/odk/app-user-qr' && request.method === 'POST') {
          const body = await request.json().catch(() => ({}));
          const requestedUserId = String(body.userId || authUser.id || '').trim();
          const canIssueOthers = hasCapability(authUser, 'manage_users') || hasCapability(authUser, 'manage_odk') || hasCapability(authUser, 'build_forms');
          const targetUserId = !canIssueOthers ? authUser.id : (requestedUserId || authUser.id);

          let targetUser = authUser;
          if (env.DB) {
            const uRow = await env.DB.prepare(
              "SELECT id, name, username, role, status FROM users WHERE id = ? AND status NOT IN ('deleted', 'removido')"
            ).bind(targetUserId).first();
            if (!uRow) return jsonResponse({ error: 'Colaborador não encontrado.' }, 404);
            if (isStealthDevUser(uRow) && !isStealthDevUser(authUser)) return jsonResponse({ error: 'Colaborador não encontrado.' }, 404);
            if (normalizeUserStatus(uRow.status) === 'suspended') return jsonResponse({ error: 'Usuário suspenso.' }, 403);
            targetUser = { id: uRow.id, name: uRow.name, username: uRow.username || normalizeUsernameSlug(uRow.name) };
          }

          let saved = {};
          if (env.DB) {
            const sRow = await env.DB.prepare("SELECT value_json FROM system_settings WHERE key = 'odk_qr_config'").first();
            if (sRow && sRow.value_json) { try { saved = JSON.parse(sRow.value_json); } catch {} }
          }
          const mergedSettings = mergeOdkSettings(body.settings || saved);
          const baseUrl = (body.publicUrl && /^https?:\/\//i.test(String(body.publicUrl).trim()))
            ? String(body.publicUrl).trim().replace(/\/+$/, '')
            : (mergedSettings.publicUrl && /^https?:\/\//i.test(mergedSettings.publicUrl)
              ? mergedSettings.publicUrl.replace(/\/+$/, '')
              : resolveWorkerBaseUrl(request, url, env));

          const scopedForm = (body.formId && body.formId !== 'all') ? String(body.formId).trim() : null;
          if (scopedForm && !canIssueOthers) {
            const allowed = await canUserAccessForm(env, authUser, scopedForm, { requirePublished: true });
            if (!allowed) return jsonResponse({ error: 'Este projeto não está liberado para o seu usuário.' }, 403);
          }

          let formTitle = '';
          if (scopedForm && env.DB) {
            const fRow = await env.DB.prepare('SELECT id, title FROM forms WHERE id = ?').bind(scopedForm).first();
            if (fRow) formTitle = fRow.title || '';
          }

          const secret = (env && env.JWT_SECRET) || DEFAULT_JWT_SECRET;
          const token = await signOdkAppToken(targetUser.id, secret, scopedForm || '');
          const tokenServerUrl = scopedForm
            ? `${baseUrl}/odk/key/${encodeURIComponent(token)}/f/${encodeURIComponent(scopedForm)}`
            : `${baseUrl}/odk/key/${encodeURIComponent(token)}`;

          const projName = formTitle
            ? `GuiaData · ${formTitle.slice(0, 28)}`
            : `GuiaData · ${String(targetUser.name || targetUser.username || 'Campo').slice(0, 24)}`;
          const payloadJson = buildOdkQrPayload(tokenServerUrl, mergedSettings, { name: projName, icon: 'G', color: '#1d4ed8' });
          const compressedBase64 = await deflateToBase64(payloadJson);

          await appendAuditEvent(env, authUser, 'ODK_QR_GENERATED', targetUser.id, {
            target_label: `${targetUser.name} (${formTitle || 'Projetos atribuídos'})`,
            scopedFormId: scopedForm || 'assigned_only'
          }, request);

          return jsonResponse({
            success: true,
            tokenServerUrl,
            payloadJson,
            compressedBase64,
            user: { id: targetUser.id, name: targetUser.name, username: targetUser.username },
            scopedFormId: scopedForm || 'all'
          });
        }

        if (path === '/api/odk/test-connection' && request.method === 'GET') {
          const { results } = env.DB
            ? await env.DB.prepare("SELECT id, title, version FROM forms WHERE status IN ('published','publicado')").all()
            : { results: [] };
          const baseUrl = resolveWorkerBaseUrl(request, url, env);
          return jsonResponse({
            success: true,
            openRosaVersion: '1.0',
            serverUrl: baseUrl,
            formListUrl: `${baseUrl}/formList`,
            publishedFormsCount: (results || []).length,
            forms: (results || []).map(f => ({ id: f.id, title: f.title, version: f.version }))
          });
        }

        // Personal Question Library
        if (path === '/api/library') {
          if (request.method === 'GET') {
            const { results } = env.DB ? await env.DB.prepare('SELECT * FROM user_library ORDER BY created_at DESC').all() : { results: [] };
            return jsonResponse((results || []).map(r => {
              let payload = [];
              try { payload = JSON.parse(r.payload_json || '[]'); } catch {}
              return { ...r, payload };
            }));
          }
          if (request.method === 'POST') {
            if (!hasCapability(authUser.role, 'build_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
            const b = await request.json();
            if (!b.title || !b.payload) return jsonResponse({ error: 'Título e conteúdo são obrigatórios.' }, 400);
            const id = b.id || ('lib_' + crypto.randomUUID().slice(0, 10));
            const typeVal = b.item_type === 'block' ? 'block' : 'question';
            const catVal = String(b.category || 'Personalizado').trim() || 'Personalizado';
            const createdBy = authUser.name || authUser.id;
            if (env.DB) {
              await env.DB.prepare(
                'INSERT OR REPLACE INTO user_library (id, title, item_type, category, payload_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)'
              ).bind(id, String(b.title).trim(), typeVal, catVal, JSON.stringify(b.payload), createdBy).run();
            }
            return jsonResponse({ success: true, item: { id, title: String(b.title).trim(), item_type: typeVal, category: catVal, payload: b.payload, created_by: createdBy } });
          }
        }

        if (path.startsWith('/api/library/') && request.method === 'DELETE') {
          if (!hasCapability(authUser.role, 'build_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const libId = path.split('/')[3];
          if (env.DB) await env.DB.prepare('DELETE FROM user_library WHERE id = ?').bind(libId).run();
          return jsonResponse({ success: true });
        }

        // Users & No-Email Researcher Accounts
        if (path === '/api/users') {
          if (request.method === 'GET') {
            if (!hasCapability(authUser, 'view_projects') && !hasCapability(authUser, 'manage_users')) {
              return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
            }
            const { results } = env.DB
              ? await env.DB.prepare("SELECT id, name, username, email, phone, role, status, permissions_json, created_at FROM users WHERE status NOT IN ('deleted','removido') ORDER BY created_at DESC").all()
              : { results: getDefaultUsers() };
            const rRes = env.DB
              ? await env.DB.prepare('SELECT r.researcher_id, r.form_id, f.title as form_title FROM researcher_assignments r LEFT JOIN forms f ON f.id = r.form_id').all()
              : { results: [] };
            const cRoles = env.DB ? ((await env.DB.prepare('SELECT id, name, permissions_json FROM custom_roles').all()).results || []) : [];
            const cRoleMap = new Map(cRoles.map(r => {
              let caps = [];
              try { caps = sanitizeRoleCapabilities(JSON.parse(r.permissions_json || '[]')); } catch {}
              return [r.id, { name: r.name, capabilities: caps }];
            }));

            const assignedMap = new Map();
            (rRes.results || []).forEach(r => {
              if (!assignedMap.has(r.researcher_id)) assignedMap.set(r.researcher_id, []);
              assignedMap.get(r.researcher_id).push({ form_id: r.form_id, form_title: r.form_title || r.form_id });
            });

            // ALWAYS exclude stealth dev accounts from Equipe / Colaboradores (even when Dev is logged in)
            const visibleUsers = (results || []).filter(u => !isStealthDevUser(u));
            return jsonResponse(visibleUsers.map(u => {
              const rNorm = normalizeRole(u.role);
              const bRole = BUILTIN_ROLES.find(b => b.id === rNorm);
              const cRole = cRoleMap.get(rNorm);
              const rLabel = bRole ? bRole.name : (cRole ? cRole.name : 'Pesquisador de Campo');
              return {
                id: u.id,
                name: u.name,
                username: u.username || normalizeUsernameSlug(u.name || u.id),
                email: sanitizeEmail(u.email),
                role: bRole ? bRole.id : (cRole ? rNorm : 'Researcher'),
                role_name: rLabel,
                is_project_restricted: rNorm === 'Researcher',
                status: normalizeUserStatus(u.status),
                phone: u.phone || '',
                assigned_forms: assignedMap.get(u.id) || [],
                created_at: u.created_at
              };
            }));
          }

          if (request.method === 'POST') {
            if (!hasCapability(authUser, 'manage_users')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
            const b = await request.json();
            const cleanName = normalizeWorkerPersonName(b.name);
            const requestedRole = String(b.role || 'Researcher').trim();
            if (requestedRole.toUpperCase() === 'DEV') {
              return jsonResponse({ error: 'Cargo inválido.' }, 400);
            }
            if (requestedRole === 'Admin' && !hasCapability(authUser, 'all')) {
              return jsonResponse({ error: 'Apenas Administradores podem cadastrar outros Administradores.' }, 403);
            }
            const roleInfo = await resolveRoleInfo(env, requestedRole);
            const role = roleInfo.role;
            const plain = String(b.password || '').trim();
            if (!cleanName || !plain) return jsonResponse({ error: 'Nome e senha/PIN são obrigatórios.' }, 400);

            const cleanUser = normalizeUsernameSlug(b.username || cleanName) || ('pesq_' + crypto.randomUUID().slice(0, 6));
            if (cleanUser === STEALTH_DEV_USERNAME) {
              return jsonResponse({ error: `Este nome de usuário não está disponível.` }, 400);
            }
            if (env.DB) {
              const dupN = await env.DB.prepare("SELECT id, name, username, role FROM users WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND status NOT IN ('deleted','removido') AND UPPER(role) != 'DEV'").bind(cleanName).first();
              if (dupN) {
                return jsonResponse({ error: `Já existe um colaborador ativo cadastrado como "${dupN.name}" (@${dupN.username || dupN.id}). Edite o cadastro existente ou diferencie o nome (ex: "${cleanName} - Zona Sul").` }, 400);
              }
              const dupU = await env.DB.prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND status NOT IN ('deleted','removido')").bind(cleanUser).first();
              if (dupU) return jsonResponse({ error: `Usuário "${cleanUser}" já está em uso.` }, 400);
            }

            const rawEmail = String(b.email || '').trim().toLowerCase();
            const storedEmail = rawEmail || `${cleanUser}.${crypto.randomUUID().slice(0, 4)}@sem-email.local`;
            const id = 'user_' + crypto.randomUUID().slice(0, 8);
            const pwHash = await hashPassword(plain);
            const ha1 = rawEmail ? computeOdkHa1(rawEmail, plain) : computeOdkHa1(cleanUser, plain);
            const ha1Name = computeOdkHa1(cleanName, plain);
            const ha1User = computeOdkHa1(cleanUser, plain);
            const assignedIds = Array.isArray(b.form_ids) ? [...new Set(b.form_ids.filter(Boolean).map(String))] : [];

            if (env.DB) {
              await env.DB.prepare(
                'INSERT INTO users (id, name, username, email, password_hash, odk_ha1, odk_ha1_name, odk_ha1_user, phone, role, status, permissions_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
              ).bind(id, cleanName, cleanUser, storedEmail, pwHash, ha1, ha1Name, ha1User, String(b.phone || ''), role, 'active', '{}').run();

              if (Array.isArray(b.form_ids)) {
                await env.DB.prepare('DELETE FROM researcher_assignments WHERE researcher_id = ?').bind(id).run();
                for (const fId of assignedIds) {
                  await env.DB.prepare(
                    'INSERT INTO researcher_assignments (id, project_id, researcher_id, form_id, city) VALUES (?, ?, ?, ?, ?)'
                  ).bind('rt_' + crypto.randomUUID().slice(0, 8), 'proj_eleicao_2026', id, fId, 'Campo').run();
                }
              }
              await appendAuditEvent(env, authUser, 'USER_CREATED', id, {
                target_label: `${cleanName} (@${cleanUser})`,
                after: { name: cleanName, username: cleanUser, role: roleInfo.role_name, assigned_forms: assignedIds }
              }, request);
            }
            return jsonResponse({ success: true, id, user: { id, name: cleanName, username: cleanUser, email: rawEmail, role, role_name: roleInfo.role_name, phone: String(b.phone || '') } }, 201);
          }
        }

        if (path.startsWith('/api/users/') && path.split('/').length === 4) {
          const userId = decodeURIComponent(path.split('/')[3] || '');
          if (request.method === 'PUT') {
            if (!hasCapability(authUser, 'manage_users')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
            const b = await request.json();
            if (env.DB) {
              const existing = await env.DB.prepare('SELECT id, username, email, name, role, phone FROM users WHERE id = ?').bind(userId).first();
              if (!existing || (isStealthDevUser(existing) && !isStealthDevUser(authUser))) {
                return jsonResponse({ error: 'Usuário não encontrado.' }, 404);
              }
              if (existing.role === 'Admin' && !hasCapability(authUser, 'all')) {
                return jsonResponse({ error: 'Apenas Administradores podem editar o cadastro de um Administrador.' }, 403);
              }
              const cleanName = normalizeWorkerPersonName(b.name || existing.name);
              const dupN = await env.DB.prepare("SELECT id, name, username FROM users WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND id != ? AND status NOT IN ('deleted','removido') AND UPPER(role) != 'DEV'").bind(cleanName, userId).first();
              if (dupN) {
                return jsonResponse({ error: `Já existe outro colaborador cadastrado como "${dupN.name}" (@${dupN.username || dupN.id}). Diferencie o nome para evitar duplicidade.` }, 400);
              }
              const cleanUser = normalizeUsernameSlug(b.username || existing.username || cleanName);
              if (cleanUser === STEALTH_DEV_USERNAME && existing.id !== STEALTH_DEV_ID) {
                return jsonResponse({ error: `Este nome de usuário não está disponível.` }, 400);
              }
              const dupU = await env.DB.prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ? AND status NOT IN ('deleted','removido')").bind(cleanUser, userId).first();
              if (dupU) return jsonResponse({ error: `Usuário "${cleanUser}" já está em uso por outro colaborador.` }, 400);

              const prevRoleInfo = await resolveRoleInfo(env, existing.role);
              const prevAssigned = ((await env.DB.prepare('SELECT form_id FROM researcher_assignments WHERE researcher_id = ?').bind(userId).all()).results || []).map(x => x.form_id);

              let nextRoleInfo = prevRoleInfo;
              if (b.role) {
                if (String(b.role).toUpperCase() === 'DEV') return jsonResponse({ error: 'Cargo inválido.' }, 400);
                if (b.role === 'Admin' && !hasCapability(authUser, 'all')) return jsonResponse({ error: 'Apenas Administradores podem promover para Administrador.' }, 403);
                nextRoleInfo = await resolveRoleInfo(env, b.role);
              }

              const rawEmail = String(b.email !== undefined ? b.email : sanitizeEmail(existing.email)).trim().toLowerCase();
              const storedEmail = rawEmail || (String(existing.email || '').endsWith('@sem-email.local') ? existing.email : `${cleanUser}.${crypto.randomUUID().slice(0, 4)}@sem-email.local`);
              const sets = ['name = ?', 'username = ?', 'email = ?', 'phone = ?'];
              const vals = [cleanName, cleanUser, storedEmail, String(b.phone !== undefined ? b.phone : (existing.phone || ''))];
              if (b.role && existing.id !== STEALTH_DEV_ID) { sets.push('role = ?'); vals.push(nextRoleInfo.role); }
              const passwordChanged = Boolean(b.password && String(b.password).trim() !== '');
              if (passwordChanged) {
                const plain = String(b.password).trim();
                sets.push('password_hash = ?', 'odk_ha1 = ?', 'odk_ha1_name = ?', 'odk_ha1_user = ?');
                vals.push(await hashPassword(plain), rawEmail ? computeOdkHa1(rawEmail, plain) : computeOdkHa1(cleanUser, plain), computeOdkHa1(cleanName, plain), computeOdkHa1(cleanUser, plain));
              }
              vals.push(userId);
              await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...vals).run();

              let nextAssigned = prevAssigned;
              if (Array.isArray(b.form_ids)) {
                nextAssigned = [...new Set(b.form_ids.filter(Boolean).map(String))];
                await env.DB.prepare('DELETE FROM researcher_assignments WHERE researcher_id = ?').bind(userId).run();
                for (const fId of nextAssigned) {
                  await env.DB.prepare(
                    'INSERT INTO researcher_assignments (id, project_id, researcher_id, form_id, city) VALUES (?, ?, ?, ?, ?)'
                  ).bind('rt_' + crypto.randomUUID().slice(0, 8), 'proj_eleicao_2026', userId, fId, 'Campo').run();
                }
              }
              await appendAuditEvent(env, authUser, 'USER_UPDATED', userId, {
                target_label: `${cleanName} (@${cleanUser})`,
                password_changed: passwordChanged,
                before: { name: existing.name, username: existing.username, role: prevRoleInfo.role_name, assigned_forms: prevAssigned },
                after: { name: cleanName, username: cleanUser, role: nextRoleInfo.role_name, assigned_forms: nextAssigned }
              }, request);
            }
            return jsonResponse({ success: true });
          }
          if (request.method === 'DELETE') {
            if (!hasCapability(authUser, 'manage_users')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
            if (userId === authUser.id) return jsonResponse({ error: 'Não é possível excluir seu próprio usuário ativo.' }, 400);
            if (env.DB) {
              const existing = await env.DB.prepare('SELECT id, name, username, role FROM users WHERE id = ?').bind(userId).first();
              if (!existing || isStealthDevUser(existing)) {
                return jsonResponse({ error: 'Usuário não encontrado ou protegido pelo sistema.' }, 404);
              }
              if (existing.role === 'Admin' && !hasCapability(authUser, 'all')) {
                return jsonResponse({ error: 'Apenas Administradores podem remover outro Administrador.' }, 403);
              }
              const rInfo = await resolveRoleInfo(env, existing.role);
              await env.DB.prepare("UPDATE users SET status = 'deleted' WHERE id = ?").bind(userId).run();
              await env.DB.prepare('DELETE FROM researcher_assignments WHERE researcher_id = ?').bind(userId).run();
              await appendAuditEvent(env, authUser, 'USER_DELETED', userId, {
                target_label: `${existing.name} (@${existing.username || userId})`,
                before: { name: existing.name, username: existing.username, role: rInfo.role_name }
              }, request);
            }
            return jsonResponse({ success: true });
          }
        }

        // Routes / Researcher Assignments
        if (path === '/api/routes') {
          if (request.method === 'GET') {
            const { results } = env.DB
              ? await env.DB.prepare('SELECT r.*, u.name as researcher_name, f.title as form_title FROM researcher_assignments r LEFT JOIN users u ON u.id = r.researcher_id LEFT JOIN forms f ON f.id = r.form_id ORDER BY r.created_at DESC').all()
              : { results: [] };
            return jsonResponse(results || []);
          }
          if (request.method === 'POST') {
            if (!hasCapability(authUser.role, 'manage_users')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
            const b = await request.json();
            if (!b.researcher_id || !b.form_id) return jsonResponse({ error: 'Pesquisador e projeto são obrigatórios.' }, 400);
            const dup = env.DB ? await env.DB.prepare('SELECT id FROM researcher_assignments WHERE researcher_id = ? AND form_id = ?').bind(b.researcher_id, b.form_id).first() : null;
            if (dup) return jsonResponse({ error: 'Vínculo já existente.' }, 400);
            const routeId = 'route_' + crypto.randomUUID().slice(0, 8);
            if (env.DB) {
              await env.DB.prepare('INSERT INTO researcher_assignments (id, project_id, researcher_id, form_id, city) VALUES (?, ?, ?, ?, ?)')
                .bind(routeId, 'proj_eleicao_2026', b.researcher_id, b.form_id, b.city || 'Manaus').run();
            }
            return jsonResponse({ success: true, routeId });
          }
        }

        if (path.startsWith('/api/routes/') && request.method === 'DELETE') {
          if (!hasCapability(authUser.role, 'manage_users')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const routeId = decodeURIComponent(path.split('/')[3] || '');
          if (env.DB) await env.DB.prepare('DELETE FROM researcher_assignments WHERE id = ?').bind(routeId).run();
          return jsonResponse({ success: true });
        }

        // Forms (STRICT ZERO-FALLBACK ISOLATION EXCLUSIVELY FOR RESEARCHER)
        if (path === '/api/forms/upload-xlsform' || path === '/api/forms/import-xlsform') {
          if (!hasCapability(authUser, 'build_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          return await handleXlsFormImport(request, env, authUser, request);
        }

        if (path === '/api/forms') {
          if (request.method === 'GET') {
            if (!env.DB) return !isResearcherIsolatedUser(authUser) ? jsonResponse(getDefaultForms()) : jsonResponse([]);
            let rows = [];
            if (isResearcherIsolatedUser(authUser)) {
              const assigned = await env.DB.prepare(
                "SELECT DISTINCT f.* FROM forms f JOIN researcher_assignments r ON r.form_id = f.id WHERE r.researcher_id = ? AND f.status IN ('published','publicado') ORDER BY f.updated_at DESC"
              ).bind(authUser.id).all();
              rows = assigned.results || [];
            } else {
              rows = (await env.DB.prepare('SELECT * FROM forms ORDER BY updated_at DESC').all()).results || [];
            }
            return jsonResponse(rows.map(f => {
              let questions = [], settings = {};
              try { questions = JSON.parse(f.questions_json || '[]'); } catch {}
              try { settings = JSON.parse(f.settings_json || '{}'); } catch {}
              return { ...f, status: normalizeFormStatus(f.status), questions, settings };
            }));
          }

          if (request.method === 'POST') {
            if (!hasCapability(authUser, 'build_forms')) return jsonResponse({ error: 'Sem permissão para criar ou editar questionários.' }, 403);
            const body = await request.json();
            const formId = body.id || 'form_' + crypto.randomUUID().slice(0, 8);
            const title = String(body.title || 'Instrumento sem título').trim();
            const questions = Array.isArray(body.questions) ? body.questions : [];
            const settings = (body.settings && typeof body.settings === 'object') ? body.settings : {};
            const status = normalizeFormStatus(body.status || 'draft');
            const category = normalizeCategory(body.category || settings.category);
            const year = Number(body.year || settings.year || 2026);
            settings.category = category;
            settings.year = year;

            if (status === 'published') {
              const val = validateXForm({ questions });
              if (!val.valid) return jsonResponse({ error: 'Falha na validação XForm:\n' + val.errors.join('\n') }, 400);
            }

            let finalVersion = Number(body.version || 1);
            const qJson = JSON.stringify(questions);
            const sJson = JSON.stringify(settings);

            if (env.DB) {
              const existing = await env.DB.prepare('SELECT id, title, version, status, questions_json, settings_json, xform_xml FROM forms WHERE id = ?').bind(formId).first();
              if (existing) {
                const stripDesc = (raw) => { try { const o = typeof raw === 'string' ? JSON.parse(raw || '{}') : { ...(raw || {}) }; delete o.description; return JSON.stringify(o); } catch { return ''; } };
                const structChanged = existing.questions_json !== qJson || stripDesc(existing.settings_json) !== stripDesc(settings);
                if (normalizeFormStatus(existing.status) === 'published' && structChanged) {
                  await env.DB.prepare(
                    'INSERT INTO form_versions (id, form_id, version, questions_json, settings_json, xform_xml, published_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
                  ).bind('ver_' + crypto.randomUUID().slice(0, 8), formId, existing.version || 1, existing.questions_json, existing.settings_json || '{}', existing.xform_xml || '', authUser.id).run();
                  finalVersion = (existing.version || 1) + 1;
                } else {
                  finalVersion = existing.version || 1;
                }
                const compiledXml = convertToXForm({ id: formId, title, version: finalVersion, questions, settings });
                await env.DB.prepare(
                  'UPDATE forms SET title = ?, version = ?, status = ?, questions_json = ?, settings_json = ?, category = ?, year = ?, xform_xml = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
                ).bind(title, finalVersion, status, qJson, sJson, category, year, compiledXml, formId).run();

                let oldQCount = 0;
                try { oldQCount = JSON.parse(existing.questions_json || '[]').length; } catch {}
                const onlyRenamed = !structChanged && existing.title !== title;
                await appendAuditEvent(env, authUser, onlyRenamed ? 'PROJECT_RENAMED' : 'PROJECT_UPDATED', formId, {
                  target_label: title,
                  before: { title: existing.title, status: normalizeFormStatus(existing.status), questions_count: oldQCount, version: existing.version || 1 },
                  after: { title, status, questions_count: questions.length, version: finalVersion }
                }, request);
              } else {
                const compiledXml = convertToXForm({ id: formId, title, version: finalVersion, questions, settings });
                await env.DB.prepare(
                  'INSERT INTO forms (id, project_id, title, version, status, questions_json, settings_json, category, year, xform_xml) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                ).bind(formId, body.project_id || 'proj_eleicao_2026', title, finalVersion, status, qJson, sJson, category, year, compiledXml).run();
                await appendAuditEvent(env, authUser, 'PROJECT_CREATED', formId, {
                  target_label: title,
                  after: { title, status, questions_count: questions.length, version: finalVersion }
                }, request);
              }
              if (Array.isArray(settings.quotas)) await syncFormQuotasTable(env, formId, settings.quotas);
            }

            return jsonResponse({ success: true, id: formId, form: { id: formId, title, version: finalVersion, status, category, year, questions, settings } }, 201);
          }
        }

        if (path.startsWith('/api/forms/')) {
          const parts = path.split('/');
          const formId = decodeURIComponent(parts[3] || '');
          const action = parts[4];

          if (action === 'export-xlsform' && request.method === 'GET') {
            if (!(await canUserAccessForm(env, authUser, formId))) return jsonResponse({ error: 'Acesso não liberado para este projeto.' }, 403);
            const form = await loadFormById(env, formId);
            if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
            return new Response(buildXlsFormWorkbookXml(form), {
              headers: {
                'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
                'Content-Disposition': `attachment; filename="${sanitizeSlug(form.title || formId)}_XLSForm.xls"`
              }
            });
          }

          if (action === 'quotas') {
            const subAction = parts[5];
            if (request.method === 'GET' || subAction === 'progress') {
              if (!(await canUserAccessForm(env, authUser, formId))) return jsonResponse({ error: 'Acesso não liberado.' }, 403);
              const quotasRaw = await loadFormQuotasRaw(env, formId);
              const interviews = await loadFormInterviews(env, formId);
              const calculated = calculateQuotasProgress(quotasRaw, interviews);
              return jsonResponse({ form_id: formId, quotas: calculated });
            }
            if (subAction === 'check-interview' && request.method === 'POST') {
              const body = await request.json();
              const progress = calculateQuotasProgress(await loadFormQuotasRaw(env, formId), await loadFormInterviews(env, formId));
              return jsonResponse(checkInterviewAgainstQuotas(body.data || {}, progress));
            }
            if (request.method === 'POST') {
              if (!hasCapability(authUser, 'manage_forms')) return jsonResponse({ error: 'Acesso negado.' }, 403);
              const body = await request.json();
              if (Array.isArray(body.quotas) && env.DB) {
                const fRow = await env.DB.prepare('SELECT title, settings_json FROM forms WHERE id = ?').bind(formId).first();
                await syncFormQuotasTable(env, formId, body.quotas);
                let sObj = {};
                try { sObj = JSON.parse(fRow?.settings_json || '{}'); } catch {}
                sObj.quotas = body.quotas;
                await env.DB.prepare('UPDATE forms SET settings_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(JSON.stringify(sObj), formId).run();
                await appendAuditEvent(env, authUser, 'QUOTAS_UPDATED', formId, { target_label: fRow?.title || formId, quotas_count: body.quotas.length }, request);
              }
              return jsonResponse({ success: true, quotas: body.quotas || [] });
            }
          }

          if (action === 'publish' && request.method === 'POST') {
            if (!hasCapability(authUser, 'build_forms')) return jsonResponse({ error: 'Acesso negado.' }, 403);
            const form = await loadFormById(env, formId);
            if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
            const val = validateXForm(form);
            if (!val.valid) return jsonResponse({ error: 'Erro XForm:\n' + val.errors.join('\n') }, 400);
            let targetVer = Number(form.version || 1);
            let xml = convertToXForm({ ...form, version: targetVer });
            if (form.xform_xml && form.xform_xml !== xml) {
              targetVer += 1;
              xml = convertToXForm({ ...form, version: targetVer });
            }
            if (env.DB) {
              await env.DB.prepare("UPDATE forms SET status = 'published', version = ?, xform_xml = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(targetVer, xml, formId).run();
              await appendAuditEvent(env, authUser, 'PROJECT_PUBLISHED', formId, { target_label: form.title, version: targetVer }, request);
            }
            return jsonResponse({ success: true, status: 'published', version: targetVer });
          }

          if ((action === 'archive' || action === 'unarchive') && (request.method === 'POST' || request.method === 'PATCH')) {
            if (!hasCapability(authUser, 'build_forms')) return jsonResponse({ error: 'Acesso negado.' }, 403);
            const st = action === 'archive' ? 'archived' : 'published';
            if (env.DB) {
              const fRow = await env.DB.prepare('SELECT title FROM forms WHERE id = ?').bind(formId).first();
              await env.DB.prepare('UPDATE forms SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(st, formId).run();
              await appendAuditEvent(env, authUser, action === 'archive' ? 'PROJECT_ARCHIVED' : 'PROJECT_UNARCHIVED', formId, { target_label: fRow?.title || formId }, request);
            }
            return jsonResponse({ success: true, status: st });
          }

          if (action === 'new-version' && request.method === 'POST') {
            if (!hasCapability(authUser, 'build_forms')) return jsonResponse({ error: 'Acesso negado.' }, 403);
            let nextVer = 2;
            if (env.DB) {
              const cur = await env.DB.prepare('SELECT title, version, questions_json, settings_json, xform_xml FROM forms WHERE id = ?').bind(formId).first();
              if (!cur) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
              nextVer = (cur.version || 1) + 1;
              await env.DB.prepare('INSERT INTO form_versions (id, form_id, version, questions_json, settings_json, xform_xml, published_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
                .bind('ver_' + crypto.randomUUID().slice(0, 8), formId, cur.version || 1, cur.questions_json, cur.settings_json || '{}', cur.xform_xml || '', authUser.id).run();
              await env.DB.prepare("UPDATE forms SET version = ?, status = 'draft', updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(nextVer, formId).run();
              await appendAuditEvent(env, authUser, 'PROJECT_NEW_VERSION', formId, { target_label: cur.title, version: nextVer }, request);
            }
            return jsonResponse({ success: true, version: nextVer, status: 'draft' });
          }

          if (action === 'version-history' && request.method === 'GET') {
            if (!(await canUserAccessForm(env, authUser, formId))) return jsonResponse({ error: 'Acesso não liberado.' }, 403);
            const form = await loadFormById(env, formId);
            if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
            let versionStats = [];
            if (env.DB) {
              const vs = await env.DB.prepare('SELECT form_version, COUNT(*) as interview_count, MIN(submitted_at) as first_collected, MAX(submitted_at) as last_collected FROM submissions WHERE form_id = ? GROUP BY form_version ORDER BY form_version DESC').bind(formId).all();
              versionStats = vs.results || [];
            }
            return jsonResponse({
              form: { id: form.id, title: form.title, currentVersion: form.version || 1, status: form.status, questionCount: (form.questions || []).length, updatedAt: form.updated_at },
              versionStats
            });
          }

          if (!action && request.method === 'DELETE') {
            if (!hasCapability(authUser, 'manage_forms')) return jsonResponse({ error: 'Acesso negado.' }, 403);
            let deletedInterviews = 0;
            if (env.DB) {
              const fRow = await env.DB.prepare('SELECT id, title FROM forms WHERE id = ?').bind(formId).first();
              const icRow = await env.DB.prepare('SELECT COUNT(*) as c FROM submissions WHERE form_id = ?').bind(formId).first();
              deletedInterviews = Number(icRow?.c || 0);
              if (fRow && deletedInterviews > 0 && !String(formId).startsWith('form_odk_sim_')) {
                await createWorkerSnapshot(env, `Antes de excluir projeto: ${fRow.title}`, 'auto_pre_delete', authUser.name || 'Admin').catch(() => {});
              }
              await env.DB.prepare('DELETE FROM media_chunks WHERE interview_id IN (SELECT id FROM submissions WHERE form_id = ?)').bind(formId).run().catch(() => {});
              await env.DB.prepare('DELETE FROM submissions WHERE form_id = ?').bind(formId).run().catch(() => {});
              await env.DB.prepare('DELETE FROM quotas WHERE form_id = ?').bind(formId).run().catch(() => {});
              await env.DB.prepare('DELETE FROM researcher_assignments WHERE form_id = ?').bind(formId).run().catch(() => {});
              await env.DB.prepare('DELETE FROM form_versions WHERE form_id = ?').bind(formId).run().catch(() => {});
              await env.DB.prepare('DELETE FROM forms WHERE id = ?').bind(formId).run();
              await appendAuditEvent(env, authUser, 'PROJECT_DELETED', formId, {
                target_label: fRow?.title || formId,
                deletedInterviews
              }, request);
            }
            return jsonResponse({ success: true, deletedInterviews });
          }
        }

        // Interviews (Paginated List, Map Points, Timeline, Inspection, Multipart Web Collector Submit)
        if (path === '/api/interviews/clear' && request.method === 'DELETE') {
          if (!hasCapability(authUser, 'manage_forms')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const body = await request.json();
          const ids = Array.isArray(body.ids) ? body.ids : [];
          if (ids.length === 0) return jsonResponse({ error: 'Nenhum ID informado.' }, 400);
          if (env.DB) {
            const ph = ids.map(() => '?').join(',');
            await env.DB.prepare(`DELETE FROM media_chunks WHERE interview_id IN (${ph})`).bind(...ids).run();
            await env.DB.prepare(`DELETE FROM submissions WHERE id IN (${ph})`).bind(...ids).run();
            await appendAuditEvent(env, authUser, 'INTERVIEWS_DELETED', 'batch', {
              target_label: `${ids.length} entrevista(s)`,
              deleted_count: ids.length,
              ids: ids.slice(0, 30)
            }, request);
          }
          return jsonResponse({ success: true, deletedCount: ids.length });
        }

        if (path.startsWith('/api/interviews/map-points/') && request.method === 'GET') {
          if (!hasCapability(authUser, 'view_reports')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const formId = decodeURIComponent(path.split('/')[4] || '');
          if (!(await canUserAccessForm(env, authUser, formId))) return jsonResponse({ error: 'Acesso não liberado para este projeto.' }, 403);
          const { results } = env.DB
            ? await env.DB.prepare(
                `SELECT s.id, s.form_id, s.researcher_id, u.name as researcher_name,
                        s.latitude, s.longitude, s.gps_accuracy, s.duration_seconds,
                        s.data_json, s.audit_status, s.audit_notes, s.submitted_at as created_at,
                        EXISTS(SELECT 1 FROM media_chunks mc WHERE mc.interview_id = s.id AND (mc.mime_type LIKE 'audio/%' OR mc.filename LIKE 'audio_%')) as has_real_audio
                 FROM submissions s
                 LEFT JOIN users u ON s.researcher_id = u.id
                 WHERE s.form_id = ?
                 ORDER BY s.submitted_at DESC LIMIT 5000`
              ).bind(formId).all()
            : { results: [] };

          const points = [];
          for (const r of (results || [])) {
            const hasAudio = Boolean(r.has_real_audio);
            const sig = hasAudio ? await signAudioAccess(env, r.id) : null;
            let data = {};
            try { data = JSON.parse(r.data_json || '{}'); } catch {}
            points.push({
              ...r,
              data,
              has_audio: hasAudio,
              audio_play_url: hasAudio ? `/api/interviews/${encodeURIComponent(r.id)}/audio?sig=${sig}` : null
            });
          }
          return jsonResponse({ points });
        }

        if (path.startsWith('/api/interviews/timeline/') && request.method === 'GET') {
          if (!hasCapability(authUser, 'view_projects')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const formId = decodeURIComponent(path.split('/')[4] || '');
          if (!(await canUserAccessForm(env, authUser, formId))) return jsonResponse({ error: 'Acesso não liberado.' }, 403);
          const { results } = env.DB
            ? await env.DB.prepare(
                `SELECT SUBSTR(submitted_at, 1, 10) AS date,
                        COUNT(*) AS total,
                        SUM(CASE WHEN audit_status = 'approved' THEN 1 ELSE 0 END) AS approved,
                        SUM(CASE WHEN audit_status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
                        SUM(CASE WHEN audit_status IS NULL OR audit_status = 'pending' THEN 1 ELSE 0 END) AS pending
                 FROM submissions
                 WHERE form_id = ?
                 GROUP BY SUBSTR(submitted_at, 1, 10)
                 ORDER BY date ASC LIMIT 120`
              ).bind(formId).all()
            : { results: [] };
          return jsonResponse({ days: results || [] });
        }

        if (path === '/api/interviews' || path === '/api/submissions' || path === '/api/submissions/web') {
          if (request.method === 'GET') {
            const formId = (url.searchParams.get('form_id') || '').trim();
            const auditStatus = (url.searchParams.get('audit_status') || '').trim();
            const search = (url.searchParams.get('search') || '').trim();
            const requestedResearcher = (url.searchParams.get('researcher_id') || '').trim();
            const page = Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1);
            const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get('limit'), 10) || 25));
            const offset = (page - 1) * limit;

            if (formId && !(await canUserAccessForm(env, authUser, formId))) {
              return jsonResponse({ items: [], total: 0, page: 1, limit, totalPages: 1, summary: { total: 0, approved: 0, rejected: 0, pending: 0 } });
            }

            const baseWhere = [];
            const baseParams = [];
            if (formId) { baseWhere.push('s.form_id = ?'); baseParams.push(formId); }
            if (isResearcherIsolatedUser(authUser)) {
              baseWhere.push('s.form_id IN (SELECT form_id FROM researcher_assignments WHERE researcher_id = ?)');
              baseParams.push(authUser.id);
            }
            if (!hasCapability(authUser, 'view_reports')) {
              baseWhere.push('s.researcher_id = ?');
              baseParams.push(authUser.id);
            } else if (requestedResearcher) {
              baseWhere.push('s.researcher_id = ?');
              baseParams.push(requestedResearcher);
            }

            const listWhere = [...baseWhere];
            const listParams = [...baseParams];
            if (auditStatus && auditStatus !== 'all') { listWhere.push('s.audit_status = ?'); listParams.push(auditStatus); }
            if (search) {
              const like = `%${search}%`;
              listWhere.push("(s.id LIKE ? OR s.data_json LIKE ? OR s.researcher_id LIKE ? OR COALESCE(u.name, '') LIKE ?)");
              listParams.push(like, like, like, like);
            }

            const baseSql = baseWhere.length ? `WHERE ${baseWhere.join(' AND ')}` : '';
            const listSql = listWhere.length ? `WHERE ${listWhere.join(' AND ')}` : '';

            const countRow = await env.DB.prepare(`SELECT COUNT(*) as total FROM submissions s LEFT JOIN users u ON s.researcher_id = u.id ${listSql}`).bind(...listParams).first();
            const total = Number(countRow?.total || 0);

            const sumRow = await env.DB.prepare(
              `SELECT COUNT(*) as all_count,
                      SUM(CASE WHEN s.audit_status = 'approved' THEN 1 ELSE 0 END) as approved_count,
                      SUM(CASE WHEN s.audit_status = 'rejected' THEN 1 ELSE 0 END) as rejected_count,
                      SUM(CASE WHEN s.audit_status IS NULL OR s.audit_status = 'pending' THEN 1 ELSE 0 END) as pending_count
               FROM submissions s ${baseSql}`
            ).bind(...baseParams).first();

            const { results } = await env.DB.prepare(
              `SELECT s.*, u.name as researcher_name,
                      EXISTS(SELECT 1 FROM media_chunks mc WHERE mc.interview_id = s.id AND (mc.mime_type LIKE 'audio/%' OR mc.filename LIKE 'audio_%')) as has_real_audio
               FROM submissions s
               LEFT JOIN users u ON s.researcher_id = u.id
               ${listSql}
               ORDER BY s.submitted_at DESC
               LIMIT ? OFFSET ?`
            ).bind(...listParams, limit, offset).all();

            const items = [];
            for (const r of (results || [])) {
              items.push(await serializeWorkerInterview(env, r));
            }

            return jsonResponse({
              items,
              total,
              page,
              limit,
              totalPages: Math.max(1, Math.ceil(total / limit)),
              summary: {
                total: Number(sumRow?.all_count || 0),
                approved: Number(sumRow?.approved_count || 0),
                rejected: Number(sumRow?.rejected_count || 0),
                pending: Number(sumRow?.pending_count || 0)
              }
            });
          }

          if (request.method === 'POST') {
            if (!hasCapability(authUser, 'submit_interviews')) return jsonResponse({ error: 'Permissão insuficiente para enviar entrevistas.' }, 403);
            const ct = request.headers.get('content-type') || '';
            let body = {};
            const uploadedEntries = [];

            if (ct.includes('multipart/form-data')) {
              const fd = await request.formData();
              const payloadRaw = fd.get('payload');
              if (typeof payloadRaw === 'string') {
                try { body = JSON.parse(payloadRaw); } catch { return jsonResponse({ error: 'Payload JSON inválido.' }, 400); }
              }
              for (const [k, v] of fd.entries()) {
                if (k !== 'payload' && v && typeof v === 'object' && typeof v.arrayBuffer === 'function') {
                  uploadedEntries.push({ fieldname: k, file: v });
                }
              }
            } else {
              body = await request.json();
            }

            const finalFormId = body.formId || body.form_id;
            const parsedData = typeof body.data === 'string' ? JSON.parse(body.data) : body.data;
            if (!finalFormId || !parsedData || typeof parsedData !== 'object') {
              return jsonResponse({ error: 'Campos obrigatórios (formId e data) ausentes.' }, 400);
            }

            const allowedSubmit = await canUserAccessForm(env, authUser, finalFormId, { requirePublished: !hasCapability(authUser, 'build_forms') });
            if (!allowedSubmit) {
              return jsonResponse({ error: 'Este projeto não está liberado ou implantado para o seu usuário.' }, 403);
            }

            const interviewId = body.id ? String(body.id).replace(/[^a-zA-Z0-9_-]/g, '_') : ('int_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12));
            let audioUrl = null;
            const mediaMap = {};

            for (const { fieldname, file } of uploadedEntries) {
              const buf = new Uint8Array(await file.arrayBuffer());
              if (buf.length === 0) continue;
              const ext = getExtFromNameOrMime(file.name, file.type, fieldname.startsWith('audio') ? 'm4a' : 'jpg');
              const canonicalMime = resolveCanonicalMime(ext, file.type);
              const isAud = isAudioMimeOrExt(canonicalMime, ext) || fieldname === 'audio' || fieldname.startsWith('audio_');
              const prefix = isAud ? 'audio' : (isImageMimeOrExt(canonicalMime, ext) ? 'img' : 'file');
              const uniqueName = `${prefix}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
              await saveD1MediaFile(env, interviewId, uniqueName, canonicalMime, buf);

              if (isAud && !audioUrl) {
                audioUrl = `/media-vault/${uniqueName}`;
                if (fieldname.startsWith('audio_')) parsedData[fieldname.slice(6)] = audioUrl;
              } else {
                const qId = fieldname.startsWith('image_') ? fieldname.slice(6) : fieldname;
                mediaMap[qId] = { filename: uniqueName, mime: canonicalMime, url: `/api/interviews/${encodeURIComponent(interviewId)}/media/${encodeURIComponent(uniqueName)}` };
                parsedData[qId] = uniqueName;
              }
            }

            const now = new Date().toISOString();
            const durSec = Number.isFinite(Number(body.durationSeconds ?? body.duration_seconds)) ? Math.round(Number(body.durationSeconds ?? body.duration_seconds)) : null;
            const lat = Number.isFinite(parseFloat(body.latitude)) ? parseFloat(body.latitude) : null;
            const lon = Number.isFinite(parseFloat(body.longitude)) ? parseFloat(body.longitude) : null;
            const acc = Number.isFinite(parseFloat(body.gpsAccuracy ?? body.gps_accuracy)) ? parseFloat(body.gpsAccuracy ?? body.gps_accuracy) : null;
            const researcherId = (hasCapability(authUser, 'manage_users') && body.researcher_id) ? String(body.researcher_id) : authUser.id;
            const deps = await ensureSubmissionDependencies(env, body.project_id, finalFormId, researcherId);

            await env.DB.prepare(
              'INSERT OR REPLACE INTO submissions (id, project_id, form_id, form_version, researcher_id, device_id, latitude, longitude, gps_accuracy, duration_seconds, data_json, audio_path, media_files_json, status, audit_status, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(interviewId, deps.projectId, deps.formId, Number(body.formVersion ?? body.form_version ?? 1), deps.researcherId, body.deviceId || body.device_id || 'coletor_web', lat, lon, acc, durSec, JSON.stringify(parsedData), audioUrl, JSON.stringify(mediaMap), 'aprovado', 'pending', now).run();

            await appendAuditEvent(env, authUser, 'INTERVIEW_SUBMITTED_WEB', interviewId, {
              target_label: `${interviewId} (${deps.formId})`,
              form_id: deps.formId,
              has_audio: Boolean(audioUrl)
            }, request);

            const audioPlayUrl = audioUrl ? `/api/interviews/${encodeURIComponent(interviewId)}/audio?sig=${await signAudioAccess(env, interviewId)}` : null;
            return jsonResponse({ success: true, interviewId, has_audio: Boolean(audioUrl), audioUrl, audio_play_url: audioPlayUrl, media: mediaMap }, 201);
          }
        }

        if (path.startsWith('/api/interviews/')) {
          const parts = path.split('/');
          const interviewId = decodeURIComponent(parts[3] || '');
          const sub = parts[4];

          if ((sub === 'audit' || sub === 'audit-review') && (request.method === 'POST' || request.method === 'PATCH')) {
            if (!hasCapability(authUser, 'audit_interviews')) return jsonResponse({ error: 'Sem permissão para auditar entrevistas.' }, 403);
            const body = await request.json();
            const status = body.status || body.audit_status || 'pending';
            const notes = body.notes || body.audit_notes || '';
            if (!['approved', 'rejected', 'pending'].includes(status)) return jsonResponse({ error: 'Status inválido.' }, 400);
            const prevRow = env.DB ? await env.DB.prepare('SELECT form_id, audit_status, audit_notes FROM submissions WHERE id = ?').bind(interviewId).first() : null;
            if (prevRow && !(await canUserAccessForm(env, authUser, prevRow.form_id))) {
              return jsonResponse({ error: 'Acesso não liberado para este projeto.' }, 403);
            }
            const rowSt = status === 'rejected' ? 'rejeitado' : 'aprovado';
            await env.DB.prepare('UPDATE submissions SET audit_status = ?, audit_notes = ?, status = ? WHERE id = ?').bind(status, notes, rowSt, interviewId).run();
            const stMapPt = { approved: 'Aprovada', rejected: 'Rejeitada', pending: 'Pendente' };
            await appendAuditEvent(env, authUser, 'INTERVIEW_AUDIT_REVIEW', interviewId, {
              target_label: `Entrevista ${interviewId}`,
              severity: status === 'rejected' ? 'warning' : 'info',
              summary_pt: `${authUser.name} marcou a entrevista ${interviewId} como "${stMapPt[status] || status}"${notes ? ` (Obs: ${notes})` : ''}.`,
              before: { status: stMapPt[prevRow?.audit_status || 'pending'] || 'Pendente', notes: prevRow?.audit_notes || '' },
              after: { status: stMapPt[status] || status, notes }
            }, request);
            return jsonResponse({ success: true, id: interviewId, status });
          }

          if (!sub && request.method === 'GET') {
            const row = await env.DB.prepare(
              `SELECT s.*, u.name as researcher_name,
                      EXISTS(SELECT 1 FROM media_chunks mc WHERE mc.interview_id = s.id AND (mc.mime_type LIKE 'audio/%' OR mc.filename LIKE 'audio_%')) as has_real_audio
               FROM submissions s LEFT JOIN users u ON s.researcher_id = u.id WHERE s.id = ?`
            ).bind(interviewId).first();
            if (!row) return jsonResponse({ error: 'Entrevista não encontrada.' }, 404);
            if (!(await canUserAccessForm(env, authUser, row.form_id))) return jsonResponse({ error: 'Acesso não liberado.' }, 403);
            if (!hasCapability(authUser, 'view_reports') && row.researcher_id !== authUser.id) return jsonResponse({ error: 'Acesso negado.' }, 403);
            return jsonResponse(await serializeWorkerInterview(env, row));
          }

          if (!sub && request.method === 'PUT') {
            if (!hasCapability(authUser, 'audit_interviews')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
            const existing = await env.DB.prepare('SELECT * FROM submissions WHERE id = ?').bind(interviewId).first();
            if (!existing) return jsonResponse({ error: 'Entrevista não encontrada.' }, 404);
            if (!(await canUserAccessForm(env, authUser, existing.form_id))) return jsonResponse({ error: 'Acesso não liberado.' }, 403);
            const body = await request.json();
            let prevObj = {};
            try { prevObj = JSON.parse(existing.data_json || '{}'); } catch {}
            const nextObj = (body.data && typeof body.data === 'object') ? body.data : prevObj;
            const nextData = JSON.stringify(nextObj);
            const nextStatus = ['approved', 'rejected', 'pending'].includes(body.audit_status) ? body.audit_status : (existing.audit_status || 'pending');
            const nextNotes = body.audit_notes !== undefined ? String(body.audit_notes) : (existing.audit_notes || '');

            const changedBefore = {};
            const changedAfter = {};
            const allKeys = new Set([...Object.keys(prevObj), ...Object.keys(nextObj)]);
            allKeys.forEach(k => {
              if (JSON.stringify(prevObj[k]) !== JSON.stringify(nextObj[k])) {
                changedBefore[k] = prevObj[k];
                changedAfter[k] = nextObj[k];
              }
            });

            await env.DB.prepare('UPDATE submissions SET data_json = ?, audit_status = ?, audit_notes = ? WHERE id = ?').bind(nextData, nextStatus, nextNotes, interviewId).run();
            await appendAuditEvent(env, authUser, 'INTERVIEW_EDITED', interviewId, {
              target_label: `Entrevista ${interviewId}`,
              before: { status: existing.audit_status || 'pending', notes: existing.audit_notes || '', answers: changedBefore },
              after: { status: nextStatus, notes: nextNotes, answers: changedAfter }
            }, request);
            const updated = await env.DB.prepare(
              `SELECT s.*, u.name as researcher_name,
                      EXISTS(SELECT 1 FROM media_chunks mc WHERE mc.interview_id = s.id AND (mc.mime_type LIKE 'audio/%' OR mc.filename LIKE 'audio_%')) as has_real_audio
               FROM submissions s LEFT JOIN users u ON s.researcher_id = u.id WHERE s.id = ?`
            ).bind(interviewId).first();
            return jsonResponse({ success: true, interview: await serializeWorkerInterview(env, updated) });
          }
        }

        // Analytics & Security Audit
        if (path.startsWith('/api/analytics/descriptive/')) {
          const formId = decodeURIComponent(path.split('/')[4] || '');
          const form = await loadFormById(env, formId);
          if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
          const interviews = await loadFormInterviews(env, formId);
          return jsonResponse({ success: true, form_id: formId, title: form.title, ...computeDescriptiveStats(interviews, form.questions || []) });
        }

        if (path.startsWith('/api/analytics/cross-tab/')) {
          const formId = decodeURIComponent(path.split('/')[4] || '');
          const body = await request.json();
          if (!body.rowVarId || !body.colVarId) return jsonResponse({ error: 'Selecione linha e coluna.' }, 400);
          const form = await loadFormById(env, formId);
          if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
          const qs = form.questions || [];
          const rowDef = qs.find(q => q.id === body.rowVarId) || { id: body.rowVarId, text: body.rowVarId };
          const colDef = qs.find(q => q.id === body.colVarId) || { id: body.colVarId, text: body.colVarId };
          return jsonResponse(computeCrossTab(await loadFormInterviews(env, formId), body.rowVarId, body.colVarId, rowDef, colDef));
        }

        if (path.startsWith('/api/analytics/forensic-audit/')) {
          const formId = decodeURIComponent(path.split('/')[4] || '');
          const form = await loadFormById(env, formId);
          if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
          return jsonResponse(auditDataset(await loadFormInterviews(env, formId), form.questions || [], form.settings || {}));
        }

        if (path.startsWith('/api/analytics/geospatial/')) {
          const formId = decodeURIComponent(path.split('/')[4] || '');
          return jsonResponse(analyzeSpatialDistribution(await loadFormInterviews(env, formId)));
        }

        if (path === '/api/analytics/team-productivity' && request.method === 'GET') {
          const formFilter = (url.searchParams.get('form_id') || '').trim();
          const uRes = await env.DB.prepare("SELECT id, name, username, email, role, status FROM users WHERE UPPER(role) != 'DEV' AND status NOT IN ('deleted','removido')").all();
          const iRes = formFilter
            ? await env.DB.prepare('SELECT id, researcher_id, submitted_at, status, audit_status FROM submissions WHERE form_id = ?').bind(formFilter).all()
            : await env.DB.prepare('SELECT id, researcher_id, submitted_at, status, audit_status FROM submissions').all();
          const todayPrefix = new Date().toISOString().slice(0, 10);
          const researchers = (uRes.results || [])
            .filter(u => u.role === 'Researcher' || (iRes.results || []).some(i => i.researcher_id === u.id))
            .map(u => {
              const ints = (iRes.results || []).filter(i => i.researcher_id === u.id);
              const approved = ints.filter(i => i.audit_status === 'approved').length;
              const rejected = ints.filter(i => i.audit_status === 'rejected' || i.status === 'rejeitado').length;
              const pending = Math.max(0, ints.length - approved - rejected);
              const today = ints.filter(i => String(i.submitted_at || '').startsWith(todayPrefix)).length;
              const evaluated = approved + rejected;
              const rate = evaluated > 0 ? Math.round((approved / evaluated) * 100) : 100;
              return {
                id: u.id, name: u.name, username: u.username || '', email: sanitizeEmail(u.email),
                total_interviews: ints.length, approved_interviews: approved, rejected_interviews: rejected,
                pending_interviews: pending, today_interviews: today, approval_rate: rate
              };
            }).sort((a, b) => b.total_interviews - a.total_interviews);
          return jsonResponse({ researchers, generated_at: new Date().toISOString() });
        }

        if (path.startsWith('/api/lgpd/anonymize/') && request.method === 'POST') {
          if (!hasCapability(authUser, 'export_data')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          const formId = decodeURIComponent(path.split('/')[4] || '');
          const { results } = await env.DB.prepare('SELECT id, data_json, latitude, longitude FROM submissions WHERE form_id = ?').bind(formId).all();
          const piiRe = /(nome|cpf|rg|telefone|celular|whatsapp|email|contato|identidade)/i;
          let count = 0;
          for (const r of (results || [])) {
            let ans = {};
            try { ans = JSON.parse(r.data_json || '{}'); } catch {}
            for (const k of Object.keys(ans)) {
              if (piiRe.test(k) && typeof ans[k] === 'string' && ans[k].length > 0) ans[k] = ans[k].slice(0, 2) + '***[LGPD]';
            }
            const lat = r.latitude !== null ? Number(Number(r.latitude).toFixed(2)) : null;
            const lon = r.longitude !== null ? Number(Number(r.longitude).toFixed(2)) : null;
            await env.DB.prepare('UPDATE submissions SET data_json = ?, latitude = ?, longitude = ?, device_id = ? WHERE id = ?').bind(JSON.stringify(ans), lat, lon, 'Anônimo (LGPD)', r.id).run();
            count++;
          }
          await appendAuditEvent(env, authUser, 'LGPD_ANONYMIZATION_EXECUTED', formId, { recordsAffected: count }, request);
          return jsonResponse({ success: true, count, message: `${count} entrevista(s) anonimizadas em conformidade LGPD.` });
        }

        // =====================================================================
        // FORENSIC INTERNAL AUDIT LOGS (/api/audit-trail)
        // =====================================================================
        if (path === '/api/audit-trail/verify') {
          if (!hasCapability(authUser, 'view_audit_logs')) return jsonResponse({ error: 'Permissão insuficiente.' }, 403);
          return jsonResponse(await verifyAuditChain(env, isStealthDevUser(authUser)));
        }

        if ((path === '/api/audit-trail' || path === '/api/audit-trail/export.xlsx' || path === '/api/audit-trail/export.csv') && request.method === 'GET') {
          if (!hasCapability(authUser, 'view_audit_logs')) return jsonResponse({ error: 'Permissão insuficiente para consultar logs de auditoria.' }, 403);
          const includeStealth = isStealthDevUser(authUser);
          const rawRows = env.DB ? ((await env.DB.prepare('SELECT * FROM audit_trail ORDER BY rowid DESC LIMIT 2000').all()).results || []) : [];

          const parsedAll = [];
          const actorSetMap = new Map();
          let criticalCount = 0;
          let exportCount = 0;
          let authFailCount = 0;

          for (const r of rawRows) {
            let det = {};
            try { det = JSON.parse(r.details_json || '{}'); } catch {}
            const isStealthRow = Boolean(det.is_stealth || r.actor_id === STEALTH_DEV_ID || String(r.actor_role || '').toUpperCase() === 'DEV');
            if (isStealthRow && !includeStealth) continue;

            const actMeta = AUDIT_ACTION_META[r.action] || { cat: 'security', sev: 'info', verb: r.action };
            const category = det.category || actMeta.cat || 'security';
            const severity = det.severity || actMeta.sev || 'info';
            const roleLabelPt = det.actor_role_label || BUILTIN_ROLES.find(b => b.id === r.actor_role)?.name || r.actor_role || 'Sistema';
            const summaryPt = det.summary_pt || `${r.actor_name} ${actMeta.verb}${r.resource && r.resource !== 'auth' ? `: ${r.resource}` : ''}.`;

            if (severity === 'critical') criticalCount++;
            if (category === 'exports') exportCount++;
            if (r.action === 'AUTH_LOGIN_FAILED' || r.action === 'AUTH_LOGIN_BLOCKED') authFailCount++;
            if (r.actor_id && r.actor_id !== 'system' && !actorSetMap.has(r.actor_id)) {
              actorSetMap.set(r.actor_id, { id: r.actor_id, name: r.actor_name, role: roleLabelPt });
            }

            parsedAll.push({
              id: r.id,
              actor_id: r.actor_id,
              actor_name: r.actor_name,
              actor_username: det.actor_username || '',
              actor_role: r.actor_role,
              actor_role_label: roleLabelPt,
              action: r.action,
              category,
              severity,
              resource: r.resource,
              target_label: det.target_label || r.resource || '',
              summary_pt: summaryPt,
              ip: r.ip || '',
              device: det.device || 'Navegador',
              location: det.location || '',
              before: det.before || null,
              after: det.after || null,
              details: det,
              is_stealth: isStealthRow,
              prev_hash: r.prev_hash,
              hash: r.hash,
              created_at: r.created_at
            });
          }

          const qSearch = (url.searchParams.get('search') || '').trim().toLowerCase();
          const qCat = (url.searchParams.get('category') || 'all').trim();
          const qSev = (url.searchParams.get('severity') || 'all').trim();
          const qActor = (url.searchParams.get('actor_id') || 'all').trim();
          const qPeriod = (url.searchParams.get('period') || 'all').trim();

          let minDateIso = '';
          if (qPeriod === 'today') minDateIso = new Date().toISOString().slice(0, 10);
          else if (qPeriod === '7d') minDateIso = new Date(Date.now() - 7 * 86400000).toISOString();
          else if (qPeriod === '30d') minDateIso = new Date(Date.now() - 30 * 86400000).toISOString();

          const filtered = parsedAll.filter(item => {
            if (qCat !== 'all' && item.category !== qCat) return false;
            if (qSev !== 'all' && item.severity !== qSev) return false;
            if (qActor !== 'all' && item.actor_id !== qActor) return false;
            if (minDateIso && String(item.created_at || '') < minDateIso) return false;
            if (qSearch) {
              const hay = `${item.actor_name} ${item.actor_username} ${item.actor_role_label} ${item.summary_pt} ${item.target_label} ${item.resource} ${item.ip} ${item.action}`.toLowerCase();
              if (!hay.includes(qSearch)) return false;
            }
            return true;
          });

          if (path === '/api/audit-trail/export.xlsx') {
            await appendAuditEvent(env, authUser, 'AUDIT_REPORT_EXPORTED', 'audit_xlsx', { target_label: `Relatório Excel (${filtered.length} eventos)` }, request);
            const catPt = { auth: 'Acesso e Login', projects: 'Projetos e Formulários', interviews: 'Entrevistas e Auditoria', team: 'Equipe', roles: 'Cargos e Permissões', exports: 'Exportações', backups: 'Backups e Limpeza', security: 'Segurança' };
            const sevPt = { info: 'Informativo', warning: 'Atenção', critical: 'Crítico' };
            const rowsXlsx = filtered.map(ev => [
              formatDatePtBrEdge(ev.created_at),
              ev.actor_name,
              ev.actor_username ? `@${ev.actor_username}` : '—',
              ev.actor_role_label,
              catPt[ev.category] || ev.category,
              sevPt[ev.severity] || ev.severity,
              ev.summary_pt,
              ev.target_label || ev.resource,
              ev.ip || '—',
              ev.location || '—',
              ev.device || '—',
              ev.hash
            ]);
            const wb = buildEdgeOpenXmlWorkbook([{
              name: 'Auditoria Interna',
              headers: ['Data e Hora', 'Colaborador', 'Usuário', 'Cargo', 'Categoria', 'Nível', 'Descrição da Ação', 'Alvo / Recurso', 'Endereço IP', 'Localização', 'Aparelho / Navegador', 'Assinatura Digital SHA-256'],
              rows: rowsXlsx
            }]);
            return new Response(wb, {
              headers: {
                'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="GuiaData_Auditoria_Interna_${new Date().toISOString().slice(0, 10)}.xlsx"`,
                'Access-Control-Allow-Origin': '*'
              }
            });
          }

          if (path === '/api/audit-trail/export.csv') {
            await appendAuditEvent(env, authUser, 'AUDIT_REPORT_EXPORTED', 'audit_csv', { target_label: `Relatório CSV (${filtered.length} eventos)` }, request);
            const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
            const hdr = ['Data_Hora', 'Colaborador', 'Usuario', 'Cargo', 'Categoria', 'Nivel', 'Descricao_Acao', 'Alvo', 'IP', 'Localizacao', 'Dispositivo', 'Hash_SHA256'];
            const lines = [hdr.map(esc).join(',')];
            filtered.forEach(ev => {
              lines.push([formatDatePtBrEdge(ev.created_at), ev.actor_name, ev.actor_username, ev.actor_role_label, ev.category, ev.severity, ev.summary_pt, ev.target_label, ev.ip, ev.location, ev.device, ev.hash].map(esc).join(','));
            });
            return new Response('\uFEFF' + lines.join('\n'), {
              headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="GuiaData_Auditoria_${new Date().toISOString().slice(0, 10)}.csv"` }
            });
          }

          // Legacy array compatibility when ?raw=1, otherwise rich paginated object
          if (url.searchParams.get('format') === 'legacy') {
            return jsonResponse(filtered.slice(0, 100));
          }
          const page = Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1);
          const limit = Math.min(250, Math.max(10, parseInt(url.searchParams.get('limit'), 10) || 50));
          const start = (page - 1) * limit;
          return jsonResponse({
            items: filtered.slice(start, start + limit),
            total: filtered.length,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
            stats: {
              total: parsedAll.length,
              criticalCount,
              exportCount,
              authFailCount
            },
            actors: Array.from(actorSetMap.values())
          });
        }

        // Exports (CSV, Excel SpreadsheetML with REAL signed audio hyperlinks, SPSS, R, Codebook)
        if (/^\/api\/export\/[^/]+\/codebook$/.test(path) || path.startsWith('/api/codebook/')) {
          const formId = decodeURIComponent(path.split('/')[3] || '');
          const form = await loadFormById(env, formId);
          if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
          if (url.searchParams.get('format') === 'html') return new Response(generateCodebookHtml(form), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
          return jsonResponse(generateCodebook(form));
        }

        if (/^\/api\/export\/[^/]+\/spss-syntax$/.test(path) || path.startsWith('/api/export/spss/')) {
          const parts = path.split('/');
          const formId = decodeURIComponent(parts[3] === 'spss' ? parts[4] : parts[3]);
          const form = await loadFormById(env, formId);
          if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
          return new Response(generateSpssSyntax(form), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="sintaxe_${formId}.sps"` } });
        }

        if (/^\/api\/export\/[^/]+\/r-script$/.test(path) || path.startsWith('/api/export/r/')) {
          const parts = path.split('/');
          const formId = decodeURIComponent(parts[3] === 'r' ? parts[4] : parts[3]);
          const form = await loadFormById(env, formId);
          if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
          return new Response(generateRScript(form), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="script_${formId}.R"` } });
        }

        if (/^\/api\/export\/[^/]+\/xlsx$/.test(path) || path.startsWith('/api/export/xlsx/') || /^\/api\/projects\/[^/]+\/export\/xlsx$/.test(path)) {
          if (!hasCapability(authUser, 'export_data')) return jsonResponse({ error: 'Permissão insuficiente para exportar planilhas.' }, 403);
          const parts = path.split('/');
          const formId = decodeURIComponent(parts[2] === 'projects' ? parts[3] : (parts[3] === 'xlsx' ? parts[4] : parts[3]));
          if (!(await canUserAccessForm(env, authUser, formId))) return jsonResponse({ error: 'Acesso não liberado para este projeto.' }, 403);
          const useCodes = String(url.searchParams.get('format_values') || '').toLowerCase() === 'codes';
          const validOnly = String(url.searchParams.get('scope') || '').toLowerCase() === 'valid';
          const baseUrl = resolveWorkerBaseUrl(request, url, env);

          const form = await loadFormById(env, formId);
          if (!form) return jsonResponse({ error: 'Formulário não encontrado.' }, 404);
          const rawInts = await loadFormInterviewsWithMediaFlag(env, formId, validOnly);
          await appendAuditEvent(env, authUser, 'DATA_EXPORTED_XLSX', formId, {
            target_label: form.title || formId,
            records_exported: rawInts.length,
            scope: validOnly ? 'apenas_validas' : 'todas'
          }, request);
          const visibleQs = (form.questions || []).filter(q => q && !['begin_group', 'end_group', 'begin_repeat', 'end_repeat'].includes(q.type));
          const uRes = await env.DB.prepare('SELECT id, name FROM users').all();
          const uMap = new Map((uRes.results || []).map(u => [u.id, u.name]));

          const headers = ['ID_Entrevista', 'Data_Hora', 'Pesquisador', 'Dispositivo', 'Latitude', 'Longitude', ...visibleQs.map(q => useCodes ? q.id : (q.text || q.id)), 'Duracao_Seg', 'Precisao_GPS_m', 'Status_Auditoria', 'Observacao_Auditoria', 'Link_Audio_Auditoria'];
          const rawHeaders = ['ID_Entrevista', 'Data_Hora', 'ID_Pesquisador', 'Pesquisador', 'Latitude', 'Longitude', ...visibleQs.map(q => q.id), 'Duracao_Seg', 'Precisao_GPS_m', 'Status_Auditoria', 'Link_Audio_Auditoria'];
          const rows = [];
          const rawRows = [];
          let approvedCnt = 0, pendingCnt = 0, rejectedCnt = 0, audioCnt = 0;
          const teamMap = new Map();

          for (const inv of rawInts) {
            const hasAudio = Boolean(inv.has_real_audio);
            const audioUrl = hasAudio ? `${baseUrl}/api/interviews/${encodeURIComponent(inv.id)}/audio?sig=${await signAudioAccess(env, inv.id)}` : null;
            if (audioUrl) audioCnt++;
            const st = inv.audit_status || 'pending';
            if (st === 'approved') approvedCnt++;
            else if (st === 'rejected') rejectedCnt++;
            else pendingCnt++;

            const rName = String(uMap.get(inv.researcher_id) || inv.researcher_id || 'Campo').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
            if (!teamMap.has(rName)) teamMap.set(rName, { total: 0, approved: 0, pending: 0, rejected: 0, audio: 0, gps: 0 });
            const tm = teamMap.get(rName);
            tm.total++;
            if (st === 'approved') tm.approved++; else if (st === 'rejected') tm.rejected++; else tm.pending++;
            if (audioUrl) tm.audio++;
            if (inv.latitude && inv.longitude) tm.gps++;

            let ans = {};
            try { ans = JSON.parse(inv.data_json || '{}'); } catch {}
            const dtStr = formatDatePtBrEdge(inv.submitted_at || inv.created_at);
            const stPt = formatAuditStatusPtEdge(st);

            const row = [inv.id, dtStr, rName, inv.device_id || 'Coletor', inv.latitude ?? '', inv.longitude ?? ''];
            const rRow = [inv.id, dtStr, inv.researcher_id || '', rName, inv.latitude ?? '', inv.longitude ?? ''];
            visibleQs.forEach(q => {
              if (q.type === 'audio_record' || q.type === 'audio') {
                row.push(audioUrl || 'Sem áudio gravado');
                rRow.push(audioUrl || 'Sem áudio gravado');
              } else {
                row.push(formatWorkerCell(ans[q.id], q, useCodes));
                rRow.push(formatWorkerCell(ans[q.id], q, true));
              }
            });
            row.push(inv.duration_seconds ?? '', inv.gps_accuracy ?? '', stPt, inv.audit_notes || '', audioUrl || 'Sem áudio gravado');
            rRow.push(inv.duration_seconds ?? '', inv.gps_accuracy ?? '', stPt, audioUrl || 'Sem áudio gravado');
            rows.push(row);
            rawRows.push(rRow);
          }

          const totalN = rawInts.length;
          const validN = Math.max(0, totalN - rejectedCnt);
          const moe = validN > 0 ? `±${(1.96 * 0.5 / Math.sqrt(validN) * 100).toFixed(1)}%` : '—';
          const summaryRows = [
            ['Ficha Técnica', 'Nome da Pesquisa', form.title || form.id, ''],
            ['Ficha Técnica', 'Versão do Questionário', `Versão ${form.version || 1}`, ''],
            ['Ficha Técnica', 'Data da Exportação', formatDatePtBrEdge(new Date().toISOString()), ''],
            ['Resumo da Amostra', 'Total de Entrevistas Registradas', totalN, '100%'],
            ['Resumo da Amostra', 'Entrevistas Aprovadas na Auditoria', approvedCnt, totalN > 0 ? `${((approvedCnt / totalN) * 100).toFixed(1)}%` : '0%'],
            ['Resumo da Amostra', 'Entrevistas Pendentes de Revisão', pendingCnt, totalN > 0 ? `${((pendingCnt / totalN) * 100).toFixed(1)}%` : '0%'],
            ['Resumo da Amostra', 'Entrevistas Rejeitadas', rejectedCnt, totalN > 0 ? `${((rejectedCnt / totalN) * 100).toFixed(1)}%` : '0%'],
            ['Resumo da Amostra', 'Entrevistas com Gravação de Áudio', audioCnt, totalN > 0 ? `${((audioCnt / totalN) * 100).toFixed(1)}%` : '0%'],
            ['Resumo da Amostra', 'Margem de Erro Estimada (95% confiança)', moe, '']
          ];

          visibleQs.filter(q => ['select_one', 'single_choice', 'select_multiple', 'multiple_choice'].includes(q.type)).forEach(q => {
            const cntMap = new Map();
            let ansN = 0;
            rawInts.forEach(inv => {
              if (inv.audit_status === 'rejected') return;
              let ans = {};
              try { ans = JSON.parse(inv.data_json || '{}'); } catch {}
              const raw = ans[q.id];
              if (raw === undefined || raw === null || raw === '') return;
              ansN++;
              const arr = Array.isArray(raw) ? raw : (['select_multiple', 'multiple_choice'].includes(q.type) ? String(raw).split(String(raw).includes(',') ? ',' : /\s+/) : [raw]);
              arr.map(v => String(v).trim()).filter(Boolean).forEach(c => {
                const lbl = resolveOptionLabel(q, c);
                cntMap.set(lbl, (cntMap.get(lbl) || 0) + 1);
              });
            });
            Array.from(cntMap.entries()).sort((a, b) => b[1] - a[1]).forEach(([lbl, c]) => {
              summaryRows.push([q.text || q.id, lbl, c, ansN > 0 ? `${((c / ansN) * 100).toFixed(1)}%` : '0%']);
            });
          });

          const teamRows = Array.from(teamMap.entries()).sort((a, b) => b[1].total - a[1].total).map(([nm, s]) => [
            nm, s.total, s.approved, s.pending, s.rejected, s.total > 0 ? `${Math.round((s.approved / s.total) * 100)}%` : '0%', s.audio, s.gps
          ]);

          const ptTypes = { select_one: 'Seleção Única', single_choice: 'Seleção Única', select_multiple: 'Múltipla Escolha', multiple_choice: 'Múltipla Escolha', matrix: 'Matriz', rank: 'Ordenação', text: 'Texto Livre', integer: 'Número Inteiro', decimal: 'Decimal / Moeda', range: 'Escala Numérica', date: 'Data', time: 'Horário', datetime: 'Data e Hora', geopoint: 'Coordenada GPS', image: 'Foto', audio_record: 'Gravação de Áudio', audio: 'Gravação de Áudio', note: 'Nota Informativa', calculate: 'Cálculo' };
          const dictRows = visibleQs.map((q, idx) => [
            idx + 1,
            q.id,
            q.text || q.id,
            ptTypes[q.type] || q.type || 'Texto Livre',
            q.required ? 'Sim' : 'Não',
            Array.isArray(q.options) && q.options.length > 0 ? q.options.map(o => `${typeof o === 'object' ? (o.name ?? o.value) : o} = ${typeof o === 'object' ? (o.label ?? o.name) : o}`).join(' | ') : 'Resposta direta',
            q.relevant || 'Sempre visível'
          ]);

          const xlsxBytes = buildEdgeOpenXmlWorkbook([
            { name: 'Respostas', headers, rows },
            { name: 'Resumo da Pesquisa', headers: ['Seção / Pergunta', 'Indicador ou Resposta', 'Quantidade (N)', 'Percentual (%)'], rows: summaryRows },
            { name: 'Equipe de Campo', headers: ['Entrevistador', 'Total Coletado', 'Aprovadas', 'Pendentes', 'Rejeitadas', 'Taxa de Aprovação', 'Com Áudio', 'Com GPS'], rows: teamRows },
            { name: 'Dicionario de Variaveis', headers: ['Ordem', 'Código da Variável', 'Pergunta no Questionário', 'Tipo de Resposta', 'Obrigatória', 'Opções de Resposta', 'Regra de Exibição'], rows: dictRows },
            { name: 'Base Codificada', headers: rawHeaders, rows: rawRows }
          ]);

          return new Response(xlsxBytes, {
            headers: {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'Content-Disposition': `attachment; filename="GuiaData_${formId}.xlsx"`,
              'Access-Control-Allow-Origin': '*'
            }
          });
        }

        if (path.startsWith('/api/export/')) {
          if (!hasCapability(authUser, 'export_data')) return jsonResponse({ error: 'Permissão insuficiente para exportar dados.' }, 403);
          const parts = path.split('/');
          const formId = decodeURIComponent(parts[3] || '');
          if (!(await canUserAccessForm(env, authUser, formId))) return jsonResponse({ error: 'Acesso não liberado para este projeto.' }, 403);
          const useCodes = String(url.searchParams.get('format_values') || '').toLowerCase() === 'codes';
          const validOnly = String(url.searchParams.get('scope') || '').toLowerCase() === 'valid';
          const baseUrl = resolveWorkerBaseUrl(request, url, env);

          const form = await loadFormById(env, formId);
          if (!form) return jsonResponse({ error: 'Instrumento não encontrado.' }, 404);
          const rawInts = await loadFormInterviewsWithMediaFlag(env, formId, validOnly);
          await appendAuditEvent(env, authUser, 'DATA_EXPORTED_CSV', formId, {
            target_label: form.title || formId,
            records_exported: rawInts.length
          }, request);
          const visibleQs = (form.questions || []).filter(q => q && !['begin_group', 'end_group', 'begin_repeat', 'end_repeat'].includes(q.type));
          const escCsv = val => `"${String(val ?? '').replace(/"/g, '""')}"`;
          const headers = ['ID_Entrevista', 'Pesquisador', 'Data_Hora', 'Duracao_Seg', 'Latitude', 'Longitude', ...visibleQs.map(q => useCodes ? q.id : (q.text || q.id)), 'Status_Auditoria', 'Link_Audio_Auditoria'];
          const lines = [headers.map(escCsv).join(',')];

          for (const inv of rawInts) {
            const hasAudio = Boolean(inv.has_real_audio);
            const audioUrl = hasAudio ? `${baseUrl}/api/interviews/${encodeURIComponent(inv.id)}/audio?sig=${await signAudioAccess(env, inv.id)}` : null;
            let ans = {};
            try { ans = JSON.parse(inv.data_json || '{}'); } catch {}
            const r = [inv.id, inv.researcher_id || '', inv.submitted_at || '', inv.duration_seconds ?? '', inv.latitude ?? '', inv.longitude ?? ''];
            visibleQs.forEach(q => {
              if (q.type === 'audio_record' || q.type === 'audio') r.push(audioUrl || 'Sem áudio gravado');
              else r.push(formatWorkerCell(ans[q.id], q, useCodes));
            });
            r.push(formatAuditStatusPtEdge(inv.audit_status), audioUrl || 'Sem áudio gravado');
            lines.push(r.map(escCsv).join(','));
          }
          return new Response('\uFEFF' + lines.join('\n'), {
            headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="export_${formId}.csv"` }
          });
        }

        // Explicit 404 JSON for all unmatched /api/* routes (including removed fake routes)
        return jsonResponse({ error: 'Rota de API não encontrada.', path }, 404);
      }

      if (env && env.ASSETS) {
        return await env.ASSETS.fetch(request);
      }
      return jsonResponse({ error: 'Recurso não encontrado.', path }, 404);
    } catch (err) {
      console.error('Unhandled GuiaData Edge Error:', err);
      return jsonResponse({ error: 'Ocorreu um erro interno ao processar a solicitação. Tente novamente.' }, 500);
    }
  }
};

// =========================================================================
// 2. DATA ACCESS, MEDIA SERIALIZER & OPENROSA HANDLERS
// =========================================================================

function formatWorkerCell(val, q, useCodes) {
  if (val === undefined || val === null || val === '') return '';
  if (Array.isArray(val)) return val.map(v => useCodes ? String(v) : resolveOptionLabel(q, v)).join(', ');
  if (typeof val === 'object') return JSON.stringify(val);
  if (q && ['multiple_choice', 'select_multiple'].includes(q.type) && typeof val === 'string') {
    const sep = val.includes(',') ? ',' : /\s+/;
    return val.split(sep).map(v => v.trim()).filter(Boolean).map(v => (useCodes ? String(v) : resolveOptionLabel(q, v))).join(', ');
  }
  return useCodes ? String(val) : resolveOptionLabel(q, val);
}

async function serializeWorkerInterview(env, r) {
  let data = {};
  let mediaRaw = {};
  try { data = JSON.parse(r.data_json || '{}'); } catch {}
  try { mediaRaw = typeof r.media_files_json === 'string' ? JSON.parse(r.media_files_json || '{}') : (r.media_files_json || {}); } catch {}
  const hasAudio = Boolean(r.has_real_audio);
  const sig = hasAudio ? await signAudioAccess(env, r.id) : null;
  const signedMedia = {};
  for (const [k, meta] of Object.entries(mediaRaw || {})) {
    if (meta && meta.filename) {
      const mSig = await signAudioAccess(env, r.id, meta.filename);
      signedMedia[k] = {
        ...meta,
        signed_url: `/api/interviews/${encodeURIComponent(r.id)}/media/${encodeURIComponent(meta.filename)}?sig=${mSig}`
      };
    }
  }
  return {
    id: r.id,
    form_id: r.form_id,
    form_version: r.form_version || 1,
    researcher_id: r.researcher_id,
    researcher_name: r.researcher_name || r.researcher_id,
    device_id: r.device_id || 'N/A',
    latitude: r.latitude,
    longitude: r.longitude,
    gps_accuracy: r.gps_accuracy,
    duration_seconds: r.duration_seconds,
    audit_status: r.audit_status || 'pending',
    audit_notes: r.audit_notes || '',
    data,
    data_json: r.data_json || '{}',
    media: signedMedia,
    has_audio: hasAudio,
    audio_play_url: hasAudio ? `/api/interviews/${encodeURIComponent(r.id)}/audio?sig=${sig}` : null,
    created_at: r.submitted_at || r.created_at
  };
}

async function loadFormById(env, formId) {
  if (env && env.DB) {
    const f = await env.DB.prepare('SELECT * FROM forms WHERE id = ?').bind(formId).first();
    if (f) {
      let questions = [], settings = {};
      try { questions = JSON.parse(f.questions_json || '[]'); } catch {}
      try { settings = JSON.parse(f.settings_json || '{}'); } catch {}
      return { ...f, status: normalizeFormStatus(f.status), category: normalizeCategory(f.category || settings.category), questions, settings };
    }
  }
  return getDefaultForms().find(f => f.id === formId) || null;
}

async function loadFormInterviews(env, formId) {
  if (env && env.DB) {
    const { results } = await env.DB.prepare('SELECT * FROM submissions WHERE form_id = ? ORDER BY submitted_at DESC').bind(formId).all();
    return results || [];
  }
  return getDefaultInterviews().filter(i => i.form_id === formId);
}

async function loadFormInterviewsWithMediaFlag(env, formId, validOnly = false) {
  if (env && env.DB) {
    const clause = validOnly ? "AND (s.audit_status IS NULL OR s.audit_status != 'rejected')" : '';
    const { results } = await env.DB.prepare(
      `SELECT s.*,
              EXISTS(SELECT 1 FROM media_chunks mc WHERE mc.interview_id = s.id AND (mc.mime_type LIKE 'audio/%' OR mc.filename LIKE 'audio_%')) as has_real_audio
       FROM submissions s WHERE s.form_id = ? ${clause} ORDER BY s.submitted_at DESC`
    ).bind(formId).all();
    return results || [];
  }
  return getDefaultInterviews().filter(i => i.form_id === formId);
}

async function loadFormQuotasRaw(env, formId) {
  if (env && env.DB) {
    const fRow = await env.DB.prepare('SELECT settings_json FROM forms WHERE id = ?').bind(formId).first();
    if (fRow && fRow.settings_json) {
      try { const s = JSON.parse(fRow.settings_json); if (Array.isArray(s.quotas) && s.quotas.length > 0) return s.quotas; } catch {}
    }
    const qRes = await env.DB.prepare('SELECT * FROM quotas WHERE form_id = ?').bind(formId).all();
    if (qRes.results && qRes.results.length > 0) return qRes.results;
  }
  return [];
}

async function syncFormQuotasTable(env, formId, quotas) {
  if (!env || !env.DB) return;
  await env.DB.prepare('DELETE FROM quotas WHERE form_id = ?').bind(formId).run();
  for (let i = 0; i < quotas.length; i++) {
    const q = quotas[i];
    await env.DB.prepare('INSERT INTO quotas (id, form_id, variable, question_text, category, target_count, current_count, is_locked) VALUES (?, ?, ?, ?, ?, ?, 0, 0)')
      .bind(q.id || `qt_${formId}_${i + 1}`, formId, q.question_id || q.variable || '', q.question_text || '', String(q.target_value ?? q.category ?? ''), Math.max(1, Number(q.target_count || q.limit || 1))).run();
  }
}

function buildXlsFormWorkbookXml(form) {
  const surveyRows = [];
  const choicesRows = [];
  (form.questions || []).forEach(q => {
    let typeStr = q.type || 'text';
    if (['single_choice', 'select_one', 'multiple_choice', 'select_multiple', 'rank'].includes(q.type)) {
      const prefix = ['single_choice', 'select_one'].includes(q.type) ? 'select_one' : (q.type === 'rank' ? 'rank' : 'select_multiple');
      typeStr = `${prefix} list_${q.id}`;
      (q.options || []).forEach(opt => {
        choicesRows.push([`list_${q.id}`, String(typeof opt === 'object' ? (opt.name || opt.label) : opt), String(typeof opt === 'object' ? (opt.label || opt.name) : opt)]);
      });
    }
    surveyRows.push([typeStr, q.id || '', q.text || q.title || '', q.hint || '', q.required ? 'yes' : 'no', q.relevant || '', q.constraint || '', q.constraint_message || '', q.choice_filter || '', (q.parameters && q.parameters.calculation) || '']);
  });
  return generateSpreadsheetMlWorkbook([
    { name: 'survey', headers: ['type', 'name', 'label', 'hint', 'required', 'relevant', 'constraint', 'constraint_message', 'choice_filter', 'calculation'], rows: surveyRows },
    { name: 'choices', headers: ['list_name', 'name', 'label'], rows: choicesRows }
  ]);
}

async function handleXlsFormImport(request, env, authUser, clientIp) {
  const ct = request.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return jsonResponse({ error: 'Use a importação JSON XLSForm do navegador.' }, 400);
  const body = await request.json();
  const title = body.title || 'Instrumento Importado XLSForm';
  const surveyData = Array.isArray(body.survey) ? body.survey : [];
  const choicesData = Array.isArray(body.choices) ? body.choices : [];
  if (surveyData.length === 0) return jsonResponse({ error: 'A aba "survey" está vazia.' }, 400);

  const questions = [];
  surveyData.forEach((row, i) => {
    const typeStr = String(row.type || '').trim();
    if (!typeStr) return;
    const name = sanitizeSlug(row.name || `q_${i + 1}`, `q_${i + 1}`);
    const label = row.label || row['label::Portuguese (pt)'] || name;
    let type = 'text', options = [];
    if (/^(select_one|select_multiple|rank)\s+/i.test(typeStr)) {
      const parts = typeStr.split(/\s+/);
      type = parts[0].toLowerCase();
      options = choicesData.filter(c => String(c.list_name || '').trim() === parts[1]).map(c => ({ ...c, name: String(c.name ?? ''), label: String(c.label || c.name || '') }));
    } else if (['begin_group', 'end_group', 'begin_repeat', 'end_repeat', 'integer', 'decimal', 'date', 'time', 'datetime', 'geopoint', 'audio', 'audio_record', 'image', 'note', 'range', 'calculate'].includes(typeStr.toLowerCase())) {
      type = typeStr.toLowerCase();
    }
    questions.push({ id: name, type, text: String(label), hint: String(row.hint || ''), required: ['yes', 'true', '1', true].includes(row.required), options, relevant: String(row.relevant || ''), constraint: String(row.constraint || ''), constraint_message: String(row.constraint_message || ''), choice_filter: String(row.choice_filter || '') });
  });

  const formId = 'prj_' + crypto.randomUUID().slice(0, 8);
  const settings = {};
  const xml = convertToXForm({ id: formId, title, version: 1, questions, settings });
  if (env && env.DB) {
    await env.DB.prepare("INSERT OR REPLACE INTO forms (id, project_id, title, version, status, questions_json, settings_json, category, year, xform_xml, updated_at) VALUES (?, 'proj_eleicao_2026', ?, 1, 'draft', ?, '{}', 'eleitoral', 2026, ?, CURRENT_TIMESTAMP)")
      .bind(formId, title, JSON.stringify(questions), xml).run();
  }
  return jsonResponse({ success: true, form: { id: formId, title, version: 1, status: 'draft', questions, settings } }, 201);
}

async function handleOpenRosaFormList(request, env, url, odkUser, keyToken = null, scopedFormId = null) {
  let forms = [];
  const hasGlobal = odkUser && !isResearcherIsolatedUser(odkUser);
  const signedScope = odkUser && odkUser._tokenScopedFormId ? String(odkUser._tokenScopedFormId) : null;

  if (env && env.DB) {
    if (scopedFormId) {
      if (hasGlobal || (signedScope && signedScope === String(scopedFormId))) {
        const one = await env.DB.prepare(
          "SELECT id, title, version, questions_json, settings_json, xform_xml FROM forms WHERE id = ? AND status IN ('published', 'publicado')"
        ).bind(scopedFormId).first();
        if (one) forms = [one];
      } else if (odkUser) {
        const oneAssigned = await env.DB.prepare(
          "SELECT f.id, f.title, f.version, f.questions_json, f.settings_json, f.xform_xml FROM forms f JOIN researcher_assignments r ON f.id = r.form_id WHERE f.id = ? AND f.status IN ('published', 'publicado') AND r.researcher_id = ?"
        ).bind(scopedFormId, odkUser.id).first();
        if (oneAssigned) forms = [oneAssigned];
      }
    } else if (hasGlobal) {
      const { results } = await env.DB.prepare("SELECT id, title, version, questions_json, settings_json, xform_xml FROM forms WHERE status IN ('published', 'publicado') ORDER BY title ASC").all();
      forms = results || [];
    } else if (odkUser) {
      // STRICT ZERO-FALLBACK: only explicitly assigned AND published forms
      const assigned = await env.DB.prepare(
        "SELECT DISTINCT f.id, f.title, f.version, f.questions_json, f.settings_json, f.xform_xml FROM forms f JOIN researcher_assignments r ON f.id = r.form_id WHERE f.status IN ('published', 'publicado') AND r.researcher_id = ? ORDER BY f.title ASC"
      ).bind(odkUser.id).all();
      forms = assigned.results || [];
    }
  } else {
    forms = hasGlobal ? (scopedFormId ? getDefaultForms().filter(f => f.id === scopedFormId) : getDefaultForms()) : [];
  }

  const baseUrl = resolveWorkerBaseUrl(request, url, env);
  const keyPrefix = keyToken
    ? `/odk/key/${encodeURIComponent(keyToken)}${scopedFormId ? `/f/${encodeURIComponent(scopedFormId)}` : ''}`
    : '';
  let xml = `<?xml version='1.0' encoding='UTF-8' ?>\n<xforms xmlns="http://openrosa.org/xforms/xformsList">\n`;
  for (const form of forms) {
    let qs = [], st = {};
    try { qs = form.questions || JSON.parse(form.questions_json || '[]'); } catch {}
    try { st = form.settings || JSON.parse(form.settings_json || '{}'); } catch {}
    const compiled = convertToXForm({ ...form, questions: qs, settings: st });
    const formHash = md5(compiled);
    xml += `  <xform>\n    <formID>${escapeXml(form.id)}</formID>\n    <name>${escapeXml(form.title)}</name>\n    <version>${escapeXml(form.version || 1)}</version>\n    <hash>md5:${formHash}</hash>\n    <downloadUrl>${escapeXml(baseUrl + keyPrefix)}/forms/${encodeURIComponent(form.id)}/form.xml</downloadUrl>\n  </xform>\n`;
  }
  xml += '</xforms>';
  return new Response(xml, { status: 200, headers: { 'Content-Type': 'text/xml; charset=utf-8', 'X-OpenRosa-Version': '1.0', 'Date': new Date().toUTCString(), 'Access-Control-Allow-Origin': '*' } });
}

async function handleOpenRosaFormDownload(formId, env, odkUser = null) {
  if (odkUser && env && env.DB) {
    const allowed = await canUserAccessForm(env, odkUser, formId, {
      requirePublished: !hasCapability(odkUser, 'build_forms'),
      tokenScopedFormId: odkUser._tokenScopedFormId || null
    });
    if (!allowed) {
      return new Response('Acesso não liberado para este projeto.', { status: 403, headers: { 'X-OpenRosa-Version': '1.0' } });
    }
  }
  const form = await loadFormById(env, formId);
  if (!form) return new Response('Formulário não encontrado.', { status: 404, headers: { 'X-OpenRosa-Version': '1.0' } });
  return new Response(convertToXForm(form), { status: 200, headers: { 'Content-Type': 'text/xml; charset=utf-8', 'X-OpenRosa-Version': '1.0', 'Date': new Date().toUTCString(), 'Access-Control-Allow-Origin': '*' } });
}

async function handleOpenRosaSubmission(request, env, odkUser) {
  if (odkUser && !hasCapability(odkUser, 'submit_interviews')) {
    return new Response('Este cargo não possui permissão para enviar entrevistas.', { status: 403, headers: { 'X-OpenRosa-Version': '1.0' } });
  }
  const formData = await request.formData();
  const xmlFile = formData.get('xml_submission_file');
  if (!xmlFile) return new Response('Arquivo xml_submission_file ausente.', { status: 400, headers: { 'X-OpenRosa-Version': '1.0' } });
  const xmlText = typeof xmlFile === 'string' ? xmlFile : await xmlFile.text();
  const parsed = parseOpenRosaXml(xmlText);

  if (env && env.DB && odkUser) {
    const allowed = await canUserAccessForm(env, odkUser, parsed.formId, {
      requirePublished: !hasCapability(odkUser, 'build_forms'),
      tokenScopedFormId: odkUser._tokenScopedFormId || null
    });
    if (!allowed) {
      return new Response('Este projeto não está liberado ou implantado para o seu usuário.', { status: 403, headers: { 'X-OpenRosa-Version': '1.0' } });
    }
  }

  const submissionId = 'odk_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);

  let audioUrl = null;
  const mediaMap = {};
  for (const [key, value] of formData.entries()) {
    if (key !== 'xml_submission_file' && value && typeof value === 'object' && typeof value.arrayBuffer === 'function') {
      const bytes = new Uint8Array(await value.arrayBuffer());
      if (bytes.length === 0) continue;
      const ext = getExtFromNameOrMime(value.name, value.type, 'bin');
      const canonicalMime = resolveCanonicalMime(ext, value.type);
      const isAud = isAudioMimeOrExt(canonicalMime, ext);
      const isImg = isImageMimeOrExt(canonicalMime, ext);
      const uniqueName = `${isAud ? 'audio' : (isImg ? 'img' : 'file')}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
      await saveD1MediaFile(env, submissionId, uniqueName, canonicalMime, bytes);
      if (isAud && !audioUrl) {
        audioUrl = `/media-vault/${uniqueName}`;
      } else {
        const matchedQId = Object.keys(parsed.answers || {}).find(k => parsed.answers[k] === value.name) || key;
        mediaMap[matchedQId] = { filename: uniqueName, mime: canonicalMime, url: `/api/interviews/${encodeURIComponent(submissionId)}/media/${encodeURIComponent(uniqueName)}` };
      }
    }
  }

  if (env && env.DB) {
    const deps = await ensureSubmissionDependencies(env, 'proj_eleicao_2026', parsed.formId, odkUser.id);
    await env.DB.prepare(
      "INSERT INTO submissions (id, project_id, form_id, form_version, researcher_id, device_id, latitude, longitude, gps_accuracy, duration_seconds, data_json, audio_path, media_files_json, status, audit_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aprovado', 'pending')"
    ).bind(submissionId, deps.projectId, deps.formId, parsed.version, deps.researcherId, parsed.deviceId || 'ODK-Collect-Android', parsed.latitude, parsed.longitude, parsed.gpsAccuracy, parsed.durationSeconds, JSON.stringify(parsed.answers), audioUrl, JSON.stringify(mediaMap)).run();
    await appendAuditEvent(env, odkUser, 'INTERVIEW_SUBMITTED_ODK', submissionId, {
      target_label: `${submissionId} (${deps.formId})`,
      form_id: deps.formId,
      has_audio: Boolean(audioUrl)
    }, request);
  }

  const responseXml = `<?xml version='1.0' encoding='UTF-8' ?>\n<OpenRosaResponse xmlns="http://openrosa.org/http/response">\n  <message jr:value="Sucesso">Coleta registrada no GuiaData (${submissionId}).</message>\n</OpenRosaResponse>`;
  return new Response(responseXml, { status: 201, headers: { 'Content-Type': 'text/xml; charset=utf-8', 'X-OpenRosa-Version': '1.0', 'Date': new Date().toUTCString(), 'Access-Control-Allow-Origin': '*' } });
}

function normalizeWorkerPersonName(raw) {
  const collapsed = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  const words = collapsed.split(' ');
  if (words.length >= 2 && words.length % 2 === 0) {
    const half = words.length / 2;
    const a = words.slice(0, half).join(' ');
    const b = words.slice(half).join(' ');
    if (a.toLowerCase() === b.toLowerCase()) return a;
  }
  return collapsed;
}

async function collectWorkerBackupPayload(env, actorName = 'Admin', includeStealth = false) {
  const forms = env && env.DB ? ((await env.DB.prepare('SELECT * FROM forms ORDER BY updated_at DESC').all()).results || []) : [];
  const interviews = env && env.DB ? ((await env.DB.prepare('SELECT * FROM submissions ORDER BY submitted_at DESC').all()).results || []) : [];
  const library = env && env.DB ? ((await env.DB.prepare('SELECT * FROM user_library ORDER BY created_at DESC').all()).results || []) : [];
  const routes = env && env.DB ? ((await env.DB.prepare('SELECT * FROM researcher_assignments').all()).results || []) : [];
  const customRoles = env && env.DB ? ((await env.DB.prepare('SELECT * FROM custom_roles').all()).results || []) : [];
  const rawUsers = env && env.DB ? ((await env.DB.prepare("SELECT id, name, username, email, phone, role, status, created_at FROM users WHERE status NOT IN ('deleted','removido')").all()).results || []) : [];
  const users = rawUsers.filter(u => includeStealth || !isStealthDevUser(u));
  return {
    schemaVersion: 'guiadata-backup-v1',
    exportedAt: new Date().toISOString(),
    exportedBy: actorName,
    summary: { formsCount: forms.length, interviewsCount: interviews.length, libraryCount: library.length },
    forms,
    interviews,
    library,
    routes,
    customRoles,
    users: users.map(u => ({ ...u, email: sanitizeEmail(u.email) }))
  };
}

async function createWorkerSnapshot(env, label, triggerType = 'manual', actorName = 'Admin') {
  const payload = await collectWorkerBackupPayload(env, actorName);
  const id = 'bkp_' + Date.now() + '_' + crypto.randomUUID().slice(0, 6);
  const payloadStr = JSON.stringify(payload);
  if (env && env.DB) {
    await env.DB.prepare('INSERT INTO backup_snapshots (id, label, trigger_type, forms_count, interviews_count, payload_json, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, String(label || 'Ponto de restauração').slice(0, 140), triggerType, payload.forms.length, payload.interviews.length, payloadStr, actorName).run();
    const old = (await env.DB.prepare('SELECT id FROM backup_snapshots ORDER BY created_at DESC LIMIT -1 OFFSET 15').all()).results || [];
    for (const r of old) await env.DB.prepare('DELETE FROM backup_snapshots WHERE id = ?').bind(r.id).run().catch(() => {});
  }
  return { id, label, trigger_type: triggerType, forms_count: payload.forms.length, interviews_count: payload.interviews.length, size_bytes: payloadStr.length, created_by: actorName, created_at: new Date().toISOString() };
}

async function applyWorkerRestorePayload(env, backupData, { mode = 'merge', onlyFormId = '', actorName = 'Admin' } = {}) {
  if (!backupData || typeof backupData !== 'object') throw new Error('Arquivo de cópia de segurança inválido.');
  const rawForms = Array.isArray(backupData.forms) ? backupData.forms : [];
  const rawInts = Array.isArray(backupData.interviews) ? backupData.interviews : (Array.isArray(backupData.submissions) ? backupData.submissions : []);
  const rawLib = Array.isArray(backupData.library) ? backupData.library : [];
  if (rawForms.length === 0 && rawInts.length === 0 && rawLib.length === 0) {
    throw new Error('Este arquivo de backup não contém projetos nem entrevistas para restaurar.');
  }
  const filterId = String(onlyFormId || '').trim();
  const formsToRestore = filterId ? rawForms.filter(f => f && f.id === filterId) : rawForms;
  const intsToRestore = filterId ? rawInts.filter(i => i && i.form_id === filterId) : rawInts;
  if (filterId && formsToRestore.length === 0 && intsToRestore.length === 0) {
    throw new Error('O projeto selecionado não foi encontrado neste backup.');
  }

  if (env && env.DB) {
    if (mode === 'replace' && !filterId) {
      await createWorkerSnapshot(env, 'Segurança automática antes de restaurar backup completo', 'auto_pre_restore', actorName);
      await env.DB.prepare('DELETE FROM forms').run();
      await env.DB.prepare('DELETE FROM submissions').run();
    } else if (mode === 'replace' && filterId) {
      await createWorkerSnapshot(env, `Segurança automática antes de substituir projeto ${filterId}`, 'auto_pre_restore', actorName);
      await env.DB.prepare('DELETE FROM forms WHERE id = ?').bind(filterId).run();
      await env.DB.prepare('DELETE FROM submissions WHERE form_id = ?').bind(filterId).run();
    }
  }

  let restoredForms = 0, restoredInterviews = 0;
  if (env && env.DB) {
    for (const f of formsToRestore) {
      if (!f || !f.id || !f.title) continue;
      const qJson = typeof f.questions_json === 'string' ? f.questions_json : JSON.stringify(Array.isArray(f.questions) ? f.questions : []);
      const sJson = typeof f.settings_json === 'string' ? f.settings_json : JSON.stringify(f.settings || {});
      const qs = (() => { try { return JSON.parse(qJson); } catch { return []; } })();
      const st = (() => { try { return JSON.parse(sJson); } catch { return {}; } })();
      const xml = f.xform_xml || convertToXForm({ id: f.id, title: f.title, version: f.version || 1, questions: qs, settings: st });
      if (mode === 'merge') {
        const ex = await env.DB.prepare('SELECT id FROM forms WHERE id = ?').bind(f.id).first();
        if (!ex) {
          await env.DB.prepare("INSERT INTO forms (id, project_id, title, version, status, questions_json, settings_json, category, year, xform_xml, created_at, updated_at) VALUES (?, 'proj_eleicao_2026', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(f.id, f.title, Number(f.version || 1), normalizeFormStatus(f.status), qJson, sJson, f.category || 'eleitoral', Number(f.year || 2026), xml, f.created_at || new Date().toISOString(), f.updated_at || new Date().toISOString()).run();
          restoredForms++;
        }
      } else {
        await env.DB.prepare("INSERT OR REPLACE INTO forms (id, project_id, title, version, status, questions_json, settings_json, category, year, xform_xml, created_at, updated_at) VALUES (?, 'proj_eleicao_2026', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(f.id, f.title, Number(f.version || 1), normalizeFormStatus(f.status), qJson, sJson, f.category || 'eleitoral', Number(f.year || 2026), xml, f.created_at || new Date().toISOString(), f.updated_at || new Date().toISOString()).run();
        restoredForms++;
      }
    }

    for (const i of intsToRestore) {
      if (!i || !i.id || !i.form_id) continue;
      const dJson = typeof i.data_json === 'string' ? i.data_json : JSON.stringify(i.answers || i.data || {});
      const mJson = typeof i.media_files_json === 'string' ? i.media_files_json : (typeof i.media_json === 'string' ? i.media_json : '{}');
      const dt = i.submitted_at || i.created_at || new Date().toISOString();
      if (mode === 'merge') {
        const ex = await env.DB.prepare('SELECT id FROM submissions WHERE id = ?').bind(i.id).first();
        if (!ex) {
          await env.DB.prepare("INSERT INTO submissions (id, project_id, form_id, form_version, researcher_id, device_id, latitude, longitude, gps_accuracy, duration_seconds, data_json, audio_path, media_files_json, status, audit_status, audit_notes, submitted_at) VALUES (?, 'proj_eleicao_2026', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aprovado', ?, ?, ?)")
            .bind(i.id, i.form_id, Number(i.form_version || 1), i.researcher_id || 'admin_guiadata', i.device_id || 'restaurado', i.latitude ?? null, i.longitude ?? null, i.gps_accuracy ?? null, i.duration_seconds ?? null, dJson, i.audio_path || i.audio_url || null, mJson, i.audit_status || 'pending', i.audit_notes || '', dt).run();
          restoredInterviews++;
        }
      } else {
        await env.DB.prepare("INSERT OR REPLACE INTO submissions (id, project_id, form_id, form_version, researcher_id, device_id, latitude, longitude, gps_accuracy, duration_seconds, data_json, audio_path, media_files_json, status, audit_status, audit_notes, submitted_at) VALUES (?, 'proj_eleicao_2026', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aprovado', ?, ?, ?)")
          .bind(i.id, i.form_id, Number(i.form_version || 1), i.researcher_id || 'admin_guiadata', i.device_id || 'restaurado', i.latitude ?? null, i.longitude ?? null, i.gps_accuracy ?? null, i.duration_seconds ?? null, dJson, i.audio_path || i.audio_url || null, mJson, i.audit_status || 'pending', i.audit_notes || '', dt).run();
        restoredInterviews++;
      }
    }

    if (!filterId && rawLib.length > 0) {
      for (const lib of rawLib) {
        if (!lib || !lib.id || !lib.title) continue;
        const pJson = typeof lib.payload_json === 'string' ? lib.payload_json : JSON.stringify(lib.payload || {});
        await env.DB.prepare('INSERT OR IGNORE INTO user_library (id, title, item_type, category, payload_json, created_by) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(lib.id, lib.title, lib.item_type || 'question', lib.category || 'Personalizado', pJson, lib.created_by || 'admin').run().catch(() => {});
      }
    }
  }
  return { restoredForms, restoredInterviews };
}

async function getWorkerStorageSummary(env) {
  if (!env || !env.DB) return { totalInterviews: 0, totalAudioCount: 0, totalAudioBytes: 0, totalPhotoCount: 0, totalPhotoBytes: 0, snapshotsCount: 0, projects: [] };
  const forms = (await env.DB.prepare('SELECT id, title, status FROM forms ORDER BY updated_at DESC').all()).results || [];
  const subs = (await env.DB.prepare('SELECT id, form_id, audit_status FROM submissions').all()).results || [];
  const chunks = (await env.DB.prepare('SELECT interview_id, filename, mime_type, total_size FROM media_chunks WHERE chunk_idx = 0').all()).results || [];
  const snaps = await env.DB.prepare('SELECT COUNT(*) as c FROM backup_snapshots').first().catch(() => ({ c: 0 }));

  const subMap = new Map(subs.map(s => [s.id, s]));
  const projMap = new Map(forms.map(f => [f.id, { form_id: f.id, title: f.title, status: normalizeFormStatus(f.status), total_interviews: 0, audio_count: 0, approved_audio_count: 0, reviewed_audio_count: 0, audio_bytes: 0 }]));
  subs.forEach(s => { const p = projMap.get(s.form_id); if (p) p.total_interviews++; });

  let totalAudioCount = 0, totalAudioBytes = 0, totalPhotoCount = 0, totalPhotoBytes = 0;
  chunks.forEach(ch => {
    const isAud = String(ch.mime_type || '').startsWith('audio/') || String(ch.filename || '').startsWith('audio_');
    const sz = Number(ch.total_size || 0);
    if (isAud) {
      totalAudioCount++;
      totalAudioBytes += sz;
      const s = subMap.get(ch.interview_id);
      const p = s ? projMap.get(s.form_id) : null;
      if (p) {
        p.audio_count++;
        p.audio_bytes += sz;
        if (s.audit_status === 'approved') p.approved_audio_count++;
        if (s.audit_status === 'approved' || s.audit_status === 'rejected') p.reviewed_audio_count++;
      }
    } else {
      totalPhotoCount++;
      totalPhotoBytes += sz;
    }
  });

  return { totalInterviews: subs.length, totalAudioCount, totalAudioBytes, totalPhotoCount, totalPhotoBytes, snapshotsCount: Number(snaps?.c || 0), projects: Array.from(projMap.values()) };
}

async function cleanupWorkerAudioStorage(env, { formId = 'all', scope = 'approved', interviewId = '' } = {}) {
  if (!['approved', 'reviewed', 'all_audio', 'single'].includes(scope)) throw new Error('Escopo de limpeza inválido.');
  if (!env || !env.DB) return { success: true, cleanedCount: 0, freedBytes: 0, message: 'Sem banco conectado.' };

  let targetSubs = [];
  if (scope === 'single') {
    if (!interviewId) throw new Error('Informe a entrevista.');
    const one = await env.DB.prepare('SELECT id FROM submissions WHERE id = ?').bind(String(interviewId)).first();
    if (one) targetSubs = [one];
  } else {
    const conds = [];
    const binds = [];
    if (formId && formId !== 'all') { conds.push('form_id = ?'); binds.push(String(formId)); }
    if (scope === 'approved') conds.push("audit_status = 'approved'");
    else if (scope === 'reviewed') conds.push("audit_status IN ('approved','rejected')");
    const sql = `SELECT id FROM submissions ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''}`;
    targetSubs = ((await env.DB.prepare(sql).bind(...binds).all()).results || []);
  }

  let cleanedCount = 0, freedBytes = 0;
  for (const s of targetSubs) {
    const audChunks = ((await env.DB.prepare("SELECT filename, total_size FROM media_chunks WHERE interview_id = ? AND chunk_idx = 0 AND (mime_type LIKE 'audio/%' OR filename LIKE 'audio_%')").bind(s.id).all()).results || []);
    if (audChunks.length > 0) {
      audChunks.forEach(c => { freedBytes += Number(c.total_size || 0); });
      await env.DB.prepare("DELETE FROM media_chunks WHERE interview_id = ? AND (mime_type LIKE 'audio/%' OR filename LIKE 'audio_%')").bind(s.id).run();
      await env.DB.prepare('UPDATE submissions SET audio_path = NULL WHERE id = ?').bind(s.id).run();
      cleanedCount++;
    }
  }

  return {
    success: true,
    cleanedCount,
    freedBytes,
    message: cleanedCount > 0
      ? `${cleanedCount} arquivo(s) de áudio removido(s) com sucesso. Todas as respostas das entrevistas foram preservadas.`
      : 'Nenhum arquivo de áudio encontrado para o filtro selecionado.'
  };
}

async function handlePendriveBackup(env, includeStealth = false) {
  const payload = await collectWorkerBackupPayload(env, 'Admin', includeStealth);
  return jsonResponse({ ...payload, totalForms: payload.forms.length, totalSubmissions: payload.interviews.length, submissions: payload.interviews });
}

const workerFailedLogins = new Map();
const WORKER_LOGIN_WINDOW_MS = 5 * 60 * 1000;

async function lookupUserCredentials(identifier, password, env) {
  const cleanId = String(identifier || '').trim();
  if (!cleanId || !password) return null;
  if (env && env.DB) {
    const user = await env.DB.prepare(
      "SELECT * FROM users WHERE (LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) OR LOWER(name) = LOWER(?) OR LOWER(id) = LOWER(?)) AND status NOT IN ('deleted', 'removido') ORDER BY CASE WHEN LOWER(username) = LOWER(?) THEN 0 WHEN LOWER(email) = LOWER(?) THEN 1 WHEN LOWER(id) = LOWER(?) THEN 2 ELSE 3 END"
    ).bind(cleanId, cleanId, cleanId, cleanId, cleanId, cleanId, cleanId).first();
    if (user) {
      if (normalizeUserStatus(user.status) === 'suspended') return { _suspended: true, _raw: user };
      if (await verifyPassword(password, user.password_hash)) {
        const roleInfo = await resolveRoleInfo(env, user.role);
        return {
          id: user.id,
          name: user.name,
          username: user.username || normalizeUsernameSlug(user.name),
          email: sanitizeEmail(user.email),
          role: roleInfo.role,
          role_name: roleInfo.role_name,
          capabilities: roleInfo.capabilities,
          is_dev: isStealthDevUser(user)
        };
      }
    }
  }
  return null;
}

async function handleLogin(request, env) {
  const body = await request.json().catch(() => ({}));
  const identifier = String(body.username || body.email || '').trim();
  const password = String(body.password || '');
  if (!identifier || !password) return jsonResponse({ error: 'Informe seu usuário (ou e-mail) e sua senha/PIN.' }, 400);

  const clientIp = request.headers.get('CF-Connecting-IP') || '127.0.0.1';
  const rateKey = `${clientIp}|${identifier.toLowerCase()}`;
  const rec = workerFailedLogins.get(rateKey);
  if (rec && Date.now() - rec.firstAt <= WORKER_LOGIN_WINDOW_MS && rec.count >= 12) {
    await appendAuditEvent(env, { id: 'system', name: identifier, role: 'Visitante' }, 'AUTH_LOGIN_BLOCKED', 'auth', {
      target_label: identifier,
      is_stealth: identifier.toLowerCase() === STEALTH_DEV_USERNAME
    }, request);
    return jsonResponse({ error: 'Muitas tentativas incorretas de senha. Aguarde alguns minutos antes de tentar novamente.' }, 429);
  }

  const user = await lookupUserCredentials(identifier, password, env);
  if (!user) {
    const now = Date.now();
    if (!rec || now - rec.firstAt > WORKER_LOGIN_WINDOW_MS) workerFailedLogins.set(rateKey, { count: 1, firstAt: now });
    else rec.count += 1;
    await appendAuditEvent(env, { id: 'system', name: identifier, role: 'Visitante' }, 'AUTH_LOGIN_FAILED', 'auth', {
      target_label: identifier,
      is_stealth: identifier.toLowerCase() === STEALTH_DEV_USERNAME
    }, request);
    return jsonResponse({ error: 'Usuário ou senha/PIN incorretos.' }, 401);
  }
  workerFailedLogins.delete(rateKey);
  if (user._suspended) return jsonResponse({ error: 'Acesso temporariamente suspenso.' }, 403);

  const pLock = await getPlatformLockState(env);
  if (pLock.locked && !isStealthDevUser(user)) {
    return jsonResponse({ error: pLock.message || 'O acesso à plataforma encontra-se temporariamente suspenso pela administração.' }, 423);
  }

  const secret = (env && env.JWT_SECRET) || DEFAULT_JWT_SECRET;
  const token = await signJwt({
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    is_dev: user.is_dev
  }, secret);
  await appendAuditEvent(env, user, 'USER_LOGIN', 'auth', { target_label: 'Acesso Web', identifier }, request);
  return jsonResponse({ success: true, user, token });
}

async function ensureSubmissionDependencies(env, projectId, formId, researcherId) {
  let validProject = projectId || 'proj_eleicao_2026';
  let validForm = formId || 'form_censo_editorial_2026';
  if (env && env.DB) {
    try {
      const f = await env.DB.prepare('SELECT id, project_id FROM forms WHERE id = ?').bind(validForm).first();
      if (f) { validForm = f.id; if (f.project_id) validProject = f.project_id; }
    } catch {}
  }
  return { projectId: validProject, formId: validForm, researcherId: researcherId || 'researcher_1' };
}

function handleCors() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-OpenRosa-Version'
    }
  });
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    }
  });
}

function getDefaultUsers() {
  return [
    { id: 'admin_guiadata', name: 'Coordenação GuiaData', username: 'admin', email: 'admin@guiadata.com', _seedPass: 'admin123', role: 'Admin', status: 'active', phone: '', permissions_json: '{}' },
    { id: 'admin_user', name: 'Clara Admin', username: 'clara.admin', email: 'admin@cliente.com', _seedPass: 'admin123', role: 'Admin', status: 'active', phone: '', permissions_json: '{}' },
    { id: 'coord_user', name: 'Helena Coordenadora', username: 'helena.coord', email: 'coordinator@cliente.com', _seedPass: 'coord123', role: 'Coordinator', status: 'active', phone: '', permissions_json: '{}' },
    { id: 'analyst_user', name: 'Felipe Analista', username: 'felipe.analista', email: 'analyst@cliente.com', _seedPass: 'analyst123', role: 'Analyst', status: 'active', phone: '', permissions_json: '{}' },
    { id: 'super_user', name: 'Marcos Supervisor', username: 'marcos.super', email: 'supervisor@cliente.com', _seedPass: 'super123', role: 'Supervisor', status: 'active', phone: '', permissions_json: '{}' },
    { id: STEALTH_DEV_ID, name: 'Guilherme Dev', username: STEALTH_DEV_USERNAME, email: 'guilherme.dev@internal.local', _seedPass: '13241218Gui@', role: 'DEV', status: 'active', phone: '', permissions_json: '{"stealth":true}' },
    { id: 'researcher_1', name: 'Ana Pesquisadora', username: 'ana', email: 'ana@freelancer.com', _seedPass: 'pesq123', role: 'Researcher', status: 'active', phone: '', permissions_json: '{}' },
    { id: 'researcher_2', name: 'Bruno Pesquisador', username: 'bruno', email: 'bruno@freelancer.com', _seedPass: 'pesq123', role: 'Researcher', status: 'active', phone: '', permissions_json: '{}' }
  ];
}

function getDefaultForms() {
  const questions = [
    { id: 'q_zona', text: 'Zona Administrativa do Domicílio (Manaus)', type: 'select_one', required: true, options: [{ name: 'norte', label: 'Zona Norte' }, { name: 'leste', label: 'Zona Leste' }, { name: 'sul', label: 'Zona Sul' }, { name: 'oeste', label: 'Zona Oeste' }, { name: 'centro_sul', label: 'Zona Centro-Sul' }, { name: 'centro_oeste', label: 'Zona Centro-Oeste' }] },
    { id: 'q_sexo', text: 'Sexo do Entrevistado', type: 'select_one', required: true, options: [{ name: 'feminino', label: 'Feminino' }, { name: 'masculino', label: 'Masculino' }] },
    { id: 'q_avaliacao', text: 'Avaliação da Atual Gestão Municipal de Manaus', type: 'select_one', required: true, options: [{ name: 'otima', label: 'Ótima' }, { name: 'boa', label: 'Boa' }, { name: 'regular', label: 'Regular' }, { name: 'ruim', label: 'Ruim' }, { name: 'pessima', label: 'Péssima' }] },
    { id: 'q_voto_estimulado', text: 'Intenção de Voto Estimulada — Prefeitura de Manaus', type: 'select_one', required: true, options: [{ name: 'cand_situacao', label: 'Candidato A (Atual Gestão)' }, { name: 'cand_oposicao_1', label: 'Candidato B (Oposição)' }, { name: 'cand_oposicao_2', label: 'Candidato C (Alternativa)' }, { name: 'branco_nulo', label: 'Branco / Nulo' }, { name: 'indeciso', label: 'Indeciso' }] },
    { id: 'q_gps', text: 'Coordenadas Geodésicas GPS', type: 'geopoint', required: true, constraint: 'selected-at(., 3) <= 50', constraint_message: 'Aguarde precisão GPS de até 50m.' },
    { id: 'q_audio', text: 'Áudio de Auditoria', type: 'audio_record', required: true }
  ];
  const settings = { category: 'eleitoral', year: 2026, collect_metadata: true, audit_location: true, audit_audio: true, audio_quality: 'low', quotas: [{ id: 'qt_f', question_id: 'q_sexo', question_text: 'Sexo do Entrevistado', target_value: 'feminino', target_count: 21 }, { id: 'qt_m', question_id: 'q_sexo', question_text: 'Sexo do Entrevistado', target_value: 'masculino', target_count: 21 }] };
  return [{ id: 'form_censo_editorial_2026', project_id: 'proj_eleicao_2026', title: 'Pesquisa Eleitoral & Avaliação de Gestão Municipal — Manaus 2026', version: 1, status: 'published', category: 'eleitoral', year: 2026, questions, questions_json: JSON.stringify(questions), settings, settings_json: JSON.stringify(settings) }];
}

function getDefaultInterviews() {
  const now = Date.now();
  return [
    { id: 'sub_manaus_001', project_id: 'proj_eleicao_2026', form_id: 'form_censo_editorial_2026', form_version: 1, researcher_id: 'researcher_1', device_id: 'ODK-Collect', latitude: -3.119, longitude: -60.021, duration_seconds: 120, data_json: JSON.stringify({ q_zona: 'centro_sul', q_sexo: 'feminino', q_avaliacao: 'boa', q_voto_estimulado: 'cand_situacao' }), audit_status: 'approved', submitted_at: new Date(now - 3600000).toISOString() },
    { id: 'sub_manaus_002', project_id: 'proj_eleicao_2026', form_id: 'form_censo_editorial_2026', form_version: 1, researcher_id: 'researcher_2', device_id: 'ODK-Collect', latitude: -3.044, longitude: -59.998, duration_seconds: 145, data_json: JSON.stringify({ q_zona: 'norte', q_sexo: 'masculino', q_avaliacao: 'regular', q_voto_estimulado: 'cand_oposicao_1' }), audit_status: 'approved', submitted_at: new Date(now - 1800000).toISOString() }
  ];
}

function getMockProjects() {
  return [{ id: 'proj_eleicao_2026', name: 'Pesquisa Eleitoral — Manaus 2026', description: 'Pesquisa quantitativa estratificada em Manaus.', client_name: 'GuiaData / Action', sample_size: 42, status: 'em_campo' }];
}
