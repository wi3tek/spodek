import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class LiveService {
  private http = inject(HttpClient);

  getLiveResults(seasonCode: string): Observable<any> {
    return this.http.get<any>(`${environment.apiUrl}/public/live/${seasonCode}`);
  }

  streamLiveResults(seasonCode: string): Observable<any> {
    return new Observable((observer) => {
      const eventSource = new EventSource(`${environment.apiUrl}/public/live/stream/${seasonCode}`);

      eventSource.addEventListener('UPDATE', (event: MessageEvent) => {
        observer.next(JSON.parse(event.data));
      });

      eventSource.onerror = (error) => {
        console.warn('Utracono połączenie SSE, przeglądarka ponawia próbę w tle...', error);
      };

      return () => {
        eventSource.close();
      };
    });
  }
}
