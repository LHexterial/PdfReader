import { useEffect, useMemo, useState } from 'react';

type Renderer = typeof import('katex')['default']['renderToString'];
let renderer: Promise<Renderer> | undefined;

function loadRenderer() {
  renderer ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')])
    .then(([{ default: katex }]) => katex.renderToString)
    .catch((error: unknown) => {
      renderer = undefined;
      throw error;
    });
  return renderer;
}

export function MathFormula({ latex, displayMode = false }: { latex: string; displayMode?: boolean }) {
  const [render, setRender] = useState<Renderer>();
  useEffect(() => {
    let mounted = true;
    void loadRenderer().then((loaded) => { if (mounted) setRender(() => loaded); }, () => {});
    return () => { mounted = false; };
  }, []);

  const markup = useMemo(() => {
    if (!render) return;
    try {
      const html = render(latex, { displayMode, throwOnError: false, strict: 'ignore', trust: false });
      if (!html.startsWith('<span class="katex-error"')) return html;
    } catch { /* Leave the source visible. */ }
  }, [latex, displayMode, render]);
  const Container = displayMode ? 'div' : 'span';
  const className = displayMode ? 'math-block scroll-area' : 'math-inline';
  // Only KaTeX's generated markup reaches this sink, with trusted commands disabled above.
  return markup ? <Container className={className} dangerouslySetInnerHTML={{ __html: markup }} />
    : <Container className={className}><code>{latex}</code></Container>;
}
