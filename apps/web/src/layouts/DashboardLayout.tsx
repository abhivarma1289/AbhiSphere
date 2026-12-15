import { useSmoothNavigate } from "../lib/useSmoothNavigate";
import { Outlet, NavLink, Link as RouterLink, useLocation } from "react-router-dom";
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
import ViewSidebarOutlinedIcon from "@mui/icons-material/ViewSidebarOutlined";
import HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import HomeIcon from "@mui/icons-material/Home";
import StickyNote2OutlinedIcon from "@mui/icons-material/StickyNote2Outlined";
import StickyNote2Icon from "@mui/icons-material/StickyNote2";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import ForumIcon from "@mui/icons-material/Forum";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import { useEffect, useRef, useState } from "react";
import { getAuth } from "firebase/auth";
import { HeaderContext, type HeaderConfig } from "./header";
import AmbientBackground from "../theme/ambient";
import BrandLogo from "../components/BrandLogo";
import { APP_NAME } from "../config/brand";
import { alpha } from "@mui/material/styles";
import BrandWordmark from "../components/BrandWordmark";
import { backfillSearch } from "../features/notes/api";

const SIDEBAR_WIDTH = 232;
const SIDEBAR_COLLAPSED = 80;
const EASE = "cubic-bezier(.2,.8,.2,1)"; // smooth, "settles" at the end
const SUPPORTS_VIEW_TRANSITIONS = typeof document !== "undefined" && "startViewTransition" in document;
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
  { to: "/dashboard/expenses", label: "Expenses", icon: ReceiptLongOutlinedIcon, activeIcon: ReceiptLongIcon, tab: true },
  { to: "/dashboard/ai", label: "AI Tools", icon: AutoAwesomeOutlinedIcon },
  { to: "/dashboard/meetings", label: "Meetings", icon: EventNoteOutlinedIcon },
];

const PROFILE = "/dashboard/profile";

/** Pages that use the whole width (they centre their own content). */
const FULL_WIDTH = ["/dashboard/chat"];

