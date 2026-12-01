import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { EstoqueService, erroEstoque } from './estoque.service';
import { EmpresaAtivaService } from './empresa-ativa.service';
import { LancamentosService } from './lancamentos.service';
import { environment } from '../../../environments/environment';
import { EmpresasService } from './empresas.service';
import { PlanoContasService } from './plano-contas.service';

describe('EstoqueService HTTP', () => {
  let service: EstoqueService;
  let http: HttpTestingController;
  const empresaAtual = signal<{ id: number } | null>({ id: 7 });
  let diario: jasmine.Spy;
  const base = `${environment.apiUrl}/empresas/7/estoque`;
  function carregar() {
    TestBed.flushEffects();
    http.expectOne(`${base}/produtos`).flush([]);
    http.expectOne(`${base}/movimentacoes`).flush([]);
  }
  beforeEach(() => {
    empresaAtual.set({ id: 7 });
    diario = jasmine.createSpy('listar').and.returnValue(of([]));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: EmpresaAtivaService, useValue: { empresaAtual, getEmpresaId: () => empresaAtual()?.id ?? null } },
      { provide: LancamentosService, useValue: { listar: diario } }
    ] });
    service = TestBed.inject(EstoqueService); http = TestBed.inject(HttpTestingController);
    carregar();
  });
  afterEach(() => http.verify());

  it('consome as duas listas sem envelopes e sem filtros inexistentes', () => {
    service.listarProdutos().subscribe(v => expect(v[0].custoMedio).toBe(12.5));
    const produtos = http.expectOne(`${base}/produtos`);
    expect(produtos.request.method).toBe('GET');
    produtos.flush([{ id: 3, custoMedio: 12.5 }]);
    service.listarMovimentacoes().subscribe(v => expect(v[0].lancamentoId).toBe(99));
    const mov = http.expectOne(`${base}/movimentacoes`);
    expect(mov.request.method).toBe('GET'); mov.flush([{ lancamentoId: 99 }]);
  });
  it('cria produto com código, unidade e saldo inicial zero e recarrega estoque', () => {
    const payload = { codigo: 'P1', nome: 'Produto', unidade: 'UN', quantidadeInicial: 0, custoInicial: 0 };
    service.criarProduto(payload).subscribe();
    const req = http.expectOne(`${base}/produtos`);
    expect(req.request.method).toBe('POST'); expect(req.request.body).toEqual(payload);
    req.flush({ id: 3, ...payload }); carregar(); expect(diario).not.toHaveBeenCalled();
  });
  it('envia entrada e saída com contratos reais e atualiza o diário após cada sucesso', () => {
    const comum = { produtoId: 3, data: '2026-12-01', quantidade: 2, contaEstoqueCodigo: '1.1.04' };
    const entrada = { ...comum, custoUnitario: 10, contaContrapartidaCodigo: '2.1.01' };
    service.registrarEntrada(entrada).subscribe();
    const req = http.expectOne(`${base}/entradas`);
    expect(req.request.method).toBe('POST'); expect(req.request.body).toEqual(entrada);
    req.flush({ id: 1 }); carregar(); expect(diario).toHaveBeenCalledWith({}, 7);
    const saida = { ...comum, precoVendaUnitario: 20, contaCmvCodigo: '5.1', contaRecebimentoCodigo: '1.1.01', contaReceitaCodigo: '4.1' };
    service.registrarSaida(saida).subscribe();
    const req2 = http.expectOne(`${base}/saidas`);
    expect(req2.request.body).toEqual(saida); req2.flush({ id: 2 }); carregar();
    expect(diario).toHaveBeenCalledTimes(2);
  });
  it('preserva 422 e detalhes de validação sem repetir o POST', () => {
    service.criarProduto({ codigo: 'P1', nome: 'P', unidade: 'UN' }).subscribe({ error: e => {
      expect(e.status).toBe(422); expect(erroEstoque(e)).toContain('Código repetido');
    } });
    http.expectOne(`${base}/produtos`).flush({ mensagem: 'Inválido', detalhes: [{ message: 'Código repetido' }] }, { status: 422, statusText: 'Unprocessable Entity' });
    expect(diario).not.toHaveBeenCalled();
  });
  it('cancela leitura anterior e limpa estado ao trocar ou remover empresa', () => {
    service.atualizar(); TestBed.flushEffects();
    const antiga = http.expectOne(`${base}/produtos`);
    const movimentos = http.expectOne(`${base}/movimentacoes`);
    empresaAtual.set({ id: 8 }); TestBed.flushEffects();
    expect(antiga.cancelled).toBeTrue(); expect(movimentos.cancelled).toBeTrue();
    expect(service.produtos()).toEqual([]);
    http.expectOne(`${environment.apiUrl}/empresas/8/estoque/produtos`).flush([]);
    http.expectOne(`${environment.apiUrl}/empresas/8/estoque/movimentacoes`).flush([]);
    empresaAtual.set(null); TestBed.flushEffects();
    service.criarProduto({ codigo: 'P', nome: 'P', unidade: 'UN' }).subscribe({ error: e => expect(e.message).toContain('empresa') });
    http.expectNone(r => r.method === 'POST'); expect(service.erro()).toContain('Selecione');
  });
  it('distingue falha de atualização do diário de falha na gravação', () => {
    diario.and.returnValue(throwError(() => new Error('offline')));
    let salvo = false;
    service.registrarEntrada({ produtoId: 1, data: '2026-12-01', quantidade: 1, custoUnitario: 2, contaEstoqueCodigo: '1', contaContrapartidaCodigo: '2' }).subscribe(() => salvo = true);
    http.expectOne(`${base}/entradas`).flush({ id: 1 }); carregar();
    expect(salvo).toBeTrue(); expect(service.aviso()).toContain('Operação registrada');
  });
  it('apresenta erro de leitura e permite tentar novamente', () => {
    service.atualizar(); TestBed.flushEffects();
    const p = http.expectOne(`${base}/produtos`);
    http.expectOne(`${base}/movimentacoes`).flush([]);
    p.flush({}, { status: 500, statusText: 'Error' });
    expect(service.carregando()).toBeFalse(); expect(service.erro()).toBeTruthy();
    service.atualizar(); carregar(); expect(service.erro()).toBe('');
  });
  it('orienta sobre autorização e resultado incerto de rede', () => {
    expect(erroEstoque(new HttpErrorResponse({ status: 403 }))).toContain('autorizado');
    expect(erroEstoque(new HttpErrorResponse({ status: 0 }))).toContain('antes de tentar novamente');
  });
});

