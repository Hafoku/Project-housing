import { Pipe, PipeTransform } from '@angular/core';
import { humanDate } from '../../core/utils/dates';
import { pluralRu } from '../../core/utils/labels';

/** 650 → "€ 650" */
@Pipe({ name: 'eur', standalone: true })
export class EurPipe implements PipeTransform {
  transform(v: number | null | undefined): string {
    if (v === null || v === undefined) return '—';
    return '€ ' + new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(v);
  }
}

/** "2026-03-17" → "17 марта 2026" */
@Pipe({ name: 'humanDate', standalone: true })
export class HumanDatePipe implements PipeTransform {
  transform(v: string | null | undefined): string {
    return v ? humanDate(v) : '—';
  }
}

/** (3, ['комната','комнаты','комнат']) → "3 комнаты" */
@Pipe({ name: 'plural', standalone: true })
export class PluralPipe implements PipeTransform {
  transform(n: number, one: string, few: string, many: string): string {
    return `${n} ${pluralRu(n, [one, few, many])}`;
  }
}

/** ISO datetime → "сегодня, 14:05" / "12.03, 09:30" */
@Pipe({ name: 'ago', standalone: true })
export class AgoPipe implements PipeTransform {
  transform(v: string | null | undefined): string {
    if (!v) return '';
    const d = new Date(v);
    const diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return 'только что';
    if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
    const hm = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return `сегодня, ${hm}`;
    const y = new Date(today); y.setDate(today.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return `вчера, ${hm}`;
    return `${d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })}, ${hm}`;
  }
}
