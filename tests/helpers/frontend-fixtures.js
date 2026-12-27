// Realistic API response fixtures and a tiny harness for frontend tests.

import { initApp } from '../../public/app.js';
import { getContributionRoadmap } from '../../src/roadmap.js';
import { createTestDocument, makeSubmitEvent } from './fake-dom.js';

export const REPOSITORY_URL = 'https://github.com/acme-org/rocket';
export const OTHER_REPOSITORY_URL = 'https://github.com/octo-org/tiny-tools';

export const NO_ISSUES_MESSAGE =
  'No open issues labeled "good first issue" or "help wanted" were found right now.';

export function makeRepository(overrides = {}) {
  return {
    name: 'rocket',
    fullName: 'acme-org/rocket',
    description: 'A tiny launch checklist for student robotics teams.',
    stars: 1284,
    language: 'JavaScript',
    license: 'MIT License',
    htmlUrl: REPOSITORY_URL,
    ...overrides,
  };
}

export function makeReadme(overrides = {}) {
  return {
    found: true,
    name: 'README.md',
    path: 'README.md',
    preview: 'Rocket helps teams plan launches.\n\nRead this first.',
    htmlUrl: `${REPOSITORY_URL}/blob/main/README.md`,
    ...overrides,
  };
}

export function makeContributing(overrides = {}) {
  return {
    found: true,
    name: 'CONTRIBUTING.md',
    path: 'CONTRIBUTING.md',
    preview: 'Open an issue before starting a large change.',
    htmlUrl: `${REPOSITORY_URL}/blob/main/CONTRIBUTING.md`,
    ...overrides,
  };
}

export function makeMissingReadme(overrides = {}) {
  return {
    found: false,
    name: 'README',
    path: null,
    preview: '',
    htmlUrl: null,
    message: 'No README file was found in this repository.',
    ...overrides,
  };
}

export function makeMissingContributing(overrides = {}) {
  return {
    found: false,
    name: 'CONTRIBUTING',
    path: null,
    preview: '',
    htmlUrl: null,
    message: 'No CONTRIBUTING file was found in the usual locations.',
    ...overrides,
  };
}

export function makeIssue(overrides = {}) {
  return {
    number: 42,
    title: 'Add a launch checklist to the README',
    description: 'The README needs a short checklist new teams can follow.',
    labels: ['good first issue', 'documentation'],
    htmlUrl: `${REPOSITORY_URL}/issues/42`,
    createdAt: '2026-03-01T10:00:00Z',
    comments: 3,
    ...overrides,
  };
}

export function makeIssues(overrides = {}) {
  return {
    labelUsed: 'good first issue',
    items: [makeIssue()],
    ...overrides,
  };
}

// A fresh, valid POST /api/analyze success response. It intentionally uses a
// different repository from public/sample-data.js so tests can prove the page
// never falls back to the old sample repository.
export function makeAnalysis() {
  return {
    ok: true,
    repository: makeRepository(),
    documentation: {
      readme: makeReadme(),
      contributing: makeContributing(),
    },
    issues: makeIssues(),
    roadmap: getContributionRoadmap(),
  };
}

// Start the real frontend controller against the fake document.
export function startApp(fetchImpl, options = {}) {
  const doc = createTestDocument();
  initApp({ document: doc, fetchImpl, ...options });
  return doc;
}

export function elementById(doc, id) {
  return doc.querySelector(`#${id}`);
}

// Put a URL in the input (when given) and submit the form. Returns whatever
// the submit handler returns: a promise while an analysis is running, or
// undefined when the submission was ignored.
export function submitForm(doc, url) {
  const input = elementById(doc, 'repo-url');
  if (url !== undefined) input.value = url;
  const form = elementById(doc, 'analyze-form');
  return form.dispatchEvent(makeSubmitEvent());
}
