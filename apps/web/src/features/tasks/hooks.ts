import { useEffect, useState } from "react";
import type { Task } from "./types";
import type { Paginated } from "./types";
import { listTasks, createTask, deleteTask, updateTask } from "./api";

export function useTasks() {
  const [data, setData] = useState<Paginated<Task> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      setLoading(true);
      setError(null);
      const res = await listTasks({ page: 1, limit: 50 });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function addTask(payload: {
    title: string;
    description?: string;
    dueDate?: string;
    priority?: string;
  }) {
    await createTask(payload);
    await refresh();
  }

  async function removeTask(id: string) {
    await deleteTask(id);
    await refresh();
  }

  /** ✓ done ↔ to-do — updates the screen FIRST (feels instant), then saves; rolls back if saving fails */
  async function toggleDone(task: Task) {
    const status = task.status === "done" ? "todo" : "done";
    setData((d) => d && { ...d, items: d.items.map((t) => (t._id === task._id ? { ...t, status } : t)) });
    try {
      await updateTask(task._id, { status });
    } catch (e) {
      setData((d) => d && { ...d, items: d.items.map((t) => (t._id === task._id ? task : t)) });
      setError(e instanceof Error ? e.message : "Could not update the task");
    }
  }

  return { data, loading, error, refresh, addTask, removeTask, toggleDone };
}
