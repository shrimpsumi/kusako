import type { Guild, InteractionUpdateOptions } from 'discord.js';

export type PageBuilder = (
  guild: Guild,
  userId: string,
  page: number,
) => InteractionUpdateOptions | Promise<InteractionUpdateOptions>;

const builders = new Map<string, PageBuilder>();

export function registerPage(key: string, builder: PageBuilder): void {
  builders.set(key, builder);
}

export async function buildPage(
  key: string,
  guild: Guild,
  userId: string,
  page: number,
): Promise<InteractionUpdateOptions | null> {
  const builder = builders.get(key);
  return builder ? builder(guild, userId, page) : null;
}
