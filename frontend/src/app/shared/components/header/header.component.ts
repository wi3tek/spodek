import { Component, inject, signal, computed, HostListener, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ThemeService } from '../../../core/services/theme.service';
import { AuthService } from '../../../core/services/auth.service';
import { CommonService } from '../../../core/services/common.service';
import { HeaderService } from '../../../core/services/header.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss'],
})
export class HeaderComponent implements OnInit {
  public themeService = inject(ThemeService);
  public authService = inject(AuthService);
  public commonService = inject(CommonService);
  private readonly headerService = inject(HeaderService);

  title = computed(() => this.headerService.state().title);
  backLink = computed(() => this.headerService.state().backLink);
  backText = computed(() => this.headerService.state().backText);
  isReadOnly = computed(() => this.headerService.state().isReadOnly);
  logoUrl = computed(() => this.headerService.state().logoUrl);

  isMobileMenuOpen = signal(false);
  isUserMenuOpen = signal(false);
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
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.closeMobileMenu();
    this.isUserMenuOpen.set(false);
  }

  toggleUserMenu(event: Event) {
    event.stopPropagation();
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
