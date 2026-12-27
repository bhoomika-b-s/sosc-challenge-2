// ============================================================================
// src/github.js - fetches repository information and documentation from the
// GitHub REST API.
//
// Covered so far:
//   - fetchRepository()       basic repository info (Repository Analyzer)
//   - fetchReadme()           README file (Documentation Reader)
//   - fetchContributing()     CONTRIBUTING file (Documentation Reader)
//   - fetchDocumentation()    README and CONTRIBUTING together
//   - fetchBeginnerIssues()   beginner-friendly open issues (Issue Finder)
//
// Every function returns a simple result object instead of throwing:
//   Success: { ok: true, ... }
//   Failure: { ok: false, reason: "...", error: "Friendly message for the user" }
//
// A document result looks like:
//   { ok: true, document: { found, name, path, preview, htmlUrl } }
// When a file is simply missing, found is false, path and htmlUrl are null,
// preview is "", and message explains it kindly. That is NOT an error: the
// rest of the repository analysis can continue.
//
// An issue result looks like:
//   { ok: true, labelUsed: "good first issue" | "help wanted" | null,
//     issues: [{ number, title, description, labels, htmlUrl, createdAt, comments }],
//     message? }
// Empty issues with ok: true means "no matching open issues right now".
//
// "reason" is a short code the server can use later to choose an HTTP status,
// while "error" is the text we show to the user.
// ============================================================================

import { parseRepoUrl } from './url.js';

// GitHub's REST API lives here. All API addresses in this file start with this.
const GITHUB_API = 'https://api.github.com';

// Do not wait forever if GitHub (or the network) stops responding.
const DEFAULT_TIMEOUT_MS = 10_000; // 10 seconds

// Headers sent with every GitHub request: ask for JSON and tell GitHub which
// app is making the call.
const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'ContributeGuide',
  'X-GitHub-Api-Version': '2022-11-28',
};

// GitHub has no "get CONTRIBUTING" endpoint, so we check these usual places
// one by one, in this order. The first file that exists wins.
const CONTRIBUTING_LOCATIONS = [
  'CONTRIBUTING.md',
  '.github/CONTRIBUTING.md',
  'docs/CONTRIBUTING.md',
  'CONTRIBUTING',
  '.github/CONTRIBUTING',
  'docs/CONTRIBUTING',
];

// Plain-text previews are cut to about this many characters.
const PREVIEW_LENGTH = 1000;
const ISSUE_DESCRIPTION_LENGTH = 250;
const ISSUES_PER_PAGE = 30;

// The Issue Finder looks for "good first issue" first. Only when none are
// available does it fall back to "help wanted".
const ISSUE_LABELS = {
  preferred: 'good first issue',
  fallback: 'help wanted',
};

// Friendly messages, kept together so they are easy to review and reword.
const MESSAGES = {
  notFound:
    "We couldn't find that repository. It may be private, or the link may be wrong. Only public repositories are supported.",
  rateLimit:
    'GitHub is limiting how many requests we can make right now. Please wait a few minutes and try again.',
  unavailable: 'GitHub seems to be having trouble right now. Please try again in a few minutes.',
  timeout: 'GitHub took too long to respond. Check your internet connection and try again.',
  network: 'Could not connect to GitHub. Check your internet connection and try again.',
  unexpected: 'GitHub sent an unexpected response. Please try again in a few minutes.',
  readmeMissing: 'No README file was found in this repository.',
  contributingMissing: 'No CONTRIBUTING file was found in the usual locations.',
  noIssues:
    'No open issues labeled "good first issue" or "help wanted" were found right now.',
};

// Every failure has the same shape: { ok: false, reason, error }.
function fail(reason, error) {
  return { ok: false, reason, error };
}

/**
 * Fetch basic information about a public GitHub repository.
 *
 * @param {string} input - A GitHub repository link, with or without https://.
 * @param {object} [options] - Optional settings, mainly for tests.
 * @param {Function} [options.fetchImpl] - Replacement for the built-in fetch.
 * @param {number} [options.timeoutMs] - How long to wait before giving up.
 * @param {AbortSignal} [options.signal] - Optional signal that cancels the request early.
 * @returns {Promise<object>} A success or failure result (see the top of this file).
 */
