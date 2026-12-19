import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  Category,
  CatalogItem,
  CatalogRelation,
  CatalogStatus,
  LinguisticProfile,
  PlanetRecord,
  FamilyRegistry,
  GeneratedName,
} from '../types/nomen';
import { INITIAL_PROFILES } from '../data/initialProfiles';
import { EMPTY_PLANETS_SYSTEM, INITIAL_PLANETS_SYSTEM } from '../data/initialPlanets';
import {
  NOMEN_STORAGE_KEYS,
  NomenDatasetKey,
  enqueueNomenSyncChanges,
  getNomenItemKey,
  getSafeLocalStorage,
  isNomenSyncSuppressed,
  mergeById,
  mergePlanetsByOrbit,
  sanitizeHydratedProfiles,
  subscribeNomenBackupSync,
  validateCatalogDataset,
  validateFamiliesDataset,
  validatePlanetsDataset,
  validateProfilesDataset,
} from '../utils/nomenBackupSync';
import { stableRecordHash } from '../../services/syncMergeUtils';

interface NomenContextType {
  activeSection: string;
  setActiveSection: (section: string) => void;

  // Profiles
  profiles: LinguisticProfile[];
  addProfile: (profile: LinguisticProfile) => void;
  updateProfile: (profile: LinguisticProfile) => void;
  deleteProfile: (id: string) => void;
  duplicateProfile: (id: string) => LinguisticProfile | null;
  toggleFavoriteProfile: (id: string) => void;
  importProfiles: (profiles: LinguisticProfile[]) => void;

  // Catalog
  catalog: CatalogItem[];
  addToCatalog: (item: GeneratedName | Omit<CatalogItem, 'id' | 'createdAt'>) => CatalogItem;
  updateCatalogItem: (item: CatalogItem) => void;
  deleteCatalogItem: (id: string) => void;
  toggleFavoriteCatalogItem: (id: string) => void;
  setCatalogItemStatus: (id: string, status: CatalogStatus) => void;
  addCatalogRelation: (sourceId: string, relation: Omit<CatalogRelation, 'id'>) => void;
  removeCatalogRelation: (sourceId: string, relationId: string) => void;

  // 7 Planets System
  planetsSystem: PlanetRecord[];
  updatePlanet: (orbitPosition: number, data: Partial<PlanetRecord>) => void;
  resetPlanetsSystem: () => void;

  // Family Registries
  families: FamilyRegistry[];
  addFamily: (fam: Omit<FamilyRegistry, 'id'>) => void;
  updateFamily: (fam: FamilyRegistry) => void;
  deleteFamily: (id: string) => void;

  // Export / Import
  exportFullJSON: () => string;
  importFullJSON: (jsonStr: string, mode: 'merge' | 'replace') => { success: boolean; message: string };
  exportCatalogCSV: () => string;
  importCatalogCSV: (csvStr: string) => { success: boolean; message: string; count: number };

  // Toast / System notification
  notification: { message: string; type: 'info' | 'success' | 'error' } | null;
  showNotification: (message: string, type?: 'info' | 'success' | 'error') => void;
  // Story Codex Integration
  onRegisterToCodex?: (item: GeneratedName | CatalogItem, targetCategory?: string) => void;
}

const NomenContext = createContext<NomenContextType | undefined>(undefined);

const STORAGE_KEYS = {
  PROFILES: NOMEN_STORAGE_KEYS.profiles,
  CATALOG: NOMEN_STORAGE_KEYS.catalog,
  PLANETS: NOMEN_STORAGE_KEYS.planetsSystem,
  FAMILIES: NOMEN_STORAGE_KEYS.families,
};

const STARTER_PROFILE_IDS = new Set(INITIAL_PROFILES.map((p) => p.id));
const STARTER_FAMILY_SIGNATURES = new Map<string, string>([
  ['fam_1', 'Valemont'],
  ['fam_2', 'Krazimir'],
  ['fam_3', 'Silmaranta'],
  ['fam_4', 'Orynthiel'],
]);
const NOMEN_CLEAN_FLAG = 'nomen_presets_cleaned_v1';

