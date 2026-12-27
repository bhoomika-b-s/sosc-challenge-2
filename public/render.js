// ============================================================================
// public/render.js - turns one validated analysis into page elements.
//
// Safety: every piece of text from a repository (names, descriptions, README
// text, issue titles, labels, roadmap wording) is added with textContent or
// createTextNode, so it always appears as plain text. We never insert raw HTML.
// Links have already been checked by validateAnalysis() to be https://github.com
// addresses before they reach this file.
// ============================================================================

// ---------- Element helpers ----------

function createElement(doc, tag, className, text) {
  const element = doc.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// Create an icon that reuses one of the <symbol> drawings in index.html.
function createIcon(doc, name) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = doc.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#icon-${name}`);
  svg.append(use);
  return svg;
}

// Create a link that opens a GitHub page in a new tab.
function createExternalLink(doc, url, text, className) {
  const link = createElement(doc, 'a', className, text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

// ---------- Formatting helpers ----------

function formatNumber(value) {
  return new Intl.NumberFormat('en-US').format(value); // 1284 -> "1,284"
}

function pluralize(count, singular) {
  return `${count} ${count === 1 ? singular : singular + 's'}`;
}

// GitHub's language colours, so the little dot looks familiar.
const LANGUAGE_COLORS = {
  JavaScript: '#f1e05a',
  TypeScript: '#3178c6',
  Python: '#3572a5',
  HTML: '#e34c26',
  CSS: '#563d7c',
  Java: '#b07219',
  'C++': '#f34b7d',
  Ruby: '#701516',
  Go: '#00add8',
};

// Issue labels come from each repository, so we cannot know every name in
// advance. A few common ones get a nice colour; anything else stays neutral.
const LABEL_TONES = {
  'good first issue': 'green',
  'help wanted': 'purple',
  documentation: 'blue',
  bug: 'red',
  enhancement: 'teal',
  testing: 'amber',
  frontend: 'indigo',
};

// ---------- Repository information ----------

function createStat(doc, iconOrDot, value, label) {
  const item = createElement(doc, 'li', 'stat');
  const text = createElement(doc, 'span', 'stat-text');
  text.append(
    createElement(doc, 'span', 'stat-value', value),
    createElement(doc, 'span', 'stat-label', label)
  );
  item.append(iconOrDot, text);
  return item;
}

function createLanguageStat(doc, language) {
  const dot = createElement(doc, 'span', 'language-dot');
  // Object.hasOwn keeps unusual names like "constructor" or "__proto__" from
  // matching built-in object properties instead of our colour table.
  const color = Object.hasOwn(LANGUAGE_COLORS, language) ? LANGUAGE_COLORS[language] : '#64748b';
  dot.style.backgroundColor = color;
  dot.setAttribute('aria-hidden', 'true');
  return createStat(doc, dot, language || 'Not specified', 'language');
}

function renderRepository(doc, repo) {
  const container = doc.querySelector('#repo-overview');
  container.replaceChildren();

  const card = createElement(doc, 'article', 'card repo-card');
  const top = createElement(doc, 'div', 'repo-top');

  const identity = createElement(doc, 'div', 'repo-identity');
  const avatarText = (repo.name.slice(0, 2) || '?').toUpperCase();
  const avatar = createElement(doc, 'div', 'repo-avatar', avatarText);
  avatar.setAttribute('aria-hidden', 'true');

  const nameHeading = createElement(doc, 'h2', 'repo-name');
  nameHeading.append(
    createElement(doc, 'span', 'repo-owner', `${repo.owner} /`),
    doc.createTextNode(` ${repo.name}`)
  );
  identity.append(avatar, nameHeading);

  const actions = createElement(doc, 'div', 'repo-actions');
  actions.append(createElement(doc, 'span', 'chip chip--live', 'From GitHub'));

  const repoLink = createExternalLink(doc, repo.htmlUrl, 'View on GitHub', 'button button--secondary');
  repoLink.append(createIcon(doc, 'arrow-up-right'));
  actions.append(repoLink);
  top.append(identity, actions);

  const description = createElement(doc, 'p', 'repo-description', repo.description);

  const stats = createElement(doc, 'ul', 'repo-stats');
  stats.append(
    createStat(doc, createIcon(doc, 'star'), formatNumber(repo.stars), 'stars'),
    createLanguageStat(doc, repo.language),
    createStat(doc, createIcon(doc, 'scale'), repo.license, 'license')
  );

  card.append(top, description, stats);
  container.append(card);
}

// ---------- Documentation ----------

function renderDocCard(doc, documentData, title, iconName) {
  const card = createElement(doc, 'article', 'card doc-card');
  const header = createElement(doc, 'div', 'doc-header');

  const iconTile = createElement(doc, 'span', 'icon-tile');
  iconTile.append(createIcon(doc, iconName));

  const heading = createElement(doc, 'div', 'doc-heading');
  heading.append(
    createElement(doc, 'h3', 'doc-title', title),
    createElement(doc, 'p', 'doc-path', documentData.found ? documentData.path : 'No file found')
  );

  const status = createElement(
    doc,
    'span',
    `chip ${documentData.found ? 'chip--found' : 'chip--missing'}`,
    documentData.found ? 'Found' : 'Not found'
  );

  header.append(iconTile, heading, status);

  if (!documentData.found) {
    card.append(header, createElement(doc, 'p', 'doc-empty', documentData.message));
    return card;
  }

  if (documentData.preview.trim() === '') {
    card.append(
      header,
      createElement(doc, 'p', 'doc-empty', 'This file was found, but it has no readable text to preview.')
    );
  } else {
    card.append(header, createElement(doc, 'div', 'doc-preview', documentData.preview));
  }

  if (documentData.htmlUrl) {
    const footer = createElement(doc, 'div', 'doc-footer');
    const fileLink = createExternalLink(
      doc,
      documentData.htmlUrl,
      `Open ${documentData.path} on GitHub`,
      'text-link'
    );
    fileLink.append(createIcon(doc, 'arrow-up-right'));
    footer.append(fileLink);
    card.append(footer);
  }

  return card;
}

function renderDocumentation(doc, documentation) {
  const grid = doc.querySelector('#docs-grid');
  grid.replaceChildren(
    renderDocCard(doc, documentation.readme, 'README', 'book'),
    renderDocCard(doc, documentation.contributing, 'CONTRIBUTING', 'file')
  );
}

// ---------- Beginner-friendly issues ----------

function createEmptyState(doc, iconName, title, text) {
  const box = createElement(doc, 'div', 'empty-state');
  box.append(
    createIcon(doc, iconName),
    createElement(doc, 'h3', '', title),
    createElement(doc, 'p', '', text)
  );
  return box;
}

function createCommentCount(doc, count) {
  const wrap = createElement(doc, 'span', 'issue-comments');
  wrap.append(createIcon(doc, 'comment'), doc.createTextNode(pluralize(count, 'comment')));
  return wrap;
}

function createIssueCard(doc, issue, { setupExplainIssue } = {}) {
  const card = createElement(doc, 'article', 'card issue-card');

  const meta = createElement(doc, 'div', 'issue-meta');
  meta.append(createElement(doc, 'span', 'issue-number', `#${issue.number}`));
  if (typeof issue.comments === 'number') {
    meta.append(createCommentCount(doc, issue.comments));
  }

  const title = createElement(doc, 'h3', 'issue-title');
  title.append(createExternalLink(doc, issue.htmlUrl, issue.title));

  const description = createElement(doc, 'p', 'issue-description', issue.description);

  card.append(meta, title, description);

  if (issue.labels.length > 0) {
    const labelList = createElement(doc, 'ul', 'label-list');
    for (const label of issue.labels) {
      // Labels come from GitHub, so check the table safely (see createLanguageStat).
      const key = label.toLowerCase();
      const tone = Object.hasOwn(LABEL_TONES, key) ? LABEL_TONES[key] : 'neutral';
      labelList.append(createElement(doc, 'li', `issue-label issue-label--${tone}`, label));
    }
    card.append(labelList);
  }

  if (typeof setupExplainIssue === 'function') {
    const aiSection = createElement(doc, 'div', 'issue-ai');
    const panelId = `issue-explanation-${issue.number}`;

    const button = createElement(
      doc,
      'button',
      'button button--secondary button--ai issue-explain-button'
    );
    button.setAttribute('type', 'button');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-busy', 'false');
    button.setAttribute('aria-controls', panelId);

    const icon = createIcon(doc, 'sparkles');
    const label = createElement(doc, 'span', 'issue-explain-label', 'Explain this issue');
    button.append(icon, label);

    const panel = createElement(doc, 'div', 'ai-explanation');
    panel.setAttribute('id', panelId);
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', `AI-generated explanation for issue #${issue.number}`);
    panel.setAttribute('aria-live', 'polite');
    panel.hidden = true;

    // Let the page controller wire up clicks, loading, errors, and retries for
    // this card. It is called once per issue while the card is being built.
    setupExplainIssue(issue, { button, label, panel });
    aiSection.append(button, panel);
    card.append(aiSection);
  }

  const footer = createElement(doc, 'div', 'issue-footer');
  const issueLink = createExternalLink(doc, issue.htmlUrl, 'Open issue on GitHub', 'text-link');
  issueLink.append(createIcon(doc, 'arrow-up-right'));
  footer.append(issueLink);
  card.append(footer);

  return card;
}

function renderIssues(doc, issueData, options = {}) {
  const grid = doc.querySelector('#issues-list');
  const summary = doc.querySelector('#issues-summary');
  grid.replaceChildren();

  if (issueData.items.length === 0) {
    summary.textContent = issueData.message;
    grid.append(
      createEmptyState(
        doc,
        'issue',
        'No beginner-friendly issues found right now',
        'There are no open issues labeled "good first issue" or "help wanted" at the moment. You can still browse this repository\'s issues on GitHub and ask the maintainers where help is welcome.'
      )
    );
    return;
  }

  summary.textContent = `Showing ${pluralize(issueData.items.length, 'open issue')} labeled "${issueData.labelUsed}".`;

  for (const issue of issueData.items) {
    grid.append(createIssueCard(doc, issue, options));
  }
}

// ---------- AI explanation panel ----------

// Show a small loading message inside the selected issue's AI panel.
export function renderExplanationLoading(doc, panel) {
  panel.hidden = false;
  panel.className = 'ai-explanation ai-explanation--loading';

  const status = createElement(doc, 'div', 'ai-status');
  const spinner = createElement(doc, 'span', 'spinner spinner--small');
  spinner.setAttribute('aria-hidden', 'true');
  status.append(
    spinner,
    createElement(doc, 'p', 'ai-status-text', 'Asking the AI for a simple explanation…')
  );
  panel.replaceChildren(status);
}

// Show a successful AI explanation as plain text inside a clearly labelled
// panel. The explanation is inserted with textContent, never as HTML.
export function renderExplanationReady(doc, panel, explanation) {
  panel.hidden = false;
  panel.className = 'ai-explanation ai-explanation--ready';

  const heading = createElement(doc, 'h4', 'ai-panel-title');
  heading.append(createIcon(doc, 'sparkles'), doc.createTextNode('AI-generated explanation'));

  const note = createElement(
    doc,
    'p',
    'ai-note',
    'AI can make mistakes. Check the issue and repository on GitHub before you start.'
  );
  const text = createElement(doc, 'div', 'ai-explanation-text', explanation);

  panel.replaceChildren(heading, note, text);
}

// Show a friendly error and an optional retry button inside the AI panel.
export function renderExplanationError(doc, panel, message, onRetry) {
  panel.hidden = false;
  panel.className = 'ai-explanation ai-explanation--error';

  const title = createElement(doc, 'p', 'ai-error-title', 'Could not create an AI explanation');
  const text = createElement(doc, 'p', 'ai-error-message', message);
  panel.replaceChildren(title, text);

  if (typeof onRetry === 'function') {
    const retry = createElement(doc, 'button', 'button button--secondary ai-retry-button', 'Try again');
    retry.setAttribute('type', 'button');
    retry.addEventListener('click', () => onRetry());
    panel.append(retry);
  }
}

// ---------- Contribution roadmap ----------

function renderRoadmap(doc, steps) {
  const list = doc.querySelector('#roadmap-list');
  list.replaceChildren();

  steps.forEach((step, index) => {
    const item = createElement(doc, 'li', 'roadmap-step');
    item.setAttribute('data-step-id', step.id);

    // The <ol> already tells screen readers the step number, so the big
    // circle is hidden from them.
    const number = createElement(doc, 'span', 'roadmap-number', String(index + 1));
    number.setAttribute('aria-hidden', 'true');

    const content = createElement(doc, 'div', 'roadmap-content');
    content.append(
      createElement(doc, 'h3', 'roadmap-title', step.title),
      createElement(doc, 'p', 'roadmap-text', step.explanation)
    );

    const action = createElement(doc, 'p', 'roadmap-action');
    action.append(
      createElement(doc, 'strong', 'roadmap-label', 'Action: '),
      doc.createTextNode(step.action)
    );

    const hint = createElement(doc, 'p', 'roadmap-hint');
    hint.append(
      createElement(doc, 'strong', 'roadmap-label', 'Done when: '),
      doc.createTextNode(step.completionHint)
    );

    content.append(action, hint);
    item.append(number, content);
    list.append(item);
  });
}

// ---------- Whole analysis ----------

// Render one validated analysis object into the page. Pass setupExplainIssue
// to add the optional AI button to each beginner-friendly issue card.
export function renderAnalysis(doc, analysis, options = {}) {
  renderRepository(doc, analysis.repository);
  renderDocumentation(doc, analysis.documentation);
  renderIssues(doc, analysis.issues, options);
  renderRoadmap(doc, analysis.roadmap);
}
