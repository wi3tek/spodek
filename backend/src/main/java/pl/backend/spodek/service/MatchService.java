package pl.backend.spodek.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import pl.backend.spodek.config.LimitsProperties;
import pl.backend.spodek.dto.MatchDTO;
import pl.backend.spodek.dto.MilestoneEventDto;
import pl.backend.spodek.event.LiveEventPublisher;
import pl.backend.spodek.mapper.MatchMapper;
import pl.backend.spodek.model.AppNotification;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.League;
import pl.backend.spodek.model.LeagueMatchFormat;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.Player;
import pl.backend.spodek.model.Season;
import pl.backend.spodek.model.SportType;
import pl.backend.spodek.model.Team;
import pl.backend.spodek.rating.service.RatingHistoryService;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.MatchweekRepository;
import pl.backend.spodek.repository.PlayerRepository;
import pl.backend.spodek.repository.SeasonRepository;
import pl.backend.spodek.repository.UserRepository;
import pl.backend.spodek.security.InputSanitizer;
import pl.backend.spodek.security.LeagueAccessService;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.TimeUnit;

@Service
@RequiredArgsConstructor
@Slf4j
public class MatchService {

    private final MatchRepository matchRepository;
    private final LeagueRepository leagueRepository;
    private final SeasonRepository seasonRepository;
    private final AdminService adminService;
    private final PlayerRepository playerRepository;
    private final UserRepository userRepository;
    private final RatingHistoryService ratingHistoryService;
    private final SeasonService seasonService;
    private final LiveEventPublisher liveEventPublisher;
    private final MatchMapper matchMapper;
    private final LeagueAccessService accessService;
    private final LeagueTeamAliasService leagueTeamAliasService;
    private final NotificationService notificationService;
    private final MatchweekRepository matchweekRepository;
    private final LimitsProperties limitsProperties;
    private final CupBracketService cupBracketService;
    private final CupScheduleService cupScheduleService;
    private final CacheEvictionService cacheEvictionService;
    private final CacheManager cacheManager;

    private static final long RECENT_MILESTONE_TTL_MINUTES = 5;
    private final Cache<String, List<MilestoneEventDto>> recentSeasonMilestones = Caffeine.newBuilder()
            .expireAfterWrite(RECENT_MILESTONE_TTL_MINUTES, TimeUnit.MINUTES)
            .maximumSize(500)
            .build();

    public record MatchSaveResult(Match match, List<MilestoneEventDto> milestones) {}

    public Match createMatch(Match match) {
        return createMatchWithMilestones(match).match();
    }

    public MatchSaveResult createMatchWithMilestones(Match match) {
        validateMatchHeader(match);
        sanitizeAndValidateCupMatchFields(match);
        String leagueId = seasonService.getLeagueIdBySeason(match.getSeasonId());
        validateMatchSides(match, leagueId, match.getSeasonId());
        validatePlayersAvailability(match, null);
        if (cupScheduleService != null) {
            cupScheduleService.validateAndPrepareCupMatch(match, null);
        }
        assertDailyMatchAndRosterLimits(leagueId, match, true);
        if (match.isFinished()) {
            cupBracketService.validateKnockoutMatchBeforeFinish(match);
        }
        match.setId(null);
        match.setLeagueId(leagueId);
        match.setComments(formatCommentsWithAuthor(match.getComments(), null, leagueId));
        Match savedMatch = matchRepository.save(match);

        LocalDateTime activityAt = resolveMatchActivityAt(savedMatch);
        updateLeagueOnMatchSave(leagueId, activityAt, savedMatch);
        updateSeasonLastMatchAt(savedMatch.getSeasonId(), activityAt);

        List<MilestoneEventDto> detectedMilestones = List.of();
        if (savedMatch.isFinished()) {
            ratingHistoryService.applyMatchRating(savedMatch);
            if (cupScheduleService != null) {
                cupScheduleService.onCupMatchFinished(savedMatch);
            } else {
                cupBracketService.reconcileBracketForSeason(savedMatch.getSeasonId());
            }
            detectedMilestones = notifyLeagueMilestonesIfReached(savedMatch, leagueId);
            recordRecentMilestones(savedMatch.getSeasonId(), detectedMilestones);
        }

        if (cacheEvictionService != null) {
            cacheEvictionService.evictForMatchChange(leagueId, savedMatch.getSeasonId(), extractMatchPlayerIds(savedMatch));
            cacheEvictionService.evictLeagueMatchNumbers(leagueId);
        }
        liveEventPublisher.publishEvent(match.getSeasonId(), match.getLeagueId());
        notifyMatchParticipants(savedMatch, leagueId);
        return new MatchSaveResult(savedMatch, detectedMilestones);
    }

    private void notifyMatchParticipants(Match savedMatch, String leagueId) {
        try {
            String creatorId = null;
            try {
                creatorId = accessService.getCurrentUser().getId();
            } catch (Exception ignored) {
                // Brak kontekstu sesji (np. import)
            }

            List<String> participantPlayerIds = new ArrayList<>();
            if (savedMatch.getHomeSide() != null && savedMatch.getHomeSide().getPlayers() != null) {
                savedMatch.getHomeSide().getPlayers().forEach(ps -> participantPlayerIds.add(ps.getPlayerId()));
            }
            if (savedMatch.getAwaySide() != null && savedMatch.getAwaySide().getPlayers() != null) {
                savedMatch.getAwaySide().getPlayers().forEach(ps -> participantPlayerIds.add(ps.getPlayerId()));
            }
            if (participantPlayerIds.isEmpty()) {
                return;
            }

            String leagueName = leagueRepository.findById(leagueId)
                    .map(League::getName)
                    .orElse("Liga");

            Set<String> notifiedUsers = new HashSet<>();
            for (Player player : playerRepository.findAllById(participantPlayerIds)) {
                String uid = player.getUserId();
                if (uid == null || uid.isBlank() || uid.equals(creatorId) || !notifiedUsers.add(uid)) {
                    continue;
                }
                notificationService.createAndPush(
                        uid,
                        AppNotification.TYPE_MATCH_ADDED,
                        "⚽ Nowy mecz w lidze " + leagueName,
                        "Dodano nowy mecz z udziałem gracza " + player.getAlias() + " w lidze " + leagueName + ".",
                        leagueId,
                        savedMatch.getSeasonId(),
                        "/season/" + savedMatch.getSeasonId()
                );
            }
        } catch (Exception ex) {
            log.warn("Nie udało się wysłać powiadomień o meczu {}: {}", savedMatch.getId(), ex.getMessage());
        }
    }

