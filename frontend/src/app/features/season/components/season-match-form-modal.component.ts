import {
  Component,
  HostListener,
  OnInit,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { CommentaryInsight, HeadToHeadSummary, MatchService } from '../../../core/services/match.service';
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
import { League, LeagueMatchFormat, LeaguePlayerEntry } from '../../../core/models/league.model';
import {
  TEAM_NO_COUNTRY_FILTER,
  TeamCategoryFilter,
  extractTeamCountryFilterOptions,
  getTeamCategoryFilterOptions,
  getTeamCountryLabel,
  matchesTeamFilters,
  matchesTeamSearch,
} from '../../../core/models/team.model';
import {
  CupBracketSlot,
  CupMatchLaunchContext,
  CupScheduleEntryDto,
  CupScheduleResponse,
  formatCupStageLabel,
  isCupKnockoutStage,
} from '../../../core/models/season.model';
import { SpodaLoaderComponent } from '../../../shared/components/spoda-loader/spoda-loader.component';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { QuickTeamModalComponent } from '../../../shared/components/quick-team-modal/quick-team-modal.component';
import { SpodaIconComponent, SpodaIconName } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';
import { PlayerPickerPanelComponent } from '../../../shared/components/player-picker-panel/player-picker-panel.component';
import { InfoTooltipComponent } from '../../../shared/components/info-tooltip/info-tooltip.component';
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
    QuickTeamModalComponent,
    SpodaIconComponent,
    TeamCrestComponent,
    InfoTooltipComponent,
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
  cupSchedule = input<CupScheduleResponse | null>(null);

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

  commentaryHeadToHead = signal<HeadToHeadSummary | null>(null);
  allCommentaryInsights = signal<CommentaryInsight[]>([]);
  commentaryInsightPage = signal(0);
  isLoadingCommentaryInsights = signal(false);
  isCommentaryInsightsExpanded = signal(true);
  private lastCommentaryKey = '';

  visibleCommentaryInsights = computed(() => {
    const start = this.commentaryInsightPage() * 3;
    return this.allCommentaryInsights().slice(start, start + 3);
  });

  readonly matchmakingModes: Array<{
    value: string;
    iconName: SpodaIconName;
    pl: string;
    en: string;
    shortPl: string;
    shortEn: string;
  }> = [
    {
      value: 'FAIR_MIX',
      iconName: 'sliders',
      pl: 'Sprawiedliwe mieszanie',
      en: 'Fair mix',
      shortPl: 'Rotacja ławki + nowe pary + bufor ELO ±150 pkt',
      shortEn: 'Bench rotation + new pairs + ±150 ELO buffer',
    },
    {
      value: 'SEASON_RESET',
      iconName: 'calendar',
      pl: 'Nowy start (sezonowe ELO)',
      en: 'Fresh start (season ELO)',
      shortPl: 'Rotacja + mieszanie + ELO liczone od zera w sezonie',
      shortEn: 'Rotation + mixing + ELO reset for current season',
    },
    {
      value: 'ROTATION_ONLY',
      iconName: 'refresh',
      pl: 'Tylko mieszanie (bez ELO)',
      en: 'Rotation only (no ELO)',
      shortPl: 'Wyłącznie rotacja ławki i nowych par (bez ELO)',
      shortEn: 'Pure bench rotation and new pairs (no ELO)',
    },
    {
      value: 'BALANCED_ELO',
      iconName: 'shield',
      pl: 'Równe siły (ELO)',
      en: 'Balanced (ELO)',
      shortPl: 'Pełny balans sił ELO (0 bufora) + ochrona ławki',
      shortEn: 'Full ELO balance (0 buffer) + bench protection',
    },
  ];
  showModeDropdown = signal(false);

  matchmakingModeOverride = signal<string | null>(
    typeof localStorage !== 'undefined' ? localStorage.getItem('spoda_matchmaking_mode') : null,
  );

  private readonly TEAM_BROWSER_PAGE_SIZE = 60;
  teamBrowserSide = signal<'home' | 'away' | null>(null);
  teamBrowserQuery = signal<string>('');
  teamBrowserCategory = signal<TeamCategoryFilter>('ALL');
  teamBrowserCountry = signal<string>('ALL');
  teamBrowserLimit = signal<number>(60);
  readonly noCountryFilterValue = TEAM_NO_COUNTRY_FILTER;

  quickTeamTargetSide = signal<'home' | 'away' | null>(null);
  quickTeamInitialName = signal<string>('');
  resolvedLeague = signal<League | null>(null);
  showMatchmakingHelpModal = signal(false);
  activeMobileTab = signal<'squad' | 'home' | 'away' | 'comments'>('home');
  expandedExtraStatsPlayerIds = signal<string[]>([]);
  private hasUserChangedMobileTab = false;
  private pendingInitialTabCheck = false;

  editingAliasSide = signal<'home' | 'away' | null>(null);
  editingAliasValue = signal<string>('');

  searchHomeTeam = signal('');
  searchAwayTeam = signal('');
  searchHomePlayerQuery = signal('');
  searchAwayPlayerQuery = signal('');
  searchNewPlayerQuery = signal('');
  newCommentText = signal('');
  matchFormError = signal<string | null>(null);
  readonly goalsTouched = signal(false);
  activeCupContext = signal<CupMatchLaunchContext | null>(null);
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
    cupFixtureId: null,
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

    effect((onCleanup) => {
      const leagueId = this.effectiveLeague()?.id || this.season()?.leagueId;
      const homeIds = this.homePlayerIds();
      const awayIds = this.awayPlayerIds();
      const minPlayers = this.minPlayersPerSide();

      if (!leagueId || homeIds.length < minPlayers || awayIds.length < minPlayers) {
        this.lastCommentaryKey = '';
        this.commentaryHeadToHead.set(null);
        this.allCommentaryInsights.set([]);
        this.commentaryInsightPage.set(0);
        this.isLoadingCommentaryInsights.set(false);
        return;
      }

      const key = `${leagueId}|${homeIds.join(',')}|${awayIds.join(',')}`;
      if (key === this.lastCommentaryKey) {
        return;
      }
      this.lastCommentaryKey = key;
      this.isLoadingCommentaryInsights.set(true);

      const sub = this.matchService.getCommentaryInsights(leagueId, homeIds, awayIds).subscribe({
        next: (res) => {
          this.commentaryHeadToHead.set(res?.headToHead ?? null);
          this.allCommentaryInsights.set(res?.insights ?? []);
          this.commentaryInsightPage.set(0);
          this.isLoadingCommentaryInsights.set(false);
        },
        error: () => {
          this.commentaryHeadToHead.set(null);
          this.allCommentaryInsights.set([]);
          this.commentaryInsightPage.set(0);
          this.isLoadingCommentaryInsights.set(false);
        },
      });

      onCleanup(() => sub.unsubscribe());
    });
  }

  ngOnInit() {
    this.goalsTouched.set(false);
    if (!this.league() && this.season()?.leagueId) {
      this.leagueService.getLeagueById(this.season().leagueId).subscribe((l) => this.resolvedLeague.set(l));
    }
    const editing = this.editingMatch();
    if (editing) {
      this.newMatch = JSON.parse(JSON.stringify(editing));
      this.activeCupContext.set(this.cupMatchContext());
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
        this.activeMobileTab.set('home');
        this.pendingInitialTabCheck = true;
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
    } else if (this.swappingTarget()) {
      this.cancelSwapPlayer();
    } else {
      void this.requestClose();
    }
  }

  effectiveLeague = computed(() => this.league() ?? this.resolvedLeague());

  hasBothSidesReadyForCommentary = computed(() => {
    const minPlayers = this.minPlayersPerSide();
    return this.homePlayerIds().length >= minPlayers && this.awayPlayerIds().length >= minPlayers;
  });

  toggleCommentaryInsights() {
    this.isCommentaryInsightsExpanded.update((v) => !v);
  }

  nextCommentaryInsights() {
    const total = this.allCommentaryInsights().length;
    if (total <= 3) return;
    const maxPage = Math.floor((total - 1) / 3);
    this.commentaryInsightPage.update((p) => (p < maxPage ? p + 1 : 0));
  }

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

  isCupTeamsLocked = computed(() => {
    this.matchStateTrigger();
    if (!this.isCup() || this.isParticipantsCup()) return false;
    const ctx = this.activeCupContext();
    return Boolean(
      ctx?.homeEntry ||
      ctx?.awayEntry ||
      ctx?.slot ||
      this.newMatch?.cupFixtureId ||
      this.newMatch?.cupTieId ||
      (this.editingMatch() && this.newMatch?.cupStage !== 'SWISS'),
    );
  });

  isCupPlayersLocked = computed(() => {
    this.matchStateTrigger();
    if (!this.isCup() || !this.isParticipantsCup()) return false;
    const ctx = this.activeCupContext();
    return Boolean(
      ctx?.homeEntry ||
      ctx?.awayEntry ||
      ctx?.slot ||
      this.newMatch?.cupFixtureId ||
      this.newMatch?.cupTieId ||
      this.editingMatch(),
    );
  });

  matchFormat = computed<LeagueMatchFormat>(() => {
    if (this.isCup()) {
      return this.cupConfig()?.matchFormat ?? this.season()?.matchFormat ?? 'TWO_VS_TWO';
    }
    return this.season()?.matchFormat ?? 'TWO_VS_TWO';
  });

  minPlayersPerSide = computed(() =>
    this.matchFormat() === 'ONE_VS_ONE' ? 1 : Math.min(2, this.sportMaxPlayersPerSide()),
  );

  maxPlayersPerSide = computed(() =>
    this.matchFormat() === 'ONE_VS_ONE' ? 1 : Math.min(2, this.sportMaxPlayersPerSide()),
  );

  minPlayersForSuggestions = computed(() =>
    this.matchFormat() === 'ONE_VS_ONE' ? 2 : 4,
  );

  setActiveMobileTab(tab: 'squad' | 'home' | 'away' | 'comments') {
    this.hasUserChangedMobileTab = true;
    this.activeMobileTab.set(tab);
  }

  hasExtraPlayerStats(player: any): boolean {
    return (
      Number(player?.yellowCards || 0) > 0 ||
      Number(player?.redCards || 0) > 0 ||
      Number(player?.ownGoals || 0) > 0
    );
  }

  isExtraStatsExpanded(_player: any): boolean {
    return true;
  }

  toggleExtraStats(playerId: string) {
    this.expandedExtraStatsPlayerIds.update((ids) =>
      ids.includes(playerId) ? ids.filter((id) => id !== playerId) : [...ids, playerId],
    );
  }

  sidePlayerCountHint(side: 'home' | 'away'): string | null {
    const count = (side === 'home' ? this.newMatch.homeSide?.players?.length : this.newMatch.awaySide?.players?.length) ?? 0;
    const min = this.minPlayersPerSide();
    const max = this.maxPlayersPerSide();
    if (count >= min && count <= max) return null;
    if (this.matchFormat() === 'ONE_VS_ONE') {
      return this.i18n.pick('Wymagany 1 gracz (format 1v1)', '1 player required (1v1 format)');
    }
    return this.i18n.pick('Wymaganych 2 graczy w drużynie (format 2v2)', '2 players required per side (2v2 format)');
  }

  sportMaxPlayersPerSide = computed(
    () => this.effectiveLeague()?.maxPlayersPerSide ?? 4,
  );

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

  inProgressPlayerIds = computed<string[]>(() => {
    const editingId = this.editingMatch()?.id;
    const busy = new Set<string>();
    for (const m of this.matches()) {
      if (!m || m.id === editingId) continue;
      const isInProgress = m.status === 'IN_PROGRESS' || m.finished === false;
      if (!isInProgress) continue;
      m.homeSide?.players?.forEach((p: any) => p?.playerId && busy.add(p.playerId));
      m.awaySide?.players?.forEach((p: any) => p?.playerId && busy.add(p.playerId));
    }
    return Array.from(busy);
  });

  private readonly filteredSuggestedMatches = computed(() => {
    const busy = new Set(this.inProgressPlayerIds());
    return this.allSuggestedMatches().filter((s) => {
      const homeBusy = (s.homePlayers || []).some((p: any) => busy.has(p.playerId));
      const awayBusy = (s.awayPlayers || []).some((p: any) => busy.has(p.playerId));
      return !homeBusy && !awayBusy;
    });
  });

  suggestedMatches = computed(() => {
    const start = this.currentSuggestionPage() * 3;
    return this.filteredSuggestedMatches().slice(start, start + 3);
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
    const busyIds = new Set(this.inProgressPlayerIds());
    return this.allPlayers()
      .filter(
        (p) =>
          !visibleIds.includes(p.id) &&
          !busyIds.has(p.id) &&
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
    const busyIds = new Set(this.inProgressPlayerIds());
    return this.allPlayers()
      .filter(
        (p) =>
          !selectedIds.includes(p.id) &&
          !busyIds.has(p.id) &&
          (!query || p.alias.toLowerCase().includes(query)),
      )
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

  preSortedTeams = computed(() => {
    const lang = this.i18n.lang();
    const aliases = this.leagueTeamAliases();
    const collator = new Intl.Collator(lang, { sensitivity: 'base' });
    return [...this.allTeams()].sort((a, b) =>
      collator.compare(
        this.i18n.resolveTeamName(a, aliases[a.id]),
        this.i18n.resolveTeamName(b, aliases[b.id]),
      ),
    );
  });

  usedTeamIdsSet = computed<Set<string>>(() => {
    if (!this.season()?.uniqueTeams) return new Set<string>();
    const week = this.activeMatchweek();
    const editingId = this.editingMatch()?.id;
    const used = new Set<string>();
    for (const m of this.matches()) {
      if (m.matchweek === week && m.id !== editingId) {
        const homeId = m.homeSide?.teamId || m.homeSide?.assetId;
        const awayId = m.awaySide?.teamId || m.awaySide?.assetId;
        if (homeId) used.add(homeId);
        if (awayId) used.add(awayId);
      }
    }
    return used;
  });

  homeTeamSuggestions = computed(() => {
    const query = this.searchHomeTeam().trim().toLowerCase();
    this.matchStateTrigger();
    if (query.length < 2) return [];
    return this.filterTeamsForPicker(query, this.newMatch.awaySide.teamId, this.usedTeamIdsSet());
  });

  awayTeamSuggestions = computed(() => {
    const query = this.searchAwayTeam().trim().toLowerCase();
    this.matchStateTrigger();
    if (query.length < 2) return [];
    return this.filterTeamsForPicker(query, this.newMatch.homeSide.teamId, this.usedTeamIdsSet());
  });

  teamBrowserEligibleTeams = computed(() => {
    const side = this.teamBrowserSide();
    if (!side) return [];
    this.matchStateTrigger();
    const excludedTeamId = side === 'home' ? this.newMatch.awaySide.teamId : this.newMatch.homeSide.teamId;
    const usedInWeek = this.usedTeamIdsSet();
    return this.preSortedTeams().filter((t) => t.id !== excludedTeamId && !usedInWeek.has(t.id));
  });

  teamBrowserCategoryCounts = computed<Record<TeamCategoryFilter, number>>(() => {
    const counts: Record<TeamCategoryFilter, number> = {
      ALL: 0,
      '0': 0,
      '1': 0,
      '2': 0,
      '3': 0,
    };
    for (const t of this.teamBrowserEligibleTeams()) {
      counts.ALL++;
      const typeKey = String(t?.type ?? 0) as TeamCategoryFilter;
      if (typeKey in counts) {
        counts[typeKey]++;
      }
    }
    return counts;
  });

  teamBrowserCategoryOptions = computed(() => {
    const counts = this.teamBrowserCategoryCounts();
    return getTeamCategoryFilterOptions(this.i18n.lang()).map((opt) => ({
      ...opt,
      count: counts[opt.value] ?? 0,
    }));
  });

  teamBrowserCountryOptions = computed(() => {
    const eligible = this.teamBrowserEligibleTeams();
    if (eligible.length === 0) return { countries: [], noCountryCount: 0 };
    return extractTeamCountryFilterOptions(eligible, this.i18n.lang(), this.teamBrowserCategory());
  });

  browsableTeams = computed(() => {
    const eligible = this.teamBrowserEligibleTeams();
    if (eligible.length === 0) return [];
    const query = this.teamBrowserQuery().trim().toLowerCase();
    const category = this.teamBrowserCategory();
    const country = this.teamBrowserCountry();
    const aliases = this.leagueTeamAliases();
    return eligible.filter(
      (t) => matchesTeamFilters(t, category, country) && matchesTeamSearch(t, query, aliases[t.id]),
    );
  });

  visibleBrowsableTeams = computed(() => this.browsableTeams().slice(0, this.teamBrowserLimit()));
  hasMoreBrowsableTeams = computed(() => this.browsableTeams().length > this.teamBrowserLimit());
  remainingBrowsableTeamsCount = computed(() => Math.max(0, this.browsableTeams().length - this.teamBrowserLimit()));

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
    this.teamBrowserCategory.set('ALL');
    this.teamBrowserCountry.set('ALL');
    this.teamBrowserLimit.set(this.TEAM_BROWSER_PAGE_SIZE);
    this.teamBrowserSide.set(side);
  }

  setTeamBrowserCategory(category: TeamCategoryFilter) {
    this.teamBrowserCategory.set(category);
    this.teamBrowserLimit.set(this.TEAM_BROWSER_PAGE_SIZE);
    const currentCountry = this.teamBrowserCountry();
    if (currentCountry === 'ALL') return;
    const opts = this.teamBrowserCountryOptions();
    if (currentCountry === TEAM_NO_COUNTRY_FILTER) {
      if (opts.noCountryCount === 0) this.teamBrowserCountry.set('ALL');
    } else if (!opts.countries.some((c) => c.key === currentCountry)) {
      this.teamBrowserCountry.set('ALL');
    }
  }

  setTeamBrowserQuery(query: string) {
    this.teamBrowserQuery.set(query);
    this.teamBrowserLimit.set(this.TEAM_BROWSER_PAGE_SIZE);
  }

  setTeamBrowserCountry(country: string) {
    this.teamBrowserCountry.set(country);
    this.teamBrowserLimit.set(this.TEAM_BROWSER_PAGE_SIZE);
  }

  showMoreBrowsableTeams() {
    this.teamBrowserLimit.update((limit) => limit + this.TEAM_BROWSER_PAGE_SIZE);
  }

  getTeamCountryDisplay(team: any): string {
    return getTeamCountryLabel(team, this.i18n.lang());
  }

  pickTeamFromBrowser(team: any) {
    const side = this.teamBrowserSide();
    if (!side) return;
    this.selectTeam(side, team);
    this.teamBrowserSide.set(null);
  }

  private filterTeamsForPicker(query: string, excludedTeamId: string, usedInWeek: Set<string>) {
    const aliases = this.leagueTeamAliases();
    return this.preSortedTeams().filter((t) => {
      if (t.id === excludedTeamId || usedInWeek.has(t.id)) return false;
      return matchesTeamSearch(t, query, aliases[t.id]);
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

    if (!newWeek || Number.isNaN(Number(newWeek))) {
      validWeek = min;
    } else if (newWeek > max) {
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
        if (this.pendingInitialTabCheck) {
          this.pendingInitialTabCheck = false;
          if (
            !this.hasUserChangedMobileTab &&
            !this.editingMatch() &&
            !this.isCupPlayersLocked() &&
            backendPresent.length >= this.minPlayersForSuggestions()
          ) {
            this.activeMobileTab.set('squad');
          }
        }
        this.isLoadingAttendance.set(false);
      },
      error: () => {
        this.pendingInitialTabCheck = false;
        this.isLoadingAttendance.set(false);
      },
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
          if (this.presentPlayerIds().length >= this.minPlayersForSuggestions()) this.generateSuggestions();
          else this.allSuggestedMatches.set([]);
        },
      });
  }

  private syncAttendanceSilently() {
    this.matchweekService
      .updateAttendance(this.seasonId(), this.activeMatchweek(), this.presentPlayerIds())
      .subscribe();
  }

  addPlayerToSide(side: 'home' | 'away', player: any) {
    if (this.isCupPlayersLocked()) return;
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
    if (!this.presentPlayerIds().includes(player.id)) {
      if (!this.visibleInModalIds().includes(player.id)) {
        this.visibleInModalIds.update((v) => [...v, player.id]);
      }
      this.presentPlayerIds.update((ids) => [...ids, player.id]);
      this.syncAttendanceSilently();
    }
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

  getPlayerById(playerId: string) {
    return this.allPlayers().find((p) => p.id === playerId) ?? null;
  }

  getPlayerKindLabel(player: any): string {
    if (!player) return '';
    if (player.verifiedAccount) {
      return '✓';
    }
    if (player.managedByAlias) {
      return this.i18n.pick(`Gość • ${player.managedByAlias}`, `Guest • ${player.managedByAlias}`);
    }
    return this.i18n.pick('Gość • bez opiekuna', 'Guest • no manager');
  }

  getPlayerShortKindLabel(player: any): string {
    if (!player) return '';
    if (player.verifiedAccount) {
      return '✓';
    }
    if (player.managedByAlias) {
      return this.i18n.pick(`Gość (${player.managedByAlias})`, `Guest (${player.managedByAlias})`);
    }
    return this.i18n.pick('Gość', 'Guest');
  }

  isSwappingPlayer(side: 'home' | 'away', playerId: string): boolean {
    const active = this.swappingTarget();
    return active?.side === side && active?.playerId === playerId;
  }

  toggleSwapPlayer(side: 'home' | 'away', playerId: string) {
    if (this.isCupPlayersLocked()) return;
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
    if (this.isCupPlayersLocked()) return;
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
    if (this.isCupPlayersLocked()) return;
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
    if (this.isCupTeamsLocked()) return;
    this.assignTeamToSide(side, team);
    side === 'home' ? this.searchHomeTeam.set('') : this.searchAwayTeam.set('');
    this.editingAliasSide.set(null);
    this.matchStateTrigger.update((v) => v + 1);
  }

  private assignTeamToSide(side: 'home' | 'away', team: any) {
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    targetSide.teamId = team.id;
    targetSide.assetId = team.assetId ?? 0;
    targetSide.logoUrl = team.logoUrl || null;
    targetSide.shield = extractTeamShield(team);
    targetSide.teamName = this.getTeamDisplayName(team);
  }

  clearTeam(side: 'home' | 'away') {
    if (this.isCupTeamsLocked()) return;
    this.resetTeamOnSide(side);
    if (this.editingAliasSide() === side) this.editingAliasSide.set(null);
    this.matchStateTrigger.update((v) => v + 1);
  }

  private resetTeamOnSide(side: 'home' | 'away') {
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    targetSide.teamId = '';
    targetSide.assetId = '';
    targetSide.logoUrl = null;
    targetSide.shield = null;
    targetSide.teamName = '';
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
      error: (err) =>
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się zapisać aliasu.', 'Failed to save alias.'),
          'error',
        ),
    });
  }

  getSelectedPlayerIds(): string[] {
    return [
      ...this.newMatch.homeSide.players.map((p: any) => p.playerId),
      ...this.newMatch.awaySide.players.map((p: any) => p.playerId),
    ];
  }

  isFormValid(): boolean {
    const m = this.newMatch;
    const min = this.minPlayersPerSide();
    const max = this.maxPlayersPerSide();
    const homeCount = m.homeSide?.players?.length ?? 0;
    const awayCount = m.awaySide?.players?.length ?? 0;
    const teamsOk = Boolean(m.homeSide?.teamId && m.awaySide?.teamId);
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
    this.goalsTouched.set(true);
  }

  changePlayerAssists(player: any, delta: number | null, directValue?: number) {
    player.assists = this.clampStatValue(player.assists, delta, directValue, 99);
  }

  changePlayerOwnGoals(player: any, delta: number | null, directValue?: number) {
    player.ownGoals = this.clampStatValue(player.ownGoals, delta, directValue, 20);
    this.goalsTouched.set(true);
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
      cupFixtureId: this.newMatch?.cupFixtureId || null,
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

  private getIncompleteMatchMessage(): string | null {
    const m = this.newMatch;
    const min = this.minPlayersPerSide();
    const max = this.maxPlayersPerSide();
    const homeCount = m.homeSide?.players?.length ?? 0;
    const awayCount = m.awaySide?.players?.length ?? 0;
    const missing: string[] = [];

    if (!m.homeSide?.teamId) {
      missing.push(this.i18n.pick('drużyny Gospodarzy', 'Home team'));
    }
    if (!m.awaySide?.teamId) {
      missing.push(this.i18n.pick('drużyny Gości', 'Away team'));
    }
    if (homeCount < min) {
      missing.push(
        this.i18n.pick(
          `min. ${min} graczy Gospodarzy (obecnie ${homeCount})`,
          `at least ${min} Home player(s) (currently ${homeCount})`,
        ),
      );
    } else if (homeCount > max) {
      missing.push(
        this.i18n.pick(
          `maks. ${max} graczy Gospodarzy (obecnie ${homeCount})`,
          `at most ${max} Home player(s) (currently ${homeCount})`,
        ),
      );
    }
    if (awayCount < min) {
      missing.push(
        this.i18n.pick(
          `min. ${min} graczy Gości (obecnie ${awayCount})`,
          `at least ${min} Away player(s) (currently ${awayCount})`,
        ),
      );
    } else if (awayCount > max) {
      missing.push(
        this.i18n.pick(
          `maks. ${max} graczy Gości (obecnie ${awayCount})`,
          `at most ${max} Away player(s) (currently ${awayCount})`,
        ),
      );
    }

    if (missing.length === 0) return null;
    return this.i18n.pick(
      `Uzupełnij przed zapisem: ${missing.join(', ')}.`,
      `Missing before saving: ${missing.join(', ')}.`,
    );
  }

  private buildValidatedMatchPayload(): any | null {
    const incompleteMsg = this.getIncompleteMatchMessage();
    if (incompleteMsg) {
      this.matchFormError.set(incompleteMsg);
      return null;
    }
    this.matchFormError.set(null);
    if (this.homeAssists > this.homeOwnScoredGoals) {
      this.matchFormError.set(
        this.i18n.pick(
          'Gospodarze: liczba asyst nie może przekraczać goli strzelonych przez własny zespół!',
          'Home: assists cannot exceed own scored goals!',
        ),
      );
      return null;
    }
    if (this.awayAssists > this.awayOwnScoredGoals) {
      this.matchFormError.set(
        this.i18n.pick(
          'Goście: liczba asyst nie może przekraczać goli strzelonych przez własny zespół!',
          'Away: assists cannot exceed own scored goals!',
        ),
      );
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
      cupFixtureId: this.isCup() && this.newMatch.cupStage === 'GROUP_STAGE' ? this.newMatch.cupFixtureId || null : null,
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
        const message =
          err?.error?.message ||
          this.i18n.pick('Nieznany błąd serwera podczas zapisu meczu.', 'Server error while saving match.');
        this.matchFormError.set(message);
        this.toast.show(message, 'error');
      },
    });
  }

  saveFullMatch() {
    if (this.isSaving()) return;
    if (this.newMatch.finished && this.hasUnresolvedPenalties()) {
      this.matchFormError.set(
        this.i18n.pick(
          'Aby zakończyć mecz przy remisie, wpisz rozstrzygnięcie rzutów karnych (bez remisu).',
          'To finish a tied knockout match, enter a non-tied penalty shootout result.',
        ),
      );
      return;
    }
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
        const message =
          err?.error?.message ||
          this.i18n.pick('Nieznany błąd serwera podczas zapisu meczu.', 'Server error while saving match.');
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
          const busy = new Set(this.inProgressPlayerIds());
          const filtered = (suggestions || []).filter((s: any) => {
            const homeBusy = (s.homePlayers || []).some((p: any) => busy.has(p.playerId));
            const awayBusy = (s.awayPlayers || []).some((p: any) => busy.has(p.playerId));
            return !homeBusy && !awayBusy;
          });
          this.allSuggestedMatches.set(filtered);
          this.currentSuggestionPage.set(0);
          this.isSuggesting.set(false);
        },
        error: () => {
          this.toast.show(
            this.i18n.pick('Nie udało się wygenerować propozycji.', 'Failed to generate suggestions.'),
            'error',
          );
          this.isSuggesting.set(false);
        },
      });
  }

  nextSuggestions() {
    const maxPage = Math.max(0, Math.floor((this.filteredSuggestedMatches().length - 1) / 3));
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

  currentCupGroupName = computed(() => {
    this.matchStateTrigger();
    const gid = this.newMatch?.cupGroupId;
    if (!gid) return null;
    const fromSchedule = this.cupSchedule()?.groupFixtures?.find((gf) => gf.groupId === gid)?.groupName;
    if (fromSchedule) return fromSchedule;
    return this.cupConfig()?.cupGroups?.find((g: any) => g.groupId === gid)?.name ?? gid;
  });

  currentCupStageLabel = computed(() => {
    this.matchStateTrigger();
    const stage = this.newMatch?.cupStage;
    if (!stage) return '';
    return formatCupStageLabel(stage, this.i18n.lang() === 'pl', {
      groupName: this.currentCupGroupName(),
      legNumber: this.newMatch?.legNumber,
      twoLegged: this.isCurrentTieTwoLegged(),
    });
  });

  selectableScheduleFixtures = computed<Array<{ key: string; label: string; context: CupMatchLaunchContext }>>(() => {
    const sched = this.cupSchedule();
    if (!sched || this.editingMatch()) return [];
    const isPl = this.i18n.lang() === 'pl';
    if (sched.phase === 'GROUPS') {
      return (sched.groupFixtures ?? [])
        .filter((gf) => gf.status === 'SCHEDULED' && Boolean(gf.homeEntryId && gf.awayEntryId))
        .map((gf) => ({
          key: `GF:${gf.fixtureId}`,
          label: `#${gf.order} (${gf.groupName}) • ${gf.homeEntry?.displayName || '?'} vs ${gf.awayEntry?.displayName || '?'}`,
          context: {
            fixtureId: gf.fixtureId,
            stage: 'GROUP_STAGE',
            groupId: gf.groupId,
            tieId: null,
            legNumber: null,
            twoLegged: false,
            homeEntry: gf.homeEntry ?? null,
            awayEntry: gf.awayEntry ?? null,
            cupStage: 'GROUP_STAGE',
            cupGroupId: gf.groupId,
            cupTieId: null,
          },
        }));
    }
    return (sched.bracketFixtures ?? [])
      .filter((bf) => !bf.projected && bf.status === 'SCHEDULED' && Boolean(bf.homeEntryId && bf.awayEntryId))
      .map((bf) => {
        const legNum: 1 | 2 | null = bf.legNumber === 2 ? 2 : bf.legNumber === 1 ? 1 : null;
        const tieId = bf.tieId || bf.slotId;
        const stageLabel = formatCupStageLabel(bf.round, isPl, {
          legNumber: bf.legNumber,
          twoLegged: bf.twoLegged,
        });
        return {
          key: `BF:${bf.fixtureKey}`,
          label: `${stageLabel} • ${bf.homeEntry?.displayName || '?'} vs ${bf.awayEntry?.displayName || '?'}`,
          context: {
            fixtureId: null,
            stage: bf.round,
            groupId: null,
            tieId,
            legNumber: legNum,
            twoLegged: bf.twoLegged,
            homeEntry: bf.homeEntry ?? null,
            awayEntry: bf.awayEntry ?? null,
            cupStage: bf.round,
            cupGroupId: null,
            cupTieId: tieId,
          },
        };
      });
  });

  selectedScheduleFixtureKey = computed(() => {
    this.matchStateTrigger();
    const fid = this.newMatch?.cupFixtureId;
    if (fid) return `GF:${fid}`;
    const tieId = this.newMatch?.cupTieId;
    if (!tieId) return '';
    const leg = this.newMatch?.legNumber ?? 1;
    const found = this.selectableScheduleFixtures().find(
      (item) =>
        item.context.tieId === tieId &&
        (item.context.legNumber ?? 1) === leg,
    );
    return found?.key ?? '';
  });

  onCupScheduleFixtureSelected(key: string) {
    if (!key || this.editingMatch()) return;
    const found = this.selectableScheduleFixtures().find((item) => item.key === key);
    if (!found) return;
    const shouldResetSnapshot = !this.goalsTouched() && this.newCommentText().trim().length === 0;
    this.applyCupLaunchContext(found.context);
    if (shouldResetSnapshot) {
      this.initialSnapshot = this.buildMatchSnapshot();
    }
  }

  activeCupSlot = computed(() => {
    this.matchStateTrigger();
    const ctxSlot = this.activeCupContext()?.slot;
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
    const ctx = this.activeCupContext();
    const ctxTieId = ctx?.tieId ?? ctx?.cupTieId ?? ctx?.slot?.tieId ?? ctx?.slot?.slotId;
    if (ctx?.twoLegged !== undefined && this.newMatch.cupTieId && this.newMatch.cupTieId === ctxTieId) {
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
    const isParticipants = this.isParticipantsCup();
    const curHomeTeamId = this.newMatch.homeSide?.teamId;
    const curAwayTeamId = this.newMatch.awaySide?.teamId;
    const curHomePlayers = new Set((this.newMatch.homeSide?.players || []).map((p: any) => p.playerId));
    const curAwayPlayers = new Set((this.newMatch.awaySide?.players || []).map((p: any) => p.playerId));

    for (const m of priorMatches) {
      const mh = Number(m.homeSide?.goals ?? 0);
      const ma = Number(m.awaySide?.goals ?? 0);
      const mHomeTeamId = m.homeSide?.teamId;

      let priorHomeMatchesCurrentHome: boolean;
      if (!isParticipants && curHomeTeamId && mHomeTeamId === curHomeTeamId) {
        priorHomeMatchesCurrentHome = true;
      } else if (!isParticipants && curAwayTeamId && mHomeTeamId === curAwayTeamId) {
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
    const scoreEntered =
      this.goalsTouched() ||
      Boolean(this.newMatch.finished) ||
      this.homeGoals > 0 ||
      this.awayGoals > 0;
    if (!scoreEntered) return false;
    if (!this.isCurrentTieTwoLegged()) {
      return this.homeGoals === this.awayGoals;
    }
    if (Number(this.newMatch.legNumber) !== 2) return false;
    const summary = this.previousLegSummary();
    if (!summary) return false;
    return summary.aggHome === summary.aggAway;
  }

  hasUnresolvedPenalties(): boolean {
    if (!this.isPenaltiesEligible()) return false;
    const ph = this.newMatch.penaltyHomeGoals;
    const pa = this.newMatch.penaltyAwayGoals;
    return ph == null || pa == null || ph === pa;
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

  private applyCupLaunchContext(ctx: CupMatchLaunchContext) {
    this.goalsTouched.set(false);
    this.clearPenalties();
    this.matchFormError.set(null);
    this.activeCupContext.set(ctx);

    const stage = ctx.stage ?? ctx.cupStage ?? null;
    const groupId = ctx.groupId ?? ctx.cupGroupId ?? null;
    const tieId = ctx.tieId ?? ctx.cupTieId ?? null;

    this.newMatch.cupStage = stage;
    this.newMatch.cupGroupId = groupId;
    this.newMatch.cupFixtureId = ctx.fixtureId ?? null;
    this.newMatch.cupTieId = tieId;
    this.newMatch.legNumber = ctx.twoLegged ? (ctx.legNumber ?? 1) : null;

    if (ctx.homeEntry || ctx.awayEntry) {
      this.applyCupEntryToSide('home', ctx.homeEntry ?? null);
      this.applyCupEntryToSide('away', ctx.awayEntry ?? null);
    } else if (ctx.slot) {
      this.populateSidesFromSlot(ctx.slot, ctx.legNumber ?? 1);
    }
    this.activeMobileTab.set('home');
    this.matchStateTrigger.update((v) => v + 1);
  }

  private populateSidesFromSlot(slot: any, legNumber: 1 | 2) {
    const swap = legNumber === 2;
    const homeEntry: CupScheduleEntryDto = swap
      ? {
        entryId: slot.awayEntryId || '',
        teamId: slot.awayTeamId ?? null,
        assetId: slot.awayAssetId ?? null,
        logoUrl: slot.awayLogoUrl ?? null,
        shield: slot.awayShield ?? null,
        displayName: slot.awayName || '',
        playerIds: slot.awayPlayerIds || [],
      }
      : {
        entryId: slot.homeEntryId || '',
        teamId: slot.homeTeamId ?? null,
        assetId: slot.homeAssetId ?? null,
        logoUrl: slot.homeLogoUrl ?? null,
        shield: slot.homeShield ?? null,
        displayName: slot.homeName || '',
        playerIds: slot.homePlayerIds || [],
      };
    const awayEntry: CupScheduleEntryDto = swap
      ? {
        entryId: slot.homeEntryId || '',
        teamId: slot.homeTeamId ?? null,
        assetId: slot.homeAssetId ?? null,
        logoUrl: slot.homeLogoUrl ?? null,
        shield: slot.homeShield ?? null,
        displayName: slot.homeName || '',
        playerIds: slot.homePlayerIds || [],
      }
      : {
        entryId: slot.awayEntryId || '',
        teamId: slot.awayTeamId ?? null,
        assetId: slot.awayAssetId ?? null,
        logoUrl: slot.awayLogoUrl ?? null,
        shield: slot.awayShield ?? null,
        displayName: slot.awayName || '',
        playerIds: slot.awayPlayerIds || [],
      };

    this.applyCupEntryToSide('home', homeEntry);
    this.applyCupEntryToSide('away', awayEntry);
  }

  private applyCupEntryToSide(side: 'home' | 'away', entry: CupScheduleEntryDto | null) {
    const targetSide = side === 'home' ? this.newMatch.homeSide : this.newMatch.awaySide;
    const teamId = entry?.teamId;
    const displayName = entry?.displayName || '';
    const playerIds = entry?.playerIds || [];

    if (teamId) {
      const team = this.allTeams().find((t) => t.id === teamId);
      if (team) {
        this.assignTeamToSide(side, team);
      } else {
        targetSide.teamId = teamId;
        targetSide.assetId = entry?.assetId ?? '';
        targetSide.logoUrl = entry?.logoUrl ?? null;
        targetSide.shield = entry?.shield ?? null;
        targetSide.teamName = displayName;
      }
    } else {
      this.resetTeamOnSide(side);
      targetSide.teamName = displayName;
    }
    side === 'home' ? this.searchHomeTeam.set('') : this.searchAwayTeam.set('');

    targetSide.players = [];
    for (const pid of playerIds) {
      if (!pid) continue;
      const player = this.allPlayers().find((p) => p.id === pid);
      targetSide.players.push({
        playerId: pid,
        alias: player?.alias || pid,
        imageUrl: player?.imageUrl ?? null,
        goals: 0,
        ownGoals: 0,
        assists: 0,
        yellowCards: 0,
        redCards: 0,
      });
    }
  }
}
