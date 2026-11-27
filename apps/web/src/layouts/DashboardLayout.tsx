import { Outlet, NavLink } from "react-router-dom";
import {
  AppBar,
  Toolbar,
  Typography,
  Box,
  Drawer,
  List,
  ListItemButton,
  ListItemText,
  IconButton,
  Divider,
  Container,
  Tooltip,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import LogoutIcon from "@mui/icons-material/Logout";
import { useState } from "react";
import { getAuth, signOut } from "firebase/auth";
import ThemeSwitcher from "../theme/ThemeSwitcher";

const drawerWidth = 220;

const links = [
  { to: "/dashboard", label: "Home" },
  { to: "/dashboard/tasks", label: "Tasks" },
  { to: "/dashboard/notes", label: "Notes" },
  { to: "/dashboard/meetings", label: "Meetings" },
  { to: "/dashboard/expenses", label: "Expenses" },
  { to: "/dashboard/chat", label: "AI Chat" },
  { to: "/dashboard/ai", label: "AI Tools" },
];

export default function DashboardLayout() {
  const theme = useTheme();
  // Phones/small tablets (< 900px): menu slides over the page and closes after a tap.
  // Desktop: menu sits beside the page and stays open.
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const auth = getAuth();

  const open = isMobile ? mobileOpen : desktopOpen;
  const toggle = () =>
    isMobile ? setMobileOpen((o) => !o) : setDesktopOpen((o) => !o);

  return (
    <Box sx={{ display: "flex" }}>
      <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}>
        <Toolbar sx={{ gap: { xs: 1, sm: 2 } }}>
          <IconButton color="inherit" edge="start" onClick={toggle} aria-label="menu">
            <MenuIcon />
          </IconButton>
          <Typography variant="h6" noWrap sx={{ flexGrow: 1 }}>
            AbhiSphere
          </Typography>

          <ThemeSwitcher />

          {/* icon on phones, text on larger screens */}
          {isMobile ? (
            <Tooltip title="Logout">
              <IconButton color="inherit" onClick={() => signOut(auth)} aria-label="logout">
                <LogoutIcon />
              </IconButton>
            </Tooltip>
          ) : (
            <Typography
              role="button"
              tabIndex={0}
              onClick={() => signOut(auth)}
              sx={{ cursor: "pointer" }}
            >
              Logout
            </Typography>
          )}
        </Toolbar>
      </AppBar>

      <Drawer
        variant={isMobile ? "temporary" : "persistent"}
        open={open}
        onClose={() => setMobileOpen(false)} // tap outside / swipe closes it on mobile
        ModalProps={{ keepMounted: true }} // better open performance on mobile
        sx={{
          width: open && !isMobile ? drawerWidth : 0,
          flexShrink: 0,
          transition: theme.transitions.create("width"),
          "& .MuiDrawer-paper": { width: drawerWidth, boxSizing: "border-box" },
        }}
      >
        <Toolbar />
        <Divider />
        <List>
          {links.map((l) => (
            <ListItemButton
              key={l.to}
              component={NavLink}
              to={l.to}
              end={l.to === "/dashboard"} // "Home" only active on exactly /dashboard
              onClick={() => isMobile && setMobileOpen(false)} // close after navigating
              sx={{ "&.active": { bgcolor: "action.selected" } }}
            >
              <ListItemText primary={l.label} />
            </ListItemButton>
          ))}
        </List>
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, p: { xs: 1.5, sm: 3 } }}>
        <Toolbar />
        <Container maxWidth="lg" disableGutters>
          <Outlet />
        </Container>
      </Box>
    </Box>
  );
}
