import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AuthService,
  DeleteAccountPreview,
} from '../../../core/services/auth.service';
import { HeaderService } from '../../../core/services/header.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminService } from '../../../core/services/admin.service';
import { MyPlayer, MyPlayersOverview } from '../../../core/models/player.model';
import { PlayerCareerStatsResponse, StatsService } from '../../../core/services/stats.service';
import { I18nService } from '../../../core/services/i18n.service';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { GuestManagementComponent } from './guest-management.component';
import { ClaimsPanelComponent } from './claims-panel.component';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, DecimalPipe, RouterLink, PlayerAvatarComponent, SpodaIconComponent, GuestManagementComponent, ClaimsPanelComponent],
  template: `
    <div class="dashboard-container profile-page">
      <div class="profile-grid">
        <section class="card profile-card">
          <h2><app-spoda-icon name="user" [size]="20" /> {{ i18n.t('nav.profile') }}</h2>

          <div class="avatar-preview-row">
            <div class="avatar-circle">
              @if (avatarUrl().trim()) {
                <img [src]="avatarUrl().trim()" alt="Avatar" (error)="onAvatarError($event)" />
              } @else {
                <span>{{ (name().trim().charAt(0) || 'U').toUpperCase() }}</span>
              }
            </div>
            <div class="account-badges">
              <span class="spoda-badge spoda-badge--active">
                {{ authService.userRole() === 'ROLE_ADMIN' ? i18n.pick('Administrator', 'Administrator') : i18n.pick('Użytkownik', 'User') }}
              </span>
              <span class="spoda-badge spoda-badge--warn">Plan: {{ authService.userPlan() }}</span>
              <small class="email-hint">{{ authService.userEmail() }}</small>
            </div>
          </div>

          @if (authService.accountLimits(); as limits) {
            @if (!limits.unlimited) {
              <div class="plan-limits-box" style="margin: 12px 0; padding: 10px 12px; border-radius: 10px; background: rgba(15,23,42,0.04); font-size: 0.85rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px 12px;">
                <div>{{ i18n.pick('Własne ligi:', 'Owned leagues:') }} <strong>{{ limits.ownedLeaguesCount }}/{{ limits.maxOwnedLeagues }}</strong></div>
                <div>{{ i18n.pick('Goście kanapowi:', 'Guests:') }} <strong>{{ limits.managedGuestsCount }}/{{ limits.maxGuests }}</strong></div>
                <div>{{ i18n.pick('Sezony / liga:', 'Seasons / league:') }} <strong>{{ limits.maxSeasonsPerLeague }}</strong></div>
                <div>{{ i18n.pick('Kadra ligi:', 'League roster:') }} <strong>{{ limits.maxLeagueRoster }}</strong></div>
                <div>{{ i18n.pick('Edytorzy / sezon:', 'Editors / season:') }} <strong>{{ limits.maxEditorsPerSeason }}</strong></div>
                <div>{{ i18n.pick('Mecze / dobę:', 'Matches / day:') }} <strong>{{ limits.maxMatchesPerDay }}</strong></div>
              </div>
            }
          }

          <div class="spoda-form-grid">
            <div class="spoda-field spoda-field--full">
              <label class="spoda-label" for="profileName">{{ i18n.pick('Wyświetlana nazwa *', 'Display name *') }}</label>
              <input
                id="profileName"
                type="text"
                class="spoda-control"
                [class.spoda-control--error]="profileNameError()"
                [ngModel]="name()"
                (ngModelChange)="onProfileNameChange($event)"
                [placeholder]="i18n.pick('Twoja nazwa', 'Your name')"
              />
              @if (profileNameError()) {
                <span class="spoda-field-error">{{ profileNameError() }}</span>
              }
            </div>

            <div class="spoda-field spoda-field--full">
              <label class="spoda-label" for="profileAvatar">{{ i18n.pick('URL avatara / logo (opcjonalnie)', 'Avatar / logo URL (optional)') }}</label>
              <input
                id="profileAvatar"
                type="url"
                class="spoda-control"
                [ngModel]="avatarUrl()"
                (ngModelChange)="avatarUrl.set($event)"
                placeholder="https://..."
              />
            </div>

            @if (playerAvatars().length > 0) {
              <div class="spoda-field spoda-field--full">
                <div class="avatar-picker-block">
                  <small class="picker-label">{{ i18n.pick('Lub wybierz avatar od przypisanego gracza:', 'Or pick an avatar from a linked player:') }}</small>
                  <div class="avatar-chips-row">
                    @for (p of playerAvatars(); track p.id) {
                      <button
                        type="button"
                        class="avatar-chip"
                        [class.active]="avatarUrl().trim() === (p.imageUrl || '').trim()"
                        (click)="selectPlayerAvatar(p)"
                      >
                        <img [src]="p.imageUrl!" [alt]="p.alias" />
                        <span>{{ p.alias }}</span>
                      </button>
                    }
                  </div>
                </div>
              </div>
            }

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
        </section>

        @if (authService.canPlayOrOrganize()) {
          <!-- SEKCJA: MOI GOŚCIE -->
          <app-guest-management />
          <app-claims-panel />

          <!-- SEKCJA: MÓJ PROFIL GRACZA (1:1) -->
          <section class="card my-players-card">
          <div class="players-card-head">
            <div>
              <h2><app-spoda-icon name="users" [size]="20" /> {{ i18n.pick('Mój profil gracza', 'My player profile') }}</h2>
              @if (myPlayersOverview(); as overview) {
                <p class="players-status-line">
                  @if (overview.players.length > 0) {
                    <span class="status-linked">✓ {{ i18n.pick('Profil utworzony', 'Profile created') }}</span>
                  } @else {
                    <span class="status-unlinked">{{ i18n.pick('Brak profilu gracza', 'No player profile yet') }}</span>
                  }
                  <span class="plan-limit-note">
                    • {{ i18n.pick('Zasada 1:1 — jeden profil powiązany z kontem', '1:1 rule — one profile linked to your account') }}
                  </span>
                </p>
              }
            </div>
          </div>

          @if (loadingPlayers()) {
            <p class="muted-text">{{ i18n.pick('Ładowanie Twojego profilu gracza...', 'Loading your player profile...') }}</p>
          } @else if (myPlayersOverview(); as overview) {
            @if (overview.players.length === 0) {
              <div class="empty-players-box">
                <p>
                  @if (i18n.lang() === 'en') {
                    You do not have a player profile yet. If you played earlier as a couch guest, ask your friend (the guest manager) to transfer the profile in the app (<strong>Friends</strong> / <strong>Profile</strong>), or create a new profile now.
                  } @else {
                    Nie masz jeszcze profilu gracza. Jeśli grałeś wcześniej jako gość na kanapie, poproś znajomego (opiekuna gościa) o przekazanie profilu w aplikacji (<strong>Znajomi</strong> / <strong>Profil</strong>) albo utwórz nowy profil teraz.
                  }
                </p>
                @if (overview.canCreateMore) {
                  <button type="button" class="btn btn--secondary btn--sm" (click)="openPlayerModal(null)">
                    <app-spoda-icon name="user-plus" [size]="14" /> {{ i18n.pick('Utwórz profil gracza', 'Create player profile') }}
                  </button>
                }
              </div>
            } @else {
              <div class="my-players-list">
                @for (p of overview.players; track p.id) {
                  <article class="my-player-item">
                    <div class="my-player-top">
                      <app-player-avatar [alias]="p.alias" [imageUrl]="p.imageUrl ?? undefined" fontSize="1rem"></app-player-avatar>
                      <div class="my-player-meta">
                        <div class="my-player-stats-line tabular-nums">
                          <span>{{ i18n.pick('Mecze:', 'Matches:') }} <strong>{{ p.matchesCount }}</strong></span>
                          <span>{{ i18n.pick('Z/R/P:', 'W/D/L:') }} <strong>{{ p.wins }}/{{ p.draws }}/{{ p.losses }}</strong></span>
                          <span>⚽ {{ p.goals }}</span>
                          <span>👟 {{ p.assists }}</span>
                        </div>
                      </div>
                    </div>

                    @if (p.leagues.length > 0) {
                      <div class="my-player-leagues">
                        @for (l of p.leagues; track l.leagueId) {
                          <a class="league-pill" [routerLink]="['/league', l.leagueId]">
                            {{ l.leagueName }} • 2v2: {{ (l.currentElo2v2 ?? l.currentElo) | number: '1.0-0' }}@if (l.eloProvisional2v2) {<span class="elo-provisional-mark" [title]="i18n.pick('Kalibracja 2v2: ' + (l.matchesInFormat2v2 ?? 0) + '/10 meczów', '2v2 calibration: ' + (l.matchesInFormat2v2 ?? 0) + '/10 matches')">?</span>} · 1v1: {{ (l.currentElo1v1 ?? 1000) | number: '1.0-0' }}@if (l.eloProvisional1v1) {<span class="elo-provisional-mark" [title]="i18n.pick('Kalibracja 1v1: ' + (l.matchesInFormat1v1 ?? 0) + '/10 meczów', '1v1 calibration: ' + (l.matchesInFormat1v1 ?? 0) + '/10 matches')">?</span>} ({{ l.matchesCount }})
                          </a>
                        }
                      </div>
                    } @else {
                      <div class="my-player-leagues">
                        <span class="league-pill league-pill--empty">{{ i18n.pick('Gotowy do gry — czeka na pierwszy mecz w lidze', 'Ready to play — waiting for first league match') }}</span>
                      </div>
                    }

                    <div class="my-player-actions">
                      <button
                        type="button"
                        class="btn btn--secondary btn--sm"
                        (click)="openHistoryModal(p)"
                      >
                        <app-spoda-icon name="clock" [size]="14" /> {{ i18n.pick('Krótka historia', 'Short history') }}
                      </button>
                      <a
                        class="btn btn--secondary btn--sm"
                        [routerLink]="['/players', p.id]"
                      >
                        <app-spoda-icon name="chart" [size]="14" /> {{ i18n.pick('Pełne statystyki', 'Full stats') }}
                      </a>
                      <button
                        type="button"
                        class="btn btn--secondary btn--sm"
                        (click)="openPlayerModal(p)"
                      >
                        <app-spoda-icon name="edit" [size]="14" /> {{ i18n.t('common.edit') }}
                      </button>
                      @if (p.imageUrl) {
                        <button
                          type="button"
                          class="btn btn--secondary btn--sm"
                          (click)="applyPlayerAvatarAndSave(p)"
                        >
                          <app-spoda-icon name="upload" [size]="14" /> {{ i18n.pick('Użyj avatara', 'Use avatar') }}
                        </button>
                      }
                    </div>
                  </article>
                }
              </div>
            }
          }
          </section>
        }

        <section class="card danger-card">
          <h2><app-spoda-icon name="alert" [size]="20" /> {{ i18n.pick('Strefa bezpieczeństwa', 'Danger zone') }}</h2>
          <p class="danger-desc">
            @if (i18n.lang() === 'en') {
              Deleting your account is irreversible. Your linked <strong>Player</strong> profiles will be unlinked and preserved in history without an account (matches and ELO will not be deleted).
            } @else {
              Usunięcie konta jest nieodwracalne. Twoje powiązane profile <strong>Player</strong> zostaną odpięte i pozostaną w historii jako profile bez konta (mecze i ELO nie zostaną skasowane).
            }
          </p>

          <button class="btn btn--danger" (click)="openDeleteModal()">
            <app-spoda-icon name="trash" [size]="15" /> {{ i18n.pick('Usuń moje konto', 'Delete my account') }}
          </button>
        </section>
      </div>
    </div>

    <!-- MODAL TWORZENIA / EDYCJI WŁASNEGO GRACZA -->
    @if (showPlayerModal()) {
      <div class="spoda-modal-overlay">
        <div
          class="spoda-modal-card spoda-modal-card--sm animate-in"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="i18n.pick('Formularz własnego gracza', 'My player form')"
        >
          <div class="spoda-modal-header">
            <h3>
              @if (editingOwnPlayer()) {
                <app-spoda-icon name="edit" [size]="18" /> {{ i18n.pick('Edytuj profil gracza', 'Edit player profile') }}
              } @else {
                <app-spoda-icon name="user-plus" [size]="18" /> {{ i18n.pick('Utwórz profil gracza', 'Create player profile') }}
              }
            </h3>
            <button type="button" class="btn btn--icon" (click)="closePlayerModal()" [attr.aria-label]="i18n.t('common.close')">
              <app-spoda-icon name="x" [size]="16" />
            </button>
          </div>

          <form (ngSubmit)="saveOwnPlayer()">
            <div class="spoda-modal-body">
              @if (playerModalError()) {
                <div class="err-box">{{ playerModalError() }}</div>
              }

              <div class="pm-avatar-preview">
                <div class="pm-avatar-circle">
                  @if (playerFormImageUrl().trim() && failedPlayerModalAvatarUrl() !== playerFormImageUrl().trim()) {
                    <img [src]="playerFormImageUrl().trim()" alt="Avatar" (error)="onPlayerModalAvatarError()" />
                  } @else {
                    <app-spoda-icon name="user" [size]="26" />
                  }
                </div>
                <div style="min-width: 0;">
                  <strong style="display: block; font-size: 0.96rem; color: var(--heading-color);">{{ playerFormAlias().trim() || i18n.pick('Nowy zawodnik', 'New player') }}</strong>
                  <span class="spoda-hint">{{ i18n.pick('Nazwa widoczna w tabelach i meczach', 'Name shown in tables and matches') }}</span>
                </div>
              </div>

              <div class="spoda-form-grid">
                <div class="spoda-field spoda-field--full">
                  <label class="spoda-label" for="ownPlayerAlias">{{ i18n.pick('Nazwa mojego gracza *', 'My player name *') }}</label>
                  <input
                    id="ownPlayerAlias"
                    type="text"
                    class="spoda-control"
                    [class.spoda-control--error]="playerAliasError()"
                    name="ownPlayerAlias"
                    [ngModel]="playerFormAlias()"
                    (ngModelChange)="onPlayerFormAliasChange($event)"
                    [placeholder]="i18n.pick('np. Maciek', 'e.g. Mike')"
                    maxlength="40"
                    autofocus
                  />
                  @if (playerAliasError()) {
                    <span class="spoda-field-error">{{ playerAliasError() }}</span>
                  }
                </div>

                <div class="spoda-field spoda-field--full">
                  <label class="spoda-label" for="ownPlayerAvatar">{{ i18n.pick('URL avatara (opcjonalnie)', 'Avatar URL (optional)') }}</label>
                  <input
                    id="ownPlayerAvatar"
                    type="url"
                    class="spoda-control"
                    name="ownPlayerAvatar"
                    [ngModel]="playerFormImageUrl()"
                    (ngModelChange)="onPlayerFormImageUrlChange($event)"
                    placeholder="https://..."
                    maxlength="1024"
                  />
                </div>
              </div>
            </div>

            <div class="spoda-modal-footer">
              <button type="button" class="btn btn--secondary btn--sm" (click)="closePlayerModal()">{{ i18n.t('common.cancel') }}</button>
              <button
                type="submit"
                class="btn btn--primary btn--sm"
                [disabled]="savingOwnPlayer()"
              >
                @if (!savingOwnPlayer()) {
                  <app-spoda-icon name="check" [size]="14" />
                }
                {{ savingOwnPlayer() ? i18n.pick('Zapisywanie...', 'Saving...') : i18n.pick('Zapisz gracza', 'Save player') }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }

    <!-- MODAL KRÓTKIEJ HISTORII GRACZA -->
    @if (historyModalPlayer(); as hp) {
      <div class="spoda-modal-overlay" (click)="closeHistoryModal()">
        <div
          class="spoda-modal-card animate-in"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="i18n.pick('Krótka historia gracza', 'Player short history')"
          (click)="$event.stopPropagation()"
        >
          <div class="spoda-modal-header">
            <h3><span aria-hidden="true">📜</span> {{ i18n.pick('Krótka historia:', 'Short history:') }} {{ hp.alias }}</h3>
            <button type="button" class="btn btn--icon" (click)="closeHistoryModal()" [attr.aria-label]="i18n.t('common.close')">✕</button>
          </div>

          <div class="spoda-modal-body">
            @if (loadingHistory()) {
              <p class="muted-text">{{ i18n.pick('Ładowanie ostatnich meczów...', 'Loading recent matches...') }}</p>
            } @else if (historyError()) {
              <div class="err-box">{{ historyError() }}</div>
            } @else if (historyCareer(); as hc) {
              <div class="history-summary-row tabular-nums">
                <div><span>{{ i18n.t('nav.leagues') }}</span><strong>{{ hc.totals.leaguesCount }}</strong></div>
                <div><span>{{ i18n.pick('Sezony', 'Seasons') }}</span><strong>{{ hc.totals.seasonsCount }}</strong></div>
                <div><span>{{ i18n.t('season.matches') }}</span><strong>{{ hc.totals.matchesPlayed }}</strong></div>
                <div><span>{{ i18n.pick('Z/R/P', 'W/D/L') }}</span><strong>{{ hc.totals.wins }}/{{ hc.totals.draws }}/{{ hc.totals.losses }}</strong></div>
                <div><span>⚽ / 👟</span><strong>{{ hc.totals.goals }} / {{ hc.totals.assists }}</strong></div>
              </div>

              @if (hc.recentMatches.length === 0) {
                <p class="muted-text">{{ i18n.pick('Ten gracz nie rozegrał jeszcze żadnych zakończonych meczów.', 'This player has not played any finished matches yet.') }}</p>
              } @else {
                <div class="recent-matches-list">
                  @for (m of hc.recentMatches; track m.matchId) {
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
                        <strong>{{ m.playerTeamName }} {{ m.scoredGoals }}:{{ m.concededGoals }} {{ m.opponentTeamName }}</strong>
                        @if ((m.teammateAliases?.length || 0) > 0 || (m.opponentAliases?.length || 0) > 0) {
                          <small class="rm-lineup">
                            @if ((m.teammateAliases?.length || 0) > 0) {
                              <span>{{ i18n.pick('z:', 'w/') }} {{ m.teammateAliases!.join(', ') }}</span>
                            }
                            @if ((m.teammateAliases?.length || 0) > 0 && (m.opponentAliases?.length || 0) > 0) {
                              <span class="rm-sep" aria-hidden="true">·</span>
                            }
                            @if ((m.opponentAliases?.length || 0) > 0) {
                              <span>{{ i18n.pick('vs', 'vs') }} {{ m.opponentAliases!.join(', ') }}</span>
                            }
                          </small>
                        }
                        <small>
                          {{ m.leagueName }} • {{ m.seasonName }} • {{ m.createdAt | date: 'dd.MM.yyyy HH:mm' }}
                        </small>
                      </div>
                      <div class="rm-stats tabular-nums">
                        @if (m.goals > 0) { <span>⚽{{ m.goals }}</span> }
                        @if (m.assists > 0) { <span>👟{{ m.assists }}</span> }
                        @if (m.eloDelta !== null && m.eloDelta !== undefined) {
                          <small [style.color]="m.eloDelta >= 0 ? '#16a34a' : '#dc2626'">
                            {{ m.eloDelta >= 0 ? '+' : '' }}{{ m.eloDelta | number: '1.0-0' }}
                          </small>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
            }
          </div>

          <div class="spoda-modal-footer">
            <button type="button" class="btn btn--secondary btn--sm" (click)="closeHistoryModal()">{{ i18n.t('common.close') }}</button>
            <a
              class="btn btn--primary btn--sm"
              [routerLink]="['/players', hp.id]"
              (click)="closeHistoryModal()"
            >
              <span aria-hidden="true">📊</span> {{ i18n.pick('Pełne statystyki w ligach', 'Full league stats') }}
            </a>
          </div>
        </div>
      </div>
    }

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
                <div>• {{ i18n.pick('Powiązane profile gracza do odpięcia:', 'Linked player profiles to unlink:') }} <strong>{{ preview()!.linkedPlayersCount }}</strong></div>
                <div>• {{ i18n.pick('Puste własne ligi (zostaną usunięte automatycznie):', 'Empty owned leagues (deleted automatically):') }} <strong>{{ preview()!.emptyOwnedLeaguesCount }}</strong></div>
                <div>• {{ i18n.pick('Własne ligi z rozegranymi meczami:', 'Owned leagues with played matches:') }} <strong>{{ preview()!.leaguesWithMatches.length }}</strong></div>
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
                      <small>{{ i18n.pick('Wybrany gracz przejmie zarządzanie ligą, a Twój profil gracza zostanie odpięty z zachowaniem ksywki i meczów.', 'Selected player becomes league owner, and your profile is unlinked while keeping nickname and match history.') }}</small>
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
      .profile-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 20px;
        align-items: start;
      }
      .my-players-card {
        grid-column: 1 / -1;
        order: -1;
      }
      @media (max-width: 820px) {
        .profile-grid {
          grid-template-columns: 1fr;
        }
        .my-players-card {
          order: 0;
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
      .status-linked {
        color: #16a34a;
        font-weight: 700;
      }
      .status-unlinked {
        color: #d97706;
        font-weight: 700;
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
      }
      .league-pill {
        padding: 3px 9px;
        border-radius: 999px;
        border: 1px solid var(--border-color);
        background: var(--card-bg);
        color: var(--heading-color);
        font-size: 0.76rem;
        font-weight: 700;
        text-decoration: none;

        &:hover {
          border-color: var(--beer-gold);
        }
        &--empty {
          color: var(--text-muted);
          font-weight: 600;
        }
      }
      .elo-provisional-mark {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 13px;
        height: 13px;
        margin-left: 2px;
        border-radius: 999px;
        border: 1px solid rgba(148, 163, 184, 0.55);
        font-size: 0.62rem;
        font-weight: 800;
        color: var(--text-muted);
        vertical-align: middle;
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

        div {
          padding: 8px 6px;
          border-radius: 10px;
          background: var(--surface-bg);
          border: 1px solid var(--border-color);
          display: flex;
          flex-direction: column;
          text-align: center;
          min-width: 0;
          overflow: hidden;
          span {
            font-size: 0.72rem;
            color: var(--text-muted);
            font-weight: 700;
          }
          strong {
            font-size: clamp(0.8rem, 2.4vw, 0.96rem);
            color: var(--heading-color);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
        }
      }
      .recent-matches-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .recent-match-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 10px;
        border-radius: 10px;
        background: var(--surface-bg);
        border: 1px solid var(--border-color);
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
      .rm-stats {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 0.8rem;
        font-weight: 700;
        flex-shrink: 0;
      }
      .danger-desc {
        font-size: 0.9rem;
        color: var(--text-muted, #475569);
        line-height: 1.5;
        margin-bottom: 16px;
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
  private headerService = inject(HeaderService);
  private toast = inject(ToastService);
  private adminService = inject(AdminService);
  private statsService = inject(StatsService);
  public i18n = inject(I18nService);

  name = signal('');
  avatarUrl = signal('');
  saving = signal(false);
  profileError = signal<string | null>(null);
  profileNameError = signal<string | null>(null);

  loadingPlayers = signal(true);
  myPlayersOverview = signal<MyPlayersOverview | null>(null);

  showPlayerModal = signal(false);
  editingOwnPlayer = signal<MyPlayer | null>(null);
  playerFormAlias = signal('');
  playerFormImageUrl = signal('');
  failedPlayerModalAvatarUrl = signal<string | null>(null);
  savingOwnPlayer = signal(false);
  playerModalError = signal<string | null>(null);
  playerAliasError = signal<string | null>(null);

  historyModalPlayer = signal<MyPlayer | null>(null);
  loadingHistory = signal(false);
  historyError = signal<string | null>(null);
  historyCareer = signal<PlayerCareerStatsResponse | null>(null);

  showDeleteModal = signal(false);
  loadingPreview = signal(false);
  preview = signal<DeleteAccountPreview | null>(null);
  leagueAction = signal<'TRANSFER_OWNER' | 'ARCHIVE_PUBLIC' | 'DELETE_ALL'>('ARCHIVE_PUBLIC');
  transferTargets = signal<Record<string, string>>({});
  confirmText = signal('');
  deleting = signal(false);
  deleteError = signal<string | null>(null);

  playerAvatars = computed(() =>
    (this.myPlayersOverview()?.players || []).filter((p) => !!(p.imageUrl && p.imageUrl.trim())),
  );

  canTransferAll = computed(() => {
    const p = this.preview();
    if (!p || p.leaguesWithMatches.length === 0) return false;
    return p.leaguesWithMatches.every((l) => l.transferCandidates.length > 0);
  });

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.showPlayerModal()) {
      this.closePlayerModal();
    } else if (this.historyModalPlayer()) {
      this.closeHistoryModal();
    } else if (this.showDeleteModal()) {
      this.showDeleteModal.set(false);
    }
  }

  ngOnInit() {
    this.headerService.setState({
      title: 'Mój Profil',
      backLink: '/dashboard',
      backText: 'Ligi',
    });
    this.name.set(this.authService.userName() || '');
    this.avatarUrl.set(this.authService.userAvatarUrl() || '');
    this.authService.loadAccountLimits();
    this.loadMyPlayers();
  }

  loadMyPlayers() {
    this.loadingPlayers.set(true);
    this.adminService.getMyPlayers().subscribe({
      next: (res) => {
        this.myPlayersOverview.set(res);
        this.loadingPlayers.set(false);
      },
      error: () => {
        this.loadingPlayers.set(false);
      },
    });
  }

  onAvatarError(event: Event) {
    (event.target as HTMLImageElement).style.display = 'none';
  }

  selectPlayerAvatar(player: MyPlayer) {
    if (player.imageUrl) {
      this.avatarUrl.set(player.imageUrl);
    }
  }

  applyPlayerAvatarAndSave(player: MyPlayer) {
    if (!player.imageUrl) return;
    this.avatarUrl.set(player.imageUrl);
    this.saveProfile();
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
        this.i18n.pick('Wyświetlana nazwa musi mieć co najmniej 2 znaki.', 'Display name must be at least 2 characters.'),
      );
      return;
    }
    this.saving.set(true);
    this.authService
      .updateMyProfile({
        name: trimmedName,
        avatarUrl: this.avatarUrl().trim() || null,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.toast.show(`✅ ${this.i18n.pick('Zaktualizowano profil', 'Profile updated')}`);
        },
        error: (err) => {
          this.saving.set(false);
          this.profileError.set(err?.error?.message || this.i18n.pick('Nie udało się zapisać profilu.', 'Failed to save profile.'));
        },
      });
  }

  openPlayerModal(player: MyPlayer | null) {
    this.editingOwnPlayer.set(player);
    this.playerModalError.set(null);
    this.playerAliasError.set(null);
    this.failedPlayerModalAvatarUrl.set(null);
    if (player) {
      this.playerFormAlias.set(player.alias);
      this.playerFormImageUrl.set(player.imageUrl || '');
    } else {
      this.playerFormAlias.set(this.authService.userName() || '');
      this.playerFormImageUrl.set(this.authService.userAvatarUrl() || '');
    }
    this.showPlayerModal.set(true);
  }

  onPlayerFormAliasChange(value: string) {
    this.playerFormAlias.set(value ?? '');
    if (this.playerAliasError() && (value ?? '').trim()) {
      this.playerAliasError.set(null);
    }
  }

  onPlayerFormImageUrlChange(value: string) {
    const nextUrl = value ?? '';
    if (nextUrl.trim() !== this.playerFormImageUrl().trim()) {
      this.failedPlayerModalAvatarUrl.set(null);
    }
    this.playerFormImageUrl.set(nextUrl);
  }

  onPlayerModalAvatarError() {
    this.failedPlayerModalAvatarUrl.set(this.playerFormImageUrl().trim() || null);
  }

  closePlayerModal() {
    this.showPlayerModal.set(false);
    this.editingOwnPlayer.set(null);
  }

  saveOwnPlayer() {
    const alias = this.playerFormAlias().trim();
    const imageUrl = this.playerFormImageUrl().trim() || null;
    this.playerModalError.set(null);
    this.playerAliasError.set(null);
    if (!alias) {
      this.playerAliasError.set(this.i18n.pick('Podaj nazwę swojego gracza.', 'Enter your player name.'));
      return;
    }

    this.savingOwnPlayer.set(true);
    this.playerModalError.set(null);

    const editing = this.editingOwnPlayer();
    const req$ = editing
      ? this.adminService.updateMyPlayer(editing.id, { alias, imageUrl })
      : this.adminService.createMyPlayer({ alias, imageUrl });

    req$.subscribe({
      next: () => {
        this.savingOwnPlayer.set(false);
        this.closePlayerModal();
        this.loadMyPlayers();
        if (!editing && this.authService.userRole() === 'ROLE_USER') {
          this.authService.trySilentRefresh().subscribe();
        }
        this.toast.show(
          editing
            ? `✅ ${this.i18n.pick('Zaktualizowano gracza', 'Player updated')}`
            : `✅ ${this.i18n.pick('Utworzono profil gracza', 'Player profile created')}`,
        );
      },
      error: (err) => {
        this.savingOwnPlayer.set(false);
        this.playerModalError.set(err?.error?.message || this.i18n.pick('Nie udało się zapisać gracza.', 'Failed to save player.'));
      },
    });
  }

  openHistoryModal(player: MyPlayer) {
    this.historyModalPlayer.set(player);
    this.historyCareer.set(null);
    this.historyError.set(null);
    this.loadingHistory.set(true);

    this.statsService.getPlayerCareerStats(player.id).subscribe({
      next: (res) => {
        this.historyCareer.set(res);
        this.loadingHistory.set(false);
      },
      error: (err) => {
        this.loadingHistory.set(false);
        this.historyError.set(err?.error?.message || this.i18n.pick('Nie udało się pobrać historii gracza.', 'Failed to load player history.'));
      },
    });
  }

  closeHistoryModal() {
    this.historyModalPlayer.set(null);
    this.historyCareer.set(null);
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
