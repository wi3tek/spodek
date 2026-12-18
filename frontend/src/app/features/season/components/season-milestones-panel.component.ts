import {
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ActiveStreak,
  DuoMilestoneCategory,
  LeagueAnniversary,
  LeagueMilestonesResponse,
  MilestoneCategory,
  StatsService,
  StreakType,
  UpcomingDuoMilestone,
} from '../../../core/services/stats.service';
import { I18nService } from '../../../core/services/i18n.service';
import { SpodaIconComponent, SpodaIconName } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { SpodaLoaderComponent } from '../../../shared/components/spoda-loader/spoda-loader.component';

type UpcomingFilter = 'ALL' | MilestoneCategory;
type MilestoneScope = 'PRESENT' | 'SEASON';

@Component({
  selector: 'app-season-milestones-panel',
  standalone: true,
  imports: [CommonModule, SpodaIconComponent, PlayerAvatarComponent, SpodaLoaderComponent],
  template: `
    <div class="milestones-wrap animate-in">
      @if (isLoading() && !data()) {
        <div class="card milestones-loader">
          <spoda-loader></spoda-loader>
        </div>
      } @else if (error()) {
        <section class="card empty-box">
          <span class="empty-icon"><app-spoda-icon name="alert" [size]="28" /></span>
          <p>{{ i18n.pick('Nie udało się pobrać jubileuszy ligowych.', 'Failed to load league milestones.') }}</p>
          <button type="button" class="btn btn--secondary btn--sm" (click)="loadMilestones(true)">
            <app-spoda-icon name="refresh" [size]="14" /> {{ i18n.pick('Spróbuj ponownie', 'Retry') }}
          </button>
        </section>
      } @else if (data(); as m) {
        <div class="milestones-info-banner" role="note">
          <span class="info-badge" aria-hidden="true">i</span>
          <span>
            {{
              i18n.pick(
                'Prezentowane jubileusze, serie i postępy są obliczane wyłącznie na podstawie zakończonych meczów (mecze w trakcie nie są wliczane).',
                'Displayed milestones, streaks, and progress are calculated solely from finished matches (ongoing matches are excluded).'
              )
            }}
          </span>
        </div>

        @if (!isFinished()) {
          <div class="card milestones-scope-bar">
            <div class="scope-status">
              <app-spoda-icon name="users" [size]="15" />
              @if (presentSet().size > 0) {
                <span>
                  {{ i18n.pick('Obecni dziś:', 'Present today:') }}
                  <strong>{{ presentSet().size }}</strong>
                  {{ i18n.pick('graczy (dzisiejszy mecz lub kanapa)', 'players (today’s match or bench)') }}
                </span>
              } @else {
                <span>
                  {{ i18n.pick('Brak graczy obecnych dziś (dzisiejszy mecz lub kanapa)', 'No players present today (today’s match or bench)') }}
                </span>
              }
            </div>
            <div class="scope-toggle-group" role="group" [attr.aria-label]="i18n.pick('Zakres widoku', 'View scope')">
              <button
                type="button"
                class="filter-pill"
                [class.active]="scope() === 'PRESENT'"
                (click)="scope.set('PRESENT')"
              >
                {{ i18n.pick('Obecni dziś', 'Present today') }}
              </button>
              <button
                type="button"
                class="filter-pill"
                [class.active]="scope() === 'SEASON'"
                (click)="scope.set('SEASON')"
              >
                {{ i18n.pick('Obecny sezon', 'Current season') }}
              </button>
            </div>
          </div>
        }

        <div class="milestones-grid">
          @if (!isFinished()) {
            <!-- 1. TUŻ PRZED JUBILEUSZEM -->
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="target" [size]="17" /> {{ i18n.pick('Tuż przed jubileuszem', 'Approaching Milestones') }}</h3>
                  <p class="milestone-subtitle">
                    {{
                      scope() === 'SEASON'
                        ? i18n.pick('Gracze obecnego sezonu najbliżej kolejnego progu', 'Current season players closest to the next threshold')
                        : i18n.pick('Obecni dziś gracze najbliżej kolejnego progu', 'Players present today closest to the next threshold')
                    }}
                  </p>
                </div>
                @if (filteredUpcoming().length > 0) {
                  <span class="count-pill">{{ filteredUpcoming().length }}</span>
                }
              </div>

              @if (scopedUpcoming().length > 0) {
                <div class="filter-pills" role="group" [attr.aria-label]="i18n.pick('Filtruj kategorię', 'Filter category')">
                  <button type="button" class="filter-pill" [class.active]="upcomingFilter() === 'ALL'" (click)="upcomingFilter.set('ALL')">
                    {{ i18n.pick('Wszystkie', 'All') }}
                  </button>
                  <button type="button" class="filter-pill" [class.active]="upcomingFilter() === 'MATCHES'" (click)="upcomingFilter.set('MATCHES')">
                    {{ i18n.pick('Mecze', 'Matches') }}
                  </button>
                  <button type="button" class="filter-pill" [class.active]="upcomingFilter() === 'WINS'" (click)="upcomingFilter.set('WINS')">
                    {{ i18n.pick('Wygrane', 'Wins') }}
                  </button>
                  <button type="button" class="filter-pill" [class.active]="upcomingFilter() === 'GOALS'" (click)="upcomingFilter.set('GOALS')">
                    {{ i18n.pick('Gole', 'Goals') }}
                  </button>
                  <button type="button" class="filter-pill" [class.active]="upcomingFilter() === 'ASSISTS'" (click)="upcomingFilter.set('ASSISTS')">
                    {{ i18n.pick('Asysty', 'Assists') }}
                  </button>
                </div>
              }

              <div class="milestone-list">
                @for (item of filteredUpcoming(); track item.playerId + '-' + item.category + '-' + item.nextThreshold) {
                  <div class="upcoming-row" [class.upcoming-row--imminent]="item.remaining === 1">
                    <div class="upcoming-top">
                      <div class="player-badge-wrap">
                        <button
                          type="button"
                          class="clickable-player-btn"
                          [disabled]="isReadOnly()"
                          (click)="playerClickOut.emit(item.playerId)"
                        >
                          <app-player-avatar [alias]="item.playerAlias" [imageUrl]="item.imageUrl" fontSize="0.9rem" />
                        </button>
                        @if (debutantSet().has(item.playerId)) {
                          <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                        }
                      </div>

                      <div class="upcoming-badges">
                        <span class="cat-badge" [attr.data-cat]="item.category">
                          <app-spoda-icon [name]="categoryIcon(item.category)" [size]="12" />
                          {{ categoryTargetLabel(item.category, item.nextThreshold) }}
                        </span>
                        <span class="remaining-pill" [class.remaining-pill--hot]="item.remaining === 1">
                          {{ remainingLabel(item.remaining) }}
                        </span>
                      </div>
                    </div>

                    <div class="progress-track-row">
                      <div class="progress-track" [attr.aria-label]="item.currentValue + ' / ' + item.nextThreshold">
                        <div class="progress-fill" [class.progress-fill--hot]="item.remaining === 1" [style.width.%]="item.progressPercent"></div>
                      </div>
                      <span class="progress-numbers">
                        <strong>{{ item.currentValue }}</strong> / {{ item.nextThreshold }}
                      </span>
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="target" [size]="20" />
                    <span>
                      @if (scope() === 'PRESENT' && scopedUpcoming().length === 0) {
                        {{ i18n.pick('Brak obecnych dziś graczy tuż przed progiem.', 'No players present today close to a milestone.') }}
                      } @else if (scope() === 'SEASON' && scopedUpcoming().length === 0) {
                        {{ i18n.pick('Brak graczy obecnego sezonu tuż przed progiem.', 'No current season players close to a milestone.') }}
                      } @else {
                        {{ i18n.pick('Brak graczy tuż przed progiem w wybranej kategorii.', 'No players close to a milestone in this category.') }}
                      }
                    </span>
                  </div>
                }
              </div>
            </section>

            <!-- 4b. POWROTY -->
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="clock" [size]="17" /> {{ i18n.pick('Powroty', 'Comebacks') }}</h3>
                  <p class="milestone-subtitle">
                    {{
                      scope() === 'SEASON'
                        ? i18n.pick('Gracze obecnego sezonu wracający po przerwie > 60 dni', 'Current season players returning after > 60 days')
                        : i18n.pick('Obecni dziś gracze wracający po przerwie > 60 dni', 'Players present today returning after > 60 days')
                    }}
                  </p>
                </div>
                @if (filteredComebacks().length > 0) {
                  <span class="count-pill count-pill--gold">{{ filteredComebacks().length }}</span>
                }
              </div>

              <div class="milestone-list">
                @for (cb of visibleComebacks(); track cb.playerId) {
                  <div class="milestone-row">
                    <div class="row-left row-left--col">
                      <div class="player-badge-wrap">
                        <button
                          type="button"
                          class="clickable-player-btn"
                          [disabled]="isReadOnly()"
                          (click)="playerClickOut.emit(cb.playerId)"
                        >
                          <app-player-avatar [alias]="cb.playerAlias" [imageUrl]="cb.imageUrl" fontSize="0.9rem" />
                        </button>
                      </div>
                      <span class="ann-meta">
                        @if (cb.onCouchOnly) {
                          {{ i18n.pick('poprzednio', 'prev') }} {{ cb.previousMatchDate | date:'dd.MM.yyyy' }} • {{ i18n.pick('dziś na kanapie', 'on couch today') }}
                        } @else {
                          {{ i18n.pick('poprzednio', 'prev') }} {{ cb.previousMatchDate | date:'dd.MM.yyyy' }} → {{ i18n.pick('powrót', 'back') }} {{ cb.returnDate | date:'dd.MM.yyyy' }}
                        }
                      </span>
                    </div>
                    <div class="row-right">
                      <span class="ann-years-pill" [class.ann-years-pill--today]="cb.gapDays >= 180">
                        {{ comebackGapLabel(cb.gapDays) }}
                      </span>
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="clock" [size]="20" />
                    <span>
                      @if (scope() === 'PRESENT') {
                        {{ i18n.pick('Brak powrotów (> 60 dni) wśród obecnych dziś graczy.', 'No comebacks (> 60 days) among players present today.') }}
                      } @else {
                        {{ i18n.pick('Brak powrotów (> 60 dni) wśród graczy obecnego sezonu.', 'No comebacks (> 60 days) among current season players.') }}
                      }
                    </span>
                  </div>
                }
              </div>

              @if (filteredComebacks().length > 5) {
                <button
                  type="button"
                  class="comebacks-toggle-btn"
                  (click)="showAllComebacks.set(!showAllComebacks())"
                >
                  {{
                    showAllComebacks()
                      ? i18n.pick('Zwiń', 'Collapse')
                      : i18n.pick('Pokaż wszystkie (' + filteredComebacks().length + ')', 'Show all (' + filteredComebacks().length + ')')
                  }}
                </button>
              }
            </section>
          }

          <!-- 2. ZDOBYTE W TYM SEZONIE -->
          <section class="card milestone-card">
            <div class="milestone-card-header">
              <div class="milestone-title-group">
                <h3><app-spoda-icon name="trophy" [size]="17" /> {{ i18n.pick('Zdobyte w tym sezonie', 'Achieved This Season') }}</h3>
                <p class="milestone-subtitle">
                  {{
                    isFinished()
                      ? i18n.pick('Kamienie milowe osiągnięte w tym historycznym sezonie', 'League milestones reached during this season')
                      : i18n.pick('Kamienie milowe osiągnięte podczas obecnego sezonu', 'League milestones reached during the current season')
                  }}
                </p>
              </div>
              @if (m.achievedInSeason.length > 0) {
                <span class="count-pill count-pill--gold">{{ m.achievedInSeason.length }}</span>
              }
            </div>

            <div class="milestone-list">
              @for (item of m.achievedInSeason; track item.matchId + '-' + item.playerId + '-' + item.category + '-' + item.threshold) {
                <div class="milestone-row">
                  <div class="row-left">
                    <div class="player-badge-wrap">
                      <button
                        type="button"
                        class="clickable-player-btn"
                        [disabled]="isReadOnly()"
                        (click)="playerClickOut.emit(item.playerId)"
                      >
                        <app-player-avatar [alias]="item.playerAlias" [imageUrl]="item.imageUrl" fontSize="0.9rem" />
                      </button>
                      @if (debutantSet().has(item.playerId)) {
                        <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                      }
                    </div>
                  </div>
                  <div class="row-right">
                    <span class="achieved-pill">
                      <app-spoda-icon [name]="categoryIcon(item.category)" [size]="12" />
                      {{ achievedLabel(item.category, item.threshold) }}
                    </span>
                    @if (item.achievedAt) {
                      <time class="meta-date">{{ item.achievedAt | date:'dd.MM.yyyy' }}</time>
                    }
                  </div>
                </div>
              } @empty {
                <div class="empty-inline">
                  <app-spoda-icon name="trophy" [size]="20" />
                  <span>{{ i18n.pick('W tym sezonie nie osiągnięto jeszcze żadnego progu.', 'No milestones reached in this season.') }}</span>
                </div>
              }
            </div>
          </section>

          @if (!isFinished()) {
            <!-- 3. AKTYWNE SERIE -->
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="flame" [size]="17" /> {{ i18n.pick('Aktywne serie', 'Active Streaks') }}</h3>
                  <p class="milestone-subtitle">
                    {{
                      scope() === 'SEASON'
                        ? i18n.pick('Aktywne serie graczy obecnego sezonu (3+ wygrane, 5+ bez porażki, 3+ z golem)', 'Active streaks of current season players (3+ wins, 5+ unbeaten, 3+ scoring)')
                        : i18n.pick('Aktywne serie obecnych dziś graczy (3+ wygrane, 5+ bez porażki, 3+ z golem)', 'Active streaks of players present today')
                    }}
                  </p>
                </div>
                @if (filteredActiveStreaks().length > 0) {
                  <span class="count-pill">{{ filteredActiveStreaks().length }}</span>
                }
              </div>

              <div class="milestone-list">
                @for (streak of filteredActiveStreaks(); track streak.playerId + '-' + streak.type) {
                  <div class="milestone-row">
                    <div class="row-left">
                      <div class="player-badge-wrap">
                        <button
                          type="button"
                          class="clickable-player-btn"
                          [disabled]="isReadOnly()"
                          (click)="playerClickOut.emit(streak.playerId)"
                        >
                          <app-player-avatar [alias]="streak.playerAlias" [imageUrl]="streak.imageUrl" fontSize="0.9rem" />
                        </button>
                        @if (debutantSet().has(streak.playerId)) {
                          <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                        }
                      </div>
                    </div>
                    <div class="row-right">
                      <span class="streak-pill" [attr.data-streak]="streak.type">
                        <app-spoda-icon [name]="streakIcon(streak.type)" [size]="12" />
                        {{ streakLabel(streak) }}
                      </span>
                      <span class="streak-count">{{ streak.count }}</span>
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="flame" [size]="20" />
                    <span>
                      @if (scope() === 'PRESENT') {
                        {{ i18n.pick('Brak aktywnych serii wśród obecnych dziś graczy.', 'No active streaks among players present today.') }}
                      } @else {
                        {{ i18n.pick('Brak aktywnych serii wśród graczy obecnego sezonu.', 'No active streaks among current season players.') }}
                      }
                    </span>
                  </div>
                }
              </div>
            </section>

            <!-- 4. ROCZNICE W LIDZE -->
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="calendar" [size]="17" /> {{ i18n.pick('Rocznice w lidze', 'League Anniversaries') }}</h3>
                  <p class="milestone-subtitle">
                    {{
                      scope() === 'SEASON'
                        ? i18n.pick('Okrągłe lata od debiutu w lidze graczy obecnego sezonu (±14 dni)', 'Full years since league debut for current season players (±14 days)')
                        : i18n.pick('Okrągłe lata od debiutu w lidze obecnych dziś graczy (±14 dni)', 'Full years since league debut for players present today (±14 days)')
                    }}
                  </p>
                </div>
                @if (filteredAnniversaries().length > 0) {
                  <span class="count-pill count-pill--teal">{{ filteredAnniversaries().length }}</span>
                }
              </div>

              <div class="milestone-list">
                @for (ann of filteredAnniversaries(); track ann.playerId + '-' + ann.years) {
                  <div class="milestone-row" [class.milestone-row--today]="ann.daysOffset === 0">
                    <div class="row-left row-left--col">
                      <div class="player-badge-wrap">
                        <button
                          type="button"
                          class="clickable-player-btn"
                          [disabled]="isReadOnly()"
                          (click)="playerClickOut.emit(ann.playerId)"
                        >
                          <app-player-avatar [alias]="ann.playerAlias" [imageUrl]="ann.imageUrl" fontSize="0.9rem" />
                        </button>
                        @if (debutantSet().has(ann.playerId)) {
                          <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                        }
                      </div>
                      <span class="ann-meta">
                        {{ i18n.pick('Debiut:', 'Debut:') }} {{ ann.firstMatchDate | date:'dd.MM.yyyy' }} · {{ ann.matchesPlayed }} {{ i18n.pick('m.', 'MP') }}
                      </span>
                    </div>
                    <div class="row-right">
                      <span class="ann-years-pill" [class.ann-years-pill--today]="ann.daysOffset === 0">
                        {{ yearsLabel(ann.years) }}
                      </span>
                      <span class="ann-offset" [class.ann-offset--today]="ann.daysOffset === 0">
                        {{ offsetLabel(ann) }}
                      </span>
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="calendar" [size]="20" />
                    <span>
                      @if (scope() === 'PRESENT') {
                        {{ i18n.pick('Brak rocznic debiutu wśród obecnych dziś graczy (±14 dni).', 'No debut anniversaries among players present today (±14 days).') }}
                      } @else {
                        {{ i18n.pick('Brak rocznic debiutu wśród graczy obecnego sezonu (±14 dni).', 'No debut anniversaries among current season players (±14 days).') }}
                      }
                    </span>
                  </div>
                }
              </div>
            </section>

            <!-- 4b. POWROTY -->
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="clock" [size]="17" /> {{ i18n.pick('Powroty', 'Comebacks') }}</h3>
                  <p class="milestone-subtitle">
                    {{
                      scope() === 'SEASON'
                        ? i18n.pick('Gracze obecnego sezonu wracający po przerwie > 60 dni', 'Current season players returning after > 60 days')
                        : i18n.pick('Obecni dziś gracze wracający po przerwie > 60 dni', 'Players present today returning after > 60 days')
                    }}
                  </p>
                </div>
                @if (filteredComebacks().length > 0) {
                  <span class="count-pill count-pill--gold">{{ filteredComebacks().length }}</span>
                }
              </div>

              <div class="milestone-list">
                @for (cb of visibleComebacks(); track cb.playerId) {
                  <div class="milestone-row">
                    <div class="row-left row-left--col">
                      <div class="player-badge-wrap">
                        <button
                          type="button"
                          class="clickable-player-btn"
                          [disabled]="isReadOnly()"
                          (click)="playerClickOut.emit(cb.playerId)"
                        >
                          <app-player-avatar [alias]="cb.playerAlias" [imageUrl]="cb.imageUrl" fontSize="0.9rem" />
                        </button>
                      </div>
                      <span class="ann-meta">
                        @if (cb.onCouchOnly) {
                          {{ i18n.pick('poprzednio', 'prev') }} {{ cb.previousMatchDate | date:'dd.MM.yyyy' }} • {{ i18n.pick('dziś na kanapie', 'on couch today') }}
                        } @else {
                          {{ i18n.pick('poprzednio', 'prev') }} {{ cb.previousMatchDate | date:'dd.MM.yyyy' }} → {{ i18n.pick('powrót', 'back') }} {{ cb.returnDate | date:'dd.MM.yyyy' }}
                        }
                      </span>
                    </div>
                    <div class="row-right">
                      <span class="ann-years-pill" [class.ann-years-pill--today]="cb.gapDays >= 180">
                        {{ comebackGapLabel(cb.gapDays) }}
                      </span>
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="clock" [size]="20" />
                    <span>
                      @if (scope() === 'PRESENT') {
                        {{ i18n.pick('Brak powrotów (> 60 dni) wśród obecnych dziś graczy.', 'No comebacks (> 60 days) among players present today.') }}
                      } @else {
                        {{ i18n.pick('Brak powrotów (> 60 dni) wśród graczy obecnego sezonu.', 'No comebacks (> 60 days) among current season players.') }}
                      }
                    </span>
                  </div>
                }
              </div>

              @if (filteredComebacks().length > 5) {
                <button
                  type="button"
                  class="comebacks-toggle-btn"
                  (click)="showAllComebacks.set(!showAllComebacks())"
                >
                  {{
                    showAllComebacks()
                      ? i18n.pick('Zwiń', 'Collapse')
                      : i18n.pick('Pokaż wszystkie (' + filteredComebacks().length + ')', 'Show all (' + filteredComebacks().length + ')')
                  }}
                </button>
              }
            </section>
          }

          @if (showDuoSections()) {
            @if (!isFinished()) {
              <!-- 5. DUETY 2v2 — TUŻ PRZED PROGIEM -->
              <section class="card milestone-card">
                <div class="milestone-card-header">
                  <div class="milestone-title-group">
                    <h3><app-spoda-icon name="handshake" [size]="17" /> {{ i18n.pick('Duety 2v2 — Tuż przed progiem', '2v2 Duos — Approaching') }}</h3>
                    <p class="milestone-subtitle">
                      {{
                        scope() === 'SEASON'
                          ? i18n.pick('Pary obecnego sezonu najbliżej kolejnego progu 2v2', 'Current season pairs closest to the next 2v2 threshold')
                          : i18n.pick('Obecne dziś pary najbliżej kolejnego progu 2v2', 'Pairs present today closest to the next 2v2 threshold')
                      }}
                    </p>
                  </div>
                  @if (filteredUpcomingDuos().length > 0) {
                    <span class="count-pill">{{ filteredUpcomingDuos().length }}</span>
                  }
                </div>

                <div class="milestone-list">
                  @for (duo of filteredUpcomingDuos(); track duo.playerOneId + '-' + duo.playerTwoId + '-' + duo.category + '-' + duo.nextThreshold) {
                    <div class="upcoming-row" [class.upcoming-row--imminent]="duo.remaining === 1">
                      <div class="upcoming-top">
                        <div class="duo-pair">
                          <div class="player-badge-wrap">
                            <button
                              type="button"
                              class="clickable-player-btn"
                              [disabled]="isReadOnly()"
                              (click)="playerClickOut.emit(duo.playerOneId)"
                            >
                              <app-player-avatar [alias]="duo.playerOneAlias" [imageUrl]="duo.playerOneImageUrl" fontSize="0.86rem" />
                            </button>
                            @if (debutantSet().has(duo.playerOneId)) {
                              <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                            }
                          </div>
                          <span class="duo-sep">+</span>
                          <div class="player-badge-wrap">
                            <button
                              type="button"
                              class="clickable-player-btn"
                              [disabled]="isReadOnly()"
                              (click)="playerClickOut.emit(duo.playerTwoId)"
                            >
                              <app-player-avatar [alias]="duo.playerTwoAlias" [imageUrl]="duo.playerTwoImageUrl" fontSize="0.86rem" />
                            </button>
                            @if (debutantSet().has(duo.playerTwoId)) {
                              <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                            }
                          </div>
                        </div>

                        <div class="upcoming-badges">
                          <span class="cat-badge" [attr.data-cat]="duo.category">
                            <app-spoda-icon [name]="duoCategoryIcon(duo.category)" [size]="12" />
                            {{ duoTargetLabel(duo.category, duo.nextThreshold) }}
                          </span>
                          <span class="remaining-pill" [class.remaining-pill--hot]="duo.remaining === 1">
                            {{ remainingLabel(duo.remaining) }}
                          </span>
                        </div>
                      </div>

                      <div class="progress-track-row">
                        <div class="progress-track" [attr.aria-label]="duo.currentValue + ' / ' + duo.nextThreshold">
                          <div class="progress-fill" [class.progress-fill--hot]="duo.remaining === 1" [style.width.%]="duo.progressPercent"></div>
                        </div>
                        <span class="progress-numbers">
                          <strong>{{ duo.currentValue }}</strong> / {{ duo.nextThreshold }}
                        </span>
                      </div>
                    </div>
                  } @empty {
                    <div class="empty-inline">
                      <app-spoda-icon name="handshake" [size]="20" />
                      <span>
                        @if (scope() === 'PRESENT') {
                          {{ i18n.pick('Brak obecnych dziś duetów tuż przed progiem.', 'No duos present today close to a threshold.') }}
                        } @else {
                          {{ i18n.pick('Brak duetów obecnego sezonu tuż przed progiem.', 'No current season duos close to a threshold.') }}
                        }
                      </span>
                    </div>
                  }
                </div>
              </section>
            }

            <!-- 6. DUETY 2v2 — ZDOBYTE W SEZONIE -->
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="handshake" [size]="17" /> {{ i18n.pick('Duety 2v2 — Zdobyte w sezonie', '2v2 Duos — Achieved') }}</h3>
                  <p class="milestone-subtitle">
                    {{ i18n.pick('Wspólne kamienie milowe par 2-osobowych w tym sezonie', 'Shared 2v2 duo milestones reached in this season') }}
                  </p>
                </div>
                @if ((m.achievedDuos?.length ?? 0) > 0) {
                  <span class="count-pill count-pill--gold">{{ m.achievedDuos?.length }}</span>
                }
              </div>

              <div class="milestone-list">
                @for (duo of m.achievedDuos ?? []; track duo.matchId + '-' + duo.playerOneId + '-' + duo.playerTwoId + '-' + duo.category + '-' + duo.threshold) {
                  <div class="milestone-row">
                    <div class="row-left">
                      <div class="duo-pair">
                        <div class="player-badge-wrap">
                          <button
                            type="button"
                            class="clickable-player-btn"
                            [disabled]="isReadOnly()"
                            (click)="playerClickOut.emit(duo.playerOneId)"
                          >
                            <app-player-avatar [alias]="duo.playerOneAlias" [imageUrl]="duo.playerOneImageUrl" fontSize="0.86rem" />
                          </button>
                          @if (debutantSet().has(duo.playerOneId)) {
                            <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                          }
                        </div>
                        <span class="duo-sep">+</span>
                        <div class="player-badge-wrap">
                          <button
                            type="button"
                            class="clickable-player-btn"
                            [disabled]="isReadOnly()"
                            (click)="playerClickOut.emit(duo.playerTwoId)"
                          >
                            <app-player-avatar [alias]="duo.playerTwoAlias" [imageUrl]="duo.playerTwoImageUrl" fontSize="0.86rem" />
                          </button>
                          @if (debutantSet().has(duo.playerTwoId)) {
                            <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                          }
                        </div>
                      </div>
                    </div>
                    <div class="row-right">
                      <span class="achieved-pill">
                        <app-spoda-icon [name]="duoCategoryIcon(duo.category)" [size]="12" />
                        {{ duoTargetLabel(duo.category, duo.threshold) }}
                      </span>
                      @if (duo.achievedAt) {
                        <time class="meta-date">{{ duo.achievedAt | date:'dd.MM.yyyy' }}</time>
                      }
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="handshake" [size]="20" />
                    <span>{{ i18n.pick('W tym sezonie żaden duet nie osiągnął jeszcze progu.', 'No duo milestones reached in this season.') }}</span>
                  </div>
                }
              </div>
            </section>

            <!-- 4b. POWROTY -->
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="clock" [size]="17" /> {{ i18n.pick('Powroty', 'Comebacks') }}</h3>
                  <p class="milestone-subtitle">
                    {{
                      scope() === 'SEASON'
                        ? i18n.pick('Gracze obecnego sezonu wracający po przerwie > 60 dni', 'Current season players returning after > 60 days')
                        : i18n.pick('Obecni dziś gracze wracający po przerwie > 60 dni', 'Players present today returning after > 60 days')
                    }}
                  </p>
                </div>
                @if (filteredComebacks().length > 0) {
                  <span class="count-pill count-pill--gold">{{ filteredComebacks().length }}</span>
                }
              </div>

              <div class="milestone-list">
                @for (cb of visibleComebacks(); track cb.playerId) {
                  <div class="milestone-row">
                    <div class="row-left row-left--col">
                      <div class="player-badge-wrap">
                        <button
                          type="button"
                          class="clickable-player-btn"
                          [disabled]="isReadOnly()"
                          (click)="playerClickOut.emit(cb.playerId)"
                        >
                          <app-player-avatar [alias]="cb.playerAlias" [imageUrl]="cb.imageUrl" fontSize="0.9rem" />
                        </button>
                      </div>
                      <span class="ann-meta">
                        @if (cb.onCouchOnly) {
                          {{ i18n.pick('poprzednio', 'prev') }} {{ cb.previousMatchDate | date:'dd.MM.yyyy' }} • {{ i18n.pick('dziś na kanapie', 'on couch today') }}
                        } @else {
                          {{ i18n.pick('poprzednio', 'prev') }} {{ cb.previousMatchDate | date:'dd.MM.yyyy' }} → {{ i18n.pick('powrót', 'back') }} {{ cb.returnDate | date:'dd.MM.yyyy' }}
                        }
                      </span>
                    </div>
                    <div class="row-right">
                      <span class="ann-years-pill" [class.ann-years-pill--today]="cb.gapDays >= 180">
                        {{ comebackGapLabel(cb.gapDays) }}
                      </span>
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="clock" [size]="20" />
                    <span>
                      @if (scope() === 'PRESENT') {
                        {{ i18n.pick('Brak powrotów (> 60 dni) wśród obecnych dziś graczy.', 'No comebacks (> 60 days) among players present today.') }}
                      } @else {
                        {{ i18n.pick('Brak powrotów (> 60 dni) wśród graczy obecnego sezonu.', 'No comebacks (> 60 days) among current season players.') }}
                      }
                    </span>
                  </div>
                }
              </div>

              @if (filteredComebacks().length > 5) {
                <button
                  type="button"
                  class="comebacks-toggle-btn"
                  (click)="showAllComebacks.set(!showAllComebacks())"
                >
                  {{
                    showAllComebacks()
                      ? i18n.pick('Zwiń', 'Collapse')
                      : i18n.pick('Pokaż wszystkie (' + filteredComebacks().length + ')', 'Show all (' + filteredComebacks().length + ')')
                  }}
                </button>
              }
            </section>
          }

          <!-- 7. DEBIUTANCI SEZONU -->
          @if (isFinished() || (m.debutants?.length ?? 0) > 0) {
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="user-plus" [size]="17" /> {{ i18n.pick('Debiutanci sezonu', 'Season Debutants') }}</h3>
                  <p class="milestone-subtitle">
                    {{ i18n.pick('Gracze, którzy rozegrali swój pierwszy mecz w tej lidze w tym sezonie', 'Players who played their first ever league match in this season') }}
                  </p>
                </div>
                @if ((m.debutants?.length ?? 0) > 0) {
                  <span class="count-pill count-pill--teal">{{ m.debutants?.length }}</span>
                }
              </div>

              <div class="milestone-list">
                @for (deb of m.debutants ?? []; track deb.playerId) {
                  <div class="milestone-row">
                    <div class="row-left">
                      <div class="player-badge-wrap">
                        <button
                          type="button"
                          class="clickable-player-btn"
                          [disabled]="isReadOnly()"
                          (click)="playerClickOut.emit(deb.playerId)"
                        >
                          <app-player-avatar [alias]="deb.playerAlias" [imageUrl]="deb.imageUrl" fontSize="0.9rem" />
                        </button>
                        <span class="debutant-badge" [title]="debutantTooltip()">D</span>
                      </div>
                    </div>
                    <div class="row-right">
                      <span class="debutant-pill">{{ i18n.pick('Debiutant', 'Debutant') }}</span>
                      @if (deb.debutAt) {
                        <time class="meta-date">{{ deb.debutAt | date:'dd.MM.yyyy' }}</time>
                      }
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="user-plus" [size]="20" />
                    <span>{{ i18n.pick('Brak nowych debiutantów w tym sezonie.', 'No league debutants in this season.') }}</span>
                  </div>
                }
              </div>
            </section>

            <!-- 4b. POWROTY -->
            <section class="card milestone-card">
              <div class="milestone-card-header">
                <div class="milestone-title-group">
                  <h3><app-spoda-icon name="clock" [size]="17" /> {{ i18n.pick('Powroty', 'Comebacks') }}</h3>
                  <p class="milestone-subtitle">
                    {{
                      scope() === 'SEASON'
                        ? i18n.pick('Gracze obecnego sezonu wracający po przerwie > 60 dni', 'Current season players returning after > 60 days')
                        : i18n.pick('Obecni dziś gracze wracający po przerwie > 60 dni', 'Players present today returning after > 60 days')
                    }}
                  </p>
                </div>
                @if (filteredComebacks().length > 0) {
                  <span class="count-pill count-pill--gold">{{ filteredComebacks().length }}</span>
                }
              </div>

              <div class="milestone-list">
                @for (cb of visibleComebacks(); track cb.playerId) {
                  <div class="milestone-row">
                    <div class="row-left row-left--col">
                      <div class="player-badge-wrap">
                        <button
                          type="button"
                          class="clickable-player-btn"
                          [disabled]="isReadOnly()"
                          (click)="playerClickOut.emit(cb.playerId)"
                        >
                          <app-player-avatar [alias]="cb.playerAlias" [imageUrl]="cb.imageUrl" fontSize="0.9rem" />
                        </button>
                      </div>
                      <span class="ann-meta">
                        @if (cb.onCouchOnly) {
                          {{ i18n.pick('poprzednio', 'prev') }} {{ cb.previousMatchDate | date:'dd.MM.yyyy' }} • {{ i18n.pick('dziś na kanapie', 'on couch today') }}
                        } @else {
                          {{ i18n.pick('poprzednio', 'prev') }} {{ cb.previousMatchDate | date:'dd.MM.yyyy' }} → {{ i18n.pick('powrót', 'back') }} {{ cb.returnDate | date:'dd.MM.yyyy' }}
                        }
                      </span>
                    </div>
                    <div class="row-right">
                      <span class="ann-years-pill" [class.ann-years-pill--today]="cb.gapDays >= 180">
                        {{ comebackGapLabel(cb.gapDays) }}
                      </span>
                    </div>
                  </div>
                } @empty {
                  <div class="empty-inline">
                    <app-spoda-icon name="clock" [size]="20" />
                    <span>
                      @if (scope() === 'PRESENT') {
                        {{ i18n.pick('Brak powrotów (> 60 dni) wśród obecnych dziś graczy.', 'No comebacks (> 60 days) among players present today.') }}
                      } @else {
                        {{ i18n.pick('Brak powrotów (> 60 dni) wśród graczy obecnego sezonu.', 'No comebacks (> 60 days) among current season players.') }}
                      }
                    </span>
                  </div>
                }
              </div>

              @if (filteredComebacks().length > 5) {
                <button
                  type="button"
                  class="comebacks-toggle-btn"
                  (click)="showAllComebacks.set(!showAllComebacks())"
                >
                  {{
                    showAllComebacks()
                      ? i18n.pick('Zwiń', 'Collapse')
                      : i18n.pick('Pokaż wszystkie (' + filteredComebacks().length + ')', 'Show all (' + filteredComebacks().length + ')')
                  }}
                </button>
              }
            </section>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .milestones-wrap {
        width: 100%;
      }

      .milestones-loader {
        padding: 40px 20px;
        display: flex;
        justify-content: center;
      }

      .milestones-info-banner {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        margin-bottom: 14px;
        border-radius: 12px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        color: var(--text-muted);
        font-size: 0.8rem;
        line-height: 1.4;
      }

      .info-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        width: 18px;
        height: 18px;
        border-radius: 999px;
        font-size: 0.72rem;
        font-weight: 800;
        font-style: normal;
        background: rgba(59, 130, 246, 0.14);
        border: 1px solid rgba(59, 130, 246, 0.35);
        color: #1d4ed8;
      }

      :host-context([data-theme='dark']) .info-badge {
        color: #93c5fd;
      }

      .milestones-grid {
        display: flex;
        flex-direction: column;
        gap: 18px;

        @media (min-width: 920px) {
          display: block;
          column-count: 2;
          column-gap: 18px;
          padding: 2px;
        }
      }

      .milestone-card {
        display: flex;
        flex-direction: column;
        gap: 14px;
        min-width: 0;

        @media (min-width: 920px) {
          break-inside: avoid;
          -webkit-column-break-inside: avoid;
          page-break-inside: avoid;
          margin-bottom: 18px;
          width: 100%;
          box-sizing: border-box;
        }
      }

      .milestone-card-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;

        h3 {
          margin: 0;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 1rem;
          color: var(--text-dark);
        }
      }

      .milestone-subtitle {
        margin: 3px 0 0;
        font-size: 0.78rem;
        color: var(--text-muted);
      }

      .count-pill {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 26px;
        height: 24px;
        padding: 0 8px;
        border-radius: 999px;
        font-size: 0.76rem;
        font-weight: 800;
        background: var(--surface-bg);
        color: var(--text-dark);
        border: 1px solid var(--border-color);
        flex-shrink: 0;

        &--gold {
          background: var(--beer-gold-soft);
          border-color: color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
          color: var(--heading-color);
        }

        &--teal {
          background: rgba(13, 148, 136, 0.12);
          border-color: rgba(13, 148, 136, 0.3);
          color: #0f766e;
        }
      }

      .filter-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .filter-pill {
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
        color: var(--text-muted);
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 0.74rem;
        font-weight: 700;
        cursor: pointer;

        &.active {
          background: var(--header-gradient);
          color: #ffffff;
          border-color: transparent;
        }
      }

      .milestone-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: 460px;
        overflow-y: auto;
        padding-right: 4px;

        &::-webkit-scrollbar {
          width: 4px;
        }

        &::-webkit-scrollbar-track {
          background: transparent;
        }

        &::-webkit-scrollbar-thumb {
          background: rgba(148, 163, 184, 0.45);
          border-radius: 10px;
        }
      }

      .upcoming-row,
      .milestone-row {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 11px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }

      @media (min-width: 640px) {
        .milestone-row {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }
      }

      .upcoming-row {
        flex-direction: column;
        align-items: stretch;
        gap: 8px;

        &--imminent {
          border-color: rgba(217, 119, 6, 0.45);
          background: linear-gradient(135deg, var(--beer-gold-soft), var(--surface-bg) 70%);
        }
      }

      .milestone-row--today {
        border-color: rgba(217, 119, 6, 0.45);
        background: linear-gradient(135deg, var(--beer-gold-soft), var(--surface-bg) 75%);
      }

      .upcoming-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .upcoming-badges {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .cat-badge,
      .achieved-pill,
      .streak-pill,
      .ann-years-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 8px;
        border-radius: 8px;
        font-size: 0.75rem;
        font-weight: 700;
        background: var(--card-bg);
        border: 1px solid var(--border-color);
        color: var(--text-dark);
      }

      .achieved-pill {
        background: var(--beer-gold-soft);
        border-color: color-mix(in srgb, var(--beer-gold) 45%, var(--border-color));
        color: var(--heading-color);
      }

      .streak-pill[data-streak='WIN'] {
        background: rgba(34, 197, 94, 0.12);
        border-color: rgba(34, 197, 94, 0.3);
        color: #15803d;
      }

      .streak-pill[data-streak='UNBEATEN'] {
        background: rgba(59, 130, 246, 0.12);
        border-color: rgba(59, 130, 246, 0.3);
        color: #1d4ed8;
      }

      .streak-pill[data-streak='SCORING'] {
        background: rgba(249, 115, 22, 0.12);
        border-color: rgba(249, 115, 22, 0.3);
        color: #c2410c;
      }

      .remaining-pill {
        font-size: 0.72rem;
        font-weight: 800;
        padding: 3px 8px;
        border-radius: 999px;
        background: rgba(100, 116, 139, 0.12);
        color: var(--text-muted);

        &--hot {
          background: #d97706;
          color: #ffffff;
        }
      }

      .progress-track-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .progress-track {
        flex: 1;
        height: 7px;
        border-radius: 999px;
        background: rgba(148, 163, 184, 0.24);
        overflow: hidden;
      }

      .progress-fill {
        height: 100%;
        border-radius: 999px;
        background: var(--header-gradient);
        transition: width 0.3s ease;

        &--hot {
          background: linear-gradient(90deg, #d97706, #f59e0b);
        }
      }

      .progress-numbers {
        font-size: 0.78rem;
        color: var(--text-muted);
        white-space: nowrap;
        min-width: 58px;
        text-align: right;

        strong {
          color: var(--text-dark);
        }
      }

      .row-left {
        min-width: 0;
        flex: 1 1 auto;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;

        &--col {
          flex-direction: column;
          align-items: flex-start;
          gap: 3px;
        }
      }

      .row-right {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        flex-shrink: 0;
      }

      @media (min-width: 640px) {
        .row-right {
          justify-content: flex-end;
        }
      }

      .meta-date,
      .ann-meta,
      .ann-offset {
        font-size: 0.74rem;
        color: var(--text-muted);
        white-space: nowrap;
      }

      .ann-years-pill--today {
        background: #d97706;
        border-color: transparent;
        color: #ffffff;
      }

      .ann-offset--today {
        color: var(--beer-gold);
        font-weight: 800;
      }

      .comebacks-toggle-btn {
        margin-top: 10px;
        align-self: flex-start;
        background: transparent;
        border: 1px solid var(--border-color);
        border-radius: 999px;
        padding: 5px 12px;
        font-size: 0.76rem;
        font-weight: 700;
        color: var(--text-muted);
        cursor: pointer;
        transition: border-color 0.15s ease, color 0.15s ease;

        &:hover {
          border-color: var(--beer-gold);
          color: var(--text-dark);
        }
      }

      .streak-count {
        min-width: 28px;
        text-align: center;
        font-size: 0.95rem;
        font-weight: 900;
        color: var(--text-dark);
      }

      .clickable-player-btn {
        display: inline-flex;
        align-items: center;
        background: transparent;
        border: none;
        padding: 2px 4px;
        margin: -2px -4px;
        border-radius: 8px;
        color: inherit;
        font: inherit;
        cursor: pointer;
        text-align: left;

        &:disabled {
          cursor: default;
        }

        ::ng-deep .player-avatar-wrapper {
          white-space: nowrap;
        }

        ::ng-deep .player-alias {
          white-space: nowrap;
          line-height: 1.25;
        }
      }

      .milestones-scope-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        padding: 12px 16px;
        margin-bottom: 16px;
      }

      .scope-status {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 0.84rem;
        color: var(--text-muted);

        strong {
          color: var(--text-dark);
        }
      }

      .scope-toggle-group {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .player-badge-wrap {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
      }

      .debutant-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 999px;
        font-size: 0.62rem;
        font-weight: 800;
        line-height: 1;
        background: rgba(16, 185, 129, 0.14);
        border: 1px solid rgba(16, 185, 129, 0.35);
        color: #047857;
        cursor: help;
      }

      .debutant-pill {
        display: inline-flex;
        align-items: center;
        padding: 3px 8px;
        border-radius: 8px;
        font-size: 0.74rem;
        font-weight: 700;
        background: rgba(16, 185, 129, 0.12);
        border: 1px solid rgba(16, 185, 129, 0.3);
        color: #047857;
      }

      .duo-pair {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        min-width: 0;
      }

      .duo-sep {
        font-size: 0.78rem;
        font-weight: 800;
        color: var(--text-muted);
      }

      .empty-inline {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 14px 12px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px dashed var(--border-color);
        color: var(--text-muted);
        font-size: 0.82rem;

        &--action {
          justify-content: space-between;
          flex-wrap: wrap;
        }
      }

      .empty-inline-text {
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }
    `,
  ],
})
export class SeasonMilestonesPanelComponent implements OnDestroy {
  leagueId = input<string | null | undefined>(null);
  seasonId = input<string | null | undefined>(null);
  seasonCode = input<string | null | undefined>(null);
  matchFormat = input<string | null | undefined>(null);
  isReadOnly = input<boolean>(false);
  refreshTrigger = input<number>(0);

