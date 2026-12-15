import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  inlineCode,
} from 'discord.js';

import type { SlashCommand } from '../client.js';
import { getItem } from '../services/items/store.js';
import {
  getListing,
  setListing,
  removeListing,
} from '../services/items/shop.js';
import { getCurrency } from '../services/economy/guild.js';
import { serverEmbed, NO_DMS } from '../utils/style.js';
import { commandMention } from '../utils/commandMentions.js';
import { respondWithItemNames } from './items.js';
import { respondWithListingNames } from './shop.js';

const NAME_MAX = 50;

export const modifyshop: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('modifyshop')
    .setDescription("change what's for sale in the shop")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('put an item in the shop, or update its listing')
        .addStringOption((o) =>
          o
            .setName('item')
            .setDescription('an existing item')
            .setMaxLength(NAME_MAX)
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addIntegerOption((o) =>
          o
            .setName('price')
            .setDescription('what it costs')
            .setMinValue(1)
            .setRequired(true),
        )
        .addIntegerOption((o) =>
          o
            .setName('stock')
            .setDescription('how many can be bought, 0 = unlimited')
            .setMinValue(0)
            .setRequired(false),
        )
        .addRoleOption((o) =>
          o
            .setName('requiredrole')
            .setDescription('only members with this role can buy it')
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('take an item out of the shop')
        .addStringOption((o) =>
          o
            .setName('item')
            .setDescription('the listing to remove')
            .setMaxLength(NAME_MAX)
            .setRequired(true)
            .setAutocomplete(true),
        ),
    ) as SlashCommandBuilder,

  autocomplete: (interaction) =>
    interaction.options.getSubcommand() === 'add'
      ? respondWithItemNames(interaction)
      : respondWithListingNames(interaction),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: NO_DMS,
      });
      return;
    }

    const guildId = interaction.guildId;
    const sub = interaction.options.getSubcommand();
    const name = interaction.options.getString('item', true);

    if (sub === 'add') {
      const price = interaction.options.getInteger('price', true);
      const stockOption = interaction.options.getInteger('stock') ?? 0;
      const requiredRole = interaction.options.getRole('requiredrole');

      const item = getItem(guildId, name);
      if (!item) {
        const embed = serverEmbed(interaction.guild).setDescription(
          `## there's no ${inlineCode(name)} item !\nmake it first with ${commandMention('/items add')}`,
        );

        await interaction.reply({ embeds: [embed] });
        return;
      }

      const existed = getListing(guildId, name) !== null;
      const stock = stockOption === 0 ? null : stockOption;
      setListing(guildId, name, price, stock, requiredRole?.id ?? null);

      const currency = getCurrency(guildId);
      const details = [
        `${currency.emoji} ${price.toLocaleString('en-US')}`,
        stock === null ? 'unlimited stock' : `${stock} in stock`,
        requiredRole ? `needs ${requiredRole.toString()}` : null,
      ].filter((d) => d !== null);
      const embed = serverEmbed(interaction.guild)
        .setTitle(existed ? 'listing updated !' : 'up for sale !')
        .setDescription(
          `${item.emoji ?? '📦'} **${item.name}**\n-# ${details.join(' · ')}`,
        );

      await interaction.reply({ embeds: [embed] });
      return;
    }

    if (sub === 'remove') {
      const removed = removeListing(guildId, name);

      if (!removed) {
        const embed = serverEmbed(interaction.guild).setDescription(
          `## ${inlineCode(name)} isn't in the shop !\nsee what is with ${commandMention('/shop')}`,
        );

        await interaction.reply({ embeds: [embed] });
        return;
      }

      const embed = serverEmbed(interaction.guild)
        .setTitle('off the shelf !')
        .setDescription(
          `${inlineCode(name)} is no longer for sale. anyone who already bought one keeps it`,
        );

      await interaction.reply({ embeds: [embed] });
      return;
    }
  },
};
