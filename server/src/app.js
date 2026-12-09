import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { initFirebaseAdmin } from './config/firebaseAdmin.js';
import { getFirebaseAdminStatus } from './config/firebaseAdmin.js';
import { createAiRouter } from './routes/aiRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createCheckInRouter } from './routes/checkInRoutes.js';
import { createEventRouter } from './routes/eventRoutes.js';
import { createOrganizerRouter } from './routes/organizerRoutes.js';
import { createPassRouter } from './routes/passRoutes.js';
import { createRegistrationRouter } from './routes/registrationRoutes.js';

export function createApp({ authProvider, dbProvider, geminiService } = {}) {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      exposedHeaders: ['Content-Disposition'],
    })
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => {
    res.status(200).json({
      success: true,
      message: 'CampusPulse API is running',
      environment: process.env.NODE_ENV || 'development',
    });
  });

  app.get('/api/config/status', (req, res) => {
    const adminStatus = getFirebaseAdminStatus();
    const isSet = (key) => Boolean(process.env[key] && process.env[key].trim() !== '');

    res.status(200).json({
      success: true,
      environment: process.env.NODE_ENV || 'development',
      variables: {
        PORT: isSet('PORT'),
        NODE_ENV: isSet('NODE_ENV'),
        CLIENT_URL: isSet('CLIENT_URL'),
        FIREBASE_PROJECT_ID: isSet('FIREBASE_PROJECT_ID'),
        FIREBASE_CLIENT_EMAIL: isSet('FIREBASE_CLIENT_EMAIL'),
        FIREBASE_PRIVATE_KEY: isSet('FIREBASE_PRIVATE_KEY'),
        GEMINI_API_KEY: isSet('GEMINI_API_KEY'),
      },
      firebaseAdmin: {
        initialized: adminStatus.initialized,
        credentialsConfigured: adminStatus.credentialsPresent,
        missingVariables: adminStatus.missingVars,
      },
    });
  });

  app.use('/api/auth', createAuthRouter({ authProvider, dbProvider }));
  app.use('/api/events', createEventRouter({ authProvider, dbProvider }));
  app.use('/api/organizer', createOrganizerRouter({ authProvider, dbProvider }));
  app.use('/api/registrations', createRegistrationRouter({ authProvider, dbProvider }));
  app.use('/api/passes', createPassRouter({ authProvider, dbProvider }));
  app.use('/api/check-in', createCheckInRouter({ authProvider, dbProvider }));
  app.use(
    '/api/ai',
    createAiRouter({ authProvider, dbProvider, geminiService })
  );

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      message: `Route not found: ${req.method} ${req.originalUrl}`,
    });
  });

  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({
        success: false,
        message: 'Invalid JSON request payload.',
      });
    }

    const statusCode = err.status || err.statusCode || 500;
    const isDev = (process.env.NODE_ENV || 'development') === 'development';
    const safeMessage =
      statusCode >= 500 && !isDev && err.name !== 'HttpError'
        ? 'Internal server error'
        : err.message || 'Internal server error';

    return res.status(statusCode).json({
      success: false,
      message: safeMessage,
      ...(err.details ? err.details : {}),
      ...(isDev && statusCode >= 500 ? { error: err.name } : {}),
    });
  });

  return app;
}

// Initialize Firebase Admin before creating the Express app and its routes.
initFirebaseAdmin();

const app = createApp();

export default app;
