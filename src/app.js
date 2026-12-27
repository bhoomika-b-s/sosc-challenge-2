import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as defaultGithub from './github.js';
import { getContributionRoadmap } from './roadmap.js';

// In ES modules, "__dirname" does not exist by default. We rebuild it from
// this file's location so we can find the public/ folder reliably,
// no matter which folder the server is started from.
const currentFolder = path.dirname(fileURLToPath(import.meta.url));
const publicFolder = path.join(currentFolder, '..', 'public');

// A friendly message for truly unexpected server errors. We never send stack
// traces or raw error details to the browser.
const INTERNAL_ERROR = 'Something went wrong on the server. Please try again.';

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

/**
 * Build the Express app. Tests can pass a fake `github` object so they never
 * call the real GitHub API. When nothing is passed, the real functions from
 * src/github.js are used.
 */
export function createApp({ github = defaultGithub } = {}) {
  const app = express();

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

    try {
      // 2. Validate the link and fetch the repository. If this fails, stop:
      //    there is no point asking GitHub for files or issues.
      const repositoryResult = await github.fetchRepository(input.url);
      if (!repositoryResult.ok) {
        return sendGithubFailure(response, repositoryResult);
      }

      // 3. Fetch README + CONTRIBUTING. A missing document comes back as
      //    ok: true with found: false, so it does not stop the analysis.
      const documentationResult = await github.fetchDocumentation(input.url);
      if (!documentationResult.ok) {
        return sendGithubFailure(response, documentationResult);
      }

      // 4. Fetch beginner-friendly issues. "No matching issues" also comes
      //    back as ok: true with an empty list, so it does not stop here.
      const issuesResult = await github.fetchBeginnerIssues(input.url);
      if (!issuesResult.ok) {
        return sendGithubFailure(response, issuesResult);
      }

      // 5. Put the real function outputs into one clean response. The issues
      //    object is shaped as { labelUsed, items, message? } so the frontend
      //    can display a list plus its heading.
      const issues = {
        labelUsed: issuesResult.labelUsed,
        items: issuesResult.issues,
      };
      if (issuesResult.message) {
        issues.message = issuesResult.message;
      }

      return response.json({
        ok: true,
        repository: repositoryResult.repo,
        documentation: {
          readme: documentationResult.readme,
          contributing: documentationResult.contributing,
        },
        issues,
        roadmap: getContributionRoadmap(),
      });
    } catch {
      // Never expose the error message or stack trace to the browser.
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
