import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { AddressInfo } from 'node:net';

import { INITIAL_PROFILES } from '../src/nomen/data/initialProfiles';
import { LinguisticEngine } from '../src/nomen/engine/linguisticEngine';
import {
  countPhonologicalSyllables,
  splitPhonologicalSyllables,
  validateNameDetailed,
} from '../src/nomen/engine/phonotactics';
import { generateDetailedIPA } from '../src/nomen/utils/phoneticUtils';
import {
  Category,
  CustomRule,
  GenerationFilterState,
  LinguisticProfile,
} from '../src/nomen/types/nomen';
import {
  createNomenExpressApp,
  DEFAULT_GEMINI_MODEL,
  isConfiguredApiKey,
  NomenServiceConfig,
  resolveFreeformMaxOutputTokens,
  resolveGeminiModel,
} from '../src/server/geminiNomenService';
import { parseApiJsonResponse } from '../src/nomen/utils/apiResponse';
import {
  analyzeProfileEvolution,
  validateProfileRules,
} from '../src/nomen/engine/profileRuleValidator';

const BASE_FILTERS: GenerationFilterState = {
  count: 20,
  profileId: 'avenir',
  length: 'todos',
  sonority: 'todas',
  structure: 'todas',
  requiredLetters: '',
  excludedLetters: '',
  letterPreference: 'balanceada',
  syllableCount: 'qualquer',
  customPrefix: '',
  customSuffix: '',
  subCategory: 'Geral',
  characterGender: 'qualquer',
  characterType: 'individual',
  surnameType: 'isolado',
};

function getProfile(id: string): LinguisticProfile {
  const found = INITIAL_PROFILES.find((p) => p.id === id);
  assert.ok(found, `Perfil ${id} deve existir em INITIAL_PROFILES`);
  return JSON.parse(JSON.stringify(found));
}

