import { render } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';

import { MathMarkdown } from '@/components/MathMarkdown';

describe('MathMarkdown KaTeX & mhchem rendering', () => {
  it('renders inline physics units and isotope notation into .katex DOM nodes', () => {
    const { container } = render(
      <MathMarkdown
        content={'De snelheid is $v = 12\\text{ m s}^{-1}$ en de isotoop is $^{14}_{6}\\text{C}$.'}
      />
    );

    const katexNodes = container.querySelectorAll('.katex');
    expect(katexNodes.length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('.katex-error')).toBeNull();
    expect(container.textContent).toContain('m s');
  });

  it('renders integrals, fractions, and vectors without throwing', () => {
    const { container } = render(
      <MathMarkdown
        content={
          'Bereken $$\\int_{0}^{2} \\frac{x^2}{3}\\,\\mathrm{d}x$$ met vector $\\vec{v} = \\begin{pmatrix} 3 \\\\ 4 \\end{pmatrix}$.'
        }
      />
    );

    const katexNodes = container.querySelectorAll('.katex');
    expect(katexNodes.length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('.katex-error')).toBeNull();
  });

  it('renders mhchem chemical formulas and reactions via \\ce{...}', () => {
    const { container } = render(
      <MathMarkdown
        content={
          'Zwavelzuur ($\\ce{H2SO4}$) reageert: $$\\ce{H2SO4 + 2 NaOH -> Na2SO4 + 2 H2O}$$ en los \\ce{CO2} op.'
        }
      />
    );

    const katexNodes = container.querySelectorAll('.katex');
    expect(katexNodes.length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('.katex-error')).toBeNull();
    expect(container.textContent).toContain('NaOH');
  });
});
