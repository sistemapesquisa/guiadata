const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync, exec } = require('child_process');

const WORKER_DIR = __dirname;
const WRANGLER_TOML = path.join(WORKER_DIR, 'wrangler.toml');
const CACHE_DIR = path.join(WORKER_DIR, '.deploy_cache');
const BATCH_DIR = path.join(CACHE_DIR, 'd1_batches');
const URL_OUT_FILE = path.join(CACHE_DIR, 'cloud_deploy_url.txt');

const APPDATA = process.env.APPDATA || path.join(require('os').homedir(), 'AppData', 'Roaming');
const WRANGLER_AUTH_TOML = path.join(APPDATA, 'xdg.config', '.wrangler', 'config', 'default.toml');

const CLIENT_ID = '54d11594-84e4-41aa-b438-e81b8fa78ee7';
const REDIRECT_URI = 'http://localhost:8976/oauth/callback';
const SCOPES = [
  'account:read', 'user:read', 'workers:write', 'workers_kv:write',
  'workers_routes:write', 'workers_scripts:write', 'workers_tail:read',
  'd1:write', 'pages:write', 'zone:read', 'ssl_certs:write',
  'ai:write', 'queues:write', 'pipelines:write', 'secrets_store:write',
  'offline_access'
];

function runWrangler(args, printOutput = true) {
  const res = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx', 'wrangler', ...args], {
    cwd: WORKER_DIR,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024
  });
  const combined = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
  if (printOutput && combined) console.log(combined);
  return { status: res.status ?? 1, stdout: res.stdout || '', stderr: res.stderr || '', combined };
}

function isAuthenticated() {
  const w = runWrangler(['whoami'], false);
  return w.status === 0 && !/You are not authenticated/i.test(w.combined) && /Account Name|Account ID|associated with/i.test(w.combined);
}

function buildAuthUrl(pendingStates) {
  const codeVerifier = crypto.randomBytes(48).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const state = crypto.randomBytes(24).toString('base64url');
  pendingStates.set(state, { codeVerifier, createdAt: Date.now() });

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES.join(' '),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256'
  });
  return `https://dash.cloudflare.com/oauth2/auth?${params.toString()}`;
}

function writeWranglerAuthToml(tokenJson) {
  fs.mkdirSync(path.dirname(WRANGLER_AUTH_TOML), { recursive: true });
  const expiry = new Date(Date.now() + Number(tokenJson.expires_in || 3600) * 1000).toISOString();
  const grantedScopes = tokenJson.scope ? String(tokenJson.scope).split(/\s+/).filter(Boolean) : SCOPES;
  const lines = [
    `oauth_token = ${JSON.stringify(String(tokenJson.access_token || ''))}`,
    `expiration_time = ${JSON.stringify(expiry)}`
  ];
  if (tokenJson.refresh_token) {
    lines.push(`refresh_token = ${JSON.stringify(String(tokenJson.refresh_token))}`);
  }
  lines.push(`scopes = [${grantedScopes.map((s) => JSON.stringify(s)).join(', ')}]`);
  fs.writeFileSync(WRANGLER_AUTH_TOML, lines.join('\n') + '\n', 'utf8');
  console.log(`Credenciais salvas em: ${WRANGLER_AUTH_TOML}`);
}

function waitForCloudflareOAuth(timeoutMs = 30 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    const pendingStates = new Map();
    const initialAuthUrl = buildAuthUrl(pendingStates);
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { server.close(); } catch {}
        reject(new Error('Tempo limite de 30 minutos excedido aguardando autorização da Cloudflare.'));
      }
    }, timeoutMs);

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://localhost:8976');

        if (reqUrl.pathname === '/' || reqUrl.pathname === '/login') {
          const freshUrl = buildAuthUrl(pendingStates);
          res.writeHead(302, { Location: freshUrl });
          res.end();
          return;
        }

        if (reqUrl.pathname === '/oauth/callback') {
          const errParam = reqUrl.searchParams.get('error');
          if (errParam) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`<h2>Autorização negada: ${errParam}</h2><p>Você pode tentar novamente em <a href="http://localhost:8976/login">http://localhost:8976/login</a>.</p>`);
            return;
          }

          const code = reqUrl.searchParams.get('code');
          const st = reqUrl.searchParams.get('state');
          const entry = st ? pendingStates.get(st) : null;
          if (!code || !entry) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('<h2>Estado OAuth inválido ou expirado.</h2><p><a href="http://localhost:8976/login">Clique aqui para gerar um novo login agora</a>.</p>');
            return;
          }

          const body = new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: REDIRECT_URI,
            client_id: CLIENT_ID,
            code_verifier: entry.codeVerifier
          });

          const tokRes = await fetch('https://dash.cloudflare.com/oauth2/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString()
          });
          const tokJson = await tokRes.json();
          if (!tokRes.ok || !tokJson.access_token) {
            res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`<h2>Falha ao trocar token (${tokRes.status})</h2><pre>${JSON.stringify(tokJson)}</pre><p><a href="http://localhost:8976/login">Tentar novamente</a></p>`);
            return;
          }

          writeWranglerAuthToml(tokJson);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<!DOCTYPE html><html lang="pt-BR"><body style="font-family:system-ui,sans-serif;max-width:560px;margin:60px auto;padding:24px;border:1px solid #cbd5e1;border-radius:12px;">' +
            '<h2 style="color:#1d4ed8;margin-top:0;">Autenticado na Cloudflare!</h2>' +
            '<p>Sincronizando o Projeto Manaus (40 entrevistas + 38 áudios) e publicando o GuiaData... aguarde alguns segundos ou acompanhe no chat.</p>' +
            '</body></html>'
          );

          if (!settled) {
            settled = true;
            clearTimeout(timer);
            setTimeout(() => {
              try { server.close(); } catch {}
              resolve(tokJson);
            }, 250);
          }
          return;
        }

        res.writeHead(404);
        res.end('Not found');
      } catch (err) {
        res.writeHead(500);
        res.end(err.message);
      }
    });

    server.listen(8976, '::', () => {
      console.log('OAUTH_SERVER_READY: http://localhost:8976/login');
      console.log(`DIRECT_OAUTH_URL: ${initialAuthUrl}`);
      try {
        exec('start "" "http://localhost:8976/login"');
      } catch {}
    });

    server.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

