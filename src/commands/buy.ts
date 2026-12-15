import { SlashCommandBuilder, inlineCode } from 'discord.js';

import type { SlashCommand } from '../client.js';
import { getListing, purchase } from '../services/items/shop.js';
import { getCurrency } from '../services/economy/guild.js';
import { userEmbed, NO_DMS } from '../utils/style.js';
import { respondWithListingNames, notForSaleEmbed } from './shop.js';

const NAME_MAX = 50;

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

    const result = purchase(guildId, interaction.user.id, name);
    const currency = getCurrency(guildId);

    if (!result.ok) {
      if (result.reason === 'no-listing') {
        await interaction.reply({
          embeds: [notForSaleEmbed(interaction.guild, name)],
        });
        return;
      }

      const message =
        result.reason === 'poor'
          ? `you need ${currency.emoji} **${result.price.toLocaleString('en-US')}** for that,, you only have ${result.balance.toLocaleString('en-US')} !`
          : "it's sold out :c come back later !";
      await interaction.reply({ content: message });
      return;
    }

    const { item } = result;
    const usable = item.useReply
      ? `\n-# use it with ${inlineCode('/items use')} !`
      : '';
    const stockLine =
      result.remainingStock === null
        ? ''
        : `\n-# ${result.remainingStock} left in stock`;
    const embed = userEmbed(interaction.user)
      .setTitle('purchased !')
      .setDescription(
        `you bought ${item.emoji ?? '📦'} **${item.name}** for ${currency.emoji} **${result.price.toLocaleString('en-US')}** !${usable}${stockLine}`,
      );

    await interaction.reply({ embeds: [embed] });
  },
};