    public static final NavigableSet<Integer> MILESTONE_THRESHOLDS =
            Collections.unmodifiableNavigableSet(new TreeSet<>(List.of(10, 25, 50, 100, 150, 200, 250, 300, 500, 1000)));
    public static final NavigableSet<Integer> DUO_MATCH_THRESHOLDS =
            Collections.unmodifiableNavigableSet(new TreeSet<>(List.of(10, 25, 50, 100, 200)));
    public static final NavigableSet<Integer> DUO_WIN_THRESHOLDS =
            Collections.unmodifiableNavigableSet(new TreeSet<>(List.of(10, 25, 50, 100)));
    public static final NavigableSet<Integer> DUO_GOAL_THRESHOLDS =
            Collections.unmodifiableNavigableSet(new TreeSet<>(List.of(25, 50, 100, 250, 500)));

    public List<MilestoneEventDto> notifyLeagueMilestonesIfReached(Match finishedMatch, String leagueId) {
        try {
            if (finishedMatch == null || !finishedMatch.isFinished() || leagueId == null) {
                return List.of();
            }
            List<Match> finishedLeagueMatches = matchRepository.findByLeagueIdAndFinished(leagueId, true).stream()
                    .filter(Match::isFinished)
                    .toList();
            if (finishedMatch.getId() != null
                    && finishedLeagueMatches.stream().noneMatch(m -> finishedMatch.getId().equals(m.getId()))) {
                List<Match> combined = new ArrayList<>(finishedLeagueMatches);
                combined.add(finishedMatch);
                finishedLeagueMatches = combined;
            }

            League league = leagueRepository.findById(leagueId).orElse(null);
            Season season = finishedMatch.getSeasonId() != null
                    ? seasonRepository.findById(finishedMatch.getSeasonId()).orElse(null)
                    : null;

            Set<String> leaguePlayerIds = new LinkedHashSet<>();
            if (league != null) {
                leaguePlayerIds.addAll(league.getRosterPlayerIdsSafe());
            }
            for (Match m : finishedLeagueMatches) {
                leaguePlayerIds.addAll(extractMatchPlayerIds(m));
            }
            leaguePlayerIds.addAll(extractMatchPlayerIds(finishedMatch));
            if (leaguePlayerIds.isEmpty()) {
                return List.of();
            }

            List<Player> leaguePlayers = playerRepository.findAllById(new ArrayList<>(leaguePlayerIds));
            if (leaguePlayers.isEmpty()) {
                return List.of();
            }
            Map<String, Player> playersById = new HashMap<>();
            Map<String, String> playerAliases = new HashMap<>();
            Set<String> recipientUserIds = new LinkedHashSet<>();
            for (Player p : leaguePlayers) {
                playersById.put(p.getId(), p);
                playerAliases.put(p.getId(), p.getAlias());
                if (p.getUserId() != null && !p.getUserId().isBlank()) {
                    recipientUserIds.add(p.getUserId());
                }
            }

            String leagueName = league != null && league.getName() != null && !league.getName().isBlank()
                    ? league.getName().trim()
                    : "Liga";
            boolean isCupMatch = (season != null && season.isCup())
                    || (finishedMatch.getCupStage() != null && !finishedMatch.getCupStage().isBlank())
                    || (finishedMatch.getCupFixtureId() != null && !finishedMatch.getCupFixtureId().isBlank());
            String cupName = season != null ? season.getName() : null;
            String contextSuffix = buildCompetitionContextSuffix(leagueName, isCupMatch, cupName);

            LocalDateTime achievedAt = resolveMatchActivityAt(finishedMatch);
            String matchId = finishedMatch.getId() != null ? finishedMatch.getId() : "unknown";

            List<String> milestoneMessages = new ArrayList<>();
            List<MilestoneEventDto> milestoneEvents = new ArrayList<>();
            collectSideMilestones(finishedMatch.getHomeSide(), finishedMatch.getAwaySide(), finishedLeagueMatches, playersById, playerAliases, matchId, achievedAt, contextSuffix, milestoneMessages, milestoneEvents);
            collectSideMilestones(finishedMatch.getAwaySide(), finishedMatch.getHomeSide(), finishedLeagueMatches, playersById, playerAliases, matchId, achievedAt, contextSuffix, milestoneMessages, milestoneEvents);

            if (!recipientUserIds.isEmpty() && !milestoneMessages.isEmpty()) {
                String link = "/season/" + finishedMatch.getSeasonId();
                String title = isCupMatch
                        ? "🏆 Jakieśtam osiągnięcie (Puchar) — " + leagueName
                        : "🏆 Jakieśtam osiągnięcie — " + leagueName;
                for (String text : milestoneMessages) {
                    for (String uid : recipientUserIds) {
                        notificationService.createAndPush(
                                uid,
                                AppNotification.TYPE_MILESTONE,
                                title,
                                text,
                                leagueId,
                                finishedMatch.getSeasonId(),
                                link
                        );
                    }
                }
            }
            return Collections.unmodifiableList(milestoneEvents);
        } catch (Exception ex) {
            log.warn("Nie udało się sprawdzić osiągnięć dla meczu {}: {}", finishedMatch.getId(), ex.getMessage());
            return List.of();
        }
    }

