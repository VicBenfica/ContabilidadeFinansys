import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { LancamentosService, LancamentoContabil } from '../../shared/services/lancamentos.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { Card } from '../../shared/components/card/card';

@Component({
  selector: 'app-estorno-lancamento',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, Card],
  templateUrl: './estorno-lancamento.html',
  styleUrls: ['../livro-diario/livro-diario.css', './estorno-lancamento.css']
})
export class EstornoLancamento implements OnInit {
  private readonly lancamentosService: LancamentosService = inject(LancamentosService);
  readonly empresas: EmpresasService = inject(EmpresasService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  original: LancamentoContabil | null = null;
  estorno: LancamentoContabil | null = null;

  dataEstorno = new Date().toISOString().slice(0, 10);
  motivo = '';
  erro = '';
  erroFiltro = '';

  filtros = {
    inicio: '',
    fim: '',
    exibirEstornos: true
  };

  get registros(): LancamentoContabil[] {
    const lista = [this.original, this.estorno].filter(
      (item): item is LancamentoContabil => item !== null
    );
    return lista.filter((item) => {
      if (this.filtros.inicio && item.data < this.filtros.inicio) return false;
      if (this.filtros.fim && item.data > this.filtros.fim) return false;
      if (!this.filtros.exibirEstornos && item.estorno) return false;
      return true;
    });
  }

  ngOnInit(): void {
    const empresa = this.empresas.selecionada();
    const numeroParam =
      this.route.snapshot.paramMap.get('numero') ||
      this.route.snapshot.paramMap.get('id') ||
      '';

    if (!empresa?.id || !numeroParam) return;

    const emCache = this.lancamentosService
      .lancamentos()
      .find((l) => l.numero === numeroParam || String(l.id) === numeroParam);

    if (emCache) {
      this.original = emCache;
    }

    const idConsulta = emCache?.id ?? Number(numeroParam);
    if (!Number.isNaN(idConsulta)) {
      this.lancamentosService.buscarPorId(idConsulta, empresa.id).subscribe({
        next: (detalhe) => {
          this.original = detalhe;
        }
      });
    }
  }

  confirmar(): void {
    this.erro = '';
    const empresa = this.empresas.selecionada();

    if (!empresa?.id || !this.original) {
      this.erro = 'Lançamento original não encontrado.';
      return;
    }

    if (!this.dataEstorno || !this.motivo.trim()) {
      this.erro = 'Informe a data e o motivo do estorno.';
      return;
    }

    this.lancamentosService
      .estornar(this.original, this.dataEstorno, this.motivo, empresa.id)
      .subscribe({
        next: (novoEstorno) => {
          this.estorno = novoEstorno;
          if (this.original) {
            this.original = { ...this.original, estornado: true };
          }
        },
        error: (err: HttpErrorResponse) => {
          const detalhe = err.error?.detalhes?.[0]?.message;
          this.erro =
            detalhe || err.error?.mensagem || err.error?.erro || 'Erro ao registrar estorno.';
        }
      });
  }

  aplicarFiltros(): void {
    this.erroFiltro = '';
    if (this.filtros.inicio && this.filtros.fim && this.filtros.inicio > this.filtros.fim) {
      this.erroFiltro = 'A data inicial não pode ser maior que a data final.';
    }
  }

  formatarValor(valor: number): string {
    return (Number(valor) || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  }
}