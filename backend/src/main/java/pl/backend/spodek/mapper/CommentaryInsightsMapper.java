package pl.backend.spodek.mapper;

import org.mapstruct.Mapper;
import pl.backend.spodek.dto.CommentaryInsightsResponse;
import pl.backend.spodek.service.CommentaryInsightsService;

@Mapper(componentModel = "spring")
public interface CommentaryInsightsMapper {

    CommentaryInsightsResponse toResponse(CommentaryInsightsService.InsightsBundle source);

    CommentaryInsightsResponse.CommentaryInsightDto toDto(CommentaryInsightsService.InsightEntry source);
}