'use client';

import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  KeyRound,
  Lightbulb,
  Loader2,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { useAiChatContext } from '@/components/AiContextProvider';
import { MathMarkdown } from '@/components/MathMarkdown';
import {
  AiChatError,
  gradeStudentAnswer,
  requestStepwiseHint,
} from '@/lib/aiProviders';
import { cn } from '@/lib/utils';
import {
  AI_PROVIDERS,
  AiGradeResult,
  AiImageAttachment,
} from '@/types/aiChat';
import { EnrichedQuestion } from '@/types/exam';

export const MAX_IMAGE_PAYLOAD_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_DIMENSION_PX = 1600;
const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export interface AiQuestionToolsProps {
  question: EnrichedQuestion;
  onApplyScore: (score: number, checkedRubric: boolean[]) => void;
}

function isAllowedImageMime(mime: string): mime is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime);
}

function inferImageMimeType(file: File): AllowedImageMimeType | null {
  if (isAllowedImageMime(file.type)) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Kon het afbeeldingsbestand niet lezen.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Kon het afbeeldingsbestand niet lezen.'));
    };
    reader.readAsDataURL(file);
  });
}

function extractBase64FromDataUrl(
  dataUrl: string,
  fallbackMime: AllowedImageMimeType
): { mimeType: AllowedImageMimeType; base64Data: string } {
  const match = /^data:([^;,]+);base64,(.*)$/i.exec(dataUrl.trim());
  if (match) {
    const rawMime = match[1].toLowerCase();
    const mimeType = isAllowedImageMime(rawMime) ? rawMime : fallbackMime;
    return { mimeType, base64Data: match[2] };
  }
  const commaIdx = dataUrl.indexOf(',');
  return {
    mimeType: fallbackMime,
    base64Data: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
  };
}

async function tryResizeWithCanvas(
  rawDataUrl: string,
  targetMime: AllowedImageMimeType
): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  let probeCanvas: HTMLCanvasElement;
  let probeCtx: CanvasRenderingContext2D | null = null;
  try {
    probeCanvas = document.createElement('canvas');
    probeCtx = probeCanvas.getContext('2d');
  } catch {
    return null;
  }
  if (!probeCtx) {
    return null;
  }

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(val);
    };

    const timeoutId = window.setTimeout(() => finish(null), 2000);
    const img = new Image();

    img.onload = () => {
      try {
        const naturalW = img.naturalWidth || img.width;
        const naturalH = img.naturalHeight || img.height;
        if (!naturalW || !naturalH) {
          finish(null);
          return;
        }
        const scale = Math.min(
          1,
          MAX_IMAGE_DIMENSION_PX / Math.max(naturalW, naturalH)
        );
        const targetW = Math.max(1, Math.round(naturalW * scale));
        const targetH = Math.max(1, Math.round(naturalH * scale));

        probeCanvas.width = targetW;
        probeCanvas.height = targetH;
        const ctx = probeCanvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outputMime =
          targetMime === 'image/png' ? 'image/png' : 'image/jpeg';
        const resizedDataUrl = probeCanvas.toDataURL(outputMime, 0.85);
        finish(resizedDataUrl.startsWith('data:') ? resizedDataUrl : null);
      } catch {
        finish(null);
      }
    };

    img.onerror = () => {
      finish(null);
    };

    img.src = rawDataUrl;
  });
}

