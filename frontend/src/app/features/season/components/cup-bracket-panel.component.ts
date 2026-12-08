import { CommonModule } from '@angular/common';
import {
  Component,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CupBracketMatchDto,
  CupBracketResponse,
  CupBracketRoundDto,
  CupBracketSlotViewDto,
  CupMatchLaunchContext,
  CupNextFixtureDto,
  CupTiedEntryDto,
  CupWalkoverReason,
  Season,
  formatCupStageLabel,
} from '../../../core/models/season.model';
import { I18nService } from '../../../core/services/i18n.service';
import { LiveService } from '../../../core/services/live.service';
import { SeasonService } from '../../../core/services/season.service';
import { ToastService } from '../../../core/services/toast.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';
import { CupTieResolutionModalComponent } from './cup-tie-resolution-modal.component';

@Component({
  selector: 'app-cup-bracket-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent, TeamCrestComponent, CupTieResolutionModalComponent],
  templateUrl: './cup-bracket-panel.component.html',
  styleUrls: ['./cup-bracket-panel.component.scss'],
})
export class CupBracketPanelComponent {
  private readonly seasonService = inject(SeasonService);
  private readonly liveService = inject(LiveService);
  private readonly toast = inject(ToastService);
  public readonly i18n = inject(I18nService);

  seasonId = input.required<string>();
  season = input<Season | null>(null);
  allPlayers = input<any[]>([]);
  allTeams = input<any[]>([]);
  leagueTeamAliases = input<Record<string, string>>({});
  isReadOnly = input<boolean>(false);
  canEdit = input<boolean>(false);
  isSeasonFinished = input<boolean>(false);
  refreshTrigger = input<number>(0);
  liveBracket = input<CupBracketResponse | null>(null);
  maxPlayedSeq = input<number>(0);
  nextFixture = input<CupNextFixtureDto | null>(null);
  allGroupMatchesCompleted = input<boolean>(true);

  playSlotMatchOut = output<CupMatchLaunchContext>();
  bracketChangedOut = output<void>();
  goToGroupsOut = output<void>();

  private fetchedBracket = signal<CupBracketResponse | null>(null);
  loading = signal<boolean>(false);
  error = signal<string | null>(null);
  generating = signal<boolean>(false);
  submittingAction = signal<boolean>(false);

  /** 'ALL' = poziome drzewko; konkretna nazwa rundy = widok mobilny/skupiony jednej rundy */
  selectedRoundFilter = signal<string>('ALL');

  /** Tryb zamiany par w drabince (kliknij bok A -> kliknij bok B) */
  swapSource = signal<{ slotId: string; side: 'HOME' | 'AWAY'; label: string } | null>(null);

  /** Modal walkowera / awansu ręcznego */
  walkoverSlot = signal<CupBracketSlotViewDto | null>(null);
  walkoverWinnerSide = signal<'HOME' | 'AWAY'>('HOME');
  walkoverReason = signal<CupWalkoverReason>('WALKOVER');
  walkoverNote = signal<string>('');

  /** Modal ręcznego rozstrzygnięcia idealnego remisu */
  showTieResolutionModal = signal<boolean>(false);
  tieEntriesForModal = signal<CupTiedEntryDto[]>([]);
  private tieModalDismissed = signal<boolean>(false);

  bracket = computed<CupBracketResponse | null>(() => {
    if (this.isReadOnly() && this.liveBracket()) {
      return this.liveBracket();
    }
    return this.fetchedBracket();
  });

  canManageBracket = computed(
    () => !this.isReadOnly() && this.canEdit() && !this.isSeasonFinished(),
  );

  rounds = computed<CupBracketRoundDto[]>(() => {
    const raw = this.bracket()?.rounds ?? [];
    return [...raw].sort((a, b) => a.roundOrder - b.roundOrder);
  });

  mainTreeRounds = computed<CupBracketRoundDto[]>(() =>
    this.rounds().filter((r) => r.round !== 'THIRD_PLACE'),
  );

  thirdPlaceRound = computed<CupBracketRoundDto | null>(
    () => this.rounds().find((r) => r.round === 'THIRD_PLACE') ?? null,
  );

