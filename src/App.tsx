import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Lock, AlertTriangle, RefreshCw } from 'lucide-react';
import {
  Project,
  Entity,
  Relation,
  TimelineEvent,
  CharacterArc,
  CharacterMotivation,
  StoryConflict,
  StoryScene,
  StoryBeat,
  StorySpine,
  ForeshadowingClue,
  CategoryDefinition,
  TagDef,
  EntityFolder,
  LiteraryWork,
  WorkPart,
  Chapter
} from './types/codex';
import {
  INITIAL_PROJECT,
  createDefaultEntityForCategory
} from './db/defaultData';
import { DEFAULT_CATEGORIES } from './db/categoryData';
import { codexDB } from './db/indexedDB';
import { runContinuityAudit, AuditReport } from './services/continuityService';
import {
  BackupImportReport,
  exportEntityToHTML,
  importProjectBackupFile,
  printEntitySheet
} from './services/exportService';
import { commitNomenRestorePlan, prepareNomenRestorePlan } from './nomen/utils/nomenBackupSync';

// Layout & View Components
import { Header, WorkspaceType } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { ProjectDashboard } from './components/ProjectDashboard';
import { EntityList } from './components/EntityList';
import { EntityDetailView, AtlasEntityReference } from './components/EntityDetailView';
import { EntityEditor } from './components/EntityEditor';
import { RelationGraph } from './components/RelationGraph';
import { FamilyTree } from './components/FamilyTree';
import { TimelineView } from './components/TimelineView';
import { StoryToolsView, ALL_STORY_TOOL_TABS, StoryToolTab } from './components/StoryToolsView';
import { ContinuityAuditView } from './components/ContinuityAuditView';
import { ExportModal } from './components/ExportModal';
import { ProjectModal } from './components/ProjectModal';
import { CategoryManagerModal } from './components/CategoryManagerModal';
import { TagManagerModal } from './components/TagManagerModal';
import { NomenLabView } from './components/NomenLabView';
import { HomeProjectsView } from './components/HomeProjectsView';
import { AtlasWorkspace } from './components/atlas/AtlasWorkspace';
import {
  AtlasMap,
  AtlasMarker,
  AtlasNavigationTarget,
  AtlasProjectBundleData,
  AtlasRegion,
  AtlasVectorPath
} from './types/atlas';
import { GeneratedName, CatalogItem } from './nomen/types/nomen';
import { NavigationHistoryItem } from './types/navigation';
import { resolveFontFamily } from './utils/fontSystem';
import { SpellcheckProvider } from './contexts/SpellcheckContext';
import { SpellcheckPopover } from './components/SpellcheckPopover';
import { SpellcheckModal } from './components/SpellcheckModal';
import { SpellcheckUnderlinesOverlay } from './components/SpellcheckUnderlinesOverlay';
import { importCustomDictionarySnapshot } from './services/spellcheckService';
import { ThemeCanvasBackdrop } from './components/ThemeDecorations';
import { AppSettingsModal } from './components/AppSettingsModal';
import { ALL_THEME_CLASSES, getThemeDefinition, normalizeThemeId } from './themes/themeConfig';
import {
  AppPreferences,
  PublishedUniverseSnapshot,
  StorageHealthSnapshot,
} from './types/settingsSyncShare';
import {
  applyAppPreferencesToDocument,
  loadAppPreferences,
  loadViewerTheme,
  saveViewerTheme,
  subscribeAppPreferences,
} from './services/appPreferencesService';
import {
  initGoogleAuth,
  signInWithGoogleIdentityOnly,
  subscribeGoogleAuth,
  GoogleAuthStateSnapshot,
  getGoogleAuthStateSnapshot,
} from './services/googleAuthService';
import {
  bindSyncLifecycle,
  deleteRemoteProjectFromCloud,
  refreshSyncCounters,
  scheduleCoalescedAutoSync,
} from './services/firebaseSyncService';
import {
  fetchSharedUniverseForViewer,
  ViewerFetchResult,
} from './services/sharePublicationService';

