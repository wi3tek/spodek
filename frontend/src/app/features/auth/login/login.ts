import { Component, ElementRef, NgZone, OnInit, ViewChild, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { HeaderService } from '../../../core/services/header.service';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: string;
              size?: string;
              width?: number;
              text?: string;
              shape?: string;
              locale?: string;
            },
          ) => void;
        };
      };
    };
  }
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrls: ['./login.scss'],
})
export class LoginComponent implements OnInit {
  publicLeagueCode = '';
  activeTab: 'login' | 'guest' = 'login';
  credentials = { login: '', password: '' };

  googleClientId = signal<string>('');
  localLoginEnabled = signal<boolean>(false);
  authError = signal<string | null>(null);
  isSigningIn = signal<boolean>(false);

  private googleBtnEl?: ElementRef<HTMLDivElement>;
  private gsiInitialized = false;

  @ViewChild('googleBtnContainer') set googleBtnContainer(el: ElementRef<HTMLDivElement> | undefined) {
    this.googleBtnEl = el;
    if (el) {
      this.tryRenderGoogleButton();
    }
  }

  private authService = inject(AuthService);
  private router = inject(Router);
  private headerService = inject(HeaderService);
  private zone = inject(NgZone);

  ngOnInit() {
    localStorage.removeItem('access_token');
    this.headerService.setState({ isVisible: false });

    this.authService.getAuthConfig().subscribe({
      next: (cfg) => {
        this.googleClientId.set(cfg.googleClientId || '');
        this.localLoginEnabled.set(Boolean(cfg.localLoginEnabled));
        this.tryRenderGoogleButton();
      },
      error: () => {
        this.authError.set('Nie udało się pobrać konfiguracji logowania.');
      },
    });
  }

  private tryRenderGoogleButton(attempt = 0) {
    const clientId = this.googleClientId();
    const container = this.googleBtnEl?.nativeElement;
    if (!clientId || !container) return;

    const googleId = window.google?.accounts?.id;
    if (!googleId) {
      if (attempt < 25) {
        setTimeout(() => this.tryRenderGoogleButton(attempt + 1), 200);
      }
      return;
    }

    if (!this.gsiInitialized) {
      googleId.initialize({
        client_id: clientId,
        callback: (response) => {
          if (!response?.credential) return;
          this.zone.run(() => {
            this.authError.set(null);
            this.isSigningIn.set(true);
            this.authService.loginWithGoogle(response.credential!).subscribe({
              next: () => this.isSigningIn.set(false),
              error: (err) => {
                this.isSigningIn.set(false);
                this.authError.set(err?.error?.message || 'Logowanie przez Google nie powiodło się.');
              },
            });
          });
        },
      });
      this.gsiInitialized = true;
    }

    container.innerHTML = '';
    googleId.renderButton(container, {
      theme: 'outline',
      size: 'large',
      width: 320,
      text: 'signin_with',
      shape: 'pill',
      locale: 'pl',
    });
  }

  onSubmit() {
    this.authError.set(null);
    this.authService.login(this.credentials).subscribe({
      error: (err) => {
        this.authError.set(err?.error?.message || 'Nie udało się zalogować.');
      },
    });
  }

  protected enterAsGuest() {
    const code = this.publicLeagueCode.trim();
    if (code.length > 0) {
      this.router.navigate(['/live', code]);
    } else {
      alert('Proszę podać kod ligi.');
    }
  }
}
