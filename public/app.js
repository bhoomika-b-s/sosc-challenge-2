// ============================================================================
// public/app.js - connects the Analyze form to the ContributeGuide backend.
//
// The form sends { url } to POST /api/analyze and shows the real response.
// Each issue card can also ask POST /api/explain-issue for a beginner-friendly
// AI explanation. Loading, success, empty, and error states all live in
// index.html; this file switches between them and prevents duplicate requests.
//
// Browser JavaScript never calls GitHub or OpenRouter directly.
// ============================================================================

import { AnalysisError, MESSAGES, requestAnalysis } from './analysis.js';
import { ExplanationError, EXPLAIN_MESSAGES, requestExplanation } from './explain.js';
import {
  renderAnalysis,
  renderExplanationError,
  renderExplanationLoading,
  renderExplanationReady,
} from './render.js';

function requireElement(doc, id) {
  const element = doc.querySelector(`#${id}`);
  if (!element) {
    throw new Error(`ContributeGuide is missing the #${id} element.`);
  }
  return element;
}

/**
 * Start the page. Tests can pass a fake document and fake fetch; in the
 * browser the real global document and fetch are used. `requestTimeoutMs` and
 * `explainTimeoutMs` are optional and mostly useful in tests.
 */
export function initApp({
  document: doc = globalThis.document,
  fetchImpl = globalThis.fetch,
  requestTimeoutMs,
  explainTimeoutMs,
} = {}) {
  if (!doc) {
    throw new Error('A document is required to start ContributeGuide.');
  }

  const form = requireElement(doc, 'analyze-form');
  const input = requireElement(doc, 'repo-url');
  const button = requireElement(doc, 'analyze-button');
  const buttonLabel = requireElement(doc, 'analyze-button-label');
  const formMessage = requireElement(doc, 'form-message');
  const welcomeState = requireElement(doc, 'welcome-state');
  const loadingState = requireElement(doc, 'loading-state');
  const loadingMessage = requireElement(doc, 'loading-message');
  const errorState = requireElement(doc, 'error-state');
  const errorMessage = requireElement(doc, 'error-message');
  const resultsContent = requireElement(doc, 'results-content');

  let isLoading = false;

  // Show exactly one of: welcoming empty state, loading panel, error panel,
  // or the real analysis results.
  function showView(view) {
    welcomeState.hidden = view !== 'welcome';
    loadingState.hidden = view !== 'loading';
    errorState.hidden = view !== 'error';
    resultsContent.hidden = view !== 'results';
  }

  // The form message is the single accessible live region (role="status")
  // for loading, success, and error announcements.
  function setFormMessage(text, tone = 'info') {
    if (!text) {
      formMessage.hidden = true;
      formMessage.textContent = '';
      formMessage.className = 'form-message';
      return;
    }

    const toneClass =
      tone === 'error'
        ? ' form-message--error'
        : tone === 'success'
          ? ' form-message--success'
          : '';
    formMessage.hidden = false;
    formMessage.className = `form-message${toneClass}`;
    formMessage.textContent = text;
  }

  function setLoading(loading) {
    isLoading = loading;
    button.disabled = loading;
    button.className = loading
      ? 'button button--primary button--loading'
      : 'button button--primary';
    button.setAttribute('aria-busy', loading ? 'true' : 'false');
    buttonLabel.textContent = loading ? 'Analyzing…' : 'Analyze repository';
  }

  function showError(message) {
    errorMessage.textContent = message;
    loadingMessage.textContent = '';
    showView('error');
    setFormMessage(message, 'error');
  }

  // Wire one issue card's "Explain this issue" button. Each issue has its own
  // loading guard, panel, and retry button, so one card never blocks another.
  function attachIssueExplainer(repository, issue, { button, label, panel }) {
    let phase = 'idle'; // idle | loading | ready | error

    async function runExplanation() {
      if (phase === 'loading') return;

      phase = 'loading';
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.setAttribute('aria-expanded', 'true');
      label.textContent = 'Explaining…';
      renderExplanationLoading(doc, panel);

      try {
        const result = await requestExplanation(
          { repository, issue },
          fetchImpl,
          { timeoutMs: explainTimeoutMs }
        );
        phase = 'ready';
        renderExplanationReady(doc, panel, result.explanation);
        label.textContent = 'Hide explanation';
        button.setAttribute('aria-expanded', 'true');
      } catch (error) {
        phase = 'error';
        const message =
          error instanceof ExplanationError
            ? error.message
            : EXPLAIN_MESSAGES.unexpected;
        renderExplanationError(doc, panel, message, runExplanation);
        label.textContent = 'Try again';
        button.setAttribute('aria-expanded', 'true');
      } finally {
        button.disabled = false;
        button.setAttribute('aria-busy', 'false');
      }
    }

    function toggleReadyExplanation() {
      if (panel.hidden) {
        panel.hidden = false;
        label.textContent = 'Hide explanation';
        button.setAttribute('aria-expanded', 'true');
      } else {
        panel.hidden = true;
        label.textContent = 'Show explanation';
        button.setAttribute('aria-expanded', 'false');
      }
    }

    button.addEventListener('click', () => {
      // A disabled button is already ignored by browsers; this guard also
      // protects against duplicate clicks before the first state update.
      if (phase === 'loading') return;
      if (phase === 'ready') {
        toggleReadyExplanation();
        return;
      }
      return runExplanation();
    });
  }

  async function runAnalysis(url) {
    setLoading(true);
    loadingMessage.textContent = `Analyzing ${url}…`;
    errorMessage.textContent = '';
    showView('loading');
    setFormMessage(
      'Analyzing repository… This can take a few seconds while we read GitHub data.',
      'info'
    );

    try {
      const analysis = await requestAnalysis(url, fetchImpl, { timeoutMs: requestTimeoutMs });
      renderAnalysis(doc, analysis, {
        setupExplainIssue: (issue, refs) =>
          attachIssueExplainer(analysis.repository, issue, refs),
      });
      loadingMessage.textContent = '';
      showView('results');
      setFormMessage(
        `Analysis ready for ${analysis.repository.owner}/${analysis.repository.name}. Paste another repository link above to analyze a different project.`,
        'success'
      );
    } catch (error) {
      const message =
        error instanceof AnalysisError ? error.message : MESSAGES.unexpected;
      showError(message);
    } finally {
      setLoading(false);
    }
  }

  // Kept synchronous so an ignored submit returns undefined immediately. Only
  // the first valid submission starts runAnalysis() and returns its promise.
  function handleSubmit(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }

    // A second click or Enter press while the first request is running is
    // ignored, so the API is only called once per analysis.
    if (isLoading) return;

    const typed = typeof input.value === 'string' ? input.value : '';
    const url = typed.trim();

    if (url === '') {
      showError(MESSAGES.missingUrl);
      if (typeof input.focus === 'function') input.focus();
      return;
    }

    return runAnalysis(url);
  }

  showView('welcome');
  setFormMessage('');
  setLoading(false);
  form.addEventListener('submit', handleSubmit);

  return { form };
}

// The browser runs the page as soon as this module loads. Node tests import
// initApp() directly and pass their own fake document, so nothing runs there.
if (typeof document !== 'undefined') {
  initApp();
}
