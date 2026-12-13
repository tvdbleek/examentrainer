import { HighlightColor, TextHighlight } from '@/lib/progressStorage';

export const HIGHLIGHT_COLOR_STYLES: Record<
  HighlightColor,
  { label: string; bgClass: string; swatchClass: string }
> = {
  yellow: {
    label: 'Geel',
    bgClass: 'bg-yellow-200/90 text-slate-950 dark:bg-yellow-400/80 dark:text-slate-950',
    swatchClass: 'bg-yellow-300 border-yellow-500',
  },
  green: {
    label: 'Groen',
    bgClass: 'bg-emerald-200/90 text-slate-950 dark:bg-emerald-400/80 dark:text-slate-950',
    swatchClass: 'bg-emerald-300 border-emerald-500',
  },
  blue: {
    label: 'Blauw',
    bgClass: 'bg-sky-200/90 text-slate-950 dark:bg-sky-400/80 dark:text-slate-950',
    swatchClass: 'bg-sky-300 border-sky-500',
  },
  pink: {
    label: 'Roze',
    bgClass: 'bg-pink-200/90 text-slate-950 dark:bg-pink-400/80 dark:text-slate-950',
    swatchClass: 'bg-pink-300 border-pink-500',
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
      el.tagName === 'SCRIPT' ||
      el.tagName === 'STYLE' ||
      el.hasAttribute(MARK_ATTR)
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Safely applies saved TextHighlight entries onto text nodes within `container`,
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
    const needle = hl.text.trim();
    if (needle.length < 2) continue;
    const needleLower = needle.toLowerCase();

    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const matchingNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      if (
        current.nodeType === Node.TEXT_NODE &&
        current.nodeValue &&
        !isInsideSkippedElement(current) &&
        current.nodeValue.toLowerCase().includes(needleLower)
      ) {
        matchingNodes.push(current as Text);
      }
      current = walker.nextNode();
    }

    for (const textNode of matchingNodes) {
      const value = textNode.nodeValue ?? '';
      const idx = value.toLowerCase().indexOf(needleLower);
      if (idx === -1) continue;

      const before = value.slice(0, idx);
      const match = value.slice(idx, idx + needle.length);
      const after = value.slice(idx + needle.length);

      const frag = document.createDocumentFragment();
      if (before) frag.appendChild(document.createTextNode(before));

      const mark = document.createElement('mark');
      mark.setAttribute(MARK_ATTR, hl.id);
      mark.title = 'Klik om markering te verwijderen';
      mark.className = `rounded-xs px-0.5 cursor-pointer transition hover:opacity-80 ${HIGHLIGHT_COLOR_STYLES[hl.color].bgClass}`;
      mark.textContent = match;
      if (onClickHighlight) {
        mark.addEventListener('click', (e) => {
          e.stopPropagation();
          onClickHighlight(hl.id);
        });
      }
      frag.appendChild(mark);

      if (after) frag.appendChild(document.createTextNode(after));
      textNode.parentNode?.replaceChild(frag, textNode);
    }
  }
}
