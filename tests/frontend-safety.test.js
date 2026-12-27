// ============================================================================
// Frontend security and reliability tests: response validation, safe text
// rendering with untrusted GitHub text, and frontend source/markup checks.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MESSAGES } from '../public/analysis.js';
import { byClass, byTag, findAll, jsonResponse } from './helpers/fake-dom.js';
import {
  REPOSITORY_URL,
  elementById,
  makeAnalysis,
  makeIssue,
  makeRepository,
  startApp,
  submitForm,
} from './helpers/frontend-fixtures.js';

const currentFolder = path.dirname(fileURLToPath(import.meta.url));
const publicFolder = path.join(currentFolder, '..', 'public');

function readPublicFile(name) {
  return readFile(path.join(publicFolder, name), 'utf8');
}

// ---------- Response validation ----------

describe('Frontend - response validation', () => {
  const invalidResponses = [
    {
      label: 'a response without a repository',
      makeBody() {
        const body = makeAnalysis();
        delete body.repository;
        return body;
      },
    },
    {
      label: 'a repository with a non-GitHub link',
      makeBody() {
        const body = makeAnalysis();
        body.repository.htmlUrl = 'javascript:alert(1)';
        return body;
      },
    },
    {
      label: 'a README with a non-GitHub link',
      makeBody() {
        const body = makeAnalysis();
        body.documentation.readme.htmlUrl = 'javascript:alert(1)';
        return body;
      },
    },
    {
      label: 'a document with a non-boolean found flag',
      makeBody() {
        const body = makeAnalysis();
        body.documentation.contributing.found = 'yes';
        return body;
      },
    },
    {
      label: 'an issues field that is not an object',
      makeBody() {
        const body = makeAnalysis();
        body.issues = [];
        return body;
      },
    },
    {
      label: 'an issue with a missing title',
      makeBody() {
        const body = makeAnalysis();
        delete body.issues.items[0].title;
        return body;
      },
    },
    {
      label: 'an issue with a javascript link',
      makeBody() {
        const body = makeAnalysis();
        body.issues.items[0].htmlUrl = 'javascript:alert(1)';
        return body;
      },
    },
    {
      label: 'an issue with a non-array labels field',
      makeBody() {
        const body = makeAnalysis();
        body.issues.items[0].labels = 'good first issue';
        return body;
      },
    },
    {
      label: 'an issue with a fractional comment count',
      makeBody() {
        const body = makeAnalysis();
        body.issues.items[0].comments = 1.5;
        return body;
      },
    },
    {
      label: 'a roadmap with only seven steps',
      makeBody() {
        const body = makeAnalysis();
        body.roadmap = body.roadmap.slice(0, 7);
        return body;
      },
    },
    {
      label: 'a roadmap step missing its completion hint',
      makeBody() {
        const body = makeAnalysis();
        delete body.roadmap[2].completionHint;
        return body;
      },
    },
    {
      label: 'a roadmap with duplicate step ids',
      makeBody() {
        const body = makeAnalysis();
        body.roadmap[1].id = body.roadmap[0].id;
        return body;
      },
    },
  ];

  for (const { label, makeBody } of invalidResponses) {
    it(`shows an unexpected-response error for ${label} and renders nothing`, async () => {
      const doc = startApp(async () => jsonResponse(makeBody()));

      await submitForm(doc, REPOSITORY_URL);

      assert.equal(elementById(doc, 'welcome-state').hidden, true);
      assert.equal(elementById(doc, 'loading-state').hidden, true);
      assert.equal(elementById(doc, 'error-state').hidden, false);
      assert.equal(elementById(doc, 'results-content').hidden, true);
      assert.equal(elementById(doc, 'error-message').textContent, MESSAGES.unexpected);
      assert.equal(elementById(doc, 'form-message').textContent, MESSAGES.unexpected);
      assert.match(elementById(doc, 'form-message').className, /form-message--error/);
      assert.equal(elementById(doc, 'analyze-button').disabled, false);

      // Nothing was rendered from the invalid response.
      const results = elementById(doc, 'results-content');
      assert.equal(byClass(results, 'repo-card').length, 0);
      assert.equal(byClass(results, 'doc-card').length, 0);
      assert.equal(byClass(results, 'issue-card').length, 0);
      assert.equal(byClass(results, 'roadmap-step').length, 0);
      assert.equal(byTag(results, 'a').length, 0);
    });
  }

  it('shows an unexpected-response error when a 200 response is not valid JSON', async () => {
    const doc = startApp(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON at position 0');
      },
    }));

    await submitForm(doc, REPOSITORY_URL);

    assert.equal(elementById(doc, 'error-state').hidden, false);
    assert.equal(elementById(doc, 'results-content').hidden, true);
    assert.equal(elementById(doc, 'error-message').textContent, MESSAGES.unexpected);
    assert.doesNotMatch(elementById(doc, 'error-state').textContent, /SyntaxError|position 0/i);
  });

  it('shows a friendly message when a 200 response reports ok: false', async () => {
    const doc = startApp(async () =>
      jsonResponse({ ok: false, error: 'That repository has no public content yet.' })
    );

    await submitForm(doc, REPOSITORY_URL);

    assert.equal(elementById(doc, 'error-state').hidden, false);
    assert.equal(elementById(doc, 'results-content').hidden, true);
    assert.equal(
      elementById(doc, 'error-message').textContent,
      'That repository has no public content yet.'
    );
  });
});

