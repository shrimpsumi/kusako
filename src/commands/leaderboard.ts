import {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  escapeMarkdown,
  type Guild,
} from 'discord.js';

import type { SlashCommand } from '../client.js';
import { rankBoard, type BoardEntry } from '../services/leaderboard.js';
import {
  xpBoard,
  levelFromXp,
  isLevelingEnabled,
} from '../services/levels/store.js';
import { balanceBoard, getCurrency } from '../services/economy/guild.js';
import { humanPool } from '../services/memberCache.js';
import { registerPage } from '../services/pageRegistry.js';
import { isUsableEmoji } from '../services/buttons/registry.js';
import { slicePage, pageRow, pageFooter } from '../utils/pagination.js';
import { serverEmbed, NO_DMS } from '../utils/style.js';

const PAGE_SIZE = 10;

type BoardKind = 'levels' | 'currency';

async function leaderboardPage(guild: Guild, scope: string, page: number) {
  const [requested, invokerId = ''] = scope.split(':');
  const leveling = isLevelingEnabled(guild.id);
  const kind: BoardKind =
    requested === 'levels' && leveling ? 'levels' : 'currency';

  const currency = getCurrency(guild.id);
  const pool = await humanPool(guild);
  const rows = kind === 'levels' ? xpBoard(guild.id) : balanceBoard(guild.id);
  const board = rankBoard(rows, (id) => pool.has(id), invokerId);
  const slice = slicePage(board.ranked, page, PAGE_SIZE);

  const nameOf = (entry: BoardEntry) =>
    escapeMarkdown(pool.get(entry.userId)?.displayName ?? 'someone');
  const valueOf = (entry: BoardEntry) =>
    kind === 'levels'
      ? `level ${levelFromXp(entry.value)} (${entry.value.toLocaleString('en-US')} xp)`
      : `${currency.emoji} **${entry.value.toLocaleString('en-US')}**`;

  const lines =
    slice.items.length > 0
      ? slice.items.map(
          (entry) => `**${entry.rank}.** ${nameOf(entry)} · ${valueOf(entry)}`,
        )
      : [
          kind === 'levels'
            ? "nobody's earned any xp here yet !"
            : `nobody has any ${currency.name} yet !`,
        ];

  if (board.viewer) {
    lines.push(
      '',
      `-# ${nameOf(board.viewer)} is #${board.viewer.rank} · ${valueOf(board.viewer)}`,
    );
  }

  const embed = serverEmbed(guild)
    .setTitle(
      kind === 'levels'
        ? 'levels leaderboard !'
        : `${currency.name} leaderboard !`,
    )
    .setDescription(lines.join('\n'))
    .setFooter({ text: pageFooter(slice) });

  const row =
    pageRow(`lb:${kind}:${invokerId}`, slice) ??
    new ActionRowBuilder<ButtonBuilder>();

  if (leveling) {
    const other: BoardKind = kind === 'levels' ? 'currency' : 'levels';
    const button = new ButtonBuilder()
      .setCustomId(`page:lb:${other}:${invokerId}:0`)
      .setLabel(other === 'levels' ? 'levels' : currency.name)
      .setStyle(ButtonStyle.Secondary);
    if (other === 'currency' && isUsableEmoji(currency.emoji)) {
      button.setEmoji(currency.emoji);
    }
    row.addComponents(button);
  }

  return {
    embeds: [embed],
    components: row.components.length > 0 ? [row] : [],
  };
}

registerPage('lb', leaderboardPage);

export const leaderboard: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription("view this server's level and currency leaderboard"),

  async execute(interaction) {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: NO_DMS,
      });
      return;
    }

    await interaction.deferReply();
    const payload = await leaderboardPage(
      interaction.guild,
      `levels:${interaction.user.id}`,
      0,
    );
    await interaction.editReply(payload);
  },
};
