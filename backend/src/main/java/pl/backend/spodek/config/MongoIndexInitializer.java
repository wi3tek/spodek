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
import pl.backend.spodek.model.Season;

import java.util.List;

@Slf4j
@Component
@Profile("prod")
@RequiredArgsConstructor
public class MongoIndexInitializer implements CommandLineRunner {

    private final MongoTemplate mongoTemplate;

    @Override
    public void run(String... args) {
        try {
            List<IndexInfo> existingIndexes = mongoTemplate.indexOps(Season.class).getIndexInfo();
            boolean hasLiveCodeIndex = existingIndexes.stream()
                    .anyMatch(idx -> idx.isIndexForFields(List.of("liveCode")));

            if (!hasLiveCodeIndex) {
                mongoTemplate.indexOps(Season.class).createIndex(
                        new Index().on("liveCode", Sort.Direction.ASC).unique().sparse()
                );
                log.info(">>> Created unique sparse index on seasons.liveCode");
            }
        } catch (Exception ex) {
            log.warn(">>> Pominięto automatyczne tworzenie indeksu seasons.liveCode: {}", ex.getMessage());
        }
    }
}
