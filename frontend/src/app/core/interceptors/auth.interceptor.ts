import { HttpErrorResponse, HttpEvent, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

const PUBLIC_AUTH_PATHS = [
  '/api/auth/login',
  '/api/auth/google',
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/auth/config',
];

const inFlightGets = new Map<string, Observable<HttpEvent<unknown>>>();
const inFlightMutations = new Map<string, Observable<HttpEvent<unknown>>>();
let inFlightRefresh$: Observable<HttpEvent<unknown>> | null = null;

function buildMutationKey(method: string, urlWithParams: string, body: unknown): string | null {
  if (body instanceof FormData || body instanceof Blob || body instanceof ArrayBuffer) {
    return null;
  }
  try {
    return `${method}:${urlWithParams}:${JSON.stringify(body ?? null)}`;
  } catch {
    return null;
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const isPublicRequest = req.url.includes('/api/public/');
  const isAnyAuthRequest = req.url.includes('/api/auth/');
  const isPublicAuthRequest = PUBLIC_AUTH_PATHS.some((path) => req.url.includes(path));
  const token = authService.getToken();

  if (isPublicAuthRequest) {
    const authReq = req.clone({
      withCredentials: true,
      setHeaders: {
        'X-Requested-With': 'XMLHttpRequest',
      },
    });

    if (req.url.includes('/api/auth/refresh')) {
      if (!inFlightRefresh$) {
        inFlightRefresh$ = next(authReq).pipe(
          finalize(() => {
            inFlightRefresh$ = null;
          }),
          shareReplay(1),
        );
      }
      return inFlightRefresh$;
    }

    if (req.method === 'GET') {
      const publicGetKey = `GET:${req.urlWithParams}:public-auth`;
      const existing = inFlightGets.get(publicGetKey);
      if (existing) {
        return existing;
      }
      const shared$ = next(authReq).pipe(
        finalize(() => inFlightGets.delete(publicGetKey)),
        shareReplay(1),
      );
      inFlightGets.set(publicGetKey, shared$);
      return shared$;
    }

    return next(authReq);
  }

  const executeWithToken = (activeToken: string | null) => {
    const headers: Record<string, string> = {};
    if (activeToken && !isPublicRequest) {
      headers['Authorization'] = `Bearer ${activeToken}`;
    }
    if (isAnyAuthRequest) {
      headers['X-Requested-With'] = 'XMLHttpRequest';
    }

    const clonedReq = req.clone({
      ...(isAnyAuthRequest ? { withCredentials: true } : {}),
      ...(Object.keys(headers).length > 0 ? { setHeaders: headers } : {}),
    });

    return next(clonedReq).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401 && !isPublicRequest) {
          return authService.trySilentRefresh().pipe(
            catchError((refreshErr: HttpErrorResponse) => {
              if (
                refreshErr.status === 401 ||
                refreshErr.status === 403 ||
                (refreshErr.status === 409 && !authService.isTokenValid())
              ) {
                authService.logout('Sesja wygasła. Zaloguj się ponownie.');
              }
              return throwError(() => refreshErr);
            }),
            switchMap((res) => {
              if (res?.token) {
                const retryHeaders: Record<string, string> = {
                  Authorization: `Bearer ${res.token}`,
                  ...(isAnyAuthRequest ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
                };
                const retried = req.clone({
                  ...(isAnyAuthRequest ? { withCredentials: true } : {}),
                  setHeaders: retryHeaders,
                });
                return next(retried);
              }
              authService.logout('Sesja wygasła. Zaloguj się ponownie.');
              return throwError(() => error);
            }),
          );
        }

        if (error.status === 403 && !isPublicRequest) {
          if (!authService.isTokenValid()) {
            authService.logout('Sesja wygasła. Zaloguj się ponownie.');
          } else {
            router.navigate(['/dashboard']);
          }
        }

        return throwError(() => error);
      }),
    );
  };

  const executeRequest = (): Observable<HttpEvent<unknown>> => {
    if (token && !isPublicRequest && !authService.isTokenValid()) {
      return authService.trySilentRefresh().pipe(
        catchError((refreshErr: HttpErrorResponse) => {
          if (
            refreshErr.status === 401 ||
            refreshErr.status === 403 ||
            (refreshErr.status === 409 && !authService.isTokenValid())
          ) {
            authService.logout('Sesja wygasła. Zaloguj się ponownie.');
          }
          return throwError(() => refreshErr);
        }),
        switchMap((res) => {
          if (res?.token) {
            return executeWithToken(res.token);
          }
          authService.logout('Sesja wygasła. Zaloguj się ponownie.');
          return throwError(
            () => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }),
          );
        }),
      );
    }

    return executeWithToken(token);
  };

  if (req.method === 'GET') {
    const getKey = `GET:${req.urlWithParams}:${isPublicRequest ? 'public' : (token ?? 'anon')}`;
    const existingGet = inFlightGets.get(getKey);
    if (existingGet) {
      return existingGet;
    }

    const sharedGet$ = executeRequest().pipe(
      finalize(() => inFlightGets.delete(getKey)),
      shareReplay(1),
    );
    inFlightGets.set(getKey, sharedGet$);
    return sharedGet$;
  }

  const mutationKey = buildMutationKey(req.method, req.urlWithParams, req.body);
  if (mutationKey) {
    const existingMutation = inFlightMutations.get(mutationKey);
    if (existingMutation) {
      return existingMutation;
    }

    inFlightGets.clear();
    const sharedMutation$ = executeRequest().pipe(
      tap(() => inFlightGets.clear()),
      finalize(() => inFlightMutations.delete(mutationKey)),
      shareReplay(1),
    );
    inFlightMutations.set(mutationKey, sharedMutation$);
    return sharedMutation$;
  }

  inFlightGets.clear();
  return executeRequest().pipe(tap(() => inFlightGets.clear()));
};
