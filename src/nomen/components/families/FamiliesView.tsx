import React, { useState } from 'react';
import {
  Shield,
  Plus,
  Search,
  Users,
  Sparkles,
  Edit3,
  Trash2,
  BookmarkCheck,
  FolderPlus,
  Compass,
  Scroll,
  Crown,
  ArrowLeft,
} from 'lucide-react';
import { FamilyRegistry, FamilyType, LinguisticProfile } from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { LinguisticEngine } from '../../engine/linguisticEngine';
import { ModalPortal } from '../../../components/ModalPortal';

const HOUSE_TYPES: { id: FamilyType; label: string; desc: string }[] = [
  { id: 'nobre', label: 'Casa Nobre (Aristocrática)', desc: 'Famílias com títulos de nobreza, feudos, baronias ou assento em conselhos.' },
  { id: 'dinastia', label: 'Dinastia Imperial / Real', desc: 'Casas reinantes ou soberanas que governam ou governaram tronos e coroas.' },
  { id: 'antiga', label: 'Linhagem Antiga / Ancestral', desc: 'Famílias veneráveis cujas raízes remontam aos primeiros tratados e fundações.' },
  { id: 'mercantil', label: 'Casa Mercantil / Comercial', desc: 'Famílias de armadores, grandes comerciantes, banqueiros ou mestres de guildas.' },
  { id: 'militar', label: 'Linhagem Marcial / Ordem de Cavalaria', desc: 'Casas de generais, comandantes, marechais ou ordens bélicas hereditárias.' },
  { id: 'arcana', label: 'Clã Arcano / Erudito', desc: 'Linhagens dedicadas à alta magia, alquimia, astronomia e grandes bibliotecas.' },
  { id: 'sacerdotal', label: 'Família Sacerdotal / Teocrática', desc: 'Linhagens consagradas a templos, ordens místicas e hierarquias espirituais.' },
  { id: 'tribal', label: 'Clã Tribal / Clã Nômade', desc: 'Povos unidos por totens, tradições orais e laços de sangue nas estepes ou desertos.' },
  { id: 'popular', label: 'Família Plebeia / Comum', desc: 'Famílias de cidadãos comuns, agricultores, barqueiros e moradores de cidades.' },
  { id: 'artesa', label: 'Corporação de Ofício / Mestres Artesãos', desc: 'Famílias de forjadores, arquitetos, mestres relojoeiros e construtores navais.' },
  { id: 'maritima', label: 'Linhagem Marítima / Navegadora', desc: 'Capitães de esquadra, cartógrafos oceânicos e exploradores de alto-mar.' },
  { id: 'academica', label: 'Dinastia Acadêmica / Filosófica', desc: 'Famílias de reitores, botânicos, filósofos e cronistas reais.' },
  { id: 'decaida', label: 'Casa Decaída / Empobrecida', desc: 'Antigas casas de prestígio que perderam suas terras, riquezas ou influência.' },
  { id: 'renegada', label: 'Casa Renegada / Exilada', desc: 'Linhagens banidas, proscritas ou juradas fora das leis imperiais.' },
  { id: 'subterranea', label: 'Casa Subterrânea / Mineira', desc: 'Mestres da pedra, guildas das profundezas e clãs dos abismos de minério.' },
  { id: 'feerica', label: 'Linhagem Feérica / Mística', desc: 'Famílias com sangue do Plano das Fadas, élfico, celestial ou dons inatos.' },
  { id: 'arcaica', label: 'Linhagem Arcaica (Origem Desconhecida)', desc: 'Sobrenomes misteriosos que precedem os registros históricos conhecidos.' },
];

