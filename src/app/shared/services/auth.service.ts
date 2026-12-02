import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, switchMap, catchError, of, EMPTY } from 'rxjs';
import { environment } from '../../../environments/environment';

import { EmpresasService } from './empresas.service';
import { EmpresaAtivaService } from './empresa-ativa.service';

export interface UsuarioAuth {
  id: string;
  nome: string;
  email: string;
}

export interface LoginResponse {
  mensagem?: string;
  accessToken?: string;
  access_token?: string;
  refreshToken?: string;
  expiresIn?: number;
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

  private readonly empresas = inject(EmpresasService);
  private readonly empresaAtiva = inject(EmpresaAtivaService);
  private readonly token = signal(localStorage.getItem(this.TOKEN_KEY));
  private revisaoSessao = 0;

  usuarioAtual = signal<UsuarioAuth | null>(this.carregarUsuarioStorage());
  estaAutenticado = computed(() => !!this.token());

  constructor() {
    if (!this.getToken()) this.limparSessao();
  }

  get sessaoId(): number {
    return this.revisaoSessao;
  }

  login(email: string, senha: string): Observable<UsuarioAuth | null> {
    this.limparSessao();
    const sessaoInicial = this.revisaoSessao;

    return this.http.post<LoginResponse>(`${this.apiUrl}/login`, { email, senha }).pipe(
      switchMap((res) => {
        if (this.revisaoSessao !== sessaoInicial) {
          return EMPTY;
        }

        const accessToken = res.accessToken ?? res.access_token;
        if (!accessToken) {
          throw new Error('Token de autenticação não retornado pela API.');
        }

        localStorage.setItem(this.TOKEN_KEY, accessToken);
        this.token.set(accessToken);

        if (res.usuario) {
          this.salvarUsuario(res.usuario);
        }

        if (res.usuario?.nome) {
          return of(res.usuario);
        }

        return this.buscarPerfil().pipe(
          catchError(() => (this.revisaoSessao === sessaoInicial ? of(res.usuario ?? null) : EMPTY))
        );
      })
    );
  }

  registrar(dados: RegistroPayload): Observable<unknown> {
    return this.http.post(`${this.apiUrl}/registro`, dados);
  }

  buscarPerfil(): Observable<UsuarioAuth> {
    const sessaoInicial = this.revisaoSessao;

    return this.http.get<{ usuario?: UsuarioAuth } & UsuarioAuth>(`${this.apiUrl}/me`).pipe(
      switchMap((res) => {
        if (this.revisaoSessao !== sessaoInicial) {
          return EMPTY;
        }

        const usuario: UsuarioAuth = res.usuario ?? {
          id: res.id,
          nome: res.nome,
          email: res.email
        };
        this.salvarUsuario(usuario);
        return of(usuario);
      })
    );
  }

  logout(): void {
    this.limparSessao();
    void this.router.navigate(['/login'], { replaceUrl: true }).then(() => {
      if (typeof window !== 'undefined' && !(window as unknown as { __karma__?: unknown }).__karma__) {
        window.location.assign('/login');
      }
    });
  }

  private limparSessao(): void {
    ++this.revisaoSessao;
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of [this.TOKEN_KEY, this.USER_KEY, 'finansys_empresa_ativa']) {
        storage.removeItem(key);
      }
    }
    this.token.set(null);
    this.usuarioAtual.set(null);
    this.empresas.lista.set([]);
    this.empresaAtiva.selecionar(null);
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