import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { GuestListResponse, ManagedGuest, PlayerClaim, UndoableClaim } from '../models/player-claim.model';

@Injectable({ providedIn: 'root' })
export class PlayerClaimService {
  private readonly http = inject(HttpClient);
  private readonly playersUrl = `${environment.apiUrl}/players`;
  private readonly claimsUrl = `${environment.apiUrl}/player-claims`;

  getManagedGuests(): Observable<ManagedGuest[]> {
    return this.http.get<ManagedGuest[]>(`${this.playersUrl}/managed`);
  }

  getManagedGuestsOverview(): Observable<GuestListResponse> {
    return this.http.get<GuestListResponse>(`${this.playersUrl}/managed/overview`);
  }

  transferManagement(playerId: string, toUserId: string): Observable<ManagedGuest> {
    return this.http.post<ManagedGuest>(`${this.playersUrl}/${playerId}/transfer-management`, { toUserId });
  }

  getClaims(): Observable<PlayerClaim[]> {
    return this.http.get<PlayerClaim[]>(this.claimsUrl);
  }

  getUndoable(): Observable<UndoableClaim[]> {
    return this.http.get<UndoableClaim[]>(`${this.claimsUrl}/undoable`);
  }

  getFriendGuests(friendUserId: string): Observable<ManagedGuest[]> {
    return this.http.get<ManagedGuest[]>(`${this.playersUrl}/friends/${encodeURIComponent(friendUserId)}/guests`);
  }

  pushClaim(playerId: string, friendUserId: string, chosenAlias?: string): Observable<PlayerClaim> {
    return this.http.post<PlayerClaim>(`${this.claimsUrl}/push`, { playerId, friendUserId, chosenAlias });
  }

  pullClaim(playerId: string, chosenAlias?: string): Observable<PlayerClaim> {
    return this.http.post<PlayerClaim>(`${this.claimsUrl}/pull`, { playerId, chosenAlias });
  }

  acceptClaim(claimId: string, chosenAlias?: string): Observable<PlayerClaim> {
    return this.http.post<PlayerClaim>(`${this.claimsUrl}/${claimId}/accept`, { chosenAlias });
  }

  swapClaim(claimId: string, chosenAlias?: string): Observable<PlayerClaim> {
    return this.http.post<PlayerClaim>(`${this.claimsUrl}/${claimId}/swap`, chosenAlias ? { chosenAlias } : {});
  }

  rejectClaim(claimId: string): Observable<PlayerClaim> {
    return this.http.post<PlayerClaim>(`${this.claimsUrl}/${claimId}/reject`, {});
  }

  cancelClaim(claimId: string): Observable<PlayerClaim> {
    return this.http.post<PlayerClaim>(`${this.claimsUrl}/${claimId}/cancel`, {});
  }

  undoClaim(playerId: string): Observable<void> {
    return this.http.post<void>(`${this.claimsUrl}/undo/${playerId}`, {});
  }

  setLeagueAlias(leagueId: string, playerId: string, alias: string): Observable<void> {
    return this.http.put<void>(`${environment.apiUrl}/leagues/${leagueId}/players/${playerId}/alias`, { leagueAlias: alias });
  }

  removeLeagueAlias(leagueId: string, playerId: string): Observable<void> {
    return this.http.delete<void>(`${environment.apiUrl}/leagues/${leagueId}/players/${playerId}/alias`);
  }
}
