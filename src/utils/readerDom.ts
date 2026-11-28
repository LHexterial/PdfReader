export function getActiveReader(root: ParentNode = document) {
  return root.querySelector<HTMLElement>('.reader-scroll[data-active-window="true"]')
    ?? root.querySelector<HTMLElement>('.reader-scroll');
}

export function getSelectionReader() {
  const node = window.getSelection()?.anchorNode;
  const element = node instanceof Element ? node : node?.parentElement;
  return element?.closest<HTMLElement>('.reader-scroll');
}