function updateWranglerDatabaseId(uuid) {
  const raw = fs.readFileSync(WRANGLER_TOML, 'utf8');
  const updated = raw.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${uuid}"`);
  if (updated !== raw) {
    fs.writeFileSync(WRANGLER_TOML, updated, 'utf8');
    console.log(`wrangler.toml atualizado com database_id = "${uuid}"`);
  }
}

async function deployAndSyncManaus() {
  console.log('\n[1/4] Verificando conta Cloudflare autenticada...');
  const who = runWrangler(['whoami']);
  if (who.status !== 0 || /You are not authenticated/i.test(who.combined)) {
    throw new Error('Conta Cloudflare ainda não autenticada.');
  }

  console.log('\n[2/4] Verificando banco D1 "guiadata-prod"...');
  let dbUuid = null;
  const listRes = runWrangler(['d1', 'list', '--json'], false);
  if (listRes.status === 0) {
    try {
      const parsed = JSON.parse(listRes.stdout.trim());
      const found = Array.isArray(parsed) ? parsed.find((d) => d.name === 'guiadata-prod') : null;
      if (found && found.uuid) {
        dbUuid = found.uuid;
        console.log(`Banco D1 existente encontrado: guiadata-prod (${dbUuid})`);
      }
    } catch {}
  }

  if (!dbUuid) {
    console.log('Criando banco D1 guiadata-prod...');
    const createRes = runWrangler(['d1', 'create', 'guiadata-prod']);
    const match = createRes.combined.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (!match) {
      throw new Error(`Não foi possível identificar UUID de guiadata-prod:\n${createRes.combined}`);
    }
    dbUuid = match[0];
    console.log(`Banco D1 criado: guiadata-prod (${dbUuid})`);
  }

  updateWranglerDatabaseId(dbUuid);

  console.log('\n[3/4] Sincronizando Manaus (schema, 13 usuários, 40 entrevistas, 38 áudios WAV) no D1 remoto...');
  const batches = ['00_schema_and_data.sql', '01_media.sql', '02_media.sql', '03_media.sql', '04_media.sql'];
  for (const fname of batches) {
    const fpath = path.join(BATCH_DIR, fname);
    if (!fs.existsSync(fpath)) continue;
    console.log(`-> Executando lote ${fname}...`);
    const ex = runWrangler(['d1', 'execute', 'guiadata-prod', '--remote', `--file=${fpath}`, '-y']);
    if (ex.status !== 0) {
      throw new Error(`Falha ao executar lote ${fname}:\n${ex.combined}`);
    }
  }

  console.log('\n[4/4] Publicando Worker e ativos estáticos na Cloudflare...');
  const dep = runWrangler(['deploy']);
  if (dep.status !== 0) {
    throw new Error(`Falha no wrangler deploy:\n${dep.combined}`);
  }

  const urlMatch = dep.combined.match(/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/i)
    || dep.combined.match(/https:\/\/[^\s]+\.workers\.dev/i);
  if (!urlMatch) {
    throw new Error(`Deploy concluído mas URL workers.dev não encontrada no log:\n${dep.combined}`);
  }

  const liveUrl = urlMatch[0].replace(/\/+$/, '');
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(URL_OUT_FILE, liveUrl, 'utf8');
  console.log(`\nDEPLOY_SUCCESS_URL: ${liveUrl}`);
}

(async () => {
  if (isAuthenticated()) {
    console.log('Sessão Wrangler já autenticada! Iniciando sincronização D1 e deploy...');
  } else {
    console.log('Nenhuma sessão Wrangler ativa. Aguardando login OAuth por até 30 minutos...');
    await waitForCloudflareOAuth();
  }
  await deployAndSyncManaus();
})().catch((err) => {
  console.error('CLOUD_LOGIN_DEPLOY_ERROR:', err.message);
  process.exit(1);
});
