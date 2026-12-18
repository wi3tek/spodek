import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { QRCodeComponent } from 'angularx-qrcode';

import { EditorCandidate, SeasonPermissions, SeasonService } from '../../core/services/season.service';
import { MatchService } from '../../core/services/match.service';
import { AdminService } from '../../core/services/admin.service';
import { LiveService } from '../../core/services/live.service';
import { CommonService } from '../../core/services/common.service';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { LeagueService } from '../../core/services/league.service';
import { League, LeagueMatchFormat } from '../../core/models/league.model';
import { I18nService } from '../../core/services/i18n.service';
import { MilestoneEvent } from '../../core/services/stats.service';

import { StatsComponent } from '../stats/stats.component';
import { TeamStatsComponent } from '../team-stats/team-stats.component';
import { PlayerProfileModalComponent } from '../../shared/components/player-profile-modal/player-profile-modal.component';
import { MatchBannerComponent } from '../../shared/components/match-banner/match-banner.component';
import { SeasonMatchesPanelComponent } from './components/season-matches-panel.component';
import { SeasonTablePanelComponent } from './components/season-table-panel.component';
import { SeasonBumpChartComponent } from './components/season-bump-chart.component';
import { SeasonMatchFormModalComponent } from './components/season-match-form-modal.component';
import { SeasonMilestonesPanelComponent } from './components/season-milestones-panel.component';
import { CupStandingsPanelComponent } from './components/cup-standings-panel.component';
import { CupBracketPanelComponent } from './components/cup-bracket-panel.component';
import { CupTieResolutionModalComponent } from './components/cup-tie-resolution-modal.component';
import { CupLiveDrawPanelComponent } from './components/cup-live-draw-panel.component';
import {
  CupBracketFixtureDto,
  CupBracketResponse,
  CupDrawStateDto,
  CupGroupFixtureDto,
  CupMatchLaunchContext,
  CupNextFixtureDto,
  CupScheduleEntryDto,
  CupScheduleResponse,
  CupStandingsResponse,
  CupTiedEntryDto,
  CupWalkoverReason,
  Season,
  formatCupStageLabel,
} from '../../core/models/season.model';
import { SpodaIconComponent } from '../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../shared/components/team-crest/team-crest.component';
import { PlayerAvatarComponent } from '../../shared/components/player-avatar/player-avatar.component';
import { MilestoneConfettiModalComponent } from '../../shared/components/milestone-confetti-modal/milestone-confetti-modal.component';
import { CupChampionBannerComponent } from '../../shared/components/cup-champion-banner/cup-champion-banner.component';
import { CupFormModalComponent } from '../league-seasons/components/cup-form-modal.component';
import { SeasonFormModalComponent } from '../../shared/components/season-form-modal/season-form-modal.component';

