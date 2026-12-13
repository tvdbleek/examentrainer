'use client';

import {
  Check,
  Eye,
  Moon,
  Palette,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import React, { useEffect } from 'react';

import { AppTheme, DesignTheme, useTheme } from '@/components/ThemeProvider';
import { cn } from '@/lib/utils';

const COLOR_MODES: Array<{
  id: AppTheme;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'light',
    label: 'Licht',
    description: 'Heldere weergave voor overdag',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Donker',
    description: 'Rustig voor de ogen in het donker',
    icon: Moon,
  },
  {
    id: 'dyslexia',
    label: 'Dyslexie',
    description: 'Hoog contrast & ruime spatiëring',
    icon: Eye,
  },
];

const DESIGN_THEMES: Array<{
  id: DesignTheme;
  name: string;
  badge: string;
  tagline: string;
  accentSwatch: string;
  fontLabel: string;
}> = [
  {
    id: 'studio',
    name: 'Studio',
    badge: 'Standaard',
    tagline: 'Luchtig, zachte hoeken, subtiele glassmorphism & fris indigo.',
    accentSwatch: '#4f46e5',
    fontLabel: 'Inter',
  },
  {
    id: 'simpel',
    name: 'Simpel',
    badge: 'Industrieel',
    tagline:
      'Hyper-minimalistisch, strakke 1px kaders zonder schaduw & signaaloranje.',
    accentSwatch: '#ff4f00',
    fontLabel: 'JetBrains Mono',
  },
  {
    id: 'coder',
    name: 'Coder (JS)',
    badge: 'JavaScript',
    tagline:
      'VS Code / JavaScript-stijl met JS-geel, syntaxkleuren en monospace code-tekst.',
    accentSwatch: '#f7df1e',
    fontLabel: 'JetBrains Mono',
  },
];

export function SettingsModal() {
  const {
    theme,
    setTheme,
    designTheme,
    setDesignTheme,
    isSettingsOpen,
    closeSettings,
  } = useTheme();

  useEffect(() => {
    if (!isSettingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeSettings();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSettingsOpen, closeSettings]);

  if (!isSettingsOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Instellingen"
      data-testid="settings-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeSettings();
        }
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Instellingen
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Pas uiterlijk, kleurmodus en typografie aan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeSettings}
            aria-label="Sluit instellingen"
            data-testid="settings-close-btn"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-6">
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[var(--accent-primary)]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Thema
              </h3>
            </div>

            {/* Light / Dark / Dyslexia Mode */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                Kleurmodus
              </span>
              <div
                className="grid grid-cols-3 gap-2"
                role="group"
                aria-label="Kleurmodus kiezen"
              >
                {COLOR_MODES.map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTheme(opt.id)}
                      aria-pressed={active}
                      data-testid={`theme-btn-${opt.id}`}
                      className={cn(
                        'flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition',
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                      )}
                    >
                      <div className="flex w-full items-center justify-between">
                        <Icon
                          className={cn(
                            'h-4 w-4',
                            active
                              ? 'text-[var(--accent-primary)]'
                              : 'text-[var(--text-secondary)]'
                          )}
                        />
                        {active && (
                          <Check className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                        )}
                      </div>
                      <span className="text-xs font-bold">{opt.label}</span>
                      <span className="text-[11px] leading-snug text-[var(--text-secondary)]">
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Design Themes: Studio vs Simpel */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                Design-stijl
              </span>
              <div
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                role="group"
                aria-label="Design-thema kiezen"
              >
                {DESIGN_THEMES.map((dt) => {
                  const active = designTheme === dt.id;
                  const isSimpel = dt.id === 'simpel';
                  const isCoder = dt.id === 'coder';
                  return (
                    <button
                      key={dt.id}
                      type="button"
                      onClick={() => {
                        setDesignTheme(dt.id);
                        if (dt.id === 'coder' && theme === 'light') {
                          setTheme('dark');
                        }
                      }}
                      aria-pressed={active}
                      data-testid={`design-theme-btn-${dt.id}`}
                      className={cn(
                        'group flex flex-col items-start gap-2.5 border p-3.5 text-left transition',
                        isSimpel
                          ? 'rounded-xs'
                          : isCoder
                            ? 'rounded-md'
                            : 'rounded-2xl',
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-primary)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-page)] hover:bg-[var(--bg-surface-muted)]'
                      )}
                    >
                      {/* Mini Visual Swatch */}
                      <div
                        className={cn(
                          'w-full border p-2.5 flex items-center justify-between',
                          isSimpel
                            ? 'rounded-xs border-zinc-800 bg-white text-zinc-950 dark:border-zinc-500 dark:bg-zinc-950 dark:text-zinc-50'
                            : isCoder
                              ? 'rounded-md border-[#3c3c3c] bg-[#1e1e1e] text-[#d4d4d4]'
                              : 'rounded-xl border-slate-200 bg-white/90 text-slate-900 shadow-xs dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-100'
                        )}
                      >
                        <div className="space-y-1 min-w-0">
                          {isCoder ? (
                            <div className="font-mono text-[10px] leading-tight truncate">
                              <span className="text-[#569cd6]">const</span>{' '}
                              <span className="text-[#9cdcfe]">vwo</span>{' '}
                              <span className="text-[#d4d4d4]">=</span>{' '}
                              <span className="text-[#b5cea8]">8.5</span>;
                            </div>
                          ) : (
                            <div
                              className={cn(
                                'text-xs font-bold truncate',
                                isSimpel && 'font-mono tracking-tight'
                              )}
                            >
                              {isSimpel ? '01:45:00  5,5' : 'VWO Examens'}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-6"
                              style={{
                                backgroundColor: dt.accentSwatch,
                                borderRadius:
                                  isSimpel || isCoder ? '2px' : '9999px',
                              }}
                            />
                            <span
                              className={cn(
                                'text-[10px]',
                                isCoder ? 'text-[#6a9955] font-mono' : 'opacity-70'
                              )}
                            >
                              {isCoder ? '// JS' : dt.fontLabel}
                            </span>
                          </div>
                        </div>
                        {isCoder ? (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-xs bg-[#f7df1e] font-mono text-[10px] font-black text-[#1e1e1e]">
                            JS
                          </span>
                        ) : (
                          <span
                            className="h-5 w-5 shrink-0 border border-black/10"
                            style={{
                              backgroundColor: dt.accentSwatch,
                              borderRadius: isSimpel ? '2px' : '9999px',
                            }}
                          />
                        )}
                      </div>

                      <div className="w-full space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'text-sm font-bold text-[var(--text-primary)]',
                                (isSimpel || isCoder) && 'font-mono'
                              )}
                            >
                              {dt.name}
                            </span>
                            <span className="rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                              {dt.badge}
                            </span>
                          </div>
                          {active && (
                            <Check className="h-4 w-4 text-[var(--accent-primary)]" />
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {dt.tagline}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-5 py-3 text-xs text-[var(--text-secondary)]">
          <span>Keuze wordt automatisch opgeslagen in je browser.</span>
          <button
            type="button"
            onClick={closeSettings}
            className="rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Klaar
          </button>
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;
