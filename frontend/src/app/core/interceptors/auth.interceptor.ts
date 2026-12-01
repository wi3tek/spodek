import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

const PUBLIC_AUTH_PATHS = [
  '/api/auth/login',
  '/api/auth/google',
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/auth/config',
];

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
