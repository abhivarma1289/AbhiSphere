import type { ToolCall, ToolDefinition } from '../ai/providers/chat-provider';
import type { NotesService } from '../notes/notes.service';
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
  notes: NotesService,
  userId: string, // 🔒 from the verified token — never from the AI
  call: ToolCall,
): Promise<ToolRun> {
  try {
    if (call.name === 'list_tasks')
      return await listTasks(notes, userId, call.args);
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

// ─────────────── ✍️ Tools that CHANGE data — always "propose → you confirm" (Wave 3 step 2b) ───────────────
//
// The AI never saves anything itself. Its call becomes a PROPOSAL (a card with Save / Cancel).
// Only when the user taps Save (or says "yes" in voice mode) does OUR server run it — using the
// proposal it stored itself, so nothing the browser sends can change WHAT gets saved.

export type ActionKind = 'create_task' | 'create_note' | 'complete_task';

export interface ChatAction {
  id: string; // random, for the Save / Cancel buttons
  kind: ActionKind;
  title: string;
  content?: string;
  dueAt?: Date;
  priority?: 'low' | 'medium' | 'high';
  remind?: RemindValue; // create_task: 🔔 reminder settings (N13)
  noteId?: string; // complete_task: which task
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
  name === 'create_task' || name === 'create_note' || name === 'complete_task';

/**
 * The AI's call → a validated PROPOSAL (nothing saved). Returns what to tell the AI too.
 * `action` is undefined when the arguments were unusable.
 */
export async function proposeAction(
  notes: NotesService,
  userId: string, // 🔒 from the verified token
  call: ToolCall,
  id: string,
): Promise<{ action?: ChatAction; result: unknown }> {
  const a = call.args;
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
  notes: NotesService,
  userId: string,
  action: ChatAction,
): Promise<string> {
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
