import type { ToolCall, ToolDefinition } from '../ai/providers/chat-provider';
import type { NotesService } from '../notes/notes.service';
import type { ExpensesService } from '../expenses/expenses.service';
import type { DebtsService } from '../debts/debts.service';
import type { ConversationsService } from './conversations.service';
import {
  CREDIT_CATEGORIES,
  DEBIT_CATEGORIES,
  roundMoney,
} from '../expenses/categories';
import {
  BEFORE_OPTIONS,
  describeRemind,
  normalizeRemind,
  type RemindValue,
} from '../notes/remind';

/**
 * 🛠️ Tools the chat AI may call (L4 — tool calling).
 *
 * How it works:
 *   1. We send the AI these DEFINITIONS (name + description + JSON Schema of the arguments).
 *   2. For "any reminders today?" the AI doesn't answer — it replies with a CALL:
 *        list_tasks({ status: "open", due_to: "2026-12-11" })
 *   3. OUR code runs it against the database (for the logged-in user only!) and sends back the RESULT.
 *   4. The AI writes the real answer from that result.
 *
 * Safety rules:
 *   - The user id NEVER comes from the AI — it's the verified login token, passed in by our code.
 *   - Tools that CHANGE data (create / complete a task) only PROPOSE — the user confirms first.
 *   - Arguments are validated here; the AI can send anything.
 */

/** What the tools can reach — always used with the verified user id. */
export interface ToolDeps {
  notes: NotesService;
  expenses: ExpensesService;
  debts: DebtsService;
  chats: Pick<ConversationsService, 'search'>;
}

/** Dates the AI sends are the user's local days (India for now — same as todayLine()). */
const TZ_OFFSET = '+05:30';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TASKS = 25;

/** Read tools — only with notes ON. */
export const CHAT_TOOLS: ToolDefinition[] = [
  {
    name: 'list_tasks',
    description:
      "Lists the user's tasks / to-dos / reminders from their vault, filtered by status and due date. " +
      'Use it for any question about tasks, reminders, to-dos, deadlines, what is due, pending, overdue or done ' +
      '(e.g. "any reminders today?", "what is pending this week?", "list my tasks"). ' +
      'Dates are the user\'s local days in YYYY-MM-DD; use "Right now it is …" from the instructions to work them out.',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['open', 'done', 'all'],
          description:
            'open = still to do (default), done = completed, all = both',
        },
        due_from: {
          type: 'string',
          description: 'Only tasks due ON or AFTER this day (YYYY-MM-DD)',
        },
        due_to: {
          type: 'string',
          description: 'Only tasks due ON or BEFORE this day (YYYY-MM-DD)',
        },
        overdue: {
          type: 'boolean',
          description:
            'true = only open tasks whose due time has already passed',
        },
      },
    },
  },
  {
    name: 'expense_summary',
    description:
      "Totals and entries from the user's expense tracker for a date range: money spent (debit), " +
      'received (credit), savings and spending per category, plus the latest entries. ' +
      'Use it for ANY question about spending, expenses, income, savings or "how much did I spend…". ' +
      "Dates are the user's local days, YYYY-MM-DD (e.g. this month = 1st of this month … today).",
    parameters: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'First day (YYYY-MM-DD)' },
        to: { type: 'string', description: 'Last day, inclusive (YYYY-MM-DD)' },
        category: {
          type: 'string',
          description: `Only this category, e.g. ${DEBIT_CATEGORIES.slice(0, 5).join(', ')}`,
        },
      },
      required: ['from', 'to'],
    },
  },
  {
    name: 'list_debts',
    description:
      'Money between the user and other people: what they BORROWED (they owe it) and LENT (others owe them), ' +
      'with what is left to pay back and the return-by date. Use it for "who owes me", "how much do I owe Jagadesh", ' +
      '"any money to return this month?", "did Ravi pay me back?".',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['open', 'settled', 'all'],
          description: 'open = not fully paid back yet (default)',
        },
        person: { type: 'string', description: 'Only this person (name)' },
      },
    },
  },
  {
    name: 'search_expenses',
    description:
      'Finds SPECIFIC entries in the expense tracker by words in the merchant, note, category or bank — ' +
      'e.g. "when did I last pay Ravi Kirana?", "how much was my Netflix bill?", "all Swiggy orders in November". ' +
      'For totals over a period use expense_summary instead.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Words to look for, e.g. "ravi kirana", "netflix"',
        },
        from: {
          type: 'string',
          description: 'Optional first day (YYYY-MM-DD)',
        },
        to: {
          type: 'string',
          description: 'Optional last day, inclusive (YYYY-MM-DD)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'search_chats',
    description:
      'Searches the user\'s EARLIER chats with you for words — use it for "what did we talk about…", ' +
      '"what did you tell me about …", "find the chat where …". Returns chat titles, dates and matching snippets.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Words to look for, e.g. "goa trip"',
        },
      },
      required: ['query'],
    },
  },
];

