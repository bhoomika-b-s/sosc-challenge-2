// ============================================================================
// Step 1: turns the sample analysis into the page you see.
//
// This file does NOT talk to GitHub yet. The data comes from sample-data.js.
// In Step 8 we swap that sample for the real /api/analyze response. The
// render functions are already shaped for that data, so most of this stays.
//
// Safety: text from a repository (names, descriptions, README text, issue
// titles) is untrusted. Every piece of text is added with textContent, which
// always shows it as plain text. We never use innerHTML.
// ============================================================================

import { sampleAnalysis } from './sample-data.js';

// ---------- Element helpers ----------

// Create an element, give it a class name, and optionally add plain text.
function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// Create an icon that reuses one of the <symbol> drawings in index.html.
function createIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#icon-${name}`);
  svg.append(use);
  return svg;
}

// Create a link that opens a GitHub page in a new tab.
function createExternalLink(url, text, className) {
  const link = createElement('a', className, text);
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

// ---------- Repository Analyzer ----------

function renderRepoOverview(repo) {
  const container = document.querySelector('#repo-overview');
  container.replaceChildren();

  const card = createElement('article', 'card repo-card');

  // Top row: avatar + "owner / name" on the left, sample chip + button on the right.
  const top = createElement('div', 'repo-top');

  const identity = createElement('div', 'repo-identity');
  const avatar = createElement('div', 'repo-avatar', repo.name.slice(0, 2).toUpperCase());
  avatar.setAttribute('aria-hidden', 'true');

  const nameHeading = createElement('h2', 'repo-name');
  nameHeading.append(
    createElement('span', 'repo-owner', `${repo.owner} /`),
    document.createTextNode(` ${repo.name}`)
  );
  identity.append(avatar, nameHeading);

  const actions = createElement('div', 'repo-actions');
  actions.append(createElement('span', 'chip chip--sample', 'Sample data'));

  const repoLink = createExternalLink(repo.htmlUrl, 'View on GitHub', 'button button--secondary');
  repoLink.append(createIcon('arrow-up-right'));
  actions.append(repoLink);

  top.append(identity, actions);

  // Description
  const description = createElement('p', 'repo-description', repo.description);

  // Stats: stars, language, license
  const stats = createElement('ul', 'repo-stats');
  stats.append(
    createStat(createIcon('star'), formatNumber(repo.stars), 'stars'),
    createLanguageStat(repo.language),
    createStat(createIcon('scale'), repo.license || 'No license', 'license')
  );

  card.append(top, description, stats);
  container.append(card);
}

// One stat pill: an icon (or coloured dot), a value, and a small label.
function createStat(iconOrDot, value, label) {
  const item = createElement('li', 'stat');
  const text = createElement('span', 'stat-text');
  text.append(
    createElement('span', 'stat-value', value),
    createElement('span', 'stat-label', label)
  );
  item.append(iconOrDot, text);
  return item;
}

function createLanguageStat(language) {
  const dot = createElement('span', 'language-dot');
  dot.style.backgroundColor = LANGUAGE_COLORS[language] || '#64748b';
  dot.setAttribute('aria-hidden', 'true');
  return createStat(dot, language || 'Not specified', 'language');
}

// ---------- Documentation Reader ----------

// Build one documentation card (README or CONTRIBUTING).
function renderDocCard(doc, title, iconName) {
  const card = createElement('article', 'card doc-card');

  // Header: icon, title + path, found/not-found chip.
  const header = createElement('div', 'doc-header');

  const iconTile = createElement('span', 'icon-tile');
  iconTile.append(createIcon(iconName));

  const heading = createElement('div', 'doc-heading');
  heading.append(
    createElement('h3', 'doc-title', title),
    createElement('p', 'doc-path', doc.found ? doc.path : 'No file found')
  );

  const status = createElement(
    'span',
    `chip ${doc.found ? 'chip--found' : 'chip--missing'}`,
    doc.found ? 'Found' : 'Not found'
  );

  header.append(iconTile, heading, status);

  // If the file is missing, say so kindly and stop here.
  if (!doc.found) {
    card.append(header, createElement('p', 'doc-empty', `No ${title} file was found in this repository.`));
    return card;
  }

  // Plain-text preview. CSS keeps the line breaks and wraps long words.
  const preview = createElement('div', 'doc-preview', doc.preview);

  // Footer with a link to the original file on GitHub.
  const footer = createElement('div', 'doc-footer');
  const fileLink = createExternalLink(doc.htmlUrl, `Open ${doc.path} on GitHub`, 'text-link');
  fileLink.append(createIcon('arrow-up-right'));
  footer.append(fileLink);

  card.append(header, preview, footer);
  return card;
}

// ---------- Beginner Issue Finder ----------

function renderIssues(issueData) {
  const grid = document.querySelector('#issues-list');
  const summary = document.querySelector('#issues-summary');
  grid.replaceChildren();

  const items = issueData.items;

  if (items.length === 0) {
    summary.textContent = `No open issues labeled "${issueData.labelUsed}" were found right now.`;
    grid.append(
      createEmptyState(
        'issue',
        'No beginner issues found',
        `There are no open issues labeled "${issueData.labelUsed}" at the moment. You can still browse all issues on GitHub and ask maintainers where help is welcome.`
      )
    );
    return;
  }

  summary.textContent = `${pluralize(items.length, 'open issue')} labeled "${issueData.labelUsed}" ready for new contributors.`;

  for (const issue of items) {
    grid.append(createIssueCard(issue));
  }
}

function createIssueCard(issue) {
  const card = createElement('article', 'card issue-card');

  // Top row: issue number on the left, comment count on the right.
  const meta = createElement('div', 'issue-meta');
  meta.append(
    createElement('span', 'issue-number', `#${issue.number}`),
    createCommentCount(issue.comments)
  );

  // Title is a link to the issue on GitHub.
  const title = createElement('h3', 'issue-title');
  title.append(createExternalLink(issue.htmlUrl, issue.title));

  // Labels, each coloured by its name.
  const labelList = createElement('ul', 'label-list');
  for (const label of issue.labels) {
    const tone = LABEL_TONES[label.toLowerCase()] || 'neutral';
    labelList.append(createElement('li', `issue-label issue-label--${tone}`, label));
  }

  // Footer link.
  const footer = createElement('div', 'issue-footer');
  const issueLink = createExternalLink(issue.htmlUrl, 'Open issue on GitHub', 'text-link');
  issueLink.append(createIcon('arrow-up-right'));
  footer.append(issueLink);

  card.append(meta, title, labelList, footer);
  return card;
}

function createCommentCount(count) {
  const wrap = createElement('span', 'issue-comments');
  wrap.append(createIcon('comment'), document.createTextNode(pluralize(count, 'comment')));
  return wrap;
}

function createEmptyState(iconName, title, text) {
  const box = createElement('div', 'empty-state');
  box.append(
    createIcon(iconName),
    createElement('h3', '', title),
    createElement('p', '', text)
  );
  return box;
}

// ---------- Contribution Roadmap ----------

function renderRoadmap(steps) {
  const list = document.querySelector('#roadmap-list');
  list.replaceChildren();

  steps.forEach((step, index) => {
    const item = createElement('li', 'roadmap-step');

    // The <ol> already tells screen readers the step number, so the big
    // circle is hidden from them.
    const number = createElement('span', 'roadmap-number', String(index + 1));
    number.setAttribute('aria-hidden', 'true');

    const content = createElement('div', 'roadmap-content');
    content.append(
      createElement('h3', 'roadmap-title', step.title),
      createElement('p', 'roadmap-text', step.description)
    );

    if (step.link) {
      const link = createExternalLink(step.link.url, step.link.label, 'text-link');
      link.append(createIcon('arrow-up-right'));
      content.append(link);
    }

    item.append(number, content);
    list.append(item);
  });
}

// ---------- Start the page ----------

// Render one analysis object into the page. In Step 8, the real API response
// will be passed here instead of sampleAnalysis.
function renderAnalysis(analysis) {
  renderRepoOverview(analysis.repo);

  const docsGrid = document.querySelector('#docs-grid');
  docsGrid.replaceChildren(
    renderDocCard(analysis.readme, 'README', 'book'),
    renderDocCard(analysis.contributing, 'CONTRIBUTING', 'file')
  );

  renderIssues(analysis.issues);
  renderRoadmap(analysis.roadmap);
}

// Show the sample data straight away so the design can be reviewed.
renderAnalysis(sampleAnalysis);

// The Analyze button is not connected to GitHub yet. Instead of pretending,
// we say clearly what is happening. The link is not sent anywhere.
const form = document.querySelector('#analyze-form');
const formMessage = document.querySelector('#form-message');

form.addEventListener('submit', (event) => {
  event.preventDefault(); // stop the browser from reloading the page
  formMessage.textContent =
    'This is a design preview, so the link was not sent anywhere. Live GitHub analysis will be connected in a later step.';
  formMessage.hidden = false;
});
