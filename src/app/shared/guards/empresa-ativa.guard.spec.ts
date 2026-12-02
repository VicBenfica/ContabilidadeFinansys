import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { EmpresaAtivaService } from '../services/empresa-ativa.service';
import { empresaAtivaGuard } from './empresa-ativa.guard';

@Component({ standalone: true, template: 'Destino' })
class Destino {}

describe('Prote??o das rotas de compra e venda', () => {
  const rotas = routes.find(rota => rota.children)!.children!;
  const empresaAtual = signal<{ id: number } | null>(null);

  beforeEach(() => {
    empresaAtual.set(null);
    TestBed.configureTestingModule({ providers: [
      provideRouter(rotas.map(({ path, canActivate }) => ({ path, canActivate, component: Destino }))),
      { provide: EmpresaAtivaService, useValue: { getEmpresaId: () => empresaAtual()?.id ?? null } },
    ] });
  });

  for (const operacao of ['compra', 'venda']) {
    it(`redireciona acesso direto a ${operacao} sem empresa para estoque`, async () => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(`/estoque/${operacao}`);
      expect(TestBed.inject(Router).url).toBe('/estoque');
    });
    it(`permite acesso direto a ${operacao} com empresa`, async () => {
      empresaAtual.set({ id: 7 });
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(`/estoque/${operacao}`, Destino);
      expect(TestBed.inject(Router).url).toBe(`/estoque/${operacao}`);
    });
  }

  it('mant?m estoque e movimenta??es acess?veis sem empresa', async () => {
    const harness = await RouterTestingHarness.create();
    for (const url of ['/estoque', '/estoque/movimentacoes']) {
      await harness.navigateByUrl(url, Destino);
      expect(TestBed.inject(Router).url).toBe(url);
    }
    expect(rotas.filter(rota => rota.canActivate?.includes(empresaAtivaGuard)).map(rota => rota.path))
      .toEqual(['estoque/compra', 'estoque/venda']);
  });
});
