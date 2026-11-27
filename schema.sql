-- =====================================================================
-- GuiaData — Cloudflare D1 / SQLite Database Schema (v10.0)
-- Arquitetura Limpa · OpenRosa 1.0 (ODK Collect) · Trilha SHA-256 · LGPD
-- =====================================================================

-- 1. Projetos (Agrupamento Operacional)
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    client_name TEXT DEFAULT '',
    sample_size INTEGER DEFAULT 0,
    status TEXT CHECK(status IN ('planejamento', 'em_campo', 'encerrado', 'pausado', 'draft', 'published', 'archived')) DEFAULT 'planejamento',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. Formulários / Questionários (com Versionamento e Cache XForm)
CREATE TABLE IF NOT EXISTS forms (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL DEFAULT 'proj_eleicao_2026',
    title TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT CHECK(status IN ('draft', 'published', 'archived', 'rascunho', 'publicado', 'arquivado')) DEFAULT 'draft',
    questions_json TEXT NOT NULL DEFAULT '[]',
    settings_json TEXT DEFAULT '{}',
    category TEXT DEFAULT 'eleitoral',
    year INTEGER DEFAULT 2026,
    xform_xml TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3. Histórico de Versões do Questionário (Snapshots de Publicação)
CREATE TABLE IF NOT EXISTS form_versions (
    id TEXT PRIMARY KEY,
    form_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    questions_json TEXT NOT NULL,
    settings_json TEXT DEFAULT '{}',
    xform_xml TEXT,
    published_by TEXT,
    changelog TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(form_id) REFERENCES forms(id) ON DELETE CASCADE
);

-- 4. Usuários e Controle de Acesso (suporta cadastro sem e-mail via username + PIN)
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    username TEXT DEFAULT '',
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    odk_ha1 TEXT DEFAULT '',
    odk_ha1_name TEXT DEFAULT '',
    odk_ha1_user TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'Researcher',
    status TEXT CHECK(status IN ('active', 'suspended', 'deleted', 'ativo', 'inativo', 'removido')) DEFAULT 'active',
    permissions_json TEXT NOT NULL DEFAULT '{}',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 5. Coletas / Submissões de Campo
CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL DEFAULT 'proj_eleicao_2026',
    form_id TEXT NOT NULL,
    form_version INTEGER NOT NULL DEFAULT 1,
    researcher_id TEXT NOT NULL,
    device_id TEXT DEFAULT 'web_collector',
    latitude REAL,
    longitude REAL,
    gps_accuracy REAL,
    duration_seconds INTEGER,
    data_json TEXT NOT NULL DEFAULT '{}',
    audio_path TEXT,
    media_files_json TEXT DEFAULT '[]',
    status TEXT CHECK(status IN ('aprovado', 'em_analise', 'rejeitado', 'duplicado', 'approved', 'pending', 'rejected')) DEFAULT 'aprovado',
    audit_status TEXT DEFAULT 'pending',
    audit_notes TEXT DEFAULT '',
    submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 6. Armazenamento Chunked de Áudios e Fotos Reais no D1 (OpenRosa + Coletor Web)
CREATE TABLE IF NOT EXISTS media_chunks (
    filename TEXT NOT NULL,
    interview_id TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    total_size INTEGER NOT NULL DEFAULT 0,
    chunk_idx INTEGER NOT NULL DEFAULT 0,
    data_base64 TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (filename, chunk_idx)
);

-- 7. Atribuições de Rotas e Equipes de Campo
CREATE TABLE IF NOT EXISTS researcher_assignments (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL DEFAULT 'proj_eleicao_2026',
    researcher_id TEXT NOT NULL,
    form_id TEXT NOT NULL,
    quota_assigned INTEGER DEFAULT 0,
    quota_completed INTEGER DEFAULT 0,
    city TEXT NOT NULL DEFAULT '',
    neighborhood TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 8. Biblioteca Pessoal de Perguntas e Blocos (Sphinx / GuiaData)
CREATE TABLE IF NOT EXISTS user_library (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    item_type TEXT NOT NULL DEFAULT 'question',
    category TEXT DEFAULT 'Personalizado',
    payload_json TEXT NOT NULL,
    created_by TEXT DEFAULT 'analista',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 9. Logs Operacionais e Segurança
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    user_role TEXT DEFAULT 'System',
    severity TEXT DEFAULT 'INFO',
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL DEFAULT 'system',
    resource_id TEXT,
    details_json TEXT DEFAULT '{}',
    ip_address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 10. Cotas Amostrais Estratificadas
CREATE TABLE IF NOT EXISTS quotas (
    id TEXT PRIMARY KEY,
    form_id TEXT NOT NULL,
    variable TEXT NOT NULL,
    question_text TEXT DEFAULT '',
    category TEXT NOT NULL,
    target_count INTEGER NOT NULL DEFAULT 1,
    current_count INTEGER NOT NULL DEFAULT 0,
    is_locked INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(form_id) REFERENCES forms(id) ON DELETE CASCADE
);

-- 11. Papéis Customizados (RBAC Dinâmico)
CREATE TABLE IF NOT EXISTS custom_roles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    permissions_json TEXT NOT NULL DEFAULT '[]',
    created_by TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 12. Trilha de Auditoria Criptográfica Encadeada (SHA-256)
CREATE TABLE IF NOT EXISTS audit_trail (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    resource TEXT NOT NULL,
    ip TEXT,
    details_json TEXT DEFAULT '{}',
    prev_hash TEXT NOT NULL,
    hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 13. Configurações Persistentes (QR ODK Collect com restrições)
CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 14. Pontos de Restauração / Cópias de Segurança Internas
CREATE TABLE IF NOT EXISTS backup_snapshots (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    trigger_type TEXT DEFAULT 'manual',
    forms_count INTEGER DEFAULT 0,
    interviews_count INTEGER DEFAULT 0,
    payload_json TEXT NOT NULL,
    created_by TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Índices de Performance
CREATE INDEX IF NOT EXISTS idx_submissions_project ON submissions(project_id);
CREATE INDEX IF NOT EXISTS idx_submissions_form ON submissions(form_id);
CREATE INDEX IF NOT EXISTS idx_submissions_researcher ON submissions(researcher_id);
CREATE INDEX IF NOT EXISTS idx_submissions_date ON submissions(submitted_at);
CREATE INDEX IF NOT EXISTS idx_submissions_audit ON submissions(audit_status);
CREATE INDEX IF NOT EXISTS idx_media_chunks_interview ON media_chunks(interview_id);
CREATE INDEX IF NOT EXISTS idx_forms_project ON forms(project_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_quotas_form ON quotas(form_id);
CREATE INDEX IF NOT EXISTS idx_audit_trail_created ON audit_trail(created_at);
