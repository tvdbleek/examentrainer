import { beforeEach, describe, expect, it } from 'vitest';

import {
  applyDomHighlights,
  unwrapDomHighlights,
} from '@/lib/domHighlighter';
import {
  addQuestionHighlight,
  clearQuestionHighlights,
  getQuestionHighlights,
  getQuestionProgress,
  removeQuestionHighlight,
  saveQuestionNotes,
} from '@/lib/progressStorage';

describe('Digital Highlighter & Question Notes', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists and clears personal study notes in QuestionProgress', () => {
    saveQuestionNotes('vwo-na-2024-q1', 'Let op significante cijfers!');
    expect(getQuestionProgress('vwo-na-2024-q1')?.notes).toBe(
      'Let op significante cijfers!'
    );

    saveQuestionNotes('vwo-na-2024-q1', '   ');
    expect(getQuestionProgress('vwo-na-2024-q1')?.notes).toBeNull();
  });

  it('adds, deduplicates, removes, and clears question highlights', () => {
    const afterAdd = addQuestionHighlight(
      'vwo-nl-2024-q2',
      'belangrijk argument',
      'yellow'
    );
    expect(afterAdd).toHaveLength(1);
    expect(afterAdd[0].color).toBe('yellow');

    // Duplicate same text & color is ignored
    const afterDup = addQuestionHighlight(
      'vwo-nl-2024-q2',
      'Belangrijk argument',
      'yellow'
    );
    expect(afterDup).toHaveLength(1);

    const afterSecond = addQuestionHighlight(
      'vwo-nl-2024-q2',
      'conclusie in alinea 4',
      'green'
    );
    expect(afterSecond).toHaveLength(2);

    const afterRemove = removeQuestionHighlight(
      'vwo-nl-2024-q2',
      afterSecond[0].id
    );
    expect(afterRemove).toHaveLength(1);
    expect(getQuestionHighlights('vwo-nl-2024-q2')).toHaveLength(1);

    clearQuestionHighlights('vwo-nl-2024-q2');
    expect(getQuestionHighlights('vwo-nl-2024-q2')).toHaveLength(0);
  });

  it('applies and unwraps DOM highlights while skipping KaTeX formula nodes', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<p>Bereken de snelheid van de auto.</p><span class="katex">snelheid = v</span>';

    applyDomHighlights(root, [
      {
        id: 'hl-1',
        text: 'snelheid',
        color: 'yellow',
        created_at: '2026-12-13T20:00:00.000Z',
      },
    ]);

    const marks = root.querySelectorAll('mark[data-vwo-highlight-id="hl-1"]');
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe('snelheid');
    // KaTeX node must remain untouched
    expect(root.querySelector('.katex mark')).toBeNull();

    unwrapDomHighlights(root);
    expect(root.querySelectorAll('mark')).toHaveLength(0);
    expect(root.querySelector('p')?.textContent).toBe(
      'Bereken de snelheid van de auto.'
    );
  });

  it('highlights text spanning multiple HTML elements with inline marker color', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<p>Bereken de <strong>maximale snelheid</strong> van de auto.</p>';

    applyDomHighlights(root, [
      {
        id: 'hl-multi',
        text: 'de maximale snelheid van',
        color: 'yellow',
        created_at: '2026-12-13T20:00:00.000Z',
      },
    ]);

    const marks = Array.from(
      root.querySelectorAll<HTMLElement>('mark[data-vwo-highlight-id="hl-multi"]')
    );
    expect(marks.length).toBe(3);
    expect(marks.map((m) => m.textContent).join('')).toBe(
      'de maximale snelheid van'
    );
    expect(marks[0].style.backgroundColor).toBeTruthy();
  });
});
