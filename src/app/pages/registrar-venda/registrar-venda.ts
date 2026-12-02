import { OperacaoEstoque } from '../../shared/services/operacao-estoque';
import { CurrencyPipe } from '@angular/common';
import { Component, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-registrar-venda',
  standalone: true,
  imports: [CurrencyPipe, FormsModule, RouterLink],
  templateUrl: './registrar-venda.html',
  styleUrl: './registrar-venda.css',
})
export class RegistrarVenda extends OperacaoEstoque {
  readonly podeContabilizar = computed(() =>
    !this.enviando() && !this.concluido() && !this.validarOperacao(true)
  );

  contabilizarVenda(): void { this.contabilizar(true); }
}
