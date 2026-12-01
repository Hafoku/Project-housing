import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { COUNTRY_NAME } from '../../core/utils/labels';

/** Simplified vector flags (Windows does not render emoji flags). */
type FlagDef = { dir: 'h' | 'v'; colors: string[]; extra?: string };
const FLAGS: Record<string, FlagDef> = {
  IT: { dir: 'v', colors: ['#1e9b4b', '#ffffff', '#d7262f'] },
  FR: { dir: 'v', colors: ['#2453a8', '#ffffff', '#e1303b'] },
  RU: { dir: 'h', colors: ['#ffffff', '#2a5bd7', '#d52b1e'] },
  UA: { dir: 'h', colors: ['#2f6fdb', '#ffd43b'] },
  DE: { dir: 'h', colors: ['#1d1d1d', '#d72828', '#f5c400'] },
  PL: { dir: 'h', colors: ['#ffffff', '#dc143c'] },
  ES: { dir: 'h', colors: ['#c8102e', '#ffc400', '#ffc400', '#c8102e'] },
  IN: { dir: 'h', colors: ['#ff9933', '#ffffff', '#138808'], extra: '<circle cx="15" cy="10" r="2.2" fill="none" stroke="#000080" stroke-width=".9"/>' },
  KZ: { dir: 'h', colors: ['#00afca'], extra: '<circle cx="15" cy="9" r="3.4" fill="#fec50c"/><path d="M9 17h12" stroke="#fec50c" stroke-width="1.2"/>' },
  TR: { dir: 'h', colors: ['#e30a17'], extra: '<circle cx="12" cy="10" r="4.2" fill="#fff"/><circle cx="13.2" cy="10" r="3.4" fill="#e30a17"/><circle cx="18" cy="10" r="1.5" fill="#fff"/>' },
  CN: { dir: 'h', colors: ['#de2910'], extra: '<circle cx="7" cy="6.5" r="2.6" fill="#ffde00"/><circle cx="11.5" cy="3.5" r=".8" fill="#ffde00"/><circle cx="13" cy="6" r=".8" fill="#ffde00"/>' },
  UZ: { dir: 'h', colors: ['#1eb3e6', '#ffffff', '#1eb53a'] },
};

@Component({
  selector: 'app-flag',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.width]="w()" [attr.height]="w() * 2 / 3" viewBox="0 0 30 20" [attr.aria-label]="title()" role="img">
      <title>{{ title() }}</title>
      @for (s of stripes(); track $index) {
        <rect [attr.x]="s.x" [attr.y]="s.y" [attr.width]="s.w" [attr.height]="s.h" [attr.fill]="s.c" />
      }
      <g [innerHTML]="extra()"></g>
      <rect width="30" height="20" fill="none" stroke="rgba(0,0,0,.12)" />
    </svg>`,
  styles: [':host{display:inline-flex;line-height:0} svg{border-radius:4px;overflow:hidden}'],
})
export class FlagComponent {
  private sanitizer = inject(DomSanitizer);
  readonly code = input.required<string>();
  readonly w = input(30);

  protected readonly title = computed(() => COUNTRY_NAME[this.code()] ?? this.code());
  private readonly def = computed<FlagDef>(() => FLAGS[this.code()] ?? { dir: 'h', colors: ['#cfd8de'] });
  protected readonly extra = computed(() => this.sanitizer.bypassSecurityTrustHtml(this.def().extra ?? ''));
  protected readonly stripes = computed(() => {
    const { dir, colors } = this.def();
    const n = colors.length;
    return colors.map((c, i) => dir === 'v'
      ? { x: (30 / n) * i, y: 0, w: 30 / n + 0.2, h: 20, c }
      : { x: 0, y: (20 / n) * i, w: 30, h: 20 / n + 0.2, c });
  });
}
