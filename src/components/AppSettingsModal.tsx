import React, { useEffect, useState } from 'react';
import {
  X,
  Settings,
  Palette,
  Check,
  SpellCheck,
  ArrowRight,
  Sparkles,
  Cloud,
  Download,
  Sliders,
  Info,
  BookOpen,
  Compass,
  Languages,
  PenTool,
} from 'lucide-react';
import {
  CanonicalThemeId,
  STORY_CODEX_THEMES,
  getThemeDefinition,
  normalizeThemeId,
} from '../themes/themeConfig';
import { ThemeDivider, ThemeEmblem } from './ThemeDecorations';
import { useSpellcheck } from '../contexts/SpellcheckContext';
import { ModalPortal } from './ModalPortal';
import { codexDB } from '../db/indexedDB';
import { Project } from '../types/codex';
import {
  AppPreferences,
  StorageHealthSnapshot,
} from '../types/settingsSyncShare';
import {
  getAppPreferences,
  subscribeAppPreferences,
  updateAppPreferences,
} from '../services/appPreferencesService';
import {
  GoogleAuthStateSnapshot,
  getGoogleAuthStateSnapshot,
  subscribeGoogleAuth,
} from '../services/googleAuthService';
import {
  SyncStatusSnapshot,
  getSyncStatusSnapshot,
  subscribeSyncStatus,
} from '../services/firebaseSyncService';
import { CloudSyncSettingsSection } from './settings/CloudSyncSettingsSection';

export type AppSettingsSectionId =
  | 'appearance'
  | 'storage_sync'
  | 'import_export'
  | 'preferences'
  | 'about';

interface AppSettingsModalProps {
  activeTheme: string;
  onChangeTheme: (themeId: CanonicalThemeId) => void;
  onClose: () => void;
  initialSection?: AppSettingsSectionId;
  currentProject?: Project | null;
  allProjects?: Project[];
  onOpenExportModal?: () => void;
  onProjectDataReloaded?: () => Promise<void> | void;
}

const SECTIONS: Array<{
  id: AppSettingsSectionId;
  label: string;
  shortLabel: string;
  icon: React.FC<{ size?: number; className?: string }>;
}> = [
  { id: 'appearance', label: 'Aparência', shortLabel: 'Aparência', icon: Palette },
  { id: 'storage_sync', label: 'Armazenamento e Sincronização', shortLabel: 'Nuvem & Dados', icon: Cloud },
  { id: 'import_export', label: 'Importação e Exportação', shortLabel: 'Backups', icon: Download },
  { id: 'preferences', label: 'Preferências Gerais', shortLabel: 'Preferências', icon: Sliders },
  { id: 'about', label: 'Sobre o Story Codex', shortLabel: 'Sobre', icon: Info },
];

