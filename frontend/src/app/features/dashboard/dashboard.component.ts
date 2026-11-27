import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { League } from '../../core/models/league.model';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private router = inject(Router);
  private leagueService = inject(LeagueService);
  private headerService = inject(HeaderService);
  public authService = inject(AuthService);

  leagues = signal<League[]>([]);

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
      next: () => this.loadLeagues(),
      error: (err) => alert(err?.error?.message || 'Nie udało się zmienić widoczności ligi.'),
    });
  }

  watch(league: League) {
    if (!league.id) return;
    this.leagueService.watchLeague(league.id).subscribe({
      next: (ids) => {
        this.authService.setWatchedLeagueIds(ids);
        this.loadLeagues();
      },
      error: (err) => alert(err?.error?.message || 'Nie udało się zaobserwować ligi.'),
    });
  }

  unwatch(league: League) {
    if (!league.id) return;
    this.leagueService.unwatchLeague(league.id).subscribe({
      next: (ids) => {
        this.authService.setWatchedLeagueIds(ids);
        this.loadLeagues();
      },
      error: (err) => alert(err?.error?.message || 'Nie udało się przestać obserwować ligi.'),
    });
  }

  deleteLeague(league: League) {
    if (!league.id) return;
    if (!confirm(`Czy na pewno chcesz usunąć ligę "${league.name}"?`)) return;
    this.leagueService.deleteLeague(league.id).subscribe({
      next: () => this.loadLeagues(),
      error: (err) => alert(err?.error?.message || 'Nie można usunąć tej ligi.'),
    });
  }

  addNewLeague() {
    this.router.navigate(['/dashboard/league/new']);
  }
}
