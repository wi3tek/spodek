import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupportService, SupportThread } from '../../core/services/support.service';
import { HeaderService } from '../../core/services/header.service';
import { I18nService } from '../../core/services/i18n.service';

@Component({
  selector: 'app-messages',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  template: `
    <div class="messages-page">
      <div class="messages-grid">
        <section class="card new-thread-card">
          <h2>✉️ {{ i18n.pick('Nowa wiadomość do Administratora', 'New message to Administrator') }}</h2>
          <p class="hint">
            {{ i18n.pick(
              'Pomyliłeś się na ekranie powitalnym, grałeś już wcześniej albo chcesz zgłosić błąd / prośbę o Konto PRO? Napisz tutaj.',
              'Picked the wrong option on the welcome screen, played before, or want to report a bug / request a PRO Account? Write here.'
            ) }}
          </p>

          <label>{{ i18n.pick('Temat', 'Topic') }}</label>
          <select [ngModel]="newType()" (ngModelChange)="newType.set($event)">
            <option value="LINK_PLAYER">{{ i18n.pick('Prośba o spięcie mojego konta z profilem gracza', 'Request to link my account with a player profile') }}</option>
            <option value="SUPPORT">{{ i18n.pick('Pytanie / Błąd / Sprawa do Administratora', 'Question / Bug / Support request') }}</option>
          </select>

          @if (newType() === 'LINK_PLAYER') {
            <label>{{ i18n.pick('Twoja ksywka z boiska', 'Your pitch nickname') }}</label>
            <input
              type="text"
              [ngModel]="requestedAlias()"
              (ngModelChange)="requestedAlias.set($event)"
              [placeholder]="i18n.pick('np. Tomek', 'e.g. Tom')"
            />
          }

          <label>{{ i18n.pick('Wiadomość', 'Message') }}</label>
          <textarea
            rows="4"
            [ngModel]="newMessage()"
            (ngModelChange)="newMessage.set($event)"
            [placeholder]="i18n.pick('Opisz krótko swoją sprawę...', 'Briefly describe your request...')"
          ></textarea>

          <button class="btn btn--primary" [disabled]="!newMessage().trim()" (click)="createThread()">
            {{ i18n.pick('Wyślij zgłoszenie', 'Send message') }}
          </button>
        </section>

        <section class="card threads-card">
          <h2>📩 {{ i18n.pick('Twoje zgłoszenia', 'Your threads') }} ({{ threads().length }})</h2>

          @for (t of threads(); track t.id) {
            <div class="thread-item" [class.resolved]="t.status === 'RESOLVED'">
              <div class="thread-top">
                <span class="type-badge">
                  @if (t.type === 'LINK_PLAYER') {
                    <span aria-hidden="true">🔗</span> {{ i18n.pick('Spięcie konta', 'Link account') }}
                  } @else {
                    <span aria-hidden="true">💬</span> {{ i18n.pick('Wiadomość', 'Message') }}
                  }
                </span>
                <span class="status-badge" [class.open]="t.status === 'OPEN'">
                  {{ t.status === 'OPEN' ? i18n.pick('Otwarte', 'Open') : i18n.pick('Rozwiązane', 'Resolved') }}
                </span>
              </div>

              @if (t.requestedPlayerAlias) {
                <div class="alias-note">
                  {{ i18n.pick('Szukany gracz:', 'Requested player:') }} <strong>{{ t.requestedPlayerAlias }}</strong>
                </div>
              }

              <div class="messages-list">
                @for (m of t.messages; track $index) {
                  <div class="msg-bubble" [class.admin]="m.senderRole === 'ADMIN'">
                    <div class="msg-meta">
                      <strong>{{
                        m.senderRole === 'ADMIN' ? '🛡️ Admin (' + m.senderName + ')' : m.senderName
                      }}</strong>
                      <span>{{ m.createdAt | date: 'dd.MM HH:mm' }}</span>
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
                  [placeholder]="i18n.pick('Napisz odpowiedź...', 'Write a reply...')"
                />
                <button
                  class="btn btn--primary btn--sm"
                  [disabled]="!(replyTextMap()[t.id] || '').trim()"
                  (click)="sendReply(t.id)"
                >
                  {{ i18n.pick('Wyślij', 'Send') }}
                </button>
              </div>
            </div>
          } @empty {
            <div class="empty-state">{{ i18n.pick('Nie masz jeszcze żadnych zgłoszeń ani wiadomości.', 'You have no support threads or messages yet.') }}</div>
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
        padding: calc(var(--header-height) + 20px) 16px 90px;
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
        color: var(--heading-color);
      }
      .hint {
        font-size: 0.85rem;
        color: var(--text-muted);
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
        color: var(--text-muted);
      }
      select,
      input,
      textarea {
        width: 100%;
        box-sizing: border-box;
        border-radius: 8px;
        border: 1px solid var(--border-color);
        background-color: var(--surface-bg);
        color: var(--text-dark);
        font-family: inherit;
        font-size: 0.9rem;
      }
      input,
      textarea {
        padding: 9px 12px;
      }
      .thread-item {
        border: 1px solid var(--border-color);
        background: var(--surface-bg);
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
        background: rgba(22, 163, 74, 0.14);
        color: #16a34a;
      }
      .status-badge.open {
        background: var(--beer-gold-soft);
        color: var(--beer-gold);
      }
      .alias-note {
        font-size: 0.85rem;
        margin-bottom: 8px;
        color: var(--text-muted);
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
        background: var(--card-bg);
        border: 1px solid var(--border-color);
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
  public i18n = inject(I18nService);

  threads = signal<SupportThread[]>([]);
  newType = signal<'LINK_PLAYER' | 'SUPPORT'>('LINK_PLAYER');
  requestedAlias = signal('');
  newMessage = signal('');
  replyTextMap = signal<Record<string, string>>({});

  ngOnInit() {
    this.headerService.setState({
      title: this.i18n.pick('Wiadomości i zgłoszenia', 'Messages & Support'),
      backLink: '/dashboard',
      backText: this.i18n.t('nav.leaguesHub'),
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
