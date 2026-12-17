import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, ButtonBase, Chip, CircularProgress, IconButton, InputBase, Stack, Typography } from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import CloseIcon from "@mui/icons-material/Close";
import StickyNote2OutlinedIcon from "@mui/icons-material/StickyNote2Outlined";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import HandshakeOutlinedIcon from "@mui/icons-material/HandshakeOutlined";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import FolderSharedOutlinedIcon from "@mui/icons-material/FolderSharedOutlined";
import { folderEmoji } from "../vault/folders";
import { usePageHeader } from "../../layouts/header";
import { useSmoothNavigate } from "../../lib/useSmoothNavigate";
import { money } from "../expenses/types";
import { searchEverything, type SearchResults } from "./api";

const RECENT_KEY = "aura.search.recent";
const loadRecent = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};
const saveRecent = (q: string) => {
  try {
    const list = [q, ...loadRecent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* fine */
  }
};
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });

const NOTE_ICON = { note: StickyNote2OutlinedIcon, task: TaskAltIcon, voice: MicNoneOutlinedIcon, document: DescriptionOutlinedIcon } as const;

function Row({ icon: Icon, title, sub, right, onClick }: { icon: typeof SearchIcon; title: string; sub?: string; right?: React.ReactNode; onClick: () => void }) {
  return (
    <ButtonBase onClick={onClick} sx={{ display: "flex", width: "100%", textAlign: "left", gap: 1.5, px: 1.5, py: 1.1, borderRadius: 3, "&:active": { bgcolor: "action.selected" } }}>
      <Icon sx={{ color: "text.secondary", flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: 500 }}>
          {title}
        </Typography>
        {sub && (
          <Typography variant="body2" color="text.secondary" sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            {sub}
          </Typography>
        )}
      </Box>
      {right}
    </ButtonBase>
  );
}

function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <Box sx={{ mt: 2.5 }}>
      <Typography variant="overline" color="text.secondary" sx={{ px: 1, letterSpacing: 1 }}>
        {title} · {count}
      </Typography>
      <Box sx={{ borderRadius: 4, border: 1, borderColor: "divider", p: 0.5 }}>{children}</Box>
    </Box>
  );
}

/**
 * 🔎 N5 — search EVERYTHING from one box: notes, tasks, documents, voice notes (smart search, finds meaning),
 * expenses, lend & borrow, vault documents and your past AI chats. Tap a result to open it.
 */
