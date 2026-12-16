import { useEffect, useRef, useState } from "react";
import { Box, IconButton, Stack } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import CheckIcon from "@mui/icons-material/Check";

const BARS = 48;
const QUIET = 0.08;

type Props = {
  /** true while words are being recognised right now (→ tall waves) */
  talking: boolean;
  onCancel: () => void;
  onDone: () => void;
};

/**
 * 🎤 The app's ONE dictation look (chat box, notes search…): ✕ · scrolling live waves · ✓
 * The waves move right→left; they jump up while you're talking and go flat when you pause.
 */
export default function DictationBar({ talking, onCancel, onDone }: Props) {
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(QUIET));
  const talkingRef = useRef(talking);
  talkingRef.current = talking;

  useEffect(() => {
    const id = setInterval(() => {
      setLevels((prev) => {
        const next = talkingRef.current ? 0.35 + Math.random() * 0.65 : QUIET + Math.random() * 0.06;
        return [...prev.slice(1), next]; // scroll: drop the oldest, add the newest on the right
      });
    }, 90);
    return () => clearInterval(id);
  }, []);

  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={1}
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 6,
        px: 0.75,
        py: 0.5,
        bgcolor: "background.paper",
        minHeight: 56,
      }}
    >
      <IconButton aria-label="cancel dictation" onClick={onCancel}>
        <CloseIcon />
      </IconButton>

      {/* live waves */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="flex-end"
        sx={{ flex: 1, height: 36, gap: "3px", overflow: "hidden", minWidth: 0 }}
        aria-hidden
      >
        {levels.map((l, i) => (
          <Box
            key={i}
            sx={{
              flex: "0 0 3px",
              height: `${Math.max(l * 100, 8)}%`,
              borderRadius: 2,
              bgcolor: "text.primary",
              opacity: 0.25 + (i / BARS) * 0.75, // older bars fade out on the left
              transition: "height 90ms linear",
            }}
          />
        ))}
      </Stack>

      <IconButton
        aria-label="done"
        onClick={onDone}
        sx={{ bgcolor: "text.primary", color: "background.paper", "&:hover": { bgcolor: "text.secondary" } }}
      >
        <CheckIcon />
      </IconButton>
    </Stack>
  );
}
