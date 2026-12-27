// ============================================================================
// Tests for POST /api/explain-issue in src/app.js
//
// The Express app runs on a random local port. OpenRouter is replaced with a
// fake AI object or a fake fetch function, so these tests never use a real API
// key, never touch the internet, and never consume API credits.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import {
  AI_MESSAGES,
  OPENROUTER_ENDPOINT,
  explainIssue,
} from '../src/ai.js';

// ---------- Test helpers ----------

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
      server.closeIdleConnections?.();
    });
  }
}

async function request(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, options);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Not JSON (for example, a static file).
  }
  return { response, text, json };
}

function postJson(baseUrl, pathname, body) {
  return request(baseUrl, pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const REPO_URL = 'https://github.com/open-learners/studytracker';
const ISSUE_URL = `${REPO_URL}/issues/142`;
const INTERNAL_ERROR = 'Something went wrong on the server. Please try again.';

const VALID_BODY = {
  repository: 'open-learners/studytracker',
  issueNumber: 142,
  title: 'Add a dark mode toggle to the settings page',
  description: 'Add a dark mode toggle so people can use the app at night.',
  labels: ['good first issue', 'enhancement'],
  issueUrl: ISSUE_URL,
};

const SAMPLE_EXPLANATION =
  '1. What the issue is asking for\nAdd a dark mode option to the settings page.';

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

function makeFakeAi(handler) {
  const calls = [];
  return {
    calls,
    ai: {
      async explainIssue(issue) {
        calls.push(issue);
        if (handler) return handler(issue);
        return {
          ok: true,
          explanation: SAMPLE_EXPLANATION,
          model: 'openrouter/free',
        };
      },
    },
  };
}

// ---------- Successful explanations ----------

describe('POST /api/explain-issue - successful explanation', () => {
  it('validates the issue, asks the AI module, and returns clean JSON', async () => {
    const { ai, calls } = makeFakeAi();

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json, text } = await postJson(
        baseUrl,
        '/api/explain-issue',
        {
          ...VALID_BODY,
          repository: '  open-learners/studytracker  ',
          title: '  Add a dark mode toggle to the settings page  ',
          labels: ['good first issue', 'enhancement', 'good first issue'],
          issueUrl: `  ${ISSUE_URL}  `,
        }
      );

      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^application\/json/);
      assert.deepEqual(json, {
        ok: true,
        explanation: SAMPLE_EXPLANATION,
        model: 'openrouter/free',
      });
      assert.equal(calls.length, 1);
      assert.deepEqual(calls[0], {
        repository: 'open-learners/studytracker',
        issueNumber: 142,
        title: 'Add a dark mode toggle to the settings page',
        description: VALID_BODY.description,
        labels: ['good first issue', 'enhancement'],
        issueUrl: ISSUE_URL,
      });
      assert.ok(!text.includes('Authorization'));
      assert.ok(!text.includes('Bearer'));
    });
  });

  it('omits the optional model field when the AI result has none', async () => {
    const { ai } = makeFakeAi(() => ({ ok: true, explanation: SAMPLE_EXPLANATION }));

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, '/api/explain-issue', VALID_BODY);

      assert.equal(response.status, 200);
      assert.deepEqual(json, { ok: true, explanation: SAMPLE_EXPLANATION });
    });
  });

  it('works end-to-end with the real AI module and a fake OpenRouter fetch', async () => {
    const openRouterCalls = [];
    const fakeFetch = async (url, options) => {
      openRouterCalls.push({ url, options });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: 'openrouter/free',
          choices: [{ message: { content: SAMPLE_EXPLANATION } }],
        }),
      };
    };
    const ai = {
      explainIssue: (issue) =>
        explainIssue(issue, { fetchImpl: fakeFetch, apiKey: 'test-secret-key' }),
    };

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json, text } = await postJson(
        baseUrl,
        '/api/explain-issue',
        VALID_BODY
      );

      assert.equal(response.status, 200);
      assert.equal(json.ok, true);
      assert.equal(json.explanation, SAMPLE_EXPLANATION);
      assert.equal(openRouterCalls.length, 1);
      assert.equal(openRouterCalls[0].url, OPENROUTER_ENDPOINT);
      assert.equal(
        openRouterCalls[0].options.headers.Authorization,
        'Bearer test-secret-key'
      );
      assert.ok(!text.includes('test-secret-key'));
      assert.ok(!text.includes('Authorization'));
    });
  });

  it('does not call GitHub or the AI module for each other’s endpoints', async () => {
    const githubCalls = [];
    const aiCalls = [];
    const github = {
      fetchRepository: async () => {
        githubCalls.push('fetchRepository');
        return SAMPLE_REPO_RESULT;
      },
      fetchDocumentation: async () => {
        githubCalls.push('fetchDocumentation');
        return {
          ok: true,
          readme: {
            found: false,
            name: 'README',
            path: null,
            preview: '',
            htmlUrl: null,
            message: 'No README file was found in this repository.',
          },
          contributing: {
            found: false,
            name: 'CONTRIBUTING',
            path: null,
            preview: '',
            htmlUrl: null,
            message: 'No CONTRIBUTING file was found in the usual locations.',
          },
        };
      },
      fetchBeginnerIssues: async () => {
        githubCalls.push('fetchBeginnerIssues');
        return {
          ok: true,
          labelUsed: null,
          issues: [],
          message: 'No open issues were found.',
        };
      },
    };
    const ai = {
      explainIssue: async () => {
        aiCalls.push('explainIssue');
        return { ok: true, explanation: SAMPLE_EXPLANATION };
      },
    };

    await withServer(createApp({ github, ai }), async (baseUrl) => {
      const analyze = await postJson(baseUrl, '/api/analyze', { url: REPO_URL });
      assert.equal(analyze.response.status, 200);
      assert.deepEqual(githubCalls, [
        'fetchRepository',
        'fetchDocumentation',
        'fetchBeginnerIssues',
      ]);
      assert.equal(aiCalls.length, 0);

      const explain = await postJson(baseUrl, '/api/explain-issue', VALID_BODY);
      assert.equal(explain.response.status, 200);
      assert.equal(aiCalls.length, 1);
      assert.deepEqual(githubCalls, [
        'fetchRepository',
        'fetchDocumentation',
        'fetchBeginnerIssues',
      ]);
    });
  });
});

