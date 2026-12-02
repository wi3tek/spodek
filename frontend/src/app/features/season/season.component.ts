import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  OnDestroy,
  HostListener,
  ElementRef,
  ViewChild,
  effect,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { QRCodeComponent } from 'angularx-qrcode';

// Komponenty i Serwisy
import { SeasonPermissions, SeasonService } from '../../core/services/season.service';
import { MatchService } from '../../core/services/match.service';
import { AdminService } from '../../core/services/admin.service';
import { MatchweekService } from '../../core/services/matchweek.service';
import { MatchmakingService } from '../../core/services/matchmaking.service';
import { LiveService } from '../../core/services/live.service';
import { SpodaLoaderComponent } from '../../shared/components/spoda-loader/spoda-loader.component';
import { StatsComponent } from '../stats/stats.component';
import { TeamStatsComponent } from '../team-stats/team-stats.component';
import { PlayerAvatarComponent } from '../../shared/components/player-avatar/player-avatar.component';
import { Chart, ChartConfiguration } from 'chart.js';
import { CommonService } from '../../core/services/common.service';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { PlayerModalComponent } from '../admin/player-modal/player-modal.component';
import { PlayerProfileModalComponent } from '../../shared/components/player-profile-modal/player-profile-modal.component';
import { QuickTeamModalComponent } from '../../shared/components/quick-team-modal/quick-team-modal.component';
import { LeagueService } from '../../core/services/league.service';
import { ensureLineChartRegistered } from '../../shared/utils/chart-setup';
import { MatchBannerComponent } from '../../shared/components/match-banner/match-banner.component';

ensureLineChartRegistered();

@Component({
  selector: 'app-season',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    SpodaLoaderComponent,
    StatsComponent,
    TeamStatsComponent,
    PlayerAvatarComponent,
    QRCodeComponent,
    PlayerModalComponent,
    PlayerProfileModalComponent,
    QuickTeamModalComponent,
    MatchBannerComponent,
  ],
  templateUrl: './season.component.html',
  styleUrls: ['./season.component.scss'],
})
export class SeasonComponent implements OnInit, OnDestroy {
  // --- INJEKCJE SERWISÓW ---
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private matchService = inject(MatchService);
  private seasonService = inject(SeasonService);
  private leagueService = inject(LeagueService);
  private adminService = inject(AdminService);
  private matchweekService = inject(MatchweekService);
  private matchmakingService = inject(MatchmakingService);
  private liveService = inject(LiveService);
  public commonService = inject(CommonService);
  private headerService = inject(HeaderService);
  public authService = inject(AuthService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);

  showQrModal = signal(false);
  showRulesPopover = signal(false);
  showMatchmakingHelpModal = signal(false);
  selectedProfilePlayerId = signal<string | null>(null);
  leagueTeamAliases = signal<Record<string, string>>({});

  // Filtry kategorii drużyn i szybki modal dodania brakującego klubu / aliasu ligowego
  teamTypeFilter = signal<'ALL' | 'CLUB' | 'NATIONAL' | 'WOMEN'>('ALL');
  quickTeamTargetSide = signal<'home' | 'away' | null>(null);
  quickTeamInitialName = signal<string>('');
  editingAliasSide = signal<'home' | 'away' | null>(null);
  editingAliasValue = signal<string>('');
  matchmakingModeOverride = signal<string | null>(
    typeof localStorage !== 'undefined' ? localStorage.getItem('spoda_matchmaking_mode') : null,
  );

