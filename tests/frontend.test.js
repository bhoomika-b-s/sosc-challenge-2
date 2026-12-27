// ============================================================================
// Frontend tests: real API request, repository, docs, issues, and roadmap.
//
// Node's test runner drives public/app.js through a tiny fake DOM, so these
// tests use the real frontend code without adding a browser dependency.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getContributionRoadmap } from '../src/roadmap.js';
import {
  byClass,
  byTag,
  jsonResponse,
  makeSubmitEvent,
} from './helpers/fake-dom.js';
import {
  NO_ISSUES_MESSAGE,
  REPOSITORY_URL,
  elementById,
  makeAnalysis,
  makeContributing,
  makeIssue,
  makeIssues,
  makeMissingContributing,
  makeMissingReadme,
  makeReadme,
  startApp,
  submitForm,
} from './helpers/frontend-fixtures.js';

function visibleStates(doc) {
  return {
    welcome: !elementById(doc, 'welcome-state').hidden,
    loading: !elementById(doc, 'loading-state').hidden,
    error: !elementById(doc, 'error-state').hidden,
    results: !elementById(doc, 'results-content').hidden,
  };
}

// ---------- Initial state ----------

describe('Frontend - initial state', () => {
  it('shows a welcoming empty state instead of sample repository data', () => {
    const doc = startApp(async () => {
      throw new Error('fetch should not be called when the page loads');
    });

    assert.deepEqual(visibleStates(doc), {
      welcome: true,
      loading: false,
      error: false,
      results: false,
    });
    assert.match(elementById(doc, 'welcome-state').textContent, /No repository analyzed yet/);
    assert.equal(elementById(doc, 'form-message').hidden, true);
    assert.equal(byClass(elementById(doc, 'repo-overview'), 'repo-card').length, 0);
    assert.equal(byClass(elementById(doc, 'docs-grid'), 'doc-card').length, 0);
    assert.equal(byClass(elementById(doc, 'issues-list'), 'issue-card').length, 0);
    assert.equal(byClass(elementById(doc, 'roadmap-list'), 'roadmap-step').length, 0);

    // No fictional repository from sample-data.js is shown anywhere.
    const pageText = [
      'welcome-state',
      'repo-overview',
      'docs-grid',
      'issues-list',
      'roadmap-list',
    ]
      .map((id) => elementById(doc, id).textContent)
      .join('\n');
    assert.doesNotMatch(pageText, /studytracker|open-learners|sample data/i);
  });
});

// ---------- Successful request and repository information ----------

describe('Frontend - successful analysis request', () => {
  it('POSTs the trimmed repository URL as JSON to /api/analyze', async () => {
    const calls = [];
    const body = makeAnalysis();
    const doc = startApp(async (url, init) => {
      calls.push({ url, init });
      return jsonResponse(body);
    });

    const input = elementById(doc, 'repo-url');
    input.value = `  ${REPOSITORY_URL}  `;
    const event = makeSubmitEvent();
    const pending = elementById(doc, 'analyze-form').dispatchEvent(event);
    await pending;

    assert.equal(event.defaultPrevented, true, 'The page reload must be prevented');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/analyze');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
    assert.equal(calls[0].init.headers.Accept, 'application/json');
    assert.deepEqual(JSON.parse(calls[0].init.body), { url: REPOSITORY_URL });
    assert.ok(calls[0].init.signal instanceof AbortSignal);
  });

  it('displays the actual repository information and a link to GitHub', async () => {
    const body = makeAnalysis();
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: false,
      results: true,
    });

    const overview = elementById(doc, 'repo-overview');
    const cards = byClass(overview, 'repo-card');
    assert.equal(cards.length, 1);

    assert.equal(byClass(overview, 'repo-owner')[0].textContent, 'acme-org /');
    assert.equal(byClass(overview, 'repo-name')[0].textContent, 'acme-org / rocket');
    assert.equal(
      byClass(overview, 'repo-description')[0].textContent,
      'A tiny launch checklist for student robotics teams.'
    );

    const statValues = byClass(overview, 'stat-value').map((el) => el.textContent);
    const statLabels = byClass(overview, 'stat-label').map((el) => el.textContent);
    assert.deepEqual(statValues, ['1,284', 'JavaScript', 'MIT License']);
    assert.deepEqual(statLabels, ['stars', 'language', 'license']);

    assert.equal(byClass(overview, 'chip--live')[0].textContent, 'From GitHub');
    const repoLink = byClass(overview, 'button--secondary')[0];
    assert.equal(repoLink.href, REPOSITORY_URL);
    assert.equal(repoLink.target, '_blank');
    assert.equal(repoLink.rel, 'noopener noreferrer');
    assert.equal(repoLink.textContent, 'View on GitHub');

    // The real result replaced the old design sample completely.
    const resultsText = elementById(doc, 'results-content').textContent;
    assert.doesNotMatch(resultsText, /studytracker|open-learners|sample data/i);
    assert.match(elementById(doc, 'form-message').textContent, /Analysis ready for acme-org\/rocket/);
  });

  it('handles missing optional repository details with friendly defaults', async () => {
    const body = makeAnalysis();
    body.repository = {
      fullName: 'acme-org/rocket',
      htmlUrl: REPOSITORY_URL,
    };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const overview = elementById(doc, 'repo-overview');
    assert.equal(byClass(overview, 'repo-name')[0].textContent, 'acme-org / rocket');
    assert.equal(byClass(overview, 'repo-description')[0].textContent, 'No description provided.');
    assert.deepEqual(
      byClass(overview, 'stat-value').map((el) => el.textContent),
      ['0', 'Not specified', 'No license specified']
    );
  });
});

