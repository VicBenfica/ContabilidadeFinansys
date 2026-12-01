import { Component, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../shared/services/auth.service';

@Component({
  selector: 'app-cadastro',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './cadastro.html',
  styleUrl: './cadastro.css'
})
export class Cadastro {
  private readonly authService: AuthService = inject(AuthService);
  private readonly router: Router = inject(Router);

  nome = '';
  email = '';
  senha = '';
  confirmacao = '';
  mostrarSenha = false;
  mostrarConfirmacao = false;
  carregando = false;
  mensagem = '';

  get senhasDiferentes(): boolean {
    return !!this.confirmacao && this.senha !== this.confirmacao;
  }

  continuar(form: NgForm): void {
    this.mensagem = '';

    if (form.invalid || !this.nome.trim() || this.senhasDiferentes) {
      form.control.markAllAsTouched();
      return;
    }

    this.carregando = true;
    this.mensagem = 'Criando sua conta...';

    this.authService
      .registrar({
        nome: this.nome.trim(),
        email: this.email.trim(),
        senha: this.senha
      })
      .subscribe({
        next: () => {
          this.carregando = false;
          this.mensagem = 'Conta criada com sucesso! Redirecionando para o login...';
          setTimeout(() => this.router.navigate(['/login']), 1500);
        },
        error: (err: HttpErrorResponse) => {
          this.carregando = false;
          if (err.status === 422) {
            this.mensagem = err.error?.erro || 'Este e-mail já está cadastrado ou os dados são inválidos.';
          } else if (err.status === 0) {
            this.mensagem = 'Não foi possível conectar ao servidor. Tente novamente em instantes.';
          } else {
            this.mensagem = err.error?.erro || 'Não foi possível concluir o cadastro.';
          }
        }
      });
  }
}