/** A task the AI got back — also shown as a tappable source in the chat. */
export interface ToolSource {
  noteId: string;
  title: string;
  content: string;
}

export interface ToolRun {
  /** what goes back to the AI */
  result: unknown;
  /** notes the result came from (→ "sources" the answer can cite) */
  sources: ToolSource[];
}

const when = (d: Date) =>
  d.toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

/** Runs ONE tool call for ONE user. Never throws — errors go back to the AI as a result. */
export async function runChatTool(
  deps: ToolDeps,
  userId: string, // 🔒 from the verified token — never from the AI
  call: ToolCall,
  currentChat?: string, // the chat we're in isn't an "earlier chat"
): Promise<ToolRun> {
  try {
    if (call.name === 'list_tasks')
      return await listTasks(deps.notes, userId, call.args);
    if (call.name === 'expense_summary')
      return await expenseSummary(deps.expenses, userId, call.args);
    if (call.name === 'list_debts')
      return await listDebts(deps.debts, userId, call.args);
    if (call.name === 'search_expenses')
      return await searchExpenses(deps.expenses, userId, call.args);
    if (call.name === 'search_chats') {
      const q = str(call.args.query, 120);
      if (!q)
        return {
          result: { error: 'Give some words to search for.' },
          sources: [],
        };
      const hits = await deps.chats.search(userId, q, 8, currentChat);
      return {
        result: {
          found: hits.length,
          chats: hits.map((h) => ({
            title: h.title,
            last_active: when(new Date(h.updatedAt)),
            said_by: h.role === 'user' ? 'the user' : 'you (the assistant)',
            snippet: h.snippet,
          })),
        },
        sources: [],
      };
    }
    return { result: { error: `Unknown tool: ${call.name}` }, sources: [] };
  } catch {
    return {
      result: { error: 'The tool failed — tell the user to try again.' },
      sources: [],
    };
  }
}

