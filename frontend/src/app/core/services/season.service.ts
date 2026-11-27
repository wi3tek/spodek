import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';
import { Season } from '../models/season.model';
import { SeasonTableEntry } from '../models/season-table-entry-model';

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

  deleteSeason(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  getSeasonTable(seasonId: string): Observable<SeasonTableEntry[]> {
    return this.http.get<SeasonTableEntry[]>(`${this.apiUrl}/${seasonId}/table`);
  }

  getPermissions(seasonId: string): Observable<SeasonPermissions> {
    return this.http.get<SeasonPermissions>(`${this.apiUrl}/${seasonId}/permissions`);
  }

  getEditorCandidates(leagueId: string): Observable<EditorCandidate[]> {
    return this.http.get<EditorCandidate[]>(`${this.apiUrl}/league/${leagueId}/editor-candidates`);
  }
}
