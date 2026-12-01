// frontend/src/app/core/services/theme.service.ts
import { Injectable, effect, signal } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class ThemeService {
  private readonly storageKey = 'spoda_theme_dark';

  isDarkMode = signal<boolean>(this.resolveInitialTheme());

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

  toggleTheme() {
    this.isDarkMode.update((dark) => !dark);
  }
}