async function listTasks(
  notes: NotesService,
  userId: string,
  args: Record<string, unknown>,
): Promise<ToolRun> {
  const status =
    args.status === 'done' || args.status === 'all' ? args.status : 'open';
  const from =
    typeof args.due_from === 'string' && DAY.test(args.due_from)
      ? args.due_from
      : undefined;
  const to =
    typeof args.due_to === 'string' && DAY.test(args.due_to)
      ? args.due_to
      : undefined;
  const overdue = args.overdue === true;

  let dueAfter = from ? new Date(`${from}T00:00:00${TZ_OFFSET}`) : undefined;
  let dueBefore = to
    ? new Date(new Date(`${to}T00:00:00${TZ_OFFSET}`).getTime() + 86_400_000)
    : undefined; // end of that day
  if (overdue) dueBefore = new Date(); // due time already passed
  if (dueAfter && isNaN(dueAfter.getTime())) dueAfter = undefined;
  if (dueBefore && isNaN(dueBefore.getTime())) dueBefore = undefined;

  const { items, total } = await notes.findAll(userId, {
    type: 'task',
    done:
      overdue || status === 'open'
        ? false
        : status === 'done'
          ? true
          : undefined,
    dueAfter: dueAfter?.toISOString(),
    dueBefore: dueBefore?.toISOString(),
    limit: MAX_TASKS,
  });

  const tasks = items.map((n) => ({
    id: String(n._id), // for complete_task — never show it to the user
    title: n.title,
    done: n.todo?.done ?? false,
    due: n.todo?.dueAt ? when(new Date(n.todo.dueAt)) : 'no due date',
    priority: n.todo?.priority ?? 'normal',
    reminders: describeRemind(n.todo?.remind, !!n.todo?.dueAt),
    details: (n.content ?? '').slice(0, 200),
  }));

  return {
    result: {
      total,
      shown: tasks.length,
      tasks,
      ...(total > tasks.length
        ? { note: `Only the first ${tasks.length} are shown.` }
        : {}),
    },
    sources: items.map((n, i) => ({
      noteId: String(n._id),
      title: n.title,
      content: JSON.stringify(tasks[i]),
    })),
  };
}

/** a local day → the exact instant it starts (India time for now) */
const dayStart = (day: string) => new Date(`${day}T00:00:00${TZ_OFFSET}`);

async function expenseSummary(
  expenses: ExpensesService,
  userId: string,
  args: Record<string, unknown>,
): Promise<ToolRun> {
  const from =
    typeof args.from === 'string' && DAY.test(args.from) ? args.from : '';
  const to = typeof args.to === 'string' && DAY.test(args.to) ? args.to : '';
  if (!from || !to)
    return {
      result: { error: 'from and to must be YYYY-MM-DD.' },
      sources: [],
    };
  const range = {
    from: dayStart(from).toISOString(),
    to: new Date(dayStart(to).getTime() + 86_400_000).toISOString(), // end of "to"
  };
  const category = str(args.category, 30) || undefined;
  const [summary, list] = await Promise.all([
    expenses.summary(userId, range),
    expenses.findAll(userId, { ...range, category, limit: MAX_TASKS }),
  ]);
  const catTotal = category
    ? list.items
        .filter((e) => e.type === 'debit')
        .reduce((n, e) => n + e.amount, 0)
    : undefined;
  return {
    result: {
      currency: 'INR',
      range: { from, to },
      spent: summary.debit,
      received: summary.credit,
      savings: summary.savings,
      by_category: summary.byCategory,
      ...(category
        ? {
            category,
            category_spent: roundMoney(catTotal ?? 0),
            ...(list.total > list.items.length
              ? {
                  note: 'category_spent counts only the entries shown; see by_category for the full total.',
                }
              : {}),
          }
        : {}),
      entries: list.items.map((e) => ({
        date: when(new Date(e.date)),
        type: e.type === 'credit' ? 'received' : 'spent',
        amount: e.amount,
        category: e.category,
        note: e.note.slice(0, 120),
      })),
      entries_total: list.total,
    },
    sources: [], // expenses aren't notes → nothing to cite as [n]
  };
}

async function searchExpenses(
  expenses: ExpensesService,
  userId: string,
  args: Record<string, unknown>,
): Promise<ToolRun> {
  const q = str(args.query, 120);
  if (!q)
    return { result: { error: 'Give some words to search for.' }, sources: [] };
  const from =
    typeof args.from === 'string' && DAY.test(args.from) ? args.from : '';
  const to = typeof args.to === 'string' && DAY.test(args.to) ? args.to : '';
  const rows = await expenses.search(userId, q, 25, {
    ...(from ? { from: dayStart(from).toISOString() } : {}),
    ...(to
      ? { to: new Date(dayStart(to).getTime() + 86_400_000).toISOString() }
      : {}),
  });
  return {
    result: {
      currency: 'INR',
      found: rows.length,
      entries: rows.map((e) => ({
        date: e.noTime
          ? new Date(e.date).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              timeZone: 'Asia/Kolkata',
            })
          : when(new Date(e.date)),
        type: e.type === 'credit' ? 'received' : 'spent',
        amount: e.amount,
        merchant: e.merchant ?? '',
        category: e.category,
        bank: e.account ?? '',
        note: e.note.slice(0, 120),
      })),
    },
    sources: [],
  };
}

