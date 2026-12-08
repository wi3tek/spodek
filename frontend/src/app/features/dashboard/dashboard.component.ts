import { Component, HostListener, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { League, LeagueMatchFormat } from '../../core/models/league.model';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { CommonService } from '../../core/services/common.service';
import { I18nService } from '../../core/services/i18n.service';
import { PENDING_LEAGUE_SHARE_KEY } from '../league-share/league-share.component';
import { SpodaIconComponent } from '../../shared/components/spoda-icon/spoda-icon.component';
import { LeagueFormModalComponent } from '../../shared/components/league-form-modal/league-form-modal.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, SpodaIconComponent, LeagueFormModalComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private leagueService = inject(LeagueService);
  private headerService = inject(HeaderService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  public commonService = inject(CommonService);
  public authService = inject(AuthService);
  public i18n = inject(I18nService);

  leagues = signal<League[]>([]);
  isLoading = signal(true);
  showLeagueModal = signal(false);
  editingLeague = signal<League | null>(null);

  joinShareCode = signal('');
  joiningByCode = signal(false);
  showJoinByCode = signal(false);
  copiedLeagueId = signal<string | null>(null);

  firstName = computed(() => {
    const full = (this.authService.userName() || '').trim();
    return full ? full.split(/\s+/)[0] : 'Graczu';
  });

  todayLabel = computed(() => {
    try {
      const locale = this.i18n.lang() === 'en' ? 'en-US' : 'pl-PL';
      return new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date());
    } catch {
      return '';
    }
  });

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.showJoinByCode()) {
      this.showJoinByCode.set(false);
    }
  }

  showHiddenLeagues = signal(false);

  myLeagues = computed(() =>
    this.leagues().filter((l) => !l.hidden && (l.owner || l.member || l.editor)),
  );

  watchedLeagues = computed(() =>
    this.leagues().filter((l) => !l.hidden && l.watched && !l.owner && !l.member && !l.editor),
  );

  publicLeagues = computed(() =>
    this.leagues().filter(
      (l) => !l.hidden && l.visibility === 'PUBLIC' && !l.watched && !l.owner && !l.member && !l.editor,
    ),
  );

  hiddenLeagues = computed(() => this.leagues().filter((l) => Boolean(l.hidden)));

  ngOnInit() {
    this.headerService.setState({
      title: 'Centrum ligowe',
    });

    const pendingCode =
      typeof localStorage !== 'undefined' ? localStorage.getItem(PENDING_LEAGUE_SHARE_KEY) : null;
    if (pendingCode) {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(PENDING_LEAGUE_SHARE_KEY);
      }
      this.leagueService.followLeagueByCode(pendingCode).subscribe({
        next: (league) => {
          this.toast.show(this.i18n.pick(`Dodano ligę "${league.name}" do obserwowanych`, `Added "${league.name}" to followed leagues`));
          this.loadLeagues();
        },
        error: () => this.loadLeagues(),
      });
      return;
    }

    this.loadLeagues();
    if (this.authService.canPlayOrOrganize()) {
      this.authService.loadAccountLimits();
    }
  }

  loadLeagues() {
    this.isLoading.set(true);
    this.leagueService.getLeagues().subscribe({
      next: (data) => {
        this.leagues.set(data);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.toast.show(this.i18n.pick('Nie udało się pobrać listy lig.', 'Failed to load leagues list.'), 'error');
      },
    });
  }

  followByCode() {
    const code = this.joinShareCode().trim().toUpperCase();
    if (!code) return;

    this.joiningByCode.set(true);
    this.leagueService.followLeagueByCode(code).subscribe({
      next: (league) => {
        this.joiningByCode.set(false);
        this.joinShareCode.set('');
        this.showJoinByCode.set(false);
        this.loadLeagues();
        this.toast.show(this.i18n.pick(`Dodano ligę "${league.name}" do obserwowanych`, `Added "${league.name}" to followed leagues`));
      },
      error: (err) => {
        this.joiningByCode.set(false);
        this.toast.show(err?.error?.message || this.i18n.pick('Nie znaleziono ligi o podanym kodzie.', 'No league found for the given code.'), 'error');
      },
    });
  }

  async shareLeague(league: League) {
    if (!league.shareCode) return;
    const shareUrl = `${window.location.origin}/league/share/${league.shareCode}`;
    const shareText = this.i18n.pick(
      `Śledź ligę "${league.name}" w Spoda (kod: ${league.shareCode})`,
      `Follow league "${league.name}" in Spoda (code: ${league.shareCode})`,
    );

    if (navigator.share) {
      try {
        await navigator.share({
          title: league.name,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Użytkownik anulował systemowe okno udostępniania lub brak wsparcia
      }
    }

    this.copyTextSafely(
      shareUrl,
      this.i18n.pick('Skopiowano link do udostępnienia ligi', 'League share link copied'),
      league.id,
    );
  }

  private copyTextSafely(text: string, successMessage: string, copiedId?: string) {
    if (!navigator.clipboard) {
      this.toast.show(this.i18n.pick('Twoja przeglądarka nie obsługuje automatycznego kopiowania.', 'Your browser does not support automatic copying.'), 'error');
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => {
        if (copiedId) {
          this.copiedLeagueId.set(copiedId);
          setTimeout(() => {
            if (this.copiedLeagueId() === copiedId) this.copiedLeagueId.set(null);
          }, 2000);
        }
        if (this.commonService.shouldShowCopyToast()) {
          this.toast.show(successMessage);
        }
      },
      () => this.toast.show(this.i18n.pick('Nie udało się skopiować do schowka.', 'Failed to copy to clipboard.'), 'error'),
    );
  }

  toggleVisibility(league: League) {
    if (!league.id || !league.canManage) return;
    const next = league.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
    this.leagueService.updateLeague(league.id, { visibility: next }).subscribe({
      next: () => {
        this.loadLeagues();
        this.toast.show(
          next === 'PUBLIC'
            ? this.i18n.pick('Liga ustawiona jako publiczna', 'League set to public')
            : this.i18n.pick('Liga ustawiona jako prywatna', 'League set to private'),
        );
      },
      error: (err) =>
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się zmienić widoczności ligi.', 'Failed to update league visibility.'), 'error'),
    });
  }

  watch(league: League) {
    if (!league.id) return;
    this.leagueService.watchLeague(league.id).subscribe({
      next: (ids) => {
        this.authService.setWatchedLeagueIds(ids);
        this.loadLeagues();
      },
      error: (err) =>
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się zaobserwować ligi.', 'Failed to follow league.'), 'error'),
    });
  }

  unwatch(league: League) {
    if (!league.id) return;
    this.leagueService.unwatchLeague(league.id).subscribe({
      next: (ids) => {
        this.authService.setWatchedLeagueIds(ids);
        this.loadLeagues();
      },
      error: (err) =>
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się przestać obserwować ligi.', 'Failed to unfollow league.'), 'error'),
    });
  }

  async leaveLeague(league: League) {
    if (!league.id) return;
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Opuszczenie ligi', 'Leave league'),
      message: this.i18n.pick(
        `Czy na pewno chcesz opuścić ligę "${league.name}"?`,
        `Are you sure you want to leave "${league.name}"?`,
      ),
      confirmText: this.i18n.pick('Opuść ligę', 'Leave league'),
      variant: 'danger',
    });
    if (!ok) return;
    this.leagueService.leaveLeague(league.id).subscribe({
      next: () => {
        this.toast.show(this.i18n.pick(`Opuszczono ligę "${league.name}".`, `Left league "${league.name}".`));
        this.loadLeagues();
      },
      error: (err) =>
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się opuścić ligi.', 'Failed to leave league.'), 'error'),
    });
  }

  hideLeague(league: League) {
    if (!league.id) return;
    this.leagueService.hideLeague(league.id).subscribe({
      next: () => {
        this.toast.show(this.i18n.pick(`Ukryto ligę "${league.name}".`, `Hidden league "${league.name}".`));
        this.loadLeagues();
      },
      error: (err) =>
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się ukryć ligi.', 'Failed to hide league.'), 'error'),
    });
  }

  unhideLeague(league: League) {
    if (!league.id) return;
    this.leagueService.unhideLeague(league.id).subscribe({
      next: () => {
        this.toast.show(this.i18n.pick(`Odkryto ligę "${league.name}".`, `Unhidden league "${league.name}".`));
        this.loadLeagues();
      },
      error: (err) =>
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się odkryć ligi.', 'Failed to unhide league.'), 'error'),
    });
  }

  async deleteLeague(league: League) {
    if (!league.id) return;
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Usuwanie ligi', 'Delete league'),
      message: this.i18n.pick(
        `Czy na pewno chcesz usunąć ligę "${league.name}"? Operacja możliwa tylko bez aktywnych sezonów i meczów.`,
        `Are you sure you want to delete "${league.name}"? Only allowed with no active seasons or matches.`,
      ),
      confirmText: this.i18n.pick('Usuń ligę', 'Delete league'),
      variant: 'danger',
    });
    if (!ok) return;
    this.leagueService.deleteLeague(league.id).subscribe({
      next: () => {
        this.loadLeagues();
        this.authService.loadAccountLimits();
        this.toast.show(this.i18n.pick('Usunięto ligę', 'League deleted'));
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie można usunąć tej ligi.', 'Cannot delete this league.'), 'error'),
    });
  }

  ownedLimitReached = computed(() => {
    const limits = this.authService.accountLimits();
    if (!limits || limits.unlimited) return false;
    return limits.ownedLeaguesCount >= limits.maxOwnedLeagues;
  });

  openCreateLeagueModal() {
    const limits = this.authService.accountLimits();
    if (limits && !limits.unlimited && limits.ownedLeaguesCount >= limits.maxOwnedLeagues) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto limit ${limits.maxOwnedLeagues} własnych lig w planie ${limits.plan}.`,
          `Reached limit of ${limits.maxOwnedLeagues} owned leagues on ${limits.plan} plan.`,
        ),
        'error',
      );
      return;
    }
    this.editingLeague.set(null);
    this.showLeagueModal.set(true);
  }

  openEditLeagueModal(league: League) {
    this.editingLeague.set(league);
    this.showLeagueModal.set(true);
  }

  closeLeagueModal() {
    this.showLeagueModal.set(false);
    this.editingLeague.set(null);
  }

  onLeagueSaved(_saved: League) {
    const wasEdit = Boolean(this.editingLeague()?.id);
    this.closeLeagueModal();
    this.loadLeagues();
    this.authService.loadAccountLimits();
    this.toast.show(
      wasEdit
        ? this.i18n.pick('Zapisano ustawienia ligi', 'League settings saved')
        : this.i18n.pick('Utworzono nową ligę', 'New league created'),
    );
  }

  getFormatLabel(format?: LeagueMatchFormat): string {
    if (format === 'ONE_VS_ONE') return '1v1';
    if (format === 'MIXED') return this.i18n.pick('Mieszany', 'Mixed');
    return '2v2';
  }

  getSeasonsCountLabel(league: League): string {
    const active = league.activeSeasonsCount ?? 0;
    const total = league.totalSeasonsCount ?? 0;
    return `${active} / ${total} ${this.i18n.pick('sez.', 'seas.')}`;
  }
}
