import React, { useState } from 'react';
import { X, Plus, Trash2, Save, HelpCircle, Wand2, AlertTriangle } from 'lucide-react';
import {
  Category,
  LinguisticProfile,
  PhoneticRules,
  CustomRule,
} from '../../types/nomen';
import { validateProfileRules } from '../../engine/profileRuleValidator';
import { AiProfileRulesModal } from './AiProfileRulesModal';
import { ModalPortal } from '../../../components/ModalPortal';

interface ProfileEditorModalProps {
  initialProfile?: LinguisticProfile;
  allProfiles?: LinguisticProfile[];
  onCreateNewFromAi?: (profile: LinguisticProfile) => void;
  onSave: (profile: LinguisticProfile) => void;
  onClose: () => void;
}

const ALL_CATEGORIES: { id: Category; label: string }[] = [
  { id: 'personagens', label: 'Personagens' },
  { id: 'sobrenomes', label: 'Sobrenomes' },
  { id: 'lugares', label: 'Lugares' },
  { id: 'nacoes', label: 'Nações e Regiões' },
  { id: 'astronomia', label: 'Astronomia' },
  { id: 'especies', label: 'Espécies' },
  { id: 'criaturas', label: 'Criaturas' },
  { id: 'organizacoes', label: 'Organizações' },
  { id: 'religioes', label: 'Religiões' },
  { id: 'livre', label: 'Criação Livre' },
];

