import { registerApiRoute } from '@mastra/core/server';

export const quoteReviewRoute = registerApiRoute('/quote-review/:runId', {
  method: 'GET',
  handler: async (c) => {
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

    async function init() {
      const app = document.getElementById('app');
      try {
        var [statusRes, custRes] = await Promise.all([
          fetch(API_BASE + '/tickets/' + RUN_ID + '/status'),
          fetch(API_BASE + '/customers'),
        ]);
        var data = await statusRes.json();
        customers = await custRes.json();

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
        infoHtml += '<div class="info-row"><span class="info-label">Ticket</span><span class="info-value"><a href="' + esc(deskUrl) + '" target="_blank">' + esc(ci.subject || ci.ticketNumber || '') + '</a></span></div>';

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

        // --- Unmapped Terms Card ---
        var unmappedHtml = '';
        if (unrecognizedTerms.length > 0) {
          unmappedHtml = '<div class="card" id="unmapped-card"><h2>Unmapped Terms <span class="badge">' + unrecognizedTerms.length + '</span></h2>';
          unmappedHtml += '<p class="reason">These terms from the extraction didn\\\'t match any known alias in the lexicon.</p>';
          unmappedHtml += '<div class="unmapped-tags">';
          unrecognizedTerms.forEach(function(term) {
            unmappedHtml += '<code>' + esc(term) + '</code>';
          });
          unmappedHtml += '</div></div>';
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
        var questHtml = '';
        if (questions.length > 0) {
          questHtml = '<div class="card"><h2>Customer Questions</h2>';
          questions.forEach(function(q, i) {
            var qChecked = savedState && savedState.questionsHandled && savedState.questionsHandled.indexOf(q) !== -1 ? ' checked' : '';
            questHtml += '<div class="question-item"><input type="checkbox" id="q-' + i + '"' + qChecked + '><label for="q-' + i + '">' + esc(q) + '</label></div>';
          });
          questHtml += '</div>';
        }

        // --- Save Button ---
        var btnHtml = '<div class="card"><div class="btn-row">';
        btnHtml += '<button class="btn-save" id="save-btn" onclick="submitQuote()">Save</button>';
        btnHtml += '</div><div id="result"></div></div>';

        app.innerHTML = infoHtml + tableHtml + advHtml + unmappedHtml + questHtml + btnHtml;
        onCustomerChange();
        recalc();

      } catch (err) {
        app.innerHTML = '<div class="container"><div class="card"><div class="error">Failed to load: ' + err.message + '</div></div></div>';
      }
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
      var qIdx = 0;
      while (document.getElementById('q-' + qIdx)) {
        if (document.getElementById('q-' + qIdx).checked) {
          questionsHandled.push(document.getElementById('q-' + qIdx).nextElementSibling.textContent);
        }
        qIdx++;
      }

      return {
        lines: lines,
        grandTotal: parseFloat(document.getElementById('grand-total').textContent) || 0,
        questionsHandled: questionsHandled,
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

    init();
  </script>
</body>
</html>`;

    return c.html(html);
  },
});
