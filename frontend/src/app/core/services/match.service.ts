import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';
import { SKIP_LOADING } from '../interceptors/loading.interceptor';

export interface HeadToHeadSummary {
  homeLabel: string;
  awayLabel: string;
  matches: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  homeGoals: number;
  awayGoals: number;
}

export interface CommentaryInsight {
  category: string;
  badge: string;
  headline: string;
  text: string;
  tone: 'POSITIVE' | 'WARNING' | 'NEUTRAL' | string;
}

export interface CommentaryInsightsResponse {
  leagueId: string;
  format: string;
  headToHead?: HeadToHeadSummary | null;
  insights: CommentaryInsight[];
}

@Injectable({
  providedIn: 'root',
})
export class MatchService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/matches`;

  getMatchesBySeason(seasonId: string, skipLoading = false): Observable<any[]> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.http.get<any[]>(`${this.apiUrl}/season/${seasonId}`, { context });
  }

  getCommentaryInsights(
    leagueId: string,
    homePlayerIds: string[],
    awayPlayerIds: string[],
  ): Observable<CommentaryInsightsResponse> {
    let params = new HttpParams().set('leagueId', leagueId);
    for (const id of homePlayerIds) {
      params = params.append('homePlayerIds', id);
    }
    for (const id of awayPlayerIds) {
      params = params.append('awayPlayerIds', id);
    }
    return this.http.get<CommentaryInsightsResponse>(`${this.apiUrl}/commentary-insights`, {
      params,
      context: new HttpContext().set(SKIP_LOADING, true),
    });
  }

  createMatch(match: any, skipLoading = false): Observable<any> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.http.post<any>(this.apiUrl, match, { context });
  }

  updateMatch(id: string, match: any, skipLoading = false): Observable<any> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.http.put<any>(`${this.apiUrl}/${id}`, match, { context });
  }

  addComment(matchId: string, comment: string): Observable<any> {
    return this.http.post<any>(
      `${this.apiUrl}/${matchId}/comments`,
      { comment },
      { context: new HttpContext().set(SKIP_LOADING, true) },
    );
  }

  deleteMatch(id: string, skipLoading = false): Observable<void> {
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    return this.http.delete<void>(`${this.apiUrl}/${id}`, { context });
  }
}