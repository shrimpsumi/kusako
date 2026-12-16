import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import Database from 'better-sqlite3';

import { env } from './env.js';
import { logger } from './logger.js';

const DB_PATH = resolve(process.cwd(), env.dbPath);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, key)
);

CREATE TABLE IF NOT EXISTS bot_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS autoresponders (
  guild_id TEXT NOT NULL,
  trigger TEXT NOT NULL,
  trigger_key TEXT NOT NULL,
  match_mode TEXT NOT NULL DEFAULT 'exact',
  response TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, trigger_key)
);

CREATE TABLE IF NOT EXISTS event_replies (
  guild_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  response TEXT,
  channel_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, kind)
);

CREATE TABLE IF NOT EXISTS level_replies (
  guild_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  response TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, level)
);

CREATE TABLE IF NOT EXISTS button_responders (
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  response TEXT NOT NULL,
  label TEXT,
  emoji TEXT,
  style TEXT,
  limit_mode TEXT,
  invoker_only INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, name_key)
);

CREATE TABLE IF NOT EXISTS button_clicks (
  guild_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  button_key TEXT NOT NULL,
  clicked_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id, button_key)
);

CREATE TABLE IF NOT EXISTS cooldowns (
  guild_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, scope, user_id)
);

CREATE TABLE IF NOT EXISTS scheduled_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT,
  kind TEXT NOT NULL,
  channel_id TEXT,
  run_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_run_at
  ON scheduled_tasks (run_at);

CREATE TABLE IF NOT EXISTS scheduled_templates (
  guild_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  channel_id TEXT NOT NULL,
  response TEXT NOT NULL,
  repeat_kind TEXT NOT NULL,
  weekday INTEGER,
  minute_of_day INTEGER,
  interval_seconds INTEGER,
  anchor_at INTEGER,
  next_run INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'active',
  author_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, id)
);

CREATE INDEX IF NOT EXISTS idx_scheduled_templates_due
  ON scheduled_templates (state, next_run);

CREATE TABLE IF NOT EXISTS sticky_messages (
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  response TEXT NOT NULL,
  every_n_messages INTEGER NOT NULL,
  min_seconds INTEGER NOT NULL,
  last_message_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, channel_id)
);

CREATE TABLE IF NOT EXISTS auto_threads (
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  response TEXT NOT NULL,
  slowmode_seconds INTEGER NOT NULL,
  close_button INTEGER NOT NULL DEFAULT 0,
  lock_on_close INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, channel_id)
);

CREATE TABLE IF NOT EXISTS role_menus (
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  placeholder TEXT,
  style TEXT NOT NULL DEFAULT 'dropdown',
  mode TEXT NOT NULL DEFAULT 'multi',
  color TEXT,
  roles TEXT NOT NULL DEFAULT '[]',
  show_clear INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, name_key)
);

CREATE TABLE IF NOT EXISTS ticket_types (
  guild_id TEXT NOT NULL,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  emoji TEXT,
  style TEXT,
  role_ids TEXT NOT NULL DEFAULT '[]',
  greeting TEXT,
  cooldown_seconds INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, key)
);

CREATE TABLE IF NOT EXISTS tickets (
  guild_id TEXT NOT NULL,
  type_key TEXT NOT NULL,
  number INTEGER NOT NULL,
  channel_id TEXT,
  opener_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'opening',
  opened_at INTEGER NOT NULL,
  closed_at INTEGER,
  PRIMARY KEY (guild_id, type_key, number)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_channel
  ON tickets (channel_id);

CREATE INDEX IF NOT EXISTS idx_tickets_opener
  ON tickets (guild_id, type_key, opener_id, state);

CREATE TABLE IF NOT EXISTS embeds (
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, name_key)
);

CREATE TABLE IF NOT EXISTS items (
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  description TEXT,
  emoji TEXT,
  use_reply TEXT,
  giftable INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, name_key)
);

