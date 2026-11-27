package pl.backend.spodek.model;

import lombok.*;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

@Document(collection = "users")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AppUser implements UserDetails {

    @Id
    private String id;

    @Indexed(unique = true)
    private String email;
    private String password;
    @Indexed(unique = true)
    private String name;
    private String role; // np. "ROLE_ADMIN", "ROLE_USER"

    private String authProvider; // "LOCAL" | "GOOGLE" (null traktowane jako "LOCAL")

    @Indexed(unique = true, sparse = true)
    private String googleSub;

    private String avatarUrl;

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        String effectiveRole = (role != null && !role.isBlank()) ? role : "ROLE_USER";
        return List.of(new SimpleGrantedAuthority(effectiveRole));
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
