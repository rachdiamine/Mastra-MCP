import { useState, useCallback, useRef, useEffect } from 'react';
import { CopilotKit, useCopilotAction, useCoAgent } from '@copilotkit/react-core';
import { CopilotChat } from '@copilotkit/react-ui';
import '@copilotkit/react-ui/styles.css';
import '../chat-reversed.css';

// --- Schema types (must match backend sectionSchema) ---

type FieldsData = Record<string, string | null>;
type TogglesData = Record<string, boolean>;
type TableRow = Record<string, string | null>;
type TableData = TableRow[];
type ListData = string[];

interface SectionFilter {
  column: string;
  label: string;
}

interface ExtractionSection {
  key: string;
  label: string;
  type: 'fields' | 'toggles' | 'table' | 'list';
  data: FieldsData | TogglesData | TableData | ListData;
  filters?: SectionFilter[];
}

interface ExtractionResult {
  sections: ExtractionSection[];
}

interface ActivitiesData {
  customer?: string;
  services_count?: string;
  notes?: Record<string, string>;
}

function prettyKey(key: string) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

const API_BASE = 'http://localhost:4111';

/** Compare old vs new extraction and return a one-line summary of what the human changed. */
function summarizeChanges(old: ExtractionResult | null, cur: ExtractionResult | null): string | null {
  if (!old || !cur) return null;
  const parts: string[] = [];
  for (const sec of cur.sections) {
    const prev = old.sections.find(s => s.key === sec.key);
    if (!prev) continue;
    if (sec.type === 'table') {
      const oldRows = prev.data as TableData;
      const newRows = sec.data as TableData;
      if (newRows.length > oldRows.length) parts.push(`added ${newRows.length - oldRows.length} row(s) to ${sec.label}`);
      if (newRows.length < oldRows.length) parts.push(`removed ${oldRows.length - newRows.length} row(s) from ${sec.label}`);
      const minLen = Math.min(oldRows.length, newRows.length);
      for (let i = 0; i < minLen; i++) {
        for (const col of Object.keys(newRows[i])) {
          if (newRows[i][col] !== oldRows[i]?.[col]) {
            parts.push(`changed ${col} in ${sec.label} row ${i + 1}`);
          }
        }
      }
    } else if (sec.type === 'fields') {
      const oldF = prev.data as FieldsData;
      const newF = sec.data as FieldsData;
      for (const k of Object.keys(newF)) {
        if (newF[k] !== oldF[k]) parts.push(`changed ${prettyKey(k)} in ${sec.label}`);
      }
    }
  }
  if (parts.length === 0) return null;
  return 'Human: ' + parts.join(', ');
}

