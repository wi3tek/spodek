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
  CupBracketResponse,
  CupBracketSlot,
  CupCrossGroupRankingMethod,
  CupGroupTieBreaker,
  CupStandingRow,
  CupStandingsResponse,
  CupTiedEntryDto,
  Season,
} from '../../../core/models/season.model';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { I18nService } from '../../../core/services/i18n.service';
import { LiveService } from '../../../core/services/live.service';
import { SeasonService } from '../../../core/services/season.service';
import { ToastService } from '../../../core/services/toast.service';
import { SpodaIconComponent } from '../../../shared/components/spoda-icon/spoda-icon.component';
import { TeamCrestComponent } from '../../../shared/components/team-crest/team-crest.component';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { CupTieResolutionModalComponent } from './cup-tie-resolution-modal.component';

@Component({
  selector: 'app-cup-standings-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, SpodaIconComponent, TeamCrestComponent, PlayerAvatarComponent, CupTieResolutionModalComponent],
  templateUrl: './cup-standings-panel.component.html',
  styleUrls: ['./cup-standings-panel.component.scss'],
})
export class CupStandingsPanelComponent {
  private readonly seasonService = inject(SeasonService);
  private readonly liveService = inject(LiveService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  public readonly i18n = inject(I18nService);

  seasonId = input.required<string>();
  season = input<Season | null>(null);
  isReadOnly = input<boolean>(false);
  canEdit = input<boolean>(false);
  isSeasonFinished = input<boolean>(false);
  refreshTrigger = input<number>(0);
  liveStandings = input<CupStandingsResponse | null>(null);
  allGroupMatchesCompleted = input<boolean>(false);

  seasonUpdatedOut = output<Season>();
  tieResolvedOut = output<CupBracketResponse>();

  standings = signal<CupStandingsResponse | null>(null);
  loading = signal<boolean>(false);
  error = signal<string | null>(null);

  selectedTieBreaker = signal<CupGroupTieBreaker | null>(null);
  selectedCrossMethod = signal<CupCrossGroupRankingMethod | null>(null);

  showPairingModal = signal<boolean>(false);
  showTieResolutionModal = signal<boolean>(false);
  draftSlots = signal<CupBracketSlot[]>([]);
  selectedPick = signal<{ slotId: string; side: 'HOME' | 'AWAY' } | null>(null);
  generating = signal<boolean>(false);

  hasPlayedGroupMatches = computed(() => {
    const data = this.standings();
    if (!data) return false;
    if (data.swissStandings?.some((r) => r.played > 0)) return true;
    return (data.groups ?? []).some((g) => g.standings.some((r) => r.played > 0));
  });

  activeTieBreaker = computed<CupGroupTieBreaker>(() => {
    const picked = this.selectedTieBreaker();
    if (picked) return picked;
    const fromRes = this.standings()?.groupTieBreaker;
    if (fromRes === 'FIFA_GD_FIRST' || fromRes === 'UEFA_H2H_FIRST') return fromRes;
    const fromSeason = this.season()?.cupConfig?.groupTieBreaker;
    return fromSeason === 'FIFA_GD_FIRST' ? 'FIFA_GD_FIRST' : 'UEFA_H2H_FIRST';
  });

  activeCrossMethod = computed<CupCrossGroupRankingMethod>(() => {
    const picked = this.selectedCrossMethod();
    if (picked) return picked;
    const fromRes = this.standings()?.crossGroupRankingMethod;
    if (fromRes === 'PPG' || fromRes === 'UEFA_DROP_LAST') return fromRes;
    const fromSeason = this.season()?.cupConfig?.crossGroupRankingMethod;
    return fromSeason === 'PPG' ? 'PPG' : 'UEFA_DROP_LAST';
  });

  isSwiss = computed(() => {
    const s = this.standings()?.stageStructure || this.season()?.cupConfig?.stageStructure;
    return s === 'SWISS_PLUS_BRACKET';
  });

  hasMixedGroupSizes = computed(() => {
    const groups = this.standings()?.groups ?? [];
    if (groups.length < 2) return false;
    const sizes = groups.map((g) => g.actualSize).filter((sz) => sz > 0);
    if (sizes.length < 2) return false;
    return Math.min(...sizes) !== Math.max(...sizes);
  });

  groupedDraftRounds = computed(() => {
    const slots = this.draftSlots();
    const map = new Map<string, CupBracketSlot[]>();
    for (const s of slots) {
      const round = s.round || 'ROUND';
      const arr = map.get(round) ?? [];
      arr.push(s);
      map.set(round, arr);
    }
    return Array.from(map.entries()).map(([round, list]) => ({
      round,
      label: this.roundLabel(round),
      slots: [...list].sort((a, b) => a.slotIndex - b.slotIndex),
    }));
  });

  awaitingSlotSideKeys = computed(() => {
    const keys = new Set<string>();
    for (const s of this.draftSlots()) {
      if (s.nextSlotId && s.nextSlotSide) {
        keys.add(`${s.nextSlotId}::${s.nextSlotSide}`);
      }
    }
    return keys;
  });

  pendingTieBreakEntries = computed<CupTiedEntryDto[]>(() => {
    const data = this.standings();
    if (!data) return [];
    if (data.pendingTieBreakEntries?.length) return data.pendingTieBreakEntries;
    return data.tiedEntries ?? [];
  });

  canGenerateBracket = computed(
    () =>
      !this.isReadOnly() &&
      this.canEdit() &&
      !this.isSeasonFinished() &&
      this.allGroupMatchesCompleted() &&
      (this.standings()?.suggestedSlots?.length ?? 0) > 0,
  );

  constructor() {
    effect(() => {
      const sid = this.seasonId();
      const readOnly = this.isReadOnly();
      const liveCode = this.season()?.liveCode;
      const tieBreaker = this.selectedTieBreaker();
      const crossMethod = this.selectedCrossMethod();
      const incomingLive = this.liveStandings();
      this.refreshTrigger();

      if (!sid) return;
      if (readOnly && incomingLive && !tieBreaker && !crossMethod) {
        this.standings.set(incomingLive);
        this.error.set(null);
        this.loading.set(false);
        return;
      }
      if (readOnly && !liveCode) return;

      this.fetchStandings(sid, readOnly, liveCode ?? null, tieBreaker, crossMethod);
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.showPairingModal() && !this.generating()) {
      this.closePairingModal();
    }
  }

  private fetchStandings(
    seasonId: string,
    readOnly: boolean,
    liveCode: string | null,
    tieBreaker: CupGroupTieBreaker | null,
    crossMethod: CupCrossGroupRankingMethod | null,
  ): void {
    this.loading.set(true);
    this.error.set(null);

    const obs =
      readOnly && liveCode
        ? this.liveService.getLiveCupStandings(liveCode, tieBreaker, crossMethod)
        : this.seasonService.getCupStandings(seasonId, tieBreaker, crossMethod, true);

    obs.subscribe({
      next: (res) => {
        this.standings.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(
          err?.error?.message ||
            this.i18n.pick(
              'Nie udało się wczytać tabel pucharowych.',
              'Failed to load cup standings.',
            ),
        );
        this.loading.set(false);
      },
    });
  }

  setTieBreaker(mode: CupGroupTieBreaker): void {
    if (this.activeTieBreaker() === mode) return;
    this.selectedTieBreaker.set(mode);
  }

  setCrossMethod(mode: CupCrossGroupRankingMethod): void {
    if (this.activeCrossMethod() === mode) return;
    this.selectedCrossMethod.set(mode);
  }

  openPairingModal(): void {
    if (!this.allGroupMatchesCompleted()) return;
    const data = this.standings();
    if (
      data?.requiresTieResolution &&
      this.pendingTieBreakEntries().length > 0 &&
      !data.hasExistingBracket &&
      this.hasPlayedGroupMatches()
    ) {
      this.showTieResolutionModal.set(true);
      return;
    }
    const suggested = data?.suggestedSlots ?? [];
    if (suggested.length === 0) return;
    this.draftSlots.set(this.cloneSlots(suggested));
    this.selectedPick.set(null);
    this.showPairingModal.set(true);
  }

  openTieResolutionModal(): void {
    if (!this.allGroupMatchesCompleted() || this.pendingTieBreakEntries().length === 0) return;
    this.showTieResolutionModal.set(true);
  }

  closeTieResolutionModal(): void {
    this.showTieResolutionModal.set(false);
  }

  onTieResolved(res: CupBracketResponse): void {
    this.showTieResolutionModal.set(false);
    this.seasonService.getSeasonById(this.seasonId()).subscribe((s) => {
      this.seasonUpdatedOut.emit(s);
    });
    this.tieResolvedOut.emit(res);
    this.fetchStandings(
      this.seasonId(),
      this.isReadOnly(),
      this.season()?.liveCode ?? null,
      this.selectedTieBreaker(),
      this.selectedCrossMethod(),
    );
    this.toast.show(
      this.i18n.pick(
        'Rozstrzygnięto remis i wygenerowano drabinkę.',
        'Tie resolved and bracket generated.',
      ),
    );
  }

  closePairingModal(): void {
    this.showPairingModal.set(false);
    this.selectedPick.set(null);
  }

  resetDraftSlots(): void {
    const suggested = this.standings()?.suggestedSlots ?? [];
    this.draftSlots.set(this.cloneSlots(suggested));
    this.selectedPick.set(null);
  }

  shuffleEntryRound(): void {
    const rounds = this.groupedDraftRounds();
    if (rounds.length === 0) return;
    const entryRoundName = rounds[0].round;
    const currentSlots = this.cloneSlots(this.draftSlots());
    const entrySlots = currentSlots.filter((s) => s.round === entryRoundName);

    type ParticipantRef = {
      entryId: string | null;
      teamId: string | null;
      name: string | null;
      playerIds: string[];
    };

    const pool: ParticipantRef[] = [];
    for (const s of entrySlots) {
      if (s.homeEntryId || s.homeName) {
        pool.push({
          entryId: s.homeEntryId ?? null,
          teamId: s.homeTeamId ?? null,
          name: s.homeName ?? null,
          playerIds: [...(s.homePlayerIds ?? [])],
        });
      }
      if (s.awayEntryId || s.awayName) {
        pool.push({
          entryId: s.awayEntryId ?? null,
          teamId: s.awayTeamId ?? null,
          name: s.awayName ?? null,
          playerIds: [...(s.awayPlayerIds ?? [])],
        });
      }
    }

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    let cursor = 0;
    const updated = currentSlots.map((slot) => {
      if (slot.round !== entryRoundName) return slot;
      const home = cursor < pool.length ? pool[cursor++] : null;
      const away = cursor < pool.length ? pool[cursor++] : null;
      const awayBye = Boolean(home && !away);
      return {
        ...slot,
        homeEntryId: home?.entryId ?? null,
        homeTeamId: home?.teamId ?? null,
        homeName: home?.name ?? null,
        homePlayerIds: home?.playerIds ?? [],
        homeBye: false,
        awayEntryId: away?.entryId ?? null,
        awayTeamId: away?.teamId ?? null,
        awayName: away?.name ?? null,
        awayPlayerIds: away?.playerIds ?? [],
        awayBye,
        winnerEntryId: awayBye && home?.entryId ? home.entryId : null,
      };
    });

    this.draftSlots.set(updated);
    this.selectedPick.set(null);
  }

  isAwaitingSlotSide(slotId: string, side: 'HOME' | 'AWAY'): boolean {
    return this.awaitingSlotSideKeys().has(`${slotId}::${side}`);
  }

  onPickSlotSide(slot: CupBracketSlot, side: 'HOME' | 'AWAY'): void {
    if (this.isAwaitingSlotSide(slot.slotId, side)) {
      return;
    }

    const current = this.selectedPick();
    if (!current) {
      this.selectedPick.set({ slotId: slot.slotId, side });
      return;
    }
    if (current.slotId === slot.slotId && current.side === side) {
      this.selectedPick.set(null);
      return;
    }

    const slots = this.cloneSlots(this.draftSlots());
    const sourceSlot = slots.find((s) => s.slotId === current.slotId);
    const targetSlot = slots.find((s) => s.slotId === slot.slotId);
    if (!sourceSlot || !targetSlot) {
      this.selectedPick.set(null);
      return;
    }

    if (sourceSlot.round !== targetSlot.round) {
      this.selectedPick.set({ slotId: slot.slotId, side });
      this.toast.show(
        this.i18n.pick(
          'Zamiana możliwa w obrębie tej samej rundy.',
          'Swapping is available within the same round.',
        ),
      );
      return;
    }

    const readSide = (s: CupBracketSlot, sd: 'HOME' | 'AWAY') =>
      sd === 'HOME'
        ? {
            entryId: s.homeEntryId ?? null,
            teamId: s.homeTeamId ?? null,
            name: s.homeName ?? null,
            playerIds: [...(s.homePlayerIds ?? [])],
            bye: Boolean(s.homeBye),
          }
        : {
            entryId: s.awayEntryId ?? null,
            teamId: s.awayTeamId ?? null,
            name: s.awayName ?? null,
            playerIds: [...(s.awayPlayerIds ?? [])],
            bye: Boolean(s.awayBye),
          };

    const writeSide = (
      s: CupBracketSlot,
      sd: 'HOME' | 'AWAY',
      val: { entryId: string | null; teamId: string | null; name: string | null; playerIds: string[]; bye: boolean },
    ) => {
      if (sd === 'HOME') {
        s.homeEntryId = val.entryId;
        s.homeTeamId = val.teamId;
        s.homeName = val.name;
        s.homePlayerIds = val.playerIds;
        s.homeBye = val.bye;
      } else {
        s.awayEntryId = val.entryId;
        s.awayTeamId = val.teamId;
        s.awayName = val.name;
        s.awayPlayerIds = val.playerIds;
        s.awayBye = val.bye;
      }
    };

    const a = readSide(sourceSlot, current.side);
    const b = readSide(targetSlot, side);
    writeSide(sourceSlot, current.side, b);
    writeSide(targetSlot, side, a);

    for (const affected of [sourceSlot, targetSlot]) {
      const hasHome = Boolean(affected.homeEntryId || affected.homeName);
      const hasAway = Boolean(affected.awayEntryId || affected.awayName);
      const awaitHome = this.isAwaitingSlotSide(affected.slotId, 'HOME');
      const awaitAway = this.isAwaitingSlotSide(affected.slotId, 'AWAY');
      affected.homeBye = !awaitHome && !hasHome && hasAway;
      affected.awayBye = !awaitAway && !hasAway && hasHome;
      if (affected.awayBye && affected.homeEntryId) {
        affected.winnerEntryId = affected.homeEntryId;
      } else if (affected.homeBye && affected.awayEntryId) {
        affected.winnerEntryId = affected.awayEntryId;
      } else {
        affected.winnerEntryId = null;
      }
    }

    this.draftSlots.set(slots);
    this.selectedPick.set(null);
  }

  async confirmGenerateBracket(): Promise<void> {
    if (!this.canGenerateBracket() || this.generating()) return;

    const hasExisting = Boolean(this.standings()?.hasExistingBracket);
    if (hasExisting) {
      const ok = await this.confirmDialog.confirm({
        title: this.i18n.pick('Nadpisać pary drabinki?', 'Overwrite bracket pairs?'),
        message: this.i18n.pick(
          'Drabinka pucharowa ma już zapisane pary. Czy na pewno chcesz wygenerować i zapisać nowe rozstawienie?',
          'The knockout bracket already has saved pairs. Do you want to overwrite them with the new seeding?',
        ),
        confirmText: this.i18n.pick('Nadpisz pary', 'Overwrite pairs'),
        variant: 'danger',
      });
      if (!ok) return;
    }

    this.generating.set(true);
    this.seasonService
      .generateCupBracket(this.seasonId(), {
        slots: this.draftSlots(),
        overwriteExisting: hasExisting,
      })
      .subscribe({
        next: (updatedSeason) => {
          this.generating.set(false);
          this.closePairingModal();
          this.seasonUpdatedOut.emit(updatedSeason);
          this.fetchStandings(
            this.seasonId(),
            this.isReadOnly(),
            this.season()?.liveCode ?? null,
            this.selectedTieBreaker(),
            this.selectedCrossMethod(),
          );
          this.toast.show(
            this.i18n.pick(
              'Wygenerowano i zapisano pary drabinki pucharowej.',
              'Knockout bracket pairs generated and saved.',
            ),
          );
        },
        error: (err) => {
          this.generating.set(false);
          this.toast.show(
            err?.error?.message ||
              this.i18n.pick(
                'Nie udało się zapisać par drabinki.',
                'Failed to save knockout bracket pairs.',
              ),
            'error',
          );
        },
      });
  }

  rowZoneClass(row: CupStandingRow): string {
    if (row.swissZone === 'DIRECT_KNOCKOUT' || row.qualificationStatus === 'DIRECT') {
      return 'row--qual-direct';
    }
    if (row.swissZone === 'PLAYOFF' || row.qualificationStatus === 'CROSS_GROUP_QUALIFIED' || row.qualificationStatus === 'PLAYOFF') {
      return 'row--qual-playoff';
    }
    if (row.qualificationStatus === 'ELIMINATED' || row.swissZone === 'ELIMINATED') {
      return 'row--qual-eliminated';
    }
    return '';
  }

  swissDirectRoundLabel = computed<string>(() => {
    const size = this.standings()?.knockoutTargetSize ?? this.season()?.cupConfig?.knockoutTargetSize ?? 16;
    switch (size) {
      case 2:
        return this.i18n.pick('Finał', 'Final');
      case 4:
        return '1/2';
      case 8:
        return '1/4';
      case 32:
        return '1/16';
      default:
        return '1/8';
    }
  });

  swissZoneLabel(row: CupStandingRow): string {
    if (row.swissZone === 'DIRECT_KNOCKOUT') {
      return this.swissDirectRoundLabel();
    }
    if (row.swissZone === 'PLAYOFF') {
      return this.i18n.pick('Baraż', 'Play-off');
    }
    return this.i18n.pick('Poza', 'Out');
  }

  roundLabel(round: string): string {
    switch (round) {
      case 'PLAYOFF_32':
        return this.i18n.pick('Baraże play-off (1/32)', 'Play-offs (R64)');
      case 'PLAYOFF_16':
        return this.i18n.pick('Baraże play-off (1/16)', 'Knockout Play-offs');
      case 'PLAYOFF_8':
        return this.i18n.pick('Baraże play-off (1/8)', 'Play-offs (R16)');
      case 'PLAYOFF_4':
        return this.i18n.pick('Baraże play-off (1/4)', 'Play-offs (QF)');
      case 'PLAYOFF_2':
        return this.i18n.pick('Baraż o finał', 'Final Play-off');
      case 'ROUND_OF_32':
        return this.i18n.pick('1/16 Finału', 'Round of 32');
      case 'ROUND_OF_16':
        return this.i18n.pick('1/8 Finału', 'Round of 16');
      case 'QUARTER_FINAL':
        return this.i18n.pick('Ćwierćfinały (1/4)', 'Quarter-finals');
      case 'SEMI_FINAL':
        return this.i18n.pick('Półfinały (1/2)', 'Semi-finals');
      case 'FINAL':
        return this.i18n.pick('Finał', 'Final');
      default:
        return round;
    }
  }

  hasClubCrest(row: { teamId?: string | null; shield?: any; assetId?: number | null; logoUrl?: string | null }): boolean {
    return Boolean(row.teamId || row.shield || row.assetId || row.logoUrl);
  }

  entryPlayerImages(row: { playerIds?: string[]; playerImageUrls?: string[] }): string[] {
    if (!row.playerIds?.length) return [];
    const urls = row.playerImageUrls ?? [];
    return row.playerIds.map((_, idx) => urls[idx] || '');
  }

  private cloneSlots(slots: CupBracketSlot[]): CupBracketSlot[] {
    return slots.map((s) => ({
      ...s,
      homePlayerIds: [...(s.homePlayerIds ?? [])],
      awayPlayerIds: [...(s.awayPlayerIds ?? [])],
    }));
  }
}
