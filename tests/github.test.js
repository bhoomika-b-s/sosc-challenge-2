// ============================================================================
// Unit tests for src/github.js
//
// Run them with:  npm test
//
// These tests NEVER call the real GitHub API. Every test passes a fake fetch
// function (options.fetchImpl) that returns small hand-written responses, so
// the tests work offline and give the same result every time.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchRepository,
  fetchReadme,
  fetchContributing,
  fetchDocumentation,
  fetchBeginnerIssues,
} from '../src/github.js';

// ---------- Test helpers ----------

// Build a fake fetch function that records every call it receives.
// "handler" decides what the fake fetch returns (or throws) for each call.
function makeFetch(handler) {
  const calls = [];

  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return handler(url, options);
  };

  return { fetchImpl, calls };
}

// Build a fake Response-like object with only the parts our code reads.
function fakeResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

// A realistic sample of GitHub's GET /repos/{owner}/{repo} JSON.
// We include the fields ContributeGuide uses, plus a couple it should ignore.
function sampleApiRepo(overrides = {}) {
  return {
    id: 10270250,
    name: 'react',
    full_name: 'facebook/react',
    private: false,
    description: 'The library for web and native user interfaces.',
    stargazers_count: 230000,
    language: 'JavaScript',
    license: { key: 'mit', name: 'MIT License', spdx_id: 'MIT' },
    html_url: 'https://github.com/facebook/react',
    ...overrides,
  };
}

// The clean result we expect for sampleApiRepo().
const expectedReact = {
  ok: true,
  repo: {
    name: 'react',
    fullName: 'facebook/react',
    description: 'The library for web and native user interfaces.',
    stars: 230000,
    language: 'JavaScript',
    license: 'MIT License',
    htmlUrl: 'https://github.com/facebook/react',
  },
};

// ---------- Documentation test helpers ----------

// GitHub sends file contents as Base64 text. This helper makes Base64 the
// same way GitHub does so we can build fake file responses.
function toBase64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

// A realistic sample of GitHub's file JSON, used by both /readme and
// /contents/{path}. Override fields for different test cases.
function sampleApiFile(overrides = {}) {
  return {
    type: 'file',
    encoding: 'base64',
    name: 'README.md',
    path: 'README.md',
    html_url: 'https://github.com/facebook/react/blob/main/README.md',
    content: toBase64('# React\n\nA **great** library.'),
    ...overrides,
  };
}

// GitHub's real API wraps Base64 content across lines (about 60 characters
// per line). This mimics that so decoding with newlines is exercised.
function wrapBase64(text, width = 60) {
  const base64 = toBase64(text);
  const lines = [];
  for (let i = 0; i < base64.length; i += width) {
    lines.push(base64.slice(i, i + width));
  }
  return `${lines.join('\n')}\n`;
}

// The six places fetchContributing() checks, in order.
const CONTRIBUTING_LOCATIONS = [
  'CONTRIBUTING.md',
  '.github/CONTRIBUTING.md',
  'docs/CONTRIBUTING.md',
  'CONTRIBUTING',
  '.github/CONTRIBUTING',
  'docs/CONTRIBUTING',
];

// The "not found" result we expect when a document is missing.
function missingDoc(name, message) {
  return {
    ok: true,
    document: {
      found: false,
      name,
      path: null,
      preview: '',
      htmlUrl: null,
      message,
    },
  };
}

// ---------- Issue test helpers ----------

// A realistic sample of one item from GitHub's GET /repos/{owner}/{repo}/issues.
function sampleApiIssue(overrides = {}) {
  return {
    number: 142,
    title: 'Add a dark mode toggle to the settings page',
    body: [
      '### What would you like?',
      '',
      'Add a **dark mode** toggle so people can use the app at night. See the [design notes](https://example.com/notes) for colours.',
      '',
      '- Remember the choice',
      '- Use the system setting by default',
    ].join('\n'),
    labels: [
      { name: 'good first issue', color: '7057ff' },
      { name: 'enhancement', color: 'a2eeef' },
    ],
    html_url: 'https://github.com/open-learners/studytracker/issues/142',
    created_at: '2026-01-15T12:34:56Z',
    comments: 3,
    ...overrides,
  };
}

// Pull requests appear in the issues endpoint too. GitHub marks them with an
// extra "pull_request" object.
function sampleApiPullRequest(overrides = {}) {
  return sampleApiIssue({
    number: 143,
    title: 'Fix typo in README',
    html_url: 'https://github.com/open-learners/studytracker/pull/143',
    pull_request: {
      url: 'https://api.github.com/repos/open-learners/studytracker/pulls/143',
    },
    ...overrides,
  });
}

// The exact request addresses fetchBeginnerIssues() should use.
const GOOD_FIRST_URL =
  'https://api.github.com/repos/open-learners/studytracker/issues?state=open&labels=good+first+issue&per_page=30';
const HELP_WANTED_URL =
  'https://api.github.com/repos/open-learners/studytracker/issues?state=open&labels=help+wanted&per_page=30';

// The clean issue we expect for sampleApiIssue().
const expectedCleanIssue = {
  number: 142,
  title: 'Add a dark mode toggle to the settings page',
  description: [
    'What would you like?',
    '',
    'Add a dark mode toggle so people can use the app at night. See the design notes for colours.',
    '',
    'Remember the choice',
    'Use the system setting by default',
  ].join('\n'),
  labels: ['good first issue', 'enhancement'],
  htmlUrl: 'https://github.com/open-learners/studytracker/issues/142',
  createdAt: '2026-01-15T12:34:56Z',
  comments: 3,
};

// ---------- Successful responses ----------

