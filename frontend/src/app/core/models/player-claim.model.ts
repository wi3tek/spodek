export interface ManagedGuest {
  id: string;
  name: string;
  alias: string;
  imageUrl?: string | null;
  matchesCount: number;
  managedByUserId?: string | null;
  createdAt?: string | null;
}

export interface PlayerClaim {
  id: string;
  playerId: string;
  playerAlias: string;
  playerBId?: string | null;
  direction: string;
  managerUserId: string;
  managerName: string;
  claimantUserId: string;
  claimantName: string;
  status: string;
  resolution?: string | null;
  chosenAlias?: string | null;
  expiresAt?: string | null;
  resolvedAt?: string | null;
  createdAt?: string | null;
}
