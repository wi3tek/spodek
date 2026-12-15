import { Component, computed, input } from '@angular/core';

export type SpodaIconTone = 'auto' | 'gold' | 'green' | 'blue' | 'teal' | 'violet' | 'red' | 'orange';

type ResolvedTone = Exclude<SpodaIconTone, 'auto'>;

/* Domyślny akcent per ikona; brak wpisu = neutralna (kolor tekstu). */
const ICON_TONES: Partial<Record<string, ResolvedTone>> = {
  stadium: 'gold', trophy: 'gold', star: 'gold', crown: 'gold', key: 'gold',
  football: 'green', check: 'green', target: 'green', chart: 'green',
  assist: 'blue', users: 'blue', 'user-plus': 'blue', user: 'blue', handshake: 'blue',
  share: 'blue', link: 'blue', globe: 'blue', info: 'blue', mail: 'blue', 'message-square': 'blue',
  upload: 'blue', download: 'teal',
  calendar: 'teal', clock: 'teal', table: 'teal',
  shield: 'violet', lock: 'violet', moon: 'violet',
  trash: 'red', 'bell-off': 'red', alert: 'orange', flame: 'orange', sun: 'orange', bell: 'orange',
};

export type SpodaIconName =
  | 'stadium'
  | 'calendar'
  | 'trophy'
  | 'football'
  | 'assist'
  | 'card-yellow'
  | 'card-red'
  | 'users'
  | 'user-plus'
  | 'mail'
  | 'message-square'
  | 'book'
  | 'settings'
  | 'user'
  | 'bell'
  | 'bell-off'
  | 'sun'
  | 'moon'
  | 'smartphone'
  | 'share'
  | 'copy'
  | 'check'
  | 'edit'
  | 'trash'
  | 'eye'
  | 'eye-off'
  | 'lock'
  | 'globe'
  | 'star'
  | 'plus'
  | 'search'
  | 'maximize'
  | 'rotate'
  | 'logout'
  | 'shield'
  | 'clock'
  | 'chart'
  | 'sliders'
  | 'refresh'
  | 'alert'
  | 'info'
  | 'flame'
  | 'handshake'
  | 'key'
  | 'table'
  | 'target'
  | 'link'
  | 'crown'
  | 'upload'
  | 'download'
  | 'chevron-up'
  | 'chevron-down'
  | 'whistle'
  | 'x';

