package pl.backend.spodek.dto;

import java.util.List;

public record LiveResponse(
        RestDtos.SeasonResponse season,
        List<MatchDTO> matches,
        List<SeasonTableEntryDTO> table
) {}
