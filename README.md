# Story Codex + NOMEN — Enciclopédia Narrativa, Worldbuilding & Laboratório Onomástico

Story Codex é uma aplicação modular para autores, mestres de RPG e criadores de universos narrativos realizarem o mapeamento completo de seus mundos:

- **Fichas de Entidades Customizadas**: Personagens, Facções, Locais, Cidades, Artefatos, Sistemas de Magia e Leis/Conceitos organizados em pastas e categorias.
- **Árvore Genealógica e Linhagens Dinásticas**: Visualização de ascendência (pais/ancestrais), cônjuges/romances, irmãos e descendentes (filhos/herdeiros).
- **Grafo de Relações Interativo**: Mapeamento de alianças, rivalidades, pactos e tensões entre qualquer par de entidades.
- **Linha do Tempo (Timeline)**: Cronologia mundial e arcos temporais por personagem com filtros de impacto e auditoria de continuidade.
- **Ferramentas Narrativas**: Arcos dramáticos, motivações profundas (Want vs. Need), conflitos estruturais, escaleta de cenas, beats e pistas/foreshadowing.
- **Laboratório NOMEN Integrado**:
  - **Perfis Linguísticos & Fonotática**: Inventários fonéticos customizáveis, regras fonotáticas silábicas e validação morfológica.
  - **Motor Procedural Instantâneo (100% Offline)**: Geração local imediata em 14 categorias onomásticas, sistema planetário (7 órbitas), registros familiares e catálogo.
  - **Criação Livre com IA (Gemini)**: Geração contextual via servidor local Express (`server.ts`) usando `@google/genai`, com timeout configurável (`GEMINI_TIMEOUT_MS=90000` no servidor e sincronização automática com o cliente em `100000` ms) sem expor sua chave no navegador.
- **Corretor Ortográfico e Contextual Integrado (`pt-BR`, 100% Offline)**: Grifos inline em vermelho (ortografia, léxico morfológico com mais de 210.000 formas flexionadas e sugestões ranqueadas pelo contexto sintático da frase) e em azul (homógrafos e concordância contextual, estilo Google Docs), com popup rápida ao selecionar a palavra, cartão detalhado expansível, opção de ignorar ocorrência permanentemente, reconhecimento automático de nomes próprios do Story Codex/NOMEN e Dicionário Personalizado preservado nos backups.
- **Backup e Restauração Unificados (`schemaVersion: 2`)**: Exportação e importação em `.json` e `.zip` preservando integralmente o Story Codex, o Dicionário Personalizado e todos os dados persistentes do NOMEN (perfis linguísticos, catálogo, sistema planetário e famílias), com modos de **mesclagem sem duplicar** ou **substituição confirmada** e compatibilidade com backups anteriores (`v1`).

---

## Como Executar Localmente no seu Computador

Este pacote suporta **dois modos de execução**:

### Modo 1 — Completo com Servidor Local + IA Gemini (Recomendado com Node.js)
1. Instale o **Node.js LTS** ([https://nodejs.org](https://nodejs.org)).
2. Copie o arquivo `.env.example` para `.env` na raiz do projeto e informe sua chave `GEMINI_API_KEY`.
3. No Windows, dê duplo clique em **`iniciar.bat`** (ele instala as dependências se necessário, inicia `server.ts` na porta `3000` e abre `http://localhost:3000`).
   - Ou, via terminal em qualquer sistema operacional:
     ```bash
     npm install
     npm run dev
     ```

### Modo 2 — Arquivo Standalone 100% Offline (Sem Node.js / Sem Servidor)
1. Dê um duplo clique diretamente em **`story-codex.html`** (ou `story-codex-offline.html`).
2. O Story Codex e o Motor Procedural do NOMEN abrirão imediatamente no seu navegador padrão, 100% offline.

Consulte `LEIA-ME_COMO_RODAR_LOCAL.md` para instruções detalhadas.
