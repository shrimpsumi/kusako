import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  inlineCode,
  type Guild,
} from 'discord.js';

import type { SlashCommand } from '../client.js';
import { getItem, type Item } from '../services/items/store.js';
import {
  createListing,
  editListing,
  removeListing,
  type Listing,
  type ListingTerms,
} from '../services/items/shop.js';
import { getCurrency } from '../services/economy/guild.js';
import { serverEmbed, failureEmbed, NO_DMS } from '../utils/style.js';
import { commandMention } from '../utils/commandMentions.js';
import { respondWithItemNames } from './items.js';
import { respondWithListingNames } from './shop.js';

const NAME_MAX = 50;

function zeroAsNone(option: number): number | null {
  return option === 0 ? null : option;
}

function listingEmbed(
  guild: Guild,
  title: string,
  item: Item,
  listing: Listing,
) {
  const currency = getCurrency(guild.id);
  const details = [
    `${currency.emoji} ${listing.price.toLocaleString('en-US')}`,
    listing.stock === null ? 'unlimited stock' : `${listing.stock} in stock`,
    listing.limit !== null ? `${listing.limit} per person` : null,
    listing.requiredRoleId ? `needs <@&${listing.requiredRoleId}>` : null,
  ].filter((d) => d !== null);

  return serverEmbed(guild)
    .setTitle(title)
    .setDescription(
      `${item.emoji ?? '📦'} **${item.name}**\n-# ${details.join(' · ')}`,
    );
}

export const modifyshop: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('modifyshop')
    .setDescription("change what's for sale in the shop")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('put an item in the shop')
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
        .addIntegerOption((o) =>
          o
            .setName('limit')
            .setDescription('how many each person can buy, 0 = no limit')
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
        .setName('edit')
        .setDescription('change a listing, blank options stay the same')
        .addStringOption((o) =>
          o
            .setName('item')
            .setDescription('the listing to change')
            .setMaxLength(NAME_MAX)
            .setRequired(true)
            .setAutocomplete(true),
        )
        .addIntegerOption((o) =>
          o
            .setName('price')
            .setDescription('the new price')
            .setMinValue(1)
            .setRequired(false),
        )
        .addIntegerOption((o) =>
          o
            .setName('stock')
            .setDescription('how many can be bought, 0 = unlimited')
            .setMinValue(0)
            .setRequired(false),
        )
        .addIntegerOption((o) =>
          o
            .setName('limit')
            .setDescription('how many each person can buy, 0 = no limit')
            .setMinValue(0)
            .setRequired(false),
        )
        .addRoleOption((o) =>
          o
            .setName('requiredrole')
            .setDescription('only members with this role can buy it')
            .setRequired(false),
        )
        .addBooleanOption((o) =>
          o
            .setName('clear_role')
            .setDescription('remove the required role so anyone can buy it')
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
      const limitOption = interaction.options.getInteger('limit') ?? 0;
      const requiredRole = interaction.options.getRole('requiredrole');

      const item = getItem(guildId, name);
      if (!item) {
        const embed = serverEmbed(interaction.guild).setDescription(
          `## there's no ${inlineCode(name)} item !\nmake it first with ${commandMention('/items add')}`,
        );

        await interaction.reply({ embeds: [embed] });
        return;
      }

      const listing = createListing(guildId, name, {
        price,
        stock: zeroAsNone(stockOption),
        requiredRoleId: requiredRole?.id ?? null,
        limit: zeroAsNone(limitOption),
      });
      if (!listing) {
        const embed = serverEmbed(interaction.guild).setDescription(
          `## ${inlineCode(item.name)} is already in the shop !\nchange it with ${commandMention('/modifyshop edit')}`,
        );

        await interaction.reply({ embeds: [embed] });
        return;
      }

      await interaction.reply({
        embeds: [
          listingEmbed(interaction.guild, 'up for sale !', item, listing),
        ],
      });
      return;
    }

    if (sub === 'edit') {
      const price = interaction.options.getInteger('price');
      const stockOption = interaction.options.getInteger('stock');
      const limitOption = interaction.options.getInteger('limit');
      const requiredRole = interaction.options.getRole('requiredrole');
      const clearRole = interaction.options.getBoolean('clear_role') ?? false;

      if (
        price === null &&
        stockOption === null &&
        limitOption === null &&
        requiredRole === null &&
        !clearRole
      ) {
        await interaction.reply({
          embeds: [
            failureEmbed(
              'give me something to change (price, stock, limit, requiredrole, or clear_role) !!',
            ),
          ],
        });
        return;
      }

      if (requiredRole && clearRole) {
        await interaction.reply({
          embeds: [
            failureEmbed('pick either requiredrole or clear_role, not both !'),
          ],
        });
        return;
      }

      const edit: Partial<ListingTerms> = {};
      if (price !== null) edit.price = price;
      if (stockOption !== null) edit.stock = zeroAsNone(stockOption);
      if (limitOption !== null) edit.limit = zeroAsNone(limitOption);
      if (requiredRole) edit.requiredRoleId = requiredRole.id;
      if (clearRole) edit.requiredRoleId = null;

      const item = getItem(guildId, name);
      const listing = editListing(guildId, name, edit);
      if (!item || !listing) {
        const embed = serverEmbed(interaction.guild).setDescription(
          `## ${inlineCode(name)} isn't in the shop !\nput it up for sale with ${commandMention('/modifyshop add')}`,
        );

        await interaction.reply({ embeds: [embed] });
        return;
      }

      await interaction.reply({
        embeds: [
          listingEmbed(interaction.guild, 'listing updated !', item, listing),
        ],
      });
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
