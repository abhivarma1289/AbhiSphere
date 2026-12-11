import type { ToolCall, ToolDefinition } from '../ai/providers/chat-provider';
import type { NotesService } from '../notes/notes.service';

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
 *   - Read-only for now. Tools that CHANGE data (create / complete a task) will ask the user first.
 *   - Arguments are validated here; the AI can send anything.
 */

/** Dates the AI sends are the user's local days (India for now — same as todayLine()). */
const TZ_OFFSET = '+05:30';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TASKS = 25;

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
    title: n.title,
    done: n.todo?.done ?? false,
    due: n.todo?.dueAt ? when(new Date(n.todo.dueAt)) : 'no due date',
    priority: n.todo?.priority ?? 'normal',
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
