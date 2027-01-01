"use client";

import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import api from "../api/client";
import type { Meal, MealIngredient, MealInput, RecipeDraft } from "../api/client";
import {
  formatMinutes,
  RECIPE_GROUPS,
  isOnHandGroup,
  linkSource,
  MEAL_CUISINES,
  MEAL_KINDS,
  MEAL_METHODS,
  mealKind,
  normalizeLink,
} from "../config/meals";
import type { IngredientGroup, MealCuisine, MealKind, MealMethod } from "../config/meals";
import { pastedName, recipeFromText } from "../config/recipeText";
import { getErrorMessage } from "../lib/errors";
import { Chips, toggleIn } from "./RestaurantForm";

type IngredientRow = { rowId: number; name: string; quantity: string; group: IngredientGroup };

type FormState = {
  name: string;
  kind: MealKind;
  cuisine: MealCuisine;
  methods: MealMethod[];
  prep: string;
  cook: string;
  servings: string;
  ingredients: IngredientRow[];
  tags: string; // comma separated
  notes: string;
  recipe_url: string;
};

const numberOrNull = (value: string) => (value.trim() === "" ? null : Number(value));

const fromForm = (f: FormState): MealInput => ({
  name: f.name.trim(),
  kind: f.kind,
  cuisine: f.cuisine,
  methods: f.methods,
  prep_minutes: numberOrNull(f.prep),
  cook_minutes: numberOrNull(f.cook),
  servings: numberOrNull(f.servings),
  ingredients: f.ingredients
    .filter((i) => i.name.trim())
    .map(
      (i): MealIngredient => ({ name: i.name.trim(), quantity: i.quantity.trim() || null, group: i.group })
    ),
  tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
  notes: f.notes.trim() || null,
  recipe_url: f.recipe_url.trim() || null,
});

