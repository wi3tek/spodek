import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { LeagueMilestonesResponse } from './stats.service';

@Injectable({ providedIn: 'root' })
export class LiveService {
  private http = inject(HttpClient);

  getLiveResults(seasonCode: string): Observable<any> {
    return this.http.get<any>(`${environment.apiUrl}/public/live/${seasonCode}`);
  }

  getLiveMilestones(seasonCode: string): Observable<LeagueMilestonesResponse> {
    return this.http.get<LeagueMilestonesResponse>(
      `${environment.apiUrl}/public/live/milestones/code/${encodeURIComponent(seasonCode)}`,
    );
  }

  streamLiveResults(seasonCode: string): Observable<any> {
    return new Observable((observer) => {
      let eventSource: EventSource | null = null;
      let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
      let reconnectDelayMs = 2000;
      let closedBySubscriber = false;

      const clearReconnectTimer = () => {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
      };

      const connect = () => {
        if (closedBySubscriber) return;
        clearReconnectTimer();
        eventSource?.close();

        const es = new EventSource(`${environment.apiUrl}/public/live/stream/${seasonCode}`);
        eventSource = es;

        es.addEventListener('INIT', () => {
          reconnectDelayMs = 2000;
        });

        es.addEventListener('UPDATE', (event: MessageEvent) => {
          reconnectDelayMs = 2000;
          observer.next(JSON.parse(event.data));
        });

        es.onerror = () => {
          if (closedBySubscriber) return;
          if (es.readyState === EventSource.CLOSED) {
            clearReconnectTimer();
            const delay = reconnectDelayMs;
            reconnectDelayMs = Math.min(reconnectDelayMs * 2, 15000);
            reconnectTimer = setTimeout(connect, delay);
          }
        };
      };

      const handleVisibilityChange = () => {
        if (document.visibilityState !== 'visible' || closedBySubscriber) return;
        if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
          reconnectDelayMs = 2000;
          connect();
        }
      };

      connect();
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibilityChange);
      }

      return () => {
        closedBySubscriber = true;
        clearReconnectTimer();
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleVisibilityChange);
        }
        eventSource?.close();
      };
    });
  }
}