    private void collectSideMilestones(
            Match.MatchSide side,
            Match.MatchSide opponentSide,
            List<Match> finishedLeagueMatches,
            Map<String, Player> playersById,
            Map<String, String> playerAliases,
            String matchId,
            LocalDateTime achievedAt,
            String contextSuffix,
            List<String> outMessages,
            List<MilestoneEventDto> outEvents
    ) {
        if (side == null || side.getPlayers() == null || side.getPlayers().isEmpty()) {
            return;
        }
        int ownScore = side.getGoals();
        int oppScore = opponentSide != null ? opponentSide.getGoals() : 0;
        boolean wonThisMatch = ownScore > oppScore;

        for (Match.PlayerStats ps : side.getPlayers()) {
            String playerId = ps.getPlayerId();
            if (playerId == null) {
                continue;
            }
            int totalMatches = 0;
            int totalWins = 0;
            int totalGoals = 0;
            int totalAssists = 0;

            for (Match m : finishedLeagueMatches) {
                if (!m.isFinished()) {
                    continue;
                }
                Match.PlayerStats found = findPlayerInSide(m.getHomeSide(), playerId);
                boolean inHome = found != null;
                if (!inHome) {
                    found = findPlayerInSide(m.getAwaySide(), playerId);
                }
                if (found == null) {
                    continue;
                }
                totalMatches++;
                totalGoals += found.getGoals();
                totalAssists += found.getAssists();
                int hScore = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
                int aScore = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;
                if ((inHome && hScore > aScore) || (!inHome && aScore > hScore)) {
                    totalWins++;
                }
            }

            Player player = playersById.get(playerId);
            String alias = playerAliases.getOrDefault(playerId, "Gracz");
            String imageUrl = player != null ? player.getImageUrl() : null;

            if (MILESTONE_THRESHOLDS.contains(totalMatches)) {
                MilestoneEventDto event = buildMilestoneEvent(matchId, playerId, alias, imageUrl, "MATCHES", totalMatches, contextSuffix, achievedAt);
                outMessages.add(event.message());
                outEvents.add(event);
            }
            if (wonThisMatch && MILESTONE_THRESHOLDS.contains(totalWins)) {
                MilestoneEventDto event = buildMilestoneEvent(matchId, playerId, alias, imageUrl, "WINS", totalWins, contextSuffix, achievedAt);
                outMessages.add(event.message());
                outEvents.add(event);
            }
            for (Integer crossedGoals : crossedThresholds(totalGoals - ps.getGoals(), totalGoals, MILESTONE_THRESHOLDS)) {
                MilestoneEventDto event = buildMilestoneEvent(matchId, playerId, alias, imageUrl, "GOALS", crossedGoals, contextSuffix, achievedAt);
                outMessages.add(event.message());
                outEvents.add(event);
            }
            for (Integer crossedAssists : crossedThresholds(totalAssists - ps.getAssists(), totalAssists, MILESTONE_THRESHOLDS)) {
                MilestoneEventDto event = buildMilestoneEvent(matchId, playerId, alias, imageUrl, "ASSISTS", crossedAssists, contextSuffix, achievedAt);
                outMessages.add(event.message());
                outEvents.add(event);
            }
            if (ps.getGoals() >= 3) {
                outMessages.add(alias + " zdobył hattricka (" + ps.getGoals() + " gole)" + contextSuffix + "!");
            }
        }

        collectDuoMilestones(side, wonThisMatch, ownScore, finishedLeagueMatches, playersById, playerAliases, matchId, achievedAt, contextSuffix, outMessages, outEvents);
    }

    private void collectDuoMilestones(
            Match.MatchSide side,
            boolean wonThisMatch,
            int ownScore,
            List<Match> finishedLeagueMatches,
            Map<String, Player> playersById,
            Map<String, String> playerAliases,
            String matchId,
            LocalDateTime achievedAt,
            String contextSuffix,
            List<String> outMessages,
            List<MilestoneEventDto> outEvents
    ) {
        if (side.getPlayers().size() != 2) {
            return;
        }
        String rawA = side.getPlayers().get(0).getPlayerId();
        String rawB = side.getPlayers().get(1).getPlayerId();
        if (rawA == null || rawA.isBlank() || rawB == null || rawB.isBlank() || rawA.equals(rawB)) {
            return;
        }

        int totalDuoMatches = 0;
        int totalDuoWins = 0;
        int totalDuoGoals = 0;

        for (Match m : finishedLeagueMatches) {
            if (!m.isFinished()) {
                continue;
            }
            if (sideContainsPair(m.getHomeSide(), rawA, rawB)) {
                totalDuoMatches++;
                int h = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
                int a = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;
                totalDuoGoals += Math.max(0, h);
                if (h > a) totalDuoWins++;
            } else if (sideContainsPair(m.getAwaySide(), rawA, rawB)) {
                totalDuoMatches++;
                int h = m.getHomeSide() != null ? m.getHomeSide().getGoals() : 0;
                int a = m.getAwaySide() != null ? m.getAwaySide().getGoals() : 0;
                totalDuoGoals += Math.max(0, a);
                if (a > h) totalDuoWins++;
            }
        }

        String aliasA = playerAliases.getOrDefault(rawA, "Gracz");
        String aliasB = playerAliases.getOrDefault(rawB, "Gracz");
        boolean aFirst = aliasA.compareToIgnoreCase(aliasB) < 0
                || (aliasA.compareToIgnoreCase(aliasB) == 0 && rawA.compareTo(rawB) <= 0);
        String firstId = aFirst ? rawA : rawB;
        String secondId = aFirst ? rawB : rawA;
        String firstAlias = aFirst ? aliasA : aliasB;
        String secondAlias = aFirst ? aliasB : aliasA;
        String duoKey = firstId + "_" + secondId;
        String duoLabel = firstAlias + " i " + secondAlias;
        String imageUrl = playersById.get(firstId) != null ? playersById.get(firstId).getImageUrl() : null;

        if (DUO_MATCH_THRESHOLDS.contains(totalDuoMatches)) {
            MilestoneEventDto event = buildMilestoneEvent(matchId, duoKey, duoLabel, imageUrl, "DUO_MATCHES", totalDuoMatches, contextSuffix, achievedAt);
            outMessages.add(event.message());
            outEvents.add(event);
        }
        if (wonThisMatch && DUO_WIN_THRESHOLDS.contains(totalDuoWins)) {
            MilestoneEventDto event = buildMilestoneEvent(matchId, duoKey, duoLabel, imageUrl, "DUO_WINS", totalDuoWins, contextSuffix, achievedAt);
            outMessages.add(event.message());
            outEvents.add(event);
        }
        for (Integer crossedDuoGoals : crossedThresholds(totalDuoGoals - Math.max(0, ownScore), totalDuoGoals, DUO_GOAL_THRESHOLDS)) {
            MilestoneEventDto event = buildMilestoneEvent(matchId, duoKey, duoLabel, imageUrl, "DUO_TEAM_GOALS", crossedDuoGoals, contextSuffix, achievedAt);
            outMessages.add(event.message());
            outEvents.add(event);
        }
    }

    private boolean sideContainsPair(Match.MatchSide side, String idA, String idB) {
        if (side == null || side.getPlayers() == null || side.getPlayers().size() != 2) {
            return false;
        }
        String p0 = side.getPlayers().get(0).getPlayerId();
        String p1 = side.getPlayers().get(1).getPlayerId();
        return (idA.equals(p0) && idB.equals(p1)) || (idA.equals(p1) && idB.equals(p0));
    }