@Component({
  selector: 'app-season',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    StatsComponent,
    TeamStatsComponent,
    QRCodeComponent,
    PlayerProfileModalComponent,
    MatchBannerComponent,
    SeasonMatchesPanelComponent,
    SeasonTablePanelComponent,
    SeasonBumpChartComponent,
    SeasonMatchFormModalComponent,
    SeasonMilestonesPanelComponent,
    CupStandingsPanelComponent,
    CupBracketPanelComponent,
    CupTieResolutionModalComponent,
    CupLiveDrawPanelComponent,
    SpodaIconComponent,
    TeamCrestComponent,
    PlayerAvatarComponent,
    MilestoneConfettiModalComponent,
    CupChampionBannerComponent,
    CupFormModalComponent,
    SeasonFormModalComponent,
  ],
  templateUrl: './season.component.html',
  styleUrls: ['./season.component.scss'],
})
export class SeasonComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private matchService = inject(MatchService);
  private seasonService = inject(SeasonService);
  private leagueService = inject(LeagueService);
  private adminService = inject(AdminService);
  private liveService = inject(LiveService);
  public commonService = inject(CommonService);
  private headerService = inject(HeaderService);
  public authService = inject(AuthService);
  public i18n = inject(I18nService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);

  private liveSubscription?: Subscription;
  private readonly seenMilestonesStorageKey = 'spoda_seen_milestones';
  private readonly seenMilestoneIds = new Set<string>(this.loadSeenMilestoneIds());
  private readonly seenCupChampionsStorageKey = 'spoda_seen_cup_champions';
  private readonly seenCupChampionKeys = new Set<string>(this.loadSeenCupChampionKeys());
  private milestoneQueue: MilestoneEvent[][] = [];
  private hasAppliedInitialCupTab = false;
  private cupTieModalDismissed = false;
  private pendingAutoSwitchToBracket = false;
  private liveDrawCountdownTimer: ReturnType<typeof setInterval> | null = null;
  readonly maxCommentLength = 100;

  seasonId = signal<string | null>(null);
  season = signal<any>(null);
  league = signal<League | null>(null);
  matches = signal<any[]>([]);
  allPlayers = signal<any[]>([]);
  allTeams = signal<any[]>([]);
  tableData = signal<any[]>([]);
  leagueTeamAliases = signal<Record<string, string>>({});

  activeTab = signal<
    'all' | 'matches' | 'table' | 'groups' | 'bracket' | 'draw' | 'stats' | 'milestones'
  >('all');
  activeMatchweek = signal<number>(1);
  isReadOnly = signal<boolean>(false);
  liveError = signal<string | null>(null);
  statsRefreshTrigger = signal(0);
  showAllAdvancedStats = signal(false);

  teamsMap = computed(() => new Map<string, any>(this.allTeams().map((t) => [t.id, t])));
  allPlayersImageMap = computed(() => {
    const map = new Map<string, string>();
    for (const p of this.allPlayers()) {
      if (p?.id && p?.imageUrl) map.set(p.id, p.imageUrl);
    }
    for (const row of this.tableData()) {
      if (row?.playerId && row?.imageUrl && !map.has(row.playerId)) {
        map.set(row.playerId, row.imageUrl);
      }
    }
    return map;
  });
  playersAliasMap = computed(
    () => new Map<string, string>(this.allPlayers().map((p) => [p.id, p.alias])),
  );
  liveMatchesByGroupFixtureId = computed(() => {
    const map = new Map<string, any>();
    for (const m of this.matches()) {
      if (!m.finished && m.cupFixtureId && !map.has(m.cupFixtureId)) {
        map.set(m.cupFixtureId, m);
      }
    }
    return map;
  });
  liveMatchesByBracketKey = computed(() => {
    const map = new Map<string, any>();
    for (const m of this.matches()) {
      if (!m.finished && m.cupTieId) {
        const key = `${m.cupTieId}:${m.legNumber ?? 1}`;
        if (!map.has(key)) {
          map.set(key, m);
        }
      }
    }
    return map;
  });
  tablePanel = viewChild(SeasonTablePanelComponent);
  seasonTabsBar = viewChild<ElementRef<HTMLElement>>('seasonTabsBar');
  tabsCanScrollLeft = signal(false);
  tabsCanScrollRight = signal(false);
  seasonLogoFailed = signal(false);
  seasonLogoProxy = signal(false);

  showMatchForm = signal(false);
  editingMatch = signal<any | null>(null);
  cupMatchContext = signal<CupMatchLaunchContext | null>(null);
  liveCupStandings = signal<CupStandingsResponse | null>(null);
  liveCupBracket = signal<CupBracketResponse | null>(null);
  liveCupDraw = signal<CupDrawStateDto | null>(null);
  liveDrawCountdown = signal<number | null>(null);
  cupSchedule = signal<CupScheduleResponse | null>(null);
  showCupTieModal = signal(false);

  showQrModal = signal(false);
  showRulesPopover = signal(false);
  showSeasonDetailsModal = signal(false);
  showSeasonActionsMenu = signal(false);
  editorCandidates = signal<EditorCandidate[]>([]);
  private loadedEditorCandidatesLeagueId: string | null = null;
  private editorCandidatesLoading = false;
  showCupEditModal = signal(false);
  showSeasonEditModal = signal(false);
  deletingSeason = signal(false);
  isSeasonLoading = signal(true);
  selectedProfilePlayerId = signal<string | null>(null);
  viewingMatch = signal<any | null>(null);
  modalCommentText = signal('');
  activeTooltip = signal<string | null>(null);
  linkCopied = signal(false);
  activeMilestones = signal<MilestoneEvent[]>([]);
  showCupChampionOverlay = signal(false);
  finishingCup = signal(false);
  scheduleWalkoverTarget = signal<
    | { kind: 'GROUP'; fixture: CupGroupFixtureDto }
    | { kind: 'BRACKET'; fixture: CupBracketFixtureDto }
    | null
  >(null);
  scheduleWalkoverWinnerSide = signal<'HOME' | 'AWAY'>('HOME');
  scheduleWalkoverReason = signal<CupWalkoverReason>('WALKOVER');
  scheduleWalkoverNote = signal<string>('');
  submittingScheduleWalkover = signal<boolean>(false);

  permissions = signal<SeasonPermissions>({
    canManageLeague: false,
    canEditMatches: false,
    canComment: false,
  });

  isSeasonFinished = computed(() => this.season()?.status === 'FINISHED');
  canManage = computed(() => !this.isReadOnly() && this.permissions().canManageLeague);
  canEdit = computed(() => !this.isReadOnly() && this.permissions().canEditMatches);
  cupChampionDisplayName = computed(
    () => this.liveCupBracket()?.championName || this.season()?.cupChampionName || null,
  );
  cupPlayerChampionAlias = computed(
    () =>
      this.liveCupBracket()?.cupPlayerChampionAlias ||
      this.season()?.cupPlayerChampionAlias ||
      null,
  );
  isClubTeamsCup = computed(
    () => this.isCup() && this.season()?.cupConfig?.bracketMode === 'CLUB_TEAMS',
  );
  isParticipantsCup = computed(
    () => this.isCup() && this.season()?.cupConfig?.bracketMode === 'PARTICIPANTS',
  );
  canComment = computed(
    () => !this.isReadOnly() && !this.isSeasonFinished() && this.permissions().canComment,
  );
  showCupGroupsTab = computed(() => {
    const s = this.season();
    if (!s || s.competitionType !== 'CUP') return false;
    const stage = s.cupConfig?.stageStructure;
    return stage === 'GROUPS_PLUS_BRACKET' || stage === 'SWISS_PLUS_BRACKET';
  });
  isSwissCup = computed(() => this.season()?.cupConfig?.stageStructure === 'SWISS_PLUS_BRACKET');
  showCupBracketTab = computed(() => this.season()?.competitionType === 'CUP');
  showPlayerTable = computed(() => {
    const s = this.season();
    if (!s || s.competitionType !== 'CUP') return true;
    return s.cupConfig?.bracketMode === 'CLUB_TEAMS';
  });
  hasCupBracket = computed(() =>
    Boolean(
      this.liveCupBracket()?.hasBracket ||
      this.season()?.cupConfig?.cupBracketSlots?.length ||
      (this.cupSchedule() &&
        !this.cupSchedule()!.projected &&
        (this.cupSchedule()!.bracketFixtures?.length ?? 0) > 0),
    ),
  );
  isCup = computed(() => this.season()?.competitionType === 'CUP');
  cupDrawStatus = computed<'PENDING' | 'IN_PROGRESS' | 'COMPLETED'>(() => {
    const raw = this.liveCupDraw()?.drawStatus ?? this.season()?.cupConfig?.drawStatus;
    if (raw === 'PENDING' || raw === 'IN_PROGRESS') return raw;
    return 'COMPLETED';
  });
  isLiveDrawHoldActive = computed(() => this.liveDrawCountdown() !== null);
  isCupDrawLocked = computed(() => this.isCup() && this.cupDrawStatus() !== 'COMPLETED');
  showCupDrawTab = computed(() => {
    if (!this.isCup()) return false;
    if (this.season()?.cupConfig?.stageStructure === 'SWISS_PLUS_BRACKET') return false;
    return this.isCupDrawLocked() || this.isLiveDrawHoldActive();
  });
  hasPlayedCupActivity = computed(
    () =>
      this.matches().length > 0 ||
      Boolean(this.season()?.hasPlayedMatches) ||
      this.cupMaxPlayedSeq() > 0,
  );
  finishedMatchesCount = computed(() => this.matches().filter((m) => m.finished).length);
  effectiveMatchFormat = computed<LeagueMatchFormat>(() => {
    const s = this.season();
    if (s?.competitionType === 'CUP') {
      return s.cupConfig?.matchFormat ?? s.matchFormat ?? 'TWO_VS_TWO';
    }
    return s?.matchFormat ?? 'TWO_VS_TWO';
  });

  dailyMatchesUsagePercent = computed(() => {
    const max = this.league()?.maxMatchesPerDay;
    if (!max || max <= 0) return 0;
    const today = this.league()?.todayMatchesCount ?? 0;
    return Math.round((today / max) * 100);
  });

  isDailyMatchLimitNear = computed(() => this.dailyMatchesUsagePercent() >= 80);

  seasonEditorsNames = computed(() => {
    const ids: string[] = this.season()?.editorUserIds ?? [];
    if (ids.length === 0) return [];
    const candidates = this.editorCandidates();
    return ids
      .map((id) => candidates.find((c) => c.id === id)?.name)
      .filter((n): n is string => Boolean(n));
  });

  cupStructureLabel = computed(() => {
    const stage = this.season()?.cupConfig?.stageStructure;
    if (stage === 'GROUPS_PLUS_BRACKET') {
      return this.i18n.pick('Faza grupowa + Drabinka pucharowa', 'Group Stage + Knockout Bracket');
    }
    if (stage === 'SWISS_PLUS_BRACKET') {
      return this.i18n.pick(
        'Faza ligowa (Swiss) + Drabinka pucharowa',
        'League Phase (Swiss) + Knockout Bracket',
      );
    }
    return this.i18n.pick('Tylko drabinka pucharowa', 'Knockout Bracket only');
  });

  cupTieBreakerLabel = computed(() => {
    const tb = this.season()?.cupConfig?.groupTieBreaker;
    if (tb === 'FIFA_GD_FIRST') {
      return this.i18n.pick(
        'Bilans bramek (FIFA) przed meczami bezpośrednimi',
        'Goal difference (FIFA) before H2H',
      );
    }
    return this.i18n.pick(
      'Mecze bezpośrednie (UEFA H2H) przed bilansem bramek',
      'Head-to-head (UEFA H2H) before goal difference',
    );
  });

  tableSortMethodLabel = computed(() => {
    const sortBy = this.isCup()
      ? this.season()?.cupConfig?.playerTableSortBy
      : this.season()?.tableSortBy;
    if (sortBy === 'ELO') return this.i18n.pick('Ranking ELO', 'ELO Rating');
    if (sortBy === 'POINTS') return this.i18n.pick('Suma punktów (PKT)', 'Total points (PTS)');
    return this.i18n.pick('Współczynnik punktów na mecz (WSP.W)', 'Points per match (WIN RATIO)');
  });
  nextScheduleFixtureKey = computed(() => {
    const nf = this.cupSchedule()?.nextFixture;
    if (!nf) return null;
    if (nf.phase === 'GROUPS') return nf.fixtureId ?? null;
    return nf.slotId ? `${nf.slotId}:${nf.legNumber ?? 1}` : null;
  });
  allGroupMatchesCompleted = computed(() => {
    const sched = this.cupSchedule();
    if (!sched) return false;
    if (sched.stageStructure === 'BRACKET_ONLY') return true;
    const fixtures = sched.groupFixtures ?? [];
    if (fixtures.length === 0) {
      return sched.phase === 'KNOCKOUT' || this.hasCupBracket();
    }
    return fixtures.every(
      (gf) =>
        (gf.status === 'PLAYED' || gf.status === 'WALKOVER') &&
        !this.findLiveMatchForGroupFixture(gf.fixtureId),
    );
  });
  pendingTieBreakEntries = computed<CupTiedEntryDto[]>(() => {
    const sched = this.cupSchedule();
    if (!sched) return [];
    if (sched.pendingTieBreakEntries?.length) return sched.pendingTieBreakEntries;
    return sched.tiedEntries ?? [];
  });
  selectableGroupFixtures = computed<CupGroupFixtureDto[]>(() =>
    (this.cupSchedule()?.groupFixtures ?? []).filter(
      (f) =>
        f.status === 'SCHEDULED' &&
        Boolean(f.homeEntryId && f.awayEntryId) &&
        !this.findLiveMatchForGroupFixture(f.fixtureId),
    ),
  );
  selectableBracketFixtures = computed<CupBracketFixtureDto[]>(() =>
    (this.cupSchedule()?.bracketFixtures ?? []).filter(
      (f) =>
        !f.projected &&
        f.status === 'SCHEDULED' &&
        Boolean(f.homeEntryId && f.awayEntryId) &&
        !this.findLiveMatchForBracketFixture(f),
    ),
  );
  otherSelectableFixtures = computed(() => {
    if (!this.isParticipantsCup()) return [];
    const sched = this.cupSchedule();
    if (!sched) return [];
    const nextKey = this.nextScheduleFixtureKey();
    if (sched.phase === 'GROUPS') {
      return this.selectableGroupFixtures()
        .filter((gf) => gf.fixtureId !== nextKey)
        .map((gf) => ({
          key: gf.fixtureId,
          label: this.formatGroupFixtureOption(gf),
        }));
    }
    return this.selectableBracketFixtures()
      .filter((bf) => bf.fixtureKey !== nextKey)
      .map((bf) => ({
        key: bf.fixtureKey,
        label: this.formatBracketFixtureOption(bf),
      }));
  });
  hasPlayableCupMatch = computed(() => {
    if (!this.isCup() || this.isCupDrawLocked()) return false;
    const sched = this.cupSchedule();
    if (!sched) return false;
    if (sched.nextFixture) return true;
    if (this.otherSelectableFixtures().length > 0) return true;
    return sched.stageStructure === 'SWISS_PLUS_BRACKET' && sched.phase !== 'KNOCKOUT';
  });
  projectedBracketRounds = computed(() => {
    const sched = this.cupSchedule();
    if (!sched?.projected || !sched.bracketFixtures?.length) return [];
    const byRound = new Map<
      string,
      { round: string; roundOrder: number; twoLegged: boolean; slots: CupBracketFixtureDto[] }
    >();
    const seenSlots = new Set<string>();
    for (const bf of sched.bracketFixtures) {
      if (seenSlots.has(bf.slotId)) continue;
      seenSlots.add(bf.slotId);
      let entry = byRound.get(bf.round);
      if (!entry) {
        entry = {
          round: bf.round,
          roundOrder: bf.roundOrder,
          twoLegged: bf.twoLegged,
          slots: [],
        };
        byRound.set(bf.round, entry);
      }
      entry.slots.push(bf);
    }
    return Array.from(byRound.values())
      .sort((a, b) => a.roundOrder - b.roundOrder)
      .map((r) => ({
        ...r,
        label: formatCupStageLabel(r.round, this.i18n.lang() === 'pl'),
        slots: [...r.slots].sort((a, b) => a.slotIndex - b.slotIndex),
      }));
  });

  cupMaxPlayedSeq = computed<number>(() => {
    const sched = this.cupSchedule();
    if (!sched) return 0;
    let max = 0;
    for (const gf of sched.groupFixtures ?? []) {
      if (gf.playedSeq != null && gf.playedSeq > max) max = gf.playedSeq;
    }
    for (const bf of sched.bracketFixtures ?? []) {
      if (!bf.projected && bf.playedSeq != null && bf.playedSeq > max) max = bf.playedSeq;
    }
    return max;
  });

  lastCupMatchId = computed<string | null>(() => {
    const sched = this.cupSchedule();
    const maxSeq = this.cupMaxPlayedSeq();
    if (!sched || maxSeq <= 0) return null;

    for (const gf of sched.groupFixtures ?? []) {
      if (gf.playedSeq === maxSeq) {
        return gf.status === 'PLAYED' ? (gf.matchId ?? null) : null;
      }
    }

    const matchingBracket = (sched.bracketFixtures ?? []).filter(
      (bf) => !bf.projected && bf.playedSeq === maxSeq,
    );
    if (matchingBracket.length === 0) return null;
    if (matchingBracket.some((bf) => bf.status === 'WALKOVER')) return null;

    const playedLegs = matchingBracket
      .filter((bf) => bf.status === 'PLAYED' && bf.matchId)
      .sort((a, b) => (b.legNumber ?? 1) - (a.legNumber ?? 1));
    return playedLegs[0]?.matchId ?? null;
  });

  liveUrl = computed(() => {
    const code = this.season()?.liveCode;
    return code ? `${window.location.origin}/live/${code}` : '';
  });

  maxAllowedMatchweek = computed(() => {
    const m = this.matches();
    return m.length === 0 ? 1 : Math.max(...m.map((match) => match.matchweek)) + 1;
  });

  private isCompactViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth < 960;
  }

  constructor() {
    effect(() => {
      const currentSeason = this.season();
      const readOnly = this.isReadOnly();
      if (currentSeason) {
        this.headerService.setState({
          title: currentSeason.name,
          backText: readOnly ? undefined : this.i18n.pick('Liga', 'League'),
          backLink: readOnly ? null : ['/league', currentSeason.leagueId],
          isReadOnly: readOnly,
        });
      }
    });

    effect(() => {
      this.season()?.logoUrl;
      this.season()?.image;
      this.seasonLogoFailed.set(false);
      this.seasonLogoProxy.set(false);
    });

    effect(() => {
      if (!this.showPlayerTable() && this.activeTab() === 'table') {
        this.activeTab.set(this.isCompactViewport() ? 'matches' : 'all');
      }
      if (!this.showCupDrawTab() && this.activeTab() === 'draw') {
        if (this.showCupGroupsTab()) {
          this.activeTab.set('groups');
        } else if (this.showCupBracketTab()) {
          this.activeTab.set('bracket');
        } else {
          this.activeTab.set(this.isCompactViewport() ? 'matches' : 'all');
        }
      }
    });

    effect((onCleanup) => {
      const el = this.seasonTabsBar()?.nativeElement;
      this.showPlayerTable();
      this.showCupDrawTab();
      this.showCupGroupsTab();
      this.showCupBracketTab();
      this.i18n.lang();
      if (!el) return;
      queueMicrotask(() => this.updateTabsScrollState());
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => this.updateTabsScrollState());
        ro.observe(el);
        onCleanup(() => ro.disconnect());
      }
    });

    effect(() => {
      const s = this.season();
      if (!this.isReadOnly() && this.canManage() && (s?.editorUserIds?.length ?? 0) > 0) {
        this.ensureEditorCandidatesLoaded();
      }
    });
  }

  ngOnInit() {
    const codeParam = this.route.snapshot.paramMap.get('code');
    const id = this.route.snapshot.paramMap.get('id');
    if (this.isCompactViewport()) {
      this.activeTab.set('matches');
    }
    if (codeParam) {
      this.isReadOnly.set(true);
      this.headerService.setState({
        title: this.i18n.pick('Tryb na żywo', 'Live Mode'),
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
      }
      this.loadSeasonData(id);
      this.adminService
        .getTeams(true)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((t) => this.allTeams.set(t));
    }
  }

  ngOnDestroy() {
    this.liveSubscription?.unsubscribe();
    this.clearLiveDrawCompletionHold();
    this.clearCommentHighlight();
    this.clearCommentTooltip();
  }

  @HostListener('window:resize')
  onWindowResize() {
    this.clearCommentTooltip();
    if (this.isCompactViewport() && this.activeTab() === 'all') {
      this.activeTab.set('matches');
    }
  }

  @HostListener('document:click')
  onDocumentClick() {
    this.activeTooltip.set(null);
    this.clearCommentTooltip();
    if (this.showSeasonActionsMenu()) {
      this.showSeasonActionsMenu.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.showSeasonActionsMenu()) {
      this.showSeasonActionsMenu.set(false);
    } else if (this.showCupChampionOverlay()) {
      this.onCupChampionOverlayClosed();
    } else if (this.activeMilestones().length > 0) {
      this.closeMilestoneModal();
    } else if (this.selectedProfilePlayerId()) {
      this.selectedProfilePlayerId.set(null);
    } else if (this.showRulesPopover()) {
      this.showRulesPopover.set(false);
    } else if (this.showQrModal()) {
      this.showQrModal.set(false);
    } else if (this.showCupEditModal()) {
      this.showCupEditModal.set(false);
    } else if (this.showSeasonDetailsModal()) {
      this.showSeasonDetailsModal.set(false);
    } else if (this.viewingMatch()) {
      this.closeMatchDetails();
    }
  }

  getFullTeamDetails(teamId: string, fallbackName: string) {
    if (!teamId) return { name: fallbackName, alias: null };
    const team = this.teamsMap().get(teamId);
    const leagueAlias = this.leagueTeamAliases()[teamId];
    return {
      name: this.i18n.resolveTeamName(team, null, fallbackName),
      alias: leagueAlias || team?.alias || null,
    };
  }

  private loadPublicData(code: string) {
    this.liveError.set(null);
    this.showAllAdvancedStats.set(false);
    this.liveService
      .getLiveResults(code)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.applyLiveUpdate(res);
          this.liveSubscription?.unsubscribe();
          this.liveSubscription = this.liveService
            .streamLiveResults(code)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: (streamRes) => this.applyLiveUpdate(streamRes),
              error: (err) => console.error('Błąd strumienia read only:', err),
            });
        },
        error: () => {
          this.isSeasonLoading.set(false);
          this.liveError.set('NOT_FOUND');
        },
      });
  }

  private applyLiveUpdate(res: any) {
    const wasDrawLocked = this.isCupDrawLocked();
    this.season.set(res.season);
    this.seasonId.set(res.season.id);
    const sorted = [...(res.matches ?? [])].sort(
      (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    this.matches.set(sorted);
    if (sorted.length > 0) this.activeMatchweek.set(sorted[0].matchweek);
    this.tableData.set(res.table);
    this.liveCupStandings.set(res?.cupStandings ?? null);
    this.liveCupBracket.set(res?.cupBracket ?? null);
    this.liveCupDraw.set(res?.cupDraw ?? null);
    this.cupSchedule.set(res?.cupSchedule ?? null);
    if (res?.cupSchedule && !this.hasAppliedInitialCupTab) {
      this.applyDefaultCupTab(res.cupSchedule);
    } else if (!res?.cupSchedule && this.isCompactViewport() && this.activeTab() === 'all') {
      this.activeTab.set('matches');
    } else if (
      wasDrawLocked &&
      !this.isCupDrawLocked() &&
      (this.activeTab() === 'draw' || this.activeTab() === 'all')
    ) {
      this.startLiveDrawCompletionHold();
    } else if (this.isCupDrawLocked()) {
      this.clearLiveDrawCompletionHold();
    }
    this.isSeasonLoading.set(false);
    this.statsRefreshTrigger.update((v) => v + 1);
    if (res?.season?.id && res?.cupBracket?.championEntryId) {
      this.maybeTriggerCupChampionOverlay(res.season.id, res.cupBracket);
    }
    if (Array.isArray(res?.recentMilestones) && res.recentMilestones.length > 0) {
      this.enqueueMilestones(res.recentMilestones);
    }
  }

  loadSeasonData(id: string) {
    this.isSeasonLoading.set(true);
    this.clearLiveDrawCompletionHold();
    this.hasAppliedInitialCupTab = false;
    this.cupTieModalDismissed = false;
    this.showAllAdvancedStats.set(false);
    this.seasonService
      .getPermissions(id, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((p) => this.permissions.set(p));

    let loadedLeagueMetaId: string | null = null;
    const loadLeagueMeta = (leagueId?: string | null) => {
      if (!leagueId || loadedLeagueMetaId === leagueId) return;
      loadedLeagueMetaId = leagueId;
      this.leagueService
        .getLeagueById(leagueId, true)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((l) => this.league.set(l));
      this.adminService
        .getPlayers(leagueId, true)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((p) => this.allPlayers.set(p));
      this.leagueService
        .getLeagueTeamAliases(leagueId, true)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((map) => this.leagueTeamAliases.set(map || {}));
    };

    const navSeason = this.season();
    const hasPrefetchedSeason = Boolean(navSeason?.id === id && navSeason?.leagueId);
    if (hasPrefetchedSeason) {
      loadLeagueMeta(navSeason!.leagueId);
    }

    let seasonDone = hasPrefetchedSeason;
    let dataDone = false;
    const tryFinishLoading = () => {
      if (seasonDone && dataDone) {
        this.isSeasonLoading.set(false);
      }
    };

    this.seasonService
      .getSeasonById(id, hasPrefetchedSeason)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((season) => {
        if (season) {
          this.season.set(season);
          if (season.competitionType === 'CUP') {
            if (
              season.cupConfig?.drawStatus === 'PENDING' ||
              season.cupConfig?.drawStatus === 'IN_PROGRESS'
            ) {
              this.hasAppliedInitialCupTab = true;
              this.activeTab.set('draw');
            }
            this.refreshCupSchedule(id, true);
            this.refreshCupBracket(id, false);
          } else {
            this.cupSchedule.set(null);
            this.liveCupBracket.set(null);
            if (this.isCompactViewport() && this.activeTab() === 'all') {
              this.activeTab.set('matches');
            }
          }
          loadLeagueMeta(season.leagueId);
        }
        seasonDone = true;
        tryFinishLoading();
      });

    forkJoin({
      matches: this.matchService.getMatchesBySeason(id).pipe(catchError(() => of([]))),
      table: this.seasonService.getSeasonTable(id).pipe(catchError(() => of([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ matches, table }) => {
        const sorted = (matches || []).sort(
          (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
        this.matches.set(sorted);
        if (sorted.length > 0) this.activeMatchweek.set(sorted[0].matchweek);
        this.tableData.set(table || []);
        dataDone = true;
        tryFinishLoading();
      });
  }

  private applyDefaultCupTab(schedule: CupScheduleResponse) {
    if (this.hasAppliedInitialCupTab) return;
    this.hasAppliedInitialCupTab = true;
    if (this.isCupDrawLocked()) {
      this.activeTab.set('draw');
      return;
    }
    if (schedule.phase === 'GROUPS' && this.showCupGroupsTab()) {
      this.activeTab.set('groups');
    } else if (this.showCupBracketTab()) {
      this.activeTab.set('bracket');
    } else if (this.isCompactViewport() && this.activeTab() === 'all') {
      this.activeTab.set('matches');
    }
  }

  refreshCupSchedule(seasonId: string, applyDefaultTab = false) {
    if (this.isReadOnly()) {
      const code = this.season()?.liveCode;
      if (!code) return;
      this.liveService
        .getLiveCupSchedule(code)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (sched) => {
            this.cupSchedule.set(sched);
            if (applyDefaultTab) this.applyDefaultCupTab(sched);
          },
          error: () => {},
        });
      return;
    }

    this.seasonService
      .getCupSchedule(seasonId, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sched) => {
          this.cupSchedule.set(sched);
          if (applyDefaultTab) {
            this.applyDefaultCupTab(sched);
          }
          const pendingTies = sched.pendingTieBreakEntries?.length
            ? sched.pendingTieBreakEntries
            : (sched.tiedEntries ?? []);
          const groupsCompleted = this.allGroupMatchesCompleted();
          const transitionedToBracket =
            !sched.projected &&
            (sched.phase === 'KNOCKOUT' || (sched.bracketFixtures?.length ?? 0) > 0);

          if (this.pendingAutoSwitchToBracket) {
            if (sched.requiresTieResolution && pendingTies.length > 0 && groupsCompleted) {
              this.pendingAutoSwitchToBracket = false;
              this.cupTieModalDismissed = false;
              if (this.canEdit() && !this.isSeasonFinished()) {
                this.showCupTieModal.set(true);
              }
              this.toast.show(
                this.i18n.pick(
                  'Faza grupowa zakończona — wykryto remis na granicy awansu. Rozstrzygnij kolejność.',
                  'Group stage finished — tie detected on qualification cutoff. Resolve order.',
                ),
              );
              return;
            }
            if (transitionedToBracket) {
              this.pendingAutoSwitchToBracket = false;
              this.activeTab.set('bracket');
              this.toast.show(
                this.i18n.pick(
                  'Faza grupowa zakończona — wygenerowano drabinkę!',
                  'Group stage finished — bracket generated!',
                ),
              );
              return;
            }
            this.pendingAutoSwitchToBracket = false;
          }

          if (
            sched.requiresTieResolution &&
            pendingTies.length > 0 &&
            groupsCompleted &&
            this.canEdit() &&
            !this.isSeasonFinished() &&
            !this.cupTieModalDismissed
          ) {
            this.showCupTieModal.set(true);
          }
        },
        error: (err) => console.error('Błąd pobierania terminarza pucharu:', err),
      });
  }

  private refreshMatchesAndTableSilently(seasonId: string, scrollMatchId?: string | null) {
    this.matchService
      .getMatchesBySeason(seasonId, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((m) => {
        const sorted = m.sort(
          (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
        this.matches.set(sorted);
        if (scrollMatchId !== undefined) {
          const targetId = scrollMatchId || sorted[0]?.id;
          if (targetId) {
            setTimeout(() => {
              const el = document.querySelector(`[data-match-id="${targetId}"]`);
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
            }, 90);
          }
        }
      });
    this.seasonService
      .getSeasonTable(seasonId, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (table) => this.tableData.set(table),
        error: (err) => console.error('Błąd cichego odświeżenia tabeli:', err),
      });
  }

  setActiveTab(
    tab: 'all' | 'matches' | 'table' | 'groups' | 'bracket' | 'draw' | 'stats' | 'milestones',
  ) {
    if (
      tab === 'bracket' &&
      this.showCupGroupsTab() &&
      !this.allGroupMatchesCompleted() &&
      !this.hasCupBracket()
    ) {
      return;
    }
    if (tab === 'all' && this.isCompactViewport()) {
      tab = 'matches';
    }
    if (tab !== 'draw') {
      this.clearLiveDrawCompletionHold();
    }
    this.hasAppliedInitialCupTab = true;
    this.activeTab.set(tab);
    queueMicrotask(() => {
      const bar = this.seasonTabsBar()?.nativeElement;
      const activeBtn = bar?.querySelector('.season-tab-btn.active') as HTMLElement | null;
      activeBtn?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      this.updateTabsScrollState();
    });
  }

  updateTabsScrollState() {
    const el = this.seasonTabsBar()?.nativeElement;
    if (!el) {
      this.tabsCanScrollLeft.set(false);
      this.tabsCanScrollRight.set(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    this.tabsCanScrollLeft.set(el.scrollLeft > 4);
    this.tabsCanScrollRight.set(maxScroll - el.scrollLeft > 4);
  }

  scrollTabs(direction: -1 | 1) {
    const el = this.seasonTabsBar()?.nativeElement;
    if (!el) return;
    const step = Math.max(140, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  }

  onCupDrawChanged(state: CupDrawStateDto) {
    const wasDrawLocked = this.isCupDrawLocked();
    this.liveCupDraw.set(state);
    if (state.drawStatus === 'COMPLETED') {
      if (wasDrawLocked && (this.activeTab() === 'draw' || this.activeTab() === 'all')) {
        this.startLiveDrawCompletionHold();
      }
    } else {
      this.clearLiveDrawCompletionHold();
    }
    const sid = this.seasonId();
    if (sid) {
      this.seasonService
        .getSeasonById(sid)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((s) => this.season.set(s));
      if (state.drawStatus === 'COMPLETED') {
        this.refreshCupSchedule(sid);
        this.refreshCupBracket(sid, false);
      }
    }
    this.statsRefreshTrigger.update((v) => v + 1);
  }

  private startLiveDrawCompletionHold() {
    this.clearLiveDrawCompletionHold();
    this.liveDrawCountdown.set(15);
    this.liveDrawCountdownTimer = setInterval(() => {
      const current = this.liveDrawCountdown();
      if (current === null) {
        this.clearLiveDrawCompletionHold();
        return;
      }
      const next = current - 1;
      if (next <= 0) {
        this.goToTournamentAfterDraw();
      } else {
        this.liveDrawCountdown.set(next);
      }
    }, 1000);
  }

  private clearLiveDrawCompletionHold() {
    if (this.liveDrawCountdownTimer) {
      clearInterval(this.liveDrawCountdownTimer);
      this.liveDrawCountdownTimer = null;
    }
    if (this.liveDrawCountdown() !== null) {
      this.liveDrawCountdown.set(null);
    }
  }

  private goToTournamentAfterDraw() {
    this.clearLiveDrawCompletionHold();
    if (this.showCupGroupsTab()) {
      this.setActiveTab('groups');
    } else if (this.showCupBracketTab()) {
      this.setActiveTab('bracket');
    }
  }

  onCupSeasonUpdated(updatedSeason: any) {
    if (updatedSeason) {
      this.season.set(updatedSeason);
      if (updatedSeason.id && updatedSeason.competitionType === 'CUP') {
        this.refreshCupSchedule(updatedSeason.id);
      }
      this.statsRefreshTrigger.update((v) => v + 1);
    }
  }

  onCupBracketChanged() {
    const sid = this.seasonId();
    if (sid) {
      this.seasonService
        .getSeasonById(sid)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((s) => this.season.set(s));
      this.refreshMatchesAndTableSilently(sid);
      if (this.season()?.competitionType === 'CUP') {
        this.refreshCupSchedule(sid);
        this.refreshCupBracket(sid, true);
      }
    }
    this.statsRefreshTrigger.update((v) => v + 1);
  }

  openCupTieResolutionModal() {
    if (!this.allGroupMatchesCompleted() || this.pendingTieBreakEntries().length === 0) return;
    this.cupTieModalDismissed = false;
    this.showCupTieModal.set(true);
  }

  closeCupTieResolutionModal() {
    this.cupTieModalDismissed = true;
    this.showCupTieModal.set(false);
  }

  onCupTieResolved(res: CupBracketResponse) {
    this.showCupTieModal.set(false);
    this.cupTieModalDismissed = false;
    this.liveCupBracket.set(res);
    this.onCupBracketChanged();
    this.activeTab.set('bracket');
    this.toast.show(
      this.i18n.pick(
        'Rozstrzygnięto remis i wygenerowano drabinkę.',
        'Tie resolved and bracket generated.',
      ),
    );
  }

  onPlayBracketSlotMatch(ctx: CupMatchLaunchContext) {
    if (this.isCupDrawLocked()) {
      this.toast.show(
        this.i18n.pick(
          'Zakończ losowanie LIVE przed rozpoczęciem meczów.',
          'Complete the LIVE draw before starting matches.',
        ),
        'error',
      );
      return;
    }
    if (ctx.existingMatchId) {
      const existing = this.matches().find((m) => m.id === ctx.existingMatchId);
      if (existing && !existing.finished) {
        this.cupMatchContext.set(ctx);
        this.editMatch(existing);
        return;
      }
    }
    const l = this.league();
    if (l?.maxMatchesPerDay && (l.todayMatchesCount ?? 0) >= l.maxMatchesPerDay) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto dzienny limit ${l.maxMatchesPerDay} meczów w tej lidze.`,
          `Reached daily limit of ${l.maxMatchesPerDay} matches in this league.`,
        ),
        'error',
      );
      return;
    }
    this.editingMatch.set(null);
    this.cupMatchContext.set(ctx);
    this.showMatchForm.set(true);
  }

  codeCopied = signal(false);

  copyLiveLink() {
    navigator.clipboard.writeText(this.liveUrl()).then(() => {
      this.linkCopied.set(true);
      if (this.commonService.shouldShowCopyToast()) {
        this.toast.show(
          this.i18n.pick('Skopiowano link do śledzenia na żywo', 'Live tracking link copied'),
        );
      }
      setTimeout(() => this.linkCopied.set(false), 2000);
    });
  }

  copyLiveCode() {
    const code = this.season()?.liveCode;
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      this.codeCopied.set(true);
      if (this.commonService.shouldShowCopyToast()) {
        this.toast.show(`${this.i18n.pick('Skopiowano kod:', 'Copied code:')} ${code}`);
      }
      setTimeout(() => this.codeCopied.set(false), 2000);
    });
  }

  async addNewMatch() {
    const l = this.league();
    if (l?.maxMatchesPerDay && (l.todayMatchesCount ?? 0) >= l.maxMatchesPerDay) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto dzienny limit ${l.maxMatchesPerDay} meczów w tej lidze.`,
          `Reached daily limit of ${l.maxMatchesPerDay} matches in this league.`,
        ),
        'error',
      );
      return;
    }

    if (this.isCup()) {
      if (this.isCupDrawLocked()) {
        this.toast.show(
          this.i18n.pick(
            'Zakończ losowanie LIVE przed rozpoczęciem meczów.',
            'Complete the LIVE draw before starting matches.',
          ),
          'error',
        );
        return;
      }
      const sched = this.cupSchedule();
      if (sched?.requiresTieResolution) {
        if (
          this.allGroupMatchesCompleted() &&
          this.pendingTieBreakEntries().length > 0 &&
          this.canEdit() &&
          !this.isSeasonFinished()
        ) {
          this.openCupTieResolutionModal();
        } else {
          this.toast.show(
            this.i18n.pick(
              'Wymagane ręczne rozstrzygnięcie remisu w grupach przed rozpoczęciem drabinki.',
              'Manual group tie resolution is required before starting the bracket.',
            ),
            'error',
          );
        }
        return;
      }

      const next = sched?.nextFixture;
      if (next) {
        this.launchCupMatchContext(this.buildLaunchContextFromNextFixture(next));
        return;
      }

      if (sched?.stageStructure === 'SWISS_PLUS_BRACKET' && sched.phase !== 'KNOCKOUT') {
        this.editingMatch.set(null);
        this.cupMatchContext.set({ stage: 'SWISS', cupStage: 'SWISS' });
        this.showMatchForm.set(true);
        return;
      }

      this.toast.show(
        this.i18n.pick(
          'Brak zaplanowanych meczów do rozegrania w terminarzu.',
          'No scheduled matches left to play in the schedule.',
        ),
      );
      return;
    }

    const week = this.activeMatchweek();
    const matchesInWeek = this.matches().filter((m) => m.matchweek === week);
    if (matchesInWeek.length > 0 && week < this.maxAllowedMatchweek()) {
      const lastDate = new Date(matchesInWeek[0].createdAt).toDateString();
      const todayDate = new Date().toDateString();
      if (lastDate !== todayDate) {
        const moveNext = await this.confirmDialog.confirm({
          title: this.i18n.pick('Nowy dzień rozgrywek', 'New matchday'),
          message: this.i18n.pick(
            `Poprzedni mecz w kolejce ${week} odbył się innego dnia. Czy przejść do kolejki ${week + 1}?`,
            `Previous match in matchweek ${week} was on a different day. Advance to matchweek ${week + 1}?`,
          ),
          confirmText: this.i18n.pick(
            `Przejdź do ${week + 1}. kolejki`,
            `Go to matchweek ${week + 1}`,
          ),
          cancelText: this.i18n.pick(`Zostań w ${week}.`, `Stay in ${week}`),
        });
        if (moveNext) {
          this.activeMatchweek.set(week + 1);
        }
      }
    }
    this.editingMatch.set(null);
    this.cupMatchContext.set(null);
    this.showMatchForm.set(true);
  }

  playScheduleGroupFixture(gf: CupGroupFixtureDto) {
    if (
      this.isCupDrawLocked() ||
      !this.canEdit() ||
      this.isSeasonFinished() ||
      gf.status !== 'SCHEDULED'
    )
      return;
    if (
      this.isClubTeamsCup() &&
      this.nextScheduleFixtureKey() !== gf.fixtureId &&
      !this.findLiveMatchForGroupFixture(gf.fixtureId)
    ) {
      return;
    }
    this.launchCupMatchContext(this.buildLaunchContextFromGroupFixture(gf));
  }

  playScheduleBracketFixture(bf: CupBracketFixtureDto) {
    if (
      this.isCupDrawLocked() ||
      !this.canEdit() ||
      this.isSeasonFinished() ||
      bf.projected ||
      bf.status !== 'SCHEDULED'
    )
      return;
    if (!bf.homeEntryId || !bf.awayEntryId) return;
    if (
      this.isClubTeamsCup() &&
      this.nextScheduleFixtureKey() !== bf.fixtureKey &&
      !this.findLiveMatchForBracketFixture(bf)
    ) {
      return;
    }
    this.launchCupMatchContext(this.buildLaunchContextFromBracketFixture(bf));
  }

  onOtherScheduleFixtureSelected(key: string) {
    if (!key || !this.isParticipantsCup()) return;
    if (this.cupSchedule()?.phase === 'GROUPS') {
      this.onOtherGroupFixtureSelected(key);
    } else {
      this.onOtherBracketFixtureSelected(key);
    }
  }

  onOtherGroupFixtureSelected(fixtureId: string) {
    if (!fixtureId) return;
    const gf = this.selectableGroupFixtures().find((f) => f.fixtureId === fixtureId);
    if (gf) this.playScheduleGroupFixture(gf);
  }

  onOtherBracketFixtureSelected(fixtureKey: string) {
    if (!fixtureKey) return;
    const bf = this.selectableBracketFixtures().find((f) => f.fixtureKey === fixtureKey);
    if (bf) this.playScheduleBracketFixture(bf);
  }

  private buildLaunchContextFromNextFixture(nf: CupNextFixtureDto): CupMatchLaunchContext {
    const legNum: 1 | 2 | null = nf.legNumber === 2 ? 2 : nf.legNumber === 1 ? 1 : null;
    return {
      fixtureId: nf.fixtureId ?? null,
      stage: nf.stage,
      groupId: nf.groupId ?? null,
      tieId: nf.tieId ?? null,
      legNumber: legNum,
      twoLegged: nf.twoLegged,
      homeEntry: nf.homeEntry ?? null,
      awayEntry: nf.awayEntry ?? null,
      cupStage: nf.stage,
      cupGroupId: nf.groupId ?? null,
      cupTieId: nf.tieId ?? null,
    };
  }

  private buildLaunchContextFromGroupFixture(gf: CupGroupFixtureDto): CupMatchLaunchContext {
    return {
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
    };
  }

  private buildLaunchContextFromBracketFixture(bf: CupBracketFixtureDto): CupMatchLaunchContext {
    const legNum: 1 | 2 | null = bf.legNumber === 2 ? 2 : bf.legNumber === 1 ? 1 : null;
    const tieId = bf.tieId || bf.slotId;
    return {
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
    };
  }

  private launchCupMatchContext(ctx: CupMatchLaunchContext) {
    const l = this.league();
    if (l?.maxMatchesPerDay && (l.todayMatchesCount ?? 0) >= l.maxMatchesPerDay) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto dzienny limit ${l.maxMatchesPerDay} meczów w tej lidze.`,
          `Reached daily limit of ${l.maxMatchesPerDay} matches in this league.`,
        ),
        'error',
      );
      return;
    }

    const liveMatch = this.findLiveMatchForLaunchContext(ctx);
    if (liveMatch) {
      this.cupMatchContext.set({ ...ctx, existingMatchId: liveMatch.id });
      this.editMatch(liveMatch);
      return;
    }

    this.editingMatch.set(null);
    this.cupMatchContext.set(ctx);
    this.showMatchForm.set(true);
  }

  private findLiveMatchForLaunchContext(ctx: CupMatchLaunchContext): any | null {
    const unfinished = this.matches().filter((m) => !m.finished);
    if (ctx.fixtureId) {
      return unfinished.find((m) => m.cupFixtureId === ctx.fixtureId) ?? null;
    }
    const tieId = ctx.tieId ?? ctx.cupTieId;
    if (tieId) {
      const targetLeg = ctx.legNumber ?? 1;
      return (
        unfinished.find((m) => m.cupTieId === tieId && (m.legNumber ?? 1) === targetLeg) ?? null
      );
    }
    return null;
  }

  findLiveMatchForGroupFixture(fixtureId: string): any | null {
    return this.liveMatchesByGroupFixtureId().get(fixtureId) ?? null;
  }

  findLiveMatchForBracketFixture(bf: CupBracketFixtureDto): any | null {
    const tieId = bf.tieId || bf.slotId;
    if (!tieId) return null;
    const leg = bf.legNumber ?? 1;
    return this.liveMatchesByBracketKey().get(`${tieId}:${leg}`) ?? null;
  }

  resolveScheduleEntryName(entry?: CupScheduleEntryDto | null): string {
    if (!entry) return this.i18n.pick('Oczekuje (TBD)', 'TBD');
    if (entry.displayName?.trim()) return entry.displayName;
    if (entry.playerIds?.length) {
      const map = this.playersAliasMap();
      const names = entry.playerIds.map((id) => map.get(id)).filter(Boolean);
      if (names.length > 0) return names.join(' / ');
    }
    return this.i18n.pick('Uczestnik', 'Participant');
  }

  hasScheduleEntryCrest(entry?: CupScheduleEntryDto | null): boolean {
    return Boolean(entry && (entry.teamId || entry.assetId || entry.logoUrl || entry.shield));
  }

  resolveEntryPlayerImages(entry?: CupScheduleEntryDto | null): string[] {
    if (!entry?.playerIds?.length) return [];
    const provided = entry.playerImageUrls ?? [];
    const fallbackMap = this.allPlayersImageMap();
    return entry.playerIds.map((id, idx) => provided[idx] || fallbackMap.get(id) || '');
  }

  resolveMatchPlayerImage(player: any): string | null {
    if (!player) return null;
    if (player.imageUrl) return player.imageUrl;
    return player.playerId ? (this.allPlayersImageMap().get(player.playerId) ?? null) : null;
  }

  formatBracketFixtureStage(bf: CupBracketFixtureDto): string {
    return formatCupStageLabel(bf.round, this.i18n.lang() === 'pl', {
      legNumber: bf.legNumber,
      twoLegged: bf.twoLegged,
    });
  }

  formatGroupFixtureOption(gf: CupGroupFixtureDto): string {
    const h = this.resolveScheduleEntryName(gf.homeEntry);
    const a = this.resolveScheduleEntryName(gf.awayEntry);
    return `#${gf.order} (${gf.groupName}) • ${h} vs ${a}`;
  }

  formatBracketFixtureOption(bf: CupBracketFixtureDto): string {
    const h = this.resolveScheduleEntryName(bf.homeEntry);
    const a = this.resolveScheduleEntryName(bf.awayEntry);
    return `${this.formatBracketFixtureStage(bf)} • ${h} vs ${a}`;
  }

  formatScheduleStatus(status: string, isLive: boolean, walkoverReason?: string | null): string {
    if (isLive) return this.i18n.pick('Na żywo', 'LIVE');
    switch ((status || '').toUpperCase()) {
      case 'PLAYED':
        return this.i18n.pick('Rozegrany', 'Played');
      case 'WALKOVER':
        return this.formatWalkoverReasonLabel(walkoverReason);
      case 'BYE':
        return 'BYE';
      case 'PENDING':
        return this.i18n.pick('Oczekuje', 'Pending');
      default:
        return this.i18n.pick('Zaplanowany', 'Scheduled');
    }
  }

  formatWalkoverReasonLabel(raw?: string | null): string {
    switch ((raw || '').toUpperCase()) {
      case 'RESIGNATION':
        return this.i18n.pick('Rezygnacja', 'Resignation');
      case 'DISQUALIFICATION':
        return this.i18n.pick('Wyrzucenie', 'Disqualified');
      default:
        return this.i18n.pick('Walkower', 'Walkover');
    }
  }

  openGroupWalkoverModal(gf: CupGroupFixtureDto) {
    if (this.isCupDrawLocked()) return;
    this.scheduleWalkoverTarget.set({ kind: 'GROUP', fixture: gf });
    this.scheduleWalkoverWinnerSide.set('HOME');
    this.scheduleWalkoverReason.set('WALKOVER');
    this.scheduleWalkoverNote.set('');
  }

  openBracketWalkoverModal(bf: CupBracketFixtureDto) {
    if (this.isCupDrawLocked()) return;
    this.scheduleWalkoverTarget.set({ kind: 'BRACKET', fixture: bf });
    this.scheduleWalkoverWinnerSide.set(bf.homeEntryId ? 'HOME' : 'AWAY');
    this.scheduleWalkoverReason.set('WALKOVER');
    this.scheduleWalkoverNote.set('');
  }

  closeScheduleWalkoverModal() {
    this.scheduleWalkoverTarget.set(null);
    this.scheduleWalkoverReason.set('WALKOVER');
    this.scheduleWalkoverNote.set('');
  }

  submitScheduleWalkover() {
    const target = this.scheduleWalkoverTarget();
    const sid = this.seasonId();
    if (!target || !sid || this.submittingScheduleWalkover()) return;
    this.submittingScheduleWalkover.set(true);

    const payload = {
      winnerSide: this.scheduleWalkoverWinnerSide(),
      reason: this.scheduleWalkoverReason(),
      note: this.scheduleWalkoverNote().trim() || null,
      clearExisting: false,
    };

    if (target.kind === 'GROUP') {
      const wasWaitingForBracket = !this.hasCupBracket() && this.showCupGroupsTab();
      this.seasonService
        .awardGroupFixtureWalkover(sid, target.fixture.fixtureId, payload)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (sched) => {
            this.pendingAutoSwitchToBracket = wasWaitingForBracket;
            this.cupSchedule.set(sched);
            this.submittingScheduleWalkover.set(false);
            this.closeScheduleWalkoverModal();
            this.onCupBracketChanged();
            this.toast.show(
              this.i18n.pick('Zapisano wynik techniczny 3:0.', 'Technical 3:0 result saved.'),
            );
          },
          error: (err) => {
            this.submittingScheduleWalkover.set(false);
            this.toast.show(
              err?.error?.message ||
                this.i18n.pick('Nie udało się zapisać walkowera.', 'Failed to save walkover.'),
              'error',
            );
          },
        });
    } else {
      this.seasonService
        .awardCupWalkover(sid, target.fixture.slotId, payload)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.submittingScheduleWalkover.set(false);
            this.closeScheduleWalkoverModal();
            this.onCupBracketChanged();
            this.toast.show(
              this.i18n.pick('Zapisano wynik techniczny 3:0.', 'Technical 3:0 result saved.'),
            );
          },
          error: (err) => {
            this.submittingScheduleWalkover.set(false);
            this.toast.show(
              err?.error?.message ||
                this.i18n.pick('Nie udało się zapisać walkowera.', 'Failed to save walkover.'),
              'error',
            );
          },
        });
    }
  }

  async undoGroupWalkover(gf: CupGroupFixtureDto) {
    const sid = this.seasonId();
    if (!sid || gf.playedSeq !== this.cupMaxPlayedSeq()) return;
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Cofanie walkowera', 'Undo walkover'),
      message: this.i18n.pick(
        'Czy na pewno chcesz cofnąć ten walkower (3:0)?',
        'Are you sure you want to undo this walkover (3:0)?',
      ),
      confirmText: this.i18n.pick('Cofnij walkower', 'Undo walkover'),
      variant: 'danger',
    });
    if (!ok) return;

    this.seasonService
      .undoGroupFixtureWalkover(sid, gf.fixtureId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sched) => {
          this.cupSchedule.set(sched);
          this.onCupBracketChanged();
          this.toast.show(this.i18n.pick('Cofnięto walkower.', 'Walkover undone.'));
        },
        error: (err) =>
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie udało się cofnąć walkowera.', 'Failed to undo walkover.'),
            'error',
          ),
      });
  }

  async undoBracketWalkover(bf: CupBracketFixtureDto) {
    const sid = this.seasonId();
    if (!sid || bf.playedSeq !== this.cupMaxPlayedSeq()) return;
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Cofanie walkowera', 'Undo walkover'),
      message: this.i18n.pick(
        'Czy na pewno chcesz cofnąć ten walkower (3:0)?',
        'Are you sure you want to undo this walkover (3:0)?',
      ),
      confirmText: this.i18n.pick('Cofnij walkower', 'Undo walkover'),
      variant: 'danger',
    });
    if (!ok) return;

    this.seasonService
      .undoCupWalkover(sid, bf.slotId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.onCupBracketChanged();
          this.toast.show(this.i18n.pick('Cofnięto walkower.', 'Walkover undone.'));
        },
        error: (err) =>
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie udało się cofnąć walkowera.', 'Failed to undo walkover.'),
            'error',
          ),
      });
  }

  editMatch(match: any) {
    if (match.finished) return;
    this.editingMatch.set(match);
    this.activeMatchweek.set(match.matchweek);
    this.showMatchForm.set(true);
  }

  closeForm() {
    this.showMatchForm.set(false);
    this.editingMatch.set(null);
    this.cupMatchContext.set(null);
  }

  onMilestonesDetected(events: MilestoneEvent[]) {
    this.enqueueMilestones(events);
  }

  closeMilestoneModal() {
    const nextBatch = this.milestoneQueue.shift();
    this.activeMilestones.set(nextBatch ?? []);
  }

  private enqueueMilestones(events: MilestoneEvent[] | undefined | null) {
    if (!Array.isArray(events) || events.length === 0) return;
    const fresh: MilestoneEvent[] = [];
    for (const ev of events) {
      if (!ev?.id || this.seenMilestoneIds.has(ev.id)) {
        continue;
      }
      this.seenMilestoneIds.add(ev.id);
      fresh.push(ev);
    }
    if (fresh.length === 0) return;

    this.persistSeenMilestoneIds();
    if (this.activeMilestones().length === 0) {
      this.activeMilestones.set(fresh);
    } else {
      this.milestoneQueue.push(fresh);
    }
  }

  private loadSeenMilestoneIds(): string[] {
    try {
      if (typeof sessionStorage === 'undefined') return [];
      const raw = sessionStorage.getItem(this.seenMilestonesStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private persistSeenMilestoneIds() {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const items = Array.from(this.seenMilestoneIds).slice(-200);
      sessionStorage.setItem(this.seenMilestonesStorageKey, JSON.stringify(items));
    } catch {
      // Ignorujemy brak dostępu do sessionStorage (np. tryb prywatny)
    }
  }

  onMatchFormSaved(savedMatchId?: string) {
    this.closeForm();
    const sid = this.seasonId();
    if (sid) {
      this.refreshMatchesAndTableSilently(sid, savedMatchId ?? null);
      if (this.season()?.competitionType === 'CUP') {
        this.pendingAutoSwitchToBracket = !this.hasCupBracket() && this.showCupGroupsTab();
        this.seasonService
          .getSeasonById(sid)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((s) => this.season.set(s));
        this.refreshCupSchedule(sid);
        this.refreshCupBracket(sid, true);
      }
    }
    const currentLeague = this.league();
    if (currentLeague?.id && currentLeague.maxMatchesPerDay && currentLeague.maxMatchesPerDay > 0) {
      this.leagueService
        .getLeagueById(currentLeague.id, true)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((l) => this.league.set(l));
    }
    this.statsRefreshTrigger.update((v) => v + 1);
  }

  private refreshCupBracket(seasonId: string, triggerChampionOverlay: boolean) {
    if (this.isReadOnly()) return;
    this.seasonService
      .getCupBracket(seasonId, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (bracket) => {
          this.liveCupBracket.set(bracket);
          if (this.pendingAutoSwitchToBracket && bracket?.hasBracket) {
            this.pendingAutoSwitchToBracket = false;
            this.activeTab.set('bracket');
          }
          if (triggerChampionOverlay && bracket?.championEntryId) {
            this.maybeTriggerCupChampionOverlay(seasonId, bracket);
          }
        },
        error: (err) => console.error('Błąd pobierania drabinki pucharu:', err),
      });
  }

  private maybeTriggerCupChampionOverlay(seasonId: string, bracket: CupBracketResponse | null) {
    const championId = bracket?.championEntryId;
    if (!seasonId || !championId) return;
    const key = `${seasonId}:${championId}`;
    if (this.seenCupChampionKeys.has(key)) return;
    this.seenCupChampionKeys.add(key);
    this.saveSeenCupChampionKeys();
    this.showCupChampionOverlay.set(true);
  }

  onCupChampionOverlayClosed() {
    this.showCupChampionOverlay.set(false);
  }

  onCupFinishedFromOverlay(updated: Season) {
    this.showCupChampionOverlay.set(false);
    this.season.set(updated);
    if (updated.id) {
      this.refreshCupSchedule(updated.id);
      this.refreshCupBracket(updated.id, false);
    }
    this.statsRefreshTrigger.update((v) => v + 1);
  }

  async confirmAndFinishCup() {
    const currentSeason = this.season() as Season | null;
    if (!currentSeason?.id || this.finishingCup() || !this.canManage() || this.isSeasonFinished())
      return;

    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Zakończyć puchar?', 'Finish cup?'),
      message: this.i18n.pick(
        'Po zakończeniu pucharu nie będzie można dodawać ani cofać meczów, a tabela końcowa zostanie zamknięta.',
        'Once finished, matches can no longer be added or undone and final standings will be locked.',
      ),
      confirmText: this.i18n.pick('Zakończ puchar', 'Finish cup'),
      variant: 'primary',
    });
    if (!ok) return;

    this.finishingCup.set(true);
    this.seasonService
      .finishSeason(currentSeason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.finishingCup.set(false);
          this.season.set(updated);
          if (updated.id) {
            this.refreshCupSchedule(updated.id);
            this.refreshCupBracket(updated.id, false);
          }
          this.statsRefreshTrigger.update((v) => v + 1);
          this.toast.show(this.i18n.pick('Puchar został zakończony.', 'Cup finished.'));
        },
        error: (err) => {
          this.finishingCup.set(false);
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie udało się zakończyć pucharu.', 'Failed to finish cup.'),
            'error',
          );
        },
      });
  }

  private loadSeenCupChampionKeys(): string[] {
    try {
      if (typeof sessionStorage === 'undefined') return [];
      const raw = sessionStorage.getItem(this.seenCupChampionsStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private saveSeenCupChampionKeys() {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const items = Array.from(this.seenCupChampionKeys).slice(-100);
      sessionStorage.setItem(this.seenCupChampionsStorageKey, JSON.stringify(items));
    } catch {
      // Ignorujemy brak dostępu do sessionStorage
    }
  }

  onAutoSavedGoal(evt: { matchId: string; homeGoals: number; awayGoals: number }) {
    this.matches.update((list) =>
      list.map((m) =>
        m.id === evt.matchId
          ? {
              ...m,
              homeSide: { ...m.homeSide, goals: evt.homeGoals },
              awaySide: { ...m.awaySide, goals: evt.awayGoals },
            }
          : m,
      ),
    );
  }

  onAliasesUpdated(map: Record<string, string>) {
    this.leagueTeamAliases.set(map || {});
    this.statsRefreshTrigger.update((v) => v + 1);
  }

  async deleteMatch(matchId: string) {
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Usuwanie meczu', 'Delete match'),
      message: this.i18n.pick(
        'Czy na pewno chcesz usunąć ten mecz? Ranking ELO w lidze zostanie przeliczony automatycznie.',
        'Are you sure you want to delete this match? League ELO will be recalculated automatically.',
      ),
      confirmText: this.i18n.pick('Usuń mecz', 'Delete match'),
      variant: 'danger',
    });
    if (!ok) return;

    this.matchService
      .deleteMatch(matchId, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          const sid = this.seasonId();
          if (sid) {
            this.refreshMatchesAndTableSilently(sid);
            if (this.season()?.competitionType === 'CUP') {
              this.seasonService
                .getSeasonById(sid)
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe((s) => this.season.set(s));
              this.refreshCupSchedule(sid);
            }
          }
          if (this.editingMatch()?.id === matchId) this.closeForm();
          this.statsRefreshTrigger.update((v) => v + 1);
          this.toast.show(this.i18n.pick('Usunięto mecz', 'Match deleted'));
        },
        error: (err) =>
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie udało się usunąć meczu.', 'Failed to delete match.'),
            'error',
          ),
      });
  }

  submitModalComment() {
    const match = this.viewingMatch();
    const text = this.modalCommentText().trim().slice(0, this.maxCommentLength);
    if (!this.canComment() || !match?.id || !text) return;

    const payload = `${this.formatCommentTimestamp()} ${text}`;

    this.matchService
      .addComment(match.id, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          const comments = updated.comments || [...(match.comments || []), payload];
          this.viewingMatch.set({ ...match, comments });
          this.matches.update((list) =>
            list.map((m) => (m.id === match.id ? { ...m, comments } : m)),
          );
          this.modalCommentText.set('');
          if (comments.length > 0) {
            this.focusNewestComment(comments.length - 1);
          }
        },
        error: (err) =>
          this.toast.show(
            err?.error?.message || this.i18n.pick('Nie udało się dodać komentarza.', 'Failed to add comment.'),
            'error',
          ),
      });
  }

  private formatCommentTimestamp(): string {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const date = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${String(now.getFullYear()).slice(-2)}`;
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    return `${date} ${time}`;
  }

  parseMatchComment(raw: string): { dateTime: string | null; author: string | null; text: string } {
    const value = (raw ?? '').trim();

    const fullBracket = value.match(
      /^(\d{2}\.\d{2}\.\d{2}\s+\d{2}:\d{2})\s+\[([^\]]+)\]:\s*([\s\S]*)$/,
    );
    if (fullBracket) {
      return {
        dateTime: fullBracket[1],
        author: fullBracket[2].trim() || null,
        text: fullBracket[3],
      };
    }

    const legacyDouble = value.match(
      /^([^:\n]{1,40}):\s+(\d{2}\.\d{2}\.\d{2}\s+\d{2}:\d{2})\s+\[[^\]]+\]:\s*([\s\S]*)$/,
    );
    if (legacyDouble) {
      return {
        dateTime: legacyDouble[2],
        author: legacyDouble[1].trim() || null,
        text: legacyDouble[3],
      };
    }

    const authorAndDate = value.match(
      /^([^:\n]{1,40}):\s+(\d{2}\.\d{2}\.\d{2}\s+\d{2}:\d{2})\s+([\s\S]*)$/,
    );
    if (authorAndDate) {
      return {
        dateTime: authorAndDate[2],
        author: authorAndDate[1].trim() || null,
        text: authorAndDate[3],
      };
    }

    const bracketOnly = value.match(/^\[([^\]]+)\]:\s*([\s\S]*)$/);
    if (bracketOnly) {
      return { dateTime: null, author: bracketOnly[1].trim() || null, text: bracketOnly[2] };
    }

    const authorOnly = value.match(/^([^:\n]{1,40}):\s+([\s\S]*)$/);
    if (authorOnly) {
      return { dateTime: null, author: authorOnly[1].trim() || null, text: authorOnly[2] };
    }

    return { dateTime: null, author: null, text: value };
  }

  private focusNewestComment(commentId: number) {
    this.clearCommentTooltip();
    this.clearCommentHighlight();
    this.highlightedCommentId.set(commentId);
    setTimeout(() => {
      const listEl = this.commentsListEl()?.nativeElement;
      if (!listEl) return;
      listEl.scrollTo({ top: 0, behavior: 'smooth' });
      const newestItem = listEl.querySelector('.commentary-item') as HTMLElement | null;
      newestItem?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 0);
    this.commentHighlightTimer = setTimeout(() => {
      this.highlightedCommentId.set(null);
    }, 1400);
  }

  private clearCommentHighlight() {
    if (this.commentHighlightTimer) {
      clearTimeout(this.commentHighlightTimer);
      this.commentHighlightTimer = undefined;
    }
    this.highlightedCommentId.set(null);
  }

  private isDesktopCommentsLayout(): boolean {
    return typeof window !== 'undefined' && window.matchMedia('(min-width: 641px)').matches;
  }

  onCommentPointerEnter(event: PointerEvent, item: { id: number; dateTime: string | null }) {
    if (this.isDesktopCommentsLayout() || event.pointerType !== 'mouse' || !item.dateTime) return;
    if (this.activeCommentTooltip()?.pinned) return;
    this.showCommentTooltip(event.currentTarget as HTMLElement, item.id, item.dateTime, false);
  }

  onCommentPointerLeave(event: PointerEvent) {
    if (this.isDesktopCommentsLayout() || event.pointerType !== 'mouse') return;
    if (!this.activeCommentTooltip()?.pinned) {
      this.clearCommentTooltip();
    }
  }

  onCommentClick(event: MouseEvent, item: { id: number; dateTime: string | null }) {
    if (this.isDesktopCommentsLayout()) return;
    event.stopPropagation();
    if (!item.dateTime) {
      this.clearCommentTooltip();
      return;
    }
    const current = this.activeCommentTooltip();
    if (current?.id === item.id && current.pinned) {
      this.clearCommentTooltip();
      return;
    }
    this.showCommentTooltip(event.currentTarget as HTMLElement, item.id, item.dateTime, true);
  }

  private showCommentTooltip(itemEl: HTMLElement, id: number, dateTime: string, pinned: boolean) {
    const hostEl = this.commentsHostEl()?.nativeElement;
    if (!hostEl) return;

    const hostRect = hostEl.getBoundingClientRect();
    const itemRect = itemEl.getBoundingClientRect();
    const listRect = this.commentsListEl()?.nativeElement.getBoundingClientRect();
    const modalBodyRect = hostEl.closest('.spoda-modal-body')?.getBoundingClientRect();
    const visibleTop = listRect ? listRect.top : (modalBodyRect ? modalBodyRect.top : 0);

    const below = itemRect.top - visibleTop < 32;
    const top = below
      ? itemRect.bottom - hostRect.top + 4
      : itemRect.top - hostRect.top - 4;
    const maxLeft = Math.max(0, hostRect.width - 120);
    const left = Math.min(Math.max(0, itemRect.left - hostRect.left), maxLeft);

    this.activeCommentTooltip.set({ id, dateTime, top, left, below, pinned });
  }

  clearCommentTooltip() {
    if (this.activeCommentTooltip()) {
      this.activeCommentTooltip.set(null);
    }
  }

  commentsHostEl = viewChild<ElementRef<HTMLElement>>('commentsHostEl');
  commentsListEl = viewChild<ElementRef<HTMLUListElement>>('commentsListEl');
  highlightedCommentId = signal<number | null>(null);
  activeCommentTooltip = signal<{
    id: number;
    dateTime: string;
    top: number;
    left: number;
    below: boolean;
    pinned: boolean;
  } | null>(null);
  private commentHighlightTimer?: ReturnType<typeof setTimeout>;

  parsedMatchComments = computed(() => {
    const comments: string[] = this.viewingMatch()?.comments ?? [];
    return [...comments].reverse().map((raw, idx) => ({
      id: comments.length - 1 - idx,
      ...this.parseMatchComment(raw),
    }));
  });

  openPlayerProfile(playerId: string) {
    if (this.isReadOnly() || !playerId) return;
    this.selectedProfilePlayerId.set(playerId);
  }

  viewMatchDetails(match: any) {
    this.clearCommentHighlight();
    this.clearCommentTooltip();
    this.modalCommentText.set('');
    this.viewingMatch.set(match);
  }

  closeMatchDetails() {
    this.clearCommentHighlight();
    this.clearCommentTooltip();
    this.modalCommentText.set('');
    this.viewingMatch.set(null);
  }

  resolveMatchSideName(side: any): string {
    if (!side) return '';
    if (side.teamId || (side.teamName && side.teamName !== 'Unknown')) {
      return side.teamName || '';
    }
    if (Array.isArray(side.players) && side.players.length > 0) {
      return side.players.map((p: any) => p.alias).join(' / ');
    }
    return side.teamName || '';
  }

  openEditCompetition() {
    const current = this.season() as Season | null;
    if (!current || !this.canManage()) return;
    this.ensureEditorCandidatesLoaded();
    if (this.isCup()) {
      this.showCupEditModal.set(true);
      return;
    }
    this.showSeasonEditModal.set(true);
  }

  openSeasonDetailsModal() {
    this.ensureEditorCandidatesLoaded();
    this.showSeasonDetailsModal.set(true);
  }

  private ensureEditorCandidatesLoaded() {
    if (this.isReadOnly() || !this.canManage()) return;
    const leagueId = this.season()?.leagueId || this.league()?.id;
    if (
      !leagueId ||
      this.loadedEditorCandidatesLeagueId === leagueId ||
      this.editorCandidatesLoading
    ) {
      return;
    }
    this.editorCandidatesLoading = true;
    this.seasonService
      .getEditorCandidates(leagueId, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          const ownerId = this.league()?.ownerId;
          this.editorCandidates.set(ownerId ? list.filter((u) => u.id !== ownerId) : list);
          this.loadedEditorCandidatesLeagueId = leagueId;
          this.editorCandidatesLoading = false;
        },
        error: () => {
          this.editorCandidatesLoading = false;
        },
      });
  }

  closeEditSeasonModal() {
    this.showCupEditModal.set(false);
    this.showSeasonEditModal.set(false);
  }

  onSeasonEdited(saved: Season) {
    this.showSeasonEditModal.set(false);
    this.season.set(saved);
    this.toast.show(this.i18n.pick('Zapisano ustawienia sezonu', 'Season settings saved'));
    if (saved.id) {
      this.loadSeasonData(saved.id);
    }
  }

  onCupEdited(saved: Season) {
    this.showCupEditModal.set(false);
    this.season.set(saved);
    this.toast.show(this.i18n.pick('Zapisano ustawienia pucharu', 'Cup settings saved'));
    if (saved.id) {
      this.loadSeasonData(saved.id);
    }
  }

  async deleteCurrentSeason() {
    const s = this.season() as Season | null;
    if (!s?.id || !this.canManage() || this.deletingSeason()) return;
    const isCup = s.competitionType === 'CUP';
    const ok = await this.confirmDialog.confirm({
      title: isCup
        ? this.i18n.pick('Usuwanie pucharu', 'Delete cup')
        : this.i18n.pick('Usuwanie sezonu', 'Delete season'),
      message: isCup
        ? this.i18n.pick(
            `Czy na pewno chcesz usunąć puchar "${s.name}"? (Dozwolone tylko bez rozegranych meczów i walkowerów).`,
            `Are you sure you want to delete cup "${s.name}"? (Only allowed when no matches or walkovers exist).`,
          )
        : this.i18n.pick(
            `Czy na pewno chcesz usunąć sezon "${s.name}"? (Dozwolone tylko bez rozegranych meczów).`,
            `Are you sure you want to delete season "${s.name}"? (Only allowed when no matches were played).`,
          ),
      confirmText: isCup
        ? this.i18n.pick('Usuń puchar', 'Delete cup')
        : this.i18n.pick('Usuń sezon', 'Delete season'),
      variant: 'danger',
    });
    if (!ok || this.deletingSeason()) return;

    this.deletingSeason.set(true);
    this.seasonService
      .deleteSeason(s.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deletingSeason.set(false);
          this.closeEditSeasonModal();
          this.toast.show(
            isCup
              ? this.i18n.pick('Usunięto puchar', 'Cup deleted')
              : this.i18n.pick('Usunięto sezon', 'Season deleted'),
          );
          if (s.leagueId) {
            this.router.navigate(['/league', s.leagueId]);
          } else {
            this.router.navigate(['/dashboard']);
          }
        },
        error: (err) => {
          this.deletingSeason.set(false);
          this.toast.show(
            err?.error?.message ||
              (isCup
                ? this.i18n.pick('Nie można usunąć pucharu.', 'Cannot delete cup.')
                : this.i18n.pick('Nie można usunąć sezonu.', 'Cannot delete season.')),
            'error',
          );
        },
      });
  }
}
