export interface BoardRow {
  userId: string;
  value: number;
}

export interface BoardEntry extends BoardRow {
  rank: number;
}

export interface Board {
  ranked: BoardEntry[];
  viewer: BoardEntry | null;
}

export function rankBoard(
  rows: BoardRow[],
  isMember: (userId: string) => boolean,
  viewerId: string,
): Board {
  const ranked = rows
    .filter((row) => row.value > 0 && isMember(row.userId))
    .map((row, i) => ({ ...row, rank: i + 1 }));

  return {
    ranked,
    viewer: ranked.find((entry) => entry.userId === viewerId) ?? null,
  };
}