// ---------- Untrusted GitHub text ----------

describe('Frontend - safe rendering of untrusted GitHub text', () => {
  it('renders HTML-looking repository, documentation, and issue text as plain text', async () => {
    const htmlPayload = '<img src=x onerror="window.__xss=1"><script>alert(1)</script>';
    const namePayload = 'evil<img src=x onerror=window.__xss=1>';
    const labelPayload = '<svg onload=alert(1)>';

    const body = makeAnalysis();
    body.repository = makeRepository({
      name: namePayload,
      fullName: `acme-org/${namePayload}`,
      description: htmlPayload,
    });
    body.documentation.readme = {
      found: true,
      name: 'README.md',
      path: 'README.md',
      preview: htmlPayload,
      htmlUrl: `${REPOSITORY_URL}/blob/main/README.md`,
    };
    body.issues = {
      labelUsed: 'good first issue',
      items: [
        makeIssue({
          title: htmlPayload,
          description: htmlPayload,
          labels: [labelPayload, 'good first issue'],
        }),
      ],
    };

    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const results = elementById(doc, 'results-content');

    // No HTML was parsed into real elements and no event handler attributes exist.
    for (const tag of ['img', 'script', 'b']) {
      assert.equal(byTag(results, tag).length, 0, `No <${tag}> element should be created`);
    }
    // The only SVG elements are the trusted icon drawings from index.html.
    const nonIconSvgs = findAll(
      results,
      (element) => element.tagName === 'svg' && !element.className.split(/\s+/).includes('icon')
    );
    assert.equal(nonIconSvgs.length, 0, 'Untrusted text must not create SVG elements');
    const elementsWithHandlers = findAll(results, (element) =>
      [...element.attributes.keys()].some((name) => name.toLowerCase().startsWith('on'))
    );
    assert.equal(elementsWithHandlers.length, 0);
    assert.equal(globalThis.__xss, undefined);

    // The payload text is shown literally inside text nodes.
    const description = byClass(elementById(doc, 'repo-overview'), 'repo-description')[0];
    assert.equal(description.textContent, htmlPayload);
    assert.equal(description.childNodes.length, 1);
    assert.equal(description.childNodes[0].nodeType, 3);

    const repoName = byClass(elementById(doc, 'repo-overview'), 'repo-name')[0];
    assert.ok(repoName.textContent.includes(namePayload));

    const preview = byClass(elementById(doc, 'docs-grid'), 'doc-preview')[0];
    assert.equal(preview.textContent, htmlPayload);
    assert.equal(preview.childNodes.length, 1);
    assert.equal(preview.childNodes[0].nodeType, 3);

    const issueTitleLink = byClass(elementById(doc, 'issues-list'), 'issue-title')[0].childNodes[0];
    assert.equal(issueTitleLink.textContent, htmlPayload);
    assert.equal(issueTitleLink.childNodes.length, 1);
    assert.equal(issueTitleLink.childNodes[0].nodeType, 3);
    assert.equal(issueTitleLink.href, `${REPOSITORY_URL}/issues/42`);

    const issueDescription = byClass(elementById(doc, 'issues-list'), 'issue-description')[0];
    assert.equal(issueDescription.textContent, htmlPayload);
    assert.equal(issueDescription.childNodes.length, 1);
    assert.equal(issueDescription.childNodes[0].nodeType, 3);

    const labels = byClass(elementById(doc, 'issues-list'), 'issue-label');
    assert.equal(labels[0].textContent, labelPayload);
    assert.equal(labels[0].childNodes.length, 1);
    assert.equal(labels[0].childNodes[0].nodeType, 3);

    // Every rendered link is still a normal https://github.com URL.
    for (const link of byTag(results, 'a')) {
      assert.match(link.href, /^https:\/\/github\.com\//);
      assert.equal(link.rel, 'noopener noreferrer');
    }
  });

  it('keeps prototype-like language and label names on neutral safe styles', async () => {
    const unusualLabels = ['constructor', '__proto__', 'toString'];
    const body = makeAnalysis();
    body.repository = makeRepository({ language: 'constructor' });
    body.issues = {
      labelUsed: 'good first issue',
      items: [makeIssue({ labels: unusualLabels })],
    };

    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const dot = byClass(elementById(doc, 'repo-overview'), 'language-dot')[0];
    assert.equal(dot.style.backgroundColor, '#64748b');

    const labels = byClass(elementById(doc, 'issues-list'), 'issue-label');
    assert.deepEqual(
      labels.map((label) => label.textContent),
      unusualLabels
    );
    for (const label of labels) {
      assert.ok(
        label.className.split(/\s+/).includes('issue-label--neutral'),
        `Expected a neutral style, got: ${label.className}`
      );
      assert.doesNotMatch(label.className, /\[object|native code/);
    }
  });
});

// ---------- Frontend source and markup checks ----------

describe('Frontend - source and markup safety', () => {
  it('does not import sample data or call GitHub or OpenRouter directly', async () => {
    const [appSource, analysisSource, explainSource, renderSource] = await Promise.all([
      readPublicFile('app.js'),
      readPublicFile('analysis.js'),
      readPublicFile('explain.js'),
      readPublicFile('render.js'),
    ]);
    const source = `${appSource}\n${analysisSource}\n${explainSource}\n${renderSource}`;

    assert.doesNotMatch(source, /sample-data|sampleAnalysis/);
    assert.doesNotMatch(source, /api\.github\.com/i);
    assert.doesNotMatch(source, /openrouter\.ai/i);
    assert.doesNotMatch(source, /https?:\/\/(?!github\.com|www\.github\.com|www\.w3\.org)/i);
    assert.match(analysisSource, /ANALYZE_ENDPOINT = '\/api\/analyze'/);
    assert.match(explainSource, /EXPLAIN_ENDPOINT = '\/api\/explain-issue'/);
  });

  it('never uses unsafe HTML insertion, eval, or inline event handler attributes', async () => {
    const [appSource, analysisSource, explainSource, renderSource] = await Promise.all([
      readPublicFile('app.js'),
      readPublicFile('analysis.js'),
      readPublicFile('explain.js'),
      readPublicFile('render.js'),
    ]);
    const source = `${appSource}\n${analysisSource}\n${explainSource}\n${renderSource}`;

    for (const pattern of [
      /innerHTML/,
      /outerHTML/,
      /insertAdjacentHTML/,
      /document\.write/,
      /\beval\s*\(/,
      /new Function/,
      /setAttribute\(\s*['"]on/i,
    ]) {
      assert.doesNotMatch(source, pattern);
    }
  });

  it('index.html contains every element the frontend script needs', async () => {
    const html = await readPublicFile('index.html');
    const requiredIds = [
      'analyze-form',
      'repo-url',
      'analyze-button',
      'analyze-button-label',
      'form-message',
      'welcome-state',
      'loading-state',
      'loading-message',
      'error-state',
      'error-message',
      'results-content',
      'repo-overview',
      'docs-grid',
      'issues-summary',
      'issues-list',
      'roadmap-list',
    ];

    for (const id of requiredIds) {
      assert.ok(html.includes(`id="${id}"`), `index.html should contain id="${id}"`);
    }

    assert.match(html, /<script src="app\.js" type="module"><\/script>/);
    assert.ok(html.includes('id="icon-sparkles"'), 'index.html should contain the AI icon');
    assert.doesNotMatch(html, /sample-data|Preview mode|Sample data/);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  });

  it('uses h2 for the welcome and error panels so headings do not skip a level', async () => {
    const html = await readPublicFile('index.html');

    assert.match(
      html,
      /id="welcome-state"[\s\S]*?<h2>No repository analyzed yet<\/h2>/
    );
    assert.match(
      html,
      /id="error-state"[\s\S]*?<h2>We couldn't analyze that repository<\/h2>/
    );
  });

  it('the frontend files contain no API keys, tokens, or secrets', async () => {
    const files = ['index.html', 'app.js', 'analysis.js', 'explain.js', 'render.js', 'styles.css'];
    const sources = await Promise.all(files.map((file) => readPublicFile(file)));

    for (const source of sources) {
      assert.doesNotMatch(source, /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/);
      assert.doesNotMatch(source, /sk-or-v1-[A-Za-z0-9_-]{10,}/);
      assert.doesNotMatch(source, /-----BEGIN [A-Z ]*PRIVATE KEY-----/);
      assert.doesNotMatch(source, /\b(api[_-]?key|access[_-]?token|client[_-]?secret)\s*[:=]\s*['"][^'"]+['"]/i);
    }
  });
});
