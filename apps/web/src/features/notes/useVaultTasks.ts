import { useCallback, useEffect, useState } from "react";
import { createNote, deleteNote, importTasks, listNotes, pendingTaskImport, updateNote } from "./api";
import type { Note, TodoInput } from "./types";

/**
 * ✅ Tasks = notes that have a to-do part (Wave 2 "One Vault").
 * Ticking is optimistic: the screen updates instantly, then saves (rolls back if saving fails).
 */
export function useVaultTasks() {
  const [tasks, setTasks] = useState<Note[] | null>(null);
  const [error, setError] = useState("");
  const [pendingImport, setPendingImport] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const [res, pend] = await Promise.all([listNotes({ type: "task", limit: 100 }), pendingTaskImport()]);
      setTasks(res.items);
      setPendingImport(pend.pending);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load tasks");
      setTasks((t) => t ?? []);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function add(input: { title: string; content?: string; todo?: TodoInput }) {
    await createNote({ title: input.title, content: input.content ?? "", todo: { priority: "medium", ...input.todo } });
    await refresh();
  }

  async function toggle(note: Note) {
    const done = !note.todo?.done;
    setTasks(
      (list) =>
        list?.map((t) => (t._id === note._id ? { ...t, todo: { ...t.todo!, done, doneAt: done ? new Date().toISOString() : undefined } } : t)) ?? null,
    );
    try {
      await updateNote(note._id, { todo: { done } });
    } catch (e) {
      setTasks((list) => list?.map((t) => (t._id === note._id ? note : t)) ?? null);
      setError(e instanceof Error ? e.message : "Couldn't update the task");
    }
  }

  async function remove(id: string) {
    await deleteNote(id);
    await refresh();
  }

  /** copy the old Tasks into the Vault (safe to run twice) */
  async function importOld() {
    const res = await importTasks();
    await refresh();
    return res.moved;
  }

  return { tasks, error, pendingImport, refresh, add, toggle, remove, importOld };
}
