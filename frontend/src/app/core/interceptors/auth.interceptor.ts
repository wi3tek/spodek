import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const isPublicRequest = req.url.includes('/api/public/') || req.url.includes('/auth/login');
  const token = authService.getToken();

  let clonedReq = req;

  if (token && !isPublicRequest && authService.isTokenValid()) {
    clonedReq = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }

  return next(clonedReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (!isPublicRequest && (error.status === 401 || error.status === 403)) {
        authService.logout('Brak uprawnień lub sesja wygasła. Zaloguj się ponownie.');
      }
      return throwError(() => error);
    }),
  );
};