export const FamiliesView: React.FC = () => {
  const {
    families,
    addFamily,
    updateFamily,
    deleteFamily,
    profiles,
    addToCatalog,
    catalog,
    setActiveSection,
    showNotification,
  } = useNomen();

  const [search, setSearch] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('todos');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingFamily, setEditingFamily] = useState<FamilyRegistry | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Quick generation popup state
  const [generatingForFamily, setGeneratingForFamily] = useState<FamilyRegistry | null>(null);
  const [familyGeneratedMembers, setFamilyGeneratedMembers] = useState<string[]>([]);

  // Form State
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<FamilyType>('nobre');
  const [formProfileId, setFormProfileId] = useState<string>(profiles[0]?.id || '');
  const [formMotto, setFormMotto] = useState('');
  const [formRegion, setFormRegion] = useState('');
  const [formStatus, setFormStatus] = useState<string>('ativa');
  const [formNotes, setFormNotes] = useState('');

  const filteredFamilies = families.filter((f) => {
    const matchesSearch =
      f.familyName.toLowerCase().includes(search.toLowerCase()) ||
      (f.motto && f.motto.toLowerCase().includes(search.toLowerCase())) ||
      (f.region && f.region.toLowerCase().includes(search.toLowerCase())) ||
      f.notes.toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;
    if (selectedTypeFilter !== 'todos' && f.familyType !== selectedTypeFilter) return false;
    return true;
  });

  const handleOpenCreate = () => {
    setEditingFamily(null);
    setFormName('');
    setFormType('nobre');
    setFormProfileId(profiles[0]?.id || '');
    setFormMotto('');
    setFormRegion('');
    setFormStatus('ativa');
    setFormNotes('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (fam: FamilyRegistry) => {
    setEditingFamily(fam);
    setFormName(fam.familyName);
    setFormType(fam.familyType || 'nobre');
    setFormProfileId(fam.originProfileId);
    setFormMotto(fam.motto || '');
    setFormRegion(fam.region || '');
    setFormStatus(fam.status || 'ativa');
    setFormNotes(fam.notes || '');
    setIsModalOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    if (editingFamily) {
      updateFamily({
        ...editingFamily,
        familyName: formName.trim(),
        familyType: formType,
        originProfileId: formProfileId,
        motto: formMotto.trim(),
        region: formRegion.trim(),
        status: formStatus,
        notes: formNotes.trim(),
        nobleStatus: ['nobre', 'dinastia'].includes(formType),
        phoneticAnchor: formName.slice(0, 4).toLowerCase(),
      });
    } else {
      addFamily({
        familyName: formName.trim(),
        familyType: formType,
        originProfileId: formProfileId,
        motto: formMotto.trim(),
        region: formRegion.trim(),
        status: formStatus,
        notes: formNotes.trim(),
        nobleStatus: ['nobre', 'dinastia'].includes(formType),
        phoneticAnchor: formName.slice(0, 4).toLowerCase(),
      });
    }

    setIsModalOpen(false);
  };

  const handleSaveToCatalog = (fam: FamilyRegistry) => {
    const isAlready = catalog.some(
      (c) => c.name.toLowerCase() === fam.familyName.toLowerCase() && c.category === 'sobrenomes'
    );
    if (isAlready) {
      showNotification(`"${fam.familyName}" já consta no catálogo.`, 'info');
      return;
    }

    addToCatalog({
      name: fam.familyName,
      category: 'sobrenomes',
      subCategory: HOUSE_TYPES.find((t) => t.id === fam.familyType)?.label || 'Família',
      linguisticOrigin: profiles.find((p) => p.id === fam.originProfileId)?.name || fam.originProfileId,
      profileId: fam.originProfileId,
      pronunciation: `[${fam.familyName.toLowerCase()}]`,
      meaning: fam.motto ? `Lema da casa: "${fam.motto}"` : `Linhagem ${fam.familyType}`,
      description: `Sede: ${fam.region || 'Não especificada'} · Estado: ${fam.status || 'Ativa'}. ${fam.notes}`,
      status: 'aprovado',
      isFavorite: true,
      notes: fam.notes,
      relations: [],
      metadata: { ...fam },
    });
  };

  const handleGenerateFamilyMembers = (fam: FamilyRegistry) => {
    const prof = profiles.find((p) => p.id === fam.originProfileId) || profiles[0];
    if (!prof) {
      showNotification('Crie ao menos um perfil linguístico antes de gerar membros para esta casa.', 'info');
      return;
    }
    const generated = LinguisticEngine.generateNames('personagens', prof, {
      count: 5,
      profileId: prof.id,
      length: 'medio',
      sonority: 'todas',
      structure: 'todas',
      requiredLetters: '',
      excludedLetters: '',
      letterPreference: 'balanceada',
      syllableCount: 'qualquer',
      customPrefix: '',
      customSuffix: '',
      subCategory: 'Nome Individual',
      characterGender: 'qualquer',
    }, profiles);

    const fullMembers = generated.map((g) => `${g.name} ${fam.familyName}`);
    setFamilyGeneratedMembers(fullMembers);
    setGeneratingForFamily(fam);
  };

  const handleSaveMemberToCatalog = (memberName: string, fam: FamilyRegistry) => {
    addToCatalog({
      name: memberName,
      category: 'personagens',
      subCategory: 'Membro da Família',
      linguisticOrigin: profiles.find((p) => p.id === fam.originProfileId)?.name || fam.originProfileId,
      profileId: fam.originProfileId,
      pronunciation: '',
      meaning: `Membro da ${fam.familyName} (${fam.familyType})`,
      description: `Linhagem sediada em ${fam.region || 'Região ancestral'}.`,
      status: 'aprovado',
      isFavorite: false,
      notes: fam.notes,
      relations: [
        {
          id: 'rel_' + Math.random().toString(36).substring(2, 9),
          targetId: fam.id,
          targetName: fam.familyName,
          targetCategory: 'sobrenomes',
          relationType: 'Pertence à casa',
        },
      ],
    });
  };

  return (
    <div className="space-y-6">
      {/* Botão de Retorno e Breadcrumbs */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveSection('gerador')}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)] hover:border-[var(--border-strong)] transition-all shadow-xs cursor-pointer"
          title="Retornar à visão geral das categorias"
        >
          <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          <span>← Voltar às Categorias</span>
        </button>

        <div className="text-xs text-[var(--text-muted)] hidden sm:flex items-center gap-1.5 font-mono">
          <span className="cursor-pointer hover:text-[var(--text-primary)]" onClick={() => setActiveSection('gerador')}>NOMEN</span>
          <span>/</span>
          <span>Ferramentas</span>
          <span>/</span>
          <span className="text-[var(--text-primary)] font-semibold">Casas e Famílias</span>
        </div>
      </div>

      {/* Banner */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-[var(--accent-light)] border border-[var(--border-color)] rounded-lg text-[var(--accent)] shrink-0 mt-0.5">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-medium mb-1" style={{ color: 'var(--accent)' }}>
                <span>ESTRUTURA SOCIAL E GENEALOGIA</span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span>REGISTRO DE CASAS E FAMÍLIAS</span>
              </div>
              <h2 className="text-2xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
                Registro de Casas, Linhagens e Famílias
              </h2>
              <p className="text-sm text-[var(--text-muted)] mt-1 max-w-3xl leading-relaxed">
                Cadastre e desenvolva as grandes casas, dinastias reinantes, clãs tribais, famílias mercantis e linhagens ancestrais do seu universo. Gere membros familiares e sobrenomes coerentes com o perfil linguístico de cada casa.
              </p>
            </div>
          </div>

          <button
            onClick={handleOpenCreate}
            className="codex-btn-primary px-4 py-2.5 text-xs font-semibold rounded-lg shadow-sm transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Casa ou Família</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por nome da casa, lema, região ou notas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md pl-9 pr-3 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
          />
        </div>

        {/* House Type Filter */}
        <div className="flex items-center gap-2">
          <span className="text-[var(--text-muted)]">Tipo:</span>
          <select
            value={selectedTypeFilter}
            onChange={(e) => setSelectedTypeFilter(e.target.value)}
            className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)]"
          >
            <option value="todos">Todos os Tipos ({families.length})</option>
            {HOUSE_TYPES.map((t) => (
              <option key={t.id} value={t.id} className="bg-[var(--bg-surface)]">
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Families Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredFamilies.map((fam) => {
          const typeMeta = HOUSE_TYPES.find((t) => t.id === fam.familyType) || HOUSE_TYPES[0];
          const prof = profiles.find((p) => p.id === fam.originProfileId);

          return (
            <div
              key={fam.id}
              className="codex-card bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 flex flex-col justify-between hover:border-[var(--accent)] transition-all shadow-sm"
            >
              <div>
                {/* Header row */}
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] mb-1">
                      <span className="font-medium uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                        {typeMeta.label}
                      </span>
                      {fam.status && (
                        <>
                          <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                          <span className="font-mono capitalize text-[var(--text-primary)]">{fam.status}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-2xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
                      {fam.familyName}
                    </h3>
                  </div>

                  <span className="px-2 py-0.5 rounded text-[11px] bg-[var(--bg-secondary)] border border-[var(--border-color)] font-mono text-[var(--text-primary)]">
                    {prof?.name || fam.originProfileId}
                  </span>
                </div>

                {/* Motto */}
                {fam.motto && (
                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-primary)] italic font-editorial mb-3 pb-2 border-b border-[var(--border-color)]">
                    <Scroll className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                    <span>"{fam.motto}"</span>
                  </div>
                )}

                {/* Region & Notes */}
                <div className="space-y-1.5 text-xs text-[var(--text-muted)] mb-4">
                  {fam.region && (
                    <div className="flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                      <span>Sede: <strong className="text-[var(--text-primary)] font-normal">{fam.region}</strong></span>
                    </div>
                  )}
                  {fam.notes && (
                    <p className="text-[var(--text-primary)] leading-relaxed text-xs">
                      {fam.notes}
                    </p>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleGenerateFamilyMembers(fam)}
                    className="px-2.5 py-1 text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1 border border-[var(--border-color)]"
                    title="Gerar membros e personagens com o sobrenome desta casa"
                  >
                    <Users className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>Gerar Membros</span>
                  </button>

                  <button
                    onClick={() => handleSaveToCatalog(fam)}
                    className="px-2.5 py-1 text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1 border border-[var(--border-color)]"
                    title="Registrar esta casa no catálogo"
                  >
                    <FolderPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>Salvar no Catálogo</span>
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleOpenEdit(fam)}
                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors"
                    title="Editar informações da casa"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>

                  {deleteConfirmId === fam.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          deleteFamily(fam.id);
                          setDeleteConfirmId(null);
                        }}
                        style={{
                          backgroundColor: 'var(--semantic-danger-bg)',
                          color: 'var(--semantic-danger-fg)',
                          borderColor: 'var(--semantic-danger-border)',
                        }}
                        className="px-2 py-0.5 border rounded text-[11px] font-semibold cursor-pointer"
                      >
                        Sim
                      </button>
                      <button
                        onClick={() => setDeleteConfirmId(null)}
                        className="px-2 py-0.5 bg-[var(--bg-secondary)] text-[var(--text-primary)] rounded text-[11px] cursor-pointer"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeleteConfirmId(fam.id)}
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] hover:bg-[var(--bg-secondary)] rounded transition-colors cursor-pointer"
                      title="Excluir casa"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredFamilies.length === 0 && (
        <div className="codex-panel p-12 text-center bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg space-y-3">
          <Shield className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
          <h4 className="text-base font-semibold text-[var(--text-primary)] codex-theme-heading">
            Nenhuma casa ou família encontrada
          </h4>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
            Utilize o botão acima para registrar dinastias, clãs e linhagens do seu universo.
          </p>
        </div>
      )}

      {/* Generated Members Drawer / Box */}
      {generatingForFamily && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="codex-modal bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider block" style={{ color: 'var(--accent)' }}>
                  MEMBROS GERADOS
                </span>
                <h3 className="text-lg font-semibold text-[var(--text-primary)] codex-theme-heading">
                  Família {generatingForFamily.familyName}
                </h3>
              </div>
              <button
                onClick={() => setGeneratingForFamily(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-[var(--text-muted)]">
              Personagens gerados com o sobrenome <strong className="text-[var(--text-primary)]">{generatingForFamily.familyName}</strong> seguindo a fonética de {generatingForFamily.originProfileId}:
            </p>

            <div className="space-y-2">
              {familyGeneratedMembers.map((member, i) => (
                <div
                  key={i}
                  className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-[var(--text-primary)] codex-theme-heading text-sm">{member}</span>
                  <button
                    onClick={() => handleSaveMemberToCatalog(member, generatingForFamily)}
                    className="px-2.5 py-1 text-[11px] bg-[var(--accent-light)] hover:opacity-90 text-[var(--text-primary)] rounded border border-[var(--border-color)] flex items-center gap-1"
                  >
                    <FolderPlus className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                    <span>Salvar Personagem</span>
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-3 border-t border-[var(--border-color)]">
              <button
                onClick={() => setGeneratingForFamily(null)}
                className="px-4 py-1.5 text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded"
              >
                Concluir
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal: Create or Edit Family */}
      {isModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="codex-modal bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl max-w-lg w-full p-4 sm:p-6 space-y-4 shadow-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <h3 className="text-lg font-semibold text-[var(--text-primary)] codex-theme-heading">
                {editingFamily ? `Editar: ${editingFamily.familyName}` : 'Cadastrar Nova Casa ou Família'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">
                  Nome da Casa / Sobrenome Principal *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Aurelia, Montclair, Drenar, Solarius..."
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Tipo / Estatuto da Casa
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as FamilyType)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {HOUSE_TYPES.map((t) => (
                      <option key={t.id} value={t.id} className="bg-[var(--bg-surface)]">
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Perfil Linguístico
                  </label>
                  <select
                    value={formProfileId}
                    onChange={(e) => setFormProfileId(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {profiles.length === 0 ? (
                      <option value="" className="bg-[var(--bg-surface)]">
                        Nenhum perfil linguístico cadastrado
                      </option>
                    ) : (
                      profiles.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[var(--bg-surface)]">
                          {p.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Lema ou Divisa da Casa (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Virtude nas Alturas..."
                    value={formMotto}
                    onChange={(e) => setFormMotto(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] italic focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Sede / Região Ancestral
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Altos Vales, Baluarte de Ferro..."
                    value={formRegion}
                    onChange={(e) => setFormRegion(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">
                  Estado Atual da Linhagem
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="ativa" className="bg-[var(--bg-surface)]">Ativa / Prosperando</option>
                  <option value="extinta" className="bg-[var(--bg-surface)]">Extinta / Linha Interrompida</option>
                  <option value="exilada" className="bg-[var(--bg-surface)]">Exilada / Despossuída</option>
                  <option value="lendaria" className="bg-[var(--bg-surface)]">Lendária / Mitológica</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">
                  Notas Genealógicas e Históricas
                </label>
                <textarea
                  rows={2}
                  placeholder="Origens, títulos possuídos, alianças ou rivalidades..."
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="codex-btn-primary px-5 py-2 text-xs font-semibold rounded-lg shadow-sm cursor-pointer"
                >
                  {editingFamily ? 'Salvar Alterações' : 'Cadastrar Casa'}
                </button>
              </div>
            </form>
          </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
