package pl.backend.spodek.model;

import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;
import java.util.Locale;

@Document(collection = "players")
@Data
@EqualsAndHashCode(callSuper = true)
public class Player extends BaseDocument {

    @Id
    private String id;
    private String alias;

    // Indeks zakładany programowo w MongoIndexInitializer po migracji istniejących dokumentów
    private String aliasNormalized;

    private String imageUrl;

    private String leagueId; // Zawsze null w modelu 1:1 (zachowane wyłącznie wstecznie)

    // null dla gościa kanapowego; unikalny partial index (userId: string) zakładany programowo w PlayerUserMigrationRunner
    private String userId;

    private String managedByUserId;          // opiekun gościa (zmienny); createdBy zostaje niezmienny
    private String previousUserId;           // dawny właściciel konta (po demotacji / odpięciu)
    @Indexed
    private String previousManagedByUserId;  // dawny opiekun (okno cofnięcia transferu)
    private LocalDateTime claimedAt;
    private boolean inheritedGuest;          // gość odziedziczony po usunięciu konta — wyłączony z limitu FREE/PRO
    private LocalDateTime unlinkedAt;

    public static String normalizeAlias(String rawAlias) {
        return rawAlias == null ? null : rawAlias.trim().toLowerCase(Locale.ROOT);
    }

    public void syncAliasNormalized() {
        this.aliasNormalized = normalizeAlias(this.alias);
    }

    /** Kopia (np. z aliasem ligowym) - nie mutujemy obiektów współdzielonych przez cache. */
    public Player copyWithAlias(String newAlias) {
        Player copy = new Player();
        copy.setId(id);
        copy.setAlias(newAlias);
        copy.setAliasNormalized(aliasNormalized);
        copy.setImageUrl(imageUrl);
        copy.setLeagueId(leagueId);
        copy.setUserId(userId);
        copy.setManagedByUserId(managedByUserId);
        copy.setPreviousUserId(previousUserId);
        copy.setPreviousManagedByUserId(previousManagedByUserId);
        copy.setClaimedAt(claimedAt);
        copy.setInheritedGuest(inheritedGuest);
        copy.setUnlinkedAt(unlinkedAt);
        copy.setCreatedAt(getCreatedAt());
        copy.setUpdatedAt(getUpdatedAt());
        copy.setCreatedBy(getCreatedBy());
        copy.setUpdatedBy(getUpdatedBy());
        return copy;
    }
}