describe('fetchRepository - successful responses', () => {
  it('calls the correct GitHub API address and returns clean repository data', async () => {
    const { fetchImpl, calls } = makeFetch(() => fakeResponse(sampleApiRepo()));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    // deepEqual checks the exact shape: only the seven clean fields come back.
    assert.deepEqual(result, expectedReact);

    // The request went to the right address, with the headers GitHub expects.
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.github.com/repos/facebook/react');
    assert.equal(calls[0].options.headers.Accept, 'application/vnd.github+json');
    assert.equal(calls[0].options.headers['User-Agent'], 'ContributeGuide');
    assert.equal(calls[0].options.headers['X-GitHub-Api-Version'], '2022-11-28');
    assert.ok(calls[0].options.signal instanceof AbortSignal);
  });

  it('accepts links with www, no https, a trailing slash, and .git', async () => {
    const vscode = sampleApiRepo({
      name: 'vscode',
      full_name: 'microsoft/vscode',
      description: 'Visual Studio Code.',
      stargazers_count: 160000,
      language: 'TypeScript',
      html_url: 'https://github.com/microsoft/vscode',
    });
    const { fetchImpl, calls } = makeFetch(() => fakeResponse(vscode));

    const result = await fetchRepository('www.github.com/microsoft/vscode.git/', { fetchImpl });

    assert.equal(result.ok, true);
    assert.equal(result.repo.fullName, 'microsoft/vscode');
    assert.equal(result.repo.stars, 160000);
    assert.equal(result.repo.language, 'TypeScript');
    assert.equal(calls[0].url, 'https://api.github.com/repos/microsoft/vscode');
  });

  it('uses the canonical name and URL that GitHub returns', async () => {
    // GitHub follows renamed repositories and answers with the new location.
    const renamed = sampleApiRepo({
      name: 'new-name',
      full_name: 'new-owner/new-name',
      html_url: 'https://github.com/new-owner/new-name',
    });
    const { fetchImpl, calls } = makeFetch(() => fakeResponse(renamed));

    const result = await fetchRepository('https://github.com/old-owner/old-name', { fetchImpl });

    assert.equal(calls[0].url, 'https://api.github.com/repos/old-owner/old-name');
    assert.equal(result.repo.name, 'new-name');
    assert.equal(result.repo.fullName, 'new-owner/new-name');
    assert.equal(result.repo.htmlUrl, 'https://github.com/new-owner/new-name');
  });
});

// ---------- Missing optional fields ----------

describe('fetchRepository - missing optional fields', () => {
  it('uses friendly defaults when GitHub returns null for optional fields', async () => {
    const sparse = sampleApiRepo({
      description: null,
      language: null,
      license: null,
      stargazers_count: 0,
    });
    const { fetchImpl } = makeFetch(() => fakeResponse(sparse));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.deepEqual(result.repo, {
      name: 'react',
      fullName: 'facebook/react',
      description: 'No description provided.',
      stars: 0,
      language: 'Not specified',
      license: 'No license specified',
      htmlUrl: 'https://github.com/facebook/react',
    });
  });

  it('uses friendly defaults when optional fields are missing entirely', async () => {
    // Only the required identity fields are present.
    const minimal = {
      name: 'react',
      full_name: 'facebook/react',
      html_url: 'https://github.com/facebook/react',
    };
    const { fetchImpl } = makeFetch(() => fakeResponse(minimal));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, true);
    assert.equal(result.repo.description, 'No description provided.');
    assert.equal(result.repo.stars, 0);
    assert.equal(result.repo.language, 'Not specified');
    assert.equal(result.repo.license, 'No license specified');
  });

  it('treats a blank description (spaces only) as missing', async () => {
    const blank = sampleApiRepo({ description: '   ' });
    const { fetchImpl } = makeFetch(() => fakeResponse(blank));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.repo.description, 'No description provided.');
  });

  it('falls back to the input owner and repo when the response body is empty', async () => {
    const { fetchImpl } = makeFetch(() => fakeResponse(null));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.deepEqual(result.repo, {
      name: 'react',
      fullName: 'facebook/react',
      description: 'No description provided.',
      stars: 0,
      language: 'Not specified',
      license: 'No license specified',
      htmlUrl: 'https://github.com/facebook/react',
    });
  });
});

// ---------- Invalid repository links ----------

describe('fetchRepository - invalid repository links', () => {
  const invalidLinks = [
    { label: 'an empty link', link: '', pattern: /paste a github repository link/i },
    { label: 'plain text', link: 'not a link', pattern: /valid link/i },
    { label: 'a profile link', link: 'https://github.com/facebook', pattern: /profile/i },
    { label: 'an issue link', link: 'https://github.com/facebook/react/issues/1', pattern: /inside a repository/i },
    { label: 'a link from another website', link: 'https://gitlab.com/facebook/react', pattern: /not from github/i },
  ];

  for (const { label, link, pattern } of invalidLinks) {
    it(`rejects ${label} without calling fetch`, async () => {
      const { fetchImpl, calls } = makeFetch(() => {
        throw new Error('fetch should not be called for an invalid link');
      });

      const result = await fetchRepository(link, { fetchImpl });

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'invalid_url');
      assert.match(result.error, pattern);
      assert.equal(result.repo, undefined);
      assert.equal(calls.length, 0);
    });
  }
});

// ---------- GitHub error status codes ----------

describe('fetchRepository - GitHub error responses', () => {
  // An error response whose JSON must never be read by our code.
  function errorResponse(status) {
    return {
      ok: false,
      status,
      json: async () => {
        throw new Error('json() should not be called for an error status');
      },
    };
  }

  it('explains a 404 as "not found or private"', async () => {
    const { fetchImpl } = makeFetch(() => errorResponse(404));

    const result = await fetchRepository('https://github.com/facebook/does-not-exist', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'not_found');
    assert.match(result.error, /couldn't find that repository/i);
    assert.match(result.error, /private/i);
    assert.equal(result.repo, undefined);
  });

  it('explains a 403 as a GitHub rate limit', async () => {
    const { fetchImpl } = makeFetch(() => errorResponse(403));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'rate_limit');
    assert.match(result.error, /limiting how many requests/i);
  });

  it('explains a 429 as a GitHub rate limit', async () => {
    const { fetchImpl } = makeFetch(() => errorResponse(429));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'rate_limit');
    assert.match(result.error, /limiting how many requests/i);
  });

  for (const status of [500, 502, 503, 504]) {
    it(`explains a ${status} server error as GitHub being temporarily unavailable`, async () => {
      const { fetchImpl } = makeFetch(() => errorResponse(status));

      const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'github_unavailable');
      assert.match(result.error, /having trouble right now/i);
    });
  }

  it('treats any other unexpected error status as GitHub being unavailable', async () => {
    const { fetchImpl } = makeFetch(() => errorResponse(418));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'github_unavailable');
    assert.match(result.error, /having trouble right now/i);
  });
});

// ---------- Network failures, timeouts, and odd responses ----------

