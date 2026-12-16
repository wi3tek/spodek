import {Component, DestroyRef, OnInit, computed, inject, signal, HostListener} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {distinctUntilChanged, map} from 'rxjs';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {LeagueService} from '../../core/services/league.service';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {EditorCandidate, SeasonService} from '../../core/services/season.service';
import {Season} from '../../core/models/season.model';
import {GlobalLeagueTableResponse, League, LeagueMatchFormat, LeaguePlayerEntry, MyLeagueAliasInfo} from '../../core/models/league.model';
import {Player} from '../../core/models/player.model';
import {AdminService} from '../../core/services/admin.service';
import {PlayerModalComponent} from '../admin/player-modal/player-modal.component';
import {HeaderService} from '../../core/services/header.service';
import {AuthService} from '../../core/services/auth.service';
import {ToastService} from '../../core/services/toast.service';
import {ConfirmDialogService} from '../../core/services/confirm-dialog.service';
import {CommonService} from '../../core/services/common.service';
import {FriendService} from '../../core/services/friend.service';
import {PlayerClaimService} from '../../core/services/player-claim.service';
import {I18nService} from '../../core/services/i18n.service';
import {PermissionsMatrixComponent} from '../../shared/components/permissions-matrix/permissions-matrix.component';
import {SpodaIconComponent} from '../../shared/components/spoda-icon/spoda-icon.component';
import {LeagueFormModalComponent} from '../../shared/components/league-form-modal/league-form-modal.component';
import {CupFormModalComponent} from './components/cup-form-modal.component';
import {SeasonFormModalComponent} from '../../shared/components/season-form-modal/season-form-modal.component';
import {AddPlayerModalComponent} from '../../shared/components/add-player-modal/add-player-modal.component';
import {PlayerProfileModalComponent} from '../../shared/components/player-profile-modal/player-profile-modal.component';
import {LeagueGlobalTablePanelComponent} from './components/league-global-table-panel/league-global-table-panel';
import {PlayerAvatarComponent} from '../../shared/components/player-avatar/player-avatar.component';
import {QRCodeComponent} from 'angularx-qrcode';

