import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router: Router = inject(Router);
  const token = localStorage.getItem('finansys_token');

  const isApiRequest = req.url.startsWith(environment.apiUrl);

  const authReq =
    token && isApiRequest
      ? req.clone({
          setHeaders: {
            Authorization: `Bearer ${token}`
          }
        })
      : req;

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401 && isApiRequest) {
        localStorage.removeItem('finansys_token');
        localStorage.removeItem('finansys_usuario');
        router.navigate(['/login']);
      }
      return throwError(() => error);
    })
  );
};