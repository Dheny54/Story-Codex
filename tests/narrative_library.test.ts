import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

import { codexDB } from '../src/db/indexedDB';
import {
  buildProjectBackupBundle,
  createFullProjectZipArchive,
  importProjectBackupJSON,
  importProjectBackupZip,
} from '../src/services/exportService';
import {
  buildManuscriptDocxBytes,
  buildManuscriptPdfBytes,
} from '../src/services/manuscriptExportService';
import {
  computeTextMetrics,
  computeWorkProgress,
  extractPlainTextFromHtml,
  getChapterDisplayTitle,
  getOrderedWorkChapters,
  parseManuscriptBlocks,
  recordWorkWritingSnapshot,
  sanitizeCoverImageUrl,
  sanitizeManuscriptHtml,
} from '../src/utils/manuscriptUtils';
import { ALL_STORY_TOOL_TABS, resolveStoryToolTab } from '../src/components/StoryToolsView';
import { SIDEBAR_STORY_TOOLS } from '../src/components/Sidebar';
import {
  Chapter,
  Entity,
  LiteraryWork,
  Project,
  StoryScene,
  TimelineEvent,
  WorkPart,
} from '../src/types/codex';

class MemoryLocalStorage implements Storage {
  private map = new Map<string, string>();
  public throwOnSet = false;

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
    if (this.throwOnSet) {
      throw new Error('QuotaExceededError: Falha simulada de gravação');
    }
    this.map.set(String(key), String(value));
  }
}

const memoryStorage = new MemoryLocalStorage();
(globalThis as any).localStorage = memoryStorage;

function resetEnvironment(): void {
  memoryStorage.throwOnSet = false;
  memoryStorage.clear();
  codexDB.resetStorageCache();
}

function makeProject(id = 'proj_lib_1', name = 'Reino de Aethelgard'): Project {
  const now = new Date().toISOString();
  return {
    id,
    name,
    description: 'Universo de fantasia sombria',
    theme: 'vitoriano',
    fontSetting: 'cormorant',
    createdAt: now,
    updatedAt: now,
  };
}

