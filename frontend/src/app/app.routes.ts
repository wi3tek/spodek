import { Router, Routes } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from './core/services/auth.service';

const authGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  if (authService.isTokenValid()) {
    return true;
  }

  return router.parseUrl('/login');
};

const onboardingGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  if (!authService.isTokenValid()) {
    return router.parseUrl('/login');
  }
  if (!authService.onboardingCompleted()) {
    return router.parseUrl('/welcome');
  }
  return true;
};

const adminGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  if (!authService.isTokenValid()) {
    return router.parseUrl('/login');
  }
  if (!authService.isAdmin()) {
    return router.parseUrl('/dashboard');
  }
  return true;
};

const guestGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  if (authService.isTokenValid()) {
    return router.parseUrl(authService.onboardingCompleted() ? '/dashboard' : '/welcome');
  }

  localStorage.removeItem('access_token');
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
    path: 'messages',
    loadComponent: () =>
      import('./features/support/messages.component').then((m) => m.MessagesComponent),
    canActivate: [onboardingGuard],
  },
  {
    path: 'profile',
    loadComponent: () =>
      import('./features/auth/profile/profile.component').then((m) => m.ProfileComponent),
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
    loadComponent: () =>
      import('./features/leagues/league-form/league-form.component').then(
        (m) => m.LeagueFormComponent,
      ),
    canActivate: [onboardingGuard],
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
      import('./features/league-share/league-share.component').then(
        (m) => m.LeagueShareComponent,
      ),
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
