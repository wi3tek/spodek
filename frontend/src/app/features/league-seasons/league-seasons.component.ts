import {Component, DestroyRef, OnInit, computed, inject, signal, HostListener} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {distinctUntilChanged, map} from 'rxjs';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {LeagueService} from '../../core/services/league.service';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {EditorCandidate, SeasonService} from '../../core/services/season.service';
import {Season} from '../../core/models/season.model';
import {GlobalLeagueTableResponse, League, LeagueMatchFormat, LeaguePlayerEntry} from '../../core/models/league.model';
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
import {AddPlayerModalComponent} from '../../shared/components/add-player-modal/add-player-modal.component';
import {PlayerProfileModalComponent} from '../../shared/components/player-profile-modal/player-profile-modal.component';
import {LeagueGlobalTablePanelComponent} from './components/league-global-table-panel/league-global-table-panel';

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
    AddPlayerModalComponent,
    LeagueGlobalTablePanelComponent,
    PlayerProfileModalComponent,
  ],
  templateUrl: './league-seasons.component.html',
  styleUrls: ['./league-seasons.component.scss'],
})
export class LeagueSeasonsComponent implements OnInit {
  private route = inject(ActivatedRoute);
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

  readonly playersPageSize = 10;

  leagueId = signal<string | null>(null);
  league = signal<League | null>(null);
  seasons = signal<Season[]>([]);
  leaguePlayers = signal<LeaguePlayerEntry[]>([]);
  playersPage = signal<number>(0);
  playersTotalElements = signal<number>(0);
  playersTotalPages = signal<number>(0);
  playersSort = signal<'LAST_MATCH' | 'MATCHES_COUNT'>('LAST_MATCH');

  activeLeagueTab = signal<'overview' | 'global-table'>('overview');
  globalTableData = signal<GlobalLeagueTableResponse | null>(null);
  isLoadingGlobalTable = signal<boolean>(false);
  selectedProfilePlayerId = signal<string | null>(null);

  showCompetitionsFilter = signal<boolean>(false);
  competitionSearch = signal<string>('');
  competitionTypeFilter = signal<'ALL' | 'SEASON' | 'CUP'>('ALL');
  competitionFormatFilter = signal<'ALL' | 'TWO_VS_TWO' | 'ONE_VS_ONE'>('ALL');
  competitionStatusFilter = signal<'ALL' | 'ACTIVE' | 'FINISHED'>('ALL');

  activeCompetitionFiltersCount = computed(() => {
    let count = 0;
    if (this.competitionSearch().trim()) count++;
    if (this.competitionTypeFilter() !== 'ALL') count++;
    if (this.competitionFormatFilter() !== 'ALL') count++;
    if (this.competitionStatusFilter() !== 'ALL') count++;
    return count;
  });

  hasActiveCompetitionFilters = computed(() => this.activeCompetitionFiltersCount() > 0);

