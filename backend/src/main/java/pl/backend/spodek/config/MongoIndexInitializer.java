package pl.backend.spodek.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.data.mongodb.core.index.IndexInfo;
import org.springframework.stereotype.Component;
import pl.backend.spodek.model.AppUser;
import pl.backend.spodek.model.RefreshToken;
import pl.backend.spodek.model.Season;

import java.time.Duration;
import java.util.List;

@Slf4j
@Component
@Profile("prod")
@RequiredArgsConstructor
public class MongoIndexInitializer implements CommandLineRunner {

    private final MongoTemplate mongoTemplate;

    @Override
    public void run(String... args) {
        ensureIndex(Season.class, "liveCode", new Index().on("liveCode", Sort.Direction.ASC).unique().sparse());
        ensureIndex(AppUser.class, "googleSub", new Index().on("googleSub", Sort.Direction.ASC).unique().sparse());
        ensureIndex(RefreshToken.class, "tokenHash", new Index().on("tokenHash", Sort.Direction.ASC).unique());
        ensureIndex(RefreshToken.class, "userId", new Index().on("userId", Sort.Direction.ASC));
        ensureIndex(RefreshToken.class, "expiresAt", new Index().on("expiresAt", Sort.Direction.ASC).expire(Duration.ZERO));
    }

    private void ensureIndex(Class<?> entityClass, String fieldName, Index index) {
        try {
            List<IndexInfo> existingIndexes = mongoTemplate.indexOps(entityClass).getIndexInfo();
            boolean exists = existingIndexes.stream()
                    .anyMatch(idx -> idx.isIndexForFields(List.of(fieldName)));
            if (!exists) {
                mongoTemplate.indexOps(entityClass).createIndex(index);
                log.info(">>> Created index on {}.{}", entityClass.getSimpleName(), fieldName);
            }
        } catch (Exception ex) {
            log.warn(">>> Pominięto tworzenie indeksu {}.{}: {}", entityClass.getSimpleName(), fieldName, ex.getMessage());
        }
    }
}
