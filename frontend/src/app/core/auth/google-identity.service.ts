import { Injectable, NgZone, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

/* Minimal typings for Google Identity Services (accounts.google.com/gsi/client). */
interface GoogleCredentialResponse { credential: string }
interface GoogleAccountsId {
  initialize(cfg: { client_id: string; callback: (r: GoogleCredentialResponse) => void; ux_mode?: 'popup' | 'redirect' }): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleAccountsId } } }
}

/** Loads Google Identity Services and renders the official "Sign in with Google" button. */
@Injectable({ providedIn: 'root' })
export class GoogleIdentityService {
  private zone = inject(NgZone);
  private loading?: Promise<void>;

  get enabled(): boolean {
    return !!environment.googleClientId;
  }

  async renderButton(host: HTMLElement, onCredential: (idToken: string) => void): Promise<void> {
    if (!this.enabled) return;
    await this.load();
    const g = window.google!.accounts.id;
    g.initialize({
      client_id: environment.googleClientId,
      ux_mode: 'popup',
      callback: r => this.zone.run(() => onCredential(r.credential)),
    });
    g.renderButton(host, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: 320, locale: 'ru' });
  }

  private load(): Promise<void> {
    this.loading ??= new Promise((resolve, reject) => {
      if (window.google?.accounts) return resolve();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Google Identity Services failed to load'));
      document.head.appendChild(s);
    });
    return this.loading;
  }
}
