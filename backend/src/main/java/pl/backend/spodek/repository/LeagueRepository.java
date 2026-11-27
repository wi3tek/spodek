package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;
import pl.backend.spodek.model.League;

import java.util.List;

@Repository
public interface LeagueRepository extends MongoRepository<League, String> {

    long countByOwnerId(String ownerId);

    List<League> findByOwnerId(String ownerId);
}
