package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import pl.backend.spodek.model.LeagueTeamAlias;

import java.util.List;
import java.util.Optional;

@Repository
public interface LeagueTeamAliasRepository extends MongoRepository<LeagueTeamAlias, String> {

    List<LeagueTeamAlias> findByLeagueId(String leagueId);

    Optional<LeagueTeamAlias> findByLeagueIdAndTeamId(String leagueId, String teamId);

    void deleteByLeagueIdAndTeamId(String leagueId, String teamId);

    void deleteByLeagueId(String leagueId);
}
