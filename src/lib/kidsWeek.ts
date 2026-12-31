// Saving the kids' usual week. Used by Childcare and by setup.

import api from "@/api/client";
import type {
  ChildcareBlock,
  ChildcarePerson,
  ChildcareSchedule,
  ChildcareScheduleInput,
  Kid,
  PlannerParent,
  PlannerSettings,
  PlannerSettingsInput,
} from "@/api/client";
import { nextPersonColor } from "@/config/familyCalendar";
import { fromRoutine, parentToken, personForParent } from "@/config/kidRoutine";
import type { RoutineGroup } from "@/config/kidRoutine";

export type KidDraft = { kid: Kid; groups: RoutineGroup[] };

export const draftBlocks = (drafts: KidDraft[]) => drafts.flatMap(({ kid, groups }) => fromRoutine(groups, kid.id));

// Kids taken off the list keep their name for the days they were on.
export const withRemovedKids = (before: Kid[] | null | undefined, kids: Kid[]): Kid[] => [
  ...kids,
  ...(before ?? []).filter((k) => !kids.some((kid) => kid.id === k.id)).map((k) => ({ ...k, archived: true })),
];

// Updates the household's one settings row, or adds it the first time.
export const saveSettings = (input: PlannerSettingsInput, id: string | undefined) =>
  id ? api.planner.settings.update(id, input) : api.planner.settings.create(input);

// Swaps any parent who isn't a childcare person yet for a real entry, and links each
// parent to theirs.
export const saveParents = async (
  parents: PlannerParent[],
  people: ChildcarePerson[],
  used: (string | null | undefined)[],
  onPersonAdded: (person: ChildcarePerson) => void
) => {
  const ids = new Map<string, string>();
  const linked: PlannerParent[] = [];
  let known = people;
  for (const parent of parents) {
    let person = personForParent(parent, known);
    if (!person && used.includes(parentToken(parent.id))) {
      person = await api.calendar.people.create({
        name: parent.name,
        color: nextPersonColor(known),
        archived: false,
        kind: "person",
      });
      known = [...known, person];
      onPersonAdded(person);
    }
    if (person) ids.set(parentToken(parent.id), person.id);
    linked.push(person ? { ...parent, person_id: person.id } : parent);
  }
  const real = <B extends ChildcareBlock>(block: B): B => ({
    ...block,
    person_id: ids.get(block.person_id) ?? block.person_id,
    ...(block.takes ? { takes: ids.get(block.takes) ?? block.takes } : {}),
    ...(block.brings ? { brings: ids.get(block.brings) ?? block.brings } : {}),
  });
  return { parents: linked, real };
};

// Saves the kids and their week from `coverage.effective_from` on. The schedule comes
// back null when there's nothing to put on one.
export const saveKidsWeek = async ({
  settings,
  settingsId,
  drafts,
  coverage,
  people,
  schedules,
  onPersonAdded,
}: {
  settings: PlannerSettingsInput;
  settingsId: string | undefined;
  drafts: KidDraft[];
  coverage: Omit<ChildcareScheduleInput, "blocks">;
  people: ChildcarePerson[];
  schedules: ChildcareSchedule[];
  onPersonAdded: (person: ChildcarePerson) => void;
}): Promise<{ settings: PlannerSettings; schedule: ChildcareSchedule | null }> => {
  const blocks = draftBlocks(drafts);
  const { parents, real } = await saveParents(
    settings.parents,
    people,
    blocks.flatMap((b) => [b.person_id, b.takes, b.brings]),
    onPersonAdded
  );
  const saved = await saveSettings(
    {
      parents,
      locations: settings.locations,
      standard_days: settings.standard_days ?? [],
      kids: withRemovedKids(settings.kids, drafts.map((d) => d.kid)),
    },
    settingsId
  );

  // With nothing planned before or now, there's no schedule to save.
  if (blocks.length === 0 && schedules.length === 0) return { settings: saved, schedule: null };
  const input: ChildcareScheduleInput = {
    ...coverage,
    coverage_days: drafts.length > 0 ? coverage.coverage_days : [],
    blocks: blocks.map(real),
  };
  const sameDate = schedules.find((s) => s.effective_from === coverage.effective_from);
  return {
    settings: saved,
    schedule: sameDate
      ? await api.calendar.schedules.update(sameDate.id, input)
      : await api.calendar.schedules.create(input),
  };
};
