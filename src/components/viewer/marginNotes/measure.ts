import { useLayoutEffect, useRef, useState } from 'react';

export function useMeasurements(width: number, items: readonly unknown[], editing?: string) {
  const measure = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<number[]>([]);
  useLayoutEffect(() => {
    const node = measure.current;
    if (!node) return;
    const editor = node.parentElement?.querySelector('textarea');
    const children = Array.from(node.children) as HTMLElement[];
    const read = () => {
      const heights = children.map(child => child.dataset.id === editing && editor
        ? editor.offsetHeight : child.offsetHeight);
      setSizes(old => heights.length === old.length && heights.every((v, i) => v === old[i]) ? old : heights);
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    children.forEach(child => observer.observe(child));
    if (editor) observer.observe(editor);
    return () => observer.disconnect();
  }, [width, editing, items]);
  return { measure, sizes };
}
