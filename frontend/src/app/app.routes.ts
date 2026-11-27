import { Router, Routes } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from './core/services/auth.service';
import { LoginComponent } from './features/auth/login/login';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { LeagueFormComponent } from './features/leagues/league-form/league-form.component';
import { AdminComponent } from './features/admin/admin.component';
import { LeagueSeasonsComponent } from './features/league-seasons/league-seasons.component';
import { SeasonComponent } from './features/season/season.component';
import { NotFoundComponent } from './shared/not-found/not-found.component';

const authGuard = () => {
  const router = inject(Router);
  const authService = inject(AuthService);

  if (authService.isTokenValid()) {
    return true;
  }

  return router.parseUrl('/login');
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
    return router.parseUrl('/dashboard');
  }

  localStorage.removeItem('access_token');
  return true;
};

export const routes: Routes = [
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  {
    path: 'privacy',
    loadComponent: () =>
      import('./features/privacy/privacy.component').then((m) => m.PrivacyComponent),
  },
  { path: 'dashboard', component: DashboardComponent, canActivate: [authGuard] },

  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },

  { path: 'dashboard/league/new', component: LeagueFormComponent, canActivate: [adminGuard] },
  { path: 'admin', component: AdminComponent, canActivate: [adminGuard] },
  { path: 'league', component: AdminComponent, canActivate: [adminGuard] },
  { path: 'league/:id', component: LeagueSeasonsComponent, canActivate: [authGuard] },
  { path: 'season/:id', component: SeasonComponent, canActivate: [authGuard] },
  { path: 'live/:code', component: SeasonComponent },

  { path: '404', component: NotFoundComponent },
  { path: '**', component: NotFoundComponent },
];
