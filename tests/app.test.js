// ============================================================================
// Tests for the Express API in src/app.js
//
// Run them with:  npm test
//
// These tests start the Express app on a random local port and send real HTTP
// requests to it. GitHub is replaced with a small fake object, so the tests
// never touch the internet and give the same result every time.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { getContributionRoadmap } from '../src/roadmap.js';

const currentFolder = path.dirname(fileURLToPath(import.meta.url));
const publicFolder = path.join(currentFolder, '..', 'public');

// ---------- Test helpers ----------

// Start the app on a free port, run the test against its address, and always
// shut the server down afterwards.
async function withServer(app, run) {
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const { port } = server.address();

  try {
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => {
      server.close(() => resolve());
      // Close any keep-alive connections the test's fetch may have left open.
      server.closeIdleConnections?.();
    });
  }
}

// Send a request and read the body as text plus parsed JSON (when it is JSON).
async function request(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, options);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Not JSON (for example, a static HTML or CSS file).
  }
  return { response, text, json };
}

// POST a JSON value with the standard JSON content type.
function postJson(baseUrl, body) {
  return request(baseUrl, '/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// POST a raw body with custom headers (for malformed or non-JSON requests).
function postRaw(baseUrl, body, headers) {
  return request(baseUrl, '/api/analyze', { method: 'POST', headers, body });
}

// ---------- Fake GitHub functions and sample results ----------

const REPO_URL = 'https://github.com/open-learners/studytracker';

const SAMPLE_REPO_RESULT = {
  ok: true,
  repo: {
    name: 'studytracker',
    fullName: 'open-learners/studytracker',
    description: 'A calm, friendly study planner for students.',
    stars: 1284,
    language: 'JavaScript',
    license: 'MIT License',
    htmlUrl: REPO_URL,
  },
};

const SAMPLE_README = {
  found: true,
  name: 'README.md',
  path: 'README.md',
  preview: 'StudyTracker helps students plan revision sessions.',
  htmlUrl: `${REPO_URL}/blob/main/README.md`,
};

const MISSING_README = {
  found: false,
  name: 'README',
  path: null,
  preview: '',
  htmlUrl: null,
  message: 'No README file was found in this repository.',
};

const FOUND_CONTRIBUTING = {
  found: true,
  name: 'CONTRIBUTING.md',
  path: 'CONTRIBUTING.md',
  preview: 'Thanks for your interest in improving StudyTracker!',
  htmlUrl: `${REPO_URL}/blob/main/CONTRIBUTING.md`,
};

const MISSING_CONTRIBUTING = {
  found: false,
  name: 'CONTRIBUTING',
  path: null,
  preview: '',
  htmlUrl: null,
  message: 'No CONTRIBUTING file was found in the usual locations.',
};

const SAMPLE_DOCUMENTATION_RESULT = {
  ok: true,
  readme: SAMPLE_README,
  contributing: MISSING_CONTRIBUTING,
};

const SAMPLE_ISSUE = {
  number: 142,
  title: 'Add a dark mode toggle to the settings page',
  description: 'Add a dark mode toggle so people can use the app at night.',
  labels: ['good first issue', 'enhancement'],
  htmlUrl: `${REPO_URL}/issues/142`,
  createdAt: '2026-01-15T12:34:56Z',
  comments: 3,
};

const HELP_WANTED_ISSUE = {
  number: 205,
  title: 'Improve keyboard navigation in the calendar',
  description: 'Some buttons cannot be reached with the Tab key.',
  labels: ['help wanted', 'accessibility'],
  htmlUrl: `${REPO_URL}/issues/205`,
  createdAt: '2026-02-02T09:00:00Z',
  comments: 2,
};

const SAMPLE_ISSUES_RESULT = {
  ok: true,
  labelUsed: 'good first issue',
  issues: [SAMPLE_ISSUE],
};

const NO_ISSUES_MESSAGE =
  'No open issues labeled "good first issue" or "help wanted" were found right now.';

const EMPTY_ISSUES_RESULT = {
  ok: true,
  labelUsed: null,
  issues: [],
  message: NO_ISSUES_MESSAGE,
};

const EXPECTED_SUCCESS_BODY = {
  ok: true,
  repository: SAMPLE_REPO_RESULT.repo,
  documentation: {
    readme: SAMPLE_README,
    contributing: MISSING_CONTRIBUTING,
  },
  issues: {
    labelUsed: 'good first issue',
    items: [SAMPLE_ISSUE],
  },
  roadmap: getContributionRoadmap(),
};

const STAGES = ['fetchRepository', 'fetchDocumentation', 'fetchBeginnerIssues'];

const DEFAULT_RESULTS = {
  fetchRepository: SAMPLE_REPO_RESULT,
  fetchDocumentation: SAMPLE_DOCUMENTATION_RESULT,
  fetchBeginnerIssues: SAMPLE_ISSUES_RESULT,
};

// Build a fake replacement for src/github.js. Every call is recorded, and a
// test can override any stage with its own handler (to return an error or
// throw). Unoverridden stages return the sample success results above.
function makeFakeGithub(handlers = {}) {
  const calls = { fetchRepository: [], fetchDocumentation: [], fetchBeginnerIssues: [] };
  const stageOptions = {
    fetchRepository: [],
    fetchDocumentation: [],
    fetchBeginnerIssues: [],
  };
  const order = [];
  const github = {};

  for (const stage of STAGES) {
    github[stage] = async (url, options) => {
      calls[stage].push(url);
      stageOptions[stage].push(options);
      order.push(stage);
      if (Object.hasOwn(handlers, stage)) {
        return handlers[stage](url, options);
      }
      return DEFAULT_RESULTS[stage];
    };
  }

  return { github, calls, stageOptions, order };
}

// The friendly error text from src/github.js for each failure reason.
const FRIENDLY_ERRORS = {
  invalid_url:
    'That link points to a GitHub profile, not a repository. Paste the link to a specific repository instead.',
  not_found:
    "We couldn't find that repository. It may be private, or the link may be wrong. Only public repositories are supported.",
  rate_limit:
    'GitHub is limiting how many requests we can make right now. Please wait a few minutes and try again.',
  github_unavailable:
    'GitHub seems to be having trouble right now. Please try again in a few minutes.',
  network_error: 'Could not connect to GitHub. Check your internet connection and try again.',
  timeout: 'GitHub took too long to respond. Check your internet connection and try again.',
  unexpected_response: 'GitHub sent an unexpected response. Please try again in a few minutes.',
};

const INTERNAL_ERROR = 'Something went wrong on the server. Please try again.';

// ---------- Health check ----------

describe('GET /api/health', () => {
  it('confirms the API is running without calling GitHub', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await request(baseUrl, '/api/health');

      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^application\/json/);
      assert.deepEqual(json, { status: 'ok', app: 'ContributeGuide' });
      assert.equal(order.length, 0);
    });
  });

  it('sends basic security headers and hides the Express signature', async () => {
    const { github } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response } = await request(baseUrl, '/api/health');

      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-powered-by'), null);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(
        response.headers.get('referrer-policy'),
        'strict-origin-when-cross-origin'
      );
    });
  });
});

