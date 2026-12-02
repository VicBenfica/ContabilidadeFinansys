import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { Exportacoes } from './exportacoes';
import { ExportacaoService } from '../../shared/services/exportacao.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { PlanoContasService } from '../../shared/services/plano-contas.service';
import { LancamentosService } from '../../shared/services/lancamentos.service';
import { ArquivoProntoService } from '../../shared/services/arquivo-pronto.service';

describe('Exportacoes', () => {
  let component: Exportacoes;
  const documento = { titulo: 'Livro Diário', colunas: ['Débito', 'Crédito'], linhas: [[10.25, 10.25]] };
  let exportacao: jasmine.SpyObj<ExportacaoService>;
  let pronto: jasmine.SpyObj<ArquivoProntoService>;
  let router: { url: string };

  beforeEach(() => {
    exportacao = jasmine.createSpyObj('ExportacaoService', ['gerarDiario', 'baixarExcel']);
    exportacao.gerarDiario.and.returnValue(documento);
    exportacao.baixarExcel.and.resolveTo();
    pronto = jasmine.createSpyObj('ArquivoProntoService', ['abrir']);
    pronto.abrir.and.resolveTo(true);
    router = { url: '/livro-diario/exportar' };
    const params = convertToParamMap({});
    TestBed.configureTestingModule({ providers: [
      { provide: ActivatedRoute, useValue: { queryParamMap: of(params), snapshot: { queryParamMap: params } } },
      { provide: Router, useValue: router },
      { provide: ExportacaoService, useValue: exportacao },
      { provide: ArquivoProntoService, useValue: pronto },
      { provide: EmpresasService, useValue: { selecionada: signal({ id: 1, nomeFantasia: 'Sintética' }) } },
      { provide: PlanoContasService, useValue: { contas: signal([{ codigo: '1', nome: 'Caixa', grupo: 'Ativo', subgrupo: '', tipo: 'Analítica' }]) } },
      { provide: LancamentosService, useValue: { lancamentos: signal([{}]), carregando: signal(false) } },
    ] });
    component = TestBed.runInInjectionContext(() => new Exportacoes());
    component.mes = '2026-12';
    component.formato = 'xlsx';
  });

  it('gera Excel e confirma o arquivo', async () => {
    await component.gerarArquivo();
    expect(exportacao.baixarExcel).toHaveBeenCalledWith(documento, 'Sintética', '2026-12', undefined);
    expect(pronto.abrir).toHaveBeenCalledWith('Livro Diário', 'Excel (.xlsx)', '/livro-diario');
    expect(component.gerando).toBeFalse();
    expect(component.erroExportacao).toBe('');
  });

  it('informa falha e permite nova tentativa', async () => {
    spyOn(console, 'error');
    exportacao.baixarExcel.and.rejectWith(new Error('Falha sintética'));
    await component.gerarArquivo();
    expect(component.erroExportacao).toBe('Não foi possível gerar o Excel. Tente novamente.');
    expect(component.gerando).toBeFalse();
    expect(pronto.abrir).not.toHaveBeenCalled();
    exportacao.baixarExcel.and.resolveTo();
    await component.gerarArquivo();
    expect(component.erroExportacao).toBe('');
  });

  it('não inicia exportação sem registros', async () => {
    exportacao.gerarDiario.and.returnValue({ ...documento, linhas: [] });
    await component.gerarArquivo();
    expect(exportacao.baixarExcel).not.toHaveBeenCalled();
    expect(pronto.abrir).not.toHaveBeenCalled();
  });

  it('preserva impressão PDF', async () => {
    component.formato = 'pdf';
    spyOn(window, 'print');
    await component.gerarArquivo();
    expect(window.print).toHaveBeenCalled();
    expect(exportacao.baixarExcel).not.toHaveBeenCalled();
  });

  it('preserva download CSV do plano de contas', async () => {
    router.url = '/plano-contas/exportar';
    let blob: Blob | undefined;
    spyOn(URL, 'createObjectURL').and.callFake((value) => { blob = value as Blob; return 'blob:teste'; });
    spyOn(URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click');
    await component.gerarArquivo();
    expect(await blob!.text()).toContain('"1";"Caixa";"Ativo";"";"Analítica"');
    expect(pronto.abrir).toHaveBeenCalledWith('Plano de Contas', 'CSV', '/plano-contas');
    expect(exportacao.baixarExcel).not.toHaveBeenCalled();
  });
});
