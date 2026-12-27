# ContributeGuide

ContributeGuide helps beginners make their first contribution to an open-source
GitHub repository. Paste a public repository link and get a simple guide:

- what the project is about;
- what its README and CONTRIBUTING file say;
- which open issues are labeled for newcomers; and
- eight small steps to your first pull request.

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

No API key, GitHub token, account, or database is needed. Only public
repositories are supported.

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

## Project structure

```text
public/
  index.html     Page markup, icons, and the empty/loading/error/results areas
  styles.css     Responsive design and visual states
  app.js         Form controller: loading state, duplicate guard, errors, retries
  analysis.js    Calls POST /api/analyze, validates the response, builds links safely
  render.js      Creates result elements using textContent only
src/
  server.js      Starts the Express app on PORT or 3000
  app.js         Express routes, input checks, timeouts, error handling, static files
  url.js         Turns a pasted GitHub link into { owner, repo }
  github.js      GitHub REST requests, documentation previews, issue filtering
  roadmap.js     The eight-step contribution roadmap
tests/
  url.test.js, github.test.js, roadmap.test.js, app.test.js
  frontend.test.js, frontend-states.test.js, frontend-safety.test.js
  helpers/       Zero-dependency fake DOM, fake fetch harness, and fixtures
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
- Frontend tests run the real browser modules against a tiny fake DOM and fake
  `fetch`. They cover requests, loading, errors, retries, duplicate clicks,
  repeated analyses, response validation, safe untrusted-text rendering, and
  the eight roadmap steps.

## Security notes

- The browser only talks to this app's own `/api/analyze` endpoint.
- Repository text from GitHub is rendered with `textContent` / `createTextNode`;
  the frontend never uses HTML insertion, `eval`, or inline event handlers.
- Links are only rendered after validation as `https://github.com` addresses,
  and open in a new tab with `rel="noopener noreferrer"`.
- Repository URL validation only accepts `github.com` / `www.github.com`
  repository links, blocking other hosts, credentials, custom ports, embedded
  pages, and dangerous protocols.
- The server hides the Express signature, sends basic security headers, keeps
  JSON bodies under 10 kB, and uses no secrets or API keys.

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
- There is no login, database, saved history, or AI feature yet. The optional
  AI bonus is reserved for a later step.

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
