package pl.backend.spodek.dto;

public record LoginResponse(
        String token,
        String email,
        String name,
        String role,
        String avatarUrl,
        long expiresIn
) {}
