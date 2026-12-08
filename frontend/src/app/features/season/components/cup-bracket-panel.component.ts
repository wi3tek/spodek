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
  Season,
  formatCupStageLabel,
} from '../../../core/models/season.model';
import { I18nService } from '../../../core/services/i18n.service';
import { LiveService } from '../../../core/services/live.service';
import { SeasonService } from '../../../core/services/season.service';
import { ToastService } from '../../../core/services/toast.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';

@Component({
  selector: 'app-cup-bracket-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent, TeamCrestComponent],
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
  walkoverNote = signal<string>('');

  /** Modal edycji uczestnika / składu w locie */
  participantSlot = signal<CupBracketSlotViewDto | null>(null);
  participantSide = signal<'HOME' | 'AWAY'>('HOME');
  participantDisplayName = signal<string>('');
  participantTeamId = signal<string>('');
  participantPlayerIds = signal<string[]>([]);
  participantPlayerQuery = signal<string>('');
  participantTeamQuery = signal<string>('');
  excludeAutoAdvance = signal<boolean>(true);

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

  isGroupOrSwissStage = computed(() => {
    const st = this.bracket()?.stageStructure || this.season()?.cupConfig?.stageStructure;
    return st === 'GROUPS_PLUS_BRACKET' || st === 'SWISS_PLUS_BRACKET';
  });

  filteredTeamsForParticipant = computed(() => {
    const q = this.participantTeamQuery().trim().toLowerCase();
    const aliases = this.leagueTeamAliases();
    return this.allTeams()
      .filter((t) => {
        if (!q) return true;
        const alias = aliases[t.id] || '';
        return (
          alias.toLowerCase().includes(q) ||
          (t.teamName || t.name || '').toLowerCase().includes(q) ||
          (t.namePl || '').toLowerCase().includes(q) ||
          (t.nameEn || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  });

  filteredPlayersForParticipant = computed(() => {
    const q = this.participantPlayerQuery().trim().toLowerCase();
    const selected = new Set(this.participantPlayerIds());
    return this.allPlayers()
      .filter((p) => !selected.has(p.id) && (!q || (p.alias || '').toLowerCase().includes(q)))
      .slice(0, 15);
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
    } else if (this.participantSlot()) {
      this.closeParticipantModal();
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
    this.walkoverNote.set(slot.walkoverNote || '');
  }

  closeWalkoverModal(): void {
    this.walkoverSlot.set(null);
    this.walkoverNote.set('');
  }

  submitWalkover(clearExisting = false): void {
    const slot = this.walkoverSlot();
    if (!slot || this.submittingAction()) return;
    this.submittingAction.set(true);

    this.seasonService
      .awardCupWalkover(this.seasonId(), slot.slotId, {
        winnerSide: clearExisting ? null : this.walkoverWinnerSide(),
        note: clearExisting ? null : this.walkoverNote().trim() || null,
        clearExisting,
      })
      .subscribe({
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

  // ---- Edycja uczestnika / składu w locie ----

  openParticipantModal(slot: CupBracketSlotViewDto, initialSide: 'HOME' | 'AWAY' = 'HOME'): void {
    this.participantSlot.set(slot);
    this.loadParticipantSideIntoForm(slot, initialSide);
  }

  selectParticipantSide(side: 'HOME' | 'AWAY'): void {
    const slot = this.participantSlot();
    if (!slot) return;
    this.loadParticipantSideIntoForm(slot, side);
  }

  private loadParticipantSideIntoForm(slot: CupBracketSlotViewDto, side: 'HOME' | 'AWAY'): void {
    this.participantSide.set(side);
    this.participantDisplayName.set(
      (side === 'HOME' ? slot.homeName : slot.awayName) || '',
    );
    this.participantTeamId.set(
      (side === 'HOME' ? slot.homeTeamId : slot.awayTeamId) || '',
    );
    this.participantPlayerIds.set([
      ...((side === 'HOME' ? slot.homePlayerIds : slot.awayPlayerIds) || []),
    ]);
    this.participantPlayerQuery.set('');
    this.participantTeamQuery.set('');
    this.excludeAutoAdvance.set(true);
  }

  closeParticipantModal(): void {
    this.participantSlot.set(null);
  }

  addParticipantPlayer(playerId: string): void {
    if (!playerId || this.participantPlayerIds().includes(playerId)) return;
    this.participantPlayerIds.update((list) => [...list, playerId]);
    this.participantPlayerQuery.set('');
  }

  removeParticipantPlayer(playerId: string): void {
    this.participantPlayerIds.update((list) => list.filter((id) => id !== playerId));
  }

  getPlayerAlias(playerId: string): string {
    return this.allPlayers().find((p) => p.id === playerId)?.alias || playerId;
  }

  getTeamNameById(teamId: string): string {
    const team = this.allTeams().find((t) => t.id === teamId);
    if (!team) return teamId;
    return this.i18n.resolveTeamName(team, this.leagueTeamAliases()[team.id]);
  }

  saveParticipantUpdate(): void {
    const slot = this.participantSlot();
    if (!slot || this.submittingAction()) return;
    const side = this.participantSide();
    const existingEntryId = side === 'HOME' ? slot.homeEntryId : slot.awayEntryId;

    this.submittingAction.set(true);
    this.seasonService
      .updateCupSlotParticipant(this.seasonId(), slot.slotId, {
        side,
        action: 'UPDATE',
        entryId: existingEntryId ?? null,
        teamId: this.participantTeamId() || null,
        displayName: this.participantDisplayName().trim() || null,
        playerIds: this.participantPlayerIds(),
      })
      .subscribe({
        next: (res) => {
          this.fetchedBracket.set(res);
          this.submittingAction.set(false);
          this.closeParticipantModal();
          this.bracketChangedOut.emit();
          this.toast.show(
            this.i18n.pick('Zaktualizowano uczestnika w drabince.', 'Bracket participant updated.'),
          );
        },
        error: (err) => {
          this.submittingAction.set(false);
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie udało się zaktualizować uczestnika.', 'Failed to update participant.'),
            'error',
          );
        },
      });
  }

  excludeParticipant(): void {
    const slot = this.participantSlot();
    if (!slot || this.submittingAction()) return;
    const side = this.participantSide();
    this.submittingAction.set(true);

    this.seasonService
      .updateCupSlotParticipant(this.seasonId(), slot.slotId, {
        side,
        action: 'EXCLUDE',
        autoAdvanceOpponent: this.excludeAutoAdvance(),
      })
      .subscribe({
        next: (res) => {
          this.fetchedBracket.set(res);
          this.submittingAction.set(false);
          this.closeParticipantModal();
          this.bracketChangedOut.emit();
          this.toast.show(
            this.i18n.pick('Wykluczono uczestnika ze slotu.', 'Participant excluded from slot.'),
          );
        },
        error: (err) => {
          this.submittingAction.set(false);
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick('Nie udało się wykluczyć uczestnika.', 'Failed to exclude participant.'),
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
