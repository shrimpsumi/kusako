import { db } from '../../db.js';
import { getItem, modifyInventory, type Item } from './store.js';
import { getBalance, modifyBalance } from '../economy/guild.js';

export interface Listing {
  guildId: string;
  itemKey: string;
  price: number;
  stock: number | null;
  requiredRoleId: string | null;
  limit: number | null;
  createdAt: number;
  updatedAt: number;
}

export type ListingTerms = Pick<
  Listing,
  'price' | 'stock' | 'requiredRoleId' | 'limit'
>;

export interface ShopEntry {
  item: Item;
  listing: Listing;
}

export type PurchaseRefusal =
  | { ok: false; reason: 'sold-out' }
  | { ok: false; reason: 'limit'; limit: number; bought: number }
  | { ok: false; reason: 'low-stock'; stock: number }
  | { ok: false; reason: 'poor'; total: number; balance: number };

export type PurchaseResult =
  | { ok: true; item: Item; total: number; remainingStock: number | null }
  | { ok: false; reason: 'no-listing' }
  | PurchaseRefusal;

interface ListingRow {
  guild_id: string;
  item_key: string;
  price: number;
  stock: number | null;
  required_role_id: string | null;
  purchase_limit: number | null;
  created_at: number;
  updated_at: number;
}

function toListing(row: ListingRow): Listing {
  return {
    guildId: row.guild_id,
    itemKey: row.item_key,
    price: row.price,
    stock: row.stock,
    requiredRoleId: row.required_role_id,
    limit: row.purchase_limit,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function key(name: string): string {
  return name.trim().toLowerCase();
}

export function getListing(guildId: string, itemName: string): Listing | null {
  const row = db()
    .prepare('SELECT * FROM shop_listings WHERE guild_id = ? AND item_key = ?')
    .get(guildId, key(itemName)) as ListingRow | undefined;

  return row ? toListing(row) : null;
}

export function listShop(guildId: string): ShopEntry[] {
  const rows = db()
    .prepare(
      `SELECT l.*, i.name AS i_name, i.description AS i_description,
              i.emoji AS i_emoji, i.use_reply AS i_use_reply,
              i.giftable AS i_giftable, i.created_at AS i_created_at,
              i.updated_at AS i_updated_at
       FROM shop_listings l
       JOIN items i ON i.guild_id = l.guild_id AND i.name_key = l.item_key
       WHERE l.guild_id = ?
       ORDER BY l.item_key`,
    )
    .all(guildId) as Array<
    ListingRow & {
      i_name: string;
      i_description: string | null;
      i_emoji: string | null;
      i_use_reply: string | null;
      i_giftable: number;
      i_created_at: number;
      i_updated_at: number;
    }
  >;

  return rows.map((row) => ({
    listing: toListing(row),
    item: {
      guildId: row.guild_id,
      name: row.i_name,
      nameKey: row.item_key,
      description: row.i_description,
      emoji: row.i_emoji,
      useReply: row.i_use_reply,
      giftable: row.i_giftable === 1,
      createdAt: row.i_created_at,
      updatedAt: row.i_updated_at,
    },
  }));
}

export function createListing(
  guildId: string,
  itemName: string,
  terms: ListingTerms,
): Listing | null {
  if (!getItem(guildId, itemName)) return null;

  const now = Date.now();
  const result = db()
    .prepare(
      `INSERT INTO shop_listings
        (guild_id, item_key, price, stock, required_role_id, purchase_limit,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (guild_id, item_key) DO NOTHING`,
    )
    .run(
      guildId,
      key(itemName),
      terms.price,
      terms.stock,
      terms.requiredRoleId,
      terms.limit,
      now,
      now,
    );

  return result.changes > 0 ? getListing(guildId, itemName) : null;
}

export function editListing(
  guildId: string,
  itemName: string,
  edit: Partial<ListingTerms>,
): Listing | null {
  const existing = getListing(guildId, itemName);
  if (!existing) return null;

  const next = { ...existing, ...edit };
  db()
    .prepare(
      `UPDATE shop_listings
       SET price = ?, stock = ?, required_role_id = ?, purchase_limit = ?,
         updated_at = ?
       WHERE guild_id = ? AND item_key = ?`,
    )
    .run(
      next.price,
      next.stock,
      next.requiredRoleId,
      next.limit,
      Date.now(),
      guildId,
      existing.itemKey,
    );

  return getListing(guildId, itemName);
}

export function removeListing(guildId: string, itemName: string): boolean {
  const result = db()
    .prepare('DELETE FROM shop_listings WHERE guild_id = ? AND item_key = ?')
    .run(guildId, key(itemName));

  return result.changes > 0;
}

export function checkPurchase(
  listing: Pick<Listing, 'price' | 'stock' | 'limit'>,
  amount: number,
  bought: number,
  balance: number,
): { ok: true; total: number } | PurchaseRefusal {
  const { price, stock, limit } = listing;
  const total = price * amount;

  if (stock !== null && stock <= 0) return { ok: false, reason: 'sold-out' };
  if (limit !== null && bought + amount > limit) {
    return { ok: false, reason: 'limit', limit, bought };
  }
  if (stock !== null && amount > stock) {
    return { ok: false, reason: 'low-stock', stock };
  }
  if (total > balance) return { ok: false, reason: 'poor', total, balance };

  return { ok: true, total };
}

export function getPurchased(
  guildId: string,
  userId: string,
  itemName: string,
): number {
  const row = db()
    .prepare(
      `SELECT quantity FROM shop_purchases
       WHERE guild_id = ? AND user_id = ? AND item_key = ?`,
    )
    .get(guildId, userId, key(itemName)) as { quantity: number } | undefined;

  return row ? row.quantity : 0;
}

export function purchase(
  guildId: string,
  userId: string,
  itemName: string,
  amount = 1,
): PurchaseResult {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    throw new RangeError('purchase amount must be a positive whole number');
  }

  const run = db().transaction((): PurchaseResult => {
    const listing = getListing(guildId, itemName);
    const item = getItem(guildId, itemName);
    if (!listing || !item) return { ok: false, reason: 'no-listing' };

    const check = checkPurchase(
      listing,
      amount,
      getPurchased(guildId, userId, itemName),
      getBalance(guildId, userId),
    );
    if (!check.ok) return check;

    const { total } = check;
    const paid = modifyBalance(guildId, userId, -total, `shop ${item.nameKey}`);
    const given = modifyInventory(guildId, userId, itemName, amount);
    if (!paid.ok || !given.ok) throw new Error('shop purchase failed');

    const now = Date.now();
    db()
      .prepare(
        `INSERT INTO shop_purchases
          (guild_id, user_id, item_key, quantity, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, user_id, item_key)
         DO UPDATE SET quantity = quantity + excluded.quantity,
           updated_at = excluded.updated_at`,
      )
      .run(guildId, userId, item.nameKey, amount, now);

    let remainingStock: number | null = null;
    if (listing.stock !== null) {
      remainingStock = listing.stock - amount;
      db()
        .prepare(
          `UPDATE shop_listings SET stock = ?, updated_at = ?
           WHERE guild_id = ? AND item_key = ?`,
        )
        .run(remainingStock, now, guildId, listing.itemKey);
    }

    return { ok: true, item, total, remainingStock };
  });

  return run();
}
