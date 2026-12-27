// ============================================================================
// Frontend state tests: loading, duplicate prevention, repeated analyses,
// backend error responses, empty input, and network failure.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGES } from '../public/analysis.js';
import { byClass, deferred, jsonResponse } from './helpers/fake-dom.js';
import {
  NO_ISSUES_MESSAGE,
  OTHER_REPOSITORY_URL,
  REPOSITORY_URL,
  elementById,
  makeAnalysis,
  makeContributing,
  makeIssue,
  makeReadme,
  makeRepository,
  startApp,
  submitForm,
} from './helpers/frontend-fixtures.js';

function visibleStates(doc) {
  return {
    welcome: !elementById(doc, 'welcome-state').hidden,
    loading: !elementById(doc, 'loading-state').hidden,
    error: !elementById(doc, 'error-state').hidden,
    results: !elementById(doc, 'results-content').hidden,
  };
}

function deferredFetch() {
  const calls = [];
  const pending = deferred();
  return {
    calls,
    pending,
    fetchImpl(url, init) {
      calls.push({ url, init });
      return pending.promise;
    },
  };
}

// ---------- Loading state ----------

describe('Frontend - loading state', () => {
  it('disables the button, guards the request, and shows a loading indicator', async () => {
    const { fetchImpl, calls, pending } = deferredFetch();
    const doc = startApp(fetchImpl);

    const requestPromise = submitForm(doc, REPOSITORY_URL);
    const button = elementById(doc, 'analyze-button');
    const formMessage = elementById(doc, 'form-message');

    // Before the request resolves:
    assert.equal(calls.length, 1);
    assert.equal(button.disabled, true);
    assert.equal(button.getAttribute('aria-busy'), 'true');
    assert.ok(button.className.includes('button--loading'));
    assert.equal(elementById(doc, 'analyze-button-label').textContent, 'Analyzing…');
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: true,
      error: false,
      results: false,
    });
    assert.match(
      elementById(doc, 'loading-message').textContent,
      new RegExp(`Analyzing ${REPOSITORY_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
    );
    assert.equal(formMessage.hidden, false);
    assert.match(formMessage.textContent, /Analyzing repository/);
    assert.doesNotMatch(formMessage.className, /form-message--error/);

    // Finish the request.
    pending.resolve(jsonResponse(makeAnalysis()));
    await requestPromise;

    assert.equal(button.disabled, false);
    assert.equal(button.getAttribute('aria-busy'), 'false');
    assert.ok(!button.className.includes('button--loading'));
    assert.equal(elementById(doc, 'analyze-button-label').textContent, 'Analyze repository');
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: false,
      results: true,
    });
    assert.equal(elementById(doc, 'loading-message').textContent, '');
    assert.match(formMessage.className, /form-message--success/);
    assert.match(formMessage.textContent, /Analysis ready/);
  });

  it('clears the loading state and re-enables the button when the request fails', async () => {
    const { fetchImpl, pending } = deferredFetch();
    const doc = startApp(fetchImpl);

    const requestPromise = submitForm(doc, REPOSITORY_URL);
    assert.equal(elementById(doc, 'analyze-button').disabled, true);

    pending.resolve(
      jsonResponse({ ok: false, error: 'GitHub seems to be having trouble right now.' }, { ok: false, status: 502 })
    );
    await requestPromise;

    assert.equal(elementById(doc, 'analyze-button').disabled, false);
    assert.equal(elementById(doc, 'analyze-button-label').textContent, 'Analyze repository');
    assert.equal(elementById(doc, 'analyze-button').getAttribute('aria-busy'), 'false');
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: true,
      results: false,
    });
    assert.match(elementById(doc, 'form-message').className, /form-message--error/);
  });

  it('stops waiting after a timeout, shows a friendly message, and allows a retry', async () => {
    let calls = 0;
    const doc = startApp(
      (url, init) => {
        calls += 1;
        if (calls === 1) {
          // Like a real fetch, this first request only ends when the timeout
          // aborts the signal passed to it.
          return new Promise((resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            });
          });
        }
        return Promise.resolve(jsonResponse(makeAnalysis()));
      },
      { requestTimeoutMs: 20 }
    );

    await submitForm(doc, REPOSITORY_URL);

    assert.equal(calls, 1);
    assert.equal(elementById(doc, 'error-message').textContent, MESSAGES.timeout);
    assert.equal(elementById(doc, 'form-message').textContent, MESSAGES.timeout);
    assert.match(elementById(doc, 'form-message').className, /form-message--error/);
    assert.equal(elementById(doc, 'analyze-button').disabled, false);
    assert.equal(elementById(doc, 'analyze-button').getAttribute('aria-busy'), 'false');
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: true,
      results: false,
    });

    // The page is not stuck: a second try works without refreshing.
    await submitForm(doc, REPOSITORY_URL);

    assert.equal(calls, 2);
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: false,
      results: true,
    });
    assert.match(elementById(doc, 'repo-overview').textContent, /acme-org \/ rocket/);
  });
});

// ---------- Duplicate submissions and repeated analyses ----------

describe('Frontend - duplicate submissions and analyzing another repository', () => {
  it('ignores extra submits while a request is running and sends only the first URL', async () => {
    const { fetchImpl, calls, pending } = deferredFetch();
    const doc = startApp(fetchImpl);

    const first = submitForm(doc, REPOSITORY_URL);
    // These happen while the first request is still waiting.
    const second = submitForm(doc);
    const third = submitForm(doc, OTHER_REPOSITORY_URL);

    assert.equal(second, undefined);
    assert.equal(third, undefined);
    assert.equal(calls.length, 1);
    assert.deepEqual(JSON.parse(calls[0].init.body), { url: REPOSITORY_URL });
    assert.equal(elementById(doc, 'analyze-button').disabled, true);

    pending.resolve(jsonResponse(makeAnalysis()));
    await first;

    assert.equal(calls.length, 1);
    assert.equal(elementById(doc, 'analyze-button').disabled, false);
    assert.match(elementById(doc, 'repo-overview').textContent, /acme-org \/ rocket/);
  });

  it('analyzes a second repository without refreshing and replaces the old results', async () => {
    const secondAnalysis = makeAnalysis();
    secondAnalysis.repository = makeRepository({
      name: 'tiny-tools',
      fullName: 'octo-org/tiny-tools',
      description: 'Tiny helpers for everyday scripts.',
      stars: 7,
      language: 'Python',
      license: 'Apache License 2.0',
      htmlUrl: OTHER_REPOSITORY_URL,
    });
    secondAnalysis.documentation = {
      readme: makeReadme({
        preview: 'Tiny Tools setup guide.',
        htmlUrl: `${OTHER_REPOSITORY_URL}/blob/main/README.md`,
      }),
      contributing: makeContributing({
        preview: 'Keep changes small and tested.',
        htmlUrl: `${OTHER_REPOSITORY_URL}/blob/main/CONTRIBUTING.md`,
      }),
    };
    secondAnalysis.issues = {
      labelUsed: 'help wanted',
      items: [
        makeIssue({
          number: 9,
          title: 'Publish the first release',
          description: 'Write a short release guide.',
          labels: ['help wanted'],
          htmlUrl: `${OTHER_REPOSITORY_URL}/issues/9`,
          comments: 0,
        }),
      ],
    };

    const calls = [];
    const responses = [makeAnalysis(), secondAnalysis];
    const doc = startApp(async (url, init) => {
      calls.push({ url, init });
      return jsonResponse(responses.shift());
    });

    await submitForm(doc, REPOSITORY_URL);
    assert.match(elementById(doc, 'repo-overview').textContent, /acme-org \/ rocket/);
    assert.equal(elementById(doc, 'issues-summary').textContent, 'Showing 1 open issue labeled "good first issue".');

    await submitForm(doc, OTHER_REPOSITORY_URL);

    assert.equal(calls.length, 2);
    assert.deepEqual(JSON.parse(calls[1].init.body), { url: OTHER_REPOSITORY_URL });
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: false,
      results: true,
    });

    const overviewText = elementById(doc, 'repo-overview').textContent;
    assert.match(overviewText, /octo-org \/ tiny-tools/);
    assert.match(overviewText, /7/);
    assert.match(overviewText, /Python/);
    assert.match(overviewText, /Apache License 2\.0/);
    assert.doesNotMatch(overviewText, /rocket|acme-org|1,284/i);

    assert.match(elementById(doc, 'docs-grid').textContent, /Tiny Tools setup guide\./);
    assert.doesNotMatch(elementById(doc, 'docs-grid').textContent, /Rocket helps/);

    assert.equal(elementById(doc, 'issues-summary').textContent, 'Showing 1 open issue labeled "help wanted".');
    assert.match(elementById(doc, 'issues-list').textContent, /Publish the first release/);
    assert.doesNotMatch(elementById(doc, 'issues-list').textContent, /launch checklist/);

    assert.equal(byClass(elementById(doc, 'roadmap-list'), 'roadmap-step').length, 8);
    assert.match(
      elementById(doc, 'form-message').textContent,
      /Analysis ready for octo-org\/tiny-tools/
    );
  });
});

// ---------- Error responses ----------

describe('Frontend - backend error responses', () => {
  const errorCases = [
    {
      status: 400,
      error: 'This link points to a GitHub profile, not a repository. A repository link looks like https://github.com/owner/repo.',
    },
    {
      status: 404,
      error:
        "We couldn't find that repository. It may be private, or the link may be wrong. Only public repositories are supported.",
    },
    {
      status: 429,
      error:
        'GitHub is limiting how many requests we can make right now. Please wait a few minutes and try again.',
    },
    {
      status: 502,
      error: 'GitHub seems to be having trouble right now. Please try again in a few minutes.',
    },
    {
      status: 504,
      error: 'GitHub took too long to respond. Check your internet connection and try again.',
    },
  ];

  for (const { status, error } of errorCases) {
    it(`shows the friendly backend message for HTTP ${status}`, async () => {
      const calls = [];
      const doc = startApp(async (url, init) => {
        calls.push({ url, init });
        return jsonResponse({ ok: false, error }, { ok: false, status });
      });

      await submitForm(doc, REPOSITORY_URL);

      assert.equal(calls.length, 1);
      assert.deepEqual(visibleStates(doc), {
        welcome: false,
        loading: false,
        error: true,
        results: false,
      });
      assert.equal(elementById(doc, 'error-message').textContent, error);
      assert.equal(elementById(doc, 'form-message').textContent, error);
      assert.match(elementById(doc, 'form-message').className, /form-message--error/);
      assert.equal(elementById(doc, 'analyze-button').disabled, false);
      assert.equal(byClass(elementById(doc, 'repo-overview'), 'repo-card').length, 0);
      assert.equal(byClass(elementById(doc, 'roadmap-list'), 'roadmap-step').length, 0);
    });
  }

  it('shows a generic message when an error response is not JSON', async () => {
    const doc = startApp(async () => ({
      ok: false,
      status: 500,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON at position 0');
      },
    }));

    await submitForm(doc, REPOSITORY_URL);

    const message = 'The server could not analyze that repository right now. Please try again.';
    assert.equal(elementById(doc, 'error-message').textContent, message);
    assert.equal(elementById(doc, 'form-message').textContent, message);
    assert.doesNotMatch(elementById(doc, 'error-state').textContent, /SyntaxError|JSON at position/i);
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: true,
      results: false,
    });
  });

  it('shows a generic message when an error response has no message', async () => {
    const doc = startApp(async () => jsonResponse({ ok: false }, { ok: false, status: 503 }));

    await submitForm(doc, REPOSITORY_URL);

    assert.equal(
      elementById(doc, 'error-message').textContent,
      'The server could not analyze that repository right now. Please try again.'
    );
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: true,
      results: false,
    });
  });

  it('shows a friendly message on network failure and allows a retry', async () => {
    let calls = 0;
    const doc = startApp(async () => {
      calls += 1;
      if (calls === 1) throw new TypeError('Failed to fetch');
      return jsonResponse(makeAnalysis());
    });

    await submitForm(doc, REPOSITORY_URL);

    const connectionMessage =
      'Could not connect to the server. Check your internet connection and try again.';
    assert.equal(calls, 1);
    assert.equal(elementById(doc, 'error-message').textContent, connectionMessage);
    assert.equal(elementById(doc, 'form-message').textContent, connectionMessage);
    assert.doesNotMatch(elementById(doc, 'error-state').textContent, /Failed to fetch/);
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: true,
      results: false,
    });
    assert.equal(elementById(doc, 'analyze-button').disabled, false);

    // Retrying after a failure works without refreshing the page.
    await submitForm(doc, REPOSITORY_URL);
    assert.equal(calls, 2);
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: false,
      results: true,
    });
    assert.equal(byClass(elementById(doc, 'repo-overview'), 'repo-card').length, 1);
  });

  it('rejects an empty link before making a request', async () => {
    let calls = 0;
    const doc = startApp(async () => {
      calls += 1;
      return jsonResponse(makeAnalysis());
    });

    const result = await submitForm(doc, '   ');

    assert.equal(result, undefined);
    assert.equal(calls, 0);
    assert.equal(elementById(doc, 'error-message').textContent, 'Please paste a GitHub repository link.');
    assert.equal(elementById(doc, 'form-message').textContent, 'Please paste a GitHub repository link.');
    assert.match(elementById(doc, 'form-message').className, /form-message--error/);
    assert.equal(elementById(doc, 'repo-url').focused, true);
    assert.equal(elementById(doc, 'analyze-button').disabled, false);
    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: true,
      results: false,
    });
  });

  it('keeps the successful analysis while reporting an empty issue list from the backend', async () => {
    const body = makeAnalysis();
    body.issues = { labelUsed: null, items: [], message: NO_ISSUES_MESSAGE };
    const doc = startApp(async () => jsonResponse(body));

    await submitForm(doc, REPOSITORY_URL);

    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: false,
      results: true,
    });
    assert.equal(elementById(doc, 'issues-summary').textContent, NO_ISSUES_MESSAGE);
    assert.match(elementById(doc, 'form-message').className, /form-message--success/);
  });
});
