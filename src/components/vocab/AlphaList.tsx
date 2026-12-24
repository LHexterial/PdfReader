import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useI18n } from '../../i18n';
import type { VocabEntry } from '../../types';

const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const groups = ['ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQR', 'STU', 'VWXYZ'];

export function AlphaList({ entries, children }: { entries: VocabEntry[]; children(entry: VocabEntry): ReactNode }) {
  const { t } = useI18n();
  const index = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ wide: false, height: 0, overflow: false, coarse: false });
  const [current, setCurrent] = useState('');
  const byLetter = new Map<string, VocabEntry[]>();
  for (const entry of entries) {
    const initial = entry.word.normalize('NFD')[0]?.toUpperCase();
    const key = letters.includes(initial) ? initial : '#';
    if (!byLetter.has(key)) byLetter.set(key, []);
    byLetter.get(key)!.push(entry);
  }
  const present = [...letters, '#'].filter(letter => byLetter.has(letter)).join('');
  const visible = entries.length >= 30 && size.wide && size.overflow;
  const cuts = size.coarse || size.height < 26 * 32 ? groups : letters;

  useLayoutEffect(() => {
    const root = viewport.current!;
    const panel = root.closest<HTMLElement>('.study-panel')!;
    const media = window.matchMedia?.('(pointer: coarse)');
    function measure() {
      setSize({ wide: panel.offsetWidth >= 280, height: root.clientHeight,
        overflow: root.scrollHeight > root.clientHeight, coarse: !!media?.matches });
    }
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    observer.observe(root);
    observer.observe(content.current!);
    media?.addEventListener?.('change', measure);
    return () => {
      observer.disconnect();
      media?.removeEventListener?.('change', measure);
    };
  }, []);

  useLayoutEffect(() => {
    if (!visible || !size.height || typeof IntersectionObserver === 'undefined') return;
    const root = viewport.current!;
    // Each heading sticks only inside its own section. Observe the top pixel of the scrollport.
    const observer = new IntersectionObserver(changes => {
      for (const change of changes) {
        if (change.isIntersecting) setCurrent(change.target.textContent ?? '');
      }
    }, { root, rootMargin: '0px 0px -' + (size.height - 1) + 'px 0px' });
    root.querySelectorAll('.vocab-letter').forEach(heading => observer.observe(heading));
    return () => observer.disconnect();
  }, [visible, size.height, present]);

  function firstPresent(group: string) {
    return [...group].find(letter => byLetter.has(letter));
  }

  function jump(letter: string) {
    content.current?.querySelector<HTMLElement>(`[data-letter="${letter}"]`)?.scrollIntoView({ block: 'start' });
  }
  const letter = current && present.includes(current) ? current : present[0];
  const active = cuts.findIndex(group => group.includes(letter));
  useLayoutEffect(() => {
    const nav = index.current;
    if (!nav || nav.scrollHeight <= nav.clientHeight) return;
    const cut = nav.querySelector<HTMLElement>('[aria-current]');
    if (!cut) return;
    if (cut.offsetTop < nav.scrollTop) nav.scrollTop = cut.offsetTop;
    else if (cut.offsetTop + cut.offsetHeight > nav.scrollTop + nav.clientHeight) {
      nav.scrollTop = cut.offsetTop + cut.offsetHeight - nav.clientHeight;
    }
  }, [active, visible, size.height, size.coarse]);
  return <div className="vocab-alpha" onKeyDown={event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing ||
      !/^[a-z]$/i.test(event.key) || (event.target as HTMLElement).closest('input,textarea,select,[contenteditable],.popover-panel')) return;
    event.preventDefault();
    const key = event.key.toUpperCase();
    const target = byLetter.has(key) ? key : firstPresent(groups.find(group => group.includes(key)) ?? '');
    if (target) jump(target);
  }}>
    <div ref={viewport} className="vocab-viewport sidebar-content scroll-area" tabIndex={0}>
      <div ref={content}>
        {[...present].map(letter => <section key={letter} data-letter={letter}>
          <h2 className="vocab-letter" data-row={`letter:${letter}`}>{letter}</h2>
          <ul className="study-cards">{byLetter.get(letter)!.map(children)}</ul>
        </section>)}
      </div>
    </div>
    {visible && <nav ref={index} className="thumb-index scroll-area" aria-label={t('vocab.thumbIndex')}>
      <div className="thumb-track">
        {active >= 0 && <span aria-hidden="true" className="thumb-index-current" style={{ '--cut-y': active } as CSSProperties} />}
        {cuts.map((group, index) => {
          const first = firstPresent(group);
          return <button className="thumb-cut" key={group} type="button" disabled={!first}
            aria-label={group.length === 1 ? group : t('vocab.thumbGroup', { from: group[0], to: group.at(-1)! })}
            aria-current={index === active ? 'true' : undefined}
            onClick={() => first && jump(first)}>{group[0]}</button>;
        })}
      </div>
    </nav>}
  </div>;
}
