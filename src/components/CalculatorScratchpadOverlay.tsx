'use client';

import {
  Calculator,
  Delete,
  Eraser,
  NotebookPen,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { getScratchpadNote, saveScratchpadNote } from '@/lib/progressStorage';
import { cn } from '@/lib/utils';
import { Subject } from '@/types/exam';

export type AngleMode = 'DEG' | 'RAD';

export type MathEvalResult =
  | { ok: true; value: number; formatted: string }
  | { ok: false; error: string };

export const BETA_SUBJECTS: readonly Subject[] = [
  'Natuurkunde',
  'Scheikunde',
  'Wiskunde A',
  'Wiskunde B',
  'Wiskunde C',
  'Wiskunde D',
  'Biologie',
  'Economie',
  'Bedrijfseconomie',
];

export interface ScratchpadSymbol {
  label: string;
  insertText: string;
  title: string;
}

export const SCRATCHPAD_SYMBOLS: readonly ScratchpadSymbol[] = [
  { label: 'π', insertText: 'π', title: 'Pi (π)' },
  { label: '√', insertText: '√', title: 'Wortel (√)' },
  { label: '·10ⁿ', insertText: '·10^', title: 'Wetenschappelijke notatie (·10^)' },
  { label: '→', insertText: '→', title: 'Reactiepijl (→)' },
  { label: '⇌', insertText: '⇌', title: 'Evenwichtspijl (⇌)' },
  { label: 'Δ', insertText: 'Δ', title: 'Verschil / Delta (Δ)' },
  { label: '±', insertText: '±', title: 'Plusminus (±)' },
  { label: '°', insertText: '°', title: 'Graden (°)' },
  { label: '²', insertText: '²', title: 'Kwadraat (²)' },
  { label: '³', insertText: '³', title: 'Derde macht (³)' },
  { label: '×', insertText: '×', title: 'Maal (×)' },
  { label: '÷', insertText: '÷', title: 'Gedeeld door (÷)' },
  { label: '≤', insertText: '≤', title: 'Kleiner of gelijk (≤)' },
  { label: '≥', insertText: '≥', title: 'Groter of gelijk (≥)' },
  { label: '≈', insertText: '≈', title: 'Ongeveer gelijk (≈)' },
  { label: 'α', insertText: 'α', title: 'Alfa (α)' },
  { label: 'β', insertText: 'β', title: 'Bèta (β)' },
  { label: 'λ', insertText: 'λ', title: 'Lambda (λ)' },
  { label: 'μ', insertText: 'μ', title: 'Micro / Mu (μ)' },
  { label: 'Ω', insertText: 'Ω', title: 'Ohm / Omega (Ω)' },
] as const;

type Token =
  | { type: 'NUMBER'; value: number }
  | { type: 'IDENT'; name: string }
  | { type: 'OP'; op: '+' | '-' | '*' | '/' | '^' }
  | { type: 'LPAREN' }
  | { type: 'RPAREN' };

class MathParserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MathParserError';
  }
}

function normalizeExpressionText(raw: string): string {
  return raw
    .trim()
    .replace(/,/g, '.')
    .replace(/[·×]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/√\s*(\d+(?:\.\d*)?|\.\d+)/g, 'sqrt($1)')
    .replace(/√/g, 'sqrt')
    .replace(/π/g, 'pi');
}

function tokenizeMathExpression(rawInput: string): Token[] {
  const input = normalizeExpressionText(rawInput);
  if (!input) {
    throw new MathParserError('Voer eerst een berekening in.');
  }

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      const slice = input.slice(i);
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(slice);
      if (!match || match[0] === '.') {
        throw new MathParserError(`Ongeldig getal bij "${ch}".`);
      }
      const numVal = Number(match[0]);
      if (!Number.isFinite(numVal)) {
        throw new MathParserError('Getal is te groot of ongeldig.');
      }
      tokens.push({ type: 'NUMBER', value: numVal });
      i += match[0].length;
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < input.length && /[a-zA-Z0-9_]/.test(input[j])) {
        j += 1;
      }
      tokens.push({ type: 'IDENT', name: input.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'OP', op: ch });
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'LPAREN' });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'RPAREN' });
      i += 1;
      continue;
    }

    throw new MathParserError(`Ongeldig teken "${ch}" in de invoer.`);
  }

  return tokens;
}

