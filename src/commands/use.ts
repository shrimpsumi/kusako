import { SlashCommandBuilder, MessageFlags } from 'discord.js';

import type { SlashCommand } from '../client.js';
import { getItem, getInventory } from '../services/items/store.js';
import { userEmbed, failureEmbed, NO_DMS } from '../utils/style.js';
import { parse } from '../dsl/parser.js';
import type { Node } from '../dsl/ast.js';
import { evaluate } from '../dsl/evaluate.js';
import { deliver } from '../dsl/deliver.js';
import { respondWithItemNames, noItemEmbed } from './items.js';

const NAME_MAX = 50;

export const use: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('use')
    .setDescription('use an item from your inventory !')
    .addStringOption((o) =>
      o
        .setName('item')
        .setDescription('the item to use')
        .setMaxLength(NAME_MAX)
        .setRequired(true)
        .setAutocomplete(true),
    ) as SlashCommandBuilder,

  autocomplete(interaction) {
    const held = new Set(
      interaction.inCachedGuild()
        ? getInventory(interaction.guildId, interaction.user.id).map(
            (entry) => entry.item.nameKey,
          )
        : [],
    );

    return respondWithItemNames(
      interaction,
      (item) => Boolean(item.useReply) && held.has(item.nameKey),
    );
  },

  async execute(interaction) {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: NO_DMS,
      });
      return;
    }

    const guildId = interaction.guildId;
    const name = interaction.options.getString('item', true);
    const item = getItem(guildId, name);

    if (!item) {
      await interaction.reply({
        embeds: [noItemEmbed(interaction.guild, name)],
      });
      return;
    }

    if (!item.useReply) {
      await interaction.reply({
        content: `${item.emoji ?? '📦'} **${item.name}** can't be used,, it's just for holding`,
      });
      return;
    }

    const channel = interaction.channel;
    if (!channel) {
      await interaction.reply({ content: "i can't see this channel !" });
      return;
    }

    const nodes: Node[] = [
      {
        kind: 'placeholder',
        name: 'modifyinv',
        args: [item.name, '-1'],
        captureName: null,
        raw: `{modifyinv:${item.name}|-1}`,
      },
      ...parse(item.useReply),
    ];

    const wantsEphemeral = nodes.some(
      (node) => node.kind === 'placeholder' && node.name === 'ephemeral',
    );

    const result = await evaluate(
      nodes,
      {
        member: interaction.member,
        guild: interaction.guild,
        channel,
      },
      `item:${item.nameKey}`,
    );

    if (!result.ok) {
      await interaction.reply({
        embeds: [failureEmbed(result.message)],
        ...(wantsEphemeral ? { flags: MessageFlags.Ephemeral } : {}),
      });
      return;
    }

    // the receipt would be public next to a private reply, so the reply
    // answers to command instead!
    if (!result.actions.ephemeral) {
      const embed = userEmbed(interaction.user)
        .setTitle('item used !')
        .setDescription(`you use ${item.emoji ?? '📦'} **${item.name}** !`);
      await interaction.reply({ embeds: [embed] });
    }

    await deliver(result.segments, result.actions, {
      member: interaction.member,
      channel,
      interaction,
    });
  },
};