  filteredSeasons = computed<Season[]>(() => {
    const query = this.competitionSearch().trim().toLowerCase();
    const typeFilter = this.competitionTypeFilter();
    const formatFilter = this.competitionFormatFilter();
    const statusFilter = this.competitionStatusFilter();

    return this.seasons().filter((s) => {
      if (query && !(s.name || '').toLowerCase().includes(query)) {
        return false;
      }
      if (typeFilter === 'CUP' && s.competitionType !== 'CUP') {
        return false;
      }
      if (typeFilter === 'SEASON' && s.competitionType === 'CUP') {
        return false;
      }
      const effectiveFmt = this.resolveSeasonFormat(s);
      if (formatFilter !== 'ALL' && effectiveFmt !== formatFilter) {
        return false;
      }
      if (statusFilter === 'ACTIVE' && s.status !== 'ACTIVE') {
        return false;
      }
      if (statusFilter === 'FINISHED' && s.status !== 'FINISHED') {
        return false;
      }
      return true;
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
  showLeagueActionsMenu = signal(false);
  isLoadingSeasons = signal(true);
  isLoadingPlayers = signal(true);

  creatingSeason = signal(false);
  savingEditSeason = signal(false);
  deletingSeasonId = signal<string | null>(null);
  mutatingPlayerId = signal<string | null>(null);
  private inFlightPlayersKey: string | null = null;
  newSeasonErrors = signal<{ name?: string; minMatches?: string; logoUrl?: string }>({});
  editSeasonErrors = signal<{ name?: string; minMatches?: string; logoUrl?: string }>({});

  showAddForm = signal(false);
  showCupModal = signal(false);
  editingCup = signal<Season | null>(null);

  // Zmienne/Sygnały dla nowego sezonu
  newSeasonName = signal<string>('');
  newSeasonImage = signal<string>('');
  newSeasonMinMatches = signal<number>(10);
  newSeasonUniqueTeams = signal<boolean>(true);
  newSeasonMatchFormat = signal<LeagueMatchFormat>('TWO_VS_TWO');
  openPlayerMenuId = signal<string | null>(null);

  editingSeasonId = signal<string | null>(null);
  editingSeason = computed(
    () => this.seasons().find((s) => s.id === this.editingSeasonId()) ?? null,
  );

  // Sygnał do przechowywania oryginalnego stanu sezonu (przed edycją)
  originalSeason = signal<Season | null>(null);
  newSeasonLogoUrl = signal<string>('');

  togglePlayerMenu(playerId: string, event: Event) {
    event.stopPropagation();
    this.openPlayerMenuId.update((curr) => (curr === playerId ? null : playerId));
  }

  hasPlayerMenuActions(p: LeaguePlayerEntry): boolean {
    return Boolean(
      (p.canEditLeagueAlias && this.aliasEditId() !== p.id) ||
      p.canInviteFriend ||
      (this.canManageLeague() && !p.userId) ||
      (this.canManageLeague() && p.verifiedAccount && p.matchesCount === 0),
    );
  }

  @HostListener('document:click')
  onDocumentClick() {
    if (this.showLeagueActionsMenu()) {
      this.showLeagueActionsMenu.set(false);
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
    if (this.editingSeasonId()) {
      this.cancelEdit();
    }
    if (this.showAddForm()) {
      this.showAddForm.set(false);
    }
    if (this.showCupModal()) {
      this.closeCupModal();
    }
    if (this.showPermissionsModal()) {
      this.showPermissionsModal.set(false);
    }
    if (this.showAddPlayerModal()) {
      this.showAddPlayerModal.set(false);
    }
    if (this.selectedProfilePlayerId()) {
      this.selectedProfilePlayerId.set(null);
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

  setLeagueTab(tab: 'overview' | 'global-table') {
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

  copyShareCode() {
    const code = this.league()?.shareCode;
    if (!code) return;
    this.copyTextSafely(code, `${this.i18n.pick('Skopiowano kod ligi:', 'Copied league code:')} ${code}`, 'code');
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
    this.newSeasonMatchFormat.set('TWO_VS_TWO');
    this.newSeasonErrors.set({});
    this.showAddForm.set(true);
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

  onCupSaved() {
    const wasEdit = Boolean(this.editingCup()?.id);
    this.closeCupModal();
    this.toast.show(
      wasEdit
        ? this.i18n.pick('Zapisano ustawienia pucharu', 'Cup settings saved')
        : this.i18n.pick('Utworzono nowy puchar', 'New cup created'),
    );
    if (this.leagueId()) {
      this.loadData(this.leagueId()!);
      this.invalidateGlobalTable();
    }
  }

  isCup(season: Season): boolean {
    return season.competitionType === 'CUP';
  }

  saveSeason() {
    const id = this.leagueId();
    if (!id || this.creatingSeason()) return;
    const name = this.newSeasonName().trim();
    const minMatches = Number(this.newSeasonMinMatches());
    const unifiedLogo = this.newSeasonLogoUrl().trim();

    const errors: { name?: string; minMatches?: string; logoUrl?: string } = {};
    if (!name) {
      errors.name = this.i18n.pick('Podaj nazwę sezonu.', 'Enter season name.');
    }
    if (Number.isNaN(minMatches) || minMatches < 0 || minMatches > 200) {
      errors.minMatches = this.i18n.pick('Podaj wartość od 0 do 200.', 'Enter a value between 0 and 200.');
    }
    if (unifiedLogo && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(unifiedLogo)) {
      errors.logoUrl = this.i18n.pick('Podaj poprawny adres URL (http:// lub https://).', 'Enter a valid URL (http:// or https://).');
    }

    this.newSeasonErrors.set(errors);
    if (Object.keys(errors).length > 0) {
      setTimeout(() => {
        document.querySelector('.spoda-modal-body .spoda-control--error')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center'
        });
      }, 20);
      return;
    }

    this.creatingSeason.set(true);
    const newSeason: Partial<Season> = {
      name: name,
      leagueId: id,
      image: unifiedLogo,
      logoUrl: unifiedLogo,
      minPlayerMatchAmount: minMatches,
      uniqueTeams: this.newSeasonUniqueTeams(),
      matchFormat: this.newSeasonMatchFormat(),
      matchmakingMode: 'FAIR_MIX',
      status: 'ACTIVE',
    };

    this.seasonService.createSeason(newSeason).subscribe({
      next: () => {
        this.creatingSeason.set(false);
        this.newSeasonName.set('');
        this.newSeasonImage.set('');
        this.newSeasonMinMatches.set(10);
        this.newSeasonUniqueTeams.set(true);
        this.newSeasonMatchFormat.set('TWO_VS_TWO');
        this.newSeasonLogoUrl.set('');
        this.newSeasonErrors.set({});
        this.showAddForm.set(false);
        this.toast.show(this.i18n.pick('Utworzono nowy sezon', 'New season created'));
        this.loadData(id);
        this.invalidateGlobalTable();
      },
      error: (err) => {
        this.creatingSeason.set(false);
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się utworzyć sezonu.', 'Failed to create season.'), 'error');
      },
    });
  }

  startEditing(season: Season) {
    if (this.isCup(season)) {
      this.openEditCupModal(season);
      return;
    }
    this.editSeasonErrors.set({});
    const unifiedLogo = (season.logoUrl || season.image || '').trim();
    const resolvedFormat = this.resolveSeasonFormat(season);
    season.logoUrl = unifiedLogo;
    season.image = unifiedLogo;
    season.matchFormat = resolvedFormat;
    this.editingSeasonId.set(season.id!);
    this.originalSeason.set({
      ...season,
      logoUrl: unifiedLogo,
      image: unifiedLogo,
      matchFormat: resolvedFormat,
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
        currentSeasons.map((s) => (s.id === original.id ? {...original} : s)),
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
      season.matchFormat !== original.matchFormat ||
      season.status !== original.status ||
      season.endDate !== original.endDate ||
      season.logoUrl !== original?.logoUrl ||
      currEditors !== origEditors
    );
  }

  isEditorSelected(season: Season, userId: string): boolean {
    return (season.editorUserIds || []).includes(userId);
  }

  isEditorLimitReached(season: Season): boolean {
    const maxEditors = this.league()?.maxEditorsPerSeason;
    if (!maxEditors) return false;
    return (season.editorUserIds || []).length >= maxEditors;
  }

  toggleEditor(season: Season, userId: string, checked: boolean) {
    const set = new Set(season.editorUserIds || []);
    const maxEditors = this.league()?.maxEditorsPerSeason;
    if (checked && maxEditors && !set.has(userId) && set.size >= maxEditors) {
      this.toast.show(
        this.i18n.pick(
          `Osiągnięto limit ${maxEditors} edytorów na sezon.`,
          `Reached limit of ${maxEditors} editors per season.`,
        ),
        'error',
      );
      return;
    }
    if (checked) {
      set.add(userId);
    } else {
      set.delete(userId);
    }
    season.editorUserIds = Array.from(set);
  }

  async deleteSeason(season: Season) {
    if (!season.id || !this.league()?.canManage || this.deletingSeasonId() === season.id) return;
    const isCup = season.competitionType === 'CUP';
    const hasCupActivity = isCup && (
      Boolean(season.hasPlayedMatches) ||
      (season.cupConfig?.cupBracketSlots ?? []).some(
        (slot) => Boolean(slot.winnerEntryId) && !slot.homeBye && !slot.awayBye,
      )
    );
    const ok = await this.confirmDialog.confirm({
      title: isCup
        ? this.i18n.pick('Usuwanie pucharu', 'Delete cup')
        : this.i18n.pick('Usuwanie sezonu', 'Delete season'),
      message: isCup
        ? hasCupActivity
          ? this.i18n.pick(
            `Czy na pewno chcesz usunąć puchar "${season.name}"? Puchar zostanie usunięty wraz ze wszystkimi rozegranymi meczami i statystykami tego turnieju.`,
            `Are you sure you want to delete cup "${season.name}"? The cup will be deleted along with all played matches and tournament stats.`,
          )
          : this.i18n.pick(
            `Czy na pewno chcesz usunąć puchar "${season.name}"?`,
            `Are you sure you want to delete cup "${season.name}"?`,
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
          this.editingSeasonId.set(null);
          this.originalSeason.set(null);
          if (isCup) {
            this.closeCupModal();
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
      return this.i18n.pick(`Gość • opiekun: ${p.managedByAlias}`, `Guest • manager: ${p.managedByAlias}`);
    }
    return this.i18n.pick('Gość • bez opiekuna', 'Guest • no manager');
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
        this.toast.show(this.i18n.pick('Zapisano ksywkę w lidze', 'League nickname saved'));
        this.loadLeaguePlayers(leagueId, this.playersPage());
        this.invalidateGlobalTable();
      },
      error: (err) => {
        this.aliasSaving.set(false);
        if (err?.error?.code === 'ALIAS_TAKEN') {
          this.toast.show(this.i18n.pick('Ta ksywka jest już zajęta w tej lidze.', 'This nickname is already taken in this league.'), 'error');
        } else {
          this.toast.show(err?.error?.message || this.i18n.pick('Nie można zapisać ksywki.', 'Cannot save nickname.'), 'error');
        }
      },
    });
  }

  removeLeagueAlias(player: LeaguePlayerEntry) {
    const leagueId = this.leagueId();
    if (!leagueId) return;
    this.claimService.removeLeagueAlias(leagueId, player.id).subscribe({
      next: () => {
        this.toast.show(this.i18n.pick('Przywrócono globalną ksywkę', 'Global nickname restored'));
        this.loadLeaguePlayers(leagueId, this.playersPage());
        this.invalidateGlobalTable();
      },
      error: (err) => this.toast.show(err?.error?.message || this.i18n.pick('Nie można usunąć ksywki.', 'Cannot remove nickname.'), 'error'),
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

  saveEdit(season: Season) {
    if (!season.id || this.savingEditSeason()) return;
    const trimmedName = (season.name || '').trim();
    const minMatches = Number(season.minPlayerMatchAmount ?? 0);
    const unifiedLogo = (season.logoUrl || season.image || '').trim();

    const errors: { name?: string; minMatches?: string; logoUrl?: string } = {};
    if (!trimmedName) {
      errors.name = this.i18n.pick('Podaj nazwę sezonu.', 'Enter season name.');
    }
    if (Number.isNaN(minMatches) || minMatches < 0 || minMatches > 200) {
      errors.minMatches = this.i18n.pick('Podaj wartość od 0 do 200.', 'Enter a value between 0 and 200.');
    }
    if (unifiedLogo && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(unifiedLogo)) {
      errors.logoUrl = this.i18n.pick('Podaj poprawny adres URL (http:// lub https://).', 'Enter a valid URL (http:// or https://).');
    }

    this.editSeasonErrors.set(errors);
    if (Object.keys(errors).length > 0) {
      setTimeout(() => {
        document.querySelector('.spoda-modal-body .spoda-control--error')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center'
        });
      }, 20);
      return;
    }

    this.savingEditSeason.set(true);
    const payload: Season = {
      ...season,
      name: trimmedName,
      minPlayerMatchAmount: minMatches,
      logoUrl: unifiedLogo,
      image: unifiedLogo,
      uniqueTeams: season.uniqueTeams,
      matchFormat: this.resolveSeasonFormat(season),
    };

    this.seasonService.updateSeason(season.id, payload).subscribe({
      next: () => {
        this.savingEditSeason.set(false);
        this.editSeasonErrors.set({});
        this.editingSeasonId.set(null);
        this.originalSeason.set(null);
        this.toast.show(this.i18n.pick('Zapisano ustawienia sezonu', 'Season settings saved'));

        if (this.leagueId()) {
          this.loadData(this.leagueId()!);
          this.invalidateGlobalTable();
        }
      },
      error: (err) => {
        this.savingEditSeason.set(false);
        this.toast.show(err?.error?.message || this.i18n.pick('Nie udało się zapisać zmian sezonu.', 'Failed to save season changes.'), 'error');
      },
    });
  }

  toggleStatus(season: Season) {
    if (!this.canManageLeague() || this.savingEditSeason()) return;
    season.status = season.status === 'ACTIVE' ? 'FINISHED' : 'ACTIVE';
    if (season.status === 'ACTIVE') {
      (season as { endDate: string | null }).endDate = null;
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
