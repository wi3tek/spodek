package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import pl.backend.spodek.model.LeaguePlayerAlias;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface LeaguePlayerAliasRepository extends MongoRepository<LeaguePlayerAlias, String> {

    List<LeaguePlayerAlias> findByLeagueId(String leagueId);

    List<LeaguePlayerAlias> findByPlayerId(String playerId);

    List<LeaguePlayerAlias> findByPlayerIdIn(Collection<String> playerIds);

    Optional<LeaguePlayerAlias> findByLeagueIdAndPlayerId(String leagueId, String playerId);

    void deleteByLeagueIdAndPlayerId(String leagueId, String playerId);

    void deleteByLeagueId(String leagueId);
}
