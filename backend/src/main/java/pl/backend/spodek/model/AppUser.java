package pl.backend.spodek.model;

import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Document(collection = "users")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AppUser implements UserDetails {

    public static final String ROLE_USER = "ROLE_USER";
    public static final String ROLE_ADMIN = "ROLE_ADMIN";
    private static final String LEGACY_ROLE_PLAYER = "ROLE_PLAYER";

    public static final String PLAN_FREE = "FREE";
    public static final String PLAN_PRO = "PRO";

    @Id
    private String id;

    @Indexed(unique = true)
    private String email;
    private String password;
    @Indexed(unique = true)
    private String name;
    private String firstName;
    private String role; // "ROLE_USER" | "ROLE_ADMIN" (historycznie również "ROLE_PLAYER")
    private String plan; // "FREE" | "PRO" (null traktowane jako "FREE")

    private Boolean onboardingCompleted;

    @Builder.Default
    private Boolean allowLeagueAutoAdd = true;

    @Builder.Default
    private Set<String> watchedLeagueIds = new HashSet<>();

    @Builder.Default
    private Set<String> hiddenLeagueIds = new HashSet<>();

    private String authProvider; // "LOCAL" | "GOOGLE" (null traktowane jako "LOCAL")

    @Indexed(unique = true, sparse = true)
    private String googleSub;

    private String avatarUrl;

    @CreatedDate
    private LocalDateTime createdAt;

    public String getEffectiveRole() {
        if (role == null || role.isBlank() || hasLegacyPlayerRole()) {
            return ROLE_USER;
        }
        return ROLE_ADMIN.equalsIgnoreCase(role.trim()) ? ROLE_ADMIN : ROLE_USER;
    }

    public boolean isAdmin() {
        return ROLE_ADMIN.equals(getEffectiveRole());
    }

    public boolean hasLegacyPlayerRole() {
        return role != null && LEGACY_ROLE_PLAYER.equalsIgnoreCase(role.trim());
    }

    public String getEffectivePlan() {
        return PLAN_PRO.equalsIgnoreCase(plan) ? PLAN_PRO : PLAN_FREE;
    }

    public boolean isOnboardingDone() {
        return Boolean.TRUE.equals(onboardingCompleted)
                || (onboardingCompleted == null && hasLegacyPlayerRole());
    }

    public boolean isAllowLeagueAutoAdd() {
        return !Boolean.FALSE.equals(allowLeagueAutoAdd);
    }

    public Set<String> getWatchedLeagueIdsSafe() {
        if (watchedLeagueIds == null) {
            watchedLeagueIds = new HashSet<>();
        }
        return watchedLeagueIds;
    }

    public Set<String> getHiddenLeagueIdsSafe() {
        if (hiddenLeagueIds == null) {
            hiddenLeagueIds = new HashSet<>();
        }
        return hiddenLeagueIds;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority(getEffectiveRole()));
    }

    @Override
    public String getUsername() {
        return email;
    }

    @Override public boolean isAccountNonExpired() { return true; }
    @Override public boolean isAccountNonLocked() { return true; }
    @Override public boolean isCredentialsNonExpired() { return true; }
    @Override public boolean isEnabled() { return true; }
}
