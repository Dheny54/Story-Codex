import React, { StrictMode, Component, ErrorInfo, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, error: null };

  constructor(props: ErrorBoundaryProps) {
    super(props);
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Story Codex Unhandled UI Error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#09090b',
          color: '#f4f4f5',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          padding: '24px'
        }}>
          <div style={{
            maxWidth: '520px',
            width: '100%',
            backgroundColor: '#18181b',
            border: '1px solid #27272a',
            borderRadius: '16px',
            padding: '28px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.6)'
          }}>
            <h2 style={{ fontSize: '18px', fontWeight: 'bold', marginTop: 0, color: '#f43f5e' }}>
              Falha ao Carregar Tela do Story Codex
            </h2>
            <p style={{ fontSize: '13px', color: '#a1a1aa', lineHeight: 1.6 }}>
              {this.state.error?.message || 'Ocorreu um imprevisto na renderização local.'}
            </p>
            <div style={{ display: 'flex', gap: '8px', marginTop: '20px' }}>
              <button
                onClick={() => window.location.reload()}
                style={{
                  padding: '8px 16px',
                  borderRadius: '6px',
                  backgroundColor: '#f43f5e',
                  color: '#ffffff',
                  border: 'none',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '12px'
                }}
              >
                Recarregar Página
              </button>
              <button
                onClick={() => {
                  try {
                    localStorage.removeItem('story_codex_active_project_id');
                  } catch (_) {}
                  window.location.reload();
                }}
                style={{
                  padding: '8px 16px',
                  borderRadius: '6px',
                  backgroundColor: '#27272a',
                  color: '#f4f4f5',
                  border: '1px solid #3f3f46',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '12px'
                }}
              >
                Restaurar Dados Padrão
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function mountStoryCodex() {
  let rootEl = document.getElementById('root');
  if (!rootEl) {
    rootEl = document.createElement('div');
    rootEl.id = 'root';
    if (document.body) {
      document.body.prepend(rootEl);
    } else {
      document.documentElement.appendChild(rootEl);
    }
  }

  try {
    const root = createRoot(rootEl);
    root.render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>
    );
  } catch (err) {
    console.error('Erro ao renderizar o Story Codex:', err);
    if (rootEl) {
      rootEl.innerHTML = `
        <div style="min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #09090b; color: #f43f5e; font-family: system-ui, sans-serif; padding: 24px;">
          <div style="max-width: 500px; background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 24px; box-shadow: 0 10px 25px rgba(0,0,0,0.5);">
            <h2 style="font-size: 18px; margin-top: 0; color: #f43f5e;">Erro ao Carregar Story Codex</h2>
            <p style="font-size: 13px; color: #a1a1aa; line-height: 1.6;">${String(err)}</p>
            <button onclick="window.location.reload()" style="margin-top: 16px; padding: 8px 16px; border-radius: 6px; background: #f43f5e; color: #fff; border: 0; cursor: pointer; font-weight: 600;">Recarregar Página</button>
          </div>
        </div>
      `;
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountStoryCodex);
} else {
  mountStoryCodex();
}
