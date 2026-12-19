import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  computeNextGraphZoom,
  getEntityConnectedRelations,
  isEventInsideGraphOverlay,
  shouldCanvasCaptureWheel,
  shouldCanvasStartPan,
} from '../src/components/RelationGraph';
import {
  ALL_STORY_TOOL_TABS,
  resolveStoryToolTab,
} from '../src/components/StoryToolsView';
import { SIDEBAR_STORY_TOOLS } from '../src/components/Sidebar';
import {
  addWordToCustomDictionary,
  analyzeTextLocally,
  applySpellcheckReplacement,
  buildNonOverlappingHighlightSpans,
  buildUniverseVocabulary,
  checkTextWithExternalGrammarOptIn,
  DEFAULT_SPELLCHECK_SETTINGS,
  filterCustomDictionary,
  findIssueAtOffset,
  findIssueForSelection,
  getIssueUnderlineTone,
  ignoreIssueOccurrencePermanently,
  loadCustomDictionary,
  loadPersistentIgnoredOccurrences,
  loadSpellcheckSettings,
  makeOccurrenceKey,
  reconcileIgnoredOccurrencesOnTextChange,
  removeWordFromCustomDictionary,
  SPELLCHECK_STORAGE_KEYS,
} from '../src/services/spellcheckService';
import { evaluatePortugueseWord } from '../src/utils/ptBrDictionary';
import { NOMEN_STORAGE_KEYS } from '../src/nomen/utils/nomenBackupSync';
import { codexDB } from '../src/db/indexedDB';
import {
  buildProjectBackupBundle,
  createFullProjectZipArchive,
  importProjectBackupFile,
  importProjectBackupJSON,
  importProjectBackupZip,
  validateBackupFileExtensionAndSize,
} from '../src/services/exportService';
import { Entity, Project, Relation, TimelineEvent } from '../src/types/codex';

class MemoryLocalStorage implements Storage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(String(key), String(value));
  }
}

const memoryStorage = new MemoryLocalStorage();
(globalThis as any).localStorage = memoryStorage;

function resetEnvironment(): void {
  memoryStorage.clear();
  codexDB.resetStorageCache();
}

describe('Melhoria 1 — Mapa de Relações: rolagem independente e isolamento de eventos', () => {
  it('1.1 Isola eventos de roda do mouse (wheel) sobre a barra lateral e HUD sem alterar o zoom do grafo', () => {
    const drawerNode = { id: 'inspector-drawer' };
    const cardInsideDrawer = {
      tagName: 'DIV',
      closest: (selector: string) =>
        selector === '[data-graph-overlay="true"]' ? drawerNode : null,
    } as unknown as EventTarget;

    const overlayRootMock = {
      contains: (target: unknown) => target === cardInsideDrawer || target === drawerNode,
    } as unknown as HTMLElement;

    const svgBackgroundTarget = {
      tagName: 'svg',
      closest: () => null,
    } as unknown as EventTarget;

    // Quando o cursor está sobre a lista de relações ou o drawer lateral, o grafo NÃO captura o scroll
    assert.equal(isEventInsideGraphOverlay(cardInsideDrawer, overlayRootMock), true);
    assert.equal(shouldCanvasCaptureWheel(cardInsideDrawer, overlayRootMock), false);

    // Simula tentativa de rolagem na lista lateral: o zoom permanece intacto em 1.0
    let graphZoom = 1.0;
    if (shouldCanvasCaptureWheel(cardInsideDrawer, overlayRootMock)) {
      graphZoom = computeNextGraphZoom(graphZoom, 120);
    }
    assert.equal(graphZoom, 1.0, 'Rolar a lista lateral nunca deve alterar o zoom dos nós do mapa');

    // Quando o cursor está sobre o canvas SVG do mapa, o zoom responde normalmente nos dois sentidos
    assert.equal(shouldCanvasCaptureWheel(svgBackgroundTarget, overlayRootMock), true);
    const zoomedIn = computeNextGraphZoom(1.0, -100);
    const zoomedOut = computeNextGraphZoom(1.0, 100);
    assert.ok(zoomedIn > 1.0, 'Rolar para cima no mapa deve aproximar (zoom in)');
    assert.ok(zoomedOut < 1.0, 'Rolar para baixo no mapa deve afastar (zoom out)');
    assert.equal(computeNextGraphZoom(3.5, -100), 3.5, 'Respeita limite máximo de zoom');
    assert.equal(computeNextGraphZoom(0.25, 100), 0.25, 'Respeita limite mínimo de zoom');
  });

  it('1.2 Impede início acidental de pan/arrasto do grafo ao interagir com a barra lateral ou controles', () => {
    const drawerButton = {
      tagName: 'DIV',
      closest: (sel: string) => (sel === '[data-graph-overlay="true"]' ? {} : null),
    } as unknown as EventTarget;
    const circleNode = {
      tagName: 'circle',
      closest: () => null,
    } as unknown as EventTarget;
    const emptyCanvas = {
      tagName: 'svg',
      closest: () => null,
    } as unknown as EventTarget;

    assert.equal(shouldCanvasStartPan(drawerButton), false);
    assert.equal(shouldCanvasStartPan(circleNode), false);
    assert.equal(shouldCanvasStartPan(emptyCanvas), true);
  });

  it('1.3 Lista todas as relações conectadas sem limite artificial e respeita visibilidade de segredos do autor', () => {
    const totalRelations = 28;
    const relations: Relation[] = Array.from({ length: totalRelations }, (_, idx) => ({
      id: `rel_${idx + 1}`,
      projectId: 'proj_test',
      sourceEntityId: idx % 2 === 0 ? 'ent_protagonista' : `ent_npc_${idx}`,
      targetEntityId: idx % 2 === 0 ? `ent_npc_${idx}` : 'ent_protagonista',
      type: idx % 3 === 0 ? 'aliado de' : idx % 3 === 1 ? 'rival de' : 'mentor de',
      description: `Descrição narrativa completa da relação #${idx + 1} sem truncamento de cartão.`,
      isSecret: idx === 5 || idx === 15,
    }));

    // Adiciona uma relação entre terceiros que não deve aparecer
    relations.push({
      id: 'rel_unrelated',
      projectId: 'proj_test',
      sourceEntityId: 'ent_other_1',
      targetEntityId: 'ent_other_2',
      type: 'aliado de',
      description: 'Não conectada ao protagonista',
    });

    const authorVisible = getEntityConnectedRelations(relations, 'ent_protagonista', true);
    assert.equal(
      authorVisible.length,
      28,
      'Modo autor deve retornar todas as 28 relações conectadas (entrada e saída) sem cortar itens'
    );

    const readerVisible = getEntityConnectedRelations(relations, 'ent_protagonista', false);
    assert.equal(
      readerVisible.length,
      26,
      'Modo leitor deve ocultar apenas as 2 relações marcadas como secretas'
    );

    // Verifica no código-fonte que a gaveta lateral possui contêiner flexível com overflow-y-auto próprio
    const graphSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/RelationGraph.tsx'),
      'utf8'
    );
    assert.ok(
      graphSource.includes('data-graph-overlay="true"'),
      'Camadas sobrepostas devem declarar data-graph-overlay="true"'
    );
    assert.ok(
      graphSource.includes('flex-1 min-h-0 overflow-y-auto overscroll-contain'),
      'A lista de relações deve possuir área rolável dedicada com min-h-0 e overscroll-contain'
    );
    assert.ok(
      !graphSource.includes('confirm('),
      'RelationGraph não deve utilizar confirm() bloqueante do navegador'
    );
  });
});

