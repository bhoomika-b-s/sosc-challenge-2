// ============================================================================
// SAMPLE DATA ONLY - Step 1 design preview.
//
// Nothing in this file comes from GitHub. It is here so the page can be
// designed and reviewed before the real analysis exists. In Step 8 this file
// stops being used and the page will render the real /api/analyze response,
// which will have the same shape as the object below.
// ============================================================================

export const sampleAnalysis = {
  // ---------- Repository Analyzer ----------
  repo: {
    owner: 'open-learners',
    name: 'studytracker',
    description:
      'A calm, friendly study planner that helps students organise revision sessions, set reminders, and track progress across subjects.',
    htmlUrl: 'https://github.com/open-learners/studytracker',
    stars: 1284,
    language: 'JavaScript',
    license: 'MIT License',
  },

  // ---------- Documentation Reader ----------
  readme: {
    found: true,
    path: 'README.md',
    htmlUrl: 'https://github.com/open-learners/studytracker/blob/main/README.md',
    preview: `StudyTracker helps students plan revision sessions, set gentle reminders, and see their progress in one simple dashboard.

The project is built with plain JavaScript and is meant to be a friendly place for first-time contributors.

Getting started
1. Install Node.js 20 or newer.
2. Fork this repository and clone your fork.
3. Run "npm install", then "npm run dev".
4. Open http://localhost:5173 in your browser.

Contributing
Please read CONTRIBUTING.md before opening an issue or a pull request. If you are new here, look for open issues labeled "good first issue".`,
  },

  contributing: {
    found: true,
    path: 'CONTRIBUTING.md',
    htmlUrl:
      'https://github.com/open-learners/studytracker/blob/main/CONTRIBUTING.md',
    preview: `Thanks for your interest in improving StudyTracker!

How to contribute
1. Find an open issue labeled "good first issue" and leave a comment saying you would like to work on it.
2. Create a new branch from main, for example fix/typo-in-readme.
3. Keep each pull request small and focused on one change.
4. Describe what you changed and why in the pull request.

Code style
Use clear names, small functions, and add a comment only where the reason is not obvious.

Need help?
Ask in the issue thread or open a discussion. Maintainers are happy to guide first-time contributors.`,
  },

  // ---------- Beginner Issue Finder ----------
  issues: {
    labelUsed: 'good first issue',
    items: [
      {
        number: 142,
        title: 'Add a dark mode toggle to the settings page',
        htmlUrl: 'https://github.com/open-learners/studytracker/issues/142',
        labels: ['good first issue', 'enhancement', 'frontend'],
        comments: 3,
      },
      {
        number: 128,
        title: 'Fix broken links in the Getting Started guide',
        htmlUrl: 'https://github.com/open-learners/studytracker/issues/128',
        labels: ['good first issue', 'documentation', 'help wanted'],
        comments: 1,
      },
      {
        number: 151,
        title: 'Add a sample weekly study schedule to the README',
        htmlUrl: 'https://github.com/open-learners/studytracker/issues/151',
        labels: ['good first issue', 'documentation'],
        comments: 0,
      },
      {
        number: 156,
        title: 'Write tests for the reminder helper function',
        htmlUrl: 'https://github.com/open-learners/studytracker/issues/156',
        labels: ['good first issue', 'testing'],
        comments: 2,
      },
    ],
  },

  // ---------- Contribution Roadmap ----------
  roadmap: [
    {
      title: 'Explore the repository',
      description:
        'Read the description and skim the README to understand what StudyTracker does and who it is built for.',
      link: {
        label: 'Open README.md',
        url: 'https://github.com/open-learners/studytracker/blob/main/README.md',
      },
    },
    {
      title: 'Set up the project on your computer',
      description:
        'Install Node.js 20 or newer, then follow the "Getting started" steps in the README to run the project locally.',
      link: {
        label: 'Open setup steps',
        url: 'https://github.com/open-learners/studytracker/blob/main/README.md',
      },
    },
    {
      title: 'Read the contribution guidelines',
      description:
        'CONTRIBUTING.md explains how to claim an issue, name your branch, and open a pull request. Read it before writing any code.',
      link: {
        label: 'Open CONTRIBUTING.md',
        url: 'https://github.com/open-learners/studytracker/blob/main/CONTRIBUTING.md',
      },
    },
    {
      title: 'Pick your first issue',
      description:
        'Start with issue #151, which has no comments yet, or browse the other open "good first issue" labels. Leave a comment to say you are working on it.',
      link: {
        label: 'Browse beginner issues',
        url: 'https://github.com/open-learners/studytracker/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22',
      },
    },
    {
      title: 'Fork and clone the repository',
      description:
        'Click Fork on GitHub to make your own copy, clone it to your computer, and move into the project folder.',
    },
    {
      title: 'Create a branch and make your change',
      description:
        'Create a new branch from main, for example fix/broken-links, then make the smallest change that solves the issue. Avoid unrelated edits.',
    },
    {
      title: 'Commit, push, and open a pull request',
      description:
        'Write a short, clear commit message, push your branch to your fork, and open a pull request against the original repository. Mention the issue number in the description.',
    },
    {
      title: 'Respond to review and celebrate',
      description:
        'Maintainers may suggest small changes. Reply politely and push updates to the same branch. Once your pull request is merged, you have made your first open-source contribution!',
    },
  ],
};
