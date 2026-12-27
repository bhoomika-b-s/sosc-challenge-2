// ============================================================================
// public/analysis.js - talks to our own backend and checks its response.
//
// Browser JavaScript never calls GitHub directly. It sends the pasted link to
// POST /api/analyze, then checks every field before the page renders anything.
// Unusual GitHub data therefore becomes a friendly error instead of a broken
// page or an unsafe link.
// ============================================================================

export const ANALYZE_ENDPOINT = '/api/analyze';

// If our own server never answers, stop waiting after this many milliseconds
// and show a friendly error instead of leaving the page loading forever.
export const REQUEST_TIMEOUT_MS = 45_000;

export const MESSAGES = {
  connection: 'Could not connect to the server. Check your internet connection and try again.',
  timeout: 'The analysis took too long to finish. Please try again.',
  server: 'The server could not analyze that repository right now. Please try again.',
  unexpected: 'The server sent an unexpected response. Please try again.',
  missingUrl: 'Please paste a GitHub repository link.',
  noIssues:
    'No open issues labeled "good first issue" or "help wanted" were found right now.',
};

export class AnalysisError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AnalysisError';
  }
}

// ---------- Small validation helpers ----------

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

// Only normal https://github.com links are allowed in href attributes. This
// blocks javascript:, data:, and other unexpected links from untrusted data.
function isGithubUrl(value) {
  if (!isNonEmptyString(value)) return false;

  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  const hostname = url.hostname.toLowerCase();
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    url.port === '' &&
    (hostname === 'github.com' || hostname === 'www.github.com')
  );
}

function optionalText(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string') throw new Error('Expected text');
  return value.trim() === '' ? fallback : value;
}

// ---------- Response validation ----------

function validateRepository(raw) {
  if (!isPlainObject(raw) || !isNonEmptyString(raw.fullName)) {
    throw new Error('Invalid repository');
  }

  const parts = raw.fullName.split('/');
  if (parts.length !== 2 || !isNonEmptyString(parts[0]) || !isNonEmptyString(parts[1])) {
    throw new Error('Invalid repository owner or name');
  }

  const [owner, fullNameRepo] = parts;
  const name = isNonEmptyString(raw.name) ? raw.name : fullNameRepo;
  const stars = raw.stars === undefined || raw.stars === null ? 0 : raw.stars;

  if (typeof stars !== 'number' || !Number.isFinite(stars) || stars < 0) {
    throw new Error('Invalid star count');
  }
  if (!isGithubUrl(raw.htmlUrl)) {
    throw new Error('Invalid repository link');
  }

  return {
    owner,
    name,
    description: optionalText(raw.description, 'No description provided.'),
    stars,
    language: optionalText(raw.language, 'Not specified'),
    license: optionalText(raw.license, 'No license specified'),
    htmlUrl: raw.htmlUrl,
  };
}

function validateDocument(raw, title, missingFallback) {
  if (!isPlainObject(raw) || typeof raw.found !== 'boolean') {
    throw new Error(`Invalid ${title} result`);
  }

  if (!raw.found) {
    return {
      found: false,
      name: isNonEmptyString(raw.name) ? raw.name : title,
      path: null,
      preview: '',
      htmlUrl: null,
      message: optionalText(raw.message, missingFallback),
    };
  }

  if (!isNonEmptyString(raw.path) || typeof raw.preview !== 'string') {
    throw new Error(`Invalid ${title} file`);
  }

  let htmlUrl = null;
  if (raw.htmlUrl !== undefined && raw.htmlUrl !== null) {
    if (!isGithubUrl(raw.htmlUrl)) {
      throw new Error(`Invalid ${title} link`);
    }
    htmlUrl = raw.htmlUrl;
  }

  return {
    found: true,
    name: isNonEmptyString(raw.name) ? raw.name : raw.path.split('/').pop(),
    path: raw.path,
    preview: raw.preview,
    htmlUrl,
  };
}

function validateIssue(raw) {
  if (
    !isPlainObject(raw) ||
    !Number.isInteger(raw.number) ||
    raw.number <= 0 ||
    !isNonEmptyString(raw.title) ||
    !isGithubUrl(raw.htmlUrl) ||
    !Array.isArray(raw.labels)
  ) {
    throw new Error('Invalid issue');
  }

  const description = optionalText(raw.description, 'No description provided.');
  const labels = [];

  for (const label of raw.labels) {
    if (!isNonEmptyString(label)) {
      throw new Error('Invalid issue label');
    }
    labels.push(label);
  }

  let comments;
  if (raw.comments !== undefined && raw.comments !== null) {
    if (!Number.isInteger(raw.comments) || raw.comments < 0) {
      throw new Error('Invalid comment count');
    }
    comments = raw.comments;
  }

  return {
    number: raw.number,
    title: raw.title,
    description,
    labels,
    htmlUrl: raw.htmlUrl,
    comments,
  };
}