async function listDebts(
  debts: DebtsService,
  userId: string,
  args: Record<string, unknown>,
): Promise<ToolRun> {
  const status =
    args.status === 'settled' || args.status === 'all' ? args.status : 'open';
  const person = str(args.person, 60) || undefined;
  const [list, sum] = await Promise.all([
    debts.findAll(userId, { status, person }),
    debts.summary(userId),
  ]);
  return {
    result: {
      currency: 'INR',
      totals_open: {
        user_owes_others: sum.iOwe,
        others_owe_user: sum.owedToMe,
      },
      items: list.slice(0, 30).map((d) => ({
        person: d.person.name,
        direction:
          d.direction === 'borrowed'
            ? 'user borrowed (user must pay back)'
            : 'user lent (they must pay the user back)',
        amount: d.amount,
        paid_back: d.paid,
        remaining: d.remaining,
        date: when(new Date(d.date)),
        return_by: d.dueAt ? when(new Date(d.dueAt)) : 'no date',
        settled: !!d.settledAt,
        note: d.note.slice(0, 120),
      })),
    },
    sources: [],
  };
}

// ─────────────── ✍️ Tools that CHANGE data — always "propose → you confirm" (Wave 3 step 2b) ───────────────
//
// The AI never saves anything itself. Its call becomes a PROPOSAL (a card with Save / Cancel).
// Only when the user taps Save (or says "yes" in voice mode) does OUR server run it — using the
// proposal it stored itself, so nothing the browser sends can change WHAT gets saved.

export type ActionKind =
  | 'create_task'
  | 'create_note'
  | 'complete_task'
  | 'add_expense'
  | 'add_debt';

