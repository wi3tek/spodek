package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import pl.backend.spodek.model.Match;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface MatchRepository extends MongoRepository<Match, String> {

    List<Match> findBySeasonId(String seasonId);

    List<Match> findBySeasonIdOrderByCreatedAtDesc(String seasonId);

    Optional<Match> findFirstBySeasonIdOrderByCreatedAtDesc(String seasonId);

    Optional<Match> findFirstBySeasonIdOrderByUpdatedAtDescCreatedAtDesc(String seasonId);

    Optional<Match> findFirstByLeagueIdOrderByCreatedAtDesc(String leagueId);

    Optional<Match> findFirstByLeagueIdOrderByUpdatedAtDescCreatedAtDesc(String leagueId);

    List<Match> findBySeasonIdAndFinished(String seasonId, boolean finished);

    List<Match> findBySeasonIdInAndFinished(Collection<String> seasonIds, boolean finished);

    @Query(value = "{ '$or': [ { 'homeSide.players.playerId': ?0 }, { 'awaySide.players.playerId': ?0 } ] }", count = true)
    long countByPlayerInvolvement(String playerId);

    @Query("{ '$or': [ { 'homeSide.players.playerId': ?0 }, { 'awaySide.players.playerId': ?0 } ] }")
    List<Match> findByPlayerInvolvement(String playerId);

    @Query("{ 'leagueId': ?0, '$or': [ { 'homeSide.players.playerId': ?1 }, { 'awaySide.players.playerId': ?1 } ] }")
    List<Match> findByLeagueIdAndPlayerInvolvement(String leagueId, String playerId);

    List<Match> findByLeagueIdAndFinishedAndCreatedAtGreaterThanEqualOrderByCreatedAtAsc(String league, boolean finished, LocalDateTime changeTime);

    List<Match> findBySeasonIdAndMatchweek(String s, int matchweek);

    List<Match> findByLeagueIdAndFinished(String leagueId, boolean finished);

    @Query(value = "{ 'leagueId': ?0 }", fields = "{ '_id': 1, 'createdAt': 1 }")
    List<Match> findLeagueMatchChronology(String leagueId);

    boolean existsBySeasonId(String seasonId);

    long countByLeagueIdAndCreatedAtGreaterThanEqual(String leagueId, LocalDateTime since);

    void deleteBySeasonId(String seasonId);

    void deleteByLeagueId(String leagueId);
}