  visibleRounds = computed<CupBracketRoundDto[]>(() => {
    const filter = this.selectedRoundFilter();
    if (filter === 'ALL') {
      return this.mainTreeRounds();
    }
    return this.rounds().filter((r) => r.round === filter);
  });

  isClubTeamsMode = computed(
    () => (this.bracket()?.bracketMode || this.season()?.cupConfig?.bracketMode) === 'CLUB_TEAMS',
  );

  playerChampionAlias = computed(
    () => this.bracket()?.cupPlayerChampionAlias || this.season()?.cupPlayerChampionAlias || null,
  );

  isGroupOrSwissStage = computed(() => {
    const st = this.bracket()?.stageStructure || this.season()?.cupConfig?.stageStructure;
    return st === 'GROUPS_PLUS_BRACKET' || st === 'SWISS_PLUS_BRACKET';
  });

  constructor() {
    effect(() => {
      const sid = this.seasonId();
      const readOnly = this.isReadOnly();
      const liveCode = this.season()?.liveCode;
      const incomingLive = this.liveBracket();
      this.refreshTrigger();

      if (!sid) return;
      if (readOnly && incomingLive) {
        this.error.set(null);
        this.loading.set(false);
        return;
      }
      if (readOnly && !liveCode) return;

      this.fetchBracket(sid, readOnly, liveCode ?? null);
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.submittingAction()) return;
    if (this.walkoverSlot()) {
      this.closeWalkoverModal();
    } else if (this.swapSource()) {
      this.swapSource.set(null);
    }
  }

  private fetchBracket(seasonId: string, readOnly: boolean, liveCode: string | null): void {
    this.loading.set(true);
    this.error.set(null);

    const obs =
      readOnly && liveCode
        ? this.liveService.getLiveCupBracket(liveCode)
        : this.seasonService.getCupBracket(seasonId, true);

    obs.subscribe({
      next: (res) => {
        this.fetchedBracket.set(res);
        this.loading.set(false);
        const pendingTies = res.pendingTieBreakEntries?.length
          ? res.pendingTieBreakEntries
          : (res.tiedEntries ?? []);
        if (
          !res.hasBracket &&
          res.requiresTieResolution &&
          pendingTies.length > 0 &&
          this.canManageBracket() &&
          this.allGroupMatchesCompleted() &&
          !this.tieModalDismissed()
        ) {
          this.tieEntriesForModal.set(pendingTies);
          this.showTieResolutionModal.set(true);
        }
      },
      error: (err) => {
        this.error.set(
          err?.error?.message ||
            this.i18n.pick('Nie udało się wczytać drabinki pucharowej.', 'Failed to load cup bracket.'),
        );
        this.loading.set(false);
      },
    });
  }

  generateDirectBracket(): void {
    if (!this.canManageBracket() || this.generating()) return;
    this.generating.set(true);
    this.seasonService
      .generateCupBracketView(this.seasonId(), { slots: [], overwriteExisting: false })
      .subscribe({
        next: (res) => {
          this.fetchedBracket.set(res);
          this.generating.set(false);
          const pendingTies = res.pendingTieBreakEntries?.length
            ? res.pendingTieBreakEntries
            : (res.tiedEntries ?? []);
          if (!res.hasBracket && res.requiresTieResolution && pendingTies.length > 0) {
            this.tieModalDismissed.set(false);
            this.tieEntriesForModal.set(pendingTies);
            this.showTieResolutionModal.set(true);
            return;
          }
          this.bracketChangedOut.emit();
          this.toast.show(this.i18n.pick('Wygenerowano drabinkę pucharową.', 'Cup bracket generated.'));
        },
        error: (err) => {
          this.generating.set(false);
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie udało się wygenerować drabinki.', 'Failed to generate bracket.'),
            'error',
          );
        },
      });
  }

  openTieResolutionModal(): void {
    const br = this.bracket();
    const entries = br?.pendingTieBreakEntries?.length
      ? br.pendingTieBreakEntries
      : (br?.tiedEntries ?? []);
    if (entries.length === 0) return;
    this.tieModalDismissed.set(false);
    this.tieEntriesForModal.set(entries);
    this.showTieResolutionModal.set(true);
  }

