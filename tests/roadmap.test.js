// ============================================================================
// Unit tests for src/roadmap.js
//
// Run them with:  npm test
//
// The roadmap is plain data, so these tests check its shape, order, wording
// rules, and that every call returns fresh data that cannot be changed by
// accident from somewhere else.
// ============================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getContributionRoadmap } from '../src/roadmap.js';

// The fields every step must have, and nothing else.
const REQUIRED_FIELDS = ['id', 'title', 'explanation', 'action', 'completionHint'];

// The eight steps in the exact order they must appear.
const EXPECTED_STEPS = [
  { id: 'explore-repository', title: 'Explore the repository' },
  { id: 'read-documentation', title: 'Read the documentation' },
  { id: 'choose-issue', title: 'Choose an issue' },
  { id: 'fork-repository', title: 'Fork the repository' },
  { id: 'clone-your-fork', title: 'Clone your fork' },
  { id: 'create-branch', title: 'Create a branch' },
  { id: 'make-and-commit-changes', title: 'Make and commit changes' },
  { id: 'create-pull-request', title: 'Create a pull request' },
];

// Small helper: a value is a string that contains something other than spaces.
function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

describe('getContributionRoadmap - count and shape', () => {
  it('returns an array of exactly eight steps', () => {
    const roadmap = getContributionRoadmap();

    assert.ok(Array.isArray(roadmap), 'The roadmap should be an array');
    assert.equal(roadmap.length, 8);
  });

  it('gives every step all five required fields and no unexpected fields', () => {
    const roadmap = getContributionRoadmap();

    for (const [index, step] of roadmap.entries()) {
      assert.ok(
        step !== null && typeof step === 'object' && !Array.isArray(step),
        `Step ${index + 1} should be an object`
      );

      assert.deepEqual(
        Object.keys(step).sort(),
        [...REQUIRED_FIELDS].sort(),
        `Step ${index + 1} has the wrong set of fields`
      );

      for (const field of REQUIRED_FIELDS) {
        assert.ok(
          Object.hasOwn(step, field),
          `Step ${index + 1} is missing "${field}"`
        );
        assert.equal(
          typeof step[field],
          'string',
          `Step ${index + 1} field "${field}" should be a string`
        );
      }
    }
  });
});

describe('getContributionRoadmap - IDs', () => {
  it('uses a unique, readable ID for every step', () => {
    const roadmap = getContributionRoadmap();
    const ids = roadmap.map((step) => step.id);

    assert.equal(new Set(ids).size, 8, 'All eight IDs must be different');

    for (const id of ids) {
      assert.ok(isNonEmptyString(id));
      // IDs look like "explore-repository": lowercase words joined by hyphens.
      assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });

  it('keeps the same IDs on every call', () => {
    const firstIds = getContributionRoadmap().map((step) => step.id);
    const secondIds = getContributionRoadmap().map((step) => step.id);

    assert.deepEqual(firstIds, EXPECTED_STEPS.map((step) => step.id));
    assert.deepEqual(secondIds, firstIds);
  });
});

describe('getContributionRoadmap - order', () => {
  it('returns the eight steps in the correct order', () => {
    const roadmap = getContributionRoadmap();

    assert.deepEqual(
      roadmap.map((step) => ({ id: step.id, title: step.title })),
      EXPECTED_STEPS
    );
  });
});

describe('getContributionRoadmap - beginner-friendly text', () => {
  it('gives every step a short, non-empty title', () => {
    for (const [index, step] of getContributionRoadmap().entries()) {
      assert.ok(isNonEmptyString(step.title), `Step ${index + 1} needs a title`);
      assert.ok(
        step.title.length <= 60,
        `Step ${index + 1} title is too long: ${step.title.length} characters`
      );
    }
  });

  it('gives every step a non-empty explanation', () => {
    for (const [index, step] of getContributionRoadmap().entries()) {
      assert.ok(
        isNonEmptyString(step.explanation),
        `Step ${index + 1} needs an explanation`
      );
    }
  });

  it('gives every step a non-empty action', () => {
    for (const [index, step] of getContributionRoadmap().entries()) {
      assert.ok(
        isNonEmptyString(step.action),
        `Step ${index + 1} needs an action`
      );
    }
  });

  it('gives every step a non-empty completion hint', () => {
    for (const [index, step] of getContributionRoadmap().entries()) {
      assert.ok(
        isNonEmptyString(step.completionHint),
        `Step ${index + 1} needs a completion hint`
      );
    }
  });
});

describe('getContributionRoadmap - fresh data', () => {
  it('returns a new array and new step objects on every call', () => {
    const first = getContributionRoadmap();
    const second = getContributionRoadmap();

    assert.notEqual(first, second, 'Each call must return a new array');

    for (let index = 0; index < EXPECTED_STEPS.length; index += 1) {
      assert.notEqual(
        first[index],
        second[index],
        `Step ${index + 1} must be a new object on each call`
      );
    }

    // The copies have the same content even though they are different objects.
    assert.deepEqual(first, second);
  });

  it('does not let changes to one result affect future results', () => {
    const original = getContributionRoadmap();
    const edited = getContributionRoadmap();

    // Pretend the frontend or another caller changes what it received.
    edited[0].title = 'Changed title';
    edited[0].explanation = 'Changed explanation';
    edited[0].action = 'Changed action';
    edited[0].completionHint = 'Changed hint';
    edited[0].id = 'changed-id';
    edited.pop();
    edited.push({ id: 'extra-step', title: 'Extra step' });

    const fresh = getContributionRoadmap();

    assert.notEqual(fresh, edited);
    assert.equal(fresh.length, 8);
    assert.deepEqual(fresh, original);
    assert.equal(fresh[0].title, 'Explore the repository');
    assert.notEqual(fresh[0].title, 'Changed title');
    assert.notEqual(fresh[0].id, 'changed-id');
    assert.ok(!fresh.some((step) => step.id === 'extra-step'));
  });
});
