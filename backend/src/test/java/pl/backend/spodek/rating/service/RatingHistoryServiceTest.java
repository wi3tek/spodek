package pl.backend.spodek.rating.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import pl.backend.spodek.model.Match;
import pl.backend.spodek.model.PlayerRatingHistory;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.rating.model.enums.RatingMode;
import pl.backend.spodek.rating.model.request.GamePlayerData;
import pl.backend.spodek.rating.model.request.GameTeamData;
import pl.backend.spodek.rating.model.request.RatingRequest;
import pl.backend.spodek.rating.model.response.RatingResponse;
import pl.backend.spodek.repository.LeagueRepository;
import pl.backend.spodek.repository.MatchRepository;
import pl.backend.spodek.repository.PlayerRatingHistoryRepository;
import pl.backend.spodek.repository.SeasonRepository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RatingHistoryServiceTest {

    @Mock
    private PlayerRatingHistoryRepository historyRepository;
    @Mock
    private MatchRepository matchRepository;
    @Mock
    private LeagueRepository leagueRepository;
    @Mock
    private SeasonRepository seasonRepository;

    private RatingService ratingService;
    private RatingProperties ratingProperties;
    private RatingHistoryService ratingHistoryService;

    @BeforeEach
    void setUp() {
        ratingService = new RatingService(
                new ExpectedScoreService(),
                new ActualScoreService(),
                new GoalsService()
        );
        ratingProperties = new RatingProperties();
        ratingProperties.setDefaultStartRating(BigDecimal.valueOf(1000));
        ratingProperties.setMatchWeightIndexDefault(BigDecimal.valueOf(20));
        ratingProperties.setRatingDifferenceIndex(BigDecimal.valueOf(400));

        ratingHistoryService = new RatingHistoryService(
                historyRepository,
                matchRepository,
                leagueRepository,
                seasonRepository,
                ratingService,
                ratingProperties
        );
    }

    @ParameterizedTest(name = "1v1 ({0}:{1}) rating {2} vs {3} -> oczekiwana zmiana > 0: {4}")
    @CsvSource({
            "1, 0, 1000, 1000, true",
            "3, 0, 1000, 1000, true",
            "2, 2, 1000, 1000, false"
    })
    void shouldCalculateExpected1v1RatingDirection(
            int homeGoals,
            int awayGoals,
            double homeRating,
            double awayRating,
            boolean expectHomeGain
    ) {
        RatingRequest request = RatingRequest.builder()
                .teamA(team(homeGoals, playerData("p1", homeRating)))
                .teamB(team(awayGoals, playerData("p2", awayRating)))
                .mode(RatingMode.TEAM.name())
                .matchWeightIndex(BigDecimal.valueOf(20))
                .build();

        RatingResponse response = ratingService.calculateRating(request);
        BigDecimal p1Diff = findDiff(response, "p1");
        BigDecimal p2Diff = findDiff(response, "p2");

        if (expectHomeGain) {
            assertTrue(p1Diff.compareTo(BigDecimal.ZERO) > 0);
            assertTrue(p2Diff.compareTo(BigDecimal.ZERO) < 0);
        } else {
            assertEquals(0, p1Diff.compareTo(BigDecimal.ZERO));
            assertEquals(0, p2Diff.compareTo(BigDecimal.ZERO));
        }
    }

    @Test
    @DisplayName("Wygrana z wyższą różnicą bramek daje większy przyrost ELO, a underdog zyskuje więcej niż faworyt")
    void shouldScaleEloByGoalDifferenceAndUnderdogBonus() {
        RatingResponse narrowWin = ratingService.calculateRating(RatingRequest.builder()
                .teamA(team(1, playerData("p1", 1000)))
                .teamB(team(0, playerData("p2", 1000)))
                .mode(RatingMode.TEAM.name())
                .matchWeightIndex(BigDecimal.valueOf(20))
                .build());

        RatingResponse blowoutWin = ratingService.calculateRating(RatingRequest.builder()
                .teamA(team(4, playerData("p1", 1000)))
                .teamB(team(0, playerData("p2", 1000)))
                .mode(RatingMode.TEAM.name())
                .matchWeightIndex(BigDecimal.valueOf(20))
                .build());

        RatingResponse underdogWin = ratingService.calculateRating(RatingRequest.builder()
                .teamA(team(1, playerData("p1", 800)))
                .teamB(team(0, playerData("p2", 1200)))
                .mode(RatingMode.TEAM.name())
                .matchWeightIndex(BigDecimal.valueOf(20))
                .build());

        assertTrue(findDiff(blowoutWin, "p1").compareTo(findDiff(narrowWin, "p1")) > 0);
        assertTrue(findDiff(underdogWin, "p1").compareTo(findDiff(narrowWin, "p1")) > 0);
    }

    @Test
    @DisplayName("applyMatchRating zapisuje historię ELO dla meczu 2v2 z poprawnym ratingBefore/After")
    void shouldSaveHistoryFor2v2Match() {
        when(historyRepository.findFirstByLeagueIdAndMatchFormatAndPlayerIdOrderByLastMatchAtDesc(any(), any(), any()))
                .thenReturn(Optional.empty());

        Match match = finishedMatch("m1", "l1", 3, 1, List.of("p1", "p2"), List.of("p3", "p4"));
        ratingHistoryService.applyMatchRating(match);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<PlayerRatingHistory>> captor = ArgumentCaptor.forClass(List.class);
        verify(historyRepository).saveAll(captor.capture());

        List<PlayerRatingHistory> saved = captor.getValue();
        assertEquals(4, saved.size());

        PlayerRatingHistory p1Hist = saved.stream().filter(h -> "p1".equals(h.getPlayerId())).findFirst().orElseThrow();
        PlayerRatingHistory p2Hist = saved.stream().filter(h -> "p2".equals(h.getPlayerId())).findFirst().orElseThrow();
        PlayerRatingHistory p3Hist = saved.stream().filter(h -> "p3".equals(h.getPlayerId())).findFirst().orElseThrow();

        assertEquals(BigDecimal.valueOf(1000), p1Hist.getRatingBefore());
        assertEquals(p1Hist.getRatingDifference(), p2Hist.getRatingDifference());
        assertTrue(p1Hist.getRatingAfter().compareTo(BigDecimal.valueOf(1000)) > 0);
        assertTrue(p3Hist.getRatingAfter().compareTo(BigDecimal.valueOf(1000)) < 0);
    }

    @Test
    @DisplayName("recalculateHistoryFromMatch używa zaktualizowanego cache ratingu między kolejnymi meczami")
    void shouldRecalculateChronologicallyWithCache() {
        LocalDateTime t1 = LocalDateTime.of(2026, 12, 1, 18, 0);
        LocalDateTime t2 = LocalDateTime.of(2026, 12, 1, 19, 0);
        Match m1 = finishedMatch("m1", "l1", 2, 0, List.of("p1"), List.of("p2"));
        m1.setCreatedAt(t1);
        Match m2 = finishedMatch("m2", "l1", 2, 0, List.of("p1"), List.of("p2"));
        m2.setCreatedAt(t2);

        when(historyRepository.findFirstByLeagueIdAndMatchFormatAndPlayerIdOrderByLastMatchAtDesc(any(), any(), any()))
                .thenReturn(Optional.empty());
        when(matchRepository.findByLeagueIdAndFinishedAndCreatedAtGreaterThanEqualOrderByCreatedAtAsc("l1", true, t1))
                .thenReturn(List.of(m1, m2));

        ratingHistoryService.recalculateHistoryFromMatch("l1", t1);

        verify(historyRepository).deleteByLeagueIdAndLastMatchAtGreaterThanEqual("l1", t1);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<PlayerRatingHistory>> captor = ArgumentCaptor.forClass(List.class);
        verify(historyRepository, times(2)).saveAll(captor.capture());

        List<List<PlayerRatingHistory>> allSaves = captor.getAllValues();
        PlayerRatingHistory p1AfterM1 = allSaves.get(0).stream().filter(h -> "p1".equals(h.getPlayerId())).findFirst().orElseThrow();
        PlayerRatingHistory p1InM2 = allSaves.get(1).stream().filter(h -> "p1".equals(h.getPlayerId())).findFirst().orElseThrow();

        assertEquals(p1AfterM1.getRatingAfter(), p1InM2.getRatingBefore());
        assertTrue(p1InM2.getRatingAfter().compareTo(p1AfterM1.getRatingAfter()) > 0);
    }

    @Test
    @DisplayName("enrichMatchWithLiveRating uzupełnia liveRating bez zapisu do repozytorium")
    void shouldEnrichLiveRatingsWithoutSavingHistory() {
        when(historyRepository.findFirstByLeagueIdAndMatchFormatAndPlayerIdOrderByLastMatchAtDesc(any(), any(), any()))
                .thenReturn(Optional.empty());

        Match match = finishedMatch("m1", "l1", 2, 0, List.of("p1"), List.of("p2"));
        match.setFinished(false);

        ratingHistoryService.enrichMatchWithLiveRating(match);

        verify(historyRepository, never()).saveAll(any());
        Match.PlayerStats p1 = match.getHomeSide().getPlayers().getFirst();
        Match.PlayerStats p2 = match.getAwaySide().getPlayers().getFirst();
        assertNotNull(p1.getLiveRating());
        assertTrue(p1.getLiveRatingDifference().compareTo(BigDecimal.ZERO) > 0);
        assertTrue(p2.getLiveRatingDifference().compareTo(BigDecimal.ZERO) < 0);
    }

    private GameTeamData team(int goals, GamePlayerData... players) {
        return GameTeamData.builder().goals(goals).players(List.of(players)).build();
    }

    private GamePlayerData playerData(String id, double rating) {
        return GamePlayerData.builder().id(id).rating(BigDecimal.valueOf(rating)).build();
    }

    private BigDecimal findDiff(RatingResponse response, String playerId) {
        return response.getPlayers().stream()
                .filter(p -> playerId.equals(p.getId()))
                .findFirst()
                .orElseThrow()
                .getRatingDifference();
    }

    private Match finishedMatch(String id, String leagueId, int homeGoals, int awayGoals, List<String> homeIds, List<String> awayIds) {
        Match m = new Match();
        m.setId(id);
        m.setLeagueId(leagueId);
        m.setSeasonId("s1");
        m.setFinished(true);
        m.setHomeSide(side(homeGoals, homeIds));
        m.setAwaySide(side(awayGoals, awayIds));
        return m;
    }

    private Match.MatchSide side(int goals, List<String> playerIds) {
        Match.MatchSide s = new Match.MatchSide();
        s.setGoals(goals);
        s.setPlayers(playerIds.stream().map(pid -> {
            Match.PlayerStats ps = new Match.PlayerStats();
            ps.setPlayerId(pid);
            return ps;
        }).toList());
        return s;
    }
}