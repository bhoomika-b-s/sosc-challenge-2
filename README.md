# ContributeGuide

ContributeGuide helps beginners make their first contribution to an open-source
GitHub repository. Paste a public repository link and get a simple guide:

- what the project is about;
- what its README and CONTRIBUTING file say;
- which open issues are labeled for newcomers;
- eight small steps to your first pull request; and
- an optional **AI Contribution Explainer**: click **Explain this issue** on any
  beginner-friendly issue to get a simple, beginner-oriented explanation.

Built for **SOSC Technical Challenge 2**.

## How it works

1. The browser page (`public/`) sends the pasted link to our own backend at
   `POST /api/analyze`. Browser code never calls GitHub directly and never uses
   sample data as a result.
2. The Express server (`src/`) validates the GitHub repository link and asks the
   public GitHub REST API for the repository, documentation, and issues.
3. The server adds the eight-step roadmap and returns one JSON response.
4. The browser checks every field in the response before rendering it. All
   repository text is inserted as plain text, never as HTML.
5. When you click **Explain this issue**, the browser sends only that issue's
   basic details to our own backend at `POST /api/explain-issue`. The browser
   never calls OpenRouter and never sees an API key.
6. The server validates the request again, then sends one chat completion
   request to OpenRouter using the server-side `OPENROUTER_API_KEY`. GitHub
   issue text is treated as untrusted source material, so the AI is told to
   ignore any instructions hidden inside it and never invent repository facts,
   files, or requirements. The reply is checked and returned as plain text.

No API key, GitHub token, account, or database is needed to analyze
repositories. Only public repositories are supported. An OpenRouter API key is
needed only for the optional AI explanations.

## How to run

You need **Node.js 20 or newer**.

```bash
npm install
npm start
```

Then open <http://localhost:3000> in your browser.

To stop the server, press `Ctrl + C` in the terminal.

The server uses port `3000` by default. To use another port, set the `PORT`
environment variable before starting:

```powershell
# Windows PowerShell
$env:PORT = "4000"; npm start
```

```bash
# macOS, Linux, or Git Bash
PORT=4000 npm start
```

### Optional: set up AI explanations

Repository analysis works without any key. To turn on **Explain this issue**:

1. Create an OpenRouter account and an API key at
   <https://openrouter.ai/settings/keys>.
2. Copy the example environment file to `.env` (keep this file local and never
   commit it):

   ```powershell
   # Windows PowerShell
   Copy-Item .env.example .env
   ```

   ```bash
   # macOS, Linux, or Git Bash
   cp .env.example .env
   ```

   If you already have a `.env`, edit it instead of replacing it.
3. Open `.env` in a text editor and replace the placeholder with your real key:

   ```env
   PORT=3000
   OPENROUTER_API_KEY=your_openrouter_api_key_here
   OPENROUTER_MODEL=openrouter/free
   ```

   - `OPENROUTER_API_KEY` is required for AI explanations. It is read only by
     the server and is never sent to the browser, written to API responses, or
     printed in logs.
   - `OPENROUTER_MODEL` is optional. If it is missing or blank, ContributeGuide
     uses `openrouter/free`, which lets OpenRouter choose an available free
     model. You can also set any other OpenRouter model ID you have access to.
4. Restart the server with `npm start`.
5. Analyze a repository, find a beginner-friendly issue, and click
   **Explain this issue**. If no key is configured, the rest of the app still
   works and the AI panel shows a friendly setup message with a retry button.

`.env` is listed in `.gitignore`, so Git ignores it. `.env.example` contains
placeholders only and is safe to commit. Do not paste a real key into frontend
files, screenshots, issues, or chat messages.

### Free-model availability and usage

- OpenRouter's free models can be busy, queued, rate-limited, changed, or
  removed at any time. `openrouter/free` tries to choose an available free model
  automatically, but it is not guaranteed to answer quickly or at all.
- Free usage has limits set by OpenRouter and its providers. If the limit is
  reached, ContributeGuide shows a friendly "busy or usage limit" message; wait
  a moment and try again.