function DemoContent({ ticketId, onNewChat, initialExtraction }: { ticketId: string; onNewChat: () => void; initialExtraction: ExtractionResult | null }) {
  const [extraction, setExtraction] = useState<ExtractionResult | null>(initialExtraction);
  const [isProcessing, setIsProcessing] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Track the last saved state so we can detect dirty + discard
  const savedExtraction = useRef<ExtractionResult | null>(initialExtraction);
  const isDirty = extraction !== null &&
    JSON.stringify(extraction) !== JSON.stringify(savedExtraction.current);

  const handleSave = useCallback(async () => {
    if (!extraction || !ticketId) return;
    setSaveStatus('saving');
    try {
      // Save extraction state
      const res = await fetch(`${API_BASE}/threads/${encodeURIComponent(ticketId)}/state`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extractionState: extraction }),
      });
      if (res.ok) {
        // Compute diff summary and append as a working memory note
        const note = summarizeChanges(savedExtraction.current, extraction);
        if (note) {
          fetch(`${API_BASE}/threads/${encodeURIComponent(ticketId)}/notes`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ note }),
          }).catch(() => {});
        }
        savedExtraction.current = extraction;
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus('idle'), 2000);
      } else {
        setSaveStatus('error');
      }
    } catch {
      setSaveStatus('error');
    }
  }, [extraction, ticketId]);

  const handleDiscard = useCallback(() => {
    setExtraction(savedExtraction.current);
    setSaveStatus('idle');
  }, []);

  // --- Activities (working memory via useCoAgent) ---
  const { state: coagentState, setState: setCoagentState } = useCoAgent<ActivitiesData>({
    name: 'masterAgent',
    initialState: {},
  });
  const [showActivities, setShowActivities] = useState(false);

  // On mount, seed coagent state from API (useCoAgent won't have data until first agent turn)
  useEffect(() => {
    fetch(`${API_BASE}/threads/${encodeURIComponent(ticketId)}/activities`)
      .then(r => r.json())
      .then(data => {
        if (data.activities) setCoagentState(data.activities);
      })
      .catch(() => {});
  }, [ticketId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Derive activities from coagent state (auto-synced via STATE_SNAPSHOT)
  const activities: ActivitiesData | null =
    (coagentState?.customer || coagentState?.services_count || Object.keys(coagentState?.notes ?? {}).length > 0)
      ? coagentState
      : null;

  // Filter state for tables (keyed by "sectionKey:column" → array of selected values, empty = all)
  const [tableFilters, setTableFilters] = useState<Record<string, string[]>>({});

  // Column widths for resizable tables (keyed by "sectionKey:col")
  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const resizing = useRef<{ key: string; startX: number; startW: number } | null>(null);

  const onResizeStart = useCallback((widthKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = colWidths[widthKey] || 140;
    resizing.current = { key: widthKey, startX, startW };

    const onMove = (ev: MouseEvent) => {
      if (!resizing.current) return;
      const delta = ev.clientX - resizing.current.startX;
      setColWidths(prev => ({ ...prev, [resizing.current!.key]: Math.max(60, resizing.current!.startW + delta) }));
    };
    const onUp = () => {
      resizing.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [colWidths]);

  // --- Helpers to update a section's data by key ---

  const updateSection = (sectionKey: string, updater: (data: ExtractionSection['data']) => ExtractionSection['data']) => {
    setExtraction(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        sections: prev.sections.map(s =>
          s.key === sectionKey ? { ...s, data: updater(s.data) } : s
        ),
      };
    });
  };

  // --- CopilotKit actions ---

  useCopilotAction({
    name: 'getPreviewState',
    description: 'Get the current state of the preview panel — returns the full sections array as JSON, including any manual edits. Call this before modifying data.',
    parameters: [],
    handler: async () => JSON.stringify(extraction),
  });

  useCopilotAction({
    name: 'startProcessing',
    description: 'Show loading indicator',
    parameters: [],
    handler: async () => { setIsProcessing(true); return 'Loading started'; },
  });

  useCopilotAction({
    name: 'displayExtraction',
    description: 'Fetch the saved extraction from the backend and display it in the UI panel. No parameters needed — the data was already saved by mock-extract-email.',
    parameters: [],
    handler: async () => {
      const res = await fetch(`${API_BASE}/threads/${encodeURIComponent(ticketId)}/state`);
      if (!res.ok) return 'Failed to fetch extraction state';
      const { extractionState } = await res.json();
      if (!extractionState) return 'No extraction data found';
      setExtraction(extractionState as ExtractionResult);
      savedExtraction.current = extractionState as ExtractionResult;
      setIsProcessing(false);
      return 'Displayed';
    },
  });

  useCopilotAction({
    name: 'clearExtraction',
    description: 'Clear the extraction panel',
    parameters: [],
    handler: async () => { setExtraction(null); setIsProcessing(false); return 'Cleared'; },
  });

  useCopilotAction({
    name: 'addTableRow',
    description: 'Add a new row to a table section. Provide the section_key and the row data.',
    parameters: [
      { name: 'section_key', type: 'string', required: true, description: 'The key of the table section (e.g. "line_items", "target_markets")' },
      { name: 'row', type: 'object', required: true, description: 'Object with column names as keys and string values.' },
    ],
    handler: async ({ section_key, row }: { section_key: string; row: object }) => {
      const typedRow = row as TableRow;
      let updated: TableRow[] = [];
      setExtraction(prev => {
        if (!prev) return prev;
        const section = prev.sections.find(s => s.key === section_key && s.type === 'table');
        if (!section) return prev;
        const existing = section.data as TableData;
        const allCols = new Set([...existing.flatMap(r => Object.keys(r)), ...Object.keys(typedRow)]);
        const fullRow: TableRow = {};
        for (const col of allCols) fullRow[col] = typedRow[col] ?? '';
        updated = [...existing, fullRow];
        return { ...prev, sections: prev.sections.map(s => s.key === section_key ? { ...s, data: updated } : s) };
      });
      return `Added row.`;
    },
  });

  useCopilotAction({
    name: 'removeTableRow',
    description: 'Remove a row from a table section by index.',
    parameters: [
      { name: 'section_key', type: 'string', required: true, description: 'The key of the table section' },
      { name: 'row_index', type: 'number', required: true, description: 'Zero-based index of the row to remove' },
    ],
    handler: async ({ section_key, row_index }: { section_key: string; row_index: number }) => {
      let updated: TableRow[] = [];
      setExtraction(prev => {
        if (!prev) return prev;
        const section = prev.sections.find(s => s.key === section_key && s.type === 'table');
        if (!section) return prev;
        updated = (section.data as TableData).filter((_, i) => i !== row_index);
        return { ...prev, sections: prev.sections.map(s => s.key === section_key ? { ...s, data: updated } : s) };
      });
      return `Removed row.`;
    },
  });

  useCopilotAction({
    name: 'addTableColumn',
    description: 'Add a new column to a table section.',
    parameters: [
      { name: 'section_key', type: 'string', required: true, description: 'The key of the table section' },
      { name: 'column_name', type: 'string', required: true, description: 'Name of the new column' },
      { name: 'values', type: 'object', required: false, description: 'Optional object mapping row identifier to value' },
    ],
    handler: async ({ section_key, column_name, values }: { section_key: string; column_name: string; values?: object }) => {
      const typedValues = values as Record<string, string> | undefined;
      let updated: TableRow[] = [];
      setExtraction(prev => {
        if (!prev) return prev;
        const section = prev.sections.find(s => s.key === section_key && s.type === 'table');
        if (!section) return prev;
        updated = (section.data as TableData).map(row => ({
          ...row,
          [column_name]: (typedValues && typedValues[row.country_code ?? '']) ?? '',
        }));
        return { ...prev, sections: prev.sections.map(s => s.key === section_key ? { ...s, data: updated } : s) };
      });
      return `Added column.`;
    },
  });

  useCopilotAction({
    name: 'updateTableCell',
    description: 'Update a single cell value in a table section.',
    parameters: [
      { name: 'section_key', type: 'string', required: true, description: 'The key of the table section' },
      { name: 'row_index', type: 'number', required: true, description: 'Zero-based index of the row to update' },
      { name: 'column', type: 'string', required: true, description: 'Column name to update' },
      { name: 'value', type: 'string', required: true, description: 'New value for the cell' },
    ],
    handler: async ({ section_key, row_index, column, value }: { section_key: string; row_index: number; column: string; value: string }) => {
      let updated: TableRow[] = [];
      setExtraction(prev => {
        if (!prev) return prev;
        const section = prev.sections.find(s => s.key === section_key && s.type === 'table');
        if (!section) return prev;
        updated = (section.data as TableData).map((row, i) =>
          i === row_index ? { ...row, [column]: value || null } : row
        );
        return { ...prev, sections: prev.sections.map(s => s.key === section_key ? { ...s, data: updated } : s) };
      });
      return `Updated cell.`;
    },
  });

  useCopilotAction({
    name: 'updateField',
    description: 'Update a field value in a fields section.',
    parameters: [
      { name: 'section_key', type: 'string', required: true, description: 'The key of the fields section' },
      { name: 'field_name', type: 'string', required: true, description: 'Field name to update' },
      { name: 'value', type: 'string', required: true, description: 'New value' },
    ],
    handler: async ({ section_key, field_name, value }: { section_key: string; field_name: string; value: string }) => {
      setExtraction(prev => {
        if (!prev) return prev;
        const section = prev.sections.find(s => s.key === section_key && s.type === 'fields');
        if (!section) return prev;
        return { ...prev, sections: prev.sections.map(s => s.key === section_key ? { ...s, data: { ...(s.data as FieldsData), [field_name]: value || null } } : s) };
      });
      return `Updated field.`;
    },
  });

  // --- Section renderers ---

  const renderFields = (section: ExtractionSection) => {
    const data = section.data as FieldsData;
    return (
      <div key={section.key} style={{ flex: '1 1 250px' }}>
        <h3 style={sectionHeader}>{section.label}</h3>
        <div style={{ ...card, display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {Object.entries(data).map(([subKey, val]) => (
            <label key={subKey} style={fieldLabel}>
              {prettyKey(subKey)}
              <input
                value={val ?? ''}
                onChange={e => updateSection(section.key, (d) => ({ ...(d as FieldsData), [subKey]: e.target.value || null }))}
                style={fieldInput}
                placeholder={prettyKey(subKey)}
              />
            </label>
          ))}
        </div>
      </div>
    );
  };

  const renderToggles = (section: ExtractionSection) => {
    const data = section.data as TogglesData;
    return (
      <div key={section.key} style={{ flex: '1 1 200px' }}>
        <h3 style={sectionHeader}>{section.label}</h3>
        <div style={{ ...card, display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', minHeight: '2.5rem' }}>
          {Object.entries(data).map(([subKey, val]) => (
            <button
              key={subKey}
              onClick={() => updateSection(section.key, (d) => ({ ...(d as TogglesData), [subKey]: !val }))}
              style={{
                padding: '0.3rem 0.75rem', borderRadius: '999px', fontSize: '0.78rem', cursor: 'pointer',
                background: val ? '#d4edda' : '#f8f8f8',
                color: val ? '#155724' : '#999',
                border: `1px solid ${val ? '#c3e6cb' : '#ddd'}`,
                transition: 'all 0.15s',
              }}
            >
              {prettyKey(subKey)}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const renderTable = (section: ExtractionSection) => {
    const allRows = section.data as TableData;
    const cols = allRows.length > 0 ? [...new Set(allRows.flatMap(r => Object.keys(r)))] : [];
    const sk = section.key;
    const filters = section.filters ?? [];

    // Compute unique values for each filter column
    const filterValues: Record<string, string[]> = {};
    for (const f of filters) {
      const vals = [...new Set(allRows.map(r => r[f.column]).filter((v): v is string => v != null && v !== ''))];
      vals.sort();
      filterValues[f.column] = vals;
    }

    // Apply active filters (multi-select: empty array = all)
    const filteredRows = allRows.filter(row => {
      for (const f of filters) {
        const selected = tableFilters[`${sk}:${f.column}`] ?? [];
        if (selected.length > 0) {
          if (!selected.includes(row[f.column] ?? '')) return false;
        }
      }
      return true;
    });

    const toggleFilter = (column: string, value: string) => {
      const key = `${sk}:${column}`;
      setTableFilters(prev => {
        const current = prev[key] ?? [];
        const next = current.includes(value)
          ? current.filter(v => v !== value)
          : [...current, value];
        return { ...prev, [key]: next };
      });
    };

    const handleCellChange = (rowIdx: number, col: string, value: string) => {
      // rowIdx is relative to filteredRows — find actual index in allRows
      const actualRow = filteredRows[rowIdx];
      const actualIdx = allRows.indexOf(actualRow);
      updateSection(sk, (d) => (d as TableData).map((row, i) => i === actualIdx ? { ...row, [col]: value || null } : row));
    };
    const handleRemoveRow = (idx: number) => {
      const actualRow = filteredRows[idx];
      const actualIdx = allRows.indexOf(actualRow);
      updateSection(sk, (d) => (d as TableData).filter((_, i) => i !== actualIdx));
    };
    const handleAddRow = () => {
      updateSection(sk, (d) => {
        const existing = d as TableData;
        const emptyRow: TableRow = {};
        for (const col of cols) emptyRow[col] = '';
        return [...existing, emptyRow];
      });
    };

    return (
      <div key={sk}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
          <h3 style={{ ...sectionHeader, margin: 0 }}>{section.label} ({filteredRows.length}{filteredRows.length !== allRows.length ? ` / ${allRows.length}` : ''})</h3>
          <button onClick={handleAddRow} style={addRowBtn}>+ Add Row</button>
        </div>

        {/* Filter tag rows */}
        {filters.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '0.5rem' }}>
            {filters.map(f => {
              const selected = tableFilters[`${sk}:${f.column}`] ?? [];
              const isAll = selected.length === 0;
              const vals = filterValues[f.column];
              if (vals.length <= 1) return null;
              return (
                <div key={f.column} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.7rem', color: '#999', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em', marginRight: '0.2rem' }}>{f.label}:</span>
                  <button
                    onClick={() => setTableFilters(prev => ({ ...prev, [`${sk}:${f.column}`]: [] }))}
                    style={{
                      ...filterTagStyle,
                      background: isAll ? '#1a1a1a' : '#f0f0f0',
                      color: isAll ? '#fff' : '#666',
                      border: `1px solid ${isAll ? '#1a1a1a' : '#ddd'}`,
                    }}
                  >
                    All
                  </button>
                  {vals.map(v => {
                    const active = selected.includes(v);
                    return (
                      <button
                        key={v}
                        onClick={() => toggleFilter(f.column, v)}
                        style={{
                          ...filterTagStyle,
                          background: active ? '#1a1a1a' : '#f0f0f0',
                          color: active ? '#fff' : '#666',
                          border: `1px solid ${active ? '#1a1a1a' : '#ddd'}`,
                        }}
                      >
                        {v}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        <div style={{ borderRadius: '8px', border: '1px solid #e2e6ea', overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', background: '#fff', tableLayout: 'fixed', width: 'max-content', minWidth: '100%' }}>
              <colgroup>
                <col style={{ width: '36px' }} />
                {cols.map(col => (
                  <col key={col} style={{ width: colWidths[`${sk}:${col}`] || 140 }} />
                ))}
                <col style={{ width: '40px' }} />
              </colgroup>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width: '36px', textAlign: 'center' }}>#</th>
                  {cols.map(col => (
                    <th key={col} style={{ ...thStyle, position: 'relative', overflow: 'hidden' }}>
                      {prettyKey(col)}
                      <div onMouseDown={e => onResizeStart(`${sk}:${col}`, e)} style={resizeHandle} />
                    </th>
                  ))}
                  <th style={{ ...thStyle, width: '40px' }}></th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, rowIdx) => (
                  <tr key={rowIdx} style={{ transition: 'background 0.1s' }} onMouseEnter={e => (e.currentTarget.style.background = '#f8fafc')} onMouseLeave={e => (e.currentTarget.style.background = '')}>
                    <td style={{ ...tdStyle, textAlign: 'center', color: '#bbb', fontSize: '0.75rem', verticalAlign: 'top', paddingTop: '0.5rem' }}>{rowIdx + 1}</td>
                    {cols.map(col => (
                      <td key={col} style={{ ...tdStyle, verticalAlign: 'top' }}>
                        <textarea
                          value={row[col] ?? ''}
                          onChange={e => handleCellChange(rowIdx, col, e.target.value)}
                          rows={1}
                          onInput={e => { const t = e.currentTarget; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }}
                          style={cellTextarea}
                          placeholder={prettyKey(col)}
                        />
                      </td>
                    ))}
                    <td style={{ ...tdStyle, textAlign: 'center', verticalAlign: 'top', paddingTop: '0.5rem' }}>
                      <button
                        onClick={() => handleRemoveRow(rowIdx)}
                        title="Remove row"
                        style={{ background: 'none', border: 'none', color: '#ccc', cursor: 'pointer', fontSize: '0.85rem', padding: '2px 6px', borderRadius: '4px', transition: 'color 0.15s' }}
                        onMouseEnter={e => (e.currentTarget.style.color = '#dc3545')}
                        onMouseLeave={e => (e.currentTarget.style.color = '#ccc')}
                      >
                        x
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredRows.length === 0 && (
                  <tr>
                    <td colSpan={cols.length + 2} style={{ padding: '1.5rem', textAlign: 'center', color: '#aaa', fontStyle: 'italic' }}>
                      {allRows.length > 0 ? 'No rows match the current filters.' : 'No rows yet. Ask the agent or click "+ Add Row".'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderList = (section: ExtractionSection) => {
    const items = section.data as ListData;
    if (items.length === 0) return null;
    return (
      <div key={section.key} style={{ flex: '1 1 200px' }}>
        <h3 style={sectionHeader}>{section.label}</h3>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {items.map((item, i) => (
            <span key={i} style={{
              padding: '0.25rem 0.7rem', borderRadius: '999px', fontSize: '0.78rem',
              background: '#fff8e6', color: '#8a6d00', border: '1px solid #f0d860',
            }}>
              {item}
            </span>
          ))}
        </div>
      </div>
    );
  };

  // --- Render all sections grouped by type ---

  const renderSections = (result: ExtractionResult) => {
    const cards: React.ReactElement[] = [];
    const tables: React.ReactElement[] = [];
    const lists: React.ReactElement[] = [];

    for (const section of result.sections) {
      switch (section.type) {
        case 'fields':
          cards.push(renderFields(section));
          break;
        case 'toggles':
          cards.push(renderToggles(section));
          break;
        case 'table':
          tables.push(renderTable(section));
          break;
        case 'list': {
          const el = renderList(section);
          if (el) lists.push(el);
          break;
        }
      }
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {cards.length > 0 && (
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            {cards}
          </div>
        )}
        {tables}
        {lists.length > 0 && (
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            {lists}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'row', height: '100vh', padding: '1rem', gap: '0.75rem', boxSizing: 'border-box', background: '#eef1f5' }}>
      {/* Chat Panel — left 1/4 */}
      <div style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '10px',
        overflow: 'hidden',
        border: '1px solid #dfe3e8',
        boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
      }} className="chat-reversed">
        {/* Ticket bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.4rem 0.75rem', background: '#f7f8fa', borderBottom: '1px solid #e8eaed' }}>
          <span style={{ fontSize: '0.75rem', color: '#555', fontWeight: 600 }}>{ticketId}</span>
          <button onClick={onNewChat} style={{ padding: '0.2rem 0.6rem', fontSize: '0.72rem', background: '#fff', border: '1px solid #dfe3e8', borderRadius: '5px', cursor: 'pointer', color: '#555' }}>
            New Chat
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <CopilotChat
            labels={{
              title: 'Email Extractor',
              initial: "Say 'Hello dear' to extract demo data. Then ask me to add/remove rows or add columns.",
            }}
          />
        </div>
      </div>

      {/* Preview Panel — right 3/4 */}
      <div style={{
        flex: 3,
        minWidth: 0,
        padding: '1.25rem 1.5rem',
        background: '#fff',
        borderRadius: '10px',
        border: '1px solid #dfe3e8',
        overflow: 'auto',
        boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <h2 style={{ margin: 0, color: '#1a1a1a', fontSize: '1.1rem', fontWeight: 600 }}>Extraction Result</h2>
          <button
            onClick={() => setShowActivities(v => !v)}
            style={{
              padding: '0.3rem 0.75rem', fontSize: '0.78rem', borderRadius: '6px', cursor: 'pointer',
              background: showActivities ? '#1a1a1a' : '#fff',
              color: showActivities ? '#fff' : '#555',
              border: `1px solid ${showActivities ? '#1a1a1a' : '#dfe3e8'}`,
              transition: 'all 0.15s',
            }}
          >
            Activities
          </button>
        </div>

        {/* Activities panel (working memory tracker) */}
        {showActivities && (
          <div style={{ marginBottom: '1.25rem', padding: '1rem', background: '#f8f9fb', borderRadius: '8px', border: '1px solid #e8eaed' }}>
            {!activities ? (
              <p style={{ color: '#aaa', fontSize: '0.85rem', margin: 0 }}>No activities yet. The agent will populate this after the first interaction.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {/* Customer */}
                {activities.customer && (
                  <div>
                    <h4 style={activityHeading}>Customer</h4>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: '#333' }}>{activities.customer}</p>
                  </div>
                )}

                {/* Services count */}
                {activities.services_count && (
                  <div>
                    <h4 style={activityHeading}>Services</h4>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: '#333' }}>{activities.services_count}</p>
                  </div>
                )}

                {/* Notes */}
                {activities.notes && Object.keys(activities.notes).length > 0 && (
                  <div>
                    <h4 style={activityHeading}>Notes</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.82rem', color: '#555' }}>
                      {Object.entries(activities.notes)
                        .sort(([a], [b]) => Number(a) - Number(b))
                        .map(([key, entry]) => (
                        <div key={key} style={{ display: 'flex', gap: '0.4rem', alignItems: 'baseline' }}>
                          <span style={{ color: '#ccc' }}>-</span>
                          <span>{entry}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {isProcessing && <p style={{ color: '#666', fontStyle: 'italic' }}>Extracting...</p>}
        {!extraction && !isProcessing && <p style={{ color: '#aaa' }}>No extraction yet. Use the chat to get started.</p>}

        {extraction && renderSections(extraction)}
      </div>

      {/* Floating save bar */}
      {(isDirty || saveStatus === 'saving' || saveStatus === 'saved' || saveStatus === 'error') && (
        <div style={{
          position: 'fixed', bottom: '1.5rem', left: '50%', transform: 'translateX(-50%)',
          display: 'flex', alignItems: 'center', gap: '0.75rem',
          padding: '0.6rem 1.25rem', background: '#1a1a1a', borderRadius: '10px',
          boxShadow: '0 4px 20px rgba(0,0,0,0.25)', zIndex: 999,
          animation: 'slideUp 0.2s ease-out',
        }}>
          {saveStatus === 'saving' && (
            <span style={{ fontSize: '0.82rem', color: '#aaa' }}>Saving...</span>
          )}
          {saveStatus === 'saved' && (
            <span style={{ fontSize: '0.82rem', color: '#6dd67c' }}>Saved</span>
          )}
          {saveStatus === 'error' && (
            <span style={{ fontSize: '0.82rem', color: '#ff6b6b' }}>Save failed</span>
          )}
          {isDirty && saveStatus !== 'saving' && (
            <>
              <span style={{ fontSize: '0.82rem', color: '#ccc' }}>Unsaved changes</span>
              <button
                onClick={handleDiscard}
                style={{ padding: '0.35rem 0.9rem', fontSize: '0.8rem', background: 'transparent', color: '#aaa', border: '1px solid #555', borderRadius: '6px', cursor: 'pointer', transition: 'all 0.15s' }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = '#888'; e.currentTarget.style.color = '#fff'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = '#555'; e.currentTarget.style.color = '#aaa'; }}
              >
                Discard
              </button>
              <button
                onClick={handleSave}
                style={{ padding: '0.35rem 0.9rem', fontSize: '0.8rem', background: '#fff', color: '#1a1a1a', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600, transition: 'all 0.15s' }}
                onMouseEnter={e => (e.currentTarget.style.background = '#e0e0e0')}
                onMouseLeave={e => (e.currentTarget.style.background = '#fff')}
              >
                Save
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Shared styles
const sectionHeader: React.CSSProperties = { margin: '0 0 0.5rem', color: '#777', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 };
const card: React.CSSProperties = { background: '#fafbfc', padding: '0.75rem', borderRadius: '6px', border: '1px solid #e8eaed' };
const fieldLabel: React.CSSProperties = { display: 'flex', flexDirection: 'column', fontSize: '0.7rem', color: '#999', textTransform: 'capitalize', flex: '1 1 120px' };
const fieldInput: React.CSSProperties = { marginTop: '3px', padding: '0.4rem 0.5rem', border: '1px solid #e0e0e0', borderRadius: '5px', fontSize: '0.85rem', background: '#fff', boxSizing: 'border-box', outline: 'none', transition: 'border-color 0.15s' };
const thStyle: React.CSSProperties = { padding: '0.5rem 0.75rem', textAlign: 'left', borderBottom: '2px solid #e8eaed', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#888', fontWeight: 600, background: '#fafbfc', whiteSpace: 'nowrap' };
const tdStyle: React.CSSProperties = { padding: '0.3rem 0.5rem', borderBottom: '1px solid #f0f0f0' };
const cellTextarea: React.CSSProperties = { width: '100%', padding: '0.35rem 0.5rem', border: '1px solid transparent', borderRadius: '4px', fontSize: '0.85rem', background: 'transparent', boxSizing: 'border-box', outline: 'none', transition: 'border-color 0.15s, background 0.15s', resize: 'none', overflow: 'hidden', fontFamily: 'inherit', lineHeight: '1.4', whiteSpace: 'pre-wrap', wordBreak: 'break-word' };
const resizeHandle: React.CSSProperties = { position: 'absolute', right: 0, top: 0, bottom: 0, width: '5px', cursor: 'col-resize', background: 'transparent', transition: 'background 0.15s' };
const addRowBtn: React.CSSProperties = { padding: '0.3rem 0.75rem', background: '#fff', border: '1px solid #dfe3e8', borderRadius: '6px', cursor: 'pointer', fontSize: '0.78rem', color: '#555', transition: 'background 0.15s' };
const filterTagStyle: React.CSSProperties = { padding: '0.2rem 0.6rem', borderRadius: '999px', fontSize: '0.72rem', cursor: 'pointer', transition: 'all 0.15s', fontWeight: 500 };
const activityHeading: React.CSSProperties = { margin: '0 0 0.3rem', color: '#777', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 };

interface ThreadInfo {
  id: string;
  title?: string;
  updatedAt: string;
}

export function CopilotDemoPage() {
  const [ticketId, setTicketId] = useState<string>('');
  const [initialExtraction, setInitialExtraction] = useState<ExtractionResult | null>(null);
  const [threads, setThreads] = useState<ThreadInfo[]>([]);
  const [newTicketInput, setNewTicketInput] = useState('');
  const [showNewInput, setShowNewInput] = useState(false);

  // Fetch thread list on mount
  useEffect(() => {
    fetch(`${API_BASE}/threads`)
      .then(r => r.json())
      .then((data: { threads: ThreadInfo[] }) => setThreads(data.threads ?? []))
      .catch(() => {});
  }, []);

  // Load extraction state when ticket changes
  const selectThread = async (id: string) => {
    if (!id) return;
    setShowNewInput(false);
    let extraction: ExtractionResult | null = null;
    try {
      const res = await fetch(`${API_BASE}/threads/${encodeURIComponent(id)}/state`);
      const data = await res.json();
      extraction = data.extractionState ?? null;
    } catch { /* ignore */ }
    setInitialExtraction(extraction);
    setTicketId(id);
  };

  const handleNewThread = () => {
    const id = newTicketInput.trim();
    if (!id) return;
    setNewTicketInput('');
    setShowNewInput(false);
    setInitialExtraction(null);
    setTicketId(id);
    // Add to thread list optimistically
    if (!threads.find(t => t.id === id)) {
      setThreads(prev => [{ id, updatedAt: new Date().toISOString() }, ...prev]);
    }
  };

  const handleNewChat = () => {
    setShowNewInput(true);
  };

  // No ticket selected yet — show thread picker
  if (!ticketId) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#eef1f5' }}>
        <div style={{ background: '#fff', padding: '2rem', borderRadius: '12px', border: '1px solid #dfe3e8', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', width: '400px' }}>
          <h2 style={{ margin: '0 0 1rem', fontSize: '1.1rem', color: '#1a1a1a', textAlign: 'center' }}>Select a Ticket</h2>

          {threads.length > 0 && (
            <div style={{ marginBottom: '1rem' }}>
              {threads.map(t => (
                <button
                  key={t.id}
                  onClick={() => selectThread(t.id)}
                  style={{ display: 'block', width: '100%', padding: '0.5rem 0.75rem', marginBottom: '0.4rem', background: '#fafbfc', border: '1px solid #e8eaed', borderRadius: '6px', cursor: 'pointer', textAlign: 'left', fontSize: '0.85rem', color: '#333', transition: 'background 0.15s' }}
                  onMouseEnter={e => (e.currentTarget.style.background = '#f0f2f5')}
                  onMouseLeave={e => (e.currentTarget.style.background = '#fafbfc')}
                >
                  <span style={{ fontWeight: 600 }}>{t.id}</span>
                  {t.title && <span style={{ color: '#888', marginLeft: '0.5rem' }}>- {t.title}</span>}
                </button>
              ))}
            </div>
          )}

          <div style={{ borderTop: threads.length ? '1px solid #e8eaed' : 'none', paddingTop: threads.length ? '1rem' : 0 }}>
            <p style={{ margin: '0 0 0.5rem', fontSize: '0.8rem', color: '#888' }}>Or start a new ticket:</p>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                value={newTicketInput}
                onChange={e => setNewTicketInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleNewThread()}
                placeholder="e.g. TICKET-1234"
                autoFocus
                style={{ flex: 1, padding: '0.5rem 0.75rem', border: '1px solid #dfe3e8', borderRadius: '6px', fontSize: '0.9rem', outline: 'none' }}
              />
              <button
                onClick={handleNewThread}
                disabled={!newTicketInput.trim()}
                style={{ padding: '0.5rem 1rem', background: newTicketInput.trim() ? '#1a1a1a' : '#ccc', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '0.85rem', cursor: newTicketInput.trim() ? 'pointer' : 'default' }}
              >
                Go
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <CopilotKit
      key={ticketId}
      runtimeUrl={`${API_BASE}/copilot`}
      agent="masterAgent"
      threadId={ticketId}
    >
      <DemoContent ticketId={ticketId} onNewChat={handleNewChat} initialExtraction={initialExtraction} />
      {/* Thread switcher overlay */}
      {showNewInput && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }} onClick={() => setShowNewInput(false)}>
          <div style={{ background: '#fff', padding: '1.5rem', borderRadius: '10px', width: '380px', boxShadow: '0 4px 16px rgba(0,0,0,0.15)' }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1rem', color: '#1a1a1a' }}>Switch Thread</h3>

            {threads.length > 0 && (
              <div style={{ maxHeight: '200px', overflowY: 'auto', marginBottom: '0.75rem' }}>
                {threads.map(t => (
                  <button
                    key={t.id}
                    onClick={() => selectThread(t.id)}
                    style={{ display: 'block', width: '100%', padding: '0.4rem 0.6rem', marginBottom: '0.3rem', background: t.id === ticketId ? '#e8eaed' : '#fafbfc', border: '1px solid #e8eaed', borderRadius: '5px', cursor: 'pointer', textAlign: 'left', fontSize: '0.82rem', color: '#333' }}
                  >
                    {t.id}{t.title ? ` - ${t.title}` : ''}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input
                value={newTicketInput}
                onChange={e => setNewTicketInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleNewThread()}
                placeholder="New ticket ID..."
                autoFocus
                style={{ flex: 1, padding: '0.4rem 0.6rem', border: '1px solid #dfe3e8', borderRadius: '5px', fontSize: '0.85rem', outline: 'none' }}
              />
              <button
                onClick={handleNewThread}
                disabled={!newTicketInput.trim()}
                style={{ padding: '0.4rem 0.8rem', background: newTicketInput.trim() ? '#1a1a1a' : '#ccc', color: '#fff', border: 'none', borderRadius: '5px', fontSize: '0.82rem', cursor: newTicketInput.trim() ? 'pointer' : 'default' }}
              >
                Go
              </button>
            </div>
          </div>
        </div>
      )}
    </CopilotKit>
  );
}
