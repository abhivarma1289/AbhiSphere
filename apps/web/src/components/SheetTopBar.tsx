import type { ReactNode } from "react";
import { AppBar, IconButton, Toolbar, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";

type Props = {
  title: string;
  onBack: () => void;
  /** right side, e.g. a "Save" button */
  action?: ReactNode;
};

/**
 * 📱 App-style top bar for full-screen sheets on phones:
 *   ←  Title                    Save
 * Back is top-left (where thumbs + habits expect it), the main action top-right.
 */
export default function SheetTopBar({ title, onBack, action }: Props) {
  return (
    <AppBar position="sticky" color="default" elevation={0} sx={{ borderBottom: 1, borderColor: "divider" }}>
      <Toolbar sx={{ gap: 1, px: { xs: 1 } }}>
        <IconButton edge="start" aria-label="back" onClick={onBack}>
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="h6" noWrap sx={{ flex: 1, minWidth: 0 }}>
          {title}
        </Typography>
        {action}
      </Toolbar>
    </AppBar>
  );
}
