import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import {
  MyPlayer,
  MyPlayersOverview,
  Player,
  SelfPlayerUpsertRequest,
} from '../models/player.model';
import { Observable, finalize, shareReplay, tap } from 'rxjs';
import { CommonService, PlayerAvatarShape, normalizePlayerAvatarShape } from './common.service';
import { SKIP_LOADING } from '../interceptors/loading.interceptor';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private http = inject(HttpClient);
  private commonService = inject(CommonService);
  private playersUrl = `${environment.apiUrl}/players`;
  private teamsUrl = `${environment.apiUrl}/teams`;

  players = signal<Player[]>([]);
  teams = signal<any[]>([]);
  private teamsCache$?: Observable<any[]>;
  private inFlightPlayers = new Map<string, Observable<Player[]>>();

  // --- GRACZE ---
  loadPlayers(leagueId?: string) {
    this.getPlayers(leagueId).subscribe((data) => {
      this.players.set(data);
    });
  }

  addPlayer(player: Player): Observable<Player> {
    return this.http
      .post<Player>(this.playersUrl, player)
      .pipe(tap(() => this.loadPlayers(player.leagueId ?? undefined)));
  }

  updatePlayer(player: Player): Observable<Player> {
    return this.http
      .put<Player>(`${this.playersUrl}/${player.id}`, player)
      .pipe(tap(() => this.loadPlayers(player.leagueId ?? undefined)));
  }

  getPlayers(leagueId?: string, skipLoading = false): Observable<Player[]> {
    const key = leagueId ?? '__ALL__';
    const existing = this.inFlightPlayers.get(key);
    if (existing) {
      return existing;
    }
    const url = leagueId
      ? `${this.playersUrl}?leagueId=${encodeURIComponent(leagueId)}`
      : this.playersUrl;
    const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
    const request$ = this.http.get<Player[]>(url, { context }).pipe(
      finalize(() => this.inFlightPlayers.delete(key)),
      shareReplay(1),
    );
    this.inFlightPlayers.set(key, request$);
    return request$;
  }

  deletePlayer(id: string): Observable<void> {
    return this.http.delete<void>(`${this.playersUrl}/${id}`);
  }

  // --- MOI GRACZE (PROFIL UŻYTKOWNIKA) ---
  getMyPlayers(): Observable<MyPlayersOverview> {
    return this.http.get<MyPlayersOverview>(`${this.playersUrl}/me`);
  }

  createMyPlayer(payload: SelfPlayerUpsertRequest): Observable<MyPlayer> {
    return this.http.post<MyPlayer>(`${this.playersUrl}/me`, payload);
  }

  updateMyPlayer(playerId: string, payload: SelfPlayerUpsertRequest): Observable<MyPlayer> {
    return this.http.put<MyPlayer>(`${this.playersUrl}/me/${encodeURIComponent(playerId)}`, payload);
  }

  // --- DRUŻYNY ---
  loadTeams(forceRefresh = false) {
    if (forceRefresh) {
      this.teamsCache$ = undefined;
    }
    this.getTeams().subscribe((data) => {
      this.teams.set(data);
    });
  }

  addTeam(team: any): Observable<any> {
    return this.http.post(this.teamsUrl, team).pipe(tap(() => this.loadTeams(true)));
  }

  updateTeam(team: any, refreshList = true): Observable<any> {
    return this.http.put(`${this.teamsUrl}/${team.id}`, team).pipe(
      tap(() => {
        if (refreshList) {
          this.loadTeams(true);
        }
      }),
    );
  }

  getTeams(skipLoading = false): Observable<any[]> {
    if (!this.teamsCache$) {
      const context = skipLoading ? new HttpContext().set(SKIP_LOADING, true) : undefined;
      this.teamsCache$ = this.http.get<any[]>(this.teamsUrl, { context }).pipe(
        tap((data) => this.teams.set(data)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.teamsCache$;
  }

  quickCreateTeamForLeague(
    leagueId: string,
    payload: {
      name: string;
      alias?: string | null;
      type: number;
      country?: string | null;
      logoUrl?: string | null;
      attackScale: number;
      midfieldScale: number;
      defenseScale: number;
    },
  ): Observable<any> {
    return this.http
      .post<any>(`${this.teamsUrl}/league/${encodeURIComponent(leagueId)}/quick`, payload)
      .pipe(tap(() => this.loadTeams(true)));
  }

  getTeamShieldSetting(): Observable<{ useTeamShield: boolean }> {
    return this.http
      .get<{ useTeamShield: boolean }>(`${environment.apiUrl}/admin/settings/team-shield`)
      .pipe(tap((res) => this.commonService.useTeamShield.set(Boolean(res?.useTeamShield))));
  }

  updateTeamShieldSetting(useTeamShield: boolean): Observable<{ useTeamShield: boolean }> {
    return this.http
      .put<{ useTeamShield: boolean }>(`${environment.apiUrl}/admin/settings/team-shield`, {
        useTeamShield,
      })
      .pipe(tap((res) => this.commonService.useTeamShield.set(Boolean(res?.useTeamShield))));
  }

  getPlayerAvatarShapeSetting(): Observable<{ playerAvatarShape: PlayerAvatarShape }> {
    return this.http
      .get<{ playerAvatarShape: PlayerAvatarShape }>(
        `${environment.apiUrl}/admin/settings/player-avatar-shape`,
      )
      .pipe(
        tap((res) =>
          this.commonService.playerAvatarShape.set(normalizePlayerAvatarShape(res?.playerAvatarShape)),
        ),
      );
  }

  updatePlayerAvatarShapeSetting(
    playerAvatarShape: PlayerAvatarShape,
  ): Observable<{ playerAvatarShape: PlayerAvatarShape }> {
    return this.http
      .put<{ playerAvatarShape: PlayerAvatarShape }>(
        `${environment.apiUrl}/admin/settings/player-avatar-shape`,
        { playerAvatarShape },
      )
      .pipe(
        tap((res) =>
          this.commonService.playerAvatarShape.set(normalizePlayerAvatarShape(res?.playerAvatarShape)),
        ),
      );
  }
}
