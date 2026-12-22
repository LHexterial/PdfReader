import { splitNameTail } from '../../utils/middleEllipsis';

/**
 * A file name that truncates in the middle at any width (Phase 17 §2.1): the head shrinks with a CSS ellipsis and the
 * tail, which usually tells versions apart (`…-v2.pdf` vs `…-v3.pdf`), always stays visible.
 */
export function MiddleEllipsisText({ name, className }: { name: string; className?: string }) {
  const [head, tail] = splitNameTail(name);
  return <span data-tip={name} className={className ? `middle-ellipsis ${className}` : 'middle-ellipsis'}>
    <span className="middle-ellipsis-head">{head}</span>
    {tail && <span className="middle-ellipsis-tail">{tail}</span>}
  </span>;
}
