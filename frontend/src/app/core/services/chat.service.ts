import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Chat, Message, UserShort } from '../models';

@Injectable({ providedIn: 'root' })
export class ChatService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/chats`;

  list(): Observable<Chat[]> { return this.http.get<Chat[]>(`${this.url}/`); }

  /** Opens (or reuses) a dialog with an operator, optionally about a property. */
  create(body: { propertyId?: string; subject?: string }): Observable<Chat> { return this.http.post<Chat>(`${this.url}/`, body); }

  messages(chatId: string): Observable<Message[]> { return this.http.get<Message[]>(`${this.url}/${chatId}/messages/`); }

  send(chatId: string, text: string): Observable<Message> { return this.http.post<Message>(`${this.url}/${chatId}/messages/`, { text }); }

  markRead(chatId: string): Observable<void> { return this.http.post<void>(`${this.url}/${chatId}/read/`, {}); }

  transfer(chatId: string, operatorId: string): Observable<Chat> { return this.http.patch<Chat>(`${this.url}/${chatId}/`, { operatorId }); }

  operators(): Observable<UserShort[]> { return this.http.get<UserShort[]>(`${environment.apiUrl}/operators/`); }
}
