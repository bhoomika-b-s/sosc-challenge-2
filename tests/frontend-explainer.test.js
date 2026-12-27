// ============================================================================
// Frontend tests for the AI Contribution Explainer.
//
// These tests drive the real public/app.js, public/render.js, and
// public/explain.js against the fake DOM and fake fetch. OpenRouter is never
// contacted; /api/explain-issue is answered with local test responses.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EXPLAIN_MESSAGES } from '../public/explain.js';
import {
  byClass,
  deferred,
  findAll,
  jsonResponse,
} from './helpers/fake-dom.js';
import {
  REPOSITORY_URL,
  elementById,
  makeAnalysis,
  makeIssue,
  makeIssues,
  startApp,
  submitForm,
} from './helpers/frontend-fixtures.js';

const EXPLANATION = [
  '1. What the issue is asking for',
  'Add a short launch checklist to the README so new teams know what to check.',
  '',
  '2. Why it might matter',
  'A clear checklist helps a new team avoid missing a step.',
  '',
  '3. What you need to do',
  'Edit the README and add a simple checklist section.',
  '',
  '4. Skills and concepts that may help',
  'Basic Markdown editing and clear writing.',
  '',
  '5. Files or folders to investigate',
  'The provided information mentions README.md.',
  '',
  '6. A simple starting plan',
  'Read the README, draft three checklist items, and ask a maintainer to review.',
].join('\n');

function click(element) {
  return element.dispatchEvent({ type: 'click' });
}

function issueCards(doc) {
  return byClass(elementById(doc, 'issues-list'), 'issue-card');
}

function explainButtons(doc) {
  return byClass(elementById(doc, 'issues-list'), 'issue-explain-button');
}

function explanationPanels(doc) {
  return byClass(elementById(doc, 'issues-list'), 'ai-explanation');
}

// A fake backend that handles analysis and explanation requests separately.
function makeExplainerBackend({ analysis = makeAnalysis(), explain } = {}) {
  const calls = [];
  const explainCalls = [];

  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url === '/api/analyze') {
      return jsonResponse(analysis);
    }
    if (url === '/api/explain-issue') {
      const body = JSON.parse(init.body);
      explainCalls.push({ url, init, body });
      if (explain) return explain(body, init, explainCalls.length);
      return jsonResponse({
        ok: true,
        explanation: EXPLANATION,
        model: 'openrouter/free',
      });
    }
    throw new Error(`Unexpected request to ${url}`);
  };

  return { fetchImpl, calls, explainCalls };
}

// ---------- Button and initial state ----------

describe('Frontend - AI explainer button', () => {
  it('adds an Explain this issue button and hidden panel to every issue card', async () => {
    const analysis = makeAnalysis();
    analysis.issues = makeIssues({
      items: [
        makeIssue(),
        makeIssue({
          number: 57,
          title: 'Fix a broken link in the setup guide',
          description: 'The setup link points to an old page.',
          htmlUrl: `${REPOSITORY_URL}/issues/57`,
        }),
      ],
    });
    const { fetchImpl } = makeExplainerBackend({ analysis });
    const doc = startApp(fetchImpl);

    await submitForm(doc, REPOSITORY_URL);

    assert.equal(issueCards(doc).length, 2);
    const buttons = explainButtons(doc);
    assert.equal(buttons.length, 2);
    const panels = explanationPanels(doc);
    assert.equal(panels.length, 2);

    assert.deepEqual(
      buttons.map((button) => byClass(button, 'issue-explain-label')[0].textContent),
      ['Explain this issue', 'Explain this issue']
    );

    for (const button of buttons) {
      assert.equal(button.tagName, 'button');
      assert.equal(button.getAttribute('type'), 'button');
      assert.equal(button.disabled, false);
      assert.equal(button.getAttribute('aria-expanded'), 'false');
      assert.equal(button.getAttribute('aria-busy'), 'false');
      assert.ok(button.className.includes('button--ai'));
      assert.ok(button.className.includes('issue-explain-button'));
    }

    for (const panel of panels) {
      assert.equal(panel.hidden, true);
      assert.equal(panel.getAttribute('role'), 'region');
      assert.equal(panel.getAttribute('aria-live'), 'polite');
      assert.match(panel.getAttribute('aria-label'), /AI-generated explanation/);
    }

    buttons.forEach((button, index) => {
      assert.equal(button.getAttribute('aria-controls'), panels[index].getAttribute('id'));
    });
  });

  it('does not add explainer buttons when no beginner-friendly issues are found', async () => {
    const analysis = makeAnalysis();
    analysis.issues = { labelUsed: null, items: [], message: 'No open issues found.' };
    const { fetchImpl } = makeExplainerBackend({ analysis });
    const doc = startApp(fetchImpl);

    await submitForm(doc, REPOSITORY_URL);

    assert.equal(issueCards(doc).length, 0);
    assert.equal(explainButtons(doc).length, 0);
    assert.equal(explanationPanels(doc).length, 0);
  });
});

