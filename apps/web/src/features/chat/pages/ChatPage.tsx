import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  SwipeableDrawer,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddCommentOutlinedIcon from "@mui/icons-material/AddCommentOutlined";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import StopIcon from "@mui/icons-material/Stop";
import ReactMarkdown from "react-markdown";
import { useNavigate } from "react-router-dom";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import {
  deleteAllConversations,
  deleteConversation,
  getConversation,
  listConversations,
  streamChatMessage,
  type ChatMessage,
  type ConversationSummary,
} from "../api";
import ConversationList from "../components/ConversationList";
import { useSpeechRecognition } from "../../voice/useSpeechRecognition";
import { useSpeechLang } from "../../voice/speech-langs";
import { usePageHeader } from "../../../layouts/header";
import { useBackButton } from "../../../lib/useBackButton";
import SpeakButton from "../../voice/SpeakButton";
import { speakText, stopSpeaking } from "../../voice/speaker";
import VoiceScreen, { type VoicePhase } from "../components/VoiceScreen";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import DictationBar from "../components/DictationBar";

/** ChatGPT-style filled round button (send / stop / voice) */
const roundButton = {
  width: 40,
  height: 40,
  bgcolor: "text.primary",
  color: "background.paper",
  "&:hover": { bgcolor: "text.secondary" },
  "&.Mui-disabled": { bgcolor: "action.disabledBackground", color: "action.disabled" },
} as const;

const SUGGESTIONS = [
  "Plan my day in 5 bullet points",
  "Explain embeddings like I'm 10",
  "Give me a quick healthy dinner idea",
];

