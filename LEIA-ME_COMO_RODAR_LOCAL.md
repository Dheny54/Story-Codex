# Como Executar o Story Codex + NOMEN Localmente

O Story Codex oferece **dois modos de uso** conforme a sua necessidade:
1. **Modo Completo com Servidor Local (Habilita IA Gemini + Tudo Offline)**
2. **Modo Arquivo Standalone 100% Offline (Sem Node.js — Motor Procedural Ativo)**

---

## Modo 1 — Execução Completa com Servidor Local e IA Gemini (Recomendado no Projeto)

Para utilizar o botão **"Gerar com IA (Gemini)"** no módulo **NOMEN → Criação Livre & IA**, o aplicativo precisa rodar através do servidor local Express (`server.ts`), que protege sua chave de API no backend e comunica-se com `@google/genai`.

### 1. Pré-requisitos
- **Node.js** instalado (versão 18+ ou LTS recomendada — [https://nodejs.org](https://nodejs.org)).
- Uma chave de API do Google Gemini (`GEMINI_API_KEY`).

### 2. Configuração do arquivo `.env`
1. Na pasta raiz do projeto (onde está `package.json`), crie um arquivo chamado `.env` copiando o modelo `.env.example`.
2. Preencha a sua chave real no arquivo `.env`:
   ```env
   GEMINI_API_KEY="SUA_CHAVE_REAL_DO_GEMINI_AQUI"
   GEMINI_MODEL="gemini-4-hydrogen"
   GEMINI_TIMEOUT_MS="90000"
   PORT="3000"
   ```
   > **Segurança:** O arquivo `.env` já está listado no `.gitignore` e a chave **nunca** é exposta ao navegador. Não adicione o prefixo `VITE_` à chave.

### 3. Como iniciar
- **No Windows (automático):** Dê duplo clique em `iniciar.bat` na raiz do projeto. O script verifica o Node.js, instala `node_modules` se necessário, inicia o servidor, aguarda `http://localhost:3000/api/status` responder e abre o navegador em `http://localhost:3000`.
- **Pelo terminal (Windows / macOS / Linux):**
  ```bash
  npm install
  npm run dev
  ```
  Em seguida, acesse **`http://localhost:3000`** no navegador.

---

## Modo 2 — Uso 100% Offline Direto (`story-codex.html`)

Se você preferir usar sem instalar Node.js ou abrir `story-codex.html` diretamente com duplo clique (`file://`):

- **100% Funcional Offline:** Todas as fichas do Story Codex, árvores genealógicas, grafo de relações com rolagem lateral independente, linha do tempo, corretor ortográfico e contextual `pt-BR` estilo Google Docs (210.000+ formas flexionadas, grifos vermelhos/azuis e dicionário personalizado), backups unificados JSON/ZIP (`v2`) e o **Motor Procedural Fonotático do NOMEN** (todas as 14 seções, perfis linguísticos, catálogo, sistema planetário, famílias e o botão **"Geração Instantânea (Procedural)"**) funcionam integralmente sem servidor e sem internet.
- **Sobre a IA Gemini no modo `file://`:** Como navegadores não possuem backend em arquivos `file://`, o botão **"Gerar com IA (Gemini)"** informará claramente que o servidor local não está ativo, sem misturar nem mascarar resultados procedurais como se fossem de IA. Para usar o Gemini localmente, basta instalar o Node.js, configurar o `.env` na pasta extraída deste pacote `.zip` e executar `iniciar.bat` (Modo 1).

---

## Segurança, Backup Integral (`v2`) & Persistência dos Dados
- **Privacidade Local:** Seus projetos, dicionário personalizado e catálogos são salvos localmente no navegador (IndexedDB + LocalStorage). Como o navegador isola o armazenamento por origem (`http://localhost:3000` vs `file://`), utilize **Backup e Exportação** para transferir dados entre origens ou computadores.
- **Backup Unificado Story Codex + NOMEN:** Os arquivos exportados em **Backup Integral em JSON (`.json`)** e **Projeto Completo em ZIP (`.zip`)** preservam em conjunto todas as fichas/relações/cronologia/ferramentas do Story Codex, o Dicionário Personalizado e todos os dados persistentes do NOMEN (`nomen_profiles_v1`, `nomen_catalog_v1`, `nomen_planets_v1` e `nomen_families_v1`), permitindo restaurar em modo **Mesclar sem duplicar** ou **Substituir dados atuais** e mantendo compatibilidade com backups antigos (`v1`).
- **Testes Automatizados:** Na pasta extraída do projeto, execute `npm test` para validar o motor fonotático silábico, os limites de tempo e resiliência da integração Gemini (`90000` ms servidor / `100000` ms cliente), a suíte de backup e restauração Story Codex + NOMEN e o motor ortográfico/contextual `pt-BR`.