// ---------- Invalid input ----------

describe('POST /api/explain-issue - invalid input', () => {
  const invalidBodies = [
    { label: 'a null body', body: null },
    { label: 'an array body', body: [VALID_BODY] },
    { label: 'a string body', body: 'hello' },
    { label: 'a missing repository', body: { ...VALID_BODY, repository: undefined } },
    { label: 'a malformed repository', body: { ...VALID_BODY, repository: 'just-a-repo' } },
    { label: 'a missing title', body: { ...VALID_BODY, title: undefined } },
    { label: 'a blank title', body: { ...VALID_BODY, title: '   ' } },
    { label: 'a missing description', body: { ...VALID_BODY, description: undefined } },
    { label: 'a blank description', body: { ...VALID_BODY, description: '   ' } },
    { label: 'a missing issue URL', body: { ...VALID_BODY, issueUrl: undefined } },
    { label: 'labels that are not a list', body: { ...VALID_BODY, labels: 'bug' } },
    {
      label: 'a repository that does not match the issue URL',
      body: { ...VALID_BODY, repository: 'someone-else/another-project' },
    },
    {
      label: 'an issue number that does not match the URL',
      body: { ...VALID_BODY, issueNumber: 999 },
    },
  ];

  for (const { label, body } of invalidBodies) {
    it(`rejects ${label} with 400 and never calls the AI module`, async () => {
      const { ai, calls } = makeFakeAi();

      await withServer(createApp({ ai }), async (baseUrl) => {
        const { response, json } = await postJson(baseUrl, '/api/explain-issue', body);

        assert.equal(response.status, 400);
        assert.match(response.headers.get('content-type'), /^application\/json/);
        assert.equal(json.ok, false);
        assert.equal(typeof json.error, 'string');
        assert.ok(json.error.length > 0);
        assert.equal(calls.length, 0);
      });
    });
  }

  const invalidUrls = [
    'http://github.com/open-learners/studytracker/issues/142',
    'https://gitlab.com/open-learners/studytracker/issues/142',
    'https://github.com/open-learners/studytracker',
    'https://github.com/open-learners/studytracker/pull/142',
    'https://github.com/open-learners/studytracker/issues/new',
    `${ISSUE_URL}#issuecomment-1`,
    'javascript:alert(1)',
  ];

  for (const issueUrl of invalidUrls) {
    it(`rejects the invalid GitHub issue URL ${issueUrl}`, async () => {
      const { ai, calls } = makeFakeAi();

      await withServer(createApp({ ai }), async (baseUrl) => {
        const { response, json } = await postJson(baseUrl, '/api/explain-issue', {
          ...VALID_BODY,
          issueUrl,
        });

        assert.equal(response.status, 400);
        assert.match(json.error, /public GitHub issue URL/i);
        assert.equal(calls.length, 0);
      });
    });
  }

  it('rejects an oversized issue description with 400 before calling AI', async () => {
    const { ai, calls } = makeFakeAi();

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, '/api/explain-issue', {
        ...VALID_BODY,
        description: 'x'.repeat(4001),
      });

      assert.equal(response.status, 400);
      assert.match(json.error, /4000 characters or fewer/i);
      assert.equal(calls.length, 0);
    });
  });

  it('rejects an oversized issue title with 400 before calling AI', async () => {
    const { ai, calls } = makeFakeAi();

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, '/api/explain-issue', {
        ...VALID_BODY,
        title: 'x'.repeat(301),
      });

      assert.equal(response.status, 400);
      assert.match(json.error, /300 characters or fewer/i);
      assert.equal(calls.length, 0);
    });
  });

  it('rejects a request body larger than 10 kB with 413', async () => {
    const { ai, calls } = makeFakeAi();

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json } = await postJson(baseUrl, '/api/explain-issue', {
        ...VALID_BODY,
        description: 'x'.repeat(12_000),
      });

      assert.equal(response.status, 413);
      assert.deepEqual(json, { ok: false, error: 'Request body is too large.' });
      assert.equal(calls.length, 0);
    });
  });

  it('rejects malformed JSON with 400 before calling AI', async () => {
    const { ai, calls } = makeFakeAi();

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json } = await request(baseUrl, '/api/explain-issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"title":',
      });

      assert.equal(response.status, 400);
      assert.deepEqual(json, { ok: false, error: 'Request body must be valid JSON.' });
      assert.equal(calls.length, 0);
    });
  });
});

