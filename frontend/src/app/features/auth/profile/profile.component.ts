import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AuthService,
  DeleteAccountPreview,
} from '../../../core/services/auth.service';
import { HeaderService } from '../../../core/services/header.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminService } from '../../../core/services/admin.service';
import { MyPlayer, MyPlayersOverview } from '../../../core/models/player.model';
import { PlayerCareerStatsResponse, StatsService } from '../../../core/services/stats.service';
import {
  PLAYER_INDIVIDUAL_STATS_SINCE,
  PLAYER_OWN_GOALS_STATS_SINCE,
  getStatsCutoffFootnote,
} from '../../../core/config/app-stats.config';
import { I18nService } from '../../../core/services/i18n.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { InfoTooltipComponent } from '../../../shared/components/info-tooltip/info-tooltip.component';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { PlayerClaimService } from '../../../core/services/player-claim.service';
import { GuestManagementComponent } from './guest-management.component';
import { ClaimsPanelComponent } from './claims-panel.component';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, DecimalPipe, RouterLink, SpodaIconComponent, InfoTooltipComponent, PlayerAvatarComponent, GuestManagementComponent, ClaimsPanelComponent],
  template: `
    <div class="dashboard-container profile-page">
      <nav class="profile-tabs-bar" role="tablist" [attr.aria-label]="i18n.pick('Sekcje profilu', 'Profile sections')">
        <button
          type="button"
          role="tab"
          class="profile-tab-btn"
          [class.active]="activeProfileTab() === 'profile'"
          [attr.aria-selected]="activeProfileTab() === 'profile'"
          (click)="activeProfileTab.set('profile')"
        >
          <app-spoda-icon name="user" [size]="15" />
          <span>{{ i18n.pick('Profil i statystyki', 'Profile & stats') }}</span>
        </button>
        @if (authService.canPlayOrOrganize()) {
          <button
            type="button"
            role="tab"
            class="profile-tab-btn"
            [class.active]="activeProfileTab() === 'guests'"
            [attr.aria-selected]="activeProfileTab() === 'guests'"
            (click)="activeProfileTab.set('guests')"
          >
            <app-spoda-icon name="users" [size]="15" />
            <span>{{ i18n.pick('Moi goście', 'My guests') }}</span>
            @if (authService.accountLimits(); as lim) {
              <span class="profile-tab-badge">{{ lim.managedGuestsCount }}</span>
            }
          </button>
          <button
            type="button"
            role="tab"
            class="profile-tab-btn"
            [class.active]="activeProfileTab() === 'claims'"
            [attr.aria-selected]="activeProfileTab() === 'claims'"
            (click)="activeProfileTab.set('claims')"
          >
            <app-spoda-icon name="handshake" [size]="15" />
            <span>{{ i18n.pick('Przekazania', 'Claims') }}</span>
            @if (claimsCount() > 0) {
              <span class="profile-tab-badge profile-tab-badge--alert">{{ claimsCount() }}</span>
            }
          </button>
        }
        <button
          type="button"
          role="tab"
          class="profile-tab-btn"
          [class.active]="activeProfileTab() === 'plan'"
          [attr.aria-selected]="activeProfileTab() === 'plan'"
          (click)="activeProfileTab.set('plan')"
        >
          <app-spoda-icon name="sliders" [size]="15" />
          <span>{{ i18n.pick('Plan i konto', 'Plan & account') }}</span>
        </button>
      </nav>

      @switch (activeProfileTab()) {
        @case ('plan') {
          <div class="profile-tab-stack animate-in">
            <section class="card plan-limits-panel">
          <div class="plan-panel-head">
            <div>
              <h2><app-spoda-icon name="sliders" [size]="20" /> {{ i18n.pick('Mój plan i limity', 'My plan & limits') }}</h2>
              <p class="plan-panel-sub">
                {{ i18n.pick('Aktualne zasoby i limity przypisane do Twojego konta.', 'Current resources and limits assigned to your account.') }}
              </p>
            </div>
            <span class="spoda-badge spoda-badge--warn plan-badge-lg">
              <app-spoda-icon name="crown" [size]="14" /> Plan: {{ authService.userPlan() }}
            </span>
          </div>

          @if (authService.accountLimits(); as limits) {
            @if (limits.unlimited) {
              <div class="plan-unlimited-box">
                <app-spoda-icon name="check" [size]="18" />
                <div>
                  <strong>{{ i18n.pick('Plan bez limitów', 'Unlimited plan') }}</strong>
                  <p>{{ i18n.pick('Twoje konto nie posiada ograniczeń liczby lig, sezonów, gości ani meczów dziennie.', 'Your account has no limits on leagues, seasons, guests, or daily matches.') }}</p>
                </div>
              </div>
            } @else {
              <div class="plan-limits-grid tabular-nums">
                <div class="plan-limit-tile">
                  <span class="plt-label">{{ i18n.pick('Własne ligi', 'Owned leagues') }}</span>
                  <strong class="plt-value">{{ limits.ownedLeaguesCount }} / {{ limits.maxOwnedLeagues }}</strong>
                  <small class="plt-hint">{{ i18n.pick('Utworzone ligi, którymi zarządzasz', 'Leagues you created and manage') }}</small>
                </div>
                <div class="plan-limit-tile">
                  <span class="plt-label">{{ i18n.pick('Goście kanapowi', 'Couch guests') }}</span>
                  <strong class="plt-value">{{ limits.managedGuestsCount }} / {{ limits.maxGuests }}</strong>
                  <small class="plt-hint">{{ i18n.pick('Profile gości bez konta pod Twoją opieką', 'Guest profiles without an account under your care') }}</small>
                </div>
                <div class="plan-limit-tile">
                  <span class="plt-label">{{ i18n.pick('Sezony i puchary / liga', 'Seasons & cups / league') }}</span>
                  <strong class="plt-value">{{ limits.maxSeasonsPerLeague }}</strong>
                  <small class="plt-hint">{{ i18n.pick('Maksymalna liczba rozgrywek w jednej lidze', 'Maximum competitions per league') }}</small>
                </div>
                <div class="plan-limit-tile">
                  <span class="plt-label">{{ i18n.pick('Kadra ligi', 'League roster') }}</span>
                  <strong class="plt-value">{{ limits.maxLeagueRoster }}</strong>
                  <small class="plt-hint">{{ i18n.pick('Maksymalna liczba graczy w jednej lidze', 'Maximum players in a single league') }}</small>
                </div>
                <div class="plan-limit-tile">
                  <span class="plt-label">{{ i18n.pick('Edytorzy / sezon', 'Editors / season') }}</span>
                  <strong class="plt-value">{{ limits.maxEditorsPerSeason }}</strong>
                  <small class="plt-hint">{{ i18n.pick('Osoby z uprawnieniami wpisywania meczów', 'Users allowed to record matches') }}</small>
                </div>
                <div class="plan-limit-tile">
                  <span class="plt-label">{{ i18n.pick('Mecze / dobę', 'Matches / day') }}</span>
                  <strong class="plt-value">{{ limits.maxMatchesPerDay }}</strong>
                  <small class="plt-hint">{{ i18n.pick('Dzienny limit meczów w jednej lidze', 'Daily match limit per league') }}</small>
                </div>
              </div>
            }
          } @else {
            <p class="muted-text">{{ i18n.pick('Ładowanie limitów konta...', 'Loading account limits...') }}</p>
          }
            </section>

            <section class="card danger-card">
              <h2><app-spoda-icon name="alert" [size]="20" /> {{ i18n.pick('Strefa bezpieczeństwa', 'Danger zone') }}</h2>
              <p class="danger-desc">
                @if (i18n.lang() === 'en') {
                  Deleting your account is irreversible. Your linked <strong>Player</strong> profiles and guests with at least 1 played match will be unlinked and preserved in history without an account (matches and ELO are not deleted), while profiles and guests with <strong>0 played matches</strong> will be permanently deleted.
                } @else {
                  Usunięcie konta jest nieodwracalne. Twoje profile <strong>Player</strong> oraz goście z co najmniej 1 rozegranym meczem zostaną odpięci i zachowani w historii (mecze i ELO nie zostaną skasowane), natomiast profile i goście z <strong>0 rozegranych meczów</strong> zostaną trwale usunięci.
                }
              </p>

              <button class="btn btn--danger" (click)="openDeleteModal()">
                <app-spoda-icon name="trash" [size]="15" /> {{ i18n.pick('Usuń moje konto', 'Delete my account') }}
              </button>
            </section>
          </div>
        }
        @case ('guests') {
          @if (authService.canPlayOrOrganize()) {
            <div class="profile-tab-stack animate-in">
              <app-guest-management />
            </div>
          }
        }
        @case ('claims') {
          @if (authService.canPlayOrOrganize()) {
            <div class="profile-tab-stack animate-in">
              <app-claims-panel (changed)="onClaimsChanged()" />
            </div>
          }
        }
        @case ('profile') {
          <div class="profile-tab-stack">
        <section class="card profile-card unified-profile-card">
          <div class="players-card-head">
            <h2><app-spoda-icon name="user" [size]="20" /> {{ i18n.pick('Profil Gracza', 'Player profile') }}</h2>
            <div class="unified-head-badges">
              <span class="spoda-badge spoda-badge--active">
                {{ authService.userRole() === 'ROLE_ADMIN' ? i18n.pick('Administrator', 'Administrator') : i18n.pick('Gracz', 'Player') }}
              </span>
              <button type="button" class="spoda-badge spoda-badge--warn" style="cursor: pointer; border: none;" (click)="activeProfileTab.set('plan')">
                Plan: {{ authService.userPlan() }} →
              </button>
            </div>
          </div>

          <div class="unified-profile-body">
            <div class="unified-identity-col">
              <div class="avatar-preview-row">
                <app-player-avatar
                  [alias]="name().trim() || authService.userName() || 'U'"
                  [imageUrl]="avatarUrl().trim() || null"
                  [showAlias]="false"
                  avatarSize="68px"
                />
                <div class="account-badges">
                  <strong
                    class="unified-display-name"
                    [class.is-name-medium]="(name().trim() || authService.userName() || '').length >= 15 && (name().trim() || authService.userName() || '').length < 20"
                    [class.is-name-compact]="(name().trim() || authService.userName() || '').length >= 20"
                  >{{ name().trim() || authService.userName() }}</strong>
                  <small class="email-hint">{{ authService.userEmail() }}</small>
                </div>
              </div>

              <div class="spoda-form-grid">
                <div class="spoda-field spoda-field--full">
                  <label class="spoda-label" for="profileName">{{ i18n.pick('Nazwa gracza (konto i tabele) *', 'Player name (account & tables) *') }}</label>
                  <input
                    id="profileName"
                    type="text"
                    class="spoda-control"
                    [class.spoda-control--error]="profileNameError()"
                    maxlength="24"
                    [ngModel]="name()"
                    (ngModelChange)="onProfileNameChange($event)"
                    [placeholder]="i18n.pick('Twój nick w grze', 'Your nickname')"
                  />
                  @if (profileNameError()) {
                    <span class="spoda-field-error">{{ profileNameError() }}</span>
                  }
                </div>

                <div class="spoda-field spoda-field--full">
                  <label class="spoda-label" for="profileAvatar">{{ i18n.pick('URL avatara (opcjonalnie)', 'Avatar URL (optional)') }}</label>
                  <input
                    id="profileAvatar"
                    type="url"
                    class="spoda-control"
                    maxlength="1024"
                    [ngModel]="avatarUrl()"
                    (ngModelChange)="avatarUrl.set($event)"
                    placeholder="https://..."
                  />
                </div>

                <div class="spoda-field spoda-field--full">
                  <label class="profile-toggle-row">
                    <input
                      type="checkbox"
                      [ngModel]="allowLeagueAutoAdd()"
                      (ngModelChange)="allowLeagueAutoAdd.set($event)"
                    />
                    <span>
                      <strong>{{ i18n.pick('Pozwalaj dodawać mnie do lig', 'Allow adding me to leagues') }}</strong>
                      <small>{{ i18n.pick('Inni organizatorzy mogą wyszukać Twoje konto i dodać je do kadry swojej ligi.', 'Other organizers can find your account and add you to their league roster.') }}</small>
                    </span>
                  </label>
                </div>

                @if (profileError()) {
                  <div class="spoda-field spoda-field--full">
                    <div class="err-box">{{ profileError() }}</div>
                  </div>
                }

                <div class="spoda-field spoda-field--full">
                  <button
                    type="button"
                    class="btn btn--primary"
                    [disabled]="saving()"
                    (click)="saveProfile()"
                  >
                    @if (!saving()) {
                      <app-spoda-icon name="check" [size]="15" />
                    }
                    {{ saving() ? i18n.pick('Zapisywanie...', 'Saving...') : i18n.pick('Zapisz profil', 'Save profile') }}
                  </button>
                </div>
              </div>
            </div>

            @if (authService.canPlayOrOrganize()) {
              <div class="unified-stats-col">
                @if (loadingPlayers()) {
                  <div class="unified-stats-skeleton" aria-busy="true">
                    <div class="unified-stats-header">
                      <div class="spoda-skeleton spoda-skeleton--line" style="width: 170px; height: 18px;"></div>
                      <div class="spoda-skeleton spoda-skeleton--pill" style="width: 120px; height: 30px;"></div>
                    </div>
                    <div class="history-summary-row">
                      <div class="spoda-skeleton spoda-skeleton--card" style="height: 58px;"></div>
                      <div class="spoda-skeleton spoda-skeleton--card" style="height: 58px;"></div>
                      <div class="spoda-skeleton spoda-skeleton--card" style="height: 58px;"></div>
                      <div class="spoda-skeleton spoda-skeleton--card" style="height: 58px;"></div>
                    </div>
                    <div class="history-summary-row">
                      <div class="spoda-skeleton spoda-skeleton--card" style="height: 58px;"></div>
                      <div class="spoda-skeleton spoda-skeleton--card" style="height: 58px;"></div>
                      <div class="spoda-skeleton spoda-skeleton--card" style="height: 58px;"></div>
                      <div class="spoda-skeleton spoda-skeleton--card" style="height: 58px;"></div>
                    </div>
                    <div class="unified-recent-block unified-recent-block--loading">
                      <div class="spoda-skeleton spoda-skeleton--line" style="width: 110px;"></div>
                      <div class="recent-matches-skeleton">
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                      </div>
                    </div>
                  </div>
                } @else if (ownPlayer(); as p) {
                  <div class="unified-stats-header">
                    <h3><app-spoda-icon name="chart" [size]="16" /> {{ i18n.pick('Kariera i ostatnie mecze', 'Career & recent matches') }}</h3>
                    <a class="btn btn--secondary btn--sm" [routerLink]="['/players', p.id]">
                      <app-spoda-icon name="chart" [size]="14" /> {{ i18n.pick('Pełne statystyki', 'Full stats') }}
                    </a>
                  </div>

                  <div class="stats-split-block">
                    <span class="stats-group-caption">
                      <app-spoda-icon name="users" [size]="13" /> {{ i18n.pick('Drużynowe', 'Team') }}
                    </span>
                    <div class="history-summary-row tabular-nums">
                      <div>
                        <span>{{ i18n.t('season.matches') }}</span>
                        <strong>{{ p.matchesCount }}</strong>
                      </div>
                      <div>
                        <span>{{ i18n.pick('Z / R / P', 'W / D / L') }}</span>
                        <strong>{{ p.wins }}/{{ p.draws }}/{{ p.losses }}</strong>
                        @if (historyCareer()?.totals; as ht) {
                          <small class="summary-sub">{{ ht.winPercentage }}% {{ i18n.pick('zw.', 'win') }}</small>
                        }
                      </div>
                      <div>
                        <span>{{ i18n.pick('BZ : BS', 'GF : GA') }}</span>
                        @if (historyCareer()?.totals; as ht) {
                          <strong>{{ ht.teamGoalsScored ?? 0 }} : {{ ht.teamGoalsConceded ?? 0 }}</strong>
                          <small class="summary-sub">
                            {{ i18n.pick('śr. BZ', 'avg GF') }} {{ formatPerMatch(ht.teamGoalsScored ?? 0, ht.matchesPlayed, ht.teamGoalsScoredPerMatch) }}
                          </small>
                        } @else if (loadingHistory()) {
                          <span class="spoda-skeleton spoda-skeleton--line summary-val-skeleton"></span>
                        } @else {
                          <strong>—</strong>
                        }
                      </div>
                      <div>
                        <span>{{ i18n.pick('Czyste konta', 'Clean sheets') }}</span>
                        @if (historyCareer()?.totals; as ht) {
                          <strong>{{ ht.cleanSheets ?? 0 }}</strong>
                        } @else if (loadingHistory()) {
                          <span class="spoda-skeleton spoda-skeleton--line summary-val-skeleton"></span>
                        } @else {
                          <strong>—</strong>
                        }
                      </div>
                    </div>

                    <span class="stats-group-caption stats-group-caption--ind">
                      <app-spoda-icon name="football" [size]="13" />
                      {{ i18n.pick('Indywidualne', 'Individual') }}
                      <small>({{ i18n.pick('od', 'since') }} {{ individualStatsSince }})</small>
                    </span>
                    <div class="history-summary-row tabular-nums">
                      <div>
                        <span>{{ i18n.pick('Gole ind.', 'Ind. goals') }}</span>
                        <strong class="summary-val-ico">
                          {{ historyCareer()?.totals?.goals ?? p.goals }} <app-spoda-icon name="football" [size]="13" />
                        </strong>
                        @if (historyCareer()?.totals; as ht) {
                          <small class="summary-sub">
                            {{ formatPerMatch(ht.goals, ht.matchesSinceIndividualStats ?? 0, ht.goalsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}
                          </small>
                        }
                      </div>
                      <div>
                        <span>{{ i18n.pick('Asysty', 'Assists') }}</span>
                        <strong class="summary-val-ico">
                          {{ historyCareer()?.totals?.assists ?? p.assists }} <app-spoda-icon name="assist" [size]="13" />
                        </strong>
                        @if (historyCareer()?.totals; as ht) {
                          <small class="summary-sub">
                            {{ formatPerMatch(ht.assists, ht.matchesSinceIndividualStats ?? 0, ht.assistsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}
                          </small>
                        }
                      </div>
                      <div>
                        <span class="summary-val-ico">
                          {{ i18n.pick('Kartki', 'Cards') }}
                          <app-spoda-icon name="card-yellow" [size]="11" />/<app-spoda-icon name="card-red" [size]="11" />
                        </span>
                        @if (historyCareer()?.totals; as ht) {
                          <strong>{{ ht.yellowCards }} / {{ ht.redCards }}</strong>
                          <small class="summary-sub">
                            {{ formatPerMatch(ht.yellowCards + ht.redCards, ht.matchesSinceIndividualStats ?? 0) }} / {{ i18n.pick('m.', 'm.') }}
                          </small>
                        } @else if (loadingHistory()) {
                          <span class="spoda-skeleton spoda-skeleton--line summary-val-skeleton"></span>
                        } @else {
                          <strong>0 / 0</strong>
                        }
                      </div>
                      <div>
                        <span class="summary-val-ico">
                          {{ i18n.pick('Samobóje', 'Own goals') }}
                          <app-info-tooltip
                            [text]="i18n.pick('Samobóje liczone są od ' + ownGoalsStatsSince + '.', 'Own goals are counted since ' + ownGoalsStatsSince + '.')"
                            [ariaLabel]="i18n.pick('Informacja o samobójach', 'Own goals info')"
                            [size]="12"
                          />
                        </span>
                        @if (historyCareer()?.totals; as ht) {
                          <strong>{{ ht.ownGoals }}</strong>
                          <small class="summary-sub">
                            {{ formatPerMatch(ht.ownGoals, ht.matchesSinceOwnGoalsStats ?? 0, ht.ownGoalsPerMatch) }} / {{ i18n.pick('m.', 'm.') }}
                          </small>
                        } @else if (loadingHistory()) {
                          <span class="spoda-skeleton spoda-skeleton--line summary-val-skeleton"></span>
                        } @else {
                          <strong>0</strong>
                        }
                      </div>
                    </div>

                    <p class="profile-cutoff-note">
                      <app-spoda-icon name="info" [size]="13" />
                      <span>{{ cutoffFootnote() }}</span>
                    </p>
                  </div>

                  @if (p.leagues.length > 0) {
                    <div class="my-player-leagues">
                      @for (l of p.leagues; track l.leagueId) {
                        <div class="league-pill">
                          <a class="league-pill-link" [routerLink]="['/league', l.leagueId]">{{ l.leagueName }}</a>
                          <span class="league-pill-meta tabular-nums">
                            • 2v2: <strong>{{ (l.currentElo2v2 ?? l.currentElo) | number: '1.0-0' }}</strong>
                            @if (l.eloProvisional2v2) {
                              <app-info-tooltip
                                [text]="i18n.pick('Kalibracja 2v2: ' + (l.matchesInFormat2v2 ?? 0) + '/10 meczów', '2v2 calibration: ' + (l.matchesInFormat2v2 ?? 0) + '/10 matches')"
                                [size]="12"
                              />
                            }
                            · 1v1: <strong>{{ (l.currentElo1v1 ?? 1000) | number: '1.0-0' }}</strong>
                            @if (l.eloProvisional1v1) {
                              <app-info-tooltip
                                [text]="i18n.pick('Kalibracja 1v1: ' + (l.matchesInFormat1v1 ?? 0) + '/10 meczów', '1v1 calibration: ' + (l.matchesInFormat1v1 ?? 0) + '/10 matches')"
                                [size]="12"
                              />
                            }
                            ({{ l.matchesCount }})
                          </span>
                        </div>
                      }
                    </div>
                  } @else {
                    <div class="my-player-leagues">
                      <span class="league-pill league-pill--empty">{{ i18n.pick('Gotowy do gry — czeka na pierwszy mecz w lidze', 'Ready to play — waiting for first league match') }}</span>
                    </div>
                  }

                  <div class="unified-recent-block" [class.unified-recent-block--loading]="loadingHistory()">
                    <span class="picker-label">{{ i18n.pick('Ostatnie mecze', 'Recent matches') }}</span>
                    @if (loadingHistory()) {
                      <div class="recent-matches-skeleton" aria-busy="true">
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                        <div class="spoda-skeleton spoda-skeleton--line" style="height: 54px;"></div>
                      </div>
                    } @else if (historyCareer()?.recentMatches?.length) {
                      <div class="recent-matches-list">
                        @for (m of (historyCareer()!.recentMatches | slice: 0:5); track m.matchId) {
                          <div class="recent-match-row">
                            <span
                              class="result-badge"
                              [class.res-w]="m.result === 'W'"
                              [class.res-d]="m.result === 'D'"
                              [class.res-l]="m.result === 'L'"
                            >
                              {{ m.result === 'W' ? i18n.pick('Z', 'W') : m.result === 'D' ? i18n.pick('R', 'D') : i18n.pick('P', 'L') }}
                            </span>
                            <div class="rm-main">
                              <div class="rm-title-line">
                                <strong>{{ m.playerTeamName }} {{ m.scoredGoals }}:{{ m.concededGoals }} {{ m.opponentTeamName }}</strong>
                                <span class="format-badge" [class.format-badge--1v1]="is1v1(m.matchFormat)">{{ formatLabel(m.matchFormat) }}</span>
                              </div>
                              @if ((m.teammateAliases?.length || 0) > 0 || (m.opponentAliases?.length || 0) > 0) {
                                <small class="rm-lineup">
                                  @if ((m.teammateAliases?.length || 0) > 0) {
                                    <span>{{ i18n.pick('z:', 'w/') }} {{ m.teammateAliases!.join(', ') }}</span>
                                  }
                                  @if ((m.teammateAliases?.length || 0) > 0 && (m.opponentAliases?.length || 0) > 0) {
                                    <span class="rm-sep" aria-hidden="true">·</span>
                                  }
                                  @if ((m.opponentAliases?.length || 0) > 0) {
                                    <span>vs {{ m.opponentAliases!.join(', ') }}</span>
                                  }
                                </small>
                              }
                              <small>{{ m.leagueName }} • {{ m.seasonName }} • {{ m.createdAt | date: 'dd.MM.yyyy HH:mm' }}</small>
                            </div>
                            <div class="rm-stats tabular-nums">
                              @if (m.goals > 0) {
                                <span class="rm-stat-chip"><app-spoda-icon name="football" [size]="13" /> {{ m.goals }}</span>
                              }
                              @if (m.assists > 0) {
                                <span class="rm-stat-chip"><app-spoda-icon name="assist" [size]="13" /> {{ m.assists }}</span>
                              }
                              @if (m.ownGoals > 0) {
                                <span class="rm-stat-chip rm-stat-chip--og">SB {{ m.ownGoals }}</span>
                              }
                              @if (m.eloDelta !== null && m.eloDelta !== undefined) {
                                <small [style.color]="m.eloDelta >= 0 ? 'var(--tone-green)' : 'var(--tone-red)'">
                                  {{ m.eloDelta >= 0 ? '+' : '' }}{{ m.eloDelta | number: '1.0-0' }}
                                </small>
                              }
                            </div>
                          </div>
                        }
                      </div>
                    } @else {
                      <p class="muted-text">{{ i18n.pick('Brak rozegranych meczów.', 'No matches played yet.') }}</p>
                    }
                  </div>
                } @else if (myPlayersOverview()?.canCreateMore) {
                  <div class="empty-players-box">
                    <p>
                      @if (i18n.lang() === 'en') {
                        Your player card is not active yet. If you played earlier as a couch guest, ask your friend to transfer the profile (<strong>Friends</strong> / <strong>Claims</strong>), or activate your player card now using your name above.
                      } @else {
                        Twoja karta gracza nie jest jeszcze aktywna. Jeśli grałeś wcześniej jako gość na kanapie, poproś znajomego o przekazanie profilu gracza (<strong>Znajomi</strong> / <strong>Przejęcia</strong>), albo aktywuj kartę gracza od razu pod swoją nazwą.
                      }
                    </p>
                    <button type="button" class="btn btn--secondary btn--sm" [disabled]="savingOwnPlayer()" (click)="activateOwnPlayer()">
                      <app-spoda-icon name="user-plus" [size]="14" />
                      {{ savingOwnPlayer() ? i18n.pick('Aktywowanie...', 'Activating...') : i18n.pick('Aktywuj kartę gracza', 'Activate player card') }}
                    </button>
                  </div>
                }
              </div>
            }
          </div>
        </section>
          </div>
        }
      }
    </div>

    <!-- MODAL USUWANIA KONTA -->

    @if (showDeleteModal()) {
      <div class="spoda-modal-overlay" (click)="showDeleteModal.set(false)">
        <div
          class="spoda-modal-card spoda-modal-card--sm animate-in"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="i18n.pick('Usuwanie konta', 'Account deletion')"
          (click)="$event.stopPropagation()"
        >
          <div class="spoda-modal-header">
            <h3><span aria-hidden="true">🗑️</span> {{ i18n.pick('Usuwanie konta', 'Account deletion') }}</h3>
            <button type="button" class="btn btn--icon" (click)="showDeleteModal.set(false)" [attr.aria-label]="i18n.t('common.close')">✕</button>
          </div>

          <div class="spoda-modal-body">
            @if (loadingPreview()) {
              <p>{{ i18n.pick('Sprawdzanie Twoich lig i powiązań...', 'Checking your leagues and links...') }}</p>
            } @else if (preview()) {
              <div class="summary-box">
                <div>• {{ i18n.pick('Własne profile z meczami (odpięcie z zachowaniem historii):', 'Own profiles with matches (unlinked, history preserved):') }} <strong>{{ preview()!.linkedPlayersWithMatchesCount }}</strong></div>
                <div>• {{ i18n.pick('Goście z meczami (przekazanie opieki):', 'Guests with matches (transferred):') }} <strong>{{ preview()!.managedGuestsWithMatchesCount }}</strong></div>
                <div>• {{ i18n.pick('Własne profile z 0 meczów (trwałe usunięcie):', 'Own profiles with 0 matches (permanent deletion):') }} <strong>{{ preview()!.emptyLinkedPlayersCount }}</strong></div>
                <div>• {{ i18n.pick('Goście z 0 meczów (trwałe usunięcie):', 'Guests with 0 matches (permanent deletion):') }} <strong>{{ preview()!.emptyManagedGuestsCount }}</strong></div>
                <div>• {{ i18n.pick('Puste własne ligi (zostaną usunięte automatycznie):', 'Empty owned leagues (deleted automatically):') }} <strong>{{ preview()!.emptyOwnedLeaguesCount }}</strong></div>
                <div>• {{ i18n.pick('Własne ligi z rozegranymi meczami:', 'Owned leagues with played matches:') }} <strong>{{ preview()!.leaguesWithMatches.length }}</strong></div>
              </div>

              <div class="delete-zero-matches-alert">
                <app-spoda-icon name="alert" [size]="15" />
                <span>
                  {{ i18n.pick(
                    'Uwaga: gracze i goście bez rozegranych meczów (0 meczów) zostaną trwale i całkowicie usunięci z aplikacji (wraz z miejscem w kadrach lig, aliasami i oczekującymi prośbami o przejęcie).',
                    'Note: players and guests with 0 played matches will be permanently and completely deleted from the app (including league roster entries, aliases, and pending claim requests).'
                  ) }}
                </span>
              </div>

              @if (preview()!.leaguesWithMatches.length > 0) {
                <div class="leagues-choice-box">
                  <h4>{{ i18n.pick('Co zrobić z Twoimi ligami zawierającymi rozegrane mecze?', 'What should happen to your leagues containing played matches?') }}</h4>

                  <label class="radio-option">
                    <input
                      type="radio"
                      name="leagueAction"
                      value="TRANSFER_OWNER"
                      [ngModel]="leagueAction()"
                      (ngModelChange)="leagueAction.set($event)"
                      [disabled]="!canTransferAll()"
                    />
                    <div>
                      <strong>{{ i18n.pick('Przekaż własność wybranemu graczowi', 'Transfer ownership to another player') }}</strong>
                      <small>{{ i18n.pick('Wybrany gracz przejmie zarządzanie ligą, a Twój profil gracza zostanie odpięty z zachowaniem aliasu i meczów.', 'Selected player becomes league owner, and your profile is unlinked while keeping nickname and match history.') }}</small>
                      @if (!canTransferAll()) {
                        <small class="warn-txt">{{ i18n.pick('Brak innego gracza z kontem w co najmniej jednej z Twoich lig.', 'No other registered player in at least one of your leagues.') }}</small>
                      }
                    </div>
                  </label>

                  @if (leagueAction() === 'TRANSFER_OWNER') {
                    <div class="transfer-selects">
                      @for (l of preview()!.leaguesWithMatches; track l.leagueId) {
                        <div class="transfer-row">
                          <span>{{ l.leagueName }}:</span>
                          <select
                            [ngModel]="transferTargets()[l.leagueId] || ''"
                            (ngModelChange)="setTransferTarget(l.leagueId, $event)"
                          >
                            <option value="">{{ i18n.pick('-- Wybierz nowego właściciela --', '-- Select new owner --') }}</option>
                            @for (c of l.transferCandidates; track c.userId) {
                              <option [value]="c.userId">{{ c.userName }} ({{ c.alias }})</option>
                            }
                          </select>
                        </div>
                      }
                    </div>
                  }

                  <label class="radio-option">
                    <input
                      type="radio"
                      name="leagueAction"
                      value="ARCHIVE_PUBLIC"
                      [ngModel]="leagueAction()"
                      (ngModelChange)="leagueAction.set($event)"
                    />
                    <div>
                      <strong>{{ i18n.pick('Zostaw ligi jako publiczne do wglądu', 'Keep leagues as public archive') }}</strong>
                      <small>{{ i18n.pick('Ligi zostaną zarchiwizowane jako PUBLIC (opieka Admina), bez utraty historii przez kolegów.', 'Leagues stay archived as PUBLIC under Admin care so friends keep match history.') }}</small>
                    </div>
                  </label>

                  <label class="radio-option danger">
                    <input
                      type="radio"
                      name="leagueAction"
                      value="DELETE_ALL"
                      [ngModel]="leagueAction()"
                      (ngModelChange)="leagueAction.set($event)"
                    />
                    <div>
                      <strong>{{ i18n.pick('Usuń moje ligi wraz ze wszystkimi meczami', 'Delete my leagues and all matches') }}</strong>
                      <small>{{ i18n.pick('Skasuje trwale sezony, mecze, statystyki i graczy z Twoich lig.', 'Permanently deletes seasons, matches, stats, and players from your leagues.') }}</small>
                    </div>
                  </label>
                </div>
              }

              <div class="confirm-box">
                <label for="confirmDeleteWord">{{ i18n.pick('Wpisz', 'Type') }} <strong>{{ i18n.pick('USUŃ', 'DELETE') }}</strong> {{ i18n.pick('aby potwierdzić:', 'to confirm:') }}</label>
                <input
                  id="confirmDeleteWord"
                  type="text"
                  [ngModel]="confirmText()"
                  (ngModelChange)="confirmText.set($event)"
                  [placeholder]="i18n.pick('USUŃ', 'DELETE')"
                />
              </div>

              @if (deleteError()) {
                <div class="err-box">{{ deleteError() }}</div>
              }
            }
          </div>

          @if (!loadingPreview() && preview()) {
            <div class="spoda-modal-footer">
              <button type="button" class="btn btn--secondary btn--sm" (click)="showDeleteModal.set(false)">{{ i18n.t('common.cancel') }}</button>
              <button
                type="button"
                class="btn btn--danger btn--sm"
                [disabled]="deleting() || confirmText().trim().toUpperCase() !== i18n.pick('USUŃ', 'DELETE')"
                (click)="confirmDelete()"
              >
                {{ deleting() ? i18n.pick('Usuwanie...', 'Deleting...') : i18n.pick('Potwierdzam usunięcie konta', 'Confirm account deletion') }}
              </button>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: [
    `
      .profile-tabs-bar {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 16px;
        padding: 5px;
        background: var(--card-bg);
        border: 1px solid var(--border-color);
        border-radius: 14px;
        box-shadow: var(--shadow-sm);
      }
      .profile-tab-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        min-height: 38px;
        padding: 7px 16px;
        border-radius: 10px;
        border: none;
        background: transparent;
        color: var(--text-muted);
        font-weight: 700;
        font-size: 0.84rem;
        cursor: pointer;
        white-space: nowrap;
      }
      .profile-tab-btn:hover:not(.active) {
        background: var(--surface-bg);
        color: var(--text-dark);
      }
      .profile-tab-btn.active {
        background: var(--header-gradient);
        color: #ffffff;
        box-shadow: 0 2px 6px rgba(53, 33, 16, 0.2);
      }
      .profile-tab-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: 999px;
        font-size: 0.7rem;
        font-weight: 800;
        background: var(--surface-bg);
        color: var(--text-dark);
        font-variant-numeric: tabular-nums;
      }
      .profile-tab-badge--alert {
        background: rgba(245, 158, 11, 0.22);
        color: #d97706;
      }
      .profile-tab-btn.active .profile-tab-badge {
        background: rgba(255, 255, 255, 0.25);
        color: #ffffff;
      }
      .profile-tab-stack {
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      @media (max-width: 600px) {
        .profile-tabs-bar {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 4px;
          padding: 4px;
        }
        .profile-tab-btn {
          min-width: 0;
          padding: 6px 8px;
          font-size: 0.78rem;
          gap: 5px;
        }
      }
      .plan-limits-panel {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
      .plan-panel-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .plan-panel-head h2 {
        margin: 0 0 4px;
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }
      .plan-panel-sub {
        margin: 0;
        font-size: 0.86rem;
        color: var(--text-muted);
      }
      .plan-badge-lg {
        padding: 6px 12px;
        font-size: 0.82rem;
      }
      .plan-unlimited-box {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 14px 16px;
        border-radius: 12px;
        background: color-mix(in srgb, #16a34a 10%, var(--surface-bg));
        border: 1px solid color-mix(in srgb, #16a34a 35%, var(--border-color));
      }
      .plan-unlimited-box p {
        margin: 4px 0 0;
        font-size: 0.85rem;
        color: var(--text-muted);
      }
      .plan-limits-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        gap: 12px;
      }
      .plan-limit-tile {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 14px 16px;
        border-radius: 12px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }
      .plt-label {
        font-size: 0.78rem;
        font-weight: 700;
        color: var(--text-muted);
      }
      .plt-value {
        font-size: 1.25rem;
        font-weight: 800;
        color: var(--heading-color);
      }
      .plt-hint {
        font-size: 0.74rem;
        color: var(--text-muted);
        line-height: 1.35;
      }
      .profile-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 20px;
        align-items: start;
      }
      .unified-profile-card {
        grid-column: 1 / -1;
      }
      .unified-head-badges {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .unified-profile-body {
        display: grid;
        grid-template-columns: minmax(260px, 1fr) minmax(300px, 1.35fr);
        gap: 22px;
        align-items: start;
      }
      .unified-stats-col {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding-left: 20px;
        border-left: 1px solid var(--border-color);
        min-width: 0;
        overflow: hidden;
      }
      .unified-stats-skeleton {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .unified-stats-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .unified-stats-header h3 {
        margin: 0;
        font-size: 0.96rem;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--heading-color);
      }
      .stats-split-block {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .stats-group-caption {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 0.74rem;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        color: var(--text-muted);

        small {
          font-weight: 600;
          text-transform: none;
          letter-spacing: 0;
        }

        &--ind {
          margin-top: 4px;
        }
      }
      .profile-cutoff-note {
        margin: 2px 0 0;
        padding: 7px 10px;
        border-radius: 9px;
        background: var(--surface-bg);
        border: 1px solid color-mix(in srgb, var(--beer-gold) 36%, var(--border-color));
        color: var(--text-muted);
        font-size: 0.74rem;
        font-weight: 600;
        display: flex;
        align-items: flex-start;
        gap: 6px;
        line-height: 1.38;
      }
      .unified-recent-block {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;

        &--loading {
          min-height: 316px;
        }
      }
      .recent-matches-skeleton {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .unified-display-name {
        font-size: 1rem;
        color: var(--heading-color);
      }
      @media (max-width: 860px) {
        .profile-grid,
        .unified-profile-body {
          grid-template-columns: 1fr;
        }
        .unified-stats-col {
          padding-left: 0;
          padding-top: 16px;
          border-left: none;
          border-top: 1px solid var(--border-color);
        }
      }
      .avatar-preview-row {
        display: flex;
        align-items: center;
        gap: 16px;
        margin-bottom: 18px;
        flex-wrap: wrap;
      }
      .avatar-circle {
        width: 72px;
        height: 72px;
        border-radius: 50%;
        border: 3px solid var(--beer-gold, #f59e0b);
        background: var(--surface-bg, #f8fafc);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        font-size: 1.6rem;
        font-weight: 800;
        color: var(--primary-brown, #4a3427);
        flex-shrink: 0;
      }
      .avatar-circle img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .account-badges {
        display: flex;
        flex-direction: column;
        gap: 6px;
        align-items: flex-start;
      }
      .email-hint {
        color: var(--text-muted, #64748b);
      }
      .pm-avatar-preview {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 10px 12px;
        border-radius: 12px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }
      .pm-avatar-circle {
        width: 60px;
        height: 60px;
        flex-shrink: 0;
        border-radius: 50%;
        overflow: hidden;
        border: 2px solid var(--beer-gold);
        background: var(--card-bg);
        display: flex;
        align-items: center;
        justify-content: center;
        img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
      }
      .confirm-box input,
      .transfer-row select {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        border-radius: 8px;
        border: 1px solid #cbd5e1;
        font-size: 0.95rem;
      }
      .avatar-picker-block {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
      }
      .picker-label {
        font-size: 0.78rem;
        color: var(--text-muted);
        font-weight: 700;
      }
      .avatar-chips-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .avatar-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px 4px 5px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
        color: var(--text-dark);
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;

        img {
          width: 22px;
          height: 22px;
          border-radius: 50%;
          object-fit: cover;
        }

        &.active {
          border-color: var(--beer-gold);
          background: var(--beer-gold-soft);
        }
      }
      .players-card-head {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
        flex-wrap: wrap;
        margin-bottom: 14px;

        h2 {
          margin: 0 0 4px;
        }
      }
      .players-status-line {
        margin: 0;
        font-size: 0.84rem;
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .plan-limit-note {
        color: var(--text-muted);
      }
      .muted-text {
        color: var(--text-muted);
        font-size: 0.9rem;
      }
      .empty-players-box {
        padding: 16px;
        border-radius: 12px;
        border: 1px dashed var(--border-color);
        background: var(--surface-bg);
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 10px;

        p {
          margin: 0;
          font-size: 0.9rem;
          color: var(--text-muted);
          line-height: 1.45;
        }
      }
      .my-players-list {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
        gap: 12px;
      }
      .my-player-item {
        padding: 14px;
        border-radius: 12px;
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .my-player-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .my-player-meta {
        display: flex;
        flex-direction: column;
        gap: 3px;
        small {
          color: var(--text-muted);
          font-size: 0.78rem;
        }
      }
      .my-player-stats-line {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 0.8rem;
        color: var(--text-muted);
        strong {
          color: var(--text-dark);
        }
      }
      .my-player-leagues {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        min-width: 0;
      }
      .league-pill {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 4px;
        max-width: 100%;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
        color: var(--text-muted);
        font-size: 0.76rem;
        font-weight: 600;
        box-sizing: border-box;

        &:hover {
          border-color: var(--beer-gold);
        }
        &--empty {
          color: var(--text-muted);
          font-weight: 600;
        }
      }
      .league-pill-link {
        color: var(--heading-color);
        font-weight: 800;
        text-decoration: none;
        overflow-wrap: anywhere;

        &:hover {
          color: var(--beer-gold);
          text-decoration: underline;
        }
      }
      .league-pill-meta {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 3px;

        strong {
          color: var(--heading-color);
        }
      }
      .my-player-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: auto;
      }
      .history-summary-row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
        gap: 8px;

        > div {
          padding: 8px 6px;
          border-radius: 10px;
          background: var(--surface-bg);
          border: 1px solid var(--border-color);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          text-align: center;
          min-width: 0;
          overflow: hidden;

          > span:first-child {
            font-size: 0.71rem;
            color: var(--text-muted);
            font-weight: 700;
          }
          strong {
            font-size: clamp(0.84rem, 2.4vw, 0.98rem);
            color: var(--heading-color);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
        }
      }
      .summary-val-ico {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
      }
      .summary-sub {
        font-size: 0.68rem;
        font-weight: 600;
        color: var(--text-muted);
      }
      .summary-val-skeleton {
        width: 44px;
        height: 16px;
        margin: 2px auto 0;
      }
      .recent-matches-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
      }
      .recent-match-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 10px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        min-width: 0;
      }
      .result-badge {
        width: 26px;
        height: 26px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 800;
        font-size: 0.8rem;
        flex-shrink: 0;
        color: #fff;
        &.res-w { background: #16a34a; }
        &.res-d { background: #64748b; }
        &.res-l { background: #dc2626; }
      }
      .rm-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
        strong {
          font-size: 0.86rem;
          color: var(--text-dark);
          overflow-wrap: anywhere;
        }
        small {
          font-size: 0.75rem;
          color: var(--text-muted);
          overflow-wrap: anywhere;
        }
        .rm-lineup {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 4px;
          font-weight: 600;
          color: var(--heading-color);
        }
        .rm-sep {
          opacity: 0.5;
        }
      }
      .rm-title-line {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .format-badge {
        display: inline-flex;
        align-items: center;
        padding: 1px 6px;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--beer-gold) 48%, var(--border-color));
        background: var(--beer-gold-soft);
        color: var(--heading-color);
        font-size: 0.67rem;
        font-weight: 800;
        flex-shrink: 0;

        &--1v1 {
          border-color: color-mix(in srgb, var(--tone-blue) 45%, var(--border-color));
          background: color-mix(in srgb, var(--tone-blue) 12%, var(--surface-bg));
        }
      }
      .rm-stats {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        font-size: 0.8rem;
        font-weight: 700;
        flex-shrink: 0;
      }
      .rm-stat-chip {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        color: var(--heading-color);

        &--og {
          padding: 1px 5px;
          border-radius: 5px;
          background: color-mix(in srgb, var(--tone-red) 14%, transparent);
          color: var(--tone-red);
          font-size: 0.7rem;
        }
      }
      @media (max-width: 480px) {
        .history-summary-row {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .recent-match-row {
          flex-wrap: wrap;
        }
        .rm-stats {
          width: 100%;
          padding-left: 36px;
        }
      }
      .danger-desc {
        font-size: 0.9rem;
        color: var(--text-muted, #475569);
        line-height: 1.5;
        margin-bottom: 16px;
      }
      .profile-toggle-row {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
        cursor: pointer;
        font-size: 0.86rem;
      }
      .profile-toggle-row input {
        margin-top: 2px;
        width: 17px;
        height: 17px;
        flex-shrink: 0;
        accent-color: var(--beer-gold, #f59e0b);
      }
      .profile-toggle-row span {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .profile-toggle-row small {
        color: var(--text-muted);
        font-size: 0.78rem;
        line-height: 1.35;
      }
      .delete-zero-matches-alert {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 10px;
        background: rgba(239, 68, 68, 0.12);
        border: 1px solid rgba(239, 68, 68, 0.4);
        color: var(--heading-color);
        font-size: 0.84rem;
        line-height: 1.4;
        margin-bottom: 14px;
      }
      .err-box {
        padding: 10px;
        border-radius: 8px;
        background: #fee2e2;
        color: #991b1b;
        font-size: 0.85rem;
        font-weight: 700;
      }
      .summary-box {
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 10px;
        padding: 12px;
        font-size: 0.88rem;
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-bottom: 14px;
      }
      .leagues-choice-box {
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin-bottom: 14px;
      }
      .leagues-choice-box h4 {
        margin: 0 0 4px;
        font-size: 0.92rem;
      }
      .radio-option {
        display: flex;
        gap: 10px;
        align-items: flex-start;
        padding: 10px;
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
        border-radius: 10px;
        cursor: pointer;
      }
      .radio-option.danger {
        border-color: rgba(239, 68, 68, 0.45);
        background: rgba(220, 38, 38, 0.12);
      }
      .radio-option small {
        display: block;
        color: var(--text-muted);
        margin-top: 2px;
      }
      .warn-txt {
        color: #f59e0b !important;
        font-weight: 600;
      }
      .transfer-selects {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
        border-radius: 8px;
      }
      .transfer-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 0.85rem;
        font-weight: 700;
      }
      .confirm-box {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin: 12px 0;
      }
      .modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 10px;
        margin-top: 16px;
        flex-wrap: wrap;
      }
    `,
  ],
})
export class ProfileComponent implements OnInit {
  public authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private headerService = inject(HeaderService);
  private toast = inject(ToastService);
  private adminService = inject(AdminService);
  private statsService = inject(StatsService);
  private claimService = inject(PlayerClaimService);
  public i18n = inject(I18nService);

  readonly individualStatsSince = PLAYER_INDIVIDUAL_STATS_SINCE;
  readonly ownGoalsStatsSince = PLAYER_OWN_GOALS_STATS_SINCE;
  readonly cutoffFootnote = computed(() =>
    getStatsCutoffFootnote(this.i18n.lang() === 'en' ? 'en' : 'pl', true),
  );

  activeProfileTab = signal<'profile' | 'guests' | 'claims' | 'plan'>('profile');
  claimsCount = signal(0);

  name = signal('');
  avatarUrl = signal('');
  allowLeagueAutoAdd = signal(true);
  saving = signal(false);
  profileError = signal<string | null>(null);
  profileNameError = signal<string | null>(null);

  loadingPlayers = signal(true);
  myPlayersOverview = signal<MyPlayersOverview | null>(null);
  ownPlayer = computed<MyPlayer | null>(() => this.myPlayersOverview()?.players?.[0] ?? null);
  savingOwnPlayer = signal(false);

  loadingHistory = signal(false);
  historyCareer = signal<PlayerCareerStatsResponse | null>(null);

  showDeleteModal = signal(false);
  loadingPreview = signal(false);
  preview = signal<DeleteAccountPreview | null>(null);
  leagueAction = signal<'TRANSFER_OWNER' | 'ARCHIVE_PUBLIC' | 'DELETE_ALL'>('ARCHIVE_PUBLIC');
  transferTargets = signal<Record<string, string>>({});
  confirmText = signal('');
  deleting = signal(false);
  deleteError = signal<string | null>(null);

  canTransferAll = computed(() => {
    const p = this.preview();
    if (!p || p.leaguesWithMatches.length === 0) return false;
    return p.leaguesWithMatches.every((l) => l.transferCandidates.length > 0);
  });

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.showDeleteModal()) {
      this.showDeleteModal.set(false);
    }
  }

  ngOnInit() {
    this.headerService.setState({
      title: 'Mój Profil',
      backLink: '/dashboard',
      backText: 'Ligi',
    });
    const tab = this.route.snapshot.queryParamMap.get('tab');
    if (tab === 'plan' || tab === 'guests' || tab === 'claims') {
      this.activeProfileTab.set(tab);
    }
    this.name.set(this.authService.userName() || '');
    this.avatarUrl.set(this.authService.userAvatarUrl() || '');
    this.allowLeagueAutoAdd.set(this.authService.allowLeagueAutoAdd());
    this.authService.loadAccountLimits();
    this.loadMyPlayers();
    if (this.authService.canPlayOrOrganize()) {
      this.loadClaimsCount();
    }
  }

  loadMyPlayers() {
    this.loadingPlayers.set(true);
    this.adminService.getMyPlayers().subscribe({
      next: (res) => {
        this.myPlayersOverview.set(res);
        this.loadingPlayers.set(false);
        const own = res?.players?.[0] ?? null;
        if (own) {
          this.loadCareerHistory(own.id);
        } else {
          this.historyCareer.set(null);
        }
      },
      error: () => {
        this.loadingPlayers.set(false);
      },
    });
  }

  loadCareerHistory(playerId: string) {
    this.loadingHistory.set(true);
    this.statsService.getPlayerCareerStats(playerId).subscribe({
      next: (res) => {
        this.historyCareer.set(res);
        this.loadingHistory.set(false);
      },
      error: () => {
        this.loadingHistory.set(false);
      },
    });
  }

  is1v1(fmt?: string | null): boolean {
    const upper = (fmt || '').toUpperCase();
    return upper === 'ONE_VS_ONE' || upper === '1V1';
  }

  formatLabel(fmt?: string | null): string {
    return this.is1v1(fmt) ? '1v1' : '2v2';
  }

  formatPerMatch(total: number, denom?: number, backendAvg?: number | null): string {
    if (!denom || denom <= 0) return '—';
    const val = backendAvg != null && Number.isFinite(backendAvg) ? backendAvg : total / denom;
    return val.toFixed(2);
  }

  loadClaimsCount() {
    this.claimService.getClaims().subscribe({
      next: (list) => {
        const active = list.filter(
          (c) => c.status === 'PENDING' || c.status === 'MERGING' || c.status === 'BLOCKED',
        ).length;
        this.claimsCount.set(active);
      },
    });
  }

  onClaimsChanged() {
    this.loadMyPlayers();
    this.loadClaimsCount();
    this.authService.loadAccountLimits();
    this.authService.trySilentRefresh().subscribe({
      next: () => {
        this.name.set(this.authService.userName() || '');
        this.avatarUrl.set(this.authService.userAvatarUrl() || '');
        this.allowLeagueAutoAdd.set(this.authService.allowLeagueAutoAdd());
      },
    });
  }

  onAvatarError(event: Event) {
    (event.target as HTMLImageElement).style.display = 'none';
  }

  onProfileNameChange(value: string) {
    this.name.set(value ?? '');
    if (this.profileNameError() && (value ?? '').trim().length >= 2) {
      this.profileNameError.set(null);
    }
  }

  saveProfile() {
    this.profileError.set(null);
    this.profileNameError.set(null);
    const trimmedName = this.name().trim();
    if (trimmedName.length < 2) {
      this.profileNameError.set(
        this.i18n.pick('Nazwa gracza musi mieć co najmniej 2 znaki.', 'Player name must be at least 2 characters.'),
      );
      return;
    }
    if (trimmedName.length > 24) {
      this.profileNameError.set(
        this.i18n.pick('Nazwa gracza może mieć maksymalnie 24 znaki.', 'Player name can be at most 24 characters.'),
      );
      return;
    }
    this.saving.set(true);
    this.authService
      .updateMyProfile({
        name: trimmedName,
        avatarUrl: this.avatarUrl().trim() || null,
        allowLeagueAutoAdd: this.allowLeagueAutoAdd(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.loadMyPlayers();
          this.toast.show(`✅ ${this.i18n.pick('Zaktualizowano profil gracza', 'Player profile updated')}`);
        },
        error: (err) => {
          this.saving.set(false);
          this.profileError.set(err?.error?.message || this.i18n.pick('Nie udało się zapisać profilu.', 'Failed to save profile.'));
        },
      });
  }

  activateOwnPlayer() {
    const alias = this.name().trim() || this.authService.userName() || '';
    const imageUrl = this.avatarUrl().trim() || null;
    this.profileError.set(null);
    this.profileNameError.set(null);
    if (alias.length < 2) {
      this.profileNameError.set(
        this.i18n.pick('Podaj nazwę gracza (min. 2 znaki), aby aktywować kartę.', 'Enter a player name (min. 2 chars) to activate card.'),
      );
      return;
    }
    this.savingOwnPlayer.set(true);
    this.adminService.createMyPlayer({ alias, imageUrl }).subscribe({
      next: () => {
        this.savingOwnPlayer.set(false);
        this.loadMyPlayers();
        this.authService.trySilentRefresh().subscribe();
        this.toast.show(`✅ ${this.i18n.pick('Aktywowano kartę gracza', 'Player card activated')}`);
      },
      error: (err) => {
        this.savingOwnPlayer.set(false);
        this.profileError.set(err?.error?.message || this.i18n.pick('Nie udało się aktywować karty gracza.', 'Failed to activate player card.'));
      },
    });
  }

  openDeleteModal() {
    this.showDeleteModal.set(true);
    this.loadingPreview.set(true);
    this.deleteError.set(null);
    this.confirmText.set('');

    this.authService.getDeletePreview().subscribe({
      next: (res) => {
        this.preview.set(res);
        this.loadingPreview.set(false);
        const canTransfer =
          res.leaguesWithMatches.length > 0 &&
          res.leaguesWithMatches.every((l) => l.transferCandidates.length > 0);
        this.leagueAction.set(canTransfer ? 'TRANSFER_OWNER' : 'ARCHIVE_PUBLIC');
      },
      error: (err) => {
        this.loadingPreview.set(false);
        this.deleteError.set(err?.error?.message || this.i18n.pick('Nie udało się pobrać podsumowania konta.', 'Failed to load account summary.'));
      },
    });
  }

  setTransferTarget(leagueId: string, userId: string) {
    this.transferTargets.update((m) => ({ ...m, [leagueId]: userId }));
  }

  confirmDelete() {
    const requiredWord = this.i18n.pick('USUŃ', 'DELETE');
    if (this.confirmText().trim().toUpperCase() !== requiredWord) return;
    if (this.leagueAction() === 'TRANSFER_OWNER' && this.preview()?.leaguesWithMatches.length) {
      const missing = this.preview()!.leaguesWithMatches.find(
        (l) => !this.transferTargets()[l.leagueId],
      );
      if (missing) {
        this.deleteError.set(`${this.i18n.pick('Wybierz nowego właściciela dla ligi:', 'Select new owner for league:')} ${missing.leagueName}`);
        return;
      }
    }

    this.deleting.set(true);
    this.deleteError.set(null);
    this.authService
      .deleteMyAccount({
        leagueAction: this.leagueAction(),
        transferTargets: this.transferTargets(),
      })
      .subscribe({
        next: () => {
          this.deleting.set(false);
          this.showDeleteModal.set(false);
          this.toast.show(this.i18n.pick('Konto zostało usunięte.', 'Account deleted.'), 'info');
        },
        error: (err) => {
          this.deleting.set(false);
          this.deleteError.set(err?.error?.message || this.i18n.pick('Nie udało się usunąć konta.', 'Failed to delete account.'));
        },
      });
  }
}
