import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  Layers,
  Loader2,
  Sliders,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  AtlasLayer,
  AtlasVectorizeCandidatePath,
  AtlasVectorizeCandidateRegion,
  AtlasVectorizeMode,
  AtlasVectorizeParams,
  AtlasVectorizeResult,
} from '../../types/atlas';
import {
  AtlasVectorizeSession,
  extractImageDataScaled,
  previewMaskToDataUrl,
} from '../../services/atlasVectorizeService';
import { getDefaultVectorizeParams } from '../../utils/atlasVisionCore';
import { pointsToSvgPath } from '../../utils/atlasGeometry';
import { ModalPortal } from '../ModalPortal';

interface AtlasVectorizeModalProps {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  layers: AtlasLayer[];
  activeLayerId: string;
  onClose: () => void;
  onCommit: (payload: {
    targetLayerId: string | '__new_layer__';
    newLayerName?: string;
    regions: AtlasVectorizeCandidateRegion[];
    paths: AtlasVectorizeCandidatePath[];
  }) => Promise<void>;
}

const MODE_CARDS: Array<{
  id: AtlasVectorizeMode;
  title: string;
  desc: string;
}> = [
  {
    id: 'geografico',
    title: 'Contornos geográficos',
    desc: 'Ideal para linhas costeiras, continentes, ilhas, lagos e formas naturais.',
  },
  {
    id: 'territorial',
    title: 'Divisões territoriais',
    desc: 'Focado em fronteiras fechadas, reinos, províncias e subdivisões políticas.',
  },
  {
    id: 'personalizado',
    title: 'Personalizado',
    desc: 'Ajuste manual completo de contraste, limiar, suavização e fechamento de lacunas.',
  },
];

const PIPELINE_STEPS = [
  '1. Preparação',
  '2. Configuração',
  '3. Detecção',
  '4. Segmentação',
  '5. Vetorização',
  '6. Revisão',
];

