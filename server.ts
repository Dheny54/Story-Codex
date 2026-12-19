import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type NomenServiceModule = typeof import('./src/server/geminiNomenService');
type ShareServiceModule = typeof import('./src/server/shareApiService');

async function loadNomenService(): Promise<NomenServiceModule> {
  const prodBundlePath = path.join(__dirname, 'dist', 'server-api.mjs');
  const tsEntryPath = path.join(__dirname, 'src', 'server', 'geminiNomenService.ts');

  if (process.env.NODE_ENV === 'production' && fs.existsSync(prodBundlePath)) {
    return (await import(pathToFileURL(prodBundlePath).href)) as NomenServiceModule;
  }

  try {
    return (await import('./src/server/geminiNomenService')) as NomenServiceModule;
  } catch (directErr: any) {
    // Quando executado diretamente via `node server.ts` (sem loader `tsx`), tenta registrar tsx/esm/api ou carregar dist/server-api.mjs
    try {
      const tsxApi = await import('tsx/esm/api');
      tsxApi.register();
      return (await import(pathToFileURL(tsEntryPath).href)) as NomenServiceModule;
    } catch {
      if (fs.existsSync(prodBundlePath)) {
        return (await import(pathToFileURL(prodBundlePath).href)) as NomenServiceModule;
      }
      throw directErr;
    }
  }
}

async function loadShareService(): Promise<ShareServiceModule> {
  const prodBundlePath = path.join(__dirname, 'dist', 'share-api.mjs');
  const tsEntryPath = path.join(__dirname, 'src', 'server', 'shareApiService.ts');

  if (process.env.NODE_ENV === 'production' && fs.existsSync(prodBundlePath)) {
    return (await import(pathToFileURL(prodBundlePath).href)) as ShareServiceModule;
  }

  try {
    return (await import('./src/server/shareApiService')) as ShareServiceModule;
  } catch (directErr: any) {
    try {
      const tsxApi = await import('tsx/esm/api');
      tsxApi.register();
      return (await import(pathToFileURL(tsEntryPath).href)) as ShareServiceModule;
    } catch {
      if (fs.existsSync(prodBundlePath)) {
        return (await import(pathToFileURL(prodBundlePath).href)) as ShareServiceModule;
      }
      throw directErr;
    }
  }
}

let nomenServicePromise: Promise<NomenServiceModule> | null = null;
function getNomenService(): Promise<NomenServiceModule> {
  if (!nomenServicePromise) {
    nomenServicePromise = loadNomenService();
  }
  return nomenServicePromise;
}

let shareServicePromise: Promise<ShareServiceModule> | null = null;
function getShareService(): Promise<ShareServiceModule> {
  if (!shareServicePromise) {
    shareServicePromise = loadShareService();
  }
  return shareServicePromise;
}

let nomenRouterPromise: Promise<ReturnType<NomenServiceModule['createNomenApiRouter']>> | null = null;
function getNomenRouter() {
  if (!nomenRouterPromise) {
    nomenRouterPromise = getNomenService().then((svc) =>
      svc.createNomenApiRouter({
        getTimeoutMs: () => svc.resolveGeminiTimeoutMs(process.env.GEMINI_TIMEOUT_MS),
      })
    );
  }
  return nomenRouterPromise;
}

let shareRouterPromise: Promise<ReturnType<ShareServiceModule['createShareApiRouter']>> | null = null;
function getShareRouter() {
  if (!shareRouterPromise) {
    shareRouterPromise = getShareService().then((svc) => svc.createShareApiRouter());
  }
  return shareRouterPromise;
}

export const app = express();

function resolveServerPort(): number {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--port=')) {
      const val = Number(arg.slice('--port='.length));
      if (Number.isFinite(val) && val > 0) return val;
    } else if (arg === '--port' && argv[i + 1]) {
      const val = Number(argv[i + 1]);
      if (Number.isFinite(val) && val > 0) return val;
    }
  }
  if (process.env.PORT && Number.isFinite(Number(process.env.PORT))) {
    return parseInt(process.env.PORT, 10);
  }
  return 3000;
}

const port = resolveServerPort();

app.use('/api/shares', express.json({ limit: '25mb' }));
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/shares' || req.path.startsWith('/shares/')) {
    next();
    return;
  }
  express.json({ limit: '1mb' })(req, res, next);
});
app.use('/api', (err: any, _req: Request, res: Response, next: NextFunction) => {
  if (!err) {
    next();
    return;
  }
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    res.status(413).json({
      ok: false,
      code: 'INVALID_REQUEST',
      error: 'O corpo enviado para a API excede o limite permitido.',
    });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      ok: false,
      code: 'INVALID_REQUEST',
      error: 'O corpo enviado para a API não é um JSON válido.',
    });
    return;
  }
  res.status(Number(err?.status) || 500).json({
    ok: false,
    code: 'INTERNAL_API_ERROR',
    error: err?.message || 'Erro interno ao processar a requisição da API.',
  });
});

