import { registerApiRoute } from '@mastra/core/server';
import { getSession } from '../lib/zoho-auth.js';

export const quoteReviewRoute = registerApiRoute('/quote-review/:runId', {
  method: 'GET',
  handler: async (c) => {
    const session = await getSession(c);
    if (!session) {
      const returnUrl = `/quote-review/${c.req.param('runId')}`;
      const loginUrl = `/auth/login?redirect_to=${encodeURIComponent(returnUrl)}`;
      return c.html(`<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=${loginUrl}"><script>window.location.href=${JSON.stringify(loginUrl)}</script></head><body>Redirecting to login…</body></html>`);
    }

    const runId = c.req.param('runId');
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Quote Review</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; padding: 1.5rem; color: #333; }
    .container { max-width: 1400px; margin: 0 auto; }
    .card { background: #fff; border-radius: 12px; box-shadow: 0 2px 12px rgba(0,0,0,0.08); padding: 1.5rem; margin-bottom: 1.5rem; }
    h1 { font-size: 1.5rem; margin-bottom: 0.5rem; }
    h2 { font-size: 1.15rem; margin-bottom: 0.8rem; color: #374151; }
    .reason { color: #666; margin-bottom: 1rem; font-size: 0.95rem; }

    /* Quote info card */
    .info-row { display: flex; align-items: flex-start; gap: 2rem; margin-bottom: 0.7rem; font-size: 0.9rem; }
    .info-row:last-child { margin-bottom: 0; }
    .info-label { font-weight: 600; color: #6b7280; min-width: 90px; flex-shrink: 0; }
    .info-value { flex: 1; }
    .info-value a { color: #4f46e5; text-decoration: none; }
    .info-value a:hover { text-decoration: underline; }
    .customer-select { width: 100%; max-width: 400px; padding: 0.45rem 0.6rem; border: 1px solid #d1d5db; border-radius: 6px; font-size: 0.9rem; background: #fff; }
    .customer-select:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    .customer-address { color: #6b7280; font-size: 0.85rem; margin-top: 0.3rem; }
    .quote-link { color: #4f46e5; font-weight: 600; text-decoration: none; }
    .quote-link:hover { text-decoration: underline; }
    .no-quote { color: #9ca3af; font-style: italic; }

    /* Advisories */
    .advisory { display: flex; align-items: flex-start; gap: 0.6rem; padding: 0.6rem 0.8rem; border-radius: 8px; margin-bottom: 0.5rem; font-size: 0.9rem; }
    .advisory.blocker { background: #fef2f2; border-left: 4px solid #dc2626; color: #991b1b; }
    .advisory.conditional { background: #fffbeb; border-left: 4px solid #f59e0b; color: #92400e; }
    .advisory-icon { font-size: 1.1rem; flex-shrink: 0; margin-top: 0.1rem; }

    /* Table */
    .table-wrap { overflow-x: auto; margin-bottom: 1rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    th { background: #f9fafb; text-align: left; padding: 0.6rem 0.5rem; border-bottom: 2px solid #e5e7eb; font-weight: 600; white-space: nowrap; }
    th.chk-col { width: 36px; text-align: center; }
    td { padding: 0.5rem; border-bottom: 1px solid #f3f4f6; vertical-align: middle; }
    td.chk-col { text-align: center; }
    tr:hover td { background: #fafbff; }
    tr.unchecked td { opacity: 0.45; }
    input[type="text"].model-input { width: 150px; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; font-weight: 500; }
    input[type="text"].model-input:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }

    /* Confidence dots */
    .conf-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 4px; vertical-align: middle; cursor: help; }
    .conf-high { display: none; }
    .conf-medium { background: #f59e0b; }
    .conf-low { background: #dc2626; }

    select { width: 100%; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; background: #fff; }
    select:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    select.item-select { max-width: 180px; overflow: hidden; text-overflow: ellipsis; }
    input[type="number"] { width: 80px; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.85rem; text-align: right; }
    input[type="number"]:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    textarea.note-area { width: 100%; min-width: 250px; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; font-family: inherit; resize: vertical; min-height: 2.8em; }
    textarea.note-area:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    .line-total { font-weight: 600; white-space: nowrap; }
    .no-match { color: #dc2626; font-style: italic; font-size: 0.83rem; }

    /* Totals */
    .totals-row { display: flex; justify-content: flex-end; align-items: center; gap: 1.5rem; padding: 0.8rem 0; }
    .totals-row label { font-weight: 600; font-size: 0.9rem; }
    .grand-total { font-size: 1.3rem; font-weight: 700; color: #4f46e5; }
    .selected-count { font-size: 0.85rem; color: #6b7280; }

    /* Questions */
    .question-item { display: flex; align-items: flex-start; gap: 0.5rem; padding: 0.4rem 0; font-size: 0.9rem; }
    .question-item input[type="checkbox"] { margin-top: 0.2rem; flex-shrink: 0; }
    .question-item .remove-q { cursor: pointer; color: #9ca3af; font-size: 0.8rem; margin-left: auto; }
    .question-item .remove-q:hover { color: #ef4444; }
    .add-question-row { display: flex; gap: 0.5rem; margin-top: 0.5rem; }
    .add-question-row input { flex: 1; padding: 0.3rem 0.5rem; border: 1px solid #d1d5db; border-radius: 4px; font-size: 0.85rem; }
    .add-question-row button { padding: 0.3rem 0.8rem; background: #6b7280; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 0.85rem; }
    .add-question-row button:hover { background: #4b5563; }

    /* Buttons */
    .btn-row { display: flex; justify-content: flex-end; gap: 0.75rem; padding-top: 0.5rem; }
    button { padding: 0.75rem 2rem; border: none; border-radius: 8px; font-size: 1rem; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-save { background: #059669; color: #fff; }
    .btn-save:hover:not(:disabled) { background: #047857; }

    .loading { text-align: center; padding: 3rem; color: #888; }
    .error { color: #dc2626; padding: 1rem; background: #fef2f2; border-radius: 8px; margin-bottom: 1rem; }
    .success { color: #16a34a; padding: 1rem; background: #f0fdf4; border-radius: 8px; }

    /* Unmapped terms */
    .unmapped-tags { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .unmapped-tags code { background: #fef3c7; padding: 0.25rem 0.6rem; border-radius: 6px; font-size: 0.85rem; border: 1px solid #fbbf24; }
    .badge { background: #fbbf24; color: #92400e; font-size: 0.75rem; padding: 0.15rem 0.5rem; border-radius: 10px; margin-left: 0.5rem; font-weight: 500; }

    /* Device Profile Editor */
    .dp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem 2rem; }
    .dp-field { display: flex; flex-direction: column; gap: 0.3rem; }
    .dp-field label { font-weight: 600; font-size: 0.85rem; color: #6b7280; }
    .dp-field input[type="text"], .dp-field select { padding: 0.45rem 0.6rem; border: 1px solid #d1d5db; border-radius: 6px; font-size: 0.9rem; }
    .dp-field input:focus, .dp-field select:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    .dp-checkbox { display: flex; align-items: center; gap: 0.5rem; margin-top: 0.3rem; }
    .dp-checkbox input { width: 18px; height: 18px; }
    .dp-checkbox label { font-weight: 500; font-size: 0.9rem; color: #333; }
    .tech-tags { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
    .tech-tag { display: inline-flex; align-items: center; gap: 0.3rem; background: #ede9fe; color: #5b21b6; padding: 0.2rem 0.6rem; border-radius: 12px; font-size: 0.83rem; font-weight: 500; }
    .tech-tag .remove-tag { cursor: pointer; font-size: 1rem; line-height: 1; color: #7c3aed; }
    .tech-tag .remove-tag:hover { color: #dc2626; }
    .tech-add-wrap { display: flex; gap: 0.3rem; align-items: center; }
    .tech-add-wrap select { padding: 0.3rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; }
    .tech-add-wrap button { padding: 0.3rem 0.6rem; background: #7c3aed; color: #fff; border: none; border-radius: 5px; font-size: 0.83rem; cursor: pointer; }
    .tech-add-wrap button:hover { background: #6d28d9; }
    .btn-reapply { background: #7c3aed; color: #fff; }
    .btn-reapply:hover:not(:disabled) { background: #6d28d9; }
  </style>
</head>
<body>
  <div id="app" class="loading">Loading quote data...</div>

  <script>
    const RUN_ID = ${JSON.stringify(runId)};
    const API_BASE = window.location.origin;
    const DESK_BASE = 'https://ace.regulx.com/agent/realtimeinternational/ace/tickets/details/';

    // State
    let quoteLines = [];
    let allEntries = {};
    let savedState = null;
    let unrecognizedTerms = [];
    let customers = [];
    let currentEstimateResult = null;
    let deviceContext = null;
    let lexiconTerms = { technologies: [], categories: [] };
    let currentTechnologies = [];
    let availableCountries = [];
    let currentCountries = [];

    async function init() {
      const app = document.getElementById('app');
      try {
        var [statusRes, custRes, lexRes] = await Promise.all([
          fetch(API_BASE + '/tickets/' + RUN_ID + '/status'),
          fetch(API_BASE + '/customers'),
          fetch(API_BASE + '/admin/lexicon-terms'),
        ]);
        var data = await statusRes.json();
        customers = await custRes.json();
        lexiconTerms = await lexRes.json();

        if (data.status === 'running') {
          app.innerHTML = '<div class="container"><div class="card loading">Workflow still running... Refresh in a moment.</div></div>';
          return;
        }
        if (data.status !== 'suspended' || data.suspendedStep !== 'create-quote') {
          app.innerHTML = '<div class="container"><div class="card"><div class="error">Unexpected state: ' + data.status + ' / ' + (data.suspendedStep || 'unknown step') + '</div></div></div>';
          return;
        }

        const sp = data.suspendPayload || {};
        const ci = sp.customerInfo || {};
        const estimateResult = sp.estimateResult || null;
        currentEstimateResult = estimateResult;
        quoteLines = sp.quoteLines || [];
        const questions = sp.questions || [];
        const advisories = sp.advisories || [];
        unrecognizedTerms = sp.unrecognizedTerms || [];
        savedState = sp.savedState || null;
        deviceContext = sp.deviceContext || null;
        currentTechnologies = deviceContext ? (deviceContext.technologies || []).slice() : [];
        availableCountries = sp.availableCountries || [];
        currentCountries = deviceContext ? (deviceContext.countries || []).slice() : [];

        quoteLines.forEach(function(ql, i) {
          allEntries[i] = ql.allEntries || [];
        });

        app.innerHTML = '';
        app.className = 'container';

        // --- Quote Info Card (top) ---
        var savedCustomer = savedState && savedState.selectedCustomer ? savedState.selectedCustomer : null;
        var deskUrl = ci.ticketId ? DESK_BASE + encodeURIComponent(ci.ticketId) : '#';

        var infoHtml = '<div class="card"><h2>Quote Information</h2>';

        // Ticket row
        infoHtml += '<div class="info-row"><span class="info-label">Ticket</span><span class="info-value">';
        infoHtml += '<a href="' + esc(deskUrl) + '" target="_blank">' + esc(ci.subject || ci.ticketNumber || '') + '</a>';
        var ticketMeta = [];
        if (ci.ticketNumber) ticketMeta.push('#' + esc(ci.ticketNumber));
        if (ci.createdTime) ticketMeta.push(new Date(ci.createdTime).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }));
        if (ticketMeta.length > 0) infoHtml += '<div style="color:#6b7280;font-size:0.85rem;margin-top:0.2rem">' + ticketMeta.join(' &middot; ') + '</div>';
        infoHtml += '</span></div>';

        // Customer dropdown + address
        infoHtml += '<div class="info-row"><span class="info-label">Customer</span><span class="info-value">';
        var custLocked = !!estimateResult;
        infoHtml += '<select id="customer-select" class="customer-select" onchange="onCustomerChange()"' + (custLocked ? ' disabled' : '') + '>';
        infoHtml += '<option value="">-- Select customer --</option>';
        customers.forEach(function(cust) {
          var sel = savedCustomer && savedCustomer.contactId === cust.contactId ? ' selected' : '';
          infoHtml += '<option value="' + esc(cust.contactId) + '"' + sel + '>' + esc(cust.name) + (cust.pricelistName ? ' (' + esc(cust.pricelistName) + ')' : '') + '</option>';
        });
        infoHtml += '</select>';
        infoHtml += '<div class="customer-address" id="customer-address"></div>';
        infoHtml += '</span></div>';

        // Quote number + link (persistent)
        infoHtml += '<div class="info-row"><span class="info-label">Estimate</span><span class="info-value" id="estimate-info">';
        if (estimateResult && estimateResult.estimateNumber) {
          infoHtml += '<a class="quote-link" href="' + esc(estimateResult.estimateUrl) + '" target="_blank">' + esc(estimateResult.estimateNumber) + '</a>';
        } else {
          infoHtml += '<span class="no-quote">Not yet created</span>';
        }
        infoHtml += '</span></div>';

        infoHtml += '</div>';

        // --- Device Profile Card ---
        var dpHtml = '<div class="card"><h2>Device Profile</h2><div class="dp-grid">';

        // Technologies (tag editor)
        dpHtml += '<div class="dp-field" style="grid-column: 1 / -1"><label>Technologies</label>';
        dpHtml += '<div id="tech-tags-container" class="tech-tags">';
        currentTechnologies.forEach(function(t) {
          dpHtml += '<span class="tech-tag" data-tech="' + esc(t) + '">' + esc(t) + ' <span class="remove-tag" onclick="removeTech(this)">&times;</span></span>';
        });
        dpHtml += '</div>';
        dpHtml += '<div class="tech-add-wrap" style="margin-top:0.4rem"><select id="tech-add-select">';
        dpHtml += '<option value="">Add technology...</option>';
        lexiconTerms.technologies.forEach(function(t) {
          if (currentTechnologies.indexOf(t) === -1) {
            dpHtml += '<option value="' + esc(t) + '">' + esc(t) + '</option>';
          }
        });
        dpHtml += '</select><button onclick="addTech()">Add</button></div></div>';

        // Countries (tag editor)
        dpHtml += '<div class="dp-field" style="grid-column: 1 / -1"><label>Countries</label>';
        dpHtml += '<div id="country-tags-container" class="tech-tags">';
        currentCountries.forEach(function(c) {
          dpHtml += '<span class="tech-tag" data-country="' + esc(c) + '" style="background:#dbeafe;color:#1e40af">' + esc(c) + ' <span class="remove-tag" onclick="removeCountry(this)" style="color:#3b82f6">&times;</span></span>';
        });
        dpHtml += '</div>';
        dpHtml += '<div class="tech-add-wrap" style="margin-top:0.4rem"><select id="country-add-select">';
        dpHtml += '<option value="">Add country...</option>';
        availableCountries.forEach(function(c) {
          if (currentCountries.indexOf(c) === -1) {
            dpHtml += '<option value="' + esc(c) + '">' + esc(c) + '</option>';
          }
        });
        dpHtml += '</select><button onclick="addCountry()">Add</button></div></div>';

        // Product Type
        dpHtml += '<div class="dp-field"><label>Product Type</label>';
        dpHtml += '<input type="text" id="dp-product-type" value="' + esc(deviceContext ? deviceContext.productType : '') + '"></div>';

        // Category
        dpHtml += '<div class="dp-field"><label>Category</label>';
        dpHtml += '<select id="dp-category">';
        dpHtml += '<option value="">-- Select --</option>';
        lexiconTerms.categories.forEach(function(cat) {
          var sel = deviceContext && deviceContext.category === cat ? ' selected' : '';
          dpHtml += '<option value="' + esc(cat) + '"' + sel + '>' + esc(cat) + '</option>';
        });
        dpHtml += '</select></div>';

        // Has Wireless Module
        dpHtml += '<div class="dp-field"><div class="dp-checkbox">';
        dpHtml += '<input type="checkbox" id="dp-wireless"' + (deviceContext && deviceContext.hasWirelessModule ? ' checked' : '') + '>';
        dpHtml += '<label for="dp-wireless">Has Wireless Module</label>';
        dpHtml += '</div></div>';

        // Unrecognized Terms (read-only)
        if (unrecognizedTerms.length > 0) {
          dpHtml += '<div class="dp-field" style="grid-column: 1 / -1"><label>Unrecognized Terms</label>';
          dpHtml += '<div class="unmapped-tags">';
          unrecognizedTerms.forEach(function(term) {
            dpHtml += '<code>' + esc(term) + '</code>';
          });
          dpHtml += '</div></div>';
        }

        dpHtml += '</div>';
        dpHtml += '<div style="display:flex;justify-content:flex-end;align-items:center;gap:1rem;margin-top:1rem"><span id="reapply-result"></span><button class="btn-reapply" id="reapply-btn" onclick="reapplyRules()">Reapply Rules</button></div>';
        dpHtml += '</div>';

        // --- Advisories Panel ---
        var advHtml = '';
        if (advisories.length > 0) {
          advHtml = '<div class="card"><h2>Advisories</h2>';
          advisories.forEach(function(adv) {
            var cls = adv.severity === 'blocker' ? 'blocker' : 'conditional';
            var icon = adv.severity === 'blocker' ? '&#9888;' : '&#9432;';
            advHtml += '<div class="advisory ' + cls + '"><span class="advisory-icon">' + icon + '</span><span><strong>' + esc(adv.ruleName || adv.ruleId) + '</strong>: ' + esc(adv.message) + '</span></div>';
          });
          advHtml += '</div>';
        }

        // --- Quote Lines Table ---
        var tableHtml = '<div class="card"><h2>Quote Lines</h2><p class="reason">' + esc(sp.reason || '') + '</p><div class="table-wrap"><table>';
        tableHtml += '<thead><tr><th class="chk-col"><input type="checkbox" id="select-all" checked onchange="toggleAll()"></th><th></th><th>Model</th><th>Item</th><th>Price (USD)</th><th>Discount</th><th>Total</th><th>Lead (wk)</th><th>Notes</th></tr></thead><tbody>';

        quoteLines.forEach(function(ql, i) {
          var sel = ql.selectedEntry;
          var entries = ql.allEntries || [];
          var price = sel ? sel.price : 0;
          var lead = sel ? sel.leadtimeWeeks : '';
          var conf = ql.matchConfidence || 'high';
          var reason = ql.matchReason || '';

          // Restore from savedState if available
          var savedLine = savedState && savedState.lines ? savedState.lines[i] : null;
          var restoredPrice = savedLine ? savedLine.price : price;
          var restoredLead = savedLine ? (savedLine.leadtimeWeeks || '') : lead;
          var restoredModel = savedLine ? (savedLine.model || ql.model) : ql.model;
          var restoredDisc = savedLine ? savedLine.discount : 0;
          var restoredDiscType = savedLine ? (savedLine.discountType || 'flat') : 'flat';
          var restoredChecked = savedLine ? (savedLine.selected !== false) : true;
          var restoredItemId = savedLine ? savedLine.selectedItemId : (sel ? sel.itemId : null);

          // Build default notes from sample info + requirements
          var defaultNote = '';
          if (savedLine) {
            defaultNote = savedLine.comment || '';
          } else if (sel) {
            var noteParts = [];
            if (sel.sampleNeeded === 'Yes') noteParts.push('Sample needed');
            if (sel.requirements) noteParts.push(sel.requirements);
            defaultNote = noteParts.join('. ');
          }

          tableHtml += '<tr id="row-' + i + '"' + (restoredChecked ? '' : ' class="unchecked"') + '>';
          tableHtml += '<td class="chk-col"><input type="checkbox" id="chk-' + i + '"' + (restoredChecked ? ' checked' : '') + ' onchange="onCheckChange(' + i + ')"></td>';

          if (conf === 'high') {
            tableHtml += '<td></td>';
          } else {
            tableHtml += '<td><span class="conf-dot conf-' + conf + '" title="' + esc(reason) + '"></span></td>';
          }

          tableHtml += '<td><input type="text" class="model-input" id="model-' + i + '" value="' + esc(restoredModel) + '"></td>';

          if (entries.length > 0) {
            tableHtml += '<td><select class="item-select" id="sel-' + i + '" onchange="onItemChange(' + i + ')">';
            entries.forEach(function(e) {
              var selected = (restoredItemId && String(e.itemId) === String(restoredItemId)) ? ' selected' : '';
              tableHtml += '<option value="' + esc(e.itemId) + '"' + selected + '>' + esc(e.displayName) + '</option>';
            });
            tableHtml += '</select></td>';
          } else {
            tableHtml += '<td class="no-match">No item match</td>';
          }

          tableHtml += '<td><input type="number" id="price-' + i + '" value="' + restoredPrice + '" min="0" step="50" onchange="recalc()"></td>';
          tableHtml += '<td><div style="display:flex;gap:4px;align-items:center"><select id="disc-type-' + i + '" onchange="recalc()" style="width:50px;padding:0.3rem;border:1px solid #d1d5db;border-radius:5px;font-size:0.83rem"><option value="flat"' + (restoredDiscType === 'flat' ? ' selected' : '') + '>$</option><option value="pct"' + (restoredDiscType === 'pct' ? ' selected' : '') + '>%</option></select><input type="number" id="disc-' + i + '" value="' + restoredDisc + '" min="0" step="1" style="width:70px" onchange="recalc()"></div></td>';
          tableHtml += '<td class="line-total" id="total-' + i + '">$0.00</td>';
          tableHtml += '<td><input type="number" id="lead-' + i + '" value="' + esc(restoredLead) + '" min="0" step="1" style="width:70px"></td>';
          tableHtml += '<td><textarea class="note-area" id="note-' + i + '" rows="2" placeholder="Notes...">' + esc(defaultNote) + '</textarea></td>';
          tableHtml += '</tr>';
        });

        tableHtml += '</tbody></table></div>';

        tableHtml += '<div class="totals-row">';
        tableHtml += '<span class="selected-count" id="selected-count"></span>';
        tableHtml += '<span class="grand-total">Total: $<span id="grand-total">0.00</span></span>';
        tableHtml += '</div></div>';

        // --- Questions Checklist ---
        var questHtml = '<div class="card"><h2>Customer Questions</h2>';
        questHtml += '<div id="questions-list">';
        questions.forEach(function(q, i) {
          var qChecked = savedState && savedState.questionsHandled && savedState.questionsHandled.indexOf(q) !== -1 ? ' checked' : '';
          questHtml += '<div class="question-item"><input type="checkbox" id="q-' + i + '"' + qChecked + '><label for="q-' + i + '">' + esc(q) + '</label></div>';
        });
        questHtml += '</div>';
        questHtml += '<div class="add-question-row"><input type="text" id="new-question-input" placeholder="Add a question..." onkeydown="if(event.key===\\'Enter\\')addQuestion()"><button onclick="addQuestion()">Add</button></div>';
        questHtml += '</div>';
        nextQuestionIdx = questions.length;

        // --- Save Button ---
        var btnHtml = '<div class="card"><div class="btn-row">';
        btnHtml += '<button class="btn-save" id="save-btn" onclick="submitQuote()">Save to Zoho</button>';
        btnHtml += '</div><div id="result"></div></div>';

        app.innerHTML = infoHtml + dpHtml + tableHtml + advHtml + questHtml + btnHtml;
        onCustomerChange();
        recalc();

      } catch (err) {
        app.innerHTML = '<div class="container"><div class="card"><div class="error">Failed to load: ' + err.message + '</div></div></div>';
      }
    }

    var nextQuestionIdx = 0;

    function addQuestion() {
      var input = document.getElementById('new-question-input');
      var text = (input.value || '').trim();
      if (!text) return;
      var list = document.getElementById('questions-list');
      var idx = nextQuestionIdx++;
      var div = document.createElement('div');
      div.className = 'question-item';
      div.innerHTML = '<input type="checkbox" id="q-' + idx + '" checked>' +
        '<label for="q-' + idx + '">' + esc(text) + '</label>' +
        '<span class="remove-q" onclick="this.parentElement.remove()">&times;</span>';
      list.appendChild(div);
      input.value = '';
    }

    function esc(s) {
      if (!s) return '';
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function getSelectedCustomer() {
      var sel = document.getElementById('customer-select');
      if (!sel || !sel.value) return null;
      var cust = customers.find(function(c) { return c.contactId === sel.value; });
      return cust ? { name: cust.name, contactId: cust.contactId } : null;
    }

    function onCustomerChange() {
      var sel = document.getElementById('customer-select');
      var addrDiv = document.getElementById('customer-address');
      if (!sel || !addrDiv) return;
      var cust = customers.find(function(c) { return c.contactId === sel.value; });
      addrDiv.textContent = cust ? cust.address : '';
    }

    function toggleAll() {
      var allChecked = document.getElementById('select-all').checked;
      quoteLines.forEach(function(ql, i) {
        document.getElementById('chk-' + i).checked = allChecked;
        document.getElementById('row-' + i).className = allChecked ? '' : 'unchecked';
      });
      recalc();
    }

    function onCheckChange(idx) {
      var checked = document.getElementById('chk-' + idx).checked;
      document.getElementById('row-' + idx).className = checked ? '' : 'unchecked';
      var allChecked = true;
      quoteLines.forEach(function(ql, i) {
        if (!document.getElementById('chk-' + i).checked) allChecked = false;
      });
      document.getElementById('select-all').checked = allChecked;
      recalc();
    }

    function onItemChange(idx) {
      var sel = document.getElementById('sel-' + idx);
      var itemId = sel.value;
      var entries = allEntries[idx] || [];
      var entry = entries.find(function(e) { return String(e.itemId) === String(itemId); });
      if (entry) {
        document.getElementById('price-' + idx).value = entry.price;
        document.getElementById('lead-' + idx).value = entry.leadtimeWeeks || '';
        // Update notes with sample/requirements from new selection
        var noteParts = [];
        if (entry.sampleNeeded === 'Yes') noteParts.push('Sample needed');
        if (entry.requirements) noteParts.push(entry.requirements);
        document.getElementById('note-' + idx).value = noteParts.join('. ');
      }
      recalc();
    }

    function recalc() {
      var subtotal = 0;
      var selectedCount = 0;
      quoteLines.forEach(function(ql, i) {
        var checked = document.getElementById('chk-' + i).checked;
        var price = parseFloat(document.getElementById('price-' + i).value) || 0;
        var disc = parseFloat(document.getElementById('disc-' + i).value) || 0;
        var discType = document.getElementById('disc-type-' + i).value;
        var qty = ql.quantity || 1;
        var lineTotal;
        if (discType === 'pct') {
          lineTotal = (price * qty) * (1 - disc / 100);
        } else {
          lineTotal = (price * qty) - disc;
        }
        document.getElementById('total-' + i).textContent = '$' + lineTotal.toFixed(2);
        if (checked) {
          subtotal += lineTotal;
          selectedCount++;
        }
      });

      document.getElementById('grand-total').textContent = subtotal.toFixed(2);
      document.getElementById('selected-count').textContent = selectedCount + ' of ' + quoteLines.length + ' selected';
    }

    function buildQuoteData() {
      var lines = quoteLines.map(function(ql, i) {
        var selEl = document.getElementById('sel-' + i);
        var itemId = selEl ? selEl.value : null;
        var entries = allEntries[i] || [];
        var entry = entries.find(function(e) { return String(e.itemId) === String(itemId); });

        var model = document.getElementById('model-' + i).value || ql.model;
        var price = parseFloat(document.getElementById('price-' + i).value) || 0;
        var leadtimeWeeks = document.getElementById('lead-' + i).value || '';
        var disc = parseFloat(document.getElementById('disc-' + i).value) || 0;
        var discType = document.getElementById('disc-type-' + i).value;
        var qty = ql.quantity || 1;
        var checked = document.getElementById('chk-' + i).checked;
        var comment = document.getElementById('note-' + i).value || '';
        var lineTotal = discType === 'pct' ? (price * qty) * (1 - disc / 100) : (price * qty) - disc;

        return {
          model: model,
          country: ql.country,
          countryCode: ql.countryCode,
          serviceType: ql.serviceType,
          quantity: qty,
          selected: checked,
          selectedItemId: itemId,
          selectedDisplayName: entry ? entry.displayName : '',
          price: price,
          leadtimeWeeks: leadtimeWeeks,
          sampleNeeded: entry ? entry.sampleNeeded : '',
          validityYears: entry ? entry.validityYears : '',
          requirements: entry ? entry.requirements : '',
          discount: disc,
          discountType: discType,
          lineTotal: lineTotal,
          comment: comment,
        };
      });

      var questionsHandled = [];
      var allQuestions = [];
      var qItems = document.getElementById('questions-list').querySelectorAll('.question-item');
      qItems.forEach(function(item) {
        var cb = item.querySelector('input[type="checkbox"]');
        var label = item.querySelector('label');
        if (label) {
          allQuestions.push(label.textContent);
          if (cb && cb.checked) questionsHandled.push(label.textContent);
        }
      });

      return {
        lines: lines,
        grandTotal: parseFloat(document.getElementById('grand-total').textContent) || 0,
        questionsHandled: questionsHandled,
        allQuestions: allQuestions,
        reviewedAt: new Date().toISOString(),
      };
    }

    async function submitQuote() {
      var saveBtn = document.getElementById('save-btn');
      var resultDiv = document.getElementById('result');
      saveBtn.disabled = true;
      resultDiv.innerHTML = '';

      var selectedCustomer = getSelectedCustomer();

      if (!selectedCustomer) {
        resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Please select a customer before saving.</div>';
        saveBtn.disabled = false;
        return;
      }

      var confirmedQuote = buildQuoteData();

      try {
        var res = await fetch(API_BASE + '/tickets/resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            runId: RUN_ID,
            stepId: 'create-quote',
            resumeData: {
              action: 'save',
              deviceContext: getDeviceContext(),
              confirmedQuote: confirmedQuote,
              selectedCustomer: selectedCustomer,
              existingEstimate: currentEstimateResult || null,
            },
          }),
        });

        var data = await res.json();
        console.log('Resume response:', res.status, JSON.stringify(data).substring(0, 500));

        if (!res.ok || data.status === 'error') {
          resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Save failed: ' + (data.message || res.statusText) + '</div>';
          saveBtn.disabled = false;
          return;
        }

        var verb = currentEstimateResult ? 'updated' : 'created';
        resultDiv.innerHTML = '<div class="success" style="margin-top:1rem"><strong>Estimate ' + verb + '!</strong> Refreshing...</div>';
        setTimeout(function() { location.reload(); }, 1500);

      } catch (err) {
        resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Failed: ' + err.message + '</div>';
        saveBtn.disabled = false;
      }
    }

    function removeTech(el) {
      var tag = el.parentElement;
      var tech = tag.getAttribute('data-tech');
      tag.remove();
      currentTechnologies = currentTechnologies.filter(function(t) { return t !== tech; });
      // Re-add to dropdown
      var addSel = document.getElementById('tech-add-select');
      if (addSel) {
        var opt = document.createElement('option');
        opt.value = tech;
        opt.textContent = tech;
        addSel.appendChild(opt);
      }
    }

    function addTech() {
      var addSel = document.getElementById('tech-add-select');
      if (!addSel || !addSel.value) return;
      var tech = addSel.value;
      if (currentTechnologies.indexOf(tech) !== -1) return;
      currentTechnologies.push(tech);
      // Add tag to container
      var container = document.getElementById('tech-tags-container');
      var span = document.createElement('span');
      span.className = 'tech-tag';
      span.setAttribute('data-tech', tech);
      span.innerHTML = esc(tech) + ' <span class="remove-tag" onclick="removeTech(this)">&times;</span>';
      container.appendChild(span);
      // Remove from dropdown
      addSel.remove(addSel.selectedIndex);
      addSel.value = '';
    }

    function removeCountry(el) {
      var tag = el.parentElement;
      var code = tag.getAttribute('data-country');
      tag.remove();
      currentCountries = currentCountries.filter(function(c) { return c !== code; });
      var addSel = document.getElementById('country-add-select');
      if (addSel) {
        var opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code;
        addSel.appendChild(opt);
      }
    }

    function addCountry() {
      var addSel = document.getElementById('country-add-select');
      if (!addSel || !addSel.value) return;
      var code = addSel.value;
      if (currentCountries.indexOf(code) !== -1) return;
      currentCountries.push(code);
      var container = document.getElementById('country-tags-container');
      var span = document.createElement('span');
      span.className = 'tech-tag';
      span.setAttribute('data-country', code);
      span.style.background = '#dbeafe';
      span.style.color = '#1e40af';
      span.innerHTML = esc(code) + ' <span class="remove-tag" onclick="removeCountry(this)" style="color:#3b82f6">&times;</span>';
      container.appendChild(span);
      addSel.remove(addSel.selectedIndex);
      addSel.value = '';
    }

    function getDeviceContext() {
      return {
        technologies: currentTechnologies.slice(),
        productType: (document.getElementById('dp-product-type') || {}).value || '',
        hasWirelessModule: !!(document.getElementById('dp-wireless') || {}).checked,
        category: (document.getElementById('dp-category') || {}).value || '',
        countries: currentCountries.slice(),
      };
    }

    async function reapplyRules() {
      var reapplyBtn = document.getElementById('reapply-btn');
      var resultDiv = document.getElementById('reapply-result');
      reapplyBtn.disabled = true;
      resultDiv.innerHTML = '';

      try {
        var confirmedQuote = buildQuoteData();
        var selectedCustomer = getSelectedCustomer();
        var res = await fetch(API_BASE + '/tickets/resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            runId: RUN_ID,
            stepId: 'create-quote',
            resumeData: {
              action: 'reapply',
              deviceContext: getDeviceContext(),
              confirmedQuote: confirmedQuote,
              selectedCustomer: selectedCustomer,
              existingEstimate: currentEstimateResult || null,
            },
          }),
        });

        var data = await res.json();
        if (!res.ok || data.status === 'error') {
          resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Reapply failed: ' + (data.message || res.statusText) + '</div>';
          reapplyBtn.disabled = false;
          return;
        }

        resultDiv.innerHTML = '<div class="success" style="margin-top:1rem">Rules reapplied! Refreshing...</div>';
        setTimeout(function() { location.reload(); }, 1000);

      } catch (err) {
        resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Failed: ' + err.message + '</div>';
        reapplyBtn.disabled = false;
      }
    }

    init();
  </script>
</body>
</html>`;

    return c.html(html);
  },
});