// ---------- Successful analysis ----------

describe('POST /api/analyze - successful analysis', () => {
  it('returns the repository, documentation, issues, and eight-step roadmap', async () => {
    const { github, calls, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^application\/json/);
      assert.deepEqual(json, EXPECTED_SUCCESS_BODY);
      assert.equal(json.ok, true);
      assert.equal(json.roadmap.length, 8);

      // Each existing function was called once, with the pasted URL, in order.
      for (const stage of STAGES) {
        assert.deepEqual(calls[stage], [REPO_URL]);
      }
      assert.deepEqual(order, STAGES);
    });
  });

  it('passes a link without https:// through to the GitHub functions unchanged', async () => {
    const link = 'github.com/open-learners/studytracker';
    const { github, calls } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: link });

      assert.equal(response.status, 200);
      assert.deepEqual(json, EXPECTED_SUCCESS_BODY);
      for (const stage of STAGES) {
        assert.deepEqual(calls[stage], [link]);
      }
    });
  });

  it('does not call GitHub again to build the roadmap', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 200);
      assert.deepEqual(json.roadmap, getContributionRoadmap());
      // Exactly the three GitHub stages, nothing extra.
      assert.deepEqual(order, STAGES);
    });
  });

  it('passes one signal to every stage and clears the overall timer after success', async () => {
    const { github, stageOptions, order } = makeFakeGithub();

    await withServer(createApp({ github, analysisTimeoutMs: 200 }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 200);
      assert.deepEqual(json, EXPECTED_SUCCESS_BODY);
      assert.deepEqual(order, STAGES);

      const signals = STAGES.map((stage) => stageOptions[stage][0].signal);
      assert.ok(signals.every((signal) => signal instanceof AbortSignal));
      assert.ok(signals.every((signal) => signal === signals[0]));
      assert.ok(signals.every((signal) => signal.aborted === false));

      // Wait past the deadline to prove the server timer was cleared. The
      // signal from the finished request must stay un-aborted.
      await new Promise((resolve) => setTimeout(resolve, 250));
      assert.equal(signals[0].aborted, false);
    });
  });
});

