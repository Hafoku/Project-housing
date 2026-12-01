import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Decorative Sicilian-coast illustration (no external photos needed). */
@Component({
  selector: 'app-coast-art',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 800 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#7cc6e6" /><stop offset=".55" stop-color="#bfe3ef" /><stop offset="1" stop-color="#f3e6cf" />
        </linearGradient>
        <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#2a8fb5" /><stop offset="1" stop-color="#0f5778" />
        </linearGradient>
        <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#6c8f4e" /><stop offset="1" stop-color="#3d5f31" />
        </linearGradient>
        <linearGradient id="shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#132f3f" stop-opacity=".88" /><stop offset=".55" stop-color="#132f3f" stop-opacity=".45" /><stop offset="1" stop-color="#132f3f" stop-opacity="0" />
        </linearGradient>
      </defs>
      <rect width="800" height="420" fill="url(#sky)" />
      <circle cx="640" cy="90" r="38" fill="#fff4d6" opacity=".9" />
      <!-- Calabria across the strait -->
      <path d="M0 230 Q120 200 240 215 T480 205 T800 200 V250 H0z" fill="#8fa9b8" opacity=".75" />
      <!-- sea -->
      <rect y="240" width="800" height="180" fill="url(#sea)" />
      <g stroke="#fff" stroke-opacity=".25" stroke-width="2" fill="none">
        <path d="M60 290 q20 -6 40 0 t40 0" /><path d="M300 330 q20 -6 40 0 t40 0" /><path d="M520 300 q20 -6 40 0 t40 0" /><path d="M180 370 q20 -6 40 0 t40 0" />
      </g>
      <!-- Sicilian hills & town -->
      <path d="M380 420 L420 250 Q470 150 560 120 Q650 95 720 140 Q780 170 800 160 V420z" fill="url(#hill)" />
      <path d="M430 420 Q470 300 540 270 Q620 240 700 260 Q760 270 800 250 V420z" fill="#e7c9a1" />
      <g>
        @for (b of buildings; track $index) {
          <rect [attr.x]="b[0]" [attr.y]="b[1]" [attr.width]="b[2]" [attr.height]="b[3]" [attr.fill]="b[4]" rx="1.5" />
          <rect [attr.x]="b[0]" [attr.y]="b[1] - 5" [attr.width]="b[2]" height="6" fill="#b9573c" rx="1" />
        }
      </g>
      <path d="M380 420 Q420 330 470 300 L800 420z" fill="#d9b48a" opacity=".55" />
      <rect width="800" height="420" fill="url(#shade)" [attr.opacity]="shade() ? 1 : 0" />
    </svg>`,
  styles: [':host{display:block;position:absolute;inset:0} svg{width:100%;height:100%;display:block}'],
})
export class CoastArtComponent {
  readonly shade = input(true);
  protected readonly buildings: [number, number, number, number, string][] = [
    [470, 300, 26, 40, '#f4e3c8'], [500, 288, 22, 52, '#f1d6b0'], [526, 296, 30, 44, '#fbefdc'], [560, 280, 24, 60, '#efcfa6'],
    [588, 290, 28, 50, '#f7e6cb'], [620, 276, 22, 64, '#f2dcbc'], [646, 286, 30, 54, '#fbf0de'], [680, 272, 24, 68, '#eed0a8'],
    [708, 282, 28, 58, '#f6e4c7'], [740, 270, 26, 70, '#f1d9b7'], [770, 280, 30, 60, '#fbeedb'],
    [520, 340, 34, 50, '#f6e2c4'], [560, 330, 28, 60, '#fff3e2'], [594, 344, 36, 46, '#f0d4ad'], [636, 332, 30, 58, '#f8e8cf'],
    [672, 340, 34, 50, '#f3dcbb'], [712, 328, 30, 62, '#fdf1df'], [748, 338, 40, 52, '#eed2ab'],
  ];
}