export interface ChatAction {
  id: string; // random, for the Save / Cancel buttons
  kind: ActionKind;
  title: string;
  content?: string;
  dueAt?: Date;
  priority?: 'low' | 'medium' | 'high';
  remind?: RemindValue; // create_task: 🔔 reminder settings (N13)
  noteId?: string; // complete_task: which task
  amount?: number; // add_expense
  expenseType?: 'debit' | 'credit'; // add_expense: spent / received
  category?: string; // add_expense
  date?: Date; // add_expense / add_debt: when
  person?: string; // add_debt: who
  debtDirection?: 'borrowed' | 'lent'; // add_debt
  status: 'pending' | 'saving' | 'saved' | 'cancelled';
  resultNoteId?: string; // after saving: the note that was created / completed
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const str = (v: unknown, max: number) =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

/** Tools that create things — available with notes ON or OFF (creating isn't "reading my vault"). */
export const CREATE_TOOLS: ToolDefinition[] = [
  {
    name: 'create_task',
    description:
      'Proposes a new task / to-do / reminder for the user to confirm (a card with a Save button appears). ' +
      'Use it when the user asks to add, remember, or remind them about something. ' +
      'It is NOT saved until the user confirms — tell them to tap Save (or say "yes" in voice mode). ' +
      "Dates/times are the user's local time.",
    parameters: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Short task title, e.g. "Pay rent"',
        },
        details: { type: 'string', description: 'Optional extra details' },
        due_date: {
          type: 'string',
          description: 'Due day, YYYY-MM-DD (omit if none)',
        },
        due_time: {
          type: 'string',
          description:
            'Due time, 24-hour HH:MM (omit if no time; needs due_date)',
        },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        remind_before_minutes: {
          type: 'array',
          items: { type: 'integer', enum: [...BEFORE_OPTIONS] },
          description:
            'Extra reminders BEFORE the due time, in minutes (10, 30, 60, 1440 = 1 day). Only if the user asks.',
        },
        repeat_every_minutes: {
          type: 'integer',
          description:
            'Keep reminding every N minutes (15–1440), e.g. 60 for "every hour". Only if the user asks.',
        },
        repeat_until: {
          type: 'string',
          enum: ['done', 'due'],
          description:
            'done = keep repeating until the task is ticked off (default) · due = repeat only up to the due time',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_note',
    description:
      'Proposes saving a note for the user to confirm (a card with a Save button appears). ' +
      'Use it when the user asks to save / note down / write down something. ' +
      'It is NOT saved until the user confirms.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short title (3-8 words)' },
        content: { type: 'string', description: 'The note text' },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'add_expense',
    description:
      'Proposes logging money the user SPENT or RECEIVED in their expense tracker, for the user to confirm ' +
      '(a card with a Save button appears). Use it for "spent 250 on lunch", "paid 1200 electricity bill", ' +
      '"got salary 50000". It is NOT saved until the user confirms. Amounts are in rupees.',
    parameters: {
      type: 'object',
      properties: {
        amount: { type: 'number', description: 'Positive amount, e.g. 250' },
        type: {
          type: 'string',
          enum: ['debit', 'credit'],
          description: 'debit = spent / paid (default) · credit = received',
        },
        category: {
          type: 'string',
          description: `Spent: ${DEBIT_CATEGORIES.join(', ')} · Received: ${CREDIT_CATEGORIES.join(', ')}`,
        },
        note: {
          type: 'string',
          description: 'Short note, e.g. "Lunch with Ravi"',
        },
        date: {
          type: 'string',
          description: 'The day it happened, YYYY-MM-DD (omit = today)',
        },
      },
      required: ['amount'],
    },
  },
  {
    name: 'add_debt',
    description:
      'Proposes recording money BORROWED from or LENT to a person, for the user to confirm (a card with Save appears). ' +
      'Use it for "I took 6k from Jagadesh, return in one month", "lent 2000 to Ravi", "Ravi borrowed 500 from me". ' +
      'NOT for normal spending (use add_expense). It is NOT saved until the user confirms.',
    parameters: {
      type: 'object',
      properties: {
        person: { type: 'string', description: "The other person's name" },
        direction: {
          type: 'string',
          enum: ['borrowed', 'lent'],
          description:
            'borrowed = the USER took money (must give back) · lent = the USER gave money (they owe the user)',
        },
        amount: {
          type: 'number',
          description: 'Positive amount in rupees, e.g. 6000',
        },
        date: {
          type: 'string',
          description: 'When, YYYY-MM-DD (omit = today)',
        },
        due_date: {
          type: 'string',
          description:
            'Return-by day, YYYY-MM-DD ("in one month" → today + 1 month). Omit if not said.',
        },
        note: {
          type: 'string',
          description: 'Short note, e.g. "for bike repair"',
        },
      },
      required: ['person', 'direction', 'amount'],
    },
  },
];

/** Marking done needs to FIND the task first → only with notes ON (together with list_tasks). */
export const COMPLETE_TOOL: ToolDefinition = {
  name: 'complete_task',
  description:
    "Proposes marking one of the user's tasks as done, for the user to confirm. " +
    'Call list_tasks first and pass the task\'s "id" from its result.',
  parameters: {
    type: 'object',
    properties: {
      task_id: { type: 'string', description: 'The "id" from list_tasks' },
    },
    required: ['task_id'],
  },
};

export const isActionTool = (name: string): name is ActionKind =>
  name === 'create_task' ||
  name === 'create_note' ||
  name === 'complete_task' ||
  name === 'add_expense' ||
  name === 'add_debt';

/**
 * The AI's call → a validated PROPOSAL (nothing saved). Returns what to tell the AI too.
 * `action` is undefined when the arguments were unusable.
 */
