import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  GlobalLeagueTableResponse,
  League,
  LeagueAddablePlayer,
  LeaguePlayerEntry,
  MyLeagueAliasInfo,
  PagedResponse,
  SharedLeaguePreview,
} from '../models/league.model';
import { Player } from '../models/player.model';
import { environment } from '../../../environments/environment';
import { Observable, finalize, shareReplay, tap } from 'rxjs';
import { SKIP_LOADING } from '../interceptors/loading.interceptor';

@Injectable({ providedIn: 'root' })
export class LeagueService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/leagues`;
  private publicApiUrl = `${environment.apiUrl}/public/leagues`;
  private inFlightGets = new Map<string, Observable<unknown>>();
  private inFlightMutations = new Map<string, Observable<unknown>>();

  private dedupeGet<T>(key: string, factory: () => Observable<T>): Observable<T> {
    const existing = this.inFlightGets.get(key) as Observable<T> | undefined;
    if (existing) {
      return existing;
    }
    const request$ = factory().pipe(
      finalize(() => this.inFlightGets.delete(key)),
      shareReplay(1),
    );
    this.inFlightGets.set(key, request$);
    return request$;
  }

  private dedupeMutation<T>(key: string, factory: () => Observable<T>): Observable<T> {
    const existing = this.inFlightMutations.get(key) as Observable<T> | undefined;
    if (existing) {
      return existing;
    }
    this.inFlightGets.clear();
    const request$ = factory().pipe(
      tap(() => this.inFlightGets.clear()),
      finalize(() => this.inFlightMutations.delete(key)),
      shareReplay(1),
    );
    this.inFlightMutations.set(key, request$);
    return request$;
  }

  getLeagues(): Observable<League[]> {
    return this.dedupeGet('leagues:all', () => this.http.get<League[]>(this.apiUrl));
  }

  createLeague(leagueData: Partial<League>): Observable<League> {
    return this.dedupeMutation(`leagues:create:${JSON.stringify(leagueData)}`, () =>
      this.http.post<League>(this.apiUrl, leagueData),
    );
  }

  updateLeague(leagueId: string, leagueData: Partial<League>): Observable<League> {
    return this.dedupeMutation(`leagues:update:${leagueId}:${JSON.stringify(leagueData)}`, () =>
      this.http.put<League>(`${this.apiUrl}/${leagueId}`, leagueData),
    );
  }

  deleteLeague(leagueId: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${leagueId}`);
  }

  getLeagueById(leagueId: string, skipLoading = false): Observable<League> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.dedupeGet(`leagues:id:${leagueId}`, () =>
      this.http.get<League>(`${this.apiUrl}/${leagueId}`, { context }),
    );
  }

  getLeagueGlobalTable(leagueId: string, skipLoading = false): Observable<GlobalLeagueTableResponse> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.dedupeGet(`leagues:global-table:${leagueId}`, () =>
      this.http.get<GlobalLeagueTableResponse>(
        `${this.apiUrl}/${encodeURIComponent(leagueId)}/global-table`,
        { context },
      ),
    );
  }

  getLeaguePlayers(
    leagueId: string,
    page = 0,
    size = 10,
    sort: 'LAST_MATCH' | 'MATCHES_COUNT' = 'LAST_MATCH',
  ): Observable<PagedResponse<LeaguePlayerEntry>> {
    const params = new HttpParams().set('page', page).set('size', size).set('sort', sort);
    return this.dedupeGet(`leagues:players:${leagueId}:${page}:${size}:${sort}`, () =>
      this.http.get<PagedResponse<LeaguePlayerEntry>>(`${this.apiUrl}/${leagueId}/players`, {
        params,
      }),
    );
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

  getLeagueTeamAliases(leagueId: string, skipLoading = false): Observable<Record<string, string>> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.dedupeGet(`leagues:team-aliases:${leagueId}`, () =>
      this.http.get<Record<string, string>>(`${this.apiUrl}/${leagueId}/team-aliases`, { context }),
    );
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

  getMyLeagueAlias(leagueId: string): Observable<MyLeagueAliasInfo> {
    return this.http.get<MyLeagueAliasInfo>(
      `${this.apiUrl}/${encodeURIComponent(leagueId)}/my-alias`,
    );
  }

  setMyLeagueAlias(leagueId: string, leagueAlias: string): Observable<MyLeagueAliasInfo> {
    return this.http.put<MyLeagueAliasInfo>(
      `${this.apiUrl}/${encodeURIComponent(leagueId)}/my-alias`,
      { leagueAlias },
    );
  }

  removeMyLeagueAlias(leagueId: string): Observable<void> {
    return this.http.delete<void>(
      `${this.apiUrl}/${encodeURIComponent(leagueId)}/my-alias`,
    );
  }
}