export const AppSettingsModal: React.FC<AppSettingsModalProps> = ({
  activeTheme,
  onChangeTheme,
  onClose,
  initialSection = 'appearance',
  currentProject = null,
  allProjects = [],
  onOpenExportModal,
  onProjectDataReloaded,
}) => {
  const currentTheme = getThemeDefinition(activeTheme);
  const { settings: spellSettings, customDictionary, openSpellcheckModal } = useSpellcheck();

  const [activeSection, setActiveSection] = useState<AppSettingsSectionId>(initialSection);
  const [appPrefs, setAppPrefs] = useState<AppPreferences>(() => getAppPreferences());
  const [authState, setAuthState] = useState<GoogleAuthStateSnapshot>(() =>
    getGoogleAuthStateSnapshot()
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>(() => getSyncStatusSnapshot());
  const [storageHealth, setStorageHealth] = useState<StorageHealthSnapshot>({
    status: 'initializing',
    indexedDBAvailable: true,
    isPersistent: false,
    lastError: null,
    lastWriteAt: null,
    pendingQueueCount: 0,
  });

  useEffect(() => {
    let active = true;
    const unsubPrefs = subscribeAppPreferences(setAppPrefs);
    const unsubAuth = subscribeGoogleAuth(setAuthState);
    const unsubSync = subscribeSyncStatus(setSyncStatus);
    const unsubHealth = codexDB.subscribeStorageHealth((next) => {
      if (active) setStorageHealth(next);
    });
    codexDB
      .getStorageHealth()
      .then((snap) => {
        if (active) setStorageHealth(snap);
      })
      .catch(() => {});
    return () => {
      active = false;
      unsubPrefs();
      unsubAuth();
      unsubSync();
      unsubHealth();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleUpdatePrefs = (patch: Partial<AppPreferences>) => {
    updateAppPreferences(patch);
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-settings-modal-title"
          className="codex-modal w-full max-w-4xl border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)]"
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-color)] flex items-center justify-between gap-4 bg-[var(--bg-secondary)]/70">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--accent)] shrink-0">
                <Settings size={17} />
              </div>
              <div className="min-w-0">
                <h2
                  id="app-settings-modal-title"
                  className="codex-theme-heading text-base font-bold text-[var(--text-primary)] tracking-wide"
                >
                  Configurações da Aplicação
                </h2>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  Aparência global, armazenamento local, sincronização na nuvem entre dispositivos e backups
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar configurações"
              className="p-1.5 rounded-md border border-transparent hover:border-[var(--border-color)] hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
            >
              <X size={16} />
            </button>
          </div>

          {/* Mobile Horizontal Nav */}
          <div className="md:hidden border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/40 px-2 py-2 flex items-center gap-1 overflow-x-auto scrollbar-none">
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[var(--bg-surface)] text-[var(--accent)] border border-[var(--border-strong)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/60'
                  }`}
                >
                  <Icon size={13} />
                  <span>{sec.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Body Split: Sidebar (md+) + Active Section */}
          <div className="flex-1 min-h-0 flex">
            <nav
              aria-label="Seções de configurações gerais"
              className="hidden md:flex w-60 shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-secondary)]/35 p-3 space-y-1 overflow-y-auto"
            >
              {SECTIONS.map((sec) => {
                const Icon = sec.icon;
                const isActive = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSection(sec.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs text-left transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/50 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon
                      size={15}
                      className={isActive ? 'text-[var(--accent)] shrink-0' : 'shrink-0 opacity-80'}
                    />
                    <span className="truncate">{sec.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              {/* 1. APARÊNCIA */}
              {activeSection === 'appearance' && (
                <section aria-labelledby="settings-theme-heading" className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3
                        id="settings-theme-heading"
                        className="codex-theme-heading text-sm font-bold text-[var(--text-primary)] flex items-center gap-2"
                      >
                        <Palette size={15} className="text-[var(--accent)]" />
                        <span>Tema Visual Global</span>
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Aplica paleta, tipografia e ambientação visual em toda a Biblioteca, Codex e laboratório NOMEN sem modificar dados de projeto.
                      </p>
                    </div>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-muted)]">
                      Ativo: <strong className="text-[var(--text-primary)]">{currentTheme.shortLabel}</strong>
                    </span>
                  </div>

                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                    role="radiogroup"
                    aria-label="Temas visuais disponíveis"
                  >
                    {STORY_CODEX_THEMES.map((item) => {
                      const isSelected = item.id === currentTheme.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => onChangeTheme(normalizeThemeId(item.id))}
                          className={`w-full flex items-center justify-between gap-3 p-3 rounded-lg border text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[var(--bg-secondary)] border-[var(--accent)] shadow-sm ring-1 ring-[var(--accent)]/40'
                              : 'bg-[var(--bg-primary)]/45 border-[var(--border-color)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)]/70'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-9 h-9 rounded-md flex items-center justify-center shrink-0 border"
                              style={{
                                backgroundColor: item.palette.bg,
                                color: item.palette.accent,
                                borderColor: item.palette.border,
                              }}
                            >
                              <ThemeEmblem themeId={item.id} size={16} />
                            </span>

                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                {item.label}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] truncate">
                                {item.identitySubtitle}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div
                              className="flex items-center rounded overflow-hidden border border-[var(--border-color)] h-4 w-10"
                              aria-hidden="true"
                              title={`Paleta de ${item.label}`}
                            >
                              <span className="flex-1 h-full" style={{ backgroundColor: item.palette.bg }} />
                              <span
                                className="flex-1 h-full"
                                style={{ backgroundColor: item.palette.surface }}
                              />
                              <span
                                className="flex-1 h-full"
                                style={{ backgroundColor: item.palette.accent }}
                              />
                              <span
                                className="flex-1 h-full"
                                style={{ backgroundColor: item.palette.secondaryAccent }}
                              />
                            </div>

                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                                isSelected
                                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-[var(--accent)]'
                                  : 'border-[var(--border-color)] text-transparent'
                              }`}
                            >
                              <Check size={12} />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <ThemeDivider theme={activeTheme} />

                  {/* Visual Interface Preferences */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Preferências Visuais da Interface
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <label className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/45 flex items-center justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="font-semibold text-[var(--text-primary)]">
                            Ornamentos temáticos
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Exibe emblemas e divisórias decorativas do tema ativo
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={appPrefs.showThemeDecorations}
                          onChange={(e) =>
                            handleUpdatePrefs({ showThemeDecorations: e.target.checked })
                          }
                          className="accent-[var(--accent)]"
                        />
                      </label>

                      <label className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/45 flex items-center justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="font-semibold text-[var(--text-primary)]">
                            Densidade compacta
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Otimiza margens para telas menores ou dispositivos móveis
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={appPrefs.compactDensity}
                          onChange={(e) => handleUpdatePrefs({ compactDensity: e.target.checked })}
                          className="accent-[var(--accent)]"
                        />
                      </label>
                    </div>

                    <div className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/45 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          Escala tipográfica de leitura
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Ajusta conforto visual ao ler fichas extensas e manuscritos
                        </div>
                      </div>
                      <select
                        value={appPrefs.readingFontScale}
                        onChange={(e) =>
                          handleUpdatePrefs({
                            readingFontScale: e.target.value as AppPreferences['readingFontScale'],
                          })
                        }
                        className="px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      >
                        <option value="normal">Padrão (100%)</option>
                        <option value="large">Ampliada (110%)</option>
                        <option value="xlarge">Máxima (120%)</option>
                      </select>
                    </div>
                  </div>
                </section>
              )}

              {/* 2. ARMAZENAMENTO E SINCRONIZAÇÃO */}
              {activeSection === 'storage_sync' && (
                <section className="space-y-4">
                  <div>
                    <h3 className="codex-theme-heading text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Cloud size={15} className="text-[var(--accent)]" />
                      <span>Armazenamento e Sincronização</span>
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Gerencie o banco local (IndexedDB), conecte sua conta Google para sincronização automática entre dispositivos e recupere versões anteriores.
                    </p>
                  </div>

                  <CloudSyncSettingsSection
                    currentProject={currentProject}
                    allProjects={allProjects}
                    appPrefs={appPrefs}
                    onUpdatePrefs={handleUpdatePrefs}
                    authState={authState}
                    syncStatus={syncStatus}
                    storageHealth={storageHealth}
                    onProjectDataReloaded={onProjectDataReloaded}
                  />
                </section>
              )}

              {/* 3. IMPORTAÇÃO E EXPORTAÇÃO */}
              {activeSection === 'import_export' && (
                <section className="space-y-4">
                  <div>
                    <h3 className="codex-theme-heading text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Download size={15} className="text-[var(--accent)]" />
                      <span>Importação e Exportação</span>
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Acesso direto à central completa de backups do Story Codex, preservando fichas, imagens do Atlas, relações e NOMEN Lab.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 space-y-4 text-xs">
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[var(--text-primary)]">
                        O que é preservado nos backups completos (.zip e .json):
                      </div>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[var(--text-secondary)]">
                        <li className="flex items-center gap-1.5">
                          <Check size={13} className="text-emerald-500 shrink-0" />
                          <span>Fichas, categorias, tags e pastas</span>
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Check size={13} className="text-emerald-500 shrink-0" />
                          <span>Relações, genealogia e linha do tempo</span>
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Check size={13} className="text-emerald-500 shrink-0" />
                          <span>Mapas e imagens binárias do Atlas</span>
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Check size={13} className="text-emerald-500 shrink-0" />
                          <span>Obras, partes e capítulos literários</span>
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Check size={13} className="text-emerald-500 shrink-0" />
                          <span>Perfis, catálogo e famílias do NOMEN</span>
                        </li>
                        <li className="flex items-center gap-1.5">
                          <Check size={13} className="text-emerald-500 shrink-0" />
                          <span>Exportações individuais em HTML / PDF</span>
                        </li>
                      </ul>
                    </div>

                    <div className="pt-2 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Use a central dedicada para gerar arquivos ZIP completos ou restaurar universos de backups antigos.
                      </span>
                      {onOpenExportModal ? (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenExportModal();
                          }}
                          className="codex-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs cursor-pointer"
                        >
                          <Download size={14} />
                          <span>Abrir Central de Exportação e Backup</span>
                          <ArrowRight size={13} />
                        </button>
                      ) : (
                        <span className="text-[11px] italic text-[var(--text-muted)]">
                          Abra um universo para exportar ou restaurar backups específicos de projeto.
                        </span>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* 5. PREFERÊNCIAS GERAIS */}
              {activeSection === 'preferences' && (
                <section className="space-y-4">
                  <div>
                    <h3 className="codex-theme-heading text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Sliders size={15} className="text-[var(--accent)]" />
                      <span>Preferências Gerais &amp; Salvamento</span>
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Configure o comportamento de salvamento automático, confirmações e ortografia global.
                    </p>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <label className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          Salvamento local imediato
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Grava alterações de fichas e capítulos assim que ocorrem e ao alternar de aba
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={appPrefs.immediateLocalSave}
                        onChange={(e) =>
                          handleUpdatePrefs({ immediateLocalSave: e.target.checked })
                        }
                        className="accent-[var(--accent)]"
                      />
                    </label>

                    <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          Intervalo de agrupamento de digitação (autosave)
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Reduz escritas repetidas em computadores modestos durante digitação contínua
                        </div>
                      </div>
                      <select
                        value={appPrefs.autoSaveDebounceMs}
                        onChange={(e) =>
                          handleUpdatePrefs({ autoSaveDebounceMs: Number(e.target.value) })
                        }
                        className="px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      >
                        <option value={400}>Ágil (400 ms)</option>
                        <option value={800}>Balanceado (800 ms)</option>
                        <option value={1500}>Econômico (1,5 s)</option>
                      </select>
                    </div>

                    <label className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          Confirmar antes de excluir registros importantes
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Protege fichas, obras, mapas e publicações contra exclusões acidentais
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={appPrefs.confirmBeforeDelete}
                        onChange={(e) =>
                          handleUpdatePrefs({ confirmBeforeDelete: e.target.checked })
                        }
                        className="accent-[var(--accent)]"
                      />
                    </label>

                    <label className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          Reabrir último universo ao iniciar
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Abre diretamente o universo em que você estava trabalhando na sessão anterior
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={appPrefs.reopenLastProject}
                        onChange={(e) => handleUpdatePrefs({ reopenLastProject: e.target.checked })}
                        className="accent-[var(--accent)]"
                      />
                    </label>
                  </div>

                  <ThemeDivider theme={activeTheme} />

                  {/* Pointer to Existing Spellcheck & Global Dictionary */}
                  <section aria-labelledby="settings-spellcheck-heading" className="space-y-3">
                    <h3
                      id="settings-spellcheck-heading"
                      className="codex-theme-heading text-sm font-bold text-[var(--text-primary)] flex items-center gap-2"
                    >
                      <SpellCheck size={15} className="text-[var(--accent)]" />
                      <span>Ortografia &amp; Dicionário Personalizado</span>
                    </h3>

                    <div className="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-[var(--text-primary)]">
                            Verificação ortográfica:
                          </span>
                          <span
                            className="font-mono text-[11px] px-1.5 py-0.5 rounded border"
                            style={
                              spellSettings.enabled
                                ? {
                                    backgroundColor: 'var(--semantic-success-bg)',
                                    borderColor: 'var(--semantic-success-border)',
                                    color: 'var(--semantic-success-fg)',
                                  }
                                : {
                                    backgroundColor: 'var(--bg-surface)',
                                    borderColor: 'var(--border-color)',
                                    color: 'var(--text-muted)',
                                  }
                            }
                          >
                            {spellSettings.enabled ? `Ativa (${spellSettings.language})` : 'Desativada'}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)]">
                          {customDictionary.length}{' '}
                          {customDictionary.length === 1 ? 'termo salvo' : 'termos salvos'} no dicionário personalizado do Story Codex.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          openSpellcheckModal('settings');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
                      >
                        <span>Gerenciar Ortografia</span>
                        <ArrowRight size={13} className="text-[var(--accent)]" />
                      </button>
                    </div>
                  </section>
                </section>
              )}

              {/* 6. SOBRE O STORY CODEX */}
              {activeSection === 'about' && (
                <section className="space-y-4 text-xs">
                  <div className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/55 flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--accent)] shrink-0">
                      <ThemeEmblem themeId={currentTheme.id} size={22} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="codex-theme-heading text-base font-bold text-[var(--text-primary)]">
                          Story Codex
                        </h3>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--accent)]">
                          v3.3
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)] mt-0.5">
                        Ambiente unificado de worldbuilding, escrita literária e organização de universos ficcionais.
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-1.5">
                    <div className="font-semibold text-[var(--text-primary)]">
                      Propósito do Story Codex
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      O Story Codex foi criado para autores, mestres de mesa e criadores de mundos reunirem todo o cânone de suas histórias em um só lugar — conectando personagens, genealogias, lugares, eventos históricos, mapas e capítulos para manter consistência narrativa do planejamento ao manuscrito final.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Como Funciona
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-1.5">
                        <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                          <BookOpen size={14} className="text-[var(--accent)]" />
                          <span>Enciclopédia &amp; Continuidade</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                          Estruture fichas personalizáveis por categoria, mapeie relações e árvores genealógicas, organize cronologias e identifique inconsistências ou lacunas do cânone na auditoria de continuidade.
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-1.5">
                        <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                          <PenTool size={14} className="text-[var(--accent)]" />
                          <span>Biblioteca &amp; Story Tools</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                          Planeje arcos dramáticos, conflitos, cenas e pistas narrativas vinculadas diretamente aos capítulos e livros, com revisão ortográfica adaptada aos termos próprios do seu universo.
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-1.5">
                        <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                          <Compass size={14} className="text-[var(--accent)]" />
                          <span>Atlas Cartográfico</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                          Importe mapas e plantas, crie camadas temáticas, trace rotas e fronteiras territoriais, conecte mapas entre escalas e associe marcadores diretamente às fichas do universo.
                        </p>
                      </div>

                      <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-1.5">
                        <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                          <Languages size={14} className="text-[var(--accent)]" />
                          <span>Laboratório NOMEN</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                          Construa identidades linguísticas com regras fonológicas próprias para gerar nomes coesos de personagens, linhagens, nações, religiões e corpos celestes, salvando tudo em catálogo.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/35 space-y-1">
                    <div className="font-semibold text-[var(--text-primary)]">
                      Trabalho em Múltiplos Universos
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      Cada universo possui acervo, categorias, linhas do tempo, mapas e manuscritos isolados, permitindo alternar rapidamente entre projetos e exportar pacotes completos de backup sempre que desejar.
                    </p>
                  </div>
                </section>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/50 flex items-center justify-between gap-3">
            <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
              <Sparkles size={12} className="text-[var(--accent)]" />
              <span>Preferências da aplicação salvas automaticamente.</span>
            </span>

            <button
              type="button"
              onClick={onClose}
              className="codex-btn-primary px-4 py-1.5 text-xs cursor-pointer"
            >
              Concluir
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};

export default AppSettingsModal;