describe('fetchRepository - network failures and timeouts', () => {
  it('explains a connection failure in plain language', async () => {
    const { fetchImpl } = makeFetch(() => {
      throw new TypeError('fetch failed'); // what Node's fetch throws when offline
    });

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'network_error');
    assert.match(result.error, /could not connect to github/i);
    assert.match(result.error, /internet connection/i);
  });

  it('stops waiting and returns a timeout message when GitHub hangs', async () => {
    // This fake request never answers on its own. It only ends when the
    // timeout signal we passed in is aborted.
    const { fetchImpl, calls } = makeFetch(
      (url, options) =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        })
    );

    const result = await fetchRepository('https://github.com/facebook/react', {
      fetchImpl,
      timeoutMs: 25, // wait only 25 milliseconds so the test is fast
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.signal.aborted, true);
  });

  it('aborts an active fetch when the outer analysis signal is aborted', async () => {
    const outer = new AbortController();
    const { fetchImpl, calls } = makeFetch(
      (url, options) =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        })
    );

    const pending = fetchRepository('https://github.com/facebook/react', {
      fetchImpl,
      signal: outer.signal,
    });
    await Promise.resolve();
    assert.equal(calls.length, 1);
    outer.abort();
    const result = await pending;

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
    assert.equal(calls[0].options.signal.aborted, true);
  });

  it('keeps the individual request timeout when an outer signal is supplied', async () => {
    const outer = new AbortController();
    const { fetchImpl, calls } = makeFetch(
      (url, options) =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        })
    );

    const result = await fetchRepository('https://github.com/facebook/react', {
      fetchImpl,
      timeoutMs: 25,
      signal: outer.signal,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.signal.aborted, true);
    assert.equal(outer.signal.aborted, false);
  });

  it('does not start a fetch when the outer signal is already aborted', async () => {
    const outer = new AbortController();
    outer.abort();
    const { fetchImpl, calls } = makeFetch(() => {
      throw new Error('fetch should not be called after cancellation');
    });

    const result = await fetchRepository('https://github.com/facebook/react', {
      fetchImpl,
      signal: outer.signal,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.equal(calls.length, 0);
  });

  it('cleans up the timeout timer and outer abort listener after success and failure', async () => {
    const successOuter = new AbortController();
    const successFetch = makeFetch(() => fakeResponse(sampleApiRepo()));
    const success = await fetchRepository('https://github.com/facebook/react', {
      fetchImpl: successFetch.fetchImpl,
      timeoutMs: 25,
      signal: successOuter.signal,
    });

    assert.equal(success.ok, true);
    const successSignal = successFetch.calls[0].options.signal;
    assert.equal(successSignal.aborted, false);

    const failureOuter = new AbortController();
    const failureFetch = makeFetch(() => fakeResponse({ message: 'error' }, 500));
    const failure = await fetchRepository('https://github.com/facebook/react', {
      fetchImpl: failureFetch.fetchImpl,
      timeoutMs: 25,
      signal: failureOuter.signal,
    });

    assert.equal(failure.ok, false);
    const failureSignal = failureFetch.calls[0].options.signal;
    assert.equal(failureSignal.aborted, false);

    // Wait past both timers, then abort both outer controllers. If the timers
    // or abort listeners were still attached, these signals would abort.
    await new Promise((resolve) => setTimeout(resolve, 50));
    successOuter.abort();
    failureOuter.abort();
    assert.equal(successSignal.aborted, false);
    assert.equal(failureSignal.aborted, false);
  });

  it('recognises the TimeoutError that fetch throws after a timeout', async () => {
    const timeoutError = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const { fetchImpl } = makeFetch(() => {
      throw timeoutError;
    });

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
  });

  it('also reports a timeout when GitHub stalls while sending the body', async () => {
    // Headers arrived fine (status 200), but reading the JSON never finishes
    // before the timeout signal fires.
    const { fetchImpl } = makeFetch((url, options) => ({
      ok: true,
      status: 200,
      json: () =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        }),
    }));

    const result = await fetchRepository('https://github.com/facebook/react', {
      fetchImpl,
      timeoutMs: 25,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
  });

  it('explains a response that is not valid JSON', async () => {
    const { fetchImpl } = makeFetch(() => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    }));

    const result = await fetchRepository('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'unexpected_response');
    assert.match(result.error, /unexpected response/i);
  });
});

// ============================================================================
// Documentation Reader tests: README and CONTRIBUTING
// ============================================================================

