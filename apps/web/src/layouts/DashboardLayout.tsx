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
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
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
import LockPersonOutlinedIcon from "@mui/icons-material/LockPersonOutlined";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getAuth } from "firebase/auth";
import { HeaderContext, type HeaderConfig } from "./header";
import AmbientBackground from "../theme/ambient";
import BrandLogo from "../components/BrandLogo";
import { APP_NAME } from "../config/brand";
import { alpha } from "@mui/material/styles";
import BrandWordmark from "../components/BrandWordmark";
import { backfillSearch } from "../features/notes/api";
import AppLockGate from "../features/applock/AppLockGate";
import WakeWord from "../features/voice/wake/WakeWord";
import GlobalVoice from "../features/voice/live/GlobalVoice";

const SIDEBAR_WIDTH = 232;
const SIDEBAR_COLLAPSED = 80;
const EASE = "cubic-bezier(.2,.8,.2,1)"; // smooth, "settles" at the end
const SUPPORTS_VIEW_TRANSITIONS = typeof document !== "undefined" && "startViewTransition" in document;
const BOTTOM_NAV_HEIGHT = 64;
const NAV_GAP = 10; // the floating tab bar sits this far above the bottom edge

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
  { to: "/dashboard/vault", label: "Vault", icon: LockPersonOutlinedIcon },
  { to: "/dashboard/meetings", label: "Meetings", icon: EventNoteOutlinedIcon },
];

const PROFILE = "/dashboard/profile";

/** Pages that use the whole width (they centre their own content). */
const FULL_WIDTH = ["/dashboard/chat"];

