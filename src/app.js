import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// In ES modules, "__dirname" does not exist by default. We rebuild it from
// this file's location so we can find the public/ folder reliably,
// no matter which folder the server is started from.
const currentFolder = path.dirname(fileURLToPath(import.meta.url));
const publicFolder = path.join(currentFolder, '..', 'public');

export const app = express();

// Serve everything inside public/ (index.html, styles.css, app.js) to the browser.
app.use(express.static(publicFolder));

// A tiny route the page calls to confirm the server is awake.
app.get('/api/health', (request, response) => {
  response.json({ status: 'ok', app: 'ContributeGuide' });
});