const MealForm = ({
  initial,
  defaultKind = "meal",
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Meal;
  defaultKind?: MealKind;
  submitLabel: string;
  onSubmit: (data: MealInput) => Promise<void>;
  onCancel: () => void;
}) => {
  const nextRowId = useRef(0);
  const newRow = (group: IngredientGroup, name = "", quantity = ""): IngredientRow => ({
    rowId: nextRowId.current++,
    name,
    quantity,
    group,
  });

  const [form, setForm] = useState<FormState>(() => ({
    name: initial?.name ?? "",
    kind: initial ? mealKind(initial) : defaultKind,
    cuisine: initial?.cuisine ?? "american",
    methods: initial?.methods ?? [],
    prep: initial?.prep_minutes != null ? String(initial.prep_minutes) : "",
    cook: initial?.cook_minutes != null ? String(initial.cook_minutes) : "",
    servings: initial?.servings != null ? String(initial.servings) : "",
    ingredients: (initial?.ingredients ?? []).map((i) => newRow(i.group, i.name, i.quantity ?? "")),
    tags: initial?.tags.join(", ") ?? "",
    notes: initial?.notes ?? "",
    recipe_url: initial?.recipe_url ?? "",
  }));
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<{ ok: boolean; text: string } | null>(null);
  const [pasting, setPasting] = useState(false); // offered when a link can't be read
  const [pasted, setPasted] = useState("");
  const linkId = useId();

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const updateRow = (rowId: number, change: Partial<IngredientRow>) =>
    set(
      "ingredients",
      form.ingredients.map((row) => (row.rowId === rowId ? { ...row, ...change } : row))
    );

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await onSubmit(fromForm(form));
    } finally {
      setSaving(false);
    }
  };

  const link = normalizeLink(form.recipe_url);

  // Fills in the form, to check over before saving. Whatever wasn't found is left as it was.
  const fillIn = (recipe: RecipeDraft, from: "link" | "text") => {
    const rows = recipe.ingredients.map((i) => newRow(i.group, i.name, i.quantity ?? ""));
    const keep = (value: number | null, current: string) => (value != null ? String(value) : current);
    setForm((prev) => ({
      ...prev,
      // Pasted text only guesses at the name, so it doesn't replace one.
      name: (from === "text" && prev.name.trim()) || (recipe.name ?? prev.name),
      cuisine: recipe.cuisine ?? prev.cuisine,
      prep: keep(recipe.prep_minutes, prev.prep),
      cook: keep(recipe.cook_minutes, prev.cook),
      servings: keep(recipe.servings, prev.servings),
      ingredients: rows.length > 0 ? rows : prev.ingredients,
      notes: recipe.notes ?? prev.notes,
    }));
    setPasting(false);
    setPasted("");
    setImported({
      ok: true,
      text:
        rows.length === 0
          ? "Got the directions. No ingredient list found, add them below."
          : recipe.notes
            ? recipe.name || form.name.trim()
              ? "Filled in below. Check it over, then save."
              : "Filled in below, except the name. Add one, then save."
            : "Got the ingredients. No directions found, add them below if you like.",
    });
  };

  const okToReplace = () =>
    !(form.ingredients.some((i) => i.name.trim()) || form.notes.trim()) ||
    window.confirm("Replace the ingredients and directions here with the ones from this recipe?");

  const handleImport = async () => {
    if (!link || !okToReplace()) return;
    setImporting(true);
    setImported(null);
    setPasting(false);
    try {
      const result = await api.meals.importLink(link);
      if (result.ok) {
        fillIn(result.recipe, "link");
      } else {
        setImported({ ok: false, text: result.message });
        setPasting(true);
      }
    } catch (err) {
      setImported({ ok: false, text: getErrorMessage(err) });
    } finally {
      setImporting(false);
    }
  };

  const handlePasted = () => {
    const recipe = recipeFromText(pasted, true);
    if (recipe.ingredients.length === 0 && !recipe.notes) {
      setImported({ ok: false, text: "Couldn't find ingredients or directions in that text. Try copying just those parts." });
      return;
    }
    if (okToReplace()) fillIn({ ...recipe, name: pastedName(recipe.name, link) }, "text");
  };

  const minutesField = (key: "prep" | "cook", label: string) => {
    const minutes = Number(form[key]);
    return (
      <label className="rf-field">
        <span className="rf-label">{label}</span>
        <input
          className="input"
          type="number"
          min={0}
          max={2880}
          step={1}
          value={form[key]}
          placeholder="Minutes"
          onChange={(e) => set(key, e.target.value)}
        />
        {minutes >= 60 && <span className="item-meta">{formatMinutes(minutes)}</span>}
      </label>
    );
  };

  return (
    <form className="rest-form" onSubmit={handleSubmit}>
      <div className="rf-field">
        <label className="rf-label" htmlFor={linkId}>
          Link
        </label>
        <div className="meal-import-row">
          <input
            id={linkId}
            className="input"
            value={form.recipe_url}
            placeholder="Paste a link from Instagram, TikTok or a cooking site"
            onChange={(e) => {
              set("recipe_url", e.target.value);
              setImported(null);
              setPasting(false);
            }}
            onKeyDown={(e) => {
              // Enter here means "get it", not "save a half-empty meal".
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (link && !importing) handleImport();
            }}
          />
          <button type="button" className="btn" disabled={!link || importing} onClick={handleImport}>
            {importing ? "Getting it..." : "Get recipe"}
          </button>
        </div>
        <div role="status">
          {imported ? (
            <span className={`item-meta${imported.ok ? "" : " fc-gap-text"}`}>{imported.text}</span>
          ) : link === undefined ? (
            <span className="fc-gap-text item-meta">That doesn&apos;t look like a link yet</span>
          ) : (
            link && <span className="item-meta">{linkSource(link)} link</span>
          )}
        </div>
        {pasting && (
          <div className="meal-paste">
            <textarea
              className="input rf-textarea"
              rows={6}
              maxLength={50000}
              value={pasted}
              aria-label="Recipe text"
              placeholder="Paste the ingredients and directions here"
              onChange={(e) => setPasted(e.target.value)}
            />
            <button type="button" className="btn" disabled={!pasted.trim()} onClick={handlePasted}>
              Sort it for me
            </button>
          </div>
        )}
      </div>

      <label className="rf-field">
        <span className="rf-label">Name *</span>
        <input
          className="input"
          value={form.name}
          maxLength={120}
          placeholder={form.kind === "meal" ? "Chicken tacos" : form.kind === "side" ? "Corn salad" : "Pound cake"}
          onChange={(e) => set("name", e.target.value)}
        />
      </label>

      <div className="rf-field">
        <span className="rf-label">Type</span>
        <Chips wide options={MEAL_KINDS} selected={[form.kind]} onToggle={(id) => set("kind", id)} label="Type" />
      </div>

      <div className="rf-grid">
        {minutesField("prep", "Prep time (minutes)")}
        {minutesField("cook", "Cook time (minutes)")}
        <label className="rf-field">
          <span className="rf-label">Servings</span>
          <input
            className="input"
            type="number"
            min={1}
            max={100}
            step={1}
            value={form.servings}
            onChange={(e) => set("servings", e.target.value)}
          />
        </label>
      </div>

      <div className="rf-field">
        <span className="rf-label">How it&apos;s made</span>
        <Chips
          wide
          options={MEAL_METHODS}
          selected={form.methods}
          onToggle={(id) => set("methods", toggleIn(form.methods, id))}
          label="How it's made"
        />
      </div>

      <div className="rf-field">
        <span className="rf-label">Cuisine</span>
        <Chips options={MEAL_CUISINES} selected={[form.cuisine]} onToggle={(id) => set("cuisine", id)} label="Cuisine" />
      </div>

      <div className="rf-field">
        <span className="rf-label">Ingredients</span>
        <p className="item-meta meal-form-help">
          Pantry items and spices are assumed to be on hand, so they only go on the grocery order if you say you&apos;re
          out.
        </p>
        {RECIPE_GROUPS.map((group) => {
          const rows = form.ingredients.filter((row) => row.group === group.id);
          return (
            <div key={group.id} className="meal-form-group">
              <div className="meal-form-group-head">
                {group.label}
                {isOnHandGroup(group.id) && <span className="item-meta"> · on hand</span>}
              </div>
              {rows.map((row) => (
                <div key={row.rowId} className="meal-ingredient-row">
                  <input
                    className="input"
                    aria-label={`${group.label}: amount`}
                    maxLength={60}
                    value={row.quantity}
                    placeholder="Amount"
                    onChange={(e) => updateRow(row.rowId, { quantity: e.target.value })}
                  />
                  <input
                    className="input"
                    aria-label={`${group.label}: ingredient`}
                    maxLength={120}
                    value={row.name}
                    placeholder="Ingredient"
                    onChange={(e) => updateRow(row.rowId, { name: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn-link btn-link--danger"
                    aria-label={`Remove ${row.name || "ingredient"}`}
                    onClick={() =>
                      set(
                        "ingredients",
                        form.ingredients.filter((r) => r.rowId !== row.rowId)
                      )
                    }
                  >
                    remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn-link meal-add-ingredient"
                onClick={() => set("ingredients", [...form.ingredients, newRow(group.id)])}
              >
                + add to {group.label.toLowerCase()}
              </button>
            </div>
          );
        })}
      </div>

      <label className="rf-field">
        <span className="rf-label">Directions and notes</span>
        <textarea
          className="input rf-textarea"
          rows={form.notes.length > 300 ? 12 : 4}
          value={form.notes}
          placeholder="How you make it, what the kid will actually eat..."
          onChange={(e) => set("notes", e.target.value)}
        />
      </label>

      <label className="rf-field">
        <span className="rf-label">Tags</span>
        <input
          className="input"
          value={form.tags}
          placeholder="Kid friendly, Freezes well"
          onChange={(e) => set("tags", e.target.value)}
        />
      </label>

      <div className="rf-actions">
        <button className="btn" type="submit" disabled={saving || importing || !form.name.trim() || link === undefined}>
          {saving ? "Saving..." : submitLabel}
        </button>
        <button className="btn-link" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
};

export default MealForm;