// ---------- AI / OpenRouter failures ----------

describe('POST /api/explain-issue - AI failures', () => {
  it('returns 503 when the server has no OpenRouter API key and makes no request', async () => {
    let fetchCalls = 0;
    const ai = {
      explainIssue: (issue) =>
        explainIssue(issue, {
          apiKey: '',
          fetchImpl: async () => {
            fetchCalls += 1;
            throw new Error('fetch must not run without an API key');
          },
        }),
    };

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json, text } = await postJson(
        baseUrl,
        '/api/explain-issue',
        VALID_BODY
      );

      assert.equal(response.status, 503);
      assert.deepEqual(json, { ok: false, error: AI_MESSAGES.notConfigured });
      assert.equal(fetchCalls, 0);
      assert.ok(!/api[_-]?key\s*[:=]/i.test(text));
    });
  });

  const failureCases = [
    { reason: 'not_configured', status: 503, message: AI_MESSAGES.notConfigured },
    { reason: 'auth_failed', status: 502, message: AI_MESSAGES.authFailed },
    { reason: 'rate_limit', status: 429, message: AI_MESSAGES.rateLimit },
    { reason: 'model_unavailable', status: 502, message: AI_MESSAGES.modelUnavailable },
    { reason: 'upstream_error', status: 502, message: AI_MESSAGES.upstream },
    { reason: 'network_error', status: 502, message: AI_MESSAGES.network },
    { reason: 'timeout', status: 504, message: AI_MESSAGES.timeout },
    { reason: 'malformed_response', status: 502, message: AI_MESSAGES.malformed },
    { reason: 'incomplete_response', status: 502, message: AI_MESSAGES.incomplete },
  ];

  for (const { reason, status, message } of failureCases) {
    it(`maps the ${reason} failure to HTTP ${status} with a clean body`, async () => {
      const { ai } = makeFakeAi(() => ({ ok: false, reason, error: message }));

      await withServer(createApp({ ai }), async (baseUrl) => {
        const { response, json } = await postJson(
          baseUrl,
          '/api/explain-issue',
          VALID_BODY
        );

        assert.equal(response.status, status);
        assert.match(response.headers.get('content-type'), /^application\/json/);
        assert.deepEqual(json, { ok: false, error: message });
        for (const key of ['explanation', 'model', 'stack', 'authorization']) {
          assert.ok(!(key in json), `Failure response should not include "${key}"`);
        }
      });
    });
  }

  it('does not pass raw OpenRouter error text or the API key to the browser', async () => {
    const ai = {
      explainIssue: (issue) =>
        explainIssue(issue, {
          apiKey: 'test-secret-key',
          fetchImpl: async () => ({
            ok: false,
            status: 401,
            json: async () => ({
              error: { message: 'Invalid key test-secret-key from Authorization: Bearer' },
            }),
          }),
        }),
    };

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json, text } = await postJson(
        baseUrl,
        '/api/explain-issue',
        VALID_BODY
      );

      assert.equal(response.status, 502);
      assert.deepEqual(json, { ok: false, error: AI_MESSAGES.authFailed });
      assert.ok(!text.includes('test-secret-key'));
      assert.ok(!text.includes('Authorization'));
      assert.ok(!text.includes('Bearer'));
    });
  });

  it('returns 502 when the AI returns an empty explanation', async () => {
    const { ai } = makeFakeAi(() => ({ ok: true, explanation: '   ' }));

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json } = await postJson(
        baseUrl,
        '/api/explain-issue',
        VALID_BODY
      );

      assert.equal(response.status, 502);
      assert.deepEqual(json, { ok: false, error: AI_MESSAGES.malformed });
    });
  });

  it('returns a generic 500 for an unknown AI failure reason without leaking details', async () => {
    const { ai } = makeFakeAi(() => ({
      ok: false,
      reason: 'internal_provider_failure',
      error: 'Sensitive upstream detail: OPENROUTER_API_KEY=leaked-value',
    }));

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json, text } = await postJson(
        baseUrl,
        '/api/explain-issue',
        VALID_BODY
      );

      assert.equal(response.status, 500);
      assert.deepEqual(json, { ok: false, error: INTERNAL_ERROR });
      assert.ok(!text.includes('leaked-value'));
      assert.ok(!text.includes('OPENROUTER_API_KEY'));
      assert.ok(!text.includes('internal_provider_failure'));
    });
  });

  it('returns a generic 500 if the AI module throws', async () => {
    const ai = {
      explainIssue: async () => {
        throw new Error('Unexpected crash with test-secret-key at line 99');
      },
    };

    await withServer(createApp({ ai }), async (baseUrl) => {
      const { response, json, text } = await postJson(
        baseUrl,
        '/api/explain-issue',
        VALID_BODY
      );

      assert.equal(response.status, 500);
      assert.deepEqual(json, { ok: false, error: INTERNAL_ERROR });
      assert.ok(!text.includes('test-secret-key'));
      assert.ok(!text.includes('line 99'));
      assert.ok(!text.includes('stack'));
    });
  });
});