describe('Melhoria 2 — Reorganização da navegação redundante dos Story Tools', () => {
  it('2.1 Mantém paridade completa entre os itens da barra lateral (Story Tools) e as ferramentas disponíveis', () => {
    const sidebarIds = SIDEBAR_STORY_TOOLS.map((item) => item.id);
    assert.deepEqual(
      sidebarIds,
      [...ALL_STORY_TOOL_TABS],
      'A barra lateral deve expor exatamente todas as ferramentas narrativas, incluindo Painel & Faíscas (overview)'
    );

    for (const tool of SIDEBAR_STORY_TOOLS) {
      assert.ok(tool.label.trim().length > 0, `Rótulo ausente para ${tool.id}`);
      assert.equal(resolveStoryToolTab(tool.id), tool.id);
    }

    assert.equal(resolveStoryToolTab('inexistente'), 'arcs');
    assert.equal(resolveStoryToolTab(undefined), 'arcs');
  });

  it('2.2 Remove a barra horizontal global redundante de StoryToolsView preservando cabeçalhos, filtros internos e ações de cada ferramenta', () => {
    const storyToolsSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/StoryToolsView.tsx'),
      'utf8'
    );

    assert.ok(
      !storyToolsSource.includes('Master Tab Bar'),
      'A barra superior redundante de abas globais não deve mais existir em StoryToolsView'
    );

    // Garante que todos os submódulos e ações internas continuam renderizados
    assert.ok(storyToolsSource.includes('<StorySparksGenerator'));
    assert.ok(storyToolsSource.includes('<StoryScenesKanban'));
    assert.ok(storyToolsSource.includes('<StoryBeatSheet'));
    assert.ok(storyToolsSource.includes('<StorySpineVisualizer'));
    assert.ok(storyToolsSource.includes('<StoryCluesTracker'));
    assert.ok(storyToolsSource.includes('Novo Conflito'));
  });
});

