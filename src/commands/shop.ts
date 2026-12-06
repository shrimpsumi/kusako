import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  inlineCode,
  type AutocompleteInteraction,
  type Guild,
} from 'discord.js';

import type { SlashCommand } from '../client.js';
import { getItem, listItems } from '../services/items/store.js';
import {
  getListing,
  listShop,
  setListing,
  removeListing,
  purchase,
} from '../services/items/shop.js';
import { getCurrency } from '../services/economy/guild.js';
import { paginate, applyPage } from '../utils/pagination.js';
import { registerPage } from '../services/pageRegistry.js';
import { serverEmbed, userEmbed, NO_DMS } from '../utils/style.js';
import { commandMention } from '../utils/commandMentions.js';

const NAME_MAX = 50;

const ADMIN_SUBS = new Set(['add', 'remove']);

function notForSaleEmbed(guild: Guild, name: string) {
  return serverEmbed(guild).setDescription(
    `## ${inlineCode(name)} isn't for sale !\nsee what is with ${commandMention('/shop list')}`,
  );
}

function shopPage(guild: Guild, _userId: string, page: number) {
  const entries = listShop(guild.id);

  if (entries.length === 0) {
    const embed = serverEmbed(guild)
      .setTitle('oh no... the shop is empty !')
      .setDescription(
        `the shelves are all empty,, sako has nothing to sell to you!\n\n-# admins can add items with ${inlineCode('/shop add')}`,
      );

    return { embeds: [embed], components: [] };
  }

  const currency = getCurrency(guild.id);
  const hint = `-# use ${inlineCode('/shop buy <item>')} to pick something up !`;

  const blocks = entries.map(({ item, listing }) => {
    const soldOut = listing.stock !== null && listing.stock <= 0;
    const name = soldOut ? `~~${item.name}~~` : `**${item.name}**`;

    const lines = [
      `${item.emoji ?? '\u{1F4E6}'}⠀⠀${name}⠀⠀${currency.emoji} \`${listing.price.toLocaleString('en-US')}\``,
    ];
    if (item.description) lines.push(`> ${item.description}`);

    if (soldOut) {
      lines.push('> sold out :c');
    } else {
      const meta = [
        listing.stock === null ? 'unlimited stock' : `${listing.stock} left`,
        listing.requiredRoleId ? `<@&${listing.requiredRoleId}> only` : null,
      ].filter((part) => part !== null);
      lines.push(`> ${meta.join(' :: ')}`);
    }

    return lines.join('\n');
  });

  const current = paginate(blocks, null, hint, page);
  const embed = serverEmbed(guild);
  const components = applyPage(embed, 'shop', current);

  return { embeds: [embed], components };
}

registerPage('shop', shopPage);

async function respondWithShopNames(
  interaction: AutocompleteInteraction,
): Promise<void> {
  if (!interaction.inCachedGuild()) {
    await interaction.respond([]);
    return;
  }

  const focused = interaction.options.getFocused().toLowerCase();
  const names =
    interaction.options.getSubcommand() === 'add'
      ? listItems(interaction.guildId).map((item) => item.name)
      : listShop(interaction.guildId).map((entry) => entry.item.name);

  await interaction.respond(
    names
      .filter((name) => name.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((name) => ({ name, value: name })),
  );
}

export const shop: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('shop')
    .setDescription('buy server items here !')
    .addSubcommand((sub) =>
      sub.setName('list').setDescription("everything that's for sale"),
    )
    .addSubcommand((sub) =>
      sub
        .setName('buy')
        .setDescription('buy an item !')
        .addStringOption((o) =>
          o
            .setName('item')
            .setDescription('the item to buy')
            .setMaxLength(NAME_MAX)
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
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

  autocomplete: respondWithShopNames,

  async execute(interaction) {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: NO_DMS,
      });
      return;
    }

    const guildId = interaction.guildId;
    const sub = interaction.options.getSubcommand();

    if (
      ADMIN_SUBS.has(sub) &&
      !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)
    ) {
      await interaction.reply({
        content: 'you need **manage server** to manage the shop !',
      });
      return;
    }

    if (sub === 'list') {
      await interaction.reply(
        shopPage(interaction.guild, interaction.user.id, 0),
      );
      return;
    }

    if (sub === 'buy') {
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
      return;
    }

    if (sub === 'add') {
      const name = interaction.options.getString('item', true);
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
      const name = interaction.options.getString('item', true);
      const removed = removeListing(guildId, name);

      if (!removed) {
        const embed = serverEmbed(interaction.guild).setDescription(
          `## ${inlineCode(name)} isn't in the shop !\nsee what is with ${commandMention('/shop list')}`,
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