export function App() {
  // Core Database State (initialized with defaults so UI renders instantly without blocking)
  const [projects, setProjects] = useState<Project[]>([INITIAL_PROJECT]);
  const [project, setProject] = useState<Project>(INITIAL_PROJECT);
  const [projectModalMode, setProjectModalMode] = useState<'create' | 'edit' | null>(null);
  const [targetEditProject, setTargetEditProject] = useState<Project | undefined>(undefined);
  const [entities, setEntities] = useState<Entity[]>([]);
  const [relations, setRelations] = useState<Relation[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [arcs, setArcs] = useState<CharacterArc[]>([]);
  const [motivations, setMotivations] = useState<CharacterMotivation[]>([]);
  const [conflicts, setConflicts] = useState<StoryConflict[]>([]);
  const [scenes, setScenes] = useState<StoryScene[]>([]);
  const [beats, setBeats] = useState<StoryBeat[]>([]);
  const [spine, setSpine] = useState<StorySpine | undefined>(undefined);
  const [clues, setClues] = useState<ForeshadowingClue[]>([]);

  // Dynamic Categories and Tags
  const [categories, setCategories] = useState<CategoryDefinition[]>(DEFAULT_CATEGORIES);
  const [tags, setTags] = useState<TagDef[]>([]);
  const [folders, setFolders] = useState<EntityFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState<boolean>(false);
  const [tagManagerOpen, setTagManagerOpen] = useState<boolean>(false);

  // Workspace & Project Navigation
  const [isInsideProject, setIsInsideProject] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        return sessionStorage.getItem('story_codex_entered') === 'true';
      }
    } catch (_) {}
    return false;
  });
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceType>('codex');
  const [projectEntityCounts, setProjectEntityCounts] = useState<Record<string, number>>({});

  // Navigation & View State (with hierarchical history stack)
  const [currentView, setCurrentView] = useState<string>('dashboard');
  const [selectedCategory, setSelectedCategory] = useState<string>('todas');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [editingEntity, setEditingEntity] = useState<Entity | null>(null);
  const [storyTab, setStoryTab] = useState<StoryToolTab>('arcs');
  const [navigationHistory, setNavigationHistory] = useState<NavigationHistoryItem[]>([]);

  const [isAuthorMode, setIsAuthorMode] = useState<boolean>(true);
  const [theme, setTheme] = useState<string>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = localStorage.getItem('story_codex_theme');
        if (saved) return normalizeThemeId(saved);
      }
    } catch (_) {}
    return 'preto';
  });
  const [viewerTheme, setViewerTheme] = useState<string>(() => loadViewerTheme('preto'));
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [appSettingsOpen, setAppSettingsOpen] = useState<boolean>(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [writeErrorBanner, setWriteErrorBanner] = useState<string | null>(null);
  const [appPrefs, setAppPrefs] = useState<AppPreferences>(() => loadAppPreferences());
  const [authState, setAuthState] = useState<GoogleAuthStateSnapshot>(() =>
    getGoogleAuthStateSnapshot()
  );
  const [storageHealth, setStorageHealth] = useState<StorageHealthSnapshot>({
    status: 'initializing',
    indexedDBAvailable: true,
    isPersistent: false,
    lastError: null,
    lastWriteAt: null,
    pendingQueueCount: 0,
  });

  // Read-only Share / Viewer Mode (?share=<id>) and Owner Preview Mode
  const shareIdParam = useMemo(() => {
    try {
      if (typeof window !== 'undefined' && window.location) {
        const params = new URLSearchParams(window.location.search);
        const raw = params.get('share');
        return raw ? raw.trim() : null;
      }
    } catch (_) {}
    return null;
  }, []);

  const [viewerLoadState, setViewerLoadState] = useState<{
    loading: boolean;
    result: ViewerFetchResult | null;
  }>(() => ({
    loading: Boolean(shareIdParam),
    result: null,
  }));
  const [previewSnapshot, setPreviewSnapshot] = useState<PublishedUniverseSnapshot | null>(null);

  const viewerSnapshot =
    viewerLoadState.result?.status === 'ok' ? viewerLoadState.result.snapshot || null : null;
  const activeSnapshot = viewerSnapshot || previewSnapshot;
  const isReadOnlyViewer = Boolean(activeSnapshot);
  const visibleModules = activeSnapshot?.publication.selection.modules;
  const effectiveTheme = isReadOnlyViewer ? viewerTheme : theme;
  const effectiveAuthorMode = isReadOnlyViewer ? false : isAuthorMode;

  const projectRef = useRef<Project>(project);
  useEffect(() => {
    projectRef.current = project;
    if (!shareIdParam && project?.id) {
      refreshSyncCounters(project.id).catch(() => {});
    }
  }, [project, shareIdParam]);

  // Atlas Cartography State & Codex Reference Index
  const [activeAtlasMap, setActiveAtlasMap] = useState<AtlasMap | null>(null);
  const [atlasTarget, setAtlasTarget] = useState<AtlasNavigationTarget | null>(null);
  const [atlasReloadToken, setAtlasReloadToken] = useState<number>(0);
  const [atlasIndexData, setAtlasIndexData] = useState<{
    maps: AtlasMap[];
    regions: AtlasRegion[];
    markers: AtlasMarker[];
    paths: AtlasVectorPath[];
  }>({ maps: [], regions: [], markers: [], paths: [] });

  const refreshAtlasIndex = useCallback(async (pid: string) => {
    try {
      const data = await codexDB.getAtlasProjectData(pid);
      setAtlasIndexData({
        maps: data.maps,
        regions: data.regions,
        markers: data.markers,
        paths: data.paths,
      });
    } catch (err) {
      console.warn('Falha ao indexar dados do Atlas:', err);
    }
  }, []);

  // Load all data with resilient project resolution
  const reloadAllData = useCallback(async (targetProjectId?: string) => {
    setIsLoading(true);

    // Guaranteed safety timeout: if any IndexedDB call or import takes longer than 2.5s, force entrance!
    const safetyTimer = setTimeout(() => {
      console.warn('Story Codex initialization safety timeout reached; displaying interface.');
      setIsLoading(false);
    }, 2500);

    try {
      // Check for preloaded project data embedded in the HTML file (for downloaded offline HTML)
      try {
        if (typeof document !== 'undefined') {
          const preloadedScript = document.getElementById('preloaded-codex-data');
          if (preloadedScript && preloadedScript.textContent) {
            const bundle = JSON.parse(preloadedScript.textContent);
            if (bundle && bundle.project && bundle.project.id) {
              const markerKey = `preloaded_imported_${bundle.project.id}_${bundle.exportedAt || '0'}`;
              if (!localStorage.getItem(markerKey)) {
                await codexDB.importFullProjectBundle(bundle);
                if (Array.isArray(bundle.customDictionary)) {
                  importCustomDictionarySnapshot(bundle.customDictionary, 'merge');
                }
                if (bundle.nomen !== undefined) {
                  const nomenPlan = prepareNomenRestorePlan(bundle.nomen, 'merge');
                  commitNomenRestorePlan(nomenPlan, 'merge');
                }
                try {
                  localStorage.setItem(markerKey, 'true');
                  localStorage.setItem('story_codex_active_project_id', bundle.project.id);
                } catch (_) {}
                targetProjectId = bundle.project.id;
              }
            }
          }
        }
      } catch (bundleErr) {
        console.warn('Aviso: Não foi possível ler dados pré-embutidos no HTML:', bundleErr);
      }

      const allProjects = await codexDB.getStoredProjects();
      let isLibraryEmptied = false;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          isLibraryEmptied = localStorage.getItem('story_codex_library_emptied') === '1';
        }
      } catch (_) {}
      setProjects(allProjects.length > 0 ? allProjects : isLibraryEmptied ? [] : [INITIAL_PROJECT]);

      // Calculate project entity counts for Home view
      try {
        const counts: Record<string, number> = {};
        for (const p of allProjects) {
          const pEnts = await codexDB.getEntities(p.id);
          counts[p.id] = pEnts.length;
        }
        setProjectEntityCounts(counts);
      } catch (_) {}

      let savedPid: string | null = null;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          savedPid = localStorage.getItem('story_codex_active_project_id');
        }
      } catch (_) {}

      const activePid = targetProjectId || savedPid || allProjects[0]?.id || 'proj_default';
      const currentProj =
        allProjects.find((p) => p.id === activePid) ||
        (await codexDB.getProject(activePid)) ||
        allProjects[0] ||
        INITIAL_PROJECT;

      setProject(currentProj);
      const pid = currentProj?.id || 'proj_default';

      const [
        ents,
        rels,
        times,
        savedArcs,
        savedMots,
        savedConfs,
        savedScenes,
        savedBeats,
        savedClues,
        savedSpine,
        savedCats,
        savedTags,
        savedFolders
      ] = await Promise.all([
        codexDB.getAllEntities(pid),
        codexDB.getAllRelations(pid),
        codexDB.getAllTimelineEvents(pid),
        codexDB.getAllCharacterArcs(pid),
        codexDB.getAllCharacterMotivations(pid),
        codexDB.getAllStoryConflicts(pid),
        codexDB.getAllStoryScenes(pid),
        codexDB.getAllStoryBeats(pid),
        codexDB.getAllForeshadowingClues(pid),
        codexDB.getStorySpine(pid),
        codexDB.getCategories(pid),
        codexDB.getTags(pid),
        codexDB.getFolders(pid)
      ]);

      setEntities(ents || []);
      setRelations(rels || []);
      setTimeline(times || []);
      setArcs(savedArcs || []);
      setMotivations(savedMots || []);
      setConflicts(savedConfs || []);
      setScenes(savedScenes || []);
      setBeats(savedBeats || []);
      setClues(savedClues || []);
      setSpine(savedSpine);
      setFolders(savedFolders || []);
      if (savedCats && savedCats.length > 0) {
        setCategories(savedCats);
      } else {
        setCategories(DEFAULT_CATEGORIES);
      }
      setTags(savedTags || []);
      await refreshAtlasIndex(pid);
      setAtlasReloadToken((prev) => prev + 1);
    } catch (err) {
      console.error('Failed to load Codex database', err);
    } finally {
      clearTimeout(safetyTimer);
      setIsLoading(false);
    }
  }, [refreshAtlasIndex]);

  useEffect(() => {
    reloadAllData();
  }, [reloadAllData]);

  // Global app preferences, storage health monitoring, Google Auth & Drive sync lifecycle
  useEffect(() => {
    let active = true;
    applyAppPreferencesToDocument(loadAppPreferences());
    const unsubPrefs = subscribeAppPreferences((next) => {
      if (!active) return;
      setAppPrefs(next);
      applyAppPreferencesToDocument(next);
    });

    const unsubAuth = subscribeGoogleAuth((next) => {
      if (active) setAuthState(next);
    });
    const stopAuthInit = initGoogleAuth();

    const unsubHealth = codexDB.subscribeStorageHealth((next) => {
      if (active) setStorageHealth(next);
    });
    codexDB
      .getStorageHealth()
      .then((snap) => {
        if (active) setStorageHealth(snap);
      })
      .catch(() => {});

    let unbindSync = () => {};
    if (!shareIdParam) {
      unbindSync = bindSyncLifecycle(
        () => projectRef.current?.id || null,
        async (info) => {
          if (!active) return;
          if (info.themeUpdated) {
            setTheme(normalizeThemeId(info.themeUpdated));
          }
          if (info.projectIds.length > 0 || info.templatesUpdated) {
            await reloadAllData(projectRef.current?.id);
          }
        }
      );
    }

    return () => {
      active = false;
      unsubPrefs();
      unsubAuth();
      stopAuthInit();
      unsubHealth();
      unbindSync();
    };
  }, [shareIdParam]);

  // Auto-open last project when user enabled "reopenLastProject"
  useEffect(() => {
    if (shareIdParam || isReadOnlyViewer || isInsideProject) return;
    if (!appPrefs.reopenLastProject) return;
    try {
      if (sessionStorage.getItem('story_codex_home_explicit') === 'true') return;
      sessionStorage.setItem('story_codex_entered', 'true');
      setIsInsideProject(true);
    } catch (_) {}
  }, [appPrefs.reopenLastProject, shareIdParam, isReadOnlyViewer, isInsideProject]);

  // Enforce DB read-only lock whenever Viewer / Preview mode is active
  useEffect(() => {
    codexDB.setReadOnlyMode(isReadOnlyViewer);
    return () => {
      codexDB.setReadOnlyMode(false);
    };
  }, [isReadOnlyViewer]);

  // Load shared universe snapshot when ?share=<shareId> is present
  const loadViewerSnapshot = useCallback(async () => {
    if (!shareIdParam) return;
    setViewerLoadState((prev) => ({ ...prev, loading: true }));
    const res = await fetchSharedUniverseForViewer(shareIdParam);
    setViewerLoadState({ loading: false, result: res });
  }, [shareIdParam]);

  useEffect(() => {
    if (shareIdParam) {
      loadViewerSnapshot();
    }
  }, [shareIdParam, loadViewerSnapshot]);

  // Guard visible modules & views when entering Read-Only Viewer / Preview
  useEffect(() => {
    if (!activeSnapshot || !visibleModules) return;
    setIsInsideProject(true);
    setNavigationHistory([]);
    setSelectedEntityId(null);
    setEditingEntity(null);

    if (visibleModules.overview) {
      setActiveWorkspace('codex');
      setCurrentView('dashboard');
    } else if (visibleModules.entities) {
      setActiveWorkspace('codex');
      setCurrentView('category');
    } else if (visibleModules.atlas) {
      setActiveWorkspace('atlas');
      setCurrentView('atlas');
    } else if (visibleModules.library) {
      setActiveWorkspace('codex');
      setStoryTab('library');
      setCurrentView('story-tools');
    } else if (visibleModules.timeline) {
      setActiveWorkspace('codex');
      setCurrentView('timeline');
    } else if (visibleModules.relations) {
      setActiveWorkspace('codex');
      setCurrentView('relations');
    } else if (visibleModules.familyTree) {
      setActiveWorkspace('codex');
      setCurrentView('family-tree');
    } else if (visibleModules.storyTools) {
      setActiveWorkspace('codex');
      setStoryTab('arcs');
      setCurrentView('story-tools');
    }
  }, [activeSnapshot, visibleModules]);

  // Apply visual theme to document root and persist automatically
  useEffect(() => {
    const canonicalTheme = normalizeThemeId(theme);
    const themeDef = getThemeDefinition(canonicalTheme);
    document.documentElement.classList.remove(...ALL_THEME_CLASSES);
    document.documentElement.classList.add(`theme-${canonicalTheme}`);
    document.documentElement.setAttribute('data-theme-mode', themeDef.isLight ? 'light' : 'dark');
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('story_codex_theme', canonicalTheme);
      }
    } catch (_) {}
  }, [theme]);

  // Apply independent Viewer theme without overwriting author theme
  useEffect(() => {
    if (!isReadOnlyViewer) return;
    const canonicalViewer = normalizeThemeId(viewerTheme);
    const themeDef = getThemeDefinition(canonicalViewer);
    document.documentElement.classList.remove(...ALL_THEME_CLASSES);
    document.documentElement.classList.add(`theme-${canonicalViewer}`);
    document.documentElement.setAttribute('data-theme-mode', themeDef.isLight ? 'light' : 'dark');
  }, [isReadOnlyViewer, viewerTheme]);

  const handleEffectiveThemeChange = useCallback(
    (nextTheme: string) => {
      if (isReadOnlyViewer) {
        setViewerTheme(saveViewerTheme(nextTheme));
      } else {
        const canonical = normalizeThemeId(nextTheme);
        setTheme(canonical);
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            localStorage.setItem('story_codex_theme', canonical);
            localStorage.setItem('story_codex_theme_updated_at_v1', new Date().toISOString());
          }
        } catch (_) {}
        scheduleCoalescedAutoSync(projectRef.current?.id || 'proj_default');
      }
    },
    [isReadOnlyViewer]
  );

  // Display projections: switch seamlessly between local DB state and sanitized Viewer snapshot
  const displayProject = activeSnapshot ? activeSnapshot.project : project;
  const displayEntities = activeSnapshot ? activeSnapshot.entities : entities;
  const displayRelations = activeSnapshot ? activeSnapshot.relations : relations;
  const displayTimeline = activeSnapshot ? activeSnapshot.timeline : timeline;
  const displayArcs = activeSnapshot ? activeSnapshot.arcs : arcs;
  const displayMotivations = activeSnapshot ? activeSnapshot.motivations : motivations;
  const displayConflicts = activeSnapshot ? activeSnapshot.conflicts : conflicts;
  const displayScenes = activeSnapshot ? activeSnapshot.scenes : scenes;
  const displayBeats = activeSnapshot ? activeSnapshot.beats : beats;
  const displaySpine = activeSnapshot ? activeSnapshot.spine : spine;
  const displayClues = activeSnapshot ? activeSnapshot.clues : clues;
  const displayCategories = activeSnapshot ? activeSnapshot.categories : categories;
  const displayTags = activeSnapshot ? activeSnapshot.tags : tags;
  const displayFolders = activeSnapshot ? activeSnapshot.folders : folders;
  const displayWorks: LiteraryWork[] | undefined = activeSnapshot ? activeSnapshot.works : undefined;
  const displayWorkParts: WorkPart[] | undefined = activeSnapshot
    ? activeSnapshot.workParts
    : undefined;
  const displayChapters: Chapter[] | undefined = activeSnapshot
    ? activeSnapshot.chapters
    : undefined;
  const displayAtlasData: AtlasProjectBundleData | undefined = activeSnapshot
    ? activeSnapshot.atlas || {
        maps: [],
        layers: [],
        regions: [],
        markers: [],
        paths: [],
        mapRelations: [],
        assets: [],
      }
    : undefined;

  // Apply project-specific typography to document element and CSS variable
  useEffect(() => {
    if (isInsideProject && displayProject?.fontSetting) {
      const familyCss = resolveFontFamily(displayProject.fontSetting);
      document.documentElement.style.setProperty('--codex-project-font', familyCss);
      document.documentElement.setAttribute('data-project-font', displayProject.fontSetting);
    } else {
      document.documentElement.style.setProperty(
        '--codex-project-font',
        "'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      );
      document.documentElement.removeAttribute('data-project-font');
    }
  }, [isInsideProject, displayProject?.fontSetting]);

  // Continuity Audit report
  const auditReport: AuditReport = useMemo(() => {
    if (isReadOnlyViewer) {
      return { issues: [], errorsCount: 0, warningsCount: 0, infoCount: 0, score: 100 };
    }
    return runContinuityAudit(displayEntities, displayRelations, displayTimeline);
  }, [isReadOnlyViewer, displayEntities, displayRelations, displayTimeline]);

  // Counts by category
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    displayEntities.forEach((e) => {
      counts[e.type] = (counts[e.type] || 0) + 1;
    });
    return counts;
  }, [displayEntities]);

  // Category label helper
  const getCategoryLabel = useCallback((cat: string) => {
    if (cat === 'todas') return 'Todas as Fichas';
    const found = displayCategories.find((c) => c.id === cat);
    if (found) return found.name || found.singularName || found.id;
    switch (cat) {
      case 'personagem': return 'Personagens';
      case 'lugar': return 'Lugares & Cidades';
      case 'pais': return 'Países & Nações';
      case 'regiao': return 'Regiões & Territórios';
      case 'especie': return 'Espécies & Etnias';
      case 'religiao': return 'Religiões & Crenças';
      case 'organizacao': return 'Organizações & Facções';
      case 'objeto': return 'Artefatos & Objetos';
      case 'evento': return 'Eventos Históricos';
      case 'magia': return 'Sistemas de Magia';
      case 'conceito': return 'Conceitos & Leis';
      default: return cat.charAt(0).toUpperCase() + cat.slice(1);
    }
  }, [displayCategories]);

  // Project Switch & Management Handlers
  const handleSelectProject = useCallback(async (newProjectId: string) => {
    if (isReadOnlyViewer) return;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('story_codex_active_project_id', newProjectId);
      }
    } catch (_) {}
    setNavigationHistory([]);
    setSelectedEntityId(null);
    setActiveAtlasMap(null);
    setAtlasTarget(null);
    setCurrentView('dashboard');
    setActiveWorkspace('codex');
    await reloadAllData(newProjectId);
  }, [isReadOnlyViewer, reloadAllData]);

  const handleOpenProject = useCallback(async (projectId: string) => {
    if (isReadOnlyViewer) return;
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('story_codex_active_project_id', projectId);
        sessionStorage.setItem('story_codex_entered', 'true');
        sessionStorage.removeItem('story_codex_home_explicit');
      }
    } catch (_) {}
    setNavigationHistory([]);
    setSelectedEntityId(null);
    setActiveAtlasMap(null);
    setAtlasTarget(null);
    setCurrentView('dashboard');
    setActiveWorkspace('codex');
    await reloadAllData(projectId);
    setIsInsideProject(true);
  }, [isReadOnlyViewer, reloadAllData]);

  const handleReturnToHome = useCallback(() => {
    if (isReadOnlyViewer) return;
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('story_codex_entered');
        sessionStorage.setItem('story_codex_home_explicit', 'true');
      }
    } catch (_) {}
    setIsInsideProject(false);
  }, [isReadOnlyViewer]);

  const handleDuplicateProject = useCallback(async (projectId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const duplicated = await codexDB.duplicateProject(projectId);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.removeItem('story_codex_library_emptied');
        }
      } catch (_) {}
      await reloadAllData(duplicated.id);
      notifySaved();
    } catch (err: any) {
      console.error('Failed to duplicate project:', err);
      setWriteErrorBanner(err?.message || 'Erro ao duplicar projeto.');
      setSaveStatus('idle');
    }
  }, [isReadOnlyViewer, reloadAllData]);

  const handleSaveProject = useCallback(async (updatedOrNewProject: Project) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const isNewProject = !projects.some((p) => p.id === updatedOrNewProject.id);
      await codexDB.saveProject(updatedOrNewProject);

      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.removeItem('story_codex_library_emptied');
          localStorage.setItem('story_codex_active_project_id', updatedOrNewProject.id);
        }
      } catch (_) {}

      const updatedProjects = await codexDB.getStoredProjects();
      setProjects(updatedProjects.length > 0 ? updatedProjects : [updatedOrNewProject]);
      setProject(updatedOrNewProject);
      setNavigationHistory([]);
      setSelectedEntityId(null);
      if (isNewProject) {
        setActiveAtlasMap(null);
        setAtlasTarget(null);
        setSelectedFolderId(null);
        setSelectedCategory('todas');
        setCurrentView('dashboard');
        setActiveWorkspace('codex');
      }
      notifySaved();
      await reloadAllData(updatedOrNewProject.id);
    } catch (err) {
      console.error('Failed to save project:', err);
    } finally {
      setProjectModalMode(null);
      setTargetEditProject(undefined);
    }
  }, [projects, reloadAllData]);

  const handleDeleteProject = useCallback(async (projectId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      await codexDB.deleteProject(projectId);
      const currentAuth = getGoogleAuthStateSnapshot();
      const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (currentAuth.user && isOnlineNow) {
        try {
          await deleteRemoteProjectFromCloud(projectId, { userConfirmed: true });
        } catch (cloudErr) {
          // Keeps projects:<id> delete queued locally for automatic retry on next sync
          console.warn('Exclusão remota pendente para próxima sincronização:', cloudErr);
        }
      }
      const remaining = await codexDB.getStoredProjects();
      setProjects(remaining);
      setNavigationHistory([]);
      setSelectedEntityId(null);
      setActiveAtlasMap(null);
      setAtlasTarget(null);
      setCurrentView('dashboard');

      if (remaining.length === 0) {
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            localStorage.setItem('story_codex_library_emptied', '1');
            localStorage.removeItem('story_codex_active_project_id');
          }
        } catch (_) {}
        setProject(INITIAL_PROJECT);
        setEntities([]);
        setRelations([]);
        setTimeline([]);
        setArcs([]);
        setMotivations([]);
        setConflicts([]);
        setScenes([]);
        setBeats([]);
        setClues([]);
        setSpine(undefined);
        setFolders([]);
        setTags([]);
        setProjectEntityCounts({});
        setAtlasIndexData({ maps: [], regions: [], markers: [], paths: [] });
        setAtlasReloadToken((prev) => prev + 1);
        setIsInsideProject(false);
        notifySaved();
        return;
      }

      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.removeItem('story_codex_library_emptied');
        }
      } catch (_) {}
      const nextProject = remaining[0];
      setProject(nextProject);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.setItem('story_codex_active_project_id', nextProject.id);
        }
      } catch (_) {}
      notifySaved();
      await reloadAllData(nextProject.id);
    } catch (err: any) {
      console.error('Failed to delete project:', err);
      setWriteErrorBanner(err?.message || 'Erro ao excluir projeto.');
      setSaveStatus('idle');
    } finally {
      setProjectModalMode(null);
      setTargetEditProject(undefined);
    }
  }, [isReadOnlyViewer, reloadAllData]);

  useEffect(() => {
    if (!mobileSidebarOpen) return;
    const handleResize = () => {
      if (window.innerWidth >= 1024) setMobileSidebarOpen(false);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [mobileSidebarOpen]);

  // Workspaces Switching Handler
  const handleSelectWorkspace = useCallback((workspace: WorkspaceType) => {
    if (isReadOnlyViewer && workspace === 'nomen') return;
    if (isReadOnlyViewer && workspace === 'atlas' && visibleModules && !visibleModules.atlas) return;
    setActiveWorkspace(workspace);
    setMobileSidebarOpen(false);
    if (workspace === 'codex') {
      if (currentView === 'nomen-lab' || currentView === 'nomenLab' || currentView === 'atlas') {
        if (isReadOnlyViewer && visibleModules && !visibleModules.overview) {
          if (visibleModules.entities) setCurrentView('category');
          else if (visibleModules.timeline) setCurrentView('timeline');
          else if (visibleModules.relations) setCurrentView('relations');
          else if (visibleModules.familyTree) setCurrentView('family-tree');
          else if (visibleModules.library) {
            setStoryTab('library');
            setCurrentView('story-tools');
          } else if (visibleModules.storyTools) {
            setStoryTab('arcs');
            setCurrentView('story-tools');
          } else {
            setCurrentView('dashboard');
          }
        } else {
          setCurrentView('dashboard');
        }
      }
    } else if (workspace === 'nomen') {
      setCurrentView('nomen-lab');
    } else if (workspace === 'atlas') {
      setCurrentView('atlas');
    }
  }, [currentView, isReadOnlyViewer, visibleModules]);

  // Navigation handlers (Hierarchical History Stack)
  const handleSelectView = (view: string, category?: string) => {
    if (isReadOnlyViewer && visibleModules) {
      if (view === 'continuity' || view === 'nomen-lab' || view === 'nomenLab') return;
      if (view === 'dashboard' && !visibleModules.overview) return;
      if (view === 'category' && !visibleModules.entities) return;
      if (view === 'atlas' && !visibleModules.atlas) return;
      if (view === 'timeline' && !visibleModules.timeline) return;
      if (view === 'relations' && !visibleModules.relations) return;
      if ((view === 'familyTree' || view === 'family-tree') && !visibleModules.familyTree) return;
      if (view === 'library' && !visibleModules.library) return;
      const otherStoryTools = (ALL_STORY_TOOL_TABS as readonly string[]).filter((t) => t !== 'library');
      if (otherStoryTools.includes(view) && !visibleModules.storyTools) return;
    }

    // Navigating via sidebar / top reset the path hierarchy
    setMobileSidebarOpen(false);
    setNavigationHistory([]);
    setSelectedEntityId(null);

    if (view === 'category' && category) {
      setSelectedCategory(category);
    }

    // Normalize family tree
    if (view === 'familyTree' || view === 'family-tree') {
      setActiveWorkspace('codex');
      setCurrentView('family-tree');
      return;
    }

    // Normalize NOMEN lab
    if (view === 'nomen-lab' || view === 'nomenLab') {
      setActiveWorkspace('nomen');
      setCurrentView('nomen-lab');
      return;
    }

    // Normalize Atlas
    if (view === 'atlas') {
      setActiveWorkspace('atlas');
      setCurrentView('atlas');
      return;
    }

    // Normalize story tools (whether called by tool name or view name)
    const storyTools: readonly string[] = ALL_STORY_TOOL_TABS;
    if (storyTools.includes(view)) {
      setActiveWorkspace('codex');
      setStoryTab(view as StoryToolTab);
      setCurrentView('story-tools');
      return;
    }

    if (view === 'story-tools' || view === 'storyTools') {
      setActiveWorkspace('codex');
      if (category && storyTools.includes(category)) {
        setStoryTab(category as StoryToolTab);
      }
      setCurrentView('story-tools');
      return;
    }

    setActiveWorkspace('codex');
    setCurrentView(view);
  };

  const handleSelectStoryTool = (tool: string) => {
    if (isReadOnlyViewer && visibleModules) {
      if (tool === 'library' && !visibleModules.library) return;
      if (tool !== 'library' && !visibleModules.storyTools) return;
    }
    setMobileSidebarOpen(false);
    setActiveWorkspace('codex');
    setNavigationHistory([]);
    setSelectedEntityId(null);
    const valid: readonly string[] = ALL_STORY_TOOL_TABS;
    if (valid.includes(tool)) {
      setStoryTab(tool as StoryToolTab);
    } else {
      setStoryTab(visibleModules && !visibleModules.storyTools && visibleModules.library ? 'library' : 'arcs');
    }
    setCurrentView('story-tools');
  };

  const handleOpenEntity = (id: string) => {
    if (isReadOnlyViewer && visibleModules && !visibleModules.entities) return;
    setMobileSidebarOpen(false);
    const targetEntity = displayEntities.find((e) => e.id === id);
    const targetLabel = targetEntity?.name || 'Ficha';
    const targetCategory = targetEntity?.type || 'item';

    setNavigationHistory((prev) => {
      // If history is empty, record origin view as first breadcrumb
      if (prev.length === 0) {
        const originLabel =
          currentView === 'category'
            ? `Enciclopédia (${getCategoryLabel(selectedCategory)})`
            : currentView === 'dashboard'
            ? 'Painel do Universo'
            : currentView === 'timeline'
            ? 'Cronologia'
            : currentView === 'relations'
            ? 'Mapa de Relações'
            : currentView === 'family-tree'
            ? 'Árvore Genealógica'
            : currentView === 'story-tools'
            ? 'Estrutura Narrativa'
            : currentView === 'atlas'
            ? 'Atlas Cartográfico'
            : 'Enciclopédia';

        const originCrumb: NavigationHistoryItem = {
          id: `origin_${Date.now()}`,
          view: currentView,
          category: selectedCategory,
          entityId: selectedEntityId || undefined,
          label: originLabel
        };

        const targetCrumb: NavigationHistoryItem = {
          id: `ent_${id}_${Date.now()}`,
          view: 'entity-detail',
          entityId: id,
          categoryType: targetCategory,
          label: targetLabel
        };

        return [originCrumb, targetCrumb];
      }

      // Check if entity is already in path (user navigated backwards or clicked existing link)
      const existingIdx = prev.findIndex((item) => item.entityId === id);
      if (existingIdx !== -1) {
        return prev.slice(0, existingIdx + 1);
      }

      // Append new entity to hierarchical path
      const nextCrumb: NavigationHistoryItem = {
        id: `ent_${id}_${Date.now()}`,
        view: 'entity-detail',
        entityId: id,
        categoryType: targetCategory,
        label: targetLabel
      };
      return [...prev, nextCrumb];
    });

    setSelectedEntityId(id);
    setCurrentView('entity-detail');
  };

  const handleGoBack = () => {
    if (navigationHistory.length <= 1) {
      // Back to root encyclopedia and reset path
      setNavigationHistory([]);
      const currentSelected = displayEntities.find((e) => e.id === selectedEntityId);
      if (currentSelected?.type) {
        setSelectedCategory(currentSelected.type);
      }
      setSelectedEntityId(null);
      setCurrentView('category');
      return;
    }

    const newHistory = navigationHistory.slice(0, -1);
    const prevTarget = newHistory[newHistory.length - 1];

    // If reaching the initial origin (e.g. category list, dashboard) or path is fully rewound
    if (prevTarget.view !== 'entity-detail' || newHistory.length === 1) {
      setNavigationHistory([]);
      if (prevTarget.view === 'category') {
        setSelectedCategory(prevTarget.category || 'todas');
        setSelectedEntityId(null);
        setActiveWorkspace('codex');
        setCurrentView('category');
      } else if (prevTarget.view === 'atlas') {
        setSelectedEntityId(null);
        setActiveWorkspace('atlas');
        setCurrentView('atlas');
      } else {
        setSelectedEntityId(null);
        setActiveWorkspace('codex');
        setCurrentView(prevTarget.view);
      }
      return;
    }

    setNavigationHistory(newHistory);
    if (prevTarget.entityId) {
      setSelectedEntityId(prevTarget.entityId);
    }
    setCurrentView(prevTarget.view || 'entity-detail');
  };

  const handleNavigateToHistoryIndex = (index: number) => {
    if (index < 0 || index >= navigationHistory.length) return;
    const target = navigationHistory[index];

    // If clicking the root crumb (first element that is not an entity)
    if (index === 0 && target.view !== 'entity-detail') {
      setNavigationHistory([]);
      if (target.view === 'category') {
        setSelectedCategory(target.category || 'todas');
        setSelectedEntityId(null);
        setActiveWorkspace('codex');
        setCurrentView('category');
      } else if (target.view === 'atlas') {
        setSelectedEntityId(null);
        setActiveWorkspace('atlas');
        setCurrentView('atlas');
      } else {
        setSelectedEntityId(null);
        setActiveWorkspace('codex');
        setCurrentView(target.view);
      }
      return;
    }

    const truncated = navigationHistory.slice(0, index + 1);
    if (truncated.length === 1 && target.view !== 'entity-detail') {
      setNavigationHistory([]);
    } else {
      setNavigationHistory(truncated);
    }

    if (target.entityId) {
      setActiveWorkspace('codex');
      setSelectedEntityId(target.entityId);
      setCurrentView('entity-detail');
    } else if (target.view === 'category') {
      setSelectedCategory(target.category || 'todas');
      setSelectedEntityId(null);
      setActiveWorkspace('codex');
      setCurrentView('category');
    } else if (target.view === 'atlas') {
      setSelectedEntityId(null);
      setActiveWorkspace('atlas');
      setCurrentView('atlas');
    } else {
      setSelectedEntityId(null);
      setActiveWorkspace('codex');
      setCurrentView(target.view);
    }
  };

  const handleResetPathToEncyclopedia = () => {
    setNavigationHistory([]);
    const currentSelected = displayEntities.find((e) => e.id === selectedEntityId);
    if (currentSelected?.type) {
      setSelectedCategory(currentSelected.type);
    }
    setSelectedEntityId(null);
    setCurrentView('category');
  };

  const handleStartCreateEntity = (category: string, folderId?: string) => {
    if (isReadOnlyViewer) return;
    setMobileSidebarOpen(false);
    const newEnt = createDefaultEntityForCategory(category, project.id);
    if (folderId) {
      newEnt.folderId = folderId;
    }
    setEditingEntity(newEnt);
    setCurrentView('entity-edit');
  };

  // Handler to register generated or cataloged names from NOMEN directly into Story Codex
  const handleRegisterNomenToCodex = useCallback(async (
    item: GeneratedName | CatalogItem,
    categoryHint?: string
  ) => {
    if (isReadOnlyViewer) return;
    // 1. Map NOMEN categories to Story Codex categories
    const categoryMapping: Record<string, string> = {
      personagens: 'personagem',
      sobrenomes: 'personagem',
      lugares: 'lugar',
      nacoes: 'faccao',
      astronomia: 'lugar',
      especies: 'criatura',
      criaturas: 'criatura',
      organizacoes: 'faccao',
      religioes: 'cultura',
      livre: 'conceito'
    };

    let targetCatId = categoryHint || categoryMapping[item.category] || 'personagem';

    // Verify if category exists in current project categories, otherwise fallback to existing
    const categoryExists = categories.some((c) => c.id === targetCatId);
    if (!categoryExists) {
      if (categories.some((c) => c.id === 'personagem')) {
        targetCatId = 'personagem';
      } else if (categories.length > 0) {
        targetCatId = categories[0].id;
      }
    }

    // 2. Create new Entity
    const newEnt = createDefaultEntityForCategory(targetCatId, project.id);
    newEnt.name = item.name;
    newEnt.subtitle = item.meaning || item.subCategory || 'Gerado no NOMEN Lab';
    newEnt.status = 'provisorio';
    newEnt.tags = Array.from(new Set([
      item.linguisticOrigin,
      'NOMEN',
      item.category,
      item.subCategory
    ].filter(Boolean) as string[]));

    // 3. Populate description & phonetic identity section
    const generalSec = newEnt.sections.find((s) => s.id.includes('geral') || s.order === 1) || newEnt.sections[0];
    if (generalSec && generalSec.fields.length > 0) {
      const descField = generalSec.fields.find((f) => f.id.includes('desc') || f.label.toLowerCase().includes('descri')) || generalSec.fields[0];
      if (descField) {
        const itemDesc = (item as any).description || '';
        const itemMeaning = item.meaning ? `Significado / Etimologia: "${item.meaning}"` : '';
        const combinedDesc = [itemMeaning, itemDesc].filter(Boolean).join('\n\n');
        descField.value = combinedDesc || `Entidade criada a partir do laboratório fonético NOMEN (${item.linguisticOrigin}).`;
      }
    }

    // Add dedicated Linguistic & Phonetic section
    const phoneticSection = {
      id: `sec_linguistica_${Date.now()}`,
      title: 'Identidade Linguística (NOMEN)',
      order: (newEnt.sections.length || 1) + 1,
      fields: [
        {
          id: `f_ipa_${Date.now()}`,
          label: 'Pronúncia / Transcrição IPA',
          type: 'text' as const,
          value: item.pronunciation || '—',
          order: 1,
          visible: true
        },
        {
          id: `f_origem_${Date.now()}`,
          label: 'Origem Linguística',
          type: 'text' as const,
          value: item.linguisticOrigin || 'Livre',
          order: 2,
          visible: true
        },
        {
          id: `f_significado_${Date.now()}`,
          label: 'Etimologia & Significado Ficcional',
          type: 'textarea' as const,
          value: item.meaning || '—',
          order: 3,
          visible: true
        },
        {
          id: `f_notas_ling_${Date.now()}`,
          label: 'Notas Fonéticas & Regras Aplicadas',
          type: 'textarea' as const,
          value: item.notes || '—',
          order: 4,
          visible: true
        }
      ]
    };

    if ((item as any).metadata?.trueName) {
      phoneticSection.fields.push({
        id: `f_truename_${Date.now()}`,
        label: 'Nome Verdadeiro (Arcano)',
        type: 'text' as const,
        value: (item as any).metadata.trueName,
        order: 5,
        visible: true
      });
    }

    newEnt.sections.push(phoneticSection);

    try {
      await codexDB.saveEntity(newEnt);
      setEntities((prev) => [newEnt, ...prev]);
      notifySaved();
    } catch (err) {
      console.error('Falha ao cadastrar entidade gerada no Codex:', err);
    }
  }, [isReadOnlyViewer, project.id, categories]);

  const handleStartEditEntity = (entity: Entity) => {
    if (isReadOnlyViewer) return;
    setEditingEntity(entity);
    setCurrentView('entity-edit');
  };

  const notifySaved = () => {
    setWriteErrorBanner(null);
    setSaveStatus('saved');
    setTimeout(() => setSaveStatus('idle'), 2500);
  };

  // Dynamic Folder Handlers
  const handleCreateFolder = async (folderData: {
    name: string;
    categoryId: string;
    description?: string;
    color?: string;
  }) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const pid = project?.id || 'proj_default';
      const newFolder: EntityFolder = {
        id: `fld_${Date.now()}`,
        projectId: pid,
        categoryId: folderData.categoryId,
        name: folderData.name,
        description: folderData.description,
        color: folderData.color || '#f59e0b',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      await codexDB.saveFolder(newFolder);
      setFolders((prev) => [...prev, newFolder]);
      notifySaved();
    } catch (err) {
      console.error('Failed to create folder:', err);
    }
  };

  const handleUpdateFolder = async (updatedFolder: EntityFolder) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      await codexDB.saveFolder(updatedFolder);
      setFolders((prev) => prev.map((f) => (f.id === updatedFolder.id ? updatedFolder : f)));
      notifySaved();
    } catch (err) {
      console.error('Failed to update folder:', err);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const pid = project?.id || 'proj_default';
      await codexDB.deleteFolder(folderId, pid);
      setFolders((prev) => prev.filter((f) => f.id !== folderId));
      setEntities((prev) =>
        prev.map((e) => (e.folderId === folderId ? { ...e, folderId: undefined } : e))
      );
      if (selectedFolderId === folderId) {
        setSelectedFolderId(null);
      }
      notifySaved();
    } catch (err) {
      console.error('Failed to delete folder:', err);
    }
  };

  const handleMoveEntityToFolder = async (entityId: string, folderId: string | undefined) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      await codexDB.moveEntityToFolder(entityId, folderId);
      setEntities((prev) =>
        prev.map((e) => (e.id === entityId ? { ...e, folderId: folderId || undefined } : e))
      );
      notifySaved();
    } catch (err) {
      console.error('Failed to move entity to folder:', err);
    }
  };

  const handleMoveEntitiesToFolder = async (entityIds: string[], folderId: string | undefined) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      await codexDB.moveEntitiesToFolder(entityIds, folderId);
      const idSet = new Set(entityIds);
      setEntities((prev) =>
        prev.map((e) => (idSet.has(e.id) ? { ...e, folderId: folderId || undefined } : e))
      );
      notifySaved();
    } catch (err) {
      console.error('Failed to move entities to folder:', err);
    }
  };

  // Dynamic Category Handlers
  const handleSaveCategory = async (cat: CategoryDefinition) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const pid = project?.id || 'proj_default';
      const existingIdx = categories.findIndex((c) => c.id === cat.id);
      const targetOrder = existingIdx >= 0 ? existingIdx + 1 : (cat.order ?? categories.length + 1);

      const catToSave: CategoryDefinition = {
        ...cat,
        order: targetOrder,
        projectId: cat.projectId || pid
      };

      // Keep category at its exact position in the list
      let nextCategories: CategoryDefinition[];
      if (existingIdx >= 0) {
        nextCategories = [...categories];
        nextCategories[existingIdx] = catToSave;
      } else {
        nextCategories = [...categories, catToSave];
      }

      // Ensure contiguous 1-based order for all categories
      const normalizedList = nextCategories.map((c, i) => ({
        ...c,
        order: i + 1,
        projectId: c.projectId || pid
      }));

      setCategories(normalizedList);

      await codexDB.saveCategory(catToSave);
      await codexDB.saveCategoriesOrder(normalizedList, pid);
      notifySaved();
    } catch (err) {
      console.error('Failed to save category', err);
      throw err;
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const pid = project?.id || 'proj_default';
      setCategories((prev) => prev.filter((c) => c.id !== catId));
      await codexDB.deleteCategory(catId, pid);
      const updated = await codexDB.getCategories(pid);
      setCategories(updated);
      if (selectedCategory === catId) {
        setSelectedCategory('todas');
      }
      notifySaved();
    } catch (err) {
      console.error('Failed to delete category', err);
      throw err;
    }
  };

  const handleResetDefaultCategories = async () => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const pid = project?.id || 'proj_default';
      const defaults = await codexDB.resetCategories(pid);
      setCategories(defaults);
      notifySaved();
    } catch (err) {
      console.error('Failed to reset categories', err);
      throw err;
    }
  };

  const handleReorderCategories = async (reordered: CategoryDefinition[]) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const pid = project?.id || 'proj_default';
      const updatedList = reordered.map((c, idx) => ({
        ...c,
        order: idx + 1,
        projectId: c.projectId || pid
      }));
      setCategories(updatedList);
      await codexDB.saveCategoriesOrder(updatedList, pid);
      notifySaved();
    } catch (err) {
      console.error('Failed to reorder categories', err);
    }
  };

  // Dynamic Tag Handlers
  const handleSaveTag = async (tag: TagDef) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      const tagToSave = { ...tag, projectId: tag.projectId || project.id || 'proj_default' };
      await codexDB.saveTag(tagToSave);
      const updated = await codexDB.getTags(project.id);
      setTags(updated);
      notifySaved();
    } catch (err) {
      console.error('Failed to save tag', err);
    }
  };

  const handleDeleteTag = async (tagName: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    try {
      await codexDB.deleteTag(tagName);
      const updated = await codexDB.getTags(project.id);
      setTags(updated);
      notifySaved();
    } catch (err) {
      console.error('Failed to delete tag', err);
    }
  };

  // ROBUST ENTITY SAVING
  const handleSaveEntity = async (updatedEntity: Entity) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const entityToSave: Entity = {
      ...updatedEntity,
      name: updatedEntity.name?.trim() || 'Sem Título',
      projectId: updatedEntity.projectId || project.id || 'proj_default',
      updatedAt: new Date().toISOString()
    };

    // Optimistic local update so UI reflects change immediately
    setEntities((prev) => {
      const idx = prev.findIndex((e) => e.id === entityToSave.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = entityToSave;
        return next;
      }
      return [...prev, entityToSave];
    });

    try {
      await codexDB.saveEntity(entityToSave);
      notifySaved();
    } catch (err: any) {
      console.warn('Storage warning while saving entity:', err);
      setWriteErrorBanner(
        err?.message || 'Não foi possível confirmar a gravação persistente da ficha.'
      );
      setSaveStatus('idle');
    }

    setSelectedEntityId(entityToSave.id);
    setEditingEntity(null);
    setCurrentView('entity-detail');
  };

  const handleDuplicateEntity = async (id: string) => {
    if (isReadOnlyViewer) return;
    const original = entities.find((e) => e.id === id);
    if (!original) return;

    setSaveStatus('saving');
    const copy: Entity = {
      ...JSON.parse(JSON.stringify(original)),
      id: `ent_${Date.now()}`,
      projectId: original.projectId || project.id || 'proj_default',
      name: `${original.name} (Cópia)`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setEntities((prev) => [...prev, copy]);
    try {
      await codexDB.saveEntity(copy);
      notifySaved();
    } catch (err: any) {
      setWriteErrorBanner(err?.message || 'Falha ao persistir cópia da ficha.');
      setSaveStatus('idle');
    }
    setSelectedEntityId(copy.id);
    setCurrentView('entity-detail');
  };

  const handleDeleteEntity = async (id: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    setEntities((prev) => prev.filter((e) => e.id !== id));
    setRelations((prev) => prev.filter((r) => r.sourceEntityId !== id && r.targetEntityId !== id));
    await codexDB.deleteEntity(id);
    if (selectedEntityId === id) {
      setSelectedEntityId(null);
      setCurrentView('category');
    }
    notifySaved();
  };

  const handleToggleFavorite = async (id: string) => {
    if (isReadOnlyViewer) return;
    const entity = entities.find((e) => e.id === id);
    if (!entity) return;

    const updated: Entity = {
      ...entity,
      projectId: entity.projectId || project.id || 'proj_default',
      isFavorite: !entity.isFavorite,
      updatedAt: new Date().toISOString()
    };
    setEntities((prev) => prev.map((e) => (e.id === id ? updated : e)));
    await codexDB.saveEntity(updated);
  };

  // Relations CRUD
  const handleSaveRelation = async (rel: Relation) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const relToSave: Relation = {
      ...rel,
      projectId: rel.projectId || project.id || 'proj_default'
    };
    setRelations((prev) => {
      const idx = prev.findIndex((r) => r.id === relToSave.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = relToSave;
        return next;
      }
      return [...prev, relToSave];
    });
    await codexDB.saveRelation(relToSave);
    notifySaved();
  };

  const handleDeleteRelation = async (relId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    setRelations((prev) => prev.filter((r) => r.id !== relId));
    await codexDB.deleteRelation(relId);
    notifySaved();
  };

  // Timeline CRUD
  const handleSaveTimelineEvent = async (ev: TimelineEvent) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const evToSave: TimelineEvent = {
      ...ev,
      projectId: ev.projectId || project.id || 'proj_default'
    };
    setTimeline((prev) => {
      const idx = prev.findIndex((t) => t.id === evToSave.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = evToSave;
        return next.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      }
      return [...prev, evToSave].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    });
    await codexDB.saveTimelineEvent(evToSave);
    notifySaved();
  };

  const handleReorderTimelineEvents = async (reordered: TimelineEvent[]) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const updated = reordered.map((ev, idx) => ({ ...ev, order: idx }));
    setTimeline(updated);
    for (const ev of updated) {
      await codexDB.saveTimelineEvent(ev);
    }
    notifySaved();
  };

  const handleDeleteTimelineEvent = async (evId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    setTimeline((prev) => prev.filter((t) => t.id !== evId));
    await codexDB.deleteTimelineEvent(evId);
    notifySaved();
  };

  // Story Tools CRUD
  const handleSaveArc = async (arc: CharacterArc) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const arcToSave = { ...arc, projectId: arc.projectId || project.id || 'proj_default' };
    setArcs((prev) => {
      const idx = prev.findIndex((a) => a.id === arcToSave.id || (a.characterEntityId && a.characterEntityId === arcToSave.characterEntityId));
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = arcToSave;
        return next;
      }
      return [...prev, arcToSave];
    });
    await codexDB.saveCharacterArc(arcToSave);
    notifySaved();
  };

  const handleSaveMotivation = async (mot: CharacterMotivation) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const motToSave = { ...mot, projectId: mot.projectId || project.id || 'proj_default' };
    setMotivations((prev) => {
      const idx = prev.findIndex((m) => m.id === motToSave.id || (m.characterEntityId && m.characterEntityId === motToSave.characterEntityId));
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = motToSave;
        return next;
      }
      return [...prev, motToSave];
    });
    await codexDB.saveCharacterMotivation(motToSave);
    notifySaved();
  };

  const handleSaveConflict = async (conf: StoryConflict) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const confToSave = { ...conf, projectId: conf.projectId || project.id || 'proj_default' };
    setConflicts((prev) => {
      const idx = prev.findIndex((c) => c.id === confToSave.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = confToSave;
        return next;
      }
      return [...prev, confToSave];
    });
    await codexDB.saveStoryConflict(confToSave);
    notifySaved();
  };

  const handleDeleteConflict = async (confId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    setConflicts((prev) => prev.filter((c) => c.id !== confId));
    await codexDB.deleteStoryConflict(confId);
    notifySaved();
  };

  const handleSaveScene = async (scene: StoryScene) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const sceneToSave = { ...scene, projectId: scene.projectId || project.id || 'proj_default' };
    setScenes((prev) => {
      const idx = prev.findIndex((s) => s.id === sceneToSave.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = sceneToSave;
        return next.sort((a, b) => a.sceneNumber - b.sceneNumber);
      }
      return [...prev, sceneToSave].sort((a, b) => a.sceneNumber - b.sceneNumber);
    });
    await codexDB.saveStoryScene(sceneToSave);
    notifySaved();
  };

  const handleDeleteScene = async (sceneId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    setScenes((prev) => prev.filter((s) => s.id !== sceneId));
    await codexDB.deleteStoryScene(sceneId);
    notifySaved();
  };

  const handleSaveBeat = async (beat: StoryBeat) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const beatToSave = { ...beat, projectId: beat.projectId || project.id || 'proj_default' };
    setBeats((prev) => {
      const idx = prev.findIndex((b) => b.id === beatToSave.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = beatToSave;
        return next.sort((a, b) => a.order - b.order);
      }
      return [...prev, beatToSave].sort((a, b) => a.order - b.order);
    });
    await codexDB.saveStoryBeat(beatToSave);
    notifySaved();
  };

  const handleDeleteBeat = async (beatId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    setBeats((prev) => prev.filter((b) => b.id !== beatId));
    await codexDB.deleteStoryBeat(beatId);
    notifySaved();
  };

  const handleSaveSpine = async (newSpine: StorySpine) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const spineToSave = { ...newSpine, projectId: newSpine.projectId || project.id || 'proj_default' };
    setSpine(spineToSave);
    await codexDB.saveStorySpine(spineToSave);
    notifySaved();
  };

  const handleSaveClue = async (clue: ForeshadowingClue) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    const clueToSave = { ...clue, projectId: clue.projectId || project.id || 'proj_default' };
    setClues((prev) => {
      const idx = prev.findIndex((c) => c.id === clueToSave.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = clueToSave;
        return next;
      }
      return [...prev, clueToSave];
    });
    await codexDB.saveForeshadowingClue(clueToSave);
    notifySaved();
  };

  const handleDeleteClue = async (clueId: string) => {
    if (isReadOnlyViewer) return;
    setSaveStatus('saving');
    setClues((prev) => prev.filter((c) => c.id !== clueId));
    await codexDB.deleteForeshadowingClue(clueId);
    notifySaved();
  };

  // Batch Export
  const handleExportSelected = (selectedIds: string[], format: 'html' | 'json' | 'print') => {
    const selected = displayEntities.filter((e) => selectedIds.includes(e.id));
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(selected, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `codex_selecao_${selected.length}.json`;
      a.click();
    } else if (format === 'html') {
      if (selected[0]) exportEntityToHTML(selected[0], displayEntities);
    } else {
      printEntitySheet();
    }
  };

  const currentSelectedEntity = displayEntities.find((e) => e.id === selectedEntityId);

  const currentEntityAtlasReferences: AtlasEntityReference[] = useMemo(() => {
    if (!currentSelectedEntity) return [];
    const activeIndex = displayAtlasData
      ? {
          maps: displayAtlasData.maps,
          regions: displayAtlasData.regions,
          markers: displayAtlasData.markers,
          paths: displayAtlasData.paths,
        }
      : atlasIndexData;
    const mapNames = new Map(activeIndex.maps.map((m) => [m.id, m.name]));
    const refs: AtlasEntityReference[] = [];
    for (const r of activeIndex.regions) {
      if (r.entityId === currentSelectedEntity.id) {
        refs.push({
          mapId: r.mapId,
          mapName: mapNames.get(r.mapId) || 'Mapa',
          elementKind: 'region',
          elementId: r.id,
          elementName: r.name,
          color: r.strokeColor || r.fillColor,
        });
      }
    }
    for (const mk of activeIndex.markers) {
      if (mk.entityId === currentSelectedEntity.id) {
        refs.push({
          mapId: mk.mapId,
          mapName: mapNames.get(mk.mapId) || 'Mapa',
          elementKind: 'marker',
          elementId: mk.id,
          elementName: mk.name,
          color: mk.color,
        });
      }
    }
    for (const p of activeIndex.paths) {
      if (p.entityId === currentSelectedEntity.id) {
        refs.push({
          mapId: p.mapId,
          mapName: mapNames.get(p.mapId) || 'Mapa',
          elementKind: 'path',
          elementId: p.id,
          elementName: p.name,
          color: p.strokeColor,
        });
      }
    }
    return refs;
  }, [currentSelectedEntity, atlasIndexData, displayAtlasData]);

  const handleOpenEntityFromAtlas = useCallback(
    (entityId: string) => {
      if (isReadOnlyViewer && visibleModules && !visibleModules.entities) return;
      handleOpenEntity(entityId);
      setActiveWorkspace('codex');
    },
    [handleOpenEntity, isReadOnlyViewer, visibleModules]
  );

  const handleCreateEntityFromAtlas = useCallback(
    async (newEntity: Entity) => {
      if (isReadOnlyViewer) return;
      setSaveStatus('saving');
      const entityToSave: Entity = {
        ...newEntity,
        name: newEntity.name?.trim() || 'Sem Título',
        projectId: newEntity.projectId || project.id || 'proj_default',
        updatedAt: new Date().toISOString(),
      };
      setEntities((prev) => [...prev, entityToSave]);
      try {
        await codexDB.saveEntity(entityToSave);
      } catch (err) {
        console.warn('Storage warning while creating entity from Atlas:', err);
      }
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2000);
    },
    [project?.id]
  );

  const handleOpenAtlasTarget = useCallback((target: AtlasNavigationTarget) => {
    setAtlasTarget(target);
    setActiveWorkspace('atlas');
    setCurrentView('atlas');
  }, []);

  // Computed Section Label for Breadcrumbs
  const currentSectionLabel = useMemo(() => {
    if (activeWorkspace === 'nomen') {
      return 'Laboratório de Nomenclatura';
    }
    if (activeWorkspace === 'atlas') {
      return activeAtlasMap ? `Atlas Cartográfico • ${activeAtlasMap.name}` : 'Atlas Cartográfico';
    }
    switch (currentView) {
      case 'dashboard':
        return 'Painel do Universo';
      case 'category':
        return selectedCategory ? getCategoryLabel(selectedCategory) : 'Enciclopédia';
      case 'entity-detail':
        return currentSelectedEntity ? currentSelectedEntity.name : 'Dossiê da Ficha';
      case 'entity-edit':
        return editingEntity ? `Editar: ${editingEntity.name}` : 'Editor de Ficha';
      case 'timeline':
        return 'Cronologia & Eras';
      case 'relations':
        return 'Mapa de Relações';
      case 'family-tree':
      case 'familyTree':
        return 'Árvore Genealógica';
      case 'story-tools': {
        const tabLabels: Record<string, string> = {
          overview: 'Painel & Faíscas',
          library: 'Biblioteca Narrativa',
          arcs: 'Arcos de Personagem',
          conflicts: 'Matriz de Conflitos',
          scenes: 'Quadro de Cenas',
          beats: 'Beat Sheet',
          storySpine: 'Espinha Narrativa',
          clues: 'Pistas & Prenúncios'
        };
        return `Story Tools • ${tabLabels[storyTab] || storyTab}`;
      }
      case 'continuity':
        return 'Auditoria de Continuidade';
      default:
        return undefined;
    }
  }, [activeWorkspace, activeAtlasMap, currentView, selectedCategory, currentSelectedEntity, editingEntity, storyTab, getCategoryLabel]);

  const handleImportProjectFile = useCallback(
    async (file: File): Promise<BackupImportReport> => {
      const report = await importProjectBackupFile(file, { nomenMode: 'merge' });
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          localStorage.removeItem('story_codex_library_emptied');
        }
      } catch (_) {}
      await reloadAllData(report.project.id);
      return report;
    },
    [reloadAllData]
  );

  // RENDER: PUBLIC SHARE LINK LOADING / ACCESS GATE (?share=<id>)
  if (shareIdParam && !viewerSnapshot) {
    const res = viewerLoadState.result;
    return (
      <div className="codex-stage-bg relative h-dvh w-full overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)] antialiased flex items-center justify-center p-4">
        <ThemeCanvasBackdrop theme={effectiveTheme} />
        <div className="relative z-10 max-w-md w-full rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]/95 backdrop-blur-md p-6 sm:p-8 shadow-2xl space-y-5 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)]">
            {viewerLoadState.loading ? <RefreshCw size={22} className="animate-spin" /> : <Lock size={22} />}
          </div>
          {viewerLoadState.loading ? (
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-[var(--text-primary)]">
                Carregando universo compartilhado...
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Validando permissões de leitura e preparando a visualização.
              </p>
            </div>
          ) : res?.status === 'auth_required' ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-[var(--text-primary)]">
                  Universo de acesso restrito
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  Este universo requer autenticação com uma conta Google autorizada para leitura.
                </p>
              </div>
              {authState.authError && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
                  {authState.authError}
                </p>
              )}
              <button
                type="button"
                onClick={async () => {
                  try {
                    await signInWithGoogleIdentityOnly();
                    await loadViewerSnapshot();
                  } catch (_) {}
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold text-sm hover:opacity-95 transition cursor-pointer"
              >
                Entrar com Google para ler
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-[var(--text-primary)]">
                  {res?.status === 'revoked'
                    ? 'Publicação revogada'
                    : res?.status === 'access_denied'
                    ? 'Acesso não autorizado'
                    : res?.status === 'not_found'
                    ? 'Universo não encontrado'
                    : 'Não foi possível abrir o universo'}
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  {res?.error ||
                    'Este link de leitura não está mais disponível ou você não possui permissão de acesso.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {authState.user && res?.status === 'access_denied' && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await signInWithGoogleIdentityOnly();
                        await loadViewerSnapshot();
                      } catch (_) {}
                    }}
                    className="px-4 py-2 rounded-xl border border-[var(--border-primary)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition cursor-pointer"
                  >
                    Trocar conta Google
                  </button>
                )}
                <button
                  type="button"
                  onClick={loadViewerSnapshot}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] text-xs font-semibold hover:opacity-95 transition cursor-pointer"
                >
                  Tentar novamente
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // RENDER: HOME / PROJECTS SELECTION HUB (BEFORE ENTERING PROJECT)
  if (!isInsideProject && !isReadOnlyViewer) {
    return (
      <SpellcheckProvider
        projectId={project?.id}
        entities={entities}
        categories={categories}
        timeline={timeline}
      >
        <div className="codex-stage-bg relative h-dvh w-full overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)] antialiased selection:bg-[var(--accent)] selection:text-[var(--accent-contrast)]">
          <ThemeCanvasBackdrop theme={effectiveTheme} />
          <div className="relative z-10 h-full w-full overflow-y-auto bg-transparent">
            <HomeProjectsView
            projects={projects}
            entityCounts={projectEntityCounts}
            activeTheme={effectiveTheme}
            onOpenSettings={() => setAppSettingsOpen(true)}
            onOpenProject={handleOpenProject}
            onCreateNewProject={() => {
              setTargetEditProject(undefined);
              setProjectModalMode('create');
            }}
            onEditProject={(p) => {
              setTargetEditProject(p);
              setProjectModalMode('edit');
            }}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onOpenExportBackup={() => setExportModalOpen(true)}
            onImportProjectFile={handleImportProjectFile}
            />
          </div>

          {/* App Global Settings Modal (Appearance, Sync, Backups, Preferences, About) */}
          {appSettingsOpen && (
            <AppSettingsModal
              activeTheme={effectiveTheme}
              onChangeTheme={handleEffectiveThemeChange}
              onClose={() => setAppSettingsOpen(false)}
              currentProject={project}
              allProjects={projects}
              onOpenExportModal={() => setExportModalOpen(true)}
              onProjectDataReloaded={() => reloadAllData(project.id)}
            />
          )}

          {/* Project Management Modal (Rename, Settings, Create Universe) */}
          {projectModalMode && (
            <ProjectModal
              mode={projectModalMode}
              currentProject={projectModalMode === 'edit' ? (targetEditProject || project) : undefined}
              canDelete={true}
              onClose={() => {
                setProjectModalMode(null);
                setTargetEditProject(undefined);
              }}
              onSave={handleSaveProject}
              onDelete={handleDeleteProject}
            />
          )}

          {/* Export & Backup Modal on Home */}
          {exportModalOpen && (
            <ExportModal
              project={project}
              entities={entities}
              relations={relations}
              timeline={timeline}
              folders={folders}
              isAuthorMode={effectiveAuthorMode}
              onClose={() => setExportModalOpen(false)}
              onImportComplete={(importedProjectId) => reloadAllData(importedProjectId || project.id)}
            />
          )}

          <SpellcheckUnderlinesOverlay />
          <SpellcheckPopover />
          <SpellcheckModal />
        </div>
      </SpellcheckProvider>
    );
  }

  // RENDER: INSIDE PROJECT WORKSPACE (Author or Read-Only Viewer)
  const hasStorageWarning =
    !isReadOnlyViewer &&
    (storageHealth.status === 'blocked' ||
      storageHealth.status === 'degraded_fallback' ||
      storageHealth.status === 'write_error' ||
      Boolean(writeErrorBanner));

  return (
    <SpellcheckProvider
      projectId={displayProject?.id}
      entities={displayEntities}
      categories={displayCategories}
      timeline={displayTimeline}
    >
    <div
      className="h-dvh w-full overflow-hidden flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] antialiased codex-project-workspace selection:bg-[var(--accent)] selection:text-[var(--accent-contrast)]"
      style={{
        fontFamily: resolveFontFamily(displayProject?.fontSetting)
      }}
    >
      {/* Top Header with Workspaces & Breadcrumbs */}
      <Header
        project={displayProject}
        currentProject={displayProject}
        projects={isReadOnlyViewer ? [displayProject] : projects}
        allEntities={displayEntities}
        isAuthorMode={effectiveAuthorMode}
        theme={effectiveTheme}
        saveStatus={saveStatus}
        activeWorkspace={activeWorkspace}
        currentSectionLabel={currentSectionLabel}
        mobileSidebarOpen={mobileSidebarOpen}
        readOnly={isReadOnlyViewer}
        isPreviewMode={Boolean(previewSnapshot)}
        onExitPreview={() => setPreviewSnapshot(null)}
        onToggleMobileSidebar={() => setMobileSidebarOpen((v) => !v)}
        onSelectWorkspace={handleSelectWorkspace}
        onReturnToHome={handleReturnToHome}
        onSelectProject={handleSelectProject}
        onOpenNewProjectModal={() => {
          if (isReadOnlyViewer) return;
          setTargetEditProject(undefined);
          setProjectModalMode('create');
        }}
        onOpenEditProjectModal={() => {
          if (isReadOnlyViewer) return;
          setTargetEditProject(project);
          setProjectModalMode('edit');
        }}
        onToggleAuthorMode={() => {
          if (!isReadOnlyViewer) setIsAuthorMode(!isAuthorMode);
        }}
        onChangeTheme={handleEffectiveThemeChange}
        onOpenExport={() => {
          if (!isReadOnlyViewer) setExportModalOpen(true);
        }}
        onOpenEntity={handleOpenEntity}
        onOpenDashboard={() => {
          if (isReadOnlyViewer && visibleModules && !visibleModules.overview) return;
          setNavigationHistory([]);
          setMobileSidebarOpen(false);
          setActiveWorkspace('codex');
          setCurrentView('dashboard');
        }}
        onOpenSettings={() => {
          if (!isReadOnlyViewer) setAppSettingsOpen(true);
        }}
      />

      {hasStorageWarning && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-amber-500/15 border-b border-amber-500/35 text-xs text-amber-200 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="text-amber-400 shrink-0" />
            <span className="truncate">
              {writeErrorBanner ||
                storageHealth.lastError ||
                'Armazenamento local em modo limitado: verifique a persistência para evitar perda de dados.'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                setWriteErrorBanner(null);
                await codexDB.recoverDatabaseConnection();
                const snap = await codexDB.getStorageHealth();
                setStorageHealth(snap);
              }}
              className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-semibold transition cursor-pointer"
            >
              Verificar banco
            </button>
            <button
              type="button"
              onClick={() => setAppSettingsOpen(true)}
              className="px-2.5 py-1 rounded-md border border-amber-400/40 hover:bg-amber-500/20 text-amber-100 font-semibold transition cursor-pointer"
            >
              Configurações
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace Layout */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Contextual Desktop & Mobile Drawer Sidebar: Active when inside Codex */}
        {activeWorkspace === 'codex' && (
          <Sidebar
            currentView={currentView}
            currentSection={
              currentView === 'story-tools'
                ? storyTab
                : currentView === 'familyTree'
                ? 'family-tree'
                : currentView
            }
            selectedCategory={selectedCategory}
            categoryCounts={categoryCounts}
            entityCounts={categoryCounts}
            totalEntities={displayEntities.length}
            auditIssuesCount={auditReport.errorsCount + auditReport.warningsCount}
            continuityIssueCount={auditReport.errorsCount + auditReport.warningsCount}
            categoriesList={displayCategories}
            folders={displayFolders}
            selectedFolderId={selectedFolderId}
            mobileOpen={mobileSidebarOpen}
            readOnly={isReadOnlyViewer}
            visibleModules={visibleModules}
            onCloseMobile={() => setMobileSidebarOpen(false)}
            onSelectFolder={(fId, catId) => {
              if (isReadOnlyViewer && visibleModules && !visibleModules.entities) return;
              if (catId) setSelectedCategory(catId);
              setSelectedFolderId(fId);
              setNavigationHistory([]);
              setSelectedEntityId(null);
              setMobileSidebarOpen(false);
              setCurrentView('category');
            }}
            onOpenCategoryManager={() => {
              if (isReadOnlyViewer) return;
              setMobileSidebarOpen(false);
              setCategoryManagerOpen(true);
            }}
            onOpenTagManager={() => {
              if (isReadOnlyViewer) return;
              setMobileSidebarOpen(false);
              setTagManagerOpen(true);
            }}
            onSelectView={handleSelectView}
            onSelectStoryTool={handleSelectStoryTool}
            onNavigate={(sec, cat) => handleSelectView(sec, cat)}
            onCreateEntity={handleStartCreateEntity}
            onQuickCreateCategory={handleStartCreateEntity}
          />
        )}

        {/* Dynamic Center Stage (pinned backdrop layer + independent scrollable content) */}
        <div className="codex-stage-bg relative flex-1 h-full min-h-0 overflow-hidden bg-[var(--bg-primary)]">
          <ThemeCanvasBackdrop theme={effectiveTheme} />
          <main
            className={`relative z-10 h-full w-full bg-transparent ${
              activeWorkspace === 'atlas' ||
              currentView === 'atlas' ||
              (activeWorkspace === 'codex' && currentView === 'relations')
                ? 'overflow-hidden'
                : 'overflow-y-auto'
            }`}
          >
          <div
            className={
              activeWorkspace === 'atlas' ||
              currentView === 'atlas' ||
              (activeWorkspace === 'codex' && currentView === 'relations')
                ? 'h-full'
                : 'min-h-full'
            }
          >
          {/* WORKSPACE: ATLAS CARTOGRÁFICO */}
          {(activeWorkspace === 'atlas' || currentView === 'atlas') &&
            (!visibleModules || visibleModules.atlas) && (
            <AtlasWorkspace
              projectId={displayProject.id}
              theme={effectiveTheme}
              entities={displayEntities}
              categories={displayCategories}
              initialTarget={atlasTarget}
              reloadToken={atlasReloadToken}
              readOnly={isReadOnlyViewer}
              preloadedAtlasData={displayAtlasData}
              onConsumeInitialTarget={() => setAtlasTarget(null)}
              onActiveMapChange={setActiveAtlasMap}
              onAtlasDataChanged={() => {
                if (!isReadOnlyViewer) refreshAtlasIndex(project.id);
              }}
              onOpenEntityInCodex={handleOpenEntityFromAtlas}
              onCreateEntityInCodex={handleCreateEntityFromAtlas}
            />
          )}

          {/* WORKSPACE: NOMEN LAB — LABORATÓRIO DE NOMES */}
          {!isReadOnlyViewer &&
            (activeWorkspace === 'nomen' || currentView === 'nomen-lab' || currentView === 'nomenLab') && (
            <NomenLabView
              onRegisterToCodex={handleRegisterNomenToCodex}
              activeProjectName={project.name}
            />
          )}

          {/* WORKSPACE: CODEX VIEWS */}
          {activeWorkspace === 'codex' && currentView === 'dashboard' && (
            <ProjectDashboard
              project={displayProject}
              entities={displayEntities}
              relations={displayRelations}
              timeline={displayTimeline}
              auditReport={auditReport}
              continuityIssues={auditReport.issues}
              readOnly={isReadOnlyViewer}
              visibleModules={visibleModules}
              onOpenEntity={handleOpenEntity}
              onOpenEditProjectModal={() => {
                if (isReadOnlyViewer) return;
                setTargetEditProject(project);
                setProjectModalMode('edit');
              }}
              onOpenNewProjectModal={() => {
                if (isReadOnlyViewer) return;
                setTargetEditProject(undefined);
                setProjectModalMode('create');
              }}
              onNavigateCategory={(cat) => {
                if (isReadOnlyViewer && visibleModules && !visibleModules.entities) return;
                setNavigationHistory([]);
                setSelectedCategory(cat);
                setSelectedFolderId(null);
                setCurrentView('category');
              }}
              onNavigateTool={(tool) => {
                if (isReadOnlyViewer && visibleModules) {
                  if (tool === 'timeline' && !visibleModules.timeline) return;
                  if (tool === 'relations' && !visibleModules.relations) return;
                  if ((tool === 'familyTree' || tool === 'family-tree') && !visibleModules.familyTree) return;
                  if (tool === 'atlas' && !visibleModules.atlas) return;
                  if (tool === 'nomen-lab' || tool === 'nomenLab' || tool === 'continuity' || tool === 'export') return;
                }
                setNavigationHistory([]);
                if (tool === 'timeline') setCurrentView('timeline');
                else if (tool === 'relations') setCurrentView('relations');
                else if (tool === 'familyTree' || tool === 'family-tree') setCurrentView('family-tree');
                else if (tool === 'nomen-lab' || tool === 'nomenLab') {
                  setActiveWorkspace('nomen');
                  setCurrentView('nomen-lab');
                }
                else if (tool === 'atlas') {
                  setActiveWorkspace('atlas');
                  setCurrentView('atlas');
                }
                else if (tool === 'continuity') setCurrentView('continuity');
                else if (tool === 'export') setExportModalOpen(true);
                else handleSelectStoryTool(tool);
              }}
              onCreateEntity={handleStartCreateEntity}
            />
          )}

          {activeWorkspace === 'codex' && currentView === 'category' && (
            <EntityList
              category={selectedCategory}
              categoryLabel={getCategoryLabel(selectedCategory)}
              entities={displayEntities}
              tagDefs={displayTags}
              folders={displayFolders}
              categories={displayCategories}
              selectedFolderId={selectedFolderId}
              readOnly={isReadOnlyViewer}
              onSelectFolder={setSelectedFolderId}
              onCreateFolder={handleCreateFolder}
              onUpdateFolder={handleUpdateFolder}
              onDeleteFolder={handleDeleteFolder}
              onMoveEntityToFolder={handleMoveEntityToFolder}
              onMoveEntitiesToFolder={handleMoveEntitiesToFolder}
              onOpenEntity={handleOpenEntity}
              onCreateEntity={handleStartCreateEntity}
              onDuplicateEntity={handleDuplicateEntity}
              onDeleteEntity={handleDeleteEntity}
              onToggleFavorite={handleToggleFavorite}
              onExportSelected={handleExportSelected}
              onOpenTagManager={() => {
                if (!isReadOnlyViewer) setTagManagerOpen(true);
              }}
              onOpenCategoryManager={() => {
                if (!isReadOnlyViewer) setCategoryManagerOpen(true);
              }}
            />
          )}

          {activeWorkspace === 'codex' && currentView === 'entity-detail' && currentSelectedEntity && (
            <EntityDetailView
              entity={currentSelectedEntity}
              allEntities={displayEntities}
              relations={displayRelations}
              categories={displayCategories}
              folders={displayFolders}
              atlasReferences={currentEntityAtlasReferences}
              isAuthorMode={effectiveAuthorMode}
              readOnly={isReadOnlyViewer}
              navigationPath={navigationHistory}
              onNavigateToHistoryIndex={handleNavigateToHistoryIndex}
              onResetPathToEncyclopedia={handleResetPathToEncyclopedia}
              onEdit={() => handleStartEditEntity(currentSelectedEntity)}
              onDuplicate={() => handleDuplicateEntity(currentSelectedEntity.id)}
              onDelete={() => handleDeleteEntity(currentSelectedEntity.id)}
              onToggleFavorite={() => handleToggleFavorite(currentSelectedEntity.id)}
              onNavigateToEntity={handleOpenEntity}
              onOpenAtlasTarget={handleOpenAtlasTarget}
              onBack={handleGoBack}
              onUpdateEntity={handleSaveEntity}
              onMoveEntityToFolder={handleMoveEntityToFolder}
              onCreateFolder={handleCreateFolder}
            />
          )}

          {!isReadOnlyViewer && activeWorkspace === 'codex' && currentView === 'entity-edit' && editingEntity && (
            <EntityEditor
              initialEntity={editingEntity}
              allEntities={entities}
              categories={categories}
              tagDefs={tags}
              folders={folders}
              onCreateFolder={handleCreateFolder}
              onOpenTagManager={() => setTagManagerOpen(true)}
              onSave={handleSaveEntity}
              onCancel={() => {
                setEditingEntity(null);
                if (selectedEntityId) {
                  setCurrentView('entity-detail');
                } else {
                  setCurrentView('category');
                }
              }}
            />
          )}

          {activeWorkspace === 'codex' && currentView === 'relations' && (
            <RelationGraph
              projectId={displayProject.id}
              entities={displayEntities}
              relations={displayRelations}
              categories={displayCategories}
              isAuthorMode={effectiveAuthorMode}
              readOnly={isReadOnlyViewer}
              onOpenEntity={handleOpenEntity}
              onSaveRelation={handleSaveRelation}
              onDeleteRelation={handleDeleteRelation}
            />
          )}

          {activeWorkspace === 'codex' && (currentView === 'family-tree' || currentView === 'familyTree') && (
            <FamilyTree
              projectId={displayProject.id}
              entities={displayEntities}
              relations={displayRelations}
              isAuthorMode={effectiveAuthorMode}
              readOnly={isReadOnlyViewer}
              onOpenEntity={handleOpenEntity}
              onSaveRelation={handleSaveRelation}
              onDeleteRelation={handleDeleteRelation}
              onCreateCharacter={() => handleStartCreateEntity('personagem')}
            />
          )}

          {activeWorkspace === 'codex' && currentView === 'timeline' && (
            <TimelineView
              projectId={displayProject.id}
              timeline={displayTimeline}
              entities={displayEntities}
              readOnly={isReadOnlyViewer}
              onOpenEntity={handleOpenEntity}
              onSaveEvent={handleSaveTimelineEvent}
              onDeleteEvent={handleDeleteTimelineEvent}
              onReorderEvents={handleReorderTimelineEvents}
            />
          )}

          {activeWorkspace === 'codex' && (currentView === 'story-tools' ||
            currentView === 'storyTools' ||
            (ALL_STORY_TOOL_TABS as readonly string[]).includes(currentView)) && (
            <StoryToolsView
              projectId={displayProject.id}
              currentTab={
                (ALL_STORY_TOOL_TABS as readonly string[]).includes(currentView)
                  ? (currentView as StoryToolTab)
                  : storyTab
              }
              onChangeTab={(tab) => setStoryTab(tab)}
              entities={displayEntities}
              timeline={displayTimeline}
              arcs={displayArcs}
              motivations={displayMotivations}
              conflicts={displayConflicts}
              scenes={displayScenes}
              beats={displayBeats}
              spine={displaySpine}
              clues={displayClues}
              readOnly={isReadOnlyViewer}
              preloadedWorks={displayWorks}
              preloadedParts={displayWorkParts}
              preloadedChapters={displayChapters}
              reloadToken={atlasReloadToken}
              onSaveArc={handleSaveArc}
              onSaveMotivation={handleSaveMotivation}
              onSaveConflict={handleSaveConflict}
              onDeleteConflict={handleDeleteConflict}
              onSaveScene={handleSaveScene}
              onDeleteScene={handleDeleteScene}
              onSaveBeat={handleSaveBeat}
              onDeleteBeat={handleDeleteBeat}
              onSaveSpine={handleSaveSpine}
              onSaveClue={handleSaveClue}
              onDeleteClue={handleDeleteClue}
              onOpenEntity={handleOpenEntity}
            />
          )}

          {!isReadOnlyViewer && activeWorkspace === 'codex' && currentView === 'continuity' && (
            <ContinuityAuditView
              report={auditReport}
              onOpenEntity={handleOpenEntity}
              onRefresh={() => reloadAllData(project.id)}
            />
          )}
          </div>
          </main>
        </div>
      </div>

      {/* App Global Settings Modal inside Workspace */}
      {!isReadOnlyViewer && appSettingsOpen && (
        <AppSettingsModal
          activeTheme={effectiveTheme}
          onChangeTheme={handleEffectiveThemeChange}
          onClose={() => setAppSettingsOpen(false)}
          currentProject={project}
          allProjects={projects}
          onOpenExportModal={() => setExportModalOpen(true)}
          onProjectDataReloaded={() => reloadAllData(project.id)}
        />
      )}

      {/* Export & Backup Modal */}
      {!isReadOnlyViewer && exportModalOpen && (
        <ExportModal
          project={project}
          entities={entities}
          relations={relations}
          timeline={timeline}
          folders={folders}
          isAuthorMode={effectiveAuthorMode}
          onClose={() => setExportModalOpen(false)}
          onImportComplete={(importedProjectId) => reloadAllData(importedProjectId || project.id)}
        />
      )}

      {/* Project Management Modal (Rename, Settings, Create Universe) */}
      {!isReadOnlyViewer && projectModalMode && (
        <ProjectModal
          mode={projectModalMode}
          currentProject={projectModalMode === 'edit' ? (targetEditProject || project) : undefined}
          canDelete={true}
          onClose={() => {
            setProjectModalMode(null);
            setTargetEditProject(undefined);
          }}
          onSave={handleSaveProject}
          onDelete={handleDeleteProject}
        />
      )}

      {/* Dynamic Category Manager Modal */}
      {!isReadOnlyViewer && categoryManagerOpen && (
        <CategoryManagerModal
          categories={categories}
          entities={entities}
          projectId={project?.id || 'proj_default'}
          onClose={() => setCategoryManagerOpen(false)}
          onSaveCategory={handleSaveCategory}
          onDeleteCategory={handleDeleteCategory}
          onResetDefaultCategories={handleResetDefaultCategories}
          onReorderCategories={handleReorderCategories}
        />
      )}

      {/* Dynamic Tag Manager Modal */}
      {!isReadOnlyViewer && tagManagerOpen && (
        <TagManagerModal
          projectId={project?.id || 'proj_default'}
          tags={tags}
          entities={entities}
          onClose={() => setTagManagerOpen(false)}
          onSaveTag={handleSaveTag}
          onDeleteTag={handleDeleteTag}
          onSelectTagToFilter={() => {
            setSelectedCategory('todas');
            setTagManagerOpen(false);
            setCurrentView('category');
          }}
        />
      )}
      {/* Global Spellcheck Inline Underlines, Suggestion Popup & Dictionary Modal */}
      <SpellcheckUnderlinesOverlay />
      <SpellcheckPopover />
      <SpellcheckModal />
    </div>
    </SpellcheckProvider>
  );
}

export default App;