app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.path === '/shares' || req.path.startsWith('/shares/')) {
      const shareRouter = await getShareRouter();
      shareRouter(req, res, next);
      return;
    }
    const router = await getNomenRouter();
    router(req, res, next);
  } catch (err) {
    next(err);
  }
});

// Garante que qualquer erro inesperado após o roteador da API ainda responda em JSON (nunca HTML padrão do Express)
app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  res.status(Number(err?.status) || 500).json({
    ok: false,
    code: 'INTERNAL_API_ERROR',
    error: err?.message || 'Erro interno ao processar a requisição da API.',
  });
});

// Garante que nenhuma requisição /api ou /api/* caia em fallback HTML mesmo se escapar do roteador
app.use('/api', (req: Request, res: Response) => {
  res.status(404).json({
    ok: false,
    code: 'API_ROUTE_NOT_FOUND',
    error: `Rota de API não encontrada: ${req.method} ${req.originalUrl || req.path}`,
  });
});

// Garante que o download de story-codex.zip e dos HTMLs standalone nunca use versão antiga em cache do navegador
for (const artifactName of ['story-codex.zip', 'story-codex.html', 'story-codex-offline.html']) {
  app.get(`/${artifactName}`, (_req: Request, res: Response, next: NextFunction) => {
    const candidates = [
      path.join(__dirname, artifactName),
      path.join(__dirname, 'public', artifactName),
      path.join(__dirname, 'dist', artifactName),
    ];
    const resolved = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (!resolved) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    if (artifactName.endsWith('.zip')) {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${artifactName}"`);
    }
    res.sendFile(resolved);
  });
}

// Vite middleware in dev or static files in production
export async function startServer() {
  // Pré-carrega o módulo da API em paralelo sem bloquear a abertura da porta HTTP
  const serviceReady = getNomenService();
  serviceReady.catch((err) => {
    console.error('Erro ao inicializar módulo da API NOMEN:', err);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        res.status(404).json({
          ok: false,
          code: 'API_ROUTE_NOT_FOUND',
          error: `Rota de API não encontrada: ${req.method} ${req.path}`,
        });
        return;
      }
      if (!fs.existsSync(distIndexPath)) {
        res.status(503).type('text/plain').send('Aplicação ainda não compilada (dist/index.html ausente). Execute npm run build.');
        return;
      }
      res.sendFile(distIndexPath);
    });
  } else {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vitePromise = import('vite').then(({ createServer }) =>
      createServer({
        server: {
          middlewareMode: true,
          ...(disableHmr ? { hmr: false, ws: false } : {}),
        },
        appType: 'spa',
      })
    );
    vitePromise.catch((err) => {
      console.error('Erro ao inicializar middleware do Vite:', err);
    });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (req.path === '/api' || req.path.startsWith('/api/')) {
        res.status(404).json({
          ok: false,
          code: 'API_ROUTE_NOT_FOUND',
          error: `Rota de API não encontrada: ${req.method} ${req.path}`,
        });
        return;
      }
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }

  const initialTimeoutMs = 120000;

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`\n======================================================`);
    console.log(`  Story Codex + NOMEN Lab`);
    console.log(`  Servidor ativo na porta ${port}!`);
    console.log(`  ➜ http://localhost:${port}`);
    serviceReady
      .then((svc) => {
        const aiReady = svc.isConfiguredApiKey(process.env.GEMINI_API_KEY);
        const activeModel = svc.resolveGeminiModel();
        const activeTimeoutMs = svc.resolveGeminiTimeoutMs(process.env.GEMINI_TIMEOUT_MS);
        const httpSocketTimeoutMs = Math.max(120000, activeTimeoutMs + 30000);
        server.requestTimeout = httpSocketTimeoutMs;
        server.headersTimeout = httpSocketTimeoutMs + 5000;
        server.setTimeout(httpSocketTimeoutMs);
        console.log(`  ➜ IA Gemini (${activeModel}): ${aiReady ? 'Configurada' : 'Chave ausente no .env'}`);
        console.log(`  ➜ Timeout Gemini (servidor): ${activeTimeoutMs} ms`);
        console.log(`======================================================\n`);
      })
      .catch(() => {
        console.log(`======================================================\n`);
      });
  });

  server.requestTimeout = initialTimeoutMs;
  server.headersTimeout = initialTimeoutMs + 5000;
  server.setTimeout(initialTimeoutMs);

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n⚠️  ATENÇÃO: A porta ${port} já está em uso!\n`);
    } else {
      console.error('Erro no servidor:', err);
    }
  });

  return server;
}

function isExecutedDirectly(): boolean {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === __filename;
  }
}

if (isExecutedDirectly()) {
  startServer();
}
