import { Mastra } from '@mastra/core/mastra';
import { Observability, DefaultExporter, SamplingStrategyType } from '@mastra/observability';
import { LibSQLStore } from '@mastra/libsql';
import { processTicketRoute, ticketStatusRoute, resumeTicketRoute } from './routes/ticket-routes.js';
import { quoteReviewRoute } from './routes/quote-review-page.js';
import { quoteTestRoute, zohoEstimateRoute } from './routes/quote-test-routes.js';
import { adminReloadRoute, lexiconTermsRoute, lexiconMapRoute } from './routes/admin-routes.js';
import { customerListRoute } from './routes/customer-routes.js';
import { feedbackPageRoute, feedbackSubmitRoute } from './routes/feedback-page.js';
import { ticketProcessingWorkflow } from './workflows/ticket-processing.js';
import { quoteTestWorkflow } from './workflows/quote-test.js';
import { detectOriginFromRequest } from './lib/data-path.js';
import { serve } from 'inngest/hono';
import { inngest } from './inngest-init.js';
import { zohoTicketHandler, quoteReviewWatcher } from './inngest-functions.js';
import { authLoginRoute, authCallbackRoute, authLogoutRoute } from './routes/auth-routes.js';


export const mastra = new Mastra({
  bundler: { externals: true },
  agents: {},
  workflows: { ticketProcessingWorkflow, quoteTestWorkflow },
  storage: new LibSQLStore({
    id: 'mastra-storage',
    url: process.env.TURSO_DATABASE_URL || 'file:../mastra.db',
    authToken: process.env.TURSO_AUTH_TOKEN,
  }),
  observability: new Observability({
    configs: {
      default: {
        serviceName: 'copilotkit-poc',
        sampling: { type: SamplingStrategyType.ALWAYS },
        exporters: [new DefaultExporter()],
        requestContextKeys: ['threadId', 'resourceId'],
      },
    },
  }),
  server: {
    middleware: [
      {
        handler: async (c, next) => {
          detectOriginFromRequest(c.req);
          await next();
        },
        path: '/*',
      },
    ],
    cors: {
      origin: '*',
      allowMethods: ['*'],
      allowHeaders: ['*'],
    },
    apiRoutes: [
      {
        path: '/api/inngest',
        method: 'ALL',
        createHandler: async () => {
          return serve({ client: inngest, functions: [zohoTicketHandler, quoteReviewWatcher] });
        },
      },
      processTicketRoute,
      ticketStatusRoute,
      resumeTicketRoute,
      quoteReviewRoute,
      quoteTestRoute,
      adminReloadRoute,
      lexiconTermsRoute,
      lexiconMapRoute,
      customerListRoute,
      zohoEstimateRoute,
      feedbackPageRoute,
      feedbackSubmitRoute,
      authLoginRoute,
      authCallbackRoute,
      authLogoutRoute,
    ],
  },
});
