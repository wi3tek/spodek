import { Component, inject, signal, computed, HostListener, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationStart, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { ThemeService } from '../../../core/services/theme.service';
import { AuthService } from '../../../core/services/auth.service';
import { CommonService } from '../../../core/services/common.service';
import { HeaderService } from '../../../core/services/header.service';
import { AppNotification, NotificationService } from '../../../core/services/notification.service';
import { PushNotificationService } from '../../../core/services/push-notification.service';
import { I18nService } from '../../../core/services/i18n.service';
import { APP_VERSION } from '../../../core/constants/app-version';
import { SpodaIconComponent, SpodaIconName } from '../spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, SpodaIconComponent],
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss'],
})
export class HeaderComponent implements OnInit, OnDestroy {
  public themeService = inject(ThemeService);
  public authService = inject(AuthService);
  public commonService = inject(CommonService);
  public notificationService = inject(NotificationService);
  public pushService = inject(PushNotificationService);
  public i18n = inject(I18nService);
  private readonly headerService = inject(HeaderService);
  private readonly router = inject(Router);
  private navSub?: Subscription;
  readonly appVersion = APP_VERSION;

  title = computed(() => {
    const raw = this.headerService.state().title;
    switch (raw) {
      case 'Tryb na żywo':
        return this.i18n.pick('Tryb na żywo', 'Live mode');
      case 'Centrum ligowe':
        return this.i18n.t('nav.leaguesHub');
      case 'Instrukcja obsługi':
        return this.i18n.pick('Instrukcja obsługi', 'User Guide');
      case 'Historia wersji':
        return this.i18n.pick('Historia wersji', 'Version History');
      case 'Statystyki gracza':
        return this.i18n.pick('Statystyki gracza', 'Player Stats');
      case 'Pierwsze kroki':
        return this.i18n.pick('Pierwsze kroki', 'Getting started');
      default:
        return raw;
    }
  });
  backLink = computed(() => this.headerService.state().backLink);
  backText = computed(() => {
    const raw = this.headerService.state().backText;
    if (!raw) return raw;
    switch (raw) {
      case 'Ligi':
        return this.i18n.t('nav.leagues');
      case 'Profil':
        return this.i18n.pick('Profil', 'Profile');
      case '← Wróć':
        return `← ${this.i18n.t('common.back')}`;
      default:
        return raw;
    }
  });
  isReadOnly = computed(() => this.headerService.state().isReadOnly);
  logoUrl = computed(() => this.headerService.state().logoUrl);

  isMobileMenuOpen = signal(false);
  isUserMenuOpen = signal(false);
  isNotifOpen = signal(false);
  isScrolled = signal(false);

  // --- STAN PWA ---
  installPrompt = signal<any>(null);
  isStandalone = signal(false);
  isIOS = signal(false);
  showIosInstruction = signal(false);

  userInitial = computed(() => {
    const n = (this.authService.userName() || 'U').trim();
    return n.charAt(0).toUpperCase();
  });

  ngOnInit() {
    const isStandAlone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    this.isStandalone.set(isStandAlone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    this.isIOS.set(/iphone|ipad|ipod/.test(userAgent));

    this.navSub = this.router.events
      .pipe(filter((evt): evt is NavigationStart => evt instanceof NavigationStart))
      .subscribe(() => {
        this.closeMobileMenu();
        this.isNotifOpen.set(false);
        this.isUserMenuOpen.set(false);
      });
  }

  ngOnDestroy() {
    this.navSub?.unsubscribe();
    this.syncBodyScroll(false);
  }

  @HostListener('window:scroll', [])
  onWindowScroll() {
    this.isScrolled.set(window.scrollY > 20);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event) {
    const target = event.target as HTMLElement | null;
    if (this.isUserMenuOpen() && !target?.closest('.header-user-menu')) {
      this.isUserMenuOpen.set(false);
    }
    if (this.isNotifOpen() && !target?.closest('.notif-menu-wrap')) {
      this.isNotifOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.closeMobileMenu();
    this.isUserMenuOpen.set(false);
    this.isNotifOpen.set(false);
  }

  toggleNotifMenu(event: Event) {
    event.stopPropagation();
    this.isUserMenuOpen.set(false);
    this.isNotifOpen.update((v) => !v);
  }

  openNotification(notif: AppNotification) {
    this.notificationService.dismissToast();
    this.notificationService.markAsRead(notif.id);
    this.isNotifOpen.set(false);
    this.closeMobileMenu();
    const target = notif.link && notif.link.startsWith('/') ? notif.link : '/dashboard';
    this.router.navigateByUrl(target);
  }

  notifIconName(type: string): SpodaIconName {
    if (type === 'FRIEND_INVITE') return 'user-plus';
    if (type === 'FRIEND_ACCEPTED') return 'handshake';
    if (type === 'MATCH_ADDED') return 'football';
    if (type === 'ACCOUNT_LINKED') return 'check';
    if (type === 'MILESTONE') return 'trophy';
    if (type === 'PLAYER_TRANSFER') return 'users';
    if (type.startsWith('PLAYER_CLAIM')) return 'handshake';
    return 'bell';
  }

  toggleUserMenu(event: Event) {
    event.stopPropagation();
    this.isNotifOpen.set(false);
    this.isUserMenuOpen.update((v) => !v);
  }

  closeUserMenu() {
    this.isUserMenuOpen.set(false);
  }

  toggleMobileMenu() {
    this.isMobileMenuOpen.update((open) => {
      const next = !open;
      this.syncBodyScroll(next);
      return next;
    });
  }

  closeMobileMenu() {
    this.isMobileMenuOpen.set(false);
    this.syncBodyScroll(false);
  }

  private syncBodyScroll(locked: boolean) {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = locked ? 'hidden' : '';
    }
  }

  logout() {
    this.closeMobileMenu();
    this.closeUserMenu();
    this.authService.logout();
  }

  @HostListener('window:beforeinstallprompt', ['$event'])
  onBeforeInstallPrompt(event: Event) {
    if (this.isStandalone()) {
      return;
    }
    event.preventDefault();
    this.installPrompt.set(event);
  }

  installPWA() {
    if (this.isIOS()) {
      this.showIosInstruction.set(true);
      setTimeout(() => this.showIosInstruction.set(false), 6000);
      return;
    }

    const promptEvent = this.installPrompt();
    if (promptEvent) {
      promptEvent.prompt();
      promptEvent.userChoice.then((choiceResult: any) => {
        if (choiceResult.outcome === 'accepted') {
          this.isStandalone.set(true);
        }
        this.installPrompt.set(null);
      });
    }
  }
}