describe('Melhoria 3 — Sistema de Correção Ortográfica Integrado (pt-BR), Vocabulário do Universo e Dicionário', () => {
  beforeEach(() => {
    resetEnvironment();
  });

  it('3.1 Detecta palavras com erro de acentuação e grafia em português (pt-BR) e sugere correções precisas preservando caixa', () => {
    const text =
      'A historia do guereiro no catselo parecia impossivel, mas voce e ela trouxeram nova relacao para a personajem.';
    const issues = analyzeTextLocally(text);
    const flaggedWords = new Map(issues.map((i) => [i.word.toLowerCase(), i]));

    assert.ok(flaggedWords.has('historia'), 'Deve detectar falta de acento em "historia"');
    assert.ok(flaggedWords.get('historia')!.suggestions.includes('história'));

    assert.ok(flaggedWords.has('guereiro'), 'Deve detectar erro de dígrafo "guereiro"');
    assert.ok(flaggedWords.get('guereiro')!.suggestions.includes('guerreiro'));

    assert.ok(flaggedWords.has('catselo'), 'Deve detectar transposição de letras em "catselo"');
    assert.ok(flaggedWords.get('catselo')!.suggestions.includes('castelo'));

    assert.ok(flaggedWords.has('impossivel'), 'Deve detectar falta de acento em "impossivel"');
    assert.ok(flaggedWords.get('impossivel')!.suggestions.includes('impossível'));

    assert.ok(flaggedWords.has('voce'), 'Deve detectar falta de acento em "voce"');
    assert.ok(flaggedWords.get('voce')!.suggestions.includes('você'));

    assert.ok(flaggedWords.has('relacao'), 'Deve detectar falta de cedilha/til em "relacao"');
    assert.ok(flaggedWords.get('relacao')!.suggestions.includes('relação'));

    assert.ok(flaggedWords.has('personajem'), 'Deve detectar erro ortográfico -ajem em "personajem"');
    assert.ok(flaggedWords.get('personajem')!.suggestions.includes('personagem'));

    // Verifica preservação de inicial maiúscula
    const upperEval = evaluatePortugueseWord('Historia');
    assert.equal(upperEval.valid, false);
    assert.equal(upperEval.suggestions[0], 'História');
  });

  it('3.2 Preserva [[Wikilinks]], #tags, URLs, numerais romanos e prosa literária válida sem falsos positivos', () => {
    const cleanNarrative =
      'No Capítulo XIV, os navegadores caminhavam silenciosamente até [[Cidadela de Vaelaris|Vaelaris]] sob #profecia_astral (https://exemplo.org/cronica) enquanto reconstruíam alianças antigas.';
    const issues = analyzeTextLocally(cleanNarrative);
    assert.equal(
      issues.length,
      0,
      `Prosa válida com wikilinks e tags não deve gerar falsos positivos, mas gerou: ${issues.map((i) => i.word).join(', ')}`
    );
  });

  it('3.3 Executa substituição cirúrgica apenas na palavra clicada, preservando restante do texto, wikilinks e posição do cursor', () => {
    const original =
      'O guereiro de [[Vaelaris]] encontrou outro guereiro perto da muralha.';
    const issues = analyzeTextLocally(original);
    const orthoIssues = issues.filter((i) => i.word === 'guereiro');
    assert.equal(orthoIssues.length, 2, 'Ambas as ocorrências de "guereiro" devem ser localizadas');

    // Simula clique na SEGUNDA ocorrência de "guereiro"
    const secondIssue = findIssueAtOffset(issues, orthoIssues[1].startOffset + 2);
    assert.ok(secondIssue);
    assert.equal(secondIssue!.startOffset, orthoIssues[1].startOffset);

    const result = applySpellcheckReplacement(original, secondIssue!, 'guerreiro');
    assert.equal(result.applied, true);
    assert.equal(
      result.nextText,
      'O guereiro de [[Vaelaris]] encontrou outro guerreiro perto da muralha.'
    );
    assert.equal(
      result.nextCursorOffset,
      secondIssue!.startOffset + 'guerreiro'.length,
      'O cursor deve permanecer imediatamente após a palavra corrigida'
    );

    // Se o texto tiver mudado antes do clique na sugestão, recusa substituição incorreta
    const staleResult = applySpellcheckReplacement('Texto completamente alterado.', secondIssue!, 'guerreiro');
    assert.equal(staleResult.applied, false);
    assert.equal(staleResult.nextText, 'Texto completamente alterado.');
  });

  it('3.4 Suporta Ignorar ocorrência única e Ignorar tudo na sessão sem gravar no dicionário permanente', () => {
    const text = 'Um grimorio antigo e outro grimorio lacrado.';
    const initialIssues = analyzeTextLocally(text, { fieldKey: 'editor_bio' });
    assert.equal(initialIssues.length, 2);

    // Ignorar apenas a primeira ocorrência
    const occKey = makeOccurrenceKey('editor_bio', initialIssues[0].startOffset, initialIssues[0].word);
    const afterSingleIgnore = analyzeTextLocally(text, {
      fieldKey: 'editor_bio',
      ignoredOccurrences: new Set([occKey]),
    });
    assert.equal(afterSingleIgnore.length, 1);
    assert.equal(afterSingleIgnore[0].startOffset, initialIssues[1].startOffset);

    // Ignorar tudo na sessão
    const afterIgnoreAll = analyzeTextLocally(text, {
      fieldKey: 'editor_bio',
      ignoredWordsSession: new Set(['grimorio']),
    });
    assert.equal(afterIgnoreAll.length, 0);
    assert.equal(loadCustomDictionary().length, 0, 'Ignorar na sessão não deve poluir o dicionário persistente');
  });

  it('3.5 Gerencia Dicionário Personalizado (adicionar, buscar, remover) com persistência em localStorage e preservação em backups JSON/ZIP', async () => {
    const sampleText = 'O artefato Aetherion vibrava na câmara.';
    assert.equal(analyzeTextLocally(sampleText).some((i) => i.word === 'Aetherion'), true);

    // Adicionar ao dicionário personalizado
    const addRes = addWordToCustomDictionary('Aetherion', 'proj_01');
    assert.equal(addRes.added, true);
    assert.equal(addWordToCustomDictionary('aetherion', 'proj_01').added, false, 'Evita duplicata case-insensitive');

    addWordToCustomDictionary('Thalassita', 'proj_01');
    addWordToCustomDictionary('Kaelthar', 'proj_01');

    const stored = loadCustomDictionary();
    assert.equal(stored.length, 3);
    assert.ok(memoryStorage.getItem(SPELLCHECK_STORAGE_KEYS.customDictionary));

    // A palavra adicionada deixa imediatamente de ser marcada como erro
    assert.equal(
      analyzeTextLocally(sampleText, { customDictionary: stored }).some((i) => i.word === 'Aetherion'),
      false
    );

    // Busca / filtro no dicionário personalizado
    const filtered = filterCustomDictionary(stored, 'thalas');
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].word, 'Thalassita');

    // Remover palavra do dicionário volta a permitir marcação
    const afterRemove = removeWordFromCustomDictionary('Aetherion');
    assert.equal(afterRemove.length, 2);
    assert.equal(
      analyzeTextLocally(sampleText, { customDictionary: afterRemove }).some((i) => i.word === 'Aetherion'),
      true
    );

    // Preservação do Dicionário Personalizado em Backup JSON e ZIP do Story Codex
    const project: Project = {
      id: 'proj_dict_backup',
      name: 'Universo Léxico',
      description: 'Teste de preservação do dicionário',
      createdAt: '2026-04-10T00:00:00.000Z',
      updatedAt: '2026-04-10T00:00:00.000Z',
      theme: 'preto',
      fontSetting: 'serif',
    };
    await codexDB.saveProject(project);

    const exportedBundle = await buildProjectBackupBundle(project, [], [], [], []);
    assert.equal(exportedBundle.customDictionary?.length, 2);

    const { zip } = await createFullProjectZipArchive(project.id);
    assert.ok(zip.file('custom-dictionary.json'), 'Pacote ZIP deve incluir custom-dictionary.json');
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });

    // Limpa ambiente e restaura via JSON
    resetEnvironment();
    assert.equal(loadCustomDictionary().length, 0);
    await importProjectBackupJSON(JSON.stringify(exportedBundle));
    assert.deepEqual(
      loadCustomDictionary().map((e) => e.word),
      ['Kaelthar', 'Thalassita']
    );

    // Importar um backup legado sem customDictionary NUNCA deve apagar o dicionário atual
    const legacyBackup = {
      schemaVersion: 1,
      appName: 'Story Codex',
      project,
      entities: [],
      relations: [],
      timeline: [],
    };
    await importProjectBackupJSON(JSON.stringify(legacyBackup));
    assert.equal(loadCustomDictionary().length, 2, 'Backup sem customDictionary deve preservar entradas existentes');

    // Limpa ambiente e restaura via ZIP
    resetEnvironment();
    await importProjectBackupZip(zipBytes);
    assert.deepEqual(
      loadCustomDictionary().map((e) => e.word),
      ['Kaelthar', 'Thalassita']
    );
  });

  it('3.6 Reconhece nomes próprios estruturados do Story Codex e do NOMEN sem poluir o dicionário e sem absorver erros da prosa', () => {
    const entities: Entity[] = [
      {
        id: 'ent_1',
        projectId: 'proj_1',
        type: 'personagem',
        name: 'Vaelkor Nyxaris',
        subtitle: 'Arconte de Zephira',
        status: 'canonico',
        isFavorite: false,
        tags: ['Drakoria'],
        sections: [
          {
            id: 'sec_1',
            title: 'Biografia',
            order: 1,
            secrecy: 'publico',
            fields: [
              {
                id: 'f_1',
                label: 'História',
                type: 'textarea',
                // Palavra com erro na prosa livre NÃO deve entrar no vocabulário válido!
                value: 'Ele habitava um catselo distante.',
                order: 1,
                visible: true,
                secrecy: 'publico',
              },
            ],
          },
        ],
        authorNotes: 'Nota com guereiro digitado errado.',
        createdAt: '2026-04-01T00:00:00.000Z',
        updatedAt: '2026-04-01T00:00:00.000Z',
      },
    ];

    const timeline: TimelineEvent[] = [
      {
        id: 'evt_1',
        projectId: 'proj_1',
        title: 'Queda',
        dateDisplay: 'Ano 100',
        era: 'Era Valyriana',
        description: 'Evento',
        entityIds: [],
      },
    ];

    memoryStorage.setItem(
      NOMEN_STORAGE_KEYS.catalog,
      JSON.stringify([{ id: 'c1', name: 'Thalorion', category: 'lugares', relations: [] }])
    );
    memoryStorage.setItem(
      NOMEN_STORAGE_KEYS.families,
      JSON.stringify([{ id: 'fam1', familyName: 'Solarix' }])
    );

    const vocab = buildUniverseVocabulary({
      entities,
      timeline,
      recognizeCodexEntities: true,
      recognizeNomenTerms: true,
    });

    const prose =
      'Vaelkor Nyxaris partiu de Thalorion com a casa Solarix rumo a Zephira e Drakoria na Era Valyriana, mas viu um guereiro no catselo.';
    const issues = analyzeTextLocally(prose, { universeVocabulary: vocab });
    const issueWords = issues.map((i) => i.word);

    // Termos canônicos do Codex e do NOMEN não são marcados como erro
    assert.ok(!issueWords.includes('Vaelkor'));
    assert.ok(!issueWords.includes('Nyxaris'));
    assert.ok(!issueWords.includes('Thalorion'));
    assert.ok(!issueWords.includes('Solarix'));
    assert.ok(!issueWords.includes('Zephira'));
    assert.ok(!issueWords.includes('Drakoria'));
    assert.ok(!issueWords.includes('Valyriana'));

    // Erros de prosa ("guereiro", "catselo") continuam sendo detectados normalmente!
    assert.ok(issueWords.includes('guereiro'));
    assert.ok(issueWords.includes('catselo'));

    // O dicionário personalizado do usuário permanece limpo (0 entradas)
    assert.equal(loadCustomDictionary().length, 0);
  });

  it('3.7 Separa ortografia, gramática e estilo, mantém gramática externa desativada por padrão (opt-in) e opera 100% sem Gemini API', async () => {
    const settings = loadSpellcheckSettings();
    assert.equal(settings.language, 'pt-BR');
    assert.equal(settings.externalGrammarEnabled, false, 'Serviço externo deve iniciar desativado por privacidade');
    assert.equal(DEFAULT_SPELLCHECK_SETTINGS.externalGrammarEnabled, false);

    // Categorização distinta entre ortografia e gramática local
    const mixedIssues = analyzeTextLocally('O o guereiro chegou a muito tempo atrás.');
    const categories = new Set(mixedIssues.map((i) => i.category));
    assert.ok(categories.has('ortografia'), 'Deve classificar "guereiro" como ortografia');
    assert.ok(categories.has('gramatica'), 'Deve classificar repetição "O o" / "a muito tempo" como gramatica');

    // Bloqueia chamada externa se o autor não tiver ativado explicitamente o opt-in
    let fetchCalled = false;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      throw new Error('Fetch não deveria ser chamado sem opt-in');
    }) as unknown as typeof fetch;

    try {
      await assert.rejects(
        () =>
          checkTextWithExternalGrammarOptIn(
            'Texto privado do autor.',
            { ...DEFAULT_SPELLCHECK_SETTINGS, externalGrammarEnabled: false },
            true
          ),
        /desativada/i
      );
      await assert.rejects(
        () =>
          checkTextWithExternalGrammarOptIn(
            'Texto privado do autor.',
            { ...DEFAULT_SPELLCHECK_SETTINGS, externalGrammarEnabled: true },
            false
          ),
        /desativada/i
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
    assert.equal(fetchCalled, false, 'Nenhuma requisição de rede pode ocorrer sem opt-in + acionamento manual');

    // Inspeciona os arquivos do sistema ortográfico para comprovar ausência total de @google/genai ou endpoints Gemini
    const spellcheckFiles = [
      'src/utils/ptBrDictionary.ts',
      'src/services/spellcheckService.ts',
      'src/contexts/SpellcheckContext.tsx',
      'src/components/SpellcheckPopover.tsx',
      'src/components/SpellcheckModal.tsx',
      'src/components/SpellcheckUnderlinesOverlay.tsx',
    ];
    for (const relPath of spellcheckFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      assert.ok(
        !content.includes('@google/genai') && !content.includes('/api/generate'),
        `O módulo ${relPath} jamais deve importar ou chamar a API Gemini`
      );
    }
  });

  it('3.8 Grifa palavras erradas em vermelho e potenciais erros contextuais/gramaticais em azul (estilo Google Docs)', () => {
    const sample =
      'O guereiro correu mas rápido afim de evitar um mal presságio na historia.';
    const issues = analyzeTextLocally(sample);

    const redWords = issues
      .filter((i) => getIssueUnderlineTone(i.category) === 'red')
      .map((i) => i.word.toLowerCase());
    const blueWords = issues
      .filter((i) => getIssueUnderlineTone(i.category) === 'blue')
      .map((i) => i.word.toLowerCase());

    assert.ok(redWords.includes('guereiro'), '"guereiro" deve receber grifo vermelho (ortografia)');
    assert.ok(redWords.includes('historia'), '"historia" deve receber grifo vermelho (ortografia)');

    assert.ok(
      blueWords.some((w) => w.includes('mas rápido')),
      '"mas rápido" deve receber grifo azul (potencial erro contextual: mais rápido)'
    );
    assert.ok(
      blueWords.includes('afim de'),
      '"afim de" deve receber grifo azul (potencial erro gramatical: a fim de)'
    );
    assert.ok(
      blueWords.some((w) => w.includes('mal presságio')),
      '"mal presságio" deve receber grifo azul (potencial erro contextual: mau presságio)'
    );

    // Segmentação sem sobreposição preserva 100% do texto original
    const segments = buildNonOverlappingHighlightSpans(sample, issues);
    assert.equal(
      segments.map((s) => s.text).join(''),
      sample,
      'Os segmentos do espelho de grifos devem reconstruir exatamente o texto original'
    );
    assert.ok(segments.some((s) => s.tone === 'red'));
    assert.ok(segments.some((s) => s.tone === 'blue'));
  });

  it('3.9 Abre a popup ao selecionar/clicar na palavra grifada e fecha ao deselecionar ou clicar fora, com botão para a janelinha maior', () => {
    const text = 'O guereiro observou a muralha silenciosa.';
    const issues = analyzeTextLocally(text);
    assert.equal(issues.length, 1);
    const issue = issues[0]; // "guereiro" [2..10]

    // Clique simples dentro da palavra grifada -> seleciona o erro
    assert.equal(findIssueForSelection(text, issues, 5, 5)?.id, issue.id);

    // Duplo clique selecionando a palavra inteira -> seleciona o erro
    assert.equal(findIssueForSelection(text, issues, 2, 10)?.id, issue.id);

    // Deselecionar: clicar em palavra correta ("muralha") -> null (fecha popup)
    assert.equal(findIssueForSelection(text, issues, 24, 24), null);

    // Deselecionar: selecionar o parágrafo inteiro -> null (não obstrui edição em bloco)
    assert.equal(findIssueForSelection(text, issues, 0, text.length), null);

    // Verifica estrutura em dois níveis na SpellcheckPopover (popup compacta + botão para janelinha maior)
    const popoverSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/SpellcheckPopover.tsx'),
      'utf8'
    );
    assert.ok(
      popoverSource.includes('!inspection.popoverOpen'),
      'A popup deve permanecer fechada quando nenhuma palavra grifada estiver selecionada'
    );
    assert.ok(
      popoverSource.includes('setDetailExpanded(true)'),
      'A popup compacta deve ter o botão opcional que abre a janelinha maior detalhada'
    );
    assert.ok(
      popoverSource.includes('ignoreOccurrence(inspection.fieldKey, activeIssue)'),
      'A popup compacta deve permitir ignorar aquele erro diretamente'
    );
  });

  it('3.10 Ignora o erro permanentemente como no Google Docs, mas volta a mostrar sugestão ao apagar ou digitar a palavra novamente', () => {
    const fieldKey = 'textarea_cena';
    const text1 = 'O catselo antigo resistiu.';
    const initial = analyzeTextLocally(text1, { fieldKey });
    assert.equal(initial.length, 1);
    assert.equal(initial[0].word, 'catselo');

    // 1. Autor clica em Ignorar naquela ocorrência
    ignoreIssueOccurrencePermanently(text1, initial[0], fieldKey);
    assert.equal(loadPersistentIgnoredOccurrences().length, 1);
    assert.ok(memoryStorage.getItem(SPELLCHECK_STORAGE_KEYS.ignoredOccurrences));

    // Mesmo reabrindo o editor do zero em nova análise, continua ignorado permanentemente
    assert.equal(analyzeTextLocally(text1, { fieldKey }).length, 0);

    // 2. Editar outras partes do texto desloca o offset e mantém aquela ocorrência ignorada
    const text2 = 'No norte, O catselo antigo resistiu bravamente.';
    const recAfterPrefix = reconcileIgnoredOccurrencesOnTextChange(text1, text2, fieldKey);
    assert.equal(recAfterPrefix.records.length, 1);
    assert.equal(
      analyzeTextLocally(text2, { fieldKey }).length,
      0,
      'Editar ao redor não deve fazer o erro ignorado voltar'
    );

    // 3. Digitar a mesma palavra errada NOVAMENTE em outro ponto do texto faz a sugestão aparecer para a nova ocorrência!
    const text3 = 'No norte, O catselo antigo resistiu bravamente perto de outro catselo.';
    reconcileIgnoredOccurrencesOnTextChange(text2, text3, fieldKey);
    const issuesAfterSecondType = analyzeTextLocally(text3, { fieldKey });
    assert.equal(
      issuesAfterSecondType.length,
      1,
      'Digitar a palavra novamente em outro ponto deve exibir o sublinhado e a sugestão na nova ocorrência'
    );
    assert.equal(issuesAfterSecondType[0].startOffset, text3.lastIndexOf('catselo'));

    // 4. Editar outra ficha distinta não apaga o ignore salvo na primeira ficha
    reconcileIgnoredOccurrencesOnTextChange('Texto de outra ficha', 'Texto de outra ficha!', 'textarea_cena');
    assert.equal(loadPersistentIgnoredOccurrences().length, 1);

    // 5. Apagar o texto inteiro (editar do 0) ou apagar a palavra e digitá-la novamente faz a sugestão reaparecer!
    reconcileIgnoredOccurrencesOnTextChange(text3, '', fieldKey);
    assert.equal(
      loadPersistentIgnoredOccurrences().length,
      0,
      'Apagar o texto / a palavra deve limpar o vínculo daquela ocorrência ignorada'
    );

    const rewrittenFromScratch = 'O catselo antigo voltou.';
    reconcileIgnoredOccurrencesOnTextChange('', rewrittenFromScratch, fieldKey);
    const issuesAfterRetype = analyzeTextLocally(rewrittenFromScratch, { fieldKey });
    assert.equal(
      issuesAfterRetype.length,
      1,
      'Ao apagar e digitar a palavra novamente, o grifo vermelho e a sugestão devem reaparecer igual ao Google Docs'
    );
    assert.equal(issuesAfterRetype[0].word, 'catselo');
  });

  it('3.11 Não marca palavras válidas do português ("gosto", "fruta", vocabulário cotidiano, verbos irregulares e ênclises) como erro', () => {
    assert.equal(evaluatePortugueseWord('gosto').valid, true, '"gosto" deve ser reconhecida como válida');
    assert.equal(evaluatePortugueseWord('fruta').valid, true, '"fruta" deve ser reconhecida como válida');
    assert.equal(evaluatePortugueseWord('frutas').valid, true, '"frutas" deve ser reconhecida como válida');

    const validSentences = [
      'Eu gosto muito desta fruta fresca no almoço.',
      'Ela gosta de maçã, banana, pêssego, morango e uva com pão e café.',
      'Ontem ele pôde trazer o que sabia, mas hoje ela pode ouvir os passos e fazer tudo sozinha.',
      'Nós fomos até a cozinha, abrimos a janela e sentimos o cheiro doce do bolo quente.',
      'Eles se abraçaram, sorriram com saudade e ergueu-se uma brisa suave.',
      'Eu numero os capítulos enquanto ele duvida da lenda, ela publica o livro e fazê-lo exige cuidado.',
    ];

    for (const sentence of validSentences) {
      const issues = analyzeTextLocally(sentence);
      assert.equal(
        issues.length,
        0,
        `A frase válida "${sentence}" não deveria ter erros, mas acusou: ${issues
          .map((i) => `${i.word} (${i.category})`)
          .join(', ')}`
      );
    }
  });

  it('3.12 Considera o contexto sintático da frase (pronomes, artigos, auxiliares e regência) para ordenar sugestões ortográficas', () => {
    // Mesmo erro de digitação "gostp", mas sujeito muda de 1ª pessoa ("Eu") para 3ª pessoa ("Ela")
    const firstPersonIssues = analyzeTextLocally('Eu gostp de fruta.');
    const g1 = firstPersonIssues.find((i) => i.word === 'gostp');
    assert.ok(g1, 'Deve detectar o erro de digitação "gostp"');
    assert.equal(
      g1!.suggestions[0],
      'gosto',
      `Em "Eu gostp de fruta", a 1ª sugestão deve ser "gosto", mas foi "${g1!.suggestions[0]}"`
    );

    const thirdPersonIssues = analyzeTextLocally('Ela gostp de fruta.');
    const g3 = thirdPersonIssues.find((i) => i.word === 'gostp');
    assert.ok(g3, 'Deve detectar o erro de digitação "gostp"');
    assert.equal(
      g3!.suggestions[0],
      'gosta',
      `Em "Ela gostp de fruta", a 1ª sugestão deve ser "gosta" pela concordância com "Ela", mas foi "${g3!.suggestions[0]}"`
    );

    const pluralVerbIssues = analyzeTextLocally('Eles gostm de fruta.');
    const gPl = pluralVerbIssues.find((i) => i.word === 'gostm');
    assert.ok(gPl);
    assert.equal(gPl!.suggestions[0], 'gostam');

    // Mesmo erro "fruts", variando artigo feminino singular, masculino singular e feminino plural
    const femSg = analyzeTextLocally('Colhi uma fruts madura.').find((i) => i.word === 'fruts');
    assert.ok(femSg);
    assert.equal(femSg!.suggestions[0], 'fruta', 'Após "uma", deve priorizar "fruta"');

    const mascSg = analyzeTextLocally('Colhi um fruts maduro.').find((i) => i.word === 'fruts');
    assert.ok(mascSg);
    assert.equal(mascSg!.suggestions[0], 'fruto', 'Após "um", deve priorizar "fruto"');

    const femPl = analyzeTextLocally('Colhi as fruts maduras.').find((i) => i.word === 'fruts');
    assert.ok(femPl);
    assert.equal(femPl!.suggestions[0], 'frutas', 'Após "as", deve priorizar "frutas"');

    // Auxiliar modal + infinitivo ("vai gstar" -> "gostar") e auxiliar ter + particípio ("tinha gstado" -> "gostado")
    const infIssue = analyzeTextLocally('Ele vai gstar do presente.').find((i) => i.word === 'gstar');
    assert.ok(infIssue);
    assert.equal(infIssue!.suggestions[0], 'gostar');

    const partIssue = analyzeTextLocally('Ela tinha gstado da ideia.').find((i) => i.word === 'gstado');
    assert.ok(partIssue);
    assert.equal(partIssue!.suggestions[0], 'gostado');

    // Determinante com erro antes de substantivo feminino ("umz fruta" -> "uma")
    const detIssue = analyzeTextLocally('Comi umz fruta doce.').find((i) => i.word === 'umz');
    assert.ok(detIssue);
    assert.equal(detIssue!.suggestions[0], 'uma');
  });

  it('3.13 Detecta homógrafos reais e discordâncias pelo contexto da frase (grifo azul) sem falsos positivos em contextos válidos', () => {
    const pairs: Array<{
      wrong: string;
      expectedWord: string;
      expectedSuggestion: string;
      validCounterpart: string;
    }> = [
      {
        wrong: 'Ele esta cansado depois da viagem.',
        expectedWord: 'esta',
        expectedSuggestion: 'está',
        validCounterpart: 'Esta fruta é muito saborosa.',
      },
      {
        wrong: 'Tenho uma duvida importante sobre o mapa.',
        expectedWord: 'duvida',
        expectedSuggestion: 'dúvida',
        validCounterpart: 'Ele duvida da promessa do mercador.',
      },
      {
        wrong: 'No inicio da era astral tudo mudou.',
        expectedWord: 'inicio',
        expectedSuggestion: 'início',
        validCounterpart: 'Eu inicio a leitura do pergaminho agora.',
      },
      {
        wrong: 'Nos vamos partir antes do amanhecer.',
        expectedWord: 'Nos',
        expectedSuggestion: 'Nós',
        validCounterpart: 'Ele nos avisou antes do amanhecer.',
      },
      {
        wrong: 'Este pais atravessou invernos rigorosos.',
        expectedWord: 'pais',
        expectedSuggestion: 'país',
        validCounterpart: 'Meus pais atravessaram invernos rigorosos.',
      },
      {
        wrong: 'Eles tem muita coragem.',
        expectedWord: 'tem',
        expectedSuggestion: 'têm',
        validCounterpart: 'Ela tem muita coragem.',
      },
      {
        wrong: 'Ontem ele não pode comparecer ao conselho.',
        expectedWord: 'pode',
        expectedSuggestion: 'pôde',
        validCounterpart: 'Hoje ele não pode comparecer ao conselho.',
      },
      {
        wrong: 'Isso e muito importante para todos.',
        expectedWord: 'e',
        expectedSuggestion: 'é',
        validCounterpart: 'Gosto e fruta fazem parte da frase.',
      },
      {
        wrong: 'Colhemos as fruta no pomar.',
        expectedWord: 'as fruta',
        expectedSuggestion: 'as frutas',
        validCounterpart: 'Colhemos as frutas no pomar.',
      },
      {
        wrong: 'Comi um fruta doce.',
        expectedWord: 'um fruta',
        expectedSuggestion: 'uma fruta',
        validCounterpart: 'Comi uma fruta doce.',
      },
    ];

    for (const testCase of pairs) {
      const wrongIssues = analyzeTextLocally(testCase.wrong);
      const match = wrongIssues.find((i) => i.word === testCase.expectedWord);
      assert.ok(
        match,
        `Em "${testCase.wrong}", esperava marcação contextual em "${testCase.expectedWord}", mas obteve: ${wrongIssues
          .map((i) => i.word)
          .join(', ')}`
      );
      assert.equal(
        getIssueUnderlineTone(match!.category),
        'blue',
        `A dúvida contextual "${testCase.expectedWord}" deve receber grifo azul`
      );
      assert.ok(
        match!.suggestions.includes(testCase.expectedSuggestion),
        `Em "${testCase.wrong}", esperava sugestão "${testCase.expectedSuggestion}", mas obteve: ${match!.suggestions.join(', ')}`
      );

      const validIssues = analyzeTextLocally(testCase.validCounterpart);
      assert.equal(
        validIssues.length,
        0,
        `A contraparte válida "${testCase.validCounterpart}" não deve ter alertas, mas obteve: ${validIssues
          .map((i) => `${i.word} -> ${i.suggestions.join('/')}`)
          .join(', ')}`
      );
    }
  });
});