function titleFor(path: string): string {
  if (path === PROFILE) return "Profile";
  if (path === "/dashboard/search") return "Search";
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
  const bottomNav = showBottomNav ? `calc(${BOTTOM_NAV_HEIGHT + NAV_GAP}px + env(safe-area-inset-bottom))` : "0px";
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

  // 👉 Instagram-style swipe between tabs: the page FOLLOWS your finger and the next tab peeks in
  // from the side; let go past ~⅓ of the screen (or flick) → it switches, otherwise it springs back.
  const TAB_ORDER = [...PAGES.filter((p) => p.tab).map((p) => p.to), PROFILE];
  const pageRef = useRef<HTMLDivElement>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number; t: number; dx: number; locked: boolean | null } | null>(null);
  const [peek, setPeek] = useState<{ to: string; side: "left" | "right" } | null>(null);
  const tabIndex = TAB_ORDER.indexOf(pathname);
  const swipeTimer = useRef<number | undefined>(undefined); // spring-back / finish timers (cancelled by a new touch)
  const sliding = useRef(false); // a finished swipe is sliding home → ignore touches for that moment
  const swipeNav = useRef(false); // the next route change came from a swipe → swap in the same frame
  // the tab you SWIPED to never fades in (turning the fade back on later would replay it on the visible page)
  const [swipedTo, setSwipedTo] = useState<string | null>(null);
  const instant = swipedTo === pathname;

  // 🧩 the swiped-to tab is now rendered → put the page back + drop the peek in the SAME frame (no flash)
  useLayoutEffect(() => {
    if (!swipeNav.current) {
      if (swipedTo && swipedTo !== pathname) setSwipedTo(null); // went somewhere by tapping → normal fade-ins again
      return;
    }
    swipeNav.current = false;
    paint(0, false);
    setPeek(null);
    sliding.current = false;
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps -- only on route changes

  /** move the page + the peeking tab together (straight on the elements — no re-render per finger move) */
  function paint(dx: number, animate: boolean) {
    const ease = animate ? "transform .28s cubic-bezier(.2,.8,.2,1)" : "none";
    const w = window.innerWidth;
    if (pageRef.current) {
      pageRef.current.style.transition = ease;
      pageRef.current.style.transform = dx ? `translateX(${dx}px)` : "";
    }
    if (peekRef.current) {
      peekRef.current.style.transition = ease;
      peekRef.current.style.transform = `translateX(${dx < 0 ? w + dx : -w + dx}px)`;
    }
  }

  function onTouchStart(e: React.TouchEvent) {
    const touch = e.touches[0];
    swipe.current = null;
    if (!isMobile || !isTab || tabIndex === -1 || e.touches.length > 1 || sliding.current) return;
    window.clearTimeout(swipeTimer.current); // a pending "spring back done" must not remove the peek mid-swipe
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
    swipe.current = { x: touch.clientX, y: touch.clientY, t: Date.now(), dx: 0, locked: null };
  }

  function onTouchMove(e: React.TouchEvent) {
    const s = swipe.current;
    if (!s) return;
    const touch = e.touches[0];
    const dx = touch.clientX - s.x;
    const dy = touch.clientY - s.y;
    if (s.locked === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; // not sure yet
      s.locked = Math.abs(dx) > Math.abs(dy) * 1.3; // sideways → it's a tab swipe; up/down → normal scrolling
      if (!s.locked) return void (swipe.current = null);
      if (window.getSelection()?.toString()) return void (swipe.current = null); // selecting text
    }
    const next = TAB_ORDER[tabIndex + (dx < 0 ? 1 : -1)];
    const side = dx < 0 ? "right" : "left";
    if (next && (peek?.to !== next || peek.side !== side)) setPeek({ to: next, side });
    s.dx = next ? dx : dx * 0.25; // no tab that way → a little rubber-band
    paint(s.dx, false);
  }

  function onTouchEnd() {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.locked) return;
    const w = window.innerWidth;
    const fast = Math.abs(s.dx) > 50 && Math.abs(s.dx) / (Date.now() - s.t) > 0.5; // a flick
    const next = TAB_ORDER[tabIndex + (s.dx < 0 ? 1 : -1)];
    if (next && (Math.abs(s.dx) > w * 0.33 || fast)) {
      navigator.vibrate?.(8);
      sliding.current = true;
      paint(s.dx < 0 ? -w : w, true); // finish the slide…
      swipeTimer.current = window.setTimeout(() => {
        // …the peek now covers the screen; switch tabs — the layout effect swaps page + peek in one frame
        swipeNav.current = true;
        setSwipedTo(next);
        navigate(next, { viewTransition: false });
        window.setTimeout(() => (sliding.current = false), 600); // safety: never stay stuck
      }, 260);
    } else {
      paint(0, true); // spring back
      swipeTimer.current = window.setTimeout(() => setPeek(null), 300);
    }
  }

  const tabValue = section === PROFILE ? PROFILE : PAGES.find((p) => p.tab && p.to === section)?.to ?? false;

  return (
    <Box
      sx={{
        display: "flex",
        minHeight: "100dvh",
        bgcolor: "background.default",
        // pages use this to keep floating buttons above the tab bar
        "--bottom-nav": bottomNav,
      }}
    >
      <AmbientBackground />
      {/* 🔒 App Lock: covers everything until you unlock (Wave 7) */}
      {getAuth().currentUser && <AppLockGate uid={getAuth().currentUser!.uid} />}
      {/* ✨ Siri-style live voice over any screen ("Hey Aura") */}
      <GlobalVoice />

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
              {/* 🔎 search everything (N5) */}
              <WakeWord />
              {section !== "/dashboard/search" && (
                <Tooltip title="Search everything">
                  <IconButton onClick={() => navigate("/dashboard/search")} aria-label="search">
                    <SearchRoundedIcon />
                  </IconButton>
                </Tooltip>
              )}
              {header.actions}
            </>
          ) : (
            <>
              <Typography variant="subtitle1" fontWeight={600} color="text.secondary" noWrap sx={{ flex: 1, pl: 1 }}>
                {titleFor(section)}
              </Typography>
              {/* 🔎 search everything (N5) */}
              <WakeWord />
              {section !== "/dashboard/search" && (
                <Tooltip title="Search everything">
                  <IconButton onClick={() => navigate("/dashboard/search")} aria-label="search">
                    <SearchRoundedIcon />
                  </IconButton>
                </Tooltip>
              )}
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
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        sx={{
          touchAction: isMobile && isTab ? "pan-y" : undefined, // sideways moves come to us, up/down still scrolls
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
        <Box ref={pageRef} sx={{ maxWidth: FULL_WIDTH.includes(section) ? "none" : 1100, mx: "auto", willChange: peek ? "transform" : undefined }}>
          <HeaderContext.Provider value={setHeader}>
            {/* ✨ every screen glides in when you open it (key = path → replays on each navigation) */}
            <Box
              key={pathname}
              sx={{
                // browsers WITH View Transitions cross-fade the whole page (index.css);
                // older browsers get this gentle fade-and-settle instead
                animation: SUPPORTS_VIEW_TRANSITIONS || instant ? "none" : "pageIn .8s cubic-bezier(.22,1,.36,1) backwards",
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
                ...(instant ? { "& > * > *": { animation: "none" } } : {}), // swiped here → already "seen" in the peek
                height: FULL_WIDTH.includes(section) ? "100%" : undefined,
              }}
            >
              <Outlet />
            </Box>
          </HeaderContext.Provider>
        </Box>
      </Box>

      {/* 👉 the tab peeking in while you swipe */}
      {peek && (
        <Box
          ref={peekRef}
          aria-hidden
          sx={{
            position: "fixed",
            inset: 0,
            zIndex: 1,
            bgcolor: "background.default",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 1.5,
            color: "text.secondary",
            transform: `translateX(${peek.side === "right" ? "100%" : "-100%"})`,
            pointerEvents: "none",
          }}
        >
          {(() => {
            const p = PAGES.find((x) => x.to === peek.to);
            if (!p) return <UserAvatar size={56} />;
            const Icon = p.activeIcon ?? p.icon;
            return <Icon sx={{ fontSize: 56, opacity: 0.8 }} />;
          })()}
          <Typography sx={{ fontWeight: 600, fontSize: 18 }}>
            {peek.to === PROFILE ? "Profile" : (PAGES.find((x) => x.to === peek.to)?.label ?? "")}
          </Typography>
        </Box>
      )}

      {/* ── phone bottom tab bar ── */}
      {showBottomNav && (
        <Paper
          elevation={0}
          sx={{
            // 🫧 a floating frosted pill (like Instagram's new tab bar), not a flat strip
            position: "fixed",
            left: 12,
            right: 12,
            bottom: `calc(${NAV_GAP}px + env(safe-area-inset-bottom))`,
            maxWidth: 520,
            mx: "auto",
            zIndex: (t) => t.zIndex.appBar,
            borderRadius: 999,
            overflow: "hidden",
            bgcolor: (t) => alpha(t.palette.background.paper, t.palette.mode === "dark" ? 0.62 : 0.7),
            backdropFilter: "blur(20px) saturate(1.6)",
            border: 1,
            borderColor: (t) => alpha(t.palette.text.primary, 0.08),
            boxShadow: (t) => (t.palette.mode === "dark" ? "0 8px 28px rgba(0,0,0,.45)" : "0 8px 28px rgba(15,23,42,.14)"),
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
