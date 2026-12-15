import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import {
  Observable,
  catchError,
  finalize,
  firstValueFrom,
  of,
  retry,
  shareReplay,
  tap,
  throwError,
  timer,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { SKIP_LOADING } from '../interceptors/loading.interceptor';
import { ToastService } from './toast.service';
import { CommonService, PlayerAvatarShape, normalizePlayerAvatarShape } from './common.service';

export interface AuthResponse {
  token: string;
  userId: string;
  email: string;
  name: string;
  givenName?: string | null;
  role: string;
  plan: 'FREE' | 'PRO';
  onboardingCompleted: boolean;
  watchedLeagueIds: string[];
  avatarUrl?: string | null;
  allowLeagueAutoAdd?: boolean;
  expiresIn: number;
}

export interface OnboardingPayload {
  nickname: string;
  allowLeagueAutoAdd?: boolean;
  playedBefore?: boolean;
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
  managedGuestsCount?: number;
  linkedPlayersWithMatchesCount: number;
  emptyLinkedPlayersCount: number;
  managedGuestsWithMatchesCount: number;
  emptyManagedGuestsCount: number;
}

export interface DeleteAccountPayload {
  leagueAction: 'TRANSFER_OWNER' | 'ARCHIVE_PUBLIC' | 'DELETE_ALL';
  transferTargets?: Record<string, string>;
}

export interface AuthConfig {
  googleClientId: string;
  localLoginEnabled: boolean;
  useTeamShield: boolean;
  cupEnabled: boolean;
  playerAvatarShape: PlayerAvatarShape;
}

export interface AccountLimits {
  plan: 'FREE' | 'PRO';
  unlimited: boolean;
  maxOwnedLeagues: number;
  ownedLeaguesCount: number;
  maxSeasonsPerLeague: number;
  maxLeagueRoster: number;
  maxGuests: number;
  managedGuestsCount: number;
  inheritedGuestsCount: number;
  maxEditorsPerSeason: number;
  maxMatchesPerDay: number;
}

@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  private http = inject(HttpClient);
  private router = inject(Router);
  private toast = inject(ToastService);
  private commonService = inject(CommonService);
  private apiUrl = environment.apiUrl;

  private readonly tokenExpiryBufferMs = 10_000;
  private readonly sessionHintKey = 'spoda_session_hint';

  private accessToken = signal<string | null>(null);
  public userId = signal<string | null>(null);
  public userEmail = signal<string | null>(null);
  public userName = signal<string | null>(null);
  public welcomeGivenName = signal<string | null>(null);
  public userRole = signal<string | null>(null);
  public userPlan = signal<'FREE' | 'PRO'>('FREE');
  public onboardingCompleted = signal<boolean>(true);
  public watchedLeagueIds = signal<string[]>([]);
  public userAvatarUrl = signal<string | null>(null);
  public allowLeagueAutoAdd = signal<boolean>(true);
  public accountLimits = signal<AccountLimits | null>(null);

  public isAdmin = computed(() => this.userRole() === 'ROLE_ADMIN');
  public canPlayOrOrganize = computed(
    () => this.onboardingCompleted() && !this.isAdmin(),
  );
  /** @deprecated Użyj canPlayOrOrganize() — zachowane dla kompatybilności wywołań. */
  public isPlayer = this.canPlayOrOrganize;
  public isPro = computed(() => this.userPlan() === 'PRO');

  public sessionTimeLeft = signal<number | null>(null);
  public showSessionWarning = signal<boolean>(false);

  private silentRefreshTimerRef: ReturnType<typeof setTimeout> | null = null;
  private expiryTimerRef: ReturnType<typeof setTimeout> | null = null;
  private authConfig$?: Observable<AuthConfig>;
  private refreshInFlight$?: Observable<AuthResponse | null>;
  private tokenExpiresAtMs: number | null = null;
  private silentRefreshAttemptedForExpMs: number | null = null;
  private isLoggingOut = false;

  private readonly silentRefreshLeadSeconds = 60;

  constructor() {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('access_token');
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  ngOnDestroy(): void {
    this.clearTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private handleVisibilityChange = () => {
    if (document.visibilityState !== 'visible') return;
    const token = this.accessToken();
    if (!token) return;

    const remaining = this.getRemainingSeconds();
    if (remaining <= 10) {
      this.clearTimer();
      this.trySilentRefresh().subscribe({
        next: (res) => {
          if (!res) {
            this.logout('Sesja wygasła. Zaloguj się ponownie.');
          }
        },
        error: () => {
          // Błąd sieciowy podczas wybudzania karty (np. status 0)
        },
      });
    } else {
      this.startSessionTimer(remaining);
    }
  };

  public loadAccountLimits(): void {
    if (!this.accessToken()) return;
    this.http
      .get<AccountLimits>(`${this.apiUrl}/auth/limits`, {
        context: new HttpContext().set(SKIP_LOADING, true),
      })
      .subscribe({
        next: (limits) => this.accountLimits.set(limits),
        error: () => {},
      });
  }

  public getAuthConfig(): Observable<AuthConfig> {
    if (!this.authConfig$) {
      this.authConfig$ = this.http
        .get<AuthConfig>(`${this.apiUrl}/auth/config`, {
          context: new HttpContext().set(SKIP_LOADING, true),
        })
        .pipe(
          tap((cfg) => {
            this.commonService.useTeamShield.set(Boolean(cfg?.useTeamShield));
            this.commonService.cupEnabled.set(Boolean(cfg?.cupEnabled));
            this.commonService.playerAvatarShape.set(normalizePlayerAvatarShape(cfg?.playerAvatarShape));
          }),
          shareReplay(1),
        );
    }
    return this.authConfig$;
  }

  public hasSessionHint(): boolean {
    return typeof localStorage !== 'undefined' && localStorage.getItem(this.sessionHintKey) === '1';
  }

  public async restoreSessionOnStartup(): Promise<void> {
    if (typeof window === 'undefined') {
      return;
    }
    const path = window.location.pathname || '';
    if (path.startsWith('/live/') || path.startsWith('/privacy')) {
      return;
    }
    if (!this.hasSessionHint()) {
      return;
    }

    try {
      await firstValueFrom(this.trySilentRefresh());
    } catch {
      // Brak połączenia z siecią przy starcie
    }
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
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          context: new HttpContext().set(SKIP_LOADING, true),
        },
      )
      .pipe(
        retry({
          count: 2,
          delay: (error: HttpErrorResponse) => {
            if (
              error.status === 0 ||
              error.status === 409 ||
              error.status === 502 ||
              error.status === 503 ||
              error.status === 504
            ) {
              return timer(350);
            }
            return throwError(() => error);
          },
        }),
        tap((res) => this.handleAuthentication(res)),
        catchError((err: HttpErrorResponse) => {
          if (err.status === 401 || err.status === 403) {
            this.clearLocalSession();
            return of(null);
          }
          return throwError(() => err);
        }),
        shareReplay(1),
        finalize(() => {
          this.refreshInFlight$ = undefined;
        }),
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
    allowLeagueAutoAdd?: boolean;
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
    this.isLoggingOut = false;
    this.accessToken.set(res.token);
    this.userId.set(res.userId ?? null);
    this.userEmail.set(res.email);
    this.userName.set(res.name);
    if (res.onboardingCompleted) {
      this.welcomeGivenName.set(null);
    } else if (res.givenName && res.givenName.trim()) {
      this.welcomeGivenName.set(res.givenName.trim());
    }
    const normalizedRole = res.role === 'ROLE_PLAYER' ? 'ROLE_USER' : res.role || 'ROLE_USER';
    this.userRole.set(normalizedRole);
    this.userPlan.set(res.plan === 'PRO' ? 'PRO' : 'FREE');
    this.onboardingCompleted.set(res.onboardingCompleted ?? true);
    this.watchedLeagueIds.set(res.watchedLeagueIds || []);
    this.userAvatarUrl.set(res.avatarUrl ?? null);
    this.allowLeagueAutoAdd.set(res.allowLeagueAutoAdd ?? true);

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.sessionHintKey, '1');
    }

    const expiresInSeconds = this.resolveExpiresInSeconds(res);
    if (expiresInSeconds > 0) {
      this.tokenExpiresAtMs = Date.now() + expiresInSeconds * 1000;
      this.startSessionTimer(expiresInSeconds);
    } else {
      this.clearLocalSession();
    }
  }

  private resolveExpiresInSeconds(res: AuthResponse): number {
    if (typeof res.expiresIn === 'number' && Number.isFinite(res.expiresIn) && res.expiresIn > 0) {
      return Math.floor(res.expiresIn);
    }
    return this.calculateRemainingSecondsFromToken(res.token);
  }

  private getRemainingSeconds(): number {
    if (this.tokenExpiresAtMs !== null) {
      return Math.max(0, Math.floor((this.tokenExpiresAtMs - Date.now()) / 1000));
    }
    const token = this.accessToken();
    return token ? this.calculateRemainingSecondsFromToken(token) : 0;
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
    const expiresAtMs = this.tokenExpiresAtMs ?? Date.now() + expiresInSeconds * 1000;
    this.silentRefreshAttemptedForExpMs = null;

    const now = Date.now();
    const msUntilExpiry = Math.max(0, expiresAtMs - now);
    this.sessionTimeLeft.set(Math.floor(msUntilExpiry / 1000));

    const msUntilSilentRefresh = Math.max(0, msUntilExpiry - this.silentRefreshLeadSeconds * 1000);
    if (msUntilSilentRefresh === 0) {
      this.triggerSilentRefresh(expiresAtMs, msUntilExpiry === 0);
    } else {
      this.silentRefreshTimerRef = setTimeout(() => {
        this.triggerSilentRefresh(expiresAtMs, false);
      }, msUntilSilentRefresh);
    }

    if (msUntilExpiry > 0) {
      this.expiryTimerRef = setTimeout(() => {
        this.sessionTimeLeft.set(0);
        this.triggerSilentRefresh(expiresAtMs, true);
      }, msUntilExpiry);
    }
  }

  private triggerSilentRefresh(expiresAtMs: number, isExpired: boolean) {
    if (!isExpired && this.silentRefreshAttemptedForExpMs === expiresAtMs) {
      return;
    }
    this.silentRefreshAttemptedForExpMs = expiresAtMs;
    this.trySilentRefresh().subscribe({
      next: (res) => {
        if (!res && isExpired) {
          this.logout('Czas sesji dobiegł końca. Zaloguj się ponownie.');
        }
      },
      error: () => {
        if (isExpired) {
          this.sessionTimeLeft.set(0);
          this.showSessionWarning.set(true);
        }
      },
    });
  }

  public refreshToken() {
    this.trySilentRefresh().subscribe({
      next: (res) => {
        if (!res) {
          this.logout('Nie udało się odświeżyć sesji. Zaloguj się ponownie.');
        }
      },
      error: () => this.logout('Nie udało się odświeżyć sesji. Zaloguj się ponownie.'),
    });
  }

  public logout(message?: string) {
    if (this.isLoggingOut) {
      return;
    }
    this.isLoggingOut = true;
    this.clearLocalSession();

    this.http
      .post<void>(
        `${this.apiUrl}/auth/logout`,
        {},
        {
          withCredentials: true,
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          context: new HttpContext().set(SKIP_LOADING, true),
        },
      )
      .pipe(
        catchError(() => of(void 0)),
        finalize(() => {
          this.isLoggingOut = false;
        }),
      )
      .subscribe();

    this.router.navigateByUrl('/login', { replaceUrl: true });
    if (message) {
      this.toast.show(message, 'error');
    }
  }

  private clearLocalSession() {
    this.clearTimer();
    this.tokenExpiresAtMs = null;
    this.accessToken.set(null);
    this.userId.set(null);
    this.userEmail.set(null);
    this.userName.set(null);
    this.welcomeGivenName.set(null);
    this.userRole.set(null);
    this.userPlan.set('FREE');
    this.onboardingCompleted.set(true);
    this.watchedLeagueIds.set([]);
    this.userAvatarUrl.set(null);
    this.allowLeagueAutoAdd.set(true);
    this.sessionTimeLeft.set(null);
    this.showSessionWarning.set(false);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('access_token');
      localStorage.removeItem(this.sessionHintKey);
    }
  }

  private clearTimer() {
    if (this.silentRefreshTimerRef) {
      clearTimeout(this.silentRefreshTimerRef);
      this.silentRefreshTimerRef = null;
    }
    if (this.expiryTimerRef) {
      clearTimeout(this.expiryTimerRef);
      this.expiryTimerRef = null;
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
    if (!token) return false;
    if (this.tokenExpiresAtMs !== null) {
      return this.tokenExpiresAtMs - Date.now() > this.tokenExpiryBufferMs;
    }
    return this.calculateRemainingSecondsFromToken(token) > 10;
  }
}