const SUPPORTED_FUNCTIONS = new Set([
  'sqrt',
  'sin',
  'cos',
  'tan',
  'log',
  'ln',
  'abs',
  'exp',
]);

export function evaluateMathExpression(
  rawInput: string,
  options?: { angleMode?: AngleMode; ans?: number }
): MathEvalResult {
  const angleMode: AngleMode = options?.angleMode ?? 'DEG';
  const ansValue =
    typeof options?.ans === 'number' && Number.isFinite(options.ans)
      ? options.ans
      : 0;

  try {
    const tokens = tokenizeMathExpression(rawInput);
    let pos = 0;

    const peek = (): Token | undefined => tokens[pos];
    const consume = (): Token => {
      const tok = tokens[pos];
      pos += 1;
      return tok;
    };

    const canStartPrimary = (tok: Token | undefined): boolean =>
      tok !== undefined &&
      (tok.type === 'NUMBER' || tok.type === 'LPAREN' || tok.type === 'IDENT');

    const cleanTrigZero = (v: number): number => (Math.abs(v) < 1e-12 ? 0 : v);

    const applyFunction = (fnName: string, arg: number): number => {
      switch (fnName) {
        case 'sqrt':
          if (arg < 0) {
            throw new MathParserError('Wortel van een negatief getal is niet reëel.');
          }
          return Math.sqrt(arg);
        case 'sin': {
          const rad = angleMode === 'DEG' ? (arg * Math.PI) / 180 : arg;
          return cleanTrigZero(Math.sin(rad));
        }
        case 'cos': {
          const rad = angleMode === 'DEG' ? (arg * Math.PI) / 180 : arg;
          return cleanTrigZero(Math.cos(rad));
        }
        case 'tan': {
          if (angleMode === 'DEG') {
            const mod = ((arg % 180) + 180) % 180;
            if (Math.abs(mod - 90) < 1e-9) {
              throw new MathParserError('Tangens is ongedefinieerd voor deze hoek.');
            }
          }
          const rad = angleMode === 'DEG' ? (arg * Math.PI) / 180 : arg;
          if (Math.abs(Math.cos(rad)) < 1e-12) {
            throw new MathParserError('Tangens is ongedefinieerd voor deze hoek.');
          }
          return cleanTrigZero(Math.tan(rad));
        }
        case 'log':
          if (arg <= 0) {
            throw new MathParserError('Logaritme (log) vereist een positief getal.');
          }
          return Math.log10(arg);
        case 'ln':
          if (arg <= 0) {
            throw new MathParserError('Natuurlijke logaritme (ln) vereist een positief getal.');
          }
          return Math.log(arg);
        case 'abs':
          return Math.abs(arg);
        case 'exp':
          return Math.exp(arg);
        default:
          throw new MathParserError(`Onbekende functie "${fnName}".`);
      }
    };

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (true) {
        const tok = peek();
        if (tok?.type === 'OP' && (tok.op === '+' || tok.op === '-')) {
          consume();
          const right = parseMulDiv();
          left = tok.op === '+' ? left + right : left - right;
        } else {
          break;
        }
      }
      return left;
    };

    const parseMulDiv = (): number => {
      let left = parseUnary();
      while (true) {
        const tok = peek();
        if (tok?.type === 'OP' && (tok.op === '*' || tok.op === '/')) {
          consume();
          const right = parseUnary();
          if (tok.op === '/') {
            if (right === 0) {
              throw new MathParserError('Deling door nul is niet toegestaan.');
            }
            left = left / right;
          } else {
            left = left * right;
          }
        } else if (canStartPrimary(tok)) {
          // Implicit multiplication, e.g. 2π, 2(3+4), 2sin(30)
          const right = parseUnary();
          left = left * right;
        } else {
          break;
        }
      }
      return left;
    };

    const parseUnary = (): number => {
      const tok = peek();
      if (tok?.type === 'OP' && (tok.op === '+' || tok.op === '-')) {
        consume();
        const val = parseUnary();
        return tok.op === '-' ? -val : val;
      }
      return parsePower();
    };

    const parsePower = (): number => {
      const base = parsePrimary();
      const tok = peek();
      if (tok?.type === 'OP' && tok.op === '^') {
        consume();
        const exponent = parseUnary();
        const res = Math.pow(base, exponent);
        if (!Number.isFinite(res)) {
          throw new MathParserError('Machtsverheffing levert een ongeldig of oneindig resultaat.');
        }
        return res;
      }
      return base;
    };

    const parsePrimary = (): number => {
      const tok = peek();
      if (!tok) {
        throw new MathParserError('Onvolledige uitdrukking: er ontbreekt een getal of haakje.');
      }

      if (tok.type === 'NUMBER') {
        consume();
        return tok.value;
      }

      if (tok.type === 'LPAREN') {
        consume();
        const inner = parseAddSub();
        const close = peek();
        if (close?.type !== 'RPAREN') {
          throw new MathParserError('Ontbrekend sluithaakje ")".');
        }
        consume();
        return inner;
      }

      if (tok.type === 'IDENT') {
        consume();
        if (tok.name === 'pi') return Math.PI;
        if (tok.name === 'e') return Math.E;
        if (tok.name === 'ans') return ansValue;

        if (SUPPORTED_FUNCTIONS.has(tok.name)) {
          const next = peek();
          if (next?.type !== 'LPAREN') {
            throw new MathParserError(`Gebruik haakjes bij ${tok.name}(...).`);
          }
          consume();
          const arg = parseAddSub();
          const close = peek();
          if (close?.type !== 'RPAREN') {
            throw new MathParserError(`Ontbrekend sluithaakje ")" na ${tok.name}(...).`);
          }
          consume();
          return applyFunction(tok.name, arg);
        }

        throw new MathParserError(`Onbekende variabele of functie "${tok.name}".`);
      }

      throw new MathParserError('Onverwachte operator in de uitdrukking.');
    };

    let result = parseAddSub();
    if (pos < tokens.length) {
      const leftover = tokens[pos];
      if (leftover.type === 'RPAREN') {
        throw new MathParserError('Te veel sluithaakjes ")".');
      }
      throw new MathParserError('Ongeldige syntaxis in de berekening.');
    }

    if (!Number.isFinite(result) || Number.isNaN(result)) {
      throw new MathParserError('Resultaat is niet eindig.');
    }

    result = result === 0 ? 0 : Number(result.toPrecision(12));

    return {
      ok: true,
      value: result,
      formatted: String(result),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Ongeldige berekening.',
    };
  }
}

