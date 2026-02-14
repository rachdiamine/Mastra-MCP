import { registerApiRoute } from '@mastra/core/server';
import { getSession } from '../lib/zoho-auth.js';

// ---------------------------------------------------------------------------
// GET /feedback/:ticketId/:stepId — Render feedback form
// ---------------------------------------------------------------------------

export const feedbackPageRoute = registerApiRoute('/feedback/:ticketId/:stepId', {
  method: 'GET',
  handler: async (c) => {
    const session = await getSession(c);
    if (!session) {
      const returnUrl = `/feedback/${c.req.param('ticketId')}/${c.req.param('stepId')}`;
      const loginUrl = `/auth/login?redirect_to=${encodeURIComponent(returnUrl)}`;
      return c.html(`<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${loginUrl}"><script>window.location.href=${JSON.stringify(loginUrl)}</script></head><body>Redirecting to login…</body></html>`);
    }

    const ticketId = c.req.param('ticketId');
    const stepId = c.req.param('stepId');
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Step Feedback</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; padding: 2rem; color: #333; }
    .container { max-width: 520px; margin: 0 auto; }
    .card { background: #fff; border-radius: 12px; box-shadow: 0 2px 12px rgba(0,0,0,0.08); padding: 2rem; }
    h1 { font-size: 1.3rem; margin-bottom: 0.3rem; }
    .meta { color: #6b7280; font-size: 0.85rem; margin-bottom: 1.5rem; }
    .rating-row { display: flex; gap: 1rem; margin-bottom: 1.5rem; }
    .rating-btn { flex: 1; padding: 1rem; border: 2px solid #e5e7eb; border-radius: 10px; background: #fff; cursor: pointer; font-size: 1.5rem; text-align: center; transition: all 0.15s; }
    .rating-btn:hover { border-color: #9ca3af; }
    .rating-btn.selected-up { border-color: #22c55e; background: #f0fdf4; }
    .rating-btn.selected-down { border-color: #ef4444; background: #fef2f2; }
    .rating-btn .label { display: block; font-size: 0.8rem; color: #6b7280; margin-top: 0.3rem; }
    label { display: block; font-weight: 600; margin-bottom: 0.4rem; font-size: 0.9rem; }
    textarea { width: 100%; border: 1px solid #d1d5db; border-radius: 8px; padding: 0.75rem; font-size: 0.9rem; resize: vertical; min-height: 80px; font-family: inherit; }
    textarea:focus { outline: none; border-color: #6366f1; box-shadow: 0 0 0 2px rgba(99,102,241,0.15); }
    .btn-submit { margin-top: 1.5rem; width: 100%; padding: 0.8rem; background: #4f46e5; color: #fff; border: none; border-radius: 8px; font-size: 1rem; font-weight: 600; cursor: pointer; }
    .btn-submit:hover { background: #4338ca; }
    .btn-submit:disabled { opacity: 0.5; cursor: not-allowed; }
    .result { margin-top: 1rem; padding: 0.8rem; border-radius: 8px; font-size: 0.9rem; }
    .result.ok { background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; }
    .result.err { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <h1>Step Feedback</h1>
      <div class="meta">Ticket: ${ticketId} &middot; Step: ${stepId}</div>

      <div class="rating-row">
        <button class="rating-btn" id="btn-up" onclick="selectRating('up')">
          &#128077;<span class="label">Agree</span>
        </button>
        <button class="rating-btn" id="btn-down" onclick="selectRating('down')">
          &#128078;<span class="label">Disagree</span>
        </button>
      </div>

      <label for="fb-comment">Comment (optional)</label>
      <textarea id="fb-comment" placeholder="Any additional context or correction..."></textarea>

      <button class="btn-submit" id="submit-btn" onclick="submitFeedback()">Submit Feedback</button>
      <div id="result"></div>
    </div>
  </div>

  <script>
    var TICKET_ID = '${ticketId}';
    var STEP_ID = '${stepId}';
    var API_BASE = window.location.origin;
    var selectedRating = null;

    function selectRating(rating) {
      selectedRating = rating;
      document.getElementById('btn-up').className = 'rating-btn' + (rating === 'up' ? ' selected-up' : '');
      document.getElementById('btn-down').className = 'rating-btn' + (rating === 'down' ? ' selected-down' : '');
    }

    async function submitFeedback() {
      if (!selectedRating) { alert('Please select a rating'); return; }
      var btn = document.getElementById('submit-btn');
      var resultDiv = document.getElementById('result');
      btn.disabled = true;
      resultDiv.innerHTML = '';

      try {
        var res = await fetch(API_BASE + '/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticketId: TICKET_ID,
            stepId: STEP_ID,
            rating: selectedRating,
            comment: document.getElementById('fb-comment').value || '',
          }),
        });

        var data = await res.json();
        if (res.ok) {
          resultDiv.innerHTML = '<div class="result ok">Thank you for your feedback!</div>';
        } else {
          resultDiv.innerHTML = '<div class="result err">Failed: ' + (data.message || res.statusText) + '</div>';
          btn.disabled = false;
        }
      } catch (err) {
        resultDiv.innerHTML = '<div class="result err">Error: ' + err.message + '</div>';
        btn.disabled = false;
      }
    }
  </script>
</body>
</html>`;

    return c.html(html);
  },
});

// ---------------------------------------------------------------------------
// POST /feedback — Receive and log feedback
// ---------------------------------------------------------------------------

export const feedbackSubmitRoute = registerApiRoute('/feedback', {
  method: 'POST',
  handler: async (c) => {
    const session = await getSession(c);
    if (!session) {
      return c.json({ error: 'Authentication required' }, 401);
    }

    const { ticketId, stepId, rating, comment } = await c.req.json();

    if (!ticketId || !stepId || !rating) {
      return c.json({ status: 'error', message: 'Missing ticketId, stepId, or rating' }, 400);
    }

    console.log('[feedback] ticket=%s | step=%s | rating=%s | comment=%s', ticketId, stepId, rating, comment || '(none)');

    // TODO: persist feedback to storage (state events, DB, etc.)

    return c.json({ status: 'ok' });
  },
});
