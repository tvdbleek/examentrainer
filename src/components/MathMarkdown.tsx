'use client';

import katex from 'katex';
import 'katex/dist/katex.min.css';
import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';

import { cn } from '@/lib/utils';

// Ensure global katex is available before mhchem registers macros across SSR/JSDOM/client
if (typeof globalThis !== 'undefined') {
  (globalThis as Record<string, unknown>).katex = katex;
}

import 'katex/contrib/mhchem';

export interface MathMarkdownProps {
  content: string;
  className?: string;
  inline?: boolean;
}

/**
 * Normalizes LaTeX delimiters (\(..\), \[..\]) and bare \ce{...} / \pu{...}
 * outside existing $...$ blocks so remark-math + rehype-katex renders them cleanly.
 */
export function normalizeMathContent(raw: string): string {
  if (!raw) return '';

  // Convert \[...\] -> $$...$$ and \(...\) -> $...$
  let text = raw
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `$$${inner}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => `$${inner}$`);

  // Scan segments split by $...$ / $$...$$ so we only wrap bare \ce{...} or \pu{...} outside math mode
  let out = '';
  let i = 0;
  let inMath: false | '$' | '$$' = false;

  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length && text[i + 1] === '$') {
      out += '\\$';
      i += 2;
      continue;
    }

    if (text[i] === '$') {
      if (text[i + 1] === '$') {
        if (inMath === '$$') {
          inMath = false;
        } else if (!inMath) {
          inMath = '$$';
        }
        out += '$$';
        i += 2;
        continue;
      }
      if (inMath === '$') {
        inMath = false;
      } else if (!inMath) {
        inMath = '$';
      }
      out += '$';
      i += 1;
      continue;
    }

    if (!inMath && (text.startsWith('\\ce{', i) || text.startsWith('\\pu{', i))) {
      const cmdStart = i;
      let j = i + 4;
      let depth = 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{' && text[j - 1] !== '\\') depth += 1;
        else if (text[j] === '}' && text[j - 1] !== '\\') depth -= 1;
        j += 1;
      }
      if (depth === 0) {
        out += `$${text.slice(cmdStart, j)}$`;
        i = j;
        continue;
      }
    }

    out += text[i];
    i += 1;
  }

  return out;
}

const MathMarkdownInner = function MathMarkdown({
  content,
  className,
  inline = false,
}: MathMarkdownProps) {
  const normalized = useMemo(() => normalizeMathContent(content), [content]);

  return (
    <div
      className={cn(
        'math-markdown max-w-none break-words leading-relaxed',
        inline ? 'inline-block [&>p]:inline [&>p]:m-0' : 'space-y-2',
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[
          [
            rehypeKatex,
            {
              strict: false,
              throwOnError: false,
            },
          ],
        ]}
        components={{
          p: ({ children }) =>
            inline ? <span>{children}</span> : <p className="mb-2 last:mb-0">{children}</p>,
          ul: ({ children }) => (
            <ul className="list-disc pl-5 space-y-1 my-2">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-1 my-2">{children}</ol>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-[var(--text-primary)]">{children}</strong>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-2">
              <table className="min-w-full border-collapse border border-[var(--border-color)] text-sm">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-left font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border border-[var(--border-color)] px-3 py-1.5">
              {children}
            </td>
          ),
          code: ({ children, className: codeClassName }) => (
            <code
              className={cn(
                'rounded bg-[var(--bg-surface-muted)] px-1 py-0.5 font-mono text-xs',
                codeClassName
              )}
            >
              {children}
            </code>
          ),
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
};

export const MathMarkdown = React.memo(MathMarkdownInner);
MathMarkdown.displayName = 'MathMarkdown';

export default MathMarkdown;