export interface CalculatorScratchpadOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  subject?: Subject;
  questionId?: string;
}

interface CalcHistoryItem {
  expression: string;
  result: string;
}

export function CalculatorScratchpadOverlay({
  isOpen,
  onClose,
  subject,
  questionId,
}: CalculatorScratchpadOverlayProps) {
  const [expression, setExpression] = useState<string>('');
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [ans, setAns] = useState<number>(0);
  const [resultText, setResultText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [history, setHistory] = useState<CalcHistoryItem[]>([]);
  const [scratchpadText, setScratchpadText] = useState<string>('');

  const scratchpadRef = useRef<HTMLTextAreaElement | null>(null);
  const exprInputRef = useRef<HTMLInputElement | null>(null);
  const pendingScratchpadCursorRef = useRef<number | null>(null);
  const pendingCalcCursorRef = useRef<number | null>(null);

  const scopeKey = questionId?.trim() || '__global__';

  useLayoutEffect(() => {
    const pos = pendingScratchpadCursorRef.current;
    const el = scratchpadRef.current;
    if (pos !== null && el) {
      pendingScratchpadCursorRef.current = null;
      el.focus();
      el.setSelectionRange(pos, pos);
    }
  }, [scratchpadText]);

  useLayoutEffect(() => {
    const pos = pendingCalcCursorRef.current;
    const el = exprInputRef.current;
    if (pos !== null && el) {
      pendingCalcCursorRef.current = null;
      el.focus();
      el.setSelectionRange(pos, pos);
    }
  }, [expression]);

  useEffect(() => {
    if (!isOpen) return;
    setScratchpadText(getScratchpadNote(scopeKey));
  }, [isOpen, scopeKey]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const isBetaSubject = subject ? BETA_SUBJECTS.includes(subject) : false;

  const handleEvaluate = () => {
    const res = evaluateMathExpression(expression, { angleMode, ans });
    if (res.ok) {
      setAns(res.value);
      setResultText(res.formatted);
      setErrorText(null);
      setHistory((prev) =>
        [{ expression: expression.trim(), result: res.formatted }, ...prev].slice(0, 5)
      );
    } else {
      setErrorText(res.error);
      setResultText(null);
    }
  };

  const insertCalcToken = (token: string) => {
    setErrorText(null);
    const inputEl = exprInputRef.current;
    if (inputEl && typeof inputEl.selectionStart === 'number') {
      const start = inputEl.selectionStart;
      const end = inputEl.selectionEnd ?? start;
      const next = expression.slice(0, start) + token + expression.slice(end);
      pendingCalcCursorRef.current = start + token.length;
      setExpression(next);
    } else {
      setExpression((prev) => prev + token);
    }
  };

  const handleScratchpadChange = (nextText: string) => {
    setScratchpadText(nextText);
    saveScratchpadNote(nextText, scopeKey);
  };

  const handleInsertScratchpadSymbol = (symbolText: string) => {
    const textarea = scratchpadRef.current;
    if (textarea && typeof textarea.selectionStart === 'number') {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd ?? start;
      const next =
        scratchpadText.slice(0, start) + symbolText + scratchpadText.slice(end);
      pendingScratchpadCursorRef.current = start + symbolText.length;
      handleScratchpadChange(next);
    } else {
      handleScratchpadChange(scratchpadText + symbolText);
    }
  };

  const calcButtons: Array<{
    label: string;
    insert: string;
    variant?: 'fn' | 'op' | 'num';
  }> = [
    { label: 'sin', insert: 'sin(', variant: 'fn' },
    { label: 'cos', insert: 'cos(', variant: 'fn' },
    { label: 'tan', insert: 'tan(', variant: 'fn' },
    { label: 'log', insert: 'log(', variant: 'fn' },
    { label: 'ln', insert: 'ln(', variant: 'fn' },
    { label: '√', insert: 'sqrt(', variant: 'fn' },
    { label: '^', insert: '^', variant: 'op' },
    { label: '(', insert: '(', variant: 'fn' },
    { label: ')', insert: ')', variant: 'fn' },
    { label: 'π', insert: 'π', variant: 'fn' },
    { label: '7', insert: '7', variant: 'num' },
    { label: '8', insert: '8', variant: 'num' },
    { label: '9', insert: '9', variant: 'num' },
    { label: '÷', insert: '/', variant: 'op' },
    { label: 'e', insert: 'e', variant: 'fn' },
    { label: '4', insert: '4', variant: 'num' },
    { label: '5', insert: '5', variant: 'num' },
    { label: '6', insert: '6', variant: 'num' },
    { label: '×', insert: '*', variant: 'op' },
    { label: '·10ⁿ', insert: '*10^', variant: 'fn' },
    { label: '1', insert: '1', variant: 'num' },
    { label: '2', insert: '2', variant: 'num' },
    { label: '3', insert: '3', variant: 'num' },
    { label: '−', insert: '-', variant: 'op' },
    { label: 'Ans', insert: 'Ans', variant: 'fn' },
    { label: '0', insert: '0', variant: 'num' },
    { label: ',', insert: ',', variant: 'num' },
    { label: 'abs', insert: 'abs(', variant: 'fn' },
    { label: '+', insert: '+', variant: 'op' },
    { label: 'exp', insert: 'exp(', variant: 'fn' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Rekenmachine en kladblaadje"
      data-testid="calc-scratchpad-overlay"
      className="fixed bottom-4 right-4 z-40 flex w-[calc(100vw-2rem)] max-w-md max-h-[85vh] flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-[var(--accent-primary)]" />
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
              Rekenmachine &amp; Kladblaadje
            </h3>
            {subject && (
              <p className="text-[11px] text-[var(--text-secondary)]">
                {subject}
                {isBetaSubject ? ' • Bèta-hulpmiddel' : ''}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          data-testid="calc-scratchpad-close-btn"
          aria-label="Sluit rekenmachine en kladblaadje"
          onClick={onClose}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Scientific Calculator */}
        <section aria-label="Wetenschappelijke rekenmachine" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
              Wetenschappelijke rekenmachine
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                Ans = {ans}
              </span>
              <button
                type="button"
                data-testid="calc-angle-mode-btn"
                onClick={() =>
                  setAngleMode((prev) => (prev === 'DEG' ? 'RAD' : 'DEG'))
                }
                className="rounded-md border border-[var(--border-color)] bg-[var(--bg-page)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-primary)] hover:bg-[var(--bg-surface-muted)]"
              >
                {angleMode}
              </button>
            </div>
          </div>

          <div className="flex gap-1.5">
            <input
              ref={exprInputRef}
              type="text"
              data-testid="calc-expression-input"
              aria-label="Wiskundige berekening"
              value={expression}
              onChange={(e) => {
                setExpression(e.target.value);
                setErrorText(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleEvaluate();
                }
              }}
              placeholder="Bijv. 2,5*10^-3 * sin(30) + √16"
              className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="button"
              data-testid="calc-eval-btn"
              onClick={handleEvaluate}
              className="rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-sm font-bold text-white hover:bg-[var(--accent-hover)]"
            >
              =
            </button>
          </div>

          {resultText !== null && (
            <div
              data-testid="calc-result-display"
              className="flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-mono text-sm font-bold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <span>= {resultText}</span>
              <button
                type="button"
                onClick={() => handleInsertScratchpadSymbol(resultText)}
                className="font-sans text-[11px] font-semibold text-emerald-700 underline hover:opacity-80 dark:text-emerald-300"
              >
                Naar kladblok
              </button>
            </div>
          )}

          {errorText && (
            <div
              role="alert"
              data-testid="calc-error-display"
              className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {errorText}
            </div>
          )}

          {/* Keypad */}
          <div className="grid grid-cols-5 gap-1.5">
            {calcButtons.map((btn) => (
              <button
                key={btn.label}
                type="button"
                onClick={() => insertCalcToken(btn.insert)}
                className={cn(
                  'rounded-lg border py-1.5 text-xs font-semibold transition',
                  btn.variant === 'num'
                    ? 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                    : btn.variant === 'op'
                      ? 'border-[var(--border-color)] bg-[var(--accent-soft)] text-[var(--accent-primary)] hover:opacity-90'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]'
                )}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setExpression((prev) => prev.slice(0, -1))}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Delete className="h-3.5 w-3.5" />
              Backspace
            </button>
            <button
              type="button"
              data-testid="calc-clear-btn"
              onClick={() => {
                setExpression('');
                setResultText(null);
                setErrorText(null);
              }}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Eraser className="h-3.5 w-3.5" />
              Wis invoer (C)
            </button>
          </div>

          {history.length > 0 && (
            <div className="space-y-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                Recente berekeningen
              </div>
              {history.map((item, idx) => (
                <button
                  key={`${idx}-${item.expression}`}
                  type="button"
                  onClick={() => setExpression(item.expression)}
                  className="flex w-full items-center justify-between rounded px-1.5 py-0.5 text-left font-mono text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  <span className="truncate">{item.expression}</span>
                  <span className="ml-2 shrink-0 font-bold text-[var(--accent-primary)]">
                    = {item.result}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Quick Scratchpad */}
        <section
          aria-label="Snel kladblaadje"
          className="space-y-2 border-t border-[var(--border-color)] pt-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <NotebookPen className="h-4 w-4 text-[var(--accent-primary)]" />
              <span className="text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                Snel kladblaadje
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[var(--text-secondary)]">
                {questionId ? 'Opgeslagen bij deze vraag' : 'Algemeen'}
              </span>
              {scratchpadText.length > 0 && (
                <button
                  type="button"
                  data-testid="scratchpad-clear-btn"
                  onClick={() => handleScratchpadChange('')}
                  title="Wis kladblaadje"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Wis
                </button>
              )}
            </div>
          </div>

          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label="Wiskundige en scheikundige symbolen"
          >
            {SCRATCHPAD_SYMBOLS.map((sym) => (
              <button
                key={sym.label}
                type="button"
                title={sym.title}
                aria-label={`Voeg symbool ${sym.label} in`}
                onClick={() => handleInsertScratchpadSymbol(sym.insertText)}
                className="rounded border border-[var(--border-color)] bg-[var(--bg-page)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
              >
                {sym.label}
              </button>
            ))}
          </div>

          <textarea
            ref={scratchpadRef}
            rows={4}
            data-testid="scratchpad-textarea"
            aria-label="Kladblaadje voor berekeningen en reactievergelijkingen"
            value={scratchpadText}
            onChange={(e) => handleScratchpadChange(e.target.value)}
            placeholder="Schrijf hier tussenstappen, gegevens, eenheden of reactievergelijkingen..."
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-2.5 font-mono text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </section>
      </div>
    </div>
  );
}

export default CalculatorScratchpadOverlay;