export async function fetchRepository(input, options = {}) {
  // 1. Validate the link with the parser from Step 2. If it is not a GitHub
  //    repository link, stop here before making any network request.
  const parsed = parseRepoUrl(input);
  if (!parsed.ok) {
    return fail('invalid_url', parsed.error);
  }
  const { owner, repo } = parsed;

  // 2. Ask GitHub for this repository. requestGitHub() handles the address
  //    headers, timeout, and all error cases in one place.
  const response = await requestGitHub(repoApiUrl(owner, repo), options);
  if (!response.ok) {
    return response;
  }

  // 3. Keep only the fields the page needs, with friendly defaults for
  //    optional fields GitHub may leave empty (null).
  return { ok: true, repo: cleanRepository(response.data, owner, repo) };
}

// Build the address of a repository or one of its files, for example:
//   https://api.github.com/repos/facebook/react
//   https://api.github.com/repos/facebook/react/readme
// encodeURIComponent keeps unusual characters from changing the address.
function repoApiUrl(owner, repo, suffix = '') {
  return `${GITHUB_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${suffix}`;
}

// Build a URL for a file in the repository's contents endpoint. Slashes in
// "docs/CONTRIBUTING.md" are real path separators, so we encode each part on
// its own and then join them back with slashes.
function contentsApiUrl(owner, repo, path) {
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  return repoApiUrl(owner, repo, `/contents/${encodedPath}`);
}

// Send one GET request to GitHub and return its parsed JSON.
//
// Success: { ok: true, data: <the JSON GitHub sent> }
// Failure: { ok: false, reason, error } - the same shape as every other
// failure in this file. "not_found" is returned for any 404; each caller
// decides whether a 404 means "this optional file is missing" or a real error.
async function requestGitHub(url, options = {}) {
  // Use the built-in fetch and a 10 second timeout, unless the caller passes
  // replacements. Tests pass a fake fetch so they never touch the real GitHub.
  const {
    fetchImpl = fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: outerSignal,
  } = options;

  // If the overall analysis was already cancelled, do not start a new fetch.
  if (outerSignal?.aborted) {
    return fail('timeout', MESSAGES.timeout);
  }

  // One controller cancels the fetch and body read for this request. It is
  // aborted by either the 10 second timeout or the overall analysis signal.
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromOuter = () => controller.abort();
  outerSignal?.addEventListener('abort', abortFromOuter, { once: true });

  try {
    // Ask GitHub for the URL. "await" pauses this function until GitHub answers
    // (or something goes wrong, such as being offline or running out of time).
    let response;
    try {
      response = await fetchImpl(url, {
        headers: GITHUB_HEADERS,
        signal: controller.signal,
      });
    } catch (error) {
      // fetch() throws when the connection fails or the request is cancelled.
      return handleFetchError(error, controller.signal);
    }

    // response.ok is true only for successful status codes (200-299).
    if (!response.ok) {
      return handleErrorStatus(response.status);
    }

    // Read the response body as JSON. A timeout can still happen here if GitHub
    // sent its headers but stalled while sending the data.
    let data;
    try {
      data = await response.json();
    } catch {
      if (controller.signal.aborted) {
        return fail('timeout', MESSAGES.timeout);
      }
      return fail('unexpected_response', MESSAGES.unexpected);
    }

    return { ok: true, data };
  } finally {
    // Clean up both the per-request timer and the listener on the outer signal.
    clearTimeout(timerId);
    outerSignal?.removeEventListener('abort', abortFromOuter);
  }
}

// Decide whether a failed fetch was a timeout or a connection problem.
function handleFetchError(error, signal) {
  // AbortSignal.timeout() cancels the request when time runs out, and fetch
  // then throws an error named "TimeoutError" (sometimes "AbortError").
  const timedOut =
    signal.aborted || error?.name === 'TimeoutError' || error?.name === 'AbortError';

  if (timedOut) {
    return fail('timeout', MESSAGES.timeout);
  }
  return fail('network_error', MESSAGES.network);
}

// Turn an error status code from GitHub into a friendly message.
function handleErrorStatus(status) {
  // GitHub answers 404 for repositories that do not exist AND for private
  // ones, so it never reveals whether a private repository exists.
  if (status === 404) {
    return fail('not_found', MESSAGES.notFound);
  }

  // GitHub uses 403 or 429 when a rate limit (or abuse protection) is hit.
  if (status === 403 || status === 429) {
    return fail('rate_limit', MESSAGES.rateLimit);
  }

  // 5xx means GitHub itself is having problems. Any other unexpected status
  // gets the same "try again later" message from the user's point of view.
  return fail('github_unavailable', MESSAGES.unavailable);
}

