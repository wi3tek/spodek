import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  League,
  LeagueAddablePlayer,
  LeaguePlayerEntry,
  PagedResponse,
  SharedLeaguePreview,
} from '../models/league.model';
import { Player } from '../models/player.model';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class LeagueService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/leagues`;
  private publicApiUrl = `${environment.apiUrl}/public/leagues`;

  getLeagues(): Observable<League[]> {
    return this.http.get<League[]>(this.apiUrl);
  }

  createLeague(leagueData: Partial<League>): Observable<League> {
    return this.http.post<League>(this.apiUrl, leagueData);
  }

  updateLeague(leagueId: string, leagueData: Partial<League>): Observable<League> {
    return this.http.put<League>(`${this.apiUrl}/${leagueId}`, leagueData);
  }

  deleteLeague(leagueId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${leagueId}`);
  }

  getLeagueById(leagueId: string): Observable<League> {
    return this.http.get<League>(`${this.apiUrl}/${leagueId}`);
  }

  getLeaguePlayers(
    leagueId: string,
    page = 0,
    size = 10,
    sort: 'LAST_MATCH' | 'MATCHES_COUNT' = 'LAST_MATCH',
  ): Observable<PagedResponse<LeaguePlayerEntry>> {
    const params = new HttpParams().set('page', page).set('size', size).set('sort', sort);
    return this.http.get<PagedResponse<LeaguePlayerEntry>>(`${this.apiUrl}/${leagueId}/players`, {
      params,
    });
  }

  searchAddablePlayers(leagueId: string, query = ''): Observable<LeagueAddablePlayer[]> {
    const params = new HttpParams().set('q', query);
    return this.http.get<LeagueAddablePlayer[]>(
      `${this.apiUrl}/${encodeURIComponent(leagueId)}/addable-players`,
      { params },
    );
  }

  addPlayerToRoster(
    leagueId: string,
    playerId: string,
    leagueAlias?: string | null,
  ): Observable<Player> {
    const trimmed = leagueAlias?.trim();
    const body = trimmed ? { leagueAlias: trimmed } : {};
    return this.http.post<Player>(
      `${this.apiUrl}/${encodeURIComponent(leagueId)}/roster/players/${encodeURIComponent(playerId)}`,
      body,
    );
  }

  addUserToRoster(
    leagueId: string,
    userId: string,
    leagueAlias?: string | null,
  ): Observable<Player> {
    const trimmed = leagueAlias?.trim();
    const body = trimmed ? { leagueAlias: trimmed } : {};
    return this.http.post<Player>(
      `${this.apiUrl}/${encodeURIComponent(leagueId)}/roster/${encodeURIComponent(userId)}`,
      body,
    );
  }

  removePlayerFromRoster(leagueId: string, playerId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.apiUrl}/${encodeURIComponent(leagueId)}/roster/players/${encodeURIComponent(playerId)}`,
    );
  }

  leaveLeague(leagueId: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/${encodeURIComponent(leagueId)}/leave`, {});
  }

  hideLeague(leagueId: string): Observable<string[]> {
    return this.http.post<string[]>(`${this.apiUrl}/${encodeURIComponent(leagueId)}/hide`, {});
  }

  unhideLeague(leagueId: string): Observable<string[]> {
    return this.http.delete<string[]>(`${this.apiUrl}/${encodeURIComponent(leagueId)}/hide`);
  }

  getSharedLeaguePreview(shareCode: string): Observable<SharedLeaguePreview> {
    return this.http.get<SharedLeaguePreview>(
      `${this.publicApiUrl}/share/${encodeURIComponent(shareCode)}`,
    );
  }

  followLeagueByCode(shareCode: string): Observable<League> {
    return this.http.post<League>(
      `${this.apiUrl}/share/${encodeURIComponent(shareCode)}/watch`,
      {},
    );
  }

  watchLeague(leagueId: string): Observable<string[]> {
    return this.http.post<string[]>(`${this.apiUrl}/${leagueId}/watch`, {});
  }

  unwatchLeague(leagueId: string): Observable<string[]> {
    return this.http.delete<string[]>(`${this.apiUrl}/${leagueId}/watch`);
  }

  getLeagueTeamAliases(leagueId: string): Observable<Record<string, string>> {
    return this.http.get<Record<string, string>>(`${this.apiUrl}/${leagueId}/team-aliases`);
  }

  setLeagueTeamAlias(
    leagueId: string,
    teamId: string,
    alias: string | null,
  ): Observable<Record<string, string>> {
    return this.http.put<Record<string, string>>(
      `${this.apiUrl}/${leagueId}/team-aliases/${teamId}`,
      { alias },
    );
  }
}
