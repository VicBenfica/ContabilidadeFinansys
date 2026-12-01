import { OperacaoEstoque } from '../../shared/services/operacao-estoque';
import { CurrencyPipe } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-registrar-compra',
  standalone: true,
  imports: [CurrencyPipe, FormsModule, RouterLink],
  templateUrl: './registrar-compra.html',
  styleUrl: './registrar-compra.css',
})
export class RegistrarCompra extends OperacaoEstoque {
  contabilizarCompra(): void { this.contabilizar(false); }
}