// Turn GitHub's large repository object into the small object we need.
function cleanRepository(data, owner, repo) {
  const info = data ?? {};
  const name = info.name || repo;

  return {
    name,
    fullName: info.full_name || `${owner}/${name}`,
    description:
      typeof info.description === 'string' && info.description.trim() !== ''
        ? info.description
        : 'No description provided.',
    stars: Number.isFinite(info.stargazers_count) ? info.stargazers_count : 0,
    language: info.language || 'Not specified',
    license: info.license?.name || 'No license specified',
    htmlUrl: info.html_url || `https://github.com/${owner}/${name}`,
  };
}

// ============================================================================
// Documentation Reader: README and CONTRIBUTING
//
// Each fetch function returns either:
//   { ok: true, document: { found: true, name, path, preview, htmlUrl } }
//   { ok: true, document: { found: false, name, path: null, preview: "",
//                           htmlUrl: null, message } }   <- file simply missing
//   { ok: false, reason, error }                       <- real GitHub problem
// ============================================================================

// Fetch the repository's README using GitHub's special /readme endpoint.
// GitHub chooses the README file for us (README.md, README.rst, and so on).
export async function fetchReadme(input, options = {}) {
  const parsed = parseRepoUrl(input);
  if (!parsed.ok) {
    return fail('invalid_url', parsed.error);
  }
  const { owner, repo } = parsed;

  const response = await requestGitHub(repoApiUrl(owner, repo, '/readme'), options);
  if (!response.ok) {
    // A 404 from /readme means this repository has no README. That is normal,
    // so report "not found" kindly instead of failing the whole analysis.
    if (response.reason === 'not_found') {
      return missingDocument('README', MESSAGES.readmeMissing);
    }
    return response; // rate limit, timeout, network error, GitHub outage...
  }

  return cleanDocument(response.data, 'README.md', owner, repo);
}

// Search the usual places for a CONTRIBUTING file, one request at a time.
// The first location that exists is decoded and returned.
export async function fetchContributing(input, options = {}) {
  const parsed = parseRepoUrl(input);
  if (!parsed.ok) {
    return fail('invalid_url', parsed.error);
  }
  const { owner, repo } = parsed;

  for (const location of CONTRIBUTING_LOCATIONS) {
    const response = await requestGitHub(contentsApiUrl(owner, repo, location), options);

    if (!response.ok) {
      // 404 just means "not at this location", so try the next one.
      if (response.reason === 'not_found') {
        continue;
      }
      // Any other problem (rate limit, timeout, server error) stops the search.
      return response;
    }

    return cleanDocument(response.data, location, owner, repo);
  }

  return missingDocument('CONTRIBUTING', MESSAGES.contributingMissing);
}

// Convenience function: fetch both documents. A missing file does not stop
// the other one from being fetched, because a missing document is returned
// with ok: true and found: false.
export async function fetchDocumentation(input, options = {}) {
  const readme = await fetchReadme(input, options);
  if (!readme.ok) {
    return readme;
  }

  const contributing = await fetchContributing(input, options);
  if (!contributing.ok) {
    return contributing;
  }

  return { ok: true, readme: readme.document, contributing: contributing.document };
}

