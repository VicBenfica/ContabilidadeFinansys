import { Component, OnInit, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../shared/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login implements OnInit {
  private readonly authService: AuthService = inject(AuthService);
  private readonly router: Router = inject(Router);

  email = '';
  senha = '';
  mostrarSenha = false;
  carregando = false;
  mensagem = '';

  ngOnInit(): void {
    if (this.authService.getToken()) {
      void this.router.navigate(['/empresas']);
    }
  }

  entrar(form: NgForm): void {
    this.mensagem = '';

    if (form.invalid || !this.email.trim() || !this.senha) {
      form.control.markAllAsTouched();
      return;
    }

    this.carregando = true;
    this.mensagem = 'Autenticando...';

    this.authService.login(this.email.trim(), this.senha).subscribe({
      next: () => {
        this.carregando = false;
        this.mensagem = '';
        void this.router.navigate(['/empresas']);
      },
      error: (err: HttpErrorResponse) => {
        this.carregando = false;
        if (err.status === 401) {
          this.mensagem =
            err.error?.erro ||
            err.error?.message ||
            'Credenciais inválidas. Verifique seu e-mail e senha.';
        } else if (err.status === 0) {
          this.mensagem = 'Não foi possível conectar ao servidor. Tente novamente em instantes.';
        } else {
          this.mensagem = err.error?.erro || err.error?.message || 'Erro ao realizar login.';
        }
      },
      complete: () => {
        this.carregando = false;
      }
    });
  }
}