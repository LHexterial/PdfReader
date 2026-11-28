import { parse } from 'parse5';

const marker = 'data-lexipdf-android-bridge';

/** @param {string} html */
export function injectAndroidBridge(html) {
  const document = parse(html, { sourceCodeLocationInfo: true });
  const root = document.childNodes.find((node) => node.nodeName === 'html');
  const head = root?.childNodes.find((node) => node.nodeName === 'head');
  const headEnd = head?.sourceCodeLocation?.endTag?.startOffset;
  if (headEnd === undefined) {
    throw new Error('Web index.html must contain an explicit <head> and </head>.');
  }

  const elements = collectElements(root);
  const moduleScript = elements.find((element) =>
    element.tagName === 'script' && attribute(element, 'type')?.trim().toLowerCase() === 'module'
  );
  const moduleStart = moduleScript?.sourceCodeLocation?.startTag?.startOffset;
  if (moduleStart === undefined) {
    throw new Error('Web index.html must contain a <script type="module"> entry point.');
  }

  const edits = [];
  if (!head.childNodes.some((element) => element.tagName === 'link' && attribute(element, marker) === 'style')) {
    edits.push([headEnd, `<link rel="stylesheet" href="./android-shell.css" ${marker}="style" />\n  `]);
  }
  if (!elements.some((element) => element.tagName === 'script' && attribute(element, marker) === 'script')) {
    edits.push([moduleStart, `<script src="./android-bridge.js" ${marker}="script"></script>\n    `]);
  }

  // Edit from the end to preserve original offsets and leave the rest of the HTML intact.
  for (const [offset, insertion] of edits.sort(([left], [right]) => right - left)) {
    html = html.slice(0, offset) + insertion + html.slice(offset);
  }
  return html;
}

/** @param {import('parse5').DefaultTreeAdapterTypes.Element} element @param {string} name */
function attribute(element, name) {
  return element.attrs.find((entry) => entry.name === name)?.value;
}

/**
 * @param {import('parse5').DefaultTreeAdapterTypes.ParentNode} parent
 * @returns {import('parse5').DefaultTreeAdapterTypes.Element[]}
 */
function collectElements(parent) {
  return parent.childNodes.flatMap((node) => 'tagName' in node ? [node, ...collectElements(node)] : []);
}