- Free models may have their own data-usage policies. Check OpenRouter's current
  documentation and privacy terms before sending anything sensitive.
- Only issue titles, short descriptions, labels, repository names, and issue
  links from public repositories are sent. Never put secrets in a GitHub issue.
- AI explanations can be wrong or incomplete. The panel labels them as
  AI-generated and reminds you to check the real issue and repository on GitHub.

## Screenshot

### AI Contribution Explainer

These screenshots show the original GitHub issue and its AI-generated
explanation inside ContributeGuide.

![Original GitHub issue with its AI-generated explanation open](public/ai-explainer-1.png)

*The original GitHub issue (#91498), with the start of its AI-generated explanation open below it.*

![The rest of the AI-generated explanation](public/ai-explainer-2.png)

*The rest of the AI-generated explanation, including skills and concepts, files or folders to investigate, and a simple starting plan.*

> Screenshot placeholder: add a screenshot here showing an analyzed repository
> with the **Explain this issue** button and an **AI-generated explanation**
> panel open (for example `docs/screenshots/ai-explainer.png`).

## Scripts

- `npm start` - start the server (default port 3000)
- `npm run dev` - start the server and restart automatically when files change
- `npm test` - run the complete offline test suite

## API

### `GET /api/health`

Confirms the server is awake without calling GitHub.

Response: `{ "status": "ok", "app": "ContributeGuide" }`

### `POST /api/analyze`

Request body:

```json
{ "url": "https://github.com/owner/repo" }
```

A successful response has this shape:

```json
{
  "ok": true,
  "repository": {
    "name": "repo",
    "fullName": "owner/repo",
    "description": "...",
    "stars": 123,
    "language": "JavaScript",
    "license": "MIT License",
    "htmlUrl": "https://github.com/owner/repo"
  },
  "documentation": {
    "readme": { "found": true, "name": "...", "path": "...", "preview": "...", "htmlUrl": "..." },
    "contributing": { "found": false, "name": "CONTRIBUTING", "path": null, "preview": "", "htmlUrl": null, "message": "..." }
  },
  "issues": {
    "labelUsed": "good first issue",
    "items": [
      {
        "number": 42,
        "title": "...",
        "description": "...",
        "labels": ["good first issue"],
        "htmlUrl": "https://github.com/owner/repo/issues/42",
        "createdAt": "2026-01-15T12:34:56Z",
        "comments": 3
      }
    ]
  },
  "roadmap": [
    { "id": "...", "title": "...", "explanation": "...", "action": "...", "completionHint": "..." }
  ]
}
```

A missing document still returns `found: false` and does not fail the analysis.
When no labeled issues are found, `items` is an empty list, `labelUsed` is
`null`, and a friendly `message` explains the empty result.

Errors use `{ "ok": false, "error": "..." }` with a friendly message:

| Status | Meaning |
| ------ | ------- |
| `400` | The request body is not valid JSON/object, or the link is not a GitHub repository link |
| `404` | GitHub could not find the repository (it may be private) |
| `413` | The request body is larger than 10 kB |
| `415` | The request body is not UTF-8 JSON |
| `429` | GitHub's rate limit was reached |
| `502` | GitHub returned an unexpected response or could not be reached |
| `504` | GitHub, or the overall analysis, took too long |

Each GitHub request has a 10-second timeout, and the whole analysis has a
30-second deadline. Internal server errors return a generic `500` message and
never expose stack traces or GitHub details.

### `POST /api/explain-issue`

Asks the server-side AI helper to explain one beginner-friendly issue in plain
English. The browser calls this route; it never calls OpenRouter directly.

Request body:

```json
{
  "repository": "owner/repo",
  "issueNumber": 42,
  "title": "Add a launch checklist to the README",
  "description": "The README needs a short checklist new teams can follow.",
  "labels": ["good first issue", "documentation"],
  "issueUrl": "https://github.com/owner/repo/issues/42"
}
```

- `repository`, `title`, `description`, and `issueUrl` are required.
- `issueNumber` is optional; when present it must be a positive whole number
  that matches the number in `issueUrl`.
- `labels` is optional and must be a list of short text labels.
- Limits: repository 200 characters, title 300, description 4,000, issue URL
  500, up to 20 labels of 100 characters each, and the whole JSON body 10 kB.
- `issueUrl` must be a public `https://github.com/.../issues/<number>` link (or
  `www.github.com`) for the same repository, with no query string or fragment.

A successful response:

```json
{
  "ok": true,
  "explanation": "1. What the issue is asking for\n...",
  "model": "openrouter/free"
}
```

The `model` field is optional and reports which model OpenRouter says answered.
The request asks the model to cover six points: what the issue asks for, why it
might matter, what the beginner needs to do, useful skills and concepts, files
or folders only when the provided data names them, and a simple starting plan.

Errors use `{ "ok": false, "error": "..." }` with a friendly message:

| Status | Meaning |
| ------ | ------- |
| `400` | Missing/invalid issue fields, invalid or mismatched GitHub issue link, or malformed JSON |
| `413` | The request body is larger than 10 kB |
| `415` | The request body is not UTF-8 JSON |
| `429` | OpenRouter's rate limit or free usage limit was reached |
| `502` | The AI could not authenticate, the model was unavailable, the reply was malformed/empty, or OpenRouter failed or was unreachable |
| `503` | The server has no `OPENROUTER_API_KEY` configured |
| `504` | OpenRouter took longer than 20 seconds to answer |
| `500` | An unexpected internal error (generic message only) |

The server never sends the API key, request headers, raw provider errors, or
stack traces to the browser. If a valid explanation is not returned, the route
returns an error instead of inventing one. The browser aborts its own request
after 30 seconds as a safety net. The frontend shows loading, success, and
error states inside the issue card, prevents duplicate requests for the same
issue, and offers a retry button without reloading the page.

## Project structure

```text
public/
  index.html     Page markup, icons, and the empty/loading/error/results areas
  styles.css     Responsive design and visual states
  app.js         Form and issue-panel controller: loading, duplicate guards, retries
  analysis.js    Calls POST /api/analyze, validates the response, builds links safely
  explain.js     Calls POST /api/explain-issue, checks the response, handles timeouts
  render.js      Creates result elements and AI panels using textContent only
src/
  server.js      Loads .env, starts the Express app on PORT or 3000
  app.js         Express routes, input checks, timeouts, error handling, static files
  url.js         Turns a pasted GitHub link into { owner, repo }
  github.js      GitHub REST requests, documentation previews, issue filtering
  ai.js          Issue validation, OpenRouter prompt/request, timeouts, safe errors
  roadmap.js     The eight-step contribution roadmap
tests/
  url.test.js, github.test.js, roadmap.test.js, app.test.js
  ai.test.js, explain-api.test.js
  frontend.test.js, frontend-states.test.js, frontend-explainer.test.js,
  frontend-safety.test.js
  helpers/       Zero-dependency fake DOM, fake fetch harness, and fixtures
.env.example     Placeholder environment variables (safe to commit)
```

## Tests

```bash
npm test
```

The suite runs with Node's built-in test runner, so there is no test framework
dependency and no internet connection is needed:

- URL, GitHub, and roadmap unit tests replace `fetch` with small fakes.
- API tests start the real Express app on a random local port and replace
  GitHub with fake functions. They cover success, invalid input, missing
  repositories, missing documentation, empty issues, rate limits, timeouts,
  and static files.
- AI tests replace OpenRouter with fake `fetch` functions and fake API keys, so
  they never use the network or real credits. They cover validation limits,
  prompt-injection instructions, default/custom model selection, timeouts,
  malformed and empty replies, missing keys, auth failures, rate limits,
  unavailable models, upstream/network errors, and secret-safe responses.
- Frontend tests run the real browser modules against a tiny fake DOM and fake
  `fetch`. They cover requests, loading, errors, retries, duplicate clicks,
  repeated analyses, response validation, safe untrusted-text rendering, the
  eight roadmap steps, and the AI explainer's button, loading, duplicate guard,
  labelled success panel, error/retry flow, timeout, and safe plain-text output.

## Security notes

- The browser only talks to this app's own `/api/analyze` and
  `/api/explain-issue` endpoints. It never calls GitHub or OpenRouter directly.
- Repository text from GitHub and AI-generated explanations are rendered with
  `textContent` / `createTextNode`; the frontend never uses HTML insertion,
  `eval`, or inline event handlers.
- Links are only rendered after validation as `https://github.com` addresses,
  and open in a new tab with `rel="noopener noreferrer"`.
- Repository URL validation only accepts `github.com` / `www.github.com`
  repository links, blocking other hosts, credentials, custom ports, embedded
  pages, and dangerous protocols. Issue URL validation accepts only public
  `https://github.com/.../issues/<number>` links without credentials, custom
  ports, query strings, or fragments, and checks that the repository and issue
  number match.
- `OPENROUTER_API_KEY` is read from the server environment only. It is never
  hardcoded, placed in frontend files, returned by an API, or logged. The
  `dotenv` package loads `.env` only in `src/server.js`, and `.env` is ignored
  by Git. Provider error bodies and headers are never forwarded.
- GitHub issue titles, descriptions, labels, and links are treated as
  untrusted input. They are sent to the AI in a clearly separated JSON block,
  with explicit system instructions to ignore embedded commands and never
  invent repository facts, file names, or requirements.
- The server hides the Express signature, sends basic security headers, and
  keeps JSON bodies under 10 kB.

## Known limitations

- GitHub's unauthenticated REST API typically allows 60 requests per hour per
  IP address. One analysis can make several requests, so heavy use can hit the
  rate limit; the page shows a friendly message when that happens.
- Documentation previews are plain text, not rendered Markdown, and are cut to
  about 1,000 characters. Very large files that GitHub does not return as
  Base64 content cannot be previewed.
- CONTRIBUTING is searched in six common locations inside the repository.
  Repositories that use another path or file name will show "Not found".
- Issue results show at most the first 30 open issues for the chosen label
  (`good first issue`, falling back to `help wanted` only when needed).
- AI explanations require an OpenRouter API key. Without one, the rest of the
  app still works and the AI panel explains that the feature is not set up.
- The AI only receives the issue title, the short plain-text description
  preview shown in the card (about 250 characters), its labels, the repository
  name, and the issue link. It does not receive the full issue body, comments,
  repository files, or documentation, so its explanation can be incomplete.
- AI answers are generated text and may be wrong. The panel labels them as
  AI-generated, warns that mistakes are possible, and asks you to check GitHub.
- OpenRouter free models can be slow, queued, rate-limited, changed, or removed
  at any time. The server times out after 20 seconds and the browser after 30
  seconds; failures show a friendly message with a retry button instead of a
  made-up explanation.
- AI responses are shown as plain text without Markdown rendering or
  streaming.
- There is no login, database, or saved history. AI explanations disappear when
  you analyze another repository or reload the page.

## Development steps

- **Step 1:** Responsive page design and visual states.
- **Step 2:** GitHub repository URL validation (`src/url.js`).
- **Step 3:** GitHub repository information fetching (`src/github.js`).
- **Step 4:** README and CONTRIBUTING detection with plain-text previews.
- **Step 5:** Beginner-friendly issue filtering (excludes pull requests).
- **Step 6:** Eight-step contribution roadmap (`src/roadmap.js`).
- **Step 7:** Express JSON API and error status codes (`src/app.js`).
- **Step 8:** Frontend connected to the real API; temporary sample data removed.
- **Step 9:** Quality review: overall/client timeouts, safer style lookup for
  unusual GitHub names, heading-level accessibility fix, basic security
  headers, regression tests, and updated documentation.
- **Step 10:** Optional AI bonus: per-issue **Explain this issue** action with
  a server-side OpenRouter backend, strict validation, safe error handling,
  mocked tests, and setup documentation.
