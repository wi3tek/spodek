import {
  Component,
  HostListener,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { MatchService } from '../../../core/services/match.service';
import { AdminService } from '../../../core/services/admin.service';
import { MatchweekService } from '../../../core/services/matchweek.service';
import { MatchmakingService } from '../../../core/services/matchmaking.service';
import { LeagueService } from '../../../core/services/league.service';
import { CommonService } from '../../../core/services/common.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { I18nService } from '../../../core/services/i18n.service';
import { SeasonPermissions } from '../../../core/services/season.service';
import { MilestoneEvent } from '../../../core/services/stats.service';
import { League, LeagueCandidateUser, LeagueMatchFormat, LeaguePlayerEntry } from '../../../core/models/league.model';
import { Player } from '../../../core/models/player.model';
import {
  CupBracketSlot,
  CupMatchLaunchContext,
  formatCupStageLabel,
  isCupKnockoutStage,
} from '../../../core/models/season.model';
import { SpodaLoaderComponent } from '../../../shared/components/spoda-loader/spoda-loader.component';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { PlayerModalComponent } from '../../admin/player-modal/player-modal.component';
import { QuickTeamModalComponent } from '../../../shared/components/quick-team-modal/quick-team-modal.component';
import { SpodaIconComponent, SpodaIconName } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';
import { PlayerPickerPanelComponent } from '../../../shared/components/player-picker-panel/player-picker-panel.component';
import { extractTeamShield } from '../../../shared/components/team-shield/team-shield-svg.util';

@Component({
  selector: 'app-season-match-form-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    SpodaLoaderComponent,
    PlayerAvatarComponent,
    PlayerModalComponent,
    QuickTeamModalComponent,
    SpodaIconComponent,
    TeamCrestComponent,
    PlayerPickerPanelComponent,
  ],
  templateUrl: './season-match-form-modal.component.html',
  styleUrls: ['./season-match-form-modal.component.scss'],
})
export class SeasonMatchFormModalComponent implements OnInit {
  private readonly matchService = inject(MatchService);
  private readonly adminService = inject(AdminService);
  private readonly matchweekService = inject(MatchweekService);
  private readonly matchmakingService = inject(MatchmakingService);
  private readonly leagueService = inject(LeagueService);
  public readonly commonService = inject(CommonService);
  public readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  public readonly i18n = inject(I18nService);

  season = input<any | null>(null);
  league = input<League | null>(null);
  seasonId = input.required<string>();
  matches = input<any[]>([]);
  allPlayers = input<any[]>([]);
  allTeams = input<any[]>([]);
  leagueTeamAliases = input<Record<string, string>>({});
  permissions = input<SeasonPermissions>({
    canManageLeague: false,
    canEditMatches: false,
    canComment: false,
  });
  canComment = input<boolean>(false);
  isSeasonFinished = input<boolean>(false);
  initialMatchweek = input<number>(1);
  editingMatch = input<any | null>(null);
  cupMatchContext = input<CupMatchLaunchContext | null>(null);

  closeOut = output<void>();
  matchweekChangeOut = output<number>();
  savedOut = output<string | undefined>();
  milestonesOut = output<MilestoneEvent[]>();
  autoSavedOut = output<{ matchId: string; homeGoals: number; awayGoals: number }>();
  playersUpdatedOut = output<any[]>();
  teamsUpdatedOut = output<any[]>();
  aliasesUpdatedOut = output<Record<string, string>>();

  protected readonly Math = Math;
  today = new Date();

  private matchweekSubject = new Subject<number>();

  activeMatchweek = signal<number>(1);
  presentPlayerIds = signal<string[]>([]);
  visibleInModalIds = signal<string[]>([]);
  isLoadingAttendance = signal(false);

  allSuggestedMatches = signal<any[]>([]);
  currentSuggestionPage = signal(0);
  isSuggesting = signal(false);

  readonly matchmakingModes: Array<{ value: string; iconName: SpodaIconName; pl: string; en: string }> = [
    { value: 'FAIR_MIX', iconName: 'sliders', pl: 'Sprawiedliwe mieszanie', en: 'Fair mix' },
    { value: 'SEASON_RESET', iconName: 'calendar', pl: 'Nowy start (sezonowe ELO)', en: 'Fresh start (season ELO)' },
    { value: 'ROTATION_ONLY', iconName: 'refresh', pl: 'Tylko mieszanie (bez ELO)', en: 'Rotation only (no ELO)' },
    { value: 'BALANCED_ELO', iconName: 'shield', pl: 'Równe siły (ELO)', en: 'Balanced (ELO)' },
  ];
  showModeDropdown = signal(false);

  matchmakingModeOverride = signal<string | null>(
    typeof localStorage !== 'undefined' ? localStorage.getItem('spoda_matchmaking_mode') : null,
  );

  teamBrowserSide = signal<'home' | 'away' | null>(null);
  teamBrowserQuery = signal<string>('');

  quickTeamTargetSide = signal<'home' | 'away' | null>(null);
  quickTeamInitialName = signal<string>('');
  showQuickPlayerModal = signal(false);
  pickerRefreshTrigger = signal(0);
  showRosterUserModal = signal(false);
  rosterTargetSide = signal<'home' | 'away' | null>(null);
  rosterSearchQuery = signal('');
  rosterCandidates = signal<LeagueCandidateUser[]>([]);
  isLoadingRosterCandidates = signal(false);
  addingRosterUserId = signal<string | null>(null);
  resolvedLeague = signal<League | null>(null);
  showMatchmakingHelpModal = signal(false);
  activeMobileTab = signal<'squad' | 'home' | 'away' | 'comments'>('squad');

  editingAliasSide = signal<'home' | 'away' | null>(null);
  editingAliasValue = signal<string>('');

  searchHomeTeam = signal('');
  searchAwayTeam = signal('');
  searchHomePlayerQuery = signal('');
  searchAwayPlayerQuery = signal('');
  searchNewPlayerQuery = signal('');
  newCommentText = signal('');
  matchFormError = signal<string | null>(null);
  matchStateTrigger = signal(0);
  isSaving = signal(false);
  swappingTarget = signal<{ side: 'home' | 'away'; playerId: string } | null>(null);
  swapPlayerQuery = signal('');
  private initialSnapshot = '';

  showHomeTeamDropdown = signal(false);
  showAwayTeamDropdown = signal(false);
  showHomePlayerDropdown = signal(false);
  showAwayPlayerDropdown = signal(false);
  showAttendanceDropdown = signal(false);

  activeHomeTeamIndex = signal(-1);
  activeAwayTeamIndex = signal(-1);
  activeAttendanceIndex = signal(-1);
  activeHomePlayerIndex = signal(-1);
  activeAwayPlayerIndex = signal(-1);

  newMatch: any = {
    matchweek: 1,
    homeSide: { teamId: '', assetId: '', logoUrl: null, shield: null, teamName: '', goals: 0, players: [] },
    awaySide: { teamId: '', assetId: '', logoUrl: null, shield: null, teamName: '', goals: 0, players: [] },
    finished: false,
    comments: [],
    cupStage: null,
    cupGroupId: null,
    cupTieId: null,
    legNumber: null,
    penaltyHomeGoals: null,
    penaltyAwayGoals: null,
    penaltyWinnerSide: null,
  };