export async function prepareAiImageAttachment(file: File): Promise<{
  attachment: AiImageAttachment;
  previewUrl: string;
}> {
  const mime = inferImageMimeType(file);
  if (!mime) {
    throw new Error(
      'Ongeldig bestandstype. Kies een JPG-, PNG- of WebP-afbeelding.'
    );
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const resizedDataUrl = await tryResizeWithCanvas(rawDataUrl, mime);
  const finalDataUrl = resizedDataUrl ?? rawDataUrl;
  const extracted = extractBase64FromDataUrl(finalDataUrl, mime);

  if (!extracted.base64Data) {
    throw new Error('De gekozen afbeelding bevat geen leesbare gegevens.');
  }

  if (extracted.base64Data.length > MAX_IMAGE_PAYLOAD_BYTES) {
    throw new Error(
      'De afbeelding is te groot (maximaal 4 MB). Maak een kleinere foto of verlaag de resolutie.'
    );
  }

  return {
    attachment: {
      mimeType: extracted.mimeType,
      base64Data: extracted.base64Data,
    },
    previewUrl: finalDataUrl,
  };
}

export function AiQuestionTools({
  question,
  onApplyScore,
}: AiQuestionToolsProps) {
  const { settings, openChat } = useAiChatContext();
  const [answerText, setAnswerText] = useState<string>('');
  const [imageAttachment, setImageAttachment] =
    useState<AiImageAttachment | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  const [gradingLoading, setGradingLoading] = useState<boolean>(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [gradeResult, setGradeResult] = useState<AiGradeResult | null>(null);
  const [scoreAppliedNotice, setScoreAppliedNotice] = useState<boolean>(false);

  const [hintsByLevel, setHintsByLevel] = useState<Partial<Record<1 | 2 | 3, string>>>({});
  const [hintLoadingLevel, setHintLoadingLevel] = useState<1 | 2 | 3 | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset per-question AI grading & hints state when switching questions
  useEffect(() => {
    setAnswerText('');
    setImageAttachment(null);
    setImagePreviewUrl(null);
    setImageError(null);
    setGradingLoading(false);
    setGradeError(null);
    setGradeResult(null);
    setScoreAppliedNotice(false);
    setHintsByLevel({});
    setHintLoadingLevel(null);
    setHintError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [question.id]);

  const isCopyrightRestricted = Boolean(
    question.copyright_restricted || question.context?.copyright_restricted
  );

  const activeProvider = settings.activeProvider;
  const activeProviderMeta = AI_PROVIDERS[activeProvider];
  const apiKey = (settings.keys[activeProvider] ?? '').trim();
  const hasApiKey =
    activeProviderMeta.requiresApiKey === false || apiKey.length > 0;
  const activeModel = settings.models[activeProvider];

  if (isCopyrightRestricted) {
    return (
      <section
        aria-label="AI-nakijkhulp en hints"
        data-testid="ai-question-tools"
        data-no-highlight="true"
        className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 shadow-sm dark:border-amber-800 dark:bg-amber-950/30"
      >
        <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">AI-nakijken &amp; hints uitgeschakeld (auteursrecht)</p>
            <p className="mt-0.5 text-xs">
              Deze opgave of bijbehorende brontekst is auteursrechtelijk beschermd en wordt daarom nooit naar een externe AI-provider verstuurd.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError(null);
    try {
      const prepared = await prepareAiImageAttachment(file);
      setImageAttachment(prepared.attachment);
      setImagePreviewUrl(prepared.previewUrl);
    } catch (err) {
      setImageAttachment(null);
      setImagePreviewUrl(null);
      setImageError(
        err instanceof Error
          ? err.message
          : 'Kon de afbeelding niet verwerken.'
      );
    }
  };

  const handleRemoveImage = () => {
    setImageAttachment(null);
    setImagePreviewUrl(null);
    setImageError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleGradeSubmit = async () => {
    setGradeError(null);
    setScoreAppliedNotice(false);

    if (!hasApiKey) {
      setGradeError(
        `Geen API-sleutel ingesteld voor ${activeProviderMeta.label}.`
      );
      return;
    }

    if (!answerText.trim() && !imageAttachment) {
      setGradeError(
        'Typ eerst je eigen uitwerking of voeg een foto van je schrift toe.'
      );
      return;
    }

    setGradingLoading(true);
    try {
      const res = await gradeStudentAnswer({
        provider: activeProvider,
        apiKey,
        model: activeModel,
        question,
        studentAnswerText: answerText,
        imageAttachment,
      });
      setGradeResult(res);
    } catch (err) {
      setGradeError(
        err instanceof AiChatError || err instanceof Error
          ? err.message
          : 'AI-nakijken is mislukt. Probeer het opnieuw.'
      );
    } finally {
      setGradingLoading(false);
    }
  };

  const handleApplySuggestedScore = () => {
    if (!gradeResult) return;
    const checkedRubric = question.rubric.map(
      (_crit, idx) => gradeResult.rubricBreakdown[idx]?.met ?? false
    );
    onApplyScore(gradeResult.suggestedScore, checkedRubric);
    setScoreAppliedNotice(true);
  };

  const handleRequestHint = async (level: 1 | 2 | 3) => {
    setHintError(null);
    if (!hasApiKey) {
      setHintError(
        `Geen API-sleutel ingesteld voor ${activeProviderMeta.label}.`
      );
      return;
    }

    const previousHints: string[] = [];
    for (const prevLevel of [1, 2, 3] as const) {
      if (prevLevel < level && hintsByLevel[prevLevel]) {
        previousHints.push(hintsByLevel[prevLevel]!);
      }
    }

    setHintLoadingLevel(level);
    try {
      const res = await requestStepwiseHint({
        provider: activeProvider,
        apiKey,
        model: activeModel,
        question,
        hintLevel: level,
        previousHints,
      });
      setHintsByLevel((prev) => ({
        ...prev,
        [level]: res.content,
      }));
    } catch (err) {
      setHintError(
        err instanceof AiChatError || err instanceof Error
          ? err.message
          : `Kon hint ${level} niet ophalen.`
      );
    } finally {
      setHintLoadingLevel(null);
    }
  };

  return (
    <section
      aria-label="AI-nakijkhulp en stapsgewijze hints"
      data-testid="ai-question-tools"
      data-no-highlight="true"
      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-sm space-y-5"
    >
      {/* Header & Key status */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              AI-Nakijkhulp &amp; Stapsgewijze Hints
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Actieve AI: <strong>{activeProviderMeta.label}</strong>
            </p>
          </div>
        </div>

        {!hasApiKey && (
          <button
            type="button"
            data-testid="ai-tools-open-settings-btn"
            onClick={() => openChat({ showSettings: true })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <KeyRound className="h-3.5 w-3.5" />
            API-sleutel instellen
          </button>
        )}
      </div>

      {/* R2.2 Stapsgewijze Hints */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
            <Lightbulb className="h-3.5 w-3.5" />
            <span>Stapsgewijze Hints (zonder eindantwoord)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([1, 2, 3] as const).map((level) => {
              const isLoaded = Boolean(hintsByLevel[level]);
              const isLoading = hintLoadingLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  data-testid={`ai-hint-btn-${level}`}
                  disabled={hintLoadingLevel !== null}
                  onClick={() => void handleRequestHint(level)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50',
                    isLoaded
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]'
                  )}
                >
                  {isLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                  Geef hint {level}
                </button>
              );
            })}
          </div>
        </div>

        {hintError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {hintError}
            </span>
            {!hasApiKey && (
              <button
                type="button"
                onClick={() => openChat({ showSettings: true })}
                className="font-bold underline"
              >
                Open AI-instellingen
              </button>
            )}
          </div>
        )}

        {([1, 2, 3] as const).some((lvl) => Boolean(hintsByLevel[lvl])) && (
          <div className="space-y-2" data-testid="ai-hints-list">
            {([1, 2, 3] as const).map((lvl) => {
              const content = hintsByLevel[lvl];
              if (!content) return null;
              return (
                <div
                  key={lvl}
                  data-testid={`ai-hint-content-${lvl}`}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3 text-sm"
                >
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                    Hint {lvl}
                  </div>
                  <MathMarkdown content={content} />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* R2.1 AI-nakijkknop per opdracht */}
      <div className="space-y-3 border-t border-[var(--border-color)] pt-4">
        <div className="text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
          Mijn antwoord laten nakijken (CvTE-rubric)
        </div>

        <textarea
          rows={3}
          data-testid="ai-grade-answer-input"
          aria-label="Typ hier je eigen antwoord of uitwerking"
          value={answerText}
          onChange={(e) => setAnswerText(e.target.value)}
          placeholder="Typ hier je berekening of antwoord (of upload een foto van je schrift)..."
          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              <Camera className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>Foto van schrift uploaden</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                data-testid="ai-grade-image-input"
                onChange={(e) => void handleImageSelect(e)}
                className="sr-only"
              />
            </label>

            {imagePreviewUrl && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2 py-1">
                <img
                  src={imagePreviewUrl}
                  alt="Voorbeeld van geüploade uitwerking"
                  data-testid="ai-grade-image-preview"
                  className="h-8 w-8 rounded object-cover"
                />
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Foto bijgevoegd
                </span>
                <button
                  type="button"
                  data-testid="ai-grade-image-remove-btn"
                  onClick={handleRemoveImage}
                  aria-label="Verwijder geüploade foto"
                  className="rounded p-1 text-[var(--text-secondary)] hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="ai-grade-submit-btn"
            disabled={gradingLoading}
            onClick={() => void handleGradeSubmit()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 transition"
          >
            {gradingLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Nakijken...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Kijk mijn antwoord na
              </>
            )}
          </button>
        </div>

        {imageError && (
          <div
            role="alert"
            data-testid="ai-grade-image-error"
            className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
          >
            {imageError}
          </div>
        )}

        {gradeError && (
          <div
            role="alert"
            data-testid="ai-grade-error"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {gradeError}
            </span>
            {!hasApiKey && (
              <button
                type="button"
                onClick={() => openChat({ showSettings: true })}
                className="font-bold underline"
              >
                Open AI-instellingen
              </button>
            )}
          </div>
        )}

        {gradeResult && (
          <div
            data-testid="ai-grade-result"
            className="space-y-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--bg-page)] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2.5">
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                  Voorgestelde deelscore
                </div>
                <div
                  data-testid="ai-grade-suggested-score"
                  className="text-lg font-extrabold text-[var(--text-primary)]"
                >
                  {gradeResult.suggestedScore} / {gradeResult.maxPoints} punten
                </div>
              </div>

              <button
                type="button"
                data-testid="ai-apply-score-btn"
                onClick={handleApplySuggestedScore}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 transition"
              >
                <Check className="h-3.5 w-3.5" />
                {scoreAppliedNotice ? 'Score overgenomen ✓' : 'Neem voorgestelde score over'}
              </button>
            </div>

            <div className="text-sm text-[var(--text-primary)]">
              <MathMarkdown content={gradeResult.overallFeedback} />
            </div>

            {gradeResult.rubricBreakdown.length > 0 && (
              <div className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden">
                {gradeResult.rubricBreakdown.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 px-3 py-2 text-xs sm:text-sm"
                  >
                    {item.met ? (
                      <CheckCircle2
                        aria-label="Behaald"
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                      />
                    ) : (
                      <XCircle
                        aria-label="Niet behaald"
                        className="mt-0.5 h-4 w-4 shrink-0 text-rose-500"
                      />
                    )}
                    <div className="flex-1 space-y-0.5">
                      <div className="font-semibold text-[var(--text-primary)]">
                        <MathMarkdown content={item.criterion} inline />
                      </div>
                      {item.feedback && (
                        <div className="text-xs text-[var(--text-secondary)]">
                          <MathMarkdown content={item.feedback} inline />
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 rounded bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-bold text-[var(--text-primary)]">
                      {item.awardedPoints}/{item.maxPoints}p
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default AiQuestionTools;