// ---------- Missing or invalid repository URL in the request body ----------

describe('POST /api/analyze - missing or invalid request bodies', () => {
  const OBJECT_ERROR = 'Request body must be a JSON object with a "url" field.';
  const MISSING_URL_ERROR = 'Please paste a GitHub repository link.';
  const NOT_TEXT_ERROR = 'The repository URL must be text.';

  const invalidBodies = [
    { label: 'an empty object', body: {}, error: MISSING_URL_ERROR },
    {
      label: 'an object without a url field',
      body: { repository: REPO_URL },
      error: MISSING_URL_ERROR,
    },
    { label: 'a null url', body: { url: null }, error: MISSING_URL_ERROR },
    { label: 'an empty url', body: { url: '' }, error: MISSING_URL_ERROR },
    { label: 'a spaces-only url', body: { url: '   \n\t  ' }, error: MISSING_URL_ERROR },
    { label: 'a numeric url', body: { url: 42 }, error: NOT_TEXT_ERROR },
    { label: 'a boolean url', body: { url: true }, error: NOT_TEXT_ERROR },
    { label: 'a list url', body: { url: [REPO_URL] }, error: NOT_TEXT_ERROR },
    { label: 'an object url', body: { url: { href: REPO_URL } }, error: NOT_TEXT_ERROR },
    { label: 'an array body', body: [REPO_URL], error: OBJECT_ERROR },
    { label: 'a JSON string body', body: REPO_URL, error: OBJECT_ERROR },
    { label: 'a JSON number body', body: 42, error: OBJECT_ERROR },
    { label: 'a JSON boolean body', body: true, error: OBJECT_ERROR },
    { label: 'a JSON null body', body: null, error: OBJECT_ERROR },
  ];

  for (const { label, body, error } of invalidBodies) {
    it(`rejects ${label} with 400 and makes no GitHub calls`, async () => {
      const { github, order } = makeFakeGithub();

      await withServer(createApp({ github }), async (baseUrl) => {
        const { response, json } = await postJson(baseUrl, body);

        assert.equal(response.status, 400);
        assert.match(response.headers.get('content-type'), /^application\/json/);
        assert.deepEqual(json, { ok: false, error });
        assert.equal(order.length, 0);
      });
    });
  }

  it('rejects malformed JSON with 400 and a clear message', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postRaw(
        baseUrl,
        '{"url": "https://github.com/open-learners/studytracker"',
        { 'Content-Type': 'application/json' }
      );

      assert.equal(response.status, 400);
      assert.deepEqual(json, { ok: false, error: 'Request body must be valid JSON.' });
      assert.equal(order.length, 0);
    });
  });

  it('rejects a form-encoded body with 400 and a clear message', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postRaw(baseUrl, `url=${REPO_URL}`, {
        'Content-Type': 'application/x-www-form-urlencoded',
      });

      assert.equal(response.status, 400);
      assert.deepEqual(json, { ok: false, error: OBJECT_ERROR });
      assert.equal(order.length, 0);
    });
  });

  it('rejects a non-UTF-8 JSON charset with 415', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postRaw(
        baseUrl,
        JSON.stringify({ url: REPO_URL }),
        { 'Content-Type': 'application/json; charset=latin1' }
      );

      assert.equal(response.status, 415);
      assert.deepEqual(json, {
        ok: false,
        error: 'Send the request body as UTF-8 JSON.',
      });
      assert.equal(order.length, 0);
    });
  });

  it('rejects an oversized request body with 413', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      // Comfortably larger than the 10 kB limit.
      const { response, json } = await postJson(baseUrl, {
        url: 'x'.repeat(12_000),
      });

      assert.equal(response.status, 413);
      assert.deepEqual(json, { ok: false, error: 'Request body is too large.' });
      assert.equal(order.length, 0);
    });
  });

  it('rejects a request with no body at all', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await request(baseUrl, '/api/analyze', {
        method: 'POST',
      });

      assert.equal(response.status, 400);
      assert.equal(json.ok, false);
      assert.equal(typeof json.error, 'string');
      assert.ok(json.error.length > 0);
      assert.equal(order.length, 0);
    });
  });
});