export const ProfileEditorModal: React.FC<ProfileEditorModalProps> = ({
  initialProfile,
  allProfiles,
  onCreateNewFromAi,
  onSave,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'geral' | 'fonetica' | 'regras' | 'exemplos'>('geral');
  const [showAiBuilder, setShowAiBuilder] = useState(false);
  const [saveValidationErrors, setSaveValidationErrors] = useState<string[]>([]);

  // Local state form
  const [name, setName] = useState(initialProfile?.name || '');
  const [alternativeName, setAlternativeName] = useState(initialProfile?.alternativeName || '');
  const [associatedCulture, setAssociatedCulture] = useState(initialProfile?.associatedCulture || '');
  const [description, setDescription] = useState(initialProfile?.description || '');
  const [realInspirations, setRealInspirations] = useState(initialProfile?.realInspirations || '');
  const [influenceDegree, setInfluenceDegree] = useState(initialProfile?.influenceDegree || 75);
  const [fictionalOrigin, setFictionalOrigin] = useState(initialProfile?.fictionalOrigin || '');
  const [evolutionNotes, setEvolutionNotes] = useState(initialProfile?.evolutionNotes || '');
  const [allowedCategories, setAllowedCategories] = useState<Category[]>(
    initialProfile?.allowedCategories || ALL_CATEGORIES.map((c) => c.id)
  );

  // Phonetic Rules
  const [vowelsStr, setVowelsStr] = useState(
    initialProfile?.rules.vowels.join(', ') || 'a, e, i, o, u, y'
  );
  const [forbiddenVowelsStr, setForbiddenVowelsStr] = useState(
    initialProfile?.rules.forbiddenVowels.join(', ') || ''
  );
  const [consonantsStr, setConsonantsStr] = useState(
    initialProfile?.rules.consonants.join(', ') || 'b, d, f, g, k, l, m, n, p, r, s, t, v, z'
  );
  const [forbiddenConsonantsStr, setForbiddenConsonantsStr] = useState(
    initialProfile?.rules.forbiddenConsonants.join(', ') || ''
  );
  const [permittedClustersStr, setPermittedClustersStr] = useState(
    initialProfile?.rules.permittedClusters.join(', ') || 'br, dr, gr, pr, tr, st, sk'
  );
  const [forbiddenClustersStr, setForbiddenClustersStr] = useState(
    initialProfile?.rules.forbiddenClusters.join(', ') || 'zk, tch, kh'
  );
  const [syllableStructuresStr, setSyllableStructuresStr] = useState(
    initialProfile?.rules.syllableStructures.join(', ') || 'CV, CVC, CCV, VC'
  );
  const [minSyllables, setMinSyllables] = useState(initialProfile?.rules.minSyllables || 2);
  const [maxSyllables, setMaxSyllables] = useState(initialProfile?.rules.maxSyllables || 4);
  const [stressPattern, setStressPattern] = useState(initialProfile?.rules.stressPattern || 'paroxitona');
  const [soundTone, setSoundTone] = useState(initialProfile?.rules.soundTone || 'neutra');
  const [allowDoubleLetters, setAllowDoubleLetters] = useState(initialProfile?.rules.allowDoubleLetters ?? true);
  const [allowHyphens, setAllowHyphens] = useState(initialProfile?.rules.allowHyphens ?? false);
  const [allowApostrophes, setAllowApostrophes] = useState(initialProfile?.rules.allowApostrophes ?? false);

  const [prefixesStr, setPrefixesStr] = useState(initialProfile?.rules.prefixes.join(', ') || '');
  const [suffixesStr, setSuffixesStr] = useState(initialProfile?.rules.suffixes.join(', ') || '');
  const [endingsStr, setEndingsStr] = useState(initialProfile?.rules.endings.join(', ') || '');
  const [approvedExamplesStr, setApprovedExamplesStr] = useState(
    initialProfile?.rules.approvedExamples.join(', ') || ''
  );

  // Custom Rules
  const [customRules, setCustomRules] = useState<CustomRule[]>(initialProfile?.customRules || []);
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleDesc, setNewRuleDesc] = useState('');
  const [newRuleType, setNewRuleType] = useState<CustomRule['conditionType']>('no_double_consonants_end');
  const [newRuleValue, setNewRuleValue] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);

  // Custom Sonorities
  const [customSonorities, setCustomSonorities] = useState<string[]>(
    initialProfile?.rules.customSonorities || []
  );
  const [newSonorityInput, setNewSonorityInput] = useState('');

  const handleAddCustomSonority = () => {
    const clean = newSonorityInput.trim().toLowerCase();
    if (!clean) return;
    if (!customSonorities.includes(clean)) {
      const updated = [...customSonorities, clean];
      setCustomSonorities(updated);
      setSoundTone(clean);
    }
    setNewSonorityInput('');
  };

  const handleRemoveCustomSonority = (s: string) => {
    const updated = customSonorities.filter((item) => item !== s);
    setCustomSonorities(updated);
    if (soundTone === s) {
      setSoundTone('neutra');
    }
  };

  const handleAddCustomRule = () => {
    if (!newRuleName.trim()) {
      setRuleError('Por favor, informe um título ou nome para a regra.');
      return;
    }
    setRuleError(null);

    let desc = newRuleDesc.trim();
    if (!desc) {
      if (newRuleType === 'no_double_consonants_end') {
        desc = 'Não permite que nomes terminem com consoantes duplas ou clusters oclusivos no fim.';
      } else if (newRuleType === 'noble_vowel_ending') {
        desc = 'Obriga nomes e títulos de prestígio a terminarem em vogal harmônica.';
      } else if (newRuleType === 'syllable_limit') {
        desc = `Limita o número de sílabas a no máximo ${newRuleValue || '3'}.`;
      } else if (newRuleType === 'forbidden_starts') {
        desc = `Proíbe que palavras comecem com: ${newRuleValue || 'consoantes duras'}.`;
      } else if (newRuleType === 'letter_ban') {
        desc = `Bane estritamente as letras: ${newRuleValue || 'especificadas'}.`;
      } else if (newRuleType === 'category_suffix') {
        desc = `Aplica o sufixo "${newRuleValue || ''}" nas categorias selecionadas.`;
      } else {
        desc = `Padrão regex: ${newRuleValue || 'personalizado'}.`;
      }
    }

    const rule: CustomRule = {
      id: 'cr_' + Math.random().toString(36).substring(2, 9),
      name: newRuleName.trim(),
      description: desc,
      conditionType: newRuleType,
      conditionValue: newRuleValue.trim(),
      affectedCategories: ALL_CATEGORIES.map((c) => c.id),
      priority: customRules.length + 1,
      isActive: true,
    };
    setCustomRules([...customRules, rule]);
    setNewRuleName('');
    setNewRuleDesc('');
    setNewRuleValue('');
  };

  const addRulePreset = (
    name: string,
    type: CustomRule['conditionType'],
    desc: string,
    val = ''
  ) => {
    const rule: CustomRule = {
      id: 'cr_' + Math.random().toString(36).substring(2, 9),
      name,
      description: desc,
      conditionType: type,
      conditionValue: val,
      affectedCategories: ALL_CATEGORIES.map((c) => c.id),
      priority: customRules.length + 1,
      isActive: true,
    };
    setCustomRules((prev) => [...prev, rule]);
    setRuleError(null);
  };

  const handleDeleteCustomRule = (id: string) => {
    setCustomRules(customRules.filter((r) => r.id !== id));
  };

  const handleToggleRuleActive = (id: string) => {
    setCustomRules(
      customRules.map((r) => (r.id === id ? { ...r, isActive: !r.isActive } : r))
    );
  };

  const handleToggleCategory = (cat: Category) => {
    if (allowedCategories.includes(cat)) {
      setAllowedCategories(allowedCategories.filter((c) => c !== cat));
    } else {
      setAllowedCategories([...allowedCategories, cat]);
    }
  };

  const parseList = (str: string): string[] => {
    return str
      .split(',')
      .map((s) => s.trim().normalize('NFC').toLowerCase())
      .filter(Boolean);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const parsedVowels = parseList(vowelsStr);
    const parsedForbiddenVowels = parseList(forbiddenVowelsStr);
    const parsedConsonants = parseList(consonantsStr);
    const parsedForbiddenConsonants = parseList(forbiddenConsonantsStr);

    const preservedPredominantVowels = (initialProfile?.rules.predominantVowels || []).filter(
      (v) => parsedVowels.includes(v) && !parsedForbiddenVowels.includes(v)
    );
    const preservedPredominantConsonants = (initialProfile?.rules.predominantConsonants || []).filter(
      (c) => parsedConsonants.includes(c) && !parsedForbiddenConsonants.includes(c)
    );

    const rules: PhoneticRules = {
      vowels: parsedVowels,
      forbiddenVowels: parsedForbiddenVowels,
      predominantVowels:
        preservedPredominantVowels.length > 0 ? preservedPredominantVowels : parsedVowels.slice(0, 3),
      vowelSequences: initialProfile?.rules.vowelSequences || ['ae', 'au', 'ea'],
      diphthongs: initialProfile?.rules.diphthongs || ['ai', 'ei', 'au'],
      consonants: parsedConsonants,
      forbiddenConsonants: parsedForbiddenConsonants,
      predominantConsonants:
        preservedPredominantConsonants.length > 0
          ? preservedPredominantConsonants
          : parsedConsonants.slice(0, 4),
      permittedClusters: parseList(permittedClustersStr),
      forbiddenClusters: parseList(forbiddenClustersStr),
      syllableStructures: parseList(syllableStructuresStr).map((s) => s.toUpperCase()),
      minSyllables,
      maxSyllables,
      preferredLength: minSyllables <= 2 ? 'curto' : maxSyllables >= 4 ? 'longo' : 'medio',
      stressPattern: stressPattern as any,
      allowDoubleLetters,
      allowHyphens,
      allowApostrophes,
      prefixes: prefixesStr.split(',').map((s) => s.trim().normalize('NFC')).filter(Boolean),
      suffixes: suffixesStr.split(',').map((s) => s.trim().normalize('NFC')).filter(Boolean),
      endings: endingsStr.split(',').map((s) => s.trim().normalize('NFC')).filter(Boolean),
      avoidEndings: initialProfile?.rules.avoidEndings || [],
      soundTone: soundTone as any,
      customSonorities,
      approvedExamples: approvedExamplesStr.split(',').map((s) => s.trim().normalize('NFC')).filter(Boolean),
    };

    const profileToSave: LinguisticProfile = {
      id: initialProfile?.id || 'prof_' + Math.random().toString(36).substring(2, 9),
      name: name.trim(),
      alternativeName: alternativeName.trim(),
      associatedCulture: associatedCulture.trim(),
      description: description.trim(),
      realInspirations: realInspirations.trim(),
      influenceDegree,
      fictionalOrigin: fictionalOrigin.trim(),
      evolutionNotes: evolutionNotes.trim(),
      allowedCategories,
      isPreset: initialProfile?.isPreset || false,
      isFavorite: initialProfile?.isFavorite || false,
      ancestralProfileId: initialProfile?.ancestralProfileId,
      historicalPeriod: initialProfile?.historicalPeriod,
      rules,
      customRules,
    };

    const validation = validateProfileRules(profileToSave);
    if (!validation.valid) {
      setSaveValidationErrors(validation.errors);
      return;
    }
    setSaveValidationErrors([]);

    onSave(profileToSave);
  };

  const applyAiDraftIntoForm = (aiProfile: LinguisticProfile) => {
    setName(aiProfile.name);
    setAlternativeName(aiProfile.alternativeName || '');
    setAssociatedCulture(aiProfile.associatedCulture || '');
    setDescription(aiProfile.description || '');
    setRealInspirations(aiProfile.realInspirations || '');
    setInfluenceDegree(aiProfile.influenceDegree ?? 75);
    setFictionalOrigin(aiProfile.fictionalOrigin || '');
    setEvolutionNotes(aiProfile.evolutionNotes || '');
    setAllowedCategories(aiProfile.allowedCategories || ALL_CATEGORIES.map((c) => c.id));
    setVowelsStr(aiProfile.rules.vowels.join(', '));
    setForbiddenVowelsStr(aiProfile.rules.forbiddenVowels.join(', '));
    setConsonantsStr(aiProfile.rules.consonants.join(', '));
    setForbiddenConsonantsStr(aiProfile.rules.forbiddenConsonants.join(', '));
    setPermittedClustersStr(aiProfile.rules.permittedClusters.join(', '));
    setForbiddenClustersStr(aiProfile.rules.forbiddenClusters.join(', '));
    setSyllableStructuresStr(aiProfile.rules.syllableStructures.join(', '));
    setMinSyllables(aiProfile.rules.minSyllables);
    setMaxSyllables(aiProfile.rules.maxSyllables);
    setStressPattern(aiProfile.rules.stressPattern);
    setSoundTone(aiProfile.rules.soundTone);
    setAllowDoubleLetters(aiProfile.rules.allowDoubleLetters);
    setAllowHyphens(aiProfile.rules.allowHyphens);
    setAllowApostrophes(aiProfile.rules.allowApostrophes);
    setPrefixesStr(aiProfile.rules.prefixes.join(', '));
    setSuffixesStr(aiProfile.rules.suffixes.join(', '));
    setEndingsStr(aiProfile.rules.endings.join(', '));
    setApprovedExamplesStr(aiProfile.rules.approvedExamples.join(', '));
    setCustomRules(aiProfile.customRules || []);
    setSaveValidationErrors([]);
    setShowAiBuilder(false);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden">
      <div className="codex-modal bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl max-w-4xl w-full p-4 sm:p-6 gap-4 shadow-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[min(90dvh,calc(100dvh-2rem))] overflow-hidden min-h-0 flex flex-col">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[var(--border-color)] shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-medium mb-1" style={{ color: 'var(--accent)' }}>
              <span>SISTEMA MODULAR DE IDENTIDADES LINGUÍSTICAS</span>
            </div>
            <h3 className="text-lg sm:text-xl font-semibold text-[var(--text-primary)] codex-theme-heading">
              {initialProfile ? `Editar Perfil: ${initialProfile.name}` : 'Nova Identidade Linguística'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Defina o inventário fonológico, regras silábicas e restrições para geração contínua.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAiBuilder(true)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--accent-light)] hover:opacity-90 text-[var(--text-primary)] border border-[var(--border-strong)] transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Gerar ou evoluir regras com IA e revisar antes de aplicar"
            >
              <Wand2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Criar regras com IA</span>
            </button>
            <button
              onClick={onClose}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {saveValidationErrors.length > 0 && (
          <div
            className="p-3 rounded-lg border text-xs space-y-1 shrink-0"
            style={{
              backgroundColor: 'var(--semantic-danger-bg)',
              borderColor: 'var(--semantic-danger-border)',
              color: 'var(--semantic-danger-fg)',
            }}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Ajuste as inconsistências fonotáticas antes de salvar:</span>
            </div>
            <ul className="list-disc pl-4 space-y-0.5">
              {saveValidationErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex border-b border-[var(--border-color)] text-xs shrink-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('geral')}
            className={`px-3 sm:px-4 py-2 font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'geral'
                ? 'border-[var(--accent)] font-semibold text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            1. Dados Gerais e Cultura
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fonetica')}
            className={`px-3 sm:px-4 py-2 font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'fonetica'
                ? 'border-[var(--accent)] font-semibold text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            2. Inventário Fonético e Estrutura
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('regras')}
            className={`px-3 sm:px-4 py-2 font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'regras'
                ? 'border-[var(--accent)] font-semibold text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            3. Regras Personalizadas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('exemplos')}
            className={`px-3 sm:px-4 py-2 font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'exemplos'
                ? 'border-[var(--accent)] font-semibold text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            4. Prefixos, Sufixos e Exemplos
          </button>
        </div>

        {/* Tab Content (Scrollable) + Pinned Footer */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 pr-1 pb-2">
          {activeTab === 'geral' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Nome da Identidade Linguística *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Solariano, Kaldris, Mirian..."
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] text-sm font-medium focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Autodenominação / Nome Alternativo
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Alto Kaldris, Língua Franca do Sul..."
                    value={alternativeName}
                    onChange={(e) => setAlternativeName(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Cultura, Povo ou Região Associada
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Planaltos centrais, clãs das florestas..."
                    value={associatedCulture}
                    onChange={(e) => setAssociatedCulture(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Idiomas Reais de Inspiração Fonética (Apenas Referência)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Eslavo Antigo, Finlandês, Latim..."
                    value={realInspirations}
                    onChange={(e) => setRealInspirations(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">
                  Grau de Influência Fonética ({influenceDegree}%)
                </label>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={influenceDegree}
                  onChange={(e) => setInfluenceDegree(parseInt(e.target.value, 10))}
                  className="w-full accent-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">Descrição Geral</label>
                <textarea
                  rows={2}
                  placeholder="Resuma a atmosfera, uso e caráter da identidade..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Origem Histórica Ficcional
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Como este idioma surgiu no seu universo ficcional..."
                    value={fictionalOrigin}
                    onChange={(e) => setFictionalOrigin(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Observações sobre Evolução e Mudanças Sonoras
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Como as terminações e consoantes se transformaram ao longo das eras..."
                    value={evolutionNotes}
                    onChange={(e) => setEvolutionNotes(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              {/* Allowed Categories checkboxes */}
              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-2">
                  Categorias em que esta identidade poderá ser utilizada:
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleToggleCategory(cat.id)}
                      className={`px-3 py-1.5 rounded transition-colors ${
                        allowedCategories.includes(cat.id)
                          ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'fonetica' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Vogais Permitidas (separadas por vírgula)
                  </label>
                  <input
                    type="text"
                    value={vowelsStr}
                    onChange={(e) => setVowelsStr(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Vogais Proibidas
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: ä, ö, y..."
                    value={forbiddenVowelsStr}
                    onChange={(e) => setForbiddenVowelsStr(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Consoantes Permitidas (separadas por vírgula)
                  </label>
                  <input
                    type="text"
                    value={consonantsStr}
                    onChange={(e) => setConsonantsStr(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Consoantes Proibidas
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: q, w, x..."
                    value={forbiddenConsonantsStr}
                    onChange={(e) => setForbiddenConsonantsStr(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Encontros Consonantais Permitidos
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: br, dr, st, vr, zn, th..."
                    value={permittedClustersStr}
                    onChange={(e) => setPermittedClustersStr(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Encontros Consonantais Proibidos
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: spr, zk, th..."
                    value={forbiddenClustersStr}
                    onChange={(e) => setForbiddenClustersStr(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Estruturas Silábicas Permitidas (ex: CV, CVC, CCV, VC)
                  </label>
                  <input
                    type="text"
                    value={syllableStructuresStr}
                    onChange={(e) => setSyllableStructuresStr(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {/* Custom Sonorities Builder */}
                <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg space-y-3">
                  <div>
                    <label className="block text-[var(--text-primary)] font-semibold mb-1">
                      Sonoridade Predominante do Perfil
                    </label>
                    <select
                      value={soundTone}
                      onChange={(e) => setSoundTone(e.target.value)}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--accent)]"
                    >
                      <optgroup label="Sonoridades Padrão" className="bg-[var(--bg-surface)]">
                        <option value="suave" className="bg-[var(--bg-surface)]">Suave (melódica, fluida, aberta)</option>
                        <option value="neutra" className="bg-[var(--bg-surface)]">Neutra (equilibrada, flexível)</option>
                        <option value="marcante" className="bg-[var(--bg-surface)]">Marcante (firme, expressiva, oclusiva)</option>
                        <option value="aspera" className="bg-[var(--bg-surface)]">Áspera (gutural, rígida, consonantal)</option>
                      </optgroup>
                      {customSonorities.length > 0 && (
                        <optgroup label="Sonoridades Personalizadas deste Perfil" className="bg-[var(--bg-surface)]">
                          {customSonorities.map((cs) => (
                            <option key={cs} value={cs} className="bg-[var(--bg-surface)]">
                              {cs.charAt(0).toUpperCase() + cs.slice(1)} (personalizada)
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  {/* Add New Custom Sonority */}
                  <div className="pt-2 border-t border-[var(--border-color)]">
                    <span className="text-[11px] font-medium block mb-1.5" style={{ color: 'var(--accent)' }}>
                      + Criar Nova Sonoridade no Perfil:
                    </span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Ex: gutural, sibilante, lírica, sombria, feérica..."
                        value={newSonorityInput}
                        onChange={(e) => setNewSonorityInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomSonority();
                          }
                        }}
                        className="flex-1 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomSonority}
                        className="px-3 py-1.5 text-xs bg-[var(--accent-light)] hover:opacity-90 text-[var(--text-primary)] rounded border border-[var(--border-strong)] transition-colors shrink-0"
                      >
                        + Adicionar
                      </button>
                    </div>

                    {/* Quick sonority presets chips */}
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span className="text-[10px] text-[var(--text-muted)]">Sugestões:</span>
                      {['gutural', 'sibilante', 'lírica', 'sombria', 'ancestral', 'feérica'].map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => {
                            if (!customSonorities.includes(sug)) {
                              setCustomSonorities([...customSonorities, sug]);
                              setSoundTone(sug);
                            }
                          }}
                          className="px-2 py-0.5 text-[10px] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] rounded border border-[var(--border-color)] transition-colors"
                        >
                          +{sug}
                        </button>
                      ))}
                    </div>

                    {/* Active custom sonorities badges */}
                    {customSonorities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {customSonorities.map((cs) => (
                          <span
                            key={cs}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[var(--accent-light)] border border-[var(--border-strong)] text-[var(--text-primary)]"
                          >
                            <span>{cs}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveCustomSonority(cs)}
                              className="text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] ml-0.5 cursor-pointer"
                              title="Remover esta sonoridade"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Padrão de Acentuação Tônica
                  </label>
                  <select
                    value={stressPattern}
                    onChange={(e) => setStressPattern(e.target.value as any)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    <option value="paroxitona" className="bg-[var(--bg-surface)]">Paroxítona (penúltima sílaba)</option>
                    <option value="oxitona" className="bg-[var(--bg-surface)]">Oxítona (última sílaba ou inicial)</option>
                    <option value="proparoxitona" className="bg-[var(--bg-surface)]">Proparoxítona (antepenúltima)</option>
                    <option value="livre" className="bg-[var(--bg-surface)]">Livre / Variável</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">Mín. Sílabas</label>
                    <input
                      type="number"
                      min="1"
                      max="4"
                      value={minSyllables}
                      onChange={(e) => setMinSyllables(parseInt(e.target.value, 10))}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">Máx. Sílabas</label>
                    <input
                      type="number"
                      min="2"
                      max="6"
                      value={maxSyllables}
                      onChange={(e) => setMaxSyllables(parseInt(e.target.value, 10))}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>
              </div>

              {/* Toggles */}
              <div className="flex flex-wrap gap-4 pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={allowDoubleLetters}
                    onChange={(e) => setAllowDoubleLetters(e.target.checked)}
                    className="rounded bg-[var(--bg-secondary)] border-[var(--border-color)] text-[var(--accent)]"
                  />
                  <span>Permitir duplicação de letras (ex: ll, aa, uu)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={allowHyphens}
                    onChange={(e) => setAllowHyphens(e.target.checked)}
                    className="rounded bg-[var(--bg-secondary)] border-[var(--border-color)] text-[var(--accent)]"
                  />
                  <span>Permitir hífens compostos</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={allowApostrophes}
                    onChange={(e) => setAllowApostrophes(e.target.checked)}
                    className="rounded bg-[var(--bg-secondary)] border-[var(--border-color)] text-[var(--accent)]"
                  />
                  <span>Permitir apóstrofos (pausas glotais)</span>
                </label>
              </div>
            </div>
          )}

          {activeTab === 'regras' && (
            <div className="space-y-4">
              {/* Form to add custom rule */}
              <div className="p-4 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)] block">
                    Adicionar Nova Regra Fonológica Personalizada:
                  </span>
                  <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                    {customRules.length} regra(s) ativa(s)
                  </span>
                </div>

                {ruleError && (
                  <div
                    className="p-2 border rounded text-xs"
                    style={{
                      backgroundColor: 'var(--semantic-danger-bg)',
                      borderColor: 'var(--semantic-danger-border)',
                      color: 'var(--semantic-danger-fg)',
                    }}
                  >
                    {ruleError}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Nome / Título da Regra *</label>
                    <input
                      type="text"
                      placeholder="Ex: Terminação Nobre em Vogal"
                      value={newRuleName}
                      onChange={(e) => {
                        setNewRuleName(e.target.value);
                        if (ruleError) setRuleError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomRule();
                        }
                      }}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Tipo de Restrição Fonética</label>
                    <select
                      value={newRuleType}
                      onChange={(e) => setNewRuleType(e.target.value as any)}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="no_double_consonants_end" className="bg-[var(--bg-surface)]">Não terminar em consoante dupla</option>
                      <option value="noble_vowel_ending" className="bg-[var(--bg-surface)]">Nomes nobres devem terminar em vogal</option>
                      <option value="forbidden_starts" className="bg-[var(--bg-surface)]">Restringir letras / consoantes no início</option>
                      <option value="syllable_limit" className="bg-[var(--bg-surface)]">Limitar quantidade máxima de sílabas</option>
                      <option value="letter_ban" className="bg-[var(--bg-surface)]">Banir letras específicas no nome</option>
                      <option value="category_suffix" className="bg-[var(--bg-surface)]">Sufixo fixo obrigatório por categoria</option>
                      <option value="custom_regex" className="bg-[var(--bg-surface)]">Expressão Regular (Regex) personalizada</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Parâmetro ou Valor da Regra (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: k, w, y (para banir) ou -gard (sufixo) ou 3 (sílabas)"
                      value={newRuleValue}
                      onChange={(e) => setNewRuleValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomRule();
                        }
                      }}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] text-xs font-mono focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Descrição / Justificativa Cultural</label>
                    <input
                      type="text"
                      placeholder="Ex: Tradição aristocrática que suaviza nomes formais"
                      value={newRuleDesc}
                      onChange={(e) => setNewRuleDesc(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomRule();
                        }
                      }}
                      className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1">
                  {/* Preset Templates */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-[var(--text-muted)]">Modelos rápidos:</span>
                    <button
                      type="button"
                      onClick={() =>
                        addRulePreset(
                          'Terminação em Vogal para Nobres',
                          'noble_vowel_ending',
                          'Garante sonoridade melódica em títulos e prenomes nobres.'
                        )
                      }
                      className="px-2 py-0.5 text-[10px] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] rounded border border-[var(--border-color)] transition-colors"
                    >
                      + Terminação Vogal
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addRulePreset(
                          'Sem Consoante Dupla Final',
                          'no_double_consonants_end',
                          'Evita finais truncados ou cacófonos no final de palavras.'
                        )
                      }
                      className="px-2 py-0.5 text-[10px] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] rounded border border-[var(--border-color)] transition-colors"
                    >
                      + Sem Consoante Dupla
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addRulePreset(
                          'Banir Letras Ásperas (K, W, Y)',
                          'letter_ban',
                          'Preserva estética românica banindo letras duras.',
                          'k, w, y'
                        )
                      }
                      className="px-2 py-0.5 text-[10px] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] rounded border border-[var(--border-color)] transition-colors"
                    >
                      + Banir K/W/Y
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        addRulePreset(
                          'Máximo de 3 Sílabas',
                          'syllable_limit',
                          'Mantém nomes concisos e mnemônicos.',
                          '3'
                        )
                      }
                      className="px-2 py-0.5 text-[10px] bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] rounded border border-[var(--border-color)] transition-colors"
                    >
                      + Máx 3 Sílabas
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddCustomRule}
                    className="codex-btn-primary w-full sm:w-auto px-4 py-1.5 font-semibold rounded shadow-xs flex items-center justify-center gap-1.5 transition-colors text-xs shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Adicionar Regra</span>
                  </button>
                </div>
              </div>

              {/* Rules List */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block">
                  Regras Cadastradas ({customRules.length}):
                </span>

                {customRules.map((cr) => (
                  <div
                    key={cr.id}
                    className={`p-3 bg-[var(--bg-secondary)] border rounded flex items-center justify-between gap-3 transition-colors ${
                      cr.isActive ? 'border-[var(--border-color)]' : 'border-[var(--border-color)]/40 opacity-60'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-[var(--text-primary)]">{cr.name}</span>
                        <span className="text-[10px] font-mono bg-[var(--accent-light)] px-1.5 py-0.2 rounded border border-[var(--border-strong)] text-[var(--text-primary)]">
                          [{cr.conditionType}]
                        </span>
                        {cr.conditionValue && (
                          <span className="text-[10px] font-mono bg-[var(--bg-surface)] px-1.5 py-0.2 rounded border border-[var(--border-color)] text-[var(--text-secondary)]">
                            Valor: {cr.conditionValue}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">{cr.description || 'Regra ativa no gerador procedimental.'}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleRuleActive(cr.id)}
                        className={`px-2 py-0.5 text-[10px] rounded border transition-colors ${
                          cr.isActive
                            ? ''
                            : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-color)]'
                        }`}
                        style={
                          cr.isActive
                            ? {
                                backgroundColor: 'var(--semantic-success-bg)',
                                color: 'var(--semantic-success-fg)',
                                borderColor: 'var(--semantic-success-border)',
                              }
                            : undefined
                        }
                      >
                        {cr.isActive ? 'Ativa' : 'Inativa'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteCustomRule(cr.id)}
                        className="text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] p-1.5 rounded hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
                        title="Remover regra"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {customRules.length === 0 && (
                  <div className="text-center p-6 bg-[var(--bg-secondary)]/50 border border-[var(--border-color)] rounded text-[var(--text-muted)] italic text-xs">
                    Nenhuma regra personalizada cadastrada ainda. Use o formulário ou os modelos rápidos acima para definir regras fonológicas.
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'exemplos' && (
            <div className="space-y-4">
              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">
                  Prefixos Recorrentes (separados por vírgula)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Val, Aur, Mar, Bel, Zev, Rad..."
                  value={prefixesStr}
                  onChange={(e) => setPrefixesStr(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">
                  Sufixos Recorrentes (separados por vírgula)
                </label>
                <input
                  type="text"
                  placeholder="Ex: mont, court, grad, mir, vyr, nen, la..."
                  value={suffixesStr}
                  onChange={(e) => setSuffixesStr(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">
                  Terminações Características (separadas por vírgula)
                </label>
                <input
                  type="text"
                  placeholder="Ex: el, or, on, ard, val, ov, mir..."
                  value={endingsStr}
                  onChange={(e) => setEndingsStr(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">
                  Exemplos de Nomes Já Aprovados pelo Autor
                </label>
                <textarea
                  rows={3}
                  placeholder="Ex: Aurelian, Mirellia, Elyrion, Thalor, Seren..."
                  value={approvedExamplesStr}
                  onChange={(e) => setApprovedExamplesStr(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          )}
          </div>

          {/* Footer Save Row */}
          <div className="flex items-center justify-between pt-4 border-t border-[var(--border-color)] shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              Cancelar
            </button>

            <button
              type="submit"
              className="codex-btn-primary px-5 py-2 text-xs font-semibold rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Salvar Identidade Linguística</span>
            </button>
          </div>
        </form>
      </div>

      {showAiBuilder && (
        <AiProfileRulesModal
          profiles={
            allProfiles && allProfiles.length > 0
              ? allProfiles
              : initialProfile
              ? [initialProfile]
              : []
          }
          initialMode={initialProfile ? 'modify' : 'new'}
          initialReferenceProfile={initialProfile || null}
          targetEditProfile={initialProfile || null}
          onApplyToExisting={(updated) => applyAiDraftIntoForm(updated)}
          onCreateNewProfile={(created) => {
            if (onCreateNewFromAi) {
              onCreateNewFromAi(created);
              setShowAiBuilder(false);
              onClose();
            } else {
              applyAiDraftIntoForm(created);
            }
          }}
          onClose={() => setShowAiBuilder(false)}
        />
      )}
    </div>
    </ModalPortal>
  );
};
