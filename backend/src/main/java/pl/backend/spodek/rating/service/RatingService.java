package pl.backend.spodek.rating.service;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import pl.backend.spodek.rating.config.RatingProperties;
import pl.backend.spodek.rating.model.enums.RatingMode;
import pl.backend.spodek.rating.model.request.GamePlayerData;
import pl.backend.spodek.rating.model.request.GameTeamData;
import pl.backend.spodek.rating.model.request.RatingRequest;
import pl.backend.spodek.rating.model.response.RatingResponse;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class RatingService {

    private final ExpectedScoreService expectedScoreService;
    private final ActualScoreService actualScoreService;
    private final GoalsService goalsService;

    private static final BigDecimal MATCH_WEIGHT_INDEX_DEFAULT = BigDecimal.valueOf( 20 ); // im wyższa waga meczu tym większa
    // czułość zmiany ratingu

    public RatingResponse calculateRating(@Valid RatingRequest request) {
        if (request.getTeamA() == null || request.getTeamB() == null)
            throw new RatingException( "Requested teams cannot be null" );

        GameTeamData teamA = request.getTeamA();
        GameTeamData teamB = request.getTeamB();

        Map<String, BigDecimal> actualScores = actualScoreService.calculateActualScores(
                teamA, teamB, request.getPenaltyWinnerSide() );
        Map<String, BigDecimal> expectedScores = expectedScoreService.calculateExpectedScores( teamA, teamB,
                RatingMode.valueOf( request.getMode() ));
        BigDecimal goalsDifferenceIndex = goalsService.calculateGoalsDifferenceIndex( teamA, teamB );
        List<GamePlayerData> players = Stream.concat(
                request.getTeamA().getPlayers().stream(),
                request.getTeamB().getPlayers().stream()
        ).toList();

        return RatingResponse.builder()
                .players( prepareRatingMap( players, actualScores, expectedScores, goalsDifferenceIndex, request.getMatchWeightIndex() ) )
                .build();
    }

    public BigDecimal resolveAdaptiveK(
            int previousMatchesCount,
            boolean inRecalibration,
            RatingProperties properties
    ) {
        int provisionalThreshold = properties != null ? properties.getProvisionalMatchesThreshold() : 10;
        int intermediateThreshold = properties != null ? properties.getIntermediateMatchesThreshold() : 25;
        int veteranThreshold = properties != null ? properties.getVeteranMatchesThreshold() : 100;

        BigDecimal kTenure;
        if (previousMatchesCount < provisionalThreshold) {
            kTenure = properties != null && properties.getKProvisional() != null
                    ? properties.getKProvisional()
                    : BigDecimal.valueOf(40);
        } else if (previousMatchesCount < intermediateThreshold) {
            kTenure = properties != null && properties.getKIntermediate() != null
                    ? properties.getKIntermediate()
                    : BigDecimal.valueOf(28);
        } else if (previousMatchesCount < veteranThreshold) {
            kTenure = properties != null && properties.getKVeteran() != null
                    ? properties.getKVeteran()
                    : BigDecimal.valueOf(18);
        } else {
            kTenure = properties != null && properties.getKMaster() != null
                    ? properties.getKMaster()
                    : BigDecimal.valueOf(15);
        }

        if (!inRecalibration) {
            return kTenure;
        }
        BigDecimal minRecalK = properties != null && properties.getRecalibrationMinK() != null
                ? properties.getRecalibrationMinK()
                : BigDecimal.valueOf(30);
        return kTenure.max(minRecalK);
    }

    private List<GamePlayerData> prepareRatingMap(
            List<GamePlayerData> players,
            Map<String, BigDecimal> actualScores,
            Map<String, BigDecimal> expectedScores,
            BigDecimal goalsDifferenceIndex,
            BigDecimal matchWeightIndex
    ) {
        return players.stream()
                .map( player -> {
                    BigDecimal actualScore = actualScores.get( player.getId() );
                    BigDecimal expectedScore = expectedScores.get( player.getId() );
                    BigDecimal playerWeightIndex = Optional.ofNullable(player.getMatchWeightIndex()).orElse(matchWeightIndex);

                    BigDecimal ratingDifference = calculateRatingDifference( actualScore, expectedScore,
                            goalsDifferenceIndex, playerWeightIndex );

                    return GamePlayerData.builder()
                            .id( player.getId() )
                            .rating( prepareRating( player.getRating(), ratingDifference ) )
                            .ratingDifference( ratingDifference )
                            .matchWeightIndex( playerWeightIndex )
                            .build();
                } )
                .toList();
    }

    private BigDecimal prepareRating(
            BigDecimal playerRating,
            BigDecimal ratingDifference

    ) {
        return playerRating.add( ratingDifference );
    }

    private BigDecimal calculateRatingDifference(BigDecimal actualScore, BigDecimal expectedScore, BigDecimal goalsDifferenceIndex, BigDecimal matchWeightIndex) {
        return Optional.ofNullable(matchWeightIndex).orElse( MATCH_WEIGHT_INDEX_DEFAULT )
                .multiply( goalsDifferenceIndex )
                .multiply( actualScore.subtract( expectedScore ) )
                .divide( new BigDecimal( 1 ), 0,
                        RoundingMode.HALF_UP );
    }
}