  closeTieResolutionModal(): void {
    this.tieModalDismissed.set(true);
    this.showTieResolutionModal.set(false);
  }

  onTieResolved(res: CupBracketResponse): void {
    this.fetchedBracket.set(res);
    this.showTieResolutionModal.set(false);
    this.tieModalDismissed.set(false);
    this.bracketChangedOut.emit();
    this.toast.show(
      this.i18n.pick('Rozstrzygnięto remis i wygenerowano drabinkę.', 'Tie resolved and bracket generated.'),
    );
  }

  roundTitle(round: string): string {
    return formatCupStageLabel(round, this.i18n.lang() === 'pl');
  }

  sideDisplayName(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): string {
    const bye = side === 'HOME' ? slot.homeBye : slot.awayBye;
    if (bye) {
      return this.i18n.pick('Wolny los (BYE)', 'BYE');
    }
    const name = side === 'HOME' ? slot.homeName : slot.awayName;
    if (name && name.trim()) return name;
    const playerIds = side === 'HOME' ? slot.homePlayerIds : slot.awayPlayerIds;
    if (playerIds?.length) {
      return this.resolvePlayerNames(playerIds);
    }
    return this.i18n.pick('Oczekuje (TBD)', 'TBD');
  }

  resolvePlayerNames(playerIds: string[] | null | undefined): string {
    if (!playerIds || playerIds.length === 0) return '';
    const players = this.allPlayers();
    if (!players || players.length === 0) return '';
    const map = new Map(players.map((p) => [p.id, p.alias]));
    const resolved = playerIds.map((id) => map.get(id)).filter(Boolean);
    return resolved.join(' / ');
  }

  hasClubCrest(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): boolean {
    if (side === 'HOME') {
      return Boolean(slot.homeTeamId || slot.homeLogoUrl || slot.homeShield || slot.homeAssetId);
    }
    return Boolean(slot.awayTeamId || slot.awayLogoUrl || slot.awayShield || slot.awayAssetId);
  }

  crestInputForSide(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): any {
    if (side === 'HOME') {
      return {
        teamId: slot.homeTeamId,
        assetId: slot.homeAssetId,
        logoUrl: slot.homeLogoUrl,
        shield: slot.homeShield,
      };
    }
    return {
      teamId: slot.awayTeamId,
      assetId: slot.awayAssetId,
      logoUrl: slot.awayLogoUrl,
      shield: slot.awayShield,
    };
  }

  slotLiveMatch(slot: CupBracketSlotViewDto): CupBracketMatchDto | null {
    return slot.matches?.find((m) => !m.finished) ?? null;
  }

  canPlaySlotMatch(slot: CupBracketSlotViewDto): boolean {
    if (!this.canManageBracket()) return false;
    if (slot.homeBye || slot.awayBye || slot.walkover) return false;
    if (!slot.homeEntryId || !slot.awayEntryId) return false;
    if (this.slotLiveMatch(slot)) return true;
    if (slot.tieResolved) return false;
    if (slot.twoLegged && slot.matches.length >= 2) return false;
    if (!slot.twoLegged && slot.matches.length >= 1) return false;
    if (this.isClubTeamsMode()) {
      const nf = this.nextFixture();
      if (!nf || nf.phase !== 'KNOCKOUT' || nf.slotId !== slot.slotId) {
        return false;
      }
    }
    return true;
  }

  playButtonLabel(slot: CupBracketSlotViewDto): string {
    const live = this.slotLiveMatch(slot);
    if (live) {
      return slot.twoLegged
        ? this.i18n.pick(
            live.legNumber === 2 ? 'Edytuj rewanż' : 'Edytuj 1. mecz',
            live.legNumber === 2 ? 'Edit 2nd leg' : 'Edit 1st leg',
          )
        : this.i18n.pick('Edytuj LIVE', 'Edit LIVE');
    }
    if (slot.twoLegged) {
      return slot.matches.length === 0
        ? this.i18n.pick('Zagraj 1. mecz', 'Play 1st leg')
        : this.i18n.pick('Zagraj rewanż', 'Play 2nd leg');
    }
    return this.i18n.pick('Zagraj mecz', 'Play match');
  }

