import { Component, HostListener, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { League } from '../../core/models/league.model';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private leagueService = inject(LeagueService);
  private headerService = inject(HeaderService);
  private toast = inject(ToastService);
  public authService = inject(AuthService);

  leagues = signal<League[]>([]);
  showAddForm = signal(false);
  newLeagueName = signal('');
  newLeagueVisibility = signal<'PRIVATE' | 'PUBLIC'>('PRIVATE');
  leagueError = signal<string | null>(null);

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.showAddForm()) {
      this.showAddForm.set(false);
    }
  }

  myLeagues = computed(() =>
    this.leagues().filter((l) => l.owner || l.member || l.editor),
  );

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
    this.loadLeagues();
  }

  loadLeagues() {
    this.leagueService.getLeagues().subscribe({
      next: (data) => this.leagues.set(data),
      error: (err) => console.error('Błąd pobierania lig:', err),
    });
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
      error: (err) => this.toast.show(err?.error?.message || 'Nie udało się zaobserwować ligi.', 'error'),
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

  deleteLeague(league: League) {
    if (!league.id) return;
    if (!confirm(`Czy na pewno chcesz usunąć ligę "${league.name}"?`)) return;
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
        error: (err) =>
          this.leagueError.set(err?.error?.message || 'Nie udało się utworzyć ligi.'),
      });
  }
}
