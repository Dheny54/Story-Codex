import React, { useState } from 'react';
import { SlidersHorizontal, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  Category,
  GenerationFilterState,
  LinguisticProfile,
  LengthType,
  SonorityType,
  StructureType,
  LetterPreference,
} from '../../types/nomen';

interface FilterPanelProps {
  category: Category;
  filters: GenerationFilterState;
  onChange: (updated: GenerationFilterState) => void;
  profiles: LinguisticProfile[];
  onReset?: () => void;
}

export const FilterPanel: React.FC<FilterPanelProps> = ({
  category,
  filters,
  onChange,
  profiles,
  onReset,
}) => {
  const [expanded, setExpanded] = useState(false);

  const update = <K extends keyof GenerationFilterState>(key: K, value: GenerationFilterState[K]) => {
    onChange({ ...filters, [key]: value });
  };

  const countOptions: (1 | 5 | 10 | 20 | 50)[] = [1, 5, 10, 20, 50];

  const activeProfile = profiles.find((p) => p.id === filters.profileId);
  const profileCustomSonorities = activeProfile?.rules.customSonorities || [];

  return (
    <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-4 mb-6 shadow-xs transition-colors">
      {/* Primary Row: Quantity, Profile, and Quick Toggles */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        {/* Quantity Selector */}
        <div className="md:col-span-3">
          <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Quantidade de nomes
          </label>
          <div className="flex rounded-md bg-[var(--bg-secondary)] p-1 border border-[var(--border-color)]">
            {countOptions.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => update('count', num)}
                className={`flex-1 py-1 text-xs font-medium rounded transition-colors ${
                  filters.count === num
                    ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {num}
              </button>
            ))}
          </div>
        </div>

        {/* Profile Selector */}
        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Perfil Linguístico
          </label>
          <select
            value={filters.profileId}
            onChange={(e) => update('profileId', e.target.value)}
            disabled={profiles.length === 0}
            className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors disabled:opacity-60"
          >
            {profiles.length === 0 ? (
              <option value="" className="bg-[var(--bg-surface)] text-[var(--text-muted)]">
                Nenhum perfil linguístico cadastrado
              </option>
            ) : (
              profiles.map((p) => (
                <option key={p.id} value={p.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                  {p.name} {p.associatedCulture ? `— ${p.associatedCulture.slice(0, 32)}...` : ''}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Sonority selector */}
        <div className="md:col-span-3">
          <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Sonoridade
          </label>
          <select
            value={filters.sonority}
            onChange={(e) => update('sonority', e.target.value as SonorityType)}
            className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-hidden focus:border-[var(--accent)] transition-colors"
          >
            <option value="todas" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Qualquer sonoridade</option>
            <option value="suave" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Suave (melódica, fluida)</option>
            <option value="neutra" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Neutra (equilibrada)</option>
            <option value="marcante" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Marcante (firme, rítmica)</option>
            <option value="aspera" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Áspera (gutural, arcaica)</option>
            {profileCustomSonorities.length > 0 && (
              <optgroup label="Personalizadas do Perfil">
                {profileCustomSonorities.map((cs) => (
                  <option key={cs} value={cs} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    {cs.charAt(0).toUpperCase() + cs.slice(1)} (perfil)
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Advanced Filters Toggle Button */}
        <div className="md:col-span-2 flex items-end justify-end gap-2 pt-5 md:pt-0">
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="w-full py-1.5 px-3 text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] text-[var(--text-primary)] rounded border border-[var(--border-color)] transition-colors flex items-center justify-center gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>{expanded ? 'Menos filtros' : 'Filtros avançados'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expanded Controls: Length, Structure, Syllables, Inclusions/Exclusions, Prefix/Suffix */}
      {expanded && (
        <div className="mt-4 pt-4 border-t border-[var(--border-color)] grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
          {/* Length */}
          <div>
            <label className="block text-[var(--text-muted)] mb-1 font-medium">Comprimento</label>
            <select
              value={filters.length}
              onChange={(e) => update('length', e.target.value as LengthType)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)]"
            >
              <option value="todos" className="bg-[var(--bg-surface)]">Qualquer comprimento</option>
              <option value="curto" className="bg-[var(--bg-surface)]">Curtos (1-2 sílabas)</option>
              <option value="medio" className="bg-[var(--bg-surface)]">Médios (2-3 sílabas)</option>
              <option value="longo" className="bg-[var(--bg-surface)]">Longos (3-5 sílabas)</option>
            </select>
          </div>

          {/* Syllable Structure */}
          <div>
            <label className="block text-[var(--text-muted)] mb-1 font-medium">Estrutura fonética</label>
            <select
              value={filters.structure}
              onChange={(e) => update('structure', e.target.value as StructureType)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)]"
            >
              <option value="todas" className="bg-[var(--bg-surface)]">Qualquer estrutura</option>
              <option value="simples" className="bg-[var(--bg-surface)]">Simples (CV, CVC)</option>
              <option value="complexa" className="bg-[var(--bg-surface)]">Complexa (CCV, CCVC, clusters)</option>
            </select>
          </div>

          {/* Letter Preference */}
          <div>
            <label className="block text-[var(--text-muted)] mb-1 font-medium">Prevalência</label>
            <select
              value={filters.letterPreference}
              onChange={(e) => update('letterPreference', e.target.value as LetterPreference)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)]"
            >
              <option value="balanceada" className="bg-[var(--bg-surface)]">Balanceada</option>
              <option value="vogais" className="bg-[var(--bg-surface)]">Mais vogais e aberturas</option>
              <option value="consoantes" className="bg-[var(--bg-surface)]">Mais consoantes e oclusões</option>
            </select>
          </div>

          {/* Syllables exact */}
          <div>
            <label className="block text-[var(--text-muted)] mb-1 font-medium">Quantidade de sílabas</label>
            <select
              value={filters.syllableCount}
              onChange={(e) => {
                const val = e.target.value === 'qualquer' ? 'qualquer' : parseInt(e.target.value, 10);
                update('syllableCount', val as any);
              }}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)]"
            >
              <option value="qualquer" className="bg-[var(--bg-surface)]">Definido pelo perfil</option>
              <option value="1" className="bg-[var(--bg-surface)]">1 sílaba (monossílabo)</option>
              <option value="2" className="bg-[var(--bg-surface)]">2 sílabas</option>
              <option value="3" className="bg-[var(--bg-surface)]">3 sílabas</option>
              <option value="4" className="bg-[var(--bg-surface)]">4 sílabas</option>
              <option value="5" className="bg-[var(--bg-surface)]">5+ sílabas</option>
            </select>
          </div>

          {/* Required Letters */}
          <div>
            <label className="block text-[var(--text-muted)] mb-1 font-medium">
              Letras que DEVEM estar presentes
            </label>
            <input
              type="text"
              placeholder="Ex: z, th, r (separadas por vírgula)"
              value={filters.requiredLetters}
              onChange={(e) => update('requiredLetters', e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
            />
          </div>

          {/* Excluded Letters */}
          <div>
            <label className="block text-[var(--text-muted)] mb-1 font-medium">
              Letras ou sons a EVITAR
            </label>
            <input
              type="text"
              placeholder="Ex: k, x, w (separadas por vírgula)"
              value={filters.excludedLetters}
              onChange={(e) => update('excludedLetters', e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
            />
          </div>

          {/* Custom Prefix */}
          <div>
            <label className="block text-[var(--text-muted)] mb-1 font-medium">Prefixo fixado</label>
            <input
              type="text"
              placeholder="Ex: Sol-, Kal-, Porto de"
              value={filters.customPrefix}
              onChange={(e) => update('customPrefix', e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
            />
          </div>

          {/* Custom Suffix */}
          <div>
            <label className="block text-[var(--text-muted)] mb-1 font-medium">Sufixo / Terminação fixada</label>
            <input
              type="text"
              placeholder="Ex: -grad, -ael, -nen"
              value={filters.customSuffix}
              onChange={(e) => update('customSuffix', e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
            />
          </div>

          {/* Reset Filters */}
          {onReset && (
            <div className="md:col-span-4 flex justify-end pt-2">
              <button
                type="button"
                onClick={onReset}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xs flex items-center gap-1.5 py-1 px-2.5 hover:bg-[var(--bg-secondary)] rounded transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>Restaurar filtros padrões</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