describe('fetchReadme - found README', () => {
  it('calls /readme, decodes wrapped Base64, and cleans Markdown into a preview', async () => {
    const markdown = [
      '# React',
      '',
      'React is a **JavaScript** library for building user interfaces.',
      '',
      'Read the [docs](https://react.dev) or run `npm install`.',
      '',
      '![Build badge](https://example.com/badge.svg)',
      '',
      '## Contributing',
      '',
      '- Look for *good first issue* labels.',
      '- Read __CONTRIBUTING.md__.',
    ].join('\n');

    const { fetchImpl, calls } = makeFetch(() =>
      fakeResponse(sampleApiFile({ content: wrapBase64(markdown) }))
    );

    const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

    assert.deepEqual(result, {
      ok: true,
      document: {
        found: true,
        name: 'README.md',
        path: 'README.md',
        preview: [
          'React',
          '',
          'React is a JavaScript library for building user interfaces.',
          '',
          'Read the docs or run npm install.',
          '',
          'Contributing',
          '',
          'Look for good first issue labels.',
          'Read CONTRIBUTING.md.',
        ].join('\n'),
        htmlUrl: 'https://github.com/facebook/react/blob/main/README.md',
      },
    });

    // It asked GitHub's special README endpoint, with the usual headers.
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.github.com/repos/facebook/react/readme');
    assert.equal(calls[0].options.headers.Accept, 'application/vnd.github+json');
    assert.equal(calls[0].options.headers['User-Agent'], 'ContributeGuide');
    assert.equal(calls[0].options.headers['X-GitHub-Api-Version'], '2022-11-28');
    assert.ok(calls[0].options.signal instanceof AbortSignal);
  });

  it('decodes accents, non-Latin text, and emoji correctly as UTF-8', async () => {
    const markdown = '# Café ☕\n\nContributors: Zoë, 李雷, and Ana 🚀.';
    const { fetchImpl } = makeFetch(() =>
      fakeResponse(sampleApiFile({ content: toBase64(markdown) }))
    );

    const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, true);
    assert.equal(result.document.preview, 'Café ☕\n\nContributors: Zoë, 李雷, and Ana 🚀.');
  });

  it('cuts a long README to about 1,000 readable characters without breaking a word', async () => {
    const sentence =
      'Contributors can pick a beginner issue and ask questions in the discussion thread. ';
    const markdown = `# Long guide\n\n${sentence.repeat(40)}`;
    const { fetchImpl } = makeFetch(() =>
      fakeResponse(sampleApiFile({ content: toBase64(markdown) }))
    );

    const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

    const { preview } = result.document;
    assert.ok(preview.length <= 1000, `Preview was ${preview.length} characters`);
    assert.ok(preview.length > 850, `Preview was unexpectedly short: ${preview.length}`);
    assert.ok(preview.endsWith('…'), 'A shortened preview must end with an ellipsis');
    assert.ok(!preview.startsWith('#'), 'The heading marker should be removed');
    assert.ok(!preview.includes('  '), 'Repeated spaces should be tidied');

    // Every word kept before the "…" must be a complete word from the README.
    const allowedWords = new Set(['Long', 'guide', ...`${sentence} `.trim().split(/\s+/)]);
    const keptWords = preview.slice(0, -1).trim().split(/\s+/);
    for (const word of keptWords) {
      assert.ok(allowedWords.has(word), `Preview cut a word in half: "${word}"`);
    }
  });

  it('falls back to useful names and a file URL when metadata is missing', async () => {
    const file = sampleApiFile({
      name: null,
      path: '.github/README.md',
      html_url: null,
      content: toBase64('# Hello\n\nWorld.'),
    });
    const { fetchImpl } = makeFetch(() => fakeResponse(file));

    const result = await fetchReadme('www.github.com/facebook/react.git/', { fetchImpl });

    assert.deepEqual(result.document, {
      found: true,
      name: 'README.md',
      path: '.github/README.md',
      preview: 'Hello\n\nWorld.',
      htmlUrl: 'https://github.com/facebook/react/blob/HEAD/.github/README.md',
    });
  });
});

describe('fetchReadme - missing README', () => {
  it('returns a friendly not-found result instead of an error when GitHub answers 404', async () => {
    const { fetchImpl, calls } = makeFetch(() => fakeResponse({ message: 'Not Found' }, 404));

    const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

    assert.deepEqual(
      result,
      missingDoc('README', 'No README file was found in this repository.')
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.github.com/repos/facebook/react/readme');
  });
});

describe('fetchReadme - invalid Base64 and unexpected responses', () => {
  const badBase64Values = ['@@@not-base64@@@', 'abc', 'ab=c', 'A===', '===='];

  for (const badValue of badBase64Values) {
    it(`rejects invalid Base64 content: ${JSON.stringify(badValue)}`, async () => {
      const { fetchImpl } = makeFetch(() =>
        fakeResponse(sampleApiFile({ content: badValue }))
      );

      const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'unexpected_response');
      assert.match(result.error, /unexpected response/i);
      assert.equal(result.document, undefined);
    });
  }

  const unexpectedBodies = [
    ['a different encoding', sampleApiFile({ encoding: 'utf-8' })],
    ['no encoding field', sampleApiFile({ encoding: undefined })],
    ['no content field', sampleApiFile({ content: undefined })],
    ['a non-text content field', sampleApiFile({ content: 12345 })],
    ['a directory listing (array)', [{ name: 'README.md', type: 'file' }]],
    ['an empty body', null],
  ];

  for (const [label, body] of unexpectedBodies) {
    it(`rejects a response containing ${label}`, async () => {
      const { fetchImpl } = makeFetch(() => fakeResponse(body));

      const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'unexpected_response');
      assert.match(result.error, /unexpected response/i);
      assert.equal(result.document, undefined);
    });
  }

  it('rejects a 200 response whose body is not valid JSON', async () => {
    const { fetchImpl } = makeFetch(() => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    }));

    const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'unexpected_response');
    assert.match(result.error, /unexpected response/i);
  });
});

describe('fetchContributing - supported locations', () => {
  for (const [index, location] of CONTRIBUTING_LOCATIONS.entries()) {
    it(`finds CONTRIBUTING at ${location}`, async () => {
      const markdown = `# Contributing\n\nThanks for helping with **${location}**.`;
      const expectedName = location.split('/').pop();
      const expectedFileUrl = `https://github.com/facebook/react/blob/main/${location}`;
      const targetUrl = `https://api.github.com/repos/facebook/react/contents/${location}`;

      // Earlier locations answer 404. The chosen location answers with a file,
      // and any location after it should never be requested.
      const { fetchImpl, calls } = makeFetch((url) => {
        if (url === targetUrl) {
          return fakeResponse(
            sampleApiFile({
              name: expectedName,
              path: location,
              html_url: expectedFileUrl,
              content: wrapBase64(markdown),
            })
          );
        }
        return fakeResponse({ message: 'Not Found' }, 404);
      });

      const result = await fetchContributing('https://github.com/facebook/react', {
        fetchImpl,
      });

      assert.deepEqual(result, {
        ok: true,
        document: {
          found: true,
          name: expectedName,
          path: location,
          preview: `Contributing\n\nThanks for helping with ${location}.`,
          htmlUrl: expectedFileUrl,
        },
      });

      const expectedUrls = CONTRIBUTING_LOCATIONS.slice(0, index + 1).map(
        (triedLocation) =>
          `https://api.github.com/repos/facebook/react/contents/${triedLocation}`
      );
      assert.deepEqual(
        calls.map((call) => call.url),
        expectedUrls
      );
      assert.equal(calls.at(-1).options.headers.Accept, 'application/vnd.github+json');
      assert.ok(calls.at(-1).options.signal instanceof AbortSignal);
    });
  }
});

