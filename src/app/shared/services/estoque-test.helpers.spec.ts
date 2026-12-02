import { signal, Type } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import pt from '@angular/common/locales/pt';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject } from 'rxjs';
import { EmpresaAtivaService } from './empresa-ativa.service';
import { EstoqueService, ProdutoEstoque, MovimentacaoEstoque } from './estoque.service';
import { PlanoContasService } from './plano-contas.service';
import { OperacaoEstoque } from './operacao-estoque';

export const produtoTeste: ProdutoEstoque = { id: 3, empresaId: 7, codigo: 'P1', nome: 'Produto real', unidade: 'UN', quantidadeAtual: 6, custoMedio: 10, valorTotalEstoque: 60, criadoEm: '' };
export const movimentoTeste: MovimentacaoEstoque = { id: 12, empresaId: 7, produtoId: 3, produtoCodigo: 'P1', produtoNome: 'Produto real', lancamentoId: 99, tipo: 'SAIDA', saldoQuantidadeApos: 2, saldoValorTotalApos: 20, data: '2026-12-01', quantidade: 4, custoUnitario: 10, valorTotal: 40, precoVendaUnitario: 20, valorVendaTotal: 80, documento: null, observacao: null, criadoEm: '' };

export function prepararEstoque<T>(component: Type<T>) {
  registerLocaleData(pt);
  const empresaAtual = signal<{ id: number } | null>({ id: 7 });
  const resposta = new Subject<MovimentacaoEstoque>();
  const cadastro = new Subject<ProdutoEstoque>();
  const estoque = {
    produtos: signal([produtoTeste]), movimentacoes: signal([movimentoTeste]),
    carregando: signal(false), erro: signal(''), aviso: signal(''),
    atualizar: jasmine.createSpy('atualizar'),
    registrarEntrada: jasmine.createSpy('registrarEntrada').and.returnValue(resposta),
    registrarSaida: jasmine.createSpy('registrarSaida').and.returnValue(resposta),
    criarProduto: jasmine.createSpy('criarProduto').and.returnValue(cadastro)
  };
  const contas = ['1', '2', '3', '4'].map(codigo => ({ codigo, nome: `Conta ${codigo}`, tipo: 'Analítica' }));
  const plano = { listar: jasmine.createSpy('listar').and.returnValue(of([...contas, { codigo: 'S', tipo: 'Sintética' }])) };
  TestBed.configureTestingModule({ imports: [component], providers: [provideRouter([]),
    { provide: EstoqueService, useValue: estoque },
    { provide: EmpresaAtivaService, useValue: { empresaAtual, getEmpresaId: () => empresaAtual()?.id ?? null } },
    { provide: PlanoContasService, useValue: plano }
  ] });
  const fixture = TestBed.createComponent(component);
  const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, estoque, empresaAtual, resposta, cadastro, navigate, plano };
}

