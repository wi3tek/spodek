package pl.backend.spodek.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.bson.Document;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.data.mongodb.core.index.IndexInfo;
import org.springframework.data.mongodb.core.index.PartialIndexFilter;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.stereotype.Component;
import pl.backend.spodek.migration.PlayerUserMigrationService;
import pl.backend.spodek.migration.PlayerUserMigrationService.Report;
import pl.backend.spodek.model.Player;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

/**
 * K0-K5 migracji User 1:1 Player. Włączana flagą app.migration.player-user.enabled,
 * domyślnie w trybie dry-run (app.migration.player-user.dry-run=true).
 */
@Slf4j
@Component
@Order(2)
@ConditionalOnProperty(name = "app.migration.player-user.enabled", havingValue = "true")
@RequiredArgsConstructor
public class PlayerUserMigrationRunner implements CommandLineRunner {

    static final String MIGRATION_ID = "player-user-v1";
    static final String ALIAS_USER_IDX = "player_alias_user_unique_idx";
    static final String USER_UNIQUE_IDX = "player_user_unique_idx";
    static final String MANAGED_BY_IDX = "player_managed_by_idx";
    private static final Set<String> LEGACY_INDEXES = Set.of("player_alias_normalized_idx", "userId_1");

    private final PlayerUserMigrationService migrationService;
    private final MongoIndexInitializer indexInitializer;
    private final MongoTemplate mongoTemplate;

    @org.springframework.beans.factory.annotation.Value("${app.migration.player-user.dry-run:true}")
    private boolean dryRun;

    @Override
    public void run(String... args) {
        Report report = migrationService.run(dryRun);

        if (dryRun) {
            log.info(">>> [player-user] DRY-RUN: pomijam K4 (indeksy) i K5 (znacznik). Ustaw PLAYER_USER_MIGRATION_DRY_RUN=false, aby wykonać.");
            return;
        }
        if (!report.indexesSafe()) {
            writeMarker("INDEXES_SKIPPED", report);
            return;
        }

        boolean created = swapIndexes();
        writeMarker(created ? "DONE" : "INDEXES_FAILED", report);
    }

    // K4: create-before-drop
    private boolean swapIndexes() {
        boolean aliasOk = indexInitializer.ensurePartialUniqueIndex(Player.class, ALIAS_USER_IDX, "aliasNormalized",
                new Index().named(ALIAS_USER_IDX)
                        .on("aliasNormalized", Sort.Direction.ASC)
                        .unique()
                        .partial(userIdIsString()));
        boolean userOk = indexInitializer.ensurePartialUniqueIndex(Player.class, USER_UNIQUE_IDX, "userId",
                new Index().named(USER_UNIQUE_IDX)
                        .on("userId", Sort.Direction.ASC)
                        .unique()
                        .partial(userIdIsString()));
        ensureManagedByIndex();

        if (!aliasOk || !userOk) {
            log.error(">>> [player-user] K4: nowe indeksy niedostępne - stare indeksy zostają nietknięte");
            return false;
        }

        var ops = mongoTemplate.indexOps(Player.class);
        List<IndexInfo> indexes = ops.getIndexInfo();
        for (IndexInfo idx : indexes) {
            if (LEGACY_INDEXES.contains(idx.getName())) {
                ops.dropIndex(idx.getName());
                log.info(">>> [player-user] K4: usunięto stary indeks {}", idx.getName());
            }
        }
        return true;
    }

    private void ensureManagedByIndex() {
        try {
            var ops = mongoTemplate.indexOps(Player.class);
            boolean exists = ops.getIndexInfo().stream().anyMatch(i -> MANAGED_BY_IDX.equals(i.getName()));
            if (!exists) {
                ops.createIndex(new Index().named(MANAGED_BY_IDX)
                        .on("managedByUserId", Sort.Direction.ASC)
                        .on("userId", Sort.Direction.ASC));
            }
        } catch (Exception ex) {
            log.warn(">>> [player-user] Nie utworzono indeksu {}: {}", MANAGED_BY_IDX, ex.getMessage());
        }
    }

    private PartialIndexFilter userIdIsString() {
        return PartialIndexFilter.of(Criteria.where("userId").type(2));
    }

    // K5
    private void writeMarker(String status, Report report) {
        Document marker = new Document("status", status)
                .append("normalizedUserIds", report.normalizedUserIds())
                .append("normalizedAliases", report.normalizedAliases())
                .append("usersWithMultiplePlayers", report.usersWithMultiplePlayers())
                .append("demotedPlayers", report.demotedPlayers())
                .append("backfilledManagers", report.backfilledManagers())
                .append("guestsWithoutManager", report.guestsWithoutManager().size())
                .append("duplicateAliasGroups", report.duplicateAliasGroups())
                .append("finishedAt", LocalDateTime.now().toString());
        try {
            mongoTemplate.getCollection("migrations").replaceOne(
                    new Document("_id", MIGRATION_ID),
                    marker.append("_id", MIGRATION_ID),
                    new com.mongodb.client.model.ReplaceOptions().upsert(true));
        } catch (Exception ex) {
            log.warn(">>> [player-user] Nie zapisano znacznika migracji: {}", ex.getMessage());
        }
        log.info(">>> [player-user] Migracja zakończona, status={}", status);
    }
}
