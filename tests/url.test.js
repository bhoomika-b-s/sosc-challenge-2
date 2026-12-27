// ============================================================================
// Unit tests for src/url.js
//
// Run them with:  npm test
//
// Every test calls parseRepoUrl() and checks the result:
//   - a valid link must return { ok: true, owner, repo }
//   - an invalid link must return { ok: false, error } with a helpful message
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseRepoUrl } from '../src/url.js';

// Helper: the link should be accepted with exactly this owner and repo name.
function expectValid(input, owner, repo) {
  assert.deepEqual(parseRepoUrl(input), { ok: true, owner, repo });
}

// Helper: the link should be rejected. If a pattern is given, the error
// message must also explain the right problem.
function expectInvalid(input, messagePattern) {
  const result = parseRepoUrl(input);

  assert.equal(result.ok, false, `Expected "${String(input)}" to be rejected`);
  assert.equal(typeof result.error, 'string', 'A failed result must include an error message');
  assert.ok(result.error.length > 0, 'The error message must not be empty');
  if (messagePattern) {
    assert.match(result.error, messagePattern, `Unexpected error message: ${result.error}`);
  }

  // A failed result should not leak a half-parsed owner or repo.
  assert.equal(result.owner, undefined);
  assert.equal(result.repo, undefined);
}

// ---------- Valid links ----------

describe('parseRepoUrl - valid repository links', () => {
  it('accepts https://github.com/facebook/react', () => {
    expectValid('https://github.com/facebook/react', 'facebook', 'react');
  });

  it('accepts https://github.com/microsoft/vscode', () => {
    expectValid('https://github.com/microsoft/vscode', 'microsoft', 'vscode');
  });

  it('accepts repository names with dots, underscores, and hyphens', () => {
    expectValid('https://github.com/vercel/next.js', 'vercel', 'next.js');
    expectValid('https://github.com/some-user/my_cool-repo', 'some-user', 'my_cool-repo');
  });

  it('keeps the capitalisation the user typed', () => {
    expectValid('https://github.com/Facebook/React', 'Facebook', 'React');
  });

  it('ignores a query string or #fragment on the repository page', () => {
    expectValid('https://github.com/facebook/react?tab=readme-ov-file', 'facebook', 'react');
    expectValid('https://github.com/facebook/react#readme', 'facebook', 'react');
  });
});

// ---------- Trailing slashes and .git ----------

describe('parseRepoUrl - trailing slashes and .git', () => {
  it('accepts a single trailing slash', () => {
    expectValid('https://github.com/facebook/react/', 'facebook', 'react');
  });

  it('accepts more than one trailing slash', () => {
    expectValid('https://github.com/facebook/react///', 'facebook', 'react');
  });

  it('accepts a link ending in .git', () => {
    expectValid('https://github.com/facebook/react.git', 'facebook', 'react');
  });

  it('accepts .git together with a trailing slash', () => {
    expectValid('https://github.com/facebook/react.git/', 'facebook', 'react');
  });

  it('removes only the final .git suffix, in any letter case', () => {
    expectValid('https://github.com/facebook/react.GIT', 'facebook', 'react');
    expectValid('https://github.com/owner/my.git.tools', 'owner', 'my.git.tools');
  });

  it('accepts .git on links with www and no protocol', () => {
    expectValid('www.github.com/facebook/react.git/', 'facebook', 'react');
    expectValid('github.com/facebook/react.git', 'facebook', 'react');
  });
});

// ---------- www, http, and links without a protocol ----------

describe('parseRepoUrl - www, http, and missing protocol', () => {
  it('accepts www.github.com', () => {
    expectValid('https://www.github.com/facebook/react', 'facebook', 'react');
  });

  it('accepts http links', () => {
    expectValid('http://github.com/microsoft/vscode', 'microsoft', 'vscode');
    expectValid('http://www.github.com/microsoft/vscode', 'microsoft', 'vscode');
  });

  it('accepts a link without https://', () => {
    expectValid('github.com/facebook/react', 'facebook', 'react');
  });

  it('accepts a link without a protocol that starts with www', () => {
    expectValid('www.github.com/facebook/react', 'facebook', 'react');
  });

  it('accepts a link without a protocol, with a trailing slash', () => {
    expectValid('github.com/microsoft/vscode/', 'microsoft', 'vscode');
  });

  it('accepts uppercase letters in the website name', () => {
    expectValid('HTTPS://GitHub.com/facebook/react', 'facebook', 'react');
    expectValid('WWW.GitHub.com/facebook/react', 'facebook', 'react');
  });

  it('trims spaces around the pasted link', () => {
    expectValid('   https://github.com/facebook/react   ', 'facebook', 'react');
    expectValid('\ngithub.com/facebook/react\t', 'facebook', 'react');
  });
});

// ---------- Empty or missing input ----------

describe('parseRepoUrl - empty or missing input', () => {
  it('rejects an empty string', () => {
    expectInvalid('', /paste a github repository link/i);
  });

  it('rejects spaces and newlines only', () => {
    expectInvalid('    ', /paste a github repository link/i);
    expectInvalid('\n\t  \n', /paste a github repository link/i);
  });

  it('rejects values that are not text', () => {
    expectInvalid(null, /paste a github repository link/i);
    expectInvalid(undefined, /paste a github repository link/i);
    expectInvalid(12345, /paste a github repository link/i);
  });
});

