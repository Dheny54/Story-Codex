import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  HardDrive,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  LogOut,
  History,
  RotateCcw,
  Download,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { codexDB } from '../../db/indexedDB';
import { Project } from '../../types/codex';
import {
  AppPreferences,
  StorageHealthSnapshot,
  SyncChangeRecord,
  SyncConflictRecord,
  VersionSnapshotRecord,
} from '../../types/settingsSyncShare';
import { readNomenSyncQueue } from '../../nomen/utils/nomenBackupSync';
import {
  GoogleAuthStateSnapshot,
  getFirebaseDatabaseDiagnostics,
  signInWithGoogle,
  signOutGoogle,
} from '../../services/googleAuthService';
import {
  RecoverableProjectCandidate,
  SyncStatusSnapshot,
  createManualCheckpoint,
  deleteRemoteProjectFromCloud,
  getSyncStatusSnapshot,
  importRemoteProjectFromCloud,
  pullRemoteProjectsList,
  recoverProjectFromCandidate,
  resolveSyncConflict,
  restoreVersionSnapshot,
  scanRecoverableProjects,
  syncProjectNow,
} from '../../services/firebaseSyncService';

interface CloudSyncSettingsSectionProps {
  currentProject: Project | null;
  allProjects: Project[];
  appPrefs: AppPreferences;
  onUpdatePrefs: (patch: Partial<AppPreferences>) => void;
  authState: GoogleAuthStateSnapshot;
  syncStatus: SyncStatusSnapshot;
  storageHealth: StorageHealthSnapshot;
  onProjectDataReloaded?: () => Promise<void> | void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Nunca';
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const CloudSyncSettingsSection: React.FC<CloudSyncSettingsSectionProps> = ({
  currentProject,
  allProjects,
  appPrefs,
  onUpdatePrefs,
  authState,
  syncStatus,
  storageHealth,
  onProjectDataReloaded,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);
  const [snapshots, setSnapshots] = useState<VersionSnapshotRecord[]>([]);
  const [pendingItems, setPendingItems] = useState<
    Array<{ id: string; source: 'codex' | 'nomen'; store: string; recordId: string; projectId?: string; op: string; updatedAt: string }>
  >([]);
  const [showPendingDetails, setShowPendingDetails] = useState(false);
  const [remoteProjects, setRemoteProjects] = useState<
    Array<{ id: string; name: string; updatedAt: string }>
  >([]);
  const [recoverableCandidates, setRecoverableCandidates] = useState<RecoverableProjectCandidate[]>([]);
  const [scannedRecoverables, setScannedRecoverables] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    type: 'conflict' | 'restore' | 'delete_remote';
    id: string;
    label: string;
    choice?: 'keep_local' | 'use_remote' | 'keep_both';
  } | null>(null);

  const activePid = currentProject?.id || allProjects[0]?.id || 'proj_default';

  const loadLocalDiagnostics = async () => {
    try {
      const [c, s, q] = await Promise.all([
        codexDB.getSyncConflicts(),
        codexDB.getVersionSnapshots(activePid),
        codexDB.getSyncQueue(),
      ]);
      const nomenQ = readNomenSyncQueue();
      const combined = [
        ...q.map((item: SyncChangeRecord) => ({
          id: `codex:${item.id}`,
          source: 'codex' as const,
          store: item.storeName,
          recordId: item.recordId,
          projectId: item.projectId,
          op: item.op,
          updatedAt: item.updatedAt,
        })),
        ...nomenQ.map((item) => ({
          id: `nomen:${item.id}`,
          source: 'nomen' as const,
          store: `NOMEN / ${item.dataset}`,
          recordId: item.itemId,
          op: item.op,
          updatedAt: item.updatedAt,
        })),
      ];
      setConflicts(c);
      setSnapshots(s);
      setPendingItems(combined);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadLocalDiagnostics();
  }, [activePid, syncStatus.lastSyncedAt, syncStatus.conflictsCount, syncStatus.pendingCount]);

