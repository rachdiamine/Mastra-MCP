import { registerApiRoute } from '@mastra/core/server';
import { memory } from '../memory.js';

const RESOURCE_ID = 'demo-user';

export const listThreadsRoute = registerApiRoute('/threads', {
  method: 'GET',
  handler: async (c) => {
    const result = await memory.listThreads({
      filter: { resourceId: RESOURCE_ID },
      orderBy: { field: 'updatedAt', direction: 'DESC' },
    });
    return c.json(result);
  },
});

export const getThreadStateRoute = registerApiRoute('/threads/:id/state', {
  method: 'GET',
  handler: async (c) => {
    const id = c.req.param('id');
    const thread = await memory.getThreadById({ threadId: id });
    if (!thread) {
      return c.json({ extractionState: null });
    }
    const extractionState = (thread.metadata as Record<string, unknown>)?.extractionState ?? null;
    return c.json({ extractionState });
  },
});

export const saveThreadStateRoute = registerApiRoute('/threads/:id/state', {
  method: 'PUT',
  handler: async (c) => {
    const id = c.req.param('id');
    const body = await c.req.json();

    let thread = await memory.getThreadById({ threadId: id });
    if (!thread) {
      thread = await memory.createThread({
        threadId: id,
        resourceId: RESOURCE_ID,
      });
    }

    await memory.saveThread({
      thread: {
        ...thread,
        metadata: {
          ...(thread.metadata ?? {}),
          extractionState: body.extractionState,
        },
      },
    });

    return c.json({ ok: true });
  },
});

export const appendNoteRoute = registerApiRoute('/threads/:id/notes', {
  method: 'POST',
  handler: async (c) => {
    const id = c.req.param('id');
    const body = await c.req.json();
    const note = body.note as string;
    if (!note) return c.json({ error: 'note required' }, 400);

    let thread = await memory.getThreadById({ threadId: id });
    if (!thread) {
      thread = await memory.createThread({ threadId: id, resourceId: RESOURCE_ID });
    }

    // Parse existing working memory
    const raw = (thread.metadata as Record<string, unknown>)?.workingMemory;
    let wm: Record<string, unknown> = {};
    if (typeof raw === 'string') {
      try { wm = JSON.parse(raw); } catch { /* start fresh */ }
    }

    // Append note with next sequential key
    const notes = (wm.notes ?? {}) as Record<string, string>;
    const nextKey = String(Object.keys(notes).length + 1);
    notes[nextKey] = note;
    wm.notes = notes;

    await memory.saveThread({
      thread: {
        ...thread,
        metadata: {
          ...(thread.metadata ?? {}),
          workingMemory: JSON.stringify(wm),
        },
      },
    });

    return c.json({ ok: true, key: nextKey });
  },
});

export const getActivitiesRoute = registerApiRoute('/threads/:id/activities', {
  method: 'GET',
  handler: async (c) => {
    const id = c.req.param('id');
    const thread = await memory.getThreadById({ threadId: id });
    if (!thread) {
      return c.json({ activities: null });
    }
    const raw = (thread.metadata as Record<string, unknown>)?.workingMemory;
    if (typeof raw === 'string') {
      try {
        return c.json({ activities: JSON.parse(raw) });
      } catch {
        return c.json({ activities: null });
      }
    }
    return c.json({ activities: null });
  },
});
