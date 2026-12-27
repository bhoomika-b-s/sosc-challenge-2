# ContributeGuide

ContributeGuide helps beginners make their first contribution to an open-source
GitHub repository. Paste a public repository link and get a simple guide:
what the project is about, what its docs say, which beginner-friendly issues
are open, and the steps to your first pull request.

Built for **SOSC Technical Challenge 2**.

## Status

Step 1 complete: the responsive page design was built, originally with a
temporary sample repository for design review. Step 8 removed that sample file
and connected the page to real analysis results.

Step 2 complete: `src/url.js` turns a pasted GitHub link into an owner and
repository name (or a friendly error), with unit tests in `tests/url.test.js`.

Step 3 complete: `src/github.js` fetches basic public repository information
from the GitHub REST API, with a 10-second timeout and friendly error messages.
Automated tests in `tests/github.test.js` use a fake fetch, so they never call
GitHub. Nothing is connected to the page or to an Express route yet.

Step 4 complete: `src/github.js` also fetches the README (via GitHub's `/readme`
endpoint) and searches the usual locations for CONTRIBUTING. Files are decoded
from Base64 into UTF-8 and cleaned into plain-text previews of about 1,000
characters. Missing documents return a friendly `found: false` result. Still not
connected to the page or to an Express route.

Step 5 complete: `fetchBeginnerIssues()` in `src/github.js` fetches open issues
labeled `good first issue` (falling back to `help wanted` only when needed),
excludes pull requests, and returns clean issue summaries with a 250-character
description preview. Still not connected to the page or to an Express route.

Step 6 complete: `src/roadmap.js` provides `getContributionRoadmap()`, which
returns eight beginner-friendly contribution steps in order. Each step has an
ID, title, explanation, action, and completion hint, with unit tests in
`tests/roadmap.test.js`. The roadmap is not connected to the page or to an
Express route yet.

Step 7 complete: `src/app.js` now serves a small JSON API. `GET /api/health`
confirms the server is running, and `POST /api/analyze` accepts
`{ "url": "https://github.com/owner/repo" }` and returns the repository,
documentation, beginner-friendly issues, and roadmap from the existing
functions. Errors use clear messages and suitable HTTP status codes.
`tests/app.test.js` tests the routes offline with a fake GitHub. The page was
connected to this API in Step 8.

Step 8 complete: `public/app.js` connects the Analyze form to `POST /api/analyze`
without reloading the page. Before the first analysis the page shows a welcoming
empty state, while a request runs it shows a loading indicator and disables the
Analyze button, and failures show a friendly error message. Successful analyses
render the real repository overview, README and CONTRIBUTING previews, actual
beginner-friendly issues, and all eight roadmap steps. The browser never calls
GitHub directly, validates every API response before rendering, and adds all
repository text as plain text rather than HTML. The temporary
`public/sample-data.js` file has been removed. Frontend tests in
`tests/frontend*.test.js` use a small fake DOM and fake fetch, so they need no
browser or internet connection.

## How to run

You need Node.js 20 or newer.

```bash
npm install
npm start
```

Then open <http://localhost:3000> in your browser.

To stop the server, press `Ctrl + C` in the terminal.

## Scripts

- `npm start` - start the server on port 3000
- `npm run dev` - start the server and restart automatically when files change
- `npm test` - run the tests