  playerClickOut = output<string>();

  private statsService = inject(StatsService);
  public i18n = inject(I18nService);

  isLoading = signal(false);
  error = signal(false);
  data = signal<LeagueMilestonesResponse | null>(null);
  upcomingFilter = signal<UpcomingFilter>('ALL');
  scope = signal<MilestoneScope>('PRESENT');
  showAllComebacks = signal(false);

  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private lastContextKey = '';
  private lastRefreshTrigger = 0;

  presentSet = computed(() => new Set(this.data()?.presentTodayPlayerIds ?? []));
  seasonPlayerSet = computed(() => new Set(this.data()?.seasonPlayerIds ?? []));
  activeScopeSet = computed(() => {
    const present = this.presentSet();
    if (this.scope() === 'PRESENT') {
      return present;
    }
    const merged = new Set(this.seasonPlayerSet());
    for (const id of present) {
      merged.add(id);
    }
    return merged;
  });
  debutantSet = computed(() => new Set((this.data()?.debutants ?? []).map((d) => d.playerId)));
  isFinished = computed(() => Boolean(this.data()?.seasonFinished));
  showDuoSections = computed(() => {
    const m = this.data();
    const hasDuos = (m?.upcomingDuos?.length ?? 0) > 0 || (m?.achievedDuos?.length ?? 0) > 0;
    return hasDuos || this.matchFormat() !== 'ONE_VS_ONE';
  });