export async function proposeAction(
  deps: ToolDeps,
  userId: string, // 🔒 from the verified token
  call: ToolCall,
  id: string,
): Promise<{ action?: ChatAction; result: unknown }> {
  const { notes } = deps;
  const a = call.args;
  if (call.name === 'add_debt') {
    const person = str(a.person, 60);
    const amount =
      typeof a.amount === 'number' && Number.isFinite(a.amount)
        ? roundMoney(Math.abs(a.amount))
        : 0;
    if (!person)
      return { result: { error: 'Who is it with? Ask for the name.' } };
    if (amount <= 0 || amount > 1_000_000_000)
      return { result: { error: 'Give a positive amount.' } };
    const debtDirection = a.direction === 'lent' ? 'lent' : 'borrowed';
    const day = str(a.date, 10);
    const date = DAY.test(day)
      ? new Date(`${day}T12:00:00${TZ_OFFSET}`)
      : new Date();
    const due = str(a.due_date, 10);
    let dueAt = DAY.test(due)
      ? new Date(`${due}T09:00:00${TZ_OFFSET}`)
      : undefined; // 9 AM that day
    if (dueAt && isNaN(dueAt.getTime())) dueAt = undefined;
    const note = str(a.note, 300);
    return {
      action: {
        id,
        kind: 'add_debt',
        title:
          note ||
          (debtDirection === 'borrowed'
            ? `Borrowed from ${person}`
            : `Lent to ${person}`),
        person,
        debtDirection,
        amount,
        date: isNaN(date.getTime()) ? new Date() : date,
        dueAt,
        status: 'pending',
      },
      result: {
        status: 'waiting_for_user_to_confirm',
        shown_to_user: {
          person,
          direction: debtDirection,
          amount,
          return_by: dueAt ? when(dueAt) : 'no date',
        },
      },
    };
  }
  if (call.name === 'add_expense') {
    const amount =
      typeof a.amount === 'number' && Number.isFinite(a.amount)
        ? roundMoney(Math.abs(a.amount))
        : 0;
    if (amount <= 0 || amount > 1_000_000_000)
      return { result: { error: 'Give a positive amount.' } };
    const expenseType = a.type === 'credit' ? 'credit' : 'debit';
    const day = str(a.date, 10);
    const today = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    }); // YYYY-MM-DD
    // today → now · another day → noon that day
    let date =
      DAY.test(day) && day !== today
        ? new Date(`${day}T12:00:00${TZ_OFFSET}`)
        : new Date();
    if (isNaN(date.getTime())) date = new Date();
    const category = str(a.category, 30) || 'Other';
    const note = str(a.note, 500);
    return {
      action: {
        id,
        kind: 'add_expense',
        title: note || category,
        amount,
        expenseType,
        category,
        date,
        status: 'pending',
      },
      result: {
        status: 'waiting_for_user_to_confirm',
        shown_to_user: {
          amount,
          type: expenseType === 'credit' ? 'received' : 'spent',
          category,
          date: when(date),
        },
      },
    };
  }
  if (call.name === 'create_task') {
    const title = str(a.title, 160);
    if (!title) return { result: { error: 'A task needs a title.' } };
    const date = str(a.due_date, 10);
    const time = str(a.due_time, 5);
    let dueAt: Date | undefined;
    if (DAY.test(date)) {
      dueAt = new Date(
        `${date}T${TIME.test(time) ? time : '09:00'}:00${TZ_OFFSET}`,
      ); // no time → 9 AM
      if (isNaN(dueAt.getTime())) dueAt = undefined;
    }
    const priority =
      a.priority === 'low' || a.priority === 'high' ? a.priority : 'medium';
    const wantsRemind =
      Array.isArray(a.remind_before_minutes) ||
      typeof a.repeat_every_minutes === 'number';
    const remind = wantsRemind
      ? normalizeRemind({
          before: Array.isArray(a.remind_before_minutes)
            ? a.remind_before_minutes.filter(
                (m): m is number => typeof m === 'number',
              )
            : [],
          everyMin:
            typeof a.repeat_every_minutes === 'number'
              ? a.repeat_every_minutes
              : null,
          until: a.repeat_until === 'due' ? 'due' : 'done',
        })
      : undefined;
    const action: ChatAction = {
      id,
      kind: 'create_task',
      title,
      content: str(a.details, 5000) || undefined,
      dueAt,
      priority,
      ...(remind ? { remind } : {}),
      status: 'pending',
    };
    return {
      action,
      result: {
        status: 'waiting_for_user_to_confirm',
        shown_to_user: {
          title,
          due: dueAt ? when(dueAt) : 'no due date',
          priority,
          reminders: describeRemind(remind, !!dueAt),
        },
      },
    };
  }
  if (call.name === 'create_note') {
    const title = str(a.title, 160);
    const content = str(a.content, 20_000);
    if (!title && !content) return { result: { error: 'The note is empty.' } };
    return {
      action: {
        id,
        kind: 'create_note',
        title: title || content.slice(0, 60),
        content,
        status: 'pending',
      },
      result: {
        status: 'waiting_for_user_to_confirm',
        shown_to_user: { title },
      },
    };
  }
  if (call.name === 'complete_task') {
    const noteId = str(a.task_id, 24);
    if (!/^[a-f0-9]{24}$/.test(noteId))
      return {
        result: { error: 'Unknown task — call list_tasks and use its "id".' },
      };
    const task = await notes.findOne(userId, noteId).catch(() => null); // 🔒 MY notes only
    if (!task?.todo) return { result: { error: 'That task was not found.' } };
    if (task.todo.done)
      return { result: { error: 'That task is already done.' } };
    return {
      action: {
        id,
        kind: 'complete_task',
        title: task.title,
        noteId,
        status: 'pending',
      },
      result: {
        status: 'waiting_for_user_to_confirm',
        shown_to_user: { title: task.title },
      },
    };
  }
  return { result: { error: `Unknown tool: ${call.name}` } };
}