// ---------- Invalid GitHub repository URL ----------

describe('POST /api/analyze - invalid GitHub repository URL', () => {
  it('returns 400 when fetchRepository rejects the link and stops early', async () => {
    const { github, calls, order } = makeFakeGithub({
      fetchRepository: () => ({
        ok: false,
        reason: 'invalid_url',
        error: FRIENDLY_ERRORS.invalid_url,
      }),
    });

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, {
        url: 'https://github.com/open-learners',
      });

      assert.equal(response.status, 400);
      assert.deepEqual(json, { ok: false, error: FRIENDLY_ERRORS.invalid_url });
      assert.deepEqual(order, ['fetchRepository']);
      assert.equal(calls.fetchRepository.length, 1);
    });
  });

  it('validates a real profile link with the actual GitHub functions without using the network', async () => {
    // createApp() with no fake uses the real fetchRepository(). A profile link
    // is rejected by parseRepoUrl() before any network request is made.
    await withServer(createApp(), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, {
        url: 'https://github.com/open-learners',
      });

      assert.equal(response.status, 400);
      assert.equal(json.ok, false);
      assert.match(json.error, /profile/i);
      assert.equal(json.repository, undefined);
      assert.equal(json.roadmap, undefined);
    });
  });
});

// ---------- GitHub failures ----------

