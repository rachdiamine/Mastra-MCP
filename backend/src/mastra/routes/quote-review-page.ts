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

    /* Quote info card */
    .info-row { display: flex; align-items: flex-start; gap: 2rem; margin-bottom: 0.7rem; font-size: 0.9rem; }
    .info-label { font-weight: 600; color: #6b7280; min-width: 90px; flex-shrink: 0; }
    .info-value { flex: 1; }
    .info-value a { color: #4f46e5; text-decoration: none; }
    .info-value a:hover { text-decoration: underline; }
    .customer-ac-wrap { position: relative; max-width: 400px; }
    .customer-ac-input { width: 100%; padding: 0.45rem 0.6rem; border: 1px solid #d1d5db; border-radius: 6px; font-size: 0.9rem; background: #fff; }
    .customer-ac-input:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    .customer-ac-input:disabled { background: #f3f4f6; color: #6b7280; }
    .customer-ac-dropdown { display: none; position: absolute; top: 100%; left: 0; right: 0; max-height: 250px; overflow-y: auto; background: #fff; border: 1px solid #d1d5db; border-top: none; border-radius: 0 0 6px 6px; box-shadow: 0 4px 12px rgba(0,0,0,0.12); z-index: 100; }
    .customer-ac-dropdown.open { display: block; }
    .customer-ac-option { padding: 0.5rem 0.6rem; font-size: 0.9rem; cursor: pointer; border-bottom: 1px solid #f3f4f6; }
    .customer-ac-option:hover, .customer-ac-option.active { background: #eef2ff; }
    .customer-ac-option .cust-pricelist { color: #6b7280; font-size: 0.8rem; }
    .customer-address { color: #6b7280; font-size: 0.85rem; margin-top: 0.3rem; }
    .customer-meta { color: #6b7280; font-size: 0.85rem; margin-top: 0.3rem; }
    .customer-meta span { margin-right: 1rem; }
    .quote-link { color: #4f46e5; font-weight: 600; text-decoration: none; }
    .quote-link:hover { text-decoration: underline; }
    .no-quote { color: #9ca3af; font-style: italic; }

    /* Advisories */
    .advisory { display: flex; align-items: flex-start; gap: 0.6rem; padding: 0.6rem 0.8rem; border-radius: 8px; margin-bottom: 0.5rem; font-size: 0.9rem; }
    .advisory.blocker { background: #fef2f2; border-left: 4px solid #dc2626; color: #991b1b; }
    .advisory.conditional { background: #fffbeb; border-left: 4px solid #f59e0b; color: #92400e; }
    .advisory-icon { font-size: 1.1rem; flex-shrink: 0; margin-top: 0.1rem; }

    /* Table */
    .table-wrap { margin-bottom: 1rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    th { background: #f9fafb; text-align: left; padding: 0.6rem 0.5rem; border-bottom: 2px solid #e5e7eb; font-weight: 600; white-space: nowrap; }
    td { padding: 0.5rem; border-bottom: 1px solid #f3f4f6; vertical-align: middle; }
    tr:hover td { background: #fafbff; }
    input[type="text"].model-input { width: 150px; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; font-weight: 500; }
    input[type="text"].model-input:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }

    .conf-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 4px; vertical-align: middle; cursor: help; }
    .conf-high { display: none; }
    .conf-medium { background: #f59e0b; }
    .conf-low { background: #dc2626; }
    .advisory-inline { font-size: 0.9rem; cursor: help; margin-left: 2px; }
    .advisory-inline.blocker { color: #dc2626; }
    .advisory-inline.conditional { color: #f59e0b; }

    select { width: 100%; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; background: #fff; }
    select:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    select.item-select { max-width: 180px; }

    /* Item autocomplete */
    .item-ac-wrap { position: relative; min-width: 220px; }
    .item-ac-input { width: 100%; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; background: #fff; }
    .item-ac-input:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    .item-ac-dropdown { display: none; position: absolute; top: 100%; left: 0; right: 0; max-height: 220px; overflow-y: auto; background: #fff; border: 1px solid #d1d5db; border-top: none; border-radius: 0 0 5px 5px; box-shadow: 0 4px 12px rgba(0,0,0,0.12); z-index: 100; }
    .item-ac-dropdown.open { display: block; }
    .item-ac-option { padding: 0.4rem 0.5rem; font-size: 0.83rem; cursor: pointer; border-bottom: 1px solid #f3f4f6; }
    .item-ac-option:hover, .item-ac-option.active { background: #eef2ff; }
    .item-ac-option .ac-country { color: #6b7280; font-size: 0.78rem; }
    .item-ac-option .ac-name { color: #9ca3af; font-size: 0.78rem; }
    input[type="number"] { width: 80px; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.85rem; text-align: right; }
    input[type="number"]:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    textarea.note-area { width: 100%; min-width: 200px; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; font-family: inherit; resize: vertical; min-height: 2.8em; }
    textarea.note-area:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    .line-total { font-weight: 600; white-space: nowrap; }
    .no-match { color: #dc2626; font-style: italic; font-size: 0.83rem; }

    .btn-remove { background: none; border: none; color: #9ca3af; font-size: 1.2rem; cursor: pointer; padding: 0 0.3rem; line-height: 1; }
    .btn-remove:hover { color: #ef4444; }

    .totals-row { display: flex; justify-content: flex-end; align-items: center; gap: 1.5rem; padding: 0.8rem 0; }
    .totals-row label { font-weight: 600; font-size: 0.9rem; }
    .grand-total { font-size: 1.3rem; font-weight: 700; color: #4f46e5; }
    .line-count { font-size: 0.85rem; color: #6b7280; }

    /* Questions */
    .question-item { display: flex; align-items: flex-start; gap: 0.5rem; padding: 0.4rem 0; font-size: 0.9rem; }
    .question-item input[type="checkbox"] { margin-top: 0.2rem; flex-shrink: 0; }
    .question-item .remove-q { cursor: pointer; color: #9ca3af; font-size: 0.8rem; margin-left: auto; }
    .question-item .remove-q:hover { color: #ef4444; }
    .add-question-row { display: flex; gap: 0.5rem; margin-top: 0.5rem; }
    .add-question-row input { flex: 1; padding: 0.3rem 0.5rem; border: 1px solid #d1d5db; border-radius: 4px; font-size: 0.85rem; }
    .add-question-row button { padding: 0.3rem 0.8rem; background: #6b7280; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 0.85rem; }

    /* Buttons */
    .btn-row { display: flex; justify-content: flex-end; gap: 0.75rem; padding-top: 0.5rem; }
    button { padding: 0.75rem 2rem; border: none; border-radius: 8px; font-size: 1rem; font-weight: 600; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-save { background: #059669; color: #fff; }
    .btn-save:hover:not(:disabled) { background: #047857; }
    .btn-generate { background: #4f46e5; color: #fff; }
    .btn-generate:hover:not(:disabled) { background: #4338ca; }
    .btn-add-line { background: #f3f4f6; color: #374151; border: 1px dashed #d1d5db; font-size: 0.85rem; padding: 0.5rem 1.2rem; }
    .btn-add-line:hover { background: #e5e7eb; }

    .loading { text-align: center; padding: 3rem; color: #888; }
    .error { color: #dc2626; padding: 1rem; background: #fef2f2; border-radius: 8px; margin-bottom: 1rem; }
    .success { color: #16a34a; padding: 1rem; background: #f0fdf4; border-radius: 8px; }

    .unmapped-tags { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .unmapped-tags code { background: #fef3c7; padding: 0.25rem 0.6rem; border-radius: 6px; font-size: 0.85rem; border: 1px solid #fbbf24; }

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

    // State — Zoho schema
    let lineItems = [];
    let customers = [];
    let deviceContext = null;
    let lexiconTerms = { technologies: [], categories: [] };
    let currentTechnologies = [];
    let allItems = []; // full item catalog for new lines
    let allTemplates = []; // [{templateId, templateName, module, locationTag}]
    let currentPricelistRates = null; // { currencyCode, rates: { item_name: rate } }
    let currentPricelistName = '';
    let currentLocationTemplateTag = ''; // template's location_tag — reporting target

    // Estimate info (persisted across saves)
    let estimateId = null;
    let estimateNumber = null;
    let estimateUrl = null;
    let estimateStatus = null;

    // Customer selection
    let customerId = null;
    let customerName = null;
    let locationId = null;
    let templateId = null;

    async function init() {
      const app = document.getElementById('app');
      try {
        var [statusRes, custRes, lexRes, itemsRes, tmplRes] = await Promise.all([
          fetch(API_BASE + '/tickets/' + RUN_ID + '/status'),
          fetch(API_BASE + '/customers'),
          fetch(API_BASE + '/admin/lexicon-terms'),
          fetch(API_BASE + '/items'),
          fetch(API_BASE + '/templates?module=estimates'),
        ]);
        var data = await statusRes.json();
        customers = (await custRes.json()).filter(function(c) { return c.status !== 'inactive'; });
        lexiconTerms = await lexRes.json();
        allItems = await itemsRes.json();
        allTemplates = await tmplRes.json();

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

        // Zoho-schema fields
        estimateId = sp.estimate_id || sp.estimateId || null;
        estimateNumber = sp.estimate_number || sp.estimateNumber || null;
        estimateUrl = sp.estimate_url || sp.estimateUrl || null;
        estimateStatus = sp.estimate_status || sp.estimateStatus || null;

        // Line items (new schema: line_items; fallback: lines for old data)
        lineItems = (sp.line_items || sp.lines || []).map(function(li) {
          var itemId = li.item_id || li.selectedItemId || null;
          // Resolve item_name from allEntries if missing (old data compat)
          var itemName = li.item_name || '';
          if (!itemName && itemId && li.allEntries) {
            var matched = li.allEntries.find(function(e) { return String(e.itemId) === String(itemId); });
            if (matched) itemName = matched.itemName || '';
          }
          return {
            item_id: itemId,
            item_name: itemName,
            rate: li.rate != null ? li.rate : (li.price || 0),
            quantity: li.quantity || 1,
            discount: li.discount != null ? String(li.discount) : '0',
            model: li.model || '',
            country: li.country || '',
            countryCode: li.countryCode || '',
            serviceType: li.serviceType || '',
            allEntries: li.allEntries || [],
            matchConfidence: li.matchConfidence || 'high',
            matchReason: li.matchReason || '',
            advisories: li.advisories || [],
            selectedDisplayName: li.selectedDisplayName || '',
            leadtimeWeeks: li.leadtimeWeeks || '',
            lineTotal: 0,
            comment: li.comment || '',
          };
        });

        // Customer selection (new schema: flat; fallback: nested)
        customerId = sp.customer_id || (sp.selectedCustomer && sp.selectedCustomer.contactId) || null;
        customerName = sp.customer_name || (sp.selectedCustomer && sp.selectedCustomer.name) || null;
        locationId = sp.location_id || sp.branch_id || null;
        templateId = sp.template_id || null;

        const questionsHandled = sp.questionsHandled || [];
        const questions = sp.questions || [];
        const advisories = sp.advisories || [];
        const unrecognizedTerms = sp.unrecognizedTerms || [];
        deviceContext = sp.deviceContext || null;
        currentTechnologies = deviceContext ? (deviceContext.technologies || []).slice() : [];

        app.innerHTML = '';
        app.className = 'container';

        // === QUOTE INFO CARD ===
        var deskUrl = ci.ticketId ? DESK_BASE + encodeURIComponent(ci.ticketId) : (ci.ticketUrl || '#');

        var infoHtml = '<div class="card"><h2>Quote Information</h2>';
        infoHtml += '<div class="info-row"><span class="info-label">Ticket</span><span class="info-value">';
        infoHtml += '<a href="' + esc(deskUrl) + '" target="_blank">' + esc(ci.subject || ci.ticketNumber || '') + '</a>';
        var meta = [];
        if (ci.ticketNumber) meta.push('#' + esc(ci.ticketNumber));
        if (ci.createdTime) meta.push(new Date(ci.createdTime).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }));
        if (meta.length) infoHtml += '<div style="color:#6b7280;font-size:0.85rem;margin-top:0.2rem">' + meta.join(' &middot; ') + '</div>';
        infoHtml += '</span></div>';

        // Customer autocomplete
        var custLocked = !!estimateId;
        var preselectedCust = customerId ? customers.find(function(c) { return c.contactId === customerId; }) : null;
        var custDisplayVal = preselectedCust ? preselectedCust.name : '';
        infoHtml += '<div class="info-row"><span class="info-label">Customer</span><span class="info-value">';
        infoHtml += '<div class="customer-ac-wrap">';
        infoHtml += '<input type="text" class="customer-ac-input" id="customer-ac" value="' + esc(custDisplayVal) + '" placeholder="Search customers..."' + (custLocked ? ' disabled' : '') + ' autocomplete="off" onfocus="openCustAc()" oninput="filterCustAc()" onkeydown="custAcKeydown(event)">';
        infoHtml += '<input type="hidden" id="customer-select" value="' + esc(customerId || '') + '">';
        infoHtml += '<div class="customer-ac-dropdown" id="customer-ac-drop"></div>';
        infoHtml += '</div>';
        infoHtml += '<div class="customer-address" id="customer-address"></div>';
        infoHtml += '<div class="customer-meta" id="customer-meta"></div>';
        infoHtml += '</span></div>';

        // Pricelist + Reporting Tag — rendered dynamically by applyCustomerSelection
        infoHtml += '<div id="pricelist-row" class="info-row" style="display:none"><span class="info-label">Pricelist</span><span class="info-value" id="pricelist-slot"></span></div>';
        infoHtml += '<div id="reporting-tag-row" class="info-row" style="display:none"><span class="info-label">Reporting Tag</span><span class="info-value" id="reporting-tag-slot"></span></div>';

        // Estimate link
        infoHtml += '<div class="info-row"><span class="info-label">Estimate</span><span class="info-value" id="estimate-info">';
        if (estimateNumber) {
          infoHtml += '<a class="quote-link" href="' + esc(estimateUrl) + '" target="_blank">' + esc(estimateNumber) + '</a>';
          if (estimateStatus) infoHtml += ' <span style="color:#6b7280;font-size:0.85rem">(' + esc(estimateStatus) + ')</span>';
        } else {
          infoHtml += '<span class="no-quote">Not yet created</span>';
        }
        infoHtml += '</span></div>';
        infoHtml += '</div>';

        // === DEVICE PROFILE CARD (with questions) ===
        var dpHtml = '<div class="card"><h2>Device Profile</h2><div class="dp-grid">';

        // Technologies
        dpHtml += '<div class="dp-field" style="grid-column: 1 / -1"><label>Technologies</label>';
        dpHtml += '<div id="tech-tags-container" class="tech-tags">';
        currentTechnologies.forEach(function(t) {
          dpHtml += '<span class="tech-tag" data-tech="' + esc(t) + '">' + esc(t) + ' <span class="remove-tag" onclick="removeTech(this)">&times;</span></span>';
        });
        dpHtml += '</div>';
        dpHtml += '<div class="tech-add-wrap" style="margin-top:0.4rem"><select id="tech-add-select">';
        dpHtml += '<option value="">Add technology...</option>';
        lexiconTerms.technologies.forEach(function(t) {
          if (currentTechnologies.indexOf(t) === -1) dpHtml += '<option value="' + esc(t) + '">' + esc(t) + '</option>';
        });
        dpHtml += '</select><button onclick="addTech()">Add</button></div></div>';

        // Product Type
        dpHtml += '<div class="dp-field"><label>Product Type</label>';
        dpHtml += '<input type="text" id="dp-product-type" value="' + esc(deviceContext ? deviceContext.productType : '') + '"></div>';

        // Category
        dpHtml += '<div class="dp-field"><label>Category</label>';
        dpHtml += '<select id="dp-category"><option value="">-- Select --</option>';
        lexiconTerms.categories.forEach(function(cat) {
          var sel = deviceContext && deviceContext.category === cat ? ' selected' : '';
          dpHtml += '<option value="' + esc(cat) + '"' + sel + '>' + esc(cat) + '</option>';
        });
        dpHtml += '</select></div>';

        // Wireless
        dpHtml += '<div class="dp-field"><div class="dp-checkbox">';
        dpHtml += '<input type="checkbox" id="dp-wireless"' + (deviceContext && deviceContext.hasWirelessModule ? ' checked' : '') + '>';
        dpHtml += '<label for="dp-wireless">Has Wireless Module</label>';
        dpHtml += '</div></div>';

        // Unrecognized Terms
        if (unrecognizedTerms.length > 0) {
          dpHtml += '<div class="dp-field" style="grid-column: 1 / -1"><label>Unrecognized Terms</label>';
          dpHtml += '<div class="unmapped-tags">';
          unrecognizedTerms.forEach(function(term) { dpHtml += '<code>' + esc(term) + '</code>'; });
          dpHtml += '</div></div>';
        }

        // Questions checklist (moved here from separate card)
        if (questions.length > 0) {
          dpHtml += '<div class="dp-field" style="grid-column: 1 / -1"><label>Questions</label>';
          dpHtml += '<div id="questions-list">';
          questions.forEach(function(q, i) {
            var qChecked = questionsHandled.indexOf(q) !== -1 ? ' checked' : '';
            dpHtml += '<div class="question-item"><input type="checkbox" id="q-' + i + '"' + qChecked + '><label for="q-' + i + '">' + esc(q) + '</label><span class="remove-q" onclick="this.parentElement.remove()">&times;</span></div>';
          });
          dpHtml += '</div>';
          dpHtml += '<div class="add-question-row"><input type="text" id="new-question-input" placeholder="Add a question..." onkeydown="if(event.key===\\'Enter\\')addQuestion()"><button onclick="addQuestion()">Add</button></div>';
          dpHtml += '</div>';
        } else {
          dpHtml += '<div class="dp-field" style="grid-column: 1 / -1"><label>Questions</label>';
          dpHtml += '<div id="questions-list"></div>';
          dpHtml += '<div class="add-question-row"><input type="text" id="new-question-input" placeholder="Add a question..." onkeydown="if(event.key===\\'Enter\\')addQuestion()"><button onclick="addQuestion()">Add</button></div>';
          dpHtml += '</div>';
        }
        nextQuestionIdx = questions.length;

        dpHtml += '</div>';
        dpHtml += '<div style="display:flex;justify-content:flex-end;align-items:center;gap:1rem;margin-top:1rem"><span id="check-result"></span></div>';
        dpHtml += '</div>';

        // === ADVISORIES ===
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

        // === QUOTE LINES TABLE ===
        var tableHtml = '<div class="card"><h2>Quote Lines</h2><div class="table-wrap"><table>';
        tableHtml += '<thead><tr><th style="width:30px"></th><th></th><th>Model</th><th>Item</th><th>Rate</th><th>Qty</th><th>Discount</th><th>Total</th><th>Lead (wk)</th><th>Notes</th></tr></thead>';
        tableHtml += '<tbody id="lines-tbody">';

        lineItems.forEach(function(li, i) {
          tableHtml += buildLineRow(li, i);
        });

        tableHtml += '</tbody></table></div>';
        tableHtml += '<div style="margin-bottom:0.8rem"><button class="btn-add-line" onclick="addLine()">+ Add Line</button></div>';
        tableHtml += '<div class="totals-row">';
        tableHtml += '<span class="line-count" id="line-count"></span>';
        tableHtml += '<span class="grand-total">Total: <span id="grand-total">0.00</span></span>';
        tableHtml += '</div>';

        // Check + Sync buttons
        tableHtml += '<div class="btn-row">';
        tableHtml += '<button class="btn-save" id="check-btn" onclick="submitAction(\\'check\\')">Check</button>';
        tableHtml += '<button class="btn-generate" id="sync-btn" onclick="submitAction(\\'sync\\')" disabled>Sync</button>';
        tableHtml += '</div>';
        tableHtml += '<div id="result"></div>';
        tableHtml += '</div>';

        app.innerHTML = infoHtml + dpHtml + advHtml + tableHtml;

        // Initialize customer address + pricelist if pre-selected
        // skipApplyRates=true: don't overwrite rates from suspend payload
        if (customerId) {
          var initCust = customers.find(function(c) { return c.contactId === customerId; });
          if (initCust) applyCustomerSelection(initCust, true);
        }
        recalc();

      } catch (err) {
        app.innerHTML = '<div class="container"><div class="card"><div class="error">Failed to load: ' + err.message + '</div></div></div>';
      }
    }

    function buildLineRow(li, idx) {
      var conf = li.matchConfidence || 'high';
      var reason = li.matchReason || '';
      var entries = li.allEntries || [];
      var disc = parseDiscount(li.discount);

      var html = '<tr id="row-' + idx + '">';
      html += '<td><button class="btn-remove" onclick="removeLine(' + idx + ')" title="Remove line">&times;</button></td>';

      var lineAdvs = li.advisories || [];
      if (conf === 'high' && lineAdvs.length === 0) {
        html += '<td></td>';
      } else {
        html += '<td>';
        if (conf !== 'high') html += '<span class="conf-dot conf-' + conf + '" title="' + esc(reason) + '"></span>';
        lineAdvs.forEach(function(adv) {
          var cls = adv.severity === 'blocker' ? 'blocker' : 'conditional';
          var icon = adv.severity === 'blocker' ? '&#9888;' : '&#9432;';
          html += '<span class="advisory-inline ' + cls + '" title="' + esc(adv.message) + '">' + icon + '</span>';
        });
        html += '</td>';
      }

      html += '<td><input type="text" class="model-input" id="model-' + idx + '" value="' + esc(li.model) + '"></td>';

      // Item autocomplete — look in line's allEntries first, then full catalog
      var selectedEntry = entries.find(function(e) { return li.item_id && String(e.itemId) === String(li.item_id); });
      if (!selectedEntry && li.item_id) selectedEntry = allItems.find(function(e) { return String(e.itemId) === String(li.item_id); }) || null;
      var displayVal = selectedEntry ? selectedEntry.displayName + ' (' + selectedEntry.countryCode + ')' : (li.selectedDisplayName || '');
      html += '<td><div class="item-ac-wrap">';
      html += '<input type="text" class="item-ac-input" id="ac-' + idx + '" value="' + esc(displayVal) + '" placeholder="Search items..." autocomplete="off"';
      html += ' onfocus="openAc(' + idx + ')" oninput="filterAc(' + idx + ')" onkeydown="acKeydown(event,' + idx + ')">';
      html += '<input type="hidden" id="sel-' + idx + '" value="' + esc(li.item_id || (selectedEntry ? selectedEntry.itemId : '') || '') + '" data-item-name="' + esc(li.item_name || (selectedEntry ? selectedEntry.itemName : '') || '') + '">';
      html += '<div class="item-ac-dropdown" id="ac-drop-' + idx + '"></div>';
      html += '</div></td>';

      html += '<td><input type="number" id="rate-' + idx + '" value="' + li.rate + '" min="0" step="50" onchange="recalc()"></td>';
      html += '<td><input type="number" id="qty-' + idx + '" value="' + li.quantity + '" min="1" step="1" style="width:60px" onchange="recalc()"></td>';
      html += '<td><div style="display:flex;gap:4px;align-items:center"><select id="disc-type-' + idx + '" onchange="recalc()" style="width:50px;padding:0.3rem;border:1px solid #d1d5db;border-radius:5px;font-size:0.83rem"><option value="flat"' + (disc.type === 'flat' ? ' selected' : '') + '>$</option><option value="pct"' + (disc.type === 'pct' ? ' selected' : '') + '>%</option></select><input type="number" id="disc-' + idx + '" value="' + disc.value + '" min="0" step="1" style="width:70px" onchange="recalc()"></div></td>';
      html += '<td class="line-total" id="total-' + idx + '">0.00</td>';
      html += '<td><input type="number" id="lead-' + idx + '" value="' + esc(li.leadtimeWeeks) + '" min="0" step="1" style="width:70px"></td>';
      html += '<td><textarea class="note-area" id="note-' + idx + '" rows="2" placeholder="Notes...">' + esc(li.comment) + '</textarea></td>';
      html += '</tr>';
      return html;
    }

    // Parse Zoho discount string: "10%" → {type:'pct', value:10}, "50" → {type:'flat', value:50}
    function parseDiscount(disc) {
      var s = String(disc || '0');
      if (s.endsWith('%')) return { type: 'pct', value: parseFloat(s) || 0 };
      return { type: 'flat', value: parseFloat(s) || 0 };
    }

    // Build Zoho discount string from UI
    function buildDiscountString(idx) {
      var type = document.getElementById('disc-type-' + idx).value;
      var val = parseFloat(document.getElementById('disc-' + idx).value) || 0;
      if (val === 0) return '0';
      return type === 'pct' ? val + '%' : String(val);
    }

    /** Read current DOM values back into lineItems[] so rebuilds don't lose edits. */
    function syncFromDOM() {
      lineItems.forEach(function(li, i) {
        var modelEl = document.getElementById('model-' + i);
        var rateEl = document.getElementById('rate-' + i);
        var qtyEl = document.getElementById('qty-' + i);
        var leadEl = document.getElementById('lead-' + i);
        var noteEl = document.getElementById('note-' + i);
        var selEl = document.getElementById('sel-' + i);
        var acEl = document.getElementById('ac-' + i);
        if (modelEl) li.model = modelEl.value;
        if (rateEl) li.rate = parseFloat(rateEl.value) || 0;
        if (qtyEl) li.quantity = parseInt(qtyEl.value) || 1;
        if (leadEl) li.leadtimeWeeks = leadEl.value;
        if (noteEl) li.comment = noteEl.value;
        if (selEl) {
          li.item_id = selEl.value || null;
          li.item_name = selEl.dataset.itemName || li.item_name;
        }
        if (acEl) li.selectedDisplayName = acEl.value;
        li.discount = buildDiscountString(i);
      });
    }

    function removeLine(idx) {
      syncFromDOM();
      lineItems.splice(idx, 1);
      rebuildTable();
      recalc();
      markDirty();
    }

    function addLine() {
      syncFromDOM();
      lineItems.push({
        item_id: null, item_name: '', rate: 0, quantity: 1, discount: '0',
        model: '', country: '', countryCode: '', serviceType: 'new',
        allEntries: allItems, matchConfidence: 'high', matchReason: '',
        advisories: [], selectedDisplayName: '', leadtimeWeeks: '',
        lineTotal: 0, comment: '',
      });
      rebuildTable();
      recalc();
      markDirty();
    }

    function rebuildTable() {
      var tbody = document.getElementById('lines-tbody');
      tbody.innerHTML = '';
      lineItems.forEach(function(li, i) {
        tbody.innerHTML += buildLineRow(li, i);
      });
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
      if (s == null) return '';
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function getSelectedCustomer() {
      var sel = document.getElementById('customer-select');
      if (!sel || !sel.value) return null;
      var cust = customers.find(function(c) { return c.contactId === sel.value; });
      if (!cust) return null;
      return {
        customer_id: cust.contactId,
        customer_name: cust.name,
        location_id: locationId || cust.locationId || '',
        template_id: templateId || cust.templateId || '',
      };
    }

    function onCustomerChange() {
      var sel = document.getElementById('customer-select');
      if (!sel || !sel.value) return;
      var cust = customers.find(function(c) { return c.contactId === sel.value; });
      console.log('[customer] onCustomerChange: sel.value=' + sel.value + ' found=' + (cust ? cust.name : 'NOT FOUND'));
      if (cust) applyCustomerSelection(cust);
    }

    // --- Customer autocomplete ---
    var custAcFiltered = [];
    var custAcActiveIdx = -1;

    function openCustAc() {
      var input = document.getElementById('customer-ac');
      input.select();
      custAcActiveIdx = -1;
      filterCustAc(true);
    }

    function filterCustAc(showAll) {
      var input = document.getElementById('customer-ac');
      var drop = document.getElementById('customer-ac-drop');
      var query = showAll ? '' : (input.value || '').toLowerCase();
      custAcActiveIdx = -1;
      custAcFiltered = customers.filter(function(c) {
        if (!query) return true;
        return (c.name || '').toLowerCase().indexOf(query) !== -1
          || (c.pricelistName || '').toLowerCase().indexOf(query) !== -1
          || (c.contactId || '').toLowerCase().indexOf(query) !== -1;
      }).slice(0, 30);

      if (custAcFiltered.length === 0) {
        drop.innerHTML = '<div class="customer-ac-option" style="color:#9ca3af;cursor:default">No matches</div>';
      } else {
        drop.innerHTML = custAcFiltered.map(function(c, i) {
          return '<div class="customer-ac-option" onmousedown="pickCustomer(' + i + ')">'
            + esc(c.name) + (c.pricelistName ? ' <span class="cust-pricelist">(' + esc(c.pricelistName) + ')</span>' : '')
            + '</div>';
        }).join('');
      }
      drop.classList.add('open');
    }

    function custAcKeydown(e) {
      var drop = document.getElementById('customer-ac-drop');
      if (!drop || !drop.classList.contains('open')) return;
      var opts = drop.querySelectorAll('.customer-ac-option[onmousedown]');
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        custAcActiveIdx = Math.min(custAcActiveIdx + 1, opts.length - 1);
        highlightCustAcOption(opts);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        custAcActiveIdx = Math.max(custAcActiveIdx - 1, 0);
        highlightCustAcOption(opts);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (custAcActiveIdx >= 0 && custAcActiveIdx < custAcFiltered.length) {
          pickCustomer(custAcActiveIdx);
        }
      } else if (e.key === 'Escape') {
        closeCustAc();
      }
    }

    function highlightCustAcOption(opts) {
      for (var i = 0; i < opts.length; i++) {
        opts[i].classList.toggle('active', i === custAcActiveIdx);
      }
      if (opts[custAcActiveIdx]) opts[custAcActiveIdx].scrollIntoView({ block: 'nearest' });
    }

    function pickCustomer(i) {
      var cust = custAcFiltered[i];
      if (!cust) return;
      console.log('[customer] pickCustomer:', cust.name, 'contactId=' + cust.contactId, 'pricelist=' + cust.pricelistName);
      var hidden = document.getElementById('customer-select');
      var input = document.getElementById('customer-ac');
      hidden.value = cust.contactId;
      input.value = cust.name;
      closeCustAc();
      // Pass customer directly to avoid re-lookup issues
      applyCustomerSelection(cust);
    }

    function applyCustomerSelection(cust, skipApplyRates) {
      var addrDiv = document.getElementById('customer-address');
      var metaDiv = document.getElementById('customer-meta');
      if (addrDiv) addrDiv.textContent = cust ? cust.address : '';

      // Update global state
      customerId = cust ? cust.contactId : null;
      customerName = cust ? cust.name : null;
      locationId = cust ? (cust.locationId || '') : '';
      templateId = cust ? (cust.templateId || '') : '';

      // Show currency info
      if (metaDiv) {
        if (cust && cust.currencyCode) {
          metaDiv.innerHTML = '<span>Currency: ' + esc(cust.currencyCode) + '</span>';
        } else {
          metaDiv.innerHTML = '';
        }
      }

      var plRow = document.getElementById('pricelist-row');
      var plSlot = document.getElementById('pricelist-slot');
      var tagRow = document.getElementById('reporting-tag-row');
      var tagSlot = document.getElementById('reporting-tag-slot');
      var contactAdmin = '<span style="color:#dc2626;font-weight:500">Missing — please contact admin</span>';

      if (!cust) {
        if (plRow) plRow.style.display = 'none';
        if (tagRow) tagRow.style.display = 'none';
        currentPricelistRates = null;
        currentPricelistName = '';
        currentLocationTemplateTag = '';
        return;
      }

      // --- Pricelist (read-only) ---
      if (plRow) plRow.style.display = '';
      if (cust.pricelistName) {
        plSlot.innerHTML = '<strong>' + esc(cust.pricelistName) + '</strong>';
        loadAndApplyPricelist(cust.pricelistName, skipApplyRates);
      } else {
        plSlot.innerHTML = contactAdmin;
        currentPricelistRates = null;
        currentPricelistName = '';
      }

      // --- Reporting Tag (from customer's locationTemplate field, read-only) ---
      if (tagRow) tagRow.style.display = '';
      currentLocationTemplateTag = cust.locationTemplate || '';
      if (currentLocationTemplateTag) {
        tagSlot.innerHTML = '<strong>' + esc(currentLocationTemplateTag) + '</strong>';
      } else {
        tagSlot.innerHTML = contactAdmin;
      }
    }

    function loadAndApplyPricelist(plName, skipApply) {
      if (!plName) {
        currentPricelistRates = null;
        currentPricelistName = '';
        return;
      }
      currentPricelistName = plName;
      console.log('[pricelist] Fetching rates for:', plName);
      fetch(API_BASE + '/pricelist-rates/' + encodeURIComponent(plName))
        .then(function(res) { return res.json(); })
        .then(function(data) {
          currentPricelistRates = data;
          console.log('[pricelist] Loaded rates for "' + plName + '":', Object.keys(data.rates || {}).length, 'items');
          if (!skipApply) applyPricelistToTable();
        })
        .catch(function(e) {
          console.error('[pricelist] Failed to fetch rates:', e);
          currentPricelistRates = null;
        });
    }

    function closeCustAc() {
      var drop = document.getElementById('customer-ac-drop');
      if (drop) drop.classList.remove('open');
      custAcActiveIdx = -1;
    }

    document.addEventListener('focusout', function(e) {
      if (e.target && e.target.id === 'customer-ac') {
        setTimeout(function() { closeCustAc(); }, 200);
      }
    });

    function applyPricelistToTable() {
      if (!currentPricelistRates || !currentPricelistRates.rates) {
        console.log('[pricelist] No rates to apply');
        return;
      }
      var rates = currentPricelistRates.rates;
      var applied = 0;
      lineItems.forEach(function(li, i) {
        var itemName = getItemNameForRow(i);
        if (itemName && rates[itemName] !== undefined) {
          document.getElementById('rate-' + i).value = rates[itemName];
          applied++;
        } else {
          console.log('[pricelist] Row ' + i + ': no rate for item_name="' + itemName + '"');
        }
      });
      console.log('[pricelist] Applied rates to ' + applied + '/' + lineItems.length + ' rows');
      recalc();
    }

    function getItemNameForRow(idx) {
      var selEl = document.getElementById('sel-' + idx);
      if (selEl && selEl.dataset.itemName) return selEl.dataset.itemName;
      return lineItems[idx] ? lineItems[idx].item_name : '';
    }

    function selectItem(idx, entry) {
      var hidden = document.getElementById('sel-' + idx);
      var input = document.getElementById('ac-' + idx);
      hidden.value = entry.itemId;
      hidden.dataset.itemName = entry.itemName || '';
      input.value = entry.displayName + ' (' + entry.countryCode + ')';
      closeAc(idx);

      // Apply pricelist rate if available, otherwise use base rate
      var rate = entry.baseRate || 0;
      if (currentPricelistRates && currentPricelistRates.rates && currentPricelistRates.rates[entry.itemName] !== undefined) {
        rate = currentPricelistRates.rates[entry.itemName];
      }
      document.getElementById('rate-' + idx).value = rate;
      document.getElementById('lead-' + idx).value = entry.leadtimeWeeks || '';
      var noteParts = [];
      if (entry.sampleNeeded === 'Yes') noteParts.push('Sample needed');
      if (entry.requirements) noteParts.push(entry.requirements);
      document.getElementById('note-' + idx).value = noteParts.join('. ');
      recalc();
    }

    var acFiltered = {}; // per-row filtered results cache
    var acActiveIdx = {}; // per-row active highlight index

    function openAc(idx) {
      var input = document.getElementById('ac-' + idx);
      input.select();
      acActiveIdx[idx] = -1;
      filterAc(idx, true);
    }

    function filterAc(idx, showAll) {
      var input = document.getElementById('ac-' + idx);
      var drop = document.getElementById('ac-drop-' + idx);
      var query = showAll ? '' : (input.value || '').toLowerCase();
      acActiveIdx[idx] = -1;
      var source = allItems;
      var filtered = source.filter(function(e) {
        if (!query) return true;
        return (e.displayName || '').toLowerCase().indexOf(query) !== -1
          || (e.itemName || '').toLowerCase().indexOf(query) !== -1
          || (e.countryCode || '').toLowerCase().indexOf(query) !== -1;
      }).slice(0, 50);
      acFiltered[idx] = filtered;

      if (filtered.length === 0) {
        drop.innerHTML = '<div class="item-ac-option" style="color:#9ca3af;cursor:default">No matches</div>';
      } else {
        drop.innerHTML = filtered.map(function(e, fi) {
          return '<div class="item-ac-option" onmousedown="pickAcItem(' + idx + ',' + fi + ')">'
            + esc(e.displayName) + ' <span class="ac-country">' + esc(e.countryCode) + '</span>'
            + ' <span class="ac-name">' + esc(e.itemName) + '</span>'
            + '</div>';
        }).join('');
      }
      drop.classList.add('open');
    }

    function acKeydown(e, idx) {
      var drop = document.getElementById('ac-drop-' + idx);
      if (!drop || !drop.classList.contains('open')) return;
      var opts = drop.querySelectorAll('.item-ac-option[onmousedown]');
      var ai = acActiveIdx[idx] != null ? acActiveIdx[idx] : -1;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        ai = Math.min(ai + 1, opts.length - 1);
        acActiveIdx[idx] = ai;
        highlightAcOption(opts, ai);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        ai = Math.max(ai - 1, 0);
        acActiveIdx[idx] = ai;
        highlightAcOption(opts, ai);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (ai >= 0 && acFiltered[idx] && ai < acFiltered[idx].length) {
          pickAcItem(idx, ai);
        }
      } else if (e.key === 'Escape') {
        closeAc(idx);
      }
    }

    function highlightAcOption(opts, activeIdx) {
      for (var i = 0; i < opts.length; i++) {
        opts[i].classList.toggle('active', i === activeIdx);
      }
      if (opts[activeIdx]) opts[activeIdx].scrollIntoView({ block: 'nearest' });
    }

    function pickAcItem(idx, fi) {
      var entry = acFiltered[idx] && acFiltered[idx][fi];
      if (entry) selectItem(idx, entry);
    }

    function closeAc(idx) {
      var drop = document.getElementById('ac-drop-' + idx);
      if (drop) drop.classList.remove('open');
      acActiveIdx[idx] = -1;
    }

    document.addEventListener('focusout', function(e) {
      if (e.target && e.target.classList.contains('item-ac-input')) {
        var idx = e.target.id.replace('ac-', '');
        setTimeout(function() { closeAc(idx); }, 200);
      }
    });

    function recalc() {
      var grandTotal = 0;
      lineItems.forEach(function(li, i) {
        var rate = parseFloat((document.getElementById('rate-' + i) || {}).value) || 0;
        var qty = parseInt((document.getElementById('qty-' + i) || {}).value) || 1;
        var disc = parseFloat((document.getElementById('disc-' + i) || {}).value) || 0;
        var discType = (document.getElementById('disc-type-' + i) || {}).value || 'flat';
        var lineTotal;
        if (discType === 'pct') {
          lineTotal = (rate * qty) * (1 - disc / 100);
        } else {
          lineTotal = (rate * qty) - disc;
        }
        if (lineTotal < 0) lineTotal = 0;
        var el = document.getElementById('total-' + i);
        if (el) el.textContent = lineTotal.toFixed(2);
        grandTotal += lineTotal;
      });

      var gtEl = document.getElementById('grand-total');
      if (gtEl) gtEl.textContent = grandTotal.toFixed(2);
      var lcEl = document.getElementById('line-count');
      if (lcEl) lcEl.textContent = lineItems.length + ' line' + (lineItems.length !== 1 ? 's' : '');
    }

    function buildQuoteData() {
      var items = lineItems.map(function(li, i) {
        var selEl = document.getElementById('sel-' + i);
        var acEl = document.getElementById('ac-' + i);
        var itemId = selEl ? selEl.value : (li.item_id || null);
        var itemName = getItemNameForRow(i);

        return {
          item_id: itemId,
          item_name: itemName,
          rate: parseFloat((document.getElementById('rate-' + i) || {}).value) || 0,
          quantity: parseInt((document.getElementById('qty-' + i) || {}).value) || 1,
          discount: buildDiscountString(i),
          model: (document.getElementById('model-' + i) || {}).value || li.model,
          country: li.country,
          countryCode: li.countryCode,
          serviceType: li.serviceType,
          allEntries: li.allEntries,
          matchConfidence: li.matchConfidence,
          matchReason: li.matchReason,
          advisories: li.advisories,
          selectedDisplayName: acEl ? acEl.value : (li.selectedDisplayName || ''),
          leadtimeWeeks: (document.getElementById('lead-' + i) || {}).value || '',
          lineTotal: parseFloat((document.getElementById('total-' + i) || {}).textContent) || 0,
          comment: (document.getElementById('note-' + i) || {}).value || '',
        };
      });

      var questionsHandled = [];
      var allQuestions = [];
      var qList = document.getElementById('questions-list');
      if (qList) {
        qList.querySelectorAll('.question-item').forEach(function(item) {
          var cb = item.querySelector('input[type="checkbox"]');
          var label = item.querySelector('label');
          if (label) {
            allQuestions.push(label.textContent);
            if (cb && cb.checked) questionsHandled.push(label.textContent);
          }
        });
      }

      return { line_items: items, questions: allQuestions, questionsHandled: questionsHandled };
    }

    function getDeviceContext() {
      return {
        technologies: currentTechnologies.slice(),
        productType: (document.getElementById('dp-product-type') || {}).value || '',
        hasWirelessModule: !!(document.getElementById('dp-wireless') || {}).checked,
        category: (document.getElementById('dp-category') || {}).value || '',
      };
    }

    // --- Dirty flag: any edit disables Sync until Check is run ---
    let dirty = false;
    function markDirty() {
      dirty = true;
      var syncBtn = document.getElementById('sync-btn');
      if (syncBtn) syncBtn.disabled = true;
    }
    document.addEventListener('input', function(e) {
      var t = e.target;
      if (!t) return;
      // Detect edits in quote lines, device profile, or customer
      if (t.closest && (t.closest('#lines-tbody') || t.id.startsWith('dp-') || t.id === 'customer-ac' || t.id.startsWith('tech-'))) {
        markDirty();
      }
    });
    document.addEventListener('change', function(e) {
      var t = e.target;
      if (!t) return;
      if (t.closest && (t.closest('#lines-tbody') || t.id.startsWith('dp-') || t.id === 'customer-select' || t.id.startsWith('tech-'))) {
        markDirty();
      }
    });

    async function submitAction(action) {
      var checkBtn = document.getElementById('check-btn');
      var syncBtn = document.getElementById('sync-btn');
      var resultDiv = document.getElementById('result');
      checkBtn.disabled = true;
      syncBtn.disabled = true;
      resultDiv.innerHTML = '';

      var cust = getSelectedCustomer();

      if (action === 'sync') {
        if (dirty) {
          resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Please run Check first to validate your changes.</div>';
          checkBtn.disabled = false;
          return;
        }
        var errors = [];
        if (!cust) errors.push('Select a customer.');
        if (cust && !currentPricelistName) errors.push('Customer has no pricelist — please contact admin.');
        if (cust && !currentLocationTemplateTag) errors.push('Customer has no reporting tag (location_template) — please contact admin.');
        if (errors.length) {
          resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">' + errors.join('<br>') + '</div>';
          checkBtn.disabled = false;
          syncBtn.disabled = false;
          return;
        }
      }

      var quoteData = buildQuoteData();

      var resumeData = {
        action: action,
        line_items: quoteData.line_items,
        questions: quoteData.questions,
        questionsHandled: quoteData.questionsHandled,
        deviceContext: getDeviceContext(),
      };
      if (cust) {
        resumeData.customer_id = cust.customer_id;
        resumeData.customer_name = cust.customer_name;
        resumeData.branch_id = cust.location_id;
        resumeData.template_id = cust.template_id;
      }

      try {
        var res = await fetch(API_BASE + '/tickets/resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ runId: RUN_ID, stepId: 'create-quote', resumeData: resumeData }),
        });

        var data = await res.json();
        console.log('Resume response:', res.status, JSON.stringify(data).substring(0, 500));

        if (!res.ok || data.status === 'error') {
          resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">' + esc(action) + ' failed: ' + esc(data.message || res.statusText) + '</div>';
          checkBtn.disabled = false;
          if (!dirty) syncBtn.disabled = false;
          return;
        }

        var msg = action === 'sync'
          ? 'Estimate sync started! Refreshing...'
          : 'Check complete! Refreshing...';
        resultDiv.innerHTML = '<div class="success" style="margin-top:1rem"><strong>' + msg + '</strong></div>';
        setTimeout(function() { location.reload(); }, 1500);

      } catch (err) {
        resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Failed: ' + err.message + '</div>';
        checkBtn.disabled = false;
        if (!dirty) syncBtn.disabled = false;
      }
    }

    function removeTech(el) {
      var tag = el.parentElement;
      var tech = tag.getAttribute('data-tech');
      tag.remove();
      currentTechnologies = currentTechnologies.filter(function(t) { return t !== tech; });
      var addSel = document.getElementById('tech-add-select');
      if (addSel) {
        var opt = document.createElement('option');
        opt.value = tech; opt.textContent = tech;
        addSel.appendChild(opt);
      }
      markDirty();
    }

    function addTech() {
      var addSel = document.getElementById('tech-add-select');
      if (!addSel || !addSel.value) return;
      var tech = addSel.value;
      if (currentTechnologies.indexOf(tech) !== -1) return;
      currentTechnologies.push(tech);
      var container = document.getElementById('tech-tags-container');
      var span = document.createElement('span');
      span.className = 'tech-tag';
      span.setAttribute('data-tech', tech);
      span.innerHTML = esc(tech) + ' <span class="remove-tag" onclick="removeTech(this)">&times;</span>';
      container.appendChild(span);
      addSel.remove(addSel.selectedIndex);
      addSel.value = '';
      markDirty();
    }

    init();
  </script>
</body>
</html>`;

    return c.html(html);
  },
});
