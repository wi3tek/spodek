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
import { I18nService } from '../../core/services/i18n.service';
import { PENDING_LEAGUE_SHARE_KEY } from '../league-share/league-share.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private leagueService = inject(LeagueService);
  private headerService = inject(HeaderService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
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
          this.toast.show(`Dodano ligę "${league.name}" do obserwowanych`);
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
        this.toast.show('Nie udało się pobrać listy lig.', 'error');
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
        this.toast.show(`Dodano ligę "${league.name}" do obserwowanych`);
      },
      error: (err) => {
        this.joiningByCode.set(false);
        this.toast.show(err?.error?.message || 'Nie znaleziono ligi o podanym kodzie.', 'error');
      },
    });
  }

  async shareLeague(league: League) {
    if (!league.shareCode) return;
    const shareUrl = `${window.location.origin}/league/share/${league.shareCode}`;
    const shareText = `Śledź ligę "${league.name}" w Spoda (kod: ${league.shareCode})`;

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

    this.copyTextSafely(shareUrl, 'Skopiowano link do udostępnienia ligi');
  }

  private copyTextSafely(text: string, successMessage: string) {
    if (!navigator.clipboard) {
      this.toast.show('Twoja przeglądarka nie obsługuje automatycznego kopiowania.', 'error');
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => this.toast.show(successMessage),
      () => this.toast.show('Nie udało się skopiować do schowka.', 'error'),
    );
  }

  toggleVisibility(league: League) {
    if (!league.id || !league.canManage) return;
    const next = league.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
    this.leagueService.updateLeague(league.id, { visibility: next }).subscribe({
      next: () => {
        this.loadLeagues();
        this.toast.show(
          next === 'PUBLIC' ? 'Liga ustawiona jako publiczna' : 'Liga ustawiona jako prywatna',
        );
      },
      error: (err) =>
        this.toast.show(err?.error?.message || 'Nie udało się zmienić widoczności ligi.', 'error'),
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
        this.toast.show(err?.error?.message || 'Nie udało się zaobserwować ligi.', 'error'),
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
        this.toast.show(err?.error?.message || 'Nie udało się przestać obserwować ligi.', 'error'),
    });
  }

  async deleteLeague(league: League) {
    if (!league.id) return;
    const ok = await this.confirmDialog.confirm({
      title: 'Usuwanie ligi',
      message: `Czy na pewno chcesz usunąć ligę "${league.name}"? Operacja możliwa tylko bez aktywnych sezonów i meczów.`,
      confirmText: 'Usuń ligę',
      variant: 'danger',
    });
    if (!ok) return;
    this.leagueService.deleteLeague(league.id).subscribe({
      next: () => {
        this.loadLeagues();
        this.toast.show('Usunięto ligę');
      },
      error: (err) => this.toast.show(err?.error?.message || 'Nie można usunąć tej ligi.', 'error'),
    });
  }

  toggleAddForm() {
    this.leagueError.set(null);
    this.showAddForm.update((open) => !open);
  }

  saveLeague() {
    const name = this.newLeagueName().trim();
    if (name.length < 3) {
      this.leagueError.set('Nazwa ligi musi mieć co najmniej 3 znaki.');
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
          this.toast.show('Utworzono nową ligę');
        },
        error: (err) => this.leagueError.set(err?.error?.message || 'Nie udało się utworzyć ligi.'),
      });
  }
}
