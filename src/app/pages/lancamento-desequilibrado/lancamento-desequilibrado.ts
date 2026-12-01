import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';

export interface ItemPartidaValidacao {
  id: number;
  natureza: 'Débito' | 'Crédito';
  codigoConta: string;
  nomeConta: string;
  valor: number;
}

@Component({
  selector: 'app-lancamento-desequilibrado',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './lancamento-desequilibrado.html',
  styleUrl: './lancamento-desequilibrado.css'
})
export class LancamentoDesequilibrado {
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  readonly partidas = signal<ItemPartidaValidacao[]>([
    {
      id: 1,
      natureza: 'Débito',
      codigoConta: '5.1.01',
      nomeConta: 'Despesas Operacionais',
      valor: Number(this.route.snapshot.queryParamMap.get('debito')) || 150
    },
    {
      id: 2,
      natureza: 'Crédito',
      codigoConta: '1.1.01',
      nomeConta: 'Caixa Geral',
      valor: Number(this.route.snapshot.queryParamMap.get('credito')) || 100
    }
  ]);

  readonly totalDebitos = computed(() =>
    this.partidas()
      .filter((p) => p.natureza === 'Débito')
      .reduce((acc, p) => acc + p.valor, 0)
  );

  readonly totalCreditos = computed(() =>
    this.partidas()
      .filter((p) => p.natureza === 'Crédito')
      .reduce((acc, p) => acc + p.valor, 0)
  );

  readonly diferenca = computed(() =>
    Math.abs(this.totalDebitos() - this.totalCreditos())
  );

  readonly isDesequilibrado = computed(() =>
    this.totalDebitos() <= 0 || this.diferenca() >= 0.01
  );
}