  scopedUpcoming = computed(() => {
    const items = this.data()?.upcoming ?? [];
    const allowed = this.activeScopeSet();
    return items.filter((item) => allowed.has(item.playerId)).slice(0, 20);
  });

  filteredUpcoming = computed(() => {
    const items = this.scopedUpcoming();
    const filter = this.upcomingFilter();
    if (filter === 'ALL') return items;
    return items.filter((item) => item.category === filter);
  });

  filteredUpcomingDuos = computed<UpcomingDuoMilestone[]>(() => {
    const items = this.data()?.upcomingDuos ?? [];
    const allowed = this.activeScopeSet();
    return items
      .filter((d) => allowed.has(d.playerOneId) && allowed.has(d.playerTwoId))
      .slice(0, 20);
  });

  filteredActiveStreaks = computed(() => {
    const items = this.data()?.activeStreaks ?? [];
    const allowed = this.activeScopeSet();
    return items.filter((s) => allowed.has(s.playerId));
  });

  filteredAnniversaries = computed(() => {
    const items = this.data()?.anniversaries ?? [];
    const allowed = this.activeScopeSet();
    return items.filter((a) => allowed.has(a.playerId));
  });

  filteredComebacks = computed(() => {
    const items = this.data()?.comebacks ?? [];
    const allowed = this.activeScopeSet();
    return items.filter((c) => allowed.has(c.playerId));
  });

