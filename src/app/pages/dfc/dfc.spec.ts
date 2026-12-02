import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Dfc } from './dfc';
import { EmpresasService } from '../../shared/services/empresas.service';
import { ExportacaoService } from '../../shared/services/exportacao.service';
import { LancamentosService, LancamentoContabil } from '../../shared/services/lancamentos.service';
import { ContaContabil, PlanoContasService } from '../../shared/services/plano-contas.service';

describe('Dfc - classificação das atividades', () => {
  let component: Dfc;
  const lancamentos = signal<LancamentoContabil[]>([]);
  const contas = signal<ContaContabil[]>([]);

  function conta(codigo: string, grupo: string): ContaContabil {
    return { codigo, grupo, nome: codigo, subgrupo: '', tipo: 'Analítica',
      natureza: 'Credora', saldoInicial: 0 };
  }

  function movimento(codigo: string, nome: string, entrada = true): LancamentoContabil {
    return {
      id: 21, numero: '21', data: '2026-12-02', historico: 'QA-021226 venda',
      estorno: false, estornado: false, valor: 120, resumo: '',
      partidas: [
        { contaCodigo: '1.1.01.001', conta: 'Caixa Geral', natureza: entrada ? 'Débito' : 'Crédito', valor: 120 },
        { contaCodigo: codigo, conta: nome, natureza: entrada ? 'Crédito' : 'Débito', valor: 120 },
      ],
    };
  }

  beforeEach(() => {
    lancamentos.set([]);
    contas.set([]);
    TestBed.configureTestingModule({
      providers: [
        { provide: LancamentosService, useValue: { lancamentos } },
        { provide: PlanoContasService, useValue: { contas } },
        { provide: EmpresasService, useValue: { selecionada: signal(null) } },
        { provide: ExportacaoService, useValue: {} },
        { provide: Router, useValue: {} },
      ],
    });
    component = TestBed.runInInjectionContext(() => new Dfc());
    component.filtrosAplicados.set({ dataInicial: '2026-12-01', dataFinal: '2026-12-31' });
  });

  it('classifica recebimento de venda com receita de código 3 como operacional sem alterar o lançamento', () => {
    contas.set([conta('3.1.01', 'Receitas')]);
    const venda = movimento('3.1.01', 'Receita Bruta de Vendas');
    const original = JSON.stringify(venda);
    lancamentos.set([venda]);
    expect(component.movimentos()).toContain({ id: '21', grupo: 'Operacional', movimento: venda.historico, valor: 120 });
    expect(component.variacaoLiquida()).toBe(120);
    expect(component.caixaFim()).toBe(120);
    expect(JSON.stringify(venda)).toBe(original);
  });

  for (const entrada of [true, false]) {
    it(`preserva investimento na ${entrada ? 'venda' : 'compra'} de imobilizado`, () => {
      contas.set([conta('1.2.03.001', 'Ativo')]);
      lancamentos.set([movimento('1.2.03.001', 'Máquinas', entrada)]);
      expect(component.movimentos().find((m) => m.id === '21')?.grupo).toBe('Investimento');
      expect(component.variacaoLiquida()).toBe(entrada ? 120 : -120);
    });

    for (const codigo of ['3.1.01', '2.3.01']) {
      it(`preserva financiamento por capital ${codigo} com ${entrada ? 'aporte' : 'devolução'}`, () => {
        contas.set([conta(codigo, 'Patrimônio Líquido')]);
        lancamentos.set([movimento(codigo, 'Capital Social', entrada)]);
        expect(component.movimentos().find((m) => m.id === '21')?.grupo).toBe('Financiamento');
        expect(component.variacaoLiquida()).toBe(entrada ? 120 : -120);
      });
    }
  }

  it('recalcula a classificação quando o plano de contas termina de carregar', () => {
    lancamentos.set([movimento('3.1.01', 'Receita Bruta de Vendas')]);
    expect(component.movimentos().find((m) => m.id === '21')?.grupo).toBe('Financiamento');
    contas.set([conta('3.1.01', 'Receitas')]);
    expect(component.movimentos().find((m) => m.id === '21')?.grupo).toBe('Operacional');
  });
});
