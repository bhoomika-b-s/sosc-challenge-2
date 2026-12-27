// ============================================================================
// public/explain.js - asks our backend for an AI explanation of one issue.
//
// Browser JavaScript never calls OpenRouter directly and never sees the
// OpenRouter API key. It sends the selected issue's public GitHub information
// to POST /api/explain-issue and checks the response before showing anything.
// ============================================================================

export const EXPLAIN_ENDPOINT = '/api/explain-issue';

// The server's own AI timeout is shorter than this. This is a safety net for a
// slow or disconnected connection so the button never stays disabled forever.
export const EXPLAIN_TIMEOUT_MS = 30_000;

export const EXPLAIN_MESSAGES = {
  connection:
    'Could not connect to the server. Check your internet connection and try again.',
  timeout: 'The AI explanation took too long to finish. Please try again.',
  server: 'The AI explanation could not be generated right now. Please try again.',
  unexpected: 'The server sent an unexpected AI explanation. Please try again.',
};

export class ExplanationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ExplanationError';
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

// Build the small JSON body sent to our backend from already-validated
// analysis data. If anything is missing, stop before making a request.
export function buildExplainPayload(repository, issue) {
  const hasRepository =
    isPlainObject(repository) &&
    isNonEmptyString(repository.owner) &&
    isNonEmptyString(repository.name);
  const hasIssue =
    isPlainObject(issue) &&
    Number.isInteger(issue.number) &&
    issue.number > 0 &&
    isNonEmptyString(issue.title) &&
    typeof issue.description === 'string' &&
    Array.isArray(issue.labels) &&
    issue.labels.every(isNonEmptyString) &&
    isNonEmptyString(issue.htmlUrl);

  if (!hasRepository || !hasIssue) {
    throw new ExplanationError(EXPLAIN_MESSAGES.unexpected);
  }

  return {
    repository: `${repository.owner}/${repository.name}`,
    issueNumber: issue.number,
    title: issue.title,
    description: issue.description,
    labels: [...issue.labels],
    issueUrl: issue.htmlUrl,
  };
}

// Send one issue to POST /api/explain-issue and return { explanation }.
// Every failure becomes an ExplanationError with a friendly message. The
// request is aborted if the server does not answer before `timeoutMs`.
export async function requestExplanation(
  { repository, issue },
  fetchImpl = globalThis.fetch,
  { timeoutMs = EXPLAIN_TIMEOUT_MS } = {}
) {
  if (typeof fetchImpl !== 'function') {
    throw new ExplanationError(EXPLAIN_MESSAGES.server);
  }

  const payload = buildExplainPayload(repository, issue);
  const controller = new AbortController();
  let timedOut = false;
  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    let response;
    try {
      response = await fetchImpl(EXPLAIN_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      throw new ExplanationError(
        timedOut ? EXPLAIN_MESSAGES.timeout : EXPLAIN_MESSAGES.connection
      );
    }

    if (!response || typeof response.json !== 'function') {
      throw new ExplanationError(EXPLAIN_MESSAGES.unexpected);
    }

    let data;
    try {
      data = await response.json();
    } catch {
      if (timedOut) {
        throw new ExplanationError(EXPLAIN_MESSAGES.timeout);
      }
      throw new ExplanationError(
        response.ok ? EXPLAIN_MESSAGES.unexpected : EXPLAIN_MESSAGES.server
      );
    }

    if (timedOut) {
      throw new ExplanationError(EXPLAIN_MESSAGES.timeout);
    }

    if (!response.ok) {
      const message =
        isPlainObject(data) && isNonEmptyString(data.error)
          ? data.error
          : EXPLAIN_MESSAGES.server;
      throw new ExplanationError(message);
    }

    if (
      !isPlainObject(data) ||
      data.ok !== true ||
      !isNonEmptyString(data.explanation)
    ) {
      throw new ExplanationError(EXPLAIN_MESSAGES.unexpected);
    }

    return { explanation: data.explanation.trim() };
  } finally {
    clearTimeout(timerId);
  }
}
