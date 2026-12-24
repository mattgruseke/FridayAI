"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import api from "@/api/client";
import { siteConfig } from "@/config/site";
import { needsSorting, SORTING_EVENT } from "@/config/tasks";
import { COUNTS_EVENT } from "@/config/lists";
import { isActivePath, useNavGroups } from "@/hooks/useNavGroups";

// Left-hand nav (desktop). Groups and links come from siteConfig.nav; on
// narrow screens the header's mobile menu shows the same links. Each section opens
// and closes from its heading (useNavGroups).
const Sidebar = () => {
  const pathname = usePathname();
  const [toSort, setToSort] = useState(0);
  const [inDump, setInDump] = useState(0);
  const { isOpen, toggle } = useNavGroups(pathname);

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

  return (
    <aside className="sidebar">
      {siteConfig.nav.map((group, i) => {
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
                <span className="nav-chevron" aria-hidden />
                {group.label}
                {hidden > 0 && <span className="nav-count">{hidden}</span>}
              </button>
            )}
            {open &&
              group.items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-item${isActivePath(pathname, item.href) ? " nav-item--active" : ""}`}
                >
                  <span className="nav-dot" />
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
      })}
    </aside>
  );
};

export default Sidebar;