/** "…saving [1] and [3]." → {1, 3} — which sources the answer really used. */
function citedNumbers(text: string): Set<number> {
  return new Set([...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
}

export default function ChatPage() {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [listOpen, setListOpen] = useState(false); // phone: chat list drawer
  useBackButton(listOpen, () => setListOpen(false)); // 📱 phone Back closes the list

  // 👉 swipe RIGHT anywhere on the chat → open your chats (like the ChatGPT/Gemini apps)
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      touchStart.current = { x: t.clientX, y: t.clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const start = touchStart.current;
      touchStart.current = null;
      if (!start || isDesktop) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      // clearly sideways (not a scroll) and far enough
      if (dx > 70 && Math.abs(dx) > Math.abs(dy) * 2) setListOpen(true);
    },
  };
  const [toDelete, setToDelete] = useState<ConversationSummary | "all" | null>(null);
  const navigate = useNavigate();

  // 📚 RAG switch — remembered on this device (a convenience, so localStorage is fine)
  const [useNotes, setUseNotes] = useState<boolean>(() => {
    try {
      return localStorage.getItem("abhisphere.chat.useNotes") === "1";
    } catch {
      return false;
    }
  });
  function toggleUseNotes() {
    setUseNotes((on) => {
      try {
        localStorage.setItem("abhisphere.chat.useNotes", on ? "0" : "1");
      } catch {
        /* fine — just not remembered */
      }
      return !on;
    });
  }

  const controllerRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // 🎤 voice → appended to the input box (you review it, then send)
  // 🎧 Voice mode → collected separately and sent by itself when you pause
  const [speechLang] = useSpeechLang();
  const [voiceMode, setVoiceMode] = useState(false);
  const [voicePhase, setVoicePhase] = useState<VoicePhase>("idle");
  const [voiceNote, setVoiceNote] = useState("");
  const voiceModeRef = useRef(false); // callbacks below need the CURRENT value
  const voicePhaseRef = useRef<VoicePhase>("idle");
  const heardRef = useRef("");
  const [heard, setHeard] = useState(""); // captions: what you said
  const [aiCaption, setAiCaption] = useState(""); // captions: the AI sentence being spoken
  const setPhase = (p: VoicePhase) => {
    voicePhaseRef.current = p;
    setVoicePhase(p);
  };

  const [dictating, setDictating] = useState(false); // 🎤 ChatGPT-style waves bar
  const inputBeforeDictation = useRef("");
  const discardDictation = useRef(false);

  const speech = useSpeechRecognition(
    (text) => {
      if (!voiceModeRef.current && discardDictation.current) return; // ✕ pressed → throw it away
      if (voiceModeRef.current) {
        heardRef.current = `${heardRef.current} ${text}`.trim();
        setHeard(heardRef.current);
      }
      else setInput((prev) => (prev ? `${prev.trimEnd()} ${text.trim()}` : text.trim()));
    },
    // the mic stopped (you paused) → in Voice mode, that's "send"
    () => {
      if (!voiceModeRef.current) {
        setDictating(false);
        return;
      }
      if (voicePhaseRef.current !== "listening") return;
      const question = heardRef.current.trim();
      heardRef.current = "";
      if (question) void talk(question);
      else {
        setVoiceNote("Didn't catch that — tap to talk");
        setPhase("idle");
      }
    },
  );

  function startDictation() {
    inputBeforeDictation.current = input;
    discardDictation.current = false;
    setDictating(true);
    speech.start(speechLang); // keeps listening until ✓ or ✕
  }

  function finishDictation(keep: boolean) {
    if (!keep) {
      discardDictation.current = true;
      setInput(inputBeforeDictation.current); // ✕ = as if you never spoke
    }
    speech.stop();
    setDictating(false);
  }

  function listen() {
    stopSpeaking();
    heardRef.current = "";
    setHeard("");
    setAiCaption("");
    setVoiceNote("");
    setPhase("listening");
    speech.start(speechLang, { continuous: false }); // ends by itself when you pause
  }

  /** One voice turn: send → wait for the full answer → read it → listen again. */
  async function talk(question: string) {
    setPhase("thinking");
    const answer = await send(question);
    if (!voiceModeRef.current) return;
    if (!answer) {
      setPhase("idle");
      return;
    }
    setPhase("speaking");
    speakText(answer, speechLang, {
      id: "voice-mode",
      onSentence: setAiCaption, // karaoke-style captions
      onEnd: () => voiceModeRef.current && listen(), // 🔁 conversation continues
    });
  }

  function startVoiceMode() {
    if (!speech.supported) {
      setError("Voice mode needs speech recognition (Chrome on Android, or Safari).");
      return;
    }
    voiceModeRef.current = true;
    setVoiceMode(true);
    listen();
  }

  function exitVoiceMode() {
    voiceModeRef.current = false;
    setVoiceMode(false);
    setPhase("idle");
    setVoiceNote("");
    if (speech.listening) speech.stop();
    stopSpeaking();
  }

  /** The big orb: talk / send now / cancel thinking / interrupt and talk */
  function onOrb() {
    const p = voicePhaseRef.current;
    if (p === "listening") speech.stop(); // → onEnd → send
    else if (p === "thinking") {
      stop(); // cancel the answer
      setPhase("idle");
    } else listen(); // idle, or speaking → interrupt and talk
  }

  /** The mic button: listening → pause (nothing is sent) · otherwise → talk */
  function onMic() {
    if (voicePhaseRef.current === "listening") {
      heardRef.current = "";
      setHeard("");
      setPhase("idle"); // first, so the mic's "ended" event doesn't send anything
      speech.stop();
    } else listen();
  }

  // leaving the chat page ends Voice mode (mic + voice off)
  useEffect(() => () => {
    voiceModeRef.current = false;
    stopSpeaking();
  }, []);

  const refreshList = useCallback(async () => {
    try {
      setConversations(await listConversations());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load chats");
    }
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  // keep the newest message in view (also while the reply streams in)
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  // leaving the page mid-reply → cancel the request
  useEffect(() => () => controllerRef.current?.abort(), []);

  async function openConversation(id: string) {
    controllerRef.current?.abort();
    setListOpen(false);
    setError("");
    try {
      const c = await getConversation(id);
      setActiveId(c._id);
      setMessages(c.messages);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open chat");
    }
  }

  function newChat() {
    controllerRef.current?.abort();
    setActiveId(null);
    setMessages([]);
    setInput("");
    setError("");
    setListOpen(false);
  }

  /** Sends a message and streams the answer. Returns the full answer ('' if it failed). */
  async function send(text = input): Promise<string> {
    const message = text.trim();
    if (!message || streaming) return "";
    if (speech.listening && !voiceModeRef.current) speech.stop();
    let answer = "";

    setError("");
    setInput("");
    // show my message + an empty AI bubble right away; chunks fill the AI bubble
    setMessages((prev) => [...prev, { role: "user", content: message }, { role: "assistant", content: "" }]);
    setStreaming(true);

    const controller = new AbortController();
    controllerRef.current = controller;

    await streamChatMessage(
      { conversationId: activeId ?? undefined, message, useNotes },
      {
        onMeta: (data) => {
          if (typeof data.conversationId === "string") setActiveId(data.conversationId);
        },
        onChunk: (piece) => {
          answer += piece;
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, content: last.content + piece };
            return copy;
          });
        },
        onEvent: (name, data) => {
          // RAG: which notes the AI was given → chips under the (still empty) AI bubble
          if (name === "sources" && Array.isArray(data.sources)) {
            const sources = data.sources as ChatMessage["sources"];
            setMessages((prev) => {
              const copy = [...prev];
              copy[copy.length - 1] = { ...copy[copy.length - 1], sources };
              return copy;
            });
          }
        },
        onDone: () => {},
        onError: (msg) => {
          setError(msg);
          // drop the AI bubble if nothing arrived
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return last?.role === "assistant" && !last.content ? prev.slice(0, -1) : prev;
          });
        },
      },
      controller.signal,
    );

    setStreaming(false);
    controllerRef.current = null;
    void refreshList(); // new chat appears / moves to the top
    return controller.signal.aborted ? "" : answer;
  }

  function stop() {
    controllerRef.current?.abort(); // server saves the partial reply (its `finally`)
  }

  async function confirmDelete() {
    const target = toDelete;
    setToDelete(null);
    if (!target) return;
    try {
      if (target === "all") {
        await deleteAllConversations();
        newChat();
      } else {
        await deleteConversation(target._id);
        if (target._id === activeId) newChat();
      }
      await refreshList();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    }
  }

  const list = (
    <ConversationList
      conversations={conversations}
      activeId={activeId}
      onSelect={(id) => void openConversation(id)}
      onNew={newChat}
      onDelete={(c) => setToDelete(c)}
      onDeleteAll={() => setToDelete("all")}
    />
  );

  const activeTitle = conversations.find((c) => c._id === activeId)?.title ?? "New chat";

  // 📱 phones: chat title + "your chats" + "new chat" live in the app's top bar
  usePageHeader(
    isDesktop
      ? {}
      : {
          title: activeTitle,
          actions: (
            <>
              <IconButton onClick={() => setListOpen(true)} aria-label="open chat list">
                <ForumOutlinedIcon />
              </IconButton>
              <IconButton edge="end" onClick={newChat} aria-label="new chat">
                <AddCommentOutlinedIcon />
              </IconButton>
            </>
          ),
        },
    [isDesktop, activeTitle, activeId],
  );

  return (
    <Box
      sx={{
        // fill the screen under the app bar; the message list scrolls, the input stays at the bottom
        // phones: minus the top bar, the tab bar and the page padding
        height: {
          xs: "calc(100dvh - 56px - 24px - var(--bottom-nav, 0px) - env(safe-area-inset-top))",
          md: "calc(100dvh - 64px - 48px)",
        },
        display: "flex",
        gap: 2,
        minHeight: 0,
      }}
    >
      {/* Desktop: chat list always visible on the left */}
      {isDesktop && (
        <Paper variant="outlined" sx={{ width: 280, flexShrink: 0, overflow: "hidden" }}>
          {list}
        </Paper>
      )}

      {/* Phone: chat list slides in */}
      {!isDesktop && (
        // drag it LEFT to close (built in); opening = swipe RIGHT on the chat (see onTouchEnd below).
        // Edge-swipe-to-open is off: on Android the screen edge is the system Back gesture.
        <SwipeableDrawer
          anchor="left"
          open={listOpen}
          onOpen={() => setListOpen(true)}
          onClose={() => setListOpen(false)}
          disableSwipeToOpen
          slotProps={{ paper: { sx: { width: "85vw", maxWidth: 320 } } }}
        >
          {list}
        </SwipeableDrawer>
      )}

      <Box
        {...swipeHandlers}
        sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", minHeight: 0 }}
      >
        {/* Desktop header: title · new chat (phones: these are in the app's top bar) */}
        {isDesktop && (
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
          {!isDesktop && (
            <Tooltip title="Your chats">
              <IconButton onClick={() => setListOpen(true)} aria-label="open chat list">
                <ForumOutlinedIcon />
              </IconButton>
            </Tooltip>
          )}
          <Typography variant="h6" noWrap sx={{ flex: 1, minWidth: 0 }}>
            {activeTitle}
          </Typography>
          <Tooltip title="New chat">
            <IconButton onClick={newChat} aria-label="new chat">
              <AddCommentOutlinedIcon />
            </IconButton>
          </Tooltip>
        </Stack>
        )}

        {/* Messages */}
        <Box sx={{ flex: 1, overflowY: "auto", minHeight: 0, px: { xs: 0.5, sm: 1 } }}>
          {messages.length === 0 ? (
            <Stack alignItems="center" justifyContent="center" spacing={2} sx={{ height: "100%", textAlign: "center", px: 2 }}>
              <Typography variant="h5" fontWeight={700}>
                How can I help?
              </Typography>
              <Typography color="text.secondary">I remember everything you say in this chat.</Typography>
              <Stack direction="row" flexWrap="wrap" justifyContent="center" gap={1}>
                {SUGGESTIONS.map((s) => (
                  <Chip key={s} label={s} onClick={() => void send(s)} variant="outlined" />
                ))}
              </Stack>
            </Stack>
          ) : (
            <Stack spacing={1.5} sx={{ py: 1 }}>
              {messages.map((m, i) => {
                const mine = m.role === "user";
                const isTyping = !mine && !m.content && streaming && i === messages.length - 1;
                return (
                  <Box key={i} sx={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
                    <Box
                      sx={{
                        maxWidth: { xs: "88%", sm: "75%" },
                        px: 1.75,
                        py: 1,
                        borderRadius: 3,
                        borderBottomRightRadius: mine ? 6 : undefined,
                        borderBottomLeftRadius: mine ? undefined : 6,
                        bgcolor: mine ? "primary.main" : "action.hover",
                        color: mine ? "primary.contrastText" : "text.primary",
                        overflowWrap: "anywhere",
                        "& p": { my: 0.5 },
                        "& ul, & ol": { my: 0.5, pl: 2.5 },
                        "& pre": { overflowX: "auto" },
                      }}
                    >
                      {mine ? (
                        <Typography sx={{ whiteSpace: "pre-wrap" }}>{m.content}</Typography>
                      ) : isTyping ? (
                        <Typography color="text.secondary">Thinking…</Typography>
                      ) : (
                        <ReactMarkdown>{m.content}</ReactMarkdown>
                      )}
                      {/* 🔊 read this answer aloud (once it has finished streaming) */}
                      {!mine && m.content && !(streaming && i === messages.length - 1) && (
                        <Box sx={{ display: "flex", justifyContent: "flex-end", mt: -0.5, mb: -0.75, mr: -1 }}>
                          <SpeakButton text={m.content} />
                        </Box>
                      )}
                      {/* RAG sources: [1] Note title — tap to open the note */}
                      {!mine && m.sources && m.sources.length > 0 && (
                        <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 1 }}>
                          {m.sources.map((s, n) =>
                            // only show sources the answer actually CITES ([1], [2]…), keep their number
                            !citedNumbers(m.content).has(n + 1) ? null : (
                            <Chip
                              key={s.noteId}
                              size="small"
                              variant="outlined"
                              icon={<MenuBookOutlinedIcon />}
                              label={`[${n + 1}] ${s.title}`}
                              onClick={() => navigate(`/dashboard/notes?open=${s.noteId}`)}
                              sx={{ maxWidth: "100%" }}
                            />
                            ),
                          )}
                        </Stack>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          )}
          <div ref={bottomRef} />
        </Box>

        {error && (
          <Alert severity="error" onClose={() => setError("")} sx={{ mt: 1 }}>
            {error}
          </Alert>
        )}
        {speech.error && (
          <Alert severity="warning" sx={{ mt: 1 }}>
            {speech.error}
          </Alert>
        )}

        {/* Input bar — bottom, thumb reach. Enter = send, Shift+Enter = new line */}
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          sx={{ pt: 1, pb: "env(safe-area-inset-bottom)" }}
        >
          <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
            <Chip
              icon={<MenuBookOutlinedIcon />}
              label={useNotes ? "Using my notes" : "Use my notes"}
              color={useNotes ? "primary" : "default"}
              variant={useNotes ? "filled" : "outlined"}
              onClick={toggleUseNotes}
              aria-pressed={useNotes}
              sx={{ minHeight: 36 }}
            />
          </Stack>
          {dictating ? (
            <DictationBar
              talking={!!speech.interim}
              onCancel={() => finishDictation(false)}
              onDone={() => finishDictation(true)}
            />
          ) : (
            <TextField
              fullWidth
              multiline
              maxRows={5}
              placeholder="Message…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              slotProps={{
                htmlInput: { maxLength: 5000, enterKeyHint: "send" },
                input: {
                  sx: { borderRadius: 6, alignItems: "flex-end", pr: 0.75 },
                  endAdornment: (
                    <InputAdornment position="end" sx={{ alignSelf: "flex-end", mb: 1, gap: 0.5 }}>
                      {/* 🎤 dictate into the box */}
                      {speech.supported && !streaming && (
                        <IconButton aria-label="dictate" onClick={startDictation}>
                          <MicNoneOutlinedIcon />
                        </IconButton>
                      )}
                      {/* the round button: stop · send · or 🎧 voice conversation (empty box) */}
                      {streaming ? (
                        <IconButton aria-label="stop" onClick={stop} sx={roundButton}>
                          <StopIcon />
                        </IconButton>
                      ) : input.trim() || !speech.supported ? (
                        <IconButton aria-label="send" type="submit" disabled={!input.trim()} sx={roundButton}>
                          <ArrowUpwardIcon />
                        </IconButton>
                      ) : (
                        <IconButton aria-label="start voice conversation" onClick={startVoiceMode} sx={roundButton}>
                          <GraphicEqIcon />
                        </IconButton>
                      )}
                    </InputAdornment>
                  ),
                },
              }}
            />
          )}
        </Box>
      </Box>

      {/* 🎧 full-screen voice conversation */}
      <VoiceScreen
        open={voiceMode}
        phase={voicePhase}
        heard={[heard, speech.interim].filter(Boolean).join(" ")}
        aiCaption={aiCaption}
        note={voiceNote || speech.error}
        useNotes={useNotes}
        onOrb={onOrb}
        onMic={onMic}
        onExit={exitVoiceMode}
      />

      <Dialog open={toDelete !== null} onClose={() => setToDelete(null)}>
        <DialogTitle>{toDelete === "all" ? "Delete all chats?" : "Delete chat?"}</DialogTitle>
        <DialogContent>
          {toDelete === "all"
            ? "Every conversation will be permanently deleted."
            : `“${toDelete?.title}” will be permanently deleted.`}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(null)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={() => void confirmDelete()}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
