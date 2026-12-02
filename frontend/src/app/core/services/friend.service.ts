import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface FriendPlayerBadge {
  playerId: string;
  alias: string;
  imageUrl?: string | null;
}

export interface FriendUserSummary {
  friendshipId: string;
  userId: string;
  userName: string;
  avatarUrl?: string | null;
  status: string;
  incoming: boolean;
  since?: string | null;
  players: FriendPlayerBadge[];
}

export interface FriendCandidate {
  userId: string;
  userName: string;
  avatarUrl?: string | null;
  players: FriendPlayerBadge[];
  sharedLeagues: string[];
}

export interface FriendsOverview {
  friends: FriendUserSummary[];
  incomingRequests: FriendUserSummary[];
  outgoingRequests: FriendUserSummary[];
  suggestions: FriendCandidate[];
}

@Injectable({ providedIn: 'root' })
export class FriendService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/friends`;

  getOverview(): Observable<FriendsOverview> {
    return this.http.get<FriendsOverview>(this.baseUrl);
  }

  searchCandidates(query: string): Observable<FriendCandidate[]> {
    return this.http.get<FriendCandidate[]>(
      `${this.baseUrl}/search?q=${encodeURIComponent(query)}`,
    );
  }

  sendRequest(body: { targetUserId?: string; targetPlayerId?: string }): Observable<FriendUserSummary> {
    return this.http.post<FriendUserSummary>(`${this.baseUrl}/requests`, body);
  }

  acceptRequest(friendshipId: string): Observable<FriendUserSummary> {
    return this.http.post<FriendUserSummary>(
      `${this.baseUrl}/requests/${encodeURIComponent(friendshipId)}/accept`,
      {},
    );
  }

  removeOrDecline(friendshipId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(friendshipId)}`);
  }
}
