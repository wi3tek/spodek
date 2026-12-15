// frontend/src/app/core/services/theme.service.ts
import { Injectable, effect, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly storageKey = 'spoda_theme_dark';
  private readonly christmasStorageKey = 'spoda_theme_christmas';

  isDarkMode = signal<boolean>(this.resolveInitialTheme());
  isChristmasMode = signal<boolean>(this.resolveInitialChristmasTheme());

  constructor() {
    effect(() => {
      const dark = this.isDarkMode();
      if (typeof document !== 'undefined') {
        document.body.classList.toggle('theme-dark', dark);
        document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
          metaTheme.setAttribute('content', dark ? '#16110e' : '#3b2614');
        }
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.storageKey, String(dark));
      }
    });

    effect(() => {
      const christmas = this.isChristmasMode();
      if (typeof document !== 'undefined') {
        document.body.classList.toggle('theme-christmas', christmas);
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.christmasStorageKey, String(christmas));
      }
    });
  }

  private resolveInitialTheme(): boolean {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(this.storageKey);
      if (saved !== null) return saved === 'true';
    }
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  }

  private resolveInitialChristmasTheme(): boolean {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(this.christmasStorageKey);
      if (saved !== null) return saved === 'true';
    }
    return true;
  }

  toggleTheme() {
    this.isDarkMode.update((dark) => !dark);
  }

  toggleChristmasTheme() {
    this.isChristmasMode.update((christmas) => !christmas);
  }
}
