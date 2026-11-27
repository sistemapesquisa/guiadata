import { state } from './state.js';

export function getAuthToken() {
  if (state.token) return state.token;
  try {
    state.token = sessionStorage.getItem('guiadata_token') || localStorage.getItem('guiadata_token');
  } catch {
    state.token = null;
  }
  return state.token;
}

export function setAuthSession(user, token) {
  state.user = user || null;
  state.token = token || null;
  try {
    if (token) {
      localStorage.setItem('guiadata_token', token);
      localStorage.setItem('guiadata_user', JSON.stringify(user || {}));
    } else {
      localStorage.removeItem('guiadata_token');
      localStorage.removeItem('guiadata_user');
    }
  } catch {}
}

function emitNetStatus(online) {
  try {
    window.dispatchEvent(new CustomEvent('guiadata:netstatus', { detail: { online } }));
  } catch {}
}

export async function apiFetch(url, options = {}) {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const method = String(options.method || 'GET').toUpperCase();
  const maxRetries = (method === 'GET' || method === 'HEAD') ? 2 : 0;
  let res = null;
  let lastErr = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      res = await fetch(url, { ...options, headers });
      emitNetStatus(true);
      if (attempt < maxRetries && [502, 503, 504].includes(res.status)) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
      break;
    } catch (netErr) {
      lastErr = netErr;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      } else {
        emitNetStatus(false);
        throw new Error('Sem comunicação momentânea com o servidor. Verifique sua internet.');
      }
    }
  }
  if (!res && lastErr) throw lastErr;

  if (res.status === 401 && url !== '/api/auth/login') {
    window.dispatchEvent(new CustomEvent('guiadata:unauthorized'));
    throw new Error('Sessão expirada. Entre novamente.');
  }

  const ct = String(res.headers.get('content-type') || '');
  const isJson = ct.includes('application/json');
  const payload = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const msg = (isJson && payload && payload.error) ? payload.error : (typeof payload === 'string' && payload ? payload : `Erro HTTP ${res.status}`);
    throw new Error(msg);
  }
  return payload;
}

export async function apiDownload(url, fallbackFilename) {
  const token = getAuthToken();
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(url, { headers });
  if (res.status === 401) {
    window.dispatchEvent(new CustomEvent('guiadata:unauthorized'));
    throw new Error('Sessão expirada.');
  }
  if (!res.ok) {
    let errMsg = `Erro HTTP ${res.status}`;
    try {
      const json = await res.json();
      if (json && json.error) errMsg = json.error;
    } catch {}
    throw new Error(errMsg);
  }

  const blob = await res.blob();
  const disp = String(res.headers.get('content-disposition') || '');
  const match = disp.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;

  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
}
