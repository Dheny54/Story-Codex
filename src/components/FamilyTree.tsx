import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  GitFork,
  Plus,
  ExternalLink,
  Heart,
  Shield,
  Crown,
  Trash2,
  UserPlus,
  ArrowUp,
  ArrowDown,
  ChevronRight,
  Sparkles,
  Info,
  X,
  Edit2,
  Check,
  Network
} from 'lucide-react';
import { Entity, Relation } from '../types/codex';
import { GenealogicalCanvas } from './GenealogicalCanvas';
import { ModalPortal } from './ModalPortal';

interface FamilyTreeProps {
  projectId?: string;
  entities: Entity[];
  relations: Relation[];
  isAuthorMode?: boolean;
  readOnly?: boolean;
  onOpenEntity: (entityId: string) => void;
  onSaveRelation: (relation: Relation) => void;
  onDeleteRelation?: (relationId: string) => void;
  onCreateCharacter?: () => void;
}

type KinshipCategory = 'pais' | 'conjuges' | 'irmaos' | 'filhos' | 'outros';

interface ClassifiedRelative {
  relation: Relation;
  relative: Entity;
  category: KinshipCategory;
  roleLabel: string;
  isSource: boolean;
}

export const FamilyTree: React.FC<FamilyTreeProps> = ({
  projectId = 'proj_default',
  entities = [],
  relations = [],
  isAuthorMode = true,
  readOnly = false,
  onOpenEntity,
  onSaveRelation,
  onDeleteRelation,
  onCreateCharacter
}) => {
  const effectiveAuthorMode = isAuthorMode && !readOnly;
  // Characters only
  const characters = useMemo(
    () => (entities || []).filter((e) => e.type === 'personagem'),
    [entities]
  );

  const [selectedCharacterId, setSelectedCharacterId] = useState<string>(
    () => characters[0]?.id || ''
  );

  // View mode: 'map' (interactive 2D canvas) vs 'focus' (centralized dynasty tier view)
  const [familyViewMode, setFamilyViewMode] = useState<'map' | 'focus'>('map');

  // Modal to add new family link
  const [modalOpen, setModalOpen] = useState(false);
  const [newRelativeId, setNewRelativeId] = useState('');
  const [newKinshipType, setNewKinshipType] = useState<
    'pai' | 'mae' | 'filho' | 'filha' | 'irmao' | 'irma' | 'conjuge' | 'ancestral' | 'outro'
  >('pai');
  const [newRelDesc, setNewRelDesc] = useState('');
  const [newRelStatus, setNewRelStatus] = useState<'ativo' | 'rompido' | 'historico' | 'secreto'>('ativo');

  // Edit Existing Kinship Relation Fields State
  const [editingRelation, setEditingRelation] = useState<Relation | null>(null);
  const [editRelativeName, setEditRelativeName] = useState<string>('');
  const [editKinshipType, setEditKinshipType] = useState<string>('parentesco');
  const [editRelDesc, setEditRelDesc] = useState<string>('');
  const [editRelStatus, setEditRelStatus] = useState<'ativo' | 'rompido' | 'historico' | 'secreto'>('ativo');
  const [editRelIntensity, setEditRelIntensity] = useState<number>(3);
  const [editRelIsSecret, setEditRelIsSecret] = useState<boolean>(false);

  const handleOpenEditKinship = (rel: Relation, relativeName: string) => {
    setEditingRelation(rel);
    setEditRelativeName(relativeName);
    setEditKinshipType(rel.type || 'parentesco');
    setEditRelDesc(rel.description || '');
    setEditRelStatus((rel.status as any) || 'ativo');
    setEditRelIntensity(rel.intensity ?? 3);
    setEditRelIsSecret(Boolean(rel.isSecret));
  };

  const handleSaveEditedKinship = () => {
    if (!editingRelation) return;
    const updated: Relation = {
      ...editingRelation,
      type: editKinshipType,
      description: editRelDesc,
      status: editRelStatus as any,
      intensity: editRelIntensity,
      isSecret: editRelIsSecret
    };
    onSaveRelation(updated);
    setEditingRelation(null);
  };

  // Search filter for character selector
  const [searchTerm, setSearchTerm] = useState('');

  // Keep selected character synchronized when characters list loads or updates
  useEffect(() => {
    if (characters.length > 0) {
      if (!selectedCharacterId || !characters.some((c) => c.id === selectedCharacterId)) {
        setSelectedCharacterId(characters[0].id);
      }
    }
  }, [characters, selectedCharacterId]);

  const entityMap = useMemo(() => {
    const map = new Map<string, Entity>();
    (entities || []).forEach((e) => map.set(e.id, e));
    return map;
  }, [entities]);

  const currentCharacter = entityMap.get(selectedCharacterId) || characters[0];

  // Helper to categorize kinship
  const classifyRelation = (rel: Relation, currentId: string): ClassifiedRelative | null => {
    const otherId = rel.sourceEntityId === currentId ? rel.targetEntityId : rel.sourceEntityId;
    const relative = entityMap.get(otherId);
    if (!relative) return null;

    const isSource = rel.sourceEntityId === currentId;
    const typeLower = (rel.type || '').toLowerCase();
    const descLower = (rel.description || '').toLowerCase();
    const combined = `${typeLower} ${descLower}`;

    let category: KinshipCategory = 'outros';
    let roleLabel = rel.type || 'Familiar';

    // Check ancestors / parents
    if (
      typeLower.includes('pai') ||
      typeLower.includes('mãe') ||
      typeLower.includes('mae') ||
      typeLower.includes('ancestral') ||
      typeLower.includes('avô') ||
      typeLower.includes('avó') ||
      typeLower.includes('avo') ||
      typeLower.includes('tutor') ||
      typeLower.includes('progenitor')
    ) {
      if (isSource) {
        // Source says "pai de target" -> target is child, source is parent
        category = 'filhos';
        roleLabel = typeLower.includes('mãe') || typeLower.includes('mae') ? 'Filha / Descendente' : 'Filho(a)';
      } else {
        category = 'pais';
        roleLabel = typeLower.includes('mãe') || typeLower.includes('mae') ? 'Mãe / Matriarca' : 'Pai / Patriarca';
      }
    }
    // Check spouses / romances / marriages
    else if (
      typeLower.includes('casam') ||
      typeLower.includes('cônjuge') ||
      typeLower.includes('conjuge') ||
      typeLower.includes('espos') ||
      typeLower.includes('marid') ||
      typeLower.includes('romance') ||
      typeLower.includes('noiv') ||
      typeLower.includes('parceir')
    ) {
      category = 'conjuges';
      roleLabel = typeLower.includes('casam') ? 'Cônjuge (Casamento)' : 'Parceiro(a) / Romance';
    }
    // Check siblings
    else if (
      typeLower.includes('irmã') ||
      typeLower.includes('irma') ||
      typeLower.includes('irmão') ||
      typeLower.includes('irmao') ||
      typeLower.includes('primo') ||
      typeLower.includes('prima') ||
      typeLower.includes('gême') ||
      typeLower.includes('geme')
    ) {
      category = 'irmaos';
      roleLabel = typeLower.includes('irmã') || typeLower.includes('irmao') ? 'Irmão / Irmã' : 'Parente Colateral';
    }
    // Check children / descendants
    else if (
      typeLower.includes('filh') ||
      typeLower.includes('herdeir') ||
      typeLower.includes('neto') ||
      typeLower.includes('neta') ||
      typeLower.includes('descendente')
    ) {
      if (isSource) {
        category = 'pais';
        roleLabel = 'Pai / Mãe (Progenitor)';
      } else {
        category = 'filhos';
        roleLabel = typeLower.includes('herdeir') ? 'Herdeiro(a)' : 'Filho(a)';
      }
    }
    // General family or clan
    else if (
      typeLower.includes('famí') ||
      typeLower.includes('fami') ||
      typeLower.includes('dinastia') ||
      typeLower.includes('clã') ||
      typeLower.includes('cla') ||
      typeLower.includes('sangue') ||
      combined.includes('irmãos') ||
      combined.includes('família')
    ) {
      category = 'outros';
      roleLabel = rel.type || 'Membro do Clã / Dinastia';
    } else {
      // Non-family relation
      return null;
    }

    return {
      relation: rel,
      relative,
      category,
      roleLabel,
      isSource
    };
  };

  // Filter family relations for current selected character (hiding secrets in reader mode)
  const classifiedRelatives = useMemo(() => {
    if (!currentCharacter) return [];

    const list: ClassifiedRelative[] = [];
    (relations || []).forEach((rel) => {
      // In Reader Mode, hide author secrets!
      if (!effectiveAuthorMode && (rel.isSecret || rel.status === 'secreto' || rel.status === 'oculto')) {
        return;
      }
      if (rel.sourceEntityId === currentCharacter.id || rel.targetEntityId === currentCharacter.id) {
        const classified = classifyRelation(rel, currentCharacter.id);
        if (classified) {
          list.push(classified);
        }
      }
    });
    return list;
  }, [relations, currentCharacter, entityMap, effectiveAuthorMode]);

  // Group by generation tiers
  const ancestors = classifiedRelatives.filter((r) => r.category === 'pais');
  const spouses = classifiedRelatives.filter((r) => r.category === 'conjuges');
  const siblings = classifiedRelatives.filter((r) => r.category === 'irmaos');
  const descendants = classifiedRelatives.filter((r) => r.category === 'filhos');
  const others = classifiedRelatives.filter((r) => r.category === 'outros');

  // Filtered character list for dropdown search
  const filteredCharacters = useMemo(() => {
    if (!searchTerm) return characters;
    return characters.filter(
      (c) =>
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.subtitle && c.subtitle.toLowerCase().includes(searchTerm.toLowerCase()))
    );
  }, [characters, searchTerm]);

  // Handle creating a new family relationship
  const handleCreateFamilyLink = () => {
    if (!currentCharacter || !newRelativeId) return;
    if (newRelativeId === currentCharacter.id) {
      alert('Não é possível criar um parentesco com o próprio personagem.');
      return;
    }

    let typeStr = 'família';
    let isCurrentSource = true;

    switch (newKinshipType) {
      case 'pai':
        typeStr = 'pai';
        isCurrentSource = false; // relative is source (pai de current)
        break;
      case 'mae':
        typeStr = 'mãe';
        isCurrentSource = false; // relative is source (mãe de current)
        break;
      case 'filho':
      case 'filha':
        typeStr = 'filho(a)';
        isCurrentSource = true; // current is source (pai/mãe do target)
        break;
      case 'irmao':
      case 'irma':
        typeStr = 'irmão / irmã';
        isCurrentSource = true;
        break;
      case 'conjuge':
        typeStr = 'casamento / cônjuge';
        isCurrentSource = true;
        break;
      case 'ancestral':
        typeStr = 'ancestral dinástico';
        isCurrentSource = false;
        break;
      default:
        typeStr = 'laço familiar';
        isCurrentSource = true;
    }

    const newRel: Relation = {
      id: `rel_fam_${Date.now()}`,
      projectId: currentCharacter.projectId || projectId || 'proj_default',
      sourceEntityId: isCurrentSource ? currentCharacter.id : newRelativeId,
      targetEntityId: isCurrentSource ? newRelativeId : currentCharacter.id,
      type: typeStr,
      description: newRelDesc.trim() || `Laço familiar de ${typeStr} estabelecido entre os personagens.`,
      status: newRelStatus
    };

    onSaveRelation(newRel);
    setModalOpen(false);
    setNewRelDesc('');
    setNewRelativeId('');
  };

  // Render a character card in the tree
  const renderRelativeCard = (item: ClassifiedRelative) => {
    const { relative, roleLabel, relation } = item;

    return (
      <div
        key={relation.id}
        className="codex-card group relative p-3.5 rounded-xl border hover:border-[var(--accent)] transition-all flex flex-col justify-between"
      >
        <div className="flex items-start gap-3">
          {relative.image ? (
            <img
              src={relative.image}
              alt={relative.name}
              className="w-12 h-14 object-cover rounded-md border border-[var(--border-color)] shrink-0"
            />
          ) : (
            <div className="w-12 h-14 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-xs font-bold uppercase font-mono text-[var(--text-muted)] shrink-0">
              {relative.name.slice(0, 2)}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-mono uppercase font-bold tracking-wider text-[var(--accent)] truncate">
                {roleLabel}
              </span>
              {relation.status && relation.status !== 'ativo' && (
                <span
                  className="text-[9px] font-mono px-1.5 py-0.2 rounded border"
                  style={{
                    backgroundColor: 'var(--semantic-warn-bg)',
                    color: 'var(--semantic-warn-fg)',
                    borderColor: 'var(--semantic-warn-border)',
                  }}
                >
                  {relation.status}
                </span>
              )}
            </div>
            <h4
              onClick={() => onOpenEntity(relative.id)}
              className="font-bold text-xs text-[var(--text-primary)] hover:underline cursor-pointer truncate mt-0.5"
              title={relative.name}
            >
              {relative.name}
            </h4>
            {relative.subtitle && (
              <p className="text-[10px] text-[var(--text-muted)] truncate">{relative.subtitle}</p>
            )}
          </div>
        </div>

        {relation.description && (
          <p className="text-[11px] text-[var(--text-secondary)] mt-2 line-clamp-2 italic bg-[var(--bg-secondary)] p-1.5 rounded text-left">
            "{relation.description}"
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2.5 mt-2 border-t border-[var(--border-color)]/60 text-[10px]">
          <button
            type="button"
            onClick={() => setSelectedCharacterId(relative.id)}
            className="text-[var(--accent)] font-semibold hover:underline flex items-center gap-1 cursor-pointer"
            title="Centrar árvore neste personagem"
          >
            <GitFork size={11} />
            <span>Focar Árvore</span>
          </button>

          <div className="flex items-center gap-1.5">
            {!readOnly && (
              <button
                type="button"
                onClick={() => handleOpenEditKinship(relation, relative.name)}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                title="Editar campos e detalhes deste parentesco"
              >
                <Edit2 size={12} />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenEntity(relative.id)}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              title="Ver ficha completa"
            >
              <ExternalLink size={12} />
            </button>
            {!readOnly && onDeleteRelation && (
              <button
                type="button"
                onClick={() => onDeleteRelation(relation.id)}
                className="p-1 rounded text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                title="Excluir este parentesco"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  if (characters.length === 0) {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-muted)]">
          <Users size={28} />
        </div>
        <h2 className="text-lg font-bold text-[var(--text-primary)] codex-theme-heading">Nenhum Personagem Cadastrado</h2>
        <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
          Para mapear árvores genealógicas e linhagens dinásticas, cadastre ao menos um personagem no seu universo.
        </p>
        {!readOnly && onCreateCharacter && (
          <button
            onClick={onCreateCharacter}
            className="inline-flex items-center gap-2 px-4 py-2 codex-btn-primary text-xs cursor-pointer"
          >
            <UserPlus size={15} />
            <span>Criar Primeiro Personagem</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="p-2.5 sm:p-6 max-w-7xl mx-auto space-y-3 sm:space-y-6">
      {/* Top Header & Character Navigator */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-4 border-b border-[var(--border-color)] pb-3 sm:pb-4">
        <div>
          <div className="hidden sm:flex text-[11px] font-mono text-[var(--text-muted)] uppercase tracking-wider items-center gap-1.5">
            <Shield size={13} className="text-[var(--accent)]" />
            <span>Genealogia & Dinastias</span>
          </div>
          <h1 className="text-lg sm:text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2 mt-0.5 codex-theme-heading">
            <GitFork size={20} className="text-[var(--text-primary)] sm:w-[22px] sm:h-[22px]" />
            <span>Árvore Genealógica</span>
          </h1>
        </div>

        {/* Controls: Mode Switcher, Focus Switcher & Add Kinship */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* View Modes Switcher: Canvas 2D vs Focus */}
          <div className="flex flex-wrap items-center bg-[var(--bg-surface)] p-1 rounded-xl border border-[var(--border-color)] text-xs shadow-xs max-w-full">
            <button
              type="button"
              onClick={() => setFamilyViewMode('map')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                familyViewMode === 'map'
                  ? 'codex-btn-primary shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title="Mapa interativo navegável 2D com zoom e arrasto mostrando todos os personagens do universo"
            >
              <Network size={14} className={familyViewMode === 'map' ? '' : 'text-[var(--accent)]'} />
              <span>Mapa Genealógico (Canvas)</span>
            </button>
            <button
              type="button"
              onClick={() => setFamilyViewMode('focus')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                familyViewMode === 'focus'
                  ? 'codex-btn-primary shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title="Visão detalhada por personagem com níveis de ascendentes, cônjuges e descendentes"
            >
              <GitFork size={14} />
              <span>Linhagem Focada</span>
            </button>
          </div>

          {/* Character Selector (in focus mode) */}
          {familyViewMode === 'focus' && (
            <div className="flex items-center gap-2 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-1 px-2.5 text-xs shadow-xs">
              <span className="text-[var(--text-muted)] font-medium text-[11px] hidden sm:inline">Foco:</span>
              <select
                value={selectedCharacterId}
                onChange={(e) => setSelectedCharacterId(e.target.value)}
                className="bg-transparent font-semibold text-[var(--text-primary)] focus:outline-none cursor-pointer text-xs max-w-[200px] truncate"
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 codex-btn-primary text-xs cursor-pointer"
            >
              <Plus size={14} />
              <span>Adicionar Familiar</span>
            </button>
          )}
        </div>
      </div>

      {/* VIEW 1: MAPA GENEALÓGICO NAVEGÁVEL (2D CANVAS) */}
      {familyViewMode === 'map' ? (
        <GenealogicalCanvas
          characters={characters}
          relations={effectiveAuthorMode ? relations : relations.filter((r) => !r.isSecret && r.status !== 'secreto' && r.status !== 'oculto')}
          entityMap={entityMap}
          readOnly={readOnly}
          onOpenEntity={onOpenEntity}
          onOpenAddModal={(targetCharId) => {
            if (readOnly) return;
            if (targetCharId) setSelectedCharacterId(targetCharId);
            setModalOpen(true);
          }}
          onOpenEditKinship={handleOpenEditKinship}
          onDeleteRelation={onDeleteRelation}
          onFocusCharacterInTree={(charId) => {
            setSelectedCharacterId(charId);
            setFamilyViewMode('focus');
          }}
        />
      ) : currentCharacter ? (
        <div className="codex-family-stage space-y-8">
          {/* TIER 1: ANCESTORS & PARENTS (ASCENDÊNCIA) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-1.5">
              <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <ArrowUp size={14} style={{ color: 'var(--graph-parent-color)' }} />
                <span>Ascendentes & Progenitores ({ancestors.length})</span>
              </div>
              <span className="text-[10px] text-[var(--text-muted)] font-mono">Geração Anterior</span>
            </div>

            {ancestors.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)]/50 text-center text-xs text-[var(--text-muted)]">
                Nenhum pai, mãe ou ancestral registrado para {currentCharacter.name}.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {ancestors.map(renderRelativeCard)}
              </div>
            )}
          </section>

          {/* CONNECTOR STEM */}
          <div className="flex justify-center -my-4">
            <div className="w-0.5 h-6" style={{ backgroundColor: 'var(--border-strong)' }} />
          </div>

          {/* TIER 2: CENTRAL FOCUS CHARACTER & SPOUSES & SIBLINGS */}
          <section className="space-y-4">
            <div className="codex-panel p-6 rounded-2xl border-2 border-[var(--accent)] relative overflow-hidden">
              {/* Decorative background glow */}
              <div className="absolute top-0 right-0 w-32 h-32 bg-[var(--accent)]/5 rounded-full blur-2xl pointer-events-none" />

              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 relative z-10">
                {/* Avatar Portrait */}
                {currentCharacter.image ? (
                  <img
                    src={currentCharacter.image}
                    alt={currentCharacter.name}
                    className="w-24 h-32 object-cover rounded-xl border-2 border-[var(--border-color)] shadow-xs shrink-0"
                  />
                ) : (
                  <div className="w-24 h-32 rounded-xl bg-[var(--bg-secondary)] border-2 border-[var(--border-color)] flex items-center justify-center font-bold text-2xl uppercase font-mono text-[var(--text-muted)] shrink-0">
                    {currentCharacter.name.slice(0, 2)}
                  </div>
                )}

                {/* Character Dossier Summary */}
                <div className="flex-1 text-center sm:text-left space-y-2.5">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <span
                      className="text-[10px] font-mono uppercase font-bold tracking-widest px-2.5 py-0.5 rounded-full shadow-2xs flex items-center gap-1"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                      <Crown size={11} />
                      Pilar Foco da Linhagem
                    </span>
                    {currentCharacter.status && (
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-muted)]">
                        {currentCharacter.status}
                      </span>
                    )}
                  </div>

                  <div>
                    <h2 className="text-2xl font-bold text-[var(--text-primary)] codex-theme-heading">
                      {currentCharacter.name}
                    </h2>
                    {currentCharacter.subtitle && (
                      <p className="text-xs text-[var(--text-secondary)] italic mt-0.5">
                        {currentCharacter.subtitle}
                      </p>
                    )}
                  </div>

                  {currentCharacter.tags && currentCharacter.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 justify-center sm:justify-start">
                      {currentCharacter.tags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenEntity(currentCharacter.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-[var(--border-color)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer transition-colors"
                    >
                      <ExternalLink size={12} />
                      <span>Abrir Ficha do Personagem</span>
                    </button>

                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => setModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20 text-xs font-semibold hover:bg-[var(--accent)]/20 cursor-pointer transition-colors"
                      >
                        <Plus size={12} />
                        <span>Conectar Familiar a {currentCharacter.name.split(' ')[0]}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* SIBLINGS & SPOUSES IN THE SAME GENERATIONAL ROW */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Siblings */}
              <div className="codex-panel border rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    <Users size={14} className="text-[var(--accent)]" />
                    <span>Irmãos & Colaterais ({siblings.length})</span>
                  </div>
                  <span className="text-[10px] text-[var(--text-muted)] font-mono">Mesma Geração</span>
                </div>

                {siblings.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                    Nenhum irmão ou primo cadastrado.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {siblings.map(renderRelativeCard)}
                  </div>
                )}
              </div>

              {/* Spouses / Romances */}
              <div className="codex-panel border rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    <Heart size={14} style={{ color: 'var(--graph-spouse-color)' }} />
                    <span>Cônjuges & Romances ({spouses.length})</span>
                  </div>
                  <span className="text-[10px] text-[var(--text-muted)] font-mono">Alianças & Matrimônios</span>
                </div>

                {spouses.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                    Nenhum cônjuge ou parceiro registrado.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {spouses.map(renderRelativeCard)}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* CONNECTOR STEM */}
          <div className="flex justify-center -my-4">
            <div className="w-0.5 h-6" style={{ backgroundColor: 'var(--border-strong)' }} />
          </div>

          {/* TIER 3: DESCENDANTS & CHILDREN (DESCENDÊNCIA) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-1.5">
              <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <ArrowDown size={14} style={{ color: 'var(--semantic-success-fg)' }} />
                <span>Descendentes & Filhos ({descendants.length})</span>
              </div>
              <span className="text-[10px] text-[var(--text-muted)] font-mono">Próxima Geração</span>
            </div>

            {descendants.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)]/50 text-center text-xs text-[var(--text-muted)]">
                Nenhum filho ou herdeiro registrado para {currentCharacter.name}.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {descendants.map(renderRelativeCard)}
              </div>
            )}
          </section>

          {/* TIER 4: OTHER CLAN / DYNASTIC TIES */}
          {others.length > 0 && (
            <section className="space-y-3 border-t border-[var(--border-color)] pt-6">
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-1.5">
                <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <Shield size={14} style={{ color: 'var(--graph-ancestor-color)' }} />
                  <span>Outros Vínculos de Dinastia & Clã ({others.length})</span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {others.map(renderRelativeCard)}
              </div>
            </section>
          )}
        </div>
      ) : null}

      {/* MODAL: ADICIONAR VÍNCULO FAMILIAR */}
      {!readOnly && modalOpen && currentCharacter && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="codex-modal border rounded-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2">
                <GitFork size={18} className="text-[var(--accent)]" />
                <h3 className="text-sm font-bold text-[var(--text-primary)] codex-theme-heading">
                  Novo Vínculo Familiar para {currentCharacter.name}
                </h3>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Relative Selector */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--text-primary)] block">
                  Selecione o Parente (Personagem):
                </label>
                <select
                  value={newRelativeId}
                  onChange={(e) => setNewRelativeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none"
                >
                  <option value="">-- Escolha um personagem --</option>
                  {characters
                    .filter((c) => c.id !== currentCharacter.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.subtitle ? `(${c.subtitle})` : ''}
                      </option>
                    ))}
                </select>
              </div>

              {/* Kinship Type */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--text-primary)] block">
                  Grau de Parentesco em relação a {currentCharacter.name}:
                </label>
                <select
                  value={newKinshipType}
                  onChange={(e) => setNewKinshipType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none"
                >
                  <option value="pai">Pai (Progenitor / Ascendente)</option>
                  <option value="mae">Mãe (Matriarca / Ascendente)</option>
                  <option value="filho">Filho (Descendente / Herdeiro)</option>
                  <option value="filha">Filha (Descendente / Herdeira)</option>
                  <option value="irmao">Irmão (Mesma geração)</option>
                  <option value="irma">Irmã (Mesma geração)</option>
                  <option value="conjuge">Cônjuge / Matrimônio / Casamento</option>
                  <option value="ancestral">Ancestral / Fundador da Linhagem</option>
                  <option value="outro">Outro Laço de Família / Clã</option>
                </select>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--text-primary)] block">
                  Contexto ou Segredo da Relação (Opcional):
                </label>
                <textarea
                  rows={3}
                  value={newRelDesc}
                  onChange={(e) => setNewRelDesc(e.target.value)}
                  placeholder="Ex: Irmãos de sangue separados durante o cerco; ou Casamento arranjado por aliança política..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none resize-none"
                />
              </div>

              {/* Status */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--text-primary)] block">
                  Status do Vínculo:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['ativo', 'rompido', 'historico', 'secreto'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setNewRelStatus(st)}
                      style={
                        newRelStatus === st
                          ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                          : undefined
                      }
                      className={`px-2.5 py-1.5 rounded border text-center capitalize cursor-pointer font-mono text-[11px] transition-colors ${
                        newRelStatus === st
                          ? 'border-[var(--accent)] font-bold'
                          : 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreateFamilyLink}
                disabled={!newRelativeId}
                className="px-4 py-2 codex-btn-primary text-xs cursor-pointer disabled:opacity-40"
              >
                Salvar Vínculo Familiar
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}
      {/* Modal: Editar Parentesco / Relação */}
      {!readOnly && editingRelation && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="codex-modal border rounded-xl p-6 max-w-lg w-full space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2">
                <Edit2 size={18} className="text-[var(--accent)]" />
                <h3 className="text-base font-bold text-[var(--text-primary)] codex-theme-heading">
                  Editar Parentesco: {currentCharacter.name} & {editRelativeName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingRelation(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Kinship Type */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--text-primary)] block">
                  Grau / Relação de Parentesco:
                </label>
                <input
                  type="text"
                  value={editKinshipType}
                  onChange={(e) => setEditKinshipType(e.target.value)}
                  placeholder="Ex: Pai, Irmão Mais Velho, Tia Materna, Cônjuge..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none"
                />
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--text-primary)] block">
                  Descrição, Dinâmica Familiar ou Histórico:
                </label>
                <textarea
                  rows={3}
                  value={editRelDesc}
                  onChange={(e) => setEditRelDesc(e.target.value)}
                  placeholder="Descreva a história desse laço de parentesco..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none resize-none"
                />
              </div>

              {/* Status */}
              <div className="space-y-1.5">
                <label className="font-semibold text-[var(--text-primary)] block">
                  Status do Vínculo:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['ativo', 'rompido', 'historico', 'secreto'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setEditRelStatus(st)}
                      style={
                        editRelStatus === st
                          ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                          : undefined
                      }
                      className={`px-2.5 py-1.5 rounded border text-center capitalize cursor-pointer font-mono text-[11px] transition-colors ${
                        editRelStatus === st
                          ? 'border-[var(--accent)] font-bold'
                          : 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Intensity / Emotional Closeness */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[var(--text-primary)]">
                    Intensidade / Proximidade Afetiva:
                  </label>
                  <span className="font-mono text-[11px] text-[var(--accent)] font-bold">
                    {editRelIntensity} / 5
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={editRelIntensity}
                  onChange={(e) => setEditRelIntensity(Number(e.target.value))}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[var(--text-muted)] font-mono">
                  <span>Distante / Frio</span>
                  <span>Neutro</span>
                  <span>Inseparável / Devoto</span>
                </div>
              </div>

              {/* Secret toggle */}
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editRelIsSecret}
                  onChange={(e) => setEditRelIsSecret(e.target.checked)}
                  className="rounded border-[var(--border-color)] text-[var(--accent)] focus:ring-0 cursor-pointer"
                />
                <span className="text-xs text-[var(--text-primary)]">
                  Marcar parentesco como Segredo do Autor (oculto no modo leitor)
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setEditingRelation(null)}
                className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEditedKinship}
                className="px-4 py-2 codex-btn-primary text-xs cursor-pointer"
              >
                Salvar Alterações
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};

export default FamilyTree;
