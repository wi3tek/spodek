package pl.backend.spodek.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Document(collection = "push_subscriptions")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PushSubscription {

    @Id
    private String id;

    @Indexed
    private String userId;

    @Indexed(unique = true)
    private String endpoint;

    private String p256dh;
    private String auth;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
