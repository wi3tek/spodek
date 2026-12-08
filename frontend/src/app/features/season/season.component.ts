import {
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { QRCodeComponent } from 'angularx-qrcode';

import { SeasonPermissions, SeasonService } from '../../core/services/season.service';
import { MatchService } from '../../core/services/match.service';
import { AdminService } from '../../core/services/admin.service';
import { LiveService } from '../../core/services/live.service';
import { CommonService } from '../../core/services/common.service';
import { HeaderService } from '../../core/services/header.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { LeagueService } from '../../core/services/league.service';
import { League } from '../../core/models/league.model';
import { I18nService } from '../../core/services/i18n.service';
import { MilestoneEvent } from '../../core/services/stats.service';

import { StatsComponent } from '../stats/stats.component';
import { TeamStatsComponent } from '../team-stats/team-stats.component';
import { PlayerProfileModalComponent } from '../../shared/components/player-profile-modal/player-profile-modal.component';
import { MatchBannerComponent } from '../../shared/components/match-banner/match-banner.component';
import { SeasonMatchesPanelComponent } from './components/season-matches-panel.component';
import { SeasonTablePanelComponent } from './components/season-table-panel.component';
import { SeasonMatchFormModalComponent } from './components/season-match-form-modal.component';
import { SeasonMilestonesPanelComponent } from './components/season-milestones-panel.component';
import { CupStandingsPanelComponent } from './components/cup-standings-panel.component';
import { CupBracketPanelComponent } from './components/cup-bracket-panel.component';
import {
  CupBracketResponse,
  CupMatchLaunchContext,
  CupStandingsResponse,
} from '../../core/models/season.model';
import { SpodaIconComponent } from '../../shared/components/spoda-icon/spoda-icon.component';
import { MilestoneConfettiModalComponent } from '../../shared/components/milestone-confetti-modal/milestone-confetti-modal.component';

@Component({
  selector: 'app-season',
  standalone: true,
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
    SeasonMatchFormModalComponent,
    SeasonMilestonesPanelComponent,
    CupStandingsPanelComponent,
    CupBracketPanelComponent,
    SpodaIconComponent,
    MilestoneConfettiModalComponent,
  ],
  templateUrl: './season.component.html',
  styleUrls: ['./season.component.scss'],
})
export class SeasonComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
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
  private milestoneQueue: MilestoneEvent[][] = [];

  seasonId = signal<string | null>(null);
  season = signal<any>(null);
  league = signal<League | null>(null);
  matches = signal<any[]>([]);
  allPlayers = signal<any[]>([]);
  allTeams = signal<any[]>([]);
  tableData = signal<any[]>([]);
  leagueTeamAliases = signal<Record<string, string>>({});

  activeTab = signal<'all' | 'matches' | 'table' | 'groups' | 'bracket' | 'stats' | 'milestones'>('all');
  activeMatchweek = signal<number>(1);
  isReadOnly = signal<boolean>(false);
  liveError = signal<string | null>(null);
  statsRefreshTrigger = signal(0);

  showMatchForm = signal(false);
  editingMatch = signal<any | null>(null);
  cupMatchContext = signal<CupMatchLaunchContext | null>(null);
  liveCupStandings = signal<CupStandingsResponse | null>(null);
  liveCupBracket = signal<CupBracketResponse | null>(null);

  showQrModal = signal(false);
  showRulesPopover = signal(false);
  showSeasonDetailsModal = signal(false);
  showSeasonActionsMenu = signal(false);
  isSeasonLoading = signal(true);
  selectedProfilePlayerId = signal<string | null>(null);
  viewingMatch = signal<any | null>(null);
  modalCommentText = signal('');
  activeTooltip = signal<string | null>(null);
  linkCopied = signal(false);
  activeMilestones = signal<MilestoneEvent[]>([]);

  permissions = signal<SeasonPermissions>({
    canManageLeague: false,
    canEditMatches: false,
    canComment: false,
  });

  isSeasonFinished = computed(() => this.season()?.status === 'FINISHED');
  canEdit = computed(() => !this.isReadOnly() && this.permissions().canEditMatches);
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
    return s.cupConfig?.bracketMode === 'CLUB_TEAMS' && s.cupConfig?.playerTableEnabled !== false;
  });
  hasCupBracket = computed(() =>
    Boolean(this.liveCupBracket()?.hasBracket || this.season()?.cupConfig?.cupBracketSlots?.length),
  );

  liveUrl = computed(() => {
    const code = this.season()?.liveCode;
    return code ? `${window.location.origin}/live/${code}` : '';
  });

  maxAllowedMatchweek = computed(() => {
    const m = this.matches();
    return m.length === 0 ? 1 : Math.max(...m.map((match) => match.matchweek)) + 1;
  });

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
          logoUrl: currentSeason.logoUrl,
        });
      }
    });

    effect(() => {
      if (!this.showPlayerTable() && this.activeTab() === 'table') {
        this.activeTab.set('all');
      }
    });
  }

  ngOnInit() {
    const codeParam = this.route.snapshot.paramMap.get('code');
    const id = this.route.snapshot.paramMap.get('id');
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
      this.adminService.getTeams().subscribe((t) => this.allTeams.set(t));
    }
  }

  ngOnDestroy() {
    this.liveSubscription?.unsubscribe();
  }

  @HostListener('document:click')
  onDocumentClick() {
    this.activeTooltip.set(null);
    if (this.showSeasonActionsMenu()) {
      this.showSeasonActionsMenu.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey() {
    if (this.showSeasonActionsMenu()) {
      this.showSeasonActionsMenu.set(false);
    } else if (this.activeMilestones().length > 0) {
      this.closeMilestoneModal();
    } else if (this.selectedProfilePlayerId()) {
      this.selectedProfilePlayerId.set(null);
    } else if (this.showRulesPopover()) {
      this.showRulesPopover.set(false);
    } else if (this.showQrModal()) {
      this.showQrModal.set(false);
    } else if (this.showSeasonDetailsModal()) {
      this.showSeasonDetailsModal.set(false);
    } else if (this.viewingMatch()) {
      this.closeMatchDetails();
    }
  }

  getFullTeamDetails(teamId: string, fallbackName: string) {
    if (!teamId) return { name: fallbackName, alias: null };
    const team = this.allTeams().find((t) => t.id === teamId);
    const leagueAlias = this.leagueTeamAliases()[teamId];
    return {
      name: this.i18n.resolveTeamName(team, null, fallbackName),
      alias: leagueAlias || team?.alias || null,
    };
  }

  private loadPublicData(code: string) {
    this.liveError.set(null);
    this.liveService.getLiveResults(code).subscribe({
      next: (res) => {
        this.applyLiveUpdate(res);
        this.liveSubscription = this.liveService.streamLiveResults(code).subscribe({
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
    this.season.set(res.season);
    this.seasonId.set(res.season.id);
    const sorted = res.matches.sort(
      (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    this.matches.set(sorted);
    if (sorted.length > 0) this.activeMatchweek.set(sorted[0].matchweek);
    this.tableData.set(res.table);
    this.liveCupStandings.set(res?.cupStandings ?? null);
    this.liveCupBracket.set(res?.cupBracket ?? null);
    this.isSeasonLoading.set(false);
    this.statsRefreshTrigger.update((v) => v + 1);
    if (Array.isArray(res?.recentMilestones) && res.recentMilestones.length > 0) {
      this.enqueueMilestones(res.recentMilestones);
    }
  }

  loadSeasonData(id: string) {
    this.isSeasonLoading.set(true);
    this.seasonService.getPermissions(id).subscribe((p) => this.permissions.set(p));

    forkJoin({
      season: this.seasonService.getSeasonById(id).pipe(catchError(() => of(null))),
      matches: this.matchService.getMatchesBySeason(id).pipe(catchError(() => of([]))),
      table: this.seasonService.getSeasonTable(id).pipe(catchError(() => of([]))),
    }).subscribe(({ season, matches, table }) => {
      if (season) {
        this.season.set(season);
        if (season.leagueId) {
          this.leagueService.getLeagueById(season.leagueId).subscribe((l) => this.league.set(l));
          this.adminService.getPlayers(season.leagueId).subscribe((p) => this.allPlayers.set(p));
          this.leagueService.getLeagueTeamAliases(season.leagueId).subscribe((map) => {
            this.leagueTeamAliases.set(map || {});
          });
        }
      }
      const sorted = (matches || []).sort(
        (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      this.matches.set(sorted);
      if (sorted.length > 0) this.activeMatchweek.set(sorted[0].matchweek);
      this.tableData.set(table || []);
      this.isSeasonLoading.set(false);
    });
  }

  private refreshMatchesAndTableSilently(seasonId: string, scrollMatchId?: string | null) {
    this.matchService.getMatchesBySeason(seasonId, true).subscribe((m) => {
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
    this.seasonService.getSeasonTable(seasonId, true).subscribe({
      next: (table) => this.tableData.set(table),
      error: (err) => console.error('Błąd cichego odświeżenia tabeli:', err),
    });
  }

  setActiveTab(tab: 'all' | 'matches' | 'table' | 'groups' | 'bracket' | 'stats' | 'milestones') {
    this.activeTab.set(tab);
  }

  onCupSeasonUpdated(updatedSeason: any) {
    if (updatedSeason) {
      this.season.set(updatedSeason);
      this.statsRefreshTrigger.update((v) => v + 1);
    }
  }

  onCupBracketChanged() {
    const sid = this.seasonId();
    if (sid) {
      this.seasonService.getSeasonById(sid).subscribe((s) => this.season.set(s));
      this.refreshMatchesAndTableSilently(sid);
    }
    this.statsRefreshTrigger.update((v) => v + 1);
  }

  onPlayBracketSlotMatch(ctx: CupMatchLaunchContext) {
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
        this.toast.show(this.i18n.pick('Skopiowano link do śledzenia na żywo', 'Live tracking link copied'));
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
          confirmText: this.i18n.pick(`Przejdź do ${week + 1}. kolejki`, `Go to matchweek ${week + 1}`),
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
        this.seasonService.getSeasonById(sid).subscribe((s) => this.season.set(s));
      }
    }
    const leagueId = this.league()?.id;
    if (leagueId) {
      this.leagueService.getLeagueById(leagueId).subscribe((l) => this.league.set(l));
    }
    this.statsRefreshTrigger.update((v) => v + 1);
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

    this.matchService.deleteMatch(matchId, true).subscribe({
      next: () => {
        const sid = this.seasonId();
        if (sid) {
          this.refreshMatchesAndTableSilently(sid);
          if (this.season()?.competitionType === 'CUP') {
            this.seasonService.getSeasonById(sid).subscribe((s) => this.season.set(s));
          }
        }
        if (this.editingMatch()?.id === matchId) this.closeForm();
        this.statsRefreshTrigger.update((v) => v + 1);
        this.toast.show(this.i18n.pick('Usunięto mecz', 'Match deleted'));
      },
      error: (err) =>
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się usunąć meczu.', 'Failed to delete match.'),
          'error',
        ),
    });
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
      error: (err) =>
        this.toast.show(
          err?.error?.message || this.i18n.pick('Nie udało się dodać komentarza.', 'Failed to add comment.'),
          'error',
        ),
    });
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
}
