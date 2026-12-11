'use client';

import { ChevronDown, ChevronRight, FlaskConical, Search, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';

import { MathMarkdown } from '@/components/MathMarkdown';
import { Subject } from '@/types/exam';

export interface BinasSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  subject?: Subject;
}

interface BinasRow {
  label: string;
  value: string;
  detail?: string;
}

interface BinasTable {
  id: string;
  tableNumber: string;
  title: string;
  category: 'Natuurkunde' | 'Scheikunde' | 'Biologie' | 'Algemeen';
  rows: BinasRow[];
}

const BINAS_TABLES: readonly BinasTable[] = [
  {
    id: 'natuurconstanten',
    tableNumber: 'Tabel 7A',
    title: 'Natuurconstanten',
    category: 'Natuurkunde',
    rows: [
      { label: 'Lichtsnelheid in vacuüm $c$', value: '$2{,}99792458 \\cdot 10^8\\text{ m s}^{-1}$' },
      { label: 'Constante van Planck $h$', value: '$6{,}62607 \\cdot 10^{-34}\\text{ J s}$' },
      { label: 'Elementair ladingquantum $e$', value: '$1{,}60218 \\cdot 10^{-19}\\text{ C}$' },
      { label: 'Gravitatieconstante $G$', value: '$6{,}6743 \\cdot 10^{-11}\\text{ N m}^2\\text{ kg}^{-2}$' },
      { label: 'Valversnelling Nederland $g$', value: '$9{,}81\\text{ m s}^{-2}$' },
      { label: 'Constante van Avogadro $N_A$', value: '$6{,}02214 \\cdot 10^{23}\\text{ mol}^{-1}$' },
      { label: 'Gasconstante $R$', value: '$8{,}3145\\text{ J mol}^{-1}\\text{ K}^{-1}$' },
      { label: 'Constante van Boltzmann $k$', value: '$1{,}38065 \\cdot 10^{-23}\\text{ J K}^{-1}$' },
      { label: 'Elektrische constante $\\varepsilon_0$', value: '$8{,}85419 \\cdot 10^{-12}\\text{ F m}^{-1}$' },
      { label: 'Atomaire massa-eenheid $u$', value: '$1{,}66054 \\cdot 10^{-27}\\text{ kg} = 931{,}49\\text{ MeV}/c^2$' },
    ],
  },
  {
    id: 'si-eenheden',
    tableNumber: 'Tabel 2 & 4',
    title: 'SI-voorvoegsels & Afgeleide Eenheden',
    category: 'Algemeen',
    rows: [
      { label: 'pico ($\\text{p}$) / nano ($\\text{n}$) / micro ($\\mu$)', value: '$10^{-12}$ / $10^{-9}$ / $10^{-6}$' },
      { label: 'milli ($\\text{m}$) / kilo ($\\text{k}$) / mega ($\\text{M}$) / giga ($\\text{G}$)', value: '$10^{-3}$ / $10^3$ / $10^6$ / $10^9$' },
      { label: 'Kracht ($\\text{N}$) / Energie ($\\text{J}$) / Vermogen ($\\text{W}$)', value: '$\\text{kg m s}^{-2}$ / $\\text{N m}$ / $\\text{J s}^{-1}$' },
      { label: 'Spanning ($\\text{V}$) / Weerstand ($\\Omega$) / Magneetveld ($\\text{T}$)', value: '$\\text{J C}^{-1}$ / $\\text{V A}^{-1}$ / $\\text{N A}^{-1}\\text{ m}^{-1}$' },
      { label: 'Activiteit ($\\text{Bq}$) / Dosis ($\\text{Gy}$, $\\text{Sv}$)', value: '$\\text{s}^{-1}$ / $\\text{J kg}^{-1}$' },
    ],
  },
  {
    id: 'elementen',
    tableNumber: 'Tabel 99',
    title: 'Veelgebruikte Elementen & Atoommassa’s',
    category: 'Scheikunde',
    rows: [
      { label: '1 Waterstof ($\\ce{H}$)', value: '$1{,}008\\text{ u}$' },
      { label: '6 Koolstof ($\\ce{C}$)', value: '$12{,}011\\text{ u}$' },
      { label: '7 Stikstof ($\\ce{N}$)', value: '$14{,}007\\text{ u}$' },
      { label: '8 Zuurstof ($\\ce{O}$)', value: '$15{,}999\\text{ u}$' },
      { label: '11 Natrium ($\\ce{Na}$)', value: '$22{,}990\\text{ u}$' },
      { label: '16 Zwavel ($\\ce{S}$)', value: '$32{,}06\\text{ u}$' },
      { label: '17 Chloor ($\\ce{Cl}$)', value: '$35{,}45\\text{ u}$' },
      { label: '26 IJzer ($\\ce{Fe}$)', value: '$55{,}845\\text{ u}$' },
      { label: '29 Koper ($\\ce{Cu}$)', value: '$63{,}546\\text{ u}$' },
    ],
  },
  {
    id: 'zuren-basen',
    tableNumber: 'Tabel 49 & 52A',
    title: 'Zuurconstanten ($K_z$, $pK_z$) & Indicatoren',
    category: 'Scheikunde',
    rows: [
      { label: 'Sterke zuren: $\\ce{HCl}$, $\\ce{HNO3}$, $\\ce{H2SO4}$ (1e stap)', value: '$K_z \\gg 1$ (volledig geïoniseerd)' },
      { label: 'Oxonium-ion $\\ce{H3O+}$ / $\\ce{H2O}$', value: '$pK_z = 0{,}00$' },
      { label: 'Ethanoëzuur $\\ce{CH3COOH}$ / $\\ce{CH3COO-}$', value: '$pK_z = 4{,}76$ ($K_z = 1{,}7 \\cdot 10^{-5}$)' },
      { label: 'Koolzuur $\\ce{H2CO3}$ / $\\ce{HCO3-}$', value: '$pK_z = 6{,}35$ ($K_z = 4{,}5 \\cdot 10^{-7}$)' },
      { label: 'Ammoniumion $\\ce{NH4+}$ / $\\ce{NH3}$', value: '$pK_z = 9{,}25$ ($K_z = 5{,}6 \\cdot 10^{-10}$)' },
      { label: 'Methyloranje / Broomthymolblauw / Fenolftaleïen', value: 'pH $3{,}1-4{,}4$ / $6{,}0-7{,}6$ / $8{,}2-10{,}0$' },
    ],
  },
  {
    id: 'redox',
    tableNumber: 'Tabel 48',
    title: 'Standaardelektrodepotentialen ($298\\text{ K}$)',
    category: 'Scheikunde',
    rows: [
      { label: '$\\ce{F2 + 2e- <=> 2F-}$', value: '$+2{,}87\\text{ V}$ (sterkste oxidator)' },
      { label: '$\\ce{MnO4- + 8H+ + 5e- <=> Mn^{2+} + 4H2O}$', value: '$+1{,}51\\text{ V}$' },
      { label: '$\\ce{O2 + 4H+ + 4e- <=> 2H2O}$', value: '$+1{,}23\\text{ V}$' },
      { label: '$\\ce{Cu^{2+} + 2e- <=> Cu}$', value: '$+0{,}34\\text{ V}$' },
      { label: '$\\ce{2H+ + 2e- <=> H2}$', value: '$0{,}00\\text{ V}$ (referentie)' },
      { label: '$\\ce{Fe^{2+} + 2e- <=> Fe}$', value: '$-0{,}44\\text{ V}$' },
      { label: '$\\ce{Zn^{2+} + 2e- <=> Zn}$', value: '$-0{,}76\\text{ V}$' },
      { label: '$\\ce{Li+ + e- <=> Li}$', value: '$-3{,}04\\text{ V}$ (sterkste reductor)' },
    ],
  },
  {
    id: 'isotopen',
    tableNumber: 'Tabel 25A',
    title: 'Veelvoorkomende Isotopen & Halveringstijden',
    category: 'Natuurkunde',
    rows: [
      { label: '$^{14}_{6}\\text{C}$ (koolstof-14, $\\beta^-$-verval)', value: '$t_{1/2} = 5730\\text{ jaar}$' },
      { label: '$^{131}_{53}\\text{I}$ (jood-131, $\\beta^-/\\gamma$)', value: '$t_{1/2} = 8{,}02\\text{ dagen}$' },
      { label: '$^{99m}_{43}\\text{Tc}$ (technetium-99m, $\\gamma$)', value: '$t_{1/2} = 6{,}01\\text{ uur}$' },
      { label: '$^{235}_{92}\\text{U}$ (uraan-235, $\\alpha$)', value: '$t_{1/2} = 7{,}04 \\cdot 10^8\\text{ jaar}$' },
      { label: '$^{238}_{92}\\text{U}$ (uraan-238, $\\alpha$)', value: '$t_{1/2} = 4{,}47 \\cdot 10^9\\text{ jaar}$' },
    ],
  },
  {
    id: 'biologie-genetica',
    tableNumber: 'Tabel 67H & 71G',
    title: 'Genetische Code & Aminozuren (Biologie)',
    category: 'Biologie',
    rows: [
      { label: 'Startcodon (Methionine, Met)', value: 'mRNA: `AUG` (DNA-matrijs: `TAC`)' },
      { label: 'Stopcodons', value: 'mRNA: `UAA`, `UAG`, `UGA`' },
      { label: 'Polariteit / Celademhaling ATP-opbrengst', value: 'Glycolyse (2 ATP) + Citroenzuurcyclus (2 ATP) + Oxidatieve fosforylering (~26-28 ATP)' },
      { label: 'Fotosynthese brutoreactie', value: '$\\ce{6 CO2 + 6 H2O -> C6H12O6 + 6 O2}$' },
      { label: 'Hardy-Weinberg evenwicht', value: '$p + q = 1, \\quad p^2 + 2pq + q^2 = 1$' },
    ],
  },
];