function makeCharacter(id: string, projectId: string, name: string, subtitle?: string): Entity {
  const now = new Date().toISOString();
  return {
    id,
    projectId,
    type: 'personagem',
    name,
    subtitle,
    tags: ['nobreza'],
    status: 'canonico',
    isFavorite: false,
    sections: [
      {
        id: 'sec_1',
        title: 'Biografia',
        order: 1,
        fields: [
          {
            id: 'fld_1',
            label: 'Papel',
            type: 'text',
            value: 'Protagonista',
            order: 1,
            visible: true,
          },
        ],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

function makeWork(
  id: string,
  projectId: string,
  title: string,
  overrides: Partial<LiteraryWork> = {}
): LiteraryWork {
  const now = new Date().toISOString();
  return {
    id,
    projectId,
    title,
    type: 'romance',
    status: 'em_andamento',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makePart(
  id: string,
  projectId: string,
  workId: string,
  title: string,
  order: number
): WorkPart {
  const now = new Date().toISOString();
  return {
    id,
    projectId,
    workId,
    title,
    order,
    createdAt: now,
    updatedAt: now,
  };
}

function makeChapter(
  id: string,
  projectId: string,
  workId: string,
  order: number,
  overrides: Partial<Chapter> = {}
): Chapter {
  const now = new Date().toISOString();
  const content = overrides.content ?? '<p>Primeiro parágrafo literário da narrativa.</p>';
  const metrics = computeTextMetrics(content);
  return {
    id,
    projectId,
    workId,
    order,
    content,
    wordCount: metrics.words,
    charCount: metrics.characters,
    status: 'em_escrita',
    characterIds: [],
    references: {
      sceneIds: [],
      timelineEventIds: [],
      entityIds: [],
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Biblioteca Narrativa & Editor Literário — Story Codex', () => {
  beforeEach(() => {
    resetEnvironment();
  });

  it('1. Integra Biblioteca Narrativa à barra lateral e Story Tools mantendo paridade estrita', () => {
    assert.ok(ALL_STORY_TOOL_TABS.includes('library'), 'ALL_STORY_TOOL_TABS deve incluir "library"');
    assert.equal(resolveStoryToolTab('library'), 'library');
    assert.deepEqual(
      SIDEBAR_STORY_TOOLS.map((t) => t.id),
      [...ALL_STORY_TOOL_TABS],
      'Sidebar e StoryToolsView devem manter paridade exata de ferramentas'
    );

    const readingModeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/story/library/ReadingModeView.tsx'),
      'utf8'
    );
    const blocksRendererSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/story/library/ManuscriptBlocksRenderer.tsx'),
      'utf8'
    );
    assert.ok(
      !readingModeSrc.includes('dangerouslySetInnerHTML') &&
        !blocksRendererSrc.includes('dangerouslySetInnerHTML'),
      'Modo de Leitura deve renderizar AST segura em React sem dangerouslySetInnerHTML'
    );
  });

  it('2. Cria múltiplas obras independentes no mesmo Universo com dados opcionais e isolamento entre universos', async () => {
    const p1 = makeProject('proj_a', 'Universo Alfa');
    const p2 = makeProject('proj_b', 'Universo Beta');
    await codexDB.saveProject(p1);
    await codexDB.saveProject(p2);

    const w1 = makeWork('w_1', p1.id, 'A Torre de Ferro', { isPrimary: true, type: 'romance' });
    const w2 = makeWork('w_2', p1.id, 'Contos do Subsolo', {
      type: 'coletanea',
      status: 'planejamento',
      subtitle: 'Histórias curtas',
    });
    const w3 = makeWork('w_3', p2.id, 'Crônica Estelar', { type: 'novela' });

    await codexDB.saveWork(w1);
    await codexDB.saveWork(w2);
    await codexDB.saveWork(w3);

    codexDB.resetStorageCache();

    const alfaWorks = await codexDB.getWorks(p1.id);
    const betaWorks = await codexDB.getWorks(p2.id);

    assert.equal(alfaWorks.length, 2);
    assert.equal(alfaWorks[0].id, 'w_1', 'Obra principal deve vir ordenada primeiro');
    assert.equal(betaWorks.length, 1);
    assert.equal(betaWorks[0].title, 'Crônica Estelar');
    assert.equal(w1.coverImage, undefined, 'Capa da obra é totalmente opcional');
    assert.equal(w1.synopsis, undefined, 'Sinopse da obra é opcional');
  });

  it('3. Mantém hierarquia Obra -> Partes (opcionais) -> Capítulos com numeração dinâmica, reordenação e exclusão segura de parte/obra', async () => {
    const proj = makeProject();
    await codexDB.saveProject(proj);

    const char = makeCharacter('char_1', proj.id, 'Elara Vance', 'A Cronista');
    await codexDB.saveEntity(char);
    const scene: StoryScene = {
      id: 'sc_1',
      projectId: proj.id,
      title: 'Encontro no Cais',
      sceneNumber: 1,
      characterIds: [char.id],
      status: 'planejada',
    };
    await codexDB.saveStoryScene(scene);

    const work = makeWork('work_hier', proj.id, 'Livro I');
    await codexDB.saveWork(work);

    const partA = makePart('part_a', proj.id, work.id, 'Parte I — Cinzas', 1);
    const partB = makePart('part_b', proj.id, work.id, 'Parte II — Brasa', 2);
    await codexDB.saveWorkPart(partA);
    await codexDB.saveWorkPart(partB);

    const c0 = makeChapter('ch_0', proj.id, work.id, 1, { content: '<p>Prólogo sem parte.</p>' }); // sem título e sem parte
    const c1 = makeChapter('ch_1', proj.id, work.id, 1, { partId: partA.id, title: 'O Incêndio' });
    const c2 = makeChapter('ch_2', proj.id, work.id, 2, { partId: partA.id, title: 'A Fuga' });
    const c3 = makeChapter('ch_3', proj.id, work.id, 1, { partId: partB.id, title: 'Exílio' });

    for (const c of [c0, c1, c2, c3]) await codexDB.saveChapter(c);

    let ordered = getOrderedWorkChapters([partA, partB], await codexDB.getChaptersByWork(work.id));
    assert.deepEqual(
      ordered.map((o) => [o.chapter.id, o.chapterNumber]),
      [
        ['ch_0', 1],
        ['ch_1', 2],
        ['ch_2', 3],
        ['ch_3', 4],
      ]
    );
    assert.equal(getChapterDisplayTitle(c0, 1), 'Capítulo 1 (sem título)');
    assert.equal(getChapterDisplayTitle(c1, 2), 'Cap. 2 — O Incêndio');

    // Reordenar capítulos dentro da Parte I
    await codexDB.reorderChapters(work.id, partA.id, ['ch_2', 'ch_1']);
    ordered = getOrderedWorkChapters(await codexDB.getWorkParts(work.id), await codexDB.getChaptersByWork(work.id));
    assert.deepEqual(
      ordered.map((o) => [o.chapter.id, o.chapterNumber]),
      [
        ['ch_0', 1],
        ['ch_2', 2],
        ['ch_1', 3],
        ['ch_3', 4],
      ]
    );

    // Mover capítulo para outra parte e reordenar partes
    await codexDB.moveChapterToPart('ch_1', partB.id);
    await codexDB.reorderWorkParts(work.id, [partB.id, partA.id]);
    ordered = getOrderedWorkChapters(await codexDB.getWorkParts(work.id), await codexDB.getChaptersByWork(work.id));
    assert.equal(ordered[1].part?.id, partB.id);

    // Excluir Parte A deve preservar os capítulos movendo-os para fora de parte
    await codexDB.deleteWorkPart(partA.id);
    const chaptersAfterPartDelete = await codexDB.getChaptersByWork(work.id);
    assert.equal(chaptersAfterPartDelete.length, 4, 'Excluir uma parte nunca deve apagar capítulos');
    assert.equal(
      chaptersAfterPartDelete.find((c) => c.id === 'ch_2')?.partId,
      undefined
    );

    // Excluir Obra deve remover partes e capítulos exclusivos, mas preservar Universo (entidades e cenas)
    await codexDB.deleteWork(work.id);
    assert.equal((await codexDB.getWorks(proj.id)).length, 0);
    assert.equal((await codexDB.getWorkParts(work.id)).length, 0);
    assert.equal((await codexDB.getChaptersByWork(work.id)).length, 0);

    assert.equal((await codexDB.getEntities(proj.id)).length, 1, 'Personagens do Universo devem permanecer intactos');
    assert.equal((await codexDB.getScenes(proj.id)).length, 1, 'Cenas planejadas do Universo devem permanecer intactas');
  });

  it('4. Sanitiza HTML contra XSS preservando formatação editorial e computa palavras/caracteres corretamente', () => {
    const dirtyHtml = `
      <h2 style="text-align: center; color: red;" onclick="alert(1)">Prólogo</h2>
      <p style="text-align: justify">Texto com <strong>negrito</strong>, <em>itálico</em> e <u>sublinhado</u>.</p>
      <blockquote><p>Citação memorável.</p></blockquote>
      <ul><li>Item um</li><li>Item dois</li></ul>
      <hr>
      <script>window.hacked = true;</script>
      <img src="x" onerror="alert(2)" />
      <iframe src="https://evil.example"></iframe>
    `;
    const clean = sanitizeManuscriptHtml(dirtyHtml);
    assert.ok(!clean.includes('<script'), 'Deve remover tags script');
    assert.ok(!clean.includes('<iframe'), 'Deve remover iframes');
    assert.ok(!clean.includes('onclick'), 'Deve remover manipuladores onclick');
    assert.ok(!clean.includes('onerror'), 'Deve remover manipuladores onerror');
    assert.ok(clean.includes('<h2 style="text-align: center">Prólogo</h2>'));
    assert.ok(clean.includes('<p style="text-align: justify">'));
    assert.ok(clean.includes('<strong>negrito</strong>'));
    assert.ok(clean.includes('<em>itálico</em>'));
    assert.ok(clean.includes('<u>sublinhado</u>'));
    assert.ok(clean.includes('<blockquote>'));
    assert.ok(clean.includes('<ul><li>Item um</li><li>Item dois</li></ul>'));
    assert.ok(clean.includes('<hr />'));

    const blocks = parseManuscriptBlocks(clean);
    assert.equal(blocks[0].type, 'heading2');
    assert.equal(blocks[1].type, 'paragraph');
    assert.equal(blocks[2].type, 'blockquote');
    assert.equal(blocks[3].type, 'bulletList');
    assert.equal(blocks[4].type, 'separator');

    const plain = extractPlainTextFromHtml('<p>Olá, mundo!</p><p>Segunda linha.</p>');
    assert.equal(plain, 'Olá, mundo!\nSegunda linha.');
    const metrics = computeTextMetrics('<p>Era uma vez, <strong>três</strong> cavaleiros.</p><hr /><p>Fim.</p>');
    assert.equal(metrics.words, 6);
    assert.ok(metrics.characters > 20);

    // Sanitização de capa
    assert.equal(sanitizeCoverImageUrl('javascript:alert(1)'), undefined);
    assert.equal(sanitizeCoverImageUrl('data:text/html,<script>1</script>'), undefined);
    assert.equal(
      sanitizeCoverImageUrl('data:image/png;base64,AAAA'),
      'data:image/png;base64,AAAA'
    );
    assert.equal(sanitizeCoverImageUrl('https://example.com/capa.jpg'), 'https://example.com/capa.jpg');
  });

  it('5. Calcula progresso estrito por capítulos concluídos e registra série histórica sem alterar status de cenas planejadas', async () => {
    const proj = makeProject();
    await codexDB.saveProject(proj);
    const work = makeWork('w_prog', proj.id, 'Obra Medida');

    const chapters: Chapter[] = [
      makeChapter('c1', proj.id, work.id, 1, {
        status: 'concluido',
        content: '<p>Dez palavras aqui para testar se peso não altera.</p>',
      }),
      makeChapter('c2', proj.id, work.id, 2, {
        status: 'em_escrita',
        content: '<p>' + Array(250).fill('palavra').join(' ') + '</p>',
      }),
      makeChapter('c3', proj.id, work.id, 3, {
        status: 'em_revisao',
        content: '<p>Capítulo em revisão.</p>',
      }),
      makeChapter('c4', proj.id, work.id, 4, {
        status: 'nao_iniciado',
        content: '',
      }),
    ];

    const summary = computeWorkProgress(chapters, []);
    assert.equal(summary.totalChapters, 4);
    assert.equal(summary.completedChapters, 1);
    assert.equal(summary.inProgressChapters, 2);
    assert.equal(summary.notStartedChapters, 1);
    assert.equal(
      summary.completionPercentage,
      25,
      'Porcentagem deve refletir estritamente capítulos concluídos / total (1/4 = 25%)'
    );

    const history1 = recordWorkWritingSnapshot(undefined, 1200, '2026-11-28T10:00:00Z');
    const history2 = recordWorkWritingSnapshot(history1, 1850, '2026-11-29T10:00:00Z');
    const history3 = recordWorkWritingSnapshot(history2, 2100, '2026-11-29T22:00:00Z');
    assert.equal(history3.length, 2);
    assert.equal(history3[1].words, 2100);
  });

  it('6. Propaga erro explícito de persistência em capítulos (suporte a Retry/Erro ao salvar)', async () => {
    const proj = makeProject();
    await codexDB.saveProject(proj);
    const work = makeWork('w_err', proj.id, 'Obra Crítica');
    await codexDB.saveWork(work);

    memoryStorage.throwOnSet = true;
    await assert.rejects(
      () =>
        codexDB.saveChapter(
          makeChapter('ch_fail', proj.id, work.id, 1, { content: '<p>Texto em risco</p>' })
        ),
      /QuotaExceededError/
    );

    memoryStorage.throwOnSet = false;
    await codexDB.saveChapter(
      makeChapter('ch_fail', proj.id, work.id, 1, { content: '<p>Texto recuperado</p>' })
    );
    const reloaded = await codexDB.getChapter('ch_fail');
    assert.ok(reloaded?.content.includes('Texto recuperado'));
  });

  it('7. Exporta DOCX e PDF estruturados nos 3 escopos sem vazar notas internas, planejamento ou enciclopédia', async () => {
    const proj = makeProject();
    const work = makeWork('w_exp', proj.id, 'O Códice de Cinzas', {
      subtitle: 'Volume Único',
      synopsis: 'Uma jornada pelo arquivo esquecido.',
      workNotes: 'SEGREDO_WORK_NOTE_NAO_EXPORTAR',
      narrativePlanning: {
        premise: 'PREMISSA_INTERNA_SECRETA',
        notes: 'PLANEJAMENTO_SECRETO',
      },
    });
    const part = makePart('p_exp', proj.id, work.id, 'Parte I — Despertar', 1);
    const ch1 = makeChapter('ch_exp_1', proj.id, work.id, 1, {
      partId: part.id,
      title: 'A Biblioteca Submersa',
      content:
        '<h2>Cena Inicial</h2><p>Clara abriu o <strong>tomo</strong> antigo em silêncio.</p><blockquote><p>Nada se perde para sempre.</p></blockquote><hr /><p>No dia seguinte, partiu.</p>',
      authorNotes: 'NOTA_CAPITULO_PRIVADA_DO_AUTOR',
      characterIds: ['ent_secret_id'],
    });
    const ch2 = makeChapter('ch_exp_2', proj.id, work.id, 2, {
      partId: part.id,
      title: 'A Travessia',
      content: '<p>O barco deslizou pela névoa densa do canal.</p>',
      authorNotes: 'OUTRA_NOTA_PRIVADA',
    });

    // DOCX Obra Completa
    const fullDocxBytes = await buildManuscriptDocxBytes({
      work,
      parts: [part],
      chapters: [ch1, ch2],
      scope: 'work',
      includeCoverPage: true,
    });
    const docxZip = await JSZip.loadAsync(fullDocxBytes);
    const docXml = await docxZip.file('word/document.xml')!.async('string');

    assert.ok(docXml.includes('O Códice de Cinzas'));
    assert.ok(docXml.includes('Parte I — Despertar'));
    assert.ok(docXml.includes('A Biblioteca Submersa'));
    assert.ok(docXml.includes('A Travessia'));
    assert.ok(docXml.includes('Clara abriu o '));
    assert.ok(docXml.includes('*   *   *'));

    // Privacidade estrita no DOCX
    assert.equal(docXml.includes('SEGREDO_WORK_NOTE_NAO_EXPORTAR'), false);
    assert.equal(docXml.includes('PREMISSA_INTERNA_SECRETA'), false);
    assert.equal(docXml.includes('NOTA_CAPITULO_PRIVADA_DO_AUTOR'), false);
    assert.equal(docXml.includes('OUTRA_NOTA_PRIVADA'), false);

    // DOCX Capítulo Individual
    const singleDocxBytes = await buildManuscriptDocxBytes({
      work,
      parts: [part],
      chapters: [ch1, ch2],
      scope: 'chapter',
      chapterId: ch2.id,
    });
    const singleDocxZip = await JSZip.loadAsync(singleDocxBytes);
    const singleDocXml = await singleDocxZip.file('word/document.xml')!.async('string');
    assert.ok(singleDocXml.includes('A Travessia'));
    assert.equal(singleDocXml.includes('A Biblioteca Submersa'), false);

    // DOCX Capítulos Selecionados
    const selDocxBytes = await buildManuscriptDocxBytes({
      work,
      parts: [part],
      chapters: [ch1, ch2],
      scope: 'selected',
      selectedChapterIds: [ch1.id],
    });
    const selDocxZip = await JSZip.loadAsync(selDocxBytes);
    const selDocXml = await selDocxZip.file('word/document.xml')!.async('string');
    assert.ok(selDocXml.includes('A Biblioteca Submersa'));
    assert.equal(selDocXml.includes('A Travessia'), false);

    // PDF Obra Completa & Privacidade
    const pdfBytes = buildManuscriptPdfBytes({
      work,
      parts: [part],
      chapters: [ch1, ch2],
      scope: 'work',
      includeCoverPage: true,
    });
    const pdfText = Buffer.from(pdfBytes).toString('latin1');
    assert.ok(pdfText.startsWith('%PDF-'), 'Deve gerar cabeçalho PDF válido');
    assert.ok(pdfText.includes('A Biblioteca Submersa'));
    assert.ok(pdfText.includes('A Travessia'));
    assert.equal(pdfText.includes('SEGREDO_WORK_NOTE_NAO_EXPORTAR'), false);
    assert.equal(pdfText.includes('NOTA_CAPITULO_PRIVADA_DO_AUTOR'), false);
    assert.equal(pdfText.includes('PREMISSA_INTERNA_SECRETA'), false);
  });

  it('8. Backup completo (JSON e ZIP), restauração, duplicação de Universo com remapeamento de IDs e retrocompatibilidade', async () => {
    const proj = makeProject('proj_bak', 'Universo Preservado');
    await codexDB.saveProject(proj);

    const hero = makeCharacter('ent_hero', proj.id, 'Kaelen');
    const loc: Entity = {
      id: 'ent_city',
      projectId: proj.id,
      type: 'lugar',
      name: 'Cidadela Branca',
      tags: [],
      status: 'canonico',
      isFavorite: false,
      sections: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await codexDB.saveEntity(hero);
    await codexDB.saveEntity(loc);

    const tl: TimelineEvent = {
      id: 'tl_1',
      projectId: proj.id,
      title: 'A Grande Ruptura',
      dateDisplay: 'Ano 402',
      entityIds: [hero.id],
      description: 'Queda das muralhas.',
    };
    await codexDB.saveTimelineEvent(tl);

    const sc: StoryScene = {
      id: 'sc_1',
      projectId: proj.id,
      title: 'Conselho de Guerra',
      sceneNumber: 1,
      characterIds: [hero.id],
      status: 'planejada',
    };
    await codexDB.saveStoryScene(sc);

    const work = makeWork('w_bak', proj.id, 'Crônicas da Cidadela', {
      linkedCharacterIds: [hero.id],
    });
    const part = makePart('p_bak', proj.id, work.id, 'Parte Única', 1);
    const ch = makeChapter('ch_bak', proj.id, work.id, 1, {
      partId: part.id,
      title: 'Juramento',
      content: '<p>Kaelen ergueu a lâmina diante da Cidadela Branca.</p>',
      characterIds: [hero.id],
      references: {
        sceneIds: [sc.id],
        timelineEventIds: [tl.id],
        entityIds: [loc.id],
      },
    });

    await codexDB.saveWork(work);
    await codexDB.saveWorkPart(part);
    await codexDB.saveChapter(ch);

    // 1. Duplicação do Universo remapeia IDs mantendo integridade referencial
    const dupProj = await codexDB.duplicateProject(proj.id, 'Universo Espelho');
    const dupWorks = await codexDB.getWorks(dupProj.id);
    const dupParts = await codexDB.getAllWorkPartsByProject(dupProj.id);
    const dupChapters = await codexDB.getAllChaptersByProject(dupProj.id);
    const dupEntities = await codexDB.getEntities(dupProj.id);

    assert.equal(dupWorks.length, 1);
    assert.notEqual(dupWorks[0].id, work.id);
    assert.equal(dupParts.length, 1);
    assert.equal(dupParts[0].workId, dupWorks[0].id);
    assert.equal(dupChapters.length, 1);
    assert.equal(dupChapters[0].workId, dupWorks[0].id);
    assert.equal(dupChapters[0].partId, dupParts[0].id);
    assert.ok(
      dupEntities.some((e) => e.id === dupChapters[0].characterIds[0]),
      'Referência de personagem no capítulo duplicado deve apontar para o novo ID do universo duplicado'
    );

    // 2. Exportação JSON/ZIP e Restauração em ambiente limpo
    const bundle = await buildProjectBackupBundle(proj, [hero, loc], [], [tl]);
    assert.equal((bundle.storyTools.works || []).length, 1);
    assert.equal((bundle.storyTools.chapters || []).length, 1);

    const { zip } = await createFullProjectZipArchive(proj.id);
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    resetEnvironment();

    await importProjectBackupZip(zipBytes);
    const restoredWorks = await codexDB.getWorks(proj.id);
    const restoredChapters = await codexDB.getChaptersByWork('w_bak', proj.id);
    assert.equal(restoredWorks.length, 1);
    assert.equal(restoredWorks[0].title, 'Crônicas da Cidadela');
    assert.equal(restoredChapters.length, 1);
    assert.equal(restoredChapters[0].references.sceneIds[0], 'sc_1');

    // 3. Retrocompatibilidade ao importar bundle antigo sem obras
    resetEnvironment();
    const legacyBundle = {
      schemaVersion: 1,
      appName: 'Story Codex',
      exportedAt: new Date().toISOString(),
      project: makeProject('proj_legacy', 'Universo Antigo'),
      entities: [],
      relations: [],
      timeline: [],
      storyTools: {
        arcs: [],
        motivations: [],
        conflicts: [],
        scenes: [],
        beats: [],
        clues: [],
      },
    };
    const legacyReport = await importProjectBackupJSON(JSON.stringify(legacyBundle));
    assert.equal(legacyReport.project.id, 'proj_legacy');
    assert.deepEqual(await codexDB.getWorks('proj_legacy'), []);
  });

  it('9. Mantém bom desempenho com manuscritos extensos (>60 capítulos / >100k palavras)', async () => {
    const proj = makeProject('proj_perf', 'Saga Extensa');
    const work = makeWork('w_perf', proj.id, 'Obra Monumental');
    const paragraph = '<p>' + Array(250).fill('manuscrito').join(' ') + '</p>';
    const bigChapterHtml = Array(8).fill(paragraph).join(''); // ~2.000 palavras por capítulo

    const chapters: Chapter[] = [];
    for (let i = 1; i <= 60; i++) {
      chapters.push(
        makeChapter(`ch_perf_${i}`, proj.id, work.id, i, {
          title: `Capítulo Longo ${i}`,
          content: bigChapterHtml,
          status: i <= 30 ? 'concluido' : 'em_escrita',
        })
      );
    }

    const start = Date.now();
    const progress = computeWorkProgress(chapters, []);
    const docxBytes = await buildManuscriptDocxBytes({
      work,
      parts: [],
      chapters,
      scope: 'work',
      includeCoverPage: true,
    });
    const elapsedMs = Date.now() - start;

    assert.equal(progress.totalChapters, 60);
    assert.equal(progress.totalWords, 120000);
    assert.equal(progress.completionPercentage, 50);
    assert.ok(docxBytes.byteLength > 10000);
    assert.ok(elapsedMs < 5000, `Processamento e exportação de 120k palavras demorou ${elapsedMs}ms`);
  });
});
