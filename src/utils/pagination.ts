import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type EmbedBuilder,
} from 'discord.js';

import { EMBED_LIMITS } from '../services/embeds/store.js';

export const MAX_PAGE_LINES = 36;

export interface Page {
  description: string;
  index: number;
  total: number;
}

function lineCount(text: string): number {
  return text.split('\n').length;
}

export function clampPage(page: number, total: number): number {
  const requested = Number.isFinite(page) ? Math.trunc(page) : 0;
  return Math.min(Math.max(requested, 0), total - 1);
}

export function slicePage<T>(items: T[], page: number, size: number) {
  const total = Math.max(1, Math.ceil(items.length / size));
  const index = clampPage(page, total);

  return {
    items: items.slice(index * size, (index + 1) * size),
    index,
    total,
  };
}

export function paginate(
  blocks: string[],
  header: string | null,
  hint: string | null,
  page: number,
  separator = '\n\n',
): Page {
  const frame = [header, hint].filter((part) => part !== null);
  const budget = EMBED_LIMITS.description - frame.join('\n\n').length;

  const frameLines =
    (header !== null ? lineCount(header) + 1 : 0) +
    (hint !== null ? lineCount(hint) + 1 : 0);
  const lineBudget = MAX_PAGE_LINES - frameLines;
  const gapLines = separator.split('\n').length - 2;

  const pages: string[][] = [];
  let current: string[] = [];
  let used = 0;
  let usedLines = 0;

  for (const block of blocks) {
    const cost = block.length + separator.length;
    const blockLines = lineCount(block);
    if (
      current.length > 0 &&
      (used + cost > budget || usedLines + gapLines + blockLines > lineBudget)
    ) {
      pages.push(current);
      current = [];
      used = 0;
      usedLines = 0;
    }
    current.push(block);
    used += cost;
    usedLines += blockLines + (current.length > 1 ? gapLines : 0);
  }
  if (current.length > 0) pages.push(current);
  if (pages.length === 0) pages.push([]);

  const total = pages.length;
  const index = clampPage(page, total);
  const body = pages[index]!.join(separator);
  const description = [header, body || null, hint]
    .filter((part) => part !== null)
    .join('\n\n');

  return { description, index, total };
}

type PagePosition = Pick<Page, 'index' | 'total'>;

export function pageRow(
  listKey: string,
  page: PagePosition,
): ActionRowBuilder<ButtonBuilder> | null {
  if (page.total <= 1) return null;

  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`page:${listKey}:${page.index - 1}`)
      .setLabel('←')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page.index === 0),
    new ButtonBuilder()
      .setCustomId(`page:${listKey}:${page.index + 1}`)
      .setLabel('→')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page.index === page.total - 1),
  );
}

export function pageFooter(page: PagePosition): string {
  return `page ${page.index + 1} of ${page.total}`;
}

export function applyPage(embed: EmbedBuilder, listKey: string, page: Page) {
  embed.setDescription(page.description).setFooter({
    text: pageFooter(page),
  });

  const row = pageRow(listKey, page);
  return row ? [row] : [];
}
