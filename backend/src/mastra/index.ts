import { Mastra } from '@mastra/core/mastra';
import { Observability, DefaultExporter } from '@mastra/observability';
import { LibSQLStore } from '@mastra/libsql';
import { processTicketRoute, ticketStatusRoute, resumeTicketRoute } from './routes/ticket-routes.js';
import { reviewPageRoute } from './routes/review-page.js';
import { quoteReviewPageRoute } from './routes/quote-review-page.js';
import { ticketProcessingWorkflow } from './workflows/ticket-processing.js';


export const mastra = new Mastra({
  agents: {},
  workflows: { ticketProcessingWorkflow },
  storage: new LibSQLStore({ id: 'mastra-storage', url: 'file:../mastra.db' }),
  observability: new Observability({
    configs: {
      default: {
        serviceName: 'copilotkit-poc',
        sampling: { type: 'always' },
        exporters: [new DefaultExporter()],
        requestContextKeys: ['threadId', 'resourceId'],
      },
    },
  }),
  server: {
    cors: {
      origin: '*',
      allowMethods: ['*'],
      allowHeaders: ['*'],
    },
    apiRoutes: [
      processTicketRoute,
      ticketStatusRoute,
      resumeTicketRoute,
      reviewPageRoute,
      quoteReviewPageRoute,
    ],
  },
});
