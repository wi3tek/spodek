import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Observable, finalize, shareReplay, tap } from 'rxjs';
import {
  CupBracketResponse,
  CupCrossGroupRankingMethod,
  CupDrawStateDto,
  CupGroupTieBreaker,
  CupScheduleResponse,
  CupStandingsResponse,
  CupWalkoverRequest,
  GenerateCupBracketRequest,
  ResolveCupTieRequest,
  Season,
  SwapCupBracketSlotsRequest,
  UpdateCupSlotPairingRequest,
} from '../models/season.model';
import { SeasonTableEntry } from '../models/season-table-entry-model';
import { SKIP_LOADING } from '../interceptors/loading.interceptor';

export interface SeasonPermissions {
  canManageLeague: boolean;
  canEditMatches: boolean;
  canComment: boolean;
  commentAuthorAlias?: string;
}

export interface EditorCandidate {
  id: string;
  name: string;
  email: string;
}

@Injectable({
  providedIn: 'root',
})
export class SeasonService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/seasons`;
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

  getSeasonsByLeague(leagueId: string): Observable<Season[]> {
    return this.dedupeGet(`seasons:league:${leagueId}`, () =>
      this.http.get<Season[]>(`${this.apiUrl}/league/${leagueId}`),
    );
  }

  getSeasonById(id: string, skipLoading = false): Observable<Season> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.dedupeGet(`seasons:id:${id}`, () =>
      this.http.get<Season>(`${this.apiUrl}/${id}`, { context }),
    );
  }

  createSeason(season: Partial<Season>): Observable<Season> {
    return this.dedupeMutation(`seasons:create:${JSON.stringify(season)}`, () =>
      this.http.post<Season>(this.apiUrl, season),
    );
  }

  updateSeason(id: string, season: Partial<Season>): Observable<Season> {
    return this.dedupeMutation(`seasons:update:${id}:${JSON.stringify(season)}`, () =>
      this.http.put<Season>(`${this.apiUrl}/${id}`, season),
    );
  }

  finishSeason(season: Season): Observable<Season> {
    if (!season.id) {
      throw new Error('Season ID is required to finish season');
    }
    return this.updateSeason(season.id, { ...season, status: 'FINISHED' });
  }

  deleteSeason(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  getSeasonTable(seasonId: string, skipLoading = false): Observable<SeasonTableEntry[]> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.http.get<SeasonTableEntry[]>(`${this.apiUrl}/${seasonId}/table`, { context });
  }

  getPermissions(seasonId: string, skipLoading = false): Observable<SeasonPermissions> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.dedupeGet(`seasons:permissions:${seasonId}`, () =>
      this.http.get<SeasonPermissions>(`${this.apiUrl}/${seasonId}/permissions`, { context }),
    );
  }

  getEditorCandidates(leagueId: string, skipLoading = false): Observable<EditorCandidate[]> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.dedupeGet(`seasons:candidates:${leagueId}`, () =>
      this.http.get<EditorCandidate[]>(`${this.apiUrl}/league/${leagueId}/editor-candidates`, { context }),
    );
  }
  getCupStandings(
    seasonId: string,
    tieBreaker?: CupGroupTieBreaker | string | null,
    crossGroupMethod?: CupCrossGroupRankingMethod | string | null,
    skipLoading = false,
  ): Observable<CupStandingsResponse> {
    let params = new HttpParams();
    if (tieBreaker) params = params.set('tieBreaker', tieBreaker);
    if (crossGroupMethod) params = params.set('crossGroupMethod', crossGroupMethod);
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.http.get<CupStandingsResponse>(`${this.apiUrl}/${seasonId}/cup-standings`, {
      params,
      context,
    });
  }

  generateCupBracket(
    seasonId: string,
    request: GenerateCupBracketRequest,
  ): Observable<Season> {
    return this.http.post<Season>(`${this.apiUrl}/${seasonId}/cup-standings/generate-bracket`, request);
  }

  getCupBracket(seasonId: string, skipLoading = false): Observable<CupBracketResponse> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.dedupeGet(`seasons:cup-bracket:${seasonId}`, () =>
      this.http.get<CupBracketResponse>(`${this.apiUrl}/${seasonId}/cup-bracket`, { context }),
    );
  }

  getCupSchedule(seasonId: string, skipLoading = false): Observable<CupScheduleResponse> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.dedupeGet(`seasons:cup-schedule:${seasonId}`, () =>
      this.http.get<CupScheduleResponse>(`${this.apiUrl}/${seasonId}/cup-schedule`, { context }),
    );
  }

  generateCupBracketView(
    seasonId: string,
    request?: GenerateCupBracketRequest,
  ): Observable<CupBracketResponse> {
    return this.http.post<CupBracketResponse>(
      `${this.apiUrl}/${seasonId}/cup-bracket/generate`,
      request ?? { slots: [], overwriteExisting: false },
    );
  }

  resolveCupTie(
    seasonId: string,
    request: ResolveCupTieRequest,
  ): Observable<CupBracketResponse> {
    return this.http.post<CupBracketResponse>(
      `${this.apiUrl}/${seasonId}/cup-bracket/resolve-tie`,
      request,
    );
  }

  awardCupWalkover(
    seasonId: string,
    slotId: string,
    request: CupWalkoverRequest,
  ): Observable<CupBracketResponse> {
    return this.http.post<CupBracketResponse>(
      `${this.apiUrl}/${seasonId}/cup-bracket/slots/${encodeURIComponent(slotId)}/walkover`,
      request,
    );
  }

  undoCupWalkover(
    seasonId: string,
    slotId: string,
  ): Observable<CupBracketResponse> {
    return this.http.delete<CupBracketResponse>(
      `${this.apiUrl}/${seasonId}/cup-bracket/slots/${encodeURIComponent(slotId)}/walkover`,
    );
  }

  awardGroupFixtureWalkover(
    seasonId: string,
    fixtureId: string,
    request: CupWalkoverRequest,
  ): Observable<CupScheduleResponse> {
    return this.http.post<CupScheduleResponse>(
      `${this.apiUrl}/${seasonId}/cup-schedule/fixtures/${encodeURIComponent(fixtureId)}/walkover`,
      request,
    );
  }

  undoGroupFixtureWalkover(
    seasonId: string,
    fixtureId: string,
  ): Observable<CupScheduleResponse> {
    return this.http.delete<CupScheduleResponse>(
      `${this.apiUrl}/${seasonId}/cup-schedule/fixtures/${encodeURIComponent(fixtureId)}/walkover`,
    );
  }

  updateCupSlotPairing(
    seasonId: string,
    slotId: string,
    request: UpdateCupSlotPairingRequest,
  ): Observable<CupBracketResponse> {
    return this.http.put<CupBracketResponse>(
      `${this.apiUrl}/${seasonId}/cup-bracket/slots/${encodeURIComponent(slotId)}/pairing`,
      request,
    );
  }

  swapCupBracketSlots(
    seasonId: string,
    request: SwapCupBracketSlotsRequest,
  ): Observable<CupBracketResponse> {
    return this.http.put<CupBracketResponse>(`${this.apiUrl}/${seasonId}/cup-bracket/slots/swap`, request);
  }

  getCupDrawState(seasonId: string, skipLoading = false): Observable<CupDrawStateDto> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.http.get<CupDrawStateDto>(`${this.apiUrl}/${seasonId}/cup-draw`, { context });
  }

  drawNextCupBall(seasonId: string): Observable<CupDrawStateDto> {
    return this.http.post<CupDrawStateDto>(`${this.apiUrl}/${seasonId}/cup-draw/ball`, {});
  }

  drawNextCupPot(seasonId: string): Observable<CupDrawStateDto> {
    return this.http.post<CupDrawStateDto>(`${this.apiUrl}/${seasonId}/cup-draw/pot`, {});
  }

  drawAllCupRemaining(seasonId: string): Observable<CupDrawStateDto> {
    return this.http.post<CupDrawStateDto>(`${this.apiUrl}/${seasonId}/cup-draw/all`, {});
  }

  resetCupDraw(seasonId: string): Observable<CupDrawStateDto> {
    return this.http.post<CupDrawStateDto>(`${this.apiUrl}/${seasonId}/cup-draw/reset`, {});
  }
}
