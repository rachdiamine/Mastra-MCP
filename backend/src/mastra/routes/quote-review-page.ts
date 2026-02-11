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
    .container { max-width: 1200px; margin: 0 auto; }
    .card { background: #fff; border-radius: 12px; box-shadow: 0 2px 12px rgba(0,0,0,0.08); padding: 1.5rem; margin-bottom: 1.5rem; }
    h1 { font-size: 1.5rem; margin-bottom: 0.5rem; }
    h2 { font-size: 1.15rem; margin-bottom: 0.8rem; color: #374151; }
    .reason { color: #666; margin-bottom: 1rem; font-size: 0.95rem; }

    /* Customer info */
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem 2rem; font-size: 0.9rem; }
    .info-grid dt { font-weight: 600; color: #6b7280; }
    .info-grid dd { margin-bottom: 0.4rem; }
    .info-grid a { color: #4f46e5; text-decoration: none; }
    .info-grid a:hover { text-decoration: underline; }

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
    td.model { font-weight: 500; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    td.country { white-space: nowrap; }

    /* Confidence dots */
    .conf-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 4px; vertical-align: middle; cursor: help; }
    .conf-high { /* no dot for high confidence */ display: none; }
    .conf-medium { background: #f59e0b; }
    .conf-low { background: #dc2626; }

    select { width: 100%; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; background: #fff; }
    select:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    input[type="number"] { width: 80px; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.85rem; text-align: right; }
    input[type="number"]:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
    input[type="text"].note-input { width: 140px; padding: 0.35rem 0.5rem; border: 1px solid #d1d5db; border-radius: 5px; font-size: 0.83rem; }
    input[type="text"].note-input:focus { outline: none; border-color: #4f46e5; box-shadow: 0 0 0 2px rgba(79,70,229,0.15); }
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
    .btn-generate { background: #4f46e5; color: #fff; }
    .btn-generate:hover:not(:disabled) { background: #4338ca; }

    .loading { text-align: center; padding: 3rem; color: #888; }
    .error { color: #dc2626; padding: 1rem; background: #fef2f2; border-radius: 8px; margin-bottom: 1rem; }
    .success { color: #16a34a; padding: 1rem; background: #f0fdf4; border-radius: 8px; }
    .saved-banner { background: #ecfdf5; border: 1px solid #059669; color: #065f46; padding: 0.6rem 1rem; border-radius: 8px; margin-bottom: 1rem; font-size: 0.9rem; }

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

    // State
    let quoteLines = [];
    let allEntries = {};
    let globalDiscount = 0;
    let savedState = null;
    let unrecognizedTerms = [];

    async function init() {
      const app = document.getElementById('app');
      try {
        const res = await fetch(API_BASE + '/tickets/' + RUN_ID + '/status');
        const data = await res.json();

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

        // --- Saved banner ---
        var bannerHtml = '';
        if (savedState) {
          bannerHtml = '<div class="saved-banner">Draft previously saved at ' + esc(savedState.reviewedAt || '') + '. Your changes have been restored.</div>';
        }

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

        // --- Unmapped Terms Card (read-only — mapping handled by moderator workflow) ---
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

        // --- Customer Info Card ---
        var custHtml = '<div class="card"><h2>Customer Information</h2><dl class="info-grid">';
        custHtml += '<dt>Sender</dt><dd>' + esc(ci.senderName) + ' &mdash; ' + esc(ci.senderCompany) + '</dd>';
        custHtml += '<dt>Email</dt><dd>' + esc(ci.senderEmail) + '</dd>';
        custHtml += '<dt>End Customer</dt><dd>' + (ci.isSameAsSender ? 'Same as sender' : esc(ci.endCustomer || 'N/A')) + '</dd>';
        custHtml += '<dt>Ticket</dt><dd><a href="' + esc(ci.ticketUrl || '#') + '" target="_blank">' + esc(ci.ticketNumber || '') + ' &mdash; ' + esc(ci.subject || '') + '</a></dd>';
        custHtml += '</dl></div>';

        // --- Quote Lines Table ---
        var tableHtml = '<div class="card"><h2>Quote Lines</h2><p class="reason">' + esc(sp.reason || '') + '</p><div class="table-wrap"><table>';
        tableHtml += '<thead><tr><th class="chk-col"><input type="checkbox" id="select-all" checked onchange="toggleAll()"></th><th></th><th>Model</th><th>Country</th><th>Service</th><th>Pricelist Item</th><th>Price (USD)</th><th>Lead (wk)</th><th>Disc ($)</th><th>Total</th><th>Notes</th></tr></thead><tbody>';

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
          var restoredDisc = savedLine ? savedLine.discount : 0;
          var restoredNote = savedLine ? (savedLine.comment || '') : '';
          var restoredChecked = savedLine ? (savedLine.selected !== false) : true;
          var restoredItemId = savedLine ? savedLine.selectedItemId : (sel ? sel.itemId : null);

          tableHtml += '<tr id="row-' + i + '"' + (restoredChecked ? '' : ' class="unchecked"') + '>';
          tableHtml += '<td class="chk-col"><input type="checkbox" id="chk-' + i + '"' + (restoredChecked ? ' checked' : '') + ' onchange="onCheckChange(' + i + ')"></td>';

          // Confidence dot column
          if (conf === 'high') {
            tableHtml += '<td></td>';
          } else {
            tableHtml += '<td><span class="conf-dot conf-' + conf + '" title="' + esc(reason) + '"></span></td>';
          }

          tableHtml += '<td class="model" title="' + esc(ql.model) + '">' + esc(ql.model) + '</td>';
          tableHtml += '<td class="country">' + esc(ql.country) + ' (' + esc(ql.countryCode) + ')</td>';
          tableHtml += '<td>' + esc(ql.serviceType) + '</td>';

          if (entries.length > 0) {
            tableHtml += '<td><select id="sel-' + i + '" onchange="onItemChange(' + i + ')">';
            entries.forEach(function(e) {
              var selected = (restoredItemId && e.itemId === restoredItemId) ? ' selected' : '';
              tableHtml += '<option value="' + e.itemId + '"' + selected + '>' + esc(e.displayName) + '</option>';
            });
            tableHtml += '</select></td>';
          } else {
            tableHtml += '<td class="no-match">No pricelist match</td>';
          }

          tableHtml += '<td><input type="number" id="price-' + i + '" value="' + restoredPrice + '" min="0" step="50" onchange="recalc()"></td>';
          tableHtml += '<td id="lead-' + i + '">' + esc(lead) + '</td>';
          tableHtml += '<td><input type="number" id="disc-' + i + '" value="' + restoredDisc + '" min="0" step="50" onchange="recalc()"></td>';
          tableHtml += '<td class="line-total" id="total-' + i + '">$0.00</td>';
          tableHtml += '<td><input type="text" class="note-input" id="note-' + i + '" value="' + esc(restoredNote) + '" placeholder="Notes..."></td>';
          tableHtml += '</tr>';
        });

        tableHtml += '</tbody></table></div>';

        tableHtml += '<div class="totals-row">';
        tableHtml += '<span class="selected-count" id="selected-count"></span>';
        tableHtml += '<label for="global-disc">Global Discount ($)</label>';
        tableHtml += '<input type="number" id="global-disc" value="' + (savedState ? savedState.globalDiscount || 0 : 0) + '" min="0" step="50" onchange="recalc()">';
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

        // --- Buttons: Save + Generate ---
        var btnHtml = '<div class="card"><div class="btn-row">';
        btnHtml += '<button class="btn-save" id="save-btn" onclick="submitQuote(\\'save\\')">Save</button>';
        btnHtml += '<button class="btn-generate" id="generate-btn" onclick="submitQuote(\\'generate\\')">Generate</button>';
        btnHtml += '</div><div id="result"></div></div>';

        app.innerHTML = bannerHtml + advHtml + unmappedHtml + custHtml + tableHtml + questHtml + btnHtml;
        recalc();

      } catch (err) {
        app.innerHTML = '<div class="container"><div class="card"><div class="error">Failed to load: ' + err.message + '</div></div></div>';
      }
    }

    function esc(s) {
      if (!s) return '';
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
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
      var itemId = parseInt(sel.value, 10);
      var entries = allEntries[idx] || [];
      var entry = entries.find(function(e) { return e.itemId === itemId; });
      if (entry) {
        document.getElementById('price-' + idx).value = entry.price;
        document.getElementById('lead-' + idx).textContent = entry.leadtimeWeeks || '';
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
        var qty = ql.quantity || 1;
        var lineTotal = (price * qty) - disc;
        document.getElementById('total-' + i).textContent = '$' + lineTotal.toFixed(2);
        if (checked) {
          subtotal += lineTotal;
          selectedCount++;
        }
      });

      globalDiscount = parseFloat(document.getElementById('global-disc').value) || 0;
      var grand = subtotal - globalDiscount;
      document.getElementById('grand-total').textContent = grand.toFixed(2);
      document.getElementById('selected-count').textContent = selectedCount + ' of ' + quoteLines.length + ' selected';
    }

    function buildQuoteData() {
      var lines = quoteLines.map(function(ql, i) {
        var selEl = document.getElementById('sel-' + i);
        var itemId = selEl ? parseInt(selEl.value, 10) : null;
        var entries = allEntries[i] || [];
        var entry = entries.find(function(e) { return e.itemId === itemId; });

        var price = parseFloat(document.getElementById('price-' + i).value) || 0;
        var disc = parseFloat(document.getElementById('disc-' + i).value) || 0;
        var qty = ql.quantity || 1;
        var checked = document.getElementById('chk-' + i).checked;
        var comment = document.getElementById('note-' + i).value || '';

        return {
          model: ql.model,
          country: ql.country,
          countryCode: ql.countryCode,
          serviceType: ql.serviceType,
          quantity: qty,
          selected: checked,
          selectedItemId: itemId,
          selectedDisplayName: entry ? entry.displayName : '',
          price: price,
          leadtimeWeeks: entry ? entry.leadtimeWeeks : '',
          sampleNeeded: entry ? entry.sampleNeeded : '',
          validityYears: entry ? entry.validityYears : '',
          requirements: entry ? entry.requirements : '',
          discount: disc,
          lineTotal: (price * qty) - disc,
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
        globalDiscount: globalDiscount,
        grandTotal: parseFloat(document.getElementById('grand-total').textContent) || 0,
        questionsHandled: questionsHandled,
        reviewedAt: new Date().toISOString(),
      };
    }

    async function submitQuote(action) {
      var saveBtn = document.getElementById('save-btn');
      var genBtn = document.getElementById('generate-btn');
      var resultDiv = document.getElementById('result');
      saveBtn.disabled = true;
      genBtn.disabled = true;
      resultDiv.innerHTML = '';

      var confirmedQuote = buildQuoteData();

      try {
        var res = await fetch(API_BASE + '/tickets/resume', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            runId: RUN_ID,
            stepId: 'create-quote',
            resumeData: { action: action, confirmedQuote: confirmedQuote },
          }),
        });

        var data = await res.json();
        if (action === 'save') {
          resultDiv.innerHTML = '<div class="success" style="margin-top:1rem"><strong>Saved!</strong> Refreshing...</div>';
          setTimeout(function() { location.reload(); }, 1200);
        } else if (data.status === 'success') {
          resultDiv.innerHTML = '<div class="success" style="margin-top:1rem"><strong>Quote generated!</strong> The workflow has completed successfully.</div>';
        } else {
          resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Resume returned status: ' + data.status + '</div>';
          saveBtn.disabled = false;
          genBtn.disabled = false;
        }
      } catch (err) {
        resultDiv.innerHTML = '<div class="error" style="margin-top:1rem">Failed: ' + err.message + '</div>';
        saveBtn.disabled = false;
        genBtn.disabled = false;
      }
    }

    init();
  </script>
</body>
</html>`;

    return c.html(html);
  },
});
