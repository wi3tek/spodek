package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import pl.backend.spodek.model.AppUser;

import java.util.List;
import java.util.Optional;

public interface UserRepository extends MongoRepository<AppUser, String> {

    Optional<AppUser> findByEmailOrName(String email, String name);

    Optional<AppUser> findByEmailIgnoreCase(String email);

    Optional<AppUser> findByGoogleSub(String googleSub);

    List<AppUser> findByNameIgnoreCase(String name);

    List<AppUser> findTop20ByNameContainingIgnoreCase(String name);

    @Query(
            value = "{ '$and': [ "
                    + "{ 'role': { '$not': { '$regex': '^\\\\s*ROLE_ADMIN\\\\s*$', '$options': 'i' } } }, "
                    + "{ '$or': [ { 'onboardingCompleted': true }, { 'onboardingCompleted': null, 'role': { '$regex': '^\\\\s*ROLE_PLAYER\\\\s*$', '$options': 'i' } } ] } "
                    + "] }",
            fields = "{ '_id': 1, 'name': 1 }"
    )
    List<UserIdNameProjection> findEditorCandidateProjections();
}
