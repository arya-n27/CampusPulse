import 'dotenv/config';
import app from './app.js';
import { initFirebaseAdmin } from './config/firebaseAdmin.js';

const PORT = Number(process.env.PORT) || 5000;
const ENVIRONMENT = process.env.NODE_ENV || 'development';

initFirebaseAdmin();

const server = app.listen(PORT, () => {
  console.log(
    `[CampusPulse] Express server running at http://localhost:${PORT} (${ENVIRONMENT})`
  );
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[CampusPulse] Port ${PORT} is already in use.`);
  } else {
    console.error(`[CampusPulse] Failed to start server: ${error.message}`);
  }
  process.exit(1);
});
