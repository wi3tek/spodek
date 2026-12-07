import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Player } from '../models/player.model';

export interface ThreadMessage {
  senderId: string;
  senderName: string;
  senderRole: 'USER' | 'ADMIN';
  text: string;
  createdAt: string;
}

export interface SupportThread {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  type: 'LINK_PLAYER' | 'SUPPORT';
  requestedPlayerAlias?: string | null;
  status: 'OPEN' | 'RESOLVED';
  unreadByAdmin: boolean;
  unreadByUser: boolean;
  linkedPlayerId?: string | null;
  messages: ThreadMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface LinkedPlayerSummary {
  playerId: string;
  alias: string;
}

export interface OrphanGuest {
  id: string;
  alias: string;
  imageUrl?: string | null;
  matchesCount: number;
  inheritedGuest: boolean;
  previousUserId?: string | null;
  unlinkedAt?: string | null;
  createdAt?: string | null;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  role: 'ROLE_USER' | 'ROLE_PLAYER' | 'ROLE_ADMIN';
  plan: 'FREE' | 'PRO';
  onboardingCompleted: boolean;
  avatarUrl?: string | null;
  createdAt?: string | null;
  ownedLeaguesCount: number;
  linkedPlayers: LinkedPlayerSummary[];
}

@Injectable({ providedIn: 'root' })
export class SupportService {
  private http = inject(HttpClient);
  private supportUrl = `${environment.apiUrl}/support/threads`;
  private adminUrl = `${environment.apiUrl}/admin`;

  getMyThreads(): Observable<SupportThread[]> {
    return this.http.get<SupportThread[]>(`${this.supportUrl}/my`);
  }

  createMyThread(payload: {
    type: 'LINK_PLAYER' | 'SUPPORT';
    requestedPlayerAlias?: string;
    message: string;
  }): Observable<SupportThread> {
    return this.http.post<SupportThread>(`${this.supportUrl}/my`, payload);
  }

  replyToThread(threadId: string, message: string): Observable<SupportThread> {
    return this.http.post<SupportThread>(`${this.supportUrl}/${threadId}/messages`, { message });
  }

  // --- ADMIN ---
  getAllUsers(): Observable<AdminUserSummary[]> {
    return this.http.get<AdminUserSummary[]>(`${this.adminUrl}/users`);
  }

  updateUserAccess(
    userId: string,
    role: string,
    plan: string,
  ): Observable<AdminUserSummary> {
    return this.http.put<AdminUserSummary>(`${this.adminUrl}/users/${userId}/access`, {
      role,
      plan,
    });
  }

  linkUserToPlayer(userId: string, playerId: string): Observable<Player> {
    return this.http.post<Player>(`${this.adminUrl}/users/link-player`, { userId, playerId });
  }

  unlinkPlayer(playerId: string): Observable<void> {
    return this.http.delete<void>(`${this.adminUrl}/users/unlink-player/${playerId}`);
  }

  getOrphanGuests(): Observable<OrphanGuest[]> {
    return this.http.get<OrphanGuest[]>(`${this.adminUrl}/players/orphans`);
  }

  reassignGuestManager(playerId: string, newManagerId: string): Observable<OrphanGuest> {
    return this.http.post<OrphanGuest>(
      `${this.adminUrl}/players/${encodeURIComponent(playerId)}/reassign-manager`,
      { newManagerId },
    );
  }

  getAllSupportThreads(): Observable<SupportThread[]> {
    return this.http.get<SupportThread[]>(`${this.adminUrl}/support/threads`);
  }

  replyAsAdmin(threadId: string, message: string): Observable<SupportThread> {
    return this.http.post<SupportThread>(`${this.adminUrl}/support/threads/${threadId}/reply`, {
      message,
    });
  }

  linkPlayerAndResolve(
    threadId: string,
    playerId: string,
    replyMessage?: string,
  ): Observable<SupportThread> {
    return this.http.post<SupportThread>(
      `${this.adminUrl}/support/threads/${threadId}/link-resolve`,
      { playerId, replyMessage },
    );
  }

  closeThreadAsAdmin(threadId: string): Observable<SupportThread> {
    return this.http.post<SupportThread>(
      `${this.adminUrl}/support/threads/${threadId}/close`,
      {},
    );
  }
}
