import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { FooterComponent } from './shared/components/footer.component';
import { HeaderComponent } from './shared/components/header.component';
import { ToastsComponent } from './shared/components/ui.components';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, HeaderComponent, FooterComponent, ToastsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-header />
    <main class="main"><router-outlet /></main>
    <app-footer />
    <app-toasts />
  `,
  styles: [':host{display:flex;flex-direction:column;min-height:100vh} .main{flex:1}'],
})
export class AppComponent {}
