import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { League } from '../models/league.model';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class LeagueService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/leagues`;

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

  watchLeague(leagueId: string): Observable<string[]> {
    return this.http.post<string[]>(`${this.apiUrl}/${leagueId}/watch`, {});
  }

  unwatchLeague(leagueId: string): Observable<string[]> {
    return this.http.delete<string[]>(`${this.apiUrl}/${leagueId}/watch`);
  }
}
