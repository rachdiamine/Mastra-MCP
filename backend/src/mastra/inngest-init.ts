import { Inngest } from 'inngest';

export const inngest = new Inngest({
  id: 'regulx-main',
  ...(process.env.INNGEST_DEV === 'true' && {
    baseUrl: process.env.INNGEST_BASE_URL || 'http://localhost:8288',
    isDev: true,
  }),
});
