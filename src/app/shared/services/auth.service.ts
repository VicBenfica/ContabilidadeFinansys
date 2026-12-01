import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, switchMap, map, catchError, of } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface UsuarioAuth {
  id: string;
  nome: string;
  email: string;
}

export interface LoginResponse {
  mensagem?: string;
  access_token: string;
  usuario?: UsuarioAuth;
}

export interface RegistroPayload {
  nome: string;
  email: string;
  senha: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly router: Router = inject(Router);
  private readonly apiUrl = `${environment.apiUrl}/auth`;

  private readonly TOKEN_KEY = 'finansys_token';
  private readonly USER_KEY = 'finansys_usuario';

  usuarioAtual = signal<UsuarioAuth | null>(this.carregarUsuarioStorage());
  estaAutenticado = computed(() => !!this.getToken());

  login(email: string, senha: string): Observable<UsuarioAuth | null> {
    return this.http.post<LoginResponse>(`${this.apiUrl}/login`, { email, senha }).pipe(
      tap((res) => {
        if (res.access_token) {
          localStorage.setItem(this.TOKEN_KEY, res.access_token);
        }
        if (res.usuario) {
          this.salvarUsuario(res.usuario);
        }
      }),
      switchMap((res) => {
        if (res.usuario?.nome) {
          return of(res.usuario);
        }
        return this.buscarPerfil().pipe(catchError(() => of(res.usuario ?? null)));
      })
    );
  }

  registrar(dados: RegistroPayload): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/registro`, dados);
  }

  buscarPerfil(): Observable<UsuarioAuth> {
    return this.http.get<{ usuario?: UsuarioAuth } & UsuarioAuth>(`${this.apiUrl}/me`).pipe(
      map((res) => {
        const usuario: UsuarioAuth = res.usuario ?? {
          id: res.id,
          nome: res.nome,
          email: res.email
        };
        this.salvarUsuario(usuario);
        return usuario;
      })
    );
  }

  logout(): void {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    this.usuarioAtual.set(null);
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }

  private salvarUsuario(usuario: UsuarioAuth): void {
    localStorage.setItem(this.USER_KEY, JSON.stringify(usuario));
    this.usuarioAtual.set(usuario);
  }

  private carregarUsuarioStorage(): UsuarioAuth | null {
    try {
      const raw = localStorage.getItem(this.USER_KEY);
      return raw ? (JSON.parse(raw) as UsuarioAuth) : null;
    } catch {
      return null;
    }
  }
}