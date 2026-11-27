import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupportService, SupportThread } from '../../core/services/support.service';
import { HeaderService } from '../../core/services/header.service';

@Component({
  selector: 'app-messages',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  template: `
    <div class="messages-page">
      <div class="messages-grid">
        <section class="card new-thread-card">
          <h2>✉️ Nowa wiadomość do Admina</h2>
          <p class="hint">
            Pomyliłeś się na ekranie powitalnym, grałeś już wcześniej albo chcesz zgłosić błąd / prośbę o plan PRO? Napisz tutaj.
          </p>

          <label>Temat</label>
          <select [ngModel]="newType()" (ngModelChange)="newType.set($event)">
            <option value="LINK_PLAYER">Prośba o spięcie mojego konta z profilem gracza</option>
            <option value="SUPPORT">Pytanie / Błąd / Sprawa do Admina</option>
          </select>

          @if (newType() === 'LINK_PLAYER') {
            <label>Twoja ksywka / imię z boiska</label>
            <input
              type="text"
              [ngModel]="requestedAlias()"
              (ngModelChange)="requestedAlias.set($event)"
              placeholder="np. Tomek"
            />
          }

          <label>Wiadomość</label>
          <textarea
            rows="4"
            [ngModel]="newMessage()"
            (ngModelChange)="newMessage.set($event)"
            placeholder="Opisz krótko swoją sprawę..."
          ></textarea>

          <button class="btn-primary" [disabled]="!newMessage().trim()" (click)="createThread()">
            Wyślij zgłoszenie
          </button>
        </section>

        <section class="card threads-card">
          <h2>📩 Twoje zgłoszenia ({{ threads().length }})</h2>

          @for (t of threads(); track t.id) {
            <div class="thread-item" [class.resolved]="t.status === 'RESOLVED'">
              <div class="thread-top">
                <span class="type-badge">
                  {{ t.type === 'LINK_PLAYER' ? '🔗 Spięcie konta' : '💬 Wiadomość' }}
                </span>
                <span class="status-badge" [class.open]="t.status === 'OPEN'">
                  {{ t.status === 'OPEN' ? 'Otwarte' : 'Rozwiązane' }}
                </span>
              </div>

              @if (t.requestedPlayerAlias) {
                <div class="alias-note">Szukany gracz: <strong>{{ t.requestedPlayerAlias }}</strong></div>
              }

              <div class="messages-list">
                @for (m of t.messages; track $index) {
                  <div class="msg-bubble" [class.admin]="m.senderRole === 'ADMIN'">
                    <div class="msg-meta">
                      <strong>{{ m.senderRole === 'ADMIN' ? '🛡️ Admin (' + m.senderName + ')' : m.senderName }}</strong>
                      <span>{{ m.createdAt | date:'dd.MM HH:mm' }}</span>
                    </div>
                    <div class="msg-text">{{ m.text }}</div>
                  </div>
                }
              </div>

              <div class="reply-row">
                <input
                  type="text"
                  [ngModel]="replyTextMap()[t.id] || ''"
                  (ngModelChange)="setReplyText(t.id, $event)"
                  (keyup.enter)="sendReply(t.id)"
                  placeholder="Napisz odpowiedź..."
                />
                <button
                  class="btn-reply"
                  [disabled]="!(replyTextMap()[t.id] || '').trim()"
                  (click)="sendReply(t.id)"
                >
                  Wyślij
                </button>
              </div>
            </div>
          } @empty {
            <div class="empty-state">Nie masz jeszcze żadnych zgłoszeń ani wiadomości.</div>
          }
        </section>
      </div>
    </div>
  `,
  styles: [
    `
      .messages-page {
        max-width: 1100px;
        margin: 0 auto;
        padding: 20px 16px 40px;
      }
      .messages-grid {
        display: grid;
        grid-template-columns: 340px 1fr;
        gap: 20px;
        align-items: start;
      }
      @media (max-width: 850px) {
        .messages-grid {
          grid-template-columns: 1fr;
        }
      }
      .card {
        background: var(--card-bg, #ffffff);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 14px;
        padding: 20px;
      }
      h2 {
        margin: 0 0 12px;
        font-size: 1.15rem;
        color: var(--primary-brown, #4a3427);
      }
      .hint {
        font-size: 0.85rem;
        color: #64748b;
        margin: 0 0 14px;
      }
      .new-thread-card {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      label {
        font-size: 0.82rem;
        font-weight: 700;
        color: #475569;
      }
      select,
      input,
      textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 9px 12px;
        border-radius: 8px;
        border: 1px solid #cbd5e1;
        font-family: inherit;
        font-size: 0.9rem;
      }
      .btn-primary,
      .btn-reply {
        padding: 10px 16px;
        border: none;
        border-radius: 8px;
        background: var(--beer-gold, #f59e0b);
        color: #1e293b;
        font-weight: 800;
        cursor: pointer;
      }
      .btn-primary:disabled,
      .btn-reply:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      .thread-item {
        border: 1px solid var(--border-color, #e2e8f0);
        background: var(--surface-bg, #f8fafc);
        border-radius: 12px;
        padding: 14px;
        margin-bottom: 14px;
      }
      .thread-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 8px;
      }
      .type-badge {
        font-weight: 700;
        font-size: 0.88rem;
      }
      .status-badge {
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 0.75rem;
        font-weight: 800;
        background: #dcfce7;
        color: #166534;
      }
      .status-badge.open {
        background: #fef3c7;
        color: #92400e;
      }
      .alias-note {
        font-size: 0.85rem;
        margin-bottom: 8px;
        color: #475569;
      }
      .messages-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin: 10px 0;
      }
      .msg-bubble {
        padding: 10px 12px;
        border-radius: 10px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
      }
      .msg-bubble.admin {
        background: rgba(245, 158, 11, 0.1);
        border-color: rgba(245, 158, 11, 0.35);
      }
      .msg-meta {
        display: flex;
        justify-content: space-between;
        font-size: 0.78rem;
        color: #64748b;
        margin-bottom: 4px;
      }
      .msg-text {
        font-size: 0.9rem;
        white-space: pre-wrap;
      }
      .reply-row {
        display: flex;
        gap: 8px;
        margin-top: 10px;
      }
      .empty-state {
        text-align: center;
        color: #94a3b8;
        padding: 24px;
        font-style: italic;
      }
    `,
  ],
})
export class MessagesComponent implements OnInit {
  private supportService = inject(SupportService);
  private headerService = inject(HeaderService);