@Component({
  selector: 'app-spoda-icon',
  standalone: true,
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="spoda-svg"
    >
      @switch (name()) {
        @case ('stadium') {
          <ellipse cx="12" cy="8.5" rx="9" ry="3.5" />
          <path d="M3 8.5v7c0 1.93 4.03 3.5 9 3.5s9-1.57 9-3.5v-7" />
          <path d="M7 18.2V14a5 5 0 0 1 10 0v4.2" />
          <path d="M7 5.5V3.5M12 5V3M17 5.5V3.5" />
        }
        @case ('calendar') {
          <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
          <path d="M16 2.5v4M8 2.5v4M3 9.5h18" />
          <path d="M8 13.5h2M14 13.5h2M8 17h2M14 17h2" />
        }
        @case ('trophy') {
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
        }
        @case ('football') {
          <circle cx="12" cy="12" r="10" fill="#fff" stroke-width="1.7" />
          <polygon points="12 8.4 15.42 10.89 14.11 14.91 9.89 14.91 8.58 10.89" fill="currentColor" stroke-width="1" />
          <path d="M12 8.4V5.4M15.42 10.89l2.86-.93M14.11 14.91l1.77 2.43M9.89 14.91l-1.77 2.43M8.58 10.89l-2.86-.93" stroke-width="1.3" />
          <path d="M12 5.4l5.88-1.49.4 6.05M18.28 9.96l3.23 5.13-5.63 2.25M15.88 17.34 12 22l-3.88-4.66M8.12 17.34l-5.63-2.25 3.23-5.13M5.72 9.96l.4-6.05L12 5.4" fill="currentColor" stroke-width="1" />
        }
        @case ('whistle') {
          <path d="M11 3h6a4 4 0 0 1 4 4v1a4 4 0 0 1-4 4h-1.5l-2.5 5H9a5 5 0 1 1 0-10h2V3z" />
          <circle cx="9" cy="12" r="1.5" fill="currentColor" stroke="none" />
          <path d="M17 7h2" />
        }
        @case ('assist') {
          <path d="M3.5 4.5h7l.4 4.2c1.3 1.6 3.4 2.3 5.9 3 2.6.7 4.6 1.9 4.6 4.3V17H3.5Z" fill="currentColor" stroke-width="1.2" />
          <path d="M6 17v3M11 17v3M16 17v3M20.5 17v2.5" stroke-width="2.4" />
          <path d="M11.4 9.8l1.7-1.3M13.6 11.1l1.7-1.3" stroke="#fff" stroke-width="1.3" />
        }
        @case ('card-yellow') {
          <rect x="4.5" y="2" width="15" height="20" rx="2.8" fill="#ffd60a" stroke="#c99a00" stroke-width="1.4" />
        }
        @case ('card-red') {
          <rect x="4.5" y="2" width="15" height="20" rx="2.8" fill="#f00f1a" stroke="#a30008" stroke-width="1.4" />
        }
        @case ('users') {
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        }
        @case ('user-plus') {
          <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="8.5" cy="7" r="4" />
          <line x1="20" y1="8" x2="20" y2="14" />
          <line x1="23" y1="11" x2="17" y2="11" />
        }
        @case ('mail') {
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        }
        @case ('message-square') {
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        }
        @case ('book') {
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
        }
        @case ('settings') {
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.79 1 1.44 1.07H21a2 2 0 1 1 0 4h-.09c-.65.07-1.18.47-1.51 1Z" />
        }
        @case ('user') {
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        }
        @case ('bell') {
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        }
        @case ('bell-off') {
          <path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" />
          <path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          <path d="m2 2 20 20" />
        }
        @case ('sun') {
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        }
        @case ('moon') {
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        }
        @case ('smartphone') {
          <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
          <line x1="12" y1="18" x2="12.01" y2="18" />
        }
        @case ('share') {
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
        }
        @case ('copy') {
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        }
        @case ('check') {
          <polyline points="20 6 9 17 4 12" />
        }
        @case ('edit') {
          <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
        }
        @case ('trash') {
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        }
        @case ('eye') {
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        }
        @case ('eye-off') {
          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
          <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
          <line x1="2" y1="2" x2="22" y2="22" />
        }
        @case ('lock') {
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        }
        @case ('globe') {
          <circle cx="12" cy="12" r="10" />
          <line x1="2" y1="12" x2="22" y2="12" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        }
        @case ('star') {
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        }
        @case ('plus') {
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        }
        @case ('search') {
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        }
        @case ('maximize') {
          <polyline points="15 3 21 3 21 9" />
          <polyline points="9 21 3 21 3 15" />
          <line x1="21" y1="3" x2="14" y2="10" />
          <line x1="3" y1="21" x2="10" y2="14" />
        }
        @case ('rotate') {
          <rect x="4" y="2" width="10" height="16" rx="2" />
          <path d="M18 8a5 5 0 0 1 3 4.5V16l-2.5-2" />
          <path d="M21 16l2.5-2" />
        }
        @case ('logout') {
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        }
        @case ('shield') {
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        }
        @case ('clock') {
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        }
        @case ('chart') {
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        }
        @case ('sliders') {
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        }
        @case ('refresh') {
          <path d="M21 2v6h-6" />
          <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
          <path d="M3 22v-6h6" />
          <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
        }
        @case ('alert') {
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        }
        @case ('flame') {
          <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
        }
        @case ('handshake') {
          <path d="m11 17 2 2a1 1 0 1 0 3-3" />
          <path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" />
          <path d="m21 3 1 11h-2" />
          <path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3" />
          <path d="M3 4h8" />
        }
        @case ('key') {
          <circle cx="7.5" cy="15.5" r="5.5" />
          <path d="m21 2-9.6 9.6" />
          <path d="m15.5 7.5 3 3L22 7l-3-3" />
        }
        @case ('table') {
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M3 9h18M3 15h18M9 9v12" />
        }
        @case ('target') {
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
        }
        @case ('link') {
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        }
        @case ('crown') {
          <path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14" />
        }
        @case ('upload') {
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        }
        @case ('download') {
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        }
        @case ('chevron-up') {
          <polyline points="18 15 12 9 6 15" />
        }
        @case ('chevron-down') {
          <polyline points="6 9 12 15 18 9" />
        }
        @case ('x') {
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        }
      }
    </svg>
  `,
  host: {
    '[attr.data-tone]': 'resolvedTone()',
  },
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
      vertical-align: middle;
      flex-shrink: 0;
    }

    .spoda-svg {
      display: block;
      color: var(--icon-tone, currentColor);
    }

    /* Subtelne akcenty semantyczne — zmienne --tone-* w styles.scss (light/dark) */
    :host([data-tone='gold'])   { --icon-tone: var(--tone-gold); }
    :host([data-tone='green'])  { --icon-tone: var(--tone-green); }
    :host([data-tone='blue'])   { --icon-tone: var(--tone-blue); }
    :host([data-tone='teal'])   { --icon-tone: var(--tone-teal); }
    :host([data-tone='violet']) { --icon-tone: var(--tone-violet); }
    :host([data-tone='red'])    { --icon-tone: var(--tone-red); }
    :host([data-tone='orange']) { --icon-tone: var(--tone-orange); }

    /* Kontekst z własnym kolorem tekstu (ciemne tła, wypełnione przyciski, aktywne badge/zakładki) -> dziedzicz */
    :host-context(.main-header),
    :host-context(.drawer-header),
    :host-context(.masthead-card),
    :host-context(.btn--primary),
    :host-context(.btn--danger),
    :host-context(.btn-primary),
    :host-context(.btn-magic),
    :host-context(.btn-glass),
    :host-context(.btn-comment-submit),
    :host-context(.spoda-badge--active),
    :host-context(.spoda-badge--warn),
    :host-context(.ms-status-pill),
    :host-context(.season-tab-btn.active),
    :host-context(.tab-btn.active),
    :host-context(.status-seg-btn.active),
    :host-context(.side-tab-btn.active),
    :host-context(.s-score-badge) {
      --icon-tone: currentColor !important;
    }
  `],
})
export class SpodaIconComponent {
  name = input.required<SpodaIconName>();
  size = input<number>(16);
  tone = input<SpodaIconTone | 'none'>('auto');

  resolvedTone = computed(() => {
    const t = this.tone();
    if (t === 'none') return null;
    return t === 'auto' ? (ICON_TONES[this.name()] ?? null) : t;
  });
}
