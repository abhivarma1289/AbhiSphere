import { Injectable, Logger } from '@nestjs/common';
import { NotesService } from '../notes/notes.service';
import { ExpensesService } from '../expenses/expenses.service';
import { DebtsService } from '../debts/debts.service';
import { ConversationsService } from '../conversations/conversations.service';
import { VaultService } from '../vault/vault.service';

/**
 * 🔎 N5 — ONE search over everything I keep: notes / tasks / documents / voice notes (smart search),
 * expenses, lend & borrow, past AI chats, and vault documents (plain word search, in my own database).
 * Every part runs at the same time; one part failing (e.g. the AI for notes is busy) never hides the others.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly notes: NotesService,
    private readonly expenses: ExpensesService,
    private readonly debts: DebtsService,
    private readonly chats: ConversationsService,
    private readonly vault: VaultService,
  ) {}

  async everything(userId: string, q: string, limit = 6) {
    const safe = <T>(label: string, p: Promise<T>, empty: T) =>
      p.catch((e: unknown) => {
        this.logger.warn(
          `search part "${label}" failed: ${(e as Error)?.message ?? e}`,
        );
        return empty;
      });
    const [notes, expenses, debts, chats, documents] = await Promise.all([
      safe(
        'notes',
        this.notes.search(userId, q, limit).then((r) => r.items),
        [],
      ),
      safe('expenses', this.expenses.search(userId, q, limit), []),
      safe('debts', this.debts.search(userId, q, limit), []),
      safe('chats', this.chats.search(userId, q, limit), []),
      safe('vault', this.vault.search(userId, q, limit), []), // 🗂️ secrets never in the result
    ]);
    return {
      notes: notes.map((n) => ({
        _id: String(n._id),
        title: n.title,
        content: (n.content ?? '').slice(0, 200),
        todo: n.todo ? { done: n.todo.done, dueAt: n.todo.dueAt } : undefined,
        kind: n.todo
          ? 'task'
          : n.source?.kind === 'voice'
            ? 'voice'
            : n.source
              ? 'document'
              : 'note',
        score: n.score,
      })),
      expenses: expenses.map((e) => ({
        _id: String(e._id),
        type: e.type,
        amount: e.amount,
        category: e.category,
        merchant: e.merchant,
        note: e.note,
        account: e.account,
        date: e.date,
        noTime: e.noTime,
      })),
      debts: debts.map((d) => ({
        _id: String(d._id),
        direction: d.direction,
        person: d.person.name,
        amount: d.amount,
        remaining: d.remaining,
        note: d.note,
        settled: !!d.settledAt,
        dueAt: d.dueAt,
      })),
      chats,
      documents,
    };
  }
}
