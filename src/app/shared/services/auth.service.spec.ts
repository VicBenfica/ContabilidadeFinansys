import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Location } from '@angular/common';
import { provideLocationMocks, SpyLocation } from '@angular/common/testing';
import { AuthService } from './auth.service';
import { EmpresasService } from './empresas.service';
import { EmpresaAtivaService } from './empresa-ativa.service';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { Sidebar } from '../components/sidebar/sidebar';
import { routes } from '../../app.routes';
import { environment } from '../../../environments/environment';

@Component({ template: '<router-outlet />', imports: [RouterOutlet] })
class PaginaTeste {}

const usuario = { id: '1', nome: 'Ana', email: 'ana@example.com' };
const empresa = { id: 1, razaoSocial: 'Empresa', nomeFantasia: 'Empresa', cnpj: '123', comMovimentacao: false };
const keys = ['finansys_token', 'finansys_usuario', 'finansys_empresa_ativa'];

describe('Sessão, logout e proteção de rotas', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    for (const storage of [localStorage, sessionStorage]) {
      keys.forEach(key => storage.removeItem(key));
      storage.setItem('preferencia-teste', 'escuro');
    }
    localStorage.setItem(keys[0], 'token-valido');
    localStorage.setItem(keys[1], JSON.stringify(usuario));
    localStorage.setItem(keys[2], JSON.stringify(empresa));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
        provideLocationMocks(),
        provideRouter(routes.map(route => ({ ...route,
          ...(route.component ? { component: PaginaTeste } : {}),
          ...(route.children ? { children: route.children.map(child => ({ ...child,
            ...(child.component || child.loadComponent ? { component: PaginaTeste, loadComponent: undefined } : {})
          })) } : {})
        })))
      ]
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    http.verify();
    for (const storage of [localStorage, sessionStorage]) {
      [...keys, 'preferencia-teste'].forEach(key => storage.removeItem(key));
    }
  });

  it('restaura a sessão válida ao atualizar a página', async () => {
    expect(auth.usuarioAtual()).toEqual(usuario);
    expect(auth.estaAutenticado()).toBeTrue();
    expect(TestBed.inject(EmpresaAtivaService).getEmpresaId()).toBe(1);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/home');
    expect(router.url).toBe('/home');
  });

  it('limpa ambos os storages e todos os estados de usuário e empresa, preservando preferências', async () => {
    TestBed.inject(EmpresasService).lista.set([empresa]);
    keys.forEach(key => sessionStorage.setItem(key, 'residual'));
    expect(auth.estaAutenticado()).toBeTrue();
    auth.logout();
    await TestBed.inject(Router).navigateByUrl('/login');
    for (const storage of [localStorage, sessionStorage]) {
      keys.forEach(key => expect(storage.getItem(key)).toBeNull());
      expect(storage.getItem('preferencia-teste')).toBe('escuro');
    }
    expect(auth.usuarioAtual()).toBeNull();
    expect(auth.estaAutenticado()).toBeFalse();
    expect(TestBed.inject(EmpresaAtivaService).empresaAtual()).toBeNull();
    expect(TestBed.inject(EmpresasService).lista()).toEqual([]);
    expect(TestBed.inject(EmpresasService).selecionada()).toBeNull();
    expect(router.url).toBe('/login');
  });

  it('limpa dados órfãos na inicialização sem token', () => {
    TestBed.resetTestingModule();
    localStorage.removeItem(keys[0]);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const restaurada = TestBed.inject(AuthService);
    expect(restaurada.usuarioAtual()).toBeNull();
    expect(TestBed.inject(EmpresaAtivaService).empresaAtual()).toBeNull();
  });

  it('o botão Sair encerra a sessão e redireciona', async () => {
    const fixture = TestBed.createComponent(Sidebar);
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    expect(button.textContent).toContain('Sair');
    button.click();
    await fixture.whenStable();
    expect(auth.getToken()).toBeNull();
    expect(router.url).toBe('/login');
  });

  it('nega URL direta e retorno pelo histórico após logout', async () => {
    const harness = await RouterTestingHarness.create('/home');
    await harness.navigateByUrl('/empresas');
    auth.logout();
    await harness.fixture.whenStable();
    for (const url of ['/home', '/empresas', '/estoque']) {
      await harness.navigateByUrl(url);
      expect(router.url).toBe('/login');
    }
    (TestBed.inject(Location) as SpyLocation).simulateUrlPop('/home');
    await harness.fixture.whenStable();
    expect(router.url).toBe('/login');
  });

  it('revalida autenticação entre filhos do mesmo layout', async () => {
    const harness = await RouterTestingHarness.create('/home');
    localStorage.removeItem(keys[0]);
    await harness.navigateByUrl('/empresas');
    expect(router.url).toBe('/login');
  });

  it('401 autenticado reutiliza logout e limpa os estados', async () => {
    TestBed.inject(EmpresasService).lista.set([empresa]);
    const logout = spyOn(auth, 'logout').and.callThrough();
    TestBed.inject(HttpClient).get(`${environment.apiUrl}/empresas`).subscribe({ error: e => expect(e.status).toBe(401) });
    const req = http.expectOne(`${environment.apiUrl}/empresas`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-valido');
    req.flush({}, { status: 401, statusText: 'Unauthorized' });
    await TestBed.inject(Router).navigateByUrl('/login');
    expect(logout).toHaveBeenCalledTimes(1);
    expect(auth.usuarioAtual()).toBeNull();
    expect(TestBed.inject(EmpresasService).selecionada()).toBeNull();
  });

  for (const [path, status] of [['/auth/login', 401], ['/auth/registro', 401], ['/empresas', 403], ['/empresas', 500]] as const) {
    it(`preserva sessão para ${path} com HTTP ${status}`, () => {
      const logout = spyOn(auth, 'logout');
      TestBed.inject(HttpClient).get(`${environment.apiUrl}${path}`).subscribe({ error: e => expect(e.status).toBe(status) });
      http.expectOne(`${environment.apiUrl}${path}`).flush({}, { status, statusText: 'Erro' });
      expect(logout).not.toHaveBeenCalled();
    });
  }

  it('não envia token nem trata 401 de outro servidor', () => {
    TestBed.inject(HttpClient).get(`${environment.apiUrl}.externo/empresas`).subscribe({ error: () => {} });
    const req = http.expectOne(`${environment.apiUrl}.externo/empresas`);
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.getToken()).toBe('token-valido');
  });

  it('mantém login e carregamento de empresas funcionando', () => {
    auth.logout();
    auth.login('ana@example.com', 'senha').subscribe();
    const req = http.expectOne(`${environment.apiUrl}/auth/login`);
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({ access_token: 'novo-token', usuario });
    TestBed.inject(EmpresasService).listar().subscribe();
    http.expectOne(`${environment.apiUrl}/empresas`).flush([empresa]);
    expect(auth.estaAutenticado()).toBeTrue();
    expect(auth.usuarioAtual()).toEqual(usuario);
    expect(TestBed.inject(EmpresasService).selecionada()).toEqual(jasmine.objectContaining(empresa));
  });

  it('descarta perfil e empresas tardios após logout', () => {
    auth.buscarPerfil().subscribe({ next: () => fail('perfil tardio') });
    TestBed.inject(EmpresasService).listar().subscribe({ next: () => fail('empresas tardias') });
    const perfil = http.expectOne(`${environment.apiUrl}/auth/me`);
    const empresas = http.expectOne(`${environment.apiUrl}/empresas`);
    auth.logout();
    perfil.flush(usuario);
    empresas.flush([empresa]);
    expect(auth.usuarioAtual()).toBeNull();
    expect(TestBed.inject(EmpresasService).selecionada()).toBeNull();
  });

  it('descarta login tardio após logout', () => {
    auth.login('ana@example.com', 'senha').subscribe({ next: () => fail('login tardio') });
    const req = http.expectOne(`${environment.apiUrl}/auth/login`);
    auth.logout();
    req.flush({ access_token: 'tardio', usuario });
    expect(auth.getToken()).toBeNull();
  });

  it('401 antigo não encerra uma nova sessão, mesmo com o mesmo token', () => {
    auth.buscarPerfil().subscribe({ error: () => fail('erro antigo') });
    const antiga = http.expectOne(`${environment.apiUrl}/auth/me`);
    auth.logout();
    auth.login('ana@example.com', 'senha').subscribe();
    http.expectOne(`${environment.apiUrl}/auth/login`).flush({ access_token: 'token-valido', usuario });
    antiga.flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.getToken()).toBe('token-valido');
    expect(auth.usuarioAtual()).toEqual(usuario);
  });
});
