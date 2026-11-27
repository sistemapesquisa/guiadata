# GuiaData — Plataforma de Pesquisas Eleitorais, Coleta de Campo & Auditoria

Plataforma corporativa em nuvem para criação de questionários, coleta em campo (Web Offline e ODK Collect via QR Code), auditoria por áudio/GPS, mapa interativo e exportação estatística em Excel (`.xlsx`), CSV, SPSS (`.sps`) e R (`.R`).

- **URL de Produção:** `https://guiadata.sistemagithub.workers.dev`
- **Arquitetura em Nuvem:** Cloudflare Workers (`_worker.js`) + Banco D1 (`guiadata-prod`) + Assets estáticos (`public/`)

---

## Principais Recursos

- **Construtor Visual de Questionários:** lógica condicional, cotas amostrais, regras de validação, áudio de auditoria em segundo plano, foto compactada e modo página única ou tela a tela.
- **Coleta 1-Clique no ODK Collect (4G/5G e Wi-Fi):** leitura direta por QR Code individual ou geral com bloqueios administrativos configuráveis no aparelho.
- **Mapa Interativo & Relatórios:** marcadores coloridos por variável/auditoria, múltiplas camadas sem chave de API, cruzamento bivariado (Qui-Quadrado e V de Cramér) e galeria de áudios.
- **Planilha Executiva em Português (`.xlsx`):** 5 abas prontas (`Respostas`, `Resumo da Pesquisa`, `Equipe de Campo`, `Dicionario de Variaveis` e `Base Codificada`) com links clicáveis para áudios reais.
- **Central de Backups & Espaço:** criação de pontos de restauração, exportação/importação seletiva (`.json`), backup automático antes de exclusões e limpeza seletiva de arquivos de áudio mantendo respostas e GPS intactos.

---

## Como Atualizar Diretamente na Nuvem

1. Instale dependências (se necessário):
   ```bash
   npm install
   ```
2. Autentique na conta Cloudflare (caso ainda não esteja logado neste computador):
   ```bash
   npx wrangler login
   ```
3. Publique as alterações direto em produção:
   ```bash
   npx wrangler deploy
   ```