describe('Melhoria 4 — Cartão Unificado de Criação e Importação de Universos (Validação e Dropzone)', () => {
  beforeEach(() => {
    resetEnvironment();
  });

  it('4.1 Valida extensões aceitas (.json, .zip, .storypack) e rejeita arquivos incompatíveis ou vazios antes de importar', async () => {
    const validJson = new File(['{"project":{"id":"p1","name":"A"}}'], 'universo.json', {
      type: 'application/json',
    });
    const validZip = new File([new Uint8Array([80, 75, 3, 4])], 'universo.zip', {
      type: 'application/zip',
    });
    const validStorypack = new File([new Uint8Array([80, 75, 3, 4])], 'universo.storypack', {
      type: 'application/octet-stream',
    });

    assert.equal(validateBackupFileExtensionAndSize(validJson), 'json');
    assert.equal(validateBackupFileExtensionAndSize(validZip), 'zip');
    assert.equal(validateBackupFileExtensionAndSize(validStorypack), 'zip');

    const badPng = new File([new Uint8Array([137, 80, 78, 71])], 'mapa.png', { type: 'image/png' });
    const badTxt = new File(['notas soltas'], 'anotacoes.txt', { type: 'text/plain' });
    const emptyJson = new File([], 'vazio.json', { type: 'application/json' });

    assert.throws(() => validateBackupFileExtensionAndSize(badPng), /Formato incompatível/i);
    assert.throws(() => validateBackupFileExtensionAndSize(badTxt), /Formato incompatível/i);
    assert.throws(() => validateBackupFileExtensionAndSize(emptyJson), /vazio/i);

    await assert.rejects(() => importProjectBackupFile(badTxt), /Formato incompatível/i);
  });

  it('4.2 Preserva dados existentes quando arquivo JSON inválido é solto e importa backups válidos do Story Codex', async () => {
    const existingProject: Project = {
      id: 'proj_existente',
      name: 'Crônicas Originais',
      description: 'Deve permanecer intacto em caso de erro',
      createdAt: '2026-04-10T00:00:00.000Z',
      updatedAt: '2026-04-10T00:00:00.000Z',
      theme: 'preto',
      fontSetting: 'serif',
    };
    await codexDB.saveProject(existingProject);

    const malformedJsonFile = new File(['{ "nao_e_codex": true }'], 'invalido.json', {
      type: 'application/json',
    });
    await assert.rejects(
      () => importProjectBackupFile(malformedJsonFile),
      /não contém o objeto "project"/i
    );

    const projectsAfterError = await codexDB.getProjects();
    assert.equal(projectsAfterError.length, 1);
    assert.equal(projectsAfterError[0].id, 'proj_existente');

    const validBundle = {
      schemaVersion: 2,
      appName: 'Story Codex',
      exportedAt: '2026-04-12T00:00:00.000Z',
      project: {
        id: 'proj_drop_importado',
        name: 'Arquipélago Solar',
        description: 'Importado via dropzone unificado',
        createdAt: '2026-04-12T00:00:00.000Z',
        updatedAt: '2026-04-12T00:00:00.000Z',
        theme: 'vintage',
        fontSetting: 'serif',
      },
      entities: [],
      relations: [],
      timeline: [],
      folders: [],
      categories: [],
      tags: [],
      notes: [],
      storyTools: {},
      templates: [],
      nomen: {
        schemaVersion: 1,
        exportedAt: '2026-04-12T00:00:00.000Z',
        keyStates: {
          profiles: 'absent',
          catalog: 'absent',
          planetsSystem: 'absent',
          families: 'absent',
        },
        profiles: null,
        catalog: null,
        planetsSystem: null,
        families: null,
      },
    };
    const validBackupFile = new File([JSON.stringify(validBundle)], 'arquipelago.json', {
      type: 'application/json',
    });
    const report = await importProjectBackupFile(validBackupFile, { nomenMode: 'merge' });
    assert.equal(report.project.id, 'proj_drop_importado');
    assert.equal(report.project.name, 'Arquipélago Solar');

    const projectsAfterImport = await codexDB.getProjects();
    assert.ok(projectsAfterImport.some((p) => p.id === 'proj_existente'));
    assert.ok(projectsAfterImport.some((p) => p.id === 'proj_drop_importado'));
  });
});

