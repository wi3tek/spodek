package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import pl.backend.spodek.model.AppNotification;

import java.util.List;

public interface AppNotificationRepository extends MongoRepository<AppNotification, String> {

    List<AppNotification> findTop50ByUserIdOrderByCreatedAtDesc(String userId);

    long countByUserIdAndReadFalse(String userId);

    List<AppNotification> findByUserIdAndReadFalse(String userId);

    void deleteByUserId(String userId);
}
