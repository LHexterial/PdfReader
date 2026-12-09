import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function Icon(props: IconProps) {
  return <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props} />;
}

export function Buffers(props: IconProps) {
  return <Icon {...props}>
    <path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3H17l3 3v9.5a1.5 1.5 0 0 1-1.5 1.5H17" />
    <path d="M5 9V7.5A1.5 1.5 0 0 1 6.5 6" />
    <path d="M14 9H4.5A1.5 1.5 0 0 0 3 10.5v9A1.5 1.5 0 0 0 4.5 21h9a1.5 1.5 0 0 0 1.5-1.5V10z" />
    <path d="M13.5 9v1.5H15" />
  </Icon>;
}

function FoldedPage({ active, ...props }: IconProps & { active?: boolean }) {
  return <Icon {...props}>
    <path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z" />
    {active
      ? <path d="M14 3v5h5z" style={{ fill: 'var(--icon-accent, var(--accent))', stroke: 'var(--icon-accent, var(--accent))' }} />
      : <path d="M14 3v5h5" />}
    <path d="M8.5 12.5h7M8.5 16h5" />
  </Icon>;
}

export function MiniPage(props: IconProps) {
  return <FoldedPage {...props} />;
}

export function MiniPageActive(props: IconProps) {
  return <FoldedPage {...props} active />;
}

export function ToolbarCustomize(props: IconProps) {
  return <Icon {...props}>
    <rect x="2.5" y="8" width="14" height="8" rx="4" />
    <path d="M6.5 12h.01M9.5 12h.01M12.5 12h.01" />
    <path d="M19.5 6v5M17 8.5h5" />
    <path d="M19.5 15v3" />
  </Icon>;
}

export function DragGrip(props: IconProps) {
  return <Icon {...props}>
    <circle cx="9" cy="6" r=".9" fill="currentColor" /><circle cx="15" cy="6" r=".9" fill="currentColor" />
    <circle cx="9" cy="12" r=".9" fill="currentColor" /><circle cx="15" cy="12" r=".9" fill="currentColor" />
    <circle cx="9" cy="18" r=".9" fill="currentColor" /><circle cx="15" cy="18" r=".9" fill="currentColor" />
  </Icon>;
}

export function ToolbarAdd(props: IconProps) {
  return <Icon {...props}>
    <rect x="4" y="4" width="16" height="16" rx="4" strokeDasharray="2.5 2.5" />
    <path d="M12 9v6M9 12h6" />
  </Icon>;
}

export function ResizeHandle(props: IconProps) {
  return <Icon {...props}><path d="M10 7v10M14 7v10" /></Icon>;
}
