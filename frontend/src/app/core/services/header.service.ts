import { Injectable, inject, signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './auth.service';

export interface HeaderState {
  title: string;
  backLink?: any[] | string | null;
  backText?: string;
  isReadOnly: boolean;
  logoUrl?: string | null;
  isVisible: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class HeaderService {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  private readonly defaultState: HeaderState = {
    title: 'ŚPODA•FC',
    backLink: null,
    backText: undefined,
    logoUrl: '/logo.png',
    isReadOnly: false,
    isVisible: false,
  };

  readonly state = signal<HeaderState>(this.resolveStateForUrl(this.router.url || (typeof window !== 'undefined' ? window.location.pathname : '/')));

  constructor() {
    this.router.events
      .pipe(filter((evt): evt is NavigationStart => evt instanceof NavigationStart))
      .subscribe((evt) => {
        this.state.set(this.resolveStateForUrl(evt.url));
      });
  }

  setState(newState: Partial<HeaderState>) {
    this.state.set({
      ...this.defaultState,
      isVisible: true,
      ...newState,
      logoUrl: newState.logoUrl || this.defaultState.logoUrl,
    });
  }

  private resolveStateForUrl(rawUrl: string): HeaderState {
    const path = rawUrl.split('?')[0].split('#')[0] || '/';
    const isAuthenticated = this.authService.isTokenValid();

    if (
      path.startsWith('/login') ||
      path.startsWith('/privacy') ||
      path.startsWith('/welcome') ||
      path.startsWith('/league/share/')
    ) {
      return { ...this.defaultState, isVisible: false, isReadOnly: true };
    }

    if (path.startsWith('/guide')) {
      return {
        ...this.defaultState,
        title: 'Instrukcja obsługi',
        backLink: isAuthenticated ? '/dashboard' : '/login',
        backText: '← Wróć',
        isReadOnly: !isAuthenticated,
        isVisible: isAuthenticated,
      };
    }

    if (path.startsWith('/changelog')) {
      return {
        ...this.defaultState,
        title: 'Historia wersji',
        backLink: isAuthenticated ? '/dashboard' : '/login',
        backText: '← Wróć',
        isReadOnly: !isAuthenticated,
        isVisible: isAuthenticated,
      };
    }

    if (path.startsWith('/live/')) {
      return {
        ...this.defaultState,
        title: 'Tryb na żywo',
        isReadOnly: true,
        isVisible: true,
      };
    }

    if (path === '/dashboard' || path === '/') {
      return {
        ...this.defaultState,
        title: 'Centrum ligowe',
        isReadOnly: false,
        isVisible: isAuthenticated,
      };
    }

    if (path.startsWith('/messages') || path.startsWith('/profile') || path.startsWith('/admin')) {
      return {
        ...this.defaultState,
        title: 'ŚPODA•FC',
        backLink: '/dashboard',
        backText: 'Ligi',
        isReadOnly: false,
        isVisible: isAuthenticated,
      };
    }

    if (path.startsWith('/players/')) {
      return {
        ...this.defaultState,
        title: 'Statystyki gracza',
        backLink: '/profile',
        backText: 'Profil',
        isReadOnly: false,
        isVisible: isAuthenticated,
      };
    }

    if (path.startsWith('/league/')) {
      return {
        ...this.defaultState,
        title: 'ŚPODA•FC',
        backLink: '/dashboard',
        backText: 'Ligi',
        isReadOnly: false,
        isVisible: isAuthenticated,
      };
    }

    if (path.startsWith('/season/')) {
      return {
        ...this.defaultState,
        title: 'ŚPODA•FC',
        isReadOnly: false,
        isVisible: isAuthenticated,
      };
    }

    return {
      ...this.defaultState,
      isReadOnly: !isAuthenticated,
      isVisible: isAuthenticated,
    };
  }
}