describe('Integração estoque e Livro Diário com HTTP simulado', () => {
  it('recarrega custo médio e lançamento após compra e ignora diário de empresa anterior', () => {
    const empresaAtual = signal<{ id: number } | null>({ id: 7 });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: EmpresaAtivaService, useValue: { empresaAtual, getEmpresaId: () => empresaAtual()?.id ?? null } },
      { provide: EmpresasService, useValue: { selecionada: empresaAtual } },
      { provide: PlanoContasService, useValue: { contas: signal([]) } }
    ] });
    const estoque = TestBed.inject(EstoqueService);
    const diario = TestBed.inject(LancamentosService);
    const http = TestBed.inject(HttpTestingController);
    const base = `${environment.apiUrl}/empresas/7`;
    TestBed.flushEffects();
    http.expectOne(`${base}/lancamentos`).flush([]);
    http.expectOne(`${base}/estoque/produtos`).flush([]);
    http.expectOne(`${base}/estoque/movimentacoes`).flush([]);
    estoque.registrarEntrada({ produtoId: 1, data: '2026-12-01', quantidade: 10, custoUnitario: 12, contaEstoqueCodigo: '1', contaContrapartidaCodigo: '2' }).subscribe();
    http.expectOne(`${base}/estoque/entradas`).flush({ id: 12, lancamentoId: 99 });
    http.expectOne(`${base}/lancamentos`).flush([{ id: 99, data: '2026-12-01', historico: 'Compra', partidas: [] }]);
    TestBed.flushEffects();
    http.expectOne(`${base}/estoque/produtos`).flush([{ id: 1, quantidadeAtual: 20, custoMedio: 11, valorTotalEstoque: 220 }]);
    http.expectOne(`${base}/estoque/movimentacoes`).flush([{ id: 12, lancamentoId: 99 }]);
    expect(estoque.produtos()[0].custoMedio).toBe(11); expect(diario.lancamentos()[0].id).toBe(99);
    diario.listar({}, 7).subscribe(); const atrasada = http.expectOne(`${base}/lancamentos`);
    empresaAtual.set({ id: 8 }); TestBed.flushEffects();
    http.expectOne(`${environment.apiUrl}/empresas/8/lancamentos`).flush([]);
    http.expectOne(`${environment.apiUrl}/empresas/8/estoque/produtos`).flush([]);
    http.expectOne(`${environment.apiUrl}/empresas/8/estoque/movimentacoes`).flush([]);
    atrasada.flush([{ id: 99, partidas: [] }]); expect(diario.lancamentos()).toEqual([]);
    http.verify();
  });
});