function validateIssues(raw) {
  if (!isPlainObject(raw) || !Array.isArray(raw.items)) {
    throw new Error('Invalid issues list');
  }

  const { labelUsed } = raw;
  if (labelUsed !== null && !isNonEmptyString(labelUsed)) {
    throw new Error('Invalid issue label used');
  }

  const items = raw.items.map(validateIssue);

  if (items.length > 0 && !isNonEmptyString(labelUsed)) {
    throw new Error('Missing label for issues');
  }

  const issues = {
    labelUsed: isNonEmptyString(labelUsed) ? labelUsed : null,
    items,
  };

  if (items.length === 0) {
    issues.message = optionalText(raw.message, MESSAGES.noIssues);
  }

  return issues;
}

function validateRoadmap(raw) {
  if (!Array.isArray(raw) || raw.length !== 8) {
    throw new Error('Roadmap must have eight steps');
  }

  const seenIds = new Set();
  const fields = ['id', 'title', 'explanation', 'action', 'completionHint'];

  return raw.map((step) => {
    if (!isPlainObject(step)) {
      throw new Error('Invalid roadmap step');
    }

    for (const field of fields) {
      if (!isNonEmptyString(step[field])) {
        throw new Error(`Invalid roadmap ${field}`);
      }
    }

    if (seenIds.has(step.id)) {
      throw new Error('Duplicate roadmap step id');
    }
    seenIds.add(step.id);

    return {
      id: step.id,
      title: step.title,
      explanation: step.explanation,
      action: step.action,
      completionHint: step.completionHint,
    };
  });
}

// Check the whole response and return a clean copy with friendly defaults.
// Throws if the response does not have the shape the page knows how to show.
export function validateAnalysis(raw) {
  if (!isPlainObject(raw) || raw.ok !== true || !isPlainObject(raw.documentation)) {
    throw new Error('Invalid analysis response');
  }

  return {
    repository: validateRepository(raw.repository),
    documentation: {
      readme: validateDocument(
        raw.documentation.readme,
        'README',
        'No README file was found in this repository.'
      ),
      contributing: validateDocument(
        raw.documentation.contributing,
        'CONTRIBUTING',
        'No CONTRIBUTING file was found in the usual locations.'
      ),
    },
    issues: validateIssues(raw.issues),
    roadmap: validateRoadmap(raw.roadmap),
  };
}

// ---------- Backend request ----------

// Send the repository URL to POST /api/analyze and return validated data.
// Every failure becomes an AnalysisError with a friendly message. The request
// is aborted if the server does not answer before `timeoutMs`.
export async function requestAnalysis(
  url,
  fetchImpl = globalThis.fetch,
  { timeoutMs = REQUEST_TIMEOUT_MS } = {}
) {
  if (typeof fetchImpl !== 'function') {
    throw new AnalysisError(MESSAGES.server);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    let response;
    try {
      response = await fetchImpl(ANALYZE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ url }),
        signal: controller.signal,
      });
    } catch {
      throw new AnalysisError(timedOut ? MESSAGES.timeout : MESSAGES.connection);
    }

    if (!response || typeof response.json !== 'function') {
      throw new AnalysisError(MESSAGES.unexpected);
    }

    let data;
    try {
      data = await response.json();
    } catch {
      if (timedOut) {
        throw new AnalysisError(MESSAGES.timeout);
      }
      throw new AnalysisError(response.ok ? MESSAGES.unexpected : MESSAGES.server);
    }

    if (!response.ok) {
      const message =
        isPlainObject(data) && isNonEmptyString(data.error) ? data.error : MESSAGES.server;
      throw new AnalysisError(message);
    }

    if (!isPlainObject(data) || data.ok !== true) {
      const message =
        isPlainObject(data) && isNonEmptyString(data.error) ? data.error : MESSAGES.unexpected;
      throw new AnalysisError(message);
    }

    try {
      return validateAnalysis(data);
    } catch {
      throw new AnalysisError(MESSAGES.unexpected);
    }
  } finally {
    clearTimeout(timerId);
  }
}
