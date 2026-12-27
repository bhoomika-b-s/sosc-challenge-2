// ============================================================================
// src/roadmap.js - the eight-step ContributeGuide roadmap.
//
// This file is plain data plus one small function. It does not call GitHub,
// run Git commands, or depend on the frontend. Keeping the roadmap here means
// the same steps can later be shown on the page, returned by the API, or used
// in tests without being tied to HTML or CSS.
//
// Usage:
//   const steps = getContributionRoadmap();
//   steps[0].title;          // "Explore the repository"
//   steps[0].completionHint; // how the user knows step 1 is done
//
// Every call returns a fresh array of fresh step objects, so if the future
// frontend adds a "done" mark to a step, the original roadmap stays untouched.
// ============================================================================

// Each step has five pieces:
//   id             - a stable, unique name a program can refer to
//   title          - a short heading for the checklist
//   explanation    - what this step means, in plain English
//   action         - what the user should actually do
//   completionHint - how the user knows they have finished the step
//
// The order of this array is the order a beginner should follow. Steps are
// written for a typical GitHub project: if a project's own CONTRIBUTING file
// describes a different process, the user should follow that project's rules.
const ROADMAP_STEPS = [
  {
    id: 'explore-repository',
    title: 'Explore the repository',
    explanation:
      "A repository (often shortened to \"repo\") is a project's home on GitHub. It holds the project's files and the history of changes made to them. Before changing anything, look around to understand what the project does and whether it looks active.",
    action:
      'Open the repository page on GitHub. Read the description, skim the main folders and files, and look at a few recent issues or commits.',
    completionHint:
      'You can say in one or two sentences what the project does and who it is for.',
  },
  {
    id: 'read-documentation',
    title: 'Read the documentation',
    explanation:
      "The README is the project's front page. It usually explains what the project does and how to set it up, though not every project has one. A CONTRIBUTING file (also optional) explains how the maintainers prefer to receive help, such as coding rules, branch names, or where to ask questions. Every project is different, so follow that project's own instructions.",
    action:
      'Read the README and look for a CONTRIBUTING file or a "Contributing" section. Note any setup steps, coding rules, or community guidelines you find.',
    completionHint:
      'You know where the project keeps its setup and contribution instructions, or you have checked and found that it does not provide them.',
  },
  {
    id: 'choose-issue',
    title: 'Choose an issue',
    explanation:
      'An issue is a task, bug report, or idea that someone has recorded on the project\'s Issues page. Maintainers sometimes add labels such as "good first issue" or "help wanted" to point new contributors toward approachable tasks. A label is only a hint, not a promise that a task is easy, so read the issue and its comments before choosing.',
    action:
      'Open the Issues page, read several open issues, and pick one you understand and find interesting. Check the comments, or leave a polite comment asking whether it is still available, before you start work.',
    completionHint:
      'You have picked one issue, you understand what needs to change, and you know whether someone else is already working on it.',
  },
  {
    id: 'fork-repository',
    title: 'Fork the repository',
    explanation:
      "A fork is your own copy of someone else's repository on GitHub. Most new contributors do not have permission to edit the original project directly, so they make changes in a fork and then ask the original project to review those changes.",
    action:
      'On the original repository\'s GitHub page, click the "Fork" button and choose your GitHub account. Wait while GitHub creates the copy under your username.',
    completionHint:
      'You can open your fork at https://github.com/YOUR-USERNAME/REPOSITORY-NAME and see that it is a copy of the original repository.',
  },
  {
    id: 'clone-your-fork',
    title: 'Clone your fork',
    explanation:
      "Cloning downloads a Git repository from GitHub onto your computer so you can edit files and run the project's checks. Clone your fork, because that is the copy connected to your GitHub account where your changes will go. GitHub shows the exact clone address for your fork, so you do not have to guess it.",
    action:
      'On your fork\'s GitHub page, click the "Code" button, copy the HTTPS or SSH address, and run `git clone <clone-address>` in a terminal. Then move into the new folder with `cd <repository-name>`.',
    completionHint:
      'The project folder is on your computer, and running `git status` inside it shows a branch name without an error.',
  },
  {
    id: 'create-branch',
    title: 'Create a branch',
    explanation:
      "A branch is a separate line of work in Git. Creating your own branch keeps your changes apart from the project's main code while you work, and makes it easier to open a clean pull request for one issue. Many projects call their default branch \"main\" or \"master\". If CONTRIBUTING suggests a branch naming style, follow it.",
    action:
      'Inside the project folder, create and switch to a new branch with a short descriptive name, for example: `git checkout -b fix-broken-link` (newer Git versions also accept `git switch -c fix-broken-link`).',
    completionHint:
      "`git status` shows that you are on your new branch instead of the project's default branch.",
  },
  {
    id: 'make-and-commit-changes',
    title: 'Make and commit changes',
    explanation:
      "Now solve the issue by editing the project's files and following the guidelines you read earlier. Keep your changes focused on the issue, because smaller pull requests are easier to review. A commit is a saved snapshot of your changes with a message explaining what you did. If the project has tests or checks, run them before saving your work.",
    action:
      'Make your edits, run the project\'s tests or checks, then stage the files you changed (for example `git add path/to/file`) and save them with a clear commit message: `git commit -m "Describe your change"`.',
    completionHint:
      "`git log -1` shows your new commit, and the project's tests or checks pass (or you know which ones you could not run and why).",
  },
  {
    id: 'create-pull-request',
    title: 'Create a pull request',
    explanation:
      'A pull request (often shortened to PR) asks the original project to review your branch and merge your changes. First push your branch from your computer to your GitHub fork, then open the pull request from your fork to the original repository. Most GitHub projects work this way, but if CONTRIBUTING describes a different process, follow the project\'s instructions. Maintainers may ask questions or request edits; replying and pushing more commits is a normal part of getting a change merged.',
    action:
      'Push your branch with `git push -u origin <branch-name>`. Then open your fork on GitHub and click "Compare & pull request" (or open a pull request from your branch to the original repository). Explain what you changed and link the issue, for example with `Closes #123`.',
    completionHint:
      "Your pull request is visible on the original repository's Pull requests page and is waiting for review. If maintainers leave feedback, reply and push updates to the same branch until it is merged or closed.",
  },
];

/**
 * Return the eight contribution roadmap steps in order.
 *
 * A new array and new step objects are created on every call. This keeps the
 * original roadmap safe if the caller changes what it receives (for example,
 * adding a "done" checkbox to a step in the browser).
 *
 * @returns {Array<{id: string, title: string, explanation: string, action: string, completionHint: string}>}
 */
export function getContributionRoadmap() {
  // Every field is a string, so a shallow copy of each step is enough to make
  // the returned data completely independent from the original array.
  return ROADMAP_STEPS.map((step) => ({ ...step }));
}