  constructor() {
    this.matchweekSubject.pipe(debounceTime(400), distinctUntilChanged()).subscribe((newWeek) => {
      this.loadAttendanceForWeek(newWeek);
    });
  }

  ngOnInit() {
    if (!this.league() && this.season()?.leagueId) {
      this.leagueService.getLeagueById(this.season().leagueId).subscribe((l) => this.resolvedLeague.set(l));
    }
    const editing = this.editingMatch();
    if (editing) {
      this.newMatch = JSON.parse(JSON.stringify(editing));
      this.searchHomeTeam.set(editing.homeSide?.teamName || '');
      this.searchAwayTeam.set(editing.awaySide?.teamName || '');
      this.activeMatchweek.set(editing.matchweek);
      this.activeMobileTab.set('home');
      this.loadAttendanceForWeek(editing.matchweek);
      this.matchStateTrigger.update((v) => v + 1);
    } else {
      this.activeMatchweek.set(this.initialMatchweek());
      this.newMatch.matchweek = this.initialMatchweek();
      const ctx = this.cupMatchContext();
      if (ctx) {
        this.applyCupLaunchContext(ctx);
      } else {
        this.initDefaultCupStage();
        this.activeMobileTab.set('squad');
      }
      this.loadAttendanceForWeek(this.activeMatchweek());
    }
    this.initialSnapshot = this.buildMatchSnapshot();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (this.showModeDropdown() && !(event.target as HTMLElement)?.closest('.mode-dropdown')) {
      this.showModeDropdown.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.confirmDialog.current()) {
      return;
    }
    if (this.showModeDropdown()) {
      this.showModeDropdown.set(false);
    } else if (this.showMatchmakingHelpModal()) {
      this.showMatchmakingHelpModal.set(false);
    } else if (this.teamBrowserSide()) {
      this.teamBrowserSide.set(null);
    } else if (this.quickTeamTargetSide()) {
      this.quickTeamTargetSide.set(null);
    } else if (this.showRosterUserModal()) {
      this.showRosterUserModal.set(false);
    } else if (this.showQuickPlayerModal()) {
      this.showQuickPlayerModal.set(false);
    } else if (this.swappingTarget()) {
      this.cancelSwapPlayer();
    } else {
      void this.requestClose();
    }
  }

  effectiveLeague = computed(() => this.league() ?? this.resolvedLeague());

  isCup = computed(
    () => this.season()?.competitionType === 'CUP' && Boolean(this.season()?.cupConfig),
  );

  cupConfig = computed(() => this.season()?.cupConfig ?? null);

  isParticipantsCup = computed(
    () =>
      this.isCup() &&
      (this.cupConfig()?.bracketMode === 'PARTICIPANTS' ||
        this.cupConfig()?.playerFormat === 'PARTICIPANTS'),
  );

  matchFormat = computed<LeagueMatchFormat>(() => {
    const cupFmt = this.cupConfig()?.playerFormat;
    if (this.isCup() && (cupFmt === 'ONE_VS_ONE' || cupFmt === 'TWO_VS_TWO' || cupFmt === 'MIXED')) {
      return cupFmt;
    }
    return this.effectiveLeague()?.matchFormat ?? 'TWO_VS_TWO';
  });

  sportMaxPlayersPerSide = computed(
    () => this.effectiveLeague()?.maxPlayersPerSide ?? 4,
  );

  minPlayersPerSide = computed(() => {
    if (this.isParticipantsCup()) return 1;
    const format = this.matchFormat();
    if (format === 'ONE_VS_ONE') return 1;
    if (format === 'TWO_VS_TWO') return Math.min(2, this.sportMaxPlayersPerSide());
    return 1;
  });

  maxPlayersPerSide = computed(() => {
    const sportMax = this.sportMaxPlayersPerSide();
    if (this.isParticipantsCup()) return Math.max(sportMax, 11);
    const format = this.matchFormat();
    if (format === 'ONE_VS_ONE') return 1;
    if (format === 'TWO_VS_TWO') return Math.min(2, sportMax);
    return sportMax;
  });

  sidePlayerCountHint(side: 'home' | 'away'): string | null {
    const count = (side === 'home' ? this.newMatch.homeSide?.players?.length : this.newMatch.awaySide?.players?.length) ?? 0;
    const min = this.minPlayersPerSide();
    const max = this.maxPlayersPerSide();
    if (count >= min && count <= max) return null;
    if (this.matchFormat() === 'ONE_VS_ONE') {
      return this.i18n.pick('Wymagany 1 gracz (format 1v1)', '1 player required (1v1 format)');
    }
    if (this.matchFormat() === 'TWO_VS_TWO') {
      return this.i18n.pick('Wymaganych 2 graczy w drużynie (format 2v2)', '2 players required per side (2v2 format)');
    }
    return this.i18n.pick(`Wymagane od ${min} do ${max} graczy`, `Requires ${min} to ${max} players`);
  }

  currentMatchmakingMode = computed(
    () => this.matchmakingModeOverride() ?? (this.season()?.matchmakingMode || 'FAIR_MIX'),
  );

  currentMatchmakingModeOption = computed(
    () => this.matchmakingModes.find((m) => m.value === this.currentMatchmakingMode()) ?? this.matchmakingModes[0],
  );