  onPlaySlot(slot: CupBracketSlotViewDto): void {
    const live = this.slotLiveMatch(slot);
    const legNumber: 1 | 2 = live
      ? live.legNumber === 2
        ? 2
        : 1
      : slot.twoLegged && slot.matches.length >= 1
        ? 2
        : 1;

    this.playSlotMatchOut.emit({
      stage: slot.round,
      tieId: slot.tieId || slot.slotId,
      cupStage: slot.round,
      cupTieId: slot.tieId || slot.slotId,
      legNumber,
      twoLegged: slot.twoLegged,
      existingMatchId: live?.matchId ?? null,
      slot,
    });
  }

  matchGoalsForSlotSide(
    slot: CupBracketSlotViewDto,
    match: CupBracketMatchDto,
    side: 'HOME' | 'AWAY',
  ): number {
    const targetEntryId = side === 'HOME' ? slot.homeEntryId : slot.awayEntryId;
    if (targetEntryId && match.homeEntryId && match.awayEntryId) {
      if (match.homeEntryId === targetEntryId) return match.homeGoals;
      if (match.awayEntryId === targetEntryId) return match.awayGoals;
    }
    const targetTeamId = side === 'HOME' ? slot.homeTeamId : slot.awayTeamId;
    if (targetTeamId && match.homeTeamId && match.awayTeamId) {
      if (match.homeTeamId === targetTeamId) return match.homeGoals;
      if (match.awayTeamId === targetTeamId) return match.awayGoals;
    }
    const secondLeg = match.legNumber === 2;
    const matchHomeIsSlotHome = !secondLeg;
    if (side === 'HOME') {
      return matchHomeIsSlotHome ? match.homeGoals : match.awayGoals;
    }
    return matchHomeIsSlotHome ? match.awayGoals : match.homeGoals;
  }

  matchPenaltiesDisplay(slot: CupBracketSlotViewDto, match: CupBracketMatchDto): string | null {
    if (match.penaltyHomeGoals == null || match.penaltyAwayGoals == null) return null;
    const hPk = this.matchPenaltiesForSlotSide(slot, match, 'HOME');
    const aPk = this.matchPenaltiesForSlotSide(slot, match, 'AWAY');
    if (hPk == null || aPk == null) return null;
    return `${hPk}:${aPk}`;
  }

  private matchPenaltiesForSlotSide(
    slot: CupBracketSlotViewDto,
    match: CupBracketMatchDto,
    side: 'HOME' | 'AWAY',
  ): number | null {
    if (match.penaltyHomeGoals == null || match.penaltyAwayGoals == null) return null;
    const targetEntryId = side === 'HOME' ? slot.homeEntryId : slot.awayEntryId;
    if (targetEntryId && match.homeEntryId && match.awayEntryId) {
      if (match.homeEntryId === targetEntryId) return match.penaltyHomeGoals;
      if (match.awayEntryId === targetEntryId) return match.penaltyAwayGoals;
    }
    const secondLeg = match.legNumber === 2;
    const matchHomeIsSlotHome = !secondLeg;
    if (side === 'HOME') {
      return matchHomeIsSlotHome ? match.penaltyHomeGoals : match.penaltyAwayGoals;
    }
    return matchHomeIsSlotHome ? match.penaltyAwayGoals : match.penaltyHomeGoals;
  }

  latestPenaltyBadge(slot: CupBracketSlotViewDto): string | null {
    for (let i = slot.matches.length - 1; i >= 0; i--) {
      const display = this.matchPenaltiesDisplay(slot, slot.matches[i]);
      if (display) return display;
    }
    return null;
  }

  // ---- Walkover ----

  canOpenWalkover(slot: CupBracketSlotViewDto): boolean {
    if (!this.canManageBracket()) return false;
    return Boolean(slot.homeEntryId || slot.awayEntryId || slot.walkover);
  }

  openWalkoverModal(slot: CupBracketSlotViewDto): void {
    this.walkoverSlot.set(slot);
    if (slot.winnerSide === 'AWAY' || (!slot.homeEntryId && slot.awayEntryId)) {
      this.walkoverWinnerSide.set('AWAY');
    } else {
      this.walkoverWinnerSide.set('HOME');
    }
    this.walkoverReason.set(this.normalizeWalkoverReason(slot.walkoverReason));
    this.walkoverNote.set(slot.walkoverNote || '');
  }

