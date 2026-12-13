import { HighlightColor, TextHighlight } from '@/lib/progressStorage';

export const HIGHLIGHT_COLOR_STYLES: Record<
  HighlightColor,
  {
    label: string;
    bgClass: string;
    swatchClass: string;
    hexBg: string;
    hexBgDark: string;
    hexText: string;
    hexBorder: string;
  }
> = {
  yellow: {
    label: 'Geel',
    bgClass: 'bg-yellow-200 text-slate-950',
    swatchClass: 'bg-yellow-300 border-yellow-500',
    hexBg: '#fef08a',
    hexBgDark: '#facc15',
    hexText: '#0f172a',
    hexBorder: '#eab308',
  },
  green: {
    label: 'Groen',
    bgClass: 'bg-emerald-200 text-slate-950',
    swatchClass: 'bg-emerald-300 border-emerald-500',
    hexBg: '#bbf7d0',
    hexBgDark: '#4ade80',
    hexText: '#0f172a',
    hexBorder: '#22c55e',
  },
  blue: {
    label: 'Blauw',
    bgClass: 'bg-sky-200 text-slate-950',
    swatchClass: 'bg-sky-300 border-sky-500',
    hexBg: '#bae6fd',
    hexBgDark: '#38bdf8',
    hexText: '#0f172a',
    hexBorder: '#0ea5e9',
  },
  pink: {
    label: 'Roze',
    bgClass: 'bg-pink-200 text-slate-950',
    swatchClass: 'bg-pink-300 border-pink-500',
    hexBg: '#fbcfe8',
    hexBgDark: '#f472b6',
    hexText: '#0f172a',
    hexBorder: '#ec4899',
  },
};

const MARK_ATTR = 'data-vwo-highlight-id';

/**
 * Removes previously injected highlight <mark> wrappers inside a container
 * and merges adjacent text nodes cleanly.
 */
export function unwrapDomHighlights(container: HTMLElement): void {
  const marks = container.querySelectorAll<HTMLElement>(`mark[${MARK_ATTR}]`);
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  });
}

function isInsideSkippedElement(node: Node): boolean {
  let el: HTMLElement | null =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as HTMLElement)
      : node.parentElement;
  while (el) {
    if (
      el.classList.contains('katex') ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'INPUT' ||
      el.tagName === 'BUTTON' ||
      el.tagName === 'SELECT' ||
      el.tagName === 'SCRIPT' ||
      el.tagName === 'STYLE' ||
      el.hasAttribute(MARK_ATTR) ||
      el.hasAttribute('data-no-highlight')
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

interface TextSegment {
  node: Text;
  start: number;
  end: number;
}

function collectTextSegments(container: HTMLElement): {
  fullText: string;
  segments: TextSegment[];
} {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const segments: TextSegment[] = [];
  let fullText = '';
  let current = walker.nextNode();

  while (current) {
    if (
      current.nodeType === Node.TEXT_NODE &&
      current.nodeValue &&
      current.nodeValue.length > 0 &&
      !isInsideSkippedElement(current)
    ) {
      const start = fullText.length;
      const text = current.nodeValue;
      fullText += text;
      segments.push({ node: current as Text, start, end: fullText.length });
    }
    current = walker.nextNode();
  }

  return { fullText, segments };
}

/**
 * Finds the start/end character offsets in `fullText` matching `needle`
 * (case-insensitive, tolerant of whitespace/newline differences across HTML elements).
 */
function findFlexibleMatch(
  fullText: string,
  needle: string
): { start: number; end: number } | null {
  const lowerFull = fullText.toLowerCase();
  const lowerNeedle = needle.trim().toLowerCase();
  if (lowerNeedle.length < 2) return null;

  const directIdx = lowerFull.indexOf(lowerNeedle);
  if (directIdx !== -1) {
    return { start: directIdx, end: directIdx + lowerNeedle.length };
  }

  // Fallback: match ignoring repeated whitespace / line breaks between words
  const tokens = lowerNeedle.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return null;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(escaped.join('\\s*'), 'i');
  const m = regex.exec(fullText);
  if (!m || m.index === undefined) return null;
  return { start: m.index, end: m.index + m[0].length };
}

function styleMarkElement(mark: HTMLElement, color: HighlightColor): void {
  const palette = HIGHLIGHT_COLOR_STYLES[color];
  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.dataset.theme === 'dark';

  mark.style.backgroundColor = isDark ? palette.hexBgDark : palette.hexBg;
  mark.style.color = palette.hexText;
  mark.style.borderRadius = '3px';
  mark.style.padding = '0.05em 0.15em';
  mark.style.boxDecorationBreak = 'clone';
  mark.style.cursor = 'pointer';
  mark.style.transition = 'opacity 120ms ease';
}

/**
 * Safely applies saved TextHighlight entries onto text nodes within `container`
 * (including selections spanning multiple inline/block elements like bold/italic),
 * skipping KaTeX math formulas and form controls.
 */
export function applyDomHighlights(
  container: HTMLElement,
  highlights: readonly TextHighlight[],
  onClickHighlight?: (highlightId: string) => void
): void {
  unwrapDomHighlights(container);
  if (highlights.length === 0) return;

  // Apply longer snippets first to avoid partial overlap conflicts
  const ordered = [...highlights].sort((a, b) => b.text.length - a.text.length);

  for (const hl of ordered) {
    const { fullText, segments } = collectTextSegments(container);
    const match = findFlexibleMatch(fullText, hl.text);
    if (!match) continue;

    // Collect affected segments and mutate in reverse order so earlier nodes stay intact
    const affected = segments.filter(
      (seg) => seg.end > match.start && seg.start < match.end
    );

    for (let i = affected.length - 1; i >= 0; i--) {
      const seg = affected[i];
      const localStart = Math.max(0, match.start - seg.start);
      const localEnd = Math.min(seg.node.nodeValue?.length ?? 0, match.end - seg.start);
      if (localEnd <= localStart) continue;

      const value = seg.node.nodeValue ?? '';
      const before = value.slice(0, localStart);
      const slice = value.slice(localStart, localEnd);
      const after = value.slice(localEnd);

      const frag = document.createDocumentFragment();
      if (before) frag.appendChild(document.createTextNode(before));

      const mark = document.createElement('mark');
      mark.setAttribute(MARK_ATTR, hl.id);
      mark.setAttribute('data-vwo-highlight-color', hl.color);
      mark.title = 'Klik om markering te verwijderen';
      styleMarkElement(mark, hl.color);
      mark.textContent = slice;

      if (onClickHighlight) {
        mark.addEventListener('click', (e) => {
          e.stopPropagation();
          onClickHighlight(hl.id);
        });
      }
      frag.appendChild(mark);

      if (after) frag.appendChild(document.createTextNode(after));
      seg.node.parentNode?.replaceChild(frag, seg.node);
    }
  }
}