export function testarOperacao<T extends OperacaoEstoque>(tipo: Type<T>, venda: boolean) {
  describe(tipo.name, () => {
    let ctx: ReturnType<typeof prepararEstoque<T>>;
    beforeEach(() => {
      ctx = prepararEstoque(tipo);
      const c = ctx.component;
      c.produtoId.set('3'); c.data.set('2026-12-01'); c.quantidade.set(2); c.historico.set('Operação');
      c.aoAlterarValorTotal(40); c.contaEstoque.set('1'); c.contaContrapartida.set('2'); c.contaCmv.set('3'); c.contaReceita.set('4');
    });
    it('envia uma única operação com preço unitário, contas e empresa reais', () => {
      const c = ctx.component;
      c.contabilizar(venda); c.contabilizar(venda);
      const spy = venda ? ctx.estoque.registrarSaida : ctx.estoque.registrarEntrada;
      expect(spy).toHaveBeenCalledTimes(1);
      const [payload, id] = spy.calls.mostRecent().args;
      expect(id).toBe(7); expect(payload.produtoId).toBe(3); expect(payload.observacao).toBe('Operação');
      expect(payload.contaEstoqueCodigo).toBe('1');
      expect(venda ? payload.precoVendaUnitario : payload.custoUnitario).toBe(20);
      expect(venda ? payload.contaRecebimentoCodigo : payload.contaContrapartidaCodigo).toBe('2');
      ctx.fixture.detectChanges();
      expect(ctx.fixture.nativeElement.querySelector('button[type=submit]').disabled).toBeTrue();
      ctx.resposta.next(movimentoTeste); ctx.resposta.complete();
      expect(ctx.navigate).toHaveBeenCalledWith('/estoque');
      c.contabilizar(venda); expect(spy).toHaveBeenCalledTimes(1);
    });
    it('exibe 422, preserva formulário e libera envio sem navegar', () => {
      ctx.component.contabilizar(venda);
      ctx.resposta.error(new HttpErrorResponse({ status: 422, error: { mensagem: 'Saldo insuficiente atualizado' } }));
      ctx.fixture.detectChanges();
      expect(ctx.fixture.nativeElement.textContent).toContain('Saldo insuficiente atualizado');
      expect(ctx.component.quantidade()).toBe(2); expect(ctx.component.enviando()).toBeFalse(); expect(ctx.navigate).not.toHaveBeenCalled();
    });
    for (const [total, quantidade, esperado] of [
      [10, 3, 1000], [0.01, 3, 1], [0.29, 3, 29], [100.01, 6, 10001], [1, 0.3, 100]
    ]) {
      it(`preserva ${esperado} centavos com total ${total} e quantidade ${quantidade}`, () => {
        ctx.component.quantidade.set(quantidade);
        ctx.component.aoAlterarValorTotal(total);
        ctx.component.contabilizar(venda);
        const spy = venda ? ctx.estoque.registrarSaida : ctx.estoque.registrarEntrada;
        expect(spy).toHaveBeenCalledTimes(1);
        // Inclui a serialização HTTP e os dois arredondamentos reais do backend.
        const payload = JSON.parse(JSON.stringify(spy.calls.mostRecent().args[0]));
        const unitario = venda ? payload.precoVendaUnitario : payload.custoUnitario;
        const totalBackend = Math.round(payload.quantidade * unitario * 100) / 100;
        expect(totalBackend).toBe(esperado / 100);
        expect(Math.round(totalBackend * 100)).toBe(esperado);
        expect(ctx.component.partidasFechadas()).toBeTrue();
      });
    }
    it('rejeita frações de centavo no total e na distribuição', () => {
      ctx.component.aoAlterarValorTotal(1.005); ctx.component.contabilizar(venda);
      expect(ctx.component.partidasFechadas()).toBeFalse();
      ctx.component.aoAlterarValorTotal(1); ctx.component.valorAVista.set(1.001);
      ctx.component.contabilizar(venda);
      expect(ctx.component.partidasFechadas()).toBeFalse();
      expect(ctx.estoque.registrarEntrada).not.toHaveBeenCalled();
      expect(ctx.estoque.registrarSaida).not.toHaveBeenCalled();
    });
    it('rejeita preço unitário não finito e total fora da precisão segura', () => {
      ctx.component.quantidade.set(Number.MIN_VALUE);
      ctx.component.contabilizar(venda);
      ctx.component.quantidade.set(3);
      ctx.component.aoAlterarValorTotal(Number.MAX_SAFE_INTEGER);
      ctx.component.contabilizar(venda);
      expect(ctx.estoque.registrarEntrada).not.toHaveBeenCalled();
      expect(ctx.estoque.registrarSaida).not.toHaveBeenCalled();
    });
    it('bloqueia pagamentos mistos, contas inválidas e valores não finitos', () => {
      const c = ctx.component;
      c.valorAVista.set(20); c.valorCurtoPrazo.set(20); c.contabilizar(venda);
      expect(c.erroValidacao).toContain('mistos');
      c.aoAlterarValorTotal(40); c.contaEstoque.set('S'); c.contabilizar(venda);
      expect(c.erroValidacao).toContain('analíticas');
      c.contaEstoque.set('1'); c.quantidade.set(NaN); c.contabilizar(venda);
      expect(ctx.estoque.registrarEntrada).not.toHaveBeenCalled(); expect(ctx.estoque.registrarSaida).not.toHaveBeenCalled();
    });
    it('limpa produto e contas quando a empresa muda e ignora navegação tardia', () => {
      ctx.component.contabilizar(venda); ctx.empresaAtual.set({ id: 8 }); ctx.fixture.detectChanges();
      expect(ctx.component.produtoId()).toBe(''); expect(ctx.component.contaEstoque()).toBe('');
      expect(ctx.plano.listar).toHaveBeenCalledWith(8);
      ctx.resposta.next(movimentoTeste); ctx.resposta.complete(); expect(ctx.navigate).not.toHaveBeenCalled();
    });
    it('não envia sem empresa ativa', () => {
      ctx.empresaAtual.set(null); ctx.fixture.detectChanges(); ctx.component.contabilizar(venda);
      expect(ctx.estoque.registrarEntrada).not.toHaveBeenCalled(); expect(ctx.estoque.registrarSaida).not.toHaveBeenCalled();
    });
    it('não navega depois que o usuário sai do formulário', () => {
      ctx.component.contabilizar(venda); ctx.fixture.destroy();
      ctx.resposta.next(movimentoTeste); ctx.resposta.complete();
      expect(ctx.navigate).not.toHaveBeenCalled();
    });
    it('rejeita data inexistente e troca de empresa antes da atualização da tela', () => {
      ctx.component.data.set('2026-02-30'); ctx.component.contabilizar(venda);
      expect(ctx.component.erroValidacao).toContain('válidos');
      ctx.component.data.set('2026-12-01'); ctx.empresaAtual.set({ id: 8 }); ctx.component.contabilizar(venda);
      expect(ctx.estoque.registrarEntrada).not.toHaveBeenCalled(); expect(ctx.estoque.registrarSaida).not.toHaveBeenCalled();
    });
    if (venda) it('calcula prévia de CMV e bloqueia saída acima do saldo', () => {
      expect(ctx.component.cmvCalculado()).toBe(20);
      ctx.component.quantidade.set(7); ctx.component.contabilizar(true);
      expect(ctx.component.erroValidacao).toContain('Saldo insuficiente'); expect(ctx.estoque.registrarSaida).not.toHaveBeenCalled();
    });
  });
}
