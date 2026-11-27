import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, catchError, firstValueFrom, map, of, shareReplay, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SKIP_LOADING } from '../interceptors/loading.interceptor';

export interface AuthResponse {
  token: string;
  userId: string;
  email: string;
  name: string;
  role: string;
  plan: 'FREE' | 'PRO';
  onboardingCompleted: boolean;
  watchedLeagueIds: string[];
  avatarUrl?: string | null;
  expiresIn: number;
}

export interface OnboardingPayload {
  playedBefore: boolean;
  requestedPlayerAlias?: string;
  description?: string;
}

export interface TransferCandidate {
  userId: string;
  userName: string;
  alias: string;
}

export interface LeagueDeleteItem {
  leagueId: string;
  leagueName: string;
  seasonsCount: number;
  transferCandidates: TransferCandidate[];
}

export interface DeleteAccountPreview {
  emptyOwnedLeaguesCount: number;
  leaguesWithMatches: LeagueDeleteItem[];
  linkedPlayersCount: number;
}

export interface DeleteAccountPayload {
  leagueAction: 'TRANSFER_OWNER' | 'ARCHIVE_PUBLIC' | 'DELETE_ALL';
  transferTargets?: Record<string, string>;
}

export interface AuthConfig {
  googleClientId: string;
  localLoginEnabled: boolean;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private apiUrl = environment.apiUrl;

  private accessToken = signal<string | null>(null);
  public userId = signal<string | null>(null);
  public userEmail = signal<string | null>(null);
  public userName = signal<string | null>(null);
  public userRole = signal<string | null>(null);
  public userPlan = signal<'FREE' | 'PRO'>('FREE');
  public onboardingCompleted = signal<boolean>(true);
  public watchedLeagueIds = signal<string[]>([]);
  public userAvatarUrl = signal<string | null>(null);

  public isAdmin = computed(() => this.userRole() === 'ROLE_ADMIN');
  public isPlayer = computed(
    () => this.userRole() === 'ROLE_PLAYER' || this.userRole() === 'ROLE_ADMIN',
  );
  public isPro = computed(() => this.userPlan() === 'PRO' || this.isAdmin());

  public sessionTimeLeft = signal<number | null>(null);
  public showSessionWarning = signal<boolean>(false);

  private timerRef: ReturnType<typeof setInterval> | null = null;
  private authConfig$?: Observable<AuthConfig>;
  private refreshInFlight$?: Observable<AuthResponse | null>;

  timeleft = 300;

  constructor() {
    localStorage.removeItem('access_token');
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private handleVisibilityChange = () => {
    if (document.visibilityState !== 'visible') return;
    const token = this.accessToken();
    if (!token) return;

    const remaining = this.calculateRemainingSecondsFromToken(token);
    if (remaining <= 0) {
      this.clearTimer();
      this.trySilentRefresh().subscribe((res) => {
        if (!res) {
          this.logout('Sesja wygasła. Zaloguj się ponownie.');
        }
      });
    } else {
      this.startSessionTimer(remaining);
    }
  };

  public getAuthConfig(): Observable<AuthConfig> {
    if (!this.authConfig$) {
      this.authConfig$ = this.http
        .get<AuthConfig>(`${this.apiUrl}/auth/config`, {
          context: new HttpContext().set(SKIP_LOADING, true),
        })
        .pipe(shareReplay(1));
    }
    return this.authConfig$;
  }

  public async restoreSessionOnStartup(): Promise<void> {
    const path = window.location.pathname || '';
    if (path.startsWith('/live/') || path.startsWith('/privacy')) {
      return;
    }

    await firstValueFrom(this.trySilentRefresh());
  }

  public trySilentRefresh(): Observable<AuthResponse | null> {
    if (this.refreshInFlight$) {
      return this.refreshInFlight$;
    }

    this.refreshInFlight$ = this.http
      .post<AuthResponse>(
        `${this.apiUrl}/auth/refresh`,
        {},
        {
          withCredentials: true,
          context: new HttpContext().set(SKIP_LOADING, true),
        },
      )
      .pipe(
        tap((res) => this.handleAuthentication(res)),
        catchError(() => {
          this.clearLocalSession();
          return of(null);
        }),
        tap({
          complete: () => (this.refreshInFlight$ = undefined),
          error: () => (this.refreshInFlight$ = undefined),
        }),
        shareReplay(1),
      );

    return this.refreshInFlight$;
  }

  public loginWithGoogle(idToken: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/auth/google`, { idToken }, { withCredentials: true })
      .pipe(
        tap((response) => {
          this.handleAuthentication(response);
          this.router.navigate([response.onboardingCompleted ? '/dashboard' : '/welcome']);
        }),
      );
  }

  public login(credentials: { login: string; password: string }): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/auth/login`, credentials, { withCredentials: true })
      .pipe(
        tap((response) => {
          this.handleAuthentication(response);
          this.router.navigate([response.onboardingCompleted ? '/dashboard' : '/welcome']);
        }),
      );
  }