  const handleGoogleConnect = async () => {
    setBusyAction('auth');
    setFeedback(null);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser) {
        setFeedback({ type: 'ok', text: 'Conta Google conectada! A sincronização automática foi iniciada.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao conectar conta Google.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualSync = async () => {
    setBusyAction('sync');
    setFeedback(null);
    try {
      await syncProjectNow(activePid);
      await loadLocalDiagnostics();
      if (onProjectDataReloaded) await onProjectDataReloaded();
      const latest = getSyncStatusSnapshot();
      if (latest.state === 'offline') {
        setFeedback({
          type: 'err',
          text: 'Dispositivo offline. Suas alterações permanecem preservadas na fila local até a conexão voltar.',
        });
      } else if (latest.state === 'conflict') {
        setFeedback({
          type: 'err',
          text: `Sincronização parcial: ${latest.conflictsCount} conflito(s) aguardando resolução abaixo.`,
        });
      } else if (latest.state === 'synced') {
        setFeedback({ type: 'ok', text: 'Sincronização em nuvem concluída com sucesso.' });
      } else if (latest.state === 'pending') {
        setShowPendingDetails(true);
        setFeedback({
          type: 'err',
          text: `Sincronização concluída, mas ${latest.pendingCount} item(ns) permaneceram na fila local. Veja os detalhes abaixo.`,
        });
      } else {
        setFeedback({
          type: 'err',
          text: latest.lastError || 'A sincronização não pôde ser concluída.',
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha na sincronização com a nuvem.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleFetchRemoteList = async () => {
    setBusyAction('remote_list');
    setFeedback(null);
    try {
      const list = await pullRemoteProjectsList();
      setRemoteProjects(list);
      if (list.length === 0) {
        setFeedback({ type: 'ok', text: 'Nenhum universo encontrado na sua conta em nuvem ainda.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Não foi possível listar universos na nuvem.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportRemoteProject = async (pid: string) => {
    setBusyAction(`import_${pid}`);
    setFeedback(null);
    try {
      await importRemoteProjectFromCloud(pid);
      if (onProjectDataReloaded) await onProjectDataReloaded();
      setFeedback({ type: 'ok', text: 'Universo sincronizado da nuvem para este dispositivo.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao sincronizar universo da nuvem.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRecoverDB = async () => {
    setBusyAction('recover_db');
    setFeedback(null);
    try {
      const health = await codexDB.recoverDatabaseConnection();
      setFeedback({
        type: health.indexedDBAvailable ? 'ok' : 'err',
        text: health.indexedDBAvailable
          ? 'Conexão com o IndexedDB local restabelecida.'
          : health.lastError || 'IndexedDB ainda indisponível neste navegador.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateCheckpoint = async () => {
    setBusyAction('checkpoint');
    setFeedback(null);
    try {
      await createManualCheckpoint(activePid, 'manual_checkpoint');
      await loadLocalDiagnostics();
      setFeedback({ type: 'ok', text: 'Ponto de restauração salvo com segurança.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Não foi possível criar o snapshot.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleScanRecoverable = async () => {
    setBusyAction('scan_recover');
    setFeedback(null);
    try {
      const list = await scanRecoverableProjects();
      setRecoverableCandidates(list);
      setScannedRecoverables(true);
      if (list.length === 0) {
        setFeedback({
          type: 'ok',
          text: 'Varredura concluída: nenhum registro oculto, snapshot, conflito ou cache alternativo adicional foi encontrado neste navegador.',
        });
      } else {
        setFeedback({
          type: 'ok',
          text: `${list.length} fonte(s) recuperável(is) encontrada(s). Nenhum dado atual foi alterado.`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Não foi possível concluir a busca por universos recuperáveis.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRecoverCandidate = async (candidate: RecoverableProjectCandidate) => {
    setBusyAction(`recover_${candidate.key}`);
    setFeedback(null);
    try {
      const restored = await recoverProjectFromCandidate(candidate);
      await loadLocalDiagnostics();
      if (onProjectDataReloaded) await onProjectDataReloaded();
      setFeedback({
        type: 'ok',
        text: `Universo "${restored.name}" recuperado sem sobrescrever outros universos (ID: ${restored.id}).`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Erro ao recuperar universo selecionado.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmState) return;
    const action = confirmState;
    setConfirmState(null);
    setBusyAction('confirm');
    setFeedback(null);
    try {
      if (action.type === 'conflict' && action.choice) {
        await resolveSyncConflict(action.id, action.choice);
        await loadLocalDiagnostics();
        if (onProjectDataReloaded) await onProjectDataReloaded();
        setFeedback({ type: 'ok', text: 'Conflito resolvido e backup preservado nos snapshots.' });
      } else if (action.type === 'restore') {
        await restoreVersionSnapshot(action.id, activePid);
        await loadLocalDiagnostics();
        if (onProjectDataReloaded) await onProjectDataReloaded();
        setFeedback({ type: 'ok', text: 'Snapshot restaurado com sucesso.' });
      } else if (action.type === 'delete_remote') {
        await deleteRemoteProjectFromCloud(action.id, { userConfirmed: true });
        setRemoteProjects((prev) => prev.filter((p) => p.id !== action.id));
        setFeedback({ type: 'ok', text: 'Universo removido da nuvem.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao executar operação.' });
    } finally {
      setBusyAction(null);
    }
  };

  const renderSyncBadge = () => {
    if (!authState.user && !authState.initialized) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
          <RefreshCw size={14} className="animate-spin" /> Verificando conta Google...
        </span>
      );
    }
    switch (syncStatus.state) {
      case 'synced':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
            <CheckCircle2 size={14} /> Sincronizado
          </span>
        );
      case 'syncing':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
            <RefreshCw size={14} className="animate-spin" /> Sincronizando...
          </span>
        );
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-500">
            <Cloud size={14} /> Alterações pendentes ({syncStatus.pendingCount})
          </span>
        );
      case 'offline':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
            <WifiOff size={14} /> Sem conexão — modo offline
            {syncStatus.pendingCount > 0 ? ` (${syncStatus.pendingCount} pendente${syncStatus.pendingCount === 1 ? '' : 's'})` : ''}
          </span>
        );
      case 'unconfigured':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-500">
            <AlertTriangle size={14} /> Realtime Database não configurado
          </span>
        );
      case 'db_unavailable':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-500">
            <AlertTriangle size={14} /> Falha de conexão com o banco
          </span>
        );
      case 'needs_auth':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-500">
            <ShieldAlert size={14} /> Sessão Google requer reautenticação
          </span>
        );
      case 'permission_denied':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-500">
            <ShieldAlert size={14} /> Permissão negada no banco
          </span>
        );
      case 'conflict':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-500">
            <AlertTriangle size={14} /> Conflito detectado ({syncStatus.conflictsCount})
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-500">
            <AlertTriangle size={14} /> Falha na sincronização
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
            <CloudOff size={14} /> Conta Google não conectada
          </span>
        );
    }
  };

  const firebaseDiag = getFirebaseDatabaseDiagnostics();
  const canSyncRemote = Boolean(authState.user);

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
              : 'border-red-500/40 bg-red-500/10 text-red-400'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline opacity-80 hover:opacity-100 cursor-pointer shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Confirmation Banner (never window.confirm) */}
      {confirmState && (
        <div className="p-3.5 rounded-lg border border-amber-500/50 bg-amber-500/10 space-y-2.5 text-xs">
          <div className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <ShieldAlert size={15} className="text-amber-500" />
            <span>Confirmar ação</span>
          </div>
          <p className="text-[var(--text-secondary)]">{confirmState.label}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={executeConfirmedAction}
              disabled={busyAction !== null}
              className="px-3 py-1.5 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
            >
              Confirmar
            </button>
            <button
              type="button"
              onClick={() => setConfirmState(null)}
              className="px-3 py-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* 1. Local IndexedDB Storage Diagnostics */}
      <div className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive size={16} className="text-[var(--accent)]" />
            <h4 className="text-sm font-bold text-[var(--text-primary)]">
              Armazenamento Local (IndexedDB)
            </h4>
          </div>
          <span
            className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
              storageHealth.status === 'indexeddb_ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
            }`}
          >
            {storageHealth.status === 'indexeddb_ok'
              ? 'IndexedDB Ativo'
              : storageHealth.status === 'blocked'
              ? 'Banco Bloqueado'
              : storageHealth.status === 'write_error'
              ? 'Erro de Gravação'
              : 'Fallback Temporário'}
          </span>
        </div>

        {(storageHealth.status !== 'indexeddb_ok' || storageHealth.lastError) && (
          <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-300 space-y-1">
            <p className="font-semibold">Atenção ao armazenamento local:</p>
            <p>{storageHealth.lastError || 'O IndexedDB operou em modo degradado. Tente recuperar a conexão.'}</p>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
            <div className="text-[10px] text-[var(--text-muted)]">Persistência</div>
            <div className="font-semibold text-[var(--text-primary)] mt-0.5">
              {storageHealth.isPersistent ? 'Garantida' : 'Padrão do navegador'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
            <div className="text-[10px] text-[var(--text-muted)]">Último salvamento</div>
            <div className="font-semibold text-[var(--text-primary)] mt-0.5 truncate">
              {formatDateTime(storageHealth.lastWriteAt)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
            <div className="text-[10px] text-[var(--text-muted)]">Fila de sincronização</div>
            <div className="font-semibold text-[var(--text-primary)] mt-0.5">
              {storageHealth.pendingQueueCount}{' '}
              {storageHealth.pendingQueueCount === 1 ? 'alteração' : 'alterações'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
            <div className="text-[10px] text-[var(--text-muted)]">Uso estimado</div>
            <div className="font-semibold text-[var(--text-primary)] mt-0.5 truncate">
              {storageHealth.estimatedUsageBytes
                ? `${formatBytes(storageHealth.estimatedUsageBytes)}${
                    storageHealth.estimatedQuotaBytes
                      ? ` / ${formatBytes(storageHealth.estimatedQuotaBytes)}`
                      : ''
                  }`
                : 'Gerenciado pelo navegador'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-[var(--text-muted)]">
            Manuscritos, imagens do Atlas e fichas ficam gravados localmente no IndexedDB para funcionamento offline imediato.
          </span>
          <button
            type="button"
            onClick={handleRecoverDB}
            disabled={busyAction !== null}
            className="px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            Verificar banco local
          </button>
        </div>
      </div>

      {/* 2. Google Account & Cloud Sync (Firebase RTDB) */}
      <div className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud size={16} className="text-[var(--accent)]" />
            <h4 className="text-sm font-bold text-[var(--text-primary)]">
              Sincronização na Nuvem entre Dispositivos
            </h4>
          </div>
          {renderSyncBadge()}
        </div>

        {authState.authError && (
          <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-300">
            <p>{authState.authError}</p>
          </div>
        )}

        {!authState.user ? (
          <div className="space-y-3">
            <div className="p-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Entre com sua conta Google para sincronizar universos, capítulos e NOMEN Lab
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Seus dados continuam salvos localmente offline e são sincronizados automaticamente em tempo real quando conectado.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoogleConnect}
                disabled={busyAction !== null || !authState.available}
                className="inline-flex items-center justify-center gap-2.5 px-4 py-2 rounded-md border border-[#747775] bg-white text-[#1f1f1f] text-xs font-medium shadow-xs hover:bg-gray-50 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>Entrar com Google</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {authState.user.photoURL ? (
                  <img
                    src={authState.user.photoURL}
                    alt={authState.user.displayName}
                    className="w-8 h-8 rounded-full border border-[var(--border-color)]"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[var(--accent)]/20 text-[var(--accent)] flex items-center justify-center text-xs font-bold">
                    {authState.user.displayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {authState.user.displayName}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {authState.user.email}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => signOutGoogle()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  <LogOut size={12} />
                  <span>Sair da conta</span>
                </button>
              </div>
            </div>

            {/* Sync metadata + controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <div className="text-[10px] text-[var(--text-muted)]">Universo ativo</div>
                <div className="font-semibold text-[var(--text-primary)] mt-0.5 truncate">
                  {currentProject?.name || 'Universo Atual'}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <div className="text-[10px] text-[var(--text-muted)]">Última sincronização</div>
                <div className="font-semibold text-[var(--text-primary)] mt-0.5 truncate">
                  {formatDateTime(syncStatus.lastSyncedAt)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
                <div className="text-[10px] text-[var(--text-muted)]">Alterações pendentes</div>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {syncStatus.pendingCount}
                  </span>
                  {syncStatus.pendingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPendingDetails((prev) => !prev)}
                      className="text-[10px] font-medium text-amber-400 hover:underline cursor-pointer"
                    >
                      {showPendingDetails ? 'Ocultar lista' : 'Ver itens'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {showPendingDetails && pendingItems.length > 0 && (
              <div className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-1.5 text-[11px]">
                <div className="font-semibold text-amber-400">
                  Itens aguardando sincronização ({pendingItems.length})
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                  {pendingItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--bg-surface)]/80 border border-[var(--border-color)]/60"
                    >
                      <span className="font-mono text-[10px] text-[var(--text-primary)] break-all">
                        {item.store} · {item.recordId}
                        {item.projectId ? ` (${item.projectId})` : ''}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                        {item.op === 'delete' ? 'exclusão' : 'atualização'} · {formatDateTime(item.updatedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {syncStatus.activeStep && (
              <div className="text-[11px] text-[var(--accent)] flex items-center gap-1.5">
                <RefreshCw size={12} className="animate-spin" />
                <span>{syncStatus.activeStep}</span>
              </div>
            )}

            {syncStatus.state === 'unconfigured' && (
              <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 space-y-1.5">
                <div className="font-semibold text-amber-400">
                  Firebase Realtime Database não configurado para sincronização
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {syncStatus.lastError ||
                    firebaseDiag.validationError ||
                    'A URL do Firebase Realtime Database (databaseURL) não está definida.'}
                </p>
                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Projeto Firebase ativo: <code className="font-mono">{firebaseDiag.projectId || 'não definido'}</code>.
                  Habilite o <strong>Realtime Database</strong> no Console do Firebase, publique{' '}
                  <code className="font-mono">database.rules.json</code> e informe{' '}
                  <code className="font-mono">databaseURL</code> em{' '}
                  <code className="font-mono">firebase-applet-config.json</code> (ou{' '}
                  <code className="font-mono">VITE_FIREBASE_DATABASE_URL</code> no <code className="font-mono">.env</code>).
                  Suas {syncStatus.pendingCount} alterações pendentes permanecem protegidas no IndexedDB local.
                </p>
              </div>
            )}

            {syncStatus.state === 'offline' && (
              <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 space-y-1">
                <div className="font-semibold text-amber-400">
                  Modo offline ativo
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {syncStatus.lastError ||
                    'Sem conexão com a internet no momento. Suas alterações continuam sendo salvas no IndexedDB local e serão enviadas automaticamente ao reconectar.'}
                </p>
              </div>
            )}

            {syncStatus.state !== 'unconfigured' && syncStatus.state !== 'offline' && syncStatus.lastError && (
              <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-400 space-y-1">
                <div className="font-semibold">
                  {syncStatus.state === 'needs_auth'
                    ? 'Sessão Google expirada ou inválida para o banco'
                    : syncStatus.state === 'permission_denied'
                    ? 'Falha de permissão no Firebase Realtime Database'
                    : syncStatus.state === 'db_unavailable'
                    ? 'Falha de conexão com o Firebase Realtime Database'
                    : 'Erro na sincronização com a nuvem'}
                </div>
                <p>{syncStatus.lastError}</p>
              </div>
            )}

            {syncStatus.warnings.length > 0 && (
              <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-300 space-y-1">
                <div className="font-semibold">Avisos da sincronização:</div>
                {syncStatus.warnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={appPrefs.autoSyncEnabled}
                  onChange={(e) => onUpdatePrefs({ autoSyncEnabled: e.target.checked })}
                  className="accent-[var(--accent)]"
                />
                <span>Sincronizar alterações automaticamente</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleFetchRemoteList}
                  disabled={busyAction !== null || !canSyncRemote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} />
                  <span>Buscar da nuvem</span>
                </button>
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={busyAction !== null || !canSyncRemote}
                  className="codex-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={13} className={syncStatus.state === 'syncing' ? 'animate-spin' : ''} />
                  <span>Sincronizar agora</span>
                </button>
              </div>
            </div>

            {/* Remote Projects found in Cloud */}
            {remoteProjects.length > 0 && (
              <div className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Universos salvos na sua conta em nuvem
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {remoteProjects.map((rp) => (
                    <div
                      key={rp.id}
                      className="flex items-center justify-between gap-2 p-2 rounded border border-[var(--border-color)] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)] truncate">{rp.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Atualizado em {formatDateTime(rp.updatedAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleImportRemoteProject(rp.id)}
                          disabled={busyAction !== null}
                          className="px-2.5 py-1 rounded border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)]/10 cursor-pointer"
                        >
                          Baixar / Sincronizar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              type: 'delete_remote',
                              id: rp.id,
                              label: `Excluir permanentemente "${rp.name}" da sua conta na nuvem? Os dados locais deste navegador serão preservados.`,
                            })
                          }
                          disabled={busyAction !== null}
                          title="Remover universo da nuvem"
                          className="p-1.5 rounded border border-red-500/30 text-red-400 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Conflicts Resolution */}
      {conflicts.length > 0 && (
        <div className="p-4 rounded-xl border border-red-500/40 bg-red-500/5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-red-400">
            <AlertTriangle size={16} />
            <span>Conflitos de Sincronização Pendentes ({conflicts.length})</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Alterações simultâneas foram detectadas entre este dispositivo e a nuvem. Nenhuma versão foi descartada.
          </p>
          <div className="space-y-2">
            {conflicts.map((conf) => (
              <div
                key={conf.id}
                className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[var(--text-primary)]">{conf.recordTitle}</strong>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">{conf.storeName}</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">{conf.reason}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        type: 'conflict',
                        id: conf.id,
                        choice: 'keep_local',
                        label: `Manter a versão local de "${conf.recordTitle}" como principal? Um backup foi salvo nos snapshots.`,
                      })
                    }
                    className="px-2.5 py-1 rounded border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                  >
                    Manter versão local
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        type: 'conflict',
                        id: conf.id,
                        choice: 'use_remote',
                        label: `Substituir pela versão da nuvem de "${conf.recordTitle}"? Um backup foi salvo nos snapshots.`,
                      })
                    }
                    className="px-2.5 py-1 rounded border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                  >
                    Usar versão da nuvem
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        type: 'conflict',
                        id: conf.id,
                        choice: 'keep_both',
                        label: `Manter a versão local e salvar a versão da nuvem como uma cópia separada?`,
                      })
                    }
                    className="px-2.5 py-1 rounded border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)]/10 cursor-pointer"
                  >
                    Manter ambas
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Recovery & Version Snapshots */}
      <div className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History size={16} className="text-[var(--accent)]" />
            <h4 className="text-sm font-bold text-[var(--text-primary)]">
              Pontos de Restauração &amp; Recuperação
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleScanRecoverable}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--accent)]/60 bg-[var(--bg-surface)] hover:bg-[var(--accent)]/10 text-xs font-medium text-[var(--accent)] cursor-pointer disabled:opacity-50"
            >
              <Download size={12} />
              <span>{busyAction === 'scan_recover' ? 'Buscando...' : 'Buscar universos recuperáveis'}</span>
            </button>
            <button
              type="button"
              onClick={handleCreateCheckpoint}
              disabled={busyAction !== null}
              className="px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
            >
              + Criar ponto de restauração
            </button>
          </div>
        </div>

        {scannedRecoverables && (
          <div className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Fontes recuperáveis encontradas (não destrutivo)
            </div>
            {recoverableCandidates.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">
                Nenhum universo oculto em registros órfãos, conflitos, snapshots, cache local ou nuvem foi encontrado.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {recoverableCandidates.map((cand) => {
                  const sourceLabel =
                    cand.source === 'snapshot'
                      ? 'Snapshot'
                      : cand.source === 'conflict'
                      ? 'Conflito'
                      : cand.source === 'orphan_records'
                      ? 'Registros órfãos'
                      : cand.source === 'local_storage'
                      ? 'Cache local'
                      : 'Nuvem';
                  return (
                  <div
                    key={cand.key}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded border border-[var(--border-color)] text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-[var(--text-primary)] truncate">
                        {cand.name}{' '}
                        <span className="text-[10px] font-mono text-[var(--text-muted)]">
                          ({sourceLabel})
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {cand.summary}
                        {cand.updatedAt ? ` · ${formatDateTime(cand.updatedAt)}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRecoverCandidate(cand)}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)]/10 text-[11px] font-medium cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <RotateCcw size={11} />
                      <span>Recuperar</span>
                    </button>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {snapshots.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            Nenhum ponto de restauração salvo para este universo ainda. Snapshots são criados manualmente ou automaticamente antes de migrações, restaurações e resolução de conflitos.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[var(--text-primary)] truncate">{snap.summary}</div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {formatDateTime(snap.createdAt)} · {snap.reason}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmState({
                      type: 'restore',
                      id: snap.id,
                      label: `Restaurar o ponto de ${formatDateTime(snap.createdAt)}? Um backup do estado atual será criado antes.`,
                    })
                  }
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-color)] hover:border-[var(--accent)] text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  <RotateCcw size={12} />
                  <span>Restaurar</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
