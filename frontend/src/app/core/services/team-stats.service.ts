import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TeamShieldStyle } from '../models/team.model';

export interface TeamStatEntry {
  teamId: string;
  alias: string;
  assetId: number;
  logoUrl?: string | null;
  shield?: TeamShieldStyle | null;
  type?: number;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  winRatio: number;
  avgScored: number;
  avgConceded: number;
}

export interface TeamMapPoint {
  teamId: string;
  alias: string;
  assetId: number;
  logoUrl?: string | null;
  shield?: TeamShieldStyle | null;
  lat: number;
  lng: number;
}

export interface TeamLeaderboards {
  highestWinRatio: TeamStatEntry[];
  lowestWinRatio: TeamStatEntry[];
  highestAvgScored: TeamStatEntry[];
  highestAvgConceded: TeamStatEntry[];
  lowestAvgConceded: TeamStatEntry[];
  mostDraws: TeamStatEntry[];
  mostPlayed: TeamStatEntry[];
}

export interface TeamStatsResponse {
  leaderboards: TeamLeaderboards;
  mapPoints: TeamMapPoint[];
}

@Injectable({ providedIn: 'root' })
export class TeamStatsService {
  private http = inject(HttpClient);

  getStats(
    leagueId: string,
    seasonId: string,
    isReadOnly: boolean,
    seasonCode?: string | null,
  ): Observable<TeamStatsResponse> {
    if (isReadOnly && seasonCode) {
      return this.http.get<TeamStatsResponse>(
        `${environment.apiUrl}/public/live/team-stats/code/${encodeURIComponent(seasonCode)}`,
      );
    }
    return this.http.get<TeamStatsResponse>(
      `${environment.apiUrl}/team-stats/${leagueId}?seasonId=${seasonId}`,
    );
  }
}