describe('fetchContributing - missing or malformed CONTRIBUTING', () => {
  it('checks all six locations in order, then returns a friendly not-found result', async () => {
    const { fetchImpl, calls } = makeFetch(() => fakeResponse({ message: 'Not Found' }, 404));

    const result = await fetchContributing('https://github.com/facebook/react', { fetchImpl });

    assert.deepEqual(
      result,
      missingDoc(
        'CONTRIBUTING',
        'No CONTRIBUTING file was found in the usual locations.'
      )
    );
    assert.deepEqual(
      calls.map((call) => call.url),
      CONTRIBUTING_LOCATIONS.map(
        (location) => `https://api.github.com/repos/facebook/react/contents/${location}`
      )
    );
  });

  it('reports an unexpected response if the found file is not valid Base64', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url.endsWith('/contents/CONTRIBUTING.md')) {
        return fakeResponse(
          sampleApiFile({
            name: 'CONTRIBUTING.md',
            path: 'CONTRIBUTING.md',
            content: 'not valid base64!!!',
          })
        );
      }
      throw new Error('Later locations should not be requested after a malformed file');
    });

    const result = await fetchContributing('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'unexpected_response');
    assert.match(result.error, /unexpected response/i);
    assert.equal(calls.length, 1);
  });
});

describe('fetchDocumentation - README and CONTRIBUTING together', () => {
  const readmeMarkdown = '# Demo\n\nA **small** demo project.';
  const contributingMarkdown = '# Contributing\n\nPlease be kind and ask questions.';
  const contributingUrl = 'https://github.com/facebook/react/blob/main/CONTRIBUTING.md';

  function contributingFile() {
    return sampleApiFile({
      name: 'CONTRIBUTING.md',
      path: 'CONTRIBUTING.md',
      html_url: contributingUrl,
      content: toBase64(contributingMarkdown),
    });
  }

  it('returns both documents when README and CONTRIBUTING are found', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url.endsWith('/readme')) {
        return fakeResponse(sampleApiFile({ content: toBase64(readmeMarkdown) }));
      }
      if (url.endsWith('/contents/CONTRIBUTING.md')) {
        return fakeResponse(contributingFile());
      }
      return fakeResponse({ message: 'Not Found' }, 404);
    });

    const result = await fetchDocumentation('https://github.com/facebook/react', {
      fetchImpl,
    });

    assert.deepEqual(result, {
      ok: true,
      readme: {
        found: true,
        name: 'README.md',
        path: 'README.md',
        preview: 'Demo\n\nA small demo project.',
        htmlUrl: 'https://github.com/facebook/react/blob/main/README.md',
      },
      contributing: {
        found: true,
        name: 'CONTRIBUTING.md',
        path: 'CONTRIBUTING.md',
        preview: 'Contributing\n\nPlease be kind and ask questions.',
        htmlUrl: contributingUrl,
      },
    });
    assert.deepEqual(
      calls.map((call) => call.url),
      [
        'https://api.github.com/repos/facebook/react/readme',
        'https://api.github.com/repos/facebook/react/contents/CONTRIBUTING.md',
      ]
    );
  });

  it('still finds CONTRIBUTING when the README is missing', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url.endsWith('/contents/docs/CONTRIBUTING.md')) {
        return fakeResponse(contributingFile());
      }
      return fakeResponse({ message: 'Not Found' }, 404);
    });

    const result = await fetchDocumentation('https://github.com/facebook/react', {
      fetchImpl,
    });

    assert.equal(result.ok, true);
    assert.deepEqual(
      result.readme,
      missingDoc('README', 'No README file was found in this repository.').document
    );
    assert.equal(result.contributing.found, true);
    assert.equal(result.contributing.path, 'CONTRIBUTING.md');

    // /readme, then CONTRIBUTING.md and .github/CONTRIBUTING.md (404), then docs.
    assert.equal(calls.length, 4);
    assert.equal(calls[0].url, 'https://api.github.com/repos/facebook/react/readme');
    assert.equal(
      calls[3].url,
      'https://api.github.com/repos/facebook/react/contents/docs/CONTRIBUTING.md'
    );
  });

  it('still returns the README when CONTRIBUTING is missing', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url.endsWith('/readme')) {
        return fakeResponse(sampleApiFile({ content: toBase64(readmeMarkdown) }));
      }
      return fakeResponse({ message: 'Not Found' }, 404);
    });

    const result = await fetchDocumentation('https://github.com/facebook/react', {
      fetchImpl,
    });

    assert.equal(result.ok, true);
    assert.equal(result.readme.found, true);
    assert.deepEqual(
      result.contributing,
      missingDoc(
        'CONTRIBUTING',
        'No CONTRIBUTING file was found in the usual locations.'
      ).document
    );
    // One README request plus all six CONTRIBUTING locations.
    assert.equal(calls.length, 7);
  });
});

describe('documentation functions - invalid repository links', () => {
  const docFunctions = [
    ['fetchReadme', fetchReadme],
    ['fetchContributing', fetchContributing],
    ['fetchDocumentation', fetchDocumentation],
  ];

  for (const [name, fn] of docFunctions) {
    it(`${name} rejects a profile link without calling fetch`, async () => {
      const { fetchImpl, calls } = makeFetch(() => {
        throw new Error('fetch should not be called for an invalid link');
      });

      const result = await fn('https://github.com/facebook', { fetchImpl });

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'invalid_url');
      assert.match(result.error, /profile/i);
      assert.equal(calls.length, 0);
    });
  }
});

describe('fetchReadme - API, network, and timeout errors', () => {
  // An error response whose JSON must never be read by our code.
  function errorResponse(status) {
    return {
      ok: false,
      status,
      json: async () => {
        throw new Error('json() should not be called for an error status');
      },
    };
  }

  for (const status of [403, 429]) {
    it(`treats ${status} as a GitHub rate limit`, async () => {
      const { fetchImpl, calls } = makeFetch(() => errorResponse(status));

      const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'rate_limit');
      assert.match(result.error, /limiting how many requests/i);
      assert.equal(result.document, undefined);
      assert.equal(calls.length, 1);
    });
  }

  for (const status of [500, 502, 503, 504]) {
    it(`treats ${status} as GitHub being temporarily unavailable`, async () => {
      const { fetchImpl, calls } = makeFetch(() => errorResponse(status));

      const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'github_unavailable');
      assert.match(result.error, /having trouble right now/i);
      assert.equal(result.document, undefined);
      assert.equal(calls.length, 1);
    });
  }

  it('explains a connection failure in plain language', async () => {
    const { fetchImpl } = makeFetch(() => {
      throw new TypeError('fetch failed');
    });

    const result = await fetchReadme('https://github.com/facebook/react', { fetchImpl });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'network_error');
    assert.match(result.error, /could not connect to github/i);
    assert.match(result.error, /internet connection/i);
  });

  it('stops waiting and returns a timeout message when the request hangs', async () => {
    const { fetchImpl, calls } = makeFetch(
      (url, options) =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        })
    );

    const result = await fetchReadme('https://github.com/facebook/react', {
      fetchImpl,
      timeoutMs: 25,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.signal.aborted, true);
  });

  it('also reports a timeout when GitHub stalls while sending the file body', async () => {
    const { fetchImpl } = makeFetch((url, options) => ({
      ok: true,
      status: 200,
      json: () =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        }),
    }));

    const result = await fetchReadme('https://github.com/facebook/react', {
      fetchImpl,
      timeoutMs: 25,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
  });
});

