import type { ReactNode } from 'react';
import { SOURCES, type SourceId } from '@/content/sources';

/** An inline link to a cited source. */
export function Src({ id, children }: { id: SourceId; children: ReactNode }) {
  return <a href={SOURCES[id].url}>{children}</a>;
}

/** A numbered-free reference list: who, title, where, when, link. */
export function References({ ids }: { ids: SourceId[] }) {
  return (
    <ul>
      {ids.map((id) => {
        const s: (typeof SOURCES)[SourceId] & { venue?: string; date?: string } = SOURCES[id];
        return (
          <li key={id}>
            {s.by}
            {/[.]$/.test(s.by) ? ' ' : '. '}
            <a href={s.url}>{s.title}</a>
            {/[?!.]$/.test(s.title) ? '' : '.'}
            {s.venue ? ` ${s.venue}` : ''}
            {s.date ? `${s.venue ? ',' : ''} ${s.date}` : ''}
            {s.venue || s.date ? '.' : ''}
          </li>
        );
      })}
    </ul>
  );
}
