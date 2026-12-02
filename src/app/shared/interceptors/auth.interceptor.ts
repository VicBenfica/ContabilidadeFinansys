import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, EMPTY, filter, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.getToken();
  const sessao = auth.sessaoId;
  const base = environment.apiUrl.replace(/\/$/, '');
  const url = req.url.split(/[?#]/)[0];
  const isApiRequest = url === base || url.startsWith(`${base}/`);
  const isPublic = url === `${base}/auth/login` || url === `${base}/auth/registro`;
  const autenticada = isApiRequest && !isPublic;
  const sessaoAtual = () => sessao === auth.sessaoId && (!autenticada || token === auth.getToken());
  const authReq = token && autenticada
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(authReq).pipe(
    // Respostas de uma sessão encerrada não podem repovoar os serviços.
    filter(() => !isApiRequest || sessaoAtual()),
    catchError((error: HttpErrorResponse) => {
      if (isApiRequest && !sessaoAtual()) return EMPTY;
      if (error.status === 401 && autenticada) auth.logout();
      return throwError(() => error);
    })
  );
};
