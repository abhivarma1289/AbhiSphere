import { Outlet, NavLink, Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import {
  AppBar,
  Avatar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Paper,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type { SvgIconComponent } from "@mui/icons-material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import HomeIcon from "@mui/icons-material/Home";
import StickyNote2OutlinedIcon from "@mui/icons-material/StickyNote2Outlined";
import StickyNote2Icon from "@mui/icons-material/StickyNote2";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import ForumIcon from "@mui/icons-material/Forum";
import ChecklistOutlinedIcon from "@mui/icons-material/ChecklistOutlined";
import ChecklistIcon from "@mui/icons-material/Checklist";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import { useState } from "react";
import { getAuth } from "firebase/auth";
import { HeaderContext, type HeaderConfig } from "./header";

const SIDEBAR_WIDTH = 232;
const BOTTOM_NAV_HEIGHT = 64;

type Page = {
  to: string;
  label: string;
  icon: SvgIconComponent;
  activeIcon?: SvgIconComponent;
  tab?: boolean; // shown in the phone's bottom tab bar
};

const PAGES: Page[] = [
  { to: "/dashboard", label: "Home", icon: HomeOutlinedIcon, activeIcon: HomeIcon, tab: true },
  { to: "/dashboard/notes", label: "Notes", icon: StickyNote2OutlinedIcon, activeIcon: StickyNote2Icon, tab: true },
  { to: "/dashboard/chat", label: "AI Chat", icon: ForumOutlinedIcon, activeIcon: ForumIcon, tab: true },
  { to: "/dashboard/tasks", label: "Tasks", icon: ChecklistOutlinedIcon, activeIcon: ChecklistIcon, tab: true },
  { to: "/dashboard/ai", label: "AI Tools", icon: AutoAwesomeOutlinedIcon },
  { to: "/dashboard/meetings", label: "Meetings", icon: EventNoteOutlinedIcon },
  { to: "/dashboard/expenses", label: "Expenses", icon: ReceiptLongOutlinedIcon },
];

const PROFILE = "/dashboard/profile";

function titleFor(path: string): string {
  if (path === PROFILE) return "Profile";
  return PAGES.find((p) => p.to === path)?.label ?? "AbhiSphere";
}

/** The signed-in user's photo, or the first letter of their name/email. */
function UserAvatar({ size = 28, active = false }: { size?: number; active?: boolean }) {
  const user = getAuth().currentUser;
  const letter = (user?.displayName || user?.email || "?").charAt(0).toUpperCase();
  return (
    <Avatar
      src={user?.photoURL ?? undefined}
      alt={user?.displayName ?? "Profile"}
      sx={{
        width: size,
        height: size,
        fontSize: size * 0.45,
        bgcolor: "primary.main",
        outline: active ? "2px solid" : "none",
        outlineColor: "text.primary",
        outlineOffset: 2,
      }}
    >
      {letter}
    </Avatar>
  );
}

/**
 * App shell.
 * 📱 Phones (< 900px): slim top bar (← back on inner pages + title) and an
 *    Instagram-style bottom tab bar: Home · Notes · Chat · Tasks · Profile.
 * 💻 Desktop: a fixed sidebar with icons; profile avatar top-right.
 * Theme + logout live on the Profile page, not in the header.
 */
export default function DashboardLayout() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [header, setHeader] = useState<HeaderConfig>({}); // what the current page put in the top bar

  const isTab = pathname === PROFILE || PAGES.some((p) => p.tab && p.to === pathname);
  const showBottomNav = isMobile; // same on EVERY page — tabs never jump around
  const showBack = isMobile && !isTab; // inner pages (AI Tools, Meetings…) → ← Home
  const tabValue = pathname === PROFILE ? PROFILE : PAGES.find((p) => p.tab && p.to === pathname)?.to ?? false;

  return (
    <Box
      sx={{
        display: "flex",
        minHeight: "100dvh",
        bgcolor: "background.default",
        // pages use this to keep floating buttons above the tab bar
        "--bottom-nav": showBottomNav ? `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom))` : "0px",
      }}
    >
      {/* ── top bar ── */}
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{
          zIndex: (t) => t.zIndex.drawer + 1,
          bgcolor: "background.paper",
          borderBottom: 1,
          borderColor: "divider",
          pt: "env(safe-area-inset-top)",
        }}
      >
        <Toolbar sx={{ gap: 1, minHeight: { xs: 56 }, px: { xs: 1.5, md: 2 } }}>
          {showBack && (
            <IconButton edge="start" aria-label="back" onClick={() => navigate("/dashboard")}>
              <ArrowBackIcon />
            </IconButton>
          )}
          {isMobile ? (
            <>
              <Typography
                variant="h6"
                fontWeight={800}
                noWrap
                sx={{ flex: 1, minWidth: 0, fontSize: 21, letterSpacing: -0.3 }}
              >
                {header.title ?? (pathname === "/dashboard" ? "AbhiSphere" : titleFor(pathname))}
              </Typography>
              {header.actions}
            </>
          ) : (
            <>
              <Typography
                variant="h6"
                fontWeight={800}
                component={RouterLink}
                to="/dashboard"
                sx={{ width: SIDEBAR_WIDTH - 16, color: "text.primary", textDecoration: "none", letterSpacing: -0.3 }}
              >
                AbhiSphere
              </Typography>
              <Typography variant="subtitle1" fontWeight={600} color="text.secondary" noWrap sx={{ flex: 1 }}>
                {titleFor(pathname)}
              </Typography>
              {header.actions}
              <Tooltip title="Profile & settings">
                <IconButton component={RouterLink} to={PROFILE} aria-label="profile" sx={{ p: 0.5 }}>
                  <UserAvatar size={32} active={pathname === PROFILE} />
                </IconButton>
              </Tooltip>
            </>
          )}
        </Toolbar>
      </AppBar>

      {/* ── desktop sidebar ── */}
      {!isMobile && (
        <Drawer
          variant="permanent"
          sx={{
            width: SIDEBAR_WIDTH,
            flexShrink: 0,
            "& .MuiDrawer-paper": { width: SIDEBAR_WIDTH, boxSizing: "border-box", borderRight: 1, borderColor: "divider" },
          }}
        >
          <Toolbar />
          <List sx={{ px: 1.5, py: 2 }}>
            {[...PAGES, { to: PROFILE, label: "Profile", icon: HomeOutlinedIcon }].map((p) => {
              const active = pathname === p.to;
              const Icon = active && p.activeIcon ? p.activeIcon : p.icon;
              return (
                <ListItemButton
                  key={p.to}
                  component={NavLink}
                  to={p.to}
                  end
                  sx={{
                    borderRadius: 2,
                    mb: 0.5,
                    py: 1,
                    color: active ? "text.primary" : "text.secondary",
                    bgcolor: active ? "action.selected" : "transparent",
                    "&:hover": { bgcolor: "action.hover" },
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 40, color: "inherit" }}>
                    {p.to === PROFILE ? <UserAvatar size={24} /> : <Icon />}
                  </ListItemIcon>
                  <ListItemText primary={p.label} slotProps={{ primary: { fontWeight: active ? 700 : 500 } }} />
                </ListItemButton>
              );
            })}
          </List>
        </Drawer>
      )}

      {/* ── page ── */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          px: { xs: 1.5, sm: 3 },
          pt: { xs: 1.5, sm: 3 },
          pb: showBottomNav ? "calc(var(--bottom-nav) + 12px)" : { xs: 1.5, sm: 3 },
        }}
      >
        <Toolbar sx={{ mt: "env(safe-area-inset-top)" }} />
        <Box sx={{ maxWidth: 1100, mx: "auto" }}>
          <HeaderContext.Provider value={setHeader}>
            <Outlet />
          </HeaderContext.Provider>
        </Box>
      </Box>

      {/* ── phone bottom tab bar ── */}
      {showBottomNav && (
        <Paper
          elevation={0}
          sx={{
            position: "fixed",
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: (t) => t.zIndex.appBar,
            borderTop: 1,
            borderColor: "divider",
            pb: "env(safe-area-inset-bottom)",
          }}
        >
          <BottomNavigation
            value={tabValue}
            onChange={(_, to: string) => navigate(to)}
            sx={{
              height: BOTTOM_NAV_HEIGHT,
              bgcolor: "background.paper",
              "& .MuiBottomNavigationAction-root": { minWidth: 0, color: "text.secondary" },
              "& .Mui-selected": { color: "text.primary" },
              "& .MuiBottomNavigationAction-label": { fontSize: 11, mt: 0.25 },
              "& .MuiBottomNavigationAction-label.Mui-selected": { fontSize: 11, fontWeight: 700 },
            }}
          >
            {PAGES.filter((p) => p.tab).map((p) => {
              const Icon = pathname === p.to && p.activeIcon ? p.activeIcon : p.icon;
              return <BottomNavigationAction key={p.to} value={p.to} label={p.label === "AI Chat" ? "Chat" : p.label} icon={<Icon />} />;
            })}
            <BottomNavigationAction
              value={PROFILE}
              label="Profile"
              icon={<UserAvatar size={26} active={pathname === PROFILE} />}
            />
          </BottomNavigation>
        </Paper>
      )}
    </Box>
  );
}