export const NomenProvider: React.FC<{
  children: React.ReactNode;
  onRegisterToCodex?: (item: GeneratedName | CatalogItem, targetCategory?: string) => void;
}> = ({ children, onRegisterToCodex }) => {
  const [activeSection, setActiveSection] = useState<string>('gerador');
  const [notification, setNotification] = useState<{ message: string; type: 'info' | 'success' | 'error' } | null>(null);

  const needsStarterCleanup = (() => {
    try {
      const storage = getSafeLocalStorage();
      return Boolean(storage && storage.getItem(NOMEN_CLEAN_FLAG) !== '1');
    } catch {
      return false;
    }
  })();

  // Initialize Profiles (starts completely empty; strips untouched legacy presets once)
  const [profiles, setProfiles] = useState<LinguisticProfile[]>(() => {
    try {
      const storage = getSafeLocalStorage();
      const saved = storage?.getItem(STORAGE_KEYS.PROFILES) ?? null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleaned = needsStarterCleanup
            ? parsed.filter((p) => !(p && p.isPreset === true && STARTER_PROFILE_IDS.has(p.id)))
            : parsed;
          return sanitizeHydratedProfiles(cleaned);
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar perfis do localStorage', e);
    }
    return [];
  });

  // Initialize Catalog
  const [catalog, setCatalog] = useState<CatalogItem[]>(() => {
    try {
      const storage = getSafeLocalStorage();
      const saved = storage?.getItem(STORAGE_KEYS.CATALOG) ?? null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Erro ao carregar catálogo do localStorage', e);
    }
    return [];
  });

  // Initialize Planets System (blank 7-orbit skeleton)
  const [planetsSystem, setPlanetsSystem] = useState<PlanetRecord[]>(() => {
    try {
      const storage = getSafeLocalStorage();
      const saved = storage?.getItem(STORAGE_KEYS.PLANETS) ?? null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === 7) {
          if (needsStarterCleanup && JSON.stringify(parsed) === JSON.stringify(INITIAL_PLANETS_SYSTEM)) {
            return EMPTY_PLANETS_SYSTEM;
          }
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar sistema planetário do localStorage', e);
    }
    return EMPTY_PLANETS_SYSTEM;
  });

  // Initialize Families (starts completely empty; strips untouched legacy starter families once)
  const [families, setFamilies] = useState<FamilyRegistry[]>(() => {
    try {
      const storage = getSafeLocalStorage();
      const saved = storage?.getItem(STORAGE_KEYS.FAMILIES) ?? null;
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return needsStarterCleanup
            ? parsed.filter((f) => !(f && STARTER_FAMILY_SIGNATURES.get(f.id) === f.familyName))
            : parsed;
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar famílias do localStorage', e);
    }
    return [];
  });

  useEffect(() => {
    try {
      getSafeLocalStorage()?.setItem(NOMEN_CLEAN_FLAG, '1');
    } catch {
      // ignore
    }
  }, []);

  const showNotification = (message: string, type: 'info' | 'success' | 'error' = 'info') => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification((curr) => (curr?.message === message ? null : curr));
    }, 4000);
  };

  const prevDatasetsRef = useRef<{
    profiles?: LinguisticProfile[];
    catalog?: CatalogItem[];
    planetsSystem?: PlanetRecord[];
    families?: FamilyRegistry[];
  }>({});
  const skipDiffRef = useRef<Record<NomenDatasetKey, boolean>>({
    profiles: false,
    catalog: false,
    planetsSystem: false,
    families: false,
  });

  const enqueueDatasetDiff = (
    dataset: NomenDatasetKey,
    prevItems: any[] | undefined,
    nextItems: any[]
  ) => {
    if (!prevItems) return;
    const prevMap = new Map<string, string>();
    for (const item of prevItems) {
      const k = getNomenItemKey(dataset, item);
      if (k) prevMap.set(k, stableRecordHash(item));
    }
    const nextMap = new Map<string, string>();
    const changes: Array<{ dataset: NomenDatasetKey; itemId: string; op: 'upsert' | 'delete' }> = [];

    for (const item of nextItems) {
      const k = getNomenItemKey(dataset, item);
      if (!k) continue;
      const hash = stableRecordHash(item);
      nextMap.set(k, hash);
      if (prevMap.get(k) !== hash) {
        changes.push({ dataset, itemId: k, op: 'upsert' });
      }
    }

    for (const oldKey of prevMap.keys()) {
      if (!nextMap.has(oldKey)) {
        changes.push({ dataset, itemId: oldKey, op: 'delete' });
      }
    }

    if (changes.length > 0) {
      enqueueNomenSyncChanges(changes);
    }
  };

  // Sync to localStorage and enqueue incremental cloud sync diffs
  useEffect(() => {
    getSafeLocalStorage()?.setItem(STORAGE_KEYS.PROFILES, JSON.stringify(profiles));
    if (prevDatasetsRef.current.profiles === undefined || skipDiffRef.current.profiles) {
      skipDiffRef.current.profiles = false;
      prevDatasetsRef.current.profiles = profiles;
      return;
    }
    enqueueDatasetDiff('profiles', prevDatasetsRef.current.profiles, profiles);
    prevDatasetsRef.current.profiles = profiles;
  }, [profiles]);

  useEffect(() => {
    getSafeLocalStorage()?.setItem(STORAGE_KEYS.CATALOG, JSON.stringify(catalog));
    if (prevDatasetsRef.current.catalog === undefined || skipDiffRef.current.catalog) {
      skipDiffRef.current.catalog = false;
      prevDatasetsRef.current.catalog = catalog;
      return;
    }
    enqueueDatasetDiff('catalog', prevDatasetsRef.current.catalog, catalog);
    prevDatasetsRef.current.catalog = catalog;
  }, [catalog]);

  useEffect(() => {
    getSafeLocalStorage()?.setItem(STORAGE_KEYS.PLANETS, JSON.stringify(planetsSystem));
    if (prevDatasetsRef.current.planetsSystem === undefined || skipDiffRef.current.planetsSystem) {
      skipDiffRef.current.planetsSystem = false;
      prevDatasetsRef.current.planetsSystem = planetsSystem;
      return;
    }
    enqueueDatasetDiff('planetsSystem', prevDatasetsRef.current.planetsSystem, planetsSystem);
    prevDatasetsRef.current.planetsSystem = planetsSystem;
  }, [planetsSystem]);

  useEffect(() => {
    getSafeLocalStorage()?.setItem(STORAGE_KEYS.FAMILIES, JSON.stringify(families));
    if (prevDatasetsRef.current.families === undefined || skipDiffRef.current.families) {
      skipDiffRef.current.families = false;
      prevDatasetsRef.current.families = families;
      return;
    }
    enqueueDatasetDiff('families', prevDatasetsRef.current.families, families);
    prevDatasetsRef.current.families = families;
  }, [families]);

  // Synchronize React state when a Story Codex backup or remote RTDB sync updates NOMEN externally
  useEffect(() => {
    const unsubscribe = subscribeNomenBackupSync((payload) => {
      const fromRemoteSync = isNomenSyncSuppressed();
      if (payload.restoredDatasets.includes('profiles') && Array.isArray(payload.profiles)) {
        if (fromRemoteSync) skipDiffRef.current.profiles = true;
        setProfiles(sanitizeHydratedProfiles(payload.profiles));
      }
      if (payload.restoredDatasets.includes('catalog') && Array.isArray(payload.catalog)) {
        if (fromRemoteSync) skipDiffRef.current.catalog = true;
        setCatalog(payload.catalog);
      }
      if (payload.restoredDatasets.includes('planetsSystem') && Array.isArray(payload.planetsSystem) && payload.planetsSystem.length === 7) {
        if (fromRemoteSync) skipDiffRef.current.planetsSystem = true;
        setPlanetsSystem(payload.planetsSystem);
      }
      if (payload.restoredDatasets.includes('families') && Array.isArray(payload.families)) {
        if (fromRemoteSync) skipDiffRef.current.families = true;
        setFamilies(payload.families);
      }
      if (payload.restoredDatasets.length > 0 && !fromRemoteSync) {
        showNotification('Dados do NOMEN sincronizados a partir do backup restaurado.', 'success');
      }
    });

    const handleWindowStorage = (evt: StorageEvent) => {
      if (!evt.newValue) return;
      try {
        if (evt.key === STORAGE_KEYS.PROFILES) {
          const check = validateProfilesDataset(JSON.parse(evt.newValue));
          if (check.valid) {
            skipDiffRef.current.profiles = true;
            setProfiles(check.data);
          }
        } else if (evt.key === STORAGE_KEYS.CATALOG) {
          const check = validateCatalogDataset(JSON.parse(evt.newValue));
          if (check.valid) {
            skipDiffRef.current.catalog = true;
            setCatalog(check.data);
          }
        } else if (evt.key === STORAGE_KEYS.PLANETS) {
          const check = validatePlanetsDataset(JSON.parse(evt.newValue));
          if (check.valid) {
            skipDiffRef.current.planetsSystem = true;
            setPlanetsSystem(check.data);
          }
        } else if (evt.key === STORAGE_KEYS.FAMILIES) {
          const check = validateFamiliesDataset(JSON.parse(evt.newValue));
          if (check.valid) {
            skipDiffRef.current.families = true;
            setFamilies(check.data);
          }
        }
      } catch {
        // ignore invalid external storage event
      }
    };

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', handleWindowStorage);
    }

    return () => {
      unsubscribe();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', handleWindowStorage);
      }
    };
  }, []);

  // Profile operations
  const addProfile = (profile: LinguisticProfile) => {
    setProfiles((prev) => [...prev, profile]);
    showNotification(`Identidade linguística "${profile.name}" cadastrada com sucesso!`, 'success');
  };

  const updateProfile = (updated: LinguisticProfile) => {
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    showNotification(`Identidade "${updated.name}" atualizada!`, 'success');
  };

  const deleteProfile = (id: string) => {
    const prof = profiles.find((p) => p.id === id);
    setProfiles((prev) => prev.filter((p) => p.id !== id));
    showNotification(`Identidade "${prof?.name || id}" removida. Registros gerados preservam dados de origem.`, 'info');
  };

  const duplicateProfile = (id: string): LinguisticProfile | null => {
    const source = profiles.find((p) => p.id === id) || profiles[0];
    if (!source) {
      showNotification('Nenhum perfil disponível para duplicar.', 'error');
      return null;
    }
    const duplicated: LinguisticProfile = {
      ...JSON.parse(JSON.stringify(source)),
      id: 'prof_' + Math.random().toString(36).substring(2, 9),
      name: `${source.name} (Cópia)`,
      isPreset: false,
      ancestralProfileId: source.id,
      description: `Derivado da identidade ${source.name}. ${source.description}`,
    };
    setProfiles((prev) => [...prev, duplicated]);
    showNotification(`Perfil duplicado como "${duplicated.name}".`, 'success');
    return duplicated;
  };

  const toggleFavoriteProfile = (id: string) => {
    setProfiles((prev) =>
      prev.map((p) => (p.id === id ? { ...p, isFavorite: !p.isFavorite } : p))
    );
  };

  const importProfiles = (imported: LinguisticProfile[]) => {
    setProfiles((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const newItems = imported.filter((item) => !existingIds.has(item.id));
      const updatedExisting = prev.map((item) => {
        const found = imported.find((i) => i.id === item.id);
        return found ? found : item;
      });
      return [...updatedExisting, ...newItems];
    });
    showNotification(`${imported.length} perfis importados com sucesso.`, 'success');
  };

  // Catalog operations
  const addToCatalog = (item: GeneratedName | Omit<CatalogItem, 'id' | 'createdAt'>): CatalogItem => {
    const isFullCatalog = 'status' in item && 'description' in item;
    const newItem: CatalogItem = {
      id: 'cat_' + Math.random().toString(36).substring(2, 9),
      name: item.name,
      category: item.category,
      subCategory: item.subCategory || 'Geral',
      linguisticOrigin: item.linguisticOrigin || 'Desconhecida',
      profileId: item.profileId,
      pronunciation: item.pronunciation || '',
      meaning: item.meaning || '',
      description: isFullCatalog ? (item as any).description : '',
      status: isFullCatalog ? (item as any).status : 'provisorio',
      isFavorite: isFullCatalog ? (item as any).isFavorite : false,
      notes: item.notes || '',
      createdAt: new Date().toISOString(),
      relations: isFullCatalog && (item as any).relations ? (item as any).relations : [],
      metadata: item.metadata || {},
    };

    setCatalog((prev) => [newItem, ...prev]);
    showNotification(`"${newItem.name}" salvo no Catálogo!`, 'success');
    return newItem;
  };

  const updateCatalogItem = (updated: CatalogItem) => {
    setCatalog((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    showNotification(`Registro "${updated.name}" atualizado.`, 'success');
  };

  const deleteCatalogItem = (id: string) => {
    setCatalog((prev) => prev.filter((item) => item.id !== id));
    showNotification('Registro removido do catálogo.', 'info');
  };

  const toggleFavoriteCatalogItem = (id: string) => {
    setCatalog((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isFavorite: !item.isFavorite } : item))
    );
  };

  const setCatalogItemStatus = (id: string, status: CatalogStatus) => {
    setCatalog((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
    showNotification(`Estado alterado para "${status}".`, 'info');
  };

  const addCatalogRelation = (sourceId: string, relation: Omit<CatalogRelation, 'id'>) => {
    const relWithId: CatalogRelation = {
      ...relation,
      id: 'rel_' + Math.random().toString(36).substring(2, 9),
    };
    setCatalog((prev) =>
      prev.map((item) =>
        item.id === sourceId
          ? { ...item, relations: [...(item.relations || []), relWithId] }
          : item
      )
    );
    showNotification('Relação vinculada com sucesso.', 'success');
  };

  const removeCatalogRelation = (sourceId: string, relationId: string) => {
    setCatalog((prev) =>
      prev.map((item) =>
        item.id === sourceId
          ? { ...item, relations: (item.relations || []).filter((r) => r.id !== relationId) }
          : item
      )
    );
  };

  // Planets system operations
  const updatePlanet = (orbitPosition: number, data: Partial<PlanetRecord>) => {
    setPlanetsSystem((prev) =>
      prev.map((p) => (p.orbitPosition === orbitPosition ? { ...p, ...data } : p))
    );
    showNotification(`Dados do planeta na órbita ${orbitPosition} atualizados.`, 'success');
  };

  const resetPlanetsSystem = () => {
    setPlanetsSystem(EMPTY_PLANETS_SYSTEM);
    showNotification('Sistema de 7 planetas reiniciado em branco.', 'info');
  };

  // Family operations
  const addFamily = (fam: Omit<FamilyRegistry, 'id'>) => {
    const newFam: FamilyRegistry = {
      ...fam,
      id: 'fam_' + Math.random().toString(36).substring(2, 9),
    };
    setFamilies((prev) => [...prev, newFam]);
    showNotification(`Família "${newFam.familyName}" registrada.`, 'success');
  };

  const updateFamily = (updated: FamilyRegistry) => {
    setFamilies((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
    showNotification(`Família "${updated.familyName}" atualizada com sucesso.`, 'success');
  };

  const deleteFamily = (id: string) => {
    setFamilies((prev) => prev.filter((f) => f.id !== id));
    showNotification('Registro familiar removido.', 'info');
  };

  // CSV Parser Helper
  const parseCSVRows = (csvText: string): string[][] => {
    // Strip UTF-8 Byte Order Mark (BOM) and clean
    const clean = csvText.replace(/^\uFEFF/, '').trim();
    if (!clean) return [];

    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentField = '';
    let insideQuotes = false;

    // Detect delimiter from first non-empty lines: count ;, ,, and \t
    const sampleLines = clean.split(/\r?\n/).slice(0, 5).join('\n');
    const semicolonCount = (sampleLines.match(/;/g) || []).length;
    const commaCount = (sampleLines.match(/,/g) || []).length;
    const tabCount = (sampleLines.match(/\t/g) || []).length;

    let delimiter = ',';
    if (semicolonCount > commaCount && semicolonCount >= tabCount) {
      delimiter = ';';
    } else if (tabCount > commaCount && tabCount > semicolonCount) {
      delimiter = '\t';
    }

    const cleanField = (raw: string): string => {
      let str = raw.trim();
      if ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) {
        str = str.slice(1, -1);
      }
      return str.replace(/""/g, '"').trim();
    };

    for (let i = 0; i < clean.length; i++) {
      const char = clean[i];
      const nextChar = clean[i + 1];

      if (insideQuotes) {
        if (char === '"' && nextChar === '"') {
          currentField += '"';
          i++;
        } else if (char === '"') {
          insideQuotes = false;
        } else {
          currentField += char;
        }
      } else {
        if (char === '"') {
          insideQuotes = true;
        } else if (char === delimiter) {
          currentRow.push(cleanField(currentField));
          currentField = '';
        } else if (char === '\n' || (char === '\r' && nextChar === '\n')) {
          currentRow.push(cleanField(currentField));
          if (currentRow.some((f) => f.length > 0)) {
            rows.push(currentRow);
          }
          currentRow = [];
          currentField = '';
          if (char === '\r') i++;
        } else if (char === '\r') {
          currentRow.push(cleanField(currentField));
          if (currentRow.some((f) => f.length > 0)) {
            rows.push(currentRow);
          }
          currentRow = [];
          currentField = '';
        } else {
          currentField += char;
        }
      }
    }

    if (currentField || currentRow.length > 0) {
      currentRow.push(cleanField(currentField));
      if (currentRow.some((f) => f.length > 0)) {
        rows.push(currentRow);
      }
    }

    return rows;
  };

  const importCatalogCSV = (csvStr: string): { success: boolean; message: string; count: number } => {
    try {
      const rows = parseCSVRows(csvStr);
      if (rows.length === 0) {
        return { success: false, message: 'Arquivo CSV vazio ou sem dados legíveis.', count: 0 };
      }

      // Normalize headers (lowercase and remove accents)
      const rawHeader = rows[0].map((h) =>
        h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['"]/g, '').trim()
      );

      const findCol = (names: string[]): number => {
        return rawHeader.findIndex((h) => names.some((n) => h === n || h.includes(n)));
      };

      let nameCol = findCol(['nome', 'name', 'termo', 'palavra', 'titulo', 'item', 'personagem', 'designacao', 'rotulo']);
      let hasHeaderRow = true;

      if (nameCol === -1) {
        // Fallback: check if row 0 itself looks like data or user uploaded a single list
        nameCol = 0;
        hasHeaderRow = false;
      }

      const catCol = findCol(['categoria', 'category', 'cat', 'tipo', 'secao']);
      const subCatCol = findCol(['subcategoria', 'subcat', 'sub']);
      const origCol = findCol(['origem', 'perfil', 'linguistica', 'origin', 'cultura']);
      const pronCol = findCol(['pronuncia', 'pronunciation', 'ipa', 'fonetica']);
      const meanCol = findCol(['significado', 'meaning', 'traducao', 'definicao']);
      const statusCol = findCol(['estado', 'status', 'situacao']);
      const favCol = findCol(['favorito', 'fav', 'favorite', 'estrela']);
      const dateCol = findCol(['data', 'created', 'criacao', 'criado']);
      const notesCol = findCol(['notas', 'observacoes', 'observacao', 'notes', 'descricao', 'desc']);

      const newItems: CatalogItem[] = [];
      const startIndex = hasHeaderRow ? 1 : 0;

      for (let r = startIndex; r < rows.length; r++) {
        const row = rows[r];
        if (!row || row.length === 0) continue;
        const rawName = row[nameCol]?.trim();
        if (!rawName) continue;

        let rawCat: any = catCol !== -1 && row[catCol] ? row[catCol].toLowerCase().trim() : 'personagens';
        const validCategories = [
          'personagens',
          'sobrenomes',
          'lugares',
          'nacoes',
          'astronomia',
          'especies',
          'criaturas',
          'organizacoes',
          'religioes',
          'livre',
        ];
        if (!validCategories.includes(rawCat)) {
          // Attempt fuzzy match category
          const found = validCategories.find((c) => rawCat.includes(c) || c.includes(rawCat));
          rawCat = found || 'personagens';
        }

        let rawStatus: any = statusCol !== -1 && row[statusCol] ? row[statusCol].toLowerCase().trim() : 'aprovado';
        if (!['aprovado', 'provisorio', 'arquivado', 'descartado'].includes(rawStatus)) {
          rawStatus = 'aprovado';
        }

        const favVal = favCol !== -1 && row[favCol] ? row[favCol].toLowerCase() : '';
        const isFavorite = favVal.includes('sim') || favVal.includes('true') || favVal.includes('yes') || favVal === '1';

        const item: CatalogItem = {
          id: 'cat_csv_' + Math.random().toString(36).substring(2, 9),
          name: rawName,
          category: rawCat,
          subCategory: subCatCol !== -1 && row[subCatCol] ? row[subCatCol] : 'Importado CSV',
          linguisticOrigin: origCol !== -1 && row[origCol] ? row[origCol] : 'Importação Externa',
          pronunciation: pronCol !== -1 && row[pronCol] ? row[pronCol] : '',
          meaning: meanCol !== -1 && row[meanCol] ? row[meanCol] : '',
          description: '',
          status: rawStatus,
          isFavorite,
          notes: notesCol !== -1 && row[notesCol] ? row[notesCol] : '',
          createdAt: dateCol !== -1 && row[dateCol] ? row[dateCol] : new Date().toISOString(),
          relations: [],
          metadata: {},
        };

        newItems.push(item);
      }

      if (newItems.length === 0) {
        return { success: false, message: 'Nenhum registro válido pôde ser extraído do CSV.', count: 0 };
      }

      setCatalog((prev) => {
        // Merge without duplicate names in same category
        const existingKeys = new Set(prev.map((i) => `${i.name.toLowerCase()}__${i.category}`));
        const toAdd = newItems.filter((i) => !existingKeys.has(`${i.name.toLowerCase()}__${i.category}`));
        return [...toAdd, ...prev];
      });

      showNotification(`${newItems.length} registros importados com sucesso do CSV!`, 'success');
      return {
        success: true,
        message: `${newItems.length} registros foram importados do CSV e adicionados ao catálogo.`,
        count: newItems.length,
      };
    } catch (err: any) {
      console.error('Erro ao importar CSV:', err);
      return { success: false, message: `Erro ao processar CSV: ${err.message}`, count: 0 };
    }
  };

  // Export / Import
  const exportFullJSON = (): string => {
    const backupData = {
      app: 'NOMEN — Laboratório de Nomenclatura',
      universe: 'Criação e Worldbuilding Ficcional',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      profiles,
      catalog,
      planetsSystem,
      families,
    };
    return JSON.stringify(backupData, null, 2);
  };

  const importFullJSON = (jsonStr: string, mode: 'merge' | 'replace'): { success: boolean; message: string } => {
    try {
      const cleanStr = jsonStr.replace(/^\uFEFF/, '').trim();
      
      // Auto-detect if user picked a CSV file instead of JSON!
      if (!cleanStr.startsWith('{') && !cleanStr.startsWith('[')) {
        const csvRes = importCatalogCSV(jsonStr);
        return { success: csvRes.success, message: `Arquivo CSV detectado automaticamente: ${csvRes.message}` };
      }

      const rawParsed = JSON.parse(cleanStr);
      if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
        return { success: false, message: 'Arquivo JSON inválido ou corrompido.' };
      }

      // Support both standalone NOMEN backups and unified Story Codex v2 backups containing `.nomen`
      const data =
        rawParsed.nomen && typeof rawParsed.nomen === 'object' && !Array.isArray(rawParsed.nomen)
          ? rawParsed.nomen
          : rawParsed;

      let nextProfiles: LinguisticProfile[] | undefined;
      let nextCatalog: CatalogItem[] | undefined;
      let nextPlanets: PlanetRecord[] | undefined;
      let nextFamilies: FamilyRegistry[] | undefined;

      if (data.profiles !== undefined && data.profiles !== null) {
        const check = validateProfilesDataset(data.profiles);
        if (!check.valid) return { success: false, message: (check as { valid: false; reason: string }).reason };
        nextProfiles = check.data;
      }
      if (data.catalog !== undefined && data.catalog !== null) {
        const check = validateCatalogDataset(data.catalog);
        if (!check.valid) return { success: false, message: (check as { valid: false; reason: string }).reason };
        nextCatalog = check.data;
      }
      if (data.planetsSystem !== undefined && data.planetsSystem !== null) {
        const check = validatePlanetsDataset(data.planetsSystem);
        if (!check.valid) return { success: false, message: (check as { valid: false; reason: string }).reason };
        nextPlanets = check.data;
      }
      if (data.families !== undefined && data.families !== null) {
        const check = validateFamiliesDataset(data.families);
        if (!check.valid) return { success: false, message: (check as { valid: false; reason: string }).reason };
        nextFamilies = check.data;
      }

      if (!nextProfiles && !nextCatalog && !nextPlanets && !nextFamilies) {
        return {
          success: false,
          message: 'O arquivo não contém nenhum conjunto válido do NOMEN (profiles, catalog, planetsSystem ou families).',
        };
      }

      if (mode === 'replace') {
        if (nextProfiles) setProfiles(nextProfiles);
        if (nextCatalog) setCatalog(nextCatalog);
        if (nextPlanets) setPlanetsSystem(nextPlanets);
        if (nextFamilies) setFamilies(nextFamilies);
        showNotification('Dados importados com substituição completa.', 'success');
        return { success: true, message: 'Importação e substituição realizadas com sucesso!' };
      } else {
        // Merge mode
        if (nextProfiles) {
          setProfiles((prev) => sanitizeHydratedProfiles(mergeById(prev, nextProfiles!)));
        }
        if (nextCatalog) {
          setCatalog((prev) => mergeById(prev, nextCatalog!));
        }
        if (nextPlanets) {
          setPlanetsSystem((prev) => mergePlanetsByOrbit(prev, nextPlanets!));
        }
        if (nextFamilies) {
          setFamilies((prev) => mergeById(prev, nextFamilies!));
        }
        showNotification('Dados importados e mesclados com sucesso.', 'success');
        return { success: true, message: 'Dados mesclados com êxito sem perda de registros!' };
      }
    } catch (err: any) {
      return { success: false, message: `Erro ao analisar JSON: ${err.message}` };
    }
  };

  const exportCatalogCSV = (): string => {
    if (catalog.length === 0) return '';
    const headers = ['Nome', 'Categoria', 'Subcategoria', 'Origem Linguística', 'Pronúncia', 'Significado', 'Estado', 'Favorito', 'Data Criação', 'Notas'];
    const rows = catalog.map((item) => [
      `"${item.name.replace(/"/g, '""')}"`,
      `"${item.category}"`,
      `"${(item.subCategory || '').replace(/"/g, '""')}"`,
      `"${(item.linguisticOrigin || '').replace(/"/g, '""')}"`,
      `"${(item.pronunciation || '').replace(/"/g, '""')}"`,
      `"${(item.meaning || '').replace(/"/g, '""')}"`,
      `"${item.status}"`,
      item.isFavorite ? 'Sim' : 'Não',
      `"${item.createdAt}"`,
      `"${(item.notes || '').replace(/"/g, '""')}"`,
    ]);
    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  };

  return (
    <NomenContext.Provider
      value={{
        activeSection,
        setActiveSection,
        profiles,
        addProfile,
        updateProfile,
        deleteProfile,
        duplicateProfile,
        toggleFavoriteProfile,
        importProfiles,
        catalog,
        addToCatalog,
        updateCatalogItem,
        deleteCatalogItem,
        toggleFavoriteCatalogItem,
        setCatalogItemStatus,
        addCatalogRelation,
        removeCatalogRelation,
        planetsSystem,
        updatePlanet,
        resetPlanetsSystem,
        families,
        addFamily,
        updateFamily,
        deleteFamily,
        exportFullJSON,
        importFullJSON,
        exportCatalogCSV,
        importCatalogCSV,
        notification,
        showNotification,
        onRegisterToCodex,
      }}
    >
      {children}
    </NomenContext.Provider>
  );
};

export const useNomen = () => {
  const context = useContext(NomenContext);
  if (!context) {
    throw new Error('useNomen must be used within a NomenProvider');
  }
  return context;
};