  closeWalkoverModal(): void {
    this.walkoverSlot.set(null);
    this.walkoverReason.set('WALKOVER');
    this.walkoverNote.set('');
  }

  normalizeWalkoverReason(raw?: string | null): CupWalkoverReason {
    const upper = (raw || '').toUpperCase();
    if (upper === 'RESIGNATION' || upper === 'DISQUALIFICATION') return upper;
    return 'WALKOVER';
  }

  formatWalkoverReason(raw?: string | null): string {
    switch (this.normalizeWalkoverReason(raw)) {
      case 'RESIGNATION':
        return this.i18n.pick('Rezygnacja', 'Resignation');
      case 'DISQUALIFICATION':
        return this.i18n.pick('Wyrzucenie', 'Disqualified');
      default:
        return this.i18n.pick('Walkower', 'Walkover');
    }
  }

  canUndoSlotWalkover(slot: CupBracketSlotViewDto): boolean {
    if (!slot.walkover || slot.playedSeq == null) return false;
    const maxSeq = this.maxPlayedSeq();
    return maxSeq > 0 && slot.playedSeq === maxSeq;
  }

  submitWalkover(clearExisting = false): void {
    const slot = this.walkoverSlot();
    if (!slot || this.submittingAction()) return;
    if (clearExisting && !this.canUndoSlotWalkover(slot)) {
      this.toast.show(
        this.i18n.pick('Cofnąć można tylko ostatni mecz.', 'Only the last played match can be undone.'),
        'error',
      );
      return;
    }
    this.submittingAction.set(true);

    const request$ = clearExisting
      ? this.seasonService.undoCupWalkover(this.seasonId(), slot.slotId)
      : this.seasonService.awardCupWalkover(this.seasonId(), slot.slotId, {
          winnerSide: this.walkoverWinnerSide(),
          reason: this.walkoverReason(),
          note: this.walkoverNote().trim() || null,
          clearExisting: false,
        });

    request$.subscribe({
        next: (res) => {
          this.fetchedBracket.set(res);
          this.submittingAction.set(false);
          this.closeWalkoverModal();
          this.bracketChangedOut.emit();
          this.toast.show(
            clearExisting
              ? this.i18n.pick('Cofnięto walkower.', 'Walkover cleared.')
              : this.i18n.pick('Zapisano walkower / awans ręczny.', 'Walkover saved.'),
          );
        },
        error: (err) => {
          this.submittingAction.set(false);
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie udało się zapisać walkowera.', 'Failed to save walkover.'),
            'error',
          );
        },
      });
  }

  // ---- Zamiana par w locie ----

  isSwapSelected(slotId: string, side: 'HOME' | 'AWAY'): boolean {
    const src = this.swapSource();
    return Boolean(src && src.slotId === slotId && src.side === side);
  }

  onSwapClick(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): void {
    if (!this.canManageBracket() || this.submittingAction()) return;
    const current = this.swapSource();
    const label = this.sideDisplayName(slot, side);

    if (!current) {
      this.swapSource.set({ slotId: slot.slotId, side, label });
      return;
    }

    if (current.slotId === slot.slotId && current.side === side) {
      this.swapSource.set(null);
      return;
    }

    this.submittingAction.set(true);
    this.seasonService
      .swapCupBracketSlots(this.seasonId(), {
        sourceSlotId: current.slotId,
        sourceSide: current.side,
        targetSlotId: slot.slotId,
        targetSide: side,
      })
      .subscribe({
        next: (res) => {
          this.fetchedBracket.set(res);
          this.submittingAction.set(false);
          this.swapSource.set(null);
          this.bracketChangedOut.emit();
          this.toast.show(
            this.i18n.pick('Zamieniono miejsca w drabince.', 'Bracket slots swapped.'),
          );
        },
        error: (err) => {
          this.submittingAction.set(false);
          this.swapSource.set(null);
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie można zamienić tych slotów.', 'Cannot swap these slots.'),
            'error',
          );
        },
      });
  }
}
