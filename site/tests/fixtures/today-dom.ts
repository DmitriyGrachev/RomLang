import { setMaxListeners } from 'node:events';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

// Host nodes for mounting Today with React DOM in the Node test suite.
class HostNode extends EventTarget {
  readonly children: HostNode[] = [];
  readonly style = {};
  readonly ownerDocument: HostDocument;
  readonly tagName: string;
  readonly nodeType: number;
  readonly namespaceURI: string;
  parentNode: HostNode | null = null;
  private text = '';

  constructor(ownerDocument: HostDocument, tagName: string, nodeType = 1, namespaceURI = 'http://www.w3.org/1999/xhtml') {
    super();
    this.ownerDocument = ownerDocument;
    this.tagName = tagName;
    this.nodeType = nodeType;
    this.namespaceURI = namespaceURI;
    setMaxListeners(0, this);
  }

  get textContent(): string {
    return this.text + this.children.map(child => child.textContent).join('');
  }
  set textContent(text: string) {
    this.text = text;
    for (const child of this.children.splice(0)) child.parentNode = null;
  }

  appendChild(child: HostNode) { this.insertBefore(child, null); }
  insertBefore(child: HostNode, before: HostNode | null) {
    child.parentNode?.removeChild(child);
    this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, child);
    child.parentNode = this;
  }
  removeChild(child: HostNode) {
    this.children.splice(this.children.indexOf(child), 1);
    child.parentNode = null;
  }
  setAttribute() {}
  setAttributeNS() {}
  removeAttribute() {}

  findButton(label: string): HostNode | undefined {
    if (this.tagName === 'BUTTON' && this.textContent.includes(label)) return this;
    for (const child of this.children) {
      const button = child.findButton(label);
      if (button) return button;
    }
  }

  click() {
    const event = new Event('click', { bubbles: true });
    Object.defineProperty(event, 'target', { value: this });
    this.dispatchEvent(event);
    for (let node = this.parentNode; node; node = node.parentNode) node.dispatchEvent(event);
  }
}

class HostDocument extends EventTarget {
  readonly activeElement = null;
  createElement(tag: string) { return new HostNode(this, tag.toUpperCase()); }
  createElementNS(namespace: string, tag: string) { return new HostNode(this, tag, 1, namespace); }
  createTextNode(text: string) {
    const node = new HostNode(this, '#text', 3);
    node.textContent = text;
    return node;
  }
}

export function todayRoot() {
  const document = new HostDocument();
  const window = Object.assign(new EventTarget(), { document, setInterval, clearInterval, HTMLIFrameElement: class {} });
  const environment = { window, document, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, environment);
  const container = document.createElement('div');
  const root = createRoot(container as unknown as Element);
  return {
    container, root,
    async close() {
      try {
        await act(() => root.unmount());
      } finally {
        for (const key of Object.keys(environment)) {
          if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
          else Reflect.deleteProperty(globalThis, key);
        }
      }
    },
  };
}