// ---------- Documentation ----------

describe('Frontend - documentation cards', () => {
  it('renders README and CONTRIBUTING separately with found state, preview, and link', async () => {
    const body = makeAnalysis();
    body.documentation = {
      readme: makeReadme(),
      contributing: makeContributing(),
    };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const cards = byClass(elementById(doc, 'docs-grid'), 'doc-card');
    assert.equal(cards.length, 2);

    const [readme, contributing] = cards;
    assert.equal(byClass(readme, 'doc-title')[0].textContent, 'README');
    assert.equal(byClass(readme, 'doc-path')[0].textContent, 'README.md');
    assert.equal(byClass(readme, 'chip--found')[0].textContent, 'Found');
    assert.equal(byClass(readme, 'chip--missing').length, 0);
    assert.equal(
      byClass(readme, 'doc-preview')[0].textContent,
      'Rocket helps teams plan launches.\n\nRead this first.'
    );
    const readmeLink = byTag(readme, 'a')[0];
    assert.equal(readmeLink.textContent, 'Open README.md on GitHub');
    assert.equal(readmeLink.href, `${REPOSITORY_URL}/blob/main/README.md`);
    assert.equal(readmeLink.target, '_blank');
    assert.equal(readmeLink.rel, 'noopener noreferrer');

    assert.equal(byClass(contributing, 'doc-title')[0].textContent, 'CONTRIBUTING');
    assert.equal(byClass(contributing, 'doc-path')[0].textContent, 'CONTRIBUTING.md');
    assert.equal(byClass(contributing, 'chip--found')[0].textContent, 'Found');
    assert.equal(
      byClass(contributing, 'doc-preview')[0].textContent,
      'Open an issue before starting a large change.'
    );
    assert.equal(
      byTag(contributing, 'a')[0].href,
      `${REPOSITORY_URL}/blob/main/CONTRIBUTING.md`
    );
  });

  it('shows a friendly missing state for absent documents without inventing content', async () => {
    const body = makeAnalysis();
    body.documentation = {
      readme: makeMissingReadme(),
      contributing: makeMissingContributing(),
    };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const [readme, contributing] = byClass(elementById(doc, 'docs-grid'), 'doc-card');

    for (const card of [readme, contributing]) {
      assert.equal(byClass(card, 'chip--missing')[0].textContent, 'Not found');
      assert.equal(byClass(card, 'doc-path')[0].textContent, 'No file found');
      assert.equal(byClass(card, 'doc-preview').length, 0);
      assert.equal(byTag(card, 'a').length, 0);
    }

    assert.equal(
      byClass(readme, 'doc-empty')[0].textContent,
      'No README file was found in this repository.'
    );
    assert.equal(
      byClass(contributing, 'doc-empty')[0].textContent,
      'No CONTRIBUTING file was found in the usual locations.'
    );
  });

  it('handles a missing README while still showing a found CONTRIBUTING file', async () => {
    const body = makeAnalysis();
    body.documentation = {
      readme: makeMissingReadme(),
      contributing: makeContributing(),
    };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const [readme, contributing] = byClass(elementById(doc, 'docs-grid'), 'doc-card');
    assert.equal(byClass(readme, 'chip--missing')[0].textContent, 'Not found');
    assert.equal(byClass(readme, 'doc-empty')[0].textContent, 'No README file was found in this repository.');
    assert.equal(byClass(contributing, 'chip--found')[0].textContent, 'Found');
    assert.match(byClass(contributing, 'doc-preview')[0].textContent, /Open an issue/);
  });

  it('uses friendly fallback text when missing documents arrive without a message', async () => {
    const body = makeAnalysis();
    body.documentation = {
      readme: { found: false, name: 'README', path: null, preview: '', htmlUrl: null },
      contributing: {
        found: false,
        name: 'CONTRIBUTING',
        path: null,
        preview: '',
        htmlUrl: null,
      },
    };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const [readme, contributing] = byClass(elementById(doc, 'docs-grid'), 'doc-card');
    assert.equal(
      byClass(readme, 'doc-empty')[0].textContent,
      'No README file was found in this repository.'
    );
    assert.equal(
      byClass(contributing, 'doc-empty')[0].textContent,
      'No CONTRIBUTING file was found in the usual locations.'
    );
  });

  it('handles a found document with no link or preview text gracefully', async () => {
    const body = makeAnalysis();
    body.documentation = {
      readme: makeReadme({ htmlUrl: null, preview: '   ' }),
      contributing: makeMissingContributing(),
    };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const [readme] = byClass(elementById(doc, 'docs-grid'), 'doc-card');
    assert.equal(byClass(readme, 'chip--found')[0].textContent, 'Found');
    assert.equal(byClass(readme, 'doc-preview').length, 0);
    assert.match(byClass(readme, 'doc-empty')[0].textContent, /no readable text/i);
    assert.equal(byTag(readme, 'a').length, 0);
  });
});

