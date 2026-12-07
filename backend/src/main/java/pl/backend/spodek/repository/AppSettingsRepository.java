package pl.backend.spodek.repository;

import org.springframework.data.mongodb.repository.MongoRepository;
import pl.backend.spodek.model.AppSettings;

public interface AppSettingsRepository extends MongoRepository<AppSettings, String> {
}
