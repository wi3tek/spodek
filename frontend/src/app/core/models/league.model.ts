export interface League {
  id?: string;
  name: string;
  country?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  description?: string;
  logoUrl?: string;
  ownerId?: string;
  visibility?: 'PUBLIC' | 'PRIVATE';
  shareCode?: string;
  watched?: boolean;
  owner?: boolean;
  member?: boolean;
  editor?: boolean;
  canManage?: boolean;
  canDelete?: boolean;
  createdAt?: string;
  lastMatchAt?: string;
}

export interface LeaguePlayerEntry {
  id: string;
  name: string;
  alias: string;
  imageUrl?: string;
  leagueId?: string | null;
  userId?: string | null;
  global: boolean;
  matchesCount: number;
  lastMatchAt?: string | null;
  friendshipStatus?: 'ACCEPTED' | 'PENDING_SENT' | 'PENDING_RECEIVED' | null;
  friendshipId?: string | null;
  canInviteFriend?: boolean;
  leagueAlias?: string | null;
  canEditLeagueAlias?: boolean;
}

export interface PagedResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface SharedLeaguePreview {
  id: string;
  name: string;
  description?: string;
  logoUrl?: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  shareCode: string;
  lastMatchAt?: string | null;
}