function titleFor(path: string): string {
  if (path === PROFILE) return "Profile";
  return PAGES.find((p) => p.to === path)?.label ?? APP_NAME;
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
        background: (t) => t.palette.brand.gradient,
        color: "#fff",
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
 *    Instagram-style bottom tab bar: Home · Notes · Chat · Expenses · Profile (swipe sideways to switch).
 * 💻 Desktop: a fixed sidebar with icons; profile avatar top-right.
 * Theme + logout live on the Profile page, not in the header.
 */
export default function DashboardLayout() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const { pathname } = useLocation();
  const navigate = useSmoothNavigate(); // page changes cross-fade

  const [header, setHeader] = useState<HeaderConfig>({}); // what the current page put in the top bar

  // 💻 sidebar: full (icons + names) or collapsed (icons only) — remembered on this device
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("abhisphere.sidebar") === "collapsed";
    } catch {
      return false;
    }
  });
  function toggleSidebar() {
    setCollapsed((c) => {
      try {
        localStorage.setItem("abhisphere.sidebar", c ? "full" : "collapsed");
      } catch {
        /* fine */
      }
      return !c;
    });
  }
  const sidebarWidth = collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_WIDTH;

  /** /dashboard/notes/123 belongs to "Notes" */
  const sectionOf = (path: string) => (path === "/dashboard" ? "/dashboard" : path.split("/").slice(0, 3).join("/"));
  const section = sectionOf(pathname);
  const isDetail = pathname !== section; // e.g. a single note's screen
  const isTab = !isDetail && (pathname === PROFILE || PAGES.some((p) => p.tab && p.to === pathname));
  const showBottomNav = isMobile && !isDetail; // a note being edited gets the whole screen
  const showBack = isMobile && !isTab; // inner pages → ← back one level
  const backTo = isDetail ? section : "/dashboard";
  // portaled floating buttons live at the end of <body> → give them the tab-bar height too
  const bottomNav = showBottomNav ? `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom))` : "0px";
  // 🩹 once per app session: make notes saved while the AI was down searchable (quiet, background)
  useEffect(() => {
    try {
      if (sessionStorage.getItem("aura.backfill")) return;
      sessionStorage.setItem("aura.backfill", "1");
    } catch {
      /* no storage → still fine to run */
    }
    const retryNextTime = () => {
      try {
        sessionStorage.removeItem("aura.backfill");
      } catch {
        /* fine */
      }
    };
    backfillSearch()
      .then((r) => {
        if (r.failed > 0) retryNextTime(); // AI still down for some → try again on the next open
      })
      .catch(retryNextTime);
  }, []);
  useEffect(() => {
    document.documentElement.style.setProperty("--bottom-nav", bottomNav);
  }, [bottomNav]);

  // 👉 swipe left / right on a tab screen → the next / previous tab (like Instagram)
  const TAB_ORDER = [...PAGES.filter((p) => p.tab).map((p) => p.to), PROFILE];
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  function onTouchStart(e: React.TouchEvent) {
    const touch = e.touches[0];
    swipe.current = null;
    if (!isMobile || !isTab || e.touches.length > 1) return;
    // screen edges belong to Android's own Back gesture
    if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) return;
    // typing, sliders, and sideways-scrolling rows (filter chips…) keep their own swipes
    let el = e.target as HTMLElement | null;
    while (el && el !== e.currentTarget) {
      if (el.matches("input, textarea, [contenteditable='true'], [data-no-swipe], .MuiSlider-root")) return;
      const ox = getComputedStyle(el).overflowX;
      if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth) return;
      el = el.parentElement;
    }
    swipe.current = { x: touch.clientX, y: touch.clientY, t: Date.now() };
  }
  function onTouchEnd(e: React.TouchEvent) {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    // a clear, quick, mostly-sideways flick (not a scroll, not a slow drag)
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - start.t > 700) return;
    if (window.getSelection()?.toString()) return; // selecting text
    const i = TAB_ORDER.indexOf(pathname);
    const next = TAB_ORDER[i + (dx < 0 ? 1 : -1)];
    if (i === -1 || !next) return;
    navigator.vibrate?.(8);
    navigate(next, { direction: dx < 0 ? "forward" : "back" });
  }

  const tabValue = section === PROFILE ? PROFILE : PAGES.find((p) => p.tab && p.to === section)?.to ?? false;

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
      <AmbientBackground />

      {/* ── top bar (frosted glass, the glow shows through) ── */}
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{
          // 💻 the sidebar runs full height, the top bar sits only over the page (no seam)
          left: isMobile ? 0 : sidebarWidth,
          width: isMobile ? "100%" : `calc(100% - ${sidebarWidth}px)`,
          transition: `left .28s ${EASE}, width .28s ${EASE}`,
          bgcolor: (t) => alpha(t.palette.background.default, isMobile ? 0.72 : 0.6),
          viewTransitionName: "aura-topbar", // stays still while the page cross-fades
          backdropFilter: "blur(16px) saturate(1.4)",
          pt: "env(safe-area-inset-top)",
        }}
      >
        <Toolbar sx={{ gap: 1, minHeight: { xs: 56 }, px: { xs: 1.5, md: 2 } }}>
          {showBack && (
            <IconButton edge="start" aria-label="back" onClick={() => navigate(backTo)}>
              <ArrowBackIcon />
            </IconButton>
          )}
          {isMobile ? (
            <>
              {/* 📱 every tab: the logo (tap → Home) + the page title */}
              {!showBack && (
                <IconButton
                  edge="start"
                  aria-label="go to Home"
                  onClick={() => pathname !== "/dashboard" && navigate("/dashboard")}
                  sx={{ p: 0.75, mr: -0.25, "&:active": { transform: "scale(.92)" }, transition: "transform .15s" }}
                >
                  <BrandLogo size={28} />
                </IconButton>
              )}
              {showBack ? (
                // inner screens (a note, AI Tools…): ← back + what this screen is
                <Typography variant="h6" fontWeight={800} noWrap sx={{ flex: 1, minWidth: 0, fontSize: 20, letterSpacing: -0.3 }}>
                  {header.title ?? titleFor(section)}
                </Typography>
              ) : (
                // tabs: just the logo + "AuraOrbit" (the tab bar shows where you are) — tap → Home
                <Box
                  onClick={() => pathname !== "/dashboard" && navigate("/dashboard")}
                  sx={{ flex: 1, minWidth: 0, cursor: "pointer", display: "flex", alignItems: "center" }}
                >
                  <BrandWordmark size={21} />
                </Box>
              )}
              {header.actions}
            </>
          ) : (
            <>
              <Typography variant="subtitle1" fontWeight={600} color="text.secondary" noWrap sx={{ flex: 1, pl: 1 }}>
                {titleFor(section)}
              </Typography>
              {header.actions}
              <Tooltip title="Profile & settings">
                <IconButton component={RouterLink}
 viewTransition to={PROFILE} aria-label="profile" sx={{ p: 0.5 }}>
                  <UserAvatar size={32} active={pathname === PROFILE} />
                </IconButton>
              </Tooltip>
            </>
          )}
        </Toolbar>
      </AppBar>

      {/* ── desktop sidebar: full or icons-only (icons never move; names fade) ── */}
      {!isMobile && (
        <Drawer
          variant="permanent"
          sx={{
            width: sidebarWidth,
            flexShrink: 0,
            transition: `width .28s ${EASE}`,
            "& .MuiDrawer-paper": {
              width: sidebarWidth,
              boxSizing: "border-box",
              overflowX: "hidden",
              transition: `width .28s ${EASE}`,
              bgcolor: (t) => alpha(t.palette.surface.main, 0.7),
              backdropFilter: "blur(16px)",
              viewTransitionName: "aura-sidebar",
            },
          }}
        >
          {/* top of the sidebar — like ChatGPT */}
          <Box sx={{ height: 64, display: "flex", alignItems: "center", px: 1.5, gap: 0.5, flexShrink: 0 }}>
            {collapsed ? (
              // collapsed: the logo; hover it → "expand" icon
              <Tooltip title="Expand menu" placement="right">
                <IconButton
                  onClick={toggleSidebar}
                  aria-label="expand menu"
                  sx={{
                    width: 56,
                    height: 48,
                    borderRadius: 999,
                    "& .logo, & .dock": { position: "absolute", transition: "opacity .15s, transform .2s" },
                    "& .dock": { opacity: 0, transform: "scale(.8)" },
                    "&:hover .logo": { opacity: 0, transform: "scale(.8)" },
                    "&:hover .dock": { opacity: 1, transform: "scale(1)" },
                  }}
                >
                  <Box component="span" className="logo" sx={{ display: "flex" }}>
                    <BrandLogo size={30} />
                  </Box>
                  <ViewSidebarOutlinedIcon className="dock" sx={{ transform: "scaleX(-1)" }} />
                </IconButton>
              </Tooltip>
            ) : (
              <>
                <Box
                  component={RouterLink}
 viewTransition
                  to="/dashboard"
                  sx={{ display: "flex", alignItems: "center", gap: 1.25, flex: 1, minWidth: 0, pl: 1.25, textDecoration: "none", color: "text.primary" }}
                >
                  <BrandLogo size={30} />
                  <BrandWordmark size={19} />
                </Box>
                {/* collapse — on the RIGHT side of the sidebar */}
                <Tooltip title="Collapse menu">
                  <IconButton onClick={toggleSidebar} aria-label="collapse menu" sx={{ color: "text.secondary" }}>
                    <ViewSidebarOutlinedIcon sx={{ transform: "scaleX(-1)" }} />
                  </IconButton>
                </Tooltip>
              </>
            )}
          </Box>
          <List sx={{ px: 1.5, py: 1 }}>
            {[...PAGES, { to: PROFILE, label: "Profile", icon: HomeOutlinedIcon }].map((p) => {
              const active = section === p.to;
              const Icon = active && "activeIcon" in p && p.activeIcon ? p.activeIcon : p.icon;
              return (
                <Tooltip key={p.to} title={collapsed ? p.label : ""} placement="right">
                  <ListItemButton
                    component={NavLink}
 viewTransition
                    to={p.to}
                    end
                    aria-label={p.label}
                    sx={{
                      height: 48,
                      borderRadius: 999,
                      mb: 0.5,
                      px: 2, // fixed → the icon sits in the same spot expanded or collapsed
                      color: active ? "surface.onContainer" : "text.primary",
                      bgcolor: active ? "surface.container" : "transparent",
                      transition: `background-color .2s`,
                      "&:hover": { bgcolor: active ? "surface.container" : "action.hover" },
                    }}
                  >
                    <ListItemIcon sx={{ minWidth: 40, color: "inherit" }}>
                      {p.to === PROFILE ? <UserAvatar size={24} /> : <Icon />}
                    </ListItemIcon>
                    <ListItemText
                      primary={p.label}
                      sx={{ opacity: collapsed ? 0 : 1, transition: `opacity .2s ${EASE}`, m: 0 }}
                      slotProps={{ primary: { fontWeight: active ? 700 : 500, noWrap: true } }}
                    />
                  </ListItemButton>
                </Tooltip>
              );
            })}
          </List>
        </Drawer>
      )}

      {/* ── page ── */}
      <Box
        component="main"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        sx={{
          position: "relative",
          zIndex: 1,
          flexGrow: 1,
          minWidth: 0,
          px: { xs: 1.5, sm: 3 },
          pt: { xs: 1.5, sm: 3 },
          pb: showBottomNav ? "calc(var(--bottom-nav) + 12px)" : { xs: 1.5, sm: 3 },
        }}
      >
        <Toolbar sx={{ mt: "env(safe-area-inset-top)" }} />
        {/* most pages: a comfortable centred width · chat: full width (history sits right by the sidebar) */}
        <Box sx={{ maxWidth: FULL_WIDTH.includes(section) ? "none" : 1100, mx: "auto" }}>
          <HeaderContext.Provider value={setHeader}>
            {/* ✨ every screen glides in when you open it (key = path → replays on each navigation) */}
            <Box
              key={pathname}
              sx={{
                // browsers WITH View Transitions cross-fade the whole page (index.css);
                // older browsers get this gentle fade-and-settle instead
                animation: SUPPORTS_VIEW_TRANSITIONS ? "none" : "pageIn .8s cubic-bezier(.22,1,.36,1) backwards",
                "@keyframes pageIn": {
                  from: { opacity: 0, transform: "translateY(14px)" },
                  to: { opacity: 1, transform: "none" },
                },
                // ✨ EVERY page builds itself in sections (like the Home intro): its top-level
                // blocks — header, search, list… — flow in one after another
                "& > * > *": { animation: "sectionIn .9s cubic-bezier(.16,1,.3,1) backwards" },
                ...Object.fromEntries(
                  Array.from({ length: 10 }, (_, i) => [
                    `& > * > *:nth-child(${i + 1})`,
                    { animationDelay: `${180 + i * 90}ms` },
                  ]),
                ),
                "@keyframes sectionIn": {
                  from: { opacity: 0, transform: "translateY(28px)" },
                  to: { opacity: 1, transform: "none" },
                },
                "html[data-motion='reduced'] &": { animation: "none", "& > * > *": { animation: "none" } },
                height: FULL_WIDTH.includes(section) ? "100%" : undefined,
              }}
            >
              <Outlet />
            </Box>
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
            bgcolor: (t) => alpha(t.palette.background.default, 0.72),
            backdropFilter: "blur(16px) saturate(1.4)",
            pb: "env(safe-area-inset-bottom)",
            viewTransitionName: "aura-tabbar",
          }}
        >
          <BottomNavigation
            value={tabValue}
            onChange={(_, to: string) => navigate(to)}
            sx={{
              height: BOTTOM_NAV_HEIGHT,
              bgcolor: "transparent",
              "& .MuiBottomNavigationAction-root": { minWidth: 0, color: "text.secondary", gap: 0.25 },
              "& .Mui-selected": { color: "text.primary" },
              "& .MuiBottomNavigationAction-label": { fontSize: 11, fontWeight: 500 },
              "& .MuiBottomNavigationAction-label.Mui-selected": { fontSize: 11, fontWeight: 700 },
              // Material 3: a soft pill behind the active tab's icon
              "& .tab-pill": { width: 56, height: 30, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", transition: "background-color .2s" },
              "& .Mui-selected .tab-pill": { bgcolor: "surface.container", color: "surface.onContainer" },
            }}
          >
            {PAGES.filter((p) => p.tab).map((p) => {
              const Icon = pathname === p.to && p.activeIcon ? p.activeIcon : p.icon;
              return (
                <BottomNavigationAction
                  key={p.to}
                  value={p.to}
                  label={p.label === "AI Chat" ? "Chat" : p.label}
                  icon={
                    <span className="tab-pill">
                      <Icon />
                    </span>
                  }
                />
              );
            })}
            <BottomNavigationAction
              value={PROFILE}
              label="Profile"
              icon={
                <span className="tab-pill">
                  <UserAvatar size={24} active={pathname === PROFILE} />
                </span>
              }
            />
          </BottomNavigation>
        </Paper>
      )}
    </Box>
  );
}
