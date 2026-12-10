import { IconButton } from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import { PRIORITY_COLOR } from "../todoUtils";

/** The ✓ circle: ring in the priority colour; tap → fills with a bouncy check. */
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
  return (
    <IconButton
      onClick={(e) => {
        e.stopPropagation(); // inside a clickable card → only tick, don't open the note
        onToggle();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      aria-label={done ? "mark as not done" : "mark as done"}
      sx={{
        width: size,
        height: size,
        p: 0,
        flexShrink: 0,
        border: 2,
        borderColor: done ? "primary.main" : PRIORITY_COLOR[priority] ?? "divider",
        bgcolor: done ? "primary.main" : "transparent",
        color: "background.default",
        transition: "all .25s cubic-bezier(.16,1,.3,1)",
        "&:hover": { bgcolor: done ? "primary.main" : "action.hover" },
        "&:active": { transform: "scale(.85)" },
      }}
    >
      <CheckIcon sx={{ fontSize: size * 0.6, transform: done ? "scale(1)" : "scale(0)", transition: "transform .3s cubic-bezier(.34,1.56,.64,1)" }} />
    </IconButton>
  );
}