describe('fetchContributing - API, network, and timeout errors', () => {
  function errorResponse(status) {
    return {
      ok: false,
      status,
      json: async () => {
        throw new Error('json() should not be called for an error status');
      },
    };
  }

  it('stops searching and reports a rate limit when GitHub answers 403', async () => {
    const { fetchImpl, calls } = makeFetch(() => errorResponse(403));

    const result = await fetchContributing('https://github.com/facebook/react', {
      fetchImpl,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'rate_limit');
    assert.match(result.error, /limiting how many requests/i);
    assert.equal(result.document, undefined);
    // It should not keep trying the other five locations after a rate limit.
    assert.equal(calls.length, 1);
  });

  it('stops searching and reports GitHub as unavailable after a 503', async () => {
    let requestNumber = 0;
    const { fetchImpl, calls } = makeFetch(() => {
      requestNumber += 1;
      // First two locations are missing, the third hits a server error.
      return requestNumber <= 2 ? errorResponse(404) : errorResponse(503);
    });

    const result = await fetchContributing('https://github.com/facebook/react', {
      fetchImpl,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'github_unavailable');
    assert.match(result.error, /having trouble right now/i);
    assert.equal(calls.length, 3);
    assert.equal(
      calls[2].url,
      'https://api.github.com/repos/facebook/react/contents/docs/CONTRIBUTING.md'
    );
  });

  it('explains a connection failure in plain language', async () => {
    const { fetchImpl, calls } = makeFetch(() => {
      throw new TypeError('fetch failed');
    });

    const result = await fetchContributing('https://github.com/facebook/react', {
      fetchImpl,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'network_error');
    assert.match(result.error, /could not connect to github/i);
    assert.equal(calls.length, 1);
  });

  it('stops searching and reports a timeout when a request hangs', async () => {
    const { fetchImpl, calls } = makeFetch(
      (url, options) =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        })
    );

    const result = await fetchContributing('https://github.com/facebook/react', {
      fetchImpl,
      timeoutMs: 25,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.signal.aborted, true);
  });
});

describe('fetchDocumentation - errors', () => {
  it('returns a README failure without trying CONTRIBUTING', async () => {
    const { fetchImpl, calls } = makeFetch(() => ({
      ok: false,
      status: 403,
      json: async () => {
        throw new Error('json() should not be called for an error status');
      },
    }));

    const result = await fetchDocumentation('https://github.com/facebook/react', {
      fetchImpl,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'rate_limit');
    assert.match(result.error, /limiting how many requests/i);
    assert.equal(result.readme, undefined);
    assert.equal(result.contributing, undefined);
    assert.equal(calls.length, 1);
  });

  it('returns a CONTRIBUTING failure after the README was found', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url.endsWith('/readme')) {
        return fakeResponse(sampleApiFile());
      }
      return {
        ok: false,
        status: 503,
        json: async () => {
          throw new Error('json() should not be called for an error status');
        },
      };
    });

    const result = await fetchDocumentation('https://github.com/facebook/react', {
      fetchImpl,
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'github_unavailable');
    assert.match(result.error, /having trouble right now/i);
    assert.equal(result.readme, undefined);
    assert.equal(result.contributing, undefined);
    // The README request, then the first CONTRIBUTING location that failed.
    assert.equal(calls.length, 2);
  });
});

// ============================================================================
// Beginner Issue Finder tests
// ============================================================================

describe('fetchBeginnerIssues - good first issue results', () => {
  it('requests open good first issues and returns clean issue data', async () => {
    const { fetchImpl, calls } = makeFetch(() => fakeResponse([sampleApiIssue()]));

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.deepEqual(result, {
      ok: true,
      labelUsed: 'good first issue',
      issues: [expectedCleanIssue],
    });

    // One request only: /issues with state, labels, and per_page parameters.
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, GOOD_FIRST_URL);

    const params = new URL(calls[0].url).searchParams;
    assert.equal(params.get('state'), 'open');
    assert.equal(params.get('labels'), 'good first issue');
    assert.equal(params.get('per_page'), '30');

    // The shared GitHub request settings were used.
    assert.equal(calls[0].options.headers.Accept, 'application/vnd.github+json');
    assert.equal(calls[0].options.headers['User-Agent'], 'ContributeGuide');
    assert.equal(calls[0].options.headers['X-GitHub-Api-Version'], '2022-11-28');
    assert.ok(calls[0].options.signal instanceof AbortSignal);
  });

  it('does not request help wanted when good first issues are found', async () => {
    const secondIssue = sampleApiIssue({
      number: 151,
      title: 'Add a sample weekly study schedule to the README',
      html_url: 'https://github.com/open-learners/studytracker/issues/151',
      labels: [{ name: 'good first issue' }, { name: 'documentation' }],
    });
    const { fetchImpl, calls } = makeFetch(() =>
      fakeResponse([sampleApiIssue(), secondIssue])
    );

    // A link without https:// still works; it is validated by parseRepoUrl.
    const result = await fetchBeginnerIssues('github.com/open-learners/studytracker', {
      fetchImpl,
    });

    assert.equal(result.ok, true);
    assert.equal(result.labelUsed, 'good first issue');
    assert.equal(result.issues.length, 2);
    // The "help wanted" fallback must not be requested.
    assert.deepEqual(
      calls.map((call) => call.url),
      [GOOD_FIRST_URL]
    );
  });

  it('excludes pull requests returned by the issues endpoint', async () => {
    const secondIssue = sampleApiIssue({
      number: 128,
      title: 'Fix broken links in the Getting Started guide',
      html_url: 'https://github.com/open-learners/studytracker/issues/128',
      comments: 1,
      labels: [{ name: 'good first issue' }, { name: 'documentation' }],
    });
    const { fetchImpl, calls } = makeFetch(() =>
      fakeResponse([sampleApiIssue(), sampleApiPullRequest(), secondIssue])
    );

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.equal(result.ok, true);
    assert.equal(result.labelUsed, 'good first issue');
    // 142 and 128 are real issues. 143 is the pull request and must be gone.
    assert.deepEqual(
      result.issues.map((issue) => issue.number),
      [142, 128]
    );
    assert.ok(!result.issues.some((issue) => issue.number === 143));
    assert.equal(calls.length, 1);
  });

  it('shortens long issue descriptions to about 250 characters without breaking words', async () => {
    const sentence =
      'Please describe the problem clearly and add screenshots when helpful for maintainers. ';
    const body = `**Summary**\n\n${sentence.repeat(10)}`;
    const { fetchImpl } = makeFetch(() =>
      fakeResponse([sampleApiIssue({ body })])
    );

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    const { description } = result.issues[0];
    assert.ok(description.length <= 250, `Description was ${description.length} characters`);
    assert.ok(
      description.length > 180,
      `Description was unexpectedly short: ${description.length}`
    );
    assert.ok(description.endsWith('…'), 'A shortened description must end with an ellipsis');
    assert.ok(description.startsWith('Summary\n\nPlease describe'));
    assert.ok(!description.includes('**'), 'Markdown bold markers should be removed');

    // Every word kept before the "…" must be a complete word from the body.
    const allowedWords = new Set(['Summary', ...`${sentence} `.trim().split(/\s+/)]);
    for (const word of description.slice(0, -1).trim().split(/\s+/)) {
      assert.ok(allowedWords.has(word), `Description cut a word in half: "${word}"`);
    }
  });

  it('uses a friendly fallback for an empty description and default comment count', async () => {
    const nullBody = sampleApiIssue({ body: null, comments: undefined });
    const blankBody = sampleApiIssue({ body: '   \n  ', comments: 0 });

    for (const apiIssue of [nullBody, blankBody]) {
      const { fetchImpl } = makeFetch(() => fakeResponse([apiIssue]));
      const result = await fetchBeginnerIssues(
        'https://github.com/open-learners/studytracker',
        { fetchImpl }
      );

      assert.equal(result.ok, true);
      assert.equal(result.issues[0].description, 'No description provided.');
      assert.equal(result.issues[0].comments, 0);
    }
  });
});

