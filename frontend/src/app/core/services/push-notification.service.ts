import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { SwPush } from '@angular/service-worker';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';
import { I18nService } from './i18n.service';
import { SKIP_LOADING } from '../interceptors/loading.interceptor';

interface PushConfigResponse {
  enabled: boolean;
  publicKey: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class PushNotificationService {
  private readonly swPush = inject(SwPush);
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly apiUrl = `${environment.apiUrl}/notifications`;

  readonly isSupported = signal(this.swPush.isEnabled);
  readonly isServerConfigured = signal(false);
  readonly publicKey = signal<string | null>(null);
  readonly isSubscribed = signal(false);

  readonly canPrompt = computed(
    () => this.isSupported() && this.isServerConfigured() && !this.isSubscribed(),
  );

  constructor() {
    if (this.swPush.isEnabled) {
      this.swPush.subscription.subscribe((sub) => {
        this.isSubscribed.set(Boolean(sub));
      });
      this.swPush.notificationClicks.subscribe((evt) => {
        const url = (evt.notification?.data as any)?.onActionClick?.default?.url;
        if (typeof url === 'string' && url.startsWith('/')) {
          this.router.navigateByUrl(url);
        }
      });
    }

    effect(() => {
      if (this.authService.isTokenValid() && this.swPush.isEnabled) {
        this.loadServerConfig();
      } else {
        this.isServerConfigured.set(false);
        this.publicKey.set(null);
      }
    });
  }

  private loadServerConfig() {
    this.http
      .get<PushConfigResponse>(`${this.apiUrl}/push-config`, {
        context: new HttpContext().set(SKIP_LOADING, true),
      })
      .subscribe({
        next: (cfg) => {
          this.isServerConfigured.set(Boolean(cfg.enabled && cfg.publicKey));
          this.publicKey.set(cfg.publicKey);
        },
        error: () => {
          this.isServerConfigured.set(false);
        },
      });
  }

  async enablePush(): Promise<void> {
    const key = this.publicKey();
    if (!this.swPush.isEnabled || !key) {
      this.toast.show(this.i18n.pick('Powiadomienia Push nie są jeszcze skonfigurowane na tym urządzeniu.', 'Push notifications are not configured on this device yet.'), 'error');
      return;
    }

    try {
      const sub = await this.swPush.requestSubscription({ serverPublicKey: key });
      const json = sub.toJSON();
      const p256dh = json.keys?.['p256dh'];
      const auth = json.keys?.['auth'];

      if (!sub.endpoint || !p256dh || !auth) {
        this.toast.show(this.i18n.pick('Nie udało się odczytać kluczy subskrypcji Push.', 'Failed to read Push subscription keys.'), 'error');
        return;
      }

      await firstValueFrom(
        this.http.post<void>(
          `${this.apiUrl}/push-subscribe`,
          {
            endpoint: sub.endpoint,
            keys: { p256dh, auth },
          },
          { context: new HttpContext().set(SKIP_LOADING, true) },
        ),
      );
      this.isSubscribed.set(true);
      this.toast.show(`🔔 ${this.i18n.pick('Powiadomienia Push zostały włączone!', 'Push notifications enabled!')}`);
    } catch {
      this.toast.show(this.i18n.pick('Brak zgody na powiadomienia Push lub urządzenie ich nie obsługuje.', 'Push permission denied or unsupported on this device.'), 'error');
    }
  }

  async disablePush(): Promise<void> {
    if (!this.swPush.isEnabled) return;
    try {
      const currentSub = await firstValueFrom(this.swPush.subscription);
      if (currentSub?.endpoint) {
        await firstValueFrom(
          this.http.post<void>(
            `${this.apiUrl}/push-unsubscribe`,
            { endpoint: currentSub.endpoint },
            { context: new HttpContext().set(SKIP_LOADING, true) },
          ),
        );
      }
      await this.swPush.unsubscribe();
      this.isSubscribed.set(false);
      this.toast.show(`🔕 ${this.i18n.pick('Wyłączono powiadomienia Push na tym urządzeniu.', 'Push notifications disabled on this device.')}`);
    } catch {
      this.toast.show(this.i18n.pick('Nie udało się wyłączyć powiadomień Push.', 'Failed to disable Push notifications.'), 'error');
    }
  }
}
