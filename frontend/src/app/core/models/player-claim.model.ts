export interface ManagedGuest {
  id: string;
  alias: string;
  imageUrl?: string | null;
  matchesCount: number;
  managedByUserId?: string | null;
  inheritedGuest?: boolean;
  createdAt?: string | null;
}

export interface GuestListResponse {
  maxManagedGuests: number;
  managedGuestsCount: number;
  inheritedGuestsCount: number;
  unlimited: boolean;
  guests: ManagedGuest[];
}

export interface UndoableClaim {
  playerId: string;
  playerAlias: string;
  claimantUserId: string;
  claimantName?: string | null;
  claimedAt: string;
  undoUntil: string;
}

export interface PlayerClaim {
  id: string;
  playerId: string;
  playerAlias: string;
  guestBaseAlias?: string | null;
  guestLeagueAliases?: string[] | null;
  playerBId?: string | null;
  direction: string;
  managerUserId: string;
  managerName: string;
  managerEmail?: string | null;
  claimantUserId: string;
  claimantName: string;
  claimantEmail?: string | null;
  status: string;
  resolution?: string | null;
  chosenAlias?: string | null;
  expiresAt?: string | null;
  resolvedAt?: string | null;
  createdAt?: string | null;
}
