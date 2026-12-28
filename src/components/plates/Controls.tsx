import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { paramText, type Scene } from '../../core/plates/geometry';
import type { Param } from '../../core/plates/schema';
import { prefersReducedMotion } from '../../utils/motion';

interface Props {
  params: Param[];
  positions: Record<string, number>;
  scene: Scene;
  refresh: () => void;
  commit: () => void;
}

export function Controls({ params, positions, scene, refresh, commit }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const finish = useEffectEvent(commit);
  const redraw = useEffectEvent(() => {
    root.current!.parentElement!.querySelectorAll<SVGPathElement>('.plate-marks .plate-line').forEach(path =>
      path.setAttribute('d', scene.curve!(Number(path.dataset.i), positions)));
    refresh();
  });
  useLayoutEffect(() => {
    const controls = root.current!;
    const button = controls.closest('.plate')!.querySelector<HTMLButtonElement>('[data-tool="reset"]')!;
    const inputs = Array.from(controls.querySelectorAll('input'));
    let frame = 0;
    function values() {
      params.forEach(({ id, min, max, step }, i) => {
        const input = inputs[i];
        const n = positions[id];
        if (input.valueAsNumber !== n) input.value = String(n);
        input.style.setProperty('--at', (n - min) / (max - min) * 100 + '%');
        input.nextElementSibling!.textContent = paramText(n, step);
      });
      button.toggleAttribute('data-idle', params.every(p => positions[p.id] === p.value));
    }
    function draw() {
      redraw();
      values();
    }
    function stop() {
      if (!frame) return;
      cancelAnimationFrame(frame);
      frame = 0;
      // A glide can be between steps. Resume from the native sliders' snapped values.
      inputs.forEach(input => { positions[input.dataset.param!] = input.valueAsNumber; });
      draw();
    }
    function move(event: Event) {
      stop();
      const input = event.target as HTMLInputElement;
      positions[input.dataset.param!] = input.valueAsNumber;
      draw();
    }
    function restore() {
      cancelAnimationFrame(frame);
      const from = { ...positions };
      const start = performance.now(), duration = prefersReducedMotion() ? 0
        : parseFloat(getComputedStyle(button).getPropertyValue('--dur-3')) || 0;
      function step() {
        const t = duration ? Math.max(0, Math.min(1, (performance.now() - start) / duration)) : 1;
        for (const { id, value } of params) positions[id] = value + (from[id] - value) * (1 - t) ** 3;
        draw();
        if (t < 1) frame = requestAnimationFrame(step);
        else { frame = 0; finish(); }
      }
      step();
    }
    values();
    // React's onChange for ranges fires on every input. Only native change ends a drag.
    controls.addEventListener('pointerdown', stop);
    controls.addEventListener('input', move);
    controls.addEventListener('change', finish);
    button.addEventListener('click', restore);
    return () => {
      cancelAnimationFrame(frame);
      controls.removeEventListener('pointerdown', stop);
      controls.removeEventListener('input', move);
      controls.removeEventListener('change', finish);
      button.removeEventListener('click', restore);
    };
  }, [params, positions]);
  return <div ref={root} className="plate-controls">
    {params.map(p => <label key={p.id} className="plate-control">
      <span>{p.label}</span>
      <input type="range" data-param={p.id} aria-label={p.label} min={p.min} max={p.max} step={p.step} defaultValue={positions[p.id]} />
      <output />
    </label>)}
  </div>;
}