export default function SearchPage() {
  const navigate = useSmoothNavigate();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recent, setRecent] = useState(loadRecent);
  const abort = useRef<AbortController | null>(null);

  usePageHeader({ title: "Search" }, []);

  // search a moment after you stop typing (no request per letter)
  useEffect(() => {
    const term = q.trim();
    abort.current?.abort();
    if (term.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = window.setTimeout(() => {
      const c = new AbortController();
      abort.current = c;
      searchEverything(term, c.signal)
        .then((r) => {
          setResults(r);
          setError("");
        })
        .catch((e: unknown) => {
          if (!c.signal.aborted) setError(e instanceof Error ? e.message : "Search failed");
        })
        .finally(() => !c.signal.aborted && setLoading(false));
    }, 350);
    return () => window.clearTimeout(t);
  }, [q]);

  function open(path: string) {
    const term = q.trim();
    if (term) {
      saveRecent(term);
      setRecent(loadRecent());
    }
    navigate(path);
  }

  const docs = results?.documents ?? [];
  const total = results ? results.notes.length + results.expenses.length + results.debts.length + results.chats.length + docs.length : 0;

  return (
    <Box sx={{ maxWidth: 720, mx: "auto", pb: 6 }}>
      <Box>
        <Stack direction="row" alignItems="center" sx={{ bgcolor: "surface.main", borderRadius: 999, pl: 2, pr: 0.5, py: 0.25 }}>
          <SearchIcon sx={{ color: "text.secondary", mr: 1 }} />
          <InputBase
            autoFocus
            fullWidth
            placeholder="Search notes, tasks, expenses, people, documents…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            inputProps={{ maxLength: 120, "aria-label": "search everything", enterKeyHint: "search" }}
            sx={{ fontSize: 16, py: 1 }}
          />
          {loading ? (
            <CircularProgress size={20} sx={{ mx: 1.25 }} />
          ) : (
            q && (
              <IconButton onClick={() => setQ("")} aria-label="clear">
                <CloseIcon />
              </IconButton>
            )
          )}
        </Stack>

        {!q && recent.length > 0 && (
          <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 2 }}>
            {recent.map((r) => (
              <Chip key={r} label={r} variant="outlined" onClick={() => setQ(r)} />
            ))}
          </Stack>
        )}
        {!q && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2, px: 1 }}>
            Try a shop ("ravi kirana"), a person ("Jagadesh"), a topic from a note or an old chat ("goa trip").
          </Typography>
        )}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}

      {results && (
        <Box>
          <Group title="Notes & tasks" count={results.notes.length}>
            {results.notes.map((n) => (
              <Row
                key={n._id}
                icon={NOTE_ICON[n.kind]}
                title={n.title}
                sub={n.todo ? `${n.todo.done ? "✓ Done" : n.todo.dueAt ? `Due ${day(n.todo.dueAt)}` : "Task"}${n.content ? ` · ${n.content}` : ""}` : n.content}
                onClick={() => open(`/dashboard/notes/${n._id}`)}
              />
            ))}
          </Group>
          <Group title="Expenses" count={results.expenses.length}>
            {results.expenses.map((e) => (
              <Row
                key={e._id}
                icon={ReceiptLongOutlinedIcon}
                title={e.merchant || e.note || e.category}
                sub={[day(e.date), e.category, e.account].filter(Boolean).join(" · ")}
                right={
                  <Typography sx={{ fontWeight: 600, whiteSpace: "nowrap", color: e.type === "credit" ? "success.main" : "text.primary" }}>
                    {e.type === "debit" ? "−" : "+"}
                    {money(e.amount)}
                  </Typography>
                }
                onClick={() => {
                  const d = new Date(e.date);
                  open(`/dashboard/expenses?month=${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
                }}
              />
            ))}
          </Group>
          <Group title="Documents" count={docs.length}>
            {docs.map((d) => (
              <Row
                key={d._id}
                icon={FolderSharedOutlinedIcon}
                title={`${folderEmoji(d.folder)} ${d.title}`}
                sub={[d.folder, d.matched.length ? `matched ${d.matched.join(", ")}` : ""].filter(Boolean).join(" · ")}
                onClick={() => open(`/dashboard/vault/${d._id}`)}
              />
            ))}
          </Group>
          <Group title="Lend & borrow" count={results.debts.length}>
            {results.debts.map((d) => (
              <Row
                key={d._id}
                icon={HandshakeOutlinedIcon}
                title={d.direction === "borrowed" ? `You borrowed from ${d.person}` : `${d.person} owes you`}
                sub={[d.settled ? "Settled" : `${money(d.remaining)} left`, d.note].filter(Boolean).join(" · ")}
                right={<Typography sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>{money(d.amount)}</Typography>}
                onClick={() => open("/dashboard/expenses/debts")}
              />
            ))}
          </Group>
          <Group title="Chats" count={results.chats.length}>
            {results.chats.map((c) => (
              <Row key={c.conversationId} icon={ForumOutlinedIcon} title={c.title} sub={`${day(c.updatedAt)} · ${c.snippet}`} onClick={() => open(`/dashboard/chat?c=${c.conversationId}`)} />
            ))}
          </Group>

          {!loading && total === 0 && (
            <Typography color="text.secondary" sx={{ textAlign: "center", py: 5 }}>
              Nothing found for "{q.trim()}".
            </Typography>
          )}
          {/* 🤖 a question rather than a word? let the AI work it out */}
          <Button
            startIcon={<AutoAwesomeOutlinedIcon />}
            onClick={() => open(`/dashboard/chat?notes=1&q=${encodeURIComponent(q.trim())}`)}
            sx={{ mt: 2.5, textTransform: "none", borderRadius: 5 }}
            variant="outlined"
            fullWidth
          >
            Ask the AI: "{q.trim()}"
          </Button>
        </Box>
      )}
    </Box>
  );
}
