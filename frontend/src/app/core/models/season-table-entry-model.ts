export interface SeasonTableEntry {
  playerId: string;
  imageUrl: string;
  alias: string;
  matchesPlayed: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  goalsScored: number;
  goalsLost: number;
  goalDifference: number;
  individualGoals?: number;
  matchesSinceIndividualStats?: number;
  matchesSinceOwnGoalsStats?: number;
  assists: number;
  ownGoals?: number;
  yellowCards: number;
  redCards: number;
  winRatio: number;
  currentElo?: number;
  eloDifference?: number;
  matchesInFormat?: number;
  eloProvisional?: boolean;
  rank?: number | null;
  qualified?: boolean;
  debutant?: boolean;
}