// ---------- Loading and success ----------

describe('Frontend - AI explainer loading and success', () => {
  it('shows loading, sends the selected issue, prevents duplicates, and displays the explanation', async () => {
    const pending = deferred();
    const { fetchImpl, explainCalls } = makeExplainerBackend({
      explain: () => pending.promise,
    });
    const doc = startApp(fetchImpl);

    await submitForm(doc, REPOSITORY_URL);

    const [card] = issueCards(doc);
    const button = explainButtons(doc)[0];
    const label = byClass(button, 'issue-explain-label')[0];
    const panel = explanationPanels(doc)[0];

    // Start the first request. A second click while it is loading must do nothing.
    const requestPromise = click(button);
    const duplicate = click(button);

    assert.equal(duplicate, undefined);
    assert.equal(explainCalls.length, 1);
    assert.equal(button.disabled, true);
    assert.equal(button.getAttribute('aria-busy'), 'true');
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(label.textContent, 'Explaining…');
    assert.equal(panel.hidden, false);
    assert.ok(panel.className.includes('ai-explanation--loading'));
    assert.equal(byClass(panel, 'spinner').length, 1);
    assert.match(panel.textContent, /Asking the AI for a simple explanation/);

    // The request went to our backend, with only the selected issue's details.
    assert.equal(explainCalls[0].url, '/api/explain-issue');
    assert.equal(explainCalls[0].init.method, 'POST');
    assert.equal(explainCalls[0].init.headers['Content-Type'], 'application/json');
    assert.equal(explainCalls[0].init.headers.Accept, 'application/json');
    assert.deepEqual(explainCalls[0].body, {
      repository: 'acme-org/rocket',
      issueNumber: 42,
      title: 'Add a launch checklist to the README',
      description: 'The README needs a short checklist new teams can follow.',
      labels: ['good first issue', 'documentation'],
      issueUrl: `${REPOSITORY_URL}/issues/42`,
    });
    assert.ok(!JSON.stringify(explainCalls[0].init).toLowerCase().includes('apikey'));
    assert.ok(!JSON.stringify(explainCalls[0].init).toLowerCase().includes('api_key'));

    pending.resolve(
      jsonResponse({
        ok: true,
        explanation: EXPLANATION,
        model: 'openrouter/free',
      })
    );
    await requestPromise;

    assert.equal(panel.hidden, false);
    assert.ok(panel.className.includes('ai-explanation--ready'));
    assert.ok(!panel.className.includes('ai-explanation--loading'));
    assert.equal(
      byClass(panel, 'ai-panel-title')[0].textContent,
      'AI-generated explanation'
    );
    assert.match(byClass(panel, 'ai-note')[0].textContent, /AI can make mistakes/i);
    assert.equal(byClass(panel, 'ai-explanation-text')[0].textContent, EXPLANATION);
    assert.equal(button.disabled, false);
    assert.equal(button.getAttribute('aria-busy'), 'false');
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(label.textContent, 'Hide explanation');

    // The rest of the issue card and the page remain intact.
    assert.equal(elementById(doc, 'results-content').hidden, false);
    assert.match(card.textContent, /Add a launch checklist to the README/);
    assert.equal(explainButtons(doc).length, 1);

    // Clicking again only hides/shows the existing explanation, without a new request.
    await click(button);
    assert.equal(panel.hidden, true);
    assert.equal(label.textContent, 'Show explanation');
    assert.equal(button.getAttribute('aria-expanded'), 'false');

    await click(button);
    assert.equal(panel.hidden, false);
    assert.equal(label.textContent, 'Hide explanation');
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(explainCalls.length, 1);
  });

  it('lets different issues request explanations independently while blocking duplicates per issue', async () => {
    const pendingByNumber = new Map([
      [42, deferred()],
      [57, deferred()],
    ]);
    const analysis = makeAnalysis();
    analysis.issues = makeIssues({
      items: [
        makeIssue(),
        makeIssue({
          number: 57,
          title: 'Fix a broken link in the setup guide',
          description: 'The setup link points to an old page.',
          labels: ['help wanted'],
          htmlUrl: `${REPOSITORY_URL}/issues/57`,
        }),
      ],
    });
    const { fetchImpl, explainCalls } = makeExplainerBackend({
      analysis,
      explain: (body) => pendingByNumber.get(body.issueNumber).promise,
    });
    const doc = startApp(fetchImpl);

    await submitForm(doc, REPOSITORY_URL);

    const buttons = explainButtons(doc);
    const panels = explanationPanels(doc);
    const firstRequest = click(buttons[0]);
    const secondRequest = click(buttons[1]);

    // The second issue is a separate request, but a repeat click on either is ignored.
    assert.equal(click(buttons[0]), undefined);
    assert.equal(click(buttons[1]), undefined);
    assert.equal(explainCalls.length, 2);
    assert.deepEqual(
      explainCalls.map((call) => call.body.issueNumber),
      [42, 57]
    );
    assert.equal(buttons[0].disabled, true);
    assert.equal(buttons[1].disabled, true);

    pendingByNumber.get(42).resolve(
      jsonResponse({ ok: true, explanation: 'Explanation for issue 42.' })
    );
    await firstRequest;

    assert.equal(byClass(panels[0], 'ai-explanation-text')[0].textContent, 'Explanation for issue 42.');
    assert.equal(buttons[0].disabled, false);
    assert.equal(buttons[1].disabled, true);
    assert.match(panels[1].textContent, /Asking the AI/);

    pendingByNumber.get(57).resolve(
      jsonResponse({ ok: true, explanation: 'Explanation for issue 57.' })
    );
    await secondRequest;

    assert.equal(byClass(panels[1], 'ai-explanation-text')[0].textContent, 'Explanation for issue 57.');
    assert.equal(buttons[1].disabled, false);
  });
});

