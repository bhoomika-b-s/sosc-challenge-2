import dotenv from 'dotenv';
import { app } from './app.js';

// Load variables from the local .env file into process.env. The .env file is
// ignored by Git and is never sent to the browser. "quiet" keeps startup logs
// clean and avoids printing hints about environment values.
dotenv.config({ quiet: true });

// Use the port given by the hosting service if there is one, otherwise 3000.
const PORT = process.env.PORT || 3000;

// Start listening for browser requests.
app.listen(PORT, () => {
  console.log(`ContributeGuide is running at http://localhost:${PORT}`);
});