  threads = signal<SupportThread[]>([]);
  newType = signal<'LINK_PLAYER' | 'SUPPORT'>('LINK_PLAYER');
  requestedAlias = signal('');
  newMessage = signal('');
  replyTextMap = signal<Record<string, string>>({});

  ngOnInit() {
    this.headerService.setState({
      title: 'Wiadomości i zgłoszenia',
      backLink: '/dashboard',
      backText: '← Dashboard',
    });
    this.loadThreads();
  }

  loadThreads() {
    this.supportService.getMyThreads().subscribe((list) => this.threads.set(list));
  }

  createThread() {
    const msg = this.newMessage().trim();
    if (!msg) return;

    this.supportService
      .createMyThread({
        type: this.newType(),
        requestedPlayerAlias:
          this.newType() === 'LINK_PLAYER' ? this.requestedAlias().trim() : undefined,
        message: msg,
      })
      .subscribe((created) => {
        this.threads.update((prev) => [created, ...prev]);
        this.newMessage.set('');
        this.requestedAlias.set('');
      });
  }

  setReplyText(threadId: string, val: string) {
    this.replyTextMap.update((m) => ({ ...m, [threadId]: val }));
  }

  sendReply(threadId: string) {
    const msg = (this.replyTextMap()[threadId] || '').trim();
    if (!msg) return;
    this.supportService.replyToThread(threadId, msg).subscribe((updated) => {
      this.threads.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
      this.setReplyText(threadId, '');
    });
  }
}