  setMatchmakingModeOverride(mode: string) {
    this.matchmakingModeOverride.set(mode);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('spoda_matchmaking_mode', mode);
    }
  }

  activeTab = signal<'all' | 'matches' | 'table' | 'stats'>('all');
  showQuickPlayerModal = signal(false);

  permissions = signal<SeasonPermissions>({
    canManageLeague: false,
    canEditMatches: false,
    canComment: false,
  });

  isSeasonFinished = computed(() => this.season()?.status === 'FINISHED');
  canEdit = computed(
    () => !this.isReadOnly() && (this.authService.isAdmin() || this.permissions().canEditMatches),
  );
  canComment = computed(
    () =>
      !this.isReadOnly() &&
      !this.isSeasonFinished() &&
      (this.authService.isAdmin() || this.permissions().canComment),
  );
  modalCommentText = signal('');

  // --- WŁAŚCIWOŚCI I SYGNAŁY ---
  private liveSubscription?: Subscription;
  private matchweekSubject = new Subject<number>();

  seasonId = signal<string | null>(null);
  season = signal<any>(null);
  matches = signal<any[]>([]);
  allPlayers = signal<any[]>([]);
  allTeams = signal<any[]>([]);
  tableData = signal<any[]>([]);
  today = new Date();
  isReadOnly = signal<boolean>(false);
  statsRefreshTrigger = signal(0);
  matchStateTrigger = signal(0);

  // Formularz meczu
  showMatchForm = signal(false);
  editingMatch = signal<any | null>(null);
  searchHomeTeam = signal('');
  searchAwayTeam = signal('');
  searchPlayerQuery = signal('');
  newCommentText = signal('');

  // Stan obecności i matchmakingu
  showAttendanceModal = signal(false);
  activeMatchweek = signal<number>(1);
  presentPlayerIds = signal<string[]>([]);
  visibleInModalIds = signal<string[]>([]);
  searchNewPlayerQuery = signal('');

  // --- STANY WIDOCZNOŚCI DROPDOWNÓW (Nowe) ---
  showHomeTeamDropdown = signal(false);
  showAwayTeamDropdown = signal(false);
  showHomePlayerDropdown = signal(false);
  showAwayPlayerDropdown = signal(false);
  showAttendanceDropdown = signal(false);

  // --- ZMIENNE WYSZUKIWANIA GRACZY ---
  searchHomePlayerQuery = signal('');
  searchAwayPlayerQuery = signal('');

  // --- KLAWIATURA I NAWIGACJA ---
  activeHomeTeamIndex = signal(-1);
  activeAwayTeamIndex = signal(-1);
  activeAttendanceIndex = signal(-1);
  activeHomePlayerIndex = signal(-1);
  activeAwayPlayerIndex = signal(-1);

  isLoadingAttendance = signal(false);

  // Sugestie
  allSuggestedMatches = signal<any[]>([]);
  currentSuggestionPage = signal(0);
  isSuggesting = signal(false);

  // UI State
  linkCopied = signal(false);
  matchFormError = signal<string | null>(null);
  activeTooltip = signal<string | null>(null);
  sortKey = signal<string>('winRatio');
  sortDirection = signal<'asc' | 'desc'>('desc');
  currentPage = signal(1);
  pageSize = 7;
  viewingMatch = signal<any | null>(null);
  filterByMinMatches = signal<boolean>(false);
  showSeasonDetailsModal = signal<boolean>(false);
  showFullTableModal = signal<boolean>(false);

  isChartFullScreen = signal<boolean>(false);
  bumpChartInterval = signal<'match' | 'matchweek'>('match');
  private bumpChart: Chart | null = null;
  private _bumpChartCanvas!: ElementRef<HTMLCanvasElement>;
  private _bumpChartModalCanvas!: ElementRef<HTMLCanvasElement>;

  @ViewChild('bumpChartCanvas') set bumpChartCanvas(content: ElementRef<HTMLCanvasElement>) {
    if (content) {
      this._bumpChartCanvas = content;
      this.updateBumpChart();
    }
  }

  @ViewChild('bumpChartModalCanvas') set bumpChartModalCanvas(
    content: ElementRef<HTMLCanvasElement>,
  ) {
    if (content) {
      this._bumpChartModalCanvas = content;
      this.updateBumpChart();
    }
  }

  newMatch: any = {
    matchweek: 1,
    homeSide: { teamId: '', assetId: '', logoUrl: null, teamName: '', goals: 0, players: [] },
    awaySide: { teamId: '', assetId: '', logoUrl: null, teamName: '', goals: 0, players: [] },
    finished: false,
    comments: [],
  };

  protected readonly Math = Math;

  // --- COMPUTED VALUES ---
  suggestedMatches = computed(() => {
    const start = this.currentSuggestionPage() * 3;
    return this.allSuggestedMatches().slice(start, start + 3);
  });

  playersWithMatchesInWeek = computed(() => {
    const week = this.activeMatchweek();
    const matchesInWeek = this.matches().filter((m) => m.matchweek === week);
    const lockedIds = new Set<string>();

    for (const match of matchesInWeek) {
      if (match.homeSide?.players) {
        match.homeSide.players.forEach((p: any) => lockedIds.add(p.playerId));
      }
      if (match.awaySide?.players) {
        match.awaySide.players.forEach((p: any) => lockedIds.add(p.playerId));
      }
    }
    return Array.from(lockedIds);
  });

  modalDisplayPlayers = computed(() => {
    const visibleIds = this.visibleInModalIds();
    const presentIds = this.presentPlayerIds();
    const lockedIds = this.playersWithMatchesInWeek();
    const unsortedPlayers = this.allPlayers().filter((p) => visibleIds.includes(p.id));

    return unsortedPlayers.sort((a, b) => {
      const isALocked = lockedIds.includes(a.id);
      const isBLocked = lockedIds.includes(b.id);
      const isAPresent = presentIds.includes(a.id);
      const isBPresent = presentIds.includes(b.id);

      if (isALocked !== isBLocked) return isALocked ? -1 : 1;
      if (isAPresent !== isBPresent) return isAPresent ? -1 : 1;
      return a.alias.localeCompare(b.alias);
    });
  });

  liveUrl = computed(() => {
    const code = this.season()?.liveCode;
    return code ? `${window.location.origin}/live/${code}` : '';
  });

  attendanceSuggestions = computed(() => {
    const query = this.searchNewPlayerQuery().toLowerCase();
    if (query.length < 2) return [];
    const visibleIds = this.visibleInModalIds();

    return this.allPlayers()
      .filter(
        (p) =>
          !visibleIds.includes(p.id) &&
          (p.alias.toLowerCase().includes(query) || p.name.toLowerCase().includes(query)),
      )
      .slice(0, 5);
  });

  homePlayerSuggestions = computed(() => {
    const query = this.searchHomePlayerQuery().toLowerCase();
    this.matchStateTrigger();
    const selectedIds = this.getSelectedPlayerIds();
    return this.allPlayers()
      .filter(
        (p) =>
          !selectedIds.includes(p.id) &&
          (p.alias.toLowerCase().includes(query) || p.name.toLowerCase().includes(query)),
      )
      .sort((a, b) => a.alias.localeCompare(b.alias))
      .slice(0, 10);
  });

  awayPlayerSuggestions = computed(() => {
    const query = this.searchAwayPlayerQuery().toLowerCase();
    this.matchStateTrigger();
    const selectedIds = this.getSelectedPlayerIds();
    return this.allPlayers()
      .filter(
        (p) =>
          !selectedIds.includes(p.id) &&
          (p.alias.toLowerCase().includes(query) || p.name.toLowerCase().includes(query)),
      )
      .sort((a, b) => a.alias.localeCompare(b.alias))
      .slice(0, 10);
  });

  hasAnyOwnGoal = computed(() =>
    this.tableData().some((row) => (row.ownGoals || 0) > 0),
  );

  homeTeamSuggestions = computed(() => {
    const query = this.searchHomeTeam().trim().toLowerCase();
    this.matchStateTrigger();
    if (query.length < 2) return [];
    const usedInWeek = this.getUsedTeamIdsInMatchweek();
    const awayTeamId = this.newMatch.awaySide.teamId;
    return this.filterTeamsForPicker(query, awayTeamId, usedInWeek);
  });

  awayTeamSuggestions = computed(() => {
    const query = this.searchAwayTeam().trim().toLowerCase();
    this.matchStateTrigger();
    if (query.length < 2) return [];
    const usedInWeek = this.getUsedTeamIdsInMatchweek();
    const homeTeamId = this.newMatch.homeSide.teamId;
    return this.filterTeamsForPicker(query, homeTeamId, usedInWeek);
  });

  private filterTeamsForPicker(query: string, excludedTeamId: string, usedInWeek: string[]) {
    const filter = this.teamTypeFilter();
    const aliases = this.leagueTeamAliases();
    return this.allTeams().filter((t) => {
      if (t.id === excludedTeamId || usedInWeek.includes(t.id)) return false;
      const typeCode = t.type ?? 0;
      if (filter === 'CLUB' && typeCode !== 0) return false;
      if (filter === 'NATIONAL' && typeCode !== 1) return false;
      if (filter === 'WOMEN' && typeCode !== 2 && typeCode !== 3) return false;

      const leagueAlias = aliases[t.id] || '';
      return (
        leagueAlias.toLowerCase().includes(query) ||
        (t.teamName || t.name || '').toLowerCase().includes(query) ||
        (t.namePl || '').toLowerCase().includes(query) ||
        (t.nameEn || '').toLowerCase().includes(query) ||
        (t.alias || '').toLowerCase().includes(query) ||
        (t.country || '').toLowerCase().includes(query)
      );
    });
  }

  getTeamDisplayName(team: any): string {
    if (!team) return '';
    return (
      this.leagueTeamAliases()[team.id] ||
      team.alias ||
      team.namePl ||
      team.teamName ||
      team.name ||
      ''
    );
  }

  minAllowedMatchweek = computed(() => {
    const m = this.matches();
    return m.length === 0 ? 1 : Math.max(...m.map((match) => match.matchweek));
  });

  maxAllowedMatchweek = computed(() => {
    const m = this.matches();
    return m.length === 0 ? 1 : Math.max(...m.map((match) => match.matchweek)) + 1;
  });

  paginatedMatches = computed(() => {
    const startIndex = (this.currentPage() - 1) * this.pageSize;
    return this.matches().slice(startIndex, startIndex + this.pageSize);
  });

  totalPages = computed(() => Math.ceil(this.matches().length / this.pageSize));

  sortedTable = computed(() => {
    let data = [...this.tableData()];
    const key = this.sortKey();
    const dir = this.sortDirection();
    const currentSeason = this.season();

    if (this.filterByMinMatches() && currentSeason?.minPlayerMatchAmount) {
      data = data.filter((row) => row.matchesPlayed >= currentSeason.minPlayerMatchAmount);
    }

    return data.sort((a, b) => {
      let valA = a[key];
      let valB = b[key];
      if (valA === valB) return b.points - a.points;
      return dir === 'asc' ? valA - valB : valB - valA;
    });
  });

  // GETTERS DLA BRAMEK I ASYST (uwzględniają samobóje przypisane rywalowi)
  get homeOwnScoredGoals(): number {
    return this.newMatch.homeSide.players.reduce((sum: number, p: any) => sum + (p.goals || 0), 0);
  }
  get awayOwnScoredGoals(): number {
    return this.newMatch.awaySide.players.reduce((sum: number, p: any) => sum + (p.goals || 0), 0);
  }
  get homeOwnGoalsAgainstSelf(): number {
    return this.newMatch.homeSide.players.reduce((sum: number, p: any) => sum + (p.ownGoals || 0), 0);
  }
  get awayOwnGoalsAgainstSelf(): number {
    return this.newMatch.awaySide.players.reduce((sum: number, p: any) => sum + (p.ownGoals || 0), 0);
  }
  get homeGoals(): number {
    return this.homeOwnScoredGoals + this.awayOwnGoalsAgainstSelf;
  }
  get awayGoals(): number {
    return this.awayOwnScoredGoals + this.homeOwnGoalsAgainstSelf;
  }
  get homeAssists(): number {
    return this.newMatch.homeSide.players.reduce(
      (sum: number, p: any) => sum + (p.assists || 0),
      0,
    );
  }
  get awayAssists(): number {
    return this.newMatch.awaySide.players.reduce(
      (sum: number, p: any) => sum + (p.assists || 0),
      0,
    );
  }

  // --- KONSTRUKTOR I CYKL ŻYCIA ---
  constructor() {
    this.matchweekSubject.pipe(debounceTime(400), distinctUntilChanged()).subscribe((newWeek) => {
      this.loadAttendanceForWeek(newWeek);
    });

    effect(() => {
      const currentSeason = this.season();
      const readOnly = this.isReadOnly();

      if (currentSeason) {
        this.headerService.setState({
          title: currentSeason.name,
          backText: readOnly ? undefined : 'Liga',
          backLink: readOnly ? null : ['/league', currentSeason.leagueId],
          isReadOnly: readOnly,
          logoUrl: currentSeason.logoUrl,
        });
      }
    });
  }

  ngOnInit() {
    const codeParam = this.route.snapshot.paramMap.get('code');
    const id = this.route.snapshot.paramMap.get('id');
    if (codeParam) {
      this.isReadOnly.set(true);
      this.headerService.setState({
        title: 'Tryb na żywo',
        backLink: null,
        backText: undefined,
        isReadOnly: true,
        isVisible: true,
      });
      this.loadPublicData(codeParam);
    } else if (id) {
      this.isReadOnly.set(false);
      this.seasonId.set(id);
      const navSeason = history.state?.season;
      if (navSeason && navSeason.id === id) {
        this.season.set(navSeason);
        this.initFilterToggle(navSeason.status);
      }
      this.loadSeasonData(id);
      this.loadInitialData();
    }
  }

  ngOnDestroy() {
    if (this.liveSubscription) {
      this.liveSubscription.unsubscribe();
    }
  }

  // --- UKRYWANIE DROPDOWNÓW (Kliknięcie na zewnątrz) ---
  hideDropdown(type: 'homeTeam' | 'awayTeam' | 'homePlayer' | 'awayPlayer' | 'attendance') {
    // Timeout pozwala na zarejestrowanie kliknięcia z listy (mousedown) zanim element zniknie
    setTimeout(() => {
      if (type === 'homeTeam') this.showHomeTeamDropdown.set(false);
      else if (type === 'awayTeam') this.showAwayTeamDropdown.set(false);
      else if (type === 'homePlayer') this.showHomePlayerDropdown.set(false);
      else if (type === 'awayPlayer') this.showAwayPlayerDropdown.set(false);
      else if (type === 'attendance') this.showAttendanceDropdown.set(false);
    }, 200);
  }

  // --- NASŁUCHIWANIE I TOOLTIPY ---
  @HostListener('document:click')
  onDocumentClick() {
    this.activeTooltip.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.showMatchmakingHelpModal()) {
      this.showMatchmakingHelpModal.set(false);
    } else if (this.selectedProfilePlayerId()) {
      this.selectedProfilePlayerId.set(null);
    } else if (this.quickTeamTargetSide()) {
      this.quickTeamTargetSide.set(null);
    } else if (this.showRulesPopover()) {
      this.showRulesPopover.set(false);
    } else if (this.showQrModal()) {
      this.showQrModal.set(false);
    } else if (this.showSeasonDetailsModal()) {
      this.showSeasonDetailsModal.set(false);
    } else if (this.viewingMatch()) {
      this.closeMatchDetails();
    } else if (this.isChartFullScreen()) {
      this.toggleFullScreenChart();
    } else if (this.showFullTableModal()) {
      this.showFullTableModal.set(false);
    } else if (this.showMatchForm()) {
      this.closeForm();
    }
  }

  toggleTooltip(id: string, side: 'home' | 'away', event: Event) {
    event.stopPropagation();
    const key = `${id}-${side}`;
    this.activeTooltip.set(this.activeTooltip() === key ? null : key);
  }

  getFullTeamDetails(teamId: string, fallbackName: string) {
    if (!teamId) return { name: fallbackName, alias: null };
    const team = this.allTeams().find((t) => t.id === teamId);
    const leagueAlias = this.leagueTeamAliases()[teamId];
    return {
      name: team?.namePl || team?.name || fallbackName,
      alias: leagueAlias || team?.alias || null,
    };
  }

  // --- ŁADOWANIE DANYCH ---
  private loadPublicData(code: string) {
    this.liveService.getLiveResults(code).subscribe({
      next: (res) => {
        this.applyLiveUpdate(res);
        this.liveSubscription = this.liveService.streamLiveResults(code).subscribe({
          next: (streamRes) => this.applyLiveUpdate(streamRes),
          error: (err) => console.error('Błąd strumienia read only:', err),
        });
      },
      error: (err) => console.error('Błąd inicjalnego pobierania Live:', err),
    });
  }

  private applyLiveUpdate(res: any) {
    this.season.set(res.season);

    this.seasonId.set(res.season.id);
    this.initFilterToggle(res.season.status); // <--- DODANO
    const sorted = res.matches.sort(
      (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    this.matches.set(sorted);
    this.tableData.set(res.table);
    setTimeout(() => this.updateBumpChart(), 0);
    this.statsRefreshTrigger.update((v) => v + 1);
  }

  loadInitialData() {
    this.adminService.getTeams().subscribe((t) => this.allTeams.set(t));
  }

  loadSeasonData(id: string) {
    this.seasonService.getPermissions(id).subscribe((p) => this.permissions.set(p));
    this.seasonService.getSeasonById(id).subscribe((s) => {
      this.season.set(s);
      this.initFilterToggle(s.status);
      if (s.leagueId) {
        this.adminService.getPlayers(s.leagueId).subscribe((p) => this.allPlayers.set(p));
        this.leagueService.getLeagueTeamAliases(s.leagueId).subscribe((map) => {
          this.leagueTeamAliases.set(map || {});
        });
      }
    });
    this.matchService.getMatchesBySeason(id).subscribe((m) => {
      const sorted = m.sort(
        (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      this.matches.set(sorted);
      if (sorted.length > 0) this.activeMatchweek.set(sorted[0].matchweek);
    });

    this.seasonService.getSeasonTable(id).subscribe({
      next: (table) => {
        this.tableData.set(table);
        setTimeout(() => this.updateBumpChart(), 0);
      },
      error: (err) => console.error('Błąd pobierania tabeli:', err),
    });
  }

  private refreshMatchesAndTableSilently(seasonId: string) {
    this.matchService.getMatchesBySeason(seasonId, true).subscribe((m) => {
      const sorted = m.sort(
        (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      this.matches.set(sorted);
    });

    this.seasonService.getSeasonTable(seasonId, true).subscribe({
      next: (table) => {
        this.tableData.set(table);
        setTimeout(() => this.updateBumpChart(false), 0);
      },
      error: (err) => console.error('Błąd cichego odświeżenia tabeli:', err),
    });
  }

  // --- AKCJE UI I UDOSTĘPNIANIE ---
  setActiveTab(tab: 'all' | 'matches' | 'table' | 'stats') {
    this.activeTab.set(tab);
    if (tab === 'all' || tab === 'table') {
      setTimeout(() => this.updateBumpChart(), 0);
    }
  }

  onQuickPlayerSaved() {
    this.showQuickPlayerModal.set(false);
    const leagueId = this.season()?.leagueId;
    if (leagueId) {
      this.adminService.getPlayers(leagueId).subscribe((p) => {
        this.allPlayers.set(p);
        this.toast.show('✅ Dodano gracza do ligi');
      });
    }
  }

  copyLiveLink() {
    navigator.clipboard.writeText(this.liveUrl()).then(() => {
      this.linkCopied.set(true);
      this.toast.show('📋 Skopiowano link do śledzenia na żywo');
      setTimeout(() => this.linkCopied.set(false), 2000);
    });
  }

  copyLiveCode() {
    const code = this.season()?.liveCode;
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      this.toast.show(`📋 Skopiowano kod: ${code}`);
    });
  }

  onWeekChange(newWeek: number) {
    const max = this.maxAllowedMatchweek();
    const min = this.minAllowedMatchweek();
    let validWeek = newWeek;

    if (newWeek > max) {
      this.toast.show(
        `Nie możesz przeskoczyć do kolejki ${newWeek}. Najpierw rozegraj kolejkę ${max - 1}.`,
        'error',
      );
      validWeek = max;
    } else if (newWeek < min) {
      this.toast.show(
        `Kolejka ${newWeek} jest już zamknięta. Zarządzaj obecnością w kolejce ${min} lub ${max}.`,
        'error',
      );
      validWeek = min;
    } else if (!newWeek) {
      validWeek = min;
    }

    this.activeMatchweek.set(validWeek);
    this.isLoadingAttendance.set(true);
    this.matchweekSubject.next(validWeek);
  }

  // --- OBECNOŚCI ---
  loadAttendanceForWeek(week: number) {
    if (!this.seasonId()) return;
    this.isLoadingAttendance.set(true);

    this.matchweekService.getMatchweek(this.seasonId()!, week).subscribe({
      next: (res) => {
        const backendPresent = res.presentPlayerIds || [];
        this.presentPlayerIds.set(backendPresent);

        const matchesInWeek = this.matches().filter((m) => m.matchweek === week);
        const playedIds = new Set<string>();
        matchesInWeek.forEach((m) => {
          m.homeSide?.players?.forEach((p: any) => playedIds.add(p.playerId));
          m.awaySide?.players?.forEach((p: any) => playedIds.add(p.playerId));
        });

        this.visibleInModalIds.set(
          Array.from(new Set([...backendPresent, ...Array.from(playedIds)])),
        );
        this.isLoadingAttendance.set(false);
      },
      error: (err) => {
        console.error('Błąd pobierania obecności', err);
        this.isLoadingAttendance.set(false);
      },
    });
  }

  togglePlayerPresence(playerId: string) {
    const current = this.presentPlayerIds();
    if (current.includes(playerId)) {
      this.presentPlayerIds.set(current.filter((id) => id !== playerId));
    } else {
      this.presentPlayerIds.set([...current, playerId]);
    }
  }

  addPlayerToAttendance(player: any) {
    const currentVisible = this.visibleInModalIds();
    if (!currentVisible.includes(player.id))
      this.visibleInModalIds.set([...currentVisible, player.id]);
    const currentPresent = this.presentPlayerIds();
    if (!currentPresent.includes(player.id))
      this.presentPlayerIds.set([...currentPresent, player.id]);
    this.searchNewPlayerQuery.set('');
  }

  private saveAttendanceHidden() {
    if (!this.seasonId()) return;
    this.matchweekService
      .updateAttendance(this.seasonId()!, this.activeMatchweek(), this.presentPlayerIds())
      .subscribe({
        next: () => {
          if (this.presentPlayerIds().length >= 4) this.generateSuggestions();
          else this.allSuggestedMatches.set([]);
        },
        error: (err) => console.error('Błąd cichego zapisu obecności: ', err),
      });
  }

  togglePlayerPresenceAndSave(playerId: string) {
    this.togglePlayerPresence(playerId);
    this.saveAttendanceHidden();
  }

  addPlayerToAttendanceAndSave(player: any) {
    this.addPlayerToAttendance(player);
    this.saveAttendanceHidden();
  }

  // --- ZARZĄDZANIE FORMULARZEM MECZU ---
  private findDuplicateUserPlayerAliasInLeague(candidate: any): string | null {
    const candidateId = candidate?.id;
    const playerObj = candidate?.userId !== undefined
      ? candidate
      : this.allPlayers().find((p) => p.id === candidateId);
    const userId = playerObj?.userId;
    if (!userId) return null;

    // 1. Sprawdź innych graczy wybranego już składu w formularzu meczu
    const selectedIds = this.getSelectedPlayerIds();
    for (const selectedId of selectedIds) {
      if (selectedId === candidateId) continue;
      const other = this.allPlayers().find((p) => p.id === selectedId);
      if (other?.userId === userId) {
        return other.alias;
      }
    }

    // 2. Sprawdź innych graczy występujących w dotychczasowych meczach tego sezonu
    for (const match of this.matches()) {
      if (this.editingMatch()?.id === match.id) continue;
      const sidePlayers = [
        ...(match.homeSide?.players || []),
        ...(match.awaySide?.players || []),
      ];
      for (const mp of sidePlayers) {
        if (mp.playerId === candidateId) continue;
        const other = this.allPlayers().find((p) => p.id === mp.playerId);
        if (other?.userId === userId) {
          return other.alias;
        }
      }
    }
    return null;
  }

  addPlayerToSide(side: 'home' | 'away', player: any) {
    const target = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    const isAlreadyAdded = target.players.some((p: any) => p.playerId === player.id);

    if (!isAlreadyAdded && target.players.length < 2) {
      const conflictAlias = this.findDuplicateUserPlayerAliasInLeague(player);
      if (conflictAlias) {
        this.matchFormError.set(
          `Użytkownik ma już zarejestrowanego gracza: ${conflictAlias} w tej lidze. Sprawdź zasady.`,
        );
        return;
      }

      this.matchFormError.set(null);
      target.players.push({
        playerId: player.id,
        alias: player.alias,
        goals: 0,
        ownGoals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
      });
      this.matchStateTrigger.update((v) => v + 1);
    }
  }

  removePlayer(side: 'home' | 'away', playerId: string) {
    const target = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    target.players = target.players.filter((p: any) => p.playerId !== playerId);
    this.matchStateTrigger.update((v) => v + 1);
  }

  selectTeam(side: 'home' | 'away', team: any) {
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    targetSide.teamId = team.id;
    targetSide.assetId = team.assetId ?? 0;
    targetSide.logoUrl = team.logoUrl || null;
    targetSide.teamName = this.getTeamDisplayName(team);

    side === 'home' ? this.searchHomeTeam.set('') : this.searchAwayTeam.set('');
    this.editingAliasSide.set(null);
    this.matchStateTrigger.update((v) => v + 1);
  }

  clearTeam(side: 'home' | 'away') {
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    targetSide.teamId = '';
    targetSide.assetId = '';
    targetSide.logoUrl = null;
    targetSide.teamName = '';
    if (this.editingAliasSide() === side) {
      this.editingAliasSide.set(null);
    }
    this.matchStateTrigger.update((v) => v + 1);
  }

  openQuickTeamModal(side: 'home' | 'away') {
    const rawQuery = side === 'home' ? this.searchHomeTeam() : this.searchAwayTeam();
    this.quickTeamInitialName.set(rawQuery.trim());
    this.quickTeamTargetSide.set(side);
  }

  onQuickTeamCreated(created: any) {
    const side = this.quickTeamTargetSide();
    this.quickTeamTargetSide.set(null);
    this.allTeams.update((list) => [created, ...list]);
    const leagueId = this.season()?.leagueId;
    if (leagueId) {
      this.leagueService.getLeagueTeamAliases(leagueId).subscribe((map) => {
        this.leagueTeamAliases.set(map || {});
        if (side) {
          this.selectTeam(side, created);
        }
      });
    } else if (side) {
      this.selectTeam(side, created);
    }
  }

  startEditLeagueAlias(side: 'home' | 'away') {
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    if (!targetSide?.teamId) return;
    this.editingAliasSide.set(side);
    this.editingAliasValue.set(this.leagueTeamAliases()[targetSide.teamId] || '');
  }

  saveLeagueTeamAlias(side: 'home' | 'away') {
    const leagueId = this.season()?.leagueId;
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    if (!leagueId || !targetSide?.teamId) return;
    const cleanAlias = this.editingAliasValue().trim() || null;

    this.leagueService.setLeagueTeamAlias(leagueId, targetSide.teamId, cleanAlias).subscribe({
      next: (updatedMap) => {
        this.leagueTeamAliases.set(updatedMap || {});
        const team = this.allTeams().find((t) => t.id === targetSide.teamId);
        if (team) {
          targetSide.teamName = this.getTeamDisplayName(team);
        }
        this.editingAliasSide.set(null);
        this.toast.show(cleanAlias ? `Zapisano alias ligowy: ${cleanAlias}` : 'Przywrócono domyślną nazwę drużyny');
        this.statsRefreshTrigger.update((v) => v + 1);
      },
      error: (err) => this.toast.show(err?.error?.message || 'Nie udało się zapisać aliasu.', 'error'),
    });
  }

  getSelectedPlayerIds(): string[] {
    const homeIds = this.newMatch.homeSide.players.map((p: any) => p.playerId);
    const awayIds = this.newMatch.awaySide.players.map((p: any) => p.playerId);
    return [...homeIds, ...awayIds];
  }

  getUsedTeamIdsInMatchweek(): string[] {
    if (!this.season()?.uniqueTeams) return [];
    return this.matches()
      .filter((m) => m.matchweek === this.newMatch.matchweek && m.id !== this.editingMatch()?.id)
      .flatMap((m) => [
        m.homeSide.teamId || m.homeSide.assetId,
        m.awaySide.teamId || m.awaySide.assetId,
      ]);
  }

  isFormValid(): boolean {
    const m = this.newMatch;
    return !!(
      m.homeSide.teamId &&
      m.awaySide.teamId &&
      m.homeSide.players.length > 0 &&
      m.awaySide.players.length > 0
    );
  }

  async addNewMatch() {
    const week = this.activeMatchweek();
    const matchesInWeek = this.matches().filter((m) => m.matchweek === week);
    if (matchesInWeek.length > 0 && week < this.maxAllowedMatchweek()) {
      const lastDate = new Date(matchesInWeek[0].createdAt).toDateString();
      const todayDate = new Date().toDateString();
      if (lastDate !== todayDate) {
        const moveNext = await this.confirmDialog.confirm({
          title: 'Nowy dzień rozgrywek',
          message: `Poprzedni mecz w kolejce ${week} odbył się innego dnia. Czy przejść do kolejki ${week + 1}?`,
          confirmText: `Przejdź do ${week + 1}. kolejki`,
          cancelText: `Zostań w ${week}.`,
        });
        if (moveNext) {
          this.activeMatchweek.set(week + 1);
        }
      }
    }

    this.resetForm();
    this.showMatchForm.set(true);
    this.allSuggestedMatches.set([]);
    this.currentSuggestionPage.set(0);
    this.loadAttendanceForWeek(this.activeMatchweek());
  }

  changePlayerGoals(player: any, delta: number | null, directValue?: number) {
    const raw = delta !== null ? (player.goals || 0) + delta : Number(directValue ?? 0);
    player.goals = Math.min(99, Math.max(0, Number.isNaN(raw) ? 0 : raw));
    this.autoSaveGoalIfEditing();
  }

  changePlayerOwnGoals(player: any, delta: number | null, directValue?: number) {
    const raw = delta !== null ? (player.ownGoals || 0) + delta : Number(directValue ?? 0);
    player.ownGoals = Math.min(20, Math.max(0, Number.isNaN(raw) ? 0 : raw));
    this.autoSaveGoalIfEditing();
  }

  private autoSaveGoalIfEditing() {
    const editing = this.editingMatch();
    if (!editing?.id || this.newMatch.finished || !this.isFormValid()) return;
    if (this.homeAssists > this.homeOwnScoredGoals || this.awayAssists > this.awayOwnScoredGoals) return;

    this.newMatch.homeSide.goals = this.homeGoals;
    this.newMatch.awaySide.goals = this.awayGoals;
    this.newMatch.matchweek = this.activeMatchweek();

    const payload = {
      ...this.newMatch,
      seasonId: this.seasonId(),
      comments: this.newMatch.comments || [],
    };

    this.matchService.updateMatch(editing.id, payload, true).subscribe({
      next: (updated) => {
        this.matches.update((list) =>
          list.map((m) =>
            m.id === editing.id
              ? {
                  ...m,
                  homeSide: { ...m.homeSide, goals: updated.homeSide?.goals ?? this.homeGoals },
                  awaySide: { ...m.awaySide, goals: updated.awaySide?.goals ?? this.awayGoals },
                }
              : m,
          ),
        );
        this.toast.show(`⚽ Zapisano wynik (${this.homeGoals}:${this.awayGoals})`);
      },
    });
  }

  editMatch(match: any) {
    if (match.finished) return;
    this.editingMatch.set(match);
    this.newMatch = JSON.parse(JSON.stringify(match));
    this.searchHomeTeam.set(match.homeSide.teamName || '');
    this.searchAwayTeam.set(match.awaySide.teamName || '');
    this.activeMatchweek.set(match.matchweek);
    this.loadAttendanceForWeek(match.matchweek);
    this.matchStateTrigger.update((v) => v + 1);
    this.showMatchForm.set(true);
  }

  closeForm() {
    this.showMatchForm.set(false);
    this.resetForm();
  }

  private resetForm() {
    this.editingMatch.set(null);
    this.matchFormError.set(null);
    this.searchHomeTeam.set('');
    this.searchAwayTeam.set('');
    this.editingAliasSide.set(null);
    this.newMatch = {
      matchweek: this.activeMatchweek(),
      homeSide: { teamId: '', assetId: '', logoUrl: null, teamName: '', goals: 0, players: [] },
      awaySide: { teamId: '', assetId: '', logoUrl: null, teamName: '', goals: 0, players: [] },
      finished: false,
      comments: [],
    };
  }

  saveFullMatch() {
    if (!this.isFormValid()) return;
    this.matchFormError.set(null);
    if (this.homeAssists > this.homeOwnScoredGoals) {
      this.matchFormError.set('Gospodarze: liczba asyst nie może przekraczać goli strzelonych przez własny zespół!');
      return;
    }
    if (this.awayAssists > this.awayOwnScoredGoals) {
      this.matchFormError.set('Goście: liczba asyst nie może przekraczać goli strzelonych przez własny zespół!');
      return;
    }

    this.newMatch.homeSide.goals = this.homeGoals;
    this.newMatch.awaySide.goals = this.awayGoals;
    this.newMatch.matchweek = this.activeMatchweek();

    const payload = {
      ...this.newMatch,
      seasonId: this.seasonId(),
      comments: this.newMatch.comments || [],
    };

    const request = this.editingMatch()
      ? this.matchService.updateMatch(this.editingMatch().id, payload, true)
      : this.matchService.createMatch(payload, true);

    request.subscribe({
      next: () => {
        this.closeForm();
        this.refreshMatchesAndTableSilently(this.seasonId()!);
        this.statsRefreshTrigger.update((v) => v + 1);
        this.toast.show('✅ Zapisano mecz');
      },
      error: (err) => {
        const message = err?.error?.message || 'Nieznany błąd serwera podczas zapisu meczu.';
        this.matchFormError.set(message);
        this.toast.show(message, 'error');
      },
    });
  }

  async deleteMatch(matchId: string) {
    const ok = await this.confirmDialog.confirm({
      title: 'Usuwanie meczu',
      message: 'Czy na pewno chcesz usunąć ten mecz? Ranking ELO w lidze zostanie przeliczony automatycznie.',
      confirmText: 'Usuń mecz',
      variant: 'danger',
    });
    if (!ok) return;

    this.matchService.deleteMatch(matchId, true).subscribe({
      next: () => {
        this.refreshMatchesAndTableSilently(this.seasonId()!);
        this.matchStateTrigger.update((v) => v + 1);
        if (this.editingMatch()?.id === matchId) this.closeForm();
        this.statsRefreshTrigger.update((v) => v + 1);
        this.toast.show('Usunięto mecz');
      },
      error: (err) => this.toast.show(err?.error?.message || 'Nie udało się usunąć meczu.', 'error'),
    });
  }

  // --- OBSŁUGA KLAWIATURY DLA DRUŻYN ---
  onTeamKeyDown(event: KeyboardEvent, side: 'home' | 'away') {
    const suggestions = side === 'home' ? this.homeTeamSuggestions() : this.awayTeamSuggestions();
    const activeIndex = side === 'home' ? this.activeHomeTeamIndex : this.activeAwayTeamIndex;

    if (suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIndex.update((i) => (i < suggestions.length - 1 ? i + 1 : i));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIndex.update((i) => (i > 0 ? i - 1 : 0));
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (activeIndex() >= 0 && activeIndex() < suggestions.length) {
        event.preventDefault();
        this.selectTeam(side, suggestions[activeIndex()]);
        activeIndex.set(-1);
        if (side === 'home') this.showHomeTeamDropdown.set(false);
        if (side === 'away') this.showAwayTeamDropdown.set(false);
      }
    }
  }

  // --- OBSŁUGA KLAWIATURY DLA OBECNOŚCI ---
  onAttendanceKeyDown(event: KeyboardEvent) {
    const suggestions = this.attendanceSuggestions();
    if (suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeAttendanceIndex.update((i) => (i < suggestions.length - 1 ? i + 1 : i));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeAttendanceIndex.update((i) => (i > 0 ? i - 1 : 0));
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (this.activeAttendanceIndex() >= 0 && this.activeAttendanceIndex() < suggestions.length) {
        event.preventDefault();
        this.addPlayerToAttendanceAndSave(suggestions[this.activeAttendanceIndex()]);
        this.activeAttendanceIndex.set(-1);
        this.searchNewPlayerQuery.set('');
        this.showAttendanceDropdown.set(false);
      }
    }
  }

  // --- OBSŁUGA KLAWIATURY DLA WYBORU GRACZA ---
  onPlayerKeyDown(event: KeyboardEvent, side: 'home' | 'away') {
    const suggestions =
      side === 'home' ? this.homePlayerSuggestions() : this.awayPlayerSuggestions();
    const activeIndex = side === 'home' ? this.activeHomePlayerIndex : this.activeAwayPlayerIndex;

    if (suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIndex.update((i) => (i < suggestions.length - 1 ? i + 1 : i));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIndex.update((i) => (i > 0 ? i - 1 : 0));
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (activeIndex() >= 0 && activeIndex() < suggestions.length) {
        event.preventDefault();
        this.addPlayerToSide(side, suggestions[activeIndex()]);
        activeIndex.set(-1);
        if (side === 'home') {
          this.searchHomePlayerQuery.set('');
          this.showHomePlayerDropdown.set(false);
        } else {
          this.searchAwayPlayerQuery.set('');
          this.showAwayPlayerDropdown.set(false);
        }
      }
    }
  }

  // --- KOMENTARZE ---
  addComment(event?: Event) {
    if (event) {
      event.preventDefault(); // Blokuje przejście do nowej linii (Enter) w textarea
    }
    const text = this.newCommentText().trim();
    if (text) {
      if (!this.newMatch.comments) this.newMatch.comments = [];
      const author =
        this.permissions().commentAuthorAlias?.trim() || this.authService.userName()?.trim() || '';
      const formatted = author && !text.startsWith(`${author}: `) ? `${author}: ${text}` : text;
      this.newMatch.comments.push(formatted);
      this.newCommentText.set('');
    }
  }

  removeComment(idx: number) {
    this.newMatch.comments.splice(idx, 1);
  }

  submitModalComment() {
    const match = this.viewingMatch();
    const text = this.modalCommentText().trim();
    if (!this.canComment() || !match?.id || !text) return;

    this.matchService.addComment(match.id, text).subscribe({
      next: (updated) => {
        const comments = updated.comments || [...(match.comments || []), text];
        this.viewingMatch.set({ ...match, comments });
        this.matches.update((list) =>
          list.map((m) => (m.id === match.id ? { ...m, comments } : m)),
        );
        this.modalCommentText.set('');
      },
      error: (err) => this.toast.show(err?.error?.message || 'Nie udało się dodać komentarza.', 'error'),
    });
  }

  // --- SUGESTIE MECZÓW ---
  generateSuggestions() {
    if (!this.seasonId()) return;
    this.isSuggesting.set(true);
    this.matchmakingService
      .suggestMatches({
        seasonId: this.seasonId()!,
        matchweek: this.activeMatchweek(),
        modeOverride: this.matchmakingModeOverride(),
      })
      .subscribe({
        next: (suggestions) => {
          this.allSuggestedMatches.set(suggestions);
          this.currentSuggestionPage.set(0);
          this.isSuggesting.set(false);
        },
        error: (err) => {
          console.error('Błąd pobierania sugestii', err);
          this.toast.show('Nie udało się wygenerować propozycji.', 'error');
          this.isSuggesting.set(false);
        },
      });
  }

  nextSuggestions() {
    const maxPage = Math.floor((this.allSuggestedMatches().length - 1) / 3);
    if (this.currentSuggestionPage() < maxPage) this.currentSuggestionPage.update((p) => p + 1);
    else this.currentSuggestionPage.set(0);
  }

  applySuggestion(suggestion: any) {
    this.newMatch.homeSide.players = [];
    this.newMatch.awaySide.players = [];
    suggestion.homePlayers.forEach((p: any) =>
      this.addPlayerToSide('home', { id: p.playerId, alias: p.alias }),
    );
    suggestion.awayPlayers.forEach((p: any) =>
      this.addPlayerToSide('away', { id: p.playerId, alias: p.alias }),
    );
    this.matchStateTrigger.update((v) => v + 1);

    setTimeout(() => {
      const formElement = document.querySelector('.match-form-layout');
      if (formElement) {
        const headerOffset = 100;
        const offsetPosition =
          formElement.getBoundingClientRect().top + window.scrollY - headerOffset;
        window.scrollTo({ top: offsetPosition, behavior: 'smooth' });
      }
    }, 60);
  }

  // --- NARZĘDZIA POMOCNICZE ---
  selectContent(event: FocusEvent) {
    const input = event.target as HTMLInputElement;
    if (input) input.select();
  }

  toggleSort(key: string) {
    if (this.sortKey() === key)
      this.sortDirection.set(this.sortDirection() === 'asc' ? 'desc' : 'asc');
    else {
      this.sortKey.set(key);
      this.sortDirection.set('desc');
    }
    // Wywołanie aktualizacji wykresu po zmianie sortowania
    setTimeout(() => this.updateBumpChart(), 0);
  }

  nextPage() {
    if (this.currentPage() < this.totalPages()) this.currentPage.update((p) => p + 1);
  }
  prevPage() {
    if (this.currentPage() > 1) this.currentPage.update((p) => p - 1);
  }

  openPlayerProfile(playerId: string) {
    if (this.isReadOnly() || !playerId) return;
    this.selectedProfilePlayerId.set(playerId);
  }

  viewMatchDetails(match: any) {
    this.viewingMatch.set(match);
  }
  closeMatchDetails() {
    this.viewingMatch.set(null);
  }

  private initFilterToggle(status: string) {
    if (status === 'FINISHED') {
      this.filterByMinMatches.set(true);
      this.onFilterToggleChange(true);
      return;
    }

    const saved = localStorage.getItem('season_table_filter');
    if (saved !== null) {
      this.filterByMinMatches.set(saved === 'true');
    } else {
      // Domyślnie włączone dla zakończonych sezonów
      this.filterByMinMatches.set(status === 'FINISHED');
    }
  }

  onFilterToggleChange(val: boolean) {
    this.filterByMinMatches.set(val);
    localStorage.setItem('season_table_filter', String(val));
    // Wywołanie aktualizacji wykresu po zmianie filtra
    setTimeout(() => this.updateBumpChart(), 0);
  }

  toggleFullScreenChart() {
    this.isChartFullScreen.set(!this.isChartFullScreen());
    // Kiedy modal się otwiera, angular rysuje nowe płótno. Setter ViewChild zaktualizuje wykres automatycznie.
  }

  updateBumpChart(animate = true) {
    if (!this.tableData().length) return;
    const canvas = this.isChartFullScreen() ? this._bumpChartModalCanvas : this._bumpChartCanvas;
    if (!canvas) return;

    if (this.bumpChart) this.bumpChart.destroy();

    const players = this.tableData();
    const sortKey = this.sortKey();
    const interval = this.bumpChartInterval();

    // 1. Określamy limit kroków w zależności od wybranego trybu
    let maxStep = 0;
    if (interval === 'match') {
      const finishedMatches = this.matches().filter((m) => m.finished).length;
      maxStep = finishedMatches; // Globalny indeks max
    } else {
      maxStep = Math.max(...players.flatMap((p) => p.history?.map((h: any) => h.matchweek) || [0]));
    }

    // 2. Budujemy stany graczy (dla każdego kroku)
    const statesAtStep = Array.from({ length: maxStep + 1 }, () => [] as any[]);

    players.forEach((p) => {
      let lastSnap = { points: 0, winRatio: 0, elo: 1000 };

      for (let step = 0; step <= maxStep; step++) {
        if (step === 0) {
          statesAtStep[0].push({
            playerId: p.playerId,
            alias: p.alias,
            points: 0,
            winRatio: 0,
            elo: 1000,
          });
          continue;
        }

        // Szukamy wszystkich snapshotów aż do aktualnego kroku
        let validSnaps = [];
        if (interval === 'match') {
          validSnaps = p.history?.filter((h: any) => h.globalMatchIndex <= step) || [];
        } else {
          validSnaps = p.history?.filter((h: any) => h.matchweek <= step) || [];
        }

        if (validSnaps.length > 0) {
          // sortujemy, by mieć pewność, że nadpiszemy ostatnim chronologicznym wynikiem
          validSnaps.sort((a: any, b: any) => a.globalMatchIndex - b.globalMatchIndex);
          lastSnap = validSnaps[validSnaps.length - 1];
        }

        // Pushujemy stan: albo zaktualizowany, albo utrzymany z poprzedniego kroku (pauza)
        statesAtStep[step].push({
          playerId: p.playerId,
          alias: p.alias,
          points: lastSnap.points,
          winRatio: lastSnap.winRatio,
          elo: lastSnap.elo,
        });
      }
    });

    // 3. Nadajemy rangę per krok
    for (let step = 0; step <= maxStep; step++) {
      statesAtStep[step].sort((a, b) => {
        if (sortKey === 'points')
          return b.points - a.points || b.winRatio - a.winRatio || b.elo - a.elo;
        if (sortKey === 'winRatio')
          return b.winRatio - a.winRatio || b.points - a.points || b.elo - a.elo;
        if (sortKey === 'currentElo')
          return b.elo - a.elo || b.points - a.points || b.winRatio - a.winRatio;
        return b.points - a.points;
      });
      statesAtStep[step].forEach((state, index) => {
        state.rank = index + 1;
      });
    }

    const topPlayers = this.isChartFullScreen()
      ? this.sortedTable()
      : this.sortedTable().slice(0, 5);

    const labels = Array.from({ length: maxStep + 1 }, (_, i) => {
      if (i === 0) return 'Start';
      return interval === 'match' ? `Mecz ${i}` : `Kol. ${i}`;
    });

    const colors = [
      '#ef4444',
      '#3b82f6',
      '#10b981',
      '#f59e0b',
      '#8b5cf6',
      '#ec4899',
      '#14b8a6',
      '#f97316',
      '#6366f1',
      '#84cc16',
    ];

    const datasets = topPlayers.map((p, idx) => {
      const color = colors[idx % colors.length];
      const dataPoints = [];
      for (let step = 0; step <= maxStep; step++) {
        const state = statesAtStep[step].find((s) => s.playerId === p.playerId);
        dataPoints.push(state ? state.rank : null);
      }
      return {
        label: p.alias,
        data: dataPoints,
        borderColor: color,
        backgroundColor: color,
        borderWidth: 3,
        tension: 0.3,
        pointRadius: 4,
        pointHoverRadius: 7,
      };
    });

    const config: ChartConfiguration = {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: animate ? undefined : false,
        layout: { padding: { top: 16, bottom: 10, right: 12, left: 4 } },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { font: { weight: 'bold' } } },
          tooltip: {
            callbacks: {
              label: function (context) {
                const rank = context.raw;
                const step = context.dataIndex;
                const playerId = topPlayers[context.datasetIndex].playerId;
                const state = statesAtStep[step].find((s) => s.playerId === playerId);
                let valStr = '';
                if (state) {
                  if (sortKey === 'points') valStr = `${state.points} pkt`;
                  if (sortKey === 'winRatio') valStr = `${state.winRatio} WSP`;
                  if (sortKey === 'currentElo') valStr = `${state.elo.toFixed(0)} ELO`;
                }
                return `${context.dataset.label}: ${rank} m-ce (${valStr})`;
              },
            },
          },
        },
        scales: {
          y: {
            reverse: true,
            min: 0.3,
            max: statesAtStep[0].length + 0.6,
            afterBuildTicks: (axis) => {
              axis.ticks = Array.from({ length: statesAtStep[0].length }, (_, i) => ({
                value: i + 1,
              }));
            },
            ticks: { stepSize: 1, font: { weight: 'bold' } },
            title: { display: true, text: 'Pozycja', font: { weight: 'bold' } },
          },
          x: { grid: { display: false } },
        },
      },
    };

    const ctx = canvas.nativeElement.getContext('2d');
    if (ctx) this.bumpChart = new Chart(ctx, config);
  }
}