// ---------- Beginner-friendly issues ----------

describe('Frontend - beginner-friendly issues', () => {
  it('renders each real issue with title, number, description, labels, comments, and link', async () => {
    const body = makeAnalysis();
    body.issues = makeIssues();
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    assert.equal(
      elementById(doc, 'issues-summary').textContent,
      'Showing 1 open issue labeled "good first issue".'
    );

    const cards = byClass(elementById(doc, 'issues-list'), 'issue-card');
    assert.equal(cards.length, 1);
    const [card] = cards;

    assert.equal(byClass(card, 'issue-number')[0].textContent, '#42');
    assert.equal(byClass(card, 'issue-comments')[0].textContent, '3 comments');
    assert.equal(
      byClass(card, 'issue-title')[0].textContent,
      'Add a launch checklist to the README'
    );
    assert.equal(
      byClass(card, 'issue-description')[0].textContent,
      'The README needs a short checklist new teams can follow.'
    );

    const labels = byClass(card, 'issue-label');
    assert.deepEqual(
      labels.map((label) => label.textContent),
      ['good first issue', 'documentation']
    );
    assert.ok(labels[0].className.includes('issue-label--green'));
    assert.ok(labels[1].className.includes('issue-label--blue'));

    const links = byTag(card, 'a');
    assert.equal(links.length, 2);
    for (const link of links) {
      assert.equal(link.href, `${REPOSITORY_URL}/issues/42`);
      assert.equal(link.target, '_blank');
      assert.equal(link.rel, 'noopener noreferrer');
    }
    assert.equal(links[0].textContent, 'Add a launch checklist to the README');
    assert.equal(links[1].textContent, 'Open issue on GitHub');
    assert.doesNotMatch(card.textContent, /\beasy\b/i);
  });

  it('shows when the backend used the "help wanted" fallback label', async () => {
    const body = makeAnalysis();
    body.issues = {
      labelUsed: 'help wanted',
      items: [
        makeIssue({
          number: 205,
          title: 'Improve keyboard navigation in the calendar',
          description: 'Some buttons cannot be reached with the Tab key.',
          labels: ['help wanted', 'accessibility'],
          htmlUrl: `${REPOSITORY_URL}/issues/205`,
          comments: 0,
        }),
      ],
    };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    assert.equal(
      elementById(doc, 'issues-summary').textContent,
      'Showing 1 open issue labeled "help wanted".'
    );
    assert.doesNotMatch(elementById(doc, 'issues-summary').textContent, /good first issue/);

    const [card] = byClass(elementById(doc, 'issues-list'), 'issue-card');
    assert.equal(byClass(card, 'issue-comments')[0].textContent, '0 comments');
    assert.deepEqual(
      byClass(card, 'issue-label').map((el) => el.textContent),
      ['help wanted', 'accessibility']
    );
    assert.ok(byClass(card, 'issue-label')[0].className.includes('issue-label--purple'));
    assert.ok(byClass(card, 'issue-label')[1].className.includes('issue-label--neutral'));
  });

  it('omits the comment count when it is not provided and handles issues without labels', async () => {
    const issue = makeIssue();
    delete issue.comments;
    issue.labels = [];
    issue.number = 7;
    issue.title = 'Update a broken link';
    issue.htmlUrl = `${REPOSITORY_URL}/issues/7`;

    const body = makeAnalysis();
    body.issues = { labelUsed: 'good first issue', items: [issue] };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const [card] = byClass(elementById(doc, 'issues-list'), 'issue-card');
    assert.equal(byClass(card, 'issue-number')[0].textContent, '#7');
    assert.equal(byClass(card, 'issue-comments').length, 0);
    assert.equal(byClass(card, 'label-list').length, 0);
  });

  it('shows a helpful empty state when there are no beginner-friendly issues', async () => {
    const body = makeAnalysis();
    body.issues = {
      labelUsed: null,
      items: [],
      message: NO_ISSUES_MESSAGE,
    };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    assert.deepEqual(visibleStates(doc), {
      welcome: false,
      loading: false,
      error: false,
      results: true,
    });
    assert.equal(elementById(doc, 'issues-summary').textContent, NO_ISSUES_MESSAGE);

    const issuesList = elementById(doc, 'issues-list');
    assert.equal(byClass(issuesList, 'issue-card').length, 0);
    const empty = byClass(issuesList, 'empty-state');
    assert.equal(empty.length, 1);
    assert.match(empty[0].textContent, /No beginner-friendly issues found right now/);
    assert.match(empty[0].textContent, /good first issue/);
    assert.match(empty[0].textContent, /help wanted/);
    assert.doesNotMatch(empty[0].textContent, /"null"/);

    // The rest of the analysis still rendered.
    assert.equal(byClass(elementById(doc, 'repo-overview'), 'repo-card').length, 1);
    assert.equal(byClass(elementById(doc, 'docs-grid'), 'doc-card').length, 2);
    assert.equal(byClass(elementById(doc, 'roadmap-list'), 'roadmap-step').length, 8);
  });

  it('uses a helpful fallback message when an empty issue result has no message', async () => {
    const body = makeAnalysis();
    body.issues = { labelUsed: null, items: [] };
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    assert.equal(elementById(doc, 'issues-summary').textContent, NO_ISSUES_MESSAGE);
    const empty = byClass(elementById(doc, 'issues-list'), 'empty-state');
    assert.equal(empty.length, 1);
    assert.match(empty[0].textContent, /No beginner-friendly issues found right now/);
    assert.doesNotMatch(empty[0].textContent, /"null"/);
  });
});