describe('fetchBeginnerIssues - help wanted fallback', () => {
  const helpWantedIssue = sampleApiIssue({
    number: 205,
    title: 'Improve keyboard navigation in the calendar',
    body: 'Some buttons cannot be reached with the Tab key.',
    labels: [
      { name: 'help wanted', color: '008672' },
      { name: 'accessibility', color: 'fbca04' },
    ],
    html_url: 'https://github.com/open-learners/studytracker/issues/205',
    created_at: '2026-02-02T09:00:00Z',
    comments: 2,
  });

  const expectedHelpWantedIssue = {
    number: 205,
    title: 'Improve keyboard navigation in the calendar',
    description: 'Some buttons cannot be reached with the Tab key.',
    labels: ['help wanted', 'accessibility'],
    htmlUrl: 'https://github.com/open-learners/studytracker/issues/205',
    createdAt: '2026-02-02T09:00:00Z',
    comments: 2,
  };

  it('asks for help wanted when good first issue returns an empty list', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url === GOOD_FIRST_URL) {
        return fakeResponse([]);
      }
      if (url === HELP_WANTED_URL) {
        return fakeResponse([helpWantedIssue]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.deepEqual(result, {
      ok: true,
      labelUsed: 'help wanted',
      issues: [expectedHelpWantedIssue],
    });

    // First "good first issue", then "help wanted" with the same parameters.
    assert.deepEqual(
      calls.map((call) => call.url),
      [GOOD_FIRST_URL, HELP_WANTED_URL]
    );
    const fallbackParams = new URL(calls[1].url).searchParams;
    assert.equal(fallbackParams.get('state'), 'open');
    assert.equal(fallbackParams.get('labels'), 'help wanted');
    assert.equal(fallbackParams.get('per_page'), '30');
  });

  it('also falls back when good first issue returns only pull requests', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url === GOOD_FIRST_URL) {
        // A PR is not a suitable beginner issue, so the list is empty after
        // pull requests are removed.
        return fakeResponse([sampleApiPullRequest()]);
      }
      if (url === HELP_WANTED_URL) {
        return fakeResponse([helpWantedIssue]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.equal(result.ok, true);
    assert.equal(result.labelUsed, 'help wanted');
    assert.deepEqual(
      result.issues.map((issue) => issue.number),
      [205]
    );
    assert.deepEqual(
      calls.map((call) => call.url),
      [GOOD_FIRST_URL, HELP_WANTED_URL]
    );
  });

  it('excludes pull requests from help wanted results too', async () => {
    const { fetchImpl } = makeFetch((url) => {
      if (url === GOOD_FIRST_URL) {
        return fakeResponse([]);
      }
      if (url === HELP_WANTED_URL) {
        return fakeResponse([sampleApiPullRequest(), helpWantedIssue]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.equal(result.ok, true);
    assert.equal(result.labelUsed, 'help wanted');
    assert.deepEqual(
      result.issues.map((issue) => issue.number),
      [205]
    );
  });

  it('returns a friendly empty result when both labels have no issues', async () => {
    const { fetchImpl, calls } = makeFetch(() => fakeResponse([]));

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.deepEqual(result, {
      ok: true,
      labelUsed: null,
      issues: [],
      message:
        'No open issues labeled "good first issue" or "help wanted" were found right now.',
    });
    assert.deepEqual(
      calls.map((call) => call.url),
      [GOOD_FIRST_URL, HELP_WANTED_URL]
    );
  });

  it('returns the empty result when both labels only return pull requests', async () => {
    const { fetchImpl, calls } = makeFetch(() =>
      fakeResponse([sampleApiPullRequest()])
    );

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.equal(result.ok, true);
    assert.equal(result.labelUsed, null);
    assert.deepEqual(result.issues, []);
    assert.match(result.message, /no open issues labeled/i);
    assert.equal(calls.length, 2);
  });
});

describe('fetchBeginnerIssues - invalid repository links', () => {
  const invalidLinks = [
    { label: 'an empty link', link: '', pattern: /paste a github repository link/i },
    { label: 'plain text', link: 'not a link', pattern: /valid link/i },
    { label: 'a profile link', link: 'https://github.com/facebook', pattern: /profile/i },
    {
      label: 'an issue link',
      link: 'https://github.com/facebook/react/issues/1',
      pattern: /inside a repository/i,
    },
    {
      label: 'a link from another website',
      link: 'https://gitlab.com/facebook/react',
      pattern: /not from github/i,
    },
  ];

  for (const { label, link, pattern } of invalidLinks) {
    it(`rejects ${label} without calling fetch`, async () => {
      const { fetchImpl, calls } = makeFetch(() => {
        throw new Error('fetch should not be called for an invalid link');
      });

      const result = await fetchBeginnerIssues(link, { fetchImpl });

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'invalid_url');
      assert.match(result.error, pattern);
      assert.equal(result.issues, undefined);
      assert.equal(calls.length, 0);
    });
  }
});

describe('fetchBeginnerIssues - API, network, and timeout errors', () => {
  function errorResponse(status) {
    return {
      ok: false,
      status,
      json: async () => {
        throw new Error('json() should not be called for an error status');
      },
    };
  }

  for (const status of [403, 429]) {
    it(`treats ${status} as a GitHub rate limit and does not try the fallback`, async () => {
      const { fetchImpl, calls } = makeFetch(() => errorResponse(status));

      const result = await fetchBeginnerIssues(
        'https://github.com/open-learners/studytracker',
        { fetchImpl }
      );

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'rate_limit');
      assert.match(result.error, /limiting how many requests/i);
      assert.equal(result.issues, undefined);
      assert.equal(calls.length, 1);
    });
  }

  for (const status of [500, 502, 503, 504]) {
    it(`treats ${status} as GitHub being temporarily unavailable`, async () => {
      const { fetchImpl, calls } = makeFetch(() => errorResponse(status));

      const result = await fetchBeginnerIssues(
        'https://github.com/open-learners/studytracker',
        { fetchImpl }
      );

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'github_unavailable');
      assert.match(result.error, /having trouble right now/i);
      assert.equal(result.issues, undefined);
      assert.equal(calls.length, 1);
    });
  }

  it('explains a connection failure in plain language', async () => {
    const { fetchImpl, calls } = makeFetch(() => {
      throw new TypeError('fetch failed');
    });

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'network_error');
    assert.match(result.error, /could not connect to github/i);
    assert.equal(result.issues, undefined);
    assert.equal(calls.length, 1);
  });

  it('stops waiting and returns a timeout message when the request hangs', async () => {
    const { fetchImpl, calls } = makeFetch(
      (url, options) =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        })
    );

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl, timeoutMs: 25 }
    );

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
    assert.equal(result.issues, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.signal.aborted, true);
  });

  it('also reports a timeout when GitHub stalls while sending the issue list', async () => {
    const { fetchImpl, calls } = makeFetch((url, options) => ({
      ok: true,
      status: 200,
      json: () =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        }),
    }));

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl, timeoutMs: 25 }
    );

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'timeout');
    assert.match(result.error, /took too long to respond/i);
    assert.equal(calls.length, 1);
  });

  it('reports invalid JSON from a 200 response as an unexpected response', async () => {
    const { fetchImpl, calls } = makeFetch(() => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    }));

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'unexpected_response');
    assert.match(result.error, /unexpected response/i);
    assert.equal(calls.length, 1);
  });

  it('returns a help wanted failure when the fallback request fails', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url === GOOD_FIRST_URL) {
        return fakeResponse([]);
      }
      return errorResponse(503);
    });

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'github_unavailable');
    assert.match(result.error, /having trouble right now/i);
    assert.equal(result.issues, undefined);
    assert.deepEqual(
      calls.map((call) => call.url),
      [GOOD_FIRST_URL, HELP_WANTED_URL]
    );
  });
});

