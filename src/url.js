// ============================================================================
// src/url.js - turns a pasted GitHub link into { owner, repo }, or an error.
//
// Usage:
//   parseRepoUrl("https://github.com/facebook/react")
//     -> { ok: true, owner: "facebook", repo: "react" }
//   parseRepoUrl("https://github.com/facebook")
//     -> { ok: false, error: "This link points to a GitHub profile, ..." }
//
// We return a result object instead of throwing an error, so the caller can
// simply check "if (!result.ok)" and show "result.error" to the user.
// ============================================================================

// GitHub owner names may contain letters, numbers, and hyphens,
// but cannot start or end with a hyphen.
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/;

// Repository names may also contain dots and underscores (for example "next.js").
const REPO_PATTERN = /^[A-Za-z0-9._-]+$/;

// The example we show in error messages so the user knows what a good link looks like.
const EXAMPLE = 'https://github.com/owner/repo';

// Small helper so every failure has the same shape: { ok: false, error }.
function fail(message) {
  return { ok: false, error: message };
}

export function parseRepoUrl(input) {
  // 1. Make sure we actually have some text, and trim spaces around it.
  if (typeof input !== 'string' || input.trim() === '') {
    return fail('Please paste a GitHub repository link.');
  }
  let text = input.trim();

  // 2. If the link has no protocol ("https://"), add it so the built-in URL
  //    parser can understand links like "github.com/facebook/react".
  //    This pattern means "a scheme followed by ://".
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    text = 'https://' + text;
  }

  // 3. Let Node's built-in URL parser split the link into pieces:
  //    protocol, hostname, path, query, and so on. It throws an error for
  //    text that is not a URL at all.
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return fail(`That doesn't look like a valid link. Paste a repository link like ${EXAMPLE}.`);
  }

  // 4. Only regular web links are allowed (not ftp://, file://, and so on).
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return fail(`Use a regular web link that starts with http:// or https://, like ${EXAMPLE}.`);
  }

  // 5. Links such as https://user@github.com/... are not normal repository links.
  if (parsed.username || parsed.password) {
    return fail(`Links with a username or password are not supported. Paste the repository link directly, like ${EXAMPLE}.`);
  }

  // 6. The website must be GitHub itself: "github.com" or "www.github.com".
  //    A custom port (like :8080) is not part of a normal GitHub link either.
  const hostname = parsed.hostname.toLowerCase();
  const isGithub = hostname === 'github.com' || hostname === 'www.github.com';
  if (!isGithub || parsed.port !== '') {
    return fail(`That link is not from GitHub. Paste a public repository link like ${EXAMPLE}.`);
  }

  // 7. Look at the path, for example "/facebook/react".
  //    Anything after "?" or "#" is ignored automatically because we only
  //    read parsed.pathname. Trailing slashes are removed first.
  const path = parsed.pathname.replace(/\/+$/, '');
  const parts = path.split('/'); // "/facebook/react" -> ["", "facebook", "react"]

  // Only the website (https://github.com) was given.
  if (parts.length === 1) {
    return fail(`This link is missing the owner and repository name. Paste a link like ${EXAMPLE}.`);
  }

  // Only an owner was given, for example https://github.com/facebook.
  if (parts.length === 2) {
    return fail(`This link points to a GitHub profile, not a repository. A repository link looks like ${EXAMPLE}.`);
  }

  // More than two parts means a page inside a repository, such as /issues,
  // /pull/12, /settings, or /tree/main/src. Those are not repository links.
  // (A double slash in the middle, like /facebook//react, also lands here.)
  if (parts.length !== 3) {
    return fail(`This link points to a page inside a repository. Use the repository's main link, like ${EXAMPLE}.`);
  }

  const owner = parts[1];

  // 8. A clone link may end in ".git" (react.git). That suffix is not part
  //    of the repository name, so remove it. "i" makes it case-insensitive.
  const repo = parts[2].replace(/\.git$/i, '');

  // 9. Finally, check that the owner and repository name look like real GitHub
  //    names. URLs with spaces (turned into %20) or odd symbols fail here.
  const isValidOwner = OWNER_PATTERN.test(owner);
  const isValidRepo = REPO_PATTERN.test(repo) && repo !== '.' && repo !== '..';
  if (!isValidOwner || !isValidRepo) {
    return fail(`The owner or repository name looks invalid. Check the link and try something like ${EXAMPLE}.`);
  }

  // 10. Everything passed. Return the two useful pieces.
  return { ok: true, owner, repo };
}
