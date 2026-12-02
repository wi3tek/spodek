import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Observable } from 'rxjs';
import { SKIP_LOADING } from '../interceptors/loading.interceptor';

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
