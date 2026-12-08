import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';
import {
  CupBracketResponse,
  CupCrossGroupRankingMethod,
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

  getSeasonsByLeague(leagueId: string): Observable<Season[]> {
    return this.http.get<Season[]>(`${this.apiUrl}/league/${leagueId}`);
  }

  getSeasonById(id: string): Observable<Season> {
    return this.http.get<Season>(`${this.apiUrl}/${id}`);
  }

  createSeason(season: Partial<Season>) {
    return this.http.post<Season>(this.apiUrl, season);
  }

  updateSeason(id: string, season: Partial<Season>): Observable<Season> {
    return this.http.put<Season>(`${this.apiUrl}/${id}`, season);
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

  getPermissions(seasonId: string): Observable<SeasonPermissions> {
    return this.http.get<SeasonPermissions>(`${this.apiUrl}/${seasonId}/permissions`);
  }

  getEditorCandidates(leagueId: string): Observable<EditorCandidate[]> {
    return this.http.get<EditorCandidate[]>(`${this.apiUrl}/league/${leagueId}/editor-candidates`);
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
    return this.http.get<CupBracketResponse>(`${this.apiUrl}/${seasonId}/cup-bracket`, { context });
  }

  getCupSchedule(seasonId: string, skipLoading = false): Observable<CupScheduleResponse> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.http.get<CupScheduleResponse>(`${this.apiUrl}/${seasonId}/cup-schedule`, { context });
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
}
