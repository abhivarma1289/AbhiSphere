import {
  Box,
  Button,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import type { ConversationSummary } from "../api";

interface Props {
  conversations: ConversationSummary[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (c: ConversationSummary) => void;
  onDeleteAll: () => void;
}

/** "Today 14:05" / "Yesterday" / "12 Nov" — short enough for a phone list. */
function when(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const days = Math.floor((now.setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

export default function ConversationList({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  onDeleteAll,
}: Props) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <Box sx={{ p: 1.5 }}>
        <Button fullWidth variant="contained" startIcon={<AddIcon />} onClick={onNew} sx={{ minHeight: 44 }}>
          New chat
        </Button>
      </Box>

      <List dense sx={{ flex: 1, overflowY: "auto", py: 0 }}>
        {conversations.map((c) => (
          <ListItem
            key={c._id}
            disablePadding
            secondaryAction={
              <Tooltip title="Delete chat">
                <IconButton edge="end" aria-label={`delete ${c.title}`} onClick={() => onDelete(c)}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            }
          >
            <ListItemButton selected={c._id === activeId} onClick={() => onSelect(c._id)} sx={{ minHeight: 52, pr: 6 }}>
              <ListItemText
                primary={c.title}
                secondary={when(c.updatedAt)}
                slotProps={{ primary: { noWrap: true } }}
              />
            </ListItemButton>
          </ListItem>
        ))}
        {conversations.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>
            No chats yet.
          </Typography>
        )}
      </List>

      {conversations.length > 0 && (
        <Box sx={{ p: 1.5, borderTop: 1, borderColor: "divider" }}>
          <Button fullWidth color="error" startIcon={<DeleteOutlineIcon />} onClick={onDeleteAll}>
            Delete all chats
          </Button>
        </Box>
      )}
    </Box>
  );
}