    private String buildCompetitionContextSuffix(String leagueName, boolean isCupMatch, String cupName) {
        String safeLeague = (leagueName != null && !leagueName.isBlank()) ? leagueName.trim() : "Liga";
        if (!isCupMatch) {
            return " w rozgrywkach: " + safeLeague;
        }
        if (cupName != null && !cupName.isBlank()) {
            return " w rozgrywkach: " + safeLeague + " (Puchar: " + cupName.trim() + ")";
        }
        return " w rozgrywkach: " + safeLeague + " (mecz pucharowy)";
    }

    private MilestoneEventDto buildMilestoneEvent(
            String matchId,
            String playerId,
            String alias,
            String imageUrl,
            String category,
            int threshold,
            String contextSuffix,
            LocalDateTime achievedAt
    ) {
        String id = matchId + ":" + playerId + ":" + category + ":" + threshold;
        String message = switch (category) {
            case "MATCHES" -> alias + " rozegrał " + threshold + ". mecz" + contextSuffix + "!";
            case "WINS" -> alias + " odniósł " + threshold + ". wygraną" + contextSuffix + "!";
            case "GOALS" -> alias + " zdobył " + threshold + ". gola" + contextSuffix + "!";
            case "ASSISTS" -> alias + " zaliczył " + threshold + ". asystę" + contextSuffix + "!";
            case "DUO_MATCHES" -> alias + " rozegrali " + threshold + ". wspólny mecz" + contextSuffix + "!";
            case "DUO_WINS" -> alias + " odnieśli " + threshold + ". wspólną wygraną" + contextSuffix + "!";
            case "DUO_TEAM_GOALS" -> alias + " zdobyli " + threshold + ". gola drużyny" + contextSuffix + "!";
            default -> alias + " osiągnął kamień milowy (" + threshold + ")" + contextSuffix + "!";
        };
        return new MilestoneEventDto(id, playerId, alias, imageUrl, category, threshold, message, achievedAt);
    }

    private List<Integer> crossedThresholds(int before, int after, NavigableSet<Integer> thresholds) {
        if (after <= before) {
            return List.of();
        }
        List<Integer> crossed = new ArrayList<>();
        for (Integer threshold : thresholds) {
            if (before < threshold && after >= threshold) {
                crossed.add(threshold);
            }
        }
        return crossed;
    }

    private Match.PlayerStats findPlayerInSide(Match.MatchSide side, String playerId) {
        if (side == null || side.getPlayers() == null) {
            return null;
        }
        for (Match.PlayerStats ps : side.getPlayers()) {
            if (playerId.equals(ps.getPlayerId())) {
                return ps;
            }
        }
        return null;
    }

    private List<Integer> crossedThresholds(int before, int after) {
        if (after <= before) {
            return List.of();
        }
        List<Integer> crossed = new ArrayList<>();
        for (Integer threshold : MILESTONE_THRESHOLDS) {
            if (before < threshold && after >= threshold) {
                crossed.add(threshold);
            }
        }
        return crossed;
    }

    public List<MilestoneEventDto> getRecentMilestonesForSeason(String seasonId) {
        if (seasonId == null || seasonId.isBlank()) {
            return List.of();
        }
        LocalDateTime cutoff = LocalDateTime.now().minusMinutes(RECENT_MILESTONE_TTL_MINUTES);
        List<MilestoneEventDto> events = recentSeasonMilestones.getIfPresent(seasonId);
        if (events == null || events.isEmpty()) {
            return List.of();
        }
        List<MilestoneEventDto> active = events.stream()
                .filter(e -> e.achievedAt() != null && !e.achievedAt().isBefore(cutoff))
                .toList();
        if (active.isEmpty()) {
            recentSeasonMilestones.invalidate(seasonId);
        } else if (active.size() != events.size()) {
            recentSeasonMilestones.put(seasonId, new ArrayList<>(active));
        }
        return active;
    }

    private void recordRecentMilestones(String seasonId, List<MilestoneEventDto> events) {
        if (seasonId == null || seasonId.isBlank() || events == null || events.isEmpty()) {
            return;
        }
        LocalDateTime cutoff = LocalDateTime.now().minusMinutes(RECENT_MILESTONE_TTL_MINUTES);
        recentSeasonMilestones.asMap().compute(seasonId, (key, existing) -> {
            Map<String, MilestoneEventDto> merged = new LinkedHashMap<>();
            if (existing != null) {
                for (MilestoneEventDto item : existing) {
                    if (item.achievedAt() != null && !item.achievedAt().isBefore(cutoff)) {
                        merged.put(item.id(), item);
                    }
                }
            }
            for (MilestoneEventDto item : events) {
                merged.put(item.id(), item);
            }
            return new ArrayList<>(merged.values());
        });
    }

    private void removeRecentMilestonesForMatch(String seasonId, String matchId) {
        if (seasonId == null || matchId == null) {
            return;
        }
        String prefix = matchId + ":";
        recentSeasonMilestones.asMap().computeIfPresent(seasonId, (key, existing) -> {
            List<MilestoneEventDto> remaining = existing.stream()
                    .filter(e -> e.id() == null || !e.id().startsWith(prefix))
                    .toList();
            return remaining.isEmpty() ? null : new ArrayList<>(remaining);
        });
    }

    public Match updateMatch(String matchId, Match matchDetails) {
        return updateMatchWithMilestones(matchId, matchDetails).match();
    }

