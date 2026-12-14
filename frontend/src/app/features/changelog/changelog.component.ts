import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { SpodaIconComponent } from '../../shared/components/spoda-icon/spoda-icon.component';
import { APP_VERSION } from '../../core/constants/app-version';
import { CHANGELOG_ENTRIES, ReleaseKind } from './changelog.data';

type FilterKind = 'all' | 'major_minor' | ReleaseKind;

@Component({
  selector: 'app-changelog',
  standalone: true,
  imports: [CommonModule, RouterLink, SpodaIconComponent],
  template: `
    <div class="changelog-page" [class.no-header]="!authService.isTokenValid()">
      <div class="changelog-card">
        <div class="changelog-header">
          <div>
            <h1>
              <app-spoda-icon name="info" [size]="22" />
              {{ i18n.pick('Historia wersji', 'Version History') }}
              <span class="current-badge">v{{ appVersion }}</span>
            </h1>
            <p class="lead">
              {{
                i18n.pick(
                  'Skrócony dziennik wdrożeń ŚPODA•FC — co i kiedy zostało dodane od startu aplikacji.',
                  'Concise ŚPODA•FC release log — what was added and when since day one.'
                )
              }}
            </p>
          </div>
          <a
            class="btn btn--secondary btn--sm"
            [routerLink]="authService.isTokenValid() ? '/dashboard' : '/login'"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
            {{ i18n.t('common.back') }}
          </a>
        </div>

        <div class="changelog-toolbar">
          <div class="filter-pills" role="tablist" [attr.aria-label]="i18n.pick('Filtruj wydania', 'Filter releases')">
            <button
              type="button"
              class="filter-pill"
              [class.active]="filterKind() === 'all'"
              (click)="filterKind.set('all')"
            >
              {{ i18n.pick('Wszystkie', 'All') }}
              <span class="pill-count">{{ entries.length }}</span>
            </button>
            <button
              type="button"
              class="filter-pill"
              [class.active]="filterKind() === 'major_minor'"
              (click)="filterKind.set('major_minor')"
            >
              {{ i18n.pick('Główne i funkcje', 'Major & Features') }}
            </button>
            <button
              type="button"
              class="filter-pill"
              [class.active]="filterKind() === 'patch'"
              (click)="filterKind.set('patch')"
            >
              {{ i18n.pick('Poprawki', 'Patches') }}
            </button>
          </div>

          <div class="search-wrap">
            <app-spoda-icon name="search" [size]="14" />
            <input
              type="search"
              class="search-input"
              [value]="query()"
              (input)="onSearch($event)"
              [placeholder]="i18n.pick('Szukaj wersji lub funkcji...', 'Search version or feature...')"
            />
          </div>
        </div>

        <div class="timeline">
          @for (entry of filteredEntries(); track entry.version) {
            <article class="release-card" [class.is-current]="isCurrentVersion(entry.version)">
              <div class="release-head">
                <div class="release-badges">
                  <span class="version-tag">v{{ entry.version }}</span>
                  <span class="kind-tag" [class]="'kind-' + entry.kind">{{ kindLabel(entry.kind) }}</span>
                  @if (isCurrentVersion(entry.version)) {
                    <span class="live-tag">{{ i18n.pick('Aktualna', 'Current') }}</span>
                  }
                </div>
                <time class="release-date">{{ entry.date }}</time>
              </div>

              <h2 class="release-title">
                {{ i18n.lang() === 'en' ? entry.titleEn : entry.titlePl }}
              </h2>

              <ul class="release-items">
                @for (item of i18n.lang() === 'en' ? entry.itemsEn : entry.itemsPl; track item) {
                  <li>{{ item }}</li>
                }
              </ul>
            </article>
          } @empty {
            <div class="empty-state">
              {{ i18n.pick('Brak wydań pasujących do filtra.', 'No releases match the filter.') }}
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .changelog-page {
        min-height: 100vh;
        background: var(--page-bg);
        padding: calc(var(--header-height) + 20px) 16px 40px;

        &.no-header {
          padding-top: 24px;
        }
      }

      .changelog-card {
        max-width: 920px;
        margin: 0 auto;
        background: var(--card-bg, #ffffff);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: var(--radius-lg, 18px);
        box-shadow: var(--card-shadow);
        padding: 24px;
      }

      .changelog-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 14px;
        flex-wrap: wrap;
        border-bottom: 1px solid var(--border-color, #e2e8f0);
        padding-bottom: 16px;
        margin-bottom: 16px;

        h1 {
          margin: 0;
          font-size: 1.5rem;
          color: var(--heading-color);
          display: inline-flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
        }
      }

      .lead {
        margin: 6px 0 0;
        color: var(--text-muted);
        font-size: 0.92rem;
      }

      .current-badge {
        display: inline-block;
        padding: 2px 9px;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 700;
        background: rgba(217, 119, 6, 0.14);
        border: 1px solid rgba(217, 119, 6, 0.35);
        color: var(--accent-gold, #b45309);
      }

      .changelog-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 18px;
      }

      .filter-pills {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .filter-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 999px;
        border: 1px solid var(--border-color, #e2e8f0);
        background: var(--surface-bg, #f8fafc);
        color: var(--text-dark, #334155);
        font-size: 0.82rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;

        &:hover {
          border-color: var(--accent-gold, #d97706);
        }

        &.active {
          background: var(--accent-gold, #d97706);
          border-color: var(--accent-gold, #d97706);
          color: #111827;
        }
      }

      .pill-count {
        font-size: 0.72rem;
        opacity: 0.8;
      }

      .search-wrap {
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 6px 11px;
        border-radius: 10px;
        border: 1px solid var(--border-color, #e2e8f0);
        background: var(--surface-bg, #f8fafc);
        color: var(--text-muted);
        min-width: 220px;
        flex: 0 1 280px;
      }

      .search-input {
        border: none;
        background: transparent;
        outline: none;
        width: 100%;
        font-size: 0.85rem;
        color: var(--text-dark, #0f172a);
      }

      .timeline {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .release-card {
        background: var(--surface-bg, #f8fafc);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 14px;
        padding: 15px 18px;
        transition: border-color 0.15s ease;

        &.is-current {
          border-color: rgba(217, 119, 6, 0.5);
          box-shadow: 0 0 0 1px rgba(217, 119, 6, 0.15);
        }
      }

      .release-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        margin-bottom: 8px;
      }

      .release-badges {
        display: flex;
        align-items: center;
        gap: 7px;
        flex-wrap: wrap;
      }

      .version-tag {
        font-weight: 800;
        font-size: 0.92rem;
        color: var(--heading-color);
        letter-spacing: 0.01em;
      }

      .kind-tag {
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.7rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.04em;

        &.kind-major {
          background: rgba(217, 119, 6, 0.16);
          color: #b45309;
        }

        &.kind-minor {
          background: rgba(37, 99, 235, 0.14);
          color: #2563eb;
        }

        &.kind-patch {
          background: rgba(100, 116, 139, 0.14);
          color: var(--text-muted);
        }
      }

      .live-tag {
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 0.7rem;
        font-weight: 700;
        background: rgba(16, 185, 129, 0.16);
        color: #059669;
      }

      .release-date {
        font-size: 0.78rem;
        font-weight: 600;
        color: var(--text-muted);
        font-variant-numeric: tabular-nums;
      }

      .release-title {
        margin: 0 0 8px;
        font-size: 1rem;
        font-weight: 700;
        color: var(--heading-color);
      }

      .release-items {
        margin: 0;
        padding-left: 18px;
        display: flex;
        flex-direction: column;
        gap: 5px;

        li {
          color: var(--text-dark, #334155);
          font-size: 0.88rem;
          line-height: 1.48;
        }
      }

      .empty-state {
        text-align: center;
        padding: 32px 16px;
        color: var(--text-muted);
        font-size: 0.9rem;
      }

      @media (max-width: 600px) {
        .changelog-page {
          padding: calc(var(--header-height) + 12px) 10px 76px;
        }
        .changelog-card {
          padding: 14px;
          border-radius: var(--radius-md, 14px);
        }
        .search-wrap {
          flex: 1 1 100%;
        }
        .release-card {
          padding: 13px 14px;
        }
      }
    `,
  ],
})
export class ChangelogComponent implements OnInit {
  readonly appVersion = APP_VERSION;
  readonly entries = CHANGELOG_ENTRIES;
  public authService = inject(AuthService);
  public i18n = inject(I18nService);
  private headerService = inject(HeaderService);

