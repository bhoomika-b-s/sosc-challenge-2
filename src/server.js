import { app } from './app.js';

// Use the port given by the hosting service if there is one, otherwise 3000.
const PORT = process.env.PORT || 3000;

// Start listening for browser requests.
app.listen(PORT, () => {
  console.log(`ContributeGuide is running at http://localhost:${PORT}`);
});
