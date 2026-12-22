export const moveScheduleCategory = (db: D1Database, from: string, into: string) =>
  db.prepare("UPDATE schedule_entries SET category_id = ? WHERE category_id = ?").bind(into, from);