@Component({
  selector: 'app-league-seasons',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    PlayerModalComponent,
    PermissionsMatrixComponent,
    SpodaIconComponent,
    LeagueFormModalComponent,
    CupFormModalComponent,
    SeasonFormModalComponent,
    AddPlayerModalComponent,
    LeagueGlobalTablePanelComponent,
    PlayerProfileModalComponent,
    PlayerAvatarComponent,
    QRCodeComponent,
  ],
  templateUrl: './league-seasons.component.html',
  styleUrls: ['./league-seasons.component.scss'],
})
export class LeagueSeasonsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private seasonService = inject(SeasonService);
  private leagueService = inject(LeagueService);
  private adminService = inject(AdminService);
  private headerService = inject(HeaderService);
  private toast = inject(ToastService);
  private confirmDialog = inject(ConfirmDialogService);
  public commonService = inject(CommonService);
  public authService = inject(AuthService);
  private friendService = inject(FriendService);
  private claimService = inject(PlayerClaimService);
  public i18n = inject(I18nService);

  aliasEditId = signal<string | null>(null);
  aliasDraft = signal('');
  aliasSaving = signal(false);

  myLeagueAliasInfo = signal<MyLeagueAliasInfo | null>(null);
  showMyAliasModal = signal(false);
  myAliasDraft = signal('');
  myAliasSaving = signal(false);
  myAliasError = signal<string | null>(null);

  readonly playersPageSize = 10;

  leagueId = signal<string | null>(null);
  league = signal<League | null>(null);
  seasons = signal<Season[]>([]);
  leaguePlayers = signal<LeaguePlayerEntry[]>([]);
  playersPage = signal<number>(0);
  playersTotalElements = signal<number>(0);
  playersTotalPages = signal<number>(0);
  playersSort = signal<'LAST_MATCH' | 'MATCHES_COUNT'>('LAST_MATCH');

  activeLeagueTab = signal<'overview' | 'players' | 'global-table'>('overview');
  globalTableData = signal<GlobalLeagueTableResponse | null>(null);
  isLoadingGlobalTable = signal<boolean>(false);
  selectedProfilePlayerId = signal<string | null>(null);

  showCompetitionsFilter = signal<boolean>(false);
  competitionSearch = signal<string>('');
  competitionTypeFilter = signal<'ALL' | 'SEASON' | 'CUP'>('ALL');
  competitionFormatFilter = signal<'ALL' | 'TWO_VS_TWO' | 'ONE_VS_ONE'>('ALL');
  competitionStatusFilter = signal<'ALL' | 'ACTIVE' | 'FINISHED'>('ALL');
  competitionParticipationFilter = signal<'ALL' | 'MINE'>('ALL');

  hasAnyParticipatingSeason = computed(() =>
    this.seasons().some((s) => Boolean(s.participating)),
  );

  activeCompetitionFiltersCount = computed(() =>
    [
      Boolean(this.competitionSearch().trim()),
      this.competitionTypeFilter() !== 'ALL',
      this.competitionFormatFilter() !== 'ALL',
      this.competitionStatusFilter() !== 'ALL',
      this.competitionParticipationFilter() !== 'ALL',
    ].filter(Boolean).length,
  );

  hasActiveCompetitionFilters = computed(() => this.activeCompetitionFiltersCount() > 0);

  filteredSeasons = computed<Season[]>(() => {
    const query = this.competitionSearch().trim().toLowerCase();
    const type = this.competitionTypeFilter();
    const format = this.competitionFormatFilter();
    const status = this.competitionStatusFilter();
    const onlyMine = this.competitionParticipationFilter() === 'MINE';

    return this.seasons().filter((s) => {
      const isCup = s.competitionType === 'CUP';
      return (
        (!query || (s.name ?? '').toLowerCase().includes(query)) &&
        (type === 'ALL' || (type === 'CUP' ? isCup : !isCup)) &&
        (format === 'ALL' || this.resolveSeasonFormat(s) === format) &&
        (status === 'ALL' || s.status === status) &&
        (!onlyMine || Boolean(s.participating))
      );
    });
  });

  editorCandidates = signal<EditorCandidate[]>([]);
  canManageLeague = computed(() => Boolean(this.league()?.canManage));

  showPlayerModal = signal(false);
  editingLeaguePlayer = signal<Player | null>(null);
  showAddPlayerModal = signal(false);
  showRulesTooltip = signal(false);
  showPermissionsModal = signal(false);
  showLeagueEditModal = signal(false);
  showShareLeagueModal = signal(false);
  showLeagueActionsMenu = signal(false);
  activeMastheadTooltip = signal<'visibility' | 'seasons' | null>(null);
  isLoadingSeasons = signal(true);
  isLoadingPlayers = signal(true);

  deletingSeasonId = signal<string | null>(null);
  mutatingPlayerId = signal<string | null>(null);
  private inFlightPlayersKey: string | null = null;

  showSeasonModal = signal(false);
  editingSeason = signal<Season | null>(null);
  showCupModal = signal(false);
  editingCup = signal<Season | null>(null);

  openPlayerMenuId = signal<string | null>(null);
  openPlayerMenuUpward = signal(false);

  togglePlayerMenu(playerId: string, event: Event) {
    event.stopPropagation();
    if (this.openPlayerMenuId() === playerId) {
      this.openPlayerMenuId.set(null);
      return;
    }
    const btn = event.currentTarget as HTMLElement | null;
    if (btn && typeof window !== 'undefined') {
      const rect = btn.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      this.openPlayerMenuUpward.set(spaceBelow < 220 && spaceAbove > spaceBelow);
    } else {
      this.openPlayerMenuUpward.set(false);
    }
    this.openPlayerMenuId.set(playerId);
  }

  hasPlayerMenuActions(p: LeaguePlayerEntry): boolean {
    return Boolean(
      (p.canEditLeagueAlias && this.aliasEditId() !== p.id) ||
      p.canInviteFriend ||
      (this.canManageLeague() && !p.userId) ||
      (this.canManageLeague() && p.verifiedAccount && p.matchesCount === 0),
    );
  }

  seasonsBreakdown = computed(() => {
    const all = this.seasons();
    const activeSeasons = all.filter((s) => s.competitionType !== 'CUP' && s.status === 'ACTIVE').length;
    const finishedSeasons = all.filter((s) => s.competitionType !== 'CUP' && s.status === 'FINISHED').length;
    const cups = all.filter((s) => s.competitionType === 'CUP').length;
    return {
      activeSeasons,
      finishedSeasons,
      cups,
      total: all.length,
      limit: this.league()?.maxSeasonsPerLeague ?? null,
    };
  });

  toggleMastheadTooltip(kind: 'visibility' | 'seasons', event: Event) {
    event.stopPropagation();
    this.activeMastheadTooltip.update((curr) => (curr === kind ? null : kind));
  }

  @HostListener('document:click')
  onDocumentClick() {
    if (this.showLeagueActionsMenu()) {
      this.showLeagueActionsMenu.set(false);
    }
    if (this.activeMastheadTooltip()) {
      this.activeMastheadTooltip.set(null);
    }
    if (this.openPlayerMenuId()) {
      this.openPlayerMenuId.set(null);
    }
  }

  @HostListener('document:keydown.escape')
  onKeydownHandler() {
    if (this.showLeagueActionsMenu()) {
      this.showLeagueActionsMenu.set(false);
    }
    if (this.activeMastheadTooltip()) {
      this.activeMastheadTooltip.set(null);
    }
    if (this.showCupModal()) {
      this.closeCupModal();
    }
    if (this.showPermissionsModal()) {
      this.showPermissionsModal.set(false);
    }
    if (this.showShareLeagueModal()) {
      this.showShareLeagueModal.set(false);
    }
    if (this.showAddPlayerModal()) {
      this.showAddPlayerModal.set(false);
    }
    if (this.selectedProfilePlayerId()) {
      this.selectedProfilePlayerId.set(null);
    }
    if (this.showMyAliasModal()) {
      this.closeMyAliasModal();
    }
  }

  @HostListener('window:resize')
  onWindowResize() {
    if (typeof window !== 'undefined' && window.innerWidth >= 960 && this.activeLeagueTab() === 'players') {
      this.activeLeagueTab.set('overview');
    }
  }

  ngOnInit() {
    this.authService.getAuthConfig().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    this.route.paramMap
      .pipe(
        map((params) => params.get('id')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        if (!id) return;
        this.leagueId.set(id);
        this.activeLeagueTab.set('overview');
        this.globalTableData.set(null);
        this.showCompetitionsFilter.set(false);
        this.resetCompetitionFilters();
        const navLeague = history.state?.league as League | undefined;
        if (navLeague && navLeague.id === id) {
          this.league.set(navLeague);
          this.headerService.setState({
            title: navLeague.name,
            backLink: '/dashboard',
            backText: 'Ligi',
          });
        }
        this.loadData(id);
      });
  }

  setLeagueTab(tab: 'overview' | 'players' | 'global-table') {
    this.activeLeagueTab.set(tab);
    const id = this.leagueId();
    if (tab === 'global-table' && id && !this.globalTableData() && !this.isLoadingGlobalTable()) {
      this.loadGlobalTable(id);
    }
  }

  loadGlobalTable(id: string, skipLoading = false) {
    this.isLoadingGlobalTable.set(true);
    this.leagueService
      .getLeagueGlobalTable(id, skipLoading)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (this.leagueId() !== id) return;
          this.globalTableData.set(res);
          this.isLoadingGlobalTable.set(false);
        },
        error: () => {
          if (this.leagueId() === id) {
            this.isLoadingGlobalTable.set(false);
          }
        },
      });
  }

  private invalidateGlobalTable() {
    const id = this.leagueId();
    if (this.activeLeagueTab() === 'global-table' && id) {
      this.loadGlobalTable(id, true);
    } else {
      this.globalTableData.set(null);
    }
  }

  openPlayerProfile(playerId: string) {
    if (!playerId) return;
    this.selectedProfilePlayerId.set(playerId);
  }

  resetCompetitionFilters(): void {
    this.competitionSearch.set('');
    this.competitionTypeFilter.set('ALL');
    this.competitionFormatFilter.set('ALL');
    this.competitionStatusFilter.set('ALL');
    this.competitionParticipationFilter.set('ALL');
  }

  resolveSeasonFormat(season: Season): LeagueMatchFormat {
    if (season.competitionType === 'CUP' && season.cupConfig?.matchFormat) {
      return season.cupConfig.matchFormat;
    }
    return season.matchFormat === 'ONE_VS_ONE' ? 'ONE_VS_ONE' : 'TWO_VS_TWO';
  }

  loadData(id: string) {
    this.isLoadingSeasons.set(this.seasons().length === 0);
    this.leagueService
      .getLeagueById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((l) => {
        if (this.leagueId() !== id) return;
        this.league.set(l);
        this.headerService.setState({
          title: l.name,
          backLink: '/dashboard',
          backText: 'Ligi',
        });
        if (l.canManage) {
          this.seasonService
            .getEditorCandidates(id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((list) => {
              if (this.leagueId() === id) {
                this.editorCandidates.set(list.filter((u) => u.id !== l.ownerId));
              }
            });
        }
        if (l.member && this.authService.canPlayOrOrganize()) {
          this.loadMyLeagueAlias(id);
        } else {
          this.myLeagueAliasInfo.set(null);
        }
      });

    this.loadLeaguePlayers(id, this.playersPage());

    this.seasonService
      .getSeasonsByLeague(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          if (this.leagueId() !== id) return;
          this.seasons.set(this.sortSeasons(s));
          this.isLoadingSeasons.set(false);
        },
        error: () => {
          if (this.leagueId() === id) {
            this.isLoadingSeasons.set(false);
          }
        },
      });
  }

  private sortSeasons(list: Season[]): Season[] {
    const toMs = (iso?: string | null) => (iso ? new Date(iso).getTime() : 0);
    return [...list].sort((a, b) => {
      const aFinished = a.status === 'FINISHED';
      const bFinished = b.status === 'FINISHED';
      if (aFinished !== bFinished) {
        return aFinished ? 1 : -1;
      }
      if (!aFinished) {
        const byMatch = toMs(b.lastMatchAt) - toMs(a.lastMatchAt);
        if (byMatch !== 0) return byMatch;
        const byStart = toMs(b.startDate) - toMs(a.startDate);
        if (byStart !== 0) return byStart;
      } else {
        const byStart = toMs(b.startDate) - toMs(a.startDate);
        if (byStart !== 0) return byStart;
        const byEnd = toMs(b.endDate) - toMs(a.endDate);
        if (byEnd !== 0) return byEnd;
      }
      return toMs(b.createdAt) - toMs(a.createdAt);
    });
  }

  loadLeaguePlayers(id: string, page: number) {
    const requestKey = `${id}:${page}:${this.playersSort()}`;
    if (this.inFlightPlayersKey === requestKey) return;
    this.inFlightPlayersKey = requestKey;
    this.isLoadingPlayers.set(this.leaguePlayers().length === 0);

    this.leagueService
      .getLeaguePlayers(id, page, this.playersPageSize, this.playersSort())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.inFlightPlayersKey = null;
          if (this.leagueId() !== id) return;
          this.leaguePlayers.set(res.content);
          this.playersPage.set(res.page);
          this.playersTotalElements.set(res.totalElements);
          this.playersTotalPages.set(res.totalPages);
          this.isLoadingPlayers.set(false);
        },
        error: () => {
          this.inFlightPlayersKey = null;
          if (this.leagueId() === id) {
            this.isLoadingPlayers.set(false);
          }
        },
      });
  }

  setPlayersSort(sort: 'LAST_MATCH' | 'MATCHES_COUNT') {
    if (this.playersSort() === sort) return;
    this.playersSort.set(sort);
    const id = this.leagueId();
    if (id) {
      this.loadLeaguePlayers(id, 0);
    }
  }

  goToPlayersPage(page: number) {
    const id = this.leagueId();
    if (!id || page < 0 || page >= this.playersTotalPages()) return;
    this.loadLeaguePlayers(id, page);
  }

  codeCopied = signal(false);
  linkCopied = signal(false);

  leagueShareUrl = computed(() => {
    const code = this.league()?.shareCode;
    return code ? `${window.location.origin}/league/share/${code}` : '';
  });

  copyShareCode() {
    const code = this.league()?.shareCode;
    if (!code) return;
    this.copyTextSafely(code, `${this.i18n.pick('Skopiowano kod ligi:', 'Copied league code:')} ${code}`, 'code');
  }

  copyShareLink() {
    const shareUrl = this.leagueShareUrl();
    if (!shareUrl) return;
    this.copyTextSafely(shareUrl, this.i18n.pick('Skopiowano link do udostępnienia ligi', 'League share link copied'), 'link');
  }

  async shareLeague() {
    const current = this.league();
    if (!current?.shareCode) return;
    const shareUrl = `${window.location.origin}/league/share/${current.shareCode}`;
    const shareText = this.i18n.pick(
      `Śledź ligę "${current.name}" w Spoda (kod: ${current.shareCode})`,
      `Follow league "${current.name}" in Spoda (code: ${current.shareCode})`,
    );

    if (navigator.share) {
      try {
        await navigator.share({
          title: current.name,
          text: shareText,
          url: shareUrl,
        });
        this.toast.show(this.i18n.pick('Udostępniono ligę', 'League shared'));
        return;
      } catch {
        // Anulowano lub brak wsparcia Web Share API
      }
    }

    this.copyTextSafely(shareUrl, this.i18n.pick('Skopiowano link do udostępnienia ligi', 'League share link copied'), 'link');
  }

  private copyTextSafely(text: string, successMessage: string, target?: 'code' | 'link') {
    if (!navigator.clipboard) {
      this.toast.show(this.i18n.pick('Twoja przeglądarka nie obsługuje automatycznego kopiowania.', 'Your browser does not support automatic copying.'), 'error');
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => {
        if (target === 'code') {
          this.codeCopied.set(true);
          setTimeout(() => this.codeCopied.set(false), 2000);
        } else if (target === 'link') {
          this.linkCopied.set(true);
          setTimeout(() => this.linkCopied.set(false), 2000);
        }
        if (this.commonService.shouldShowCopyToast()) {
          this.toast.show(successMessage);
        }
      },
      () => this.toast.show(this.i18n.pick('Nie udało się skopiować do schowka.', 'Failed to copy to clipboard.'), 'error'),
    );
  }

  openAddSeasonModal() {
    const maxSeasons = this.league()?.maxSeasonsPerLeague;
    if (maxSeasons && this.seasons().length >= maxSeasons) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto limit ${maxSeasons} sezonów w tej lidze.`,
          `Reached limit of ${maxSeasons} seasons in this league.`,
        ),
        'error',
      );
      return;
    }
    this.editingSeason.set(null);
    this.showSeasonModal.set(true);
  }

  closeSeasonModal() {
    this.showSeasonModal.set(false);
    this.editingSeason.set(null);
  }

  onSeasonSaved(savedSeason?: Season) {
    const wasEdit = Boolean(this.editingSeason()?.id);
    this.closeSeasonModal();
    this.toast.show(
      wasEdit
        ? this.i18n.pick('Zapisano ustawienia sezonu', 'Season settings saved')
        : this.i18n.pick('Utworzono nowy sezon', 'New season created'),
    );
    if (!wasEdit && savedSeason?.id) {
      this.router.navigate(['/season', savedSeason.id]);
      return;
    }
    if (this.leagueId()) {
      this.loadData(this.leagueId()!);
      this.invalidateGlobalTable();
    }
  }

  openNewCupModal() {
    if (!this.commonService.cupEnabled()) {
      this.toast.show(
        this.i18n.pick(
          'Tworzenie nowych pucharów jest obecnie wyłączone.',
          'Creating new cups is currently disabled.',
        ),
        'error',
      );
      return;
    }
    const maxSeasons = this.league()?.maxSeasonsPerLeague;
    if (maxSeasons && this.seasons().length >= maxSeasons) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto limit ${maxSeasons} rozgrywek w tej lidze.`,
          `Reached limit of ${maxSeasons} competitions in this league.`,
        ),
        'error',
      );
      return;
    }
    this.editingCup.set(null);
    this.showCupModal.set(true);
  }

  openEditCupModal(cup: Season) {
    this.editingCup.set(cup);
    this.showCupModal.set(true);
  }

  closeCupModal() {
    this.showCupModal.set(false);
    this.editingCup.set(null);
  }

  onCupSaved(savedSeason?: Season) {
    const wasEdit = Boolean(this.editingCup()?.id);
    this.closeCupModal();
    this.toast.show(
      wasEdit
        ? this.i18n.pick('Zapisano ustawienia pucharu', 'Cup settings saved')
        : this.i18n.pick('Utworzono nowy puchar', 'New cup created'),
    );
    if (!wasEdit && savedSeason?.id) {
      this.router.navigate(['/season', savedSeason.id]);
      return;
    }
    if (this.leagueId()) {
      this.loadData(this.leagueId()!);
      this.invalidateGlobalTable();
    }
  }

  isCup(season: Season): boolean {
    return season.competitionType === 'CUP';
  }

  startEditing(season: Season) {
    if (this.isCup(season)) {
      this.openEditCupModal(season);
      return;
    }
    this.editingSeason.set(season);
    this.showSeasonModal.set(true);
  }

  async deleteSeason(season: Season) {
    if (!season.id || !this.league()?.canManage || this.deletingSeasonId() === season.id) return;
    const isCup = season.competitionType === 'CUP';
    const ok = await this.confirmDialog.confirm({
      title: isCup
        ? this.i18n.pick('Usuwanie pucharu', 'Delete cup')
        : this.i18n.pick('Usuwanie sezonu', 'Delete season'),
      message: isCup
        ? this.i18n.pick(
          `Czy na pewno chcesz usunąć puchar "${season.name}"? (Dozwolone tylko bez rozegranych meczów i walkowerów).`,
          `Are you sure you want to delete cup "${season.name}"? (Only allowed when no matches or walkovers exist).`,
        )
        : this.i18n.pick(
          `Czy na pewno chcesz usunąć sezon "${season.name}"? (Dozwolone tylko bez rozegranych meczów).`,
          `Are you sure you want to delete season "${season.name}"? (Only allowed when no matches were played).`,
        ),
      confirmText: isCup
        ? this.i18n.pick('Usuń puchar', 'Delete cup')
        : this.i18n.pick('Usuń sezon', 'Delete season'),
      variant: 'danger',
    });
    if (!ok || this.deletingSeasonId() === season.id) return;
    this.deletingSeasonId.set(season.id);
    this.seasonService
      .deleteSeason(season.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deletingSeasonId.set(null);
          if (isCup) {
            this.closeCupModal();
          } else {
            this.closeSeasonModal();
          }
          this.toast.show(
            isCup
              ? this.i18n.pick('Usunięto puchar', 'Cup deleted')
              : this.i18n.pick('Usunięto sezon', 'Season deleted'),
          );
          if (this.leagueId()) {
            this.loadData(this.leagueId()!);
            this.invalidateGlobalTable();
          }
        },
        error: (err) => {
          this.deletingSeasonId.set(null);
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

  openPlayerModal(entry: LeaguePlayerEntry | null) {
    if (!entry) {
      this.editingLeaguePlayer.set(null);
    } else {
      this.editingLeaguePlayer.set({
        id: entry.id,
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
      this.invalidateGlobalTable();
    }
  }

  isRosterLimitReached(): boolean {
    const l = this.league();
    if (!l?.maxLeagueRoster) return false;
    return (l.rosterCount ?? 0) >= l.maxLeagueRoster;
  }

  openAddPlayerModal() {
    const l = this.league();
    if (l?.maxLeagueRoster && (l.rosterCount ?? 0) >= l.maxLeagueRoster) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto limit ${l.maxLeagueRoster} graczy w kadrze tej ligi.`,
          `Reached limit of ${l.maxLeagueRoster} players in this league roster.`,
        ),
        'error',
      );
      return;
    }
    this.showAddPlayerModal.set(true);
  }

  closeAddPlayerModal() {
    this.showAddPlayerModal.set(false);
  }

  onAddPlayerModalAdded(_added: Player) {
    const id = this.leagueId();
    this.league.update((curr) => (curr ? {...curr, rosterCount: (curr.rosterCount ?? 0) + 1} : curr));
    if (id) {
      this.loadLeaguePlayers(id, 0);
      this.invalidateGlobalTable();
    }
  }

  getGuestBadgeLabel(p: LeaguePlayerEntry): string {
    if (p.managedByAlias) {
      return this.i18n.pick(`Gość • ${p.managedByAlias}`, `Guest • ${p.managedByAlias}`);
    }
    return this.i18n.pick('Gość • bez opiekuna', 'Guest • no manager');
  }

  loadMyLeagueAlias(leagueId: string) {
    this.leagueService
      .getMyLeagueAlias(leagueId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (info) => {
          if (this.leagueId() === leagueId) {
            this.myLeagueAliasInfo.set(info);
          }
        },
        error: () => {
          if (this.leagueId() === leagueId) {
            this.myLeagueAliasInfo.set(null);
          }
        },
      });
  }

  openMyAliasModal() {
    const info = this.myLeagueAliasInfo();
    this.myAliasError.set(null);
    this.myAliasDraft.set(info?.leagueAlias ?? '');
    this.showMyAliasModal.set(true);
  }

  closeMyAliasModal() {
    this.showMyAliasModal.set(false);
    this.myAliasError.set(null);
  }

  saveMyLeagueAlias() {
    const leagueId = this.leagueId();
    if (!leagueId || this.myAliasSaving()) return;
    const trimmed = this.myAliasDraft().trim();
    if (!trimmed) {
      this.removeMyLeagueAlias();
      return;
    }
    this.myAliasSaving.set(true);
    this.myAliasError.set(null);
    this.leagueService.setMyLeagueAlias(leagueId, trimmed).subscribe({
      next: (info) => {
        this.myAliasSaving.set(false);
        this.myLeagueAliasInfo.set(info);
        this.closeMyAliasModal();
        this.toast.show(this.i18n.pick('Zapisano Twój alias w tej lidze', 'Saved your alias in this league'));
        this.loadLeaguePlayers(leagueId, this.playersPage());
        this.invalidateGlobalTable();
      },
      error: (err) => {
        this.myAliasSaving.set(false);
        this.myAliasError.set(
          err?.error?.code === 'ALIAS_TAKEN'
            ? this.i18n.pick('Ten alias jest już zajęty w tej lidze.', 'This alias is already taken in this league.')
            : err?.error?.message || this.i18n.pick('Nie udało się zapisać aliasu.', 'Failed to save alias.'),
        );
      },
    });
  }

  removeMyLeagueAlias() {
    const leagueId = this.leagueId();
    if (!leagueId || this.myAliasSaving()) return;
    this.myAliasSaving.set(true);
    this.myAliasError.set(null);
    this.leagueService.removeMyLeagueAlias(leagueId).subscribe({
      next: () => {
        this.myAliasSaving.set(false);
        this.closeMyAliasModal();
        this.loadMyLeagueAlias(leagueId);
        this.toast.show(this.i18n.pick('Przywrócono globalną nazwę w tej lidze', 'Restored global name in this league'));
        this.loadLeaguePlayers(leagueId, this.playersPage());
        this.invalidateGlobalTable();
      },
      error: (err) => {
        this.myAliasSaving.set(false);
        this.myAliasError.set(
          err?.error?.message || this.i18n.pick('Nie można usunąć aliasu.', 'Cannot remove alias.'),
        );
      },
    });
  }

  startAliasEdit(player: LeaguePlayerEntry) {
    this.aliasEditId.set(player.id);
    this.aliasDraft.set(player.leagueAlias ?? player.alias);
  }

  cancelAliasEdit() {
    this.aliasEditId.set(null);
    this.aliasDraft.set('');
  }

  saveLeagueAlias(player: LeaguePlayerEntry) {
    const leagueId = this.leagueId();
    const alias = this.aliasDraft().trim();
    if (!leagueId || !alias || this.aliasSaving()) return;
    this.aliasSaving.set(true);
    this.claimService.setLeagueAlias(leagueId, player.id, alias).subscribe({
      next: () => {
        this.aliasSaving.set(false);
        this.cancelAliasEdit();
        this.toast.show(this.i18n.pick('Zapisano alias w lidze', 'League nickname saved'));
        this.loadLeaguePlayers(leagueId, this.playersPage());
        this.invalidateGlobalTable();
      },
      error: (err) => {
        this.aliasSaving.set(false);
        if (err?.error?.code === 'ALIAS_TAKEN') {
          this.toast.show(this.i18n.pick('Ten alias jest już zajęty w tej lidze.', 'This nickname is already taken in' +
            ' this league.'), 'error');
        } else {
          this.toast.show(err?.error?.message || this.i18n.pick('Nie można zapisać aliasu.', 'Cannot save nickname.'), 'error');
        }
      },
    });
  }

  removeLeagueAlias(player: LeaguePlayerEntry) {
    const leagueId = this.leagueId();
    if (!leagueId) return;
    this.claimService.removeLeagueAlias(leagueId, player.id).subscribe({
      next: () => {
        this.toast.show(this.i18n.pick('Przywrócono globalny alias', 'Global nickname restored'));
        this.loadLeaguePlayers(leagueId, this.playersPage());
        this.invalidateGlobalTable();
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie można usunąć aliasu.', 'Cannot remove nickname.'), 'error'),
    });
  }

  async deleteLeaguePlayer(player: LeaguePlayerEntry) {
    if (!player.id || this.mutatingPlayerId() === player.id) return;
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Usuwanie gracza z ligi', 'Remove player from league'),
      message: this.i18n.pick(`Czy na pewno chcesz usunąć gracza "${player.alias}"?`, `Are you sure you want to delete player "${player.alias}"?`),
      confirmText: this.i18n.t('common.delete'),
      variant: 'danger',
    });
    if (!ok || this.mutatingPlayerId() === player.id) return;
    this.mutatingPlayerId.set(player.id);
    this.adminService
      .deletePlayer(player.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.mutatingPlayerId.set(null);
          this.toast.show(`${this.i18n.pick('Usunięto gracza', 'Deleted player')} ${player.alias}`);
          if (this.leagueId()) {
            this.loadLeaguePlayers(this.leagueId()!, 0);
            this.invalidateGlobalTable();
          }
        },
        error: (err) => {
          this.mutatingPlayerId.set(null);
          this.toast.show(err?.error?.message || this.i18n.pick('Nie można usunąć gracza.', 'Cannot delete player.'), 'error');
        },
      });
  }

  async removePlayerFromRoster(player: LeaguePlayerEntry) {
    const lid = this.leagueId();
    if (!lid || !player.id || this.mutatingPlayerId() === player.id) return;
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.pick('Usuwanie z kadry ligi', 'Remove from league roster'),
      message: this.i18n.pick(
        `Czy na pewno chcesz usunąć gracza "${player.alias}" z kadry tej ligi? (Gracz ma 0 rozegranych meczów)`,
        `Remove "${player.alias}" from this league's roster? (Player has 0 matches played)`,
      ),
      confirmText: this.i18n.pick('Usuń z kadry', 'Remove'),
      variant: 'danger',
    });
    if (!ok || this.mutatingPlayerId() === player.id) return;
    this.mutatingPlayerId.set(player.id);
    this.leagueService
      .removePlayerFromRoster(lid, player.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.mutatingPlayerId.set(null);
          this.toast.show(`${this.i18n.pick('Usunięto z kadry:', 'Removed from roster:')} ${player.alias}`);
          this.league.update((curr) =>
            curr ? {...curr, rosterCount: Math.max(0, (curr.rosterCount ?? 1) - 1)} : curr,
          );
          this.loadLeaguePlayers(lid, 0);
          this.invalidateGlobalTable();
        },
        error: (err) => {
          this.mutatingPlayerId.set(null);
          this.toast.show(
            err?.error?.message || this.i18n.pick('Nie można usunąć gracza z kadry.', 'Cannot remove player from roster.'),
            'error',
          );
        },
      });
  }

  sendFriendInvite(player: LeaguePlayerEntry) {
    if (!player.id) return;
    this.friendService.sendRequest({targetPlayerId: player.id}).subscribe({
      next: () => {
        this.toast.show(`${this.i18n.pick('Wysłano zaproszenie do znajomych', 'Sent friend invite')} (${player.alias})`);
        if (this.leagueId()) {
          this.loadLeaguePlayers(this.leagueId()!, this.playersPage());
        }
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się wysłać zaproszenia.', 'Failed to send invite.'), 'error'),
    });
  }

  acceptFriendInvite(player: LeaguePlayerEntry) {
    if (!player.friendshipId) return;
    this.friendService.acceptRequest(player.friendshipId).subscribe({
      next: () => {
        this.toast.show(`${player.alias} ${this.i18n.pick('jest teraz w Twoich znajomych', 'is now your friend')}`);
        if (this.leagueId()) {
          this.loadLeaguePlayers(this.leagueId()!, this.playersPage());
        }
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się zaakceptować zaproszenia.', 'Failed to accept invite.'), 'error'),
    });
  }

  onLeagueSaved(updated: League) {
    this.showLeagueEditModal.set(false);
    this.league.set(updated);
    this.headerService.setState({
      title: updated.name,
      backLink: '/dashboard',
      backText: 'Ligi',
    });
    this.toast.show(this.i18n.pick('Zapisano ustawienia ligi', 'League settings saved'));
  }

  getFormatLabel(format?: LeagueMatchFormat): string {
    return format === 'ONE_VS_ONE' ? '1v1' : '2v2';
  }

  // 3. Dodaj metodę przełączania widoczności filtrów z autofocusem na pole wyszukiwania:
  toggleCompetitionsFilter(): void {
    const next = !this.showCompetitionsFilter();
    this.showCompetitionsFilter.set(next);
    if (next) {
      setTimeout(() => {
        document.querySelector<HTMLInputElement>('.comp-search-input')?.focus();
      }, 30);
    }
  }
}