export function BinasSidebar({
  isOpen,
  onClose,
  subject,
}: BinasSidebarProps) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const filteredTables = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BINAS_TABLES.map((table) => {
      const rows = table.rows.filter(
        (r) =>
          !q ||
          table.title.toLowerCase().includes(q) ||
          table.tableNumber.toLowerCase().includes(q) ||
          table.category.toLowerCase().includes(q) ||
          r.label.toLowerCase().includes(q) ||
          r.value.toLowerCase().includes(q)
      );
      return { ...table, rows };
    })
      .filter((t) => t.rows.length > 0)
      .sort((a, b) => {
        if (!subject) return 0;
        const aMatch = a.category === subject ? -1 : 0;
        const bMatch = b.category === subject ? -1 : 0;
        return aMatch - bMatch;
      });
  }, [query, subject]);

  if (!isOpen) return null;

  return (
    <aside
      aria-label="Binas naslagwerk"
      data-testid="binas-sidebar"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-4 py-3">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-5 w-5 text-[var(--accent-primary)]" />
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Binas Naslagwerk (6e druk)
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Constanten, elementen, redox, isotopen &amp; genetische code
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Sluit Binas"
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
            placeholder="Zoek in Binas (bijv. Planck, pKz, C-14, AUG)..."
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {filteredTables.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
            Geen Binas-gegevens gevonden voor &ldquo;{query}&rdquo;.
          </p>
        ) : (
          filteredTables.map((table) => {
            const isCollapsed = collapsed[table.id] ?? false;
            return (
              <div
                key={table.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setCollapsed((prev) => ({
                      ...prev,
                      [table.id]: !isCollapsed,
                    }))
                  }
                  className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-[var(--bg-surface-muted)]"
                >
                  <div>
                    <span className="mr-2 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-primary)]">
                      {table.tableNumber}
                    </span>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {table.title}
                    </span>
                  </div>
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />
                  )}
                </button>
                {!isCollapsed && (
                  <div className="divide-y divide-[var(--border-color)] border-t border-[var(--border-color)] bg-[var(--bg-surface)]">
                    {table.rows.map((row) => (
                      <div key={row.label} className="px-3 py-2 text-xs sm:text-sm">
                        <div className="font-medium text-[var(--text-primary)]">
                          <MathMarkdown content={row.label} inline />
                        </div>
                        <div className="mt-0.5 text-[var(--text-secondary)]">
                          <MathMarkdown content={row.value} inline />
                        </div>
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

export default BinasSidebar;
