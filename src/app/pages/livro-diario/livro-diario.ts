import { Component, OnInit, inject, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  LancamentosService,
  LancamentoContabil,
  NaturezaPartida
} from '../../shared/services/lancamentos.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { PlanoContasService, ContaContabil } from '../../shared/services/plano-contas.service';
import { Card } from '../../shared/components/card/card';

interface LinhaNovaPartida {
  id: number;
  natureza: NaturezaPartida;
  conta: string;
  valor: number | null;
}

@Component({
  selector: 'app-livro-diario',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, Card],
  templateUrl: './livro-diario.html',
  styleUrl: './livro-diario.css'
})
export class LivroDiario implements OnInit {
  readonly lancamentosService: LancamentosService = inject(LancamentosService);
  readonly empresas: EmpresasService = inject(EmpresasService);
  readonly planoContas: PlanoContasService = inject(PlanoContasService);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  private readonly router: Router = inject(Router);

  exibirFormulario = false;
  exibirExemplo = false;
  salvando = false;
  erroFiltro = '';
  erroContabilizar = '';

  filtros = {
    inicio: '',
    fim: '',
    exibirEstornos: true
  };

  dataLancamento = new Date().toISOString().slice(0, 10);
  historicoNovo = '';
  private proximoIdLinha = 3;

  partidasNovas: LinhaNovaPartida[] = [
    { id: 1, natureza: 'Débito', conta: '', valor: null },
    { id: 2, natureza: 'Crédito', conta: '', valor: null }
  ];

  constructor() {
    effect(() => {
      const id = this.empresas.selecionada()?.id;
      if (id && this.planoContas.contas().length === 0) {
        this.planoContas.listar(id).subscribe();
      }
    });
  }

  get contasAnaliticas(): ContaContabil[] {
    return this.planoContas.contas().filter((c) => c.tipo === 'Analítica');
  }

  get temMovimentacao(): boolean {
    return this.lancamentosService.lancamentos().length > 0;
  }

  get periodo(): string {
    if (this.filtros.inicio && this.filtros.fim) {
      return `${this.formatarData(this.filtros.inicio)} a ${this.formatarData(this.filtros.fim)}`;
    }
    if (this.filtros.inicio) {
      return `A partir de ${this.formatarData(this.filtros.inicio)}`;
    }
    if (this.filtros.fim) {
      return `Até ${this.formatarData(this.filtros.fim)}`;
    }
    return 'Todos os períodos';
  }

  get lancamentos(): LancamentoContabil[] {
    const todos = this.lancamentosService.lancamentos();
    if (this.filtros.exibirEstornos) {
      return todos;
    }
    return todos.filter((l) => !l.estorno && !l.estornado);
  }

  get debitosCentavos(): number {
    return Math.round(
      this.partidasNovas
        .filter((p) => p.natureza === 'Débito')
        .reduce((acc, p) => acc + (Number(p.valor) || 0), 0) * 100
    );
  }

  get creditosCentavos(): number {
    return Math.round(
      this.partidasNovas
        .filter((p) => p.natureza === 'Crédito')
        .reduce((acc, p) => acc + (Number(p.valor) || 0), 0) * 100
    );
  }

  get diferencaCentavos(): number {
    return Math.abs(this.debitosCentavos - this.creditosCentavos);
  }

  get podeContabilizar(): boolean {
    return (
      !this.salvando &&
      Boolean(this.dataLancamento) &&
      this.historicoNovo.trim().length > 0 &&
      this.debitosCentavos > 0 &&
      this.diferencaCentavos === 0 &&
      this.partidasNovas.every((p) => p.conta.trim().length > 0 && (Number(p.valor) || 0) > 0)
    );
  }

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((params) => {
      this.exibirFormulario = params.get('novo') === '1' || params.get('novo') === 'true';
    });

