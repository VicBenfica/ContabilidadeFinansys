import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Card } from '../../shared/components/card/card';
import { EmpresasService } from '../../shared/services/empresas.service';
import { LancamentosService } from '../../shared/services/lancamentos.service';
import {
  ContaContabil,
  PlanoContasService,
} from '../../shared/services/plano-contas.service';

export interface LinhaBalanceteInicial {
  id: number;
  codigo: string;
  nome: string;
  debito: number | null;
  credito: number | null;
}

@Component({
  selector: 'app-balancete-inicial',
  standalone: true,
  imports: [Card, CurrencyPipe, FormsModule, RouterLink],
  templateUrl: './balancete-inicial.html',
  styleUrl: './balancete-inicial.css',
})
export class BalanceteInicial {
  private readonly planoService = inject(PlanoContasService);
  private readonly empresasService = inject(EmpresasService);
  private readonly lancamentosService = inject(LancamentosService);
  private readonly router = inject(Router);

  private proximoId = 3;
  salvando = false;

  readonly contasPatrimoniais = computed<ContaContabil[]>(() =>
    this.planoService
      .contas()
      .filter(
        (c) =>
          c.tipo === 'Analítica' &&
          (c.grupo === 'Ativo' ||
            c.grupo === 'Passivo' ||
            c.grupo === 'Patrimônio Líquido'),
      ),
  );

  dataAbertura = new Date().toISOString().slice(0, 10);
  historico = 'Saldos de abertura';
  mensagemFeedback = '';

  readonly linhas = signal<LinhaBalanceteInicial[]>([]);

  constructor() {
    effect(() => {
      const id = this.empresasService.selecionada()?.id;
      if (id && this.planoService.contas().length === 0) {
        this.planoService.listar(id).subscribe();
      }
    });

    effect(() => {
      const contas = this.contasPatrimoniais();
      if (contas.length >= 2 && this.linhas().length === 0) {
        const caixa = contas.find((c) => c.grupo === 'Ativo') ?? contas[0];
        const capital =
          contas.find((c) => c.grupo === 'Patrimônio Líquido') ?? contas[1];
        this.linhas.set([
          { id: 1, codigo: caixa.codigo, nome: caixa.nome, debito: null, credito: null },
          { id: 2, codigo: capital.codigo, nome: capital.nome, debito: null, credito: null },
        ]);
      }
    });
  }

  readonly totalDebitos = computed(() =>
    this.linhas().reduce((acc, item) => acc + (Number(item.debito) || 0), 0),
  );

  readonly totalCreditos = computed(() =>
    this.linhas().reduce((acc, item) => acc + (Number(item.credito) || 0), 0),
  );

  readonly diferenca = computed(() =>
    Math.abs(this.totalDebitos() - this.totalCreditos()),
  );

  readonly equilibrado = computed(
    () =>
      !this.salvando &&
      this.linhas().length >= 2 &&
      this.totalDebitos() > 0 &&
      this.diferenca() < 0.005,
  );

  adicionarConta(): void {
    const usadas = new Set(this.linhas().map((l) => l.codigo));
    const proximaConta =
      this.contasPatrimoniais().find((c) => !usadas.has(c.codigo)) ??
      this.contasPatrimoniais()[0];

    if (!proximaConta) return;

    this.linhas.update((atual) => [
      ...atual,
      {
        id: this.proximoId++,
        codigo: proximaConta.codigo,
        nome: proximaConta.nome,
        debito: null,
        credito: null,
      },
    ]);
  }

  removerLinha(id: number): void {
    this.linhas.update((atual) => atual.filter((item) => item.id !== id));
  }

  aoTrocarConta(id: number, novoCodigo: string): void {
    const conta = this.contasPatrimoniais().find((c) => c.codigo === novoCodigo);
    if (!conta) return;

    this.linhas.update((atual) =>
      atual.map((item) =>
        item.id === id
          ? { ...item, codigo: conta.codigo, nome: conta.nome }
          : item,
      ),
    );
  }

  aoAlterarDebito(id: number, valor: string): void {
    const numero = valor === '' ? null : Math.max(0, Number(valor));
    this.linhas.update((atual) =>
      atual.map((item) =>
        item.id === id
          ? {
              ...item,
              debito: numero,
              credito: numero && numero > 0 ? null : item.credito,
            }
          : item,
      ),
    );
  }

  aoAlterarCredito(id: number, valor: string): void {
    const numero = valor === '' ? null : Math.max(0, Number(valor));
    this.linhas.update((atual) =>
      atual.map((item) =>
        item.id === id
          ? {
              ...item,
              credito: numero,
              debito: numero && numero > 0 ? null : item.debito,
            }
          : item,
      ),
    );
  }

  contabilizarAbertura(): void {
    const empresa = this.empresasService.selecionada();
    if (!empresa?.id || !this.equilibrado() || !this.dataAbertura || !this.historico.trim()) {
      return;
    }

    const partidas = this.linhas()
      .filter((l) => (l.debito ?? 0) > 0 || (l.credito ?? 0) > 0)
      .map((l) => ({
        contaCodigo: l.codigo,
        tipo: (l.debito ?? 0) > 0 ? 'DEBITO' : 'CREDITO',
        valor: Number((l.debito ?? l.credito ?? 0).toFixed(2)),
      }));

    this.salvando = true;
    this.lancamentosService
      .criar(
        {
          data: this.dataAbertura,
          historico: this.historico.trim(),
          documento: 'ABERTURA',
          partidas,
        },
        empresa.id,
      )
      .subscribe({
        next: () => {
          this.salvando = false;
          this.mensagemFeedback = 'Abertura contabilizada com sucesso!';
          void this.router.navigate(['/livro-diario']);
        },
        error: (err: HttpErrorResponse) => {
          this.salvando = false;
          this.mensagemFeedback =
            err.error?.mensagem || err.error?.erro || 'Erro ao contabilizar abertura.';
        },
      });
  }
}