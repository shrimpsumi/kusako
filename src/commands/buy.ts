import { SlashCommandBuilder } from 'discord.js';

import type { SlashCommand } from '../client.js';
import { getItem } from '../services/items/store.js';
import {
  getListing,
  purchase,
  type PurchaseRefusal,
} from '../services/items/shop.js';
import { getCurrency, type Currency } from '../services/economy/guild.js';
import { userEmbed, NO_DMS } from '../utils/style.js';
import { commandMention } from '../utils/commandMentions.js';
import { respondWithListingNames, notForSaleEmbed } from './shop.js';

const NAME_MAX = 50;

function refusalMessage(
  refusal: PurchaseRefusal,
  item: string,
  currency: Currency,
): string {
  if (refusal.reason === 'sold-out') {
    return "it's sold out; come back later !";
  }

  if (refusal.reason === 'low-stock') {
    return `there's only ${refusal.stock} **${item}** left in stock !`;
  }

  if (refusal.reason === 'limit') {
    const { limit, bought } = refusal;
    if (bought >= limit) {
      const count = limit === 1 ? '' : `${bought} `;
      return `you already bought ${count}**${item}**, it's only ${limit} per person !`;
    }
    const more = bought > 0 ? ' more' : '';
    return `that's too many **${item}**... you can buy ${limit - bought}${more} !`;
  }

  return `you need ${currency.emoji} **${refusal.total.toLocaleString('en-US')}** for that,, you only have ${refusal.balance.toLocaleString('en-US')} !`;
}

export const buy: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('buy')
    .setDescription('buy an item from the shop !')
    .addStringOption((o) =>
      o
        .setName('item')
        .setDescription('the item to buy')
        .setMaxLength(NAME_MAX)
        .setRequired(true)
        .setAutocomplete(true),
    )
    .addIntegerOption((o) =>
      o
        .setName('amount')
        .setDescription('how many')
        .setMinValue(1)
        .setRequired(false),
    ) as SlashCommandBuilder,

  autocomplete: respondWithListingNames,

  async execute(interaction) {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: NO_DMS,
      });
      return;
    }

    const guildId = interaction.guildId;
    const name = interaction.options.getString('item', true);
    const amount = interaction.options.getInteger('amount') ?? 1;
    const listing = getListing(guildId, name);

    if (!listing) {
      await interaction.reply({
        embeds: [notForSaleEmbed(interaction.guild, name)],
      });
      return;
    }

    if (listing.requiredRoleId) {
      const role = interaction.guild.roles.cache.get(listing.requiredRoleId);
      if (!role) {
        await interaction.reply({
          content:
            "that listing needs a role that doesn't exist anymore... tell an admin !",
        });
        return;
      }
      if (!interaction.member.roles.cache.has(role.id)) {
        await interaction.reply({
          content: `you need the **${role.name}** role to buy that !`,
        });
        return;
      }
    }

    const result = purchase(guildId, interaction.user.id, name, amount);
    const currency = getCurrency(guildId);

    if (!result.ok) {
      if (result.reason === 'no-listing') {
        await interaction.reply({
          embeds: [notForSaleEmbed(interaction.guild, name)],
        });
        return;
      }

      const label = getItem(guildId, name)?.name ?? name;
      await interaction.reply({
        content: refusalMessage(result, label, currency),
      });
      return;
    }

    const { item } = result;
    const usable = item.useReply
      ? `\n-# use it with ${commandMention('/use')} !`
      : '';
    const stockLine =
      result.remainingStock === null
        ? ''
        : `\n-# ${result.remainingStock} left in stock`;
    const count = amount === 1 ? '' : ` × ${amount.toLocaleString('en-US')}`;
    const embed = userEmbed(interaction.user)
      .setTitle('purchased !')
      .setDescription(
        `you bought ${item.emoji ?? '📦'} **${item.name}**${count} for ${currency.emoji} **${result.total.toLocaleString('en-US')}** !${usable}${stockLine}`,
      );

    await interaction.reply({ embeds: [embed] });
  },
};
