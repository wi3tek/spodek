package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import pl.backend.spodek.dto.CupBracketDtos.CupWalkoverRequest;
import pl.backend.spodek.dto.CupScheduleDtos.*;
import pl.backend.spodek.dto.CupStandingsDtos.CupTiedEntryDto;
import pl.backend.spodek.dto.TeamShieldDto;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.security.InputSanitizer;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class CupScheduleService {

    private final SeasonRepository seasonRepository;
    private final MatchRepository matchRepository;
    private final AdminService adminService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final CupStandingsService cupStandingsService;
    private final CupBracketService cupBracketService;

    public static int maxPlayedSeq(Season.CupConfig cfg) {
        int max = 0;
        if (cfg != null) {
            if (cfg.getGroupFixtures() != null) {
                for (Season.CupGroupFixture f : cfg.getGroupFixtures()) {
                    if (f != null && f.getPlayedSeq() != null && f.getPlayedSeq() > max) {
                        max = f.getPlayedSeq();
                    }
                }
            }
            if (cfg.getCupBracketSlots() != null) {
                for (Season.CupBracketSlot s : cfg.getCupBracketSlots()) {
                    if (s != null && s.getPlayedSeq() != null && s.getPlayedSeq() > max) {
                        max = s.getPlayedSeq();
                    }
                }
            }
        }
        return max;
    }

    public static int nextPlayedSeq(Season.CupConfig cfg) {
        return maxPlayedSeq(cfg) + 1;
    }

    public boolean hasPlayedOrWalkoverActivity(String seasonId, Season.CupConfig cfg) {
        if (seasonId != null && !seasonId.isBlank() && matchRepository.existsBySeasonId(seasonId)) {
            return true;
        }
        if (cfg == null) {
            return false;
        }
        if (cfg.getGroupFixtures() != null) {
            for (Season.CupGroupFixture f : cfg.getGroupFixtures()) {
                if (f != null && (f.getPlayedSeq() != null
                        || Season.CupGroupFixture.STATUS_PLAYED.equalsIgnoreCase(f.getStatus())
                        || Season.CupGroupFixture.STATUS_WALKOVER.equalsIgnoreCase(f.getStatus()))) {
                    return true;
                }
            }
        }
        if (cfg.getCupBracketSlots() != null) {
            for (Season.CupBracketSlot s : cfg.getCupBracketSlots()) {
                if (s != null && (s.isWalkover() || s.getPlayedSeq() != null)) {
                    return true;
                }
            }
        }
        return false;
    }

    public boolean shouldRebuildSchedule(Season.CupConfig prev, Season.CupConfig next) {
        if (next == null) {
            return false;
        }
        if (prev == null) {
            return true;
        }
        if (!Objects.equals(prev.getStageStructure(), next.getStageStructure())
                || !Objects.equals(prev.getBracketMode(), next.getBracketMode())
                || !Objects.equals(prev.getBracketPairingMethod(), next.getBracketPairingMethod())
                || !Objects.equals(prev.getKnockoutTargetSize(), next.getKnockoutTargetSize())
                || !Objects.equals(prev.getSwissRounds(), next.getSwissRounds())
                || !Objects.equals(prev.getDrawStatus(), next.getDrawStatus())
                || prev.isThirdPlaceMatch() != next.isThirdPlaceMatch()
                || prev.isTwoLeggedKnockout() != next.isTwoLeggedKnockout()
                || prev.isSingleMatchFinal() != next.isSingleMatchFinal()
                || !Objects.equals(prev.getCupGroups(), next.getCupGroups())
                || !Objects.equals(prev.getEntries(), next.getEntries())) {
            return true;
        }
        String stage = next.getStageStructure() != null
                ? next.getStageStructure()
                : Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;
        if (Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage)
                && (prev.getGroupFixtures() == null || prev.getGroupFixtures().isEmpty())) {
            return hasGroupWithMultipleEntries(next.getCupGroups());
        }
        if (Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stage)
                && (prev.getGroupFixtures() == null || prev.getGroupFixtures().isEmpty())) {
            return hasGroupWithMultipleEntries(next.getCupGroups());
        }
        if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage)
                && !Objects.equals(prev.getCupBracketSlots(), next.getCupBracketSlots())) {
            return true;
        }
        if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage)
                && next.getEntries() != null && !next.getEntries().isEmpty()
                && (prev.getCupBracketSlots() == null || prev.getCupBracketSlots().isEmpty())) {
            return true;
        }
        return false;
    }

    public void initializeScheduleForNewCup(Season season) {
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return;
        }
        Season.CupConfig cfg = season.getCupConfig();
        String stage = cfg.getStageStructure() != null
                ? cfg.getStageStructure()
                : Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;

        cfg.setTieResolutionRequired(false);
        cfg.setManualTieResolutions(new LinkedHashMap<>());

        if (!cfg.isDrawCompleted()) {
            cfg.setGroupFixtures(new ArrayList<>());
            if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage)) {
                cfg.setCupBracketSlots(createEmptyFirstRoundSlots(cfg));
            } else {
                cfg.setCupBracketSlots(new ArrayList<>());
            }
            return;
        }

        if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stage)) {
            cfg.setGroupFixtures(new ArrayList<>());
            if (cfg.getEntries() != null && !cfg.getEntries().isEmpty()) {
                List<Season.CupBracketSlot> customInitial = prepareCustomInitialBracketSlots(season, cfg);
                if (!customInitial.isEmpty()) {
                    cupBracketService.initializeBracketTree(cfg, customInitial);
                } else {
                    CupStandingsService.CupBracketPlan plan = cupStandingsService.computeBracketPlan(season);
                    if (!plan.slots().isEmpty()) {
                        cupBracketService.initializeBracketTree(cfg, plan.slots());
                    } else {
                        cfg.setCupBracketSlots(new ArrayList<>());
                    }
                }
            } else {
                cfg.setCupBracketSlots(new ArrayList<>());
            }
            return;
        }

        if (Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage)) {
            cfg.setGroupFixtures(generateRoundRobinGroupFixtures(cfg.getCupGroups()));
            cfg.setCupBracketSlots(new ArrayList<>());
            return;
        }

        if (Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stage)) {
            int rounds = cfg.getSwissRounds() != null ? cfg.getSwissRounds() : 8;
            cfg.setGroupFixtures(generateSwissGroupFixtures(cfg.getCupGroups(), rounds));
            cfg.setCupBracketSlots(new ArrayList<>());
            return;
        }

        cfg.setGroupFixtures(new ArrayList<>());
    }

    private List<Season.CupBracketSlot> prepareCustomInitialBracketSlots(Season season, Season.CupConfig cfg) {
        List<Season.CupBracketSlot> raw = cfg.getCupBracketSlots();
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        Map<String, Season.CupEntry> entryById = indexEntriesById(cfg);
        if (entryById.size() < 2) {
            return List.of();
        }

        int n = entryById.size();
        int bracketSize = 2;
        while (bracketSize < n && bracketSize < 32) {
            bracketSize *= 2;
        }
        int expectedPairs = Math.max(1, bracketSize / 2);
        String roundName = switch (bracketSize) {
            case 2 -> "FINAL";
            case 4 -> "SEMI_FINAL";
            case 8 -> "QUARTER_FINAL";
            case 32 -> "ROUND_OF_32";
            default -> "ROUND_OF_16";
        };

        List<Season.CupBracketSlot> entryRoundSlots = raw.stream()
                .filter(Objects::nonNull)
                .filter(s -> isBlank(s.getRound()) || roundName.equalsIgnoreCase(s.getRound()))
                .sorted(Comparator.comparingInt(s -> Math.max(0, s.getSlotIndex())))
                .toList();

        if (entryRoundSlots.size() != expectedPairs) {
            return List.of();
        }

        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = season.getLeagueId() != null
                ? leagueTeamAliasService.getAliasMap(season.getLeagueId())
                : Map.of();

        Set<String> seenEntries = new HashSet<>();
        int byeCount = 0;
        List<Season.CupBracketSlot> prepared = new ArrayList<>(expectedPairs);

        for (int i = 0; i < entryRoundSlots.size(); i++) {
            Season.CupBracketSlot src = entryRoundSlots.get(i);
            boolean homeBye = src.isHomeBye() || isBlank(src.getHomeEntryId());
            boolean awayBye = src.isAwayBye() || isBlank(src.getAwayEntryId());
            if (homeBye && awayBye) {
                throw new IllegalArgumentException("Para w 1. rundzie nie może mieć dwóch wolnych losów (BYE vs BYE).");
            }

            Season.CupBracketSlot slot = new Season.CupBracketSlot();
            String slotId = roundName + "-" + (i + 1);
            slot.setSlotId(slotId);
            slot.setTieId(slotId);
            slot.setRound(roundName);
            slot.setSlotIndex(i);
            slot.setHomeBye(homeBye);
            slot.setAwayBye(awayBye);

            if (!homeBye) {
                Season.CupEntry he = entryById.get(src.getHomeEntryId());
                if (he == null) {
                    throw new IllegalArgumentException("Nieznany uczestnik w ręcznym parowaniu drabinki.");
                }
                if (!seenEntries.add(he.getEntryId())) {
                    throw new IllegalArgumentException("Uczestnik nie może występować dwukrotnie w 1. rundzie.");
                }
                applyEntryToSlotSide(slot, true, he, teamsMap, leagueAliases);
            } else {
                byeCount++;
            }

            if (!awayBye) {
                Season.CupEntry ae = entryById.get(src.getAwayEntryId());
                if (ae == null) {
                    throw new IllegalArgumentException("Nieznany uczestnik w ręcznym parowaniu drabinki.");
                }
                if (!seenEntries.add(ae.getEntryId())) {
                    throw new IllegalArgumentException("Uczestnik nie może występować dwukrotnie w 1. rundzie.");
                }
                applyEntryToSlotSide(slot, false, ae, teamsMap, leagueAliases);
            } else {
                byeCount++;
            }

            if (awayBye && !homeBye) {
                slot.setWinnerEntryId(slot.getHomeEntryId());
            } else if (homeBye && !awayBye) {
                slot.setWinnerEntryId(slot.getAwayEntryId());
            }
            prepared.add(slot);
        }

        if (seenEntries.size() != n || byeCount != (bracketSize - n)) {
            throw new IllegalArgumentException("Nieprawidłowa liczba uczestników lub wolnych losów (BYE) w 1. rundzie.");
        }
        return prepared;
    }

    public List<Season.CupBracketSlot> createEmptyFirstRoundSlots(Season.CupConfig cfg) {
        if (cfg == null) {
            return new ArrayList<>();
        }
        int entryCount = cfg.getEntries() != null ? cfg.getEntries().size() : 0;
        if (entryCount < 2) {
            return new ArrayList<>();
        }
        int bracketSize = 2;
        while (bracketSize < entryCount && bracketSize < 32) {
            bracketSize *= 2;
        }
        int expectedPairs = Math.max(1, bracketSize / 2);
        String roundName = switch (bracketSize) {
            case 2 -> "FINAL";
            case 4 -> "SEMI_FINAL";
            case 8 -> "QUARTER_FINAL";
            case 32 -> "ROUND_OF_32";
            default -> "ROUND_OF_16";
        };
        List<Season.CupBracketSlot> slots = new ArrayList<>(expectedPairs);
        for (int i = 0; i < expectedPairs; i++) {
            Season.CupBracketSlot slot = new Season.CupBracketSlot();
            String slotId = roundName + "-" + (i + 1);
            slot.setSlotId(slotId);
            slot.setTieId(slotId);
            slot.setRound(roundName);
            slot.setSlotIndex(i);
            slot.setHomeBye(false);
            slot.setAwayBye(false);
            slots.add(slot);
        }
        return slots;
    }

    public void applyEntryToSlotSide(
            Season.CupBracketSlot slot,
            boolean homeSide,
            Season.CupEntry entry,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        Team team = !isBlank(entry.getTeamId()) ? teamsMap.get(entry.getTeamId()) : null;
        String name = team != null
                ? LeagueTeamAliasService.resolveDisplayName(team, leagueAliases)
                : entry.getDisplayName();
        List<String> pIds = entry.getPlayerIds() != null ? new ArrayList<>(entry.getPlayerIds()) : new ArrayList<>();
        if (homeSide) {
            slot.setHomeEntryId(entry.getEntryId());
            slot.setHomeTeamId(entry.getTeamId());
            slot.setHomeName(name);
            slot.setHomePlayerIds(pIds);
        } else {
            slot.setAwayEntryId(entry.getEntryId());
            slot.setAwayTeamId(entry.getTeamId());
            slot.setAwayName(name);
            slot.setAwayPlayerIds(pIds);
        }
    }

    public List<Season.CupGroupFixture> generateRoundRobinGroupFixtures(List<Season.CupGroupConfig> groups) {
        if (groups == null || groups.isEmpty()) {
            return new ArrayList<>();
        }

        List<Map<Integer, List<Season.CupGroupFixture>>> perGroupByMatchday = new ArrayList<>();
        int maxMatchdays = 0;

        for (int gIdx = 0; gIdx < groups.size(); gIdx++) {
            Season.CupGroupConfig group = groups.get(gIdx);
            if (group == null || group.getEntries() == null || group.getEntries().size() < 2) {
                continue;
            }
            Map<Integer, List<Season.CupGroupFixture>> byMatchday = generateCircleRoundRobinForGroup(group, gIdx + 1);
            perGroupByMatchday.add(byMatchday);
            for (Integer md : byMatchday.keySet()) {
                if (md > maxMatchdays) {
                    maxMatchdays = md;
                }
            }
        }

        List<Season.CupGroupFixture> interleaved = new ArrayList<>();
        int order = 1;
        for (int md = 1; md <= maxMatchdays; md++) {
            for (Map<Integer, List<Season.CupGroupFixture>> groupRounds : perGroupByMatchday) {
                List<Season.CupGroupFixture> fixtures = groupRounds.get(md);
                if (fixtures == null) {
                    continue;
                }
                for (Season.CupGroupFixture f : fixtures) {
                    f.setOrder(order++);
                    interleaved.add(f);
                }
            }
        }
        return interleaved;
    }

    public List<Season.CupGroupFixture> generateSwissGroupFixtures(List<Season.CupGroupConfig> groups, int requestedRounds) {
        if (groups == null || groups.isEmpty()) {
            return new ArrayList<>();
        }
        Season.CupGroupConfig swissGroup = groups.getFirst();
        if (swissGroup == null || swissGroup.getEntries() == null || swissGroup.getEntries().size() < 2) {
            return new ArrayList<>();
        }

        List<Season.CupEntry> sortedEntries = swissGroup.getEntries().stream()
                .filter(e -> e != null && !isBlank(e.getEntryId()))
                .sorted(Comparator.comparing(
                        Season.CupEntry::getGroupOrder,
                        Comparator.nullsLast(Comparator.naturalOrder())
                ))
                .toList();

        int n = sortedEntries.size();
        if (n < 2) {
            return new ArrayList<>();
        }

        List<Season.CupEntry> ring = new ArrayList<>(sortedEntries);
        if (ring.size() % 2 != 0) {
            ring.add(null);
        }

        int m = ring.size();
        int maxPossibleRounds = m - 1;
        int roundsToGenerate = Math.clamp(requestedRounds, 1, maxPossibleRounds);
        int pairsPerRound = m / 2;
        String groupId = !isBlank(swissGroup.getGroupId()) ? swissGroup.getGroupId() : "SWISS";

        List<List<Season.CupGroupFixture>> roundsList = new ArrayList<>(roundsToGenerate);
        for (int round = 0; round < roundsToGenerate; round++) {
            List<Season.CupGroupFixture> roundFixtures = new ArrayList<>();
            for (int i = 0; i < pairsPerRound; i++) {
                Season.CupEntry e1 = ring.get(i);
                Season.CupEntry e2 = ring.get(m - 1 - i);
                if (e1 == null || e2 == null) {
                    continue;
                }
                boolean swap = (i == 0) ? (round % 2 == 1) : ((round + i) % 2 == 1);
                Season.CupEntry home = swap ? e2 : e1;
                Season.CupEntry away = swap ? e1 : e2;

                Season.CupGroupFixture fixture = new Season.CupGroupFixture();
                fixture.setGroupId(groupId);
                fixture.setHomeEntryId(home.getEntryId());
                fixture.setAwayEntryId(away.getEntryId());
                fixture.setStatus(Season.CupGroupFixture.STATUS_SCHEDULED);
                roundFixtures.add(fixture);
            }
            Collections.shuffle(roundFixtures);
            roundsList.add(roundFixtures);

            Season.CupEntry last = ring.remove(m - 1);
            ring.add(1, last);
        }

        // Losujemy kolejność samych kolejek, zachowując spójność rund i brak powtórek rywali
        Collections.shuffle(roundsList);

        List<Season.CupGroupFixture> result = new ArrayList<>();
        int order = 1;
        for (int rIdx = 0; rIdx < roundsList.size(); rIdx++) {
            int matchday = rIdx + 1;
            int pairSeq = 1;
            for (Season.CupGroupFixture f : roundsList.get(rIdx)) {
                f.setMatchday(matchday);
                f.setFixtureId("GF-" + groupId + "-MD" + matchday + "-" + pairSeq++);
                f.setOrder(order++);
                result.add(f);
            }
        }
        return result;
    }

    private Map<Integer, List<Season.CupGroupFixture>> generateCircleRoundRobinForGroup(
            Season.CupGroupConfig group,
            int fallbackGroupIndex
    ) {
        List<Season.CupEntry> sortedEntries = new ArrayList<>();
        for (Season.CupEntry e : group.getEntries()) {
            if (e != null && !isBlank(e.getEntryId())) {
                sortedEntries.add(e);
            }
        }
        sortedEntries.sort(Comparator.comparing(
                Season.CupEntry::getGroupOrder,
                Comparator.nullsLast(Comparator.naturalOrder())
        ));

        if (sortedEntries.size() < 2) {
            return Map.of();
        }

        List<Season.CupEntry> ring = new ArrayList<>(sortedEntries);
        if (ring.size() % 2 != 0) {
            ring.add(null);
        }

        int m = ring.size();
        int matchdays = m - 1;
        int pairsPerRound = m / 2;
        String groupId = !isBlank(group.getGroupId()) ? group.getGroupId() : ("G" + fallbackGroupIndex);

        Map<Integer, List<Season.CupGroupFixture>> result = new LinkedHashMap<>();
        for (int round = 0; round < matchdays; round++) {
            int matchday = round + 1;
            List<Season.CupGroupFixture> roundFixtures = new ArrayList<>();
            int pairSeq = 1;
            for (int i = 0; i < pairsPerRound; i++) {
                Season.CupEntry e1 = ring.get(i);
                Season.CupEntry e2 = ring.get(m - 1 - i);
                if (e1 == null || e2 == null) {
                    continue;
                }
                boolean swap = (i == 0) ? (round % 2 == 1) : ((round + i) % 2 == 1);
                Season.CupEntry home = swap ? e2 : e1;
                Season.CupEntry away = swap ? e1 : e2;

                Season.CupGroupFixture fixture = new Season.CupGroupFixture();
                fixture.setFixtureId("GF-" + groupId + "-MD" + matchday + "-" + pairSeq++);
                fixture.setGroupId(groupId);
                fixture.setMatchday(matchday);
                fixture.setHomeEntryId(home.getEntryId());
                fixture.setAwayEntryId(away.getEntryId());
                fixture.setStatus(Season.CupGroupFixture.STATUS_SCHEDULED);
                roundFixtures.add(fixture);
            }
            result.put(matchday, roundFixtures);

            Season.CupEntry last = ring.remove(m - 1);
            ring.add(1, last);
        }
        return result;
    }

    public void validateAndPrepareCupMatch(Match match, String currentMatchId) {
        if (match == null || isBlank(match.getSeasonId())) {
            return;
        }
        Season season = seasonRepository.findById(match.getSeasonId()).orElse(null);
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            if (!isBlank(match.getCupFixtureId())) {
                throw new IllegalArgumentException("Pole cupFixtureId jest dozwolone wyłącznie w trybie Pucharu.");
            }
            return;
        }

        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone. Rozgrywanie meczów jest zablokowane.");
        }
        String fixtureId = match.getCupFixtureId();

        if (!isBlank(fixtureId)) {
            if (!isBlank(match.getCupTieId()) || CupBracketService.isKnockoutRound(match.getCupStage())) {
                throw new IllegalArgumentException("Nie można łączyć meczu grupowego (cupFixtureId) z meczem fazy pucharowej.");
            }
            Season.CupGroupFixture fixture = findGroupFixture(cfg, fixtureId);
            if (fixture == null) {
                throw new IllegalArgumentException("Nie znaleziono meczu grupowego w terminarzu: " + fixtureId);
            }
            if (!Season.CupGroupFixture.STATUS_SCHEDULED.equalsIgnoreCase(fixture.getStatus())) {
                throw new IllegalStateException("Ten mecz grupowy został już rozegrany lub rozstrzygnięty walkowerem.");
            }

            List<Match> liveMatches = matchRepository.findBySeasonIdAndFinished(season.getId(), false);
            for (Match live : liveMatches) {
                if (currentMatchId != null && currentMatchId.equals(live.getId())) {
                    continue;
                }
                if (fixtureId.equals(live.getCupFixtureId())) {
                    throw new IllegalStateException("Dla tego meczu z terminarza trwa już inne spotkanie LIVE.");
                }
            }

            Map<String, Season.CupEntry> entryById = indexEntriesById(cfg);
            Season.CupEntry homeEntry = entryById.get(fixture.getHomeEntryId());
            Season.CupEntry awayEntry = entryById.get(fixture.getAwayEntryId());
            if (homeEntry == null || awayEntry == null) {
                throw new IllegalStateException("Brak definicji uczestników dla meczu z terminarza: " + fixtureId);
            }

            String bracketMode = cfg.getBracketMode() != null
                    ? cfg.getBracketMode()
                    : Season.CupConfig.BRACKET_MODE_CLUB_TEAMS;
            if (currentMatchId == null && Season.CupConfig.BRACKET_MODE_CLUB_TEAMS.equalsIgnoreCase(bracketMode)) {
                CupNextFixtureDto nextFixture = getSchedule(season).nextFixture();
                if (nextFixture == null
                        || !"GROUPS".equals(nextFixture.phase())
                        || !fixtureId.equals(nextFixture.fixtureId())) {
                    throw new IllegalStateException("W trybie Turnieju Drużynowego mecze muszą być rozgrywane ściśle według kolejności terminarza.");
                }
            }
            if (!matchesEntrySide(match.getHomeSide(), homeEntry, bracketMode)
                    || !matchesEntrySide(match.getAwaySide(), awayEntry, bracketMode)) {
                throw new IllegalArgumentException("Strony meczu nie zgadzają się z wybranym meczem z terminarza grupowego.");
            }

            match.setCupStage("GROUP_STAGE");
            match.setCupGroupId(fixture.getGroupId());
            return;
        }

        boolean isKnockout = !isBlank(match.getCupTieId()) || CupBracketService.isKnockoutRound(match.getCupStage());
        if (isKnockout && !isBlank(match.getCupTieId()) && cfg.getCupBracketSlots() != null) {
            Season.CupBracketSlot slot = findSlotByTieOrId(cfg.getCupBracketSlots(), match.getCupTieId());
            if (slot != null) {
                boolean twoLegged = cupBracketService.isSlotTwoLegged(cfg, slot);
                int targetLeg = twoLegged && match.getLegNumber() != null ? match.getLegNumber() : 1;
                List<Match> liveMatches = matchRepository.findBySeasonIdAndFinished(season.getId(), false);
                for (Match live : liveMatches) {
                    if (currentMatchId != null && currentMatchId.equals(live.getId())) {
                        continue;
                    }
                    if (isBlank(live.getCupTieId())) {
                        continue;
                    }
                    boolean sameTie = live.getCupTieId().equals(slot.getTieId())
                            || live.getCupTieId().equals(slot.getSlotId());
                    if (!sameTie) {
                        continue;
                    }
                    int liveLeg = twoLegged && live.getLegNumber() != null ? live.getLegNumber() : 1;
                    if (!twoLegged || liveLeg == targetLeg) {
                        throw new IllegalStateException("Dla tego pojedynku drabinki trwa już inne spotkanie LIVE.");
                    }
                }
                String bracketMode = cfg.getBracketMode() != null
                        ? cfg.getBracketMode()
                        : Season.CupConfig.BRACKET_MODE_CLUB_TEAMS;
                if (currentMatchId == null && Season.CupConfig.BRACKET_MODE_CLUB_TEAMS.equalsIgnoreCase(bracketMode)) {
                    CupNextFixtureDto nextFixture = getSchedule(season).nextFixture();
                    if (nextFixture == null
                            || !"KNOCKOUT".equals(nextFixture.phase())
                            || !isMatchingKnockoutNextFixture(match, slot, twoLegged, targetLeg, nextFixture)) {
                        throw new IllegalStateException("W trybie Turnieju Drużynowego mecze drabinki muszą być rozgrywane ściśle według kolejności terminarza.");
                    }
                }
            }
        }
        boolean isLeagueOrGroupStage = Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(cfg.getStageStructure())
                || Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(cfg.getStageStructure());
        if (!isKnockout
                && isLeagueOrGroupStage
                && cfg.getGroupFixtures() != null
                && !cfg.getGroupFixtures().isEmpty()) {
            throw new IllegalArgumentException("Dla meczu fazy grupowej / ligowej wymagane jest wskazanie meczu z terminarza (cupFixtureId).");
        }
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#savedMatch.seasonId", condition = "#savedMatch != null && #savedMatch.seasonId != null"),
            @CacheEvict(value = { "seasonByCode", "liveResponse", "stats", "teamStats", "playerProfileStats" }, allEntries = true)
    })
    public void onCupMatchFinished(Match savedMatch) {
        if (savedMatch == null || !savedMatch.isFinished() || isBlank(savedMatch.getSeasonId())) {
            return;
        }
        Season season = seasonRepository.findById(savedMatch.getSeasonId()).orElse(null);
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return;
        }
        Season.CupConfig cfg = season.getCupConfig();

        if (!isBlank(savedMatch.getCupFixtureId())) {
            Season.CupGroupFixture fixture = findGroupFixture(cfg, savedMatch.getCupFixtureId());
            if (fixture != null) {
                fixture.setStatus(Season.CupGroupFixture.STATUS_PLAYED);
                fixture.setMatchId(savedMatch.getId());
                fixture.setHomeGoals(savedMatch.getHomeSide() != null ? savedMatch.getHomeSide().getGoals() : 0);
                fixture.setAwayGoals(savedMatch.getAwaySide() != null ? savedMatch.getAwaySide().getGoals() : 0);
                fixture.setWalkoverReason(null);
                fixture.setPlayedSeq(nextPlayedSeq(cfg));
            }
            tryGenerateBracketIfGroupStageComplete(season, cfg);
            seasonRepository.save(season);
            return;
        }

        boolean isKnockout = !isBlank(savedMatch.getCupTieId()) || CupBracketService.isKnockoutRound(savedMatch.getCupStage());
        if (isKnockout) {
            if (!isBlank(savedMatch.getCupTieId()) && cfg.getCupBracketSlots() != null) {
                Season.CupBracketSlot slot = findSlotByTieOrId(cfg.getCupBracketSlots(), savedMatch.getCupTieId());
                if (slot != null) {
                    slot.setPlayedSeq(nextPlayedSeq(cfg));
                }
            }
            List<Match> finishedKnockoutMatches = matchRepository.findBySeasonIdAndFinished(season.getId(), true).stream()
                    .filter(m -> !isBlank(m.getCupTieId()) || CupBracketService.isKnockoutRound(m.getCupStage()))
                    .toList();
            cupBracketService.reconcileSeasonSlotsInPlace(season, finishedKnockoutMatches);
            seasonRepository.save(season);
        }
    }

    public void tryGenerateBracketIfGroupStageComplete(Season season, Season.CupConfig cfg) {
        if (season == null || cfg == null) {
            return;
        }
        List<Season.CupGroupFixture> groupFixtures = cfg.getGroupFixtures();
        if (groupFixtures == null || groupFixtures.isEmpty()) {
            return;
        }
        if (!cupStandingsService.isGroupStageComplete(season.getId(), cfg)) {
            return;
        }
        if (cfg.getCupBracketSlots() != null && !cfg.getCupBracketSlots().isEmpty()) {
            return;
        }

        CupStandingsService.CupBracketPlan plan = cupStandingsService.computeBracketPlan(season);
        if (plan.requiresTieResolution()) {
            cfg.setTieResolutionRequired(true);
            log.info("⚠️ Po ostatnim meczu grupowym pucharu {} wykryto idealny remis na granicy awansu ({} wpisów).",
                    season.getId(), plan.tiedEntries().size());
            return;
        }
        if (!plan.slots().isEmpty()) {
            cfg.setTieResolutionRequired(false);
            cupBracketService.initializeBracketTree(cfg, plan.slots());
            log.info("🏆 Automatycznie wygenerowano drabinkę ({} slotów) po zakończeniu fazy grupowej pucharu {}.",
                    cfg.getCupBracketSlots().size(), season.getId());
        }
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public CupScheduleResponse awardGroupFixtureWalkover(String seasonId, String fixtureId, CupWalkoverRequest request) {
        Season season = seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu/pucharu: " + seasonId));
        if (!season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }
        if ("FINISHED".equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Zakończony puchar nie może być modyfikowany.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone. Walkowery są zablokowane.");
        }
        Season.CupGroupFixture fixture = findGroupFixture(cfg, fixtureId);
        if (fixture == null) {
            throw new NoSuchElementException("Nie znaleziono meczu grupowego: " + fixtureId);
        }
        if (!Season.CupGroupFixture.STATUS_SCHEDULED.equalsIgnoreCase(fixture.getStatus())) {
            throw new IllegalStateException("Walkower można przyznać tylko dla nierozegranego meczu grupowego.");
        }

        String winnerEntryId = resolveGroupWalkoverWinnerEntryId(fixture, request);
        String reason = CupBracketService.normalizeWalkoverReason(request != null ? request.reason() : null);
        String note = request != null
                ? InputSanitizer.trimBounded(request.note(), "Notatka walkowera", 200, false)
                : null;

        boolean homeWins = winnerEntryId.equals(fixture.getHomeEntryId());
        fixture.setStatus(Season.CupGroupFixture.STATUS_WALKOVER);
        fixture.setMatchId(null);
        fixture.setHomeGoals(homeWins ? 3 : 0);
        fixture.setAwayGoals(homeWins ? 0 : 3);
        fixture.setWalkoverReason(reason);
        fixture.setWalkoverNote(note != null && !note.isBlank() ? note : null);
        fixture.setPlayedSeq(nextPlayedSeq(cfg));

        tryGenerateBracketIfGroupStageComplete(season, cfg);
        Season saved = seasonRepository.save(season);
        return getSchedule(saved);
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#seasonId"),
            @CacheEvict(value = { "seasonByCode", "liveResponse" }, allEntries = true)
    })
    public CupScheduleResponse undoGroupFixtureWalkover(String seasonId, String fixtureId) {
        Season season = seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu/pucharu: " + seasonId));
        if (!season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }
        if (Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Zakończony puchar nie może być modyfikowany.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        if (!cfg.isDrawCompleted()) {
            throw new IllegalStateException("Losowanie pucharu nie zostało jeszcze zakończone. Walkowery są zablokowane.");
        }
        Season.CupGroupFixture fixture = findGroupFixture(cfg, fixtureId);
        if (fixture == null) {
            throw new NoSuchElementException("Nie znaleziono meczu grupowego: " + fixtureId);
        }
        if (!Season.CupGroupFixture.STATUS_WALKOVER.equalsIgnoreCase(fixture.getStatus())) {
            throw new IllegalArgumentException("Ten mecz grupowy nie jest rozstrzygnięty walkowerem.");
        }
        int maxSeq = maxPlayedSeq(cfg);
        if (fixture.getPlayedSeq() == null || fixture.getPlayedSeq() != maxSeq) {
            throw new IllegalArgumentException("W pucharze można cofnąć wyłącznie ostatnio rozegraną pozycję terminarza.");
        }

        resetGroupFixtureToScheduled(fixture);
        retractBracketIfGeneratedFromGroupStage(cfg, seasonId);
        Season saved = seasonRepository.save(season);
        return getSchedule(saved);
    }

    public void validateCupMatchDeletion(Match match) {
        if (match == null || !match.isFinished() || isBlank(match.getSeasonId())) {
            return;
        }
        Season season = seasonRepository.findById(match.getSeasonId()).orElse(null);
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return;
        }
        if (Season.STATUS_FINISHED.equalsIgnoreCase(season.getStatus())) {
            throw new IllegalStateException("Nie można usuwać meczów w zakończonym pucharze.");
        }
        Season.CupConfig cfg = season.getCupConfig();
        int maxSeq = maxPlayedSeq(cfg);

        if (!isBlank(match.getCupFixtureId())) {
            Season.CupGroupFixture fixture = findGroupFixture(cfg, match.getCupFixtureId());
            if (fixture == null || fixture.getPlayedSeq() == null || fixture.getPlayedSeq() != maxSeq
                    || (match.getId() != null && fixture.getMatchId() != null && !match.getId().equals(fixture.getMatchId()))) {
                throw new IllegalArgumentException("W pucharze można usunąć wyłącznie ostatnio rozegrany mecz z terminarza.");
            }
            return;
        }

        boolean isKnockout = !isBlank(match.getCupTieId()) || CupBracketService.isKnockoutRound(match.getCupStage());
        if (isKnockout) {
            Season.CupBracketSlot slot = findSlotByTieOrId(cfg.getCupBracketSlots(), match.getCupTieId());
            if (slot == null || slot.getPlayedSeq() == null || slot.getPlayedSeq() != maxSeq) {
                throw new IllegalArgumentException("W pucharze można usunąć wyłącznie ostatnio rozegrany mecz z terminarza.");
            }
            String tieKey = !isBlank(slot.getTieId()) ? slot.getTieId() : slot.getSlotId();
            List<Match> slotMatches = matchRepository.findBySeasonIdAndFinished(season.getId(), true).stream()
                    .filter(m -> tieKey.equals(m.getCupTieId()))
                    .sorted(Comparator
                            .comparing((Match m) -> m.getLegNumber() != null ? m.getLegNumber() : 1)
                            .thenComparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();
            if (!slotMatches.isEmpty() && !Objects.equals(slotMatches.getLast().getId(), match.getId())) {
                throw new IllegalArgumentException("W pucharze można usunąć wyłącznie ostatnio rozegrany mecz z terminarza.");
            }
            return;
        }

        throw new IllegalArgumentException("W pucharze można usunąć wyłącznie ostatnio rozegrany mecz z terminarza.");
    }

    @Caching(evict = {
            @CacheEvict(value = "seasonById", key = "#deletedMatch.seasonId", condition = "#deletedMatch != null && #deletedMatch.seasonId != null"),
            @CacheEvict(value = { "seasonByCode", "liveResponse", "stats", "teamStats", "playerProfileStats" }, allEntries = true)
    })
    public void onCupMatchDeleted(Match deletedMatch) {
        if (deletedMatch == null || !deletedMatch.isFinished() || isBlank(deletedMatch.getSeasonId())) {
            return;
        }
        Season season = seasonRepository.findById(deletedMatch.getSeasonId()).orElse(null);
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return;
        }
        Season.CupConfig cfg = season.getCupConfig();

        if (!isBlank(deletedMatch.getCupFixtureId())) {
            Season.CupGroupFixture fixture = findGroupFixture(cfg, deletedMatch.getCupFixtureId());
            if (fixture != null) {
                resetGroupFixtureToScheduled(fixture);
            }
            retractBracketIfGeneratedFromGroupStage(cfg, season.getId());
            seasonRepository.save(season);
            return;
        }

        boolean isKnockout = !isBlank(deletedMatch.getCupTieId()) || CupBracketService.isKnockoutRound(deletedMatch.getCupStage());
        if (isKnockout) {
            List<Match> finishedKnockoutMatches = matchRepository.findBySeasonIdAndFinished(season.getId(), true).stream()
                    .filter(m -> !isBlank(m.getCupTieId()) || CupBracketService.isKnockoutRound(m.getCupStage()))
                    .toList();
            Season.CupBracketSlot slot = findSlotByTieOrId(cfg.getCupBracketSlots(), deletedMatch.getCupTieId());
            if (slot != null) {
                String tieKey = !isBlank(slot.getTieId()) ? slot.getTieId() : slot.getSlotId();
                boolean hasOtherFinishedInSlot = finishedKnockoutMatches.stream()
                        .anyMatch(m -> tieKey.equals(m.getCupTieId()));
                if (!hasOtherFinishedInSlot) {
                    slot.setPlayedSeq(null);
                    slot.setWinnerEntryId(null);
                    slot.setWalkover(false);
                    slot.setWalkoverReason(null);
                    slot.setWalkoverNote(null);
                }
            }
            cupBracketService.reconcileSeasonSlotsInPlace(season, finishedKnockoutMatches);
            seasonRepository.save(season);
        }
    }

    private void resetGroupFixtureToScheduled(Season.CupGroupFixture fixture) {
        fixture.setStatus(Season.CupGroupFixture.STATUS_SCHEDULED);
        fixture.setMatchId(null);
        fixture.setHomeGoals(null);
        fixture.setAwayGoals(null);
        fixture.setWalkoverReason(null);
        fixture.setWalkoverNote(null);
        fixture.setPlayedSeq(null);
    }

    private void retractBracketIfGeneratedFromGroupStage(Season.CupConfig cfg, String seasonId) {
        String stage = cfg.getStageStructure() != null
                ? cfg.getStageStructure()
                : Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;
        boolean isGroupOrSwiss = Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET.equalsIgnoreCase(stage)
                || Season.CupConfig.STAGE_SWISS_PLUS_BRACKET.equalsIgnoreCase(stage);
        if (!isGroupOrSwiss) {
            return;
        }
        if (cfg.getCupBracketSlots() == null || cfg.getCupBracketSlots().isEmpty()) {
            cfg.setTieResolutionRequired(false);
            return;
        }
        boolean hasKnockoutActivity = cfg.getCupBracketSlots().stream()
                .anyMatch(s -> s != null && (s.isWalkover() || s.getPlayedSeq() != null));
        if (!hasKnockoutActivity) {
            hasKnockoutActivity = matchRepository.findBySeasonIdAndFinished(seasonId, true).stream()
                    .anyMatch(m -> !isBlank(m.getCupTieId()) || CupBracketService.isKnockoutRound(m.getCupStage()));
        }
        if (!hasKnockoutActivity) {
            cfg.setCupBracketSlots(new ArrayList<>());
            cfg.setTieResolutionRequired(false);
            cfg.setManualTieResolutions(new LinkedHashMap<>());
        }
    }

    private String resolveGroupWalkoverWinnerEntryId(Season.CupGroupFixture fixture, CupWalkoverRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Wskaż zwycięzcę walkowera (winnerSide lub winnerEntryId).");
        }
        if (!isBlank(request.winnerEntryId())) {
            String id = request.winnerEntryId().trim();
            if (id.equals(fixture.getHomeEntryId()) || id.equals(fixture.getAwayEntryId())) {
                return id;
            }
            throw new IllegalArgumentException("Wskazany uczestnik nie występuje w tym meczu grupowym.");
        }
        if ("HOME".equalsIgnoreCase(request.winnerSide())) {
            return fixture.getHomeEntryId();
        }
        if ("AWAY".equalsIgnoreCase(request.winnerSide())) {
            return fixture.getAwayEntryId();
        }
        throw new IllegalArgumentException("Nieprawidłowa strona meczu (wymagane HOME lub AWAY).");
    }

    public CupScheduleResponse getSchedule(String seasonId) {
        Season season = seasonRepository.findById(seasonId)
                .orElseThrow(() -> new NoSuchElementException("Nie ma takiego sezonu/pucharu: " + seasonId));
        return getSchedule(season);
    }

    public CupScheduleResponse getSchedule(Season season) {
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            throw new IllegalStateException("Ten sezon nie jest skonfigurowany jako Puchar.");
        }

        Season.CupConfig cfg = season.getCupConfig();
        String stageStructure = cfg.getStageStructure() != null
                ? cfg.getStageStructure()
                : Season.CupConfig.STAGE_GROUPS_PLUS_BRACKET;
        String bracketMode = cfg.getBracketMode() != null
                ? cfg.getBracketMode()
                : Season.CupConfig.BRACKET_MODE_CLUB_TEAMS;

        Map<String, Team> teamsMap = adminService.getTeamsMap();
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(season.getLeagueId());
        Map<String, CupScheduleEntryDto> entryDtos = buildEntryDtoMap(cfg, teamsMap, leagueAliases);
        Map<String, String> groupNames = buildGroupNamesMap(cfg);

        List<Match> allMatches = matchRepository.findBySeasonId(season.getId());
        List<Match> inProgressMatches = allMatches.stream()
                .filter(m -> !m.isFinished())
                .toList();
        Set<String> inProgressGroupFixtureIds = inProgressMatches.stream()
                .map(Match::getCupFixtureId)
                .filter(id -> !isBlank(id))
                .collect(Collectors.toSet());
        boolean hasInProgressGroupMatches = inProgressMatches.stream()
                .anyMatch(m -> !isBlank(m.getCupFixtureId()) || "GROUP_STAGE".equalsIgnoreCase(m.getCupStage()));

        List<CupGroupFixtureDto> groupFixtureDtos = buildGroupFixtureDtos(cfg, groupNames, entryDtos);
        boolean hasPendingGroupFixtures = groupFixtureDtos.stream()
                .anyMatch(f -> Season.CupGroupFixture.STATUS_SCHEDULED.equalsIgnoreCase(f.status()));

        boolean hasRealBracket = cfg.getCupBracketSlots() != null && !cfg.getCupBracketSlots().isEmpty();
        boolean projected = !hasRealBracket;

        List<Season.CupBracketSlot> bracketSlots;
        boolean requiresTieResolution = false;
        List<CupTiedEntryDto> tiedEntries = List.of();

        if (hasRealBracket) {
            bracketSlots = cfg.getCupBracketSlots().stream()
                    .sorted(CupBracketService.slotOrderComparator())
                    .toList();
        } else {
            CupStandingsService.CupBracketPlan plan = cupStandingsService.computeBracketPlan(season);
            bracketSlots = plan.slots();
            boolean groupStageFinished = !groupFixtureDtos.isEmpty() && !hasPendingGroupFixtures && !hasInProgressGroupMatches;
            if (groupStageFinished) {
                requiresTieResolution = plan.requiresTieResolution() || cfg.isTieResolutionRequired();
                tiedEntries = requiresTieResolution ? plan.tiedEntries() : List.of();
            }
        }

        List<CupTiedEntryDto> pendingTieBreakEntries = requiresTieResolution ? tiedEntries : List.of();

        List<CupBracketFixtureDto> bracketFixtureDtos = buildBracketFixtureDtos(
                cfg, bracketSlots, allMatches, entryDtos, teamsMap, leagueAliases, projected, bracketMode);

        String phase = resolvePhase(stageStructure, hasRealBracket);
        CupNextFixtureDto nextFixture = resolveNextFixture(
                phase,
                groupFixtureDtos,
                bracketFixtureDtos,
                hasRealBracket,
                requiresTieResolution,
                inProgressGroupFixtureIds,
                inProgressMatches);

        return new CupScheduleResponse(
                season.getId(),
                stageStructure,
                bracketMode,
                phase,
                projected,
                groupFixtureDtos,
                bracketFixtureDtos,
                nextFixture,
                requiresTieResolution,
                tiedEntries,
                pendingTieBreakEntries
        );
    }

    private String resolvePhase(String stageStructure, boolean hasRealBracket) {
        if (Season.CupConfig.STAGE_BRACKET_ONLY.equalsIgnoreCase(stageStructure)) {
            return "KNOCKOUT";
        }
        return hasRealBracket ? "KNOCKOUT" : "GROUPS";
    }

    private CupNextFixtureDto resolveNextFixture(
            String phase,
            List<CupGroupFixtureDto> groupFixtures,
            List<CupBracketFixtureDto> bracketFixtures,
            boolean hasRealBracket,
            boolean requiresTieResolution,
            Set<String> inProgressGroupFixtureIds,
            List<Match> inProgressMatches
    ) {
        if ("GROUPS".equals(phase)) {
            for (CupGroupFixtureDto gf : groupFixtures) {
                if (Season.CupGroupFixture.STATUS_SCHEDULED.equalsIgnoreCase(gf.status())
                        && !inProgressGroupFixtureIds.contains(gf.fixtureId())
                        && !isBlank(gf.homeEntryId())
                        && !isBlank(gf.awayEntryId())) {
                    return new CupNextFixtureDto(
                            "GROUPS",
                            gf.fixtureId(),
                            gf.groupId(),
                            gf.groupName(),
                            gf.matchday(),
                            "GROUP_STAGE",
                            null,
                            null,
                            null,
                            false,
                            gf.homeEntryId(),
                            gf.awayEntryId(),
                            gf.homeEntry(),
                            gf.awayEntry()
                    );
                }
            }
            return null;
        }

        if (!hasRealBracket || requiresTieResolution) {
            return null;
        }

        for (CupBracketFixtureDto bf : bracketFixtures) {
            if ("SCHEDULED".equalsIgnoreCase(bf.status())
                    && !isBracketFixtureInProgress(bf, inProgressMatches)
                    && !isBlank(bf.homeEntryId())
                    && !isBlank(bf.awayEntryId())) {
                return new CupNextFixtureDto(
                        "KNOCKOUT",
                        null,
                        null,
                        null,
                        null,
                        bf.round(),
                        bf.slotId(),
                        bf.tieId(),
                        bf.legNumber(),
                        bf.twoLegged(),
                        bf.homeEntryId(),
                        bf.awayEntryId(),
                        bf.homeEntry(),
                        bf.awayEntry()
                );
            }
        }
        return null;
    }

    private boolean isBracketFixtureInProgress(CupBracketFixtureDto bf, List<Match> inProgressMatches) {
        if (inProgressMatches == null || inProgressMatches.isEmpty()) {
            return false;
        }
        for (Match live : inProgressMatches) {
            if (isBlank(live.getCupTieId())) {
                continue;
            }
            boolean sameTie = live.getCupTieId().equals(bf.tieId())
                    || live.getCupTieId().equals(bf.slotId());
            if (!sameTie) {
                continue;
            }
            if (!bf.twoLegged()) {
                return true;
            }
            int liveLeg = live.getLegNumber() != null ? live.getLegNumber() : 1;
            int bfLeg = bf.legNumber() != null ? bf.legNumber() : 1;
            if (liveLeg == bfLeg) {
                return true;
            }
        }
        return false;
    }

    private boolean isMatchingKnockoutNextFixture(
            Match match,
            Season.CupBracketSlot slot,
            boolean twoLegged,
            int targetLeg,
            CupNextFixtureDto nextFixture
    ) {
        String matchTieId = match.getCupTieId();
        boolean tieMatches = (!isBlank(nextFixture.tieId()) && (nextFixture.tieId().equals(matchTieId) || nextFixture.tieId().equals(slot.getTieId())))
                || (!isBlank(nextFixture.slotId()) && (nextFixture.slotId().equals(matchTieId) || nextFixture.slotId().equals(slot.getSlotId())));
        if (!tieMatches) {
            return false;
        }
        if (!twoLegged && !nextFixture.twoLegged()) {
            return true;
        }
        int nextLeg = nextFixture.legNumber() != null ? nextFixture.legNumber() : 1;
        return nextLeg == targetLeg;
    }

    private List<CupGroupFixtureDto> buildGroupFixtureDtos(
            Season.CupConfig cfg,
            Map<String, String> groupNames,
            Map<String, CupScheduleEntryDto> entryDtos
    ) {
        List<Season.CupGroupFixture> raw = cfg.getGroupFixtures() != null ? cfg.getGroupFixtures() : List.of();
        if (raw.isEmpty()) {
            return List.of();
        }
        return raw.stream()
                .filter(Objects::nonNull)
                .sorted(Comparator.comparingInt(Season.CupGroupFixture::getOrder)
                        .thenComparingInt(Season.CupGroupFixture::getMatchday))
                .map(f -> {
                    String status = !isBlank(f.getStatus())
                            ? f.getStatus().toUpperCase(Locale.ROOT)
                            : Season.CupGroupFixture.STATUS_SCHEDULED;
                    return new CupGroupFixtureDto(
                            f.getFixtureId(),
                            f.getOrder(),
                            f.getGroupId(),
                            groupNames.getOrDefault(f.getGroupId(), f.getGroupId()),
                            f.getMatchday(),
                            f.getHomeEntryId(),
                            f.getAwayEntryId(),
                            entryDtos.get(f.getHomeEntryId()),
                            entryDtos.get(f.getAwayEntryId()),
                            status,
                            f.getMatchId(),
                            f.getHomeGoals(),
                            f.getAwayGoals(),
                            f.getWalkoverReason(),
                            f.getWalkoverNote(),
                            f.getPlayedSeq()
                    );
                })
                .toList();
    }

    private List<CupBracketFixtureDto> buildBracketFixtureDtos(
            Season.CupConfig cfg,
            List<Season.CupBracketSlot> bracketSlots,
            List<Match> allMatches,
            Map<String, CupScheduleEntryDto> entryDtos,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases,
            boolean projected,
            String bracketMode
    ) {
        if (bracketSlots == null || bracketSlots.isEmpty()) {
            return List.of();
        }

        Map<String, List<Match>> matchesByTie = new HashMap<>();
        for (Match m : allMatches) {
            if (!isBlank(m.getCupTieId())) {
                matchesByTie.computeIfAbsent(m.getCupTieId(), k -> new ArrayList<>()).add(m);
            }
        }

        List<CupBracketFixtureDto> fixtures = new ArrayList<>();
        for (Season.CupBracketSlot slot : bracketSlots) {
            String round = slot.getRound() != null ? slot.getRound().toUpperCase(Locale.ROOT) : "UNKNOWN";
            int roundOrder = CupBracketService.roundOrder(round);
            String tieKey = !isBlank(slot.getTieId()) ? slot.getTieId() : slot.getSlotId();
            boolean twoLegged = cupBracketService.isSlotTwoLegged(cfg, slot);

            CupScheduleEntryDto slotHomeEntry = resolveSlotEntryDto(slot, true, entryDtos, teamsMap, leagueAliases);
            CupScheduleEntryDto slotAwayEntry = resolveSlotEntryDto(slot, false, entryDtos, teamsMap, leagueAliases);

            List<Match> tieMatches = projected ? List.of() : matchesByTie.getOrDefault(tieKey, List.of()).stream()
                    .sorted(Comparator
                            .comparing((Match m) -> m.getLegNumber() != null ? m.getLegNumber() : 1)
                            .thenComparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();

            int legs = twoLegged ? 2 : 1;
            for (int leg = 1; leg <= legs; leg++) {
                boolean swapForSecondLeg = twoLegged && leg == 2;
                String legHomeId = swapForSecondLeg ? slot.getAwayEntryId() : slot.getHomeEntryId();
                String legAwayId = swapForSecondLeg ? slot.getHomeEntryId() : slot.getAwayEntryId();
                CupScheduleEntryDto legHomeEntry = swapForSecondLeg ? slotAwayEntry : slotHomeEntry;
                CupScheduleEntryDto legAwayEntry = swapForSecondLeg ? slotHomeEntry : slotAwayEntry;
                Integer effectiveLegNumber = twoLegged ? leg : null;

                Match finishedMatch = findFinishedMatchForLeg(tieMatches, leg, twoLegged);
                String status;
                String matchId = null;
                Integer homeGoals = null;
                Integer awayGoals = null;
                Integer penaltyHomeGoals = null;
                Integer penaltyAwayGoals = null;
                String penaltyWinnerSide = null;
                Integer playedSeq = null;

                if (finishedMatch != null) {
                    status = "PLAYED";
                    matchId = finishedMatch.getId();
                    playedSeq = slot.getPlayedSeq();
                    boolean matchHomeIsSlotHome = cupBracketService.isMatchHomeSlotHome(slot, finishedMatch, bracketMode);
                    boolean matchHomeIsFixtureHome = swapForSecondLeg != matchHomeIsSlotHome;

                    int mh = finishedMatch.getHomeSide() != null ? finishedMatch.getHomeSide().getGoals() : 0;
                    int ma = finishedMatch.getAwaySide() != null ? finishedMatch.getAwaySide().getGoals() : 0;
                    homeGoals = matchHomeIsFixtureHome ? mh : ma;
                    awayGoals = matchHomeIsFixtureHome ? ma : mh;

                    if (finishedMatch.getPenaltyHomeGoals() != null && finishedMatch.getPenaltyAwayGoals() != null) {
                        penaltyHomeGoals = matchHomeIsFixtureHome
                                ? finishedMatch.getPenaltyHomeGoals()
                                : finishedMatch.getPenaltyAwayGoals();
                        penaltyAwayGoals = matchHomeIsFixtureHome
                                ? finishedMatch.getPenaltyAwayGoals()
                                : finishedMatch.getPenaltyHomeGoals();
                    }
                    if (!isBlank(finishedMatch.getPenaltyWinnerSide())) {
                        String rawPk = finishedMatch.getPenaltyWinnerSide().toUpperCase(Locale.ROOT);
                        if ("HOME".equals(rawPk)) {
                            penaltyWinnerSide = matchHomeIsFixtureHome ? "HOME" : "AWAY";
                        } else if ("AWAY".equals(rawPk)) {
                            penaltyWinnerSide = matchHomeIsFixtureHome ? "AWAY" : "HOME";
                        }
                    }
                } else if (slot.isHomeBye() || slot.isAwayBye()) {
                    status = "BYE";
                } else if (slot.isWalkover()) {
                    status = "WALKOVER";
                    playedSeq = slot.getPlayedSeq();
                    if (!isBlank(slot.getWinnerEntryId())) {
                        boolean legHomeWins = slot.getWinnerEntryId().equals(legHomeId);
                        boolean legAwayWins = slot.getWinnerEntryId().equals(legAwayId);
                        if (legHomeWins || legAwayWins) {
                            homeGoals = legHomeWins ? 3 : 0;
                            awayGoals = legAwayWins ? 3 : 0;
                        }
                    }
                } else if (!isBlank(slot.getWinnerEntryId())) {
                    status = "BYE";
                } else if (!isBlank(legHomeId) && !isBlank(legAwayId)) {
                    status = "SCHEDULED";
                } else {
                    status = "PENDING";
                }

                fixtures.add(new CupBracketFixtureDto(
                        slot.getSlotId() + ":" + leg,
                        slot.getSlotId(),
                        round,
                        roundOrder,
                        slot.getSlotIndex(),
                        tieKey,
                        effectiveLegNumber,
                        twoLegged,
                        projected,
                        legHomeId,
                        legAwayId,
                        legHomeEntry,
                        legAwayEntry,
                        slot.isHomeBye(),
                        slot.isAwayBye(),
                        slot.isWalkover(),
                        slot.getWalkoverReason(),
                        slot.getWalkoverNote(),
                        status,
                        matchId,
                        homeGoals,
                        awayGoals,
                        penaltyHomeGoals,
                        penaltyAwayGoals,
                        penaltyWinnerSide,
                        playedSeq
                ));
            }
        }

        fixtures.sort(Comparator
                .comparingInt(CupBracketFixtureDto::roundOrder)
                .thenComparingInt(f -> f.legNumber() != null ? f.legNumber() : 1)
                .thenComparingInt(CupBracketFixtureDto::slotIndex));
        return fixtures;
    }

    private Match findFinishedMatchForLeg(List<Match> tieMatches, int leg, boolean twoLegged) {
        if (tieMatches == null || tieMatches.isEmpty()) {
            return null;
        }
        List<Match> finished = tieMatches.stream().filter(Match::isFinished).toList();
        if (finished.isEmpty()) {
            return null;
        }
        if (!twoLegged) {
            return finished.getLast();
        }
        for (Match m : finished) {
            int mLeg = m.getLegNumber() != null ? m.getLegNumber() : 1;
            if (mLeg == leg) {
                return m;
            }
        }
        return null;
    }

    private CupScheduleEntryDto resolveSlotEntryDto(
            Season.CupBracketSlot slot,
            boolean homeSide,
            Map<String, CupScheduleEntryDto> entryDtos,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        String entryId = homeSide ? slot.getHomeEntryId() : slot.getAwayEntryId();
        if (!isBlank(entryId) && entryDtos.containsKey(entryId)) {
            return entryDtos.get(entryId);
        }
        String teamId = homeSide ? slot.getHomeTeamId() : slot.getAwayTeamId();
        String name = homeSide ? slot.getHomeName() : slot.getAwayName();
        List<String> playerIds = homeSide ? slot.getHomePlayerIds() : slot.getAwayPlayerIds();
        if (isBlank(entryId) && isBlank(teamId) && isBlank(name) && (playerIds == null || playerIds.isEmpty())) {
            return null;
        }
        Team t = !isBlank(teamId) ? teamsMap.get(teamId) : null;
        String resolvedName = !isBlank(name)
                ? name
                : (t != null ? LeagueTeamAliasService.resolveDisplayName(t, leagueAliases) : null);
        return new CupScheduleEntryDto(
                entryId,
                teamId,
                t != null ? t.getAssetId() : null,
                t != null ? t.getLogoUrl() : null,
                TeamShieldDto.fromTeam(t),
                resolvedName,
                playerIds != null ? List.copyOf(playerIds) : List.of(),
                resolvePlayerImageUrls(playerIds, adminService.getPlayersMap())
        );
    }

    private Map<String, CupScheduleEntryDto> buildEntryDtoMap(
            Season.CupConfig cfg,
            Map<String, Team> teamsMap,
            Map<String, String> leagueAliases
    ) {
        Map<String, Player> playersMap = adminService.getPlayersMap();
        Map<String, CupScheduleEntryDto> map = new LinkedHashMap<>();
        for (Season.CupEntry e : collectAllEntries(cfg)) {
            if (e == null || isBlank(e.getEntryId())) {
                continue;
            }
            Team t = !isBlank(e.getTeamId()) ? teamsMap.get(e.getTeamId()) : null;
            String displayName = t != null
                    ? LeagueTeamAliasService.resolveDisplayName(t, leagueAliases)
                    : (!isBlank(e.getDisplayName()) ? e.getDisplayName() : "Uczestnik");
            map.putIfAbsent(e.getEntryId(), new CupScheduleEntryDto(
                    e.getEntryId(),
                    e.getTeamId(),
                    t != null ? t.getAssetId() : null,
                    t != null ? t.getLogoUrl() : null,
                    TeamShieldDto.fromTeam(t),
                    displayName,
                    e.getPlayerIds() != null ? List.copyOf(e.getPlayerIds()) : List.of(),
                    resolvePlayerImageUrls(e.getPlayerIds(), playersMap)
            ));
        }
        return map;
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

    private Map<String, String> buildGroupNamesMap(Season.CupConfig cfg) {
        Map<String, String> map = new HashMap<>();
        if (cfg.getCupGroups() != null) {
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g != null && !isBlank(g.getGroupId())) {
                    String name = !isBlank(g.getName()) ? g.getName() : ("Grupa " + g.getGroupId());
                    map.put(g.getGroupId(), name);
                }
            }
        }
        return map;
    }

    private Map<String, Season.CupEntry> indexEntriesById(Season.CupConfig cfg) {
        Map<String, Season.CupEntry> map = new LinkedHashMap<>();
        for (Season.CupEntry e : collectAllEntries(cfg)) {
            if (e != null && !isBlank(e.getEntryId())) {
                map.putIfAbsent(e.getEntryId(), e);
            }
        }
        return map;
    }

    private List<Season.CupEntry> collectAllEntries(Season.CupConfig cfg) {
        List<Season.CupEntry> all = new ArrayList<>();
        if (cfg.getEntries() != null) {
            all.addAll(cfg.getEntries());
        }
        if (cfg.getCupGroups() != null) {
            for (Season.CupGroupConfig g : cfg.getCupGroups()) {
                if (g != null && g.getEntries() != null) {
                    all.addAll(g.getEntries());
                }
            }
        }
        return all;
    }

    private Season.CupGroupFixture findGroupFixture(Season.CupConfig cfg, String fixtureId) {
        if (cfg == null || cfg.getGroupFixtures() == null || isBlank(fixtureId)) {
            return null;
        }
        for (Season.CupGroupFixture f : cfg.getGroupFixtures()) {
            if (f != null && fixtureId.equals(f.getFixtureId())) {
                return f;
            }
        }
        return null;
    }

    private Season.CupBracketSlot findSlotByTieOrId(List<Season.CupBracketSlot> slots, String tieId) {
        if (slots == null || isBlank(tieId)) {
            return null;
        }
        for (Season.CupBracketSlot s : slots) {
            if (s != null && (tieId.equals(s.getTieId()) || tieId.equals(s.getSlotId()))) {
                return s;
            }
        }
        return null;
    }

    private boolean matchesEntrySide(Match.MatchSide side, Season.CupEntry entry, String bracketMode) {
        if (side == null || entry == null) {
            return false;
        }
        if (Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equalsIgnoreCase(bracketMode)) {
            Set<String> entryPlayers = entry.getPlayerIds() != null
                    ? entry.getPlayerIds().stream().filter(id -> !isBlank(id)).collect(Collectors.toSet())
                    : Set.of();
            Set<String> sidePlayers = extractSidePlayerIds(side);
            return !entryPlayers.isEmpty() && entryPlayers.equals(sidePlayers);
        }
        return !isBlank(entry.getTeamId()) && entry.getTeamId().equals(side.getTeamId());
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

    private boolean hasGroupWithMultipleEntries(List<Season.CupGroupConfig> groups) {
        if (groups == null) {
            return false;
        }
        for (Season.CupGroupConfig g : groups) {
            if (g != null && g.getEntries() != null && g.getEntries().size() >= 2) {
                return true;
            }
        }
        return false;
    }

    private boolean isBlank(String s) {
        return s == null || s.isBlank();
    }
}
