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

  let clonedReq = req;

  if (isAuthRequest) {
    clonedReq = req.clone({ withCredentials: true });
  } else if (token && !isPublicRequest && authService.isTokenValid()) {
    clonedReq = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }

  return next(clonedReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401 && !isPublicRequest && !isAuthRequest) {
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
          catchError((refreshErr) => {
            authService.logout('Sesja wygasła. Zaloguj się ponownie.');
            return throwError(() => refreshErr);
          }),
        );
      }

      if (error.status === 403 && !isPublicRequest && !isAuthRequest) {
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
