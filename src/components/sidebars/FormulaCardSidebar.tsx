'use client';

import { BookOpen, ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';

import { MathMarkdown } from '@/components/MathMarkdown';
import { Subject } from '@/types/exam';

export interface FormulaCardSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  subject?: Subject;
}

interface FormulaEntry {
  title: string;
  formula: string;
  note?: string;
}

interface FormulaSection {
  id: string;
  title: string;
  subjects: Array<'Wiskunde B' | 'Wiskunde D'>;
  entries: FormulaEntry[];
}

const FORMULA_SECTIONS: readonly FormulaSection[] = [
  {
    id: 'afgeleiden',
    title: 'Afgeleiden & Differentiaalrekening',
    subjects: ['Wiskunde B', 'Wiskunde D'],
    entries: [
      {
        title: 'Machtsregel',
        formula: '$f(x) = x^n \\implies f\'(x) = n \\cdot x^{n-1}$',
      },
      {
        title: 'Productregel',
        formula: '$(f \\cdot g)\'(x) = f\'(x)\\cdot g(x) + f(x)\\cdot g\'(x)$',
      },
      {
        title: 'Quotiëntregel',
        formula: '$\\left(\\dfrac{f}{g}\\right)\'(x) = \\dfrac{f\'(x)\\cdot g(x) - f(x)\\cdot g\'(x)}{(g(x))^2}$',
      },
      {
        title: 'Kettingregel',
        formula: '$(f(g(x)))\' = f\'(g(x)) \\cdot g\'(x)$',
      },
      {
        title: 'Exponentieel & Logaritmisch',
        formula:
          '$\\begin{aligned} (e^x)\' &= e^x & (g^x)\' &= g^x \\cdot \\ln(g) \\\\ (\\ln x)\' &= \\frac{1}{x} & ({}^g\\!\\log x)\' &= \\frac{1}{x \\cdot \\ln(g)} \\end{aligned}$',
      },
      {
        title: 'Goniometrische afgeleiden',
        formula:
          '$(\\sin x)\' = \\cos x, \\quad (\\cos x)\' = -\\sin x, \\quad (\\tan x)\' = \\dfrac{1}{\\cos^2 x}$',
      },
    ],
  },
  {
    id: 'integralen',
    title: 'Integralen & Primitieven',
    subjects: ['Wiskunde B'],
    entries: [
      {
        title: 'Hoofdstelling van de integraalrekening',
        formula: '$\\int_a^b f(x)\\,\\mathrm{d}x = [F(x)]_a^b = F(b) - F(a)$ met $F\'(x) = f(x)$',
      },
      {
        title: 'Standaardprimitieven',
        formula:
          '$\\int x^n\\,\\mathrm{d}x = \\dfrac{1}{n+1}x^{n+1} + c \\ (n\\neq -1), \\quad \\int \\dfrac{1}{x}\\,\\mathrm{d}x = \\ln|x| + c$',
      },
      {
        title: 'Exponentieel & Goniometrie',
        formula:
          '$\\int e^x\\,\\mathrm{d}x = e^x + c, \\quad \\int \\sin x\\,\\mathrm{d}x = -\\cos x + c, \\quad \\int \\cos x\\,\\mathrm{d}x = \\sin x + c$',
      },
      {
        title: 'Inhoud omwentelingslichaam (x-as)',
        formula: '$I = \\pi \\int_a^b (f(x))^2\\,\\mathrm{d}x$',
      },
      {
        title: 'Booglengte kromme',
        formula: '$L = \\int_a^b \\sqrt{1 + (f\'(x))^2}\\,\\mathrm{d}x$ of $\\int_{t_1}^{t_2} \\sqrt{(x\'(t))^2 + (y\'(t))^2}\\,\\mathrm{d}t$',
      },
    ],
  },
  {
    id: 'goniometrie',
    title: 'Goniometrie & Exacte Waarden',
    subjects: ['Wiskunde B'],
    entries: [
      {
        title: 'Pythagoras in eenheidscirkel',
        formula: '$\\sin^2(x) + \\cos^2(x) = 1$',
      },
      {
        title: 'Som- en verschilformules',
        formula:
          '$\\sin(t \\pm u) = \\sin t \\cos u \\pm \\cos t \\sin u$\n\n$\\cos(t \\pm u) = \\cos t \\cos u \\mp \\sin t \\sin u$',
      },
      {
        title: 'Verdubbelingsformules',
        formula:
          '$\\sin(2t) = 2\\sin t\\cos t$\n\n$\\cos(2t) = \\cos^2 t - \\sin^2 t = 1 - 2\\sin^2 t = 2\\cos^2 t - 1$',
      },
      {
        title: 'Exacte waarden',
        formula:
          '$\\sin(\\frac{\\pi}{6}) = \\frac{1}{2}, \\quad \\sin(\\frac{\\pi}{4}) = \\frac{1}{2}\\sqrt{2}, \\quad \\sin(\\frac{\\pi}{3}) = \\frac{1}{2}\\sqrt{3}$',
      },
    ],
  },
  {
    id: 'logaritmen',
    title: 'Logaritmen & Machten',
    subjects: ['Wiskunde B', 'Wiskunde D'],
    entries: [
      {
        title: 'Definitie & Rekenregels',
        formula:
          '${}^g\\!\\log(a) = b \\iff g^b = a \\quad (g > 0,\\ g \\neq 1,\\ a > 0)$',
      },
      {
        title: 'Logaritme-eigenschappen',
        formula:
          '${}^g\\!\\log(a\\cdot b) = {}^g\\!\\log(a) + {}^g\\!\\log(b), \\quad {}^g\\!\\log(a^p) = p\\cdot {}^g\\!\\log(a)$',
      },
      {
        title: 'Grondtal veranderen',
        formula: '${}^g\\!\\log(a) = \\dfrac{\\ln(a)}{\\ln(g)}$',
      },
    ],
  },
  {
    id: 'vectoren',
    title: 'Vectoren & Meetkunde met Coördinaten',
    subjects: ['Wiskunde B', 'Wiskunde D'],
    entries: [
      {
        title: 'Inproduct & Hoek tussen vectoren',
        formula:
          '$\\vec{a} \\cdot \\vec{b} = a_x b_x + a_y b_y = |\\vec{a}|\\cdot|\\vec{b}|\\cdot\\cos(\\varphi)$',
      },
      {
        title: 'Afstand punt tot lijn',
        formula:
          'Lijn $ax + by = c$, punt $P(x_P, y_P)$: $d(P, l) = \\dfrac{|a x_P + b y_P - c|}{\\sqrt{a^2 + b^2}}$',
      },
      {
        title: 'Snelheid & Versnelling bij baan',
        formula:
          '$\\vec{v}(t) = \\begin{pmatrix} x\'(t) \\\\ y\'(t) \\end{pmatrix}, \\quad |\\vec{v}(t)| = \\sqrt{(x\'(t))^2 + (y\'(t))^2}$',
      },
    ],
  },
  {
    id: 'complexe-getallen',
    title: 'Complexe Getallen (Wiskunde D)',
    subjects: ['Wiskunde D'],
    entries: [
      {
        title: 'Cartesisch & Poolvorm',
        formula:
          '$z = a + bi = r(\\cos\\varphi + i\\sin\\varphi) = r e^{i\\varphi}$ met $r = |z| = \\sqrt{a^2 + b^2}$',
      },
      {
        title: 'Stelling van De Moivre',
        formula:
          '$(\\cos\\varphi + i\\sin\\varphi)^n = \\cos(n\\varphi) + i\\sin(n\\varphi)$',
      },
      {
        title: 'Complex geconjugeerde',
        formula: '$\\overline{z} = a - bi, \\quad z \\cdot \\overline{z} = |z|^2 = a^2 + b^2$',
      },
    ],
  },
  {
    id: 'kansverdelingen',
    title: 'Kansrekening & Statistiek (Wiskunde D)',
    subjects: ['Wiskunde D'],
    entries: [
      {
        title: 'Binomiale verdeling $X \\sim B(n, p)$',
        formula:
          '$P(X = k) = \\binom{n}{k} p^k (1-p)^{n-k}, \\quad E(X) = np, \\quad \\sigma(X) = \\sqrt{np(1-p)}$',
      },
      {
        title: 'Normale verdeling & Z-score',
        formula: '$Z = \\dfrac{X - \\mu}{\\sigma} \\sim N(0, 1)$',
      },
      {
        title: 'Poissonverdeling $X \\sim \\text{Pois}(\\lambda)$',
        formula:
          '$P(X = k) = \\dfrac{\\lambda^k e^{-\\lambda}}{k!}, \\quad E(X) = \\lambda, \\quad \\sigma(X) = \\sqrt{\\lambda}$',
      },
      {
        title: 'Regel van Bayes',
        formula: '$P(A \\mid B) = \\dfrac{P(B \\mid A) \\cdot P(A)}{P(B)}$',
      },
    ],
  },
  {
    id: 'matrices-dynamisch',
    title: 'Matrices & Dynamische Modellen (Wiskunde D)',
    subjects: ['Wiskunde D'],
    entries: [
      {
        title: 'Overgangsmatrix & Evenwicht',
        formula: '$\\vec{v}_{t+1} = M \\cdot \\vec{v}_t$, evenwichtsverdeling: $M \\cdot \\vec{e} = \\vec{e}$',
      },
      {
        title: 'Inverse $2 \\times 2$-matrix',
        formula:
          '$A = \\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix} \\implies A^{-1} = \\dfrac{1}{ad - bc} \\begin{pmatrix} d & -b \\\\ -c & a \\end{pmatrix}$ mits $ad - bc \\neq 0$',
      },
      {
        title: 'Differentievergelijking (logistische groei)',
        formula: '$N_{t+1} = N_t + r \\cdot N_t \\left(1 - \\dfrac{N_t}{K}\\right)$',
      },
    ],
  },
];