    public MatchSaveResult updateMatchWithMilestones(String matchId, Match matchDetails) {
        validateMatchHeader(matchDetails);
        sanitizeAndValidateCupMatchFields(matchDetails);
        Match existingMatch = matchRepository.findById(matchId).orElseThrow();
        Set<String> affectedPlayerIds = new HashSet<>(extractMatchPlayerIds(existingMatch));
        validateMatchSides(matchDetails, existingMatch.getLeagueId(), existingMatch.getSeasonId(), matchId);
        validatePlayersAvailability(matchDetails, matchId);
        assertDailyMatchAndRosterLimits(existingMatch.getLeagueId(), matchDetails, false);

        if (existingMatch.isFinished()) {
            log.warn("🚫 Odmowa edycji: Mecz {} jest już zakończony!", matchId);
            throw new IllegalArgumentException("Nie można edytować zakończonego meczu.");
        }

        boolean wasFinished = existingMatch.isFinished();
        existingMatch.setMatchweek(matchDetails.getMatchweek());
        existingMatch.setHomeSide(matchDetails.getHomeSide());
        existingMatch.setAwaySide(matchDetails.getAwaySide());
        if (matchDetails.getCupStage() != null) {
            existingMatch.setCupStage(matchDetails.getCupStage());
        }
        if (matchDetails.getCupGroupId() != null) {
            existingMatch.setCupGroupId(matchDetails.getCupGroupId());
        }
        if (matchDetails.getCupFixtureId() != null) {
            existingMatch.setCupFixtureId(matchDetails.getCupFixtureId());
        }
        if (matchDetails.getCupTieId() != null) {
            existingMatch.setCupTieId(matchDetails.getCupTieId());
        }
        if (matchDetails.getLegNumber() != null) {
            existingMatch.setLegNumber(matchDetails.getLegNumber());
        }
        existingMatch.setPenaltyHomeGoals(matchDetails.getPenaltyHomeGoals());
        existingMatch.setPenaltyAwayGoals(matchDetails.getPenaltyAwayGoals());
        existingMatch.setPenaltyWinnerSide(matchDetails.getPenaltyWinnerSide());
        existingMatch.setComments(
                formatCommentsWithAuthor(matchDetails.getComments(), existingMatch.getComments(), existingMatch.getLeagueId())
        );

        existingMatch.setFinished(matchDetails.isFinished());
        if (cupScheduleService != null) {
            cupScheduleService.validateAndPrepareCupMatch(existingMatch, matchId);
        }
        if (existingMatch.isFinished()) {
            cupBracketService.validateKnockoutMatchBeforeFinish(existingMatch);
        }

        clearLiveRatings(existingMatch);
        if (!matchDetails.isFinished()) {
            ratingHistoryService.enrichMatchWithLiveRating(existingMatch);
        }

        Match updatedMatch = matchRepository.save(existingMatch);

        LocalDateTime activityAt = resolveMatchActivityAt(updatedMatch);
        updateLeagueOnMatchSave(updatedMatch.getLeagueId(), activityAt, updatedMatch);
        updateSeasonLastMatchAt(updatedMatch.getSeasonId(), activityAt);

        List<MilestoneEventDto> detectedMilestones = List.of();
        if (!wasFinished && updatedMatch.isFinished()) {
            ratingHistoryService.recalculateHistoryFromMatch(updatedMatch.getLeagueId(), updatedMatch.getCreatedAt());
            if (cupScheduleService != null) {
                cupScheduleService.onCupMatchFinished(updatedMatch);
            } else {
                cupBracketService.reconcileBracketForSeason(updatedMatch.getSeasonId());
            }
            detectedMilestones = notifyLeagueMilestonesIfReached(updatedMatch, updatedMatch.getLeagueId());
            recordRecentMilestones(updatedMatch.getSeasonId(), detectedMilestones);
        }

        affectedPlayerIds.addAll(extractMatchPlayerIds(updatedMatch));
        if (cacheEvictionService != null) {
            cacheEvictionService.evictForMatchChange(updatedMatch.getLeagueId(), updatedMatch.getSeasonId(), affectedPlayerIds);
        }
        liveEventPublisher.publishEvent(existingMatch.getSeasonId(), existingMatch.getLeagueId());
        return new MatchSaveResult(updatedMatch, detectedMilestones);
    }

    @Cacheable(value = "matchesBySeason", key = "#seasonId")
    public List<MatchDTO> getMatchesBySeason(String seasonId) {
        List<Match> matches = matchRepository.findBySeasonIdOrderByCreatedAtDesc(seasonId);
        if (matches.isEmpty()) {
            return List.of();
        }
        String leagueId = matches.getFirst().getLeagueId();

        Map<String, Team> teamMap = adminService.getTeamsMap();
        Map<String, Player> playerMap = adminService.getPlayersMapForLeague(leagueId);
        Map<String, String> leagueAliases = leagueTeamAliasService.getAliasMap(leagueId);
        Map<String, Integer> leagueMatchNumbers = getOrBuildLeagueMatchNumberMap(leagueId);

        return matches.stream()
                .map(m -> matchMapper.toDto(m, teamMap, playerMap, leagueAliases, leagueMatchNumbers))
                .toList();
    }

    private Map<String, Integer> getOrBuildLeagueMatchNumberMap(String leagueId) {
        if (leagueId == null || leagueId.isBlank()) {
            return Map.of();
        }
        if (cacheManager != null) {
            org.springframework.cache.Cache cache = cacheManager.getCache("leagueMatchNumbers");
            if (cache != null) {
                @SuppressWarnings("unchecked")
                Map<String, Integer> cached = cache.get(leagueId, () -> buildLeagueMatchNumberMap(leagueId));
                return cached != null ? cached : Map.of();
            }
        }
        return buildLeagueMatchNumberMap(leagueId);
    }

