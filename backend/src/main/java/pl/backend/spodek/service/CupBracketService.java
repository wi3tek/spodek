package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.CupBracketDtos.*;
import pl.backend.spodek.dto.TeamShieldDto;
import pl.backend.spodek.event.LiveEventPublisher;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.InputSanitizer;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class CupBracketService {

    private static final Map<String, Integer> ROUND_ORDER = Map.ofEntries(
            Map.entry("ROUND_OF_64", 0),
            Map.entry("PLAYOFF_32", 1),
            Map.entry("ROUND_OF_32", 2),
            Map.entry("PLAYOFF_16", 3),
            Map.entry("ROUND_OF_16", 4),
            Map.entry("PLAYOFF_8", 5),
            Map.entry("QUARTER_FINAL", 6),
            Map.entry("PLAYOFF_4", 7),
            Map.entry("SEMI_FINAL", 8),
            Map.entry("PLAYOFF_2", 9),
            Map.entry("THIRD_PLACE", 10),
            Map.entry("FINAL", 11)
    );

    private static final Set<String> KNOCKOUT_ROUNDS = ROUND_ORDER.keySet();

    private final SeasonRepository seasonRepository;
    private final MatchRepository matchRepository;
    private final AdminService adminService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final PlayerRepository playerRepository;
    private final LiveEventPublisher liveEventPublisher;
    private final ObjectProvider<SeasonService> seasonServiceProvider;

    public static int roundOrder(String round) {
        if (round == null || round.isBlank()) {
            return 99;
        }
        return ROUND_ORDER.getOrDefault(round.trim().toUpperCase(Locale.ROOT), 99);
    }

    public static boolean isKnockoutRound(String round) {
        return round != null && !round.isBlank() && KNOCKOUT_ROUNDS.contains(round.trim().toUpperCase(Locale.ROOT));
    }

    public CupBracketResponse getBracket(String seasonId) {
        Season season = loadCupSeasonOrThrow(seasonId);
        return getBracket(season);
    }

    public CupBracketResponse getBracket(Season season) {
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        List<Season.CupBracketSlot> slots = cfg.getCupBracketSlots() != null
                ? cfg.getCupBracketSlots()
                : List.of();
        List<Match> allMatches = matchRepository.findBySeasonId(season.getId());
        return buildBracketResponse(season, cfg, slots, allMatches);
    }

    /**
     * Rozbudowuje początkowe sloty drabinki o wszystkie kolejne rundy aż do Finału (i opcjonalnie meczu o 3. miejsce),
     * spina nextSlotId / nextSlotSide oraz automatycznie rozstrzyga wolne losy (BYE) — bez mutacji konfiguracji.
     */
    public List<Season.CupBracketSlot> buildBracketTree(
            Season.CupConfig cfg,
            List<Season.CupBracketSlot> initialSlots
    ) {
        if (cfg == null) {
            throw new IllegalStateException("Brak konfiguracji pucharu.");
        }
        if (initialSlots == null || initialSlots.isEmpty()) {
            return new ArrayList<>();
        }

        Map<String, List<Season.CupBracketSlot>> byRound = new LinkedHashMap<>();
        for (Season.CupBracketSlot slot : initialSlots) {
            if (slot == null || slot.getRound() == null || slot.getRound().isBlank()) {
                continue;
            }
            String round = slot.getRound().trim().toUpperCase(Locale.ROOT);
            slot.setRound(round);
            if (slot.getSlotId() == null || slot.getSlotId().isBlank()) {
                slot.setSlotId(round + "-" + (slot.getSlotIndex() + 1));
            }
            if (slot.getTieId() == null || slot.getTieId().isBlank()) {
                slot.setTieId(slot.getSlotId());
            }
            byRound.computeIfAbsent(round, k -> new ArrayList<>()).add(slot);
        }

        for (List<Season.CupBracketSlot> roundSlots : byRound.values()) {
            roundSlots.sort(Comparator.comparingInt(Season.CupBracketSlot::getSlotIndex));
        }

        String currentRound = resolveMainEntryRound(byRound);
        while (currentRound != null) {
            List<Season.CupBracketSlot> currentSlots = byRound.get(currentRound);
            if (currentSlots == null || currentSlots.size() <= 1 || "FINAL".equals(currentRound) || "THIRD_PLACE".equals(currentRound)) {
                break;
            }

            if ("SEMI_FINAL".equals(currentRound) && cfg.isThirdPlaceMatch()) {
                byRound.computeIfAbsent("THIRD_PLACE", k -> new ArrayList<>(List.of(createEmptySlot("THIRD_PLACE", 0))));
            }

            String nextRound = resolveNextRoundName(currentRound, currentSlots.size());
            if (nextRound == null) {
                break;
            }

            int nextCount = Math.max(1, currentSlots.size() / 2);
            List<Season.CupBracketSlot> nextSlots = byRound.computeIfAbsent(nextRound, k -> {
                List<Season.CupBracketSlot> created = new ArrayList<>(nextCount);
                for (int i = 0; i < nextCount; i++) {
                    created.add(createEmptySlot(nextRound, i));
                }
                return created;
            });
            nextSlots.sort(Comparator.comparingInt(Season.CupBracketSlot::getSlotIndex));

            for (int i = 0; i < currentSlots.size(); i++) {
                Season.CupBracketSlot source = currentSlots.get(i);
                int targetIdx = i / 2;
                if (targetIdx < nextSlots.size() && (source.getNextSlotId() == null || source.getNextSlotId().isBlank())) {
                    source.setNextSlotId(nextSlots.get(targetIdx).getSlotId());
                    source.setNextSlotSide(i % 2 == 0 ? "HOME" : "AWAY");
                }
            }
            currentRound = nextRound;
        }

        List<Season.CupBracketSlot> allOrdered = new ArrayList<>();
        byRound.values().forEach(allOrdered::addAll);
        allOrdered.sort(slotOrderComparator());

        reconcileSlotsInternal(cfg, allOrdered, List.of());
        return allOrdered;
    }

    public List<Season.CupBracketSlot> initializeBracketTree(
            Season.CupConfig cfg,
            List<Season.CupBracketSlot> initialSlots
    ) {
        List<Season.CupBracketSlot> allOrdered = buildBracketTree(cfg, initialSlots);
        cfg.setCupBracketSlots(allOrdered);
        return allOrdered;
    }

    public void validateKnockoutMatchBeforeFinish(Match match) {
        if (match == null || !match.isFinished() || match.getSeasonId() == null) {
            return;
        }
        String tieId = match.getCupTieId();
        if (tieId == null || tieId.isBlank()) {
            return;
        }
        Season season = seasonRepository.findById(match.getSeasonId()).orElse(null);
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return;
        }
        Season.CupConfig cfg = season.getCupConfig();
        Season.CupBracketSlot slot = findSlotByTieOrId(cfg.getCupBracketSlots(), tieId);
        if (slot == null) {
            return;
        }

        if (slot.isHomeBye() || slot.isAwayBye()) {
            throw new IllegalStateException("Ten pojedynek został już rozstrzygnięty wolnym losem (BYE).");
        }
        if (isBlank(slot.getHomeEntryId()) || isBlank(slot.getAwayEntryId())) {
            throw new IllegalStateException("Slot drabinki nie ma jeszcze obu przypisanych uczestników.");
        }

        boolean twoLegged = isSlotTwoLegged(cfg, slot);
        int hg = match.getHomeSide() != null ? match.getHomeSide().getGoals() : 0;
        int ag = match.getAwaySide() != null ? match.getAwaySide().getGoals() : 0;
        boolean hasPk = !isBlank(match.getPenaltyWinnerSide());

        if (!twoLegged) {
            if (hg == ag && !hasPk) {
                throw new IllegalArgumentException("Remis w meczu pucharowym — wymagane rozstrzygnięcie w rzutach karnych (PK).");
            }
            if (hg != ag && hasPk) {
                throw new IllegalArgumentException("Rzuty karne (PK) przysługują wyłącznie przy remisie bramkowym.");
            }
            return;
        }

        int leg = match.getLegNumber() != null ? match.getLegNumber() : 1;
        if (leg == 1) {
            if (hasPk) {
                throw new IllegalArgumentException("Rzuty karne (PK) w dwumeczu rozgrywa się dopiero w rewanżu.");
            }
            return;
        }

        List<Match> existingFinished = matchRepository.findBySeasonIdAndFinished(season.getId(), true).stream()
                .filter(m -> tieId.equals(m.getCupTieId()))
                .filter(m -> match.getId() == null || !match.getId().equals(m.getId()))
                .toList();
        if (existingFinished.isEmpty()) {
            return;
        }

        List<Match> combined = new ArrayList<>(existingFinished);
        combined.add(match);
        AggregateTotals totals = computeAggregateTotals(slot, combined, cfg.getBracketMode());
        if (totals.homeGoals == totals.awayGoals && !hasPk) {
            throw new IllegalArgumentException("Remis w dwumeczu — w rewanżu wymagane jest rozstrzygnięcie w rzutach karnych (PK).");
        }
        if (totals.homeGoals != totals.awayGoals && hasPk) {
            throw new IllegalArgumentException("Rzuty karne (PK) przysługują wyłącznie przy remisie w dwumeczu.");
        }
    }

    public void reconcileSeasonSlotsInPlace(Season season, List<Match> finishedKnockoutMatches) {
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return;
        }
        List<Season.CupBracketSlot> slots = season.getCupConfig().getCupBracketSlots();
        if (slots == null || slots.isEmpty()) {
            return;
        }
        slots.sort(slotOrderComparator());
        reconcileSlotsInternal(season.getCupConfig(), slots, finishedKnockoutMatches);
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public void reconcileBracketForSeason(String seasonId) {
        if (isBlank(seasonId)) {
            return;
        }
        Season season = seasonRepository.findById(seasonId).orElse(null);
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return;
        }
        List<Season.CupBracketSlot> slots = season.getCupConfig().getCupBracketSlots();
        if (slots == null || slots.isEmpty()) {
            return;
        }

        List<Match> finishedKnockoutMatches = matchRepository.findBySeasonIdAndFinished(seasonId, true).stream()
                .filter(m -> !isBlank(m.getCupTieId()) || isKnockoutRound(m.getCupStage()))
                .toList();

        reconcileSeasonSlotsInPlace(season, finishedKnockoutMatches);
        seasonRepository.save(season);
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public CupBracketResponse awardWalkover(String seasonId, String slotId, CupWalkoverRequest request) {
        Season season = loadCupSeasonOrThrow(seasonId);
        if ("FINISHED".equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Zakończony puchar nie może być modyfikowany.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone. Walkowery są zablokowane.");
        }
        List<Season.CupBracketSlot> slots = requireBracketSlots(cfg);
        Season.CupBracketSlot slot = findSlotByIdOrThrow(slots, slotId);

        List<Match> allMatches = matchRepository.findBySeasonId(seasonId);
        List<Match> finishedKnockout = filterFinishedKnockout(allMatches);
        Map<String, List<Match>> finishedByTie = groupMatchesByTie(finishedKnockout);

        assertDownstreamEditable(cfg, slots, slot, finishedByTie);

        if (request != null && request.clearExisting()) {
            int maxSeq = CupScheduleService.maxPlayedSeq(cfg);
            if (!slot.isWalkover() || slot.getPlayedSeq() == null || slot.getPlayedSeq() != maxSeq) {
                throw new IllegalArgumentException("W pucharze można cofnąć wyłącznie ostatnio rozegraną pozycję terminarza.");
            }
            slot.setWalkover(false);
            slot.setWalkoverReason(null);
            slot.setWalkoverNote(null);
            slot.setWinnerEntryId(null);
            slot.setPlayedSeq(null);
        } else {
            String winnerEntryId = resolveWalkoverWinnerEntryId(slot, request);
            String reason = normalizeWalkoverReason(request != null ? request.reason() : null);
            String note = request != null
                    ? InputSanitizer.trimBounded(request.note(), "Notatka walkowera", 200, false)
                    : null;
            slot.setWalkover(true);
            slot.setWalkoverReason(reason);
            slot.setWalkoverNote(note != null && !note.isBlank() ? note : null);
            slot.setWinnerEntryId(winnerEntryId);
            slot.setPlayedSeq(CupScheduleService.nextPlayedSeq(cfg));
        }

        slots.sort(slotOrderComparator());
        reconcileSlotsInternal(cfg, slots, finishedKnockout);
        Season saved = seasonRepository.save(season);
        publishLive(saved);
        return buildBracketResponse(saved, saved.getCupConfig(), saved.getCupConfig().getCupBracketSlots(), allMatches);
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public CupBracketResponse undoWalkover(String seasonId, String slotId) {
        Season season = loadCupSeasonOrThrow(seasonId);
        if ("FINISHED".equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Zakończony puchar nie może być modyfikowany.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone. Walkowery są zablokowane.");
        }
        List<Season.CupBracketSlot> slots = requireBracketSlots(cfg);
        Season.CupBracketSlot slot = findSlotByIdOrThrow(slots, slotId);

        if (!slot.isWalkover()) {
            throw new IllegalArgumentException("Ten slot drabinki nie jest rozstrzygnięty walkowerem.");
        }
        int maxSeq = CupScheduleService.maxPlayedSeq(cfg);
        if (slot.getPlayedSeq() == null || slot.getPlayedSeq() != maxSeq) {
            throw new IllegalArgumentException("W pucharze można cofnąć wyłącznie ostatnio rozegraną pozycję terminarza.");
        }

        slot.setWalkover(false);
        slot.setWalkoverReason(null);
        slot.setWalkoverNote(null);
        slot.setWinnerEntryId(null);
        slot.setPlayedSeq(null);

        List<Match> allMatches = matchRepository.findBySeasonId(seasonId);
        List<Match> finishedKnockout = filterFinishedKnockout(allMatches);
        slots.sort(slotOrderComparator());
        reconcileSlotsInternal(cfg, slots, finishedKnockout);
        Season saved = seasonRepository.save(season);
        publishLive(saved);
        return buildBracketResponse(saved, saved.getCupConfig(), saved.getCupConfig().getCupBracketSlots(), allMatches);
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public CupBracketResponse swapSlotParticipants(String seasonId, SwapCupBracketSlotsRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Brak danych zamiany par.");
        }
        String sourceSide = normalizeSide(request.sourceSide());
        String targetSide = normalizeSide(request.targetSide());

        Season season = loadCupSeasonOrThrow(seasonId);
        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone. Walkowery są zablokowane.");
        }
        List<Season.CupBracketSlot> slots = requireBracketSlots(cfg);

        Season.CupBracketSlot source = findSlotByIdOrThrow(slots, request.sourceSlotId());
        Season.CupBracketSlot target = findSlotByIdOrThrow(slots, request.targetSlotId());

        List<Match> allMatches = matchRepository.findBySeasonId(seasonId);
        List<Match> finishedKnockout = filterFinishedKnockout(allMatches);
        Map<String, List<Match>> finishedByTie = groupMatchesByTie(finishedKnockout);

        assertSlotEditable(source, finishedByTie);
        assertSlotEditable(target, finishedByTie);
        assertDownstreamEditable(cfg, slots, source, finishedByTie);
        if (!source.getSlotId().equals(target.getSlotId())) {
            assertDownstreamEditable(cfg, slots, target, finishedByTie);
        }

        SideSnapshot sourceSnap = snapshotSide(source, sourceSide);
        SideSnapshot targetSnap = snapshotSide(target, targetSide);

        applySideSnapshot(source, sourceSide, targetSnap);
        applySideSnapshot(target, targetSide, sourceSnap);

        clearManualResolutionIfChanged(source);
        clearManualResolutionIfChanged(target);

        slots.sort(slotOrderComparator());
        reconcileSlotsInternal(cfg, slots, finishedKnockout);
        Season saved = seasonRepository.save(season);
        publishLive(saved);
        return buildBracketResponse(saved, saved.getCupConfig(), saved.getCupConfig().getCupBracketSlots(), allMatches);
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public CupBracketResponse updateSlotPairing(
            String seasonId,
            String slotId,
            UpdateCupSlotPairingRequest request
    ) {
        if (request == null) {
            throw new IllegalArgumentException("Brak danych pary drabinki.");
        }
        Season season = loadCupSeasonOrThrow(seasonId);
        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone. Walkowery są zablokowane.");
        }
        List<Season.CupBracketSlot> slots = requireBracketSlots(cfg);
        Season.CupBracketSlot slot = findSlotByIdOrThrow(slots, slotId);

        List<Match> allMatches = matchRepository.findBySeasonId(seasonId);
        List<Match> finishedKnockout = filterFinishedKnockout(allMatches);
        Map<String, List<Match>> finishedByTie = groupMatchesByTie(finishedKnockout);

        assertSlotEditable(slot, finishedByTie);
        assertDownstreamEditable(cfg, slots, slot, finishedByTie);

        Map<String, SideSnapshot> knownEntries = collectKnownEntrySnapshots(season, cfg, slots);
        applyEntryToSide(slot, "HOME", request.homeEntryId(), request.homeBye(), knownEntries);
        applyEntryToSide(slot, "AWAY", request.awayEntryId(), request.awayBye(), knownEntries);
        clearManualResolutionIfChanged(slot);

        slots.sort(slotOrderComparator());
        reconcileSlotsInternal(cfg, slots, finishedKnockout);
        Season saved = seasonRepository.save(season);
        publishLive(saved);
        return buildBracketResponse(saved, saved.getCupConfig(), saved.getCupConfig().getCupBracketSlots(), allMatches);
    }

    // ==================== SILNIK DRABINKI ====================

    private void reconcileSlotsInternal(
            Season.CupConfig cfg,
            List<Season.CupBracketSlot> orderedSlots,
            List<Match> finishedKnockoutMatches
    ) {
        if (orderedSlots == null || orderedSlots.isEmpty()) {
            return;
        }
        Map<String, Season.CupBracketSlot> slotById = new LinkedHashMap<>();
        for (Season.CupBracketSlot s : orderedSlots) {
            if (s.getSlotId() != null) {
                slotById.put(s.getSlotId(), s);
            }
        }
        Map<String, List<Match>> matchesByTie = groupMatchesByTie(finishedKnockoutMatches);
        Map<String, List<Season.CupBracketSlot>> feedersByTargetKey = indexFeeders(orderedSlots);

        Season.CupBracketSlot thirdPlaceSlot = orderedSlots.stream()
                .filter(s -> "THIRD_PLACE".equalsIgnoreCase(s.getRound()))
                .findFirst()
                .orElse(null);

        for (Season.CupBracketSlot slot : orderedSlots) {
            String tieKey = !isBlank(slot.getTieId()) ? slot.getTieId() : slot.getSlotId();
            List<Match> slotMatches = matchesByTie.getOrDefault(tieKey, List.of());

            boolean homeCanArrive = hasActiveFeeder(feedersByTargetKey.get(feederKey(slot.getSlotId(), "HOME")), feedersByTargetKey);
            boolean awayCanArrive = hasActiveFeeder(feedersByTargetKey.get(feederKey(slot.getSlotId(), "AWAY")), feedersByTargetKey);

            TieEvaluation eval = evaluateTie(cfg, slot, slotMatches, homeCanArrive, awayCanArrive);
            slot.setWinnerEntryId(eval.winnerEntryId);

            if (!isBlank(slot.getNextSlotId()) && !isBlank(slot.getNextSlotSide())) {
                Season.CupBracketSlot target = slotById.get(slot.getNextSlotId());
                if (target != null && canOverwriteDownstreamSlot(target, matchesByTie)) {
                    String targetSide = normalizeSide(slot.getNextSlotSide());
                    if (!isBlank(eval.winnerEntryId)) {
                        SideSnapshot winnerSnap = snapshotEntryFromSlot(slot, eval.winnerEntryId);
                        applySideSnapshot(target, targetSide, winnerSnap);
                        setSideBye(target, targetSide, false);
                    } else if (isDeadSlot(slot, homeCanArrive, awayCanArrive)) {
                        clearSide(target, targetSide);
                        setSideBye(target, targetSide, true);
                    } else {
                        clearSide(target, targetSide);
                        setSideBye(target, targetSide, false);
                    }
                }
            }

            if ("SEMI_FINAL".equalsIgnoreCase(slot.getRound())
                    && cfg.isThirdPlaceMatch()
                    && thirdPlaceSlot != null
                    && canOverwriteDownstreamSlot(thirdPlaceSlot, matchesByTie)) {
                String tpSide = (slot.getSlotIndex() % 2 == 0) ? "HOME" : "AWAY";
                if (!isBlank(eval.winnerEntryId) && !isBlank(eval.loserEntryId)) {
                    SideSnapshot loserSnap = snapshotEntryFromSlot(slot, eval.loserEntryId);
                    applySideSnapshot(thirdPlaceSlot, tpSide, loserSnap);
                    setSideBye(thirdPlaceSlot, tpSide, false);
                } else if (!isBlank(eval.winnerEntryId) && isBlank(eval.loserEntryId)) {
                    clearSide(thirdPlaceSlot, tpSide);
                    setSideBye(thirdPlaceSlot, tpSide, true);
                } else if (isDeadSlot(slot, homeCanArrive, awayCanArrive)) {
                    clearSide(thirdPlaceSlot, tpSide);
                    setSideBye(thirdPlaceSlot, tpSide, true);
                } else {
                    clearSide(thirdPlaceSlot, tpSide);
                    setSideBye(thirdPlaceSlot, tpSide, false);
                }
            }
        }
    }

    private TieEvaluation evaluateTie(
            Season.CupConfig cfg,
            Season.CupBracketSlot slot,
            List<Match> finishedSlotMatches,
            boolean homeCanArrive,
            boolean awayCanArrive
    ) {
        if (!cfg.isDrawCompleted()) {
            return new TieEvaluation(null, null, null, null, null, false, false);
        }
        if (slot.isWalkover() && !isBlank(slot.getWinnerEntryId())) {
            String winnerId = slot.getWinnerEntryId();
            String winnerSide = resolveWinnerSide(slot, winnerId);
            String loserId = resolveOtherEntryId(slot, winnerId);
            Integer aggHome = "HOME".equals(winnerSide) ? 3 : ("AWAY".equals(winnerSide) ? 0 : null);
            Integer aggAway = "HOME".equals(winnerSide) ? 0 : ("AWAY".equals(winnerSide) ? 3 : null);
            return new TieEvaluation(aggHome, aggAway, winnerId, winnerSide, loserId, true, false);
        }

        if (finishedSlotMatches == null || finishedSlotMatches.isEmpty()) {
            if (!isBlank(slot.getHomeEntryId()) && isBlank(slot.getAwayEntryId())
                    && (slot.isAwayBye() || !awayCanArrive)) {
                slot.setAwayBye(true);
                return new TieEvaluation(null, null, slot.getHomeEntryId(), "HOME", null, true, false);
            }
            if (!isBlank(slot.getAwayEntryId()) && isBlank(slot.getHomeEntryId())
                    && (slot.isHomeBye() || !homeCanArrive)) {
                slot.setHomeBye(true);
                return new TieEvaluation(null, null, slot.getAwayEntryId(), "AWAY", null, true, false);
            }
            return new TieEvaluation(null, null, null, null, null, false, false);
        }

        List<Match> sortedMatches = finishedSlotMatches.stream()
                .sorted(Comparator
                        .comparing((Match m) -> m.getLegNumber() != null ? m.getLegNumber() : 1)
                        .thenComparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();

        AggregateTotals totals = computeAggregateTotals(slot, sortedMatches, cfg.getBracketMode());
        boolean twoLegged = isSlotTwoLegged(cfg, slot);

        if (!twoLegged) {
            Match deciding = sortedMatches.getLast();
            if (totals.homeGoals > totals.awayGoals) {
                return new TieEvaluation(totals.homeGoals, totals.awayGoals, slot.getHomeEntryId(), "HOME", slot.getAwayEntryId(), true, false);
            }
            if (totals.awayGoals > totals.homeGoals) {
                return new TieEvaluation(totals.homeGoals, totals.awayGoals, slot.getAwayEntryId(), "AWAY", slot.getHomeEntryId(), true, false);
            }
            String pkWinnerSideInSlot = resolvePenaltyWinnerSideInSlot(slot, deciding, cfg.getBracketMode());
            if ("HOME".equals(pkWinnerSideInSlot) && !isBlank(slot.getHomeEntryId())) {
                return new TieEvaluation(totals.homeGoals, totals.awayGoals, slot.getHomeEntryId(), "HOME", slot.getAwayEntryId(), true, false);
            }
            if ("AWAY".equals(pkWinnerSideInSlot) && !isBlank(slot.getAwayEntryId())) {
                return new TieEvaluation(totals.homeGoals, totals.awayGoals, slot.getAwayEntryId(), "AWAY", slot.getHomeEntryId(), true, false);
            }
            return new TieEvaluation(totals.homeGoals, totals.awayGoals, null, null, null, false, true);
        }

        // Dwumecz: zasada łącznego wyniku BEZ bramek wyjazdowych
        if (sortedMatches.size() < 2) {
            return new TieEvaluation(totals.homeGoals, totals.awayGoals, null, null, null, false, false);
        }

        if (totals.homeGoals > totals.awayGoals) {
            return new TieEvaluation(totals.homeGoals, totals.awayGoals, slot.getHomeEntryId(), "HOME", slot.getAwayEntryId(), true, false);
        }
        if (totals.awayGoals > totals.homeGoals) {
            return new TieEvaluation(totals.homeGoals, totals.awayGoals, slot.getAwayEntryId(), "AWAY", slot.getHomeEntryId(), true, false);
        }

        Match secondLeg = sortedMatches.stream()
                .filter(m -> Integer.valueOf(2).equals(m.getLegNumber()))
                .reduce((first, second) -> second)
                .orElse(sortedMatches.getLast());

        String pkWinnerSideInSlot = resolvePenaltyWinnerSideInSlot(slot, secondLeg, cfg.getBracketMode());
        if ("HOME".equals(pkWinnerSideInSlot) && !isBlank(slot.getHomeEntryId())) {
            return new TieEvaluation(totals.homeGoals, totals.awayGoals, slot.getHomeEntryId(), "HOME", slot.getAwayEntryId(), true, false);
        }
        if ("AWAY".equals(pkWinnerSideInSlot) && !isBlank(slot.getAwayEntryId())) {
            return new TieEvaluation(totals.homeGoals, totals.awayGoals, slot.getAwayEntryId(), "AWAY", slot.getHomeEntryId(), true, false);
        }
        return new TieEvaluation(totals.homeGoals, totals.awayGoals, null, null, null, false, true);
    }

    private AggregateTotals computeAggregateTotals(
            Season.CupBracketSlot slot,
            List<Match> matches,
            String bracketMode
    ) {
        int slotHomeGoals = 0;
        int slotAwayGoals = 0;
        for (Match m : matches) {
            int mh = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
            int ma = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;
            SideMapping mapping = resolveMatchSideMapping(slot, m, bracketMode);
            if (mapping.matchHomeIsSlotHome) {
                slotHomeGoals += mh;
                slotAwayGoals += ma;
            } else {
                slotHomeGoals += ma;
                slotAwayGoals += mh;
            }
        }
        return new AggregateTotals(slotHomeGoals, slotAwayGoals);
    }

    private String resolvePenaltyWinnerSideInSlot(
            Season.CupBracketSlot slot,
            Match match,
            String bracketMode
    ) {
        String rawWinnerSide = resolveRawPenaltyWinnerSide(match);
        if (rawWinnerSide == null) {
            return null;
        }
        SideMapping mapping = resolveMatchSideMapping(slot, match, bracketMode);
        if ("HOME".equals(rawWinnerSide)) {
            return mapping.matchHomeIsSlotHome ? "HOME" : "AWAY";
        }
        return mapping.matchHomeIsSlotHome ? "AWAY" : "HOME";
    }

    private String resolveRawPenaltyWinnerSide(Match match) {
        if (match == null) {
            return null;
        }
        if ("HOME".equalsIgnoreCase(match.getPenaltyWinnerSide())) {
            return "HOME";
        }
        if ("AWAY".equalsIgnoreCase(match.getPenaltyWinnerSide())) {
            return "AWAY";
        }
        if (match.getPenaltyHomeGoals() != null && match.getPenaltyAwayGoals() != null) {
            if (match.getPenaltyHomeGoals() > match.getPenaltyAwayGoals()) {
                return "HOME";
            }
            if (match.getPenaltyAwayGoals() > match.getPenaltyHomeGoals()) {
                return "AWAY";
            }
        }
        return null;
    }

    public boolean isMatchHomeSlotHome(Season.CupBracketSlot slot, Match match, String bracketMode) {
        return resolveMatchSideMapping(slot, match, bracketMode).matchHomeIsSlotHome;
    }

    private SideMapping resolveMatchSideMapping(
            Season.CupBracketSlot slot,
            Match match,
            String bracketMode
    ) {
        boolean participantsMode = Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equalsIgnoreCase(bracketMode);
        Boolean homeMatchesSlotHome = matchesSlotSide(match.getHomeSide(), slot.getHomeTeamId(), slot.getHomePlayerIds(), participantsMode);
        Boolean homeMatchesSlotAway = matchesSlotSide(match.getHomeSide(), slot.getAwayTeamId(), slot.getAwayPlayerIds(), participantsMode);
        Boolean awayMatchesSlotHome = matchesSlotSide(match.getAwaySide(), slot.getHomeTeamId(), slot.getHomePlayerIds(), participantsMode);
        Boolean awayMatchesSlotAway = matchesSlotSide(match.getAwaySide(), slot.getAwayTeamId(), slot.getAwayPlayerIds(), participantsMode);

        if (Boolean.TRUE.equals(homeMatchesSlotHome) && !Boolean.TRUE.equals(homeMatchesSlotAway)) {
            return new SideMapping(true);
        }
        if (Boolean.TRUE.equals(homeMatchesSlotAway) && !Boolean.TRUE.equals(homeMatchesSlotHome)) {
            return new SideMapping(false);
        }
        if (Boolean.TRUE.equals(awayMatchesSlotAway) && !Boolean.TRUE.equals(awayMatchesSlotHome)) {
            return new SideMapping(true);
        }
        if (Boolean.TRUE.equals(awayMatchesSlotHome) && !Boolean.TRUE.equals(awayMatchesSlotAway)) {
            return new SideMapping(false);
        }
        // Fallback po numerze rewanżu (rewanż ma zwykle zamienionego gospodarza)
        boolean secondLeg = Integer.valueOf(2).equals(match.getLegNumber());
        return new SideMapping(!secondLeg);
    }

    private Boolean matchesSlotSide(
            Match.MatchSide side,
            String slotTeamId,
            List<String> slotPlayerIds,
            boolean participantsMode
    ) {
        if (side == null) {
            return false;
        }
        if (participantsMode) {
            Set<String> matchPlayers = extractSidePlayerIds(side);
            Set<String> slotPlayers = slotPlayerIds != null ? new HashSet<>(slotPlayerIds) : Set.of();
            if (!matchPlayers.isEmpty() && !slotPlayers.isEmpty() && matchPlayers.equals(slotPlayers)) {
                return true;
            }
        }
        if (!isBlank(slotTeamId) && slotTeamId.equals(side.getTeamId())) {
            return true;
        }
        if (!participantsMode) {
            Set<String> matchPlayers = extractSidePlayerIds(side);
            Set<String> slotPlayers = slotPlayerIds != null ? new HashSet<>(slotPlayerIds) : Set.of();
            if (!matchPlayers.isEmpty() && !slotPlayers.isEmpty() && matchPlayers.equals(slotPlayers)) {
                return true;
            }
        }
        return false;
    }

    // ==================== BUDOWANIE ODPOWIEDZI WIDOKU ====================

    private CupBracketResponse buildBracketResponse(
            Season season,
            Season.CupConfig cfg,
            List<Season.CupBracketSlot> rawSlots,
            List<Match> allMatches
    ) {
        List<Season.CupBracketSlot> orderedSlots = rawSlots == null
                ? List.of()
                : rawSlots.stream().sorted(slotOrderComparator()).toList();

        Map<String, List<Match>> matchesByTie = new HashMap<>();
        for (Match m : allMatches) {
            if (!isBlank(m.getCupTieId())) {
                matchesByTie.computeIfAbsent(m.getCupTieId(), k -> new ArrayList<>()).add(m);
            }
        }

        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, Player> playersMap = adminService.getPlayersMap();
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(season.getLeagueId());

        Map<String, List<Season.CupBracketSlot>> slotsByRound = new LinkedHashMap<>();
        for (Season.CupBracketSlot s : orderedSlots) {
            String round = s.getRound() != null ? s.getRound().toUpperCase(Locale.ROOT) : "UNKNOWN";
            slotsByRound.computeIfAbsent(round, k -> new ArrayList<>()).add(s);
        }

        Map<String, List<Season.CupBracketSlot>> feedersByTargetKey = indexFeeders(orderedSlots);

        List<CupBracketRoundDto> rounds = new ArrayList<>();
        String championEntryId = null;
        String championName = null;
        String thirdPlaceEntryId = null;
        String thirdPlaceName = null;

        for (Map.Entry<String, List<Season.CupBracketSlot>> entry : slotsByRound.entrySet()) {
            String round = entry.getKey();
            List<Season.CupBracketSlot> roundSlots = entry.getValue();
            boolean roundTwoLegged = !roundSlots.isEmpty() && isSlotTwoLegged(cfg, roundSlots.getFirst());

            List<CupBracketSlotViewDto> slotViews = new ArrayList<>(roundSlots.size());
            for (Season.CupBracketSlot s : roundSlots) {
                String tieKey = !isBlank(s.getTieId()) ? s.getTieId() : s.getSlotId();
                List<Match> slotAllMatches = matchesByTie.getOrDefault(tieKey, List.of()).stream()
                        .sorted(Comparator
                                .comparing((Match m) -> m.getLegNumber() != null ? m.getLegNumber() : 1)
                                .thenComparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                        .toList();
                List<Match> slotFinished = slotAllMatches.stream().filter(Match::isFinished).toList();

                boolean homeCanArrive = hasActiveFeeder(feedersByTargetKey.get(feederKey(s.getSlotId(), "HOME")), feedersByTargetKey);
                boolean awayCanArrive = hasActiveFeeder(feedersByTargetKey.get(feederKey(s.getSlotId(), "AWAY")), feedersByTargetKey);
                TieEvaluation eval = evaluateTie(cfg, s, slotFinished, homeCanArrive, awayCanArrive);

                Team homeTeam = !isBlank(s.getHomeTeamId()) ? teamsMap.get(s.getHomeTeamId()) : null;
                Team awayTeam = !isBlank(s.getAwayTeamId()) ? teamsMap.get(s.getAwayTeamId()) : null;

                String homeName = resolveSlotDisplayName(s.getHomeName(), homeTeam, leagueAliases);
                String awayName = resolveSlotDisplayName(s.getAwayName(), awayTeam, leagueAliases);

                List<CupBracketMatchDto> matchDtos = slotAllMatches.stream()
                        .map(m -> toBracketMatchDto(s, m, cfg.getBracketMode()))
                        .toList();

                String effectiveWinnerId = !isBlank(s.getWinnerEntryId()) ? s.getWinnerEntryId() : eval.winnerEntryId;
                String effectiveWinnerSide = resolveWinnerSide(s, effectiveWinnerId);

                if ("FINAL".equals(round) && !isBlank(effectiveWinnerId)) {
                    championEntryId = effectiveWinnerId;
                    championName = "HOME".equals(effectiveWinnerSide) ? homeName : awayName;
                } else if ("THIRD_PLACE".equals(round) && !isBlank(effectiveWinnerId)) {
                    thirdPlaceEntryId = effectiveWinnerId;
                    thirdPlaceName = "HOME".equals(effectiveWinnerSide) ? homeName : awayName;
                }

                slotViews.add(new CupBracketSlotViewDto(
                        s.getSlotId(),
                        round,
                        s.getSlotIndex(),
                        tieKey,
                        s.getNextSlotId(),
                        s.getNextSlotSide(),
                        isSlotTwoLegged(cfg, s),
                        s.getHomeEntryId(),
                        s.getAwayEntryId(),
                        s.getHomeTeamId(),
                        s.getAwayTeamId(),
                        homeTeam != null ? homeTeam.getAssetId() : null,
                        awayTeam != null ? awayTeam.getAssetId() : null,
                        homeTeam != null ? homeTeam.getLogoUrl() : null,
                        awayTeam != null ? awayTeam.getLogoUrl() : null,
                        TeamShieldDto.fromTeam(homeTeam),
                        TeamShieldDto.fromTeam(awayTeam),
                        homeName,
                        awayName,
                        s.getHomePlayerIds() != null ? List.copyOf(s.getHomePlayerIds()) : List.of(),
                        s.getAwayPlayerIds() != null ? List.copyOf(s.getAwayPlayerIds()) : List.of(),
                        resolvePlayerImageUrls(s.getHomePlayerIds(), playersMap),
                        resolvePlayerImageUrls(s.getAwayPlayerIds(), playersMap),
                        s.isHomeBye(),
                        s.isAwayBye(),
                        s.isWalkover(),
                        s.getWalkoverReason(),
                        s.getWalkoverNote(),
                        effectiveWinnerId,
                        effectiveWinnerSide,
                        eval.aggHomeGoals,
                        eval.aggAwayGoals,
                        eval.tieResolved || !isBlank(effectiveWinnerId),
                        eval.penaltiesRequired,
                        s.getPlayedSeq(),
                        matchDtos
                ));
            }

            rounds.add(new CupBracketRoundDto(
                    round,
                    ROUND_ORDER.getOrDefault(round, 99),
                    roundTwoLegged,
                    slotViews
            ));
        }

        String cupPlayerChampionId = null;
        String cupPlayerChampionAlias = null;
        if (!isBlank(championEntryId) && SeasonService.isPlayerTableEnabled(season)) {
            SeasonService seasonService = seasonServiceProvider.getIfAvailable();
            if (seasonService != null) {
                SeasonService.CupChampions champions = seasonService.resolveCupChampions(season);
                cupPlayerChampionId = champions.cupPlayerChampionId();
                cupPlayerChampionAlias = champions.cupPlayerChampionAlias();
            }
        }

        boolean tieReq = orderedSlots.isEmpty() && cfg.isTieResolutionRequired();
        return new CupBracketResponse(
                season.getId(),
                cfg.getStageStructure(),
                cfg.getBracketMode(),
                cfg.isTwoLeggedKnockout(),
                cfg.isSingleMatchFinal(),
                cfg.isThirdPlaceMatch(),
                cfg.isEloEnabled(),
                !orderedSlots.isEmpty(),
                championEntryId,
                championName,
                cupPlayerChampionId,
                cupPlayerChampionAlias,
                thirdPlaceEntryId,
                thirdPlaceName,
                rounds,
                tieReq,
                List.of(),
                List.of()
        );
    }

    private CupBracketMatchDto toBracketMatchDto(
            Season.CupBracketSlot slot,
            Match m,
            String bracketMode
    ) {
        SideMapping mapping = resolveMatchSideMapping(slot, m, bracketMode);
        String homeEntryId = mapping.matchHomeIsSlotHome ? slot.getHomeEntryId() : slot.getAwayEntryId();
        String awayEntryId = mapping.matchHomeIsSlotHome ? slot.getAwayEntryId() : slot.getHomeEntryId();
        return new CupBracketMatchDto(
                m.getId(),
                m.getLegNumber(),
                m.isFinished(),
                m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0,
                m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0,
                homeEntryId,
                awayEntryId,
                m.getHomeSide() != null ? m.getHomeSide().getTeamId() : null,
                m.getAwaySide() != null ? m.getAwaySide().getTeamId() : null,
                m.getPenaltyHomeGoals(),
                m.getPenaltyAwayGoals(),
                m.getPenaltyWinnerSide(),
                m.getCreatedAt()
        );
    }

    // ==================== POMOCNICY ====================

    private Season loadCupSeasonOrThrow(String seasonId) {
        Season season = seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu/pucharu: " + seasonId));
        if (!season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }
        return season;
    }

    private List<Season.CupBracketSlot> requireBracketSlots(Season.CupConfig cfg) {
        List<Season.CupBracketSlot> slots = cfg.getCupBracketSlots();
        if (slots == null || slots.isEmpty()) {
            throw new IllegalStateException("Drabinka pucharowa nie została jeszcze wygenerowana.");
        }
        return slots;
    }

    private Season.CupBracketSlot findSlotByIdOrThrow(List<Season.CupBracketSlot> slots, String slotId) {
        return slots.stream()
                .filter(s -> slotId != null && slotId.equals(s.getSlotId()))
                .findFirst()
                .orElseThrow(() -> new NoSuchElementException("Nie znaleziono slotu drabinki: " + slotId));
    }

    private Season.CupBracketSlot findSlotByTieOrId(List<Season.CupBracketSlot> slots, String tieId) {
        if (slots == null || isBlank(tieId)) {
            return null;
        }
        return slots.stream()
                .filter(s -> tieId.equals(s.getTieId()) || tieId.equals(s.getSlotId()))
                .findFirst()
                .orElse(null);
    }

    public boolean isSlotTwoLegged(Season.CupConfig cfg, Season.CupBracketSlot slot) {
        if (cfg == null || !cfg.isTwoLeggedKnockout()) {
            return false;
        }
        if (slot != null && (slot.isHomeBye() || slot.isAwayBye())) {
            return false;
        }
        return !(cfg.isSingleMatchFinal() && slot != null && "FINAL".equalsIgnoreCase(slot.getRound()));
    }

    private String resolveMainEntryRound(Map<String, List<Season.CupBracketSlot>> byRound) {
        for (String round : byRound.keySet()) {
            if (!round.startsWith("PLAYOFF_") && !"THIRD_PLACE".equals(round)) {
                return round;
            }
        }
        return byRound.isEmpty() ? null : byRound.keySet().iterator().next();
    }

    private String resolveNextRoundName(String currentRound, int currentMatchCount) {
        if ("PLAYOFF_32".equals(currentRound)) return "ROUND_OF_32";
        if ("PLAYOFF_16".equals(currentRound)) return "ROUND_OF_16";
        if ("PLAYOFF_8".equals(currentRound)) return "QUARTER_FINAL";
        if ("PLAYOFF_4".equals(currentRound)) return "SEMI_FINAL";
        if ("PLAYOFF_2".equals(currentRound)) return "FINAL";
        return switch (currentMatchCount) {
            case 32 -> "ROUND_OF_32";
            case 16 -> "ROUND_OF_16";
            case 8 -> "QUARTER_FINAL";
            case 4 -> "SEMI_FINAL";
            case 2 -> "FINAL";
            default -> null;
        };
    }

    private Season.CupBracketSlot createEmptySlot(String round, int slotIndex) {
        Season.CupBracketSlot slot = new Season.CupBracketSlot();
        String slotId = round + "-" + (slotIndex + 1);
        slot.setSlotId(slotId);
        slot.setTieId(slotId);
        slot.setRound(round);
        slot.setSlotIndex(slotIndex);
        return slot;
    }

    public static Comparator<Season.CupBracketSlot> slotOrderComparator() {
        return Comparator
                .comparingInt((Season.CupBracketSlot s) -> ROUND_ORDER.getOrDefault(
                        s.getRound() != null ? s.getRound().toUpperCase(Locale.ROOT) : "", 99))
                .thenComparingInt(Season.CupBracketSlot::getSlotIndex);
    }

    private List<Match> filterFinishedKnockout(List<Match> allMatches) {
        return allMatches.stream()
                .filter(Match::isFinished)
                .filter(m -> !isBlank(m.getCupTieId()) || isKnockoutRound(m.getCupStage()))
                .toList();
    }

    private Map<String, List<Match>> groupMatchesByTie(List<Match> matches) {
        Map<String, List<Match>> map = new HashMap<>();
        if (matches == null) {
            return map;
        }
        for (Match m : matches) {
            if (!isBlank(m.getCupTieId())) {
                map.computeIfAbsent(m.getCupTieId(), k -> new ArrayList<>()).add(m);
            }
        }
        return map;
    }

    private Map<String, List<Season.CupBracketSlot>> indexFeeders(List<Season.CupBracketSlot> slots) {
        Map<String, List<Season.CupBracketSlot>> map = new HashMap<>();
        for (Season.CupBracketSlot s : slots) {
            if (!isBlank(s.getNextSlotId()) && !isBlank(s.getNextSlotSide())) {
                map.computeIfAbsent(feederKey(s.getNextSlotId(), s.getNextSlotSide()), k -> new ArrayList<>()).add(s);
            }
        }
        return map;
    }

    private String feederKey(String slotId, String side) {
        return slotId + ":" + side.toUpperCase(Locale.ROOT);
    }

    private boolean hasActiveFeeder(
            List<Season.CupBracketSlot> feeders,
            Map<String, List<Season.CupBracketSlot>> feedersByTargetKey
    ) {
        if (feeders == null || feeders.isEmpty()) {
            return false;
        }
        for (Season.CupBracketSlot f : feeders) {
            if (!isBlank(f.getHomeEntryId()) || !isBlank(f.getAwayEntryId())) {
                return true;
            }
            boolean fHome = hasActiveFeeder(feedersByTargetKey.get(feederKey(f.getSlotId(), "HOME")), feedersByTargetKey);
            boolean fAway = hasActiveFeeder(feedersByTargetKey.get(feederKey(f.getSlotId(), "AWAY")), feedersByTargetKey);
            if (fHome || fAway) {
                return true;
            }
        }
        return false;
    }

    private boolean isDeadSlot(Season.CupBracketSlot slot, boolean homeCanArrive, boolean awayCanArrive) {
        return isBlank(slot.getHomeEntryId()) && isBlank(slot.getAwayEntryId()) && !homeCanArrive && !awayCanArrive;
    }

    private boolean canOverwriteDownstreamSlot(Season.CupBracketSlot target, Map<String, List<Match>> finishedByTie) {
        if (target.isWalkover()) {
            return false;
        }
        String tieKey = !isBlank(target.getTieId()) ? target.getTieId() : target.getSlotId();
        return finishedByTie.getOrDefault(tieKey, List.of()).isEmpty();
    }

    private void assertSlotEditable(Season.CupBracketSlot slot, Map<String, List<Match>> finishedByTie) {
        String tieKey = !isBlank(slot.getTieId()) ? slot.getTieId() : slot.getSlotId();
        if (!finishedByTie.getOrDefault(tieKey, List.of()).isEmpty()) {
            throw new IllegalStateException("Slot " + slot.getSlotId() + " ma już rozegrane mecze.");
        }
    }

    private void assertDownstreamEditable(
            Season.CupConfig cfg,
            List<Season.CupBracketSlot> slots,
            Season.CupBracketSlot slot,
            Map<String, List<Match>> finishedByTie
    ) {
        if (!isBlank(slot.getNextSlotId())) {
            slots.stream()
                    .filter(s -> slot.getNextSlotId().equals(s.getSlotId()))
                    .findFirst()
                    .ifPresent(next -> {
                        String nextTieKey = !isBlank(next.getTieId()) ? next.getTieId() : next.getSlotId();
                        if (!finishedByTie.getOrDefault(nextTieKey, List.of()).isEmpty()) {
                            throw new IllegalStateException("Następna runda (" + next.getSlotId()
                                    + ") ma już rozegrane mecze — edytuj bezpośrednio docelowy slot lub usuń tamte mecze.");
                        }
                    });
        }
        if ("SEMI_FINAL".equalsIgnoreCase(slot.getRound()) && cfg.isThirdPlaceMatch()) {
            slots.stream()
                    .filter(s -> "THIRD_PLACE".equalsIgnoreCase(s.getRound()))
                    .findFirst()
                    .ifPresent(tp -> {
                        String tpTieKey = !isBlank(tp.getTieId()) ? tp.getTieId() : tp.getSlotId();
                        if (!finishedByTie.getOrDefault(tpTieKey, List.of()).isEmpty()) {
                            throw new IllegalStateException("Mecz o 3. miejsce ma już rozegrane spotkania.");
                        }
                    });
        }
    }

    public static String normalizeWalkoverReason(String rawReason) {
        if (rawReason == null || rawReason.isBlank()) {
            return "WALKOVER";
        }
        String upper = rawReason.trim().toUpperCase(Locale.ROOT);
        if ("WALKOVER".equals(upper) || "RESIGNATION".equals(upper) || "DISQUALIFICATION".equals(upper)) {
            return upper;
        }
        throw new IllegalArgumentException("Nieprawidłowy powód walkowera (dozwolone: WALKOVER, RESIGNATION, DISQUALIFICATION).");
    }

    private String resolveWalkoverWinnerEntryId(Season.CupBracketSlot slot, CupWalkoverRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Wskaż zwycięzcę walkowera (winnerSide lub winnerEntryId).");
        }
        if (!isBlank(request.winnerEntryId())) {
            String id = request.winnerEntryId().trim();
            if (id.equals(slot.getHomeEntryId()) || id.equals(slot.getAwayEntryId())) {
                return id;
            }
            throw new IllegalArgumentException("Wskazany uczestnik nie występuje w tym slocie drabinki.");
        }
        String side = normalizeSide(request.winnerSide());
        String winnerId = "HOME".equals(side) ? slot.getHomeEntryId() : slot.getAwayEntryId();
        if (isBlank(winnerId)) {
            throw new IllegalStateException("Wybrana strona slotu jest pusta — nie można przyznać walkowera.");
        }
        return winnerId;
    }

    private String normalizeSide(String rawSide) {
        if ("HOME".equalsIgnoreCase(rawSide)) {
            return "HOME";
        }
        if ("AWAY".equalsIgnoreCase(rawSide)) {
            return "AWAY";
        }
        throw new IllegalArgumentException("Nieprawidłowa strona slotu (wymagane HOME lub AWAY).");
    }

    private String resolveWinnerSide(Season.CupBracketSlot slot, String winnerEntryId) {
        if (isBlank(winnerEntryId)) {
            return null;
        }
        if (winnerEntryId.equals(slot.getHomeEntryId())) {
            return "HOME";
        }
        if (winnerEntryId.equals(slot.getAwayEntryId())) {
            return "AWAY";
        }
        return null;
    }

    private String resolveOtherEntryId(Season.CupBracketSlot slot, String entryId) {
        if (isBlank(entryId)) {
            return null;
        }
        if (entryId.equals(slot.getHomeEntryId())) {
            return slot.getAwayEntryId();
        }
        if (entryId.equals(slot.getAwayEntryId())) {
            return slot.getHomeEntryId();
        }
        return null;
    }

    private String getSideEntryId(Season.CupBracketSlot slot, String side) {
        return "HOME".equals(side) ? slot.getHomeEntryId() : slot.getAwayEntryId();
    }

    private void clearSide(Season.CupBracketSlot slot, String side) {
        applySideData(slot, side, null, null, null, List.of());
    }

    private void setSideBye(Season.CupBracketSlot slot, String side, boolean bye) {
        if ("HOME".equals(side)) {
            slot.setHomeBye(bye);
        } else {
            slot.setAwayBye(bye);
        }
    }

    private void applySideData(
            Season.CupBracketSlot slot,
            String side,
            String entryId,
            String teamId,
            String name,
            List<String> playerIds
    ) {
        List<String> copyPlayers = playerIds != null ? new ArrayList<>(playerIds) : new ArrayList<>();
        if ("HOME".equals(side)) {
            slot.setHomeEntryId(entryId);
            slot.setHomeTeamId(teamId);
            slot.setHomeName(name);
            slot.setHomePlayerIds(copyPlayers);
        } else {
            slot.setAwayEntryId(entryId);
            slot.setAwayTeamId(teamId);
            slot.setAwayName(name);
            slot.setAwayPlayerIds(copyPlayers);
        }
    }

    private SideSnapshot snapshotEntryFromSlot(Season.CupBracketSlot slot, String entryId) {
        if (entryId.equals(slot.getHomeEntryId())) {
            return snapshotSide(slot, "HOME");
        }
        if (entryId.equals(slot.getAwayEntryId())) {
            return snapshotSide(slot, "AWAY");
        }
        return new SideSnapshot(null, null, null, List.of(), false);
    }

    private SideSnapshot snapshotSide(Season.CupBracketSlot slot, String side) {
        if ("HOME".equals(side)) {
            return new SideSnapshot(
                    slot.getHomeEntryId(),
                    slot.getHomeTeamId(),
                    slot.getHomeName(),
                    slot.getHomePlayerIds() != null ? List.copyOf(slot.getHomePlayerIds()) : List.of(),
                    slot.isHomeBye()
            );
        }
        return new SideSnapshot(
                slot.getAwayEntryId(),
                slot.getAwayTeamId(),
                slot.getAwayName(),
                slot.getAwayPlayerIds() != null ? List.copyOf(slot.getAwayPlayerIds()) : List.of(),
                slot.isAwayBye()
        );
    }

    private void applySideSnapshot(Season.CupBracketSlot slot, String side, SideSnapshot snap) {
        applySideData(slot, side, snap.entryId, snap.teamId, snap.name, snap.playerIds);
        setSideBye(slot, side, snap.bye);
    }

    private void clearManualResolutionIfChanged(Season.CupBracketSlot slot) {
        slot.setWalkover(false);
        slot.setWalkoverReason(null);
        slot.setWalkoverNote(null);
        slot.setWinnerEntryId(null);
        slot.setPlayedSeq(null);
    }

    private String resolveSlotDisplayName(
            String storedName,
            Team team,
            Map<String, String> leagueAliases
    ) {
        if (!isBlank(storedName)) {
            return storedName;
        }
        if (team != null) {
            return LeagueTeamAliasService.resolveDisplayName(team, leagueAliases);
        }
        return null;
    }

    private Map<String, SideSnapshot> collectKnownEntrySnapshots(
            Season season,
            Season.CupConfig cfg,
            List<Season.CupBracketSlot> slots
    ) {
        Map<String, SideSnapshot> map = new HashMap<>();
        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> aliases = leagueTeamAliasService.getAliasMap(season.getLeagueId());

        List<Season.CupEntry> allEntries = new ArrayList<>();
        if (cfg.getEntries() != null) allEntries.addAll(cfg.getEntries());
        if (cfg.getCupGroups() != null) {
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g.getEntries() != null) allEntries.addAll(g.getEntries());
            }
        }
        for (Season.CupEntry e : allEntries) {
            if (e != null && !isBlank(e.getEntryId())) {
                Team t = !isBlank(e.getTeamId()) ? teamsMap.get(e.getTeamId()) : null;
                String name = !isBlank(e.getDisplayName())
                        ? e.getDisplayName()
                        : (t != null ? LeagueTeamAliasService.resolveDisplayName(t, aliases) : "Uczestnik");
                List<String> pIds = e.getPlayerIds() != null ? List.copyOf(e.getPlayerIds()) : List.of();
                map.put(e.getEntryId(), new SideSnapshot(e.getEntryId(), e.getTeamId(), name, pIds, false));
            }
        }
        for (Season.CupBracketSlot s : slots) {
            if (!isBlank(s.getHomeEntryId())) {
                map.putIfAbsent(s.getHomeEntryId(), snapshotSide(s, "HOME"));
            }
            if (!isBlank(s.getAwayEntryId())) {
                map.putIfAbsent(s.getAwayEntryId(), snapshotSide(s, "AWAY"));
            }
        }
        return map;
    }

    private void applyEntryToSide(
            Season.CupBracketSlot slot,
            String side,
            String entryId,
            boolean bye,
            Map<String, SideSnapshot> knownEntries
    ) {
        if (isBlank(entryId)) {
            clearSide(slot, side);
            setSideBye(slot, side, bye);
            return;
        }
        SideSnapshot snap = knownEntries.get(entryId.trim());
        if (snap == null) {
            throw new NoSuchElementException("Nie znaleziono uczestnika o ID: " + entryId);
        }
        applySideData(slot, side, snap.entryId, snap.teamId, snap.name, snap.playerIds);
        setSideBye(slot, side, false);
    }

    private Set<String> extractSidePlayerIds(Match.MatchSide side) {
        if (side == null || side.getPlayers() == null) {
            return Set.of();
        }
        return side.getPlayers().stream()
                .map(Match.PlayerStats::getPlayerId)
                .filter(id -> !isBlank(id))
                .collect(Collectors.toSet());
    }

    private void publishLive(Season season) {
        if (season != null && season.getLeagueId() != null) {
            liveEventPublisher.publishEvent(season.getId(), season.getLeagueId());
        }
    }

    private boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static List<String> resolvePlayerImageUrls(List<String> playerIds, Map<String, Player> playersMap) {
        if (playerIds == null || playerIds.isEmpty() || playersMap == null || playersMap.isEmpty()) {
            return List.of();
        }
        List<String> urls = new ArrayList<>(playerIds.size());
        for (String id : playerIds) {
            Player p = id != null ? playersMap.get(id) : null;
            String img = p != null && p.getImageUrl() != null ? p.getImageUrl().trim() : "";
            urls.add(img);
        }
        return List.copyOf(urls);
    }

    private record AggregateTotals(int homeGoals, int awayGoals) {}

    private record SideMapping(boolean matchHomeIsSlotHome) {}

    private record SideSnapshot(String entryId, String teamId, String name, List<String> playerIds, boolean bye) {}

    private record TieEvaluation(
            Integer aggHomeGoals,
            Integer aggAwayGoals,
            String winnerEntryId,
            String winnerSide,
            String loserEntryId,
            boolean tieResolved,
            boolean penaltiesRequired
    ) {}
}
