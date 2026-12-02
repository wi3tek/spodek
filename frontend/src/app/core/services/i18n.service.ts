import { Injectable, signal } from '@angular/core';

export type AppLang = 'pl' | 'en';

const STORAGE_KEY = 'spoda_lang';

const DICTIONARY: Record<AppLang, Record<string, string>> = {
  pl: {
    'nav.leagues': 'Ligi',
    'nav.leaguesHub': 'Centrum ligowe',
    'nav.friends': 'Znajomi',
    'nav.messages': 'Wiadomości',
    'nav.guide': 'Instrukcja',
    'nav.admin': 'Admin',
    'nav.adminPanel': 'Panel Admina',
    'nav.profile': 'Mój profil',
    'nav.logout': 'Wyloguj się',
    'nav.exit': 'Wyjdź',
    'nav.navigation': 'Nawigacja',
    'nav.account': 'Konto',
    'nav.app': 'Aplikacja',
    'nav.notifications': 'Powiadomienia',
    'nav.install': 'Zainstaluj',
    'theme.toLight': 'Tryb jasny',
    'theme.toDark': 'Tryb ciemny',
    'season.matches': 'Mecze',
    'season.matchweek': 'Kolejka',
    'season.addMatch': '+ Dodaj Mecz',
    'season.finished': 'Zakończony',
    'season.live': 'W trakcie...',
    'season.standings': 'Tabela',
    'season.stats': 'Statystyki',
    'season.suggestions': 'Sugestie',
    'common.save': 'Zapisz',
    'common.cancel': 'Anuluj',
    'common.close': 'Zamknij',
    'common.delete': 'Usuń',
    'common.edit': 'Edytuj',
    'common.back': 'Wróć',
    'common.add': 'Dodaj',
    'common.search': 'Szukaj...',
    'common.loading': 'Ładowanie...',
    'common.yes': 'Tak',
    'common.no': 'Nie',
  },
  en: {
    'nav.leagues': 'Leagues',
    'nav.leaguesHub': 'League Hub',
    'nav.friends': 'Friends',
    'nav.messages': 'Messages',
    'nav.guide': 'Guide',
    'nav.admin': 'Admin',
    'nav.adminPanel': 'Admin Panel',
    'nav.profile': 'My Profile',
    'nav.logout': 'Log out',
    'nav.exit': 'Exit',
    'nav.navigation': 'Navigation',
    'nav.account': 'Account',
    'nav.app': 'App',
    'nav.notifications': 'Notifications',
    'nav.install': 'Install',
    'theme.toLight': 'Light mode',
    'theme.toDark': 'Dark mode',
    'season.matches': 'Matches',
    'season.matchweek': 'Matchweek',
    'season.addMatch': '+ Add Match',
    'season.finished': 'Finished',
    'season.live': 'Live...',
    'season.standings': 'Standings',
    'season.stats': 'Stats',
    'season.suggestions': 'Suggestions',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.close': 'Close',
    'common.delete': 'Delete',
    'common.edit': 'Edit',
    'common.back': 'Back',
    'common.add': 'Add',
    'common.search': 'Search...',
    'common.loading': 'Loading...',
    'common.yes': 'Yes',
    'common.no': 'No',
  },
};

@Injectable({
  providedIn: 'root',
})
export class I18nService {
  readonly lang = signal<AppLang>(this.loadInitialLang());

  private loadInitialLang(): AppLang {
    if (typeof localStorage === 'undefined') return 'pl';
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'pl';
  }

  setLang(next: AppLang) {
    this.lang.set(next);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, next);
    }
  }

  toggleLang() {
    this.setLang(this.lang() === 'pl' ? 'en' : 'pl');
  }

  t(key: string): string {
    const current = this.lang();
    return DICTIONARY[current][key] ?? DICTIONARY.pl[key] ?? key;
  }

  pick(pl: string, en: string): string {
    return this.lang() === 'en' ? en : pl;
  }

  resolveTeamName(team: any, leagueAlias?: string | null, fallbackName = ''): string {
    if (leagueAlias) return leagueAlias;
    if (!team) return fallbackName;
    if (team.alias) return team.alias;
    if (this.lang() === 'en') {
      return team.nameEn || team.namePl || team.teamName || team.name || fallbackName;
    }
    return team.namePl || team.nameEn || team.teamName || team.name || fallbackName;
  }
}
