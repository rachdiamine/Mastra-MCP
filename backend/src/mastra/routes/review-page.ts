import { registerApiRoute } from '@mastra/core/server';

export const reviewPageRoute = registerApiRoute('/review/:runId', {
  method: 'GET',
  handler: async (c) => {
    const runId = c.req.param('runId');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Classification Review</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; padding: 2rem; color: #333; }
    .card { max-width: 560px; margin: 0 auto; background: #fff; border-radius: 12px; box-shadow: 0 2px 12px rgba(0,0,0,0.08); padding: 2rem; }
    h1 { font-size: 1.4rem; margin-bottom: 0.5rem; }
    .reason { color: #666; margin-bottom: 1.5rem; font-size: 0.95rem; }
    .field { margin-bottom: 1.2rem; }
    label { display: block; font-weight: 600; margin-bottom: 0.4rem; font-size: 0.9rem; }
    select, input[type="text"] { width: 100%; padding: 0.6rem 0.8rem; border: 1px solid #ddd; border-radius: 6px; font-size: 0.95rem; }
    select:focus, input:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    .confidence { color: #888; font-size: 0.9rem; margin-bottom: 1.5rem; }
    button { width: 100%; padding: 0.75rem; background: #4f46e5; color: #fff; border: none; border-radius: 8px; font-size: 1rem; font-weight: 600; cursor: pointer; }
    button:hover { background: #4338ca; }
    button:disabled { background: #999; cursor: not-allowed; }
    .loading { text-align: center; padding: 3rem; color: #888; }
    .error { color: #dc2626; padding: 1rem; background: #fef2f2; border-radius: 8px; margin-bottom: 1rem; }
    .success { color: #16a34a; padding: 1rem; background: #f0fdf4; border-radius: 8px; }
    .ticket-info { background: #f8f9fa; padding: 0.8rem; border-radius: 6px; margin-bottom: 1.5rem; font-size: 0.9rem; }
  </style>
</head>
<body>
  <div id="app" class="loading">Loading review data...</div>

  <script>
    const RUN_ID = ${JSON.stringify(runId)};
    const API_BASE = window.location.origin;

    async function init() {
      const app = document.getElementById('app');

      try {
        const res = await fetch(API_BASE + '/tickets/' + RUN_ID + '/status');
        const data = await res.json();

        if (data.status === 'running') {
          app.innerHTML = '<div class="card"><h1>Workflow Running</h1><p class="reason">The ticket is still being processed. Refresh in a few seconds.</p></div>';
          return;
        }

        if (data.status === 'success') {
          app.innerHTML = '<div class="card"><div class="success"><h1>Workflow Complete</h1><p>This ticket has already been processed.</p></div></div>';
          return;
        }

        if (data.status !== 'suspended') {
          app.innerHTML = '<div class="card"><div class="error">Unexpected status: ' + data.status + '</div></div>';
          return;
        }

        const sp = data.suspendPayload || {};
        const proposed = sp.proposedClassification || {};

        app.innerHTML = '';
        app.className = 'card';
        app.innerHTML = \`
          <h1>Review Classification</h1>
          <p class="reason">\${sp.reason || 'Please review the proposed classification.'}</p>
          <div class="ticket-info"><strong>Subject:</strong> \${sp.ticketSubject || 'N/A'}</div>

          <div class="field">
            <label for="type">Type</label>
            <select id="type">
              <option value="quote_request">quote_request</option>
              <option value="status_inquiry">status_inquiry</option>
              <option value="technical_question">technical_question</option>
              <option value="document_submission">document_submission</option>
              <option value="complaint">complaint</option>
              <option value="general_inquiry">general_inquiry</option>
              <option value="other">other</option>
            </select>
          </div>

          <div class="field">
            <label for="countries">Countries (ISO codes, comma-separated)</label>
            <input type="text" id="countries" value="\${(proposed.countries || []).join(', ')}" />
          </div>

          <div class="field">
            <label for="priority">Priority</label>
            <select id="priority">
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
          </div>

          <div class="field">
            <label for="language">Language</label>
            <input type="text" id="language" value="\${proposed.language || 'en'}" />
          </div>

          <p class="confidence">Original confidence: \${proposed.confidence ?? 'N/A'}</p>

          <button id="confirm-btn" onclick="submitReview()">Confirm Classification</button>
          <div id="result"></div>
        \`;

        // Set select values after rendering
        if (proposed.type) document.getElementById('type').value = proposed.type;
        if (proposed.priority) document.getElementById('priority').value = proposed.priority;

      } catch (err) {
        app.innerHTML = '<div class="card"><div class="error">Failed to load review data: ' + err.message + '</div></div>';
      }
    }

    async function submitReview() {
      const btn = document.getElementById('confirm-btn');
      const resultDiv = document.getElementById('result');
      btn.disabled = true;
      btn.textContent = 'Submitting...';

      const countriesRaw = document.getElementById('countries').value;
      const countries = countriesRaw.split(',').map(s => s.trim()).filter(Boolean);

      const confirmedClassification = {
        type: document.getElementById('type').value,
        countries,
        priority: document.getElementById('priority').value,
        language: document.getElementById('language').value,
        confidence: 1.0,
      };

      try {
        const res = await fetch(API_BASE + '/tickets/resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            runId: RUN_ID,
            stepId: 'classify-ticket',
            resumeData: { confirmedClassification },
          }),
        });

        const data = await res.json();

        if (data.status === 'success') {
          resultDiv.innerHTML = '<div class="success" style="margin-top:1rem"><strong>Workflow completed!</strong><br>The ticket has been processed with your confirmed classification.</div>';
        } else {
          resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Resume returned status: ' + data.status + '</div>';
          btn.disabled = false;
          btn.textContent = 'Confirm Classification';
        }
      } catch (err) {
        resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Resume failed: ' + err.message + '</div>';
        btn.disabled = false;
        btn.textContent = 'Confirm Classification';
      }
    }

    init();
  </script>
</body>
</html>`;

    return c.html(html);
  },
});
