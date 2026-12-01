import { Directive, ElementRef, HostListener, inject } from '@angular/core';

const FALLBACK =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8f7f5"/><stop offset="1" stop-color="#cdeeea"/></linearGradient></defs>
  <rect width="400" height="300" fill="url(#g)"/>
  <path d="M150 210v-62l50-40 50 40v62h-32v-36h-36v36z" fill="none" stroke="#2ec4b6" stroke-width="10" stroke-linejoin="round"/>
</svg>`);

/** Replaces a broken image with a branded placeholder. */
@Directive({ selector: 'img[appImgFallback]', standalone: true })
export class ImgFallbackDirective {
  private el = inject<ElementRef<HTMLImageElement>>(ElementRef);

  @HostListener('error')
  onError(): void {
    const img = this.el.nativeElement;
    if (img.src !== FALLBACK) img.src = FALLBACK;
  }
}