    private Map<String, Integer> buildLeagueMatchNumberMap(String leagueId) {
        if (leagueId == null || leagueId.isBlank()) {
            return Map.of();
        }
        List<Match> allLeagueMatches = matchRepository.findLeagueMatchChronology(leagueId).stream()
                .sorted(Comparator
                        .comparing(Match::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(Match::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        Map<String, Integer> numbers = new HashMap<>(allLeagueMatches.size());
        for (int i = 0; i < allLeagueMatches.size(); i++) {
            String id = allLeagueMatches.get(i).getId();
            if (id != null) {
                numbers.put(id, i + 1);
            }
        }
        return numbers;
    }

    private void validatePlayersAvailability(Match newMatch, String currentMatchId) {
        if (newMatch.isFinished()) {
            return;
        }
        Set<String> incomingPlayers = new HashSet<>();

        if (newMatch.getHomeSide() != null && newMatch.getHomeSide().getPlayers() != null) {
            newMatch.getHomeSide().getPlayers().forEach(p -> incomingPlayers.add(p.getPlayerId()));
        }
        if (newMatch.getAwaySide() != null && newMatch.getAwaySide().getPlayers() != null) {
            newMatch.getAwaySide().getPlayers().forEach(p -> incomingPlayers.add(p.getPlayerId()));
        }

        if (incomingPlayers.isEmpty()) return;

        List<Match> activeMatches = matchRepository.findBySeasonIdAndFinished(newMatch.getSeasonId(), false);

        for (Match activeMatch : activeMatches) {
            if (currentMatchId != null && activeMatch.getId().equals(currentMatchId)) {
                continue;
            }

            List<String> activePlayerIds = new ArrayList<>();
            if (activeMatch.getHomeSide() != null && activeMatch.getHomeSide().getPlayers() != null) {
                activeMatch.getHomeSide().getPlayers().forEach(p -> activePlayerIds.add(p.getPlayerId()));
            }
            if (activeMatch.getAwaySide() != null && activeMatch.getAwaySide().getPlayers() != null) {
                activeMatch.getAwaySide().getPlayers().forEach(p -> activePlayerIds.add(p.getPlayerId()));
            }

            for (String activePlayerId : activePlayerIds) {
                if (incomingPlayers.contains(activePlayerId)) {
                    String alias = getPlayerAliasFromMatch(newMatch, activePlayerId);
                    throw new IllegalArgumentException("Gracz " + alias + " aktualnie gra w innym trwającym meczu!");
                }
            }
        }
    }

    private String getPlayerAliasFromMatch(Match match, String playerId) {
        if (match.getHomeSide() != null) {
            for (var p : match.getHomeSide().getPlayers()) {
                if (p.getPlayerId().equals(playerId))
                    return playerRepository.findById(playerId).map(Player::getAlias).orElseThrow(() -> new IllegalArgumentException("Player not found, id: " + playerId));
            }
        }
        if (match.getAwaySide() != null) {
            for (var p : match.getAwaySide().getPlayers()) {
                if (p.getPlayerId().equals(playerId))
                    return playerRepository.findById(playerId).map(Player::getAlias).orElseThrow(() -> new IllegalArgumentException("Player not found, id: " + playerId));
            }
        }
        return "o podanym ID";
    }

    private void clearLiveRatings(Match match) {
        if (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null) {
            match.getHomeSide().getPlayers().forEach(p -> {
                p.setLiveRating(null);
                p.setLiveRatingDifference(null);
            });
        }
        if (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null) {
            match.getAwaySide().getPlayers().forEach(p -> {
                p.setLiveRating(null);
                p.setLiveRatingDifference(null);
            });
        }
    }

    public void deleteMatch(String matchId) {
        Match existingMatch = matchRepository.findById(matchId)
                .orElseThrow(() -> new IllegalArgumentException("Mecz o podanym ID nie istnieje: " + matchId));

        if (cupScheduleService != null) {
            cupScheduleService.validateCupMatchDeletion(existingMatch);
        }

        String leagueId = existingMatch.getLeagueId();
        String seasonId = existingMatch.getSeasonId();
        int matchweekNumber = existingMatch.getMatchweek();
        matchRepository.delete(existingMatch);

        if (matchRepository.findBySeasonIdAndMatchweek(seasonId, matchweekNumber).isEmpty()) {
            matchweekRepository.findBySeasonIdAndMatchweek(seasonId, matchweekNumber)
                    .filter(mw -> mw.getPresentPlayerIds() == null || mw.getPresentPlayerIds().isEmpty())
                    .ifPresent(matchweekRepository::delete);
        }

        LocalDateTime latestLeagueRemaining = matchRepository
                .findFirstByLeagueIdOrderByUpdatedAtDescCreatedAtDesc(leagueId)
                .map(this::resolveMatchActivityAt)
                .orElse(null);
        updateLeagueLastMatchAt(leagueId, latestLeagueRemaining);

        LocalDateTime latestSeasonRemaining = matchRepository
                .findFirstBySeasonIdOrderByUpdatedAtDescCreatedAtDesc(seasonId)
                .map(this::resolveMatchActivityAt)
                .orElse(null);
        updateSeasonLastMatchAt(seasonId, latestSeasonRemaining);

        if (existingMatch.isFinished()) {
            log.info("🗑️ Usunięto zakończony mecz {}. Uruchamiam przeliczanie wsteczne ELO.", matchId);
            ratingHistoryService.recalculateHistoryFromMatch(leagueId, existingMatch.getCreatedAt());
            removeRecentMilestonesForMatch(seasonId, matchId);
            if (cupScheduleService != null) {
                cupScheduleService.onCupMatchDeleted(existingMatch);
            } else {
                cupBracketService.reconcileBracketForSeason(seasonId);
            }
        }

        if (cacheEvictionService != null) {
            cacheEvictionService.evictForMatchChange(leagueId, seasonId, extractMatchPlayerIds(existingMatch));
            cacheEvictionService.evictLeagueMatchNumbers(leagueId);
        }
        liveEventPublisher.publishEvent(existingMatch.getSeasonId(), existingMatch.getLeagueId());
    }

    private void assertDailyMatchAndRosterLimits(String leagueId, Match match, boolean checkDailyMatchLimit) {
        if (leagueId == null || leagueId.isBlank()) {
            return;
        }
        League league = leagueRepository.findById(leagueId).orElse(null);
        if (league == null) {
            return;
        }
        AppUser currentUser = null;
        try {
            currentUser = accessService.getCurrentUser();
        } catch (Exception ignored) {
            // Brak kontekstu sesji (np. wywołanie systemowe/testowe)
        }
        if (checkDailyMatchLimit) {
            String ownerPlan = accessService.resolveOwnerPlan(league, currentUser);
            int maxMatchesPerDay = limitsProperties.forPlan(ownerPlan).maxMatchesPerDay();
            long todayMatches = matchRepository.countByLeagueIdAndCreatedAtGreaterThanEqual(
                    leagueId, LocalDate.now().atStartOfDay());
            if (todayMatches >= maxMatchesPerDay) {
                String hint = AppUser.PLAN_FREE.equals(ownerPlan)
                        ? " Przejdź na plan PRO, aby dodawać więcej meczów."
                        : "";
                throw new IllegalStateException("Osiągnięto dzienny limit " + maxMatchesPerDay
                        + " meczów w tej lidze dla planu " + ownerPlan + "." + hint);
            }
        }
        accessService.assertLeagueRosterLimit(league, extractMatchPlayerIds(match), currentUser);
    }

    private LocalDateTime resolveMatchActivityAt(Match match) {
        if (match == null) return LocalDateTime.now();
        if (match.getUpdatedAt() != null) return match.getUpdatedAt();
        if (match.getCreatedAt() != null) return match.getCreatedAt();
        return LocalDateTime.now();
    }

    private void updateLeagueOnMatchSave(String leagueId, LocalDateTime lastMatchAt, Match match) {
        if (leagueId == null || leagueId.isBlank()) return;
        Set<String> usedPlayerIds = extractMatchPlayerIds(match);
        leagueRepository.findById(leagueId).ifPresent(league -> {
            league.setLastMatchAt(lastMatchAt);
            if (!usedPlayerIds.isEmpty()) {
                league.getRosterPlayerIdsSafe().addAll(usedPlayerIds);
            }
            leagueRepository.save(league);
        });
    }

    private Set<String> extractMatchPlayerIds(Match match) {
        if (match == null) {
            return Set.of();
        }
        Set<String> ids = new LinkedHashSet<>();
        if (match.getHomeSide() != null && match.getHomeSide().getPlayers() != null) {
            match.getHomeSide().getPlayers().forEach(ps -> {
                if (ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                    ids.add(ps.getPlayerId());
                }
            });
        }
        if (match.getAwaySide() != null && match.getAwaySide().getPlayers() != null) {
            match.getAwaySide().getPlayers().forEach(ps -> {
                if (ps.getPlayerId() != null && !ps.getPlayerId().isBlank()) {
                    ids.add(ps.getPlayerId());
                }
            });
        }
        return ids;
    }

    private void updateLeagueLastMatchAt(String leagueId, LocalDateTime lastMatchAt) {
        if (leagueId == null || leagueId.isBlank()) return;
        leagueRepository.findById(leagueId).ifPresent(league -> {
            league.setLastMatchAt(lastMatchAt);
            leagueRepository.save(league);
        });
    }

    private void updateSeasonLastMatchAt(String seasonId, LocalDateTime lastMatchAt) {
        if (seasonId == null || seasonId.isBlank()) return;
        seasonRepository.findById(seasonId).ifPresent(season -> {
            season.setLastMatchAt(lastMatchAt);
            if (season.isCup()) {
                season.setCupChampionSummary(null);
            }
            seasonRepository.save(season);
        });
    }

    private static final int MAX_COMMENTS_PER_MATCH = 50;

    public Match addComment(String matchId, String commentText) {
        Match existingMatch = matchRepository.findById(matchId)
                .orElseThrow(() -> new NoSuchElementException("Mecz nie istnieje: " + matchId));
        if (existingMatch.getComments() == null) {
            existingMatch.setComments(new ArrayList<>());
        }
        if (existingMatch.getComments().size() >= MAX_COMMENTS_PER_MATCH) {
            throw new IllegalStateException("Osiągnięto limit " + MAX_COMMENTS_PER_MATCH + " komentarzy dla tego meczu.");
        }
        existingMatch.getComments().add(commentText.trim());
        Match saved = matchRepository.save(existingMatch);
        if (cacheEvictionService != null) {
            cacheEvictionService.evictMatchesBySeason(saved.getSeasonId());
            cacheEvictionService.evictLiveResponseBySeasonId(saved.getSeasonId());
        }
        liveEventPublisher.publishEvent(saved.getSeasonId(), saved.getLeagueId());
        return saved;
    }

    private List<String> formatCommentsWithAuthor(List<String> incoming, List<String> existing, String leagueId) {
        if (incoming == null || incoming.isEmpty()) {
            return incoming;
        }
        Set<String> existingSet = existing != null ? new HashSet<>(existing) : Set.of();
        AppUser user = accessService.getCurrentUser();
        String authorAlias = accessService.resolveDisplayAlias(leagueId, user);
        String prefix = authorAlias + ": ";

        return incoming.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(c -> !c.isEmpty())
                .limit(50)
                .map(c -> c.length() > 400 ? c.substring(0, 400) : c)
                .map(c -> (existingSet.contains(c) || c.startsWith(prefix)) ? c : prefix + c)
                .collect(java.util.stream.Collectors.toCollection(ArrayList::new));
    }

    private void validateMatchHeader(Match match) {
        if (match == null || match.getSeasonId() == null || match.getSeasonId().isBlank()) {
            throw new IllegalArgumentException("Identyfikator sezonu jest wymagany.");
        }
        if (match.getMatchweek() < 1 || match.getMatchweek() > 999) {
            throw new IllegalArgumentException("Numer kolejki musi mieścić się w zakresie 1–999.");
        }
    }

    private record SideBounds(int minPlayers, int maxPlayers, String formatLabel) {}

    private SideBounds resolveSideBounds(String leagueId, String seasonId) {
        SportType sportType = SportType.DEFAULT;
        if (leagueId != null && !leagueId.isBlank()) {
            League league = leagueRepository.findById(leagueId).orElse(null);
            if (league != null) {
                sportType = league.getEffectiveSportType();
            }
        }
        LeagueMatchFormat matchFormat = LeagueMatchFormat.DEFAULT;
        if (seasonId != null && !seasonId.isBlank()) {
            Season season = seasonRepository.findById(seasonId).orElse(null);
            if (season != null) {
                matchFormat = season.getEffectiveMatchFormat();
            }
        }
        return resolveSideBounds(sportType, matchFormat);
    }

    private SideBounds resolveSideBounds(SportType sportType, LeagueMatchFormat matchFormat) {
        int sportMax = sportType.getMaxPlayersPerSide();
        return switch (matchFormat) {
            case ONE_VS_ONE -> new SideBounds(1, 1, "1v1");
            case TWO_VS_TWO -> new SideBounds(Math.min(2, sportMax), Math.min(2, sportMax), "2v2");
        };
    }

    private void sanitizeAndValidateCupMatchFields(Match match) {
        if (match == null) {
            return;
        }
        match.setCupStage(InputSanitizer.trimBounded(match.getCupStage(), "Etap pucharu", 40, false));
        match.setCupGroupId(InputSanitizer.trimBounded(match.getCupGroupId(), "ID grupy", 40, false));
        match.setCupFixtureId(InputSanitizer.trimBounded(match.getCupFixtureId(), "ID meczu w terminarzu", 80, false));
        match.setCupTieId(InputSanitizer.trimBounded(match.getCupTieId(), "ID pary pucharu", 80, false));

        if (match.getLegNumber() != null && (match.getLegNumber() < 1 || match.getLegNumber() > 2)) {
            throw new IllegalArgumentException("Numer meczu w dwumeczu musi wynosić 1 lub 2.");
        }

        Integer ph = match.getPenaltyHomeGoals();
        Integer pa = match.getPenaltyAwayGoals();
        String rawWinner = match.getPenaltyWinnerSide();

        if ((ph != null) != (pa != null)) {
            throw new IllegalArgumentException("Podaj wynik rzutów karnych (PK) dla obu drużyn.");
        }
        if (ph != null) {
            ph = Math.clamp(ph, 0, 99);
            pa = Math.clamp(pa, 0, 99);
            match.setPenaltyHomeGoals(ph);
            match.setPenaltyAwayGoals(pa);
            if (ph.equals(pa)) {
                throw new IllegalArgumentException("Wynik rzutów karnych (PK) nie może być remisowy.");
            }
            String derivedWinner = ph > pa ? "HOME" : "AWAY";
            if (rawWinner != null && !rawWinner.isBlank() && !derivedWinner.equalsIgnoreCase(rawWinner.trim())) {
                throw new IllegalArgumentException("Zwycięzca rzutów karnych jest niezgodny z wynikiem PK.");
            }
            match.setPenaltyWinnerSide(derivedWinner);
        } else if (rawWinner != null && !rawWinner.isBlank()) {
            String trimmed = rawWinner.trim().toUpperCase(Locale.ROOT);
            if (!"HOME".equals(trimmed) && !"AWAY".equals(trimmed)) {
                throw new IllegalArgumentException("Nieprawidłowa strona zwycięzcy rzutów karnych (HOME / AWAY).");
            }
            match.setPenaltyWinnerSide(trimmed);
        } else {
            match.setPenaltyWinnerSide(null);
        }
    }

    private void validateMatchSides(Match match, String leagueId, String seasonId) {
        validateMatchSides(match, leagueId, seasonId, null);
    }

    private void validateMatchSides(Match match, String leagueId, String seasonId, String currentMatchId) {
        String effectiveSeasonId = (match.getSeasonId() != null && !match.getSeasonId().isBlank())
                ? match.getSeasonId()
                : seasonId;
        SideBounds bounds = resolveSideBounds(leagueId, effectiveSeasonId);
        sanitizeSide(match.getHomeSide(), bounds);
        sanitizeSide(match.getAwaySide(), bounds);
        validateParticipantsCupTeams(match, effectiveSeasonId, currentMatchId);

        Set<String> seen = new HashSet<>();
        for (Match.MatchSide side : List.of(match.getHomeSide(), match.getAwaySide())) {
            if (side.getPlayers() == null) {
                continue;
            }
            for (Match.PlayerStats ps : side.getPlayers()) {
                if (ps.getPlayerId() == null || ps.getPlayerId().isBlank()) {
                    throw new IllegalArgumentException("Identyfikator gracza jest wymagany.");
                }
                if (!seen.add(ps.getPlayerId())) {
                    throw new IllegalArgumentException("Ten sam gracz nie może wystąpić w meczu więcej niż raz.");
                }
            }
        }

        accessService.validateLeaguePlayerIds(leagueId, seen);
    }

    private void validateParticipantsCupTeams(Match match, String seasonId, String currentMatchId) {
        if (seasonId == null || seasonId.isBlank()) {
            return;
        }
        Season season = seasonRepository.findById(seasonId).orElse(null);
        if (season == null || !season.isCup() || season.getCupConfig() == null) {
            return;
        }
        if (!Season.CupConfig.BRACKET_MODE_PARTICIPANTS.equalsIgnoreCase(season.getCupConfig().getBracketMode())) {
            return;
        }
        String homeTeamId = match.getHomeSide() != null ? match.getHomeSide().getTeamId() : null;
        String awayTeamId = match.getAwaySide() != null ? match.getAwaySide().getTeamId() : null;
        if (homeTeamId == null || homeTeamId.isBlank() || awayTeamId == null || awayTeamId.isBlank()) {
            throw new IllegalArgumentException("W trybie Puchar graczy wymagany jest wybór drużyny FIFA dla obu stron.");
        }
        if (!season.isUniqueTeams()) {
            return;
        }
        if (homeTeamId.equals(awayTeamId)) {
            throw new IllegalArgumentException("W pucharze z unikalnymi drużynami obie strony muszą wybrać różne kluby.");
        }
        Set<String> usedTeamIds = new HashSet<>();
        for (Match existing : matchRepository.findBySeasonId(seasonId)) {
            if (currentMatchId != null && currentMatchId.equals(existing.getId())) {
                continue;
            }
            if (existing.getHomeSide() != null && existing.getHomeSide().getTeamId() != null) {
                usedTeamIds.add(existing.getHomeSide().getTeamId());
            }
            if (existing.getAwaySide() != null && existing.getAwaySide().getTeamId() != null) {
                usedTeamIds.add(existing.getAwaySide().getTeamId());
            }
        }
        if (usedTeamIds.contains(homeTeamId) || usedTeamIds.contains(awayTeamId)) {
            throw new IllegalArgumentException("W tym pucharze włączono unikalne drużyny — wybrany klub został już użyty w innym meczu.");
        }
    }


    private void sanitizeSide(Match.MatchSide side, SideBounds bounds) {
        if (side == null) {
            throw new IllegalArgumentException("Brak danych strony meczu.");
        }
        side.setGoals(Math.clamp(side.getGoals(), 0, 99));
        int playerCount = side.getPlayers() != null ? side.getPlayers().size() : 0;
        if (bounds.minPlayers() == bounds.maxPlayers() && playerCount != bounds.minPlayers()) {
            String playerNoun = bounds.minPlayers() == 1 ? "gracza" : "graczy";
            throw new IllegalArgumentException(
                    "Format ligi " + bounds.formatLabel() + " wymaga dokładnie " + bounds.minPlayers() + " " + playerNoun + " w każdej drużynie."
            );
        }
        if (playerCount < bounds.minPlayers()) {
            throw new IllegalArgumentException("Wymagany jest co najmniej " + bounds.minPlayers() + " gracz na drużynę.");
        }
        if (playerCount > bounds.maxPlayers()) {
            throw new IllegalArgumentException("Maksymalnie " + bounds.maxPlayers() + " graczy na jedną drużynę.");
        }
        if (side.getPlayers() != null) {
            for (Match.PlayerStats ps : side.getPlayers()) {
                ps.setGoals(Math.clamp(ps.getGoals(), 0, 99));
                ps.setOwnGoals(Math.clamp(ps.getOwnGoals(), 0, 20));
                ps.setAssists(Math.clamp(ps.getAssists(), 0, 99));
                ps.setYellowCards(Math.clamp(ps.getYellowCards(), 0, 20));
                ps.setRedCards(Math.clamp(ps.getRedCards(), 0, 20));
            }
        }
    }
}
