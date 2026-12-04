package pl.backend.spodek.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Document(collection = "notifications")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AppNotification {

    public static final String TYPE_FRIEND_INVITE = "FRIEND_INVITE";
    public static final String TYPE_FRIEND_ACCEPTED = "FRIEND_ACCEPTED";
    public static final String TYPE_MATCH_ADDED = "MATCH_ADDED";
    public static final String TYPE_ACCOUNT_LINKED = "ACCOUNT_LINKED";
    public static final String TYPE_MILESTONE = "MILESTONE";
    public static final String TYPE_PLAYER_TRANSFER = "PLAYER_TRANSFER";

    @Id
    private String id;

    @Indexed
    private String userId;

    private String type;
    private String title;
    private String message;

    private String leagueId;
    private String seasonId;
    private String link;

    private boolean read;
    private LocalDateTime createdAt;
}