  visibleComebacks = computed(() => {
    const items = this.filteredComebacks();
    return this.showAllComebacks() ? items : items.slice(0, 5);
  });

  comebackGapLabel(days: number): string {
    return this.i18n.pick(`Po ${days} dniach`, `After ${days} days`);
  }

  constructor() {
    effect(() => {
      const lId = this.leagueId();
      const sId = this.seasonId();
      const code = this.seasonCode();
      const readOnly = this.isReadOnly();
      const trigger = this.refreshTrigger();

      if (!lId) return;
      if (readOnly && !code) return;

      const contextKey = `${lId}|${sId ?? ''}|${code ?? ''}|${readOnly}`;
      if (contextKey !== this.lastContextKey) {
        this.lastContextKey = contextKey;
        this.lastRefreshTrigger = trigger;
        this.scope.set('PRESENT');
        this.showAllComebacks.set(false);
        this.loadMilestones(false);
        return;
      }

      if (trigger !== this.lastRefreshTrigger) {
        this.lastRefreshTrigger = trigger;
        if (this.refreshTimer) clearTimeout(this.refreshTimer);
        const jitterMs = readOnly ? Math.floor(Math.random() * 2000) : 0;
        this.refreshTimer = setTimeout(() => this.loadMilestones(true), jitterMs);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
  }

  loadMilestones(silent: boolean): void {
    const lId = this.leagueId();
    if (!lId) return;
    if (!silent || !this.data()) {
      this.isLoading.set(true);
    }
    this.error.set(false);

    this.statsService
      .getLeagueMilestones(lId, this.seasonId(), this.isReadOnly(), this.seasonCode())
      .subscribe({
        next: (res) => {
          this.data.set(res);
          this.isLoading.set(false);
        },
        error: () => {
          this.error.set(true);
          this.isLoading.set(false);
        },
      });
  }

  categoryIcon(category: MilestoneCategory): SpodaIconName {
    switch (category) {
      case 'MATCHES':
        return 'football';
      case 'WINS':
        return 'trophy';
      case 'GOALS':
        return 'target';
      case 'ASSISTS':
        return 'assist';
    }
  }

  categoryTargetLabel(category: MilestoneCategory, threshold: number): string {
    switch (category) {
      case 'MATCHES':
        return this.i18n.pick(`${threshold}. mecz`, `${threshold}th match`);
      case 'WINS':
        return this.i18n.pick(`${threshold}. wygrana`, `${threshold}th win`);
      case 'GOALS':
        return this.i18n.pick(`${threshold}. gol`, `${threshold}th goal`);
      case 'ASSISTS':
        return this.i18n.pick(`${threshold}. asysta`, `${threshold}th assist`);
    }
  }

  achievedLabel(category: MilestoneCategory, threshold: number): string {
    return this.categoryTargetLabel(category, threshold);
  }

  duoCategoryIcon(category: DuoMilestoneCategory): SpodaIconName {
    switch (category) {
      case 'MATCHES':
        return 'football';
      case 'WINS':
        return 'trophy';
      case 'TEAM_GOALS':
        return 'target';
    }
  }

  duoTargetLabel(category: DuoMilestoneCategory, threshold: number): string {
    switch (category) {
      case 'MATCHES':
        return this.i18n.pick(`${threshold}. wspólny mecz`, `${threshold}th shared match`);
      case 'WINS':
        return this.i18n.pick(`${threshold}. wspólna wygrana`, `${threshold}th shared win`);
      case 'TEAM_GOALS':
        return this.i18n.pick(`${threshold} goli drużyny`, `${threshold} team goals`);
    }
  }

  debutantTooltip(): string {
    return this.i18n.pick(
      'Debiutant — pierwszy mecz w tej lidze w tym sezonie',
      'Debutant — first league match in this season',
    );
  }

  remainingLabel(remaining: number): string {
    if (remaining === 1) {
      return this.i18n.pick('Brakuje 1!', '1 to go!');
    }
    if (this.i18n.lang() === 'en') {
      return `${remaining} to go`;
    }
    return `Brakuje ${remaining}`;
  }

  streakIcon(type: StreakType): SpodaIconName {
    switch (type) {
      case 'WIN':
        return 'flame';
      case 'UNBEATEN':
        return 'shield';
      case 'SCORING':
        return 'football';
    }
  }

  streakLabel(streak: ActiveStreak): string {
    switch (streak.type) {
      case 'WIN':
        return this.i18n.pick('Wygrane z rzędu', 'Win streak');
      case 'UNBEATEN':
        return this.i18n.pick('Bez porażki', 'Unbeaten');
      case 'SCORING':
        return this.i18n.pick('Mecze z golem', 'Scoring streak');
    }
  }

  yearsLabel(years: number): string {
    if (this.i18n.lang() === 'en') {
      return years === 1 ? '1 year' : `${years} years`;
    }
    if (years === 1) return '1 rok';
    const mod10 = years % 10;
    const mod100 = years % 100;
    if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
      return `${years} lata`;
    }
    return `${years} lat`;
  }

  offsetLabel(ann: LeagueAnniversary): string {
    if (ann.daysOffset === 0) {
      return this.i18n.pick('Dziś!', 'Today!');
    }
    const abs = Math.abs(ann.daysOffset);
    const formattedDate = ann.anniversaryDate
      ? ann.anniversaryDate.slice(8, 10) + '.' + ann.anniversaryDate.slice(5, 7)
      : '';
    if (ann.daysOffset > 0) {
      const unit = this.i18n.lang() === 'en' ? (abs === 1 ? 'day' : 'days') : abs === 1 ? 'dzień' : 'dni';
      return this.i18n.pick(`Za ${abs} ${unit} (${formattedDate})`, `In ${abs} ${unit} (${formattedDate})`);
    }
    const unit = this.i18n.lang() === 'en' ? (abs === 1 ? 'day' : 'days') : abs === 1 ? 'dzień' : 'dni';
    return this.i18n.pick(`${abs} ${unit} temu (${formattedDate})`, `${abs} ${unit} ago (${formattedDate})`);
  }
}