// ---------- Errors, retry, and timeout ----------

describe('Frontend - AI explainer errors and retry', () => {
  it('shows a friendly backend error and retries without refreshing the page', async () => {
    const { fetchImpl, explainCalls } = makeExplainerBackend({
      explain: (body, init, callNumber) => {
        if (callNumber === 1) {
          return jsonResponse(
            { ok: false, error: 'The AI service is busy. Please wait a moment and try again.' },
            { ok: false, status: 429 }
          );
        }
        return jsonResponse({ ok: true, explanation: EXPLANATION });
      },
    });
    const doc = startApp(fetchImpl);

    await submitForm(doc, REPOSITORY_URL);

    const button = explainButtons(doc)[0];
    const label = byClass(button, 'issue-explain-label')[0];
    const panel = explanationPanels(doc)[0];

    await click(button);

    assert.equal(explainCalls.length, 1);
    assert.equal(panel.hidden, false);
    assert.ok(panel.className.includes('ai-explanation--error'));
    assert.equal(
      byClass(panel, 'ai-error-title')[0].textContent,
      'Could not create an AI explanation'
    );
    assert.equal(
      byClass(panel, 'ai-error-message')[0].textContent,
      'The AI service is busy. Please wait a moment and try again.'
    );
    assert.equal(byClass(panel, 'ai-explanation-text').length, 0);
    assert.equal(byClass(panel, 'ai-retry-button').length, 1);
    assert.equal(button.disabled, false);
    assert.equal(button.getAttribute('aria-busy'), 'false');
    assert.equal(label.textContent, 'Try again');

    // Retry from the error panel. No page refresh or second analysis is needed.
    const retry = byClass(panel, 'ai-retry-button')[0];
    const retryPromise = click(retry);

    // While the retry runs, the panel shows loading again.
    assert.equal(panel.hidden, false);
    assert.ok(panel.className.includes('ai-explanation--loading'));
    assert.equal(button.disabled, true);
    assert.equal(label.textContent, 'Explaining…');

    await retryPromise;

    assert.equal(explainCalls.length, 2);
    assert.equal(byClass(panel, 'ai-error-message').length, 0);
    assert.ok(panel.className.includes('ai-explanation--ready'));
    assert.equal(byClass(panel, 'ai-explanation-text')[0].textContent, EXPLANATION);
    assert.equal(button.disabled, false);
    assert.equal(label.textContent, 'Hide explanation');
    assert.equal(elementById(doc, 'results-content').hidden, false);
  });

  it('shows a friendly unexpected-response error when the AI explanation is empty', async () => {
    const { fetchImpl } = makeExplainerBackend({
      explain: () => jsonResponse({ ok: true, explanation: '   ' }),
    });
    const doc = startApp(fetchImpl);

    await submitForm(doc, REPOSITORY_URL);
    await click(explainButtons(doc)[0]);

    const panel = explanationPanels(doc)[0];
    assert.ok(panel.className.includes('ai-explanation--error'));
    assert.equal(
      byClass(panel, 'ai-error-message')[0].textContent,
      EXPLAIN_MESSAGES.unexpected
    );
    assert.equal(byClass(panel, 'ai-explanation-text').length, 0);
  });

  it('shows a friendly connection error when the explanation request fails', async () => {
    const { fetchImpl } = makeExplainerBackend({
      explain: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const doc = startApp(fetchImpl);

    await submitForm(doc, REPOSITORY_URL);
    await click(explainButtons(doc)[0]);

    const panel = explanationPanels(doc)[0];
    assert.match(panel.className, /ai-explanation--error/);
    assert.equal(
      byClass(panel, 'ai-error-message')[0].textContent,
      EXPLAIN_MESSAGES.connection
    );
    assert.doesNotMatch(panel.textContent, /Failed to fetch/);
  });

  it('times out a hanging explanation request and allows another try', async () => {
    let explainCount = 0;
    let abortedSignal;
    const { fetchImpl } = makeExplainerBackend({
      explain: (body, init) => {
        explainCount += 1;
        if (explainCount === 1) {
          abortedSignal = init.signal;
          return new Promise((resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            });
          });
        }
        return jsonResponse({ ok: true, explanation: EXPLANATION });
      },
    });
    const doc = startApp(fetchImpl, { explainTimeoutMs: 20 });

    await submitForm(doc, REPOSITORY_URL);

    const button = explainButtons(doc)[0];
    const panel = explanationPanels(doc)[0];
    const firstTry = click(button);
    await firstTry;

    assert.equal(explainCount, 1);
    assert.equal(abortedSignal.aborted, true);
    assert.equal(
      byClass(panel, 'ai-error-message')[0].textContent,
      EXPLAIN_MESSAGES.timeout
    );
    assert.equal(button.disabled, false);

    await click(byClass(panel, 'ai-retry-button')[0]);

    assert.equal(explainCount, 2);
    assert.ok(panel.className.includes('ai-explanation--ready'));
    assert.equal(byClass(panel, 'ai-explanation-text')[0].textContent, EXPLANATION);
  });
});

