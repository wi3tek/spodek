import { CupStageStructure } from '../../core/models/season.model';

export interface CupQualificationInput {
  stageStructure: CupStageStructure;
  groupSizes: number[];
  knockoutTargetSize: number;
  swissSize?: number;
  swissRounds?: number;
  entriesCount?: number;
}

export interface CupQualificationPlan {
  valid: boolean;
  totalParticipants: number;
  groupCount: number;
  minGroupSize: number;
  directPerGroup: number;
  crossQualifiersCount: number;
  crossSourcePosition: number;
  summaryPl: string;
  summaryEn: string;
  errorsPl: string[];
  errorsEn: string[];
}

export function distributeParticipantsIntoGroups(
  totalParticipants: number,
  groupCount: number,
): number[] {
  const count = Math.max(1, Math.floor(groupCount));
  const total = Math.max(count, Math.floor(totalParticipants));
  const base = Math.floor(total / count);
  const remainder = total % count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}

function formatEnglishOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function computeCupQualificationPlan(input: CupQualificationInput): CupQualificationPlan {
  const target = Math.max(2, Math.floor(input.knockoutTargetSize || 8));

  if (input.stageStructure === 'BRACKET_ONLY') {
    const plannedCount = Math.max(0, Math.floor(input.swissSize ?? input.entriesCount ?? 0));
    const errorsPl: string[] = [];
    const errorsEn: string[] = [];
    if (plannedCount < 2) {
      errorsPl.push('Drabinka wymaga co najmniej 2 uczestników.');
      errorsEn.push('Bracket requires at least 2 participants.');
    } else if (target < plannedCount) {
      errorsPl.push(
        `Wielkość drabinki (${target}) jest mniejsza niż wybrana liczba uczestników (${plannedCount}).`,
      );
      errorsEn.push(
        `Bracket size (${target}) is smaller than selected participants count (${plannedCount}).`,
      );
    } else if (target / 2 >= plannedCount) {
      errorsPl.push(
        `Dla ${plannedCount} uczestników właściwa wielkość drabinki to ${target / 2} (nie ${target} — powstałyby puste pary BYE vs BYE).`,
      );
      errorsEn.push(
        `For ${plannedCount} participants the valid bracket size is ${target / 2} (not ${target} — it would create empty BYE vs BYE matches).`,
      );
    }
    const byeCount = plannedCount >= 2 && errorsPl.length === 0 ? Math.max(0, target - plannedCount) : 0;
    const byePl = byeCount > 0 ? ` (${byeCount} wolnych losów BYE)` : '';
    const byeEn = byeCount > 0 ? ` (${byeCount} BYE slots)` : '';
    return {
      valid: errorsPl.length === 0,
      totalParticipants: plannedCount,
      groupCount: 0,
      minGroupSize: 0,
      directPerGroup: 0,
      crossQualifiersCount: 0,
      crossSourcePosition: 0,
      summaryPl: `Uczestnicy: ${plannedCount} • Drabinka na ${target} miejsc${byePl}`,
      summaryEn: `Participants: ${plannedCount} • ${target}-team bracket${byeEn}`,
      errorsPl,
      errorsEn,
    };
  }

  if (input.stageStructure === 'SWISS_PLUS_BRACKET') {
    const swissTotal = Math.max(0, Math.floor(input.swissSize ?? input.groupSizes[0] ?? 0));
    const rounds = Math.max(1, Math.floor(input.swissRounds ?? 8));
    const direct = Math.max(1, Math.floor(target / 2));
    const playoffEnd = swissTotal > 0 ? Math.min(swissTotal, direct + target) : direct + target;
    const errorsPl: string[] = [];
    const errorsEn: string[] = [];
    if (swissTotal > 0 && target > swissTotal) {
      errorsPl.push(`Rozmiar drabinki (${target}) nie może przekraczać liczby uczestników (${swissTotal}).`);
      errorsEn.push(`Bracket size (${target}) cannot exceed total participants (${swissTotal}).`);
    }
    if (swissTotal >= 2 && rounds >= swissTotal) {
      errorsPl.push(
        `Liczba kolejek (${rounds}) musi być mniejsza niż liczba uczestników (${swissTotal}).`,
      );
      errorsEn.push(
        `Number of matchdays (${rounds}) must be smaller than participants count (${swissTotal}).`,
      );
    }
    return {
      valid: errorsPl.length === 0,
      totalParticipants: swissTotal,
      groupCount: 1,
      minGroupSize: swissTotal,
      directPerGroup: direct,
      crossQualifiersCount: Math.max(0, playoffEnd - direct),
      crossSourcePosition: direct + 1,
      summaryPl: `${rounds} kol. (${rounds} meczów/drużynę) • Awansują: 1–${direct} bezpośrednio, ${direct + 1}–${playoffEnd} do baraży`,
      summaryEn: `${rounds} matchdays (${rounds} games/team) • Advance: 1–${direct} directly, ${direct + 1}–${playoffEnd} to play-offs`,
      errorsPl,
      errorsEn,
    };
  }

  const sizes = input.groupSizes.map((s) => Math.max(0, Math.floor(Number(s) || 0)));
  const groupCount = sizes.length;
  const totalParticipants = sizes.reduce((sum, s) => sum + s, 0);
  const minGroupSize = groupCount > 0 ? Math.min(...sizes) : 0;
  const directPerGroup = groupCount > 0 ? Math.floor(target / groupCount) : 0;
  const crossQualifiersCount =
    groupCount > 0 ? Math.max(0, target - directPerGroup * groupCount) : 0;
  const crossSourcePosition = directPerGroup + 1;

  const errorsPl: string[] = [];
  const errorsEn: string[] = [];

  if (groupCount === 0) {
    errorsPl.push('Dodaj co najmniej jedną grupę.');
    errorsEn.push('Add at least one group.');
  } else {
    if (sizes.some((s) => s < 3)) {
      errorsPl.push('Każda grupa musi liczyć co najmniej 3 uczestników (dla 2 drużyn wybierz czystą drabinkę).');
      errorsEn.push('Each group must have at least 3 participants (use Bracket Only for 2 teams).');
    }
    if (target > totalParticipants) {
      errorsPl.push(
        `Rozmiar drabinki (${target}) nie może przekraczać liczby uczestników (${totalParticipants}).`,
      );
      errorsEn.push(
        `Bracket size (${target}) cannot exceed total participants (${totalParticipants}).`,
      );
    }
    if (directPerGroup > minGroupSize) {
      errorsPl.push(
        `Liczba bezpośrednich awansów z grupy (${directPerGroup}) przekracza rozmiar najmniejszej grupy (${minGroupSize}).`,
      );
      errorsEn.push(
        `Direct qualifiers per group (${directPerGroup}) exceed the smallest group size (${minGroupSize}).`,
      );
    }
    if (crossQualifiersCount > groupCount) {
      errorsPl.push(
        `Liczba dodatkowych miejsc awansujących (${crossQualifiersCount}) nie może przekraczać liczby grup (${groupCount}).`,
      );
      errorsEn.push(
        `Additional cross-group spots (${crossQualifiersCount}) cannot exceed the number of groups (${groupCount}).`,
      );
    }
    if (crossQualifiersCount > 0) {
      const eligibleGroups = sizes.filter((s) => s >= crossSourcePosition).length;
      if (eligibleGroups < crossQualifiersCount) {
        errorsPl.push(
          `Za mało grup ma co najmniej ${crossSourcePosition} uczestników, aby wyłonić ${crossQualifiersCount} dodatkowych awansujących.`,
        );
        errorsEn.push(
          `Not enough groups have at least ${crossSourcePosition} participants to supply ${crossQualifiersCount} cross-group qualifiers.`,
        );
      }
    }
  }

  let summaryPl: string;
  let summaryEn: string;
  if (groupCount === 0) {
    summaryPl = 'Brak zdefiniowanych grup';
    summaryEn = 'No groups configured';
  } else if (crossQualifiersCount === 0) {
    summaryPl = `Awansują: ${directPerGroup} z każdej grupy`;
    summaryEn = `Advance: ${directPerGroup} from each group`;
  } else if (directPerGroup === 0) {
    summaryPl = `Awansują: ${crossQualifiersCount} najlepsze z 1. miejsc`;
    summaryEn = `Advance: ${crossQualifiersCount} best 1st-placed`;
  } else {
    const ord = formatEnglishOrdinal(crossSourcePosition);
    summaryPl = `Awansują: ${directPerGroup} z każdej grupy + ${crossQualifiersCount} najlepsze z ${crossSourcePosition}. miejsc`;
    summaryEn = `Advance: ${directPerGroup} from each group + ${crossQualifiersCount} best ${ord}-placed`;
  }

  return {
    valid: errorsPl.length === 0,
    totalParticipants,
    groupCount,
    minGroupSize,
    directPerGroup,
    crossQualifiersCount,
    crossSourcePosition,
    summaryPl,
    summaryEn,
    errorsPl,
    errorsEn,
  };
}
