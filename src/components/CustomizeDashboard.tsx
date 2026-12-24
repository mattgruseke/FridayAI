"use client";

// "Customize dashboard": switch each widget on or off and drag them into the order you
// want. Changes show on the Dashboard straight away and save to your profile.

import { useEffect } from "react";
import { createPortal } from "react-dom";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { DEFAULT_LAYOUT, widgetInfo } from "@/config/dashboard";
import type { DashboardLayout, WidgetId } from "@/config/dashboard";
import Icon from "./Icon";
import "./CustomizeDashboard.css";

const Row = ({ id, on, onToggle }: { id: WidgetId; on: boolean; onToggle: () => void }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const info = widgetInfo(id);
  return (
    <li
      ref={setNodeRef}
      className={`cust-row${isDragging ? " cust-row--dragging" : ""}${on ? "" : " cust-row--off"}`}
      style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition }}
    >
      <button type="button" className="cust-handle" aria-label={`Move ${info.label}`} {...attributes} {...listeners}>
        <svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor" aria-hidden="true">
          {[3, 10, 17].map((y) => (
            <g key={y}>
              <circle cx="4" cy={y} r="1.6" />
              <circle cx="10" cy={y} r="1.6" />
            </g>
          ))}
        </svg>
      </button>
      <span className="cust-text">
        <span className="cust-label">{info.label}</span>
        <span className="cust-blurb">{info.blurb}</span>
      </span>
      <button
        type="button"
        className={`theme-toggle ${on ? "theme-toggle--on" : ""}`}
        role="switch"
        aria-checked={on}
        aria-label={`Show ${info.label}`}
        onClick={onToggle}
      >
        <span className="theme-toggle__thumb" />
      </button>
    </li>
  );
};

export default function CustomizeDashboard({
  layout,
  onChange,
  onClose,
}: {
  layout: DashboardLayout;
  onChange: (layout: DashboardLayout) => void;
  onClose: () => void;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = layout.order.indexOf(active.id as WidgetId);
    const to = layout.order.indexOf(over.id as WidgetId);
    onChange({ ...layout, order: arrayMove(layout.order, from, to) });
  };

  const toggle = (id: WidgetId) =>
    onChange({
      ...layout,
      hidden: layout.hidden.includes(id) ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id],
    });

  return createPortal(
    <div className="fb-overlay" onMouseDown={onClose}>
      <div
        className="cust-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cust-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cust-head">
          <div>
            <h2 id="cust-title" className="cust-title">
              Customize dashboard
            </h2>
            <p className="cust-sub">Pick what you want to see, and drag to put the most useful on top.</p>
          </div>
          <button type="button" className="help-close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={20} />
          </button>
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={layout.order} strategy={verticalListSortingStrategy}>
            <ul className="cust-list">
              {layout.order.map((id) => (
                <Row key={id} id={id} on={!layout.hidden.includes(id)} onToggle={() => toggle(id)} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        <div className="cust-foot">
          <button type="button" className="btn-link" onClick={() => onChange(DEFAULT_LAYOUT)}>
            Reset to default
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
