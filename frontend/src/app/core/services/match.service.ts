import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class MatchService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/matches`;

  getMatchesBySeason(seasonId: string): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/season/${seasonId}`);
  }

  createMatch(match: any): Observable<any> {
    return this.http.post<any>(this.apiUrl, match);
  }

  updateMatch(id: string, match: any): Observable<any> {
    return this.http.put<any>(`${this.apiUrl}/${id}`, match);
  }

  addComment(matchId: string, comment: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/${matchId}/comments`, { comment });
  }

  deleteMatch(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}