// Friendly "this file is missing" result. It is ok: true because nothing went
// wrong with the request; there is simply no file to show. That lets the rest
// of the repository analysis carry on.
function missingDocument(name, message) {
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

// Decode a Base64 string into UTF-8 text. Returns null when the text is not
// valid Base64, so the caller can return an "unexpected response" error.
function decodeBase64(content) {
  // GitHub wraps Base64 across several lines, so whitespace is removed first.
  const compact = content.replace(/\s+/g, '');

  // Valid Base64 uses A-Z, a-z, 0-9, "+" and "/", ends with zero to two "="
  // padding characters, and its length is a multiple of 4.
  const validShape = /^[A-Za-z0-9+/]*={0,2}$/.test(compact) && compact.length % 4 === 0;
  if (!validShape) {
    return null;
  }

  // Buffer turns the Base64 text into bytes, then reads those bytes as UTF-8
  // so accented letters, emoji, and other languages come out correctly.
  return Buffer.from(compact, 'base64').toString('utf8');
}

// True when a value is a string that contains something other than spaces.
function hasText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

// Check GitHub's contents/readme JSON, decode the file, and build the clean
// document result we return to the rest of the app.
function cleanDocument(data, fallbackPath, owner, repo) {
  const isBase64File =
    data !== null &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    typeof data.content === 'string' &&
    data.encoding === 'base64';

  if (!isBase64File) {
    return fail('unexpected_response', MESSAGES.unexpected);
  }

  const fileText = decodeBase64(data.content);
  if (fileText === null) {
    return fail('unexpected_response', MESSAGES.unexpected);
  }

  const path = hasText(data.path) ? data.path : fallbackPath;
  const name = hasText(data.name) ? data.name : path.split('/').pop();
  const htmlUrl = hasText(data.html_url)
    ? data.html_url
    : `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/HEAD/${path
        .split('/')
        .map(encodeURIComponent)
        .join('/')}`;

  return {
    ok: true,
    document: {
      found: true,
      name,
      path,
      preview: buildPreview(fileText),
      htmlUrl,
    },
  };
}

// Make a short, readable plain-text preview from Markdown. We only remove the
// most common formatting marks; this is deliberately not a full Markdown
// renderer.
function buildPreview(markdown, maxLength = PREVIEW_LENGTH) {
  const text = markdownToPlainText(markdown);
  if (text.length <= maxLength) {
    return text;
  }

  // Cut near the limit. Prefer stopping at a space or line break so we do not
  // chop a word in half, and add "…" to show that more text follows.
  let cut = text.slice(0, maxLength - 1);
  const breakAt = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'));
  if (breakAt > maxLength * 0.7) {
    cut = cut.slice(0, breakAt);
  }
  return `${cut.trimEnd()}…`;
}

// Turn common Markdown into readable plain text.
function markdownToPlainText(markdown) {
  let text = markdown.replace(/\r\n?/g, '\n');

  // 1. Remove HTML comments and code-fence lines (``` or ~~~), keeping the
  //    code inside the fence as plain text.
  text = text.replace(/<!--[\s\S]*?-->/g, '');
  text = text.replace(/^[ \t]*(?:```|~~~)[^\n]*$/gm, '');

  // 2. Remove images (logos and badges). Doing this before links also clears
  //    linked badges such as [![Build](badge.svg)](https://ci.example).
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  text = text.replace(/!\[[^\]]*\]\[[^\]]*\]/g, '');

  // 3. Turn links into just their readable text: [GitHub](https://...) -> GitHub.
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1');
  text = text.replace(/^[ \t]*\[[^\]]+\]:[ \t]*\S+.*$/gm, '');

  // 4. Keep autolinks like <https://example.com> as plain addresses, turn
  //    <br> into a real line break, then remove any other HTML tags.
  text = text.replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/gi, '$1');
  text = text.replace(/<([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/g, '$1');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/?[a-z][^>\n]*>/gi, '');

  // 5. Remove heading, blockquote, and horizontal-rule markers.
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*$/gm, '$1');
  text = text.replace(/^[ \t]{0,3}(?:>[ \t]?)+/gm, '');
  text = text.replace(/^[ \t]*([-*_][ \t]*){3,}$/gm, '');

  // 6. Tables: remove separator rows such as | --- | :---: |, then turn the
  //    remaining pipes into spaces so cells read left to right.
  text = text.replace(
    /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/gm,
    ''
  );
  text = text.replace(/\|/g, ' ');

  // 7. Remove list markers: "- item", "* item", "+ item", "1. item", "1) item".
  text = text.replace(/^([ \t]*)[-*+][ \t]+/gm, '$1');
  text = text.replace(/^([ \t]*)\d+[.)][ \t]+/gm, '$1');

  // 8. Remove inline formatting: `code`, ~~strike~~, **bold**, *italic*,
  //    __bold__, and _italic_. The underscore rules avoid changing snake_case.
  text = text.replace(/`+([^`\n]+?)`+/g, '$1');
  text = text.replace(/~~([^~\n]+)~~/g, '$1');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '$1');
  text = text.replace(/__([^_\n]+)__/g, '$1');
  text = text.replace(/\*([^*\n]+)\*/g, '$1');
  text = text.replace(/(?<![\w])_([^_\n]+)_(?![\w])/g, '$1');

  // 9. Tidy whitespace: single spaces, no trailing spaces, and at most one
  //    blank line between paragraphs.
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/ *\n */g, '\n');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

// ============================================================================
// Beginner Issue Finder
//
// GitHub's /issues endpoint returns both issues AND pull requests. Pull
// requests have a "pull_request" field; we skip those because a beginner
// should start with a real issue, not review someone's code.
//
// We ask for "good first issue" first. If none are available (after removing
// pull requests), we try "help wanted" once. We never call an issue "easy" or
// invent a difficulty level; the labels simply show where maintainers welcome
// help.
// ============================================================================

// Fetch open beginner-friendly issues for a public repository.
//
// Success: { ok: true, labelUsed: "good first issue" | "help wanted" | null,
//            issues: [...], message? }
// Failure: { ok: false, reason, error }
export async function fetchBeginnerIssues(input, options = {}) {
  const parsed = parseRepoUrl(input);
  if (!parsed.ok) {
    return fail('invalid_url', parsed.error);
  }
  const { owner, repo } = parsed;

  // 1. Prefer issues explicitly labeled "good first issue".
  const preferred = await fetchIssuesByLabel(owner, repo, ISSUE_LABELS.preferred, options);
  if (!preferred.ok) {
    return preferred;
  }
  if (preferred.issues.length > 0) {
    return { ok: true, labelUsed: ISSUE_LABELS.preferred, issues: preferred.issues };
  }

  // 2. Only when there are no suitable "good first issue" issues left (none
  //    returned, or only pull requests came back), try "help wanted".
  const fallback = await fetchIssuesByLabel(owner, repo, ISSUE_LABELS.fallback, options);
  if (!fallback.ok) {
    return fallback;
  }
  if (fallback.issues.length > 0) {
    return { ok: true, labelUsed: ISSUE_LABELS.fallback, issues: fallback.issues };
  }

  // 3. Both labels came back empty. This is not an error: report it kindly so
  //    the rest of the guide can still be shown.
  return {
    ok: true,
    labelUsed: null,
    issues: [],
    message: MESSAGES.noIssues,
  };
}

// Build the issues API address with the three query parameters GitHub needs.
// URLSearchParams also looks after spaces in the label name ("good first
// issue" becomes "good+first+issue").
function issuesApiUrl(owner, repo, label) {
  const query = new URLSearchParams({
    state: 'open',
    labels: label,
    per_page: String(ISSUES_PER_PAGE),
  });
  return `${repoApiUrl(owner, repo, '/issues')}?${query.toString()}`;
}

// Fetch one page of issues with a single label, remove pull requests, and
// clean up the issues that remain.
async function fetchIssuesByLabel(owner, repo, label, options) {
  const response = await requestGitHub(issuesApiUrl(owner, repo, label), options);
  if (!response.ok) {
    return response;
  }

  // The issues endpoint must answer with a list (JSON array).
  if (!Array.isArray(response.data)) {
    return fail('unexpected_response', MESSAGES.unexpected);
  }

  const issues = [];
  for (const item of response.data) {
    // Pull requests share this endpoint and carry a "pull_request" field.
    // Skip them before checking the fields that only real issues have.
    if (item !== null && typeof item === 'object' && item.pull_request) {
      continue;
    }

    const issue = cleanIssue(item);
    if (issue === null) {
      return fail('unexpected_response', MESSAGES.unexpected);
    }
    issues.push(issue);
  }

  return { ok: true, issues };
}

// Turn one GitHub issue object into the small, clean object the page needs.
// Returns null when required fields are missing or have the wrong type.
function cleanIssue(item) {
  const isUsable =
    item !== null &&
    typeof item === 'object' &&
    !Array.isArray(item) &&
    Number.isFinite(item.number) &&
    typeof item.title === 'string' &&
    hasText(item.html_url) &&
    hasText(item.created_at) &&
    Array.isArray(item.labels);

  if (!isUsable) {
    return null;
  }

  // A GitHub issue body can be empty or null. Use a friendly default instead
  // of showing a blank preview.
  const hasDescription = typeof item.body === 'string' && item.body.trim() !== '';

  return {
    number: item.number,
    title: item.title,
    // Reuse the same Markdown cleanup as the documentation previews, but cut
    // to about 250 characters because issue bodies are shown in small cards.
    description: hasDescription
      ? buildPreview(item.body, ISSUE_DESCRIPTION_LENGTH)
      : 'No description provided.',
    labels: cleanLabels(item.labels),
    htmlUrl: item.html_url,
    createdAt: item.created_at,
    comments: Number.isFinite(item.comments) ? item.comments : 0,
  };
}

// GitHub labels arrive as objects like { name: "good first issue" }. Keep just
// the name text, and also accept plain strings so the function stays flexible.
function cleanLabels(labels) {
  const names = [];
  for (const label of labels) {
    const name = typeof label === 'string' ? label : label?.name;
    if (hasText(name)) {
      names.push(name);
    }
  }
  return names;
}
