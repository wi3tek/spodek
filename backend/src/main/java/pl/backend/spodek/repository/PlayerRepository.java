package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import pl.backend.spodek.model.Player;

import java.util.List;
import java.util.Optional;

public interface PlayerRepository extends MongoRepository<Player, String> {

    List<Player> findByUserId(String userId);

    long countByUserId(String userId);

    Optional<Player> findByAliasNormalized(String aliasNormalized);

    Optional<Player> findByAliasIgnoreCase(String alias);

    List<Player> findByLeagueId(String leagueId);

    List<Player> findByLeagueIdIsNull();

    Optional<Player> findByLeagueIdAndUserId(String leagueId, String userId);

    Optional<Player> findByLeagueIdAndAliasIgnoreCase(String leagueId, String alias);

    void deleteByLeagueId(String leagueId);
}