describe('Livro Diário: empresa ativa e carregamento', () => {
  const empresa = (id: number) => ({ id, razaoSocial: `Empresa ${id}`, nomeFantasia: '', cnpj: '', comMovimentacao: false });
  const empresaAtual = signal<ReturnType<typeof empresa> | null>(null);
  const url = (id: number) => `${environment.apiUrl}/empresas/${id}/lancamentos`;
  const registro = (id: number) => ({ id, data: '2026-12-01', historico: 'Registro', partidas: [] });
  let diario: LancamentosService;
  let empresas: EmpresasService;
  let http: HttpTestingController;

  beforeEach(() => {
    empresaAtual.set(empresa(7));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: EmpresaAtivaService, useValue: { empresaAtual, getEmpresaId: () => empresaAtual()?.id ?? null } },
      { provide: PlanoContasService, useValue: { contas: signal([]), listar: () => of([]) } }
    ] });
    empresas = TestBed.inject(EmpresasService);
    empresas.lista.set([empresa(9), empresa(7), empresa(8)]);
    diario = TestBed.inject(LancamentosService);
    http = TestBed.inject(HttpTestingController);
    TestBed.flushEffects();
  });
  afterEach(() => http.verify());

  it('não usa a primeira empresa da lista quando a empresa ativa é removida', () => {
    const pendente = http.expectOne(url(7));
    expect(diario.carregando()).toBeTrue();
    empresaAtual.set(null); TestBed.flushEffects();
    expect(empresas.selecionada()?.id).toBe(9);
    expect(pendente.cancelled).toBeTrue();
    expect(diario.lancamentos()).toEqual([]); expect(diario.carregando()).toBeFalse();
    diario.listar().subscribe(v => expect(v).toEqual([]));
    expect(diario.listar(9)).toEqual([]);
    http.expectNone(url(9));
  });

  it('cancela leitura automática antiga e carrega somente a nova empresa', () => {
    const anterior = http.expectOne(url(7));
    empresaAtual.set(empresa(8)); TestBed.flushEffects();
    expect(anterior.cancelled).toBeTrue();
    expect(diario.lancamentos()).toEqual([]); expect(diario.carregando()).toBeTrue();
    http.expectOne(url(8)).flush([registro(80)]);
    expect(diario.lancamentos()[0].id).toBe(80); expect(diario.carregando()).toBeFalse();
  });

  it('erro tardio de outra empresa não encerra o carregamento atual', () => {
    http.expectOne(url(7)).flush([registro(70)]);
    diario.listar({}, 7).subscribe({ error: () => {} });
    const antiga = http.expectOne(url(7));
    empresaAtual.set(empresa(8)); TestBed.flushEffects();
    antiga.flush({}, { status: 500, statusText: 'Error' });
    expect(diario.carregando()).toBeTrue(); expect(diario.lancamentos()).toEqual([]);
    http.expectOne(url(8)).flush([registro(80)]);
    expect(diario.carregando()).toBeFalse(); expect(diario.lancamentos()[0].id).toBe(80);
  });

  it('erro tardio não apaga registros já carregados da nova empresa', () => {
    http.expectOne(url(7)).flush([]);
    diario.listar({}, 7).subscribe({ error: () => {} });
    const antiga = http.expectOne(url(7));
    empresaAtual.set(empresa(8)); TestBed.flushEffects();
    http.expectOne(url(8)).flush([registro(80)]);
    antiga.flush({}, { status: 500, statusText: 'Error' });
    expect(diario.lancamentos()[0].id).toBe(80); expect(diario.carregando()).toBeFalse();
  });

  it('ignora resposta antiga mesmo após retornar à mesma empresa', () => {
    http.expectOne(url(7)).flush([]);
    diario.listar({}, 7).subscribe(); const antiga = http.expectOne(url(7));
    empresaAtual.set(empresa(8)); TestBed.flushEffects();
    http.expectOne(url(8)).flush([]);
    empresaAtual.set(empresa(7)); TestBed.flushEffects();
    http.expectOne(url(7)).flush([registro(71)]);
    antiga.flush([registro(70)]);
    expect(diario.lancamentos()[0].id).toBe(71); expect(diario.carregando()).toBeFalse();
  });

  it('não inicia carregamento sem assinatura e encerra após cancelamento ou erro', () => {
    http.expectOne(url(7)).flush([registro(70)]);
    const leitura = diario.listar();
    expect(diario.carregando()).toBeFalse(); http.expectNone(url(7));
    const sub = leitura.subscribe(); const cancelada = http.expectOne(url(7));
    expect(diario.carregando()).toBeTrue(); sub.unsubscribe();
    expect(cancelada.cancelled).toBeTrue(); expect(diario.carregando()).toBeFalse();
    diario.listar().subscribe({ error: () => {} });
    http.expectOne(url(7)).flush({}, { status: 500, statusText: 'Error' });
    expect(diario.carregando()).toBeFalse(); expect(diario.lancamentos()).toEqual([]);
  });

  it('consulta explícita de outra empresa não altera estado da ativa', () => {
    http.expectOne(url(7)).flush([registro(70)]);
    diario.listar({}, 8).subscribe(v => expect(v[0].id).toBe(80));
    expect(diario.carregando()).toBeFalse();
    http.expectOne(url(8)).flush([registro(80)]);
    expect(diario.lancamentos()[0].id).toBe(70);
  });

  it('resposta anterior da mesma empresa não substitui a consulta mais recente', () => {
    http.expectOne(url(7)).flush([]);
    diario.listar().subscribe(); const antiga = http.expectOne(url(7));
    diario.listar().subscribe(); const atual = http.expectOne(url(7));
    antiga.flush([registro(70)]);
    expect(diario.carregando()).toBeTrue(); expect(diario.lancamentos()).toEqual([]);
    atual.flush([registro(71)]);
    expect(diario.carregando()).toBeFalse(); expect(diario.lancamentos()[0].id).toBe(71);
  });

  it('POST confirmado depois da troca não adiciona lançamento na empresa atual', () => {
    http.expectOne(url(7)).flush([]);
    diario.criar({ data: '2026-12-01', historico: 'Registro', partidas: [] }).subscribe();
    const post = http.expectOne(url(7));
    empresaAtual.set(empresa(8)); TestBed.flushEffects();
    http.expectOne(url(8)).flush([registro(80)]);
    post.flush(registro(70));
    expect(diario.lancamentos()[0].id).toBe(80); expect(diario.carregando()).toBeFalse();
  });
});
