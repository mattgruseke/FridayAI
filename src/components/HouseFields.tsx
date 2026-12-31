"use client";

import type { MaintenanceItem, ServiceProvider } from "../api/client";
import { PROVIDER_CATEGORIES } from "../config/homeManagerIntake";
import { frequencyLabel, SUGGESTED_MAINTENANCE, today } from "../config/homeRecords";
import { Field } from "../views/HomeRecordFields";
import "./HouseFields.css";

// The house part of setup. Each thing the home has becomes an upkeep job in
// Maintenance, and anyone they already call goes into Service providers.

export type UpkeepDraft = { title: string; interval_months: number; lastDone: string };
export type ProviderDraft = { key: string; category: string; name: string; phone: string };
export type HouseDraft = { upkeep: UpkeepDraft[]; providers: ProviderDraft[] };

export const emptyHouse = (): HouseDraft => ({ upkeep: [], providers: [] });

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const isBlank = ({ name, phone }: ProviderDraft) => !name.trim() && !phone.trim();
export const filledProviders = (house: HouseDraft) => house.providers.filter((p) => !isBlank(p));

// Why the house can't be saved, or null if it's fine.
export const houseProblem = (house: HouseDraft) => {
  if (house.upkeep.some((u) => u.lastDone > today())) return "Last done can't be in the future";
  if (filledProviders(house).some((p) => !p.name.trim())) return "Add a name to go with that phone number";
  return null;
};

const HouseFields = ({
  draft,
  onChange,
  maintenance,
  providers,
}: {
  draft: HouseDraft;
  onChange: (draft: HouseDraft) => void;
  maintenance: MaintenanceItem[];
  providers: ServiceProvider[];
}) => {
  const setProvider = (key: string, change: Partial<ProviderDraft>) =>
    onChange({ ...draft, providers: draft.providers.map((p) => (p.key === key ? { ...p, ...change } : p)) });

  return (
    <>
      <div className="hf-section">
        <span className="record-label">What does your home have?</span>
        <div className="wp-options" role="group" aria-label="What does your home have?">
          {SUGGESTED_MAINTENANCE.map(({ has, title, interval_months }) => {
            // Already in Maintenance, which is where it's changed or removed.
            const tracked = maintenance.some((m) => sameTitle(m.title, title));
            const on = tracked || draft.upkeep.some((u) => u.title === title);
            return (
              <button
                key={title}
                type="button"
                className={`wp-option hf-option${on ? " wp-option--on" : ""}`}
                aria-pressed={on}
                disabled={tracked}
                title={tracked ? "Already in Maintenance" : undefined}
                onClick={() =>
                  onChange({
                    ...draft,
                    upkeep: on
                      ? draft.upkeep.filter((u) => u.title !== title)
                      : [...draft.upkeep, { title, interval_months, lastDone: "" }],
                  })
                }
              >
                {tracked ? `✓ ${has}` : has}
              </button>
            );
          })}
        </div>
      </div>

      {draft.upkeep.length > 0 && (
        <div className="hf-section">
          <p className="item-meta hf-note">
            Friday will track these. If you know roughly when one was last done, add it, and you&apos;ll see when it&apos;s due
            next.
          </p>
          {draft.upkeep.map((job) => (
            <div key={job.title} className="hf-job">
              <span className="hf-job-name">
                {job.title}
                <span className="item-meta">{frequencyLabel(job.interval_months)}</span>
              </span>
              <Field label="Last done (optional)">
                <input
                  className="input"
                  type="date"
                  max={today()}
                  aria-label={`${job.title}, last done`}
                  value={job.lastDone}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      upkeep: draft.upkeep.map((u) => (u.title === job.title ? { ...u, lastDone: e.target.value } : u)),
                    })
                  }
                />
              </Field>
            </div>
          ))}
        </div>
      )}

      <div className="hf-section">
        <span className="record-label">Anyone you already call for the house? (optional)</span>
        {providers.length > 0 && <span className="item-meta">Already saved: {providers.map((p) => p.name).join(", ")}</span>}
        {draft.providers.map((provider) => (
          <div key={provider.key} className="hf-provider">
            <select
              className="input"
              aria-label="What they do"
              value={provider.category}
              onChange={(e) => setProvider(provider.key, { category: e.target.value })}
            >
              {PROVIDER_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <input
              className="input"
              type="text"
              maxLength={200}
              autoComplete="off"
              placeholder="Name or company"
              aria-label="Name or company"
              value={provider.name}
              onChange={(e) => setProvider(provider.key, { name: e.target.value })}
            />
            <input
              className="input"
              type="tel"
              maxLength={50}
              autoComplete="off"
              placeholder="Phone"
              aria-label="Phone"
              value={provider.phone}
              onChange={(e) => setProvider(provider.key, { phone: e.target.value })}
            />
            <button
              type="button"
              className="btn-link btn-link--danger"
              aria-label={`Remove ${provider.name || "this person"}`}
              onClick={() => onChange({ ...draft, providers: draft.providers.filter((p) => p.key !== provider.key) })}
            >
              remove
            </button>
          </div>
        ))}
        <div>
          <button
            type="button"
            className="record-secondary"
            onClick={() =>
              onChange({
                ...draft,
                providers: [
                  ...draft.providers,
                  { key: crypto.randomUUID(), category: PROVIDER_CATEGORIES[0], name: "", phone: "" },
                ],
              })
            }
          >
            + Add someone
          </button>
        </div>
      </div>
    </>
  );
};

export default HouseFields;