CREATE TABLE IF NOT EXISTS inventories (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  item_key TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, item_key),
  FOREIGN KEY (guild_id, item_key)
    REFERENCES items (guild_id, name_key)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_inventories_item
  ON inventories (guild_id, item_key);

CREATE TABLE IF NOT EXISTS shop_listings (
  guild_id TEXT NOT NULL,
  item_key TEXT NOT NULL,
  price INTEGER NOT NULL,
  stock INTEGER,
  required_role_id TEXT,
  purchase_limit INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, item_key),
  FOREIGN KEY (guild_id, item_key)
    REFERENCES items (guild_id, name_key)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS shop_purchases (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  item_key TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, item_key),
  FOREIGN KEY (guild_id, item_key)
    REFERENCES items (guild_id, name_key)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS balances (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  balance INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_balances_board
  ON balances (guild_id, balance DESC, updated_at);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_guild_user
  ON transactions (guild_id, user_id, created_at);

CREATE TABLE IF NOT EXISTS member_xp (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  xp INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_member_xp_board
  ON member_xp (guild_id, xp DESC, updated_at);

CREATE TABLE IF NOT EXISTS boosters (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  premium_since INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS birthdays (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  month INTEGER NOT NULL,
  day INTEGER NOT NULL,
  timezone TEXT,
  last_fired_year INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_birthdays_day
  ON birthdays (month, day);

CREATE TABLE IF NOT EXISTS global_balances (
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL,
  balance INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, currency)
);

CREATE TABLE IF NOT EXISTS global_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL,
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_global_transactions_user
  ON global_transactions (user_id, currency);
`;

let instance: Database.Database | null = null;

function hasColumn(
  database: Database.Database,
  table: string,
  column: string,
): boolean {
  const rows = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;

  return rows.some((row) => row.name === column);
}

function hasTable(database: Database.Database, table: string): boolean {
  return (
    database
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table) !== undefined
  );
}

function migrate(database: Database.Database): void {
  if (!hasColumn(database, 'role_menus', 'show_clear')) {
    database.exec(
      'ALTER TABLE role_menus ADD COLUMN show_clear INTEGER NOT NULL DEFAULT 1',
    );
    logger.info('migrated: role_menus.show_clear');
  }

  if (!hasColumn(database, 'shop_listings', 'purchase_limit')) {
    database.exec(
      'ALTER TABLE shop_listings ADD COLUMN purchase_limit INTEGER',
    );
    logger.info('migrated: shop_listings.purchase_limit');
  }

  if (hasTable(database, 'game_stats')) {
    database.exec('DROP TABLE game_stats');
    logger.info('migrated: dropped game_stats');
  }

  if (hasColumn(database, 'birthdays', 'year')) {
    database.exec('ALTER TABLE birthdays DROP COLUMN year');
    logger.info('migrated: dropped birthdays.year');
  }

  if (hasColumn(database, 'auto_threads', 'archive_minutes')) {
    database.exec('ALTER TABLE auto_threads DROP COLUMN archive_minutes');
    logger.info('migrated: dropped auto_threads.archive_minutes');
  }

  const gambling = database
    .prepare("DELETE FROM guild_settings WHERE key LIKE 'gambling.%'")
    .run();
  if (gambling.changes > 0) {
    logger.info(
      { rows: gambling.changes },
      'migrated: removed gambling settings',
    );
  }
}

export function db(): Database.Database {
  if (instance) return instance;

  mkdirSync(dirname(DB_PATH), { recursive: true });
  instance = new Database(DB_PATH);
  instance.pragma('journal_mode = WAL');
  instance.pragma('foreign_keys = ON');
  instance.exec(SCHEMA);
  migrate(instance);

  logger.debug({ path: DB_PATH }, 'sqlite opened');
  return instance;
}

export function closeDb(): void {
  if (!instance) return;
  instance.close();
  instance = null;
}