export function FormulaCardSidebar({
  isOpen,
  onClose,
  subject,
}: FormulaCardSidebarProps) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FORMULA_SECTIONS.map((section) => {
      const entries = section.entries.filter(
        (entry) =>
          !q ||
          section.title.toLowerCase().includes(q) ||
          entry.title.toLowerCase().includes(q) ||
          entry.formula.toLowerCase().includes(q)
      );
      return { ...section, entries };
    }).filter((s) => s.entries.length > 0);
  }, [query]);

  if (!isOpen) return null;

  return (
    <aside
      aria-label="Formulekaart Wiskunde B en D"
      data-testid="formula-card-sidebar"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-4 py-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[var(--accent-primary)]" />
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Formulekaart {subject === 'Wiskunde D' ? 'Wiskunde D' : 'Wiskunde B & D'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Officiële VWO-referentieformules
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Sluit formulekaart"
          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="border-b border-[var(--border-color)] p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Zoek formule (bijv. kettingregel, Moivre, Bayes)..."
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {filteredSections.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
            Geen formules gevonden voor &ldquo;{query}&rdquo;.
          </p>
        ) : (
          filteredSections.map((section) => {
            const isCollapsed = collapsed[section.id] ?? false;
            return (
              <div
                key={section.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setCollapsed((prev) => ({
                      ...prev,
                      [section.id]: !isCollapsed,
                    }))
                  }
                  className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  <span>{section.title}</span>
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />
                  )}
                </button>
                {!isCollapsed && (
                  <div className="divide-y divide-[var(--border-color)] border-t border-[var(--border-color)] bg-[var(--bg-surface)]">
                    {section.entries.map((entry) => (
                      <div key={entry.title} className="p-3">
                        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--accent-primary)]">
                          {entry.title}
                        </div>
                        <MathMarkdown content={entry.formula} className="text-sm" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

export default FormulaCardSidebar;