describe('POST /api/analyze - GitHub failures', () => {
  const failureCases = [
    { stage: 'fetchRepository', reason: 'not_found', status: 404 },
    { stage: 'fetchRepository', reason: 'rate_limit', status: 429 },
    { stage: 'fetchDocumentation', reason: 'rate_limit', status: 429 },
    { stage: 'fetchBeginnerIssues', reason: 'rate_limit', status: 429 },
    { stage: 'fetchRepository', reason: 'github_unavailable', status: 502 },
    { stage: 'fetchDocumentation', reason: 'github_unavailable', status: 502 },
    { stage: 'fetchBeginnerIssues', reason: 'github_unavailable', status: 502 },
    { stage: 'fetchRepository', reason: 'network_error', status: 502 },
    { stage: 'fetchDocumentation', reason: 'network_error', status: 502 },
    { stage: 'fetchBeginnerIssues', reason: 'network_error', status: 502 },
    { stage: 'fetchRepository', reason: 'timeout', status: 504 },
    { stage: 'fetchDocumentation', reason: 'timeout', status: 504 },
    { stage: 'fetchBeginnerIssues', reason: 'timeout', status: 504 },
    { stage: 'fetchRepository', reason: 'unexpected_response', status: 502 },
    { stage: 'fetchDocumentation', reason: 'unexpected_response', status: 502 },
    { stage: 'fetchBeginnerIssues', reason: 'unexpected_response', status: 502 },
  ];

  for (const { stage, reason, status } of failureCases) {
    it(`returns ${status} when ${stage} fails with ${reason} and stops there`, async () => {
      const { github, calls, order } = makeFakeGithub({
        [stage]: () => ({ ok: false, reason, error: FRIENDLY_ERRORS[reason] }),
      });

      await withServer(createApp({ github }), async (baseUrl) => {
        const { response, json } = await postJson(baseUrl, { url: REPO_URL });

        assert.equal(response.status, status);
        assert.match(response.headers.get('content-type'), /^application\/json/);
        assert.deepEqual(json, { ok: false, error: FRIENDLY_ERRORS[reason] });

        // No partial analysis or internal details leak into a failure response.
        for (const key of ['repository', 'documentation', 'issues', 'roadmap', 'stack']) {
          assert.ok(!(key in json), `Failure response should not include "${key}"`);
        }

        // Earlier stages ran once; the failed stage ran once; later stages did not run.
        const failedIndex = STAGES.indexOf(stage);
        assert.deepEqual(order, STAGES.slice(0, failedIndex + 1));
        for (const earlier of STAGES.slice(0, failedIndex)) {
          assert.equal(calls[earlier].length, 1, `${earlier} should have been called once`);
        }
        assert.equal(calls[stage].length, 1);
      });
    });
  }

  it('uses a friendly fallback if GitHub returns a failure without a message', async () => {
    const { github } = makeFakeGithub({
      fetchRepository: () => ({ ok: false, reason: 'rate_limit', error: '   ' }),
    });

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 429);
      assert.deepEqual(json, {
        ok: false,
        error: 'GitHub could not be reached right now. Please try again.',
      });
    });
  });

  it('returns a generic 500 for an unknown failure reason without leaking its details', async () => {
    const { github } = makeFakeGithub({
      fetchRepository: () => ({
        ok: false,
        reason: 'internal_database_failure',
        error: 'Sensitive internal detail: SQLITE_ERROR in /srv/app/db.js line 42',
      }),
    });

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json, text } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 500);
      assert.deepEqual(json, { ok: false, error: INTERNAL_ERROR });
      assert.doesNotMatch(text, /Sensitive|SQLITE|db\.js|internal_database_failure/);
    });
  });

  it('returns a generic 500 without a stack trace when a GitHub function throws', async () => {
    const { github, order } = makeFakeGithub({
      fetchDocumentation: () => {
        throw new Error('Unexpected crash in documentation reader at line 123');
      },
    });

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json, text } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 500);
      assert.deepEqual(json, { ok: false, error: INTERNAL_ERROR });
      assert.doesNotMatch(text, /Unexpected crash|line 123|stack/i);
      assert.deepEqual(order, ['fetchRepository', 'fetchDocumentation']);
    });
  });

  it('returns a generic 500 if the success body cannot be serialized', async () => {
    // Simulate a bad upstream result (for example, a BigInt from a future
    // change) so JSON serialization itself throws inside the route.
    const { github } = makeFakeGithub({
      fetchRepository: () => ({ ok: true, repo: { name: 1n, stars: 0 } }),
    });

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json, text } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 500);
      assert.deepEqual(json, { ok: false, error: INTERNAL_ERROR });
      assert.doesNotMatch(text, /BigInt|stack/i);
    });
  });

  it('returns 504 with a friendly message when the whole analysis runs past its deadline', async () => {
    // fetchRepository succeeds, but fetchDocumentation waits until the shared
    // signal is aborted. The deadline must cancel it, skip later stages, and
    // still answer the browser.
    let activeSignal;
    const { github, order } = makeFakeGithub({
      fetchDocumentation: (url, options) => {
        activeSignal = options.signal;
        return new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        });
      },
    });

    await withServer(createApp({ github, analysisTimeoutMs: 25 }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 504);
      assert.match(response.headers.get('content-type'), /^application\/json/);
      assert.deepEqual(json, {
        ok: false,
        error: 'The analysis took too long to finish. Please try again.',
      });
      assert.equal(activeSignal.aborted, true);
      assert.deepEqual(order, ['fetchRepository', 'fetchDocumentation']);
    });
  });

  it('does not start the next stage when the deadline fires as a stage finishes', async () => {
    // fetchRepository ignores cancellation and reports success after the
    // deadline aborts it. The route must still skip fetchDocumentation and
    // fetchBeginnerIssues.
    let stageSignal;
    const { github, order } = makeFakeGithub({
      fetchRepository: (url, options) => {
        stageSignal = options.signal;
        return new Promise((resolve) => {
          options.signal.addEventListener('abort', () => resolve(SAMPLE_REPO_RESULT));
        });
      },
    });

    await withServer(createApp({ github, analysisTimeoutMs: 25 }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 504);
      assert.deepEqual(json, {
        ok: false,
        error: 'The analysis took too long to finish. Please try again.',
      });
      assert.equal(stageSignal.aborted, true);
      assert.deepEqual(order, ['fetchRepository']);
    });
  });
});

