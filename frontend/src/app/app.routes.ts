import { Router, Routes, UrlTree } from '@angular/router';
import { inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { AuthService } from './core/services/auth.service';

const ensureAuthenticated = (
  authService: AuthService,
  router: Router,
  onAuthenticated: () => boolean | UrlTree,
): boolean | UrlTree | Observable<boolean | UrlTree> => {
  if (authService.isTokenValid()) {
    return onAuthenticated();
  }

  if (!authService.hasSessionHint()) {
    return router.parseUrl('/login');
  }

  return authService.trySilentRefresh().pipe(
    map((res) => (res?.token ? onAuthenticated() : router.parseUrl('/login'))),
    catchError(() => of(router.parseUrl('/login'))),
  );
};

const authGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  return ensureAuthenticated(authService, router, () => true);
};

const onboardingGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  return ensureAuthenticated(authService, router, () =>
    authService.onboardingCompleted() ? true : router.parseUrl('/welcome'),
  );
};

const adminGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  return ensureAuthenticated(authService, router, () =>
    authService.isAdmin() ? true : router.parseUrl('/dashboard'),
  );
};

const guestGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  if (authService.isTokenValid()) {
    return router.parseUrl(authService.onboardingCompleted() ? '/dashboard' : '/welcome');
  }

  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('access_token');
  }
  return true;
};

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login').then((m) => m.LoginComponent),
    canActivate: [guestGuard],
  },
  {
    path: 'welcome',
    loadComponent: () =>
      import('./features/auth/welcome/welcome.component').then((m) => m.WelcomeComponent),
    canActivate: [authGuard],
  },
  {
    path: 'privacy',
    loadComponent: () =>
      import('./features/privacy/privacy.component').then((m) => m.PrivacyComponent),
  },
  {
    path: 'guide',
    loadComponent: () => import('./features/guide/guide.component').then((m) => m.GuideComponent),
  },
  {
    path: 'changelog',
    loadComponent: () =>
      import('./features/changelog/changelog.component').then((m) => m.ChangelogComponent),
  },
  {
    path: 'messages',
    loadComponent: () =>
      import('./features/support/messages.component').then((m) => m.MessagesComponent),
    canActivate: [onboardingGuard],
  },
  {
    path: 'friends',
    loadComponent: () =>
      import('./features/friends/friends.component').then((m) => m.FriendsComponent),
    canActivate: [onboardingGuard],
  },
  {
    path: 'profile',
    loadComponent: () =>
      import('./features/auth/profile/profile.component').then((m) => m.ProfileComponent),
    canActivate: [onboardingGuard],
  },
  {
    path: 'players/:playerId',
    loadComponent: () =>
      import('./features/player-stats/player-career-stats.component').then(
        (m) => m.PlayerCareerStatsComponent,
      ),
    canActivate: [onboardingGuard],
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
    canActivate: [onboardingGuard],
  },

  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },

  {
    path: 'dashboard/league/new',
    redirectTo: '/dashboard',
    pathMatch: 'full',
  },
  {
    path: 'admin',
    loadComponent: () => import('./features/admin/admin.component').then((m) => m.AdminComponent),
    canActivate: [adminGuard],
  },
  {
    path: 'league',
    loadComponent: () => import('./features/admin/admin.component').then((m) => m.AdminComponent),
    canActivate: [adminGuard],
  },
  {
    path: 'league/share/:code',
    loadComponent: () =>
      import('./features/league-share/league-share.component').then((m) => m.LeagueShareComponent),
  },
  {
    path: 'league/:id',
    loadComponent: () =>
      import('./features/league-seasons/league-seasons.component').then(
        (m) => m.LeagueSeasonsComponent,
      ),
    canActivate: [onboardingGuard],
  },
  {
    path: 'season/:id',
    loadComponent: () =>
      import('./features/season/season.component').then((m) => m.SeasonComponent),
    canActivate: [onboardingGuard],
  },
  {
    path: 'live/:code',
    loadComponent: () =>
      import('./features/season/season.component').then((m) => m.SeasonComponent),
  },

  {
    path: '404',
    loadComponent: () =>
      import('./shared/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
  {
    path: '**',
    loadComponent: () =>
      import('./shared/not-found/not-found.component').then((m) => m.NotFoundComponent),
  },
];
