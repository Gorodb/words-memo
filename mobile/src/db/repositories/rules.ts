import type { Scalar } from '@op-engineering/op-sqlite';
import type { ID, Rule, RuleImage, RuleInput } from '../../domain/types';
import { createId } from '../../utils/id';
import { notifyChanged } from '../changes';
import { getDb } from '../database';

type Row = Record<string, Scalar>;

/** `images_json` → images; anything unreadable counts as none. */
export function parseRuleImages(json: Scalar): RuleImage[] {
  try {
    const value = JSON.parse((json as string | null) ?? '[]');
    return Array.isArray(value)
      ? value
          .filter(i => typeof i?.id === 'string' && i.id !== '')
          .map(i => ({
            id: i.id as string,
            width: Number(i.width) || 0,
            height: Number(i.height) || 0,
          }))
      : [];
  } catch {
    return [];
  }
}

function toRule(row: Row): Rule {
  return {
    id: row.id as string,
    setId: row.set_id as string,
    languageCode: row.language_code as string,
    title: (row.title as string | null) ?? '',
    text: row.text as string,
    images: parseRuleImages(row.images_json),
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
  };
}

/** Rules of a set in the order they were added (they read like a textbook). */
export async function listRules(setId: ID): Promise<Rule[]> {
  const { rows } = await getDb().execute(
    'SELECT * FROM rules WHERE set_id = ? ORDER BY created_at, rowid',
    [setId],
  );
  return rows.map(toRule);
}

/** The rule inherits the language of its set. */
export async function createRule(setId: ID, input: RuleInput): Promise<Rule> {
  const db = getDb();
  const { rows } = await db.execute(
    'SELECT language_code FROM sets WHERE id = ?',
    [setId],
  );
  if (!rows[0]) {
    throw new Error(`Set ${setId} not found`);
  }
  const now = Date.now();
  const rule: Rule = {
    id: createId(),
    setId,
    languageCode: rows[0].language_code as string,
    title: input.title.trim(),
    text: input.text.trim(),
    images: input.images ?? [],
    createdAt: now,
    updatedAt: now,
  };
  await db.execute(
    `INSERT INTO rules (id, set_id, language_code, title, text, images_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      rule.id,
      setId,
      rule.languageCode,
      rule.title,
      rule.text,
      JSON.stringify(rule.images),
      now,
      now,
    ],
  );
  notifyChanged('rules');
  return rule;
}

/** Without `input.images`, the current images stay. */
export async function updateRule(id: ID, input: RuleInput): Promise<void> {
  await getDb().execute(
    `UPDATE rules SET title = ?, text = ?, images_json = COALESCE(?, images_json),
       updated_at = ? WHERE id = ?`,
    [
      input.title.trim(),
      input.text.trim(),
      input.images ? JSON.stringify(input.images) : null,
      Date.now(),
      id,
    ],
  );
  notifyChanged('rules');
}

export async function deleteRule(id: ID): Promise<void> {
  await getDb().execute('DELETE FROM rules WHERE id = ?', [id]);
  notifyChanged('rules');
}

/** Ids of every image some rule lists (to sync and to clean up files). */
export async function listRuleImageIds(): Promise<string[]> {
  const { rows } = await getDb().execute(
    `SELECT DISTINCT json_extract(value, '$.id') AS id
     FROM rules, json_each(rules.images_json)
     WHERE json_valid(rules.images_json)`,
  );
  return rows
    .map(r => r.id)
    .filter((id): id is string => typeof id === 'string' && id !== '');
}
