package pl.backend.spodek.dto;

import java.time.LocalDateTime;

public record LeagueViewResponse(
        String id,
        String name,
        String status,
        String description,
        String type,
        String logoUrl,
        String ownerId,
        String visibility,
        String shareCode,
        boolean watched,
        boolean owner,
        boolean member,
        boolean editor,
        boolean canManage,
        boolean canDelete,
        LocalDateTime createdAt,
        LocalDateTime lastMatchAt,
        String sportType,
        int maxPlayersPerSide,
        String matchFormat,
        int activeSeasonsCount,
        int totalSeasonsCount,
        boolean playerEloEnabled,
        int rosterCount,
        int maxLeagueRoster,
        int maxSeasonsPerLeague,
        int maxEditorsPerSeason,
        int maxMatchesPerDay,
        long todayMatchesCount,
        boolean hidden,
        boolean canLeave
) {}