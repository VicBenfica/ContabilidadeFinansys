import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { EmpresaAtivaService } from '../../shared/services/empresa-ativa.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { LancamentosService } from '../../shared/services/lancamentos.service';
import { RelatoriosService } from '../../shared/services/relatorios.service';
import { Home } from './home';

describe('Home: navega??o de compra e venda', () => {
  it('bloqueia sem empresa e habilita os links ao selecionar uma empresa', () => {
    const empresaAtual = signal<{ id: number } | null>(null);
    TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]),
        { provide: EmpresaAtivaService, useValue: { getEmpresaId: () => empresaAtual()?.id ?? null } },
        { provide: EmpresasService, useValue: { selecionada: signal(null) } },
        { provide: LancamentosService, useValue: { lancamentos: signal([]) } },
        { provide: RelatoriosService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    fixture.detectChanges();
    const tela: HTMLElement = fixture.nativeElement;
    const botoes = tela.querySelectorAll<HTMLButtonElement>('.home-acoes button');
    expect(botoes.length).toBe(2);
    botoes.forEach(botao => { expect(botao.disabled).toBeTrue(); botao.click(); });
    expect(navigate).not.toHaveBeenCalled();
    expect(tela.querySelector('#home-empresa-aviso')?.textContent).toContain('cadastre ou selecione uma empresa');
    expect(tela.querySelector('a[href="/empresas"]')).not.toBeNull();
    expect(tela.querySelector('.home-acoes a[href^="/exportacoes"]')).not.toBeNull();
    empresaAtual.set({ id: 7 }); fixture.detectChanges();
    expect(tela.querySelector('a[href="/estoque/compra"]')).not.toBeNull();
    expect(tela.querySelector('a[href="/estoque/venda"]')).not.toBeNull();
    expect(tela.querySelector('#home-empresa-aviso')).toBeNull();
    empresaAtual.set(null); fixture.detectChanges();
    expect(tela.querySelector('a[href="/estoque/compra"]')).toBeNull();
    expect(tela.querySelector('a[href="/estoque/venda"]')).toBeNull();
  });
});
