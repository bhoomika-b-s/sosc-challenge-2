// ============================================================================
// Minimal fake DOM for testing public/app.js with Node's built-in test runner.
//
// It implements only the small set of DOM features the page uses:
// createElement, createElementNS, createTextNode, querySelector('#id'), append,
// replaceChildren, textContent, attributes, hidden/disabled, and events.
// That keeps the project free of extra dependencies while still testing the
// real browser code.
// ============================================================================

export class FakeText {
  constructor(data) {
    this.nodeType = 3;
    this.data = String(data);
    this.parentNode = null;
  }

  get textContent() {
    return this.data;
  }

  set textContent(value) {
    this.data = String(value);
  }
}

export class FakeElement {
  constructor(tagName, namespace = null) {
    this.nodeType = 1;
    this.tagName = tagName;
    this.namespaceURI = namespace;
    this.childNodes = [];
    this.parentNode = null;
    this.attributes = new Map();
    this.listeners = new Map();
    this.style = {};
    this.className = '';
    this.id = '';
    this.href = '';
    this.target = '';
    this.rel = '';
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.focused = false;
  }

  get firstChild() {
    return this.childNodes[0] || null;
  }

  get textContent() {
    return this.childNodes.map((child) => child.textContent).join('');
  }

  set textContent(value) {
    const text = String(value);
    this.childNodes = [];
    if (text !== '') {
      this.appendChild(new FakeText(text));
    }
  }

  append(...nodes) {
    for (const node of nodes) {
      this.appendChild(typeof node === 'string' ? new FakeText(node) : node);
    }
  }

  appendChild(node) {
    if (!(node instanceof FakeElement) && !(node instanceof FakeText)) {
      throw new TypeError('appendChild expects a FakeElement or FakeText');
    }

    if (node.parentNode) {
      const oldIndex = node.parentNode.childNodes.indexOf(node);
      if (oldIndex !== -1) node.parentNode.childNodes.splice(oldIndex, 1);
    }

    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }

  replaceChildren(...nodes) {
    for (const child of this.childNodes) {
      child.parentNode = null;
    }
    this.childNodes = [];
    this.append(...nodes);
  }

  setAttribute(name, value) {
    const text = String(value);
    this.attributes.set(name, text);
    if (name === 'id') this.id = text;
    if (name === 'class') this.className = text;
    if (name === 'href') this.href = text;
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }

  dispatchEvent(event) {
    const listeners = this.listeners.get(event.type) || [];
    const results = listeners.map((listener) => listener.call(this, event));
    return results.length === 1 ? results[0] : results;
  }

  focus() {
    this.focused = true;
  }

  // The real frontend must never parse untrusted text as HTML.
  get innerHTML() {
    throw new Error('innerHTML must not be used by the frontend');
  }

  set innerHTML(value) {
    throw new Error('innerHTML must not be used by the frontend');
  }

  get outerHTML() {
    throw new Error('outerHTML must not be used by the frontend');
  }

  insertAdjacentHTML() {
    throw new Error('insertAdjacentHTML must not be used by the frontend');
  }
}

export class FakeDocument {
  constructor() {
    this.elementsById = new Map();
  }

  addElement(tagName, { id, hidden = false, className = '', text } = {}) {
    const element = new FakeElement(tagName);
    if (id) {
      element.id = id;
      element.setAttribute('id', id);
      this.elementsById.set(id, element);
    }
    element.hidden = hidden;
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  createElement(tagName) {
    return new FakeElement(tagName);
  }

  createElementNS(namespace, tagName) {
    return new FakeElement(tagName, namespace);
  }

  createTextNode(text) {
    return new FakeText(text);
  }

  querySelector(selector) {
    if (!selector.startsWith('#')) {
      throw new Error(`FakeDocument only supports #id selectors, got: ${selector}`);
    }
    return this.elementsById.get(selector.slice(1)) || null;
  }
}

// Build the element tree from public/index.html that app.js expects.
export function createTestDocument() {
  const doc = new FakeDocument();

  const form = doc.addElement('form', { id: 'analyze-form' });
  const input = doc.addElement('input', { id: 'repo-url' });
  input.value = '';
  form.append(input);

  const button = doc.addElement('button', {
    id: 'analyze-button',
    className: 'button button--primary',
  });
  button.setAttribute('aria-busy', 'false');
  const buttonLabel = doc.addElement('span', {
    id: 'analyze-button-label',
    text: 'Analyze repository',
  });
  button.append(buttonLabel);
  form.append(button);

  const formMessage = doc.addElement('p', {
    id: 'form-message',
    className: 'form-message',
    hidden: true,
  });
  formMessage.setAttribute('role', 'status');
  form.append(formMessage);

  const welcomeState = doc.addElement('div', {
    id: 'welcome-state',
    className: 'empty-state welcome-state',
  });
  welcomeState.append(
    doc.addElement('h3', { text: 'No repository analyzed yet' }),
    doc.addElement('p', {
      text: 'Paste a public GitHub repository link above and choose Analyze repository.',
    })
  );

  const loadingState = doc.addElement('div', {
    id: 'loading-state',
    className: 'loading-state',
    hidden: true,
  });
  loadingState.append(
    doc.addElement('p', {
      id: 'loading-message',
      className: 'loading-message',
      text: 'Analyzing repository…',
    })
  );

  const errorState = doc.addElement('div', {
    id: 'error-state',
    className: 'empty-state error-state',
    hidden: true,
  });
  errorState.append(doc.addElement('p', { id: 'error-message' }));

  const resultsContent = doc.addElement('div', { id: 'results-content', hidden: true });
  resultsContent.append(
    doc.addElement('div', { id: 'repo-overview' }),
    doc.addElement('div', { id: 'docs-grid' }),
    doc.addElement('p', { id: 'issues-summary' }),
    doc.addElement('div', { id: 'issues-list' }),
    doc.addElement('ol', { id: 'roadmap-list' })
  );

  return doc;
}

// ---------- Small query and event helpers for tests ----------

export function walkElements(root, visit) {
  if (root.nodeType !== 1) return;
  visit(root);
  for (const child of root.childNodes) {
    walkElements(child, visit);
  }
}

export function findAll(root, predicate) {
  const matches = [];
  walkElements(root, (element) => {
    if (predicate(element)) matches.push(element);
  });
  return matches;
}

export function byClass(root, className) {
  return findAll(root, (element) => element.className.split(/\s+/).includes(className));
}

export function byTag(root, tagName) {
  return findAll(root, (element) => element.tagName === tagName);
}

export function makeSubmitEvent() {
  return {
    type: 'submit',
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
}

export function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
