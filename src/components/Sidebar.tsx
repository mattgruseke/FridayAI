"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import api from "@/api/client";
import { siteConfig } from "@/config/site";
import { needsSorting, SORTING_EVENT } from "@/config/tasks";
import { COUNTS_EVENT } from "@/config/lists";
import { isActivePath, useNavGroups } from "@/hooks/useNavGroups";
import Icon, { IconTile } from "./Icon";
import HelpDialog from "./HelpDialog";

const COLLAPSED_KEY = "friday.sidebar.collapsed";

// Left-hand nav (desktop). Groups and links come from siteConfig.nav; on
// narrow screens the header's mobile menu shows the same links. Each section opens
// and closes from its heading (useNavGroups), and the whole sidebar folds down to a
// column of icons (remembered on this device). Help & support sits at the bottom.
const Sidebar = () => {
  const pathname = usePathname();
  const [toSort, setToSort] = useState(0);
  const [inDump, setInDump] = useState(0);
  const { isOpen, toggle } = useNavGroups(pathname);
  const [collapsed, setCollapsed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "true");
    } catch {
      // storage unavailable: stays open
    }
  }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, String(next));
    } catch {
      // still folds for this visit
    }
  };

  const refresh = () => {
    api.items
      .getAll()
      .then((items) => setToSort(needsSorting(items)))
      .catch(() => {});
    api.lists.dump
      .getAll()
      .then((items) => setInDump(items.filter((i) => i.state === "open").length))
      .catch(() => {});
  };

  useEffect(refresh, [pathname]);

  useEffect(() => {
    window.addEventListener(COUNTS_EVENT, refresh);
    return () => window.removeEventListener(COUNTS_EVENT, refresh);
  }, []);

  const countFor = (href: string) => (href === "/tasks" ? toSort : href === "/brain-dump" ? inDump : 0);

  // The Tasks page says when the count changes, so the badge keeps up as you sort.
  useEffect(() => {
    const update = (e: Event) => setToSort((e as CustomEvent<number>).detail);
    window.addEventListener(SORTING_EVENT, update);
    return () => window.removeEventListener(SORTING_EVENT, update);
  }, []);

  // Folded: every page as an icon, sections split by a thin line, names on hover.
  const rail = siteConfig.nav.map((group, i) => (
    <div key={group.label ?? i} className="nav-rail-group">
      {group.items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          title={item.label}
          aria-label={item.label}
          className={`nav-rail-item${isActivePath(pathname, item.href) ? " nav-item--active" : ""}`}
        >
          <Icon name={item.icon} />
          {countFor(item.href) > 0 && <span className="nav-rail-dot" aria-label={`${countFor(item.href)} to sort`} />}
        </Link>
      ))}
    </div>
  ));

  const sections = siteConfig.nav.map((group, i) => {
    const open = isOpen(group);
    const hidden = open ? 0 : group.items.reduce((sum, item) => sum + countFor(item.href), 0);
    return (
      <div key={group.label ?? i} className="nav-group">
        {group.label && (
          <button
            type="button"
            className={`nav-group-toggle${open ? " nav-group-toggle--open" : ""}`}
            aria-expanded={open}
            onClick={() => toggle(group)}
          >
            {group.icon && <IconTile name={group.icon} tone={group.tone ?? "var(--accent)"} size={15} />}
            {group.label}
            {hidden > 0 && <span className="nav-count">{hidden}</span>}
            <span className="nav-chevron" aria-hidden />
          </button>
        )}
        {open &&
          group.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-item${isActivePath(pathname, item.href) ? " nav-item--active" : ""}`}
            >
              <Icon name={item.icon} size={16} />
              {item.label}
              {countFor(item.href) > 0 && (
                <span className="nav-count" aria-label={`${countFor(item.href)} to sort`}>
                  {countFor(item.href)}
                </span>
              )}
            </Link>
          ))}
      </div>
    );
  });

  return (
    <aside className={`sidebar${collapsed ? " sidebar--collapsed" : ""}`}>
      <nav className="sidebar-nav" aria-label="Main">
        {collapsed ? rail : sections}
      </nav>
      <div className="sidebar-foot">
        <button
          type="button"
          className="sidebar-foot-btn"
          onClick={() => setHelpOpen(true)}
          title={collapsed ? "Help & support" : undefined}
          aria-label="Help & support"
        >
          <Icon name="help" size={17} />
          {!collapsed && <span>Help &amp; support</span>}
        </button>
        <button
          type="button"
          className="sidebar-foot-btn"
          onClick={toggleCollapsed}
          title={collapsed ? "Expand sidebar" : undefined}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <Icon name={collapsed ? "expand" : "collapse"} size={17} />
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
    </aside>
  );
};

export default Sidebar;
