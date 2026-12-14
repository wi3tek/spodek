package pl.backend.spodek.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Document(collection = "support_threads")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(callSuper = true)
public class SupportThread extends BaseDocument {

    public static final String TYPE_LINK_PLAYER = "LINK_PLAYER";
    public static final String TYPE_SUPPORT = "SUPPORT";

    public static final String STATUS_OPEN = "OPEN";
    public static final String STATUS_RESOLVED = "RESOLVED";

    @Id
    private String id;

    @Indexed
    private String userId;
    private String userEmail;
    private String userName;

    private String type; // LINK_PLAYER | SUPPORT
    private String requestedPlayerAlias;

    @Indexed
    private String status; // OPEN | RESOLVED
    private boolean unreadByAdmin;
    private boolean unreadByUser;

    @Indexed
    private String linkedPlayerId;

    @Builder.Default
    private List<ThreadMessage> messages = new ArrayList<>();

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ThreadMessage {
        private String senderId;
        private String senderName;
        private String senderRole; // USER | ADMIN
        private String text;
        private LocalDateTime createdAt;
    }
}