// ---------- Safe rendering and fresh analyses ----------

describe('Frontend - AI explanation safety and freshness', () => {
  it('renders HTML-looking AI output as plain text with no new elements or handlers', async () => {
    const htmlPayload =
      '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script><b>bold</b>';
    const { fetchImpl } = makeExplainerBackend({
      explain: () => jsonResponse({ ok: true, explanation: htmlPayload }),
    });
    const doc = startApp(fetchImpl);

    await submitForm(doc, REPOSITORY_URL);
    await click(explainButtons(doc)[0]);

    const panel = explanationPanels(doc)[0];
    const text = byClass(panel, 'ai-explanation-text')[0];
    assert.equal(text.textContent, htmlPayload);
    assert.equal(text.childNodes.length, 1);
    assert.equal(text.childNodes[0].nodeType, 3);

    for (const tag of ['img', 'script', 'b']) {
      assert.equal(findByTag(panel, tag).length, 0);
    }

    const nonIconSvgs = findAll(
      panel,
      (element) =>
        element.tagName === 'svg' && !element.className.split(/\s+/).includes('icon')
    );
    assert.equal(nonIconSvgs.length, 0);
    const elementsWithHandlers = findAll(panel, (element) =>
      [...element.attributes.keys()].some((name) => name.toLowerCase().startsWith('on'))
    );
    assert.equal(elementsWithHandlers.length, 0);
    assert.equal(globalThis.__xss, undefined);
  });

  it('clears old AI explanations when a different repository is analyzed', async () => {
    const firstAnalysis = makeAnalysis();
    const secondAnalysis = makeAnalysis();
    secondAnalysis.repository = {
      ...secondAnalysis.repository,
      name: 'tiny-tools',
      fullName: 'octo-org/tiny-tools',
      htmlUrl: 'https://github.com/octo-org/tiny-tools',
    };
    secondAnalysis.issues = makeIssues({
      items: [
        makeIssue({
          number: 9,
          title: 'Publish the first release',
          description: 'Write a short release guide.',
          htmlUrl: 'https://github.com/octo-org/tiny-tools/issues/9',
        }),
      ],
    });

    const analyses = [firstAnalysis, secondAnalysis];
    const { fetchImpl } = makeExplainerBackend({
      explain: () => jsonResponse({ ok: true, explanation: 'Old explanation text.' }),
    });
    const doc = startApp(async (url, init) => {
      if (url === '/api/analyze') return jsonResponse(analyses.shift());
      return fetchImpl(url, init);
    });

    await submitForm(doc, REPOSITORY_URL);
    await click(explainButtons(doc)[0]);
    assert.match(elementById(doc, 'issues-list').textContent, /Old explanation text\./);

    await submitForm(doc, 'https://github.com/octo-org/tiny-tools');

    assert.doesNotMatch(elementById(doc, 'issues-list').textContent, /Old explanation text\./);
    assert.equal(explainButtons(doc).length, 1);
    assert.equal(explanationPanels(doc)[0].hidden, true);
    assert.equal(
      byClass(explainButtons(doc)[0], 'issue-explain-label')[0].textContent,
      'Explain this issue'
    );
  });
});

// Small local helper to keep the tag assertion above readable.
function findByTag(root, tagName) {
  return findAll(root, (element) => element.tagName === tagName);
}
