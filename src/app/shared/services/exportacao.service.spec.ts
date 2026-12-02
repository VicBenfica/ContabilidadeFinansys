import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ExportacaoService } from './exportacao.service';
import { LancamentosService, LancamentoContabil } from './lancamentos.service';
import { RelatoriosService } from './relatorios.service';

describe('ExportacaoService Excel', () => {
  const registros = signal<LancamentoContabil[]>([]);
  let service: ExportacaoService;
  let blob: Blob;
  let link: HTMLAnchorElement;

  beforeEach(() => {
    registros.set([21, 19, 20].map((numero) => ({
      id: numero, numero: String(numero), data: '2026-12-02',
      historico: `Operação sintética ${numero}`, estorno: false, estornado: false,
      valor: 1234.5678, resumo: '',
      partidas: [
        { contaCodigo: '1.01', conta: 'Caixa', natureza: 'Débito', valor: 1234.5678 },
        { contaCodigo: '2.01', conta: 'Obrigações', natureza: 'Crédito', valor: 1000.12 },
        { contaCodigo: '2.02', conta: 'Outras obrigações', natureza: 'Crédito', valor: 234.4478 },
      ],
    })));
    TestBed.configureTestingModule({ providers: [
      ExportacaoService,
      { provide: LancamentosService, useValue: { lancamentos: registros } },
      { provide: RelatoriosService, useValue: {} },
    ] });
    service = TestBed.inject(ExportacaoService);
    spyOn(URL, 'createObjectURL').and.callFake((value) => {
      blob = value as Blob;
      return 'blob:sintetico';
    });
    spyOn(URL, 'revokeObjectURL');
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
      link = this;
    });
  });

  it('gera e reabre XLSX com todos os lançamentos, partidas e valores sem arredondar', async () => {
    const documento = service.gerarDiario(1, '2026-12');
    await service.baixarExcel(documento, 'Empresa sintética', '2026-12');
    const exceljs = await import('exceljs');
    const arquivo = new (exceljs.default ?? exceljs).Workbook();
    await arquivo.xlsx.load(await blob.arrayBuffer());
    const folha = arquivo.worksheets[0];
    expect(folha.rowCount).toBe(12);
    expect(folha.getCell('B1').value).toBe('Empresa sintética');
    expect(folha.getRow(3).values).toEqual([undefined, ...documento.colunas]);
    documento.linhas.forEach((linha, index) => {
      expect(folha.getRow(index + 4).values).toEqual([undefined, ...linha]);
    });
    expect(folha.getCell('A4').value).toBe('#19');
    expect(folha.getCell('A7').value).toBe('#20');
    expect(folha.getCell('A10').value).toBe('#21');
    expect(folha.getCell('B4').value).toBe('02/12/2026');
    expect(folha.getCell('F4').value).toBe(1234.5678);
    expect(folha.getCell('G5').value).toBe(1000.12);
    expect(folha.getCell('G6').value).toBe(234.4478);
    expect(link.download).toBe('relatorio-2026-12.xlsx');
    expect(link.isConnected).toBeFalse();
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  });

  it('retorna documento vazio para período sem lançamentos', () => {
    expect(service.gerarDiario(1, '2026-11').linhas).toEqual([]);
  });

  it('propaga falha de serialização sem iniciar download', async () => {
    const exceljs = await import('exceljs');
    const arquivo = new (exceljs.default ?? exceljs).Workbook();
    spyOn(Object.getPrototypeOf(arquivo.xlsx), 'writeBuffer').and.rejectWith(new Error('Falha sintética'));
    await expectAsync(service.baixarExcel(service.gerarDiario(1, '2026-12'), 'Teste', '2026-12'))
      .toBeRejectedWithError('Falha sintética');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