  public completeOnboarding(payload: OnboardingPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/auth/onboarding`, payload, { withCredentials: true })
      .pipe(
        tap((response) => {
          this.handleAuthentication(response);
          this.router.navigate(['/dashboard']);
        }),
      );
  }

  public updateMyProfile(payload: {
    name: string;
    avatarUrl?: string | null;
  }): Observable<AuthResponse> {
    return this.http
      .put<AuthResponse>(`${this.apiUrl}/auth/me`, payload, { withCredentials: true })
      .pipe(tap((response) => this.handleAuthentication(response)));
  }

  public getDeletePreview(): Observable<DeleteAccountPreview> {
    return this.http.get<DeleteAccountPreview>(`${this.apiUrl}/auth/me/delete-preview`, {
      withCredentials: true,
    });
  }

  public deleteMyAccount(payload: DeleteAccountPayload): Observable<void> {
    return this.http
      .delete<void>(`${this.apiUrl}/auth/me`, {
        body: payload,
        withCredentials: true,
      })
      .pipe(
        tap(() => {
          this.clearLocalSession();
          this.router.navigateByUrl('/login', { replaceUrl: true });
        }),
      );
  }

  public setWatchedLeagueIds(ids: string[]) {
    this.watchedLeagueIds.set(ids || []);
  }

  public handleAuthentication(res: AuthResponse) {
    this.accessToken.set(res.token);
    this.userId.set(res.userId ?? null);
    this.userEmail.set(res.email);
    this.userName.set(res.name);
    this.userRole.set(res.role || 'ROLE_USER');
    this.userPlan.set(res.plan === 'PRO' ? 'PRO' : 'FREE');
    this.onboardingCompleted.set(res.onboardingCompleted ?? true);
    this.watchedLeagueIds.set(res.watchedLeagueIds || []);
    this.userAvatarUrl.set(res.avatarUrl ?? null);

    const expiresInSeconds = this.calculateRemainingSecondsFromToken(res.token);
    if (expiresInSeconds > 0) {
      this.startSessionTimer(expiresInSeconds);
    } else {
      this.clearLocalSession();
    }
  }

  private calculateRemainingSecondsFromToken(token: string): number {
    try {
      const payloadPart = token.split('.')[1];
      if (!payloadPart) return 0;
      const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
      const decoded = JSON.parse(atob(padded));
      const expirationDateSeconds = decoded.exp;
      const currentSeconds = Math.floor(Date.now() / 1000);
      return expirationDateSeconds - currentSeconds;
    } catch (e) {
      console.error('Błąd parsowania tokena JWT', e);
      return 0;
    }
  }

  public startSessionTimer(expiresInSeconds: number) {
    this.clearTimer();
    this.showSessionWarning.set(false);
    const expiresAtMs = Date.now() + expiresInSeconds * 1000;
    this.updateTimeLeft(expiresAtMs);

    this.timerRef = setInterval(() => {
      this.updateTimeLeft(expiresAtMs);
    }, 1000);
  }

  private updateTimeLeft(expiresAtMs: number) {
    const now = Date.now();
    const left = Math.max(0, Math.floor((expiresAtMs - now) / 1000));
    this.sessionTimeLeft.set(left);
    this.showSessionWarning.set(left > 0 && left <= this.timeleft);

    if (left === 0) {
      this.clearTimer();
      this.trySilentRefresh().subscribe((res) => {
        if (!res) {
          this.logout('Czas sesji dobiegł końca. Zaloguj się ponownie.');
        }
      });
    }
  }

  public refreshToken() {
    this.http
      .post<AuthResponse>(`${this.apiUrl}/auth/refresh`, {}, { withCredentials: true })
      .subscribe({
        next: (res) => this.handleAuthentication(res),
        error: () => this.logout('Nie udało się odświeżyć sesji. Zaloguj się ponownie.'),
      });
  }

  public logout(message?: string) {
    this.clearLocalSession();

    this.http
      .post<void>(
        `${this.apiUrl}/auth/logout`,
        {},
        {
          withCredentials: true,
          context: new HttpContext().set(SKIP_LOADING, true),
        },
      )
      .pipe(catchError(() => of(void 0)))
      .subscribe();

    this.router.navigateByUrl('/login', { replaceUrl: true });
    if (message) {
      setTimeout(() => alert(message), 0);
    }
  }

  private clearLocalSession() {
    this.clearTimer();
    this.accessToken.set(null);
    this.userId.set(null);
    this.userEmail.set(null);
    this.userName.set(null);
    this.userRole.set(null);
    this.userPlan.set('FREE');
    this.onboardingCompleted.set(true);
    this.watchedLeagueIds.set([]);
    this.userAvatarUrl.set(null);
    this.sessionTimeLeft.set(null);
    this.showSessionWarning.set(false);
    localStorage.removeItem('access_token');
  }

  private clearTimer() {
    if (this.timerRef) {
      clearInterval(this.timerRef);
      this.timerRef = null;
    }
  }

  public formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m < 10 ? '0' + m : m}:${s < 10 ? '0' + s : s}`;
  }

  public getToken(): string | null {
    return this.accessToken();
  }

  public isTokenValid(): boolean {
    const token = this.getToken();
    return token ? this.calculateRemainingSecondsFromToken(token) > 0 : false;
  }
}
