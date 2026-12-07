import { Injectable, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

export type AppNotificationType =
  | 'FRIEND_INVITE'
  | 'FRIEND_ACCEPTED'
  | 'MATCH_ADDED'
  | 'ACCOUNT_LINKED'
  | 'MILESTONE'
  | 'PLAYER_TRANSFER'
  | 'PLAYER_CLAIM_REQUEST'
  | 'PLAYER_CLAIM_ACCEPTED'
  | 'PLAYER_CLAIM_REJECTED'
  | 'PLAYER_CLAIM_UNDONE';

export interface AppNotification {
  id: string;
  type: AppNotificationType | string;
  title: string;
  message: string;
  leagueId?: string | null;
  seasonId?: string | null;
  link: string;
  read: boolean;
  createdAt?: string | null;
}

interface NotificationListResponse {
  unreadCount: number;
  items: AppNotification[];
}

@Injectable({ providedIn: 'root' })
export class NotificationService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  notifications = signal<AppNotification[]>([]);
  unreadCount = signal<number>(0);
  unreadNotifications = computed(() => this.notifications().filter((n) => !n.read));
  activeToast = signal<AppNotification | null>(null);
  lastNotificationEvent = signal<number>(0);

  private sseAbortController: AbortController | null = null;
  private sseReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sseReconnectAttempt = 0;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private activeToken: string | null = null;

  constructor() {
    effect(() => {
      const token = this.authService.getToken();
      const valid = this.authService.isTokenValid();
      const onboarded = this.authService.onboardingCompleted();

      if (token && valid && onboarded) {
        if (this.activeToken !== token) {
          this.activeToken = token;
          this.stopEventStream();
          this.fetchNotifications();
          this.startEventStream(token);
        }
      } else {
        this.activeToken = null;
        this.stopEventStream();
        this.notifications.set([]);
        this.unreadCount.set(0);
        this.dismissToast();
      }
    });
  }

  ngOnDestroy(): void {
    this.stopEventStream();
    this.dismissToast();
  }

  fetchNotifications() {
    if (!this.authService.isTokenValid()) return;
    this.http.get<NotificationListResponse>(`${environment.apiUrl}/notifications`).subscribe({
      next: (res) => {
        this.unreadCount.set(res.unreadCount || 0);
        this.notifications.set(res.items || []);
      },
      error: () => {
        // Ciche pominięcie przy przejściowym błędzie lub wylogowaniu
      },
    });
  }

  markAsRead(id: string) {
    const target = this.notifications().find((n) => n.id === id);
    if (target && !target.read) {
      this.notifications.update((list) =>
        list.map((n) => (n.id === id ? { ...n, read: true } : n)),
      );
      this.unreadCount.update((c) => Math.max(0, c - 1));
    }

    this.http.post<void>(`${environment.apiUrl}/notifications/${encodeURIComponent(id)}/read`, {}).subscribe({
      error: () => {},
    });
  }

  markAllAsRead() {
    this.notifications.update((list) => list.map((n) => ({ ...n, read: true })));
    this.unreadCount.set(0);

    this.http.post<void>(`${environment.apiUrl}/notifications/read-all`, {}).subscribe({
      error: () => {},
    });
  }

  deleteNotification(id: string) {
    const target = this.notifications().find((n) => n.id === id);
    this.notifications.update((list) => list.filter((n) => n.id !== id));
    if (target && !target.read) {
      this.unreadCount.update((c) => Math.max(0, c - 1));
    }

    this.http.delete<void>(`${environment.apiUrl}/notifications/${encodeURIComponent(id)}`).subscribe({
      error: () => this.fetchNotifications(),
    });
  }

  deleteAllNotifications() {
    if (this.notifications().length === 0) return;
    this.notifications.set([]);
    this.unreadCount.set(0);

    this.http.delete<void>(`${environment.apiUrl}/notifications`).subscribe({
      error: () => this.fetchNotifications(),
    });
  }

  dismissToast() {
    this.activeToast.set(null);
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  private showToast(item: AppNotification) {
    this.activeToast.set(item);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.activeToast.set(null);
    }, 8000);
  }

  private stopEventStream() {
    if (this.sseReconnectTimer) {
      clearTimeout(this.sseReconnectTimer);
      this.sseReconnectTimer = null;
    }
    if (this.sseAbortController) {
      this.sseAbortController.abort();
      this.sseAbortController = null;
    }
    this.sseReconnectAttempt = 0;
  }

  private scheduleReconnect(token: string) {
    if (!this.authService.isTokenValid() || this.activeToken !== token) return;
    if (this.sseReconnectTimer) return;
    const delayMs = Math.min(30_000, 3_000 * Math.pow(2, this.sseReconnectAttempt));
    this.sseReconnectAttempt = Math.min(this.sseReconnectAttempt + 1, 4);
    this.sseReconnectTimer = setTimeout(() => {
      this.sseReconnectTimer = null;
      this.startEventStream(token);
    }, delayMs);
  }

  private async startEventStream(token: string) {
    if (typeof window === 'undefined' || !token || !this.authService.isTokenValid()) return;
    if (this.sseAbortController) return;

    const controller = new AbortController();
    this.sseAbortController = controller;

    try {
      const response = await fetch(`${environment.apiUrl}/notifications/stream`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        this.stopEventStream();
        return;
      }
      if (!response.ok || !response.body) {
        this.sseAbortController = null;
        this.scheduleReconnect(token);
        return;
      }

      this.sseReconnectAttempt = 0;
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() || '';
        for (const frame of frames) {
          const dataLines = frame
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart());
          if (dataLines.length > 0) {
            this.handleSsePayload(dataLines.join('\n'));
          }
        }
      }
    } catch {
      // Przerwane przez AbortController lub sieć
    } finally {
      if (this.sseAbortController === controller) {
        this.sseAbortController = null;
        if (!controller.signal.aborted && this.authService.isTokenValid() && this.activeToken === token) {
          this.scheduleReconnect(token);
        }
      }
    }
  }

  private handleSsePayload(rawJson: string) {
    try {
      const data = JSON.parse(rawJson);
      if (!data || data.event === 'connected') return;

      if (data.event === 'notification') {
        const item: AppNotification = {
          id: data.id,
          type: data.type,
          title: data.title,
          message: data.message,
          leagueId: data.leagueId,
          seasonId: data.seasonId,
          link: data.link || '/dashboard',
          read: false,
          createdAt: data.createdAt,
        };
        if (!this.notifications().some((n) => n.id === item.id)) {
          this.notifications.update((list) => [item, ...list].slice(0, 50));
          this.unreadCount.update((c) => c + 1);
        }
        this.showToast(item);
        this.lastNotificationEvent.set(Date.now());
      }
    } catch {
      // Ignorujemy nieprawidłową ramkę
    }
  }
}
