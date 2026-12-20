import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {viteSingleFile} from 'vite-plugin-singlefile';

export default defineConfig(({ command, mode }) => {
  const disableHmr = process.env.DISABLE_HMR === 'true';
  const isWebBuild =
    mode === 'web' ||
    process.env.NETLIFY === 'true' ||
    process.env.STORY_CODEX_BUILD_TARGET === 'web';
  return {
    base: isWebBuild ? '/' : './',
    plugins:
      command === 'build' && !isWebBuild
        ? [react(), tailwindcss(), viteSingleFile()]
        : [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      modulePreload: {
        polyfill: false,
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: !disableHmr,
      ...(disableHmr ? { ws: false } : {}),
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: disableHmr ? null : {},
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:3000',
          changeOrigin: true,
        },
      },
    },
    preview: {
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:3000',
          changeOrigin: true,
        },
      },
    },
  };
});