// ---------- Missing documentation and empty issues ----------

describe('POST /api/analyze - missing documentation and empty issues', () => {
  it('still returns 200 when both documents are missing and no issues are found', async () => {
    const { github, calls } = makeFakeGithub({
      fetchDocumentation: () => ({
        ok: true,
        readme: MISSING_README,
        contributing: MISSING_CONTRIBUTING,
      }),
      fetchBeginnerIssues: () => EMPTY_ISSUES_RESULT,
    });

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 200);
      assert.deepEqual(json, {
        ok: true,
        repository: SAMPLE_REPO_RESULT.repo,
        documentation: {
          readme: MISSING_README,
          contributing: MISSING_CONTRIBUTING,
        },
        issues: {
          labelUsed: null,
          items: [],
          message: NO_ISSUES_MESSAGE,
        },
        roadmap: getContributionRoadmap(),
      });

      // The failure to find docs or issues did not stop the analysis.
      assert.deepEqual(calls.fetchRepository, [REPO_URL]);
      assert.deepEqual(calls.fetchDocumentation, [REPO_URL]);
      assert.deepEqual(calls.fetchBeginnerIssues, [REPO_URL]);
    });
  });

  it('keeps the analysis when only README is missing and issues use the help wanted fallback', async () => {
    const { github } = makeFakeGithub({
      fetchDocumentation: () => ({
        ok: true,
        readme: MISSING_README,
        contributing: FOUND_CONTRIBUTING,
      }),
      fetchBeginnerIssues: () => ({
        ok: true,
        labelUsed: 'help wanted',
        issues: [HELP_WANTED_ISSUE],
      }),
    });

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 200);
      assert.deepEqual(json, {
        ok: true,
        repository: SAMPLE_REPO_RESULT.repo,
        documentation: {
          readme: MISSING_README,
          contributing: FOUND_CONTRIBUTING,
        },
        issues: {
          labelUsed: 'help wanted',
          items: [HELP_WANTED_ISSUE],
        },
        roadmap: getContributionRoadmap(),
      });
      assert.ok(!('message' in json.issues));
    });
  });

  it('omits the issues message when an empty result does not include one', async () => {
    const { github } = makeFakeGithub({
      fetchBeginnerIssues: () => ({ ok: true, labelUsed: null, issues: [] }),
    });

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, { url: REPO_URL });

      assert.equal(response.status, 200);
      assert.deepEqual(json.issues, { labelUsed: null, items: [] });
    });
  });
});

// ---------- Static frontend files ----------

describe('Static frontend files', () => {
  const staticFiles = [
    { path: '/', file: 'index.html', contentType: /^text\/html/ },
    { path: '/index.html', file: 'index.html', contentType: /^text\/html/ },
    { path: '/styles.css', file: 'styles.css', contentType: /^text\/css/ },
    { path: '/app.js', file: 'app.js', contentType: /javascript/ },
    { path: '/analysis.js', file: 'analysis.js', contentType: /javascript/ },
    { path: '/render.js', file: 'render.js', contentType: /javascript/ },
  ];

  for (const { path: pathname, file, contentType } of staticFiles) {
    it(`serves ${pathname} with the file's original contents`, async () => {
      const { github, order } = makeFakeGithub();

      await withServer(createApp({ github }), async (baseUrl) => {
        const { response, text } = await request(baseUrl, pathname);
        const original = await readFile(path.join(publicFolder, file), 'utf8');

        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type'), contentType);
        assert.equal(text, original);
        // Serving static files never calls GitHub.
        assert.equal(order.length, 0);
      });
    });
  }

  it('no longer serves the Step 1 sample data file', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response } = await request(baseUrl, '/sample-data.js');

      assert.equal(response.status, 404);
      assert.equal(order.length, 0);
    });
  });

  it('still serves the page for an unknown static path without calling GitHub', async () => {
    const { github, order } = makeFakeGithub();

    await withServer(createApp({ github }), async (baseUrl) => {
      const { response, text } = await request(baseUrl, '/does-not-exist.html');

      assert.equal(response.status, 404);
      assert.match(text, /Cannot GET/i);
      assert.equal(order.length, 0);
    });
  });
});
