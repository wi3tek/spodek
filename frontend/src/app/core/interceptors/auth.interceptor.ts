import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const isPublicRequest = req.url.includes('/api/public/');
  const isAuthRequest = req.url.includes('/api/auth/');
  const token = authService.getToken();

  if (isAuthRequest) {
    const authReq = req.clone({
      withCredentials: true,
      setHeaders: {
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    return next(authReq);
  }

  const executeWithToken = (activeToken: string | null) => {
    const clonedReq =
      activeToken && !isPublicRequest
        ? req.clone({
            setHeaders: { Authorization: `Bearer ${activeToken}` },
          })
        : req;

    return next(clonedReq).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401 && !isPublicRequest) {
          return authService.trySilentRefresh().pipe(
            switchMap((res) => {
              if (res?.token) {
                const retried = req.clone({
                  setHeaders: { Authorization: `Bearer ${res.token}` },
                });
                return next(retried);
              }
              authService.logout('Sesja wygasła. Zaloguj się ponownie.');
              return throwError(() => error);
            }),
            catchError((refreshErr: HttpErrorResponse) => {
              if (refreshErr.status === 401 || refreshErr.status === 403) {
                authService.logout('Sesja wygasła. Zaloguj się ponownie.');
              }
              return throwError(() => refreshErr);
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
      switchMap((res) => {
        if (res?.token) {
          return executeWithToken(res.token);
        }
        authService.logout('Sesja wygasła. Zaloguj się ponownie.');
        return throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }));
      }),
      catchError((refreshErr: HttpErrorResponse) => {
        if (refreshErr.status === 401 || refreshErr.status === 403) {
          authService.logout('Sesja wygasła. Zaloguj się ponownie.');
        }
        return throwError(() => refreshErr);
      }),
    );
  }

  return executeWithToken(token);
};
