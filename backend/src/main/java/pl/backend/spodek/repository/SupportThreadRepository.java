package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import pl.backend.spodek.model.SupportThread;

import java.util.List;

public interface SupportThreadRepository extends MongoRepository<SupportThread, String> {

    List<SupportThread> findByUserIdOrderByUpdatedAtDesc(String userId);

    List<SupportThread> findAllByOrderByUpdatedAtDesc();

    void deleteByUserId(String userId);
}
