package pl.backend.spodek.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.util.Locale;
import java.util.Set;

@Document(collection = "app_settings")
@Data
public class AppSettings {
    public static final String GLOBAL_ID = "global";
    public static final String DEFAULT_PLAYER_AVATAR_SHAPE = "HEXAGON";
    public static final Set<String> ALLOWED_PLAYER_AVATAR_SHAPES = Set.of(
            "HEXAGON",
            "CIRCLE",
            "SHIELD",
            "SQUIRCLE"
    );

    @Id
    private String id = GLOBAL_ID;
    private boolean useTeamShield;
    private String playerAvatarShape = DEFAULT_PLAYER_AVATAR_SHAPE;

    public static String normalizeAvatarShapeOrDefault(String rawShape) {
        if (rawShape == null || rawShape.isBlank()) {
            return DEFAULT_PLAYER_AVATAR_SHAPE;
        }
        String normalized = rawShape.trim().toUpperCase(Locale.ROOT);
        return ALLOWED_PLAYER_AVATAR_SHAPES.contains(normalized) ? normalized : DEFAULT_PLAYER_AVATAR_SHAPE;
    }

    public static String requireValidAvatarShape(String rawShape) {
        if (rawShape == null || rawShape.isBlank()) {
            throw new IllegalArgumentException("Kształt avatara jest wymagany (HEXAGON, CIRCLE, SHIELD, SQUIRCLE).");
        }
        String normalized = rawShape.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_PLAYER_AVATAR_SHAPES.contains(normalized)) {
            throw new IllegalArgumentException("Nieobsługiwany kształt avatara: " + rawShape);
        }
        return normalized;
    }
}