describe('fetchBeginnerIssues - unexpected API response shapes', () => {
  const nonListBodies = [
    ['an object', { message: 'Validation Failed' }],
    ['null', null],
    ['a string', 'not a list'],
  ];

  for (const [label, body] of nonListBodies) {
    it(`rejects ${label} instead of a list of issues and does not try the fallback`, async () => {
      const { fetchImpl, calls } = makeFetch(() => fakeResponse(body));

      const result = await fetchBeginnerIssues(
        'https://github.com/open-learners/studytracker',
        { fetchImpl }
      );

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'unexpected_response');
      assert.match(result.error, /unexpected response/i);
      assert.equal(result.issues, undefined);
      assert.equal(calls.length, 1);
    });
  }

  const malformedIssues = [
    ['a null item', null],
    ['a missing number', sampleApiIssue({ number: undefined })],
    ['a non-numeric number', sampleApiIssue({ number: '142' })],
    ['a missing title', sampleApiIssue({ title: undefined })],
    ['a non-text title', sampleApiIssue({ title: 123 })],
    ['a missing html_url', sampleApiIssue({ html_url: null })],
    ['a missing created_at', sampleApiIssue({ created_at: undefined })],
    ['labels that are not a list', sampleApiIssue({ labels: 'good first issue' })],
  ];

  for (const [label, item] of malformedIssues) {
    it(`rejects an issue with ${label}`, async () => {
      const { fetchImpl, calls } = makeFetch(() => fakeResponse([item]));

      const result = await fetchBeginnerIssues(
        'https://github.com/open-learners/studytracker',
        { fetchImpl }
      );

      assert.equal(result.ok, false);
      assert.equal(result.reason, 'unexpected_response');
      assert.match(result.error, /unexpected response/i);
      assert.equal(result.issues, undefined);
      assert.equal(calls.length, 1);
    });
  }

  it('reports an unexpected shape in the help wanted fallback response', async () => {
    const { fetchImpl, calls } = makeFetch((url) => {
      if (url === GOOD_FIRST_URL) {
        return fakeResponse([]);
      }
      return fakeResponse({ message: 'Validation Failed' });
    });

    const result = await fetchBeginnerIssues(
      'https://github.com/open-learners/studytracker',
      { fetchImpl }
    );

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'unexpected_response');
    assert.match(result.error, /unexpected response/i);
    assert.equal(result.issues, undefined);
    assert.deepEqual(
      calls.map((call) => call.url),
      [GOOD_FIRST_URL, HELP_WANTED_URL]
    );
  });
});
