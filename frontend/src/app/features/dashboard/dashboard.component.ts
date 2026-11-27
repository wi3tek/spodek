import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { League } from '../../core/models/league.model';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink], // Usunięto HeaderComponent
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private router = inject(Router);
  private leagueService = inject(LeagueService);
  private headerService = inject(HeaderService);
  public authService = inject(AuthService);

  leagues = signal<League[]>([]);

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

  addNewLeague() {
    this.router.navigate(['/dashboard/league/new']);
  }
}
