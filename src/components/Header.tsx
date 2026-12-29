"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { useAuth } from "../contexts/AuthContext";
import api from "../api/client";
import { siteConfig } from "@/config/site";
import FeedbackDialog from "./FeedbackDialog";
import { isActivePath, useNavGroups } from "@/hooks/useNavGroups";
import { useHasMounted } from "@/hooks/useHasMounted";
import Icon, { IconTile } from "./Icon";
import HelpDialog from "./HelpDialog";

type Notification = {
  id: string;
  type: string;
  message: string;
  action_url?: string;
  is_dismissed: boolean;
  is_completed: boolean;
  created_at: string;
};

const Header = () => {
  const { user, signOut, isAdmin } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const mounted = useHasMounted();
  const { isOpen, toggle } = useNavGroups(pathname);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.is_dismissed).length;

  useEffect(() => {
    if (!user) return;
    api.notifications.getAll().then((data) => setNotifications(data as Notification[])).catch(() => {});
  }, [user]);

  async function handleDismissNotif(id: string) {
    await api.notifications.dismiss(id).catch(() => {});
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_dismissed: true } : n))
    );
  }

  // Close sidebar when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        sidebarRef.current &&
        !sidebarRef.current.contains(event.target as Node)
      ) {
        setSidebarOpen(false);
      }
      if (
        notifRef.current &&
        !notifRef.current.contains(event.target as Node)
      ) {
        setNotifOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    setSidebarOpen(false);
    await signOut();
    window.location.href = "/login";
  };

  const handleProfileClick = () => {
    setMobileMenuOpen(false);
    setSidebarOpen(false);
    router.push("/profile");
  };

  const handleWaitlistClick = () => {
    setMobileMenuOpen(false);
    setSidebarOpen(false);
    router.push("/admin/waitlist");
  };

  const handleAdminFeedbackClick = () => {
    setMobileMenuOpen(false);
    setSidebarOpen(false);
    router.push("/admin/feedback");
  };

  const handleSendFeedbackClick = () => {
    setMobileMenuOpen(false);
    setSidebarOpen(false);
    setFeedbackOpen(true);
  };

  const displayName = user?.email?.split("@")[0] || "user";
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <>
      <div className="header">
        <div className="header-inner">
          <Link href="/" className="logo">
            {/* Second half of the name in the accent color: Fri·day */}
            {siteConfig.name.slice(0, 3)}
            <em>{siteConfig.name.slice(3)}</em>
          </Link>

          <div className="spacer"></div>

          {/* The browser's date, not the server's (which runs on UTC). */}
          <span className="top-date desktop-only">
            {mounted &&
              new Date().toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
          </span>

          {/* Quick capture: straight to the Brain Dump box */}
          {user && (
            <Link href="/brain-dump" className="capture-btn" title="Jot something down" aria-label="Add to the Brain Dump">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </Link>
          )}

          {/* Notifications bell, shown only once there's something in it */}
          {user && notifications.length > 0 && (
            <div className="notif-wrap" ref={notifRef}>
              <button
                className="notif-btn"
                onClick={() => setNotifOpen((o) => !o)}
                title="Notifications"
                aria-label="Notifications"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                  <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
                </svg>
                {unreadCount > 0 && (
                  <span className="notif-badge">{unreadCount}</span>
                )}
              </button>

              {notifOpen && (
                <div className="notif-dropdown">
                  <div className="notif-dropdown-header">Notifications</div>
                  {notifications.length === 0 ? (
                    <div className="notif-empty">No notifications</div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`notif-item ${n.is_dismissed ? "notif-item--read" : "notif-item--unread"}`}
                      >
                        <div className="notif-item-body">
                          {n.action_url ? (
                            <Link
                              href={n.action_url}
                              className="notif-item-msg"
                              onClick={() => { setNotifOpen(false); if (!n.is_dismissed) handleDismissNotif(n.id); }}
                            >
                              {n.message}
                            </Link>
                          ) : (
                            <span className="notif-item-msg">{n.message}</span>
                          )}
                        </div>
                        {!n.is_dismissed && (
                          <button
                            className="notif-dismiss-btn"
                            onClick={() => handleDismissNotif(n.id)}
                            title="Dismiss"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Desktop avatar */}
          <div className="avatar-container desktop-only" ref={sidebarRef}>
            <button
              className="avatar-btn"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              title={displayName}
            >
              {initials}
              {isAdmin && <span className="avatar-admin-dot"></span>}
            </button>

            {sidebarOpen && (
              <div className="sidebar-dropdown">
                <div className="sidebar-header">
                  <span className="sidebar-email">{user?.email}</span>
                  {isAdmin && <span className="admin-badge">admin</span>}
                </div>
                <div className="sidebar-divider"></div>
                <button className="sidebar-item" onClick={handleProfileClick}>
                  Profile
                </button>
                <button className="sidebar-item" onClick={handleSendFeedbackClick}>
                  Send feedback
                </button>
                {isAdmin && (
                  <>
                    <div className="sidebar-divider"></div>
                    <button className="sidebar-item" onClick={handleWaitlistClick}>
                      Waitlist
                    </button>
                    <button className="sidebar-item" onClick={handleAdminFeedbackClick}>
                      Feedback
                    </button>
                    <div className="sidebar-divider"></div>
                  </>
                )}
                <button
                  className="sidebar-item sidebar-logout"
                  onClick={handleLogout}
                >
                  Logout
                </button>
              </div>
            )}
          </div>

          {/* Mobile menu button */}
          <button
            className="mobile-menu-btn mobile-only"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Menu"
          >
            <span className={`hamburger ${mobileMenuOpen ? "open" : ""}`}>
              <span></span>
              <span></span>
              <span></span>
            </span>
          </button>
        </div>
      </div>

      {/* Mobile menu overlay */}
      {mobileMenuOpen && (
        <div
          className="mobile-menu-overlay"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="mobile-menu" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-menu-header">
              <span className="mobile-menu-email">{user?.email}</span>
              {isAdmin && <span className="admin-badge">admin</span>}
            </div>
            <div className="mobile-menu-divider"></div>
            <nav className="mobile-nav">
              {siteConfig.nav.map((group, i) => (
                <div key={group.label ?? i} className="mobile-nav-group">
                  {group.label && (
                    <button
                      type="button"
                      className={`mobile-nav-toggle${isOpen(group) ? " mobile-nav-toggle--open" : ""}`}
                      aria-expanded={isOpen(group)}
                      onClick={() => toggle(group)}
                    >
                      {group.icon && <IconTile name={group.icon} tone={group.tone ?? "var(--accent)"} size={15} />}
                      {group.label}
                      <span className="nav-chevron" aria-hidden />
                    </button>
                  )}
                  {isOpen(group) &&
                    group.items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={isActivePath(pathname, item.href) ? "mobile-nav--active" : undefined}
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <Icon name={item.icon} size={17} />
                        {item.label}
                      </Link>
                    ))}
                </div>
              ))}
            </nav>
            <div className="mobile-menu-divider"></div>
            <button className="mobile-menu-item" onClick={handleProfileClick}>
              Profile
            </button>
            <button
              className="mobile-menu-item"
              onClick={() => {
                setMobileMenuOpen(false);
                setHelpOpen(true);
              }}
            >
              Help &amp; support
            </button>
            {isAdmin && (
              <>
                <button className="mobile-menu-item" onClick={handleWaitlistClick}>
                  Waitlist
                </button>
                <button className="mobile-menu-item" onClick={handleAdminFeedbackClick}>
                  Feedback
                </button>
              </>
            )}
            <button
              className="mobile-menu-item mobile-logout"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        </div>
      )}

      {feedbackOpen && <FeedbackDialog onClose={() => setFeedbackOpen(false)} />}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
    </>
  );
};

export default Header;
