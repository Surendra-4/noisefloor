import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';

/**
 * A tiny inline markup for text that must exist both as HTML and as plain text (FAQ answers, whose
 * JSON-LD has to match the visible words): [label](href), `code` and **bold**. Nothing else.
 */
const TOKEN = /\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*/g;

export function Rich({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = m.index;
    if (m[1] !== undefined) {
      const href = m[2];
      out.push(
        href.startsWith('/') || href.startsWith('#') ? (
          <Link key={key} href={href}>
            {m[1]}
          </Link>
        ) : (
          <a key={key} href={href}>
            {m[1]}
          </a>
        ),
      );
    } else if (m[3] !== undefined) {
      out.push(<code key={key}>{m[3]}</code>);
    } else {
      out.push(<strong key={key}>{m[4]}</strong>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <Fragment>{out}</Fragment>;
}

/** The same text with the markup removed: what a reader sees, as plain words. */
export function plainText(text: string): string {
  return text.replace(TOKEN, (_, label?: string, _href?: string, code?: string, bold?: string) => label ?? code ?? bold ?? '');
}