// ---------- Invalid links ----------

describe('parseRepoUrl - invalid links', () => {
  it('rejects text that is not a link at all', () => {
    expectInvalid('not a link', /doesn't look like a valid link/i);
    expectInvalid('hello world', /doesn't look like a valid link/i);
  });

  it('rejects a link with no owner or repository name', () => {
    expectInvalid('https://github.com', /missing the owner and repository name/i);
    expectInvalid('https://github.com/', /missing the owner and repository name/i);
    expectInvalid('github.com', /missing the owner and repository name/i);
  });

  it('rejects a link with an owner but no repository name', () => {
    expectInvalid('https://github.com/facebook', /profile/i);
    expectInvalid('github.com/facebook/', /profile/i);
  });

  it('rejects links that contain spaces in the names', () => {
    expectInvalid('https://github.com/face book/react', /looks invalid/i);
    expectInvalid('https://github.com/facebook/re act', /looks invalid/i);
  });

  it('rejects a repository name that is empty after removing .git', () => {
    expectInvalid('https://github.com/facebook/.git', /looks invalid/i);
  });

  it('rejects dot-only paths after URL rules resolve them', () => {
    // The URL parser resolves "." and ".." the same way a browser does:
    // /facebook/.. becomes "/" and /facebook/. becomes "/facebook/".
    expectInvalid('https://github.com/facebook/..', /missing the owner and repository name/i);
    expectInvalid('https://github.com/facebook/.', /profile/i);
    expectInvalid('https://github.com/facebook/%2e%2e', /missing the owner and repository name/i);
  });

  it('rejects owner names that start or end with a hyphen', () => {
    expectInvalid('https://github.com/-facebook/react', /looks invalid/i);
    expectInvalid('https://github.com/facebook-/react', /looks invalid/i);
  });

  it('rejects a double slash between owner and repository', () => {
    expectInvalid('https://github.com/facebook//react', /inside a repository/i);
  });

  it('rejects unsupported web protocols', () => {
    expectInvalid('ftp://github.com/facebook/react', /regular web link/i);
    expectInvalid('file://github.com/facebook/react', /regular web link/i);
  });

  it('rejects dangerous or non-web text that looks like a protocol', () => {
    expectInvalid('javascript:alert(1)', /doesn't look like a valid link/i);
  });

  it('rejects clone links that are not web links', () => {
    expectInvalid('git@github.com:facebook/react.git', /doesn't look like a valid link/i);
  });

  it('rejects links that include a username or password', () => {
    expectInvalid('https://user:pass@github.com/facebook/react', /username or password/i);
    expectInvalid('https://user@github.com/facebook/react', /username or password/i);
  });

  it('rejects a non-standard port number', () => {
    expectInvalid('https://github.com:8080/facebook/react', /not from github/i);
  });
});

// ---------- GitHub profile links ----------

describe('parseRepoUrl - GitHub profile links', () => {
  it('rejects a profile link', () => {
    expectInvalid('https://github.com/facebook', /profile, not a repository/i);
  });

  it('rejects a profile link with a trailing slash', () => {
    expectInvalid('https://github.com/facebook/', /profile, not a repository/i);
  });

  it('rejects a profile link with www and no protocol', () => {
    expectInvalid('www.github.com/facebook', /profile, not a repository/i);
  });
});

// ---------- GitHub subpages (issues, pull requests, settings, ...) ----------

describe('parseRepoUrl - GitHub subpages', () => {
  const subpages = [
    'https://github.com/facebook/react/issues',
    'https://github.com/facebook/react/issues/123',
    'https://github.com/facebook/react/issues/new',
    'https://github.com/facebook/react/pull/456',
    'https://github.com/facebook/react/pulls',
    'https://github.com/facebook/react/settings',
    'https://github.com/facebook/react/tree/main/packages',
    'https://github.com/facebook/react/blob/main/README.md',
    'https://github.com/facebook/react/releases',
    'github.com/facebook/react/actions',
    'https://github.com/facebook/react/issues?q=is%3Aopen',
    'https://github.com/facebook/react/pull/456/files',
  ];

  for (const url of subpages) {
    it(`rejects ${url}`, () => {
      expectInvalid(url, /inside a repository/i);
    });
  }
});

// ---------- Other websites ----------

describe('parseRepoUrl - other websites', () => {
  const otherSites = [
    'https://gitlab.com/facebook/react',
    'https://bitbucket.org/owner/repo',
    'https://example.com/owner/repo',
    'https://github.com.evil.com/facebook/react',
    'https://notgithub.com/facebook/react',
    'https://gist.github.com/facebook/abc123',
    'github.com.attacker.net/facebook/react',
    'owner/repo',
  ];

  for (const url of otherSites) {
    it(`rejects ${url}`, () => {
      expectInvalid(url, /not from github/i);
    });
  }
});
