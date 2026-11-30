import { Component, OnInit, computed, inject, signal, HostListener } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { EditorCandidate, SeasonService } from '../../core/services/season.service';
import { Season } from '../../core/models/season.model';
import { League, LeaguePlayerEntry } from '../../core/models/league.model';
import { Player } from '../../core/models/player.model';
import { AdminService } from '../../core/services/admin.service';
import { PlayerModalComponent } from '../admin/player-modal/player-modal.component';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';

@Component({
  selector: 'app-league-seasons',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, PlayerModalComponent],
  templateUrl: './league-seasons.component.html',
  styleUrls: ['./league-seasons.component.scss'],
})
export class LeagueSeasonsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private seasonService = inject(SeasonService);
  private leagueService = inject(LeagueService);
  private adminService = inject(AdminService);
  private headerService = inject(HeaderService);
  private toast = inject(ToastService);
  public authService = inject(AuthService);

  readonly playersPageSize = 10;

  leagueId = signal<string | null>(null);
  league = signal<League | null>(null);
  seasons = signal<Season[]>([]);
  leaguePlayers = signal<LeaguePlayerEntry[]>([]);
  playersPage = signal<number>(0);
  playersTotalElements = signal<number>(0);
  playersTotalPages = signal<number>(0);

  editorCandidates = signal<EditorCandidate[]>([]);
  canManageLeague = computed(() => Boolean(this.league()?.canManage));

  showPlayerModal = signal(false);
  editingLeaguePlayer = signal<Player | null>(null);

  showAddForm = signal(false);

  // Zmienne/Sygnały dla nowego sezonu
  newSeasonName = signal<string>('');
  newSeasonImage = signal<string>('');
  newSeasonMinMatches = signal<number>(10);
  newSeasonUniqueTeams = signal<boolean>(true);

  editingSeasonId = signal<string | null>(null);

  // Sygnał do przechowywania oryginalnego stanu sezonu (przed edycją)
  originalSeason = signal<Season | null>(null);
  newSeasonLogoUrl = signal<string>('');

  @HostListener('document:keydown.escape')
  onKeydownHandler() {
    if (this.editingSeasonId()) {
      this.cancelEdit();
    }
    if (this.showAddForm()) {
      this.showAddForm.set(false);
    }
  }

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.leagueId.set(id);
      this.loadData(id);
    }
  }

  loadData(id: string) {
    this.leagueService.getLeagueById(id).subscribe((l) => {
      this.league.set(l);
      this.headerService.setState({
        title: l.name,
      });
      if (l.canManage) {
        this.seasonService
          .getEditorCandidates(id)
          .subscribe((list) => this.editorCandidates.set(list));
      }
    });

    this.loadLeaguePlayers(id, this.playersPage());

    this.seasonService.getSeasonsByLeague(id).subscribe((s) => {
      const sortedSeasons = s.sort((a, b) => {
        return new Date(b.startDate).getTime() - new Date(a.startDate).getTime();
      });
      this.seasons.set(sortedSeasons);
    });
  }

  loadLeaguePlayers(id: string, page: number) {
    this.leagueService.getLeaguePlayers(id, page, this.playersPageSize).subscribe((res) => {
      this.leaguePlayers.set(res.content);
      this.playersPage.set(res.page);
      this.playersTotalElements.set(res.totalElements);
      this.playersTotalPages.set(res.totalPages);
    });
  }

  goToPlayersPage(page: number) {
    const id = this.leagueId();
    if (!id || page < 0 || page >= this.playersTotalPages()) return;
    this.loadLeaguePlayers(id, page);
  }

  formatMatchesLabel(count: number): string {
    if (count === 1) return 'mecz';
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return 'mecze';
    }
    return 'meczów';
  }

  copyShareCode() {
    const code = this.league()?.shareCode;
    if (!code) return;
    this.copyTextSafely(code, `Skopiowano kod ligi: ${code}`);
  }

  async shareLeague() {
    const current = this.league();
    if (!current?.shareCode) return;
    const shareUrl = `${window.location.origin}/league/share/${current.shareCode}`;
    const shareText = `Śledź ligę "${current.name}" w Spoda (kod: ${current.shareCode})`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: current.name,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Anulowano lub brak wsparcia Web Share API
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

  saveSeason() {
    const id = this.leagueId();
    const name = this.newSeasonName().trim();
    if (!id || !name) return;

    const newSeason: Partial<Season> = {
      name: name,
      leagueId: id,
      image: this.newSeasonImage(),
      logoUrl: this.newSeasonLogoUrl(),
      minPlayerMatchAmount: this.newSeasonMinMatches(),
      uniqueTeams: this.newSeasonUniqueTeams(),
      status: 'ACTIVE',
    };

    this.seasonService.createSeason(newSeason).subscribe({
      next: () => {
        this.newSeasonName.set('');
        this.newSeasonImage.set('');
        this.newSeasonMinMatches.set(10);
        this.newSeasonUniqueTeams.set(true);
        this.newSeasonLogoUrl.set('');
        this.showAddForm.set(false);
        this.loadData(id);
      },
      error: (err) => alert(err?.error?.message || 'Nie udało się utworzyć sezonu.'),
    });
  }

  startEditing(season: Season) {
    this.editingSeasonId.set(season.id!);
    this.originalSeason.set({
      ...season,
      editorUserIds: [...(season.editorUserIds || [])],
    });
    if (!season.editorUserIds) {
      season.editorUserIds = [];
    }
  }

  cancelEdit() {
    if (this.editingSeasonId() && this.originalSeason()) {
      const original = this.originalSeason()!;
      this.seasons.update((currentSeasons) =>
        currentSeasons.map((s) => (s.id === original.id ? { ...original } : s)),
      );
    }
    this.editingSeasonId.set(null);
    this.originalSeason.set(null);
  }

  updateEndDate(season: any, dateString: string) {
    if (dateString) {
      season.endDate = new Date(dateString).toISOString();
    } else {
      season.endDate = null;
    }
  }

  hasChanges(season: Season): boolean {
    const original = this.originalSeason();
    if (!original) return false;

    const currEditors = [...(season.editorUserIds || [])].sort().join(',');
    const origEditors = [...(original.editorUserIds || [])].sort().join(',');

    return (
      season.name !== original.name ||
      season.image !== original.image ||
      season.minPlayerMatchAmount !== original.minPlayerMatchAmount ||
      season.uniqueTeams !== original.uniqueTeams ||
      season.status !== original.status ||
      season.endDate !== original.endDate ||
      season.logoUrl !== original?.logoUrl ||
      currEditors !== origEditors
    );
  }

  isEditorSelected(season: Season, userId: string): boolean {
    return (season.editorUserIds || []).includes(userId);
  }

  toggleEditor(season: Season, userId: string, checked: boolean) {
    const set = new Set(season.editorUserIds || []);
    if (checked) {
      set.add(userId);
    } else {
      set.delete(userId);
    }
    season.editorUserIds = Array.from(set);
  }

  deleteSeason(season: Season) {
    if (!season.id) return;
    if (
      !confirm(`Czy na pewno chcesz usunąć sezon "${season.name}"? (Dozwolone tylko bez meczów)`)
    ) {
      return;
    }
    this.seasonService.deleteSeason(season.id).subscribe({
      next: () => {
        this.editingSeasonId.set(null);
        this.originalSeason.set(null);
        if (this.leagueId()) this.loadData(this.leagueId()!);
      },
      error: (err) => alert(err?.error?.message || 'Nie można usunąć sezonu.'),
    });
  }

  openPlayerModal(entry: LeaguePlayerEntry | null) {
    if (!entry) {
      this.editingLeaguePlayer.set(null);
    } else {
      this.editingLeaguePlayer.set({
        id: entry.id,
        name: entry.name,
        alias: entry.alias,
        imageUrl: entry.imageUrl,
        leagueId: entry.leagueId ?? undefined,
        userId: entry.userId ?? undefined,
      });
    }
    this.showPlayerModal.set(true);
  }

  closePlayerModal() {
    this.showPlayerModal.set(false);
    this.editingLeaguePlayer.set(null);
  }

  onPlayerSaved() {
    this.closePlayerModal();
    if (this.leagueId()) {
      this.loadLeaguePlayers(this.leagueId()!, this.playersPage());
    }
  }

  deleteLeaguePlayer(player: LeaguePlayerEntry) {
    if (!player.id || !confirm(`Usunąć gracza ${player.alias}?`)) return;
    this.adminService.deletePlayer(player.id).subscribe({
      next: () => {
        if (this.leagueId()) {
          this.loadLeaguePlayers(this.leagueId()!, 0);
        }
      },
      error: (err) => alert(err?.error?.message || 'Nie można usunąć gracza.'),
    });
  }

  saveEdit(season: Season) {
    if (!season.id) return;

    const payload: Season = {
      ...season,
      uniqueTeams: season.uniqueTeams,
    };

    this.seasonService.updateSeason(season.id, payload).subscribe({
      next: () => {
        this.editingSeasonId.set(null);
        this.originalSeason.set(null);

        if (this.leagueId()) this.loadData(this.leagueId()!);
      },
      error: (err) => alert(err?.error?.message || 'Nie udało się zapisać zmian sezonu.'),
    });
  }

  toggleStatus(season: Season) {
    if (!this.canManageLeague()) return;
    season.status = season.status === 'ACTIVE' ? 'FINISHED' : 'ACTIVE';
    if (season.status === 'ACTIVE') {
      season.endDate = null as any;
    }
    this.saveEdit(season);
  }

  finishSeason(season: any) {
    season.status = 'FINISHED';
    season.endDate = null;
  }

  restoreSeason(season: any) {
    season.status = 'ACTIVE';
    season.endDate = null;
  }
}
