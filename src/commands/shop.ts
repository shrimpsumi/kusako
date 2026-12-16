import {
  SlashCommandBuilder,
  inlineCode,
  type AutocompleteInteraction,
  type Guild,
} from 'discord.js';

import type { SlashCommand } from '../client.js';
import {
  listShop,
  getPurchased,
  type Listing,
} from '../services/items/shop.js';
import { getCurrency } from '../services/economy/guild.js';
import { paginate, applyPage } from '../utils/pagination.js';
import { registerPage } from '../services/pageRegistry.js';
import { serverEmbed, NO_DMS } from '../utils/style.js';
import { commandMention } from '../utils/commandMentions.js';

export function notForSaleEmbed(guild: Guild, name: string) {
  return serverEmbed(guild).setDescription(
    `## ${inlineCode(name)} isn't for sale !\nsee what is with ${commandMention('/shop')}`,
  );
}

function termsLine(listing: Listing, bought: number): string {
  const { stock, limit, requiredRoleId } = listing;

  if (stock !== null && stock <= 0) return 'sold out :c';
  if (limit !== null && bought >= limit) {
    return limit === 1
      ? 'you already bought this one !'
      : `you already bought all ${limit} !`;
  }

  return [
    stock === null ? 'unlimited stock' : `${stock} left`,
    requiredRoleId ? `<@&${requiredRoleId}> only` : null,
    limit !== null ? `${limit} per person` : null,
    limit !== null && bought > 0 ? `you've bought ${bought}` : null,
  ]
    .filter((part) => part !== null)
    .join(' :: ');
}

function shopPage(guild: Guild, userId: string, page: number) {
  const entries = listShop(guild.id);

  if (entries.length === 0) {
    const embed = serverEmbed(guild)
      .setTitle('oh no... the shop is empty !')
      .setDescription(
        `the shelves are all empty,, sako has nothing to sell to you!\n\n-# admins can add items with ${inlineCode('/modifyshop add')}`,
      );

    return { embeds: [embed], components: [] };
  }

  const currency = getCurrency(guild.id);
  const hint = `-# use ${inlineCode('/buy <item>')} to pick something up !`;

  const blocks = entries.map(({ item, listing }) => {
    const soldOut = listing.stock !== null && listing.stock <= 0;
    const name = soldOut ? `~~${item.name}~~` : `**${item.name}**`;

    const lines = [
      `${item.emoji ?? '\u{1F4E6}'}⠀⠀${name}⠀⠀${currency.emoji} \`${listing.price.toLocaleString('en-US')}\``,
    ];
    if (item.description) lines.push(`> ${item.description}`);
    lines.push(
      `> ${termsLine(listing, getPurchased(guild.id, userId, item.name))}`,
    );

    return lines.join('\n');
  });

  const current = paginate(blocks, null, hint, page);
  const embed = serverEmbed(guild);
  const components = applyPage(embed, `shop:${userId}`, current);

  return { embeds: [embed], components };
}

registerPage('shop', shopPage);

export async function respondWithListingNames(
  interaction: AutocompleteInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) {
    await interaction.respond([]);
    return;
  }

  const focused = interaction.options.getFocused().toLowerCase();

  await interaction.respond(
    listShop(interaction.guildId)
      .map((entry) => entry.item.name)
      .filter((name) => name.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((name) => ({ name, value: name })),
  );
}

export const shop: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('shop')
    .setDescription("everything that's for sale !"),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: NO_DMS,
      });
      return;
    }

    await interaction.reply(
      shopPage(interaction.guild, interaction.user.id, 0),
    );
  },
};