export const AtlasVectorizeModal: React.FC<AtlasVectorizeModalProps> = ({
  imageUrl,
  imageWidth,
  imageHeight,
  layers,
  activeLayerId,
  onClose,
  onCommit,
}) => {
  const [step, setStep] = useState<number>(1); // 0..5 -> 1..6
  const [params, setParams] = useState<AtlasVectorizeParams>(() =>
    getDefaultVectorizeParams('territorial')
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPreparingImage, setIsPreparingImage] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<AtlasVectorizeResult | null>(null);
  const [regionsReview, setRegionsReview] = useState<AtlasVectorizeCandidateRegion[]>([]);
  const [pathsReview, setPathsReview] = useState<AtlasVectorizeCandidatePath[]>([]);
  const [maskDataUrl, setMaskDataUrl] = useState<string | null>(null);

  const [previewOverlayMode, setPreviewOverlayMode] = useState<'overlay' | 'mask' | 'vectors'>('overlay');
  const [targetLayerId, setTargetLayerId] = useState<string>(activeLayerId || '__new_layer__');
  const [newLayerName, setNewLayerName] = useState('Vetores Extraídos');
  const [isCommitting, setIsCommitting] = useState(false);

  const sessionRef = useRef<AtlasVectorizeSession | null>(null);
  const scaledDataRef = useRef<{ imageData: ImageData; width: number; height: number } | null>(null);
  const runIdRef = useRef(0);

  // Initialize on-demand Web Worker & extract scaled ImageData on open; terminate & free on unmount
  useEffect(() => {
    let active = true;
    const session = new AtlasVectorizeSession();
    sessionRef.current = session;

    (async () => {
      setIsPreparingImage(true);
      setErrorMsg(null);
      try {
        const extracted = await extractImageDataScaled(imageUrl, 960);
        if (!active) return;
        scaledDataRef.current = extracted;
        setIsPreparingImage(false);
        // Trigger initial pass automatically
        await executeVectorize(getDefaultVectorizeParams('territorial'), extracted, session);
      } catch (err: any) {
        if (!active) return;
        setIsPreparingImage(false);
        setErrorMsg(err?.message || 'Erro ao preparar imagem para vetorização.');
      }
    })();

    return () => {
      active = false;
      session.dispose();
      sessionRef.current = null;
      scaledDataRef.current = null;
    };
  }, [imageUrl]);

  const executeVectorize = async (
    nextParams: AtlasVectorizeParams,
    dataOverride?: { imageData: ImageData; width: number; height: number },
    sessionOverride?: AtlasVectorizeSession
  ) => {
    const data = dataOverride || scaledDataRef.current;
    const session = sessionOverride || sessionRef.current;
    if (!data || !session) return;

    const myRunId = ++runIdRef.current;
    setIsProcessing(true);
    setErrorMsg(null);
    setStep((prev) => Math.max(prev, 2));

    try {
      const res = await session.processImageData(data.imageData, nextParams, true);
      if (myRunId !== runIdRef.current) return;

      setResult(res);
      setRegionsReview(res.regions);
      setPathsReview(res.paths);

      if (res.previewMaskRgba) {
        setMaskDataUrl(previewMaskToDataUrl(res.previewMaskRgba, res.width, res.height));
      } else {
        setMaskDataUrl(null);
      }
      setStep(5); // Ready for Step 6 Revisão
    } catch (err: any) {
      if (myRunId !== runIdRef.current) return;
      setErrorMsg(err?.message || 'Erro ao executar processamento vetorial.');
    } finally {
      if (myRunId === runIdRef.current) {
        setIsProcessing(false);
      }
    }
  };

  // Debounced live re-run when sliders change after preparation
  useEffect(() => {
    if (isPreparingImage || !scaledDataRef.current) return;
    const timer = setTimeout(() => {
      executeVectorize(params);
    }, 260);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, isPreparingImage]);

  const handleModeSwitch = (mode: AtlasVectorizeMode) => {
    setParams(getDefaultVectorizeParams(mode));
    setStep(1);
  };

  const acceptedRegionCount = useMemo(
    () => regionsReview.filter((r) => r.accepted).length,
    [regionsReview]
  );
  const acceptedPathCount = useMemo(
    () => pathsReview.filter((p) => p.accepted).length,
    [pathsReview]
  );

  const handleCommit = async () => {
    if (acceptedRegionCount === 0 && acceptedPathCount === 0) return;
    setIsCommitting(true);
    try {
      await onCommit({
        targetLayerId,
        newLayerName: newLayerName.trim() || 'Vetores Extraídos',
        regions: regionsReview.filter((r) => r.accepted),
        paths: pathsReview.filter((p) => p.accepted),
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao salvar elementos vetorizados.');
    } finally {
      setIsCommitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
        data-atlas-overlay="true"
      >
      <div className="codex-modal w-full max-w-6xl h-[min(90dvh,calc(100dvh-1.5rem))] rounded-xl border border-[var(--border-color)] shadow-2xl overflow-hidden flex flex-col">
        {/* Header + 6-Step Progress Bar */}
        <div className="px-5 py-3.5 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Wand2 size={18} className="text-[var(--accent)]" />
            <div>
              <h2 className="codex-theme-heading text-base font-bold text-[var(--text-primary)]">
                Vetorização Assistida da Imagem
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Processamento local offline · A imagem original não é alterada
              </p>
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-1.5 text-[11px]">
            {PIPELINE_STEPS.map((label, idx) => (
              <span
                key={label}
                className={`px-2 py-1 rounded-md border font-medium transition-colors ${
                  idx === step
                    ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)] font-semibold'
                    : idx < step
                    ? 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)]'
                }`}
              >
                {label}
              </span>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body: Left Controls + Center Preview + Right Review */}
        <div className="relative z-[2] flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
          {/* Left: Mode & Parameters */}
          <div className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[var(--border-color)] p-4 lg:min-h-0 lg:overflow-y-auto overscroll-contain space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Sparkles size={13} className="text-[var(--accent)]" />
                <span>Modo de Reconhecimento</span>
              </div>
              <div className="space-y-1.5">
                {MODE_CARDS.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleModeSwitch(card.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      params.mode === card.id
                        ? 'border-[var(--accent)] bg-[var(--accent)]/12'
                        : 'border-[var(--border-color)] bg-[var(--bg-primary)]/50 hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {card.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                      {card.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-color)] space-y-3">
              <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Sliders size={13} className="text-[var(--accent)]" />
                <span>Pré-processamento e Segmentação</span>
              </div>

              <SliderField
                label="Sensibilidade de bordas"
                value={params.sensitivity}
                min={10}
                max={95}
                step={1}
                display={`${params.sensitivity}%`}
                onChange={(v) => setParams((p) => ({ ...p, sensitivity: v }))}
              />
              <SliderField
                label="Contraste"
                value={params.contrast}
                min={-40}
                max={80}
                step={2}
                display={`${params.contrast > 0 ? '+' : ''}${params.contrast}`}
                onChange={(v) => setParams((p) => ({ ...p, contrast: v }))}
              />
              <SliderField
                label="Brilho"
                value={params.brightness}
                min={-60}
                max={60}
                step={2}
                display={`${params.brightness > 0 ? '+' : ''}${params.brightness}`}
                onChange={(v) => setParams((p) => ({ ...p, brightness: v }))}
              />
              <SliderField
                label="Fechar lacunas / traços quebrados"
                value={params.closeGaps}
                min={0}
                max={5}
                step={1}
                display={`${params.closeGaps}px`}
                onChange={(v) => setParams((p) => ({ ...p, closeGaps: v }))}
              />
              <SliderField
                label="Remoção de ruído (textura)"
                value={params.noiseRemoval}
                min={0}
                max={4}
                step={1}
                display={`${params.noiseRemoval}`}
                onChange={(v) => setParams((p) => ({ ...p, noiseRemoval: v }))}
              />

              {params.adaptiveThreshold ? (
                <SliderField
                  label="Rigidez do limiar adaptativo"
                  value={params.adaptiveBias}
                  min={2}
                  max={28}
                  step={1}
                  display={`${params.adaptiveBias}`}
                  onChange={(v) => setParams((p) => ({ ...p, adaptiveBias: v }))}
                />
              ) : (
                <SliderField
                  label="Limiar global"
                  value={params.threshold}
                  min={20}
                  max={235}
                  step={5}
                  display={`${params.threshold}`}
                  onChange={(v) => setParams((p) => ({ ...p, threshold: v }))}
                />
              )}

              <SliderField
                label="Área mínima da região"
                value={params.minAreaPct}
                min={0.05}
                max={3.0}
                step={0.05}
                display={`${params.minAreaPct.toFixed(2)}%`}
                onChange={(v) => setParams((p) => ({ ...p, minAreaPct: v }))}
              />
              <SliderField
                label="Simplificação dos vértices"
                value={Math.round(params.simplifyTolerance * 1000)}
                min={1}
                max={12}
                step={0.5}
                display={`${(params.simplifyTolerance * 1000).toFixed(1)}‰`}
                onChange={(v) => setParams((p) => ({ ...p, simplifyTolerance: v / 1000 }))}
              />

              <div className="space-y-1.5 pt-1 text-xs text-[var(--text-secondary)]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.adaptiveThreshold}
                    onChange={(e) =>
                      setParams((p) => ({ ...p, adaptiveThreshold: e.target.checked }))
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>Limiar adaptativo (recomendado p/ papel/pergaminho)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.closeFrameBorders}
                    onChange={(e) =>
                      setParams((p) => ({ ...p, closeFrameBorders: e.target.checked }))
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>Fechar fronteiras que tocam a borda da imagem</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.invert}
                    onChange={(e) => setParams((p) => ({ ...p, invert: e.target.checked }))}
                    className="accent-[var(--accent)]"
                  />
                  <span>Inverter contraste (linhas claras em fundo escuro)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.detectRegions}
                    onChange={(e) =>
                      setParams((p) => ({ ...p, detectRegions: e.target.checked }))
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>Gerar regiões fechadas (polígonos)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.detectPaths}
                    onChange={(e) =>
                      setParams((p) => ({ ...p, detectPaths: e.target.checked }))
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>Extrair linhas de contorno independentes</span>
                </label>
              </div>
            </div>
          </div>

          {/* Center: Live Visual Overlay Preview */}
          <div className="lg:col-span-5 xl:col-span-6 bg-[var(--bg-primary)] relative flex flex-col min-h-[280px] lg:min-h-0 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-surface)]/85">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]">
                <button
                  type="button"
                  onClick={() => setPreviewOverlayMode('overlay')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    previewOverlayMode === 'overlay'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Original + Vetores
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOverlayMode('mask')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    previewOverlayMode === 'mask'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Máscara de Detecção
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOverlayMode('vectors')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    previewOverlayMode === 'vectors'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Somente Vetores
                </button>
              </div>

              <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] flex items-center gap-2">
                {isPreparingImage || isProcessing ? (
                  <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                    <Loader2 size={12} className="animate-spin" />
                    <span>Processando...</span>
                  </span>
                ) : result ? (
                  <span>
                    {regionsReview.length} regiões · {pathsReview.length} traçados ·{' '}
                    {result.processingMs}ms
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex-1 min-h-0 p-4 flex items-center justify-center overflow-auto">
              <div
                className="relative max-w-full max-h-full border border-[var(--border-color)] rounded-lg overflow-hidden shadow-lg bg-[var(--bg-secondary)]"
                style={{ aspectRatio: `${imageWidth} / ${imageHeight}` }}
              >
                <img
                  src={imageUrl}
                  alt="Mapa original para vetorização"
                  referrerPolicy="no-referrer"
                  className="block w-full h-full object-contain transition-opacity"
                  style={{ opacity: previewOverlayMode === 'vectors' ? 0.14 : 1 }}
                />

                {previewOverlayMode === 'mask' && maskDataUrl && (
                  <img
                    src={maskDataUrl}
                    alt="Máscara de detecção"
                    className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                  />
                )}

                <svg
                  viewBox={`0 0 ${imageWidth} ${imageHeight}`}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  {pathsReview
                    .filter((p) => p.accepted)
                    .map((pathItem) => (
                      <path
                        key={pathItem.tempId}
                        d={pointsToSvgPath(pathItem.points, imageWidth, imageHeight, pathItem.closed)}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth={Math.max(1.5, imageWidth * 0.002)}
                        strokeOpacity={0.9}
                      />
                    ))}

                  {regionsReview.map((reg) => (
                    <path
                      key={reg.tempId}
                      d={pointsToSvgPath(reg.points, imageWidth, imageHeight, true)}
                      fill={reg.accepted ? reg.suggestedColor : '#94a3b8'}
                      fillOpacity={reg.accepted ? 0.32 : 0.06}
                      stroke={reg.accepted ? reg.suggestedColor : '#64748b'}
                      strokeWidth={Math.max(1.5, imageWidth * 0.0022)}
                      strokeDasharray={reg.accepted ? undefined : '5 5'}
                    />
                  ))}
                </svg>
              </div>
            </div>

            {errorMsg && (
              <div
                style={{
                  backgroundColor: 'var(--semantic-danger-bg)',
                  borderColor: 'var(--semantic-danger-border)',
                  color: 'var(--semantic-danger-fg)',
                }}
                className="mx-4 mb-3 p-2.5 rounded-lg border text-xs flex items-center gap-2"
              >
                <AlertTriangle size={14} />
                <span>{errorMsg}</span>
              </div>
            )}

            {result && result.warnings.length > 0 && (
              <div
                style={{
                  backgroundColor: 'var(--semantic-warn-bg)',
                  borderColor: 'var(--semantic-warn-border)',
                  color: 'var(--semantic-warn-fg)',
                }}
                className="mx-4 mb-3 p-2.5 rounded-lg border text-[11px] space-y-1"
              >
                {result.warnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-1.5">
                    <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Step 6 Review & Layer Assignment */}
          <div className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-[var(--border-color)] p-4 flex flex-col min-h-[260px] lg:min-h-0 lg:overflow-hidden">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Eye size={13} className="text-[var(--accent)]" />
                <span>Revisão ({acceptedRegionCount + acceptedPathCount} aceitos)</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setRegionsReview((prev) => prev.map((r) => ({ ...r, accepted: true })));
                    setPathsReview((prev) => prev.map((p) => ({ ...p, accepted: true })));
                  }}
                  className="text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Todos
                </button>
                <span className="text-[var(--text-muted)]">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setRegionsReview((prev) => prev.map((r) => ({ ...r, accepted: false })));
                    setPathsReview((prev) => prev.map((p) => ({ ...p, accepted: false })));
                  }}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Nenhum
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
              {regionsReview.map((reg) => (
                <div
                  key={reg.tempId}
                  className={`p-2 rounded-lg border text-xs transition-colors ${
                    reg.accepted
                      ? 'border-[var(--border-color)] bg-[var(--bg-primary)]'
                      : 'border-transparent bg-[var(--bg-secondary)]/40 opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={reg.accepted}
                      onChange={(e) =>
                        setRegionsReview((prev) =>
                          prev.map((item) =>
                            item.tempId === reg.tempId
                              ? { ...item, accepted: e.target.checked }
                              : item
                          )
                        )
                      }
                      className="accent-[var(--accent)] cursor-pointer"
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: reg.suggestedColor }}
                    />
                    <input
                      type="text"
                      value={reg.suggestedName}
                      onChange={(e) =>
                        setRegionsReview((prev) =>
                          prev.map((item) =>
                            item.tempId === reg.tempId
                              ? { ...item, suggestedName: e.target.value }
                              : item
                          )
                        )
                      }
                      className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[var(--text-primary)] focus:outline-none border-b border-transparent focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="mt-1 pl-6 flex items-center justify-between text-[10px] text-[var(--text-muted)] font-mono tabular-nums">
                    <span>
                      {reg.points.length} vértices · {reg.areaPct}% área
                    </span>
                    <span
                      className={
                        reg.confidence < 0.55
                          ? 'text-amber-500 font-semibold'
                          : 'text-emerald-500'
                      }
                    >
                      {reg.confidence < 0.55 ? 'Revisar' : `Conf. ${Math.round(reg.confidence * 100)}%`}
                    </span>
                  </div>
                </div>
              ))}

              {pathsReview.map((pathItem) => (
                <div
                  key={pathItem.tempId}
                  className={`p-2 rounded-lg border text-xs transition-colors ${
                    pathItem.accepted
                      ? 'border-[var(--border-color)] bg-[var(--bg-primary)]'
                      : 'border-transparent bg-[var(--bg-secondary)]/40 opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={pathItem.accepted}
                      onChange={(e) =>
                        setPathsReview((prev) =>
                          prev.map((item) =>
                            item.tempId === pathItem.tempId
                              ? { ...item, accepted: e.target.checked }
                              : item
                          )
                        )
                      }
                      className="accent-[var(--accent)] cursor-pointer"
                    />
                    <input
                      type="text"
                      value={pathItem.suggestedName}
                      onChange={(e) =>
                        setPathsReview((prev) =>
                          prev.map((item) =>
                            item.tempId === pathItem.tempId
                              ? { ...item, suggestedName: e.target.value }
                              : item
                          )
                        )
                      }
                      className="flex-1 min-w-0 bg-transparent text-xs font-medium text-[var(--text-primary)] focus:outline-none border-b border-transparent focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="mt-1 pl-6 text-[10px] text-[var(--text-muted)] font-mono tabular-nums">
                    Traçado · {pathItem.points.length} pontos
                  </div>
                </div>
              ))}

              {regionsReview.length === 0 && pathsReview.length === 0 && !isProcessing && (
                <p className="text-xs text-[var(--text-muted)] text-center py-6">
                  Ajuste os controles à esquerda para reconhecer contornos e regiões fechadas.
                </p>
              )}
            </div>

            <div className="pt-3 mt-3 border-t border-[var(--border-color)] space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                  <Layers size={12} className="text-[var(--accent)]" />
                  <span>Camada de Destino</span>
                </label>
                <select
                  value={targetLayerId}
                  onChange={(e) => setTargetLayerId(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="__new_layer__">+ Criar nova camada vetorial</option>
                  {layers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>

              {targetLayerId === '__new_layer__' && (
                <input
                  type="text"
                  value={newLayerName}
                  onChange={(e) => setNewLayerName(e.target.value)}
                  placeholder="Nome da nova camada"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleCommit}
                  disabled={isCommitting || (acceptedRegionCount === 0 && acceptedPathCount === 0)}
                  className="flex-1 codex-btn-primary py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isCommitting ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={13} />
                  )}
                  <span>Aplicar ({acceptedRegionCount + acceptedPathCount})</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
};

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}

const SliderField: React.FC<SliderFieldProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className="font-mono tabular-nums text-[var(--text-primary)] font-medium">
        {display}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full accent-[var(--accent)] cursor-pointer"
    />
  </div>
);

void Check;
