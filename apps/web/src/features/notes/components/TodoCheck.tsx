import { useState } from "react";
import { Box, ButtonBase } from "@mui/material";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import { PRIORITY_COLOR } from "../todoUtils";

/** the "done" green — same in light and dark, white check on top always reads well */
export const DONE_COLOR = "#22a861";

/**
 * The task tick.
 *   open → a ring in the priority colour (a faint check shows on hover / press)
 *   done → a solid green circle, the white check pops in with a little burst + a tiny vibration
 */
export default function TodoCheck({
  done,
  priority = "medium",
  onToggle,
  size = 30,
}: {
  done: boolean;
  priority?: string;
  onToggle: () => void;
  size?: number;
}) {
  const ring = PRIORITY_COLOR[priority] ?? "#9aa0a6";
  const [burst, setBurst] = useState(0); // counts YOUR ticks → the burst plays only when you tick, not on load
  return (
    <ButtonBase
      onClick={(e) => {
        e.stopPropagation(); // inside a clickable card → only tick, don't open the note
        if (!done) {
          navigator.vibrate?.(12); // 📳 a tiny "tick" on Android
          setBurst((b) => b + 1);
        }
        onToggle();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      aria-label={done ? "mark as not done" : "mark as done"}
      aria-pressed={done}
      sx={{
        position: "relative",
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: "50%",
        border: 2,
        borderColor: done ? DONE_COLOR : ring,
        bgcolor: done ? DONE_COLOR : "transparent",
        color: done ? "#fff" : ring,
        transition: "background-color .25s, border-color .25s, transform .15s",
        "&:active": { transform: "scale(.88)" },
        // open: a faint preview of the check on hover
        "& .tick": { opacity: done ? 1 : 0, transform: done ? "scale(1)" : "scale(.6)", transition: "opacity .2s, transform .35s cubic-bezier(.34,1.56,.64,1)" },
        "@media (hover: hover)": { "&:hover .tick": { opacity: done ? 1 : 0.45, transform: "scale(1)" } },
      }}
    >
      <CheckRoundedIcon className="tick" sx={{ fontSize: size * 0.68, strokeWidth: 1.5, stroke: "currentColor" }} />
      {/* ✨ the burst ring — only right after YOU tick it */}
      {done && burst > 0 && (
        <Box
          key={burst}
          aria-hidden
          sx={{
            position: "absolute",
            inset: -2,
            borderRadius: "50%",
            border: 2,
            borderColor: DONE_COLOR,
            pointerEvents: "none",
            animation: "tickBurst .55s ease-out forwards",
            "@keyframes tickBurst": { from: { transform: "scale(1)", opacity: 0.7 }, to: { transform: "scale(1.9)", opacity: 0 } },
            "html[data-motion='reduced'] &": { display: "none" },
          }}
        />
      )}
    </ButtonBase>
  );
}
