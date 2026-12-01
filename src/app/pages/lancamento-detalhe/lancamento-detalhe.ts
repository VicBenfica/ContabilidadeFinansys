import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { LancamentosService, LancamentoContabil } from '../../shared/services/lancamentos.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { Card } from '../../shared/components/card/card';

@Component({
  selector: 'app-lancamento-detalhe',
  standalone: true,
  imports: [CommonModule, RouterLink, Card],
  templateUrl: './lancamento-detalhe.html',
  styleUrl: './lancamento-detalhe.css'
})
export class LancamentoDetalhe implements OnInit {
  private readonly lancamentosService: LancamentosService = inject(LancamentosService);
  readonly empresas: EmpresasService = inject(EmpresasService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  numeroDetalhe = '';
  lancamentoDetalhe: LancamentoContabil | null = null;

  ngOnInit(): void {
    const empresaId = this.empresas.selecionada()?.id;
    this.numeroDetalhe =
      this.route.snapshot.paramMap.get('numero') ||
      this.route.snapshot.paramMap.get('id') ||
      '';

    if (!empresaId || !this.numeroDetalhe) return;

    const emCache = this.lancamentosService
      .lancamentos()
      .find((l) => l.numero === this.numeroDetalhe || String(l.id) === this.numeroDetalhe);

    if (emCache) {
      this.lancamentoDetalhe = emCache;
    }

    const idConsulta = emCache?.id ?? Number(this.numeroDetalhe);
    if (!Number.isNaN(idConsulta)) {
      this.lancamentosService.buscarPorId(idConsulta, empresaId).subscribe({
        next: (detalhe) => {
          this.lancamentoDetalhe = detalhe;
        },
        error: (_err: HttpErrorResponse) => {}
      });
    }
  }

  resumoDetalhe(lancamento: LancamentoContabil): {
    venda: boolean;
    valorVenda: number;
    custoMercadoria: number;
    debitos: number;
    creditos: number;
    diferenca: number;
  } {
    const debitos = Number(
      lancamento.partidas
        .filter((p) => p.natureza === 'Débito')
        .reduce((acc, p) => acc + p.valor, 0)
        .toFixed(2)
    );
    const creditos = Number(
      lancamento.partidas
        .filter((p) => p.natureza === 'Crédito')
        .reduce((acc, p) => acc + p.valor, 0)
        .toFixed(2)
    );
    const diferenca = Number(Math.abs(debitos - creditos).toFixed(2));
    const isVenda =
      lancamento.historico.toLowerCase().includes('venda') && lancamento.partidas.length >= 4;

    return {
      venda: isVenda,
      valorVenda: lancamento.partidas[0]?.valor ?? debitos,
      custoMercadoria: lancamento.partidas[2]?.valor ?? 0,
      debitos,
      creditos,
      diferenca
    };
  }

  formatarData(iso: string): string {
    if (!iso) return '—';
    const [ano, mes, dia] = iso.slice(0, 10).split('-');
    return dia && mes && ano ? `${dia}/${mes}/${ano}` : iso;
  }

  formatarValor(valor: number): string {
    return (Number(valor) || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  }
}