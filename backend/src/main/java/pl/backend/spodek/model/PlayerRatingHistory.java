package pl.backend.spodek.model;

import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Document(collection = "player_rating_history")
@Data
@Builder
@EqualsAndHashCode(callSuper = true)
@CompoundIndex(name = "prh_league_player_lastmatch_idx", def = "{'leagueId': 1, 'playerId': 1, 'lastMatchAt': -1}")
@CompoundIndex(name = "prh_league_format_player_lastmatch_idx", def = "{'leagueId': 1, 'matchFormat': 1, 'playerId': 1, 'lastMatchAt': -1}")
@CompoundIndex(name = "prh_league_lastmatch_idx", def = "{'leagueId': 1, 'lastMatchAt': 1}")
public class PlayerRatingHistory extends BaseDocument {

    @Id
    private String id;
    private String playerId;
    private String matchId;
    private String leagueId;
    private String matchFormat; // "ONE_VS_ONE" | "TWO_VS_TWO"

    private BigDecimal ratingBefore;
    private BigDecimal ratingAfter;
    private BigDecimal ratingDifference;
    private BigDecimal kFactor;
    private Integer matchesInFormatAfter;
    private LocalDateTime lastMatchAt;
    private Integer recalibrationRemainingAfter;

    public String getEffectiveMatchFormat() {
        return LeagueMatchFormat.fromString(matchFormat).name();
    }

    public LocalDateTime getEffectiveMatchAt() {
        return lastMatchAt != null ? lastMatchAt : getCreatedAt();
    }
}
