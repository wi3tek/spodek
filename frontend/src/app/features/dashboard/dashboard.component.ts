import { Component, HostListener, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { League } from '../../core/models/league.model';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { CommonService } from '../../core/services/common.service';
import { I18nService } from '../../core/services/i18n.service';
import { PENDING_LEAGUE_SHARE_KEY } from '../league-share/league-share.component';
import { SpodaIconComponent } from '../../shared/components/spoda-icon/spoda-icon.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, SpodaIconComponent],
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
  showAddForm = signal(false);
  newLeagueName = signal('');
  newLeagueVisibility = signal<'PRIVATE' | 'PUBLIC'>('PRIVATE');
  leagueError = signal<string | null>(null);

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
    if (this.showAddForm()) {
      this.showAddForm.set(false);
    }
    if (this.showJoinByCode()) {
      this.showJoinByCode.set(false);
    }
  }

  myLeagues = computed(() => this.leagues().filter((l) => l.owner || l.member || l.editor));

  watchedLeagues = computed(() =>
    this.leagues().filter((l) => l.watched && !l.owner && !l.member && !l.editor),
  );

  publicLeagues = computed(() =>
    this.leagues().filter(
      (l) => l.visibility === 'PUBLIC' && !l.watched && !l.owner && !l.member && !l.editor,
    ),
  );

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
        this.toast.show(this.i18n.pick('Usunięto ligę', 'League deleted'));
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie można usunąć tej ligi.', 'Cannot delete this league.'), 'error'),
    });
  }

  toggleAddForm() {
    this.leagueError.set(null);
    this.showAddForm.update((open) => !open);
  }

  saveLeague() {
    const name = this.newLeagueName().trim();
    if (name.length < 3) {
      this.leagueError.set(this.i18n.pick('Nazwa ligi musi mieć co najmniej 3 znaki.', 'League name must be at least 3 characters.'));
      return;
    }

    this.leagueError.set(null);
    this.leagueService
      .createLeague({
        name,
        visibility: this.newLeagueVisibility(),
      })
      .subscribe({
        next: () => {
          this.newLeagueName.set('');
          this.newLeagueVisibility.set('PRIVATE');
          this.showAddForm.set(false);
          this.loadLeagues();
          this.toast.show(this.i18n.pick('Utworzono nową ligę', 'New league created'));
        },
        error: (err) => this.leagueError.set(err?.error?.message || this.i18n.pick('Nie udało się utworzyć ligi.', 'Failed to create league.')),
      });
  }
}
