import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as defaultGithub from './github.js';
import * as defaultAi from './ai.js';
import { getContributionRoadmap } from './roadmap.js';

// In ES modules, "__dirname" does not exist by default. We rebuild it from
// this file's location so we can find the public/ folder reliably,
// no matter which folder the server is started from.
const currentFolder = path.dirname(fileURLToPath(import.meta.url));
const publicFolder = path.join(currentFolder, '..', 'public');

// A friendly message for truly unexpected server errors. We never send stack
// traces or raw error details to the browser.
const INTERNAL_ERROR = 'Something went wrong on the server. Please try again.';

// Each GitHub request already stops after 10 seconds. A whole analysis makes
// several requests in a row, so this is the most total time the API will wait
// before answering with a timeout error.
const DEFAULT_ANALYSIS_TIMEOUT_MS = 30_000;
const ANALYSIS_TIMEOUT_ERROR = 'The analysis took too long to finish. Please try again.';

// Turn the "reason" codes from src/github.js into HTTP status codes.
//
//   400 Bad Request        - the link is not a GitHub repository link
//   404 Not Found          - GitHub could not find the repository
//   429 Too Many Requests  - GitHub's rate limit was reached
//   502 Bad Gateway        - GitHub returned an error or could not be reached
//   504 Gateway Timeout    - GitHub took too long to answer
const STATUS_BY_REASON = {
  invalid_url: 400,
  not_found: 404,
  rate_limit: 429,
  github_unavailable: 502,
  network_error: 502,
  timeout: 504,
  unexpected_response: 502,
};

// Turn the AI failure reasons from src/ai.js into HTTP status codes. The
// OpenRouter key and raw provider errors never reach these responses.
const AI_STATUS_BY_REASON = {
  not_configured: 503,
  auth_failed: 502,
  rate_limit: 429,
  model_unavailable: 502,
  upstream_error: 502,
  network_error: 502,
  timeout: 504,
  malformed_response: 502,
  incomplete_response: 502,
};

// Check that the request body is a JSON object with a usable "url" field.
// Returns { ok: true, url } or { ok: false, error }.
function readRepositoryUrl(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      error: 'Request body must be a JSON object with a "url" field.',
    };
  }

  if (!Object.hasOwn(body, 'url') || body.url === null || body.url === undefined) {
    return { ok: false, error: 'Please paste a GitHub repository link.' };
  }

  if (typeof body.url !== 'string') {
    return { ok: false, error: 'The repository URL must be text.' };
  }

  if (body.url.trim() === '') {
    return { ok: false, error: 'Please paste a GitHub repository link.' };
  }

  return { ok: true, url: body.url };
}

// Fetch the three GitHub stages in order. If a stage fails, stop there and
// return its failure result so the route can choose the right HTTP status.
// The shared signal stops the active request and later stages on timeout.
async function analyzeRepository(url, github, signal) {
  if (signal.aborted) {
    return null;
  }

  const repositoryResult = await github.fetchRepository(url, { signal });
  if (signal.aborted) {
    return null;
  }
  if (!repositoryResult.ok) {
    return { ok: false, failure: repositoryResult };
  }

  // A missing README or CONTRIBUTING comes back as ok: true, so it does not
  // stop the analysis.
  const documentationResult = await github.fetchDocumentation(url, { signal });
  if (signal.aborted) {
    return null;
  }
  if (!documentationResult.ok) {
    return { ok: false, failure: documentationResult };
  }

  // "No matching issues" also comes back as ok: true with an empty list.
  const issuesResult = await github.fetchBeginnerIssues(url, { signal });
  if (signal.aborted) {
    return null;
  }
  if (!issuesResult.ok) {
    return { ok: false, failure: issuesResult };
  }

  const issues = {
    labelUsed: issuesResult.labelUsed,
    items: issuesResult.issues,
  };
  if (issuesResult.message) {
    issues.message = issuesResult.message;
  }

  return {
    ok: true,
    body: {
      ok: true,
      repository: repositoryResult.repo,
      documentation: {
        readme: documentationResult.readme,
        contributing: documentationResult.contributing,
      },
      issues,
      roadmap: getContributionRoadmap(),
    },
  };
}

// Send a failed result from src/github.js as a clear JSON error response.
// Unknown reasons become a generic 500 so internal details never leak out.
function sendGithubFailure(response, result) {
  const status = STATUS_BY_REASON[result.reason];

  if (!status) {
    return response.status(500).json({ ok: false, error: INTERNAL_ERROR });
  }

  const message =
    typeof result.error === 'string' && result.error.trim() !== ''
      ? result.error
      : 'GitHub could not be reached right now. Please try again.';

  return response.status(status).json({ ok: false, error: message });
}

// Send a failed result from src/ai.js as a clear JSON error response without
// exposing provider details, request headers, or the server's API key.
function sendAiFailure(response, result) {
  const status = AI_STATUS_BY_REASON[result?.reason];

  if (!status) {
    return response.status(500).json({ ok: false, error: INTERNAL_ERROR });
  }

  const message =
    typeof result.error === 'string' && result.error.trim() !== ''
      ? result.error
      : 'The AI explanation could not be generated right now. Please try again.';

  return response.status(status).json({ ok: false, error: message });
}