/** The user said yes → do it (with the server's own stored proposal). Returns the note's id. */
export async function runAction(
  deps: ToolDeps,
  userId: string,
  action: ChatAction,
): Promise<string> {
  const { notes } = deps;
  if (action.kind === 'add_debt') {
    const d = await deps.debts.create(userId, {
      direction: action.debtDirection ?? 'borrowed',
      person: { name: action.person ?? 'Someone' },
      amount: action.amount ?? 0,
      date: (action.date ? new Date(action.date) : new Date()).toISOString(),
      dueAt: action.dueAt ? new Date(action.dueAt).toISOString() : null,
      note:
        action.title.startsWith('Borrowed from') ||
        action.title.startsWith('Lent to')
          ? ''
          : action.title,
    });
    return String(d._id);
  }
  if (action.kind === 'add_expense') {
    const e = await deps.expenses.create(
      userId,
      {
        amount: action.amount ?? 0,
        type: action.expenseType ?? 'debit',
        category: action.category,
        note: action.title === action.category ? '' : action.title,
        date: (action.date ? new Date(action.date) : new Date()).toISOString(),
      },
      'chat',
    );
    return e._id.toString();
  }
  if (action.kind === 'complete_task' && action.noteId) {
    await notes.update(userId, action.noteId, { todo: { done: true } });
    return action.noteId;
  }
  const note = await notes.create(userId, {
    title: action.title,
    content: action.content ?? '',
    ...(action.kind === 'create_task'
      ? {
          todo: {
            done: false,
            dueAt: action.dueAt?.toISOString() ?? null,
            priority: action.priority ?? 'medium',
            ...(action.remind
              ? {
                  remind: {
                    ...action.remind,
                    custom: action.remind.custom.map((d) =>
                      new Date(d).toISOString(),
                    ),
                  },
                }
              : {}),
          },
        }
      : {}),
  });
  return note._id.toString();
}