    const id = this.empresas.selecionada()?.id;
    if (id) {
      if (this.planoContas.contas().length === 0) {
        this.planoContas.listar(id).subscribe();
      }
      this.aplicarFiltros();
    }
  }

  aplicarFiltros(): void {
    this.erroFiltro = '';
    if (this.filtros.inicio && this.filtros.fim && this.filtros.inicio > this.filtros.fim) {
      this.erroFiltro = 'A data inicial não pode ser maior que a data final.';
      return;
    }

    const empresa = this.empresas.selecionada();
    if (!empresa?.id) return;

    this.lancamentosService
      .listar(
        {
          dataInicio: this.filtros.inicio || undefined,
          dataFim: this.filtros.fim || undefined
        },
        empresa.id
      )
      .subscribe({
        error: (err: HttpErrorResponse) => {
          this.erroFiltro = err.error?.mensagem || err.error?.erro || 'Erro ao filtrar lançamentos.';
        }
      });
  }

  adicionarPartida(): void {
    const diffReais = this.diferencaCentavos / 100;
    this.partidasNovas.push({
      id: this.proximoIdLinha++,
      natureza: this.debitosCentavos > this.creditosCentavos ? 'Crédito' : 'Débito',
      conta: '',
      valor: diffReais > 0 ? diffReais : null
    });
  }

  removerPartida(id: number): void {
    if (this.partidasNovas.length > 2) {
      this.partidasNovas = this.partidasNovas.filter((p) => p.id !== id);
    }
  }

  contabilizar(): void {
    this.erroContabilizar = '';

    const empresa = this.empresas.selecionada();
    if (!empresa?.id) {
      this.erroContabilizar = 'Selecione uma empresa ativa antes de contabilizar.';
      return;
    }

    if (this.diferencaCentavos !== 0 || this.debitosCentavos <= 0) {
      this.erroContabilizar = 'Os débitos e créditos devem ser iguais e maiores que zero.';
      return;
    }

    const partidasResolvidas: Array<{ contaCodigo: string; natureza: NaturezaPartida; valor: number }> = [];

    for (const linha of this.partidasNovas) {
      const termo = linha.conta.trim();
      const contaEncontrada = this.planoContas.contas().find(
        (c) =>
          c.codigo.toLowerCase() === termo.toLowerCase() ||
          c.nome.toLowerCase() === termo.toLowerCase() ||
          `${c.codigo} — ${c.nome}`.toLowerCase() === termo.toLowerCase()
      );

      if (!contaEncontrada) {
        this.erroContabilizar = `Conta "${termo}" não encontrada no Plano de Contas. Informe o código exato (ex.: 1.1.01).`;
        return;
      }

      if (contaEncontrada.tipo === 'Sintética') {
        this.erroContabilizar = `A conta ${contaEncontrada.codigo} (${contaEncontrada.nome}) é sintética e não aceita lançamentos.`;
        return;
      }

      partidasResolvidas.push({
        contaCodigo: contaEncontrada.codigo,
        natureza: linha.natureza,
        valor: Number(linha.valor)
      });
    }

    this.salvando = true;

    this.lancamentosService
      .criar(
        {
          data: this.dataLancamento,
          historico: this.historicoNovo,
          partidas: partidasResolvidas
        },
        empresa.id
      )
      .subscribe({
        next: () => {
          this.salvando = false;
          this.historicoNovo = '';
          this.partidasNovas = [
            { id: 1, natureza: 'Débito', conta: '', valor: null },
            { id: 2, natureza: 'Crédito', conta: '', valor: null }
          ];
          this.router.navigate(['/livro-diario'], { queryParams: { novo: null } });
        },
        error: (err: HttpErrorResponse) => {
          this.salvando = false;
          const detalhe = err.error?.detalhes?.[0]?.message;
          this.erroContabilizar =
            detalhe || err.error?.mensagem || err.error?.erro || 'Erro ao contabilizar lançamento.';
        }
      });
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