  filterKind = signal<FilterKind>('all');
  query = signal('');

  filteredEntries = computed(() => {
    const kind = this.filterKind();
    const q = this.query().trim().toLowerCase();
    const isEn = this.i18n.lang() === 'en';

    return this.entries.filter((entry) => {
      if (kind === 'major_minor' && entry.kind === 'patch') return false;
      if ((kind === 'major' || kind === 'minor' || kind === 'patch') && entry.kind !== kind) {
        return false;
      }
      if (!q) return true;
      const title = isEn ? entry.titleEn : entry.titlePl;
      const items = isEn ? entry.itemsEn : entry.itemsPl;
      return (
        entry.version.toLowerCase().includes(q) ||
        entry.date.toLowerCase().includes(q) ||
        title.toLowerCase().includes(q) ||
        items.some((i) => i.toLowerCase().includes(q))
      );
    });
  });

  ngOnInit() {
    this.headerService.setState({
      title: 'Historia wersji',
      backLink: this.authService.isTokenValid() ? '/dashboard' : '/login',
      backText: '← Wróć',
      isReadOnly: !this.authService.isTokenValid(),
      isVisible: this.authService.isTokenValid(),
    });
  }

  onSearch(event: Event) {
    const input = event.target as HTMLInputElement | null;
    this.query.set(input?.value ?? '');
  }

  isCurrentVersion(entryVersion: string): boolean {
    if (entryVersion === this.appVersion) return true;
    const parts = entryVersion.split('–').map((s) => s.trim());
    return parts.includes(this.appVersion);
  }

  kindLabel(kind: ReleaseKind): string {
    switch (kind) {
      case 'major':
        return 'MAJOR';
      case 'minor':
        return 'MINOR';
      case 'patch':
        return 'PATCH';
    }
  }
}
