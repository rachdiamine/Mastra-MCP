/**
 * Templates + Locations — DB-backed CRUD.
 * Admin fetches from Zoho Books, stores here. Review page reads from here.
 */
import { getDb } from './db.js';

// ============================================================================
// TEMPLATES
// ============================================================================

export interface Template {
  templateId: string;
  templateName: string;
  templateType: string;
  module: string;
  locationTag: string;
}

export async function loadTemplates(module?: string): Promise<Template[]> {
  const db = await getDb();
  let sql = 'SELECT * FROM templates';
  const args: any[] = [];
  if (module) {
    sql += ' WHERE module = ?';
    args.push(module);
  }
  sql += ' ORDER BY module, template_name';
  const result = await db.execute({ sql, args });
  return result.rows.map(rowToTemplate);
}

export async function getTemplateCount(): Promise<number> {
  const db = await getDb();
  const result = await db.execute('SELECT COUNT(*) as cnt FROM templates');
  return Number(result.rows[0]?.cnt ?? 0);
}

export async function getTemplatePreview(limit = 50): Promise<Template[]> {
  const db = await getDb();
  const result = await db.execute({
    sql: 'SELECT * FROM templates ORDER BY module, template_name LIMIT ?',
    args: [limit],
  });
  return result.rows.map(rowToTemplate);
}

/** Upsert templates — preserves existing location_tag values. */
export async function upsertTemplates(templates: Array<{
  templateId: string;
  templateName: string;
  templateType: string;
  module: string;
}>): Promise<void> {
  const db = await getDb();
  for (const t of templates) {
    await db.execute({
      sql: `INSERT INTO templates (template_id, template_name, template_type, module, location_tag)
            VALUES (?, ?, ?, ?, '')
            ON CONFLICT(template_id) DO UPDATE SET
              template_name = excluded.template_name,
              template_type = excluded.template_type,
              module = excluded.module`,
      args: [t.templateId, t.templateName, t.templateType, t.module],
    });
  }
  console.log(`[templates] Upserted ${templates.length} templates`);
}

export async function updateTemplateLocationTag(templateId: string, locationTag: string): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: 'UPDATE templates SET location_tag = ? WHERE template_id = ?',
    args: [locationTag, templateId],
  });
  console.log(`[templates] Updated location_tag for ${templateId}: "${locationTag}"`);
}

function rowToTemplate(row: any): Template {
  return {
    templateId: row.template_id || '',
    templateName: row.template_name || '',
    templateType: row.template_type || 'standard',
    module: row.module || '',
    locationTag: row.location_tag || '',
  };
}

// ============================================================================
// LOCATIONS
// ============================================================================

export interface Location {
  locationId: string;
  locationName: string;
  status: string;
  locationTag: string;
}

export async function loadLocations(): Promise<Location[]> {
  const db = await getDb();
  const result = await db.execute('SELECT * FROM locations ORDER BY location_name');
  return result.rows.map(rowToLocation);
}

export async function getLocationCount(): Promise<number> {
  const db = await getDb();
  const result = await db.execute('SELECT COUNT(*) as cnt FROM locations');
  return Number(result.rows[0]?.cnt ?? 0);
}

export async function getLocationPreview(limit = 50): Promise<Location[]> {
  const db = await getDb();
  const result = await db.execute({
    sql: 'SELECT * FROM locations ORDER BY location_name LIMIT ?',
    args: [limit],
  });
  return result.rows.map(rowToLocation);
}

/** Upsert locations — preserves existing location_tag values. */
export async function upsertLocations(locations: Array<{
  locationId: string;
  locationName: string;
  status: string;
}>): Promise<void> {
  const db = await getDb();
  for (const l of locations) {
    await db.execute({
      sql: `INSERT INTO locations (location_id, location_name, status, location_tag)
            VALUES (?, ?, ?, '')
            ON CONFLICT(location_id) DO UPDATE SET
              location_name = excluded.location_name,
              status = excluded.status`,
      args: [l.locationId, l.locationName, l.status],
    });
  }
  console.log(`[locations] Upserted ${locations.length} locations`);
}

export async function updateLocationLocationTag(locationId: string, locationTag: string): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: 'UPDATE locations SET location_tag = ? WHERE location_id = ?',
    args: [locationTag, locationId],
  });
  console.log(`[locations] Updated location_tag for ${locationId}: "${locationTag}"`);
}

/** Add a single location manually (admin). Auto-generates ID. */
export async function addLocation(locationName: string, locationTag: string): Promise<string> {
  const db = await getDb();
  const locationId = crypto.randomUUID().slice(0, 12);
  await db.execute({
    sql: 'INSERT INTO locations (location_id, location_name, status, location_tag) VALUES (?, ?, ?, ?)',
    args: [locationId, locationName, 'active', locationTag],
  });
  console.log(`[locations] Added location "${locationName}" (${locationId}) tag="${locationTag}"`);
  return locationId;
}

/** Delete a location by ID. */
export async function deleteLocation(locationId: string): Promise<void> {
  const db = await getDb();
  await db.execute({ sql: 'DELETE FROM locations WHERE location_id = ?', args: [locationId] });
  console.log(`[locations] Deleted location ${locationId}`);
}

function rowToLocation(row: any): Location {
  return {
    locationId: row.location_id || '',
    locationName: row.location_name || '',
    status: row.status || 'active',
    locationTag: row.location_tag || '',
  };
}
