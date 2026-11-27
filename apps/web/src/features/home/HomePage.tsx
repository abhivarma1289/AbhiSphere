import { Link as RouterLink } from "react-router-dom";
import { Box, Card, CardActionArea, CardContent, Typography } from "@mui/material";
import { getAuth } from "firebase/auth";
import ChecklistIcon from "@mui/icons-material/Checklist";
import StickyNote2Icon from "@mui/icons-material/StickyNote2";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ForumIcon from "@mui/icons-material/Forum";
import EventNoteIcon from "@mui/icons-material/EventNote";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";

const TILES = [
  { to: "/dashboard/chat", label: "AI Chat", hint: "Talk & remember", icon: ForumIcon },
  { to: "/dashboard/ai", label: "AI Tools", hint: "Summarize, translate", icon: AutoAwesomeIcon },
  { to: "/dashboard/notes", label: "Notes", hint: "Write & find", icon: StickyNote2Icon },
  { to: "/dashboard/tasks", label: "Tasks", hint: "To-dos", icon: ChecklistIcon },
  { to: "/dashboard/meetings", label: "Meetings", hint: "Coming soon", icon: EventNoteIcon },
  { to: "/dashboard/expenses", label: "Expenses", hint: "Coming soon", icon: ReceiptLongIcon },
];

/** Home: big tap targets — 2 per row on phones, more on wider screens. */
export default function HomePage() {
  const name = getAuth().currentUser?.displayName?.split(" ")[0];

  return (
    <Box sx={{ maxWidth: 900, mx: "auto" }}>
      <Typography
        variant="h4"
        fontWeight={700}
        sx={{ fontSize: { xs: "1.6rem", sm: "2.125rem" }, mb: 2 }}
      >
        {name ? `Hi ${name} 👋` : "Welcome 👋"}
      </Typography>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(3, 1fr)" },
          gap: { xs: 1.5, sm: 2 },
        }}
      >
        {TILES.map(({ to, label, hint, icon: Icon }) => (
          <Card key={to} variant="outlined">
            <CardActionArea component={RouterLink} to={to} sx={{ height: "100%" }}>
              <CardContent sx={{ minHeight: { xs: 110, sm: 130 } }}>
                <Icon color="primary" sx={{ fontSize: 32 }} />
                <Typography variant="subtitle1" fontWeight={600} sx={{ mt: 1 }}>
                  {label}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {hint}
                </Typography>
              </CardContent>
            </CardActionArea>
          </Card>
        ))}
      </Box>
    </Box>
  );
}