/**
 * Build the Express app. Tests can pass a fake `github` object so they never
 * call the real GitHub API. When nothing is passed, the real functions from
 * src/github.js are used. `analysisTimeoutMs` is optional and mostly useful
 * in tests.
 */
export function createApp({
  github = defaultGithub,
  ai = defaultAi,
  analysisTimeoutMs = DEFAULT_ANALYSIS_TIMEOUT_MS,
} = {}) {
  const app = express();

  // Do not advertise the server software, and ask browsers not to guess file
  // types or send full page addresses to other websites.
  app.disable('x-powered-by');
  app.use((request, response, next) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Serve everything inside public/ (index.html, styles.css, app.js) to the browser.
  app.use(express.static(publicFolder));

  // Parse JSON request bodies (for POST /api/analyze). A URL is tiny, so a
  // small 10 kB limit is plenty and protects the server from huge payloads.
  // "strict: false" lets us accept any valid JSON here (for example, a bare
  // string or null) and explain the expected object shape ourselves.
  app.use(express.json({ limit: '10kb', strict: false }));

  // A tiny route the page can call to confirm the server is awake.
  app.get('/api/health', (request, response) => {
    response.json({ status: 'ok', app: 'ContributeGuide' });
  });

  // Analyze one public GitHub repository.
  //
  // Request body:  { "url": "https://github.com/owner/repo" }
  // Success body:  { ok: true, repository, documentation, issues, roadmap }
  app.post('/api/analyze', async (request, response) => {
    // 1. Check the request body before doing any work.
    const input = readRepositoryUrl(request.body);
    if (!input.ok) {
      return response.status(400).json({ ok: false, error: input.error });
    }

    // 2. Give this analysis one abort controller, shared by every GitHub
    //    request. When the overall deadline expires, it cancels the active
    //    request and stops any later stage from starting.
    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), analysisTimeoutMs);

    try {
      const result = await analyzeRepository(input.url, github, controller.signal);

      if (controller.signal.aborted) {
        return response.status(504).json({ ok: false, error: ANALYSIS_TIMEOUT_ERROR });
      }

      if (!result.ok) {
        return sendGithubFailure(response, result.failure);
      }

      // 3. Put the real function outputs into one clean response. The issues
      //    object is shaped as { labelUsed, items, message? } so the frontend
      //    can display a list plus its heading.
      return response.json(result.body);
    } catch {
      if (controller.signal.aborted) {
        return response.status(504).json({ ok: false, error: ANALYSIS_TIMEOUT_ERROR });
      }
      // Never expose the error message or stack trace to the browser.
      return response.status(500).json({ ok: false, error: INTERNAL_ERROR });
    } finally {
      // Clean up the deadline timer on success, failure, and timeout.
      clearTimeout(timerId);
    }
  });

  // Explain one beginner-friendly GitHub issue in simple English using AI.
  //
  // Request body:  { repository, issueNumber?, title, description, labels?, issueUrl }
  // Success body:  { ok: true, explanation, model }
  app.post('/api/explain-issue', async (request, response) => {
    // 1. Validate the issue details before contacting OpenRouter.
    const input = defaultAi.readExplainIssue(request.body);
    if (!input.ok) {
      return response.status(400).json({ ok: false, error: input.error });
    }

    try {
      // 2. The AI module owns the OpenRouter request, timeout, and API key.
      const result = await ai.explainIssue(input.issue);
      if (!result || result.ok !== true) {
        return sendAiFailure(response, result);
      }

      if (typeof result.explanation !== 'string' || result.explanation.trim() === '') {
        return response.status(502).json({
          ok: false,
          error: defaultAi.AI_MESSAGES.malformed,
        });
      }

      const body = { ok: true, explanation: result.explanation.trim() };
      if (typeof result.model === 'string' && result.model.trim() !== '') {
        body.model = result.model.trim();
      }
      return response.json(body);
    } catch {
      // Never expose provider errors, stack traces, or API keys to the browser.
      return response.status(500).json({ ok: false, error: INTERNAL_ERROR });
    }
  });

  // Handle problems that happen before a route runs, such as malformed JSON
  // from express.json(), plus any unexpected error passed to Express.
  app.use((error, request, response, next) => {
    if (response.headersSent) {
      return next(error);
    }

    if (error?.type === 'entity.parse.failed') {
      return response
        .status(400)
        .json({ ok: false, error: 'Request body must be valid JSON.' });
    }

    if (error?.type === 'entity.too.large') {
      return response
        .status(413)
        .json({ ok: false, error: 'Request body is too large.' });
    }

    if (error?.type === 'charset.unsupported') {
      return response
        .status(415)
        .json({ ok: false, error: 'Send the request body as UTF-8 JSON.' });
    }

    return response.status(500).json({ ok: false, error: INTERNAL_ERROR });
  });

  return app;
}

// The app used by src/server.js and by the static files. Tests import
// createApp() so they can swap in a fake GitHub client.
export const app = createApp();