  setMatchmakingModeOverride(mode: string) {
    this.matchmakingModeOverride.set(mode);
    this.showModeDropdown.set(false);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('spoda_matchmaking_mode', mode);
    }
  }

  suggestedMatches = computed(() => {
    const start = this.currentSuggestionPage() * 3;
    return this.allSuggestedMatches().slice(start, start + 3);
  });

  playersWithMatchesInWeek = computed(() => {
    const week = this.activeMatchweek();
    const lockedIds = new Set<string>();
    for (const match of this.matches().filter((m) => m.matchweek === week)) {
      match.homeSide?.players?.forEach((p: any) => lockedIds.add(p.playerId));
      match.awaySide?.players?.forEach((p: any) => lockedIds.add(p.playerId));
    }
    return Array.from(lockedIds);
  });

  modalDisplayPlayers = computed(() => {
    const visibleIds = this.visibleInModalIds();
    const presentIds = this.presentPlayerIds();
    const lockedIds = this.playersWithMatchesInWeek();
    return this.allPlayers()
      .filter((p) => visibleIds.includes(p.id))
      .sort((a, b) => {
        const isALocked = lockedIds.includes(a.id);
        const isBLocked = lockedIds.includes(b.id);
        const isAPresent = presentIds.includes(a.id);
        const isBPresent = presentIds.includes(b.id);
        if (isALocked !== isBLocked) return isALocked ? -1 : 1;
        if (isAPresent !== isBPresent) return isAPresent ? -1 : 1;
        return a.alias.localeCompare(b.alias);
      });
  });

  attendanceSuggestions = computed(() => {
    const query = this.searchNewPlayerQuery().toLowerCase();
    if (query.length < 2) return [];
    const visibleIds = this.visibleInModalIds();
    return this.allPlayers()
      .filter(
        (p) =>
          !visibleIds.includes(p.id) &&
          p.alias.toLowerCase().includes(query),
      )
      .slice(0, 5);
  });

  homePlayerSuggestions = computed(() => this.filterPlayersForSide(this.searchHomePlayerQuery()));
  awayPlayerSuggestions = computed(() => this.filterPlayersForSide(this.searchAwayPlayerQuery()));

  swapPlayerCandidates = computed(() => {
    this.matchStateTrigger();
    const query = this.swapPlayerQuery().trim().toLowerCase();
    const selectedIds = this.getSelectedPlayerIds();
    const presentIds = this.presentPlayerIds();
    return this.allPlayers()
      .filter((p) => !selectedIds.includes(p.id) && (!query || p.alias.toLowerCase().includes(query)))
      .sort((a, b) => {
        const aPresent = presentIds.includes(a.id);
        const bPresent = presentIds.includes(b.id);
        if (aPresent !== bPresent) return aPresent ? -1 : 1;
        return a.alias.localeCompare(b.alias);
      });
  });

  private filterPlayersForSide(rawQuery: string) {
    const query = rawQuery.toLowerCase();
    this.matchStateTrigger();
    const selectedIds = this.getSelectedPlayerIds();
    return this.allPlayers()
      .filter(
        (p) =>
          !selectedIds.includes(p.id) &&
          p.alias.toLowerCase().includes(query),
      )
      .sort((a, b) => a.alias.localeCompare(b.alias))
      .slice(0, 10);
  }

  homeTeamSuggestions = computed(() => {
    const query = this.searchHomeTeam().trim().toLowerCase();
    this.matchStateTrigger();
    if (query.length < 2) return [];
    return this.filterTeamsForPicker(query, this.newMatch.awaySide.teamId, this.getUsedTeamIdsInMatchweek());
  });

  awayTeamSuggestions = computed(() => {
    const query = this.searchAwayTeam().trim().toLowerCase();
    this.matchStateTrigger();
    if (query.length < 2) return [];
    return this.filterTeamsForPicker(query, this.newMatch.homeSide.teamId, this.getUsedTeamIdsInMatchweek());
  });

  browsableTeams = computed(() => {
    const side = this.teamBrowserSide();
    if (!side) return [];
    const query = this.teamBrowserQuery().trim().toLowerCase();
    const excludedTeamId = side === 'home' ? this.newMatch.awaySide.teamId : this.newMatch.homeSide.teamId;
    return this.filterTeamsForPicker(query, excludedTeamId, this.getUsedTeamIdsInMatchweek()).sort((a, b) =>
      this.getTeamDisplayName(a).localeCompare(this.getTeamDisplayName(b), 'pl'),
    );
  });

  minAllowedMatchweek = computed(() => {
    const m = this.matches();
    return m.length === 0 ? 1 : Math.max(...m.map((match) => match.matchweek));
  });

  maxAllowedMatchweek = computed(() => {
    const m = this.matches();
    return m.length === 0 ? 1 : Math.max(...m.map((match) => match.matchweek)) + 1;
  });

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
    return this.newMatch.homeSide.players.reduce((sum: number, p: any) => sum + (p.assists || 0), 0);
  }
  get awayAssists(): number {
    return this.newMatch.awaySide.players.reduce((sum: number, p: any) => sum + (p.assists || 0), 0);
  }

  openTeamBrowser(side: 'home' | 'away') {
    this.teamBrowserQuery.set('');
    this.teamBrowserSide.set(side);
  }

  pickTeamFromBrowser(team: any) {
    const side = this.teamBrowserSide();
    if (!side) return;
    this.selectTeam(side, team);
    this.teamBrowserSide.set(null);
  }

  private filterTeamsForPicker(query: string, excludedTeamId: string, usedInWeek: string[]) {
    const aliases = this.leagueTeamAliases();
    return this.allTeams().filter((t) => {
      if (t.id === excludedTeamId || usedInWeek.includes(t.id)) return false;
      if (!query) return true;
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
    return this.i18n.resolveTeamName(team, this.leagueTeamAliases()[team.id]);
  }

  hideDropdown(type: 'homeTeam' | 'awayTeam' | 'homePlayer' | 'awayPlayer' | 'attendance') {
    setTimeout(() => {
      if (type === 'homeTeam') this.showHomeTeamDropdown.set(false);
      else if (type === 'awayTeam') this.showAwayTeamDropdown.set(false);
      else if (type === 'homePlayer') this.showHomePlayerDropdown.set(false);
      else if (type === 'awayPlayer') this.showAwayPlayerDropdown.set(false);
      else if (type === 'attendance') this.showAttendanceDropdown.set(false);
    }, 200);
  }

  onWeekChange(newWeek: number) {
    const max = this.maxAllowedMatchweek();
    const min = this.minAllowedMatchweek();
    let validWeek = newWeek;

    if (newWeek > max) {
      this.toast.show(
        this.i18n.pick(
          `Nie możesz przeskoczyć do kolejki ${newWeek}. Najpierw rozegraj kolejkę ${max - 1}.`,
          `Cannot jump to matchweek ${newWeek}. Finish matchweek ${max - 1} first.`,
        ),
        'error',
      );
      validWeek = max;
    } else if (newWeek < min) {
      this.toast.show(
        this.i18n.pick(
          `Kolejka ${newWeek} jest już zamknięta. Zarządzaj obecnością w kolejce ${min} lub ${max}.`,
          `Matchweek ${newWeek} is already locked. Manage attendance in matchweek ${min} or ${max}.`,
        ),
        'error',
      );
      validWeek = min;
    } else if (!newWeek) {
      validWeek = min;
    }

    this.activeMatchweek.set(validWeek);
    this.matchweekChangeOut.emit(validWeek);
    this.isLoadingAttendance.set(true);
    this.matchweekSubject.next(validWeek);
  }

  loadAttendanceForWeek(week: number) {
    this.isLoadingAttendance.set(true);
    this.matchweekService.getMatchweek(this.seasonId(), week).subscribe({
      next: (res) => {
        const backendPresent = res.presentPlayerIds || [];
        this.presentPlayerIds.set(backendPresent);
        const matchesInWeek = this.matches().filter((m) => m.matchweek === week);
        const playedIds = new Set<string>();
        matchesInWeek.forEach((m) => {
          m.homeSide?.players?.forEach((p: any) => playedIds.add(p.playerId));
          m.awaySide?.players?.forEach((p: any) => playedIds.add(p.playerId));
        });
        this.visibleInModalIds.set(Array.from(new Set([...backendPresent, ...Array.from(playedIds)])));
        this.isLoadingAttendance.set(false);
      },
      error: () => this.isLoadingAttendance.set(false),
    });
  }

  togglePlayerPresenceAndSave(playerId: string) {
    const current = this.presentPlayerIds();
    this.presentPlayerIds.set(
      current.includes(playerId) ? current.filter((id) => id !== playerId) : [...current, playerId],
    );
    this.saveAttendanceHidden();
  }

  addPlayerToAttendanceAndSave(player: any) {
    if (!this.visibleInModalIds().includes(player.id)) {
      this.visibleInModalIds.update((v) => [...v, player.id]);
    }
    if (!this.presentPlayerIds().includes(player.id)) {
      this.presentPlayerIds.update((v) => [...v, player.id]);
    }
    this.searchNewPlayerQuery.set('');
    this.saveAttendanceHidden();
  }

  private saveAttendanceHidden() {
    this.matchweekService
      .updateAttendance(this.seasonId(), this.activeMatchweek(), this.presentPlayerIds())
      .subscribe({
        next: () => {
          if (this.presentPlayerIds().length >= 4) this.generateSuggestions();
          else this.allSuggestedMatches.set([]);
        },
      });
  }

  addPlayerToSide(side: 'home' | 'away', player: any) {
    const target = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    if (target.players.some((p: any) => p.playerId === player.id) || target.players.length >= this.maxPlayersPerSide()) return;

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

  homePlayerIds(): string[] {
    this.matchStateTrigger();
    return (this.newMatch?.homeSide?.players ?? []).map((p: any) => p.playerId).filter(Boolean);
  }

  awayPlayerIds(): string[] {
    this.matchStateTrigger();
    return (this.newMatch?.awaySide?.players ?? []).map((p: any) => p.playerId).filter(Boolean);
  }

  onSidePickerToggle(side: 'home' | 'away', event: { player: LeaguePlayerEntry; selected: boolean }) {
    if (event.selected) {
      this.addPlayerToSide(side, event.player);
    } else {
      this.removePlayer(side, event.player.id);
    }
  }

  onPickerPlayerAddedToLeague(_player: Player) {
    const leagueId = this.season()?.leagueId || this.league()?.id;
    this.pickerRefreshTrigger.update((v) => v + 1);
    if (!leagueId) return;
    this.adminService.getPlayers(leagueId).subscribe((players) => {
      this.playersUpdatedOut.emit(players);
    });
  }

  getPlayerById(playerId: string) {
    return this.allPlayers().find((p) => p.id === playerId) ?? null;
  }

  getPlayerKindLabel(player: any): string {
    if (!player) return '';
    if (player.verifiedAccount) {
      return this.i18n.pick('✓ Konto', '✓ Account');
    }
    if (player.managedByAlias) {
      return this.i18n.pick(`Gość • opiekun: ${player.managedByAlias}`, `Guest • manager: ${player.managedByAlias}`);
    }
    return this.i18n.pick('Gość • bez opiekuna', 'Guest • no manager');
  }

  getPlayerShortKindLabel(player: any): string {
    if (!player) return '';
    if (player.verifiedAccount) {
      return this.i18n.pick('✓ Konto', '✓ Account');
    }
    if (player.managedByAlias) {
      return this.i18n.pick(`Gość (${player.managedByAlias})`, `Guest (${player.managedByAlias})`);
    }
    return this.i18n.pick('Gość', 'Guest');
  }

  openRosterUserModal(targetSide: 'home' | 'away' | null = null) {
    this.rosterTargetSide.set(targetSide);
    this.rosterSearchQuery.set('');
    this.showRosterUserModal.set(true);
    this.searchRosterCandidates();
  }

  closeRosterUserModal() {
    this.showRosterUserModal.set(false);
    this.rosterTargetSide.set(null);
  }

  searchRosterCandidates() {
    const leagueId = this.season()?.leagueId;
    if (!leagueId) return;
    this.isLoadingRosterCandidates.set(true);
    this.leagueService.getCandidateUsers(leagueId, this.rosterSearchQuery()).subscribe({
      next: (list) => {
        this.rosterCandidates.set(list);
        this.isLoadingRosterCandidates.set(false);
      },
      error: (err) => {
        this.isLoadingRosterCandidates.set(false);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się pobrać listy użytkowników.', 'Failed to load users.'),
          'error',
        );
      },
    });
  }

  addCandidateToLeague(candidate: LeagueCandidateUser) {
    const leagueId = this.season()?.leagueId;
    if (!leagueId || candidate.alreadyInLeague || this.addingRosterUserId()) return;
    this.addingRosterUserId.set(candidate.userId);
    this.leagueService.addUserToRoster(leagueId, candidate.userId).subscribe({
      next: (added) => {
        this.addingRosterUserId.set(null);
        this.rosterCandidates.update((list) =>
          list.map((item) =>
            item.userId === candidate.userId
              ? { ...item, hasPlayer: true, playerId: added.id ?? item.playerId, playerAlias: added.alias, alreadyInLeague: true }
              : item,
          ),
        );
        this.adminService.getPlayers(leagueId).subscribe((players) => {
          this.playersUpdatedOut.emit(players);
          const resolved = players.find((p) => p.id === added.id) ?? added;
          const side = this.rosterTargetSide();
          if (side) {
            this.addPlayerToSide(side, resolved);
            this.closeRosterUserModal();
          } else if (!this.editingMatch()) {
            this.addPlayerToAttendanceAndSave(resolved);
          }
          this.toast.show(`${this.i18n.pick('Dodano do ligi:', 'Added to league:')} ${resolved.alias}`);
        });
      },
      error: (err) => {
        this.addingRosterUserId.set(null);
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się dodać użytkownika do ligi.', 'Failed to add user to league.'),
          'error',
        );
      },
    });
  }

  isSwappingPlayer(side: 'home' | 'away', playerId: string): boolean {
    const active = this.swappingTarget();
    return active?.side === side && active?.playerId === playerId;
  }

  toggleSwapPlayer(side: 'home' | 'away', playerId: string) {
    if (this.isSwappingPlayer(side, playerId)) {
      this.cancelSwapPlayer();
      return;
    }
    this.swapPlayerQuery.set('');
    this.swappingTarget.set({ side, playerId });
  }

  cancelSwapPlayer() {
    this.swappingTarget.set(null);
    this.swapPlayerQuery.set('');
  }

  confirmSwapPlayer(side: 'home' | 'away', oldPlayerId: string, replacement: any) {
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    const idx = targetSide.players.findIndex((item: any) => item.playerId === oldPlayerId);
    if (idx === -1 || !replacement?.id) return;

    const existing = targetSide.players[idx];
    targetSide.players[idx] = {
      ...existing,
      playerId: replacement.id,
      alias: replacement.alias,
      imageUrl: replacement.imageUrl ?? null,
      goals: existing.goals ?? 0,
      assists: existing.assists ?? 0,
      ownGoals: existing.ownGoals ?? 0,
      yellowCards: existing.yellowCards ?? 0,
      redCards: existing.redCards ?? 0,
      liveRating: undefined,
      liveRatingDifference: undefined,
    };
    this.cancelSwapPlayer();
    this.matchFormError.set(null);
    this.matchStateTrigger.update((v) => v + 1);
  }

  private formatPlayerStatsSummary(player: any): string {
    const parts: string[] = [];
    if ((player.goals || 0) > 0) parts.push(`⚽ ${player.goals}`);
    if ((player.assists || 0) > 0) parts.push(`👟 ${player.assists}`);
    if ((player.ownGoals || 0) > 0) parts.push(`${this.i18n.pick('Samobój', 'OG')} ${player.ownGoals}`);
    if ((player.yellowCards || 0) > 0) parts.push(`🟨 ${player.yellowCards}`);
    if ((player.redCards || 0) > 0) parts.push(`🟥 ${player.redCards}`);
    return parts.join(', ');
  }

  async removePlayer(side: 'home' | 'away', playerId: string) {
    const target = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    const player = target?.players?.find((p: any) => p.playerId === playerId);
    if (!player) return;

    const hasStats =
      (player.goals || 0) > 0 ||
      (player.assists || 0) > 0 ||
      (player.ownGoals || 0) > 0 ||
      (player.yellowCards || 0) > 0 ||
      (player.redCards || 0) > 0;

    if (hasStats) {
      const summary = this.formatPlayerStatsSummary(player);
      const confirmed = await this.confirmDialog.confirm({
        title: this.i18n.pick('Usunąć gracza ze statystykami?', 'Remove player with stats?'),
        message: this.i18n.pick(
          `Gracz ${player.alias} ma zapisane statystyki (${summary}). Usunięcie usunie je z tego meczu. Jeśli chcesz przekazać te statystyki innemu zawodnikowi, anuluj i użyj przycisku „Zamień gracza” (⇄).`,
          `Player ${player.alias} has recorded stats (${summary}). Removing them drops those stats from this match. To transfer stats to another player, cancel and use "Swap player" (⇄).`,
        ),
        confirmText: this.i18n.pick('Usuń mimo to', 'Remove anyway'),
        cancelText: this.i18n.t('common.cancel'),
        variant: 'danger',
      });
      if (!confirmed) return;
    }

    if (this.isSwappingPlayer(side, playerId)) {
      this.cancelSwapPlayer();
    }
    target.players = target.players.filter((p: any) => p.playerId !== playerId);
    this.matchStateTrigger.update((v) => v + 1);
  }

  selectTeam(side: 'home' | 'away', team: any) {
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    targetSide.teamId = team.id;
    targetSide.assetId = team.assetId ?? 0;
    targetSide.logoUrl = team.logoUrl || null;
    targetSide.shield = extractTeamShield(team);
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
    targetSide.shield = null;
    targetSide.teamName = '';
    if (this.editingAliasSide() === side) this.editingAliasSide.set(null);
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
    const nextTeams = [created, ...this.allTeams()];
    this.teamsUpdatedOut.emit(nextTeams);
    const leagueId = this.season()?.leagueId;
    if (leagueId) {
      this.leagueService.getLeagueTeamAliases(leagueId).subscribe((map) => {
        this.aliasesUpdatedOut.emit(map || {});
        if (side) this.selectTeam(side, created);
      });
    } else if (side) {
      this.selectTeam(side, created);
    }
  }

  onQuickPlayerSaved() {
    this.showQuickPlayerModal.set(false);
    const leagueId = this.season()?.leagueId;
    if (leagueId) {
      this.adminService.getPlayers(leagueId).subscribe((p) => {
        this.playersUpdatedOut.emit(p);
        this.toast.show(this.i18n.pick('Dodano gracza do ligi', 'Added player to league'));
      });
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
        this.aliasesUpdatedOut.emit(updatedMap || {});
        const team = this.allTeams().find((t) => t.id === targetSide.teamId);
        if (team) targetSide.teamName = this.i18n.resolveTeamName(team, (updatedMap || {})[team.id]);
        this.editingAliasSide.set(null);
        this.toast.show(
          cleanAlias
            ? `${this.i18n.pick('Zapisano alias ligowy:', 'Saved league alias:')} ${cleanAlias}`
            : this.i18n.pick('Przywrócono domyślną nazwę drużyny', 'Restored default team name'),
        );
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się zapisać aliasu.', 'Failed to save alias.'), 'error'),
    });
  }

  getSelectedPlayerIds(): string[] {
    return [
      ...this.newMatch.homeSide.players.map((p: any) => p.playerId),
      ...this.newMatch.awaySide.players.map((p: any) => p.playerId),
    ];
  }

  getUsedTeamIdsInMatchweek(): string[] {
    if (!this.season()?.uniqueTeams) return [];
    return this.matches()
      .filter((m) => m.matchweek === this.newMatch.matchweek && m.id !== this.editingMatch()?.id)
      .flatMap((m) => [m.homeSide.teamId || m.homeSide.assetId, m.awaySide.teamId || m.awaySide.assetId]);
  }

  isFormValid(): boolean {
    const m = this.newMatch;
    const min = this.minPlayersPerSide();
    const max = this.maxPlayersPerSide();
    const homeCount = m.homeSide?.players?.length ?? 0;
    const awayCount = m.awaySide?.players?.length ?? 0;
    const teamsOk = this.isParticipantsCup()
      ? true
      : Boolean(m.homeSide?.teamId && m.awaySide?.teamId);
    return !!(
      teamsOk &&
      homeCount >= min &&
      homeCount <= max &&
      awayCount >= min &&
      awayCount <= max
    );
  }

  private clampStatValue(current: number, delta: number | null, directValue: number | undefined, max: number): number {
    const raw = delta !== null ? (current || 0) + delta : Number(directValue ?? 0);
    return Math.min(max, Math.max(0, Number.isNaN(raw) ? 0 : raw));
  }

  changePlayerGoals(player: any, delta: number | null, directValue?: number) {
    player.goals = this.clampStatValue(player.goals, delta, directValue, 99);
  }

  changePlayerAssists(player: any, delta: number | null, directValue?: number) {
    player.assists = this.clampStatValue(player.assists, delta, directValue, 99);
  }

  changePlayerOwnGoals(player: any, delta: number | null, directValue?: number) {
    player.ownGoals = this.clampStatValue(player.ownGoals, delta, directValue, 20);
  }

  changePlayerYellowCards(player: any, delta: number | null, directValue?: number) {
    player.yellowCards = this.clampStatValue(player.yellowCards, delta, directValue, 20);
  }

  changePlayerRedCards(player: any, delta: number | null, directValue?: number) {
    player.redCards = this.clampStatValue(player.redCards, delta, directValue, 20);
  }

  private buildMatchSnapshot(): string {
    const mapSide = (side: any) => ({
      teamId: side?.teamId || '',
      players: (side?.players || []).map((p: any) => ({
        playerId: p.playerId || '',
        goals: Number(p.goals || 0),
        assists: Number(p.assists || 0),
        ownGoals: Number(p.ownGoals || 0),
        yellowCards: Number(p.yellowCards || 0),
        redCards: Number(p.redCards || 0),
      })),
    });

    return JSON.stringify({
      matchweek: Number(this.activeMatchweek()),
      finished: Boolean(this.newMatch?.finished),
      homeSide: mapSide(this.newMatch?.homeSide),
      awaySide: mapSide(this.newMatch?.awaySide),
      comments: (this.newMatch?.comments || []).map((c: any) => String(c)),
      cupStage: this.newMatch?.cupStage || null,
      cupGroupId: this.newMatch?.cupGroupId || null,
      cupTieId: this.newMatch?.cupTieId || null,
      legNumber: this.newMatch?.legNumber ?? null,
      penaltyHomeGoals: this.newMatch?.penaltyHomeGoals ?? null,
      penaltyAwayGoals: this.newMatch?.penaltyAwayGoals ?? null,
      penaltyWinnerSide: this.newMatch?.penaltyWinnerSide || null,
    });
  }

  hasUnsavedChanges(): boolean {
    return this.buildMatchSnapshot() !== this.initialSnapshot || this.newCommentText().trim().length > 0;
  }

  async requestClose() {
    if (this.isSaving()) return;
    if (!this.hasUnsavedChanges()) {
      this.closeOut.emit();
      return;
    }

    const confirmed = await this.confirmDialog.confirm({
      title: this.i18n.pick('Niezapisane zmiany', 'Unsaved changes'),
      message: this.i18n.pick(
        'Masz niezapisane zmiany w formularzu meczu. Czy na pewno chcesz zamknąć okno bez zapisywania?',
        'You have unsaved changes in the match form. Are you sure you want to close without saving?',
      ),
      confirmText: this.i18n.pick('Wyjdź bez zapisu', 'Discard & close'),
      cancelText: this.i18n.pick('Wróć do edycji', 'Keep editing'),
      variant: 'danger',
    });
    if (confirmed) {
      this.closeOut.emit();
    }
  }

  private buildValidatedMatchPayload(): any | null {
    if (!this.isFormValid()) return null;
    this.matchFormError.set(null);
    if (this.homeAssists > this.homeOwnScoredGoals) {
      this.matchFormError.set(this.i18n.pick('Gospodarze: liczba asyst nie może przekraczać goli strzelonych przez własny zespół!', 'Home: assists cannot exceed own scored goals!'));
      return null;
    }
    if (this.awayAssists > this.awayOwnScoredGoals) {
      this.matchFormError.set(this.i18n.pick('Goście: liczba asyst nie może przekraczać goli strzelonych przez własny zespół!', 'Away: assists cannot exceed own scored goals!'));
      return null;
    }

    this.newMatch.homeSide.goals = this.homeGoals;
    this.newMatch.awaySide.goals = this.awayGoals;
    this.newMatch.matchweek = this.activeMatchweek();

    const pkEligible = this.isPenaltiesEligible();
    let penaltyHomeGoals: number | null = null;
    let penaltyAwayGoals: number | null = null;
    let penaltyWinnerSide: string | null = null;

    if (pkEligible) {
      const ph = this.newMatch.penaltyHomeGoals;
      const pa = this.newMatch.penaltyAwayGoals;
      if ((ph != null) !== (pa != null)) {
        this.matchFormError.set(
          this.i18n.pick(
            'Podaj wynik rzutów karnych (PK) dla obu drużyn.',
            'Enter penalty shootout score for both sides.',
          ),
        );
        return null;
      }
      if (ph != null && pa != null) {
        if (Number(ph) === Number(pa)) {
          this.matchFormError.set(
            this.i18n.pick(
              'Wynik rzutów karnych (PK) nie może być remisowy.',
              'Penalty shootout score cannot be a draw.',
            ),
          );
          return null;
        }
        penaltyHomeGoals = Number(ph);
        penaltyAwayGoals = Number(pa);
        penaltyWinnerSide = penaltyHomeGoals > penaltyAwayGoals ? 'HOME' : 'AWAY';
      } else if (this.isPenaltiesRequired()) {
        this.matchFormError.set(
          this.i18n.pick(
            'Remis w fazie pucharowej — przed zakończeniem meczu podaj wynik rzutów karnych (PK).',
            'Knockout draw — enter penalty shootout result before finishing the match.',
          ),
        );
        return null;
      }
    }

    return {
      ...this.newMatch,
      seasonId: this.seasonId(),
      comments: this.newMatch.comments || [],
      cupStage: this.isCup() ? this.newMatch.cupStage || null : null,
      cupGroupId: this.isCup() && this.newMatch.cupStage === 'GROUP_STAGE' ? this.newMatch.cupGroupId || null : null,
      cupTieId: this.isCup() && isCupKnockoutStage(this.newMatch.cupStage) ? this.newMatch.cupTieId || null : null,
      legNumber:
        this.isCup() && isCupKnockoutStage(this.newMatch.cupStage) && this.isCurrentTieTwoLegged()
          ? this.newMatch.legNumber || 1
          : null,
      penaltyHomeGoals,
      penaltyAwayGoals,
      penaltyWinnerSide,
    };
  }

  saveLiveMatch() {
    const editing = this.editingMatch();
    if (!editing?.id || this.newMatch.finished || this.isSaving()) return;
    const payload = this.buildValidatedMatchPayload();
    if (!payload) return;

    this.isSaving.set(true);
    this.matchService.updateMatch(editing.id, payload, true).subscribe({
      next: (updated) => {
        this.isSaving.set(false);
        const homeGoals = updated?.homeSide?.goals ?? this.homeGoals;
        const awayGoals = updated?.awaySide?.goals ?? this.awayGoals;
        this.newMatch.homeSide.goals = homeGoals;
        this.newMatch.awaySide.goals = awayGoals;
        if (Array.isArray(updated?.comments)) {
          this.newMatch.comments = [...updated.comments];
        }
        this.initialSnapshot = this.buildMatchSnapshot();
        this.autoSavedOut.emit({ matchId: editing.id, homeGoals, awayGoals });
        this.toast.show(
          this.i18n.pick(
            `Zaktualizowano mecz LIVE (${homeGoals}:${awayGoals})`,
            `Updated LIVE match (${homeGoals}:${awayGoals})`,
          ),
        );
      },
      error: (err) => {
        this.isSaving.set(false);
        const message = err?.error?.message || this.i18n.pick('Nieznany błąd serwera podczas zapisu meczu.', 'Server error while saving match.');
        this.matchFormError.set(message);
        this.toast.show(message, 'error');
      },
    });
  }

  saveFullMatch() {
    if (this.isSaving()) return;
    const payload = this.buildValidatedMatchPayload();
    if (!payload) return;

    this.isSaving.set(true);
    const request = this.editingMatch()
      ? this.matchService.updateMatch(this.editingMatch().id, payload, true)
      : this.matchService.createMatch(payload, true);

    request.subscribe({
      next: (res: any) => {
        this.isSaving.set(false);
        this.initialSnapshot = this.buildMatchSnapshot();
        this.toast.show(this.i18n.pick('Zapisano mecz', 'Match saved'));
        if (Array.isArray(res?.milestones) && res.milestones.length > 0) {
          this.milestonesOut.emit(res.milestones);
        }
        this.savedOut.emit(res?.id || this.editingMatch()?.id);
      },
      error: (err) => {
        this.isSaving.set(false);
        const message = err?.error?.message || this.i18n.pick('Nieznany błąd serwera podczas zapisu meczu.', 'Server error while saving match.');
        this.matchFormError.set(message);
        this.toast.show(message, 'error');
      },
    });
  }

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
        side === 'home' ? this.showHomeTeamDropdown.set(false) : this.showAwayTeamDropdown.set(false);
      }
    }
  }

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

  onPlayerKeyDown(event: KeyboardEvent, side: 'home' | 'away') {
    const suggestions = side === 'home' ? this.homePlayerSuggestions() : this.awayPlayerSuggestions();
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

  addComment(event?: Event) {
    if (event) event.preventDefault();
    const text = this.newCommentText().trim();
    if (!text) return;
    if (!this.newMatch.comments) this.newMatch.comments = [];
    const author = this.permissions().commentAuthorAlias?.trim() || this.authService.userName()?.trim() || '';
    const formatted = author && !text.startsWith(`${author}: `) ? `${author}: ${text}` : text;
    this.newMatch.comments.push(formatted);
    this.newCommentText.set('');
  }

  removeComment(idx: number) {
    this.newMatch.comments.splice(idx, 1);
  }

  generateSuggestions() {
    this.isSuggesting.set(true);
    this.matchmakingService
      .suggestMatches({
        seasonId: this.seasonId(),
        matchweek: this.activeMatchweek(),
        modeOverride: this.matchmakingModeOverride(),
      })
      .subscribe({
        next: (suggestions) => {
          this.allSuggestedMatches.set(suggestions);
          this.currentSuggestionPage.set(0);
          this.isSuggesting.set(false);
        },
        error: () => {
          this.toast.show(this.i18n.pick('Nie udało się wygenerować propozycji.', 'Failed to generate suggestions.'), 'error');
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
    suggestion.homePlayers.forEach((p: any) => this.addPlayerToSide('home', { id: p.playerId, alias: p.alias }));
    suggestion.awayPlayers.forEach((p: any) => this.addPlayerToSide('away', { id: p.playerId, alias: p.alias }));
    this.activeMobileTab.set('home');
    this.matchStateTrigger.update((v) => v + 1);
    setTimeout(() => {
      const scrollContainer = document.querySelector('.match-modal-scroll-body');
      if (scrollContainer) {
        scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 40);
  }

  formatSidePlayersPreview(players: any[]): string {
    if (!players || players.length === 0) {
      return this.i18n.pick('Brak składu', 'No squad');
    }
    return players.map((p) => p.alias).join(' & ');
  }

  selectContent(event: FocusEvent) {
    const input = event.target as HTMLInputElement;
    if (input) input.select();
  }

  // ==================== TRYB PUCHAROWY & KARNE (PK) ====================

  availableCupStages = computed<Array<{ value: string; label: string }>>(() => {
    if (!this.isCup()) return [];
    const cfg = this.cupConfig();
    const isPl = this.i18n.lang() === 'pl';
    const stages: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    const addStage = (val: string) => {
      if (!val || seen.has(val)) return;
      seen.add(val);
      stages.push({ value: val, label: formatCupStageLabel(val, isPl) });
    };

    if (cfg?.stageStructure === 'GROUPS_PLUS_BRACKET') {
      addStage('GROUP_STAGE');
    } else if (cfg?.stageStructure === 'SWISS_PLUS_BRACKET') {
      addStage('SWISS');
    }

    const bracketSlots: CupBracketSlot[] = cfg?.cupBracketSlots || [];
    for (const sl of bracketSlots) {
      if (sl.round) addStage(sl.round);
    }

    if (bracketSlots.length === 0) {
      if (cfg?.stageStructure === 'SWISS_PLUS_BRACKET') addStage('PLAYOFF_16');
      addStage('ROUND_OF_16');
      addStage('QUARTER_FINAL');
      addStage('SEMI_FINAL');
      if (cfg?.thirdPlaceMatch) addStage('THIRD_PLACE');
      addStage('FINAL');
    }
    return stages;
  });

  cupGroups = computed(() => this.cupConfig()?.cupGroups ?? []);

  selectedGroupEntries = computed(() => {
    const gid = this.newMatch.cupGroupId;
    if (!gid) return [];
    return this.cupGroups().find((g: any) => g.groupId === gid)?.entries ?? [];
  });

  slotsForSelectedStage = computed<CupBracketSlot[]>(() => {
    if (!this.isCup() || !isCupKnockoutStage(this.newMatch.cupStage)) return [];
    const stage = (this.newMatch.cupStage || '').toUpperCase();
    return (this.cupConfig()?.cupBracketSlots ?? []).filter(
      (s: CupBracketSlot) =>
        (s.round || '').toUpperCase() === stage &&
        !s.homeBye &&
        !s.awayBye &&
        Boolean(s.homeEntryId && s.awayEntryId),
    );
  });

  activeCupSlot = computed(() => {
    this.matchStateTrigger();
    const ctxSlot = this.cupMatchContext()?.slot;
    if (ctxSlot && (!this.newMatch.cupTieId || this.newMatch.cupTieId === (ctxSlot.tieId || ctxSlot.slotId))) {
      return ctxSlot;
    }
    const tieId = this.newMatch.cupTieId;
    if (!tieId) return null;
    return (
      (this.cupConfig()?.cupBracketSlots ?? []).find(
        (s: CupBracketSlot) => (s.tieId || s.slotId) === tieId,
      ) ?? null
    );
  });

  isCurrentTieTwoLegged(): boolean {
    if (!this.isCup() || !isCupKnockoutStage(this.newMatch.cupStage)) return false;
    const ctx = this.cupMatchContext();
    if (ctx?.twoLegged !== undefined && this.newMatch.cupTieId === (ctx.cupTieId || ctx.slot?.slotId)) {
      return Boolean(ctx.twoLegged);
    }
    const cfg = this.cupConfig();
    if (!cfg?.twoLeggedKnockout) return false;
    const stage = (this.newMatch.cupStage || '').toUpperCase();
    if (stage === 'THIRD_PLACE') return false;
    if (stage === 'FINAL' && cfg.singleMatchFinal) return false;
    return true;
  }

  previousLegSummary(): { prevHomeGoals: number; prevAwayGoals: number; aggHome: number; aggAway: number } | null {
    if (!this.isCurrentTieTwoLegged() || Number(this.newMatch.legNumber) !== 2 || !this.newMatch.cupTieId) {
      return null;
    }
    const tieId = this.newMatch.cupTieId;
    const editingId = this.editingMatch()?.id;
    const priorMatches = this.matches().filter(
      (m) => m.finished && m.cupTieId === tieId && m.id !== editingId,
    );
    if (priorMatches.length === 0) return null;

    let prevHomeGoals = 0;
    let prevAwayGoals = 0;
    const curHomeTeamId = this.newMatch.homeSide?.teamId;
    const curAwayTeamId = this.newMatch.awaySide?.teamId;
    const curHomePlayers = new Set((this.newMatch.homeSide?.players || []).map((p: any) => p.playerId));
    const curAwayPlayers = new Set((this.newMatch.awaySide?.players || []).map((p: any) => p.playerId));

    for (const m of priorMatches) {
      const mh = Number(m.homeSide?.goals ?? 0);
      const ma = Number(m.awaySide?.goals ?? 0);
      const mHomeTeamId = m.homeSide?.teamId;
      const mAwayTeamId = m.awaySide?.teamId;

      let priorHomeMatchesCurrentHome: boolean;
      if (curHomeTeamId && mHomeTeamId === curHomeTeamId) {
        priorHomeMatchesCurrentHome = true;
      } else if (curAwayTeamId && mHomeTeamId === curAwayTeamId) {
        priorHomeMatchesCurrentHome = false;
      } else {
        const mHomePlayers = (m.homeSide?.players || []).map((p: any) => p.playerId);
        const matchesHome = mHomePlayers.some((id: string) => curHomePlayers.has(id));
        const matchesAway = mHomePlayers.some((id: string) => curAwayPlayers.has(id));
        if (matchesHome && !matchesAway) {
          priorHomeMatchesCurrentHome = true;
        } else if (matchesAway && !matchesHome) {
          priorHomeMatchesCurrentHome = false;
        } else {
          // Standardowo rewanż ma odwróconych gospodarzy względem 1. meczu
          priorHomeMatchesCurrentHome = m.legNumber === 2;
        }
      }

      if (priorHomeMatchesCurrentHome) {
        prevHomeGoals += mh;
        prevAwayGoals += ma;
      } else {
        prevHomeGoals += ma;
        prevAwayGoals += mh;
      }
    }

    return {
      prevHomeGoals,
      prevAwayGoals,
      aggHome: prevHomeGoals + this.homeGoals,
      aggAway: prevAwayGoals + this.awayGoals,
    };
  }

  isPenaltiesEligible(): boolean {
    if (!this.isCup() || !isCupKnockoutStage(this.newMatch.cupStage)) return false;
    if (!this.isCurrentTieTwoLegged()) {
      return this.homeGoals === this.awayGoals;
    }
    if (Number(this.newMatch.legNumber) !== 2) return false;
    const summary = this.previousLegSummary();
    if (!summary) return false;
    return summary.aggHome === summary.aggAway;
  }

  isPenaltiesRequired(): boolean {
    return Boolean(this.newMatch.finished) && this.isPenaltiesEligible();
  }

  changePenaltyGoals(side: 'home' | 'away', delta: number | null, directValue?: number) {
    const key = side === 'home' ? 'penaltyHomeGoals' : 'penaltyAwayGoals';
    const otherKey = side === 'home' ? 'penaltyAwayGoals' : 'penaltyHomeGoals';
    const current = Number(this.newMatch[key] ?? 0);
    const next = this.clampStatValue(current, delta, directValue, 99);
    this.newMatch[key] = next;
    if (this.newMatch[otherKey] == null) {
      this.newMatch[otherKey] = 0;
    }
    this.syncPenaltyWinnerSide();
  }

  clearPenalties() {
    this.newMatch.penaltyHomeGoals = null;
    this.newMatch.penaltyAwayGoals = null;
    this.newMatch.penaltyWinnerSide = null;
  }

  private syncPenaltyWinnerSide() {
    const ph = this.newMatch.penaltyHomeGoals;
    const pa = this.newMatch.penaltyAwayGoals;
    if (ph != null && pa != null && ph !== pa) {
      this.newMatch.penaltyWinnerSide = ph > pa ? 'HOME' : 'AWAY';
    } else {
      this.newMatch.penaltyWinnerSide = null;
    }
  }

  onCupStageChange(stage: string) {
    this.newMatch.cupStage = stage || null;
    if (stage === 'GROUP_STAGE') {
      this.newMatch.cupTieId = null;
      this.newMatch.legNumber = null;
      if (!this.newMatch.cupGroupId && this.cupGroups().length > 0) {
        this.newMatch.cupGroupId = this.cupGroups()[0].groupId;
      }
    } else if (isCupKnockoutStage(stage)) {
      this.newMatch.cupGroupId = null;
      this.newMatch.legNumber = this.isCurrentTieTwoLegged() ? 1 : null;
      const firstSlot = this.slotsForSelectedStage()[0];
      if (firstSlot) {
        this.onCupSlotSelected(firstSlot.tieId || firstSlot.slotId);
      } else {
        this.newMatch.cupTieId = null;
      }
    } else {
      this.newMatch.cupGroupId = null;
      this.newMatch.cupTieId = null;
      this.newMatch.legNumber = null;
    }
    this.clearPenalties();
    this.matchStateTrigger.update((v) => v + 1);
  }

  onCupSlotSelected(tieId: string) {
    this.newMatch.cupTieId = tieId || null;
    const slot = (this.cupConfig()?.cupBracketSlots ?? []).find(
      (s: CupBracketSlot) => (s.tieId || s.slotId) === tieId,
    );
    if (!slot) {
      this.matchStateTrigger.update((v) => v + 1);
      return;
    }
    const existingForTie = this.matches().filter((m) => m.cupTieId === tieId);
    const legNumber: 1 | 2 =
      this.isCurrentTieTwoLegged() && existingForTie.some((m) => m.finished && (m.legNumber ?? 1) === 1)
        ? 2
        : 1;
    this.newMatch.legNumber = this.isCurrentTieTwoLegged() ? legNumber : null;
    this.populateSidesFromSlot(slot, legNumber);
  }

  onLegNumberChange(leg: number) {
    const legNum: 1 | 2 = leg === 2 ? 2 : 1;
    this.newMatch.legNumber = legNum;
    const slot = this.activeCupSlot();
    if (slot && !this.editingMatch()) {
      this.populateSidesFromSlot(slot, legNum);
    }
    this.clearPenalties();
    this.matchStateTrigger.update((v) => v + 1);
  }

  applyGroupEntryToSide(side: 'home' | 'away', entryId: string) {
    if (!entryId) return;
    const entry = this.selectedGroupEntries().find((e: any) => e.entryId === entryId);
    if (!entry) return;
    this.applyCupEntryToSide(side, entry.teamId, entry.displayName, entry.playerIds || []);
    this.matchStateTrigger.update((v) => v + 1);
  }

  formatSlotLabel(slot: CupBracketSlot): string {
    return `${slot.homeName || '?'} vs ${slot.awayName || '?'}`;
  }

  private initDefaultCupStage() {
    if (!this.isCup()) return;
    const stages = this.availableCupStages();
    if (stages.length === 0) return;
    const st = this.cupConfig()?.stageStructure;
    if (st === 'GROUPS_PLUS_BRACKET') {
      const hasBracket = (this.cupConfig()?.cupBracketSlots?.length ?? 0) > 0;
      this.onCupStageChange(hasBracket ? stages[0].value : 'GROUP_STAGE');
    } else if (st === 'SWISS_PLUS_BRACKET') {
      this.onCupStageChange('SWISS');
    } else {
      this.onCupStageChange(stages[0].value);
    }
  }

  private applyCupLaunchContext(ctx: CupMatchLaunchContext) {
    this.newMatch.cupStage = ctx.cupStage;
    this.newMatch.cupGroupId = ctx.cupGroupId ?? null;
    this.newMatch.cupTieId = ctx.cupTieId ?? null;
    this.newMatch.legNumber = ctx.twoLegged ? (ctx.legNumber ?? 1) : null;

    if (ctx.slot) {
      this.populateSidesFromSlot(ctx.slot, ctx.legNumber ?? 1);
    }
    this.activeMobileTab.set('home');
    this.matchStateTrigger.update((v) => v + 1);
  }

  private populateSidesFromSlot(slot: any, legNumber: 1 | 2) {
    // W rewanżu (2. mecz dwumeczu) zamieniamy gospodarza z gościem względem 1. meczu
    const swap = legNumber === 2;
    const homeData = swap
      ? { teamId: slot.awayTeamId, name: slot.awayName, playerIds: slot.awayPlayerIds || [] }
      : { teamId: slot.homeTeamId, name: slot.homeName, playerIds: slot.homePlayerIds || [] };
    const awayData = swap
      ? { teamId: slot.homeTeamId, name: slot.homeName, playerIds: slot.homePlayerIds || [] }
      : { teamId: slot.awayTeamId, name: slot.awayName, playerIds: slot.awayPlayerIds || [] };

    this.applyCupEntryToSide('home', homeData.teamId, homeData.name, homeData.playerIds);
    this.applyCupEntryToSide('away', awayData.teamId, awayData.name, awayData.playerIds);
  }

  private applyCupEntryToSide(
    side: 'home' | 'away',
    teamId: string | null | undefined,
    displayName: string | null | undefined,
    playerIds: string[],
  ) {
    if (teamId) {
      const team = this.allTeams().find((t) => t.id === teamId);
      if (team) {
        this.selectTeam(side, team);
      } else {
        const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
        targetSide.teamId = teamId;
        targetSide.teamName = displayName || '';
      }
    } else {
      this.clearTeam(side);
      const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
      targetSide.teamName = displayName || '';
    }

    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    targetSide.players = [];
    for (const pid of playerIds || []) {
      const player = this.allPlayers().find((p) => p.id === pid);
      if (player) {
        this.addPlayerToSide(side, player);
      } else if (pid) {
        targetSide.players.push({
          playerId: pid,
          alias: pid,
          goals: 0,
          ownGoals: 0,
          assists: 0,
          yellowCards: 0,
          redCards: 0,
        });
      }
    }
  }
}
