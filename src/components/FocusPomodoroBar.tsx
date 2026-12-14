'use client';

import {
  Coffee,
  Eye,
  EyeOff,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { getPomodoroSettings, savePomodoroSettings } from '@/lib/progressStorage';
import { cn } from '@/lib/utils';

export type PomodoroPresetId = 'pomodoro' | 'blok' | 'examenfocus';
export type PomodoroPhase = 'focus' | 'break';

export interface PomodoroPreset {
  id: PomodoroPresetId;
  label: string;
  workMinutes: number;
  breakMinutes: number;
}

export const POMODORO_PRESETS: readonly PomodoroPreset[] = [
  { id: 'pomodoro', label: 'Pomodoro (25/5)', workMinutes: 25, breakMinutes: 5 },
  { id: 'blok', label: 'Blok (50/10)', workMinutes: 50, breakMinutes: 10 },
  { id: 'examenfocus', label: 'Examenfocus (90/0)', workMinutes: 90, breakMinutes: 0 },
] as const;

export interface FocusPomodoroBarProps {
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
}

export function formatMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function resolvePresetFromMinutes(workMinutes: number): PomodoroPreset {
  if (workMinutes >= 85) return POMODORO_PRESETS[2];
  if (workMinutes >= 45) return POMODORO_PRESETS[1];
  return POMODORO_PRESETS[0];
}

export function FocusPomodoroBar({
  isFocusMode,
  onToggleFocusMode,
}: FocusPomodoroBarProps) {
  const [activePreset, setActivePreset] = useState<PomodoroPreset>(POMODORO_PRESETS[0]);
  const [phase, setPhase] = useState<PomodoroPhase>('focus');
  const [secondsLeft, setSecondsLeft] = useState<number>(POMODORO_PRESETS[0].workMinutes * 60);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [phaseNotice, setPhaseNotice] = useState<string | null>(null);
  const userInteractedRef = useRef<boolean>(false);

  // Hydrate optional saved preference after mount to keep SSR deterministic
  useEffect(() => {
    if (userInteractedRef.current) return;
    const saved = getPomodoroSettings();
    const matched = resolvePresetFromMinutes(saved.workMinutes);
    setActivePreset(matched);
    setSecondsLeft(matched.workMinutes * 60);
  }, []);

  useEffect(() => {
    if (!isRunning) return;
    const timerId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          if (phase === 'focus' && activePreset.breakMinutes > 0) {
            setPhase('break');
            setPhaseNotice('Focusblok afgerond! Tijd voor een korte pauze.');
            return activePreset.breakMinutes * 60;
          }
          setPhase('focus');
          setPhaseNotice(
            phase === 'break'
              ? 'Pauze voorbij! Klaar voor het volgende focusblok.'
              : 'Focusblok afgerond!'
          );
          return activePreset.workMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [isRunning, phase, activePreset]);

  const handleSelectPreset = (preset: PomodoroPreset) => {
    userInteractedRef.current = true;
    setActivePreset(preset);
    setPhase('focus');
    setIsRunning(false);
    setPhaseNotice(null);
    setSecondsLeft(preset.workMinutes * 60);
    savePomodoroSettings({
      workMinutes: preset.workMinutes,
      breakMinutes: preset.breakMinutes > 0 ? preset.breakMinutes : 1,
    });
  };

  const handleToggleRunning = () => {
    userInteractedRef.current = true;
    setPhaseNotice(null);
    setIsRunning((prev) => !prev);
  };

  const handleReset = () => {
    userInteractedRef.current = true;
    setIsRunning(false);
    setPhaseNotice(null);
    const targetMinutes =
      phase === 'focus' ? activePreset.workMinutes : activePreset.breakMinutes;
    setSecondsLeft(Math.max(0, targetMinutes) * 60);
  };

  const handleSwitchPhase = () => {
    userInteractedRef.current = true;
    if (activePreset.breakMinutes <= 0) return;
    const nextPhase: PomodoroPhase = phase === 'focus' ? 'break' : 'focus';
    setIsRunning(false);
    setPhaseNotice(null);
    setPhase(nextPhase);
    setSecondsLeft(
      (nextPhase === 'focus' ? activePreset.workMinutes : activePreset.breakMinutes) * 60
    );
  };

  return (
    <div
      data-testid="focus-pomodoro-bar"
      className={cn(
        'border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur transition-colors',
        isFocusMode && 'sticky top-0 z-30 shadow-sm'
      )}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-6">
        {/* Left: Presets */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Focus timer presets">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--text-secondary)] mr-1">
            <Timer className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span className="hidden sm:inline">Studietimer:</span>
          </span>
          {POMODORO_PRESETS.map((preset) => {
            const active = activePreset.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`pomodoro-preset-${preset.id}`}
                aria-pressed={active}
                onClick={() => handleSelectPreset(preset)}
                className={cn(
                  'rounded-lg border px-2.5 py-1 text-xs font-semibold transition',
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                    : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Center/Right: Countdown, Controls & Focus Mode Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1">
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold',
                phase === 'focus'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              )}
              data-testid="pomodoro-phase-badge"
            >
              {phase === 'focus' ? (
                <>
                  <Flame className="h-3 w-3" />
                  Focus
                </>
              ) : (
                <>
                  <Coffee className="h-3 w-3" />
                  Pauze
                </>
              )}
            </span>

            <span
              data-testid="pomodoro-timer-display"
              className="font-mono text-sm sm:text-base font-extrabold tabular-nums text-[var(--text-primary)]"
            >
              {formatMmSs(secondsLeft)}
            </span>
          </div>

          <button
            type="button"
            data-testid="pomodoro-start-pause-btn"
            onClick={handleToggleRunning}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] transition"
          >
            {isRunning ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pauze
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Start
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="pomodoro-reset-btn"
            onClick={handleReset}
            aria-label="Reset studietimer"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            data-testid="pomodoro-phase-switch-btn"
            onClick={handleSwitchPhase}
            disabled={activePreset.breakMinutes <= 0}
            title={
              activePreset.breakMinutes <= 0
                ? 'Examenfocus (90/0) heeft geen pauzefase'
                : 'Wissel tussen Focus en Pauze'
            }
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-45 transition"
          >
            {phase === 'focus' ? 'Naar pauze' : 'Naar focus'}
          </button>

          <button
            type="button"
            data-testid="focus-mode-toggle-btn"
            aria-pressed={isFocusMode}
            onClick={onToggleFocusMode}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-bold transition',
              isFocusMode
                ? 'border-amber-500 bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-xs'
                : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
            )}
          >
            {isFocusMode ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                Focusmodus verlaten
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                Focusmodus
              </>
            )}
          </button>
        </div>
      </div>

      {phaseNotice && (
        <div
          role="status"
          className="border-t border-[var(--border-color)] bg-[var(--accent-soft)] px-3 py-1 text-center text-xs font-semibold text-[var(--accent-primary)]"
        >
          {phaseNotice}
        </div>
      )}
    </div>
  );
}

export default FocusPomodoroBar;
