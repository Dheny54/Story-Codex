import React, { useState } from 'react';
import {
  Globe,
  Compass,
  Sparkles,
  Plus,
  Trash2,
  Save,
  RotateCcw,
  BookOpen,
  Eye,
  Info,
} from 'lucide-react';
import { PlanetRecord, LinguisticProfile } from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { LinguisticEngine } from '../../engine/linguisticEngine';

export const AstronomySystemView: React.FC = () => {
  const { planetsSystem, updatePlanet, resetPlanetsSystem, profiles, addToCatalog, showNotification } = useNomen();
  const [selectedOrbit, setSelectedOrbit] = useState<number>(4); // Orbit 4 is the inhabited world by default
  const [editForm, setEditForm] = useState<PlanetRecord>(() => {
    return planetsSystem.find((p) => p.orbitPosition === 4) || planetsSystem[3];
  });
  const [newCultureName, setNewCultureName] = useState({ culture: '', name: '' });
  const [generatorProfileId, setGeneratorProfileId] = useState<string>(profiles[0]?.id || '');

  React.useEffect(() => {
    const current = planetsSystem.find((p) => p.orbitPosition === selectedOrbit) || planetsSystem[0];
    if (current) {
      setEditForm(JSON.parse(JSON.stringify(current)));
    }
  }, [planetsSystem, selectedOrbit]);

  React.useEffect(() => {
    if (profiles.length === 0) {
      if (generatorProfileId !== '') setGeneratorProfileId('');
      return;
    }
    if (!profiles.some((p) => p.id === generatorProfileId)) {
      setGeneratorProfileId(profiles[0].id);
    }
  }, [profiles, generatorProfileId]);

  // When orbit selection changes
  const handleSelectOrbit = (orbit: number) => {
    setSelectedOrbit(orbit);
    const planet = planetsSystem.find((p) => p.orbitPosition === orbit);
    if (planet) {
      setEditForm(JSON.parse(JSON.stringify(planet)));
    }
  };

  const handleSavePlanet = () => {
    updatePlanet(selectedOrbit, editForm);
    showNotification(`Planeta da órbita ${selectedOrbit} atualizado com sucesso!`, 'success');
  };

  const handleGenerateNameForPlanet = () => {
    const profile = profiles.find((p) => p.id === generatorProfileId) || profiles[0];
    if (!profile) {
      showNotification('Crie ao menos um perfil linguístico para gerar sugestões automáticas.', 'info');
      return;
    }
    const generated = LinguisticEngine.generateNames('astronomia', profile, {
      count: 1,
      profileId: profile.id,
      length: 'medio',
      sonority: 'todas',
      structure: 'todas',
      requiredLetters: '',
      excludedLetters: '',
      letterPreference: 'balanceada',
      syllableCount: 'qualquer',
      customPrefix: '',
      customSuffix: '',
      subCategory: 'Planeta',
    }, profiles);

    if (generated.length > 0) {
      const name = generated[0].name;
      setEditForm((prev) => ({
        ...prev,
        officialName: prev.officialName ? prev.officialName : name,
        traditionalNames: [
          ...prev.traditionalNames,
          { culture: profile.name, name },
        ],
      }));
      showNotification(`Nome gerado "${name}" sugerido a partir de ${profile.name}!`, 'info');
    }
  };

  const handleAddTraditionalName = () => {
    if (!newCultureName.culture.trim() || !newCultureName.name.trim()) return;
    setEditForm((prev) => ({
      ...prev,
      traditionalNames: [...prev.traditionalNames, { ...newCultureName }],
    }));
    setNewCultureName({ culture: '', name: '' });
  };

  const handleRemoveTraditionalName = (index: number) => {
    setEditForm((prev) => ({
      ...prev,
      traditionalNames: prev.traditionalNames.filter((_, i) => i !== index),
    }));
  };

  const handleSaveToCatalog = () => {
    if (!editForm.officialName.trim() && editForm.traditionalNames.length === 0) {
      showNotification('Preencha ao menos o nome oficial ou tradicional antes de salvar no catálogo.', 'error');
      return;
    }

    const primaryName = editForm.officialName || editForm.traditionalNames[0]?.name || `Planeta da Órbita ${editForm.orbitPosition}`;
    addToCatalog({
      name: primaryName,
      category: 'astronomia',
      subCategory: 'Planeta',
      linguisticOrigin: editForm.namingCivilization || 'Astronomia Multidisciplinar',
      pronunciation: '',
      meaning: `Posição orbital: ${editForm.orbitPosition}ª órbita · Estado: ${editForm.habitabilityStatus}`,
      description: editForm.physicalTraits || '',
      status: 'aprovado',
      isFavorite: editForm.orbitPosition === 4,
      notes: `${editForm.historicalNotes || ''} | Nomes tradicionais: ${editForm.traditionalNames.map((t) => `${t.name} (${t.culture})`).join(', ')}`,
      relations: [],
      metadata: { ...editForm },
    });
  };

  return (
    <div className="space-y-6">
      {/* Overview Header */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium mb-1" style={{ color: 'var(--accent)' }}>
              <span>SISTEMA COSMOLÓGICO</span>
              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
              <span>7 PLANETAS CONHECIDOS</span>
            </div>
            <h2 className="text-2xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
              Mapeamento do Sistema Planetário
            </h2>
            <p className="text-sm text-[var(--text-muted)] mt-1 max-w-3xl leading-relaxed">
              O sistema astronômico conhecido é composto por sete planetas orbitando a estrela central. 
              O planeta habitado situa-se na <strong className="text-[var(--text-primary)]">quarta posição orbital</strong>. 
              Registre as diferentes denominações de acordo com as culturas e astrônomos do universo.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={resetPlanetsSystem}
              className="px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded border border-[var(--border-color)] transition-colors flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar Sistema Base</span>
            </button>
          </div>
        </div>
      </div>

      {/* Orbital Graphical Strip */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 overflow-x-auto">
        <div className="text-xs font-medium text-[var(--text-muted)] mb-3 flex items-center justify-between">
          <span>Órbitas Planetárias (Estrela Central à esquerda)</span>
          <span style={{ color: 'var(--accent)' }}>Selecione uma órbita para editar ou nomear</span>
        </div>

        <div className="flex items-center justify-between min-w-[700px] py-4 px-2 relative">
          {/* Central Star representation */}
          <div className="flex flex-col items-center shrink-0 pr-6 border-r border-[var(--border-color)]">
            <div className="w-12 h-12 rounded-full bg-[var(--accent-light)] border-2 border-[var(--accent)] flex items-center justify-center text-[10px] font-bold text-[var(--text-primary)] codex-theme-heading">
              SOL
            </div>
            <span className="text-[10px] mt-2 font-mono" style={{ color: 'var(--accent)' }}>Estrela</span>
          </div>

          {/* 7 Orbital Slots */}
          <div className="flex-1 flex justify-around items-center px-4">
            {planetsSystem.map((planet) => {
              const isSelected = planet.orbitPosition === selectedOrbit;
              const isInhabited = planet.orbitPosition === 4;

              return (
                <button
                  key={planet.orbitPosition}
                  type="button"
                  onClick={() => handleSelectOrbit(planet.orbitPosition)}
                  className={`flex flex-col items-center p-3 rounded-lg transition-all text-center relative group ${
                    isSelected
                      ? 'bg-[var(--accent-light)] border border-[var(--accent)] shadow-sm'
                      : 'hover:bg-[var(--bg-secondary)] border border-transparent'
                  }`}
                >
                  <div className="relative mb-2">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-mono font-medium transition-transform group-hover:scale-105 ${
                        isInhabited
                          ? 'border-2 shadow-sm'
                          : isSelected
                          ? 'bg-[var(--accent)] border-2 border-[var(--accent)] font-bold'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-color)]'
                      }`}
                      style={
                        isInhabited
                          ? {
                              backgroundColor: 'var(--semantic-success-bg)',
                              color: 'var(--semantic-success-fg)',
                              borderColor: 'var(--semantic-success-border)',
                            }
                          : isSelected
                          ? { color: 'var(--accent-contrast)' }
                          : undefined
                      }
                    >
                      {planet.orbitPosition}
                    </div>
                  </div>

                  <span className="text-xs font-medium text-[var(--text-primary)] truncate max-w-[100px]">
                    {planet.officialName || (planet.traditionalNames[0]?.name) || `Órbita ${planet.orbitPosition}`}
                  </span>

                  <span className="text-[10px] text-[var(--text-muted)] mt-0.5">
                    {isInhabited ? 'Habitado' : planet.habitabilityStatus}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Editor & Data Panel for Selected Planet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Form Details */}
        <div className="codex-panel lg:col-span-8 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-[var(--text-primary)] codex-theme-heading">
                Planeta da {selectedOrbit}ª Órbita
                {selectedOrbit === 4 && (
                  <span className="ml-2 text-xs font-normal font-sans" style={{ color: 'var(--semantic-success-fg)' }}>
                    (Mundo Habitado)
                  </span>
                )}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Preencha as informações astronômicas e tradições registradas
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleSavePlanet}
                className="codex-btn-primary px-3.5 py-1.5 text-xs font-semibold rounded transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Alterações</span>
              </button>
              <button
                onClick={handleSaveToCatalog}
                className="px-3.5 py-1.5 text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded transition-colors flex items-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Enviar ao Catálogo</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* Official Name */}
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">
                Nome Oficial (Convenção Científica / Predominante)
              </label>
              <input
                type="text"
                placeholder="Ex: Primus, Solísia, Quartus..."
                value={editForm.officialName}
                onChange={(e) => setEditForm({ ...editForm, officialName: e.target.value })}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* Habitability Status */}
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">
                Estado de Habitabilidade
              </label>
              <select
                value={editForm.habitabilityStatus}
                onChange={(e) => setEditForm({ ...editForm, habitabilityStatus: e.target.value as any })}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="Desconhecido" className="bg-[var(--bg-surface)]">Desconhecido</option>
                <option value="Habitado" className="bg-[var(--bg-surface)]">Habitado</option>
                <option value="Potencialmente Habitável" className="bg-[var(--bg-surface)]">Potencialmente Habitável</option>
                <option value="Hostil" className="bg-[var(--bg-surface)]">Hostil</option>
                <option value="Inabitável" className="bg-[var(--bg-surface)]">Inabitável</option>
              </select>
            </div>

            {/* Naming civilization */}
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">
                Civilização Responsável pela Denominação Oficial
              </label>
              <input
                type="text"
                placeholder="Ex: Observatório Estelar da Costa, Academia Astronômica Central..."
                value={editForm.namingCivilization || ''}
                onChange={(e) => setEditForm({ ...editForm, namingCivilization: e.target.value })}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* Discovery period */}
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">
                Data ou Período da Descoberta
              </label>
              <input
                type="text"
                placeholder="Ex: Era das Brumas, Século IV do Calendário Central..."
                value={editForm.discoveryPeriod || ''}
                onChange={(e) => setEditForm({ ...editForm, discoveryPeriod: e.target.value })}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* Observation method */}
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">
                Método de Observação
              </label>
              <input
                type="text"
                placeholder="Ex: A olho nu, Lunetas astrais, Interferometria mística..."
                value={editForm.observationMethod || ''}
                onChange={(e) => setEditForm({ ...editForm, observationMethod: e.target.value })}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* Physical Traits */}
            <div className="md:col-span-2">
              <label className="block text-[var(--text-muted)] font-medium mb-1">
                Características Físicas Conhecidas
              </label>
              <textarea
                rows={2}
                placeholder="Descreva massa aproximada, presença de anéis, composição atmosférica, cor observada..."
                value={editForm.physicalTraits || ''}
                onChange={(e) => setEditForm({ ...editForm, physicalTraits: e.target.value })}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* Historical Notes */}
            <div className="md:col-span-2">
              <label className="block text-[var(--text-muted)] font-medium mb-1">
                Observações Históricas e Mitológicas
              </label>
              <textarea
                rows={2}
                placeholder="Significados nas lendas, eventos históricos associados aos seus eclipses..."
                value={editForm.historicalNotes || ''}
                onChange={(e) => setEditForm({ ...editForm, historicalNotes: e.target.value })}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Multiple Cultural Names & Generator Assistance */}
        <div className="codex-panel lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)] codex-theme-heading mb-1">
              Denominações Multiculturais
            </h4>
            <p className="text-xs text-[var(--text-muted)] mb-3">
              Um mesmo planeta pode ser conhecido por nomes distintos através das culturas.
            </p>

            {/* Traditional names list */}
            <div className="space-y-2 mb-4 max-h-56 overflow-y-auto pr-1">
              {editForm.traditionalNames.map((tn, idx) => (
                <div
                  key={idx}
                  className="p-2 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-semibold text-[var(--text-primary)]">{tn.name || '(Sem nome definido)'}</span>
                    <span className="text-[11px] ml-1.5 text-[var(--text-muted)]">[{tn.culture}]</span>
                  </div>
                  <button
                    onClick={() => handleRemoveTraditionalName(idx)}
                    className="text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] p-1 cursor-pointer"
                    title="Remover denominação"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}

              {editForm.traditionalNames.length === 0 && (
                <div className="text-xs text-[var(--text-muted)] italic p-3 text-center bg-[var(--bg-secondary)] rounded border border-[var(--border-color)]">
                  Nenhuma denominação tradicional cadastrada para este planeta.
                </div>
              )}
            </div>

            {/* Add manual traditional name */}
            <div className="bg-[var(--bg-secondary)] p-3 rounded border border-[var(--border-color)] space-y-2">
              <span className="text-[11px] font-medium text-[var(--text-muted)] block">Adicionar nome cultural:</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Cultura / Povo"
                  value={newCultureName.culture}
                  onChange={(e) => setNewCultureName({ ...newCultureName, culture: e.target.value })}
                  className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="text"
                  placeholder="Nome atribuído"
                  value={newCultureName.name}
                  onChange={(e) => setNewCultureName({ ...newCultureName, name: e.target.value })}
                  className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <button
                type="button"
                onClick={handleAddTraditionalName}
                disabled={!newCultureName.culture.trim() || !newCultureName.name.trim()}
                className="w-full py-1 text-xs bg-[var(--bg-surface)] hover:bg-[var(--bg-primary)] disabled:opacity-50 text-[var(--text-primary)] border border-[var(--border-color)] rounded transition-colors flex items-center justify-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Adicionar Denominação</span>
              </button>
            </div>
          </div>

          {/* Quick Generate Name for Planet */}
          <div className="pt-3 border-t border-[var(--border-color)]">
            <span className="text-[11px] font-medium block mb-1" style={{ color: 'var(--accent)' }}>
              Gerar sugestão de nome astronômico:
            </span>
            <div className="flex flex-wrap gap-2">
              <select
                value={generatorProfileId}
                onChange={(e) => setGeneratorProfileId(e.target.value)}
                disabled={profiles.length === 0}
                className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2 py-1 text-xs text-[var(--text-primary)] flex-1 focus:outline-none focus:border-[var(--accent)] disabled:opacity-60"
              >
                {profiles.length === 0 ? (
                  <option value="" className="bg-[var(--bg-surface)]">
                    Nenhum perfil cadastrado
                  </option>
                ) : (
                  profiles.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[var(--bg-surface)]">
                      {p.name}
                    </option>
                  ))
                )}
              </select>
              <button
                onClick={handleGenerateNameForPlanet}
                disabled={profiles.length === 0}
                className="px-3 py-1 text-xs bg-[var(--accent-light)] hover:opacity-90 disabled:opacity-50 text-[var(--text-primary)] rounded border border-[var(--border-color)] transition-colors flex items-center gap-1 font-medium cursor-pointer disabled:cursor-not-allowed"
              >
                <Sparkles className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                <span>Sugerir</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