async function withTestServer<T>(
  config: NomenServiceConfig,
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const app = createNomenExpressApp(config);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('Parte 1 — Sistema Fonotático Silábico e Identidades Linguísticas do NOMEN', () => {
  it('1. Rejeita os sobrenomes defeituosos citados (Avekrobzir, Pzôrvaetgead, Vekbíkdpóstein, Elgvakzâ) com diagnóstico da regra violada', () => {
    const brokenExamples = ['Avekrobzir', 'Pzôrvaetgead', 'Vekbíkdpóstein', 'Elgvakzâ'];

    for (const profile of INITIAL_PROFILES) {
      for (const badName of brokenExamples) {
        const result = LinguisticEngine.validateName(badName, profile, BASE_FILTERS, 'sobrenomes');
        assert.equal(
          result.valid,
          false,
          `O nome inválido "${badName}" deveria ser rejeitado no perfil ${profile.name}`
        );
        assert.ok(
          result.violations.length > 0,
          `A rejeição de "${badName}" em ${profile.name} deve explicar qual regra falhou`
        );
        assert.ok(
          result.violations[0].ruleName && result.violations[0].reason,
          `Violação de "${badName}" deve conter ruleName e reason legíveis`
        );
      }
    }
  });

  it('2. Gera sobrenomes e nomes em todas as 4 identidades sem encontros consonantais proibidos nem letras vedadas', () => {
    const categoriesToVerify: Category[] = [
      'sobrenomes',
      'personagens',
      'lugares',
      'nacoes',
      'astronomia',
      'especies',
      'criaturas',
      'organizacoes',
      'religioes',
    ];

    for (const profile of INITIAL_PROFILES) {
      for (const category of categoriesToVerify) {
        const filters: GenerationFilterState = {
          ...BASE_FILTERS,
          profileId: profile.id,
          count: 20,
        };
        const report = LinguisticEngine.generateNamesWithDiagnostics(
          category,
          profile,
          filters,
          INITIAL_PROFILES
        );

        assert.equal(
          report.results.length,
          20,
          `Deve gerar 20 nomes válidos para ${category} no perfil ${profile.name}`
        );

        for (const item of report.results) {
          assert.equal(item.generationSource, 'motor_procedural');
          const check = validateNameDetailed(item.name, profile, filters, category, {
            mode: 'strict',
          });
          assert.equal(
            check.valid,
            true,
            `Nome gerado "${item.name}" (${category} / ${profile.name}) falhou na validação: ${JSON.stringify(
              check.violations
            )}`
          );

          // Verifica ausência explícita de qualquer cluster proibido
          const lower = item.name.toLowerCase();
          for (const fc of profile.rules.forbiddenClusters) {
            // Apenas sobre raízes do perfil (ignorando preposições de títulos compostos em organizações/religiões)
            if (category === 'sobrenomes' || category === 'personagens') {
              assert.equal(
                lower.includes(fc.toLowerCase()),
                false,
                `"${item.name}" não pode conter o cluster proibido "${fc}" em ${profile.name}`
              );
            }
          }
        }
      }
    }
  });

  it('3. Respeita rigorosamente os limites silábicos do perfil e filtros de quantidade de sílabas', () => {
    for (const profile of INITIAL_PROFILES) {
      const filters: GenerationFilterState = {
        ...BASE_FILTERS,
        profileId: profile.id,
        count: 20,
        surnameType: 'isolado',
      };
      const generated = LinguisticEngine.generateNames('sobrenomes', profile, filters, INITIAL_PROFILES);
      assert.equal(generated.length, 20);

      for (const item of generated) {
        const sylCount = countPhonologicalSyllables(item.name, profile);
        assert.ok(
          sylCount >= profile.rules.minSyllables && sylCount <= profile.rules.maxSyllables,
          `"${item.name}" em ${profile.name} teve ${sylCount} sílabas (esperado entre ${profile.rules.minSyllables} e ${profile.rules.maxSyllables})`
        );
      }

      // Testa filtro explícito de 3 sílabas
      if (profile.rules.minSyllables <= 3 && profile.rules.maxSyllables >= 3) {
        const exact3 = LinguisticEngine.generateNames(
          'sobrenomes',
          profile,
          { ...filters, count: 10, syllableCount: 3 },
          INITIAL_PROFILES
        );
        assert.equal(exact3.length, 10);
        for (const item of exact3) {
          assert.equal(
            countPhonologicalSyllables(item.name, profile),
            3,
            `"${item.name}" deveria ter exatamente 3 sílabas em ${profile.name}`
          );
        }
      }
    }
  });

  it('4. Acentuação gráfica e tônica IPA seguem as convenções de cada perfil (sem múltiplos acentos ou diacríticos proibidos)', () => {
    const accentRegex = /[áéíóúâêôà]/gi;

    for (const profile of INITIAL_PROFILES) {
      const names = LinguisticEngine.generateNames(
        'sobrenomes',
        profile,
        { ...BASE_FILTERS, profileId: profile.id, count: 20, surnameType: 'isolado' },
        INITIAL_PROFILES
      );

      for (const item of names) {
        const accents = item.name.match(accentRegex) || [];
        assert.ok(
          accents.length <= 1,
          `"${item.name}" não pode ter múltiplos acentos gráficos (${accents.length})`
        );

        // Zenith, Kuun Juuret e Etéreo não autorizam vogais com acento agudo/circunflexo
        if (profile.id !== 'avenir') {
          assert.equal(
            accents.length,
            0,
            `"${item.name}" em ${profile.name} não deve conter acentos agudos/circunflexos`
          );
        }

        // Verifica IPA gerado
        assert.ok(item.pronunciation.startsWith('/') && item.pronunciation.endsWith('/'));
        assert.ok(item.pronunciation.includes('ˈ'), `IPA ${item.pronunciation} deve indicar sílaba tônica`);
      }
    }

    // Verifica que palavra com 2 acentos é rejeitada na validação de Avenir
    const avenir = getProfile('avenir');
    const doubleAccentCheck = LinguisticEngine.validateName('Válémont', avenir, BASE_FILTERS, 'sobrenomes');
    assert.equal(doubleAccentCheck.valid, false);
    assert.ok(doubleAccentCheck.violations.some((v) => v.ruleId === 'multiple_stress_accents'));
  });

  it('5. Nomes compostos, nobres e hifenizados respeitam fronteiras, hífens e apóstrofos autorizados pelo perfil', () => {
    const surnameFormats: NonNullable<GenerationFilterState['surnameType']>[] = [
      'isolado',
      'completo',
      'nobre',
      'geografico',
      'oficio',
      'natural',
      'linhagem',
      'hifenizado',
    ];

    for (const profile of INITIAL_PROFILES) {
      for (const surnameType of surnameFormats) {
        const items = LinguisticEngine.generateNames(
          'sobrenomes',
          profile,
          { ...BASE_FILTERS, profileId: profile.id, count: 10, surnameType },
          INITIAL_PROFILES
        );
        assert.equal(items.length, 10, `Formato ${surnameType} em ${profile.name} deve gerar 10 itens`);

        for (const item of items) {
          if (!profile.rules.allowHyphens) {
            assert.equal(
              item.name.includes('-'),
              false,
              `"${item.name}" não pode usar hífen pois ${profile.name} tem allowHyphens=false`
            );
          }
          if (!profile.rules.allowApostrophes) {
            assert.equal(
              /['’]/.test(item.name),
              false,
              `"${item.name}" não pode usar apóstrofo pois ${profile.name} tem allowApostrophes=false`
            );
          }

          const check = LinguisticEngine.validateName(
            item.name,
            profile,
            { ...BASE_FILTERS, profileId: profile.id, surnameType },
            'sobrenomes'
          );
          assert.equal(
            check.valid,
            true,
            `Composto "${item.name}" (${surnameType} / ${profile.name}) violou regras: ${JSON.stringify(
              check.violations
            )}`
          );
        }
      }
    }
  });

  it('6. Aplica todos os tipos de regras personalizadas sobre o nome inteiro e rejeita violações sem remendos aleatórios', () => {
    const customProfile = getProfile('zenith');
    const customRules: CustomRule[] = [
      {
        id: 'r_no_double_end',
        name: 'Sem consoante dupla final',
        description: 'Bloqueia CC no fim',
        conditionType: 'no_double_consonants_end',
        affectedCategories: ['sobrenomes'],
        priority: 1,
        isActive: true,
      },
      {
        id: 'r_forbid_start',
        name: 'Proibir início em Z e G',
        description: 'Sem Z/G inicial',
        conditionType: 'forbidden_starts',
        conditionValue: 'z, g',
        affectedCategories: ['sobrenomes'],
        priority: 2,
        isActive: true,
      },
      {
        id: 'r_ban_b',
        name: 'Banir letra B',
        description: 'Sem B em qualquer posição',
        conditionType: 'letter_ban',
        conditionValue: 'b',
        affectedCategories: ['sobrenomes'],
        priority: 3,
        isActive: true,
      },
      {
        id: 'r_syl_max',
        name: 'Máximo 3 sílabas',
        description: 'Até 3 sílabas',
        conditionType: 'syllable_limit',
        conditionValue: '3',
        affectedCategories: ['sobrenomes'],
        priority: 4,
        isActive: true,
      },
      {
        id: 'r_suffix',
        name: 'Sufixo -mir obrigatório',
        description: 'Termina em mir',
        conditionType: 'category_suffix',
        conditionValue: '-mir',
        affectedCategories: ['sobrenomes'],
        priority: 5,
        isActive: true,
      },
      {
        id: 'r_regex',
        name: 'Regex final mir',
        description: 'Confirma padrão regex',
        conditionType: 'custom_regex',
        conditionValue: '^[A-Za-z]+mir$',
        affectedCategories: ['sobrenomes'],
        priority: 6,
        isActive: true,
      },
    ];
    customProfile.customRules = customRules;

    // Verifica rejeição explícita para candidatos que violam cada regra
    assert.equal(
      LinguisticEngine.validateName('Zevomir', customProfile, BASE_FILTERS, 'sobrenomes').valid,
      false
    );
    assert.equal(
      LinguisticEngine.validateName('Radobmir', customProfile, BASE_FILTERS, 'sobrenomes').valid,
      false
    );
    assert.equal(
      LinguisticEngine.validateName('Radovost', customProfile, BASE_FILTERS, 'sobrenomes').valid,
      false
    );

    const report = LinguisticEngine.generateNamesWithDiagnostics(
      'sobrenomes',
      customProfile,
      { ...BASE_FILTERS, profileId: customProfile.id, count: 10, surnameType: 'isolado' },
      INITIAL_PROFILES
    );
    assert.equal(report.results.length, 10);
    for (const item of report.results) {
      assert.ok(item.name.toLowerCase().endsWith('mir'), `"${item.name}" deve terminar em mir`);
      assert.ok(!/^[zg]/i.test(item.name), `"${item.name}" não pode iniciar com Z ou G`);
      assert.ok(!/b/i.test(item.name), `"${item.name}" não pode conter B`);
      assert.ok(countPhonologicalSyllables(item.name, customProfile) <= 3);
    }
  });

  it('7. Preserva identidades fonéticas independentes (Avenir, Zenith, Kuun Juuret, Etéreo), influência fonética e variações morfológicas válidas', () => {
    const kuunLow = getProfile('kuun-juuret');
    kuunLow.influenceDegree = 0;
    const kuunHigh = getProfile('kuun-juuret');
    kuunHigh.influenceDegree = 100;

    const batchLow = LinguisticEngine.generateNames(
      'sobrenomes',
      kuunLow,
      { ...BASE_FILTERS, profileId: 'kuun-juuret', count: 80 as any, surnameType: 'isolado' },
      INITIAL_PROFILES
    );
    const batchHigh = LinguisticEngine.generateNames(
      'sobrenomes',
      kuunHigh,
      { ...BASE_FILTERS, profileId: 'kuun-juuret', count: 80 as any, surnameType: 'isolado' },
      INITIAL_PROFILES
    );

    const countCharacteristicUralicMarkers = (items: { name: string }[]) =>
      items.filter((i) => /(aa|uu|ii|ee|oo|uo|ie|nen$|vaara$|salmi$|kallio$|mieli$|kannas$)/i.test(i.name)).length;

    assert.ok(
      countCharacteristicUralicMarkers(batchHigh) > countCharacteristicUralicMarkers(batchLow),
      'Maior grau de influência fonética em Kuun Juuret deve aumentar marcas fonéticas e morfológicas características sem violar regras'
    );

    // Verifica que um nome típico de Zenith falha em Kuun Juuret e vice-versa (identidades distintas)
    const zenith = getProfile('zenith');
    const kuun = getProfile('kuun-juuret');
    const etereo = getProfile('etereo');
    assert.equal(
      LinguisticEngine.validateName('Grozgrad', kuun, BASE_FILTERS, 'sobrenomes').valid,
      false,
      'Nome eslavo de Zenith com g/z/gr deve ser rejeitado em Kuun Juuret'
    );
    assert.equal(
      LinguisticEngine.validateName('Tuulikki', etereo, BASE_FILTERS, 'personagens').valid,
      false,
      'Nome com letras duplas e k de Kuun Juuret deve ser rejeitado em Etéreo'
    );

    // Verifica variações morfológicas estruturadas
    const sampleCard = LinguisticEngine.generateNames(
      'sobrenomes',
      zenith,
      { ...BASE_FILTERS, profileId: 'zenith', count: 1 },
      INITIAL_PROFILES
    )[0];
    const variations = LinguisticEngine.generateStructuredVariations(sampleCard, zenith);
    assert.ok(variations.length >= 4, 'Deve gerar ao menos 4 variações morfológicas válidas');
    for (const v of variations) {
      assert.equal(v.name.includes('-'), false, 'Zenith não permite hífens nas variações');
      const vCheck = validateNameDetailed(v.name, zenith, {}, 'sobrenomes', { mode: 'ai' });
      assert.equal(vCheck.valid, true, `Variação "${v.name}" deve respeitar a fonotática de Zenith`);
      assert.ok(splitPhonologicalSyllables(v.name, zenith).length >= 1);
    }
  });
});

describe('Parte 2 — Integração "Gerar com IA" (Gemini API, Servidor Local, Validação e Resiliência)', () => {
  it('Teste 1 — Chamada válida com IA: envia perfil completo, aplica schema JSON e retorna nomes validados com origem ia_gemini', async () => {
    let capturedModel = '';
    let capturedSystemInstruction = '';
    let capturedConfig: Record<string, any> | undefined;
    const etereo = getProfile('etereo');

    await withTestServer(
      {
        getApiKey: () => 'AIzaSyTestValidKeyForUnitSuite123456789',
        modelsClientFactory: () => ({
          generateContent: async ({ model, config }) => {
            capturedModel = model;
            capturedConfig = config;
            capturedSystemInstruction = config?.systemInstruction || '';
            return {
              text: JSON.stringify({
                results: [
                  {
                    name: 'Caeloris',
                    category: 'lugares',
                    subCategory: 'Cidade Portuária',
                    linguisticOrigin: 'Etéreo',
                    pronunciation: '/ka.e.ˈlo.ris/',
                    meaning: 'Porto das águas translúcidas',
                    notes: 'Inspirado nas vogais abertas de Etéreo',
                  },
                  {
                    name: 'Myrvael',
                    category: 'lugares',
                    subCategory: 'Cidade Portuária',
                    linguisticOrigin: 'Etéreo',
                    pronunciation: '/mir.ˈva.el/',
                    meaning: 'Espelho da brisa marinha',
                    notes: 'Estrutura fluida sem oclusivas proibidas',
                  },
                ],
              }),
            };
          },
        }),
      },
      async (baseUrl) => {
        const statusRes = await fetch(`${baseUrl}/api/status`);
        assert.equal(statusRes.status, 200);
        const statusJson = await statusRes.json();
        assert.equal(statusJson.aiAvailable, true);
        assert.equal(statusJson.model, DEFAULT_GEMINI_MODEL);
        const prevEnvModel = process.env.GEMINI_MODEL;
        try {
          process.env.GEMINI_MODEL = 'gemini-3.8-flash';
          assert.equal(resolveGeminiModel(), 'gemini-3.5-flash-lite');
        } finally {
          if (prevEnvModel === undefined) delete process.env.GEMINI_MODEL;
          else process.env.GEMINI_MODEL = prevEnvModel;
        }

        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Nome de uma cidade portuária de Etéreo',
            count: 2,
            category: 'lugares',
            profile: etereo,
          }),
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.ok, true);
        assert.equal(data.source, 'ia_gemini');
        assert.equal(capturedModel, 'gemini-3.5-flash-lite');
        assert.equal(
          'temperature' in (capturedConfig || {}),
          true
        );
        assert.ok(capturedSystemInstruction.includes('Etéreo'));
        assert.ok(capturedSystemInstruction.includes('Consoantes PROIBIDAS'));
        assert.equal(data.results.length, 2);
        assert.equal(data.results[0].generationSource, 'ia_gemini');
        assert.equal(data.results[0].name, 'Caeloris');
      }
    );

    // Caso exista chave real configurada no ambiente de execução, executa também verificação real ponta a ponta
    if (isConfiguredApiKey(process.env.GEMINI_API_KEY)) {
      await withTestServer({ getTimeoutMs: () => 90000 }, async (baseUrl) => {
        const liveRes = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Sobrenome nobre de Avenir',
            count: 2,
            category: 'sobrenomes',
            profile: getProfile('avenir'),
          }),
        });
        const liveData = await liveRes.json();
        if (liveRes.status === 200) {
          assert.equal(liveData.ok, true);
          assert.equal(liveData.source, 'ia_gemini');
          assert.ok(liveData.results.length >= 1);
          assert.equal(liveData.results[0].generationSource, 'ia_gemini');
        } else {
          // Se o endpoint externo Gemini estiver com sobrecarga temporária (503), timeout (504) ou cota (429),
          // valida que a resposta é erro estruturado explícito sem vazar segredo nem gerar fallback procedural.
          assert.ok(
            [429, 503, 504].includes(liveRes.status),
            `Status inesperado na chamada ao vivo: ${liveRes.status} (${JSON.stringify(liveData)})`
          );
          assert.equal(liveData.ok, false);
          assert.equal(liveData.results, undefined);
        }
      });
    }
  });

  it('Teste 2 — Chave ausente (MISSING_API_KEY): retorna HTTP 503 claro sem expor segredos nem mascarar com motor procedural', async () => {
    await withTestServer(
      {
        getApiKey: () => 'MY_GEMINI_API_KEY', // placeholder deve ser tratado como ausente
      },
      async (baseUrl) => {
        const statusRes = await fetch(`${baseUrl}/api/status`);
        const statusData = await statusRes.json();
        assert.equal(statusData.aiAvailable, false);
        assert.equal(statusData.reasonCode, 'MISSING_API_KEY');

        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Cidade sagrada de Avenir',
            count: 5,
            profile: getProfile('avenir'),
          }),
        });

        assert.equal(res.status, 503);
        const data = await res.json();
        assert.equal(data.ok, false);
        assert.equal(data.code, 'MISSING_API_KEY');
        assert.equal(data.results, undefined);
        assert.ok(data.error.includes('GEMINI_API_KEY'));
      }
    );
  });

  it('Teste 3 — Servidor indisponível e ausência de fallback silencioso no cliente', async () => {
    // Verifica falha limpa de conexão em porta fechada
    await assert.rejects(
      async () => {
        await fetch('http://127.0.0.1:59999/api/generate-freeform', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: 'Teste sem servidor' }),
        });
      },
      (err: any) => Boolean(err)
    );

    // Verifica no código do HubGenerator que handleAISubmit NUNCA invoca generateWithProceduralEngine automaticamente
    const hubCode = fs.readFileSync(
      path.resolve(process.cwd(), 'src/nomen/components/generator/HubGenerator.tsx'),
      'utf8'
    );
    const aiSubmitStart = hubCode.indexOf('const handleAISubmit =');
    const aiSubmitEnd = hubCode.indexOf('const handleSaveAll =');
    assert.ok(aiSubmitStart !== -1 && aiSubmitEnd > aiSubmitStart);
    const aiSubmitBody = hubCode.slice(aiSubmitStart, aiSubmitEnd);
    assert.equal(
      aiSubmitBody.includes('generateWithProceduralEngine('),
      false,
      'handleAISubmit não pode acionar generateWithProceduralEngine silenciosamente em caso de erro'
    );
  });

  it('Teste 4 — Modelo inválido (MODEL_UNAVAILABLE): captura erro 404 do modelo e retorna diagnóstico específico', async () => {
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForModelErrorTest123456789',
        getModel: () => 'gemini-99.9-nonexistent-model',
        modelsClientFactory: () => ({
          generateContent: async ({ model }) => {
            const err: any = new Error(`models/${model} is not found for API version v1beta`);
            err.status = 404;
            throw err;
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Estrela antiga',
            count: 3,
          }),
        });

        assert.equal(res.status, 404);
        const data = await res.json();
        assert.equal(data.ok, false);
        assert.equal(data.code, 'MODEL_UNAVAILABLE');
      }
    );
  });

  it('Teste 5 — Resposta malformada do Gemini (INVALID_MODEL_RESPONSE): rejeita JSON quebrado ou fora do schema', async () => {
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForMalformedJson123456789',
        modelsClientFactory: () => ({
          generateContent: async () => ({
            text: 'Claro! Aqui estão alguns nomes: 1. Valemont, 2. Aurelia {json_invalido',
          }),
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Nomes de Avenir',
            count: 3,
          }),
        });

        assert.equal(res.status, 502);
        const data = await res.json();
        assert.equal(data.ok, false);
        assert.equal(data.code, 'INVALID_MODEL_RESPONSE');
      }
    );
  });

  it('Teste 6 — Violação das regras linguísticas pela IA: faz no máximo 1 retry guiado e rejeita (422 VALIDATION_FAILED) se persistir inválido', async () => {
    const kuun = getProfile('kuun-juuret');

    // Subcaso 6A: Primeira tentativa viola consoantes proibidas (g, z), 1º retry corrige para nomes válidos de Kuun Juuret
    let callCountA = 0;
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForValidationRetry12345678',
        modelsClientFactory: () => ({
          generateContent: async ({ contents }) => {
            callCountA++;
            if (callCountA === 1) {
              return {
                text: JSON.stringify({
                  results: [
                    { name: 'Grozgrad', meaning: 'Fortaleza proibida em Kuun Juuret' },
                    { name: 'Zevomir', meaning: 'Consoantes proibidas z e v' },
                  ],
                }),
              };
            }
            assert.ok(
              contents.includes('CORREÇÃO FONOTÁTICA OBRIGATÓRIA'),
              'O retry deve informar ao modelo quais nomes e regras falharam'
            );
            return {
              text: JSON.stringify({
                results: [
                  { name: 'Kallionen', meaning: 'Colina de pedra serena' },
                  { name: 'Saarimieli', meaning: 'Espírito da ilha silenciosa' },
                ],
              }),
            };
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Sobrenomes de Kuun Juuret',
            count: 2,
            category: 'sobrenomes',
            profile: kuun,
          }),
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(callCountA, 2);
        assert.equal(data.validationSummary.retried, true);
        assert.equal(data.results.length, 2);
        assert.equal(data.results[0].name, 'Kallionen');
      }
    );

    // Subcaso 6B: Modelo insiste em violar regras nas 2 tentativas -> retorna 422 VALIDATION_FAILED sem loop infinito
    let callCountB = 0;
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForPersistentFailure123456',
        modelsClientFactory: () => ({
          generateContent: async () => {
            callCountB++;
            return {
              text: JSON.stringify({
                results: [{ name: 'Pzôrvaetgead', meaning: 'Inválido' }],
              }),
            };
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Sobrenomes de Kuun Juuret',
            count: 2,
            category: 'sobrenomes',
            profile: kuun,
          }),
        });

        assert.equal(res.status, 422);
        assert.equal(callCountB, 2, 'Deve realizar no máximo 1 nova tentativa (total 2 chamadas)');
        const data = await res.json();
        assert.equal(data.ok, false);
        assert.equal(data.code, 'VALIDATION_FAILED');
        assert.ok(Array.isArray(data.rejections) && data.rejections.length > 0);
      }
    );
  });

  it('Teste 7 — Timeout (504 TIMEOUT): encerra no limite configurado sem expor chave nem misturar resultado procedural', async () => {
    const secretKey = 'AIzaSySuperSecretKeyNeverExpose999888777';

    await withTestServer(
      {
        getApiKey: () => secretKey,
        getTimeoutMs: () => 80,
        modelsClientFactory: () => ({
          generateContent: async () => {
            await new Promise((resolve) => setTimeout(resolve, 300));
            return { text: JSON.stringify({ results: [{ name: 'TardeDemais', meaning: 'Lento' }] }) };
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Cidade distante',
            count: 3,
          }),
        });

        assert.equal(res.status, 504);
        const rawBody = await res.text();
        assert.equal(rawBody.includes(secretKey), false, 'Nunca deve vazar a chave de API');
        const data = JSON.parse(rawBody);
        assert.equal(data.ok, false);
        assert.equal(data.code, 'TIMEOUT');
        assert.equal(data.results, undefined);
      }
    );
  });

  it('Teste 8 — Geração instantânea independente: funciona 100% local e offline sem GEMINI_API_KEY', () => {
    const previousKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      for (const profile of INITIAL_PROFILES) {
        const localNames = LinguisticEngine.generateNames(
          'sobrenomes',
          profile,
          { ...BASE_FILTERS, profileId: profile.id, count: 10 },
          INITIAL_PROFILES
        );
        assert.equal(localNames.length, 10);
        assert.ok(localNames.every((n) => n.generationSource === 'motor_procedural'));
      }
    } finally {
      if (previousKey !== undefined) process.env.GEMINI_API_KEY = previousKey;
    }
  });

  it('Teste 9 — Inicialização por iniciar.bat e proteção da chave GEMINI_API_KEY no código-fonte', () => {
    const batContent = fs.readFileSync(path.resolve(process.cwd(), 'iniciar.bat'), 'utf8');
    assert.ok(batContent.includes('where node'), 'iniciar.bat deve verificar instalação do Node.js');
    assert.ok(batContent.includes('npm install'), 'iniciar.bat deve instalar dependências se ausentes');
    assert.ok(batContent.includes('npm run dev'), 'iniciar.bat deve iniciar o servidor local');
    assert.ok(
      batContent.includes('/api/status'),
      'iniciar.bat deve aguardar /api/status antes de abrir o navegador'
    );

    const gitignore = fs.readFileSync(path.resolve(process.cwd(), '.gitignore'), 'utf8');
    assert.ok(gitignore.includes('.env'), '.gitignore deve ignorar arquivos .env');

    const envExample = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
    assert.ok(!/AIza[0-9A-Za-z\-_]{20,}/.test(envExample), '.env.example não pode conter chave real');

    // Garante que nenhum arquivo do frontend (src/nomen) importa @google/genai ou lê GEMINI_API_KEY
    const walkDir = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walkDir(full));
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
      return files;
    };

    for (const clientFile of walkDir(path.resolve(process.cwd(), 'src/nomen'))) {
      const content = fs.readFileSync(clientFile, 'utf8');
      assert.equal(
        content.includes('@google/genai'),
        false,
        `Arquivo cliente ${clientFile} não deve importar @google/genai`
      );
      assert.equal(
        content.includes('process.env.GEMINI_API_KEY'),
        false,
        `Arquivo cliente ${clientFile} não deve acessar process.env.GEMINI_API_KEY`
      );
    }
  });

  it('Teste 10 — Categorias e perfis múltiplos via IA: Avenir, Zenith, Kuun Juuret e Etéreo recebem e validam seus próprios inventários', async () => {
    const mockValidSamplesByProfile: Record<string, { name: string; meaning: string }[]> = {
      avenir: [
        { name: 'Clarimont', meaning: 'Abrigo das colinas claras' },
        { name: 'Belgard', meaning: 'Guardião sereno do vale' },
      ],
      zenith: [
        { name: 'Vostomir', meaning: 'Vigia do vento leste' },
        { name: 'Voronkov', meaning: 'Forja da linhagem antiga' },
      ],
      'kuun-juuret': [
        { name: 'Tuulivaara', meaning: 'Colina onde o vento sussurra' },
        { name: 'Vesisalmi', meaning: 'Estreito das águas calmas' },
      ],
      etereo: [
        { name: 'Thaenoris', meaning: 'Cântico do crepúsculo' },
        { name: 'Caelyris', meaning: 'Sopro da abóbada celeste' },
      ],
      'origem-desconhecida': [
        { name: 'Vholmor', meaning: 'Eco das pedras antigas' },
        { name: 'Khorul', meaning: 'Fenda primordial nas eras remotas' },
      ],
    };

    const categories: Record<string, Category> = {
      avenir: 'sobrenomes',
      zenith: 'sobrenomes',
      'kuun-juuret': 'lugares',
      etereo: 'astronomia',
      'origem-desconhecida': 'criaturas',
    };

    for (const profile of INITIAL_PROFILES) {
      await withTestServer(
        {
          getApiKey: () => 'AIzaSyMultiProfileValidationKey123456789',
          modelsClientFactory: () => ({
            generateContent: async ({ config }) => {
              assert.ok(
                config?.systemInstruction?.includes(profile.name),
                `Prompt de sistema deve incluir o perfil ${profile.name}`
              );
              return {
                text: JSON.stringify({
                  results: mockValidSamplesByProfile[profile.id],
                }),
              };
            },
          }),
        },
        async (baseUrl) => {
          const cat = categories[profile.id];
          const res = await fetch(`${baseUrl}/api/generate-freeform`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: `Gerar nomes para ${profile.name}`,
              count: 2,
              category: cat,
              profile,
            }),
          });

          assert.equal(res.status, 200, `Falha inesperada no perfil ${profile.name}`);
          const data = await res.json();
          assert.equal(data.results.length, 2);
          for (const item of data.results) {
            assert.equal(item.generationSource, 'ia_gemini');
            assert.equal(item.linguisticOrigin, profile.name);
            assert.equal(item.category, cat);
            const check = validateNameDetailed(item.name, profile, {}, cat, { mode: 'ai' });
            assert.equal(check.valid, true);
          }
        }
      );
    }
  });

  it('Teste 11 — Guarda HTTP/JSON contra HTML SPA fallback (HTTP 200) e rotas /api inexistentes (404 JSON)', async () => {
    const fakeHtmlResponse = new Response('<!doctype html><html><body>Story Codex</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });

    await assert.rejects(
      () => parseApiJsonResponse(fakeHtmlResponse),
      (err: any) =>
        err?.code === 'INVALID_SERVER_JSON' &&
        err?.httpStatus === 200 &&
        String(err?.contentType).includes('text/html') &&
        err?.isHtmlFallback === true
    );

    const fakeBrokenText = new Response('<html><head></head></html>', {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
    await assert.rejects(
      () => parseApiJsonResponse(fakeBrokenText),
      (err: any) => err?.code === 'INVALID_SERVER_JSON' && err?.isHtmlFallback === true
    );

    await withTestServer(
      { getApiKey: () => 'AIzaSyFakeKeyForApi404Check123456789' },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/rota-inexistente-nomen`);
        assert.equal(res.status, 404);
        assert.ok((res.headers.get('content-type') || '').includes('application/json'));
        const body = await res.json();
        assert.equal(body.ok, false);
        assert.equal(body.code, 'API_ROUTE_NOT_FOUND');
      }
    );
  });

  it('Teste 12 — Validador determinístico de regras (validateProfileRules): rejeita contradições e valida perfis sãos com amostras reais', () => {
    const validReport = validateProfileRules(getProfile('avenir'));
    assert.equal(validReport.valid, true);
    assert.equal(validReport.errors.length, 0);
    assert.ok(validReport.sampleNames.length > 0, 'Perfil válido deve gerar nomes de teste');

    const base = getProfile('avenir');
    const brokenProfile: LinguisticProfile = {
      ...base,
      rules: {
        ...base.rules,
        vowels: ['a', 'e'],
        forbiddenVowels: ['e'],
        permittedClusters: ['st', 'pr'],
        forbiddenClusters: ['pr'],
        syllableStructures: ['CC', 'XYZ'],
        minSyllables: 5,
        maxSyllables: 2,
      },
      customRules: [
        {
          id: 'bad-rx',
          name: 'Regex quebrada',
          conditionType: 'custom_regex',
          conditionValue: '[unclosed-bracket',
          description: 'Regex quebrada',
          affectedCategories: [],
          priority: 1,
          isActive: true,
        },
      ],
    };

    const brokenReport = validateProfileRules(brokenProfile);
    assert.equal(brokenReport.valid, false);
    assert.ok(brokenReport.errors.some((e) => /Conflito vocálico/i.test(e)));
    assert.ok(brokenReport.errors.some((e) => /Conflito de encontros/i.test(e)));
    assert.ok(brokenReport.errors.some((e) => /Estrutura silábica inválida/i.test(e)));
    assert.ok(brokenReport.errors.some((e) => /máximo de sílabas/i.test(e)));
    assert.ok(brokenReport.errors.some((e) => /Expressão regular inválida/i.test(e)));
  });

  it('Teste 13 — Criação e evolução de regras linguísticas via IA (/api/generate-profile-rules)', async () => {
    const avenir = getProfile('avenir');

    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForProfileRules123456789',
        modelsClientFactory: () => ({
          generateContent: async ({ model }) => {
            assert.equal(model, 'gemini-3.5-flash-lite');
            return {
              text: JSON.stringify({
                name: 'Neo-Avenir Boreal',
                description: 'Evolução glacial de Avenir após séculos de isolamento ao norte.',
                evolutionNotes: 'Endureceu líquidas e restringiu vogais quentes.',
                evolutionRationale: 'Adaptação histórica ao norte glacial preservando cadência líquida.',
                historicalPeriod: 'Quarta Era Boreal',
                rules: {
                  vowels: ['a', 'e', 'i', 'o', 'y'],
                  forbiddenVowels: ['u'],
                  consonants: ['v', 'l', 'r', 'n', 's', 't', 'k', 'm', 'f'],
                  forbiddenConsonants: ['b', 'g', 'z'],
                  permittedClusters: ['st', 'kl', 'vr', 'tr', 'sl'],
                  forbiddenClusters: ['zz', 'xx'],
                  syllableStructures: ['CV', 'CVC', 'V', 'VC'],
                  minSyllables: 2,
                  maxSyllables: 4,
                  stressPattern: 'paroxitona',
                  soundTone: 'marcante',
                  prefixes: ['Val', 'Kal', 'Ser', 'Nor'],
                  suffixes: ['is', 'or', 'en', 'ar'],
                  endings: ['r', 's', 'n', 'a', 'e'],
                  approvedExamples: ['Kalenor', 'Valeris', 'Sertan'],
                },
                customRules: [
                  {
                    name: 'Sufixo boreal',
                    conditionType: 'category_suffix',
                    conditionValue: 'is',
                    description: 'Terminação fluida boreal',
                    affectedCategories: ['sobrenomes'],
                    priority: 1,
                    isActive: true,
                  },
                ],
              }),
            };
          },
        }),
      },
      async (baseUrl) => {
        // Rejeita prompt vazio
        const emptyRes = await fetch(`${baseUrl}/api/generate-profile-rules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'new', prompt: '  ' }),
        });
        assert.equal(emptyRes.status, 400);

        // Rejeita modo evolve sem perfil de referência
        const missingRefRes = await fetch(`${baseUrl}/api/generate-profile-rules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'evolve', prompt: 'Evoluir 400 anos no ártico' }),
        });
        assert.equal(missingRefRes.status, 400);

        // Modo evolve com perfil de referência retorna proposta validada, amostras e análise evolutiva
        const evolveRes = await fetch(`${baseUrl}/api/generate-profile-rules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'evolve',
            prompt: 'Evoluir 500 anos para uma região boreal fria e marítima',
            referenceProfile: avenir,
          }),
        });

        assert.equal(evolveRes.status, 200);
        const data = await evolveRes.json();
        assert.equal(data.ok, true);
        assert.equal(data.mode, 'evolve');
        assert.equal(data.model, 'gemini-3.5-flash-lite');
        assert.equal(data.proposal.profile.ancestralProfileId, avenir.id);
        assert.equal(data.proposal.profile.historicalPeriod, 'Quarta Era Boreal');
        assert.equal(data.proposal.validation.valid, true);
        assert.ok(Array.isArray(data.proposal.sampleNames) && data.proposal.sampleNames.length > 0);
        assert.ok(data.proposal.evolutionAnalysis);
        assert.ok(
          data.proposal.evolutionAnalysis.addedTraits.some((t: string) => t.includes('k'))
        );

        const localDiff = analyzeProfileEvolution(avenir, data.proposal.profile);
        assert.ok(localDiff.removedTraits.some((t) => t.includes('u')));
      }
    );
  });

  it('Teste 14 — Suporte pleno a Unicode e diacríticos (ä, ë, ï, ö, ü, á, é, í, ó, ú, š, ž) na validação e geração procedural', () => {
    // Todos os perfis iniciais devem passar validateProfileRules sem erros críticos
    for (const preset of INITIAL_PROFILES) {
      const rep = validateProfileRules(preset);
      assert.equal(rep.valid, true, `Preset ${preset.name} falhou: ${rep.errors.join('; ')}`);
    }

    const base = getProfile('avenir');
    const tremaProfile: LinguisticProfile = {
      ...base,
      id: 'prof_trema',
      name: 'Vaelïr Boreal',
      rules: {
        ...base.rules,
        vowels: ['ä', 'ë', 'ï', 'ö', 'ü'],
        forbiddenVowels: [],
        predominantVowels: ['ä', 'ë', 'ï'],
        diphthongs: ['äë', 'ïö'],
        vowelSequences: ['äë', 'ïö'],
        consonants: ['l', 'm', 'n', 'r', 's', 'š', 'ž'],
        forbiddenConsonants: [],
        predominantConsonants: ['l', 'r', 'š'],
        permittedClusters: ['sl', 'nr'],
        forbiddenClusters: [],
        syllableStructures: ['CV', 'CVC', 'V'],
        minSyllables: 2,
        maxSyllables: 3,
        prefixes: ['Lë', 'Šä'],
        suffixes: ['ïr', 'ön'],
        endings: ['ä', 'ë', 'ï', 'r'],
        approvedExamples: ['Šälïr', 'Lëžön'],
      },
      customRules: [],
    };

    const tremaReport = validateProfileRules(tremaProfile);
    assert.equal(tremaReport.valid, true, `Trema deveria validar: ${tremaReport.errors.join('; ')}`);
    assert.equal(tremaReport.canApply, true);
    assert.ok(tremaReport.sampleNames.length > 0, 'Deve gerar amostras válidas com ä/ë/ï/ö/ü e š/ž');
    assert.ok(
      tremaReport.sampleNames.some((n) => /[äëïöü]/i.test(n)),
      `Amostras devem preservar diacríticos originais: ${tremaReport.sampleNames.join(', ')}`
    );

    const generated = LinguisticEngine.generateNames(
      'personagens',
      tremaProfile,
      { ...BASE_FILTERS, profileId: tremaProfile.id, count: 10 },
      [tremaProfile]
    );
    assert.equal(generated.length, 10);
    for (const item of generated) {
      assert.ok(/[äëïöü]/i.test(item.name), `"${item.name}" deve preservar vogais com trema`);
      const check = validateNameDetailed(item.name, tremaProfile, BASE_FILTERS, 'personagens', {
        mode: 'strict',
      });
      assert.equal(check.valid, true, `"${item.name}" falhou: ${JSON.stringify(check.violations)}`);
    }

    // Perfil exclusivamente com vogais acentuadas (á, é, í, ó, ú) também preserva acentuação sem converter para ASCII
    const acuteProfile: LinguisticProfile = {
      ...tremaProfile,
      id: 'prof_acute',
      name: 'Solárion',
      rules: {
        ...tremaProfile.rules,
        vowels: ['á', 'é', 'í', 'ó', 'ú'],
        predominantVowels: ['á', 'é'],
        diphthongs: [],
        vowelSequences: [],
        consonants: ['l', 'm', 'n', 'r', 's', 't'],
        prefixes: ['Lá', 'Sér'],
        suffixes: ['ón', 'ír'],
        endings: ['á', 'é', 'r'],
        approvedExamples: ['Sérón', 'Lárír'],
      },
    };
    const acuteReport = validateProfileRules(acuteProfile);
    assert.equal(acuteReport.valid, true, `Vogais agudas deveriam validar: ${acuteReport.errors.join('; ')}`);
    assert.ok(acuteReport.sampleNames.length > 0);
    assert.ok(acuteReport.sampleNames.some((n) => /[áéíóú]/i.test(n)));
  });

  it('Teste 15 — Separa erros críticos (números/símbolos/bloqueios reais) de avisos não bloqueantes e recomendações', () => {
    const base = getProfile('avenir');

    // Números e símbolos não alfabéticos devem gerar erros críticos específicos
    const badCharsProfile: LinguisticProfile = {
      ...base,
      rules: {
        ...base.rules,
        vowels: ['a', '1', '@'],
        consonants: ['l', 'm', 'r', 'b2', '!'],
      },
    };
    const badReport = validateProfileRules(badCharsProfile);
    assert.equal(badReport.valid, false);
    assert.equal(badReport.canApply, false);
    assert.ok(badReport.errors.some((e) => /numérico/i.test(e)));
    assert.ok(badReport.errors.some((e) => /Símbolo|inválid/i.test(e)));

    // Incompatibilidade não fatal (ex: prefixo fora do alfabeto, CC sem clusters) gera aviso sem bloquear criação
    const warningOnlyProfile: LinguisticProfile = {
      ...base,
      rules: {
        ...base.rules,
        vowels: ['a', 'e', 'i'],
        consonants: ['l', 'm', 'n', 'r'],
        permittedClusters: [],
        syllableStructures: ['CV', 'CCV'],
        prefixes: ['Zyx'],
        suffixes: [],
        endings: ['a', 'e'],
        approvedExamples: [],
      },
      customRules: [],
    };
    const warningReport = validateProfileRules(warningOnlyProfile);
    assert.equal(warningReport.valid, true, `Avisos não devem bloquear: ${warningReport.errors.join('; ')}`);
    assert.equal(warningReport.canApply, true);
    assert.equal(warningReport.errors.length, 0);
    assert.ok(warningReport.warnings.length > 0, 'Deve emitir aviso sobre estrutura CC sem encontros ou prefixo fora do alfabeto');
  });

  it('Teste 16 — Modal de revisão de regras (AiProfileRulesModal) usa portal, altura responsiva dvh, rolagem central e distinção de severidade', () => {
    const modalSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/nomen/components/profiles/AiProfileRulesModal.tsx'),
      'utf8'
    );
    assert.ok(modalSource.includes('createPortal'), 'Deve usar createPortal para evitar clipping sob o Header');
    assert.ok(modalSource.includes('100dvh'), 'Deve limitar altura máxima ao viewport com dvh');
    assert.ok(modalSource.includes('flex-1 min-h-0 overflow-y-auto overscroll-contain'), 'Apenas o corpo central deve rolar');
    assert.ok(modalSource.includes('shrink-0'), 'Cabeçalho e rodapé devem permanecer fixos');
    assert.ok(modalSource.includes('Erros Críticos'), 'Deve exibir seção dedicada a erros críticos');
    assert.ok(modalSource.includes('não impede a criação'), 'Deve deixar explícito que avisos não bloqueiam a criação');
    assert.ok(modalSource.includes('Recomendações fonológicas'), 'Deve exibir recomendações separadas');
  });

  it('Teste 17 — /api/generate-profile-rules retorna JSON válido nos 3 modos (new, modify, evolve), preserva regras em modify, vincula ancestral em evolve e gera nomes no motor', async () => {
    const avenir = getProfile('avenir');

    // 1) Modo "new": cria perfil inédito e compatível com LinguisticEngine
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForModeNew1234567890',
        modelsClientFactory: () => ({
          generateContent: async () => ({
            text: JSON.stringify({
              name: 'Pelágio Arquipelágico',
              associatedCulture: 'Navegadores das Ilhas Turquesa',
              description: 'Idioma marítimo melódico rico em vogais abertas e líquidas.',
              rules: {
                vowels: ['a', 'e', 'i', 'o'],
                forbiddenVowels: ['u'],
                consonants: ['l', 'm', 'n', 'r', 's', 'v', 't'],
                forbiddenConsonants: ['k', 'x', 'z'],
                permittedClusters: ['sl', 'tr', 'vr'],
                forbiddenClusters: ['kt', 'xz'],
                syllableStructures: ['CV', 'V', 'CVC'],
                minSyllables: 2,
                maxSyllables: 3,
                stressPattern: 'paroxitona',
                soundTone: 'suave',
                prefixes: ['Mar', 'Vel'],
                suffixes: ['ia', 'or', 'el'],
                endings: ['a', 'e', 'o', 'l'],
                approvedExamples: ['Mavelia', 'Selor', 'Valeno'],
              },
            }),
          }),
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-profile-rules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'new',
            prompt: 'Língua marítima melódica com vogais abertas e líquidas.',
          }),
        });
        assert.equal(res.status, 200);
        assert.ok((res.headers.get('content-type') || '').includes('application/json'));
        const data = await res.json();
        assert.equal(data.ok, true);
        assert.equal(data.mode, 'new');
        assert.equal(data.proposal.validation.valid, true);
        assert.equal(data.proposal.profile.ancestralProfileId, undefined);

        const generated = LinguisticEngine.generateNames(
          'personagens',
          data.proposal.profile,
          { ...BASE_FILTERS, profileId: data.proposal.profile.id, count: 5 },
          [data.proposal.profile]
        );
        assert.equal(generated.length, 5);
        for (const item of generated) {
          assert.ok(item.name.trim().length > 0);
        }
      }
    );

    // 2) Modo "modify": preserva campos e customRules do perfil de referência quando omitidos pela IA
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForModeModify123456',
        modelsClientFactory: () => ({
          generateContent: async () => ({
            text: JSON.stringify({
              name: avenir.name,
              description: `${avenir.description} (Refinado com cadência lírica).`,
              rules: {
                vowels: [...avenir.rules.vowels],
                consonants: [...avenir.rules.consonants],
                syllableStructures: [...avenir.rules.syllableStructures],
                minSyllables: avenir.rules.minSyllables,
                maxSyllables: avenir.rules.maxSyllables,
                stressPattern: avenir.rules.stressPattern,
                soundTone: 'lírica',
                // Campos opcionais propositalmente omitidos para validar preservação
              },
            }),
          }),
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-profile-rules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'modify',
            prompt: 'Refinar a sonoridade para cadência lírica preservando regras anteriores.',
            referenceProfile: avenir,
          }),
        });
        assert.equal(res.status, 200);
        assert.ok((res.headers.get('content-type') || '').includes('application/json'));
        const data = await res.json();
        assert.equal(data.ok, true);
        assert.equal(data.mode, 'modify');
        assert.equal(data.proposal.profile.rules.soundTone, 'lírica');
        assert.deepEqual(data.proposal.profile.rules.prefixes, avenir.rules.prefixes);
        assert.deepEqual(data.proposal.profile.rules.suffixes, avenir.rules.suffixes);
        assert.deepEqual(data.proposal.profile.rules.permittedClusters, avenir.rules.permittedClusters);
        assert.equal(data.proposal.profile.customRules.length, avenir.customRules.length);
        assert.equal(data.proposal.validation.valid, true);
      }
    );

    // 3) Modo "evolve": vincula ancestralProfileId ao perfil-mãe e funciona no motor procedural
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForModeEvolve123456',
        modelsClientFactory: () => ({
          generateContent: async () => ({
            text: JSON.stringify({
              name: 'Alto-Avenir Litorâneo',
              description: 'Dialeto descendente com redução consonantal final.',
              evolutionNotes: 'Queda de oclusivas finais após migração costeira.',
              evolutionRationale: 'Suavização costeira mantendo núcleo líquido de Avenir.',
              rules: {
                vowels: ['a', 'e', 'i', 'o'],
                consonants: ['l', 'm', 'n', 'r', 's', 'v'],
                permittedClusters: ['sl', 'vr', 'ml'],
                syllableStructures: ['CV', 'V', 'CVC'],
                minSyllables: 2,
                maxSyllables: 3,
                stressPattern: 'paroxitona',
                soundTone: 'suave',
                endings: ['a', 'e', 'i', 'l'],
              },
            }),
          }),
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-profile-rules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'evolve',
            prompt: 'Evoluir 300 anos em cidades portuárias com suavização consonantal.',
            referenceProfileId: avenir.id,
          }),
        });
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.ok, true);
        assert.equal(data.mode, 'evolve');
        assert.equal(data.proposal.profile.ancestralProfileId, avenir.id);
        assert.ok(data.proposal.evolutionAnalysis.rationale.length > 0);
        assert.equal(data.proposal.validation.valid, true);

        const generated = LinguisticEngine.generateNames(
          'lugares',
          data.proposal.profile,
          { ...BASE_FILTERS, profileId: data.proposal.profile.id, count: 5 },
          [avenir, data.proposal.profile]
        );
        assert.equal(generated.length, 5);
      }
    );
  });

  it('Teste 18 — /api/status, erros JSON estruturados (400/404) e diferenciação HTML fallback vs erro HTTP em parseApiJsonResponse', async () => {
    // HTML fallback mesmo com HTTP 200 deve gerar INVALID_SERVER_JSON com isHtmlFallback=true
    const html200 = new Response('<!DOCTYPE html><html><body>SPA</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    await assert.rejects(
      () => parseApiJsonResponse(html200, '/api/generate-profile-rules'),
      (err: any) => err?.code === 'INVALID_SERVER_JSON' && err?.isHtmlFallback === true
    );

    // Erro HTTP 500 não-JSON deve ser reportado como HTTP_ERROR (sem mascarar sob INVALID_SERVER_JSON)
    const plain500 = new Response('Bad Gateway upstream failure', {
      status: 502,
      headers: { 'Content-Type': 'text/plain' },
    });
    await assert.rejects(
      () => parseApiJsonResponse(plain500, '/api/generate-profile-rules'),
      (err: any) => err?.code === 'HTTP_ERROR' && err?.httpStatus === 502 && err?.isHtmlFallback === false
    );

    const empty500 = new Response('', {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
    await assert.rejects(
      () => parseApiJsonResponse(empty500, '/api/generate-profile-rules'),
      (err: any) => err?.code === 'HTTP_ERROR' && err?.httpStatus === 500
    );

    await withTestServer(
      { getApiKey: () => 'AIzaSyFakeKeyForStatusCheck123456' },
      async (baseUrl) => {
        const statusRes = await fetch(`${baseUrl}/api/status`);
        assert.equal(statusRes.status, 200);
        assert.ok((statusRes.headers.get('content-type') || '').includes('application/json'));
        const statusBody = await parseApiJsonResponse<any>(statusRes, '/api/status');
        assert.equal(statusBody.ok, true);
        assert.equal(statusBody.serverOnline, true);
        assert.equal(statusBody.aiAvailable, true);

        const malformedJsonRes = await fetch(`${baseUrl}/api/generate-profile-rules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"prompt": invalid-json',
        });
        assert.equal(malformedJsonRes.status, 400);
        assert.ok((malformedJsonRes.headers.get('content-type') || '').includes('application/json'));
        const malformedBody = await malformedJsonRes.json();
        assert.equal(malformedBody.ok, false);
        assert.equal(malformedBody.code, 'INVALID_REQUEST');

        const notFoundRes = await fetch(`${baseUrl}/api/endpoint-inexistente-rules`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        assert.equal(notFoundRes.status, 404);
        assert.ok((notFoundRes.headers.get('content-type') || '').includes('application/json'));
        const notFoundBody = await notFoundRes.json();
        assert.equal(notFoundBody.ok, false);
        assert.equal(notFoundBody.code, 'API_ROUTE_NOT_FOUND');
      }
    );
  });

  it('Teste 19 — POST /api/generate-freeform retorna JSON válido e obedece regras de Etéreo, Zenith e sobrenomes de Kuun Juuret', async () => {
    const etereo = getProfile('etereo');
    const zenith = getProfile('zenith');
    const kuun = getProfile('kuun-juuret');

    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForFreeformProfiles123',
        modelsClientFactory: () => ({
          generateContent: async ({ contents }: { contents: string }) => {
            if (/et[eé]reo/i.test(contents)) {
              return {
                text: JSON.stringify({
                  results: [
                    { name: 'Aelyra', pronunciation: '/a.e.ˈli.ra/', meaning: 'Sugestão interpretativa ficcional: brisa etérea' },
                    { name: 'Sylaen', pronunciation: '/si.ˈla.en/', meaning: 'Sugestão interpretativa ficcional: luz serena' },
                    { name: 'Eloria', pronunciation: '/e.ˈlo.ri.a/', meaning: 'Sugestão interpretativa ficcional: alvorada celeste' },
                  ],
                }),
              };
            }
            if (/zenith/i.test(contents)) {
              return {
                text: JSON.stringify({
                  results: [
                    { name: 'Kaelor', pronunciation: '/ka.ˈe.lor/', meaning: 'Sugestão interpretativa ficcional: torre solar' },
                    { name: 'Krazov', pronunciation: '/kra.ˈzov/', meaning: 'Sugestão interpretativa ficcional: cúpula alta' },
                    { name: 'Voromir', pronunciation: '/vo.ro.ˈmir/', meaning: 'Sugestão interpretativa ficcional: vigia estelar' },
                  ],
                }),
              };
            }
            return {
              text: JSON.stringify({
                results: [
                  { name: 'Sävelä', pronunciation: '/sæ.ˈve.læ/', meaning: 'Sugestão interpretativa ficcional: ramo da aurora' },
                  { name: 'Kauranen', pronunciation: '/kau.ˈra.nen/', meaning: 'Sugestão interpretativa ficcional: casa do vento norte' },
                  { name: 'Tuulivaara', pronunciation: '/ˈtuː.li.vaː.ra/', meaning: 'Sugestão interpretativa ficcional: colina dos ventos' },
                ],
              }),
            };
          },
        }),
      },
      async (baseUrl) => {
        const cases: Array<{ profile: LinguisticProfile; category: Category; prompt: string }> = [
          { profile: etereo, category: 'lugares', prompt: 'Cidade etérea de Etéreo' },
          { profile: zenith, category: 'personagens', prompt: 'Nome nobre de Zenith' },
          { profile: kuun, category: 'sobrenomes', prompt: 'Sobrenomes tradicionais de Kuun Juuret' },
        ];

        for (const c of cases) {
          const res = await fetch(`${baseUrl}/api/generate-freeform`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              prompt: c.prompt,
              count: 3,
              category: c.category,
              profileId: c.profile.id,
              profile: c.profile,
            }),
          });
          assert.equal(res.status, 200);
          assert.ok((res.headers.get('content-type') || '').includes('application/json'));
          const data = await parseApiJsonResponse<any>(res, '/api/generate-freeform');
          assert.equal(data.ok, true);
          assert.equal(data.results.length, 3);
          for (const item of data.results) {
            const check = validateNameDetailed(item.name, c.profile, {}, c.category, { mode: 'ai' });
            assert.equal(
              check.valid,
              true,
              `${item.name} violou regras de ${c.profile.name}: ${JSON.stringify(check.violations)}`
            );
          }
        }
      }
    );
  });

  it('Teste 20 — Lotes 5, 10 e 20: gera em chamada única com schema minItems/maxItems, escala maxOutputTokens, remove duplicatas e complementa lote parcial', async () => {
    const etereo = getProfile('etereo');
    const validPool = LinguisticEngine.generateNames(
      'lugares',
      etereo,
      { ...BASE_FILTERS, profileId: etereo.id, count: 50 },
      INITIAL_PROFILES
    ).map((item) => item.name);
    assert.ok(validPool.length >= 25, 'Pool de teste deve ter pelo menos 25 nomes válidos de Etéreo');

    // Subcaso 20A: Seleção 5, 10 e 20 em chamada única sem retry desnecessário e com tokens escalonados
    assert.ok(
      resolveFreeformMaxOutputTokens(5) < resolveFreeformMaxOutputTokens(10) &&
        resolveFreeformMaxOutputTokens(10) < resolveFreeformMaxOutputTokens(20),
      'maxOutputTokens deve crescer proporcionalmente para 5, 10 e 20 nomes'
    );

    for (const targetCount of [5, 10, 20] as const) {
      let callCount = 0;
      let capturedConfig: Record<string, any> | undefined;

      await withTestServer(
        {
          getApiKey: () => 'AIzaSyFakeKeyForBatchCountsTest123456',
          modelsClientFactory: () => ({
            generateContent: async ({ config }: { config?: Record<string, any> }) => {
              callCount++;
              capturedConfig = config;
              const minItems = Number(config?.responseSchema?.properties?.results?.minItems || targetCount);
              const items = validPool.slice(0, minItems).map((name, idx) => ({
                name,
                category: 'lugares',
                subCategory: 'Cidade Portuária',
                linguisticOrigin: 'Etéreo',
                pronunciation: `/${name.toLowerCase()}/`,
                meaning: `Sugestão interpretativa ficcional ${idx + 1}.`,
                notes: 'Sonoridade fluida',
              }));
              return { text: JSON.stringify({ results: items }) };
            },
          }),
        },
        async (baseUrl) => {
          const res = await fetch(`${baseUrl}/api/generate-freeform`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: 'Nome de uma cidade portuária de Etéreo',
              count: targetCount,
              category: 'lugares',
              profileId: etereo.id,
              profile: etereo,
            }),
          });

          assert.equal(res.status, 200);
          const data = await res.json();
          assert.equal(callCount, 1, `Para ${targetCount} nomes válidos na 1ª resposta, não deve fazer chamada extra`);
          assert.equal(data.ok, true);
          assert.equal(data.requestedCount, targetCount);
          assert.equal(data.returnedCount, targetCount);
          assert.equal(data.results.length, targetCount);
          assert.equal(data.validationSummary.retried, false);
          assert.ok(
            Number(capturedConfig?.maxOutputTokens) >= resolveFreeformMaxOutputTokens(targetCount),
            'maxOutputTokens deve refletir a quantidade solicitada'
          );
          assert.ok(
            Number(capturedConfig?.responseSchema?.properties?.results?.minItems) >= targetCount,
            'responseSchema deve exigir no mínimo a quantidade solicitada'
          );

          const uniqueLower = new Set(data.results.map((r: any) => r.name.toLowerCase()));
          assert.equal(uniqueLower.size, targetCount, 'Não deve retornar nomes duplicados');
          for (const item of data.results) {
            const check = validateNameDetailed(item.name, etereo, {}, 'lugares', { mode: 'ai' });
            assert.equal(check.valid, true, `${item.name} violou regras de Etéreo`);
          }
        }
      );
    }

    // Subcaso 20B: Quando a 1ª resposta traz apenas 1 nome válido (+ duplicata + vazio) para count=5,
    // dispara 1 chamada complementar pedindo somente os faltantes e entrega exatamente 5 nomes únicos.
    let complementCalls = 0;
    let secondCallContents = '';
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForPartialBatchRefill1234',
        modelsClientFactory: () => ({
          generateContent: async ({ contents }: { contents: string }) => {
            complementCalls++;
            if (complementCalls === 1) {
              return {
                text: JSON.stringify({
                  results: [
                    { name: validPool[0], pronunciation: `/${validPool[0].toLowerCase()}/`, meaning: 'Primeiro porto.' },
                    { name: validPool[0], meaning: 'Duplicata que deve ser descartada.' },
                    { name: '   ', meaning: 'Nome vazio que deve ser descartado.' },
                  ],
                }),
              };
            }
            secondCallContents = contents;
            return {
              text: JSON.stringify({
                results: [
                  { name: validPool[0], meaning: 'Repetição do já aceito (deve ser ignorada).' },
                  { name: validPool[1], meaning: 'Sugestão interpretativa ficcional: enseada clara.' },
                  { name: validPool[2], meaning: 'Sugestão interpretativa ficcional: cais de bruma.' },
                  { name: validPool[3], meaning: 'Sugestão interpretativa ficcional: farol sereno.' },
                  { name: validPool[4], meaning: 'Sugestão interpretativa ficcional: porto alado.' },
                ],
              }),
            };
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Nome de uma cidade portuária de Etéreo',
            count: 5,
            category: 'lugares',
            profileId: etereo.id,
            profile: etereo,
          }),
        });

        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(complementCalls, 2, 'Deve realizar 1 chamada complementar limitada para completar os 5 nomes');
        assert.equal(data.validationSummary.retried, true);
        assert.ok(secondCallContents.includes(validPool[0]), 'A chamada complementar deve listar nomes já aceitos para evitar repetições');
        assert.equal(data.results.length, 5);
        assert.deepEqual(
          data.results.map((r: any) => r.name),
          validPool.slice(0, 5)
        );
      }
    );

    // Subcaso 20C: Validação de count inválido no backend e preservação dos seletores 5, 10 e 20 no frontend
    await withTestServer(
      { getApiKey: () => 'AIzaSyFakeKeyForInvalidCountCheck123' },
      async (baseUrl) => {
        const badRes = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Cidade de Etéreo',
            count: 0,
            profileId: etereo.id,
          }),
        });
        assert.equal(badRes.status, 400);
        const badJson = await badRes.json();
        assert.equal(badJson.ok, false);
        assert.equal(badJson.code, 'INVALID_REQUEST');
      }
    );

    const hubSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/nomen/components/generator/HubGenerator.tsx'),
      'utf8'
    );
    assert.ok(hubSource.includes('[5, 10, 20].map'), 'HubGenerator deve manter as opções 5, 10 e 20');
    assert.ok(hubSource.includes('count: filters.count'), 'HubGenerator deve enviar filters.count para /api/generate-freeform');

    // Subcaso 20D: Interactions API (store: false, response_format JSON Schema em minúsculas, thinking_level minimal)
    let capturedInteraction: Record<string, any> | null = null;
    await withTestServer(
      {
        getApiKey: () => 'AIzaSyFakeKeyForInteractionsApiCheck123',
        interactionsClientFactory: () => ({
          create: async (params) => {
            capturedInteraction = params;
            return {
              output_text: JSON.stringify({
                results: validPool.slice(0, 5).map((name, i) => ({
                  name,
                  meaning: `Porto ${i + 1}`,
                })),
              }),
            };
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Cidade portuária de Etéreo',
            count: 5,
            category: 'lugares',
            profileId: etereo.id,
            profile: etereo,
          }),
        });
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.ok, true);
        assert.equal(data.results.length, 5);
        assert.equal(capturedInteraction?.model, 'gemini-3.5-flash-lite');
        assert.equal(capturedInteraction?.store, false);
        assert.equal(capturedInteraction?.generation_config?.thinking_level, 'minimal');
        assert.equal(capturedInteraction?.response_format?.type, 'text');
        assert.equal(capturedInteraction?.response_format?.mime_type, 'application/json');
        assert.equal(capturedInteraction?.response_format?.schema?.type, 'object');
        assert.equal(capturedInteraction?.response_format?.schema?.properties?.results?.minItems, 5);
      }
    );
  });
});