// ---------- Contribution roadmap ----------

describe('Frontend - contribution roadmap', () => {
  it('renders all eight real roadmap steps with their actual properties', async () => {
    const body = makeAnalysis();
    const expected = getContributionRoadmap();
    const doc = startApp(async () => jsonResponse(body));
    await submitForm(doc, REPOSITORY_URL);

    const list = elementById(doc, 'roadmap-list');
    assert.equal(list.tagName, 'ol');
    const steps = byClass(list, 'roadmap-step');
    assert.equal(steps.length, 8);

    steps.forEach((step, index) => {
      const realStep = expected[index];
      assert.equal(step.getAttribute('data-step-id'), realStep.id);
      assert.equal(byClass(step, 'roadmap-number')[0].textContent, String(index + 1));
      assert.equal(byClass(step, 'roadmap-number')[0].getAttribute('aria-hidden'), 'true');
      assert.equal(byClass(step, 'roadmap-title')[0].textContent, realStep.title);
      assert.equal(byClass(step, 'roadmap-text')[0].textContent, realStep.explanation);
      assert.equal(
        byClass(step, 'roadmap-action')[0].textContent,
        `Action: ${realStep.action}`
      );
      assert.equal(
        byClass(step, 'roadmap-hint')[0].textContent,
        `Done when: ${realStep.completionHint}`
      );
      assert.equal(byClass(step, 'roadmap-action')[0].firstChild.tagName, 'strong');
      assert.equal(byClass(step, 'roadmap-hint')[0].firstChild.tagName, 'strong');
    });

    // The old sample roadmap wording must not appear.
    const roadmapText = list.textContent;
    assert.doesNotMatch(roadmapText, /Set up the project on your computer/);
    assert.doesNotMatch(roadmapText, /Respond to review and celebrate/);
  